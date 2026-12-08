import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { accountRepository, BackendError } from "@/server/accounts/repository";
import { requestIdentity } from "@/server/auth/access";
import { beijingDate } from "@/components/sites/gbos/beijing-time";
import { subsystemPathByName } from "@/lib/original-signal-systems";

export const runtime = "nodejs";

const priorityReports = new Set(["running", "alarm-events", "offline"]);
const dailyReports = new Set(["energy", "charge", "fault", "alarm-stat"]);
const maxWorkbookBytes = 8 * 1024 * 1024;
type Day = { kind: string; date: string; rows: number };
type Receipt = { rows: number; addedDays: number; existingDays: number };
type LinkedVehicle = { vehicleId: string; plateNo: string; sourcePlateNo?: string; externalId: string; orgPath: string; terminalNo: string };
type SignalCoverage = { vehicleId: string; date: string; confirmedSystems?: Record<string, number> };
type SignalBlock = {
  systemName: string; minuteEpoch: number; secondIndexB64: string; payloadB64: string; rowCount: number;
};
let signalWriteTail: Promise<unknown> = Promise.resolve();

function responseError(status: number, message: string, headers?: HeadersInit) {
  return NextResponse.json({ code: status, message }, { status, headers });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSignalChunk(value: unknown, externalVehicleId: number, day: string, systems: string[]) {
  if (!isRecord(value)) return null;
  const returnedSystems = value.systems;
  if (value.externalVehicleId !== externalVehicleId || value.day !== day ||
      !Array.isArray(returnedSystems) || returnedSystems.length !== systems.length ||
      systems.some(name => !returnedSystems.includes(name)) ||
      typeof value.totalRows !== "number" || !Number.isSafeInteger(value.totalRows) ||
      value.totalRows < 0 || value.totalRows > 200_000 || !Array.isArray(value.blocks)) return null;
  const blocks: SignalBlock[] = [];
  let rowCount = 0;
  for (const block of value.blocks) {
    if (!isRecord(block) || typeof block.systemName !== "string" || !systems.includes(block.systemName) ||
        typeof block.minuteEpoch !== "number" || !Number.isSafeInteger(block.minuteEpoch) ||
        typeof block.secondIndexB64 !== "string" || !block.secondIndexB64 ||
        typeof block.payloadB64 !== "string" || !block.payloadB64 ||
        typeof block.rowCount !== "number" || !Number.isSafeInteger(block.rowCount) || block.rowCount < 1) return null;
    rowCount += block.rowCount;
    blocks.push({
      systemName: block.systemName, minuteEpoch: block.minuteEpoch, secondIndexB64: block.secondIndexB64,
      payloadB64: block.payloadB64, rowCount: block.rowCount,
    });
  }
  return rowCount === value.totalRows ? { totalRows: value.totalRows, blocks } : null;
}

async function collectorHealth(port: number, signal: AbortSignal) {
  const health = await fetch(`http://127.0.0.1:${port}/api/health`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(3_000)]),
  });
  const value: unknown = await health.json();
  return health.ok && isRecord(value) && value.service === "gbos-export-studio" ? value : null;
}

async function collectorCapability(port: number, capability: string, signal: AbortSignal) {
  try {
    const value = await collectorHealth(port, signal);
    if (value?.[capability] === true) return null;
    return responseError(502, "当前运行的桌面工具不支持所选同步功能，请重新打开最新版工具。");
  } catch {
    return responseError(503, "无法连接桌面工具，请启动工具后重试。");
  }
}

