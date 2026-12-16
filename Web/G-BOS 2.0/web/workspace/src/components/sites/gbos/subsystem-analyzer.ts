import signalSchemas from "@/server/simulation/signals.json";
import rawSignalDictionary from "./signal-dictionary.json";
import { telemetryTime } from "./beijing-time";

export type SemanticType =
  | "fault_code"
  | "definition_state"
  | "continuous_trend"
  | "cumulative_counter";

export interface FaultCodeEntry {
  code: string;
  level: string;
  description: string;
}

export interface SignalDefinition {
  semanticType: SemanticType;
  unit?: string;
  range?: string;
  canId?: string;
  parseType?: string;
  description?: string;
  valueMap?: Record<string, string>;
}

interface SignalDictionaryData {
  faultCodes: Record<string, FaultCodeEntry>;
  signals: Record<string, SignalDefinition>;
}

const signalDictionary = rawSignalDictionary as SignalDictionaryData;

export interface SubsystemOption {
  path: string;
  label: string;
  fields: string[];
}

export interface VehicleMetrics {
  count: number;
  first: number;
  last: number;
  delta: number;
  min: number;
  max: number;
  avg: number;
  minAt: number;
  maxAt: number;
  skipped: number;
  motion: ReturnType<typeof describeSignalMotion>;
}

export interface NumericSignalStat {
  vehicleMetrics?: Record<string, VehicleMetrics>;
  field: string;
  semanticType?: SemanticType;
  unit?: string;
  protocolRange?: string;
  description?: string;
  count: number;
  first: number;
  last: number;
  delta: number;
  min: number;
  max: number;
  avg: number;
  range: number;
  distinctCount?: number;
  transitions?: number;
  topValues?: StateValueEntry[];
  series?: SignalTimelinePoint[];
  representativeVehicle?: string;
  motion?: ReturnType<typeof describeSignalMotion>;
}

export interface StateValueEntry {
  value: string;
  decodedLabel?: string;
  count: number;
}

export interface StateSignalStat {
  field: string;
  semanticType?: SemanticType;
  description?: string;
  valueMap?: Record<string, string>;
  protocolRange?: string;
  count: number;
  distinctCount: number;
  transitions?: number;
  topValues: StateValueEntry[];
}

export interface FaultCodeOccurrence {
  rawValue: string;
  normalizedCode: string;
  isNormal: boolean;
  level?: string;
  description: string;
  count: number;
  vehicles: string[];
}

export interface FaultSignalStat {
  field: string;
  description?: string;
  totalSamples: number;
  faultSamples: number;
  distinctFaultCodes: number;
  occurrences: FaultCodeOccurrence[];
}

export interface CumulativeSignalStat {
  vehicleMetrics?: Record<string, VehicleMetrics>;
  representativeVehicle?: string;
  field: string;
  unit?: string;
  description?: string;
  count: number;
  first: number;
  last: number;
  increment: number;
  min: number;
  max: number;
  series?: SignalTimelinePoint[];
}

export interface SignalTimelinePoint {
  time: string;
  vehicleId: string;
  plateNo: string;
  value: number | string;
  decodedValue?: string;
  faultLevel?: string;
  isFault?: boolean;
}

export interface SubsystemAnalysis {
  sampleQuality?: {
    version: string; input: number; usable: number; invalid: number; duplicates: number; outOfOrder: number;
  };
  system: string;
  sampleCount: number;
  sampledVehicleCount?: number;
  targetVehicleCount?: number;
  filteredTransientCount?: number;
  availableFields: string[];
  numericSignals: NumericSignalStat[];
  stateSignals: StateSignalStat[];
  faultCodeSignals?: FaultSignalStat[];
  cumulativeSignals?: CumulativeSignalStat[];
  focusedSignal?: {
    field: string;
    kind: "numeric" | "state" | "fault_code" | "cumulative";
    semanticType?: SemanticType;
    definition?: SignalDefinition;
    points: SignalTimelinePoint[];
    stats?: NumericSignalStat | StateSignalStat | FaultSignalStat | CumulativeSignalStat;
  };
  rawRows?: Record<string, unknown>[];
}

