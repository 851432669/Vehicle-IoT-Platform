import { searchKnowledge } from "./rag";
import { getLlmConfig, isLocalOllamaUrl, type LlmOwner } from "./llm-config";

export interface ReportSummaryInput {
  scope?: string;
  vehicleCount?: number;
  forceRefresh?: boolean;
  from?: string;
  to?: string;
  summary?: {
    totalMileage?: number;
    totalPoints?: number;
    avgSpeed?: number;
    movingAvgSpeed?: number;
    maxSpeed?: number;
    avgSoc?: number | null;
    idleRate?: number;
    overspeedRate?: number;
    acUsageRate?: number;
    alarmsPer100Km?: number;
    mtbfKm?: number;
    healthScore?: number;
    healthGrade?: string;
    totalAlarms?: number;
    totalFaults?: number;
    unprocessedAlarms?: number;
    levelCounts?: { level3?: number; level2?: number; level1?: number; level0?: number };
  };
  prediction?: {
    projected7DayTotal?: number;
    projected30DayMileage?: number;
    dailyAvgMileage?: number;
    mileageSlopePerDay?: number;
    mileageTrendDirection?: string;
    alarmTrendDeltaPct?: number;
    peakRiskHour?: string;
    peakRiskHourAlarms?: number;
    riskLevel?: string;
    highRiskVehicles?: string[];
  };
  faultCodes?: {
    faultCode: string;
    eventType?: string;
    description?: string;
    eventLevel?: number;
    occurrences?: number;
    vehicleCount?: number;
    unprocessedCount?: number;
    durationSeconds?: number;
  }[];
  vehicleRanking?: {
    vehicleId: string;
    plateNo: string;
    mileage?: number;
    faults?: number;
    alarms?: number;
    unprocessed?: number;
    healthScore?: number;
    healthGrade?: string;
  }[];
  subsystemAnalysis?: {
    system?: string;
    sampleCount?: number;
    numericSignals?: { field: string; unit?: string; first: number; last: number; delta: number; min: number; max: number; avg: number; range: number }[];
    stateSignals?: {
      field: string;
      transitions: number;
      distinctCount: number;
      topValues?: { value: string; decodedLabel?: string; count: number }[];
    }[];
    faultCodeSignals?: {
      field: string;
      faultSamples: number;
      totalSamples: number;
      occurrences?: { normalizedCode: string; isNormal: boolean; level?: string; description: string; count: number }[];
    }[];
    cumulativeSignals?: { field: string; unit?: string; first: number; last: number; increment: number }[];
    focusedSignal?: { field?: string; kind?: string };
  };
}

export interface FaultDiagnosticItem {
  faultCode: string;
  eventType: string;
  occurrences: number;
  durationSeconds: number;
  protocolRef: string;
  diagnosticNote: string;
}

export interface ActionPlanItem {
  priority: "P0" | "P1" | "P2";
  target: string;
  action: string;
  expectedImpact: string;
}

export interface AiReportInsights {
  mode: "llm-rag" | "expert-rag";
  modelUsed?: string;
  cached?: boolean;
  generatedAt?: string;
  executiveSummary: string;
  riskForecast: string;
  faultDiagnostics: FaultDiagnosticItem[];
  actionPlan: ActionPlanItem[];
}

const REPORT_CACHE_TTL_MS = 10 * 60_000;
const reportInsightsCache = new Map<string, { expiresAt: number; data: AiReportInsights }>();

function buildReportCacheKey(input: ReportSummaryInput, tenantId?: string, model?: string): string {
  const s = input.summary || {};
  const topFaults = (input.faultCodes || []).slice(0, 4).map(f => `${f.faultCode}:${f.occurrences || 0}`).join(",");
  return [
    tenantId || "default",
    model || "expert",
    input.scope || "",
    input.vehicleCount ?? 0,
    input.from || "",
    input.to || "",
    input.subsystemAnalysis?.system || "",
    input.subsystemAnalysis?.focusedSignal?.field || "",
    Number(s.totalMileage || 0).toFixed(1),
    s.totalAlarms ?? 0,
    s.unprocessedAlarms ?? 0,
    topFaults,
  ].join("|");
}

