import { eventFields, pendingEvents } from "./events";
import type { DailyFact, DatasetScope, Query, Row, SimVehicle } from "./types";
import { readSamples, readDataset } from "./store";
import {
  dailyRow,
  round,
  sampleRow,
  vehicleFields,
  beijingTime,
} from "./projection";
import signalSchemas from "./signals.json";

/** 查询边界的业务错误，由HTTP层统一映射为400。 */
export class SimulationQueryError extends Error {}

/** 查询参数只在服务入口验证；文件路径与业务身份不来自请求字段。 */
export function businessQuery(input: unknown): Query {
  const value = (input || {}) as Partial<Query>;
  if (
    !Number.isSafeInteger(value.page) ||
    !Number.isSafeInteger(value.pageSize) ||
    Number(value.page) < 1 ||
    Number(value.pageSize) < 1 ||
    Number(value.pageSize) > 200
  )
    throw new SimulationQueryError("页码须为正，每页最多200条");
  const filters = value.filters || {};
  if (
    typeof filters !== "object" ||
    Array.isArray(filters) ||
    Object.values(filters).some((v) => typeof v !== "string")
  )
    throw new SimulationQueryError("筛选条件格式无效");
  return {
    page: value.page!,
    pageSize: value.pageSize!,
    filters: Object.fromEntries(
      Object.entries(filters).filter(([, v]) => v && v !== "全部"),
    ),
  };
}

/** 各入口使用同一个车辆集合，筛选不会改变地图坐标或车辆身份。 */
function selectVehicles(scope: DatasetScope, filters: Query["filters"]) {
  return scope.dataset.vehicles.filter(
    (v) =>
      (!filters.vehicleId || v.id === filters.vehicleId) &&
      (!filters.车辆 || v.name === filters.车辆) &&
      (!filters.终端号 || v.terminal.includes(filters.终端号)) &&
      (!filters.能源类型 || v.energyType === filters.能源类型) &&
      (!filters.组织名称 ||
        filters.组织名称 === "威驰腾" ||
        v.group === filters.组织名称) &&
      (!filters.region || v.regionId === filters.region) &&
      (filters.favorite !== "true" || v.favorite) &&
      (!filters.group || v.customGroup === filters.group) &&
      (!filters.keyword || (v.name + v.terminal).includes(filters.keyword)),
  );
}

/** 日期按北京时间展开为半开区间；无筛选时显示数据集最后一天。 */
function timeWindow(scope: DatasetScope, filters: Query["filters"]) {
  const pairs = Object.entries(filters);
  const from =
    filters.from ||
    pairs.find(([key, value]) => key.endsWith(":from") && value)?.[1] ||
    scope.dataset.toDate;
  const to =
    filters.to ||
    pairs.find(([key, value]) => key.endsWith(":to") && value)?.[1] ||
    scope.dataset.toDate;
  const parse = (text: string, end: boolean) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(text))
      return Date.parse(text + "T00:00:00+08:00") + (end ? 86400000 : 0);
    return Date.parse(
      /Z$|[+-]\d{2}:\d{2}$/.test(text)
        ? text
        : text.replace(" ", "T") + "+08:00",
    );
  };
  const start = parse(from, false),
    end = parse(to, true);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    throw new SimulationQueryError("日期范围无效");
  const epoch = Date.parse(scope.dataset.fromDate + "T00:00:00+08:00");
  const size = scope.dataset.days * scope.dataset.perDay;
  return {
    from,
    to,
    start,
    end,
    first: Math.min(size, Math.max(0, Math.ceil((start - epoch) / 86400))),
    last: Math.min(size, Math.max(0, Math.ceil((end - epoch) / 86400))),
  };
}

/** 仅截取当前页，分页总数与可读事实数量一致，末页不伪造数据。 */
function page<T>(
  rows: T[],
  query: Query,
  summary: Record<string, unknown> = {},
) {
  const offset = (query.page - 1) * query.pageSize;
  return {
    rows: rows.slice(offset, offset + query.pageSize),
    total: rows.length,
    page: query.page,
    pageSize: query.pageSize,
    summary,
  };
}

