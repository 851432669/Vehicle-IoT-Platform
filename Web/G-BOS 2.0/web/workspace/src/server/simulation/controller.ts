import { NextRequest, NextResponse } from "next/server";
import {
  simulationPermission,
  simulationRead,
  simulationScope,
  businessQuery,
  eventFilters,
} from "./service";
import type { AccountIdentity } from "@/lib/access-policy";
import type { DatasetScope, Row } from "./types";
import { displayTimestamp } from "@/components/sites/gbos/beijing-time";

/** 本地模拟读适配：会话、功能权限和资产范围沿用可信业务后端，不接受客户端租户参数。 */
export async function localSimulation(
  request: NextRequest,
  endpoint: string,
  input: unknown,
  identity: AccountIdentity,
): Promise<NextResponse | null> {
  const permission = simulationPermission(endpoint);
  if (
    !permission ||
    process.env.GBOS2_SIMULATION_ENABLED !== "true" ||
    request.method !== "POST"
  )
    return null;
  const token = request.cookies.get("gbos2-session")?.value;
  if (!token)
    return NextResponse.json(
      { code: 401, message: "请先登录" },
      { status: 401 },
    );
  const origin = process.env.GBOS2_API_URL!.replace(/\/$/, "");
  const headers = {
    Authorization: "Bearer " + token,
    clientid: process.env.GBOS2_CLIENT_ID || "",
    "Content-Type": "application/json",
  };
  // 复用本次请求已经验证的身份，所有资产查询仍带当前会话。
  const permissions: string[] = identity.permissions || [];
  const can = (key: string) =>
    permissions.some(
      (value) => value === "*:*:*" || value === "*" || value === key,
    );
  if (!can(permission))
    return NextResponse.json(
      { code: 403, message: "无此功能权限" },
      { status: 403 },
    );
  const user = identity.user;
  const scope = await simulationScope(
    String(user.tenantId),
    String(user.deptId),
  );
  if (!scope) return null;
  if (endpoint !== "/gbos2/reports/screen") {
    const filters = businessQuery(input).filters;
    const from = filters.from ?? Object.entries(filters).find(([field]) => field.endsWith(":from"))?.[1];
    if (from && displayTimestamp(from).slice(0, 10) > scope.dataset.toDate) return null;
  }
  // 仍从原后端读取有权查看的资产集合，删除或重命名后的车辆不会残留在大屏与报表。
  const catalogPath = can("gbos2:monitor:read")
    ? "/gbos2/monitor/query"
    : can("gbos2:asset:read")
      ? "/gbos2/assets/vehicles/query"
      : null;
  if (!catalogPath) return null;
  const catalogResponse = await fetch(origin + catalogPath, {
    method: "POST",
    headers,
    body: JSON.stringify({ page: 1, pageSize: 200, filters: {} }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const catalog = await catalogResponse.json();
  if (!catalogResponse.ok || catalog.code !== 200)
    throw Error("无法读取当前授权车辆目录");
  const live = new Map<string, Record<string, unknown>>(
    catalog.data.rows.map((row: Record<string, unknown>) => [
      String(row.id || row._id),
      row,
    ]),
  );
  const hasReception = [...live.values()].some(row => row.lastReceivedAt);
  if (hasReception && endpoint === "/gbos2/monitor/query" && catalogPath === endpoint) {
    const query = businessQuery(input);
    if (query.page === 1 && query.pageSize === 200 && !Object.keys(query.filters).length) {
      return NextResponse.json(catalog, { headers: { "Cache-Control": "private, no-store" } });
    }
  }
  // 当前监控和信号读取接收事实；历史模拟报表继续保留原数据，不被单次联调清空。
  const receptionView=endpoint==="/gbos2/monitor/query"||endpoint==="/gbos2/reports/screen"||endpoint.startsWith("/gbos2/telemetry/signals/");
  if(receptionView&&hasReception) return null;
  const vehicles = scope.dataset.vehicles
    .filter((v) => live.has(v.id))
    .map((v) => {
      const row = live.get(v.id)!;
      return {
        ...v,
        name: String(row.name || row.车牌号),
        group: String(row.group || row.组织名称),
        terminal: String(row.terminal || row.终端号 || v.terminal),
        favorite: Boolean(row.favorite),
        customGroup: String(row.customGroup || ""),
      };
    });
  const visible: DatasetScope = {
    ...scope,
    dataset: { ...scope.dataset, vehicles },
  };
  const query =
    endpoint === "/gbos2/reports/screen"
      ? { page: 1, pageSize: 200, filters: {} }
      : businessQuery(input);
  if (
    endpoint === "/gbos2/reports/screen" ||
    /\/reports\/(alarm-stat|driving)\/query$/.test(endpoint)
  ) {
    // 无事件明细权限的账号交由原后端按原权限提供聚合，不擅自扩大权限。
    if (!can("gbos2:alarm:list")) return null;
    const filters = eventFilters(visible, query, endpoint),
      events: Row[] = [];
    for (let page = 1; ; page++) {
      const response = await fetch(origin + "/gbos2/events/query", {
        method: "POST",
        headers,
        body: JSON.stringify({ page, pageSize: 200, filters }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok || result.code !== 200)
        throw Error("无法读取当前车队报警");
      if (result.data.total > 20000)
        throw Error("报警超过20000条，请缩小日期范围");
      events.push(...result.data.rows);
      if (result.data.rows.length === 0 || events.length >= result.data.total)
        break;
    }
    const ids = new Set(vehicles.map((v) => v.id));
    visible.events = events.filter((e) => ids.has(String(e.vehicleId)));
  }
  return NextResponse.json(
    { code: 200, data: await simulationRead(visible, endpoint, query) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