function extractJsonObject(raw: string): Partial<AiReportInsights> | null {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(stripped) as Partial<AiReportInsights>;
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1)) as Partial<AiReportInsights>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function matchFaultKnowledge(faultCodes: NonNullable<ReportSummaryInput["faultCodes"]>, tenantId?: string) {
  return faultCodes.slice(0, 5).map(fault => {
    const query = [fault.faultCode, fault.eventType, fault.description].filter(Boolean).join(" ");
    const hits = searchKnowledge(query, { category: "all", limit: 2, tenantId });
    const protocolHit = hits.find(h => h.doc.category !== "navigation") || hits[0];
    return {
      fault,
      protocolRef: protocolHit ? `${protocolHit.doc.title}（${protocolHit.doc.source}）` : "当前协议库未命中精确条目，建议核对整车厂 VCU/电机故障字典",
      snippet: protocolHit ? protocolHit.doc.content.slice(0, 180) : "",
    };
  });
}

function buildExpertInsights(input: ReportSummaryInput, tenantId?: string): AiReportInsights {
  const s = input.summary || {};
  const p = input.prediction || {};
  const faults = input.faultCodes || [];
  const ranking = input.vehicleRanking || [];

  const score = s.healthScore ?? 90;
  const grade = s.healthGrade || "A";
  const totalMileage = Number(s.totalMileage || 0).toFixed(2);
  const dailyAvg = Number(p.dailyAvgMileage || 0).toFixed(2);
  const proj7 = Number(p.projected7DayTotal || 0).toFixed(2);
  const proj30 = Number(p.projected30DayMileage || 0).toFixed(1);
  const idleRate = Number(s.idleRate || 0).toFixed(1);
  const overspeedRate = Number(s.overspeedRate || 0).toFixed(1);
  const alarmsPer100 = Number(s.alarmsPer100Km || 0).toFixed(2);
  const mtbfKm = Number(s.mtbfKm || 0).toFixed(1);

  const executiveSummary = [
    `【总体评估 · ${grade}级 / ${score}分】${input.from || ""} 至 ${input.to || ""} 统计窗口覆盖 ${input.vehicleCount ?? 0} 辆车，累计行驶 ${totalMileage} km（日均 ${dailyAvg} km，趋势${p.mileageTrendDirection || "平稳"}）。`,
    `工况方面，行驶平均车速 ${Number(s.movingAvgSpeed || s.avgSpeed || 0).toFixed(1)} km/h、峰值 ${Number(s.maxSpeed || 0).toFixed(1)} km/h，停车怠速采样占比 ${idleRate}%，>80km/h 高速占比 ${overspeedRate}%。`,
    `安全与可靠性指标：百公里报警率 ${alarmsPer100} 次/100km，估算平均故障间隔里程（MTBF）约 ${mtbfKm} km；区间共发生报警 ${s.totalAlarms ?? 0} 次、故障码事件 ${s.totalFaults ?? 0} 次（待闭环 ${s.unprocessedAlarms ?? 0} 条）。`,
  ].join(" ");

  const alarmDelta = Number(p.alarmTrendDeltaPct || 0);
  const alarmTrendText =
    alarmDelta > 15
      ? `后半段报警频次较前半段上升 ${alarmDelta.toFixed(1)}%，存在异常集中爆发倾向`
      : alarmDelta < -15
        ? `后半段报警频次较前半段回落 ${Math.abs(alarmDelta).toFixed(1)}%，运行风险正逐步收敛`
        : "报警频次整体保持平稳波动";
  const riskVehiclesText =
    p.highRiskVehicles && p.highRiskVehicles.length > 0
      ? `需重点跟踪车辆：${p.highRiskVehicles.join("、")}。`
      : "当前暂无健康分低于 85 分的高风险单车。";

  const sub = input.subsystemAnalysis;
  let subsystemNote = "";
  if (sub && (sub.sampleCount ?? 0) > 0) {
    const topNum = sub.numericSignals?.[0];
    const topCum = sub.cumulativeSignals?.[0];
    const topState = sub.stateSignals?.[0];
    const activeFaultCols = (sub.faultCodeSignals || []).filter(f => f.faultSamples > 0);
    const parts: string[] = [`【子系统语义诊断 · ${sub.system}（采样 ${sub.sampleCount} 条）】`];
    if (activeFaultCols.length > 0) {
      const topFaultCol = activeFaultCols[0];
      const topCode = topFaultCol.occurrences?.find(o => !o.isNormal);
      if (topCode) {
        parts.push(
          `检测到故障码信号「${topFaultCol.field}」触发 ${topFaultCol.faultSamples} 次非零故障码 ${topCode.normalizedCode}（${topCode.level || "待定级"}）：${topCode.description}。`,
        );
      }
    }
    if (topNum) {
      parts.push(
        `连续变化最显著物理量为「${topNum.field}${topNum.unit ? `(${topNum.unit})` : ""}」（区间 ${topNum.min}~${topNum.max}，起止 Δ=${topNum.delta >= 0 ? "+" : ""}${topNum.delta}）。`,
      );
    }
    if (topCum && topCum.increment !== 0) {
      parts.push(`累计计数器「${topCum.field}」起止净增 ${topCum.increment >= 0 ? "+" : ""}${topCum.increment}。`);
    }
    if (topState && topState.transitions > 0) {
      const mainVal = topState.topValues?.[0]?.decodedLabel || topState.topValues?.[0]?.value || "";
      parts.push(
        `状态定义信号「${topState.field}」发生 ${topState.transitions} 次状态切换（主导状态：${mainVal || "—"}）。`,
      );
    }
    subsystemNote = " " + parts.join("");
  }

  const riskForecast = `【未来 7 天预测研判 · ${p.riskLevel || "低风险"}】按当前线性趋势外推，预计未来 7 天车队总里程约 ${proj7} km（折合 30 天运营里程约 ${proj30} km）。全天高发风险时段集中在 ${p.peakRiskHour || "—"}（累计触发 ${p.peakRiskHourAlarms ?? 0} 次报警），${alarmTrendText}。${riskVehiclesText}${subsystemNote}`;

  const matched = matchFaultKnowledge(faults, tenantId);
  const faultDiagnostics: FaultDiagnosticItem[] = matched.map(({ fault, protocolRef, snippet }) => {
    const levelText =
      fault.eventLevel === 3
        ? "三级严重故障（建议立即停检）"
        : fault.eventLevel === 2
          ? "二级较重故障（建议限期检修）"
          : "一般/提示性故障";
    return {
      faultCode: fault.faultCode,
      eventType: fault.eventType || "未分类故障",
      occurrences: Number(fault.occurrences || 0),
      durationSeconds: Number(fault.durationSeconds || 0),
      protocolRef,
      diagnosticNote: `${levelText}；涉及 ${fault.vehicleCount ?? 1} 辆车、未处理 ${fault.unprocessedCount ?? 0} 条。${
        snippet ? `协议参考摘录：${snippet}` : fault.description || "建议对照实车 CAN 报文回放确认触发前后电压/温度突变。"
      }`,
    };
  });

  const actionPlan: ActionPlanItem[] = [];
  if ((s.levelCounts?.level3 ?? 0) > 0 || (s.unprocessedAlarms ?? 0) > 0) {
    actionPlan.push({
      priority: "P0",
      target: p.highRiskVehicles?.[0] || "待处理报警队列",
      action: `立即核查 ${s.unprocessedAlarms ?? 0} 条未处理报警及 ${s.levelCounts?.level3 ?? 0} 条三级严重故障，优先检查高频码 ${faults[0]?.faultCode || "相关报文"}。`,
      expectedImpact: "消除高危停运隐患，避免故障连带损伤电池或电驱系统",
    });
  }
  if (Number(idleRate) >= 25 || Number(overspeedRate) >= 8) {
    actionPlan.push({
      priority: "P1",
      target: "车队驾驶行为与调度",
      action: `针对 ${p.peakRiskHour || "高发时段"} 开展车速管控与怠速优化培训（当前怠速采样占比 ${idleRate}%、高速占比 ${overspeedRate}%）。`,
      expectedImpact: "预计可降低无效能耗 5%~10%，减少超速及疲劳类报警",
    });
  }
  if (ranking.length > 0 && (ranking[0].healthScore ?? 100) < 88) {
    actionPlan.push({
      priority: "P1",
      target: ranking[0].plateNo,
      action: `该车健康评分 ${ranking[0].healthScore} 分（${ranking[0].healthGrade}级）居车队末位，建议安排进站专项点检与历史 CAN 信号复核。`,
      expectedImpact: "提前介入预防性维保，拉升车队整体 MTBF 指标",
    });
  }
  actionPlan.push({
    priority: "P2",
    target: "维保与里程周期管理",
    action: `结合未来 30 天预计里程（约 ${proj30} km），在「到期提醒」模块提前排期下月保养与三电巡检。`,
    expectedImpact: "保障高频运营车辆出勤率，平滑维保工位负载",
  });

  return { mode: "expert-rag", executiveSummary, riskForecast, faultDiagnostics, actionPlan };
}