/** 监控中心和星环原样共享同一快照，状态以明确的历史模拟时刻为准。 */
export function monitor(scope: DatasetScope, query: Query) {
  const vehicles = selectVehicles(scope, query.filters).filter(
    (v) => !query.filters.status || query.filters.status === v.status,
  );
  const last = new Map(
    scope.dataset.daily
      .filter((f) => f.date === scope.dataset.toDate)
      .map((f) => [f.vehicleId, f]),
  );
  const rows = vehicles.map((v) => ({
    ...v,
    mileageKm: last.get(v.id)?.mileage || 0,
    runtimeHours: round((last.get(v.id)?.drivingMinutes || 0) / 60),
  }));
  return page(rows, query, {
    total: vehicles.length,
    online: vehicles.filter((v) => v.status !== "离线").length,
    running: vehicles.filter((v) => v.status === "行驶").length,
    snapshotDate: scope.dataset.toDate,
    source: "SIMULATION",
  });
}

/** 明细按时间、车辆稳定排序；每次只异步读取当前页对应的文件片段。 */
export async function rawPage(
  scope: DatasetScope,
  query: Query,
  system?: string,
) {
  const vehicles = selectVehicles(scope, query.filters),
    window = timeWindow(scope, query.filters);
  const total = Math.max(0, window.last - window.first) * vehicles.length;
  const offset = (query.page - 1) * query.pageSize,
    end = Math.min(total, offset + query.pageSize);
  const slots = new Map<
    string,
    { vehicle: SimVehicle; first: number; count: number; positions: number[] }
  >();
  for (let ordinal = offset; ordinal < end; ordinal++) {
    const vehicle = vehicles[ordinal % vehicles.length],
      index = window.first + Math.floor(ordinal / vehicles.length);
    const slot = slots.get(vehicle.id);
    if (slot) {
      slot.count++;
      slot.positions.push(ordinal);
    } else
      slots.set(vehicle.id, {
        vehicle,
        first: index,
        count: 1,
        positions: [ordinal],
      });
  }
  const rows = new Map<number, Row>();
  await Promise.all(
    [...slots.values()].map(async (slot) => {
      const samples = await readSamples(
        scope,
        slot.vehicle,
        slot.first,
        slot.count,
      );
      samples.forEach((sample, index) =>
        rows.set(
          slot.positions[index],
          sampleRow(sample, slot.vehicle, slot.positions[index] + 1, system),
        ),
      );
    }),
  );
  return {
    rows: [...rows].sort((a, b) => a[0] - b[0]).map(([, row]) => row),
    total,
    page: query.page,
    pageSize: query.pageSize,
    summary: {
      source: "SIMULATION",
      perVehiclePerDay: 1000,
      datasetRecords: scope.dataset.total,
    },
  };
}

/** 日统计只扫描3600条预聚合，不在请求中扫描360万条事实。 */
function dailyFacts(scope: DatasetScope, query: Query) {
  const vehicles = selectVehicles(scope, query.filters),
    ids = new Set(vehicles.map((v) => v.id));
  const window = timeWindow(scope, query.filters);
  const facts = scope.dataset.daily.filter(
    (row) =>
      ids.has(row.vehicleId) &&
      Date.parse(row.date + "T00:00:00+08:00") < window.end &&
      Date.parse(row.date + "T00:00:00+08:00") + 86400000 > window.start,
  );
  return { facts, vehicles };
}

