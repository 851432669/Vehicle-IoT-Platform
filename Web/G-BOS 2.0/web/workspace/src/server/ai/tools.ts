import crypto from "node:crypto";
import { accessLevel, canOpenPage, viewerRequest, type AccountIdentity } from "@/lib/access-policy";
import {
  TOOL_POLICY_META,
  canUseTool,
  hasPermission,
  isSelfMonitorPreferenceWrite,
  type ActionPermissionTier,
  type ToolPolicyMeta,
} from "@/lib/ai-action-policy";
import { SUBSYSTEM_OPTIONS, analyzeSubsystemRows } from "@/components/sites/gbos/subsystem-analyzer";
import {strategySearch} from "./retrieval-strategy";
import { findMaintenanceSop, type MaintenanceSopScope, searchKnowledge, type KnowledgeCategory, type KnowledgeHit } from "./rag";

export { TOOL_POLICY_META, canUseTool, hasPermission, isSelfMonitorPreferenceWrite };
export type { ActionPermissionTier, ToolPolicyMeta };

import {queryFit,compatibility,describe,type Fit} from "./protocol-tree";
export interface ToolContext {
  knowledgeFit?:Fit;
  token: string;
  identity: AccountIdentity;
}

export interface AgentAction {
  type: "navigate" | "open_report" | "focus_vehicle";
  label: string;
  path?: string;
  vehicleId?: string;
  plateNo?: string;
  from?: string;
  to?: string;
}

export interface AgentInlineWidget {
  kind: "vehicle_card" | "freeze_strip" | "risk_strip";
  title: string;
  subtitle?: string;
  badge?: string;
  vehicleId?: string;
  plateNo?: string;
  path?: string;
  from?: string;
  to?: string;
  eventId?: string;
  metrics?: { label: string; value: string }[];
  askPrompt?: string;
}

export type AlarmTargetState = "PROCESSING" | "HANDLED" | "IGNORED" | "FALSE_POSITIVE";

export interface ActionDiffItem {
  field: string;
  before: string;
  after: string;
}

export interface ActionExecutionPlan {
  method: "POST" | "PUT" | "DELETE";
  endpoint: string;
  body?: Record<string, unknown>;
  requiredPermission: string;
  targetPath?: string;
}

export interface AutoExecutedAction {
  id: string;
  tier: "auto";
  tool: string;
  title: string;
  targetName: string;
  summary: string;
  diff: ActionDiffItem[];
  undoPrompt?: string;
  navigatePath?: string;
  executedAt: string;
}

export interface BatchAlarmItem {
  alarmId: string;
  expectedVersion: number;
  vehicleName: string;
  alarmType: string;
  currentStatus: string;
}

export type ConfirmationKind =
  | "alarm_handling"
  | "batch_alarm_handling"
  | "rule_update"
  | "vehicle_update"
  | "fence_update"
  | "maintenance_create"
  | "command_dispatch";

export interface PendingConfirmation {
  id: string;
  kind: ConfirmationKind;
  tier?: "confirm";
  riskLevel?: "medium" | "high";
  impactScope?: string;
  diff?: ActionDiffItem[];
  plan?: ActionExecutionPlan;
  title: string;
  alarmId: string;
  expectedVersion: number;
  vehicleName: string;
  alarmType: string;
  currentStatus: string;
  items?: BatchAlarmItem[];
  target: AlarmTargetState;
  reason: string;
  status: "pending" | "executing" | "approved" | "rejected" | "failed";
  resultMessage?: string;
}

export interface ToolExecutionResult {
  tool: string;
  summary: string;
  data: unknown;
  actions?: AgentAction[];
  citations?: KnowledgeHit[];
  confirmations?: PendingConfirmation[];
  autoExecutions?: AutoExecutedAction[];
  widgets?: AgentInlineWidget[];
  reportPayload?: Record<string, unknown>;
}

function beijingDate(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(now);
}

/** 所有 Agent 工具调用均走后端受权接口并携带当前用户会话，绝不绕过租户与角色边界。 */
export async function callGbosBackend<T>(
  ctx: ToolContext,
  method: "GET" | "POST" | "PUT" | "DELETE",
  endpoint: string,
  body?: unknown,
): Promise<T> {
  const level = accessLevel(ctx.identity);
  const selfPrefAllowed = isSelfMonitorPreferenceWrite(method, endpoint) && hasPermission(ctx.identity, "gbos2:monitor:read");
  if (level === "viewer" && !viewerRequest(method, endpoint) && !selfPrefAllowed) {
    throw new Error("当前只读身份无权访问或修改该业务接口");
  }
  const apiUrl = process.env.GBOS2_API_URL?.replace(/\/$/, "");
  if (!apiUrl) throw new Error("未配置 GBOS2_API_URL");

  const hasJsonBody = method === "POST" || method === "PUT";
  const response = await fetch(apiUrl + endpoint, {
    method,
    headers: {
      Authorization: "Bearer " + ctx.token,
      clientid: process.env.GBOS2_CLIENT_ID || "",
      "Content-Type": "application/json",
    },
    body: hasJsonBody ? JSON.stringify(body ?? {}) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(endpoint === "/gbos2/reports/signal-window/query" ? 90_000 : 15_000),
  });
  const payload = (await response.json()) as { code?: number; message?: string; msg?: string; data?: T };
  if (!response.ok || (payload.code != null && payload.code !== 200)) {
    throw new Error(payload.message || payload.msg || `后端请求失败 (${response.status})`);
  }
  return (payload.data ?? payload) as T;
}

/** 查询当前授权可见车辆（优先监控实时目录，不足时回退资产目录）。 */
export async function toolSearchVehicles(
  ctx: ToolContext,
  args: { keyword?: string; status?: string; limit?: number },
): Promise<ToolExecutionResult> {
  const permissions = ctx.identity.permissions || [];
  const has = (p: string) => permissions.some(v => v === "*:*:*" || v === "*" || v === p);
  const endpoint = has("gbos2:monitor:read")
    ? "/gbos2/monitor/query"
    : has("gbos2:asset:read")
      ? "/gbos2/assets/vehicles/query"
      : null;
  if (!endpoint) {
    return { tool: "search_vehicles", summary: "当前账号无车辆查看权限", data: { total: 0, rows: [] } };
  }

  const page = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(ctx, "POST", endpoint, {
    page: 1,
    pageSize: 200,
    filters: {},
  });
  const kw = (args.keyword || "").trim().toLowerCase();
  const status = (args.status || "").trim();
  const matched = (page.rows || []).filter(row => {
    const text = [row.name, row.车牌号, row.vin, row.terminal, row.终端号, row.group, row.组织名称, row.id]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (kw && !text.includes(kw)) return false;
    if (status && String(row.status || "") !== status) return false;
    return true;
  });
  const limit = Math.min(Math.max(args.limit ?? 15, 1), 30);
  const slim = matched.slice(0, limit).map(row => ({
    id: String(row.id || row._id || ""),
    name: String(row.name || row.车牌号 || ""),
    status: String(row.status || "未知"),
    speed: row.speed ?? null,
    soc: row.soc ?? null,
    group: String(row.group || row.组织名称 || ""),
    terminal: String(row.terminal || row.终端号 || ""),
    recordedAt: String(row.recordedAt || row.lastReceivedAt || ""),
  }));

  const widgets: AgentInlineWidget[] = slim.slice(0, 3).map(v => ({
    kind: "vehicle_card",
    title: v.name || v.id,
    subtitle: `${v.group || "车队"}${v.terminal ? ` · 终端 ${v.terminal}` : ""}`,
    badge: v.status,
    vehicleId: v.id,
    plateNo: v.name || v.id,
    path: "/index",
    metrics: [
      { label: "车速", value: v.speed != null ? `${v.speed} km/h` : "—" },
      { label: "SOC", value: v.soc != null ? `${v.soc}%` : "—" },
    ],
    askPrompt: `排查 ${v.name || v.id} 的故障冻结帧与近7天风险`,
  }));

  const actions: AgentAction[] = [{ type: "navigate", label: "打开监控中心", path: "/index" }];
  if (slim[0]) {
    actions.unshift({
      type: "focus_vehicle",
      label: `聚焦地图：${slim[0].name || slim[0].id}`,
      vehicleId: slim[0].id,
      plateNo: slim[0].name || slim[0].id,
      path: "/index",
    });
  }

  return {
    tool: "search_vehicles",
    summary: `在当前权限范围内共 ${page.total} 辆车，命中 ${matched.length} 辆。`,
    data: { totalAuthorized: page.total, matchedCount: matched.length, vehicles: slim },
    actions,
    widgets,
  };
}

/** 单车问题按授权目录中的完整标识匹配，自动联想仅用于展示候选。 */
export async function resolveVehicleIdentifier(ctx: ToolContext, value: string) {
  if (!hasPermission(ctx.identity, "gbos2:monitor:read") && !hasPermission(ctx.identity, "gbos2:asset:read")) {
    return { error: "当前账号无车辆目录查看权限。" };
  }
  const matches = await callGbosBackend<{ id: string; name: string }[]>(
    ctx, "POST", "/gbos2/monitor/vehicles/resolve", { identifier: value },
  );
  if (matches.length > 1) return { error: `「${value}」匹配到多辆车，请用 VIN、终端号或唯一车辆 ID 指定。` };
  return matches[0] || { error: `未在当前授权车辆中精确匹配「${value}」，请核对车牌、VIN 或终端号。` };
}

/** 生成单车或车队图文体检报告数据（聚合里程、速度分布与高频故障码）。 */
export async function toolGetVehicleProfileReport(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "get_vehicle_profile_report", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const filters: Record<string, string> = { from, to };
  if (vehicleId) filters.vehicleId = vehicleId;

  const report = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "POST",
    "/gbos2/reports/vehicle-profile/query",
    { page: 1, pageSize: 20, filters },
  );
  const summary = (report.summary || {}) as Record<string, unknown>;
  const targetLabel = vehicleId
    ? String(((report.vehicle as Record<string, unknown> | undefined)?.车牌号) || vehicleId)
    : `全部授权车队 (${report.vehicleCount ?? 0} 辆)`;

  return {
    tool: "get_vehicle_profile_report",
    summary: `已生成「${targetLabel}」${from} 至 ${to} 图文体检报告：累计里程 ${summary.totalMileage ?? 0} km，最高车速 ${summary.maxSpeed ?? 0} km/h，故障事件 ${summary.totalFaults ?? 0} 条。`,
    data: {
      scope: report.scope,
      vehicleCount: report.vehicleCount,
      from,
      to,
      summary: report.summary,
      faultCodes: report.faultCodes,
      highlights: report.highlights,
      suggestions: report.suggestions,
    },
    reportPayload: report,
    actions: [
      {
        type: "open_report",
        label: "打开完整图文报告（含图表与导出）",
        vehicleId: vehicleId || undefined,
        from,
        to,
      },
    ],
  };
}

/** 无时区的业务时间统一按北京时间解释。 */
export function parseBeijingTimestamp(value: string) {
  const time = value.trim().replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(time)) return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(time) ? time : time + "+08:00");
}

function displayBeijingTimestamp(epoch: number) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium",
  }).format(epoch);
}

export function faultEventEvidence(row: Record<string, unknown>) {
  const time = parseBeijingTimestamp(String(row.报警开始时间 || row.startedAt || ""));
  return {
    eventId: String(row._id || row.id || ""),
    vehicleId: String(row.vehicleId || ""),
    plateNo: String(row.车辆 || row.vehicleId || ""),
    code: String(row.原始故障码 || row.故障码 || ""),
    type: String(row.报警类型 || ""),
    level: row.报警等级 ?? null,
    status: String(row.处理状态 || "未记录"),
    occurredAt: Number.isFinite(time) ? displayBeijingTimestamp(time) : "",
    terminalId: row.终端号 ? String(row.终端号) : undefined,
  };
}