/** 生成图文报告深度 AI 分析与建议：支持按报告签名缓存、本机小模型宽容 JSON 提取与 RAG 兜底。 */
export async function analyzeVehicleReport(
  input: ReportSummaryInput,
  owner?: LlmOwner,
): Promise<AiReportInsights> {
  const tenantId = typeof owner === "string" ? owner : owner?.tenantId;
  const llm = getLlmConfig(owner);
  const cacheKey = buildReportCacheKey(input, tenantId, llm?.model);
  if (!input.forceRefresh) {
    const hit = reportInsightsCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.data, cached: true };
    }
  }

  const expertFallback: AiReportInsights = {
    ...buildExpertInsights(input, tenantId),
    modelUsed: "本地规则 + Hybrid RAG",
    generatedAt: new Date().toISOString(),
  };
  if (!llm) return expertFallback;

  const baseUrl = llm.baseUrl;
  const apiKey = llm.apiKey;
  const model = llm.model;
  const isLocal = isLocalOllamaUrl(baseUrl);
  const matched = matchFaultKnowledge(input.faultCodes || [], tenantId);

  const promptPayload = {
    window: { from: input.from, to: input.to, vehicleCount: input.vehicleCount },
    summary: input.summary,
    prediction: input.prediction,
    topVehicles: (input.vehicleRanking || []).slice(0, 6),
    subsystemAnalysis: input.subsystemAnalysis,
    faultCodesWithRagRef: matched.map(m => ({
      faultCode: m.fault.faultCode,
      eventType: m.fault.eventType,
      occurrences: m.fault.occurrences,
      durationSeconds: m.fault.durationSeconds,
      protocolRef: m.protocolRef,
      protocolSnippet: m.snippet,
    })),
  };

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        ...(isLocal ? {} : { response_format: { type: "json_object" } }),
        messages: [
          {
            role: "system",
            content:
              "你是威驰腾车联网高级诊断专家。请根据输入的聚合统计、时间序列预测结果与 RAG 协议摘录，只输出合法 JSON 对象（不要多余 markdown 解释）：{ executiveSummary: string, riskForecast: string, faultDiagnostics: [{ faultCode, eventType, occurrences, durationSeconds, protocolRef, diagnosticNote }], actionPlan: [{ priority: 'P0'|'P1'|'P2', target, action, expectedImpact }] }。只能依据给定数字作答，不得编造数据。",
          },
          { role: "user", content: JSON.stringify(promptPayload) },
        ],
      }),
      signal: AbortSignal.timeout(isLocal ? 45_000 : 25_000),
    });
    if (!res.ok) return expertFallback;
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = body.choices?.[0]?.message?.content;
    if (!raw) return expertFallback;
    const parsed = extractJsonObject(raw);
    if (!parsed) return expertFallback;
    const result: AiReportInsights = {
      mode: "llm-rag",
      modelUsed: model,
      cached: false,
      generatedAt: new Date().toISOString(),
      executiveSummary: parsed.executiveSummary || expertFallback.executiveSummary,
      riskForecast: parsed.riskForecast || expertFallback.riskForecast,
      faultDiagnostics: Array.isArray(parsed.faultDiagnostics) && parsed.faultDiagnostics.length
        ? parsed.faultDiagnostics
        : expertFallback.faultDiagnostics,
      actionPlan: Array.isArray(parsed.actionPlan) && parsed.actionPlan.length
        ? parsed.actionPlan
        : expertFallback.actionPlan,
    };
    if (reportInsightsCache.size >= 40) {
      const oldestKey = reportInsightsCache.keys().next().value;
      if (oldestKey) reportInsightsCache.delete(oldestKey);
    }
    reportInsightsCache.set(cacheKey, { expiresAt: Date.now() + REPORT_CACHE_TTL_MS, data: result });
    return result;
  } catch {
    return expertFallback;
  }
}