/** 同车多天按原页面的天、月、汇总粒度合并；均值以实际样本数加权。 */
function groupFacts(facts: DailyFact[], mode: string) {
  if (!["月", "汇总"].includes(mode)) return facts;
  const groups = new Map<string, DailyFact>();
  for (const fact of facts) {
    const date = mode === "汇总" ? "汇总" : fact.date.slice(0, 7),
      key = fact.vehicleId + date;
    const old = groups.get(key);
    if (!old) {
      groups.set(key, { ...fact, date });
      continue;
    }
    old.averageSpeed =
      (old.averageSpeed * old.count + fact.averageSpeed * fact.count) /
      (old.count + fact.count);
    old.maxSpeed = Math.max(old.maxSpeed, fact.maxSpeed);
    for (const field of [
      "count",
      "mileage",
      "consumed",
      "charged",
      "acEnergy",
      "drivingMinutes",
      "parkingMinutes",
      "drivingAcMinutes",
      "parkingAcMinutes",
      "chargingMinutes",
      "dCount",
      "lCount",
      "speed50Count",
      "speed55Count",
      "brakeCount",
      "pedalCount",
      "startDCount",
      "startLCount",
      "idleFiveCount",
      "idleFiveMinutes",
      "idleTenCount",
      "idleTenMinutes",
    ] as const)
      old[field] += fact[field];
    old.lastSoc = fact.lastSoc;
    old.latest = fact.latest;
  }
  return [...groups.values()];
}

/** 所有图表基于整个筛选范围聚合，不把当前页误当作全量统计。 */
export function report(scope: DatasetScope, name: string, query: Query) {
  if (name === "offline" || name === "today")
    query = {
      ...query,
      filters: {
        ...query.filters,
        from: scope.dataset.toDate,
        to: scope.dataset.toDate,
      },
    };
  const { facts, vehicles } = dailyFacts(scope, query),
    directory = new Map(vehicles.map((v) => [v.id, v]));
  const mode = name === "alarm-stat" ? "汇总" : query.filters.统计方式;
  const eventIndex = new Map<string, Row[]>();
  for (const event of scope.events || []) {
    const date = beijingTime(Date.parse(String(event.报警开始时间))).slice(
      0,
      10,
    );
    const period =
      mode === "汇总" ? "汇总" : mode === "月" ? date.slice(0, 7) : date;
    const key = String(event.vehicleId) + "|" + period;
    const group = eventIndex.get(key) || [];
    group.push(event);
    eventIndex.set(key, group);
  }
  const grouped = groupFacts(facts, mode).filter(
    (fact) =>
      name !== "alarm-stat" || eventIndex.has(fact.vehicleId + "|" + fact.date),
  );
  const rows = grouped.map((fact) =>
    eventFields(
      dailyRow(fact, directory.get(fact.vehicleId)!),
      fact,
      eventIndex.get(fact.vehicleId + "|" + fact.date) || [],
    ),
  );
  const trend = new Map<string, number>();
  for (const fact of facts)
    trend.set(fact.date, (trend.get(fact.date) || 0) + fact.mileage);
  const sum = (key: "consumed" | "acEnergy") =>
    facts.reduce((total, fact) => total + fact[key], 0);
  const summary = {
    source: "SIMULATION",
    sampleCount: facts.reduce((sum, fact) => sum + fact.count, 0),
    trend: [...trend]
      .sort()
      .map(([label, value]) => ({ label, value: round(value) })),
    composition: [
      {
        label: "行驶及辅助能耗",
        value: round(sum("consumed") - sum("acEnergy")),
      },
      { label: "空调能耗", value: round(sum("acEnergy")) },
    ],
    ...(name === "driving"
      ? { grades: [{ label: "A", value: rows.length }] }
      : {}),
  };
  const events = (scope.events || []).filter((e) =>
    directory.has(String(e.vehicleId)),
  );
  if (name === "alarm-stat") {
    const types = new Map<string, number>(),
      alarmTrend = new Map<string, number>();
    for (const event of events) {
      const type = String(event.报警类型),
        date = beijingTime(Date.parse(String(event.报警开始时间))).slice(0, 10);
      types.set(type, (types.get(type) || 0) + 1);
      alarmTrend.set(date, (alarmTrend.get(date) || 0) + 1);
    }
    return page(rows, query, {
      ...summary,
      alarmCount: events.length,
      trend: [...alarmTrend].sort().map(([label, value]) => ({ label, value })),
      types: [...types].map(([label, value]) => ({ label, value })),
    });
  }
  if (name === "driving") {
    const grades = new Map<string, number>();
    for (const row of rows) {
      const grade = String(row.评分等级);
      grades.set(grade, (grades.get(grade) || 0) + 1);
    }
    return page(rows, query, {
      ...summary,
      grades: [...grades].map(([label, value]) => ({ label, value })),
    });
  }
  return page(rows, query, summary);
}