/** 查询报警与故障码记录明细。 */
export async function toolQueryFaultAlarms(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; faultOnly?: boolean; faultCode?: string; level?: number; unprocessed?: boolean; includeRepeatGroups?: boolean; from?: string; to?: string; limit?: number },
): Promise<ToolExecutionResult> {
  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const filters: Record<string, string> = { from, to };
  if (args.vehicleId) filters.vehicleId = args.vehicleId;
  else if (args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "query_fault_alarms", summary: resolved.error, data: { rows: [], evidence: [] } };
    filters.vehicleId = resolved.id;
  }
  if (args.faultOnly) filters.faultOnly = "true";
  if (args.faultCode?.trim()) filters.faultCode = args.faultCode.trim();
  if (args.level != null && [0, 1, 2, 3].includes(args.level)) filters.报警等级 = String(args.level);
  if (args.unprocessed) filters.处理状态 = "未处理";
  if (args.includeRepeatGroups) filters.includeRepeatGroups = "true";

  const page = await callGbosBackend<{
    total: number;
    rows: Record<string, unknown>[];
    summary?: Record<string, unknown>;
  }>(ctx, "POST", "/gbos2/events/query", {
    page: 1,
    pageSize: Math.min(Math.max(args.limit ?? 10, 1), 20),
    filters,
  });

  const targetPath = args.faultOnly ? "/base/fault/FaultQuery" : "/base/Irregular";
  const targetLabel = args.faultOnly ? "打开新能源故障查询" : "打开报警管理";

  const rows = (page.rows || []).slice(0, 10);
  const evidence = rows.map(faultEventEvidence);
  const groups = page.summary?.repeatGroups;
  const repeatNote = Array.isArray(groups) ? groups.length
    ? ` 按车辆和故障码统计，以下为重复报码最多的 ${groups.length} 组。`
    : " 同一车辆同一故障码未达到重复两次。" : "";
  const seenWidgetKeys = new Set<string>();
  const uniqueEvidence = evidence.filter(event => {
    const key = event.eventId || `${event.vehicleId}|${event.type}|${event.occurredAt}`;
    if (seenWidgetKeys.has(key)) return false;
    seenWidgetKeys.add(key);
    return true;
  });
  return {
    tool: "query_fault_alarms",
    summary: `${from} 至 ${to} 共检索到 ${page.total} 条${args.faultOnly ? "故障" : "报警/故障"}记录。${repeatNote}`,
    data: { total: page.total, summary: page.summary || {}, rows, evidence, filters, timeZone: "Asia/Shanghai" },
    actions: [{ type: "navigate", label: targetLabel, path: targetPath }],
    widgets: uniqueEvidence.slice(0, 3).map(event => ({
      kind: "risk_strip",
      title: `${event.plateNo} · ${event.type || "报警"}`,
      subtitle: event.occurredAt ? `${event.occurredAt}（北京时间）` : undefined,
      badge: event.status,
      vehicleId: event.vehicleId,
      plateNo: event.plateNo,
      path: targetPath,
      eventId: event.eventId,
      metrics: [
        { label: "等级", value: event.level == null ? "未记录" : String(event.level) },
        { label: "故障码", value: event.code || "无报码" },
        { label: "事件 ID", value: event.eventId },
      ],
      askPrompt: event.eventId ? `读取报警事件 ID ${event.eventId} 的冻结帧，给出有数据支持的核查措施` : undefined,
    })),
  };
}