const META_KEYS = new Set(["_id", "vehicleId", "车牌号", "生产序号", "数据时间", "source"]);
const SKIP_FIELDS = new Set(["序号", "车牌号", "生产序号", "数据时间"]);

export const SUBSYSTEM_OPTIONS: SubsystemOption[] = Object.entries(
  signalSchemas as Record<string, { title: string; columns: string[] }>,
).map(([path, schema]) => ({
  path,
  label: schema.title,
  fields: (schema.columns || []).filter(col => !SKIP_FIELDS.has(col)),
}));

function parseNumeric(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

/** 根据列名获取信号语义分类与协议定义元数据（未收录列名做启发式兜底）。 */
export function getSignalDefinition(field: string): SignalDefinition {
  const exact = signalDictionary.signals[field];
  if (exact) return exact;

  // 启发式兜底（防止协议变体或额外列被误判为变化曲线）
  if (/故障码|故障代码|DTC/i.test(field)) {
    return { semanticType: "fault_code", description: "故障码字段 · 仅查定义解释，不做数值变化曲线" };
  }
  if (/累计|总里程|总时间|单次充电电量|小计油耗/.test(field)) {
    return { semanticType: "cumulative_counter", description: "累计计数器 · 看起止累计与净增量" };
  }
  if (/状态|标志|开关|挡位|档位|模式|生命帧|版本号|日期|序列号|个数|编号|VIN|报警|使能|请求|信号|故障等级|等级/.test(field)) {
    return { semanticType: "definition_state", description: "状态/枚举/配置定义 · 看字典解释与状态分布" };
  }
  return { semanticType: "continuous_trend" };
}

export function isPhysicalOutlier(field: string, value: number): boolean {
  if (!Number.isFinite(value)) return true;
  // 0xFFFF 上电瞬态占位值（电压 6553.5 V / 电流 5553.5 A 等）
  if (Math.abs(value - 6553.5) < 0.05 || Math.abs(value - 5553.5) < 0.05) return true;
  if (field.includes("电压") && !field.includes("单体")) {
    return value < 0 || value > 1200;
  }
  if (field.includes("电流")) {
    return Math.abs(value) > 2500;
  }
  if (field.includes("车速")) {
    return value < 0 || value > 250;
  }
  return false;
}

/** 语义分组标签（用于下拉选项与界面标签）。 */
export function getSemanticLabel(type: SemanticType): string {
  switch (type) {
    case "fault_code":
      return "故障码 · 只看定义";
    case "cumulative_counter":
      return "累计计数 · 看增量";
    case "definition_state":
      return "状态/枚举 · 看定义";
    case "continuous_trend":
      return "连续物理量 · 看变化";
  }
}

export interface DecodedFaultCode {
  rawValue: string;
  normalizedCode: string;
  isNormal: boolean;
  level?: string;
  description: string;
  matchedDictionary: boolean;
}

export function parseFaultCodeNumber(raw: unknown): number | null {
  const rawStr = raw == null ? "" : String(raw).trim();
  if (!rawStr) return null;
  if (/^0x[0-9a-f]+$/i.test(rawStr)) return Number.parseInt(rawStr, 16);
  if (/^16#[0-9a-f]+$/i.test(rawStr)) return Number.parseInt(rawStr.slice(3), 16);
  if (/^-?\d+(\.0+)?$/.test(rawStr)) return Math.trunc(Number(rawStr));
  if (/^[0-9a-f]{1,6}$/i.test(rawStr) && /[a-f]/i.test(rawStr)) {
    return Number.parseInt(rawStr, 16);
  }
  return null;
}

/** 生成 10 进制与 16 进制互转等价故障码清单，解决原站 16 进制（0x044E）与协议库 10 进制（01102）不一致问题。 */
export function faultCodeVariants(raw: unknown): string[] {
  const rawStr = raw == null ? "" : String(raw).trim();
  if (!rawStr) return [];
  const head = rawStr.split(/\s+/)[0] || rawStr;
  const set = new Set<string>([rawStr, head, head.toLowerCase(), head.toUpperCase()]);
  const num = parseFaultCodeNumber(head);
  if (num !== null && Number.isFinite(num) && num >= 0) {
    const dec = String(num);
    const dec5 = dec.padStart(5, "0");
    const hexRaw = num.toString(16);
    const hex4 = hexRaw.padStart(4, "0");
    const hex2 = hexRaw.padStart(2, "0");
    set.add(dec5);
    set.add(dec);
    for (const h of [hexRaw, hexRaw.toUpperCase(), hex4, hex4.toUpperCase(), hex2, hex2.toUpperCase()]) {
      set.add(`0x${h.toLowerCase()}`);
      set.add(`0x${h.toUpperCase()}`);
    }
  }
  return [...set];
}

/** 将原始故障码（如 1101、"01101"、"0x044D"、0、"无故障"）标准化并查询 n8n 整车故障字典。 */
export function lookupFaultCode(raw: unknown, fallbackDescription?: string): DecodedFaultCode {
  const rawStr = raw == null ? "" : String(raw).trim();
  if (
    !rawStr ||
    rawStr === "—" ||
    rawStr === "-" ||
    rawStr === "无" ||
    rawStr === "无故障" ||
    rawStr === "正常" ||
    rawStr === "未模拟"
  ) {
    return {
      rawValue: rawStr || "0",
      normalizedCode: "00000",
      isNormal: true,
      level: "正常",
      description: "无故障（当前信号正常）",
      matchedDictionary: true,
    };
  }

  const decimalCandidate = parseFaultCodeNumber(rawStr);

  if (decimalCandidate === 0) {
    return {
      rawValue: rawStr,
      normalizedCode: "00000",
      isNormal: true,
      level: "正常",
      description: "无故障（码值 0）",
      matchedDictionary: true,
    };
  }

  const candidates = faultCodeVariants(rawStr);

  for (const cand of candidates) {
    const entry = signalDictionary.faultCodes[cand];
    if (entry) {
      return {
        rawValue: rawStr,
        normalizedCode: entry.code,
        isNormal: false,
        level: entry.level,
        description: entry.description,
        matchedDictionary: true,
      };
    }
  }

  return {
    rawValue: rawStr,
    normalizedCode: decimalCandidate !== null && decimalCandidate > 0 ? String(decimalCandidate).padStart(5, "0") : rawStr,
    isNormal: false,
    description:
      fallbackDescription ||
      "整车厂 n8n 通用故障字典未收录该分总成码（如发动机 P/SPN 码或厂商私有码），请核对对应分总成手册。",
    matchedDictionary: false,
  };
}

/** 使用协议等值字典将枚举数值解码为中文含义（如 "1" -> "1 (打开)"）。 */
export function decodeStateValue(field: string, rawVal: unknown): string {
  const rawStr = rawVal == null ? "" : String(rawVal).trim();
  if (!rawStr) return "—";
  const def = getSignalDefinition(field);
  const valueMap = def.valueMap;
  if (!valueMap) return rawStr;

  if (valueMap[rawStr]) {
    return `${rawStr}（${valueMap[rawStr]}）`;
  }
  if (/^-?\d+\.0+$/.test(rawStr)) {
    const intKey = String(Math.trunc(Number(rawStr)));
    if (valueMap[intKey]) {
      return `${intKey}（${valueMap[intKey]}）`;
    }
  }
  return rawStr;
}

/** 汇总一列故障码采样为故障码定义统计。 */
function buildFaultStatFromSamples(
  field: string,
  samples: { raw: unknown; plateNo: string }[],
): FaultSignalStat {
  const def = getSignalDefinition(field);
  const byCode = new Map<string, { decoded: DecodedFaultCode; count: number; vehicles: Set<string> }>();
  let faultSamples = 0;

  for (const s of samples) {
    const decoded = lookupFaultCode(s.raw, def.description);
    if (!decoded.isNormal) faultSamples++;
    const key = decoded.isNormal ? "00000" : decoded.normalizedCode;
    const cur = byCode.get(key) || { decoded, count: 0, vehicles: new Set<string>() };
    cur.count++;
    if (s.plateNo) cur.vehicles.add(s.plateNo);
    byCode.set(key, cur);
  }

  const occurrences: FaultCodeOccurrence[] = [...byCode.values()]
    .sort((a, b) => {
      // 非正常故障码永远排在「无故障」前面
      if (a.decoded.isNormal !== b.decoded.isNormal) return a.decoded.isNormal ? 1 : -1;
      return b.count - a.count;
    })
    .map(item => ({
      rawValue: item.decoded.rawValue,
      normalizedCode: item.decoded.normalizedCode,
      isNormal: item.decoded.isNormal,
      level: item.decoded.level,
      description: item.decoded.description,
      count: item.count,
      vehicles: [...item.vehicles],
    }));

  return {
    field,
    description: def.description,
    totalSamples: samples.length,
    faultSamples,
    distinctFaultCodes: occurrences.filter(o => !o.isNormal).length,
    occurrences,
  };
}

/** 单车内比较真实相邻时刻。长缺口和同秒重复值不用于推断变化率。 */
export function motionGapLimit(ordered: { ts: number }[]) {
  const intervals = ordered.slice(1).map((p, i) => p.ts - ordered[i].ts).sort((a, b) => a - b);
  const median = intervals[Math.floor((intervals.length - 1) / 2)] ?? 0;
  return Math.min(20 * 60_000, Math.max(2_000, 4 * median));
}

export function describeSignalMotion(points: { ts: number; value: number }[], gapLimit?: number) {
  const ordered = [...new Map(points.filter(p => Number.isFinite(p.ts) && Number.isFinite(p.value)).map(p => [p.ts, p])).values()]
    .sort((a, b) => a.ts - b.ts);
  const threshold = gapLimit ?? motionGapLimit(ordered);
  let up = 0, down = 0, compared = 0, variation = 0, rate: number | null = null;
  let largestStep: { delta: number; at: number } | null = null;
  for (let i = 1; i < ordered.length; i++) {
    const previous = ordered[i - 1], current = ordered[i];
    const elapsed = current.ts - previous.ts;
    if (elapsed > threshold) continue;
    const delta = current.value - previous.value;
    compared++;
    up += Number(delta > 0);
    down += Number(delta < 0);
    variation += Math.abs(delta);
    rate = Math.max(rate ?? 0, Math.abs(delta) * 60_000 / elapsed);
    if (delta !== 0 && (!largestStep || Math.abs(delta) > Math.abs(largestStep.delta))) {
      largestStep = { delta: Number(delta.toFixed(2)), at: current.ts };
    }
  }
  return {
    variation: compared ? Number(variation.toFixed(2)) : null,
    ratePerMinute: rate === null ? null : Number(rate.toFixed(2)),
    trend: !compared ? "观测不足" : up && down ? "有升有降" : up ? "单调上升" : down ? "单调下降" : "平稳",
    largestStep,
  };
}

function representativeSeries(pts: SignalTimelinePoint[]) {
  const seriesByVehicle = new Map<string, { plateNo: string; pts: { ts: number; value: number }[] }>();
  for (const pt of pts) {
    const ts = telemetryTime(pt.time);
    if (!Number.isFinite(ts)) continue;
    const vehicle = pt.vehicleId || pt.plateNo;
    if (!vehicle) continue;
    const entry = seriesByVehicle.get(vehicle) ?? { plateNo: pt.plateNo || vehicle, pts: [] };
    entry.pts.push({ ts, value: Number(pt.value) });
    seriesByVehicle.set(vehicle, entry);
  }
  return [...seriesByVehicle.entries()].sort(([a,x],[b,y]) => y.pts.length - x.pts.length || (a < b ? -1 : a > b ? 1 : 0))[0]?.[1];
}

/** 在前端对子系统采样行做语义感知聚合：连续量算变化趋势、故障码查 n8n 词典、枚举查协议定义。 */
export function analyzeSubsystemRows(
  rows: Record<string, unknown>[],
  system: string,
  signalField?: string,
): SubsystemAnalysis {
  const latest = new Map<string, number>();
  const seen = new Map<string, Set<number>>();
  const sampleQuality = { version: "0.11.0", input: rows.length, usable: 0, invalid: 0, duplicates: 0, outOfOrder: 0 };
  const sorted = rows.flatMap(row => {
    const time = telemetryTime(row.数据时间 ?? row.recordedAt);
    const id = String(row.vehicleId || row.车牌号 || "").trim();
    if (!Number.isFinite(time) || !id) {
      sampleQuality.invalid++;
      return [];
    }
    const times = seen.get(id) ?? new Set<number>();
    if (times.has(time)) {
      sampleQuality.duplicates++;
      return [];
    }
    times.add(time);
    seen.set(id, times);
    if (time < (latest.get(id) ?? -Infinity)) sampleQuality.outOfOrder++;
    else latest.set(id, time);
    sampleQuality.usable++;
    return [{ row, time }];
  }).sort((a, b) => a.time - b.time).map(entry => entry.row);
  const availableFields = new Set<string>();
  const continuousSamples = new Map<string, SignalTimelinePoint[]>();
  const cumulativeSamples = new Map<string, SignalTimelinePoint[]>();
  const stateSamples = new Map<string, { text: string; time: string; vehicleId: string; plateNo: string }[]>();
  const faultSamplesMap = new Map<string, { raw: unknown; time: string; vehicleId: string; plateNo: string }[]>();
  let filteredTransientCount = 0;

  for (const row of sorted) {
    const time = String(row.数据时间 ?? row.recordedAt ?? "");
    const vehicleId = String(row.vehicleId || row.车牌号 || "");
    const plateNo = String(row.车牌号 || vehicleId);
    for (const [key, val] of Object.entries(row)) {
      if (META_KEYS.has(key) || val == null) continue;
      const text = String(val).trim();
      if (!text || text === "—" || text === "未模拟") continue;
      availableFields.add(key);

      const def = getSignalDefinition(key);
      if (def.semanticType === "fault_code") {
        const list = faultSamplesMap.get(key) || [];
        list.push({ raw: val, time, vehicleId, plateNo });
        faultSamplesMap.set(key, list);
      } else if (def.semanticType === "cumulative_counter") {
        const num = parseNumeric(val);
        if (num !== null) {
          const list = cumulativeSamples.get(key) || [];
          list.push({ time, vehicleId, plateNo, value: Number(num.toFixed(2)) });
          cumulativeSamples.set(key, list);
        } else {
          const list = stateSamples.get(key) || [];
          list.push({ text, time, vehicleId, plateNo });
          stateSamples.set(key, list);
        }
      } else if (def.semanticType === "definition_state") {
        const normalizedText = /^-?\d+\.0+$/.test(text) ? String(Math.trunc(Number(text))) : text;
        const list = stateSamples.get(key) || [];
        list.push({ text: normalizedText, time, vehicleId, plateNo });
        stateSamples.set(key, list);
      } else {
        const num = parseNumeric(val);
        if (num !== null) {
          if (isPhysicalOutlier(key, num)) {
            filteredTransientCount++;
            continue;
          }
          const list = continuousSamples.get(key) || [];
          list.push({ time, vehicleId, plateNo, value: Number(num.toFixed(2)) });
          continuousSamples.set(key, list);
        } else {
          const list = stateSamples.get(key) || [];
          list.push({ text, time, vehicleId, plateNo });
          stateSamples.set(key, list);
        }
      }
    }
  }

  const numericSignals: NumericSignalStat[] = [];
  for (const [field, pts] of continuousSamples.entries()) {
    if (!pts.length) continue;
    const def = getSignalDefinition(field);
    const representative = representativeSeries(pts);
    const first = representative?.pts[0].value ?? Number(pts[0].value);
    const last = representative?.pts.at(-1)?.value ?? first;
    let min = Infinity,
      max = -Infinity,
      sum = 0;
    for (const pt of pts) {
      const v = Number(pt.value);
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
    }
    numericSignals.push({
      field,
      semanticType: "continuous_trend",
      unit: def.unit,
      protocolRange: def.range,
      description: def.description,
      count: pts.length,
      first: Number(first.toFixed(2)),
      last: Number(last.toFixed(2)),
      delta: Number((last - first).toFixed(2)),
      min: Number(min.toFixed(2)),
      max: Number(max.toFixed(2)),
      avg: Number((sum / pts.length).toFixed(2)),
      range: Number((max - min).toFixed(2)),
      series: pts,
      ...(representative ? { representativeVehicle: representative.plateNo, motion: describeSignalMotion(representative.pts) } : {}),
    });
  }
  numericSignals.sort((a, b) => Math.abs(b.range) - Math.abs(a.range));

  const cumulativeSignals: CumulativeSignalStat[] = [];
  for (const [field, pts] of cumulativeSamples.entries()) {
    if (!pts.length) continue;
    const def = getSignalDefinition(field);
    const representative = representativeSeries(pts);
    if (!representative) continue;
    const first = representative.pts[0].value;
    const last = representative.pts.at(-1)!.value;
    let min = Infinity,
      max = -Infinity;
    for (const pt of pts) {
      const v = Number(pt.value);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    cumulativeSignals.push({
      representativeVehicle: representative.plateNo,
      field,
      unit: def.unit,
      description: def.description,
      count: pts.length,
      first: Number(first.toFixed(2)),
      last: Number(last.toFixed(2)),
      increment: Number((last - first).toFixed(2)),
      min: Number(min.toFixed(2)),
      max: Number(max.toFixed(2)),
      series: pts,
    });
  }
  cumulativeSignals.sort((a, b) => Math.abs(b.increment) - Math.abs(a.increment));

  const faultCodeSignals: FaultSignalStat[] = [];
  for (const [field, samples] of faultSamplesMap.entries()) {
    faultCodeSignals.push(buildFaultStatFromSamples(field, samples));
  }
  faultCodeSignals.sort((a, b) => b.faultSamples - a.faultSamples || b.distinctFaultCodes - a.distinctFaultCodes);

  const stateSignals: StateSignalStat[] = [];
  for (const [field, vals] of stateSamples.entries()) {
    const def = getSignalDefinition(field);
    const counts = new Map<string, number>();
    let transitions = 0;
    const previousByVehicle = new Map<string, string>();
    for (const v of vals) {
      counts.set(v.text, (counts.get(v.text) || 0) + 1);
      const previous = previousByVehicle.get(v.vehicleId);
      if (previous !== undefined && previous !== v.text) transitions++;
      previousByVehicle.set(v.vehicleId, v.text);
    }
    const topValues: StateValueEntry[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([value, count]) => {
        const decoded = decodeStateValue(field, value);
        return {
          value,
          decodedLabel: decoded !== value ? decoded : undefined,
          count,
        };
      });
    stateSignals.push({
      field,
      semanticType: def.semanticType,
      description: def.description,
      valueMap: def.valueMap,
      protocolRange: def.range,
      count: vals.length,
      distinctCount: counts.size,
      transitions,
      topValues,
    });
  }
  stateSignals.sort((a, b) => (b.transitions ?? 0) - (a.transitions ?? 0) || b.distinctCount - a.distinctCount);

  // 自动聚焦优先级：有真实非零故障的故障码 > 高波动连续物理量 > 跳变状态 > 累计量
  const activeFaultField = faultCodeSignals.find(f => f.faultSamples > 0)?.field;
  const targetField =
    (signalField && availableFields.has(signalField) ? signalField : "") ||
    activeFaultField ||
    numericSignals[0]?.field ||
    stateSignals[0]?.field ||
    cumulativeSignals[0]?.field ||
    faultCodeSignals[0]?.field ||
    "";

  let focusedSignal: SubsystemAnalysis["focusedSignal"];
  if (targetField) {
    const def = getSignalDefinition(targetField);
    if (faultSamplesMap.has(targetField)) {
      const pts: SignalTimelinePoint[] = (faultSamplesMap.get(targetField) || []).map(item => {
        const d = lookupFaultCode(item.raw, def.description);
        return {
          time: item.time,
          vehicleId: item.vehicleId,
          plateNo: item.plateNo,
          value: d.isNormal ? "0" : d.normalizedCode,
          decodedValue: d.isNormal ? "无故障" : `${d.normalizedCode} · ${d.description}`,
          faultLevel: d.level,
          isFault: !d.isNormal,
        };
      });
      focusedSignal = {
        field: targetField,
        kind: "fault_code",
        semanticType: "fault_code",
        definition: def,
        points: pts,
        stats: faultCodeSignals.find(s => s.field === targetField),
      };
    } else if (cumulativeSamples.has(targetField)) {
      focusedSignal = {
        field: targetField,
        kind: "cumulative",
        semanticType: "cumulative_counter",
        definition: def,
        points: cumulativeSamples.get(targetField) || [],
        stats: cumulativeSignals.find(s => s.field === targetField),
      };
    } else if (continuousSamples.has(targetField)) {
      focusedSignal = {
        field: targetField,
        kind: "numeric",
        semanticType: "continuous_trend",
        definition: def,
        points: continuousSamples.get(targetField) || [],
        stats: numericSignals.find(s => s.field === targetField),
      };
    } else {
      const rawList = stateSamples.get(targetField) || [];
      const points: SignalTimelinePoint[] = rawList.map(item => ({
        time: item.time,
        vehicleId: item.vehicleId,
        plateNo: item.plateNo,
        value: item.text,
        decodedValue: decodeStateValue(targetField, item.text),
      }));
      focusedSignal = {
        field: targetField,
        kind: "state",
        semanticType: def.semanticType,
        definition: def,
        points,
        stats: stateSignals.find(s => s.field === targetField),
      };
    }
  }

  return {
    system,
    sampleQuality,
    sampleCount: sorted.length,
    sampledVehicleCount: new Set(sorted.map(row => String(row.vehicleId || "")).filter(Boolean)).size,
    filteredTransientCount,
    availableFields: [...availableFields],
    numericSignals: numericSignals.slice(0, 18),
    stateSignals: stateSignals.slice(0, 18),
    faultCodeSignals,
    cumulativeSignals,
    focusedSignal,
    rawRows: rows,
  };
}

/** 对 Java 后端返回的 subsystemAnalysis 按列语义字典再分类与字典增强（移除被后端误当作连续曲线的故障码与状态字）。 */
export function enrichSubsystemAnalysis(analysis?: SubsystemAnalysis | null): SubsystemAnalysis | undefined {
  if (!analysis) return undefined;
  // 若已由前端 analyzeSubsystemRows 构建或已增强过，则保留原结果
  if (analysis.faultCodeSignals !== undefined && analysis.cumulativeSignals !== undefined) {
    return analysis;
  }

  const continuous: NumericSignalStat[] = [];
  const cumulative: CumulativeSignalStat[] = [...(analysis.cumulativeSignals || [])];
  const faultCodes: FaultSignalStat[] = [...(analysis.faultCodeSignals || [])];
  const states: StateSignalStat[] = [];

  const numericSignals = [...(analysis.numericSignals || [])];
  const focusedNumeric = analysis.focusedSignal;
  if (focusedNumeric?.kind === "numeric" && focusedNumeric.stats && "range" in focusedNumeric.stats &&
      !numericSignals.some(sig => sig.field === focusedNumeric.field)) {
    numericSignals.push(focusedNumeric.stats);
  }

  for (const sig of numericSignals) {
    const def = getSignalDefinition(sig.field);
    if (def.semanticType === "fault_code") {
      // 若焦点正好是此字段，用真实点位；否则用起止最值恢复可见故障码
      const focusedMatches = analysis.focusedSignal?.field === sig.field ? analysis.focusedSignal.points : [];
      const samples = focusedMatches.length
        ? focusedMatches.map(p => ({ raw: p.value, plateNo: p.plateNo }))
        : [sig.first, sig.last, sig.min, sig.max].map(v => ({ raw: v, plateNo: "" }));
      faultCodes.push(buildFaultStatFromSamples(sig.field, samples));
    } else if (def.semanticType === "cumulative_counter") {
      cumulative.push({
        field: sig.field,
        unit: def.unit,
        description: def.description,
        count: sig.count,
        first: sig.first,
        last: sig.last,
        increment: sig.delta,
        vehicleMetrics: sig.vehicleMetrics,
        representativeVehicle: sig.representativeVehicle,
        min: sig.min,
        max: sig.max,
        series: sig.series,
      });
    } else if (def.semanticType === "definition_state") {
      states.push({
        field: sig.field,
        semanticType: "definition_state",
        description: def.description,
        valueMap: def.valueMap,
        protocolRange: def.range,
        count: sig.count,
        distinctCount: sig.distinctCount ?? 0,
        transitions: sig.transitions,
        topValues: (sig.topValues ?? []).map(({ value, count }) => ({
          value,
          decodedLabel: decodeStateValue(sig.field, value),
          count,
        })),
      });
    } else {
      continuous.push({
        ...sig,
        semanticType: "continuous_trend",
        unit: def.unit,
        protocolRange: def.range,
        description: def.description,
        range: typeof sig.range === "number" ? sig.range : Number((Number(sig.max) - Number(sig.min)).toFixed(2)),
        series: sig.series,
      });
    }
  }

  for (const st of analysis.stateSignals || []) {
    const def = getSignalDefinition(st.field);
    if (def.semanticType === "fault_code") {
      const focusedMatches = analysis.focusedSignal?.field === st.field ? analysis.focusedSignal.points : [];
      const samples = focusedMatches.length
        ? focusedMatches.map(p => ({ raw: p.value, plateNo: p.plateNo }))
        : st.topValues.flatMap(tv => Array.from({ length: Math.max(1, Math.min(tv.count, 5)) }, () => ({ raw: tv.value, plateNo: "" })));
      faultCodes.push(buildFaultStatFromSamples(st.field, samples));
    } else {
      states.push({
        ...st,
        semanticType: def.semanticType,
        description: def.description,
        valueMap: def.valueMap,
        protocolRange: def.range,
        topValues: (st.topValues || []).map(tv => ({
          ...tv,
          decodedLabel: decodeStateValue(st.field, tv.value),
        })),
      });
    }
  }

  faultCodes.sort((a, b) => b.faultSamples - a.faultSamples || b.distinctFaultCodes - a.distinctFaultCodes);
  cumulative.sort((a, b) => Math.abs(b.increment) - Math.abs(a.increment));
  states.sort((a, b) => (b.transitions ?? 0) - (a.transitions ?? 0));

  let focused = analysis.focusedSignal;
  if (focused?.field) {
    const def = getSignalDefinition(focused.field);
    if (def.semanticType === "fault_code") {
      focused = {
        field: focused.field,
        kind: "fault_code",
        semanticType: "fault_code",
        definition: def,
        points: (focused.points || []).map(p => {
          const d = lookupFaultCode(p.value, def.description);
          return {
            ...p,
            value: d.isNormal ? "0" : d.normalizedCode,
            decodedValue: d.isNormal ? "无故障" : `${d.normalizedCode} · ${d.description}`,
            faultLevel: d.level,
            isFault: !d.isNormal,
          };
        }),
        stats: faultCodes.find(f => f.field === focused?.field),
      };
    } else if (def.semanticType === "cumulative_counter") {
      const cumMatch = cumulative.find(c => c.field === focused?.field);
      focused = {
        ...focused,
        kind: "cumulative",
        semanticType: "cumulative_counter",
        definition: def,
        points: focused.points?.length ? focused.points : cumMatch?.series || [],
        stats: cumMatch || focused.stats,
      };
    } else if (def.semanticType === "definition_state") {
      focused = {
        ...focused,
        kind: "state",
        semanticType: "definition_state",
        definition: def,
        points: (focused.points || []).map(p => ({
          ...p,
          decodedValue: decodeStateValue(focused!.field, p.value),
        })),
        stats: states.find(s => s.field === focused?.field) || focused.stats,
      };
    } else {
      const numMatch = continuous.find(n => n.field === focused?.field);
      focused = {
        ...focused,
        kind: "numeric",
        semanticType: "continuous_trend",
        definition: def,
        points: focused.points?.length ? focused.points : numMatch?.series || [],
        stats: numMatch || focused.stats,
      };
    }
  }

  return {
    ...analysis,
    numericSignals: continuous,
    stateSignals: states,
    faultCodeSignals: faultCodes,
    cumulativeSignals: cumulative,
    focusedSignal: focused,
  };
}