/** 充电记录来自连续充电样本识别的会话，能量与日汇总使用同一充电计数。 */
function chargeReport(scope: DatasetScope, query: Query) {
  const vehicles = selectVehicles(scope, query.filters),
    directory = new Map(vehicles.map((v) => [v.id, v])),
    window = timeWindow(scope, query.filters);
  const rows = scope.dataset.charges
    .filter(
      (c) =>
        directory.has(c.vehicleId) &&
        Date.parse(c.startedAt) < window.end &&
        Date.parse(c.endedAt) > window.start &&
        (!query.filters.充电类型 || c.kind === query.filters.充电类型),
    )
    .map((c, index) => ({
      ...vehicleFields(directory.get(c.vehicleId)!),
      _id: c.vehicleId + ":" + c.startedAt,
      序号: index + 1,
      日期: c.date,
      开始时间: beijingTime(Date.parse(c.startedAt)),
      结束时间: beijingTime(Date.parse(c.endedAt)),
      "开始SOC(%)": c.firstSoc,
      "结束SOC(%)": c.lastSoc,
      "充电量(kWh)": c.charged,
      "充电时长(分钟)": c.minutes,
      经纬度: c.longitude.toFixed(6) + "," + c.latitude.toFixed(6),
      充电类型: c.kind,
    }));
  return page(rows, query, { source: "SIMULATION" });
}

/** 读模型由业务服务加载，HTTP控制层不直接访问文件仓库。 */
export async function simulationScope(tenantId: string, deptId: string) {
  return readDataset(tenantId, deptId);
}

/** 当前日口径使用数据集最后模拟日，不把历史记录冒充当前设备在线上报。 */
export function screen(scope: DatasetScope) {
  const { dataset } = scope;
  const visible = new Set(dataset.vehicles.map((v) => v.id));
  const facts = dataset.daily.filter(
    (row) => row.date === dataset.toDate && visible.has(row.vehicleId),
  );
  const running = dataset.vehicles.filter((v) => v.status === "行驶").length;
  const pending = pendingEvents(scope.events || []),
    alarmCounts = new Map<string, number>();
  for (const event of pending) {
    const id = String(event.vehicleId);
    alarmCounts.set(id, (alarmCounts.get(id) || 0) + 1);
  }
  const mileageKm = round(facts.reduce((sum, fact) => sum + fact.mileage, 0));
  const runtimeHours = round(
    facts.reduce((sum, fact) => sum + fact.drivingMinutes / 60, 0),
  );
  const averageSpeed = round(
    dataset.vehicles.reduce((sum, v) => sum + v.speed, 0) /
      Math.max(1, dataset.vehicles.length),
  );
  return {
    source: "SIMULATION",
    snapshotDate: dataset.toDate,
    at: dataset.vehicles[0]?.recordedAt,
    monitoring: {
      total: dataset.vehicles.length,
      online: dataset.vehicles.length,
      todayOnline: dataset.vehicles.length,
      running,
      offline: 0,
      parked: dataset.vehicles.length - running,
    },
    mileageKm,
    runtimeHours,
    averageSpeed,
    alarms: pending.length,
    alarmsByVehicle: Object.fromEntries(
      dataset.vehicles.map((v) => [v.id, alarmCounts.get(v.id) || 0]),
    ),
    operation: report(scope, "running", {
      page: 1,
      pageSize: 10,
      filters: { from: dataset.fromDate, to: dataset.toDate },
    }).summary,
  };
}