/** 查询单车轨迹回放与速度区间统计。 */
export async function toolGetTelemetryPlayback(
  ctx: ToolContext,
  args: { vehicleId: string; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  const from = args.from || beijingDate(0);
  const to = args.to || beijingDate(0);
  const playback = await callGbosBackend<{
    points?: unknown[];
    stops?: unknown[];
    averageSpeed?: number;
    maxSpeed?: number;
  }>(ctx, "POST", "/gbos2/telemetry/playback", {
    page: 1,
    pageSize: 20,
    filters: { vehicleId: args.vehicleId, from, to },
  });

  return {
    tool: "get_telemetry_playback",
    summary: `车辆 ${args.vehicleId}（${from} ~ ${to}）：有效轨迹点 ${playback.points?.length ?? 0} 个，停车区间 ${playback.stops?.length ?? 0} 段，平均速度 ${(playback.averageSpeed ?? 0).toFixed(2)} km/h，最高速度 ${(playback.maxSpeed ?? 0).toFixed(2)} km/h。`,
    data: {
      pointCount: playback.points?.length ?? 0,
      stopCount: playback.stops?.length ?? 0,
      averageSpeed: playback.averageSpeed ?? 0,
      maxSpeed: playback.maxSpeed ?? 0,
      stops: (playback.stops || []).slice(0, 8),
    },
    actions: [{ type: "navigate", label: "打开历史回放", path: "/history/playline" }],
  };
}

/** 检索 Hybrid RAG 知识库（结合 BM25 + 语义扩展 + 可选云端 Embedding 向量重排 + 用户上传文档）。 */
export async function toolSearchKnowledge(
  ctx: ToolContext,
  args: { query: string; category?: KnowledgeCategory | "all"; limit?: number; sopScope?: MaintenanceSopScope },
): Promise<ToolExecutionResult> {
  if (args.sopScope) {
    const scope = args.sopScope;
    const complete = [scope.vehicleModel, scope.protocolVersion, scope.subsystem, scope.faultCode]
      .every(value => typeof value === "string" && value.trim());
    const hits = complete ? findMaintenanceSop(String(ctx.identity.user.tenantId), scope).slice(0, 8) : [];
    return {
      tool: "search_knowledge",
      summary: !complete ? "查维修 SOP 需要完整车型、协议版本、子系统和故障码。"
        : hits.length ? "已找到当前租户内适用范围完全匹配的维修 SOP，请核对引用来源和版本。"
        : "当前知识库没有完全匹配的维修 SOP。可以先查看原始报警和触发窗口，有对应手册后再确认维修措施。",
      data: hits.map(hit => ({ title: hit.doc.title, source: hit.doc.source, content: hit.doc.content })),
      citations: hits,
    };
  }

  const fit={...queryFit(args.query),...ctx.knowledgeFit};
  const {hits,summary} = await strategySearch(args.query, {
    fit,
    category: args.category || "all",
    limit: args.limit ?? 5,
    tenantId: String(ctx.identity.user.tenantId),
    owner: {
      tenantId: String(ctx.identity.user.tenantId),
      userId: String(ctx.identity.user.userId),
      isAdmin: accessLevel(ctx.identity) === "admin",
    },
  });

  const level = accessLevel(ctx.identity);
  const actions: AgentAction[] = [];
  for (const hit of hits) {
    if (hit.doc.category === "navigation" && hit.doc.path && canOpenPage(level, hit.doc.path)) {
      actions.push({
        type: "navigate",
        label: hit.doc.title.replace(/^功能页面：/, "前往 "),
        path: hit.doc.path,
      });
    }
  }

  return {
    tool: "search_knowledge",
    summary,
    data: hits.map(h => ({
      title: h.doc.title,
      source: [h.doc.source,h.doc.location,describe(h.doc.fit),compatibility(h.doc.fit,fit)].filter(Boolean).join(" · "),
      category: h.doc.category,
      path: h.doc.path,
      content: h.doc.content.slice(0, 600),
      score: h.score,
    })),
    citations: hits,
    actions: actions.slice(0, 3),
  };
}

/** 匹配并推荐当前用户有权限访问的工作台页面。 */
export function toolNavigateWorkspace(ctx: ToolContext, args: { query: string }): ToolExecutionResult {
  const level = accessLevel(ctx.identity);
  const hits = searchKnowledge(args.query, {
    category: "navigation",
    limit: 5,
    tenantId: String(ctx.identity.user.tenantId),
  }).filter(hit => hit.doc.path && canOpenPage(level, hit.doc.path));

  const exact = hits.find(hit => args.query.includes(hit.doc.title.replace(/^功能页面：/, "")));
  const references = exact ? [exact] : hits.slice(0, 3);
  const actions: AgentAction[] = references.map(hit => ({
    type: "navigate",
    label: hit.doc.title.replace(/^功能页面：/, "打开 "),
    path: hit.doc.path,
  }));

  return {
    tool: "navigate_workspace",
    summary: actions.length
      ? `可从以下入口查看：${references.map(hit => hit.doc.title.replace(/^功能页面：/, "")).join("、")}。打开后按车辆和时间筛选。`
      : "未找到你有权限打开的匹配菜单页面。",
    data: { matched: actions },
    actions,
    citations: references,
  };
}

function resolveSubsystemPath(input?: string): { path: string; label: string } {
  const clean = (input || "").trim().toLowerCase();
  if (!clean) return { path: SUBSYSTEM_OPTIONS[0].path, label: SUBSYSTEM_OPTIONS[0].label };
  const exact = SUBSYSTEM_OPTIONS.find(
    s => s.path.toLowerCase() === clean || s.label.toLowerCase().includes(clean),
  );
  if (exact) return { path: exact.path, label: exact.label };
  if (/vcu|整车/.test(clean)) return { path: "vehicleControlUnit", label: "整车控制器数据(VCU)" };
  if (/mcu|驱动电机|电机/.test(clean)) return { path: "DrivingMotor", label: "驱动电机数据" };
  if (/bms|动力电池|电池/.test(clean)) return { path: "PowerBattery", label: "动力电池数据(BMS)" };
  if (/氢|电堆/.test(clean)) return { path: "HydrogenFuel", label: "氢燃料电池数据" };
  if (/热管理/.test(clean)) return { path: "ThermalManagement", label: "热管理数据" };
  if (/增程/.test(clean)) return { path: "RangeExtenders", label: "增程器数据" };
  if (/单充/.test(clean)) return { path: "SingleCharge", label: "单次充电数据" };
  if (/发动机/.test(clean)) return { path: "EngineSystem", label: "发动机系统数据" };
  if (/变速箱/.test(clean)) return { path: "TransmissionSystem", label: "变速箱系统数据" };
  if (/空调/.test(clean)) return { path: "Air", label: "空调系统数据" };
  return { path: SUBSYSTEM_OPTIONS[0].path, label: SUBSYSTEM_OPTIONS[0].label };
}

/** 按语义分类（故障码字典解释 / 状态枚举解码 / 连续量波动 / 累计增量）检索子系统 CAN 信号。 */
export async function toolInspectSubsystemSignals(
  ctx: ToolContext,
  args: {
    vehicleId?: string;
    vehicleName?: string;
    subsystem?: string;
    signalField?: string;
    from?: string;
    to?: string;
  },
): Promise<ToolExecutionResult> {
  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "inspect_subsystem_signals", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const sub = resolveSubsystemPath(args.subsystem);
  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const page = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(
    ctx,
    "POST",
    `/gbos2/telemetry/signals/${encodeURIComponent(sub.path)}/query`,
    {
      page: 1,
      pageSize: 60,
      filters: { from, to, ...(vehicleId ? { vehicleId } : {}) },
    },
  );

  const analysis = analyzeSubsystemRows(page.rows || [], sub.path, args.signalField);
  const activeFaults = (analysis.faultCodeSignals || [])
    .filter(f => f.faultSamples > 0)
    .slice(0, 6)
    .map(f => {
      const top = f.occurrences.find(o => !o.isNormal);
      return {
        field: f.field,
        faultSamples: f.faultSamples,
        code: top?.normalizedCode,
        level: top?.level,
        description: top?.description,
      };
    });

  return {
    tool: "inspect_subsystem_signals",
    summary: `「${sub.label}」共 ${page.total} 条，${page.total > (page.rows?.length ?? 0) ? "仅分析第一页" : "已分析"}有效 ${analysis.sampleCount} 条采样：检出 ${activeFaults.length} 个异常故障码字段、${analysis.numericSignals.length} 个连续变化物理量、${analysis.stateSignals.length} 个状态定义信号。`,
    data: {
      subsystem: sub.label,
      subsystemPath: sub.path,
      from,
      to,
      sampleCount: analysis.sampleCount,
      totalRows: page.total,
      sampledOnly: page.total > (page.rows?.length ?? 0),
      sampleQuality: analysis.sampleQuality,
      activeFaults,
      topContinuousTrends: analysis.numericSignals.slice(0, 5).map(({ field, unit, representativeVehicle, first, last, delta, motion, min, max, avg }) => ({ field, unit, representativeVehicle, first, last, delta, motion, min, max, avg })),
      topCumulativeCounters: (analysis.cumulativeSignals || []).slice(0, 3).map(({ field, unit, representativeVehicle, first, last, increment }) => ({ field, unit, representativeVehicle, first, last, increment })),
      topDefinitionStates: analysis.stateSignals.slice(0, 5).map(s => ({
        field: s.field,
        transitions: s.transitions,
        topValues: s.topValues.slice(0, 3),
      })),
    },
    actions: [{ type: "navigate", label: `打开${sub.label}`, path: `/screen/dbcDataQuery/${sub.path}` }],
  };
}

/** 发起「报警处置」人机确认提案卡（HITL）：仅检索匹配待处理报警并生成审批卡片，待管理员点击确认后再写入。 */
export async function toolProposeAlarmHandling(
  ctx: ToolContext,
  args: {
    alarmId?: string;
    vehicleId?: string;
    vehicleName?: string;
    alarmKeyword?: string;
    targetStatus?: AlarmTargetState;
    reason?: string;
  },
): Promise<ToolExecutionResult> {
  if (accessLevel(ctx.identity) !== "admin") {
    return {
      tool: "propose_alarm_handling",
      summary: "当前账号为只读权限，无权提交报警处置变更。",
      data: { error: "readonly" },
    };
  }

  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "propose_alarm_handling", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(ctx, "POST", "/gbos2/events/query", {
    page: 1,
    pageSize: 20,
    filters: {
      from: beijingDate(-29),
      to: beijingDate(0),
      ...(vehicleId ? { vehicleId } : {}),
    },
  });

  const kw = (args.alarmKeyword || "").trim().toLowerCase();
  const candidates = (page.rows || []).filter(r => {
    const idOk = !args.alarmId || String(r._id || r.id) === args.alarmId;
    const statusOk = ["UNPROCESSED", "PROCESSING"].includes(String(r.处理状态 || r.status || ""));
    const text = [r.报警类型, r.报警描述, r.故障码, r.车辆].filter(Boolean).join(" ").toLowerCase();
    const kwOk = !kw || text.includes(kw);
    return idOk && statusOk && kwOk;
  });

  if (!candidates.length) {
    return {
      tool: "propose_alarm_handling",
      summary: "未找到符合条件的未处理/处理中报警记录，无法生成处置确认单。",
      data: { matched: 0 },
      actions: [{ type: "navigate", label: "打开报警管理核对", path: "/base/Irregular" }],
    };
  }

  const row = candidates[0];
  const currentStatus = String(row.处理状态 || row.status || "UNPROCESSED");
  const requested = args.targetStatus || (currentStatus === "PROCESSING" ? "HANDLED" : "PROCESSING");
  const target: AlarmTargetState =
    currentStatus === "PROCESSING"
      ? "HANDLED"
      : ["PROCESSING", "IGNORED", "FALSE_POSITIVE"].includes(requested)
        ? requested
        : "PROCESSING";

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "alarm_handling",
    tier: "confirm",
    riskLevel: "medium",
    impactScope: `单车报警流转（${String(row.车辆 || vehicleId || "目标车辆")}）`,
    diff: [
      { field: "报警类型", before: String(row.报警类型 || row.eventType || "异常报警"), after: String(row.报警类型 || row.eventType || "异常报警") },
      { field: "处置状态", before: currentStatus, after: target },
      { field: "处置说明", before: "—", after: (args.reason || "AI 助手核查后协助流转处置状态").slice(0, 120) },
    ],
    plan: {
      method: "POST",
      endpoint: `/gbos2/alarms/${encodeURIComponent(String(row._id || row.id || ""))}/handling`,
      body: {
        expectedVersion: Number(row._version ?? 0),
        target,
        reason: (args.reason || "AI 助手核查后协助流转处置状态").slice(0, 300),
      },
      requiredPermission: "gbos2:alarm:handle",
      targetPath: "/base/Irregular",
    },
    title: `报警处置确认：${String(row.车辆 || vehicleId || "目标车辆")}`,
    alarmId: String(row._id || row.id || ""),
    expectedVersion: Number(row._version ?? 0),
    vehicleName: String(row.车辆 || vehicleId || "未知车辆"),
    alarmType: String(row.报警类型 || row.eventType || "异常报警"),
    currentStatus,
    target,
    reason: (args.reason || "AI 助手核查后协助流转处置状态").slice(0, 300),
    status: "pending",
  };

  return {
    tool: "propose_alarm_handling",
    summary: `已为「${confirmation.vehicleName}」的报警「${confirmation.alarmType}」生成人工确认操作卡（目标状态：${target}），等待用户在界面确认执行。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/** 批量生成报警处置 HITL 确认卡（最多一次勾选 10 条同类报警），严禁自动写库。 */
export async function toolProposeBatchAlarmHandling(
  ctx: ToolContext,
  args: {
    vehicleId?: string;
    vehicleName?: string;
    alarmKeyword?: string;
    targetStatus?: AlarmTargetState;
    reason?: string;
    limit?: number;
  },
): Promise<ToolExecutionResult> {
  if (accessLevel(ctx.identity) !== "admin") {
    return {
      tool: "propose_batch_alarm_handling",
      summary: "当前账号为只读权限，无权提交批量报警处置。",
      data: { error: "readonly" },
    };
  }

  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "propose_batch_alarm_handling", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(ctx, "POST", "/gbos2/events/query", {
    page: 1,
    pageSize: 40,
    filters: {
      from: beijingDate(-29),
      to: beijingDate(0),
      ...(vehicleId ? { vehicleId } : {}),
    },
  });

  const kw = (args.alarmKeyword || "").trim().toLowerCase();
  const maxItems = Math.min(Math.max(args.limit ?? 8, 1), 15);
  const candidates = (page.rows || [])
    .filter(r => {
      const statusOk = ["UNPROCESSED", "PROCESSING"].includes(String(r.处理状态 || r.status || ""));
      const text = [r.报警类型, r.报警描述, r.故障码, r.车辆].filter(Boolean).join(" ").toLowerCase();
      return statusOk && (!kw || text.includes(kw));
    })
    .slice(0, maxItems);

  if (!candidates.length) {
    return {
      tool: "propose_batch_alarm_handling",
      summary: "未找到符合条件的批量待处理报警记录。",
      data: { matched: 0 },
    };
  }

  if (candidates.length === 1) {
    return toolProposeAlarmHandling(ctx, {
      alarmId: String(candidates[0]._id || candidates[0].id || ""),
      targetStatus: args.targetStatus,
      reason: args.reason,
    });
  }

  const first = candidates[0];
  const firstStatus = String(first.处理状态 || first.status || "UNPROCESSED");
  const target: AlarmTargetState =
    firstStatus === "PROCESSING"
      ? "HANDLED"
      : args.targetStatus && ["PROCESSING", "IGNORED", "FALSE_POSITIVE"].includes(args.targetStatus)
        ? args.targetStatus
        : "IGNORED";

  const items: BatchAlarmItem[] = candidates.map(r => ({
    alarmId: String(r._id || r.id || ""),
    expectedVersion: Number(r._version ?? 0),
    vehicleName: String(r.车辆 || r.vehicleId || "未知车辆"),
    alarmType: String(r.报警类型 || r.eventType || "异常报警"),
    currentStatus: String(r.处理状态 || r.status || "UNPROCESSED"),
  }));

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "batch_alarm_handling",
    tier: "confirm",
    riskLevel: "high",
    impactScope: `批量闭环 ${items.length} 条未处理报警（原子逐条乐观锁校验）`,
    diff: [
      { field: "影响报警数", before: `${items.length} 条待处理`, after: `统一流转为 ${target}` },
      { field: "处置说明", before: "—", after: (args.reason || "AI 助手批量核查待闭环报警").slice(0, 120) },
    ],
    plan: {
      method: "POST",
      endpoint: "/gbos2/alarms/batch",
      requiredPermission: "gbos2:alarm:handle",
      targetPath: "/base/Irregular",
    },
    title: `批量报警处置确认（共 ${items.length} 条）`,
    alarmId: items[0].alarmId,
    expectedVersion: items[0].expectedVersion,
    vehicleName: `${items[0].vehicleName} 等 ${items.length} 条`,
    alarmType: items[0].alarmType,
    currentStatus: firstStatus,
    items,
    target,
    reason: (args.reason || "AI 助手批量核查待闭环报警").slice(0, 300),
    status: "pending",
  };

  return {
    tool: "propose_batch_alarm_handling",
    summary: `已筛出 ${items.length} 条待处理报警并生成批量人工确认单（目标状态：${target}），等待用户点击执行。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/** 故障冻结帧（Freeze Frame）跨子系统关联：同步拉取故障时间前后 VCU + 动力电池 + 驱动电机 + 热管理 采样对齐排查根因。 */
export async function toolCorrelateFaultFreezeFrame(
  ctx: ToolContext,
  args: { eventId?: string; vehicleId?: string; vehicleName?: string; faultTime?: string; windowMinutes?: number;
    faultCode?: string; fleet?: boolean; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  const tool = "correlate_fault_freeze_frame";
  let vehicleId = (args.vehicleId || "").trim();
  let plateNo = (args.vehicleName || "").trim();
  if (!vehicleId && plateNo) {
    const resolved = await resolveVehicleIdentifier(ctx, plateNo);
    if ("error" in resolved) return { tool, summary: resolved.error, data: {} };
    vehicleId = resolved.id;
    plateNo = resolved.name;
  }

  let event: Record<string, unknown> | undefined;
  let targetTime = (args.faultTime || "").trim();
  if (args.eventId?.trim()) {
    const requestedId = args.eventId.trim();
    try {
      event = await callGbosBackend<Record<string, unknown>>(
        ctx, "GET", `/gbos2/events/${encodeURIComponent(requestedId)}`,
      );
    } catch (error) {
      return {
        tool,
        summary: `未能读取报警事件 ID「${requestedId}」：${error instanceof Error ? error.message : "事件不存在或无权查看"}`,
        data: { noEvent: true, eventId: requestedId },
      };
    }
    const eventVehicleId = String(event.vehicleId || "");
    if (!eventVehicleId || (vehicleId && eventVehicleId !== vehicleId)) {
      return { tool, summary: "报警事件与指定车辆不一致。请核对报警事件 ID 和车辆。", data: {} };
    }
    vehicleId = eventVehicleId;
  }
  if (!event && !targetTime) {
    if (!vehicleId && !args.fleet) return { tool, summary: "请提供车牌或报警事件 ID，以便定位冻结帧。", data: {} };
    const from = args.from || beijingDate(-29);
    const to = args.to || beijingDate(0);
    const faultCode = args.faultCode?.trim();
    const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(ctx, "POST", "/gbos2/events/query", {
      page: 1, pageSize: 1,
      filters: { ...(vehicleId ? { vehicleId } : {}), faultOnly: "true", from, to, ...(faultCode ? { faultCode } : {}) },
    });
    event = page.rows?.[0];
    if (!event) return { tool, summary: `${from} 至 ${to}，${vehicleId ? "指定车辆" : "授权车队"}未查到${faultCode ? ` ${faultCode} ` : "带报码的"}报警。`, data: { noEvent: true } };
  }
  if (event) {
    vehicleId ||= String(event.vehicleId || "");
    targetTime = String(event.报警开始时间 || event.startedAt || "");
    plateNo = String(event.车辆 || plateNo);
  }
  if (!vehicleId) return { tool, summary: "请提供车牌和触发时间，或给出报警事件 ID，以便定位冻结帧。", data: {} };
  const targetTs = parseBeijingTimestamp(targetTime);
  if (!Number.isFinite(targetTs)) {
    return { tool, summary: "缺少可定位的触发时刻，请提供北京时间到分钟或报警事件 ID。", data: {} };
  }
  const requestedMinutes = Number(args.windowMinutes ?? 10);
  const windowMs = Math.min(Math.max(Number.isFinite(requestedMinutes) ? requestedMinutes : 10, 2), 60) * 60_000;
  const from = new Date(targetTs - windowMs).toISOString();
  const to = new Date(targetTs + windowMs).toISOString();
  const evidence = event ? faultEventEvidence(event) : undefined;
  const triggerFaultInfo = evidence ? [evidence.type, evidence.code].filter(Boolean).join(" · ") : "";
  const displayTime = displayBeijingTimestamp(targetTs);

  const subsystems = [
    { path: "vehicleControlUnit", label: "整车控制器(VCU)" },
    { path: "PowerBattery", label: "动力电池(BMS)" },
    { path: "DrivingMotor", label: "驱动电机" },
    { path: "ThermalManagement", label: "热管理" },
  ];

  const snapshots = await Promise.all(
    subsystems.map(async sub => {
      let page;
      try {
        page = await callGbosBackend<{ total?: number; rows: Record<string, unknown>[] }>(
          ctx, "POST", `/gbos2/telemetry/signals/${sub.path}/query`,
          { page: 1, pageSize: 200, filters: { vehicleId, from, to } },
        );
      } catch (error) {
        return {
          subsystem: sub.label, sampleCount: 0, state: "unavailable",
          error: error instanceof Error ? error.message : "查询失败",
          activeFaults: [], topTrends: [], topStates: [],
        };
      }
      const rows = (page.rows || []).filter(row => {
        const stamp = parseBeijingTimestamp(String(row.数据时间 || ""));
        return stamp >= targetTs - windowMs && stamp < targetTs + windowMs;
      });

      const analyzed = analyzeSubsystemRows(rows, sub.path);
      return {
        subsystem: sub.label,
        sampleCount: analyzed.sampleCount,
        state: !rows.length ? "empty" : Number(page.total || 0) > rows.length ? "partial" : "available",
        total: page.total ?? rows.length,
        activeFaults: (analyzed.faultCodeSignals || [])
          .filter(f => f.faultSamples > 0)
          .slice(0, 4)
          .map(f => {
            const top = f.occurrences.find(o => !o.isNormal);
            return { field: f.field, code: top?.normalizedCode, level: top?.level, description: top?.description };
          }),
        topTrends: analyzed.numericSignals.slice(0, 4).map(n => ({
          field: n.field,
          unit: n.unit,
          first: n.first,
          last: n.last,
          delta: n.delta,
          min: n.min,
          max: n.max,
        })),
        topStates: analyzed.stateSignals.slice(0, 3).map(s => ({
          field: s.field,
          transitions: s.transitions,
          values: s.topValues.slice(0, 2).map(v => v.decodedLabel || v.value),
        })),
      };
    }),
  );

  const hitSystems = snapshots.filter(s => s.sampleCount > 0);
  const sourceCoverage = snapshots.map(sub => `${sub.subsystem} ${sub.state === "unavailable"
    ? "查询失败" : sub.state === "empty" ? "窗口无采样" : `${sub.sampleCount} 点${sub.state === "partial" ? "（部分）" : ""}`}`).join("，");
  const allFaults = hitSystems.flatMap(s => s.activeFaults).slice(0, 3);
  const freezeWidget: AgentInlineWidget = {
    kind: "freeze_strip",
    title: `冻结帧关联：${plateNo || vehicleId}`,
    subtitle: `${displayTime}（北京时间）${triggerFaultInfo ? ` · ${triggerFaultInfo}` : ""}`,
    badge: `${hitSystems.length}/4 子系统命中`,
    vehicleId,
    plateNo: plateNo || vehicleId,
    from,
    to,
    path: "/history/playline",
    eventId: evidence?.eventId,
    metrics: [
      { label: "窗口报码", value: allFaults.length ? allFaults.map(f => f.code || f.field).join(", ") : hitSystems.length ? "已查样本未见异常码" : "窗口无可用证据" },
      ...(evidence?.eventId ? [{ label: "事件 ID", value: evidence.eventId }] : []),
      ...hitSystems.slice(0, 2).map(s => ({
        label: s.subsystem,
        value: s.topTrends[0] ? `${s.topTrends[0].field} ${s.topTrends[0].first}→${s.topTrends[0].last}` : `${s.sampleCount} 采样`,
      })),
    ],
    askPrompt: `对 ${plateNo || vehicleId} 的异常报警给出处置确认单`,
  };
  return {
    tool: "correlate_fault_freeze_frame",
    summary: `「${plateNo || vehicleId}」在北京时间 ${displayTime} 前后各 ${windowMs / 60_000} 分钟，${sourceCoverage}。`,
    data: {
      vehicleId,
      plateNo: plateNo || vehicleId,
      referenceTime: displayTime,
      triggerFault: triggerFaultInfo || "用户指定触发时间",
      evidence,
      window: { from, to, timeZone: "Asia/Shanghai" },
      subsystems: snapshots,
    },
    widgets: [freezeWidget],
    actions: [
      { type: "open_report", label: "打开该车图文报告", vehicleId, from: displayBeijingTimestamp(Date.parse(from)).slice(0, 10), to: displayBeijingTimestamp(Date.parse(to)).slice(0, 10) },
      { type: "focus_vehicle", label: `定位车辆 ${plateNo || vehicleId}`, vehicleId, plateNo: plateNo || vehicleId, path: "/index" },
      { type: "navigate", label: "前往历史轨迹回放", path: "/history/playline" },
    ],
  };
}

/** 查询维保记录、年检记录、保险记录与到期提醒规则。 */
export async function toolQueryMaintenanceReminders(
  ctx: ToolContext,
  args: { category?: "maintain" | "inspection" | "insurance" | "reminders" | "all"; vehicleName?: string },
): Promise<ToolExecutionResult> {
  const cat = args.category || "all";
  const targets: { key: string; label: string; endpoint: string; path: string }[] = [
    { key: "reminders", label: "到期提醒查询", endpoint: "/gbos2/rules/reminders/query", path: "/base/maintenance/expireQuery" },
    { key: "maintain", label: "维保记录", endpoint: "/gbos2/maintenance/maintain/query", path: "/base/maintenance/MainRecord" },
    { key: "inspection", label: "年检记录", endpoint: "/gbos2/maintenance/inspection/query", path: "/base/maintenance/inspection" },
    { key: "insurance", label: "保险记录", endpoint: "/gbos2/maintenance/insurance/query", path: "/base/maintenance/insurance" },
  ].filter(t => cat === "all" || t.key === cat);

  const kw = (args.vehicleName || "").trim().toLowerCase();
  const sections: Record<string, unknown> = {};
  const actions: AgentAction[] = [];
  let totalRows = 0;

  for (const t of targets) {
    try {
      const page = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(ctx, "POST", t.endpoint, {
        page: 1,
        pageSize: 15,
        filters: {},
      });
      const filtered = kw
        ? (page.rows || []).filter(r => JSON.stringify(r).toLowerCase().includes(kw))
        : page.rows || [];
      totalRows += filtered.length;
      sections[t.label] = { total: kw ? filtered.length : page.total, rows: filtered.slice(0, 6) };
      actions.push({ type: "navigate", label: `打开${t.label}`, path: t.path });
    } catch (err) {
      sections[t.label] = { error: err instanceof Error ? err.message : "无访问权限" };
    }
  }

  return {
    tool: "query_maintenance_reminders",
    summary: `已查询维保/年检/保险及到期提醒（共命中 ${totalRows} 条明细）。`,
    data: sections,
    actions: actions.slice(0, 3),
  };
}

/** 查询车辆能耗分析、单车能耗排名、充电记录与空调使用统计。 */
export async function toolQueryEnergyCharging(
  ctx: ToolContext,
  args: { kind?: "energy" | "charge" | "air" | "all"; from?: string; to?: string; vehicleName?: string },
): Promise<ToolExecutionResult> {
  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const kind = args.kind || "all";
  const kw = (args.vehicleName || "").trim().toLowerCase();

  const endpoints: { key: string; label: string; endpoint: string; path: string }[] = [
    { key: "energy", label: "车辆能耗", endpoint: "/gbos2/reports/energy/query", path: "/base/energyManage/energyConsume" },
    { key: "energy_analysis", label: "能耗分析", endpoint: "/gbos2/reports/energy-analysis/query", path: "/base/energyManage/ecStatistics" },
    { key: "charge", label: "充电记录", endpoint: "/gbos2/reports/charge/query", path: "/base/chargeManage/chargeRecord" },
    { key: "air", label: "空调使用统计", endpoint: "/gbos2/reports/air-usage/query", path: "/base/energyManage/airUsage" },
  ].filter(item => kind === "all" || item.key.startsWith(kind));

  const data: Record<string, unknown> = { from, to };
  const actions: AgentAction[] = [];
  let totalHits = 0;

  for (const ep of endpoints) {
    try {
      const page = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(ctx, "POST", ep.endpoint, {
        page: 1,
        pageSize: 15,
        filters: { from, to },
      });
      const rows = kw ? (page.rows || []).filter(r => JSON.stringify(r).toLowerCase().includes(kw)) : page.rows || [];
      totalHits += rows.length;
      data[ep.label] = { total: kw ? rows.length : page.total, rows: rows.slice(0, 6) };
      actions.push({ type: "navigate", label: `打开${ep.label}`, path: ep.path });
    } catch (err) {
      data[ep.label] = { error: err instanceof Error ? err.message : "暂无数据" };
    }
  }

  return {
    tool: "query_energy_charging",
    summary: `已查询 ${from} ~ ${to} 能耗、充电与空调使用统计（命中 ${totalHits} 条）。`,
    data,
    actions: actions.slice(0, 3),
  };
}

/** 查询电子围栏定义与平台指令下发日志。 */
export async function toolQueryFencesCommands(
  ctx: ToolContext,
  args: { kind?: "fences" | "commands" | "all"; keyword?: string },
): Promise<ToolExecutionResult> {
  const kind = args.kind || "all";
  const kw = (args.keyword || "").trim().toLowerCase();
  const data: Record<string, unknown> = {};
  const actions: AgentAction[] = [];

  if (kind === "all" || kind === "commands") {
    try {
      const cmd = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(
        ctx,
        "POST",
        "/gbos2/commands/query",
        { page: 1, pageSize: 15, filters: {} },
      );
      const rows = kw ? (cmd.rows || []).filter(r => JSON.stringify(r).toLowerCase().includes(kw)) : cmd.rows || [];
      data.commands = { total: kw ? rows.length : cmd.total, rows: rows.slice(0, 8) };
      actions.push({ type: "navigate", label: "打开指令下发日志", path: "/history/message" });
    } catch (err) {
      data.commands = { error: err instanceof Error ? err.message : "无权查看指令日志" };
    }
  }

  if (kind === "all" || kind === "fences") {
    try {
      const fences = await callGbosBackend<{ total: number; rows: Record<string, unknown>[] }>(
        ctx,
        "POST",
        "/gbos2/fences/query",
        { page: 1, pageSize: 20, filters: {} },
      );
      const rows = kw ? (fences.rows || []).filter(r => JSON.stringify(r).toLowerCase().includes(kw)) : fences.rows || [];
      data.fences = { total: kw ? rows.length : fences.total, rows: rows.slice(0, 8) };
      actions.push({ type: "navigate", label: "打开监控中心查看围栏", path: "/index" });
    } catch (err) {
      data.fences = { error: err instanceof Error ? err.message : "仅管理员可查看围栏规则详情" };
    }
  }

  return {
    tool: "query_fences_commands",
    summary: "已查询电子围栏与指令下发记录。",
    data,
    actions,
  };
}

/** 主动生成《车队每日运营风险巡检晨报》：汇总在线率、近7天高风险车辆、高频故障码、未闭环报警及在离线异常。 */
export async function toolGenerateDailyRiskBrief(ctx: ToolContext): Promise<ToolExecutionResult> {
  const from = beijingDate(-6);
  const to = beijingDate(0);
  const [fleetRes, reportRes, alarmRes] = await Promise.all([
    toolSearchVehicles(ctx, { limit: 30 }).catch(() => null),
    toolGetVehicleProfileReport(ctx, { from, to }).catch(() => null),
    toolQueryFaultAlarms(ctx, { from: beijingDate(-1), to, limit: 12 }).catch(() => null),
  ]);

  const fleetData = (fleetRes?.data || {}) as {
    totalAuthorized?: number;
    vehicles?: { name: string; status: string; speed: number | null; soc: number | null }[];
  };
  const vList = fleetData.vehicles || [];
  const onlineCount = vList.filter(v => ["在线", "行驶", "ACC开"].includes(v.status)).length;
  const offlineVehicles = vList.filter(v => v.status === "离线").map(v => v.name);
  const lowSocVehicles = vList.filter(v => typeof v.soc === "number" && v.soc <= 20).map(v => `${v.name}(${v.soc}%)`);

  const repData = (reportRes?.data || {}) as {
    summary?: Record<string, unknown>;
    faultCodes?: { faultCode: string; eventType: string; occurrences: number }[];
    highlights?: string[];
  };
  const alarmData = (alarmRes?.data || {}) as { total?: number; rows?: Record<string, unknown>[] };

  return {
    tool: "generate_daily_risk_brief",
    summary: `已完成车队主动风控巡检（覆盖 ${fleetData.totalAuthorized ?? vList.length} 辆车，在线样本 ${onlineCount}/${vList.length}，近2日报警 ${alarmData.total ?? 0} 条）。`,
    data: {
      window: `${from} ~ ${to}`,
      fleetSnapshot: {
        totalAuthorized: fleetData.totalAuthorized ?? vList.length,
        sampledOnline: onlineCount,
        offlineVehicles: offlineVehicles.slice(0, 8),
        lowSocVehicles: lowSocVehicles.slice(0, 6),
      },
      profileSummary: repData.summary || {},
      topFaultCodes: (repData.faultCodes || []).slice(0, 5),
      recent2DaysAlarms: alarmData.total ?? 0,
      recentAlarmSamples: (alarmData.rows || []).slice(0, 5),
    },
    reportPayload: reportRes?.reportPayload,
    widgets: [
      {
        kind: "risk_strip",
        title: `车队每日风控巡检 (${from} ~ ${to})`,
        subtitle: lowSocVehicles.length ? `低电量关注：${lowSocVehicles.slice(0, 3).join("、")}` : "暂未发现低 SOC 告警车辆",
        badge: `近2日报警 ${alarmData.total ?? 0} 条`,
        from,
        to,
        path: "/base/Irregular",
        metrics: [
          { label: "授权/在线样本", value: `${onlineCount} / ${vList.length}` },
          { label: "离线车辆", value: `${offlineVehicles.length} 辆` },
          { label: "高频故障码", value: (repData.faultCodes || [])[0]?.faultCode || "暂无" },
        ],
      },
    ],
    actions: [
      { type: "open_report", label: "打开完整车队体检图文报告", from, to },
      { type: "navigate", label: "前往报警管理闭环处置", path: "/base/Irregular" },
    ],
  };
}

// ============================================================================
// 两档权限可交互业务更改工具（Tier 1: 免确认直改；Tier 2: 对比预览 + 二次确认）
// ============================================================================

function deniedResult(tool: string, summary: string): ToolExecutionResult {
  return { tool, summary, data: { forbidden: true } };
}

function checkWritePrivilege(ctx: ToolContext, tool: string, permission: string, label: string): ToolExecutionResult | null {
  if (accessLevel(ctx.identity) !== "admin") {
    return deniedResult(tool, `当前账号为只读角色（viewer），无权执行「${label}」。仅个人偏好调整与查询在您的权限范围内。`);
  }
  if (!hasPermission(ctx.identity, permission)) {
    return deniedResult(tool, `当前账号缺少后端权限 \`${permission}\`，无法执行「${label}」。`);
  }
  return null;
}

async function resolveTargetVehicle(
  ctx: ToolContext,
  vehicleId?: string,
  vehicleName?: string,
): Promise<{ id: string; name: string; raw?: Record<string, unknown> } | null> {
  const cleanId = (vehicleId || "").trim();
  const cleanName = (vehicleName || "").trim();
  if (cleanId) return { id: cleanId, name: cleanName || cleanId };
  if (!cleanName) return null;
  const target = await resolveVehicleIdentifier(ctx, cleanName);
  return "error" in target ? null : target;
}

function makeDiff(field: string, beforeVal: unknown, afterVal: unknown): ActionDiffItem {
  const fmt = (v: unknown) => {
    if (v === undefined || v === null || v === "") return "—";
    if (typeof v === "boolean") return v ? "是" : "否";
    return String(v);
  };
  return { field, before: fmt(beforeVal), after: fmt(afterVal) };
}

/**
 * [Tier 1 · 免确认直改] 设置本人监控视图中的车辆收藏与个人分组（不更改车辆组织归属）。
 */
export async function toolSetVehiclePreference(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; favorite?: boolean; group?: string },
): Promise<ToolExecutionResult> {
  if (!hasPermission(ctx.identity, "gbos2:monitor:read")) {
    return deniedResult("set_vehicle_preference", "当前账号无监控查看权限（gbos2:monitor:read），无法修改个人车辆分组与收藏。");
  }
  const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(ctx, "POST", "/gbos2/monitor/query", {
    page: 1,
    pageSize: 200,
    filters: {},
  });
  const kw = (args.vehicleId || args.vehicleName || "").trim().toLowerCase();
  const target = (page.rows || []).find(r => {
    const id = String(r.id || r._id || "");
    const name = String(r.name || r.车牌号 || r.vin || "");
    return kw ? id.toLowerCase() === kw || name.toLowerCase().includes(kw) || id.toLowerCase().includes(kw) : false;
  });
  if (!target) {
    return {
      tool: "set_vehicle_preference",
      summary: `未在当前授权车辆中找到「${args.vehicleName || args.vehicleId || "指定车辆"}」，请确认车牌或车辆 ID。`,
      data: { found: false },
    };
  }

  const id = String(target.id || target._id);
  const plate = String(target.name || target.车牌号 || id);
  const oldFavorite = Boolean(target.favorite);
  const oldGroup = String(target.个人分组 || target.personalGroup || target.group || "");
  const nextFavorite = typeof args.favorite === "boolean" ? args.favorite : oldFavorite;
  const nextGroup = typeof args.group === "string" ? args.group.trim().slice(0, 64) : oldGroup;

  await callGbosBackend<void>(ctx, "PUT", `/gbos2/monitor/vehicles/${encodeURIComponent(id)}/preference`, {
    favorite: nextFavorite,
    group: nextGroup,
  });

  const diff: ActionDiffItem[] = [];
  if (nextFavorite !== oldFavorite) diff.push(makeDiff("收藏状态", oldFavorite ? "已收藏" : "未收藏", nextFavorite ? "已收藏" : "未收藏"));
  if (nextGroup !== oldGroup) diff.push(makeDiff("个人分组", oldGroup || "未分组", nextGroup || "未分组"));
  if (!diff.length) diff.push(makeDiff("个人偏好", `${oldFavorite ? "已收藏" : "未收藏"} / ${oldGroup || "未分组"}`, `${nextFavorite ? "已收藏" : "未收藏"} / ${nextGroup || "未分组"}`));

  const autoExec: AutoExecutedAction = {
    id: `auto-${crypto.randomUUID().slice(0, 12)}`,
    tier: "auto",
    tool: "set_vehicle_preference",
    title: `已直接更新车辆个人偏好：${plate}`,
    targetName: plate,
    summary: `已自动将「${plate}」设置为${nextFavorite ? "已收藏" : "未收藏"}${nextGroup ? `，个人分组「${nextGroup}」` : ""}。`,
    diff,
    undoPrompt: `把 ${plate} 恢复为${oldFavorite ? "收藏" : "取消收藏"}并${oldGroup ? `分回个人分组「${oldGroup}」` : "清空个人分组"}`,
    navigatePath: "/index",
    executedAt: new Date().toISOString(),
  };

  return {
    tool: "set_vehicle_preference",
    summary: autoExec.summary,
    data: { vehicleId: id, plateNo: plate, favorite: nextFavorite, group: nextGroup, tier: "auto" },
    autoExecutions: [autoExec],
    actions: [{ type: "focus_vehicle", label: `在监控地图聚焦 ${plate}`, vehicleId: id, plateNo: plate, path: "/index" }],
  };
}

/**
 * [Tier 1 · 免确认直改] 更新当前登录用户的监控中心个人显示与刷新偏好。
 */
export async function toolUpdateMonitorHabit(
  ctx: ToolContext,
  args: {
    positionRefresh?: number;
    alarmRefresh?: number;
    vehicleDisplay?: "车牌号" | "自编号";
    mapProvider?: "百度地图" | "谷歌地图";
  },
): Promise<ToolExecutionResult> {
  if (!hasPermission(ctx.identity, "gbos2:monitor:read")) {
    return deniedResult("update_monitor_habit", "当前账号无监控权限（gbos2:monitor:read），无法修改个人监控习惯。");
  }
  const current = await callGbosBackend<Record<string, unknown>>(ctx, "GET", "/gbos2/monitor/habit");
  const clampSec = (val: unknown, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(3600, Math.max(5, Math.round(n))) : fallback;
  };
  const oldPos = clampSec(current.positionRefresh, 30);
  const oldAlarm = clampSec(current.alarmRefresh, 30);
  const oldDisplay = String(current.vehicleDisplay || "车牌号") === "自编号" ? "自编号" : "车牌号";
  const oldMap = String(current.mapProvider || "百度地图") === "谷歌地图" ? "谷歌地图" : "百度地图";

  const nextPos = args.positionRefresh != null ? clampSec(args.positionRefresh, oldPos) : oldPos;
  const nextAlarm = args.alarmRefresh != null ? clampSec(args.alarmRefresh, oldAlarm) : oldAlarm;
  const nextDisplay = args.vehicleDisplay === "车牌号" || args.vehicleDisplay === "自编号" ? args.vehicleDisplay : oldDisplay;
  const nextMap = args.mapProvider === "百度地图" || args.mapProvider === "谷歌地图" ? args.mapProvider : oldMap;

  await callGbosBackend<void>(ctx, "PUT", "/gbos2/monitor/habit", {
    positionRefresh: nextPos,
    alarmRefresh: nextAlarm,
    vehicleDisplay: nextDisplay,
    mapProvider: nextMap,
  });

  const diff: ActionDiffItem[] = [];
  if (nextPos !== oldPos) diff.push(makeDiff("定位刷新间隔", `${oldPos} 秒`, `${nextPos} 秒`));
  if (nextAlarm !== oldAlarm) diff.push(makeDiff("报警刷新间隔", `${oldAlarm} 秒`, `${nextAlarm} 秒`));
  if (nextDisplay !== oldDisplay) diff.push(makeDiff("车辆显示名称", oldDisplay, nextDisplay));
  if (nextMap !== oldMap) diff.push(makeDiff("默认地图底图", oldMap, nextMap));
  if (!diff.length) diff.push(makeDiff("个人监控偏好", `${oldPos}s / ${oldDisplay}`, `${nextPos}s / ${nextDisplay}`));

  const autoExec: AutoExecutedAction = {
    id: `auto-${crypto.randomUUID().slice(0, 12)}`,
    tier: "auto",
    tool: "update_monitor_habit",
    title: "已直接保存您的个人监控偏好",
    targetName: ctx.identity.user.userName,
    summary: `个人监控配置已立即生效：定位 ${nextPos}s · 报警 ${nextAlarm}s · 显示「${nextDisplay}」· 底图「${nextMap}」。`,
    diff,
    undoPrompt: `把我的监控习惯改回：定位刷新 ${oldPos} 秒，报警刷新 ${oldAlarm} 秒，显示${oldDisplay}，地图${oldMap}`,
    navigatePath: "/index",
    executedAt: new Date().toISOString(),
  };

  return {
    tool: "update_monitor_habit",
    summary: autoExec.summary,
    data: { positionRefresh: nextPos, alarmRefresh: nextAlarm, vehicleDisplay: nextDisplay, mapProvider: nextMap, tier: "auto" },
    autoExecutions: [autoExec],
    actions: [{ type: "navigate", label: "打开监控中心查看", path: "/index" }],
  };
}

/**
 * [Tier 2 · 二次确认] 拟定平台规则/报警等级/车辆里程/维保提醒策略更改，生成 Diff 确认卡。
 */
export async function toolProposeRuleChange(
  ctx: ToolContext,
  args: {
    scope: "platform" | "alarm" | "vehicle" | "reminder";
    kind?: string;
    ruleName?: string;
    vehicleId?: string;
    vehicleName?: string;
    status?: "启用" | "停用";
    speedLimit?: number;
    durationSec?: number;
    startTime?: string;
    endTime?: string;
    alarmLevel?: "零级" | "一级" | "二级" | "三级";
    mileageMode?: "仪表里程" | "GPS里程";
    serviceExpireDate?: string;
    maintainIntervalKm?: number;
    maintainIntervalDays?: number;
    reminderAdvanceDays?: number;
    reason?: string;
  },
): Promise<ToolExecutionResult> {
  const denied = checkWritePrivilege(ctx, "propose_rule_change", "gbos2:rule:write", "修改规则或提醒策略");
  if (denied) return denied;

  const scope = args.scope || "platform";
  if (scope === "vehicle" || scope === "reminder") {
    const veh = await resolveTargetVehicle(ctx, args.vehicleId, args.vehicleName);
    if (!veh) {
      return { tool: "propose_rule_change", summary: "未匹配到目标车辆，请指定车牌号或车辆 ID。", data: { matched: 0 } };
    }
    const kind = scope;
    const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(
      ctx,
      "POST",
      `/gbos2/rules/${scope}/${kind}/query`,
      { page: 1, pageSize: 20, filters: { keyword: veh.name } },
    );
    const cur = (page.rows || []).find(r => String(r.vehicleId || r._id) === veh.id) || (page.rows || [])[0] || {};
    const expectedVersion = Number(cur._version ?? 0);

    if (scope === "vehicle") {
      const oldMode = String(cur.里程方案 || "GPS里程");
      const oldExpire = String(cur.服务到期时间 || "");
      const nextMode = args.mileageMode || (oldMode === "仪表里程" ? "仪表里程" : "GPS里程");
      const nextExpire = args.serviceExpireDate ?? oldExpire;
      const values: Record<string, unknown> = {
        vehicleId: veh.id,
        里程方案: nextMode,
        ...(nextExpire ? { 服务到期时间: nextExpire } : {}),
      };
      const diff: ActionDiffItem[] = [
        makeDiff("里程方案", oldMode, nextMode),
        ...(args.serviceExpireDate !== undefined ? [makeDiff("服务到期时间", oldExpire, nextExpire)] : []),
      ];
      const confirmation: PendingConfirmation = {
        id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
        kind: "rule_update",
        tier: "confirm",
        riskLevel: "medium",
        impactScope: `单车业务规则：${veh.name}`,
        diff,
        plan: {
          method: "PUT",
          endpoint: `/gbos2/rules/vehicle/vehicle/${encodeURIComponent(veh.id)}`,
          body: { expectedVersion, values },
          requiredPermission: "gbos2:rule:write",
          targetPath: "/operationManage/vehicleRule",
        },
        title: `车辆里程规则变更：${veh.name}`,
        alarmId: veh.id,
        expectedVersion,
        vehicleName: veh.name,
        alarmType: "车辆里程方案",
        currentStatus: oldMode,
        target: "HANDLED",
        reason: args.reason || `AI 协助调整车辆里程方案为 ${nextMode}`,
        status: "pending",
      };
      return {
        tool: "propose_rule_change",
        summary: `已为「${veh.name}」生成车辆规则变更预览卡（待确认）。`,
        data: { confirmation },
        confirmations: [confirmation],
      };
    }

    // reminder
    const oldKm = Number(cur["维保间隔里程(km)"] ?? 10000);
    const oldDays = Number(cur["维保间隔天数"] ?? 180);
    const oldAdv = Number(cur["维保提醒提前天数"] ?? 15);
    const nextKm = args.maintainIntervalKm ?? oldKm;
    const nextDays = args.maintainIntervalDays ?? oldDays;
    const nextAdv = args.reminderAdvanceDays ?? oldAdv;
    const values: Record<string, unknown> = {
      vehicleId: veh.id,
      "维保初始里程(km)": cur["维保初始里程(km)"] ?? 0,
      "维保初始日期": cur["维保初始日期"] || beijingDate(0),
      "维保间隔里程(km)": nextKm,
      "维保间隔天数": nextDays,
      "年检提醒提前天数": cur["年检提醒提前天数"] ?? 30,
      "保险提醒提前天数": cur["保险提醒提前天数"] ?? 30,
      "维保提醒提前天数": nextAdv,
      "维保提醒提前里程(km)": cur["维保提醒提前里程(km)"] ?? 500,
    };
    const diff: ActionDiffItem[] = [];
    if (nextKm !== oldKm) diff.push(makeDiff("维保间隔里程(km)", oldKm, nextKm));
    if (nextDays !== oldDays) diff.push(makeDiff("维保间隔天数", oldDays, nextDays));
    if (nextAdv !== oldAdv) diff.push(makeDiff("维保提醒提前天数", oldAdv, nextAdv));
    if (!diff.length) diff.push(makeDiff("提醒阈值", `${oldKm}km / ${oldDays}天`, `${nextKm}km / ${nextDays}天`));

    const confirmation: PendingConfirmation = {
      id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
      kind: "rule_update",
      tier: "confirm",
      riskLevel: "medium",
      impactScope: `车辆到期提醒策略：${veh.name}`,
      diff,
      plan: {
        method: "PUT",
        endpoint: `/gbos2/rules/reminder/reminder/${encodeURIComponent(veh.id)}`,
        body: { expectedVersion, values },
        requiredPermission: "gbos2:rule:write",
        targetPath: "/operationManage/expireReminder",
      },
      title: `到期提醒阈值修改：${veh.name}`,
      alarmId: veh.id,
      expectedVersion,
      vehicleName: veh.name,
      alarmType: "维保到期提醒策略",
      currentStatus: `${oldKm}km / ${oldDays}天`,
      target: "HANDLED",
      reason: args.reason || "AI 协助调整保养到期提醒阈值",
      status: "pending",
    };
    return {
      tool: "propose_rule_change",
      summary: `已为「${veh.name}」生成维保到期提醒变更预览卡（待确认）。`,
      data: { confirmation },
      confirmations: [confirmation],
    };
  }

  if (scope === "alarm") {
    const kind = args.kind === "fault" ? "fault" : "alarm";
    const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(
      ctx,
      "POST",
      `/gbos2/rules/alarm/${kind}/query`,
      { page: 1, pageSize: 50, filters: {} },
    );
    const kw = (args.ruleName || "").trim().toLowerCase();
    const row = (page.rows || []).find(r => !kw || String(r.报警项 || "").toLowerCase().includes(kw));
    if (!row) {
      return { tool: "propose_rule_change", summary: `未找到报警项「${args.ruleName || ""}」。`, data: { matched: 0 } };
    }
    const id = String(row._id || row.id);
    const expectedVersion = Number(row._version ?? 0);
    const oldLevel = String(row.报警等级 || "一级");
    const nextLevel = args.alarmLevel || oldLevel;
    const confirmation: PendingConfirmation = {
      id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
      kind: "rule_update",
      tier: "confirm",
      riskLevel: "high",
      impactScope: `全局报警等级规则：${String(row.报警项 || id)}`,
      diff: [
        makeDiff("报警项", row.报警项, row.报警项),
        makeDiff("报警等级", oldLevel, nextLevel),
      ],
      plan: {
        method: "PUT",
        endpoint: `/gbos2/rules/alarm/${kind}/${encodeURIComponent(id)}`,
        body: { expectedVersion, values: { 报警项: row.报警项, 报警等级: nextLevel } },
        requiredPermission: "gbos2:rule:write",
        targetPath: "/operationManage/alarmSetting",
      },
      title: `修改报警等级：${String(row.报警项 || id)}`,
      alarmId: id,
      expectedVersion,
      vehicleName: String(row.报警项 || "报警规则"),
      alarmType: "报警等级设定",
      currentStatus: oldLevel,
      target: "HANDLED",
      reason: args.reason || `将报警等级调整为 ${nextLevel}`,
      status: "pending",
    };
    return {
      tool: "propose_rule_change",
      summary: `已生成报警等级调整预览卡：「${String(row.报警项)}」${oldLevel} → ${nextLevel}。`,
      data: { confirmation },
      confirmations: [confirmation],
    };
  }

  // platform rule: "超速" | "疲劳驾驶" | "报警规则"
  const platformKind =
    args.kind && ["报警规则", "超速", "疲劳驾驶"].includes(args.kind)
      ? args.kind
      : /疲劳/.test(args.ruleName || "")
        ? "疲劳驾驶"
        : /超速/.test(args.ruleName || "")
          ? "超速"
          : "超速";
  const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(
    ctx,
    "POST",
    `/gbos2/rules/platform/${encodeURIComponent(platformKind)}/query`,
    { page: 1, pageSize: 30, filters: {} },
  );
  const kw = (args.ruleName || "").trim().toLowerCase();
  const listRow = (page.rows || []).find(r => !kw || String(r.策略名称 || "").toLowerCase().includes(kw)) || (page.rows || [])[0];
  if (!listRow) {
    return { tool: "propose_rule_change", summary: `未在「${platformKind}」策略中找到现有规则，无法自动修改。`, data: { matched: 0 } };
  }
  const ruleId = String(listRow._id || listRow.id);
  const detail = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "GET",
    `/gbos2/rules/platform/${encodeURIComponent(platformKind)}/${encodeURIComponent(ruleId)}`,
  );
  const expectedVersion = Number(detail._version ?? listRow._version ?? 0);
  const curName = String(detail.策略名称 || listRow.策略名称 || platformKind);
  const oldStatus = String(detail.状态 || "启用");
  const oldSpeed = Number(detail["报警限速值(km/h)"] ?? 80);
  const oldDur = Number(detail["持续时长(秒)"] ?? 10);
  const nextStatus = args.status || oldStatus;
  const nextSpeed = args.speedLimit ?? oldSpeed;
  const nextDur = args.durationSec ?? oldDur;
  const nextStart = args.startTime ?? String(detail.开始时间 || "00:00");
  const nextEnd = args.endTime ?? String(detail.结束时间 || "23:59");
  const vehicleIds = Array.isArray(detail.vehicleIds) ? detail.vehicleIds : [];

  const values: Record<string, unknown> = {
    策略名称: curName,
    开始时间: nextStart,
    结束时间: nextEnd,
    "报警限速值(km/h)": nextSpeed,
    "持续时长(秒)": nextDur,
    状态: nextStatus,
    vehicleIds,
  };
  const diff: ActionDiffItem[] = [];
  if (nextStatus !== oldStatus) diff.push(makeDiff("策略状态", oldStatus, nextStatus));
  if (nextSpeed !== oldSpeed) diff.push(makeDiff("报警限速值(km/h)", oldSpeed, nextSpeed));
  if (nextDur !== oldDur) diff.push(makeDiff("持续时长(秒)", oldDur, nextDur));
  if (nextStart !== String(detail.开始时间 || "") || nextEnd !== String(detail.结束时间 || "")) {
    diff.push(makeDiff("生效时段", `${detail.开始时间 || "00:00"}-${detail.结束时间 || "23:59"}`, `${nextStart}-${nextEnd}`));
  }
  if (!diff.length) diff.push(makeDiff("策略配置", `${oldStatus} / ${oldSpeed}km/h`, `${nextStatus} / ${nextSpeed}km/h`));

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "rule_update",
    tier: "confirm",
    riskLevel: "high",
    impactScope: `平台「${platformKind}」策略「${curName}」（关联 ${vehicleIds.length} 辆车）`,
    diff,
    plan: {
      method: "PUT",
      endpoint: `/gbos2/rules/platform/${encodeURIComponent(platformKind)}/${encodeURIComponent(ruleId)}`,
      body: { expectedVersion, values },
      requiredPermission: "gbos2:rule:write",
      targetPath: "/operationManage/platformRule",
    },
    title: `平台策略修改确认：${curName}`,
    alarmId: ruleId,
    expectedVersion,
    vehicleName: `${curName}（关联 ${vehicleIds.length} 辆车）`,
    alarmType: platformKind,
    currentStatus: `${oldStatus} · ${oldSpeed} km/h`,
    target: "HANDLED",
    reason: args.reason || `调整平台「${platformKind}」策略参数`,
    status: "pending",
  };
  return {
    tool: "propose_rule_change",
    summary: `已生成平台「${platformKind}」策略变更对比卡，请点击确认执行。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/**
 * [Tier 2 · 二次确认] 拟定单车档案变更（车牌号、VIN、能源类型），先读取原值做 Diff 预览。
 */
export async function toolProposeVehicleUpdate(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; plateNo?: string; vin?: string; energyType?: string; reason?: string },
): Promise<ToolExecutionResult> {
  const denied = checkWritePrivilege(ctx, "propose_vehicle_update", "gbos2:vehicle:edit", "修改车辆档案");
  if (denied) return denied;

  const veh = await resolveTargetVehicle(ctx, args.vehicleId, args.vehicleName);
  if (!veh) {
    return { tool: "propose_vehicle_update", summary: "未匹配到目标车辆档案，请提供车牌或车辆 ID。", data: { matched: 0 } };
  }
  const detail = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "GET",
    `/gbos2/fleet/vehicles/${encodeURIComponent(veh.id)}`,
  );
  const expectedVersion = Number(detail.version ?? detail._version ?? 0);
  const oldPlate = String(detail.plateNo || veh.name);
  const oldVin = String(detail.vin || "");
  const oldEnergy = String(detail.energyType || "纯电");

  const nextPlate = (args.plateNo || oldPlate).trim().slice(0, 64);
  const nextVin = (args.vin !== undefined ? args.vin : oldVin).trim().slice(0, 64);
  const nextEnergy = (args.energyType || oldEnergy).trim().slice(0, 32);

  const diff: ActionDiffItem[] = [];
  if (nextPlate !== oldPlate) diff.push(makeDiff("车牌/自编号", oldPlate, nextPlate));
  if (nextVin !== oldVin) diff.push(makeDiff("VIN 车架号", oldVin, nextVin));
  if (nextEnergy !== oldEnergy) diff.push(makeDiff("能源类型", oldEnergy, nextEnergy));
  if (!diff.length) {
    return {
      tool: "propose_vehicle_update",
      summary: `「${oldPlate}」当前档案字段已与目标值一致，无需变更。`,
      data: { unchanged: true },
    };
  }

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "vehicle_update",
    tier: "confirm",
    riskLevel: "medium",
    impactScope: `车辆核心档案：${oldPlate} (ID: ${veh.id})`,
    diff,
    plan: {
      method: "PUT",
      endpoint: `/gbos2/fleet/vehicles/${encodeURIComponent(veh.id)}`,
      body: { expectedVersion, vin: nextVin, plateNo: nextPlate, energyType: nextEnergy },
      requiredPermission: "gbos2:vehicle:edit",
      targetPath: "/manageCenter/vehicles",
    },
    title: `车辆档案修改确认：${oldPlate}`,
    alarmId: veh.id,
    expectedVersion,
    vehicleName: oldPlate,
    alarmType: "车辆基础档案",
    currentStatus: `${oldPlate} · ${oldEnergy}`,
    target: "HANDLED",
    reason: args.reason || "AI 协助更新车辆基础档案",
    status: "pending",
  };

  return {
    tool: "propose_vehicle_update",
    summary: `已为「${oldPlate}」生成车辆档案修改确认卡，确认后立即写库。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/**
 * [Tier 2 · 二次确认] 拟定电子围栏参数调整、绑定车辆增减或删除，保留几何坐标防破坏。
 */
export async function toolProposeFenceChange(
  ctx: ToolContext,
  args: {
    fenceName?: string;
    fenceId?: string;
    newName?: string;
    speedLimit?: number;
    durationSec?: number;
    startDate?: string;
    endDate?: string;
    addVehicleName?: string;
    removeVehicleName?: string;
    deleteFence?: boolean;
    reason?: string;
  },
): Promise<ToolExecutionResult> {
  const denied = checkWritePrivilege(ctx, "propose_fence_change", "gbos2:fence:write", "修改或删除电子围栏");
  if (denied) return denied;

  const page = await callGbosBackend<{ rows: Record<string, unknown>[] }>(ctx, "POST", "/gbos2/fences/query", {
    page: 1,
    pageSize: 30,
    filters: {},
  });
  const kw = (args.fenceId || args.fenceName || "").trim().toLowerCase();
  const row = (page.rows || []).find(r => {
    const id = String(r._id || r.id || "");
    const name = String(r.name || r.围栏名称 || "");
    return kw ? id.toLowerCase() === kw || name.toLowerCase().includes(kw) : true;
  });
  if (!row) {
    return { tool: "propose_fence_change", summary: `未找到电子围栏「${args.fenceName || args.fenceId || ""}」。`, data: { matched: 0 } };
  }

  const fenceId = String(row._id || row.id);
  const expectedVersion = Number(row._version ?? 0);
  const curName = String(row.name || row.围栏名称 || fenceId);

  if (args.deleteFence) {
    const confirmation: PendingConfirmation = {
      id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
      kind: "fence_update",
      tier: "confirm",
      riskLevel: "high",
      impactScope: `高风险删除围栏「${curName}」（已产生的历史报警事实不受影响）`,
      diff: [makeDiff("操作动作", `存在围栏「${curName}」`, "永久删除围栏定义")],
      plan: {
        method: "DELETE",
        endpoint: `/gbos2/fences/${encodeURIComponent(fenceId)}?expectedVersion=${expectedVersion}`,
        requiredPermission: "gbos2:fence:write",
        targetPath: "/index",
      },
      title: `删除电子围栏确认：${curName}`,
      alarmId: fenceId,
      expectedVersion,
      vehicleName: curName,
      alarmType: "删除电子围栏",
      currentStatus: "生效中",
      target: "HANDLED",
      reason: args.reason || `删除电子围栏「${curName}」`,
      status: "pending",
    };
    return {
      tool: "propose_fence_change",
      summary: `已生成删除电子围栏「${curName}」的高风险确认卡。`,
      data: { confirmation },
      confirmations: [confirmation],
    };
  }

  const oldLimit = Number(row.limit ?? 0);
  const oldDur = Number(row.duration ?? 0);
  const oldStart = String(row.start || "");
  const oldEnd = String(row.end || "");
  const oldVehicles: string[] = Array.isArray(row.vehicleIds) ? row.vehicleIds.map(String) : [];

  const nextName = (args.newName || curName).trim();
  const nextLimit = args.speedLimit != null ? Math.max(0, args.speedLimit) : oldLimit;
  const nextDur = args.durationSec != null ? Math.max(0, Math.round(args.durationSec)) : oldDur;
  const nextStart = args.startDate ?? oldStart;
  const nextEnd = args.endDate ?? oldEnd;
  let nextVehicles = [...oldVehicles];

  const diff: ActionDiffItem[] = [];
  if (args.addVehicleName) {
    const v = await resolveTargetVehicle(ctx, undefined, args.addVehicleName);
    if (v && !nextVehicles.includes(v.id)) {
      nextVehicles.push(v.id);
      diff.push(makeDiff("新增绑定车辆", "未绑定", v.name));
    }
  }
  if (args.removeVehicleName) {
    const v = await resolveTargetVehicle(ctx, undefined, args.removeVehicleName);
    if (v && nextVehicles.includes(v.id)) {
      nextVehicles = nextVehicles.filter(id => id !== v.id);
      diff.push(makeDiff("解绑车辆", v.name, "已移除"));
    }
  }
  if (nextName !== curName) diff.push(makeDiff("围栏名称", curName, nextName));
  if (nextLimit !== oldLimit) diff.push(makeDiff("围栏限速(km/h)", oldLimit, nextLimit));
  if (nextDur !== oldDur) diff.push(makeDiff("持续时长(秒)", oldDur, nextDur));
  if (nextStart !== oldStart || nextEnd !== oldEnd) diff.push(makeDiff("有效期", `${oldStart || "不限"}~${oldEnd || "不限"}`, `${nextStart || "不限"}~${nextEnd || "不限"}`));
  if (!diff.length) diff.push(makeDiff("围栏配置", `${curName} (${oldVehicles.length}车)`, `${nextName} (${nextVehicles.length}车)`));

  const values: Record<string, unknown> = {
    name: nextName,
    kind: row.kind || "多边形",
    points: row.points || [],
    limit: nextLimit,
    duration: nextDur,
    ...(nextStart ? { start: nextStart } : {}),
    ...(nextEnd ? { end: nextEnd } : {}),
    alarms: row.alarms ?? [],
    coordinateSystem: row.coordinateSystem || "WGS84",
    vehicleIds: nextVehicles,
    routeTolerance: row.routeTolerance ?? 50,
  };

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "fence_update",
    tier: "confirm",
    riskLevel: "high",
    impactScope: `电子围栏「${curName}」（关联 ${nextVehicles.length} 辆车）`,
    diff,
    plan: {
      method: "PUT",
      endpoint: `/gbos2/fences/${encodeURIComponent(fenceId)}`,
      body: { expectedVersion, values },
      requiredPermission: "gbos2:fence:write",
      targetPath: "/index",
    },
    title: `电子围栏更新确认：${curName}`,
    alarmId: fenceId,
    expectedVersion,
    vehicleName: curName,
    alarmType: `围栏更新 (${String(row.kind || "多边形")})`,
    currentStatus: `${oldVehicles.length} 辆车 · 限速 ${oldLimit} km/h`,
    target: "HANDLED",
    reason: args.reason || `修改电子围栏「${curName}」设置`,
    status: "pending",
  };
  return {
    tool: "propose_fence_change",
    summary: `已生成电子围栏「${curName}」变更确认卡，请点击确认写入。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/**
 * [Tier 2 · 二次确认] 登记车辆维保记录，确认后入库并由后端计算总费用。
 */
export async function toolProposeMaintenanceRecord(
  ctx: ToolContext,
  args: {
    vehicleId?: string;
    vehicleName?: string;
    maintainType?: string;
    date?: string;
    mileageKm?: number;
    partsCost?: number;
    laborCost?: number;
    otherCost?: number;
    handler?: string;
    vendor?: string;
    remark?: string;
  },
): Promise<ToolExecutionResult> {
  const denied = checkWritePrivilege(ctx, "propose_maintenance_record", "gbos2:maintenance:write", "登记维保记录");
  if (denied) return denied;

  const veh = await resolveTargetVehicle(ctx, args.vehicleId, args.vehicleName);
  if (!veh) {
    return { tool: "propose_maintenance_record", summary: "未找到目标车辆，无法登记维保记录。", data: { matched: 0 } };
  }
  const date = args.date || beijingDate(0);
  const maintainType = (args.maintainType || "常规保养").trim();
  const mileage = Math.max(0, Number(args.mileageKm ?? 0));
  const parts = Math.max(0, Number(args.partsCost ?? 0));
  const labor = Math.max(0, Number(args.laborCost ?? 0));
  const other = Math.max(0, Number(args.otherCost ?? 0));
  const totalEst = parts + labor + other;

  const values: Record<string, unknown> = {
    vehicleId: veh.id,
    维保类型: maintainType,
    维保日期: date,
    "里程(km)": mileage,
    配件费: parts,
    配件费单位: "元",
    工时费: labor,
    工时费单位: "元",
    其他费: other,
    其他费单位: "元",
    经办人: args.handler || ctx.identity.user.nickName || ctx.identity.user.userName,
    维保单位: args.vendor || "平台合作维保站",
    备注: (args.remark || "由 AI 助手辅助登记").slice(0, 200),
  };

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "maintenance_create",
    tier: "confirm",
    riskLevel: "medium",
    impactScope: `新增车辆维保台账：${veh.name}`,
    diff: [
      makeDiff("目标车辆", "—", veh.name),
      makeDiff("维保类型 / 日期", "—", `${maintainType} (${date})`),
      makeDiff("里程与预计费用", "—", `${mileage} km · 合计 ${totalEst} 元`),
    ],
    plan: {
      method: "POST",
      endpoint: "/gbos2/maintenance/maintain",
      body: { expectedVersion: 0, values },
      requiredPermission: "gbos2:maintenance:write",
      targetPath: "/operationManage/maintenance",
    },
    title: `新增维保记录确认：${veh.name}`,
    alarmId: veh.id,
    expectedVersion: 0,
    vehicleName: veh.name,
    alarmType: maintainType,
    currentStatus: "待入库登记",
    target: "HANDLED",
    reason: args.remark || `${maintainType} · ${totalEst}元`,
    status: "pending",
  };
  return {
    tool: "propose_maintenance_record",
    summary: `已为「${veh.name}」生成维保登记预览卡（${maintainType} · ${totalEst} 元），等待确认入库。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/**
 * [Tier 2 · 强制二次确认（绝不降级免确认）] 拟定实车终端远程控制指令，使用幂等键保护，必须点击确认后才入队下发。
 */
export async function toolProposeVehicleCommand(
  ctx: ToolContext,
  args: {
    vehicleId?: string;
    vehicleName?: string;
    commandType: "READ_VERSION" | "MESSAGE" | "MEDIA_INVENTORY" | "MEDIA_UPLOAD" | "CUSTOM";
    messageContent?: string;
    customPayload?: Record<string, unknown>;
    reason?: string;
  },
): Promise<ToolExecutionResult> {
  const denied = checkWritePrivilege(ctx, "propose_vehicle_command", "gbos2:command:write", "下发远程车辆指令");
  if (denied) return denied;

  const veh = await resolveTargetVehicle(ctx, args.vehicleId, args.vehicleName);
  if (!veh) {
    return { tool: "propose_vehicle_command", summary: "未匹配到目标车辆，无法创建远程指令。", data: { matched: 0 } };
  }

  const allowedTypes = ["READ_VERSION", "MESSAGE", "MEDIA_INVENTORY", "MEDIA_UPLOAD", "CUSTOM"] as const;
  const commandType = allowedTypes.includes(args.commandType) ? args.commandType : "READ_VERSION";
  const payload: Record<string, unknown> =
    commandType === "MESSAGE"
      ? { content: (args.messageContent || args.reason || "调度平台提示：请注意行车安全").slice(0, 200) }
      : { ...(args.customPayload || {}), ...(args.reason ? { note: args.reason.slice(0, 120) } : {}) };

  const requestKey = `AI-${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const typeLabelMap: Record<string, string> = {
    READ_VERSION: "读取终端软件与协议版本",
    MESSAGE: "下发调度文本消息至车载终端",
    MEDIA_INVENTORY: "查询终端音视频资源列表",
    MEDIA_UPLOAD: "触发终端多媒体文件回传",
    CUSTOM: "自定义设备指令",
  };

  const confirmation: PendingConfirmation = {
    id: `cfm-${crypto.randomUUID().slice(0, 12)}`,
    kind: "command_dispatch",
    tier: "confirm",
    riskLevel: "high",
    impactScope: `高风险实车控制 · 幂等键 ${requestKey}（不可免确认）`,
    diff: [
      makeDiff("目标车辆", veh.name, `下发 ${commandType}`),
      makeDiff("指令动作", "待下发", typeLabelMap[commandType] || commandType),
      makeDiff("指令参数", "—", JSON.stringify(payload)),
    ],
    plan: {
      method: "POST",
      endpoint: "/gbos2/commands",
      body: {
        requestKey,
        vehicleIds: [veh.id],
        type: commandType,
        payload,
      },
      requiredPermission: "gbos2:command:write",
      targetPath: "/history/message",
    },
    title: `⚠ 远程指令下发确认：${veh.name}`,
    alarmId: requestKey,
    expectedVersion: 0,
    vehicleName: veh.name,
    alarmType: `${typeLabelMap[commandType] || commandType} (${commandType})`,
    currentStatus: "等待人工授权下发",
    target: "HANDLED",
    reason: args.reason || typeLabelMap[commandType] || commandType,
    status: "pending",
  };
  return {
    tool: "propose_vehicle_command",
    summary: `已生成面向「${veh.name}」的远程指令（${commandType}）高风险人工确认卡，必须点击确认后才允许进入设备队列。`,
    data: { confirmation },
    confirmations: [confirmation],
  };
}

/** 深度分析故障时长分档（停驶级 vs 瞬时自恢复）、单车集中度、并发故障簇与未收录定义码。 */
export async function toolAnalyzeFaultClusters(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; minLevel?: number; minDurationSec?: number; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "analyze_fault_clusters", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const minFaultLevel = args.minLevel != null ? String(args.minLevel) : "3";
  const minFaultDurationSec = args.minDurationSec != null ? String(args.minDurationSec) : "10";

  const filters: Record<string, string> = {
    from,
    to,
    reportTemplate: "fault_vcu",
    minFaultLevel,
    minFaultDurationSec,
  };
  if (vehicleId) filters.vehicleId = vehicleId;

  const report = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "POST",
    "/gbos2/reports/vehicle-profile/query",
    { page: 1, pageSize: 20, filters },
  );
  const fr = (report.faultReport || {}) as {
    summary?: {
      totalCount?: number;
      vehicleCount?: number;
      totalDurationSeconds?: number;
      maxDurationSeconds?: number;
      uncataloguedCodeCount?: number;
      topDurationCode?: string;
      topDurationSharePct?: number;
    };
    durationBuckets?: { label: string; count: number; sharePct: number; topFaultsSummary: string }[];
    faultList?: { level: number; faultCode: string; name: string; count: number; vehicleCount: number; durationSharePct: number }[];
    vehicleProfiles?: { plateNo: string; count: number; teamSharePct: number; topSummary: string }[];
    clusters?: { vehicleId: string; plateNo: string; startAt: string; count: number; distinctCodes: number; isMultiSystemCascade: boolean; codesSummary: string }[];
    notablePhenomena?: { index: string; title: string; detail: string }[];
    uncataloguedCodes?: { rawCode: string; canonicalCode: string; occurrences: number }[];
  };

  const sum = fr.summary || {};
  const cascades = (fr.clusters || []).filter(c => c.isMultiSystemCascade || c.count >= 2);
  const topDriver = sum.topDurationCode ? `耗时主因 ${sum.topDurationCode}(占 ${sum.topDurationSharePct ?? 0}%)` : "无单一主因";

  return {
    tool: "analyze_fault_clusters",
    summary: `已完成 ${from}~${to}（≥${minFaultLevel}级、持续≥${minFaultDurationSec}s）深度故障分析：共 ${sum.totalCount ?? 0} 条、涉及 ${sum.vehicleCount ?? 0} 台车，${topDriver}，发现 ${cascades.length} 个并发/长停驶故障簇，未收录码 ${sum.uncataloguedCodeCount ?? 0} 类。`,
    data: {
      from,
      to,
      filters: { minLevel: Number(minFaultLevel), minDurationSeconds: Number(minFaultDurationSec) },
      summary: sum,
      durationBuckets: fr.durationBuckets || [],
      topFaultList: (fr.faultList || []).slice(0, 10),
      vehicleProfiles: (fr.vehicleProfiles || []).slice(0, 10),
      clusters: cascades.slice(0, 10),
      uncataloguedCodes: fr.uncataloguedCodes || [],
      notablePhenomena: fr.notablePhenomena || [],
    },
    widgets: cascades.slice(0, 2).map(c => ({
      kind: "risk_strip",
      title: `并发故障簇 · ${c.plateNo}`,
      subtitle: `${c.startAt} · ${c.count} 条/${c.distinctCodes} 类`,
      badge: c.isMultiSystemCascade ? "多系统级联" : "长停驶/连发",
      vehicleId: c.vehicleId,
      plateNo: c.plateNo,
      path: "/base/Irregular",
      metrics: [
        { label: "并发条数", value: `${c.count} 条` },
        { label: "涉及编码", value: `${c.distinctCodes} 类` },
      ],
      askPrompt: `查 ${c.plateNo} 在 ${c.startAt} 的冻结帧，分析 ${c.codesSummary} 是否由同一个低压或上电根因引起`,
    })),
    actions: [
      {
        type: "open_report",
        label: "打开「VCU 故障情况汇报」完整视图",
        vehicleId: vehicleId || undefined,
        from,
        to,
      },
    ],
  };
}

/** 基于 1 Hz VCU 明细流执行能量回收积分、单趟行程工况切分与充电窗口容量反推。 */
export async function toolAnalyzeTripEnergyRegen(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; electricityPrice?: number; ratedBatteryKwh?: number; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "analyze_trip_energy_regen", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const filters: Record<string, string> = { from, to, reportTemplate: "regen_trip" };
  if (vehicleId) filters.vehicleId = vehicleId;
  if (args.electricityPrice != null && Number.isFinite(args.electricityPrice)) filters.electricityPrice = String(args.electricityPrice);
  if (args.ratedBatteryKwh != null && Number.isFinite(args.ratedBatteryKwh)) filters.ratedBatteryKwh = String(args.ratedBatteryKwh);

  const report = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "POST",
    "/gbos2/reports/vehicle-profile/query",
    { page: 1, pageSize: 20, filters },
  );
  const rr = (report.regenReport || {}) as {
    status?: string;
    reason?: string;
    summary?: Record<string, unknown>;
    dailyTable?: Record<string, unknown>[];
    speedBuckets?: Record<string, unknown>[];
    pedalModes?: Record<string, unknown>[];
    trips?: Record<string, unknown>[];
    chargeWindows?: Record<string, unknown>[];
  };
  if (rr.status !== "available" || !rr.summary) {
    return {
      tool: "analyze_trip_energy_regen",
      summary: rr.reason || "当前时间窗暂无可做 1 Hz 积分分析的 VCU 子系统明细数据。",
      data: { status: rr.status || "unavailable", reason: rr.reason, from, to },
    };
  }
  const s = rr.summary;
  const regenKwh = Number(s.regenKwh ?? 0);
  const contribPct = Number(s.regenContributionPct ?? 0);
  const equivKm = Number(s.equivalentRangeKm ?? 0);
  const savedCost = s.savedCostYuan != null ? `，按电价折算省电 ¥${Number(s.savedCostYuan).toFixed(2)}` : "";
  const capText = s.estimatedCapacityKwh != null ? `，充电反推容量 ${s.estimatedCapacityKwh} kWh` : "";

  return {
    tool: "analyze_trip_energy_regen",
    summary: `已完成「${s.plateNo || vehicleId}」${from}~${to} 1 Hz 能量回收与行程分析（解码 ${s.streamedRows} 行）：回收 ${regenKwh.toFixed(2)} kWh（贡献率 ${contribPct}%），百公里电耗由 ${s.ecWithoutRegen} 降至 ${s.ecWithRegen} kWh/100km（等效多跑 ${equivKm} km${savedCost}${capText}）。`,
    data: {
      from,
      to,
      summary: s,
      dailyTable: rr.dailyTable || [],
      speedBuckets: rr.speedBuckets || [],
      pedalModes: rr.pedalModes || [],
      topTrips: [...(rr.trips || [])].sort((a, b) => Number(b.contributionPct || 0) - Number(a.contributionPct || 0)).slice(0, 8),
      chargeWindows: rr.chargeWindows || [],
    },
    widgets: [
      {
        kind: "risk_strip",
        title: `1 Hz 能量回收：${String(s.plateNo || vehicleId)}`,
        subtitle: `有效行程 ${s.validTripCount ?? 0} 段 · 驻车放电 ${Number(s.parkedDischargeKwh ?? 0).toFixed(2)} kWh`,
        badge: `回收贡献率 ${contribPct}%`,
        vehicleId: String(s.vehicleId || vehicleId),
        plateNo: String(s.plateNo || ""),
        path: "/base/energyManage/energyConsume",
        metrics: [
          { label: "能量回收", value: `${regenKwh.toFixed(2)} kWh` },
          { label: "电耗降幅", value: `${s.ecWithoutRegen}→${s.ecWithRegen}` },
          { label: "容量反推", value: s.estimatedCapacityKwh != null ? `${s.estimatedCapacityKwh} kWh` : "样本不足" },
        ],
      },
    ],
    actions: [
      {
        type: "open_report",
        label: "打开「1 Hz 能量回收行程专报」完整视图",
        vehicleId: String(s.vehicleId || vehicleId) || undefined,
        from,
        to,
      },
    ],
  };
}

/** 核对 1 Hz 逐秒明细积分、平台统计日表、ffill(1) 丢帧补偿、0xFFFF 上电瞬态与 <1 km 低里程断点差异。 */
export async function toolReconcileReportMetrics(
  ctx: ToolContext,
  args: { vehicleId?: string; vehicleName?: string; from?: string; to?: string },
): Promise<ToolExecutionResult> {
  let vehicleId = (args.vehicleId || "").trim();
  if (!vehicleId && args.vehicleName?.trim()) {
    const resolved = await resolveVehicleIdentifier(ctx, args.vehicleName);
    if ("error" in resolved) return { tool: "reconcile_report_metrics", summary: resolved.error, data: {} };
    vehicleId = resolved.id;
  }

  const from = args.from || beijingDate(-6);
  const to = args.to || beijingDate(0);
  const filters: Record<string, string> = { from, to, reportTemplate: "regen_trip" };
  if (vehicleId) filters.vehicleId = vehicleId;

  const report = await callGbosBackend<Record<string, unknown>>(
    ctx,
    "POST",
    "/gbos2/reports/vehicle-profile/query",
    { page: 1, pageSize: 20, filters },
  );
  const rr = (report.regenReport || {}) as {
    status?: string;
    summary?: { plateNo?: string; netEnergyKwh?: number; strictNetEnergyKwh?: number; regenKwh?: number; strictRegenKwh?: number };
    reconciliation?: Record<string, unknown>[];
    qualityStats?: Record<string, unknown>[];
  };
  const fleetOps = (report.fleetOps || {}) as { lowMileageOutliers?: Record<string, unknown>[] };

  const outliers = fleetOps.lowMileageOutliers || [];
  if (rr.status !== "available" || !rr.summary) {
    return {
      tool: "reconcile_report_metrics",
      summary: `已完成 ${from}~${to} 日表异常排查：检测到 ${outliers.length} 个低里程(<1km)畸高电耗日（暂无 1 Hz 明细对账样本）。`,
      data: { from, to, lowMileageOutliers: outliers, physicsAvailable: false },
    };
  }
  const s = rr.summary;
  const ffillDelta = Number(((s.netEnergyKwh ?? 0) - (s.strictNetEnergyKwh ?? 0)).toFixed(3));
  return {
    tool: "reconcile_report_metrics",
    summary: `已完成「${s.plateNo || vehicleId}」口径对账：ffill(1) 主口径净能耗 ${Number(s.netEnergyKwh ?? 0).toFixed(2)} kWh vs 严格不补齐 ${Number(s.strictNetEnergyKwh ?? 0).toFixed(2)} kWh（丢帧补齐影响 +${ffillDelta} kWh），并检查了 ${outliers.length} 个低里程(<1km)异常日。`,
    data: {
      from,
      to,
      physicsAvailable: true,
      summary: s,
      ffillDeltaKwh: ffillDelta,
      reconciliation: rr.reconciliation || [],
      qualityStats: rr.qualityStats || [],
      lowMileageOutliers: outliers,
    },
    actions: [
      {
        type: "open_report",
        label: "打开图文报告核对数据质量与对账明细",
        vehicleId: vehicleId || undefined,
        from,
        to,
      },
    ],
  };
}