export async function POST(request: NextRequest) {
  // Peer cookies are shared by the loopback host. Forward only the collector cookie, and only to the local collector.
  const site = request.headers.get("host");
  if (!site || !/^(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(site) ||
      request.headers.get("origin") !== `http://${site}` ||
      !/^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(process.env.GBOS2_API_URL ?? "")) {
    return responseError(403, "请从本机 localhost 或 127.0.0.1 工作台运行同步。");
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return responseError(415, "请选择要同步的报表和日期。");
  }
  try {
    if (accessLevel(await requestIdentity(request)) !== "admin") {
      return responseError(403, "只有本地管理员可发起同步。");
    }
    const input = await request.json().catch(() => null);
    const { kind, day, vehicleId, systems, sourceVehicleIds } = input ?? {};
    if (kind === "sync-capabilities") {
      const port = Number(process.env.GBOS2_EXPORT_TOOL_PORT || 8809);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        return responseError(503, "本地桌面工具端口配置无效。");
      }
      const health = await collectorHealth(port, request.signal);
      if (health?.telemetryChunkSync !== true) return responseError(502, "当前桌面工具不支持子系统同步。");
      const limit = health.telemetrySyncConcurrency;
      const concurrency = typeof limit === "number" && Number.isSafeInteger(limit) && limit >= 1 ? Math.min(limit, 6) : 1;
      return NextResponse.json({ code: 200, data: { concurrency } });
    }
    if (kind === "tool-vehicles" || kind === "register-vehicles") {
      if (kind === "register-vehicles" &&
          (!Array.isArray(sourceVehicleIds) || sourceVehicleIds.length < 1 || sourceVehicleIds.length > 5 ||
            !sourceVehicleIds.every(id => Number.isSafeInteger(id) && id > 0) ||
            new Set(sourceVehicleIds).size !== sourceVehicleIds.length)) {
        return responseError(400, "每批请选择 1 至 5 辆不同的原站车辆。");
      }
      const session = request.cookies.get("gbos_session")?.value;
      if (!session || !/^[A-Za-z0-9_-]{32}$/.test(session)) {
        return responseError(428, "请点击「打开桌面工具」登录原站后，再同步原站组织树。");
      }
      const port = Number(process.env.GBOS2_EXPORT_TOOL_PORT || 8809);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        return responseError(503, "本地桌面工具端口配置无效。");
      }
      const res = await fetch(`http://127.0.0.1:${port}/api/vehicles`, {
        method: "GET", cache: "no-store", redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
        headers: { Authorization: "Bearer " + session },
      }).catch(() => null);
      if (!res) return responseError(503, "无法连接桌面工具，请确认工具已启动。");
      if (res.status === 401) return responseError(428, "原站登录已过期，请在桌面工具中重新登录。");
      const fleet = await res.json().catch(() => null);
      if (!res.ok || !fleet) return responseError(502, fleet?.error ?? "桌面工具未能读取原站车辆组织树。");
      if (kind === "register-vehicles") {
        if (!Array.isArray(fleet.vehicles)) return responseError(502, "未收到有效的原站车辆目录。");
        const vehicles = sourceVehicleIds.map((id: number) => {
          const vehicle = fleet.vehicles.find((row: unknown) => isRecord(row) && row.vehicleId === id);
          if (!isRecord(vehicle) || typeof vehicle.vehicleNo !== "string" || !vehicle.vehicleNo.trim()) return null;
          const groupPaths = Array.isArray(vehicle.groupPaths)
            ? vehicle.groupPaths.filter(path => Array.isArray(path) && path.every(name => typeof name === "string"))
            : [];
          return {
            externalId: id,
            plateNo: vehicle.vehicleNo,
            terminalNo: String(vehicle.terminalId ?? ""),
            ownCode: typeof vehicle.ownCode === "string" ? vehicle.ownCode : "",
            groupPaths,
          };
        });
        if (vehicles.some((item: unknown) => !item)) return responseError(409, "所选车辆不在当前原站账号可见的车辆目录中。");
        const result = await accountRepository(request).call<{ data: unknown }>(
          "/gbos2/original-history/register-vehicles", "POST", vehicles,
        );
        return NextResponse.json({ code: 200, data: result.data });
      }
      return NextResponse.json({ code: 200, data: fleet });
    }
    const date = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(day) : null;
    const today = beijingDate();
    const isPriority = typeof kind === "string" && priorityReports.has(kind);
    const isDaily = typeof kind === "string" && dailyReports.has(kind);
    const isTelemetryChunk = kind === "telemetry-chunk";
    if ((!isPriority && !isDaily && !isTelemetryChunk) || !date ||
      Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== day ||
      (kind === "offline" ? day !== today : day >= today)) {
      return responseError(400, "历史报表请选择已结束的日期。在离线快照只同步今天。");
    }
    const backend = accountRepository(request);
    if (isTelemetryChunk) {
      const requestedSystems: string[] = Array.isArray(systems) && systems.every(s => typeof s === "string")
        ? [...new Set(systems.map(s => s.trim()).filter(Boolean))]
        : [];
      const resolvedPaths = requestedSystems.map(name => subsystemPathByName[name]).filter(Boolean);
      if (typeof vehicleId !== "string" || !vehicleId ||
          !requestedSystems.length || requestedSystems.length > 4 ||
          resolvedPaths.length !== requestedSystems.length ||
          requestedSystems.some(name => !Object.hasOwn(subsystemPathByName, name))) {
        return responseError(400, "请选择有效的车辆和 1 至 4 个整车子系统。");
      }
      const linked = await backend.call<{ data: LinkedVehicle[] }>("/gbos2/original-history/linked-vehicles", "POST", {});
      const target = linked.data.find(item => item.vehicleId === vehicleId);
      if (!target) {
        return responseError(400, "仅允许同步已绑定原平台车辆 ID 的实车。");
      }
      const sigCoverage = await backend.call<{ data: SignalCoverage[] }>("/gbos2/original-history/signal-coverage", "POST", {
        page: 1, pageSize: 1, filters: { from: day, to: day, vehicleId: target.vehicleId, receiptsOnly: "true" },
      });
      const existingDay = sigCoverage.data.find(item => item.vehicleId === target.vehicleId && item.date === day);
      const confirmed = existingDay?.confirmedSystems ?? {};
      const pendingSystems = requestedSystems.filter(name => !Object.hasOwn(confirmed, subsystemPathByName[name]));
      const archivedRows = resolvedPaths.reduce((sum, path) => sum + (confirmed[path] ?? 0), 0);
      if (!pendingSystems.length) {
        return NextResponse.json({ code: 200, data: { status: "archived", rows: archivedRows } });
      }
      const session = request.cookies.get("gbos_session")?.value;
      if (!session || !/^[A-Za-z0-9_-]{32}$/.test(session)) {
        return responseError(428, "请点击本页的「打开桌面工具」，在同一浏览器登录原站后重试。");
      }
      const port = Number(process.env.GBOS2_EXPORT_TOOL_PORT || 8809);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        return responseError(503, "本地桌面工具端口配置无效。");
      }
      const externalVehicleId = Number(target.externalId);
      if (!Number.isSafeInteger(externalVehicleId) || externalVehicleId < 1) {
        return responseError(400, "该本地车辆的原平台车辆 ID 无效。");
      }
      const unavailable = await collectorCapability(port, "telemetryChunkSync", request.signal);
      if (unavailable) return unavailable;
      let chunkResponse: Response;
      try {
        chunkResponse = await fetch(`http://127.0.0.1:${port}/api/sync/telemetry-chunk`, {
          method: "POST", cache: "no-store", redirect: "error",
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(180_000)]),
          headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" },
          body: JSON.stringify({
            externalVehicleId,
            vehicleNo: target.sourcePlateNo ?? target.plateNo,
            day,
            systems: pendingSystems,
          }),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        return responseError(timedOut ? 504 : 503, timedOut
          ? "等待原站子系统分块超时，请稍后重试未同步日期。"
          : "无法连接桌面工具，请打开工具并保持运行。");
      }
      if (chunkResponse.status === 401) return responseError(428, "原站登录已过期，请在桌面工具中重新登录。");
      if (chunkResponse.status === 404) {
        return responseError(502, "当前运行的桌面工具缺少 16 子系统分块同步接口，请重新打开最新版工具。");
      }
      if (!chunkResponse.ok) {
        const reason = await chunkResponse.json().catch(() => null);
        if (chunkResponse.status === 429) {
          return responseError(429, reason?.error ?? "原站采集繁忙，请稍后重试。", {
            "Retry-After": chunkResponse.headers.get("Retry-After") ?? "1",
          });
        }
        return responseError(chunkResponse.status === 409 ? 409 : 502, reason?.error ?? "桌面工具未能取得原站子系统分块。");
      }
      const chunk = readSignalChunk(
        await chunkResponse.json().catch(() => null), externalVehicleId, day, pendingSystems,
      );
      if (!chunk) return responseError(502, "桌面工具返回的子系统分块与所选车辆、日期或记录数不符，请重试。");
      // The receipt allocator shares row numbers across vehicles for a day. Collect in parallel and commit in order.
      const write = signalWriteTail.then(() => {
        request.signal.throwIfAborted();
        return backend.call<{ data: Receipt }>("/gbos2/original-history/import-signals", "POST", {
          vehicleId: target.vehicleId, day, systems: pendingSystems, totalRows: chunk.totalRows, blocks: chunk.blocks,
        });
      });
      signalWriteTail = write.catch(() => undefined);
      const receipt = await write;
      return NextResponse.json({ code: 200, data: {
        status: archivedRows + chunk.totalRows === 0 ? "empty" : receipt.data.addedDays > 0 ? "synced" : "archived",
        rows: archivedRows + receipt.data.rows,
      } });
    }
    const coverageKind = isPriority ? `source-${kind}` : kind;
    const coverage = await backend.call<{ data: Day[] }>("/gbos2/original-history/coverage", "POST", {
      page: 1, pageSize: 1, filters: { from: day, to: day },
    });
    const archived = coverage.data.find(item => item.kind === coverageKind && item.date === day);
    if (archived) return NextResponse.json({ code: 200, data: { status: "archived", rows: archived.rows } });

    const session = request.cookies.get("gbos_session")?.value;
    if (!session || !/^[A-Za-z0-9_-]{32}$/.test(session)) {
      return responseError(428, "请点击本页的「打开桌面工具」，在同一浏览器登录原站后重试。");
    }
    const port = Number(process.env.GBOS2_EXPORT_TOOL_PORT || 8809);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return responseError(503, "本地桌面工具端口配置无效。");
    }
    if (isDaily) {
      const unavailable = await collectorCapability(port, "dailyReportSync", request.signal);
      if (unavailable) return unavailable;
      let dailyResponse: Response;
      try {
        dailyResponse = await fetch(`http://127.0.0.1:${port}/api/sync/daily-report`, {
          method: "POST", cache: "no-store", redirect: "error",
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(125_000)]),
          headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" },
          body: JSON.stringify({ kind, day }),
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        return responseError(timedOut ? 504 : 503, timedOut
          ? "等待原站日报超时，请稍后重试未同步日期。"
          : "无法连接桌面工具，请打开工具并保持运行。");
      }
      if (dailyResponse.status === 401) return responseError(428, "原站登录已过期，请在桌面工具中重新登录。");
      if (dailyResponse.status === 404) {
        return responseError(502, "当前运行的桌面工具缺少日报同步接口，请重新打开最新版工具。");
      }
      if (dailyResponse.status === 204 && dailyResponse.headers.get("X-GBOS-Report-Rows") === "0") {
        return NextResponse.json({ code: 200, data: { status: "empty", rows: 0 } });
      }
      if (!dailyResponse.ok) {
        const reason = await dailyResponse.json().catch(() => null);
        return responseError(dailyResponse.status === 409 ? 409 : 502, reason?.error ?? "桌面工具未能取得原站日报。");
      }
      const payload: unknown = await dailyResponse.json().catch(() => null);
      if (!isRecord(payload) || payload.kind !== kind || payload.day !== day ||
          !Array.isArray(payload.rows) || !payload.rows.every(isRecord) ||
          !payload.rows.length || payload.rows.length > 25_000 || payload.total !== payload.rows.length ||
          dailyResponse.headers.get("X-GBOS-Report-Rows") !== String(payload.total)) {
        return responseError(502, "桌面工具返回的日报记录数无效。");
      }
      const receipt = await backend.call<{ data: Receipt }>("/gbos2/original-history/import-daily", "POST", {
        kind, day, expected: payload.total, rows: payload.rows,
      });
      return NextResponse.json({ code: 200, data: {
        status: receipt.data.addedDays > 0 ? "synced" : "archived", rows: receipt.data.rows,
      } });
    }
    let workbook: Response;
    try {
      workbook = await fetch(`http://127.0.0.1:${port}/api/sync/priority-workbook`, {
        method: "POST", cache: "no-store", redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(125_000)]),
        headers: { Authorization: "Bearer " + session, "Content-Type": "application/json" },
        body: JSON.stringify({ kind, day }),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      return responseError(timedOut ? 504 : 503, timedOut
        ? "等待原站报表超时，请稍后重试未同步日期。"
        : "无法连接桌面工具，请打开工具并保持运行。");
    }
    if (workbook.status === 401) return responseError(428, "原站登录已过期，请在桌面工具中重新登录。");
    if (workbook.status === 204) return NextResponse.json({ code: 200, data: { status: "empty", rows: 0 } });
    if (!workbook.ok) {
      const reason = await workbook.json().catch(() => null);
      return responseError(workbook.status === 409 ? 409 : 502, reason?.error ?? "桌面工具未能取得原站报表。");
    }
    const rows = Number(workbook.headers.get("X-GBOS-Report-Rows"));
    const bytes = Number(workbook.headers.get("Content-Length"));
    if (!Number.isInteger(rows) || rows < 1 || rows > 25000 ||
        !Number.isInteger(bytes) || bytes < 4 || bytes > maxWorkbookBytes) {
      return responseError(502, "桌面工具返回的报表大小或记录数无效。");
    }
    const data = await workbook.arrayBuffer();
    if (data.byteLength !== bytes) return responseError(502, "原站报表不完整，未导入。");
    const form = new FormData();
    form.set("kind", kind);
    form.set("from", day);
    form.set("through", day);
    form.set("expected", String(rows));
    form.set("file", new Blob([data]), "original-report.xlsx");
    const receipt = await backend.call<{ data: Receipt }>("/gbos2/original-history/import", "POST", form);
    return NextResponse.json({ code: 200, data: {
      status: receipt.data.addedDays > 0 ? "synced" : "archived", rows: receipt.data.rows,
    } });
  } catch (error) {
    if (error instanceof BackendError) return responseError(error.status, error.message);
    return responseError(503, "自动同步未完成，请稍后重试未同步日期。");
  }
}