/** 回放一次只允许一辆车，最多读取该车36天事实；不返回整个全球数据集。 */
export async function playback(scope: DatasetScope, query: Query) {
  if (!query.filters.vehicleId) throw new SimulationQueryError("请选择车辆");
  const vehicle = selectVehicles(scope, query.filters)[0];
  if (!vehicle) return { points: [], stops: [], averageSpeed: 0, maxSpeed: 0 };
  const window = timeWindow(scope, query.filters);
  const samples = await readSamples(
    scope,
    vehicle,
    window.first,
    Math.max(0, window.last - window.first),
  );
  const stops: {
    startedAt: string;
    endedAt: string;
    durationSeconds: number;
    longitude: number;
    latitude: number;
  }[] = [];
  let stopped: number | null = null;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].speed === 0 && stopped === null) stopped = i;
    if (
      stopped !== null &&
      (samples[i].speed > 0 || i === samples.length - 1)
    ) {
      const start = samples[stopped],
        end = samples[i];
      stops.push({
        startedAt: new Date(start.at).toISOString(),
        endedAt: new Date(end.at).toISOString(),
        durationSeconds: Math.round((end.at - start.at) / 1000),
        longitude: start.longitude,
        latitude: start.latitude,
      });
      stopped = null;
    }
  }
  return {
    points: samples.map((s) => ({
      ...s,
      recordedAt: new Date(s.at).toISOString(),
      vehicleId: vehicle.id,
      source: "SIMULATION",
      drift: false,
    })),
    stops,
    averageSpeed: samples.length
      ? round(samples.reduce((sum, s) => sum + s.speed, 0) / samples.length)
      : 0,
    maxSpeed: Math.max(0, ...samples.map((s) => s.speed)),
  };
}

/** 固定功能白名单匹配，未知接口继续由原业务后端处理。 */
export function simulationPermission(endpoint: string) {
  if (endpoint === "/gbos2/monitor/query") return "gbos2:monitor:read";
  if (
    endpoint === "/gbos2/reports/screen" ||
    /^\/gbos2\/reports\/(energy|energy-analysis|air-usage|ac-temperature|charge|offline|today|running|alarm-stat|driving)\/query$/.test(
      endpoint,
    )
  )
    return "gbos2:report:read";
  if (
    endpoint === "/gbos2/telemetry/playback" ||
    Object.keys(signalSchemas).some(
      (system) => endpoint === `/gbos2/telemetry/signals/${system}/query`,
    )
  )
    return "gbos2:telemetry:read";
  return null;
}

/** 事件范围由同一日期解析器确定，大屏保留整个模拟期内尚未完成的待办。 */
export function eventFilters(
  scope: DatasetScope,
  query: Query,
  endpoint: string,
) {
  const filters =
    endpoint === "/gbos2/reports/screen"
      ? { from: scope.dataset.fromDate, to: scope.dataset.toDate }
      : query.filters;
  const window = timeWindow(scope, filters);
  return {
    ...filters,
    from: new Date(window.start).toISOString(),
    to: new Date(window.end).toISOString(),
  };
}

/** 控制层只分发用例；查询与投影不访问HTTP对象。 */
export async function simulationRead(
  scope: DatasetScope,
  endpoint: string,
  query: Query,
) {
  if (endpoint === "/gbos2/reports/screen") return screen(scope);
  if (endpoint === "/gbos2/monitor/query") return monitor(scope, query);
  if (endpoint === "/gbos2/telemetry/playback") return playback(scope, query);
  if (endpoint.includes("/signals/"))
    return rawPage(scope, query, endpoint.split("/")[4]);
  const name = endpoint.split("/")[3];
  if (name === "ac-temperature") return rawPage(scope, query);
  if (name === "charge") return chargeReport(scope, query);
  return report(scope, name, query);
}
