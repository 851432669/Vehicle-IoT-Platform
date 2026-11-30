"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Brain,
  Clock,
  Download,
  FileText,
  Gauge,
  GitCompareArrows,
  Printer,
  RefreshCw,
  Route,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { api, type BusinessPage, useBackendMode } from "./business-api";
import { beijingDate } from "./beijing-time";
import type { Vehicle } from "./data";
import type { AiReportInsights } from "@/server/ai/report-analyzer";
import { VehicleFolderPicker } from "./VehicleFolderPicker";
import { SubsystemSignalPanel } from "./SubsystemSignalPanel";
import {
  SUBSYSTEM_OPTIONS,
  analyzeSubsystemRows,
  enrichSubsystemAnalysis,
  getSignalDefinition,
  type SemanticType,
  type SubsystemAnalysis,
} from "./subsystem-analyzer";

export interface VehicleProfileReport {
  scope: string;
  vehicleId: string;
  vehicleIds?: string[];
  vehicleCount: number;
  from: string;
  to: string;
  generatedAt: string;
  vehicle?: Record<string, unknown>;
  summary: {
    totalMileage?: number;
    totalPoints?: number;
    movingPoints?: number;
    idlePoints?: number;
    parkedPoints?: number;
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
  dailyMileage: { date: string; mileage: number }[];
  dailyAlarms?: { date: string; alarms: number; faults: number }[];
  dailySpeed: { date: string; avgSpeed: number; maxSpeed: number; points: number }[];
  speedBuckets: { label: string; count: number }[];
  hourlyProfile?: {
    hour: number;
    label: string;
    points: number;
    avgSpeed: number;
    maxSpeed: number;
    alarms: number;
    faults: number;
  }[];
  vehicleRanking?: {
    vehicleId: string;
    plateNo: string;
    group: string;
    mileage: number;
    points: number;
    avgSpeed: number;
    maxSpeed: number;
    avgSoc: number | null;
    alarms: number;
    faults: number;
    unprocessed: number;
    healthScore: number;
    healthGrade: string;
  }[];
  prediction?: {
    next7DaysMileage: { date: string; predictedMileage: number; lowerBound: number; upperBound: number }[];
    projected7DayTotal: number;
    projected30DayMileage: number;
    dailyAvgMileage: number;
    mileageSlopePerDay: number;
    mileageTrendDirection: string;
    alarmTrendDeltaPct: number;
    peakRiskHour: string;
    peakRiskHourAlarms: number;
    riskLevel: string;
    highRiskVehicles: string[];
  };
  subsystemAnalysis?: SubsystemAnalysis;
  faultCodes: {
    faultCode: string;
    eventType?: string;
    description?: string;
    eventLevel?: number;
    occurrences: number;
    vehicleCount?: number;
    unprocessedCount?: number;
    durationSeconds?: number;
  }[];
  alarmTypes: { eventType: string; count: number }[];
  recentEvents: Record<string, unknown>[];
  highlights: string[];
  suggestions: string[];
  dataSourceNote?: string;
}

export interface PeriodComparison {
  prevFrom: string;
  prevTo: string;
  prevMileage: number;
  prevAlarmsPer100Km: number;
  prevHealthScore: number;
  prevTotalFaults: number;
  mileageDeltaPct: number | null;
  alarmRateDelta: number;
  healthScoreDelta: number;
  fleetAvgScore?: number;
  fleetAvgAlarmsPer100Km?: number;
}

export interface FreezeFrameMicroChart {
  vehicleId: string;
  plateNo: string;
  faultTime: string;
  faultLabel: string;
  triggerIndex: number;
  points: { label: string; speed: number; soc: number | null }[];
}

interface Props {
  open: boolean;
  vehicles: Vehicle[];
  initialVehicleId?: string;
  initialFrom?: string;
  initialTo?: string;
  initialReport?: VehicleProfileReport | null;
  onClose: () => void;
  notify?: (message: string) => void;
  onAskAi?: (prompt: string) => void;
  onNavigateWorkspace?: (target: { path: string; vehicleId?: string; plateNo?: string }) => void;
}

function shiftBeijingDate(offsetDays: number): string {
  return beijingDate(new Date(Date.now() + offsetDays * 86_400_000));
}

function shiftDateString(dateStr: string, offsetDays: number): string {
  const base = new Date(`${dateStr}T12:00:00+08:00`);
  if (!Number.isFinite(base.getTime())) return dateStr;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(
    new Date(base.getTime() + offsetDays * 86_400_000),
  );
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    const candidate = line + ch;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** 模拟历史库未落入实时表时，在客户端补全预测序列避免曲线为空。 */
function computeClientForecast(dailyMileage: { date: string; mileage: number }[], anchorTo: string) {
  const n = dailyMileage.length;
  const mean = n ? dailyMileage.reduce((s, d) => s + d.mileage, 0) / n : 0;
  let slope = 0;
  let intercept = mean;
  if (n >= 2) {
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    dailyMileage.forEach((d, i) => {
      sx += i;
      sy += d.mileage;
      sxx += i * i;
      sxy += i * d.mileage;
    });
    const denom = n * sxx - sx * sx;
    if (denom > 0) {
      slope = (n * sxy - sx * sy) / denom;
      intercept = (sy - slope * sx) / n;
    }
  }
  const anchor = new Date(anchorTo + "T12:00:00+08:00");
  const next7DaysMileage = Array.from({ length: 7 }, (_, idx) => {
    const step = idx + 1;
    const pred = Math.max(0, intercept + slope * (n - 1 + step));
    const val = Number(pred.toFixed(2));
    const band = Math.max(val * 0.14, 5);
    const d = new Date(anchor.getTime() + step * 86_400_000);
    return {
      date: new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(d),
      predictedMileage: val,
      lowerBound: Number(Math.max(0, val - band).toFixed(2)),
      upperBound: Number((val + band).toFixed(2)),
    };
  });
  const projected7DayTotal = Number(next7DaysMileage.reduce((s, d) => s + d.predictedMileage, 0).toFixed(2));
  return {
    next7DaysMileage,
    projected7DayTotal,
    projected30DayMileage: Number(((projected7DayTotal / 7) * 30).toFixed(1)),
    dailyAvgMileage: Number(mean.toFixed(2)),
    mileageSlopePerDay: Number(slope.toFixed(2)),
    mileageTrendDirection: slope > 1 ? "上升" : slope < -1 ? "下降" : "平稳",
    alarmTrendDeltaPct: 0,
    peakRiskHour: "—",
    peakRiskHourAlarms: 0,
    riskLevel: "中风险",
    highRiskVehicles: [],
  };
}

/** 根据聚合数据、环比对比、冻结帧微图与 AI 诊断动态测高渲染全图表 PNG 长图。 */
function exportReportPng(
  report: VehicleProfileReport,
  insights: AiReportInsights | null,
  title: string,
  comparison?: PeriodComparison | null,
  freezeMicro?: FreezeFrameMicroChart | null,
) {
  const width = 1120;
  const measureCanvas = document.createElement("canvas");
  const mCtx = measureCanvas.getContext("2d");
  if (!mCtx) return;

  const s = report.summary || {};
  const p = report.prediction;
  const rawAiEntries = [
    { kind: "text", label: "总体评估：", text: insights?.executiveSummary || report.highlights[0] || "" },
    { kind: "text", label: "风险预测：", text: insights?.riskForecast || report.highlights[1] || "" },
    ...(insights?.actionPlan || []).map(a => ({
      kind: a.priority,
      label: `[${a.priority}] ${a.target}：`,
      text: `${a.action}（预期收益：${a.expectedImpact}）`,
    })),
    ...(insights?.faultDiagnostics || []).slice(0, 4).map(fd => ({
      kind: "diag",
      label: `[${fd.faultCode}] ${fd.eventType} (${fd.occurrences}次)：`,
      text: `${fd.diagnosticNote} · 依据：${fd.protocolRef}`,
    })),
  ].filter(e => e.text);

  mCtx.font = "13px 'Microsoft YaHei', sans-serif";
  const wrappedBlocks = rawAiEntries.map(entry => ({
    ...entry,
    lines: wrapCanvasText(mCtx, `${entry.label}${entry.text}`, 980),
  }));
  const aiLineCount = wrappedBlocks.reduce((acc, b) => acc + b.lines.length, 0);
  const aiCardHeight = Math.max(220, 82 + aiLineCount * 22 + wrappedBlocks.length * 10);
  const extraRowHeight = comparison || freezeMicro ? 260 : 0;
  const height = 874 + extraRowHeight + aiCardHeight + 48;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#f4f6f5";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#176a56";
  ctx.fillRect(0, 0, width, 122);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 28px 'Microsoft YaHei', sans-serif";
  ctx.fillText(title, 44, 50);
  ctx.font = "15px 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = "#d9efe8";
  ctx.fillText(
    `区间：${report.from} 至 ${report.to}   车辆数：${report.vehicleCount}   综合健康分：${s.healthScore ?? 90} (${s.healthGrade ?? "A"}级)`,
    44,
    88,
  );

  const cards = [
    { label: "累计 / 预测7天里程", value: `${Number(s.totalMileage || 0).toFixed(1)} / ${Number(p?.projected7DayTotal || 0).toFixed(1)} km` },
    { label: "峰值 / 行驶均速", value: `${Number(s.maxSpeed || 0).toFixed(1)} / ${Number(s.movingAvgSpeed || s.avgSpeed || 0).toFixed(1)} km/h` },
    { label: "百公里报警 / MTBF", value: `${Number(s.alarmsPer100Km || 0).toFixed(1)}次 / ${Number(s.mtbfKm || 0).toFixed(0)} km` },
    { label: "风险等级 / 高发时段", value: `${p?.riskLevel || "低风险"} · ${p?.peakRiskHour || "—"}` },
  ];
  cards.forEach((card, i) => {
    const x = 44 + i * 260;
    const y = 146;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#dde4e1";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, 246, 98, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#65717e";
    ctx.font = "13px 'Microsoft YaHei', sans-serif";
    ctx.fillText(card.label, x + 16, y + 32);
    ctx.fillStyle = "#17202a";
    ctx.font = "bold 18px 'Microsoft YaHei', sans-serif";
    ctx.fillText(card.value, x + 16, y + 68);
  });

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(44, 268, 1032, 270, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#17202a";
  ctx.font = "bold 17px 'Microsoft YaHei', sans-serif";
  ctx.fillText("里程趋势与未来 7 天预测 (实线历史 / 虚线预测)", 64, 304);

  const hist = report.dailyMileage.slice(-10);
  const pred = (p?.next7DaysMileage || []).slice(0, 7);
  const combined = [
    ...hist.map(d => ({ label: d.date.slice(5), val: d.mileage, isPred: false })),
    ...pred.map(d => ({ label: d.date.slice(5), val: d.predictedMileage, isPred: true })),
  ];
  if (combined.length > 1) {
    const maxV = Math.max(10, ...combined.map(c => c.val));
    const slot = 940 / Math.max(1, combined.length - 1);
    ctx.strokeStyle = "#176a56";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    combined.forEach((pt, idx) => {
      const x = 76 + idx * slot;
      const y = 490 - (pt.val / maxV) * 145;
      if (idx === 0) ctx.moveTo(x, y);
      else if (!pt.isPred) ctx.lineTo(x, y);
    });
    ctx.stroke();

    const predStart = Math.max(0, hist.length - 1);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#0ea5e9";
    ctx.beginPath();
    combined.slice(predStart).forEach((pt, i) => {
      const idx = predStart + i;
      const x = 76 + idx * slot;
      const y = 490 - (pt.val / maxV) * 145;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    combined.forEach((pt, idx) => {
      const x = 76 + idx * slot;
      const y = 490 - (pt.val / maxV) * 145;
      ctx.fillStyle = pt.isPred ? "#0284c7" : "#176a56";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#566370";
      ctx.font = "11px 'Microsoft YaHei', sans-serif";
      ctx.fillText(pt.label, x - 14, 514);
    });
  }

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(44, 560, 504, 290, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#17202a";
  ctx.font = "bold 17px 'Microsoft YaHei', sans-serif";
  ctx.fillText("24 小时工况与故障高发时段", 64, 594);
  const hours = report.hourlyProfile || [];
  const maxPts = Math.max(1, ...hours.map(h => h.points));
  hours.forEach((h, i) => {
    const x = 66 + i * 19;
    const barH = Math.max(2, (h.points / maxPts) * 140);
    ctx.fillStyle = h.alarms > 0 ? "#dc2626" : "#176a56";
    ctx.fillRect(x, 780 - barH, 12, barH);
    if (i % 4 === 0) {
      ctx.fillStyle = "#65717e";
      ctx.font = "10px 'Microsoft YaHei', sans-serif";
      ctx.fillText(String(i).padStart(2, "0"), x, 800);
    }
  });

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(572, 560, 504, 290, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#17202a";
  ctx.font = "bold 17px 'Microsoft YaHei', sans-serif";
  ctx.fillText("子系统波动与高频故障码", 592, 594);
  let ry = 630;
  for (const sig of (report.subsystemAnalysis?.numericSignals || []).slice(0, 3)) {
    ctx.fillStyle = "#176a56";
    ctx.font = "bold 13px 'Microsoft YaHei', sans-serif";
    ctx.fillText(`${sig.field}: ${sig.first} → ${sig.last} (Δ${sig.delta >= 0 ? "+" : ""}${sig.delta})`, 592, ry);
    ry += 30;
  }
  for (const f of report.faultCodes.slice(0, 4)) {
    ctx.fillStyle = "#b42318";
    ctx.font = "bold 13px 'Microsoft YaHei', sans-serif";
    ctx.fillText(`${f.faultCode} (${f.occurrences}次)`, 592, ry);
    ctx.fillStyle = "#4b5563";
    ctx.font = "12.5px 'Microsoft YaHei', sans-serif";
    ctx.fillText(`${(f.eventType || "").slice(0, 18)} · ${f.durationSeconds ?? 0}s`, 725, ry);
    ry += 30;
  }

  let nextY = 874;
  if (extraRowHeight > 0) {
    if (comparison) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(44, nextY, 504, 236, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#17202a";
      ctx.font = "bold 16px 'Microsoft YaHei', sans-serif";
      ctx.fillText(`环比上一周期 (${comparison.prevFrom} ~ ${comparison.prevTo})`, 64, nextY + 34);
      ctx.font = "13px 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = "#26303c";
      ctx.fillText(`健康评分：${s.healthScore ?? 90} 分（上期 ${comparison.prevHealthScore} 分，Δ ${comparison.healthScoreDelta >= 0 ? "+" : ""}${comparison.healthScoreDelta}）`, 64, nextY + 78);
      ctx.fillText(`里程对比：本期 ${Number(s.totalMileage || 0).toFixed(1)} km / 上期 ${comparison.prevMileage.toFixed(1)} km`, 64, nextY + 114);
      ctx.fillText(`百公里报警：本期 ${Number(s.alarmsPer100Km || 0).toFixed(2)} / 上期 ${comparison.prevAlarmsPer100Km.toFixed(2)}`, 64, nextY + 150);
      if (comparison.fleetAvgScore != null) {
        ctx.fillStyle = "#176a56";
        ctx.fillText(`车队均值对照：健康分 ${comparison.fleetAvgScore} 分 · 百公里报警 ${comparison.fleetAvgAlarmsPer100Km ?? "—"}`, 64, nextY + 186);
      }
    }

    if (freezeMicro && freezeMicro.points.length > 1) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(572, nextY, 504, 236, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#17202a";
      ctx.font = "bold 16px 'Microsoft YaHei', sans-serif";
      ctx.fillText(`故障冻结帧微图：${freezeMicro.plateNo} (${freezeMicro.faultLabel})`, 592, nextY + 34);
      const pts = freezeMicro.points;
      const maxS = Math.max(20, ...pts.map(pt => pt.speed));
      ctx.strokeStyle = "#176a56";
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = 600 + (idx / (pts.length - 1)) * 448;
        const y = nextY + 196 - (pt.speed / maxS) * 120;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      const tx = 600 + (freezeMicro.triggerIndex / Math.max(1, pts.length - 1)) * 448;
      ctx.strokeStyle = "#dc2626";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(tx, nextY + 62);
      ctx.lineTo(tx, nextY + 204);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    nextY += extraRowHeight;
  }

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(44, nextY, 1032, aiCardHeight, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#176a56";
  ctx.font = "bold 18px 'Microsoft YaHei', sans-serif";
  ctx.fillText(`AI 深度诊断与分级行动建议${insights?.modelUsed ? `（${insights.modelUsed}）` : ""}`, 64, nextY + 38);

  let ay = nextY + 74;
  ctx.font = "13px 'Microsoft YaHei', sans-serif";
  for (const block of wrappedBlocks) {
    ctx.fillStyle =
      block.kind === "P0" || block.kind === "diag" ? "#b42318" : block.kind.startsWith("P") ? "#176a56" : "#26303c";
    for (const line of block.lines) {
      ctx.fillText(line, 64, ay);
      ay += 22;
    }
    ay += 10;
  }

  canvas.toBlob(blob => {
    if (blob) downloadBlob(blob, `G-BOS-AI深度图文报告-${report.from}-${report.to}.png`);
  }, "image/png");
}

/** 精细化车辆图文体检、多车勾选对比、子系统信号透视与 AI 专家诊断工作台。 */
export function VehicleVisualReportModal({
  open,
  vehicles,
  initialVehicleId = "",
  initialFrom,
  initialTo,
  initialReport,
  onClose,
  notify,
  onAskAi,
  onNavigateWorkspace,
}: Props) {
  const backend = useBackendMode();
  const today = useMemo(() => beijingDate(), []);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialVehicleId ? [initialVehicleId] : [],
  );
  const [subsystem, setSubsystem] = useState<string>("vehicleControlUnit");
  const [signalField, setSignalField] = useState<string>("");
  const [from, setFrom] = useState(initialFrom || shiftBeijingDate(-6));
  const [to, setTo] = useState(initialTo || today);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<VehicleProfileReport | null>(initialReport || null);
  const [insights, setInsights] = useState<AiReportInsights | null>(null);
  const [comparison, setComparison] = useState<PeriodComparison | null>(null);
  const [freezeMicro, setFreezeMicro] = useState<FreezeFrameMicroChart | null>(null);

  const fetchAiInsights = useCallback(
    async (rep: VehicleProfileReport, signal?: AbortSignal, forceRefresh = false) => {
      setAiLoading(true);
      try {
        const sub = enrichSubsystemAnalysis(rep.subsystemAnalysis);
        const response = await fetch("/api/ai/report-insights", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: rep.scope,
            vehicleIds: selectedIds.length ? selectedIds : rep.vehicleRanking?.map(vehicle => vehicle.vehicleId),
            vehicleCount: rep.vehicleCount,
            forceRefresh,
            from: rep.from,
            to: rep.to,
            summary: rep.summary,
            prediction: rep.prediction,
            faultCodes: rep.faultCodes,
            vehicleRanking: rep.vehicleRanking,
            subsystemAnalysis: sub
              ? {
                  system: sub.system,
                  sampleCount: sub.sampleCount,
                  numericSignals: sub.numericSignals,
                  stateSignals: sub.stateSignals,
                  faultCodeSignals: sub.faultCodeSignals,
                  cumulativeSignals: sub.cumulativeSignals,
                  focusedSignal: sub.focusedSignal
                    ? {
                        field: sub.focusedSignal.field,
                        kind: sub.focusedSignal.kind,
                      }
                    : undefined,
                }
              : undefined,
          }),
          signal,
        });
        const payload = (await response.json()) as { code?: number; data?: AiReportInsights };
        if (response.ok && payload.code === 200 && payload.data && !signal?.aborted) {
          setInsights(payload.data);
        }
      } catch {
        // 保留规则摘要兜底
      } finally {
        if (!signal?.aborted) setAiLoading(false);
      }
    },
    [selectedIds],
  );

  const fetchEnrichments = useCallback(
    async (rep: VehicleProfileReport, targetIds: string[], signal?: AbortSignal) => {
      if (!backend) return;
      const fromMs = new Date(`${rep.from}T12:00:00+08:00`).getTime();
      const toMs = new Date(`${rep.to}T12:00:00+08:00`).getTime();
      const spanDays = Number.isFinite(fromMs) && Number.isFinite(toMs)
        ? Math.max(1, Math.round((toMs - fromMs) / 86_400_000) + 1)
        : 7;
      const prevTo = shiftDateString(rep.from, -1);
      const prevFrom = shiftDateString(prevTo, -(spanDays - 1));
      const scopeFilters: Record<string, string> = { from: prevFrom, to: prevTo };
      if (targetIds.length === 1) scopeFilters.vehicleId = targetIds[0];
      else if (targetIds.length > 1 && targetIds.length < vehicles.length) {
        scopeFilters.vehicleIds = targetIds.join(",");
      }

      const topEvt = rep.recentEvents?.[0];
      const topFaultVid = String(
        topEvt?.vehicleId ||
          (targetIds.length === 1 ? targetIds[0] : rep.vehicleRanking?.[0]?.vehicleId) ||
          "",
      );
      const topFaultTime = String(topEvt?.发生时间 || topEvt?.occurredAt || `${rep.to} 12:00:00`);
      const faultDay = /^\d{4}-\d{2}-\d{2}/.test(topFaultTime) ? topFaultTime.slice(0, 10) : rep.to;
      const faultLabel = String(
        topEvt?.故障码 || topEvt?.报警类型 || rep.faultCodes?.[0]?.faultCode || "最近运行窗口",
      );

      const [prevRes, fleetRes, pbRes] = await Promise.allSettled([
        api<VehicleProfileReport>("/gbos2/reports/vehicle-profile/query", "POST", { page: 1, pageSize: 5, filters: scopeFilters }, signal),
        targetIds.length === 1
          ? api<VehicleProfileReport>(
              "/gbos2/reports/vehicle-profile/query",
              "POST",
              { page: 1, pageSize: 5, filters: { from: rep.from, to: rep.to } },
              signal,
            )
          : Promise.resolve(null),
        topFaultVid
          ? api<{ points?: Record<string, unknown>[] }>(
              "/gbos2/telemetry/playback",
              "POST",
              { page: 1, pageSize: 120, filters: { vehicleId: topFaultVid, from: faultDay, to: faultDay } },
              signal,
            )
          : Promise.resolve(null),
      ]);
      if (signal?.aborted) return;

      if (prevRes.status === "fulfilled" && prevRes.value) {
        const ps = prevRes.value.summary || {};
        const cs = rep.summary || {};
        const prevMileage = Number(ps.totalMileage || 0);
        const curMileage = Number(cs.totalMileage || 0);
        const prevRate = Number(ps.alarmsPer100Km || 0);
        const curRate = Number(cs.alarmsPer100Km || 0);
        const prevScore = Number(ps.healthScore ?? 90);
        const curScore = Number(cs.healthScore ?? 90);
        const fleetSummary = fleetRes.status === "fulfilled" && fleetRes.value ? fleetRes.value.summary : undefined;
        setComparison({
          prevFrom,
          prevTo,
          prevMileage,
          prevAlarmsPer100Km: prevRate,
          prevHealthScore: prevScore,
          prevTotalFaults: Number(ps.totalFaults || 0),
          mileageDeltaPct: prevMileage > 0 ? Number((((curMileage - prevMileage) / prevMileage) * 100).toFixed(1)) : null,
          alarmRateDelta: Number((curRate - prevRate).toFixed(2)),
          healthScoreDelta: Number((curScore - prevScore).toFixed(1)),
          fleetAvgScore: fleetSummary?.healthScore,
          fleetAvgAlarmsPer100Km: fleetSummary?.alarmsPer100Km,
        });
      } else {
        setComparison(null);
      }

      if (pbRes.status === "fulfilled" && pbRes.value?.points?.length) {
        const rawPts = pbRes.value.points;
        const targetTs = new Date(topFaultTime.replace(" ", "T")).getTime();
        let centerIdx = Math.floor(rawPts.length / 2);
        if (Number.isFinite(targetTs)) {
          let bestDiff = Infinity;
          rawPts.forEach((pt, idx) => {
            const ts = new Date(String(pt.recordedAt || pt.gpsTime || pt.时间 || "").replace(" ", "T")).getTime();
            const diff = Number.isFinite(ts) ? Math.abs(ts - targetTs) : Infinity;
            if (diff < bestDiff) {
              bestDiff = diff;
              centerIdx = idx;
            }
          });
        }
        const start = Math.max(0, centerIdx - 15);
        const slice = rawPts.slice(start, start + 32);
        const relTrigger = Math.max(0, Math.min(slice.length - 1, centerIdx - start));
        const plate =
          vehicles.find(v => v.id === topFaultVid)?.name ||
          rep.vehicleRanking?.find(v => v.vehicleId === topFaultVid)?.plateNo ||
          topFaultVid;
        setFreezeMicro({
          vehicleId: topFaultVid,
          plateNo: plate,
          faultTime: topFaultTime,
          faultLabel,
          triggerIndex: relTrigger,
          points: slice.map(pt => ({
            label: String(pt.recordedAt || pt.gpsTime || "").slice(11, 16) || "—",
            speed: Number(pt.speed ?? pt.车速 ?? 0),
            soc: pt.soc != null ? Number(pt.soc) : pt.剩余电量 != null ? Number(pt.剩余电量) : null,
          })),
        });
      } else {
        setFreezeMicro(null);
      }
    },
    [backend, vehicles],
  );

  const fetchReport = useCallback(
    async (
      targetIds: string[],
      targetFrom: string,
      targetTo: string,
      targetSubsystem: string,
      targetField: string,
      signal?: AbortSignal,
    ) => {
      if (!backend) {
        throw new Error("当前未连接业务后端，请登录后使用数据库报告聚合功能");
      }
      const filters: Record<string, string> = { from: targetFrom, to: targetTo };
      if (targetIds.length === 1) filters.vehicleId = targetIds[0];
      else if (targetIds.length > 1 && targetIds.length < vehicles.length) {
        filters.vehicleIds = targetIds.join(",");
      }
      if (targetSubsystem) filters.subsystem = targetSubsystem;
      if (targetField) filters.signalField = targetField;

      const result = await api<VehicleProfileReport>(
        "/gbos2/reports/vehicle-profile/query",
        "POST",
        { page: 1, pageSize: 20, filters },
        signal,
      );

      if (result.subsystemAnalysis) {
        result.subsystemAnalysis = enrichSubsystemAnalysis(result.subsystemAnalysis);
      }

      // 历史模拟库里程/速度补充
      if ((result.summary?.totalPoints ?? 0) === 0 && targetTo <= "2026-11-05") {
        try {
          const idSet = targetIds.length ? new Set(targetIds) : null;
          const sim = await api<BusinessPage>(
            "/gbos2/reports/running/query",
            "POST",
            { page: 1, pageSize: 200, filters: { from: targetFrom, to: targetTo, ...(targetIds.length === 1 ? { vehicleId: targetIds[0] } : {}) } },
            signal,
          );
          const filteredRows = (sim.rows || []).filter(
            row => !idSet || idSet.has(String(row.vehicleId || "")),
          );
          if (filteredRows.length) {
            const byDate = new Map<string, number>();
            const speedByDate = new Map<string, { sum: number; max: number; count: number }>();
            for (const row of filteredRows) {
              const d = String(row.日期 || "");
              const m = Number(row["行驶里程(km)"] || 0);
              const avgS = Number(row["平均车速(km/h)"] || 0);
              const maxS = Number(row["最高车速(km/h)"] || avgS);
              if (d) {
                byDate.set(d, Number(((byDate.get(d) || 0) + m).toFixed(2)));
                const cur = speedByDate.get(d) || { sum: 0, max: 0, count: 0 };
                speedByDate.set(d, { sum: cur.sum + avgS, max: Math.max(cur.max, maxS), count: cur.count + 1 });
              }
            }
            const dailyMileage = [...byDate.entries()]
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([date, mileage]) => ({ date, mileage }));
            const dailySpeed = [...speedByDate.entries()]
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([date, s]) => ({
                date,
                avgSpeed: Number((s.sum / Math.max(1, s.count)).toFixed(2)),
                maxSpeed: Number(s.max.toFixed(2)),
                points: s.count,
              }));
            const totalMileage = Number(dailyMileage.reduce((acc, i) => acc + i.mileage, 0).toFixed(2));
            const maxSpeed = Math.max(0, ...dailySpeed.map(d => d.maxSpeed));
            const avgSpeed = dailySpeed.length
              ? Number((dailySpeed.reduce((acc, d) => acc + d.avgSpeed, 0) / dailySpeed.length).toFixed(2))
              : 0;
            result.dailyMileage = dailyMileage;
            result.dailySpeed = dailySpeed;
            result.prediction = computeClientForecast(dailyMileage, targetTo);
            result.summary = {
              ...result.summary,
              totalMileage,
              avgSpeed,
              movingAvgSpeed: avgSpeed,
              maxSpeed,
              totalPoints: filteredRows.length,
              alarmsPer100Km: totalMileage > 0 ? Number((((result.summary.totalAlarms || 0) * 100) / totalMileage).toFixed(2)) : 0,
              mtbfKm: (result.summary.totalFaults || 0) > 0 ? Number((totalMileage / (result.summary.totalFaults || 1)).toFixed(1)) : totalMileage,
            };
            result.dataSourceNote = "已融合本地模拟历史库运行统计";
          }
        } catch {
          // 忽略模拟库补充失败
        }
      }

      // 历史模拟库子系统信号补充（当主库当前子系统无采样时自动抓取多车子系统采样并聚合）
      if (targetSubsystem && (!result.subsystemAnalysis || result.subsystemAnalysis.sampleCount === 0)) {
        try {
          const sampleTargets =
            targetIds.length > 0 && targetIds.length <= 6
              ? targetIds
              : targetIds.length > 6
                ? targetIds.slice(0, 6)
                : [""];
          const pages = await Promise.all(
            sampleTargets.map(vid =>
              api<BusinessPage>(
                `/gbos2/telemetry/signals/${encodeURIComponent(targetSubsystem)}/query`,
                "POST",
                {
                  page: 1,
                  pageSize: sampleTargets.length === 1 ? 120 : 50,
                  filters: { from: targetFrom, to: targetTo, ...(vid ? { vehicleId: vid } : {}) },
                },
                signal,
              ),
            ),
          );
          const mergedRows = pages.flatMap(p => p.rows || []);
          if (mergedRows.length > 0) {
            result.subsystemAnalysis = analyzeSubsystemRows(mergedRows, targetSubsystem, targetField);
            result.dataSourceNote = result.dataSourceNote
              ? `${result.dataSourceNote} · 含子系统采样`
              : "已融合子系统信号采样分析";
          }
        } catch {
          // 忽略子系统模拟回退错误
        }
      }

      return result;
    },
    [backend, vehicles.length],
  );

  const generate = useCallback(
    async (override?: {
      ids?: string[];
      from?: string;
      to?: string;
      subsystem?: string;
      signalField?: string;
    }) => {
      const targetIds = override?.ids ?? selectedIds;
      const targetFrom = override?.from ?? from;
      const targetTo = override?.to ?? to;
      const targetSubsystem = override?.subsystem ?? subsystem;
      const targetField = override?.signalField ?? signalField;
      setLoading(true);
      setError("");
      setInsights(null);
      try {
        const result = await fetchReport(targetIds, targetFrom, targetTo, targetSubsystem, targetField);
        setReport(result);
        void fetchAiInsights(result);
        void fetchEnrichments(result, targetIds);
      } catch (err) {
        setError(err instanceof Error ? err.message : "生成图文报告失败");
      } finally {
        setLoading(false);
      }
    },
    [fetchReport, fetchAiInsights, fetchEnrichments, selectedIds, from, to, subsystem, signalField],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    if (initialReport) {
      Promise.resolve().then(() => {
        if (controller.signal.aborted) return;
        void fetchAiInsights(initialReport, controller.signal);
        void fetchEnrichments(initialReport, selectedIds, controller.signal);
      });
      return () => controller.abort();
    }
    Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return null;
        setLoading(true);
        setError("");
        return fetchReport(selectedIds, from, to, subsystem, signalField, controller.signal);
      })
      .then(result => {
        if (result && !controller.signal.aborted) {
          setReport(result);
          void fetchAiInsights(result, controller.signal);
          void fetchEnrichments(result, selectedIds, controller.signal);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "生成图文报告失败");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [open, initialReport, fetchReport, fetchAiInsights, fetchEnrichments, selectedIds, from, to, subsystem, signalField]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const title =
    selectedIds.length === 1 && report?.vehicle
      ? `${String(report.vehicle.车牌号 || selectedIds[0])} · 深度图文体检与信号分析`
      : selectedIds.length > 1 && selectedIds.length < vehicles.length
        ? `已选 ${selectedIds.length} 辆车 · 深度对比与子系统报告`
        : "授权车队深度图文体检与预测报告";

  const summary = report?.summary || {};
  const prediction = report?.prediction;
  const healthScore = summary.healthScore ?? 90;
  const healthGrade = summary.healthGrade || "A";
  const maxBucket = Math.max(1, ...(report?.speedBuckets || []).map(b => b.count));
  const maxSpeedTrend = Math.max(20, ...(report?.dailySpeed || []).map(d => d.maxSpeed));
  const hourly = report?.hourlyProfile || [];
  const maxHourPoints = Math.max(1, ...hourly.map(h => h.points));
  const maxHourAlarms = Math.max(1, ...hourly.map(h => h.alarms));

  const currentSystemFields =
    report?.subsystemAnalysis?.availableFields?.length
      ? report.subsystemAnalysis.availableFields
      : SUBSYSTEM_OPTIONS.find(s => s.path === subsystem)?.fields || [];

  const groupedSystemFields: Record<SemanticType, string[]> = {
    fault_code: [],
    continuous_trend: [],
    cumulative_counter: [],
    definition_state: [],
  };
  for (const field of currentSystemFields) {
    const def = getSignalDefinition(field);
    groupedSystemFields[def.semanticType].push(field);
  }
  const effectiveSubsystemAnalysis = enrichSubsystemAnalysis(report?.subsystemAnalysis);

  function handleSelectSignalField(nextField: string) {
    setSignalField(nextField);
    if (report?.subsystemAnalysis?.rawRows?.length) {
      const updated = analyzeSubsystemRows(report.subsystemAnalysis.rawRows, subsystem, nextField);
      setReport(prev => (prev ? { ...prev, subsystemAnalysis: updated } : prev));
    } else {
      void generate({ signalField: nextField });
    }
  }

  const historySeries = (report?.dailyMileage || []).slice(-14);
  const forecastSeries = prediction?.next7DaysMileage || [];
  const combinedSeries = [
    ...historySeries.map(d => ({ date: d.date, val: d.mileage, low: d.mileage, high: d.mileage, isPred: false })),
    ...forecastSeries.map(d => ({
      date: d.date,
      val: d.predictedMileage,
      low: d.lowerBound,
      high: d.upperBound,
      isPred: true,
    })),
  ];
  const maxForecastVal = Math.max(10, ...combinedSeries.map(c => c.high));

  function exportMarkdown() {
    if (!report) return;
    const subLines = effectiveSubsystemAnalysis
      ? [
          "",
          `## 子系统信号语义分析 (${effectiveSubsystemAnalysis.system})`,
          ...(effectiveSubsystemAnalysis.faultCodeSignals || [])
            .filter(f => f.faultSamples > 0)
            .slice(0, 6)
            .map(f => {
              const firstFault = f.occurrences.find(o => !o.isNormal);
              return `- **故障码 ${f.field}**：${firstFault?.normalizedCode || "—"} (${firstFault?.level || "未知等级"}) — ${firstFault?.description || "故障"}`;
            }),
          ...(effectiveSubsystemAnalysis.numericSignals || [])
            .slice(0, 8)
            .map(
              s =>
                `- **连续变化 ${s.field}${s.unit ? ` (${s.unit})` : ""}**：起 ${s.first} → 止 ${s.last}（Δ ${s.delta >= 0 ? "+" : ""}${s.delta}，区间 ${s.min}~${s.max}）`,
            ),
          ...(effectiveSubsystemAnalysis.cumulativeSignals || [])
            .slice(0, 4)
            .map(c => `- **累计增量 ${c.field}**：起 ${c.first} → 止 ${c.last}（净增 ${c.increment >= 0 ? "+" : ""}${c.increment}）`),
          ...(effectiveSubsystemAnalysis.stateSignals || [])
            .slice(0, 6)
            .map(st => `- **状态定义 ${st.field}**：跳变 ${st.transitions} 次（${st.topValues.map(t => `${t.decodedLabel || t.value}:${t.count}`).join("；")}）`),
        ]
      : [];
    const lines = [
      `# ${title}`,
      `- 统计范围：${report.from} 至 ${report.to}（共 ${report.vehicleCount} 辆车）`,
      `- 综合健康评分：**${healthScore} 分（${healthGrade} 级）**`,
      `- 累计里程：${summary.totalMileage ?? 0} km | 预计未来 7 天：${prediction?.projected7DayTotal ?? 0} km | 30 天推算：${prediction?.projected30DayMileage ?? 0} km`,
      `- 最高 / 行驶均速：${summary.maxSpeed ?? 0} / ${summary.movingAvgSpeed ?? summary.avgSpeed ?? 0} km/h | 怠速占比：${summary.idleRate ?? 0}%`,
      `- 百公里报警率：${summary.alarmsPer100Km ?? 0} 次/100km | 平均故障间隔里程 (MTBF)：${summary.mtbfKm ?? 0} km`,
      "",
      "## AI 深度诊断",
      insights?.executiveSummary || "",
      "",
      "## 未来 7 天趋势预测与风险研判",
      insights?.riskForecast || "",
      ...subLines,
      "",
      "## 分级行动建议 (P0/P1/P2)",
      ...(insights?.actionPlan || []).map(a => `- **[${a.priority}] ${a.target}**：${a.action}（预期收益：${a.expectedImpact}）`),
    ];
    downloadBlob(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }), `G-BOS-AI深度报告-${report.from}-${report.to}.md`);
    notify?.("已导出 Markdown 深度报告");
  }

  return (
    <div className="ai-report-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ai-report-modal">
        <header className="ai-report-header">
          <div>
            <h2>{title}</h2>
            <p>
              分文件夹多选车辆 · 子系统全信号/单信号变化透视 · 24h 工况 · 趋势预测 · RAG 专家诊断
              {report?.dataSourceNote ? ` · ${report.dataSourceNote}` : ""}
            </p>
          </div>
          <div className="ai-report-actions no-print">
            <button
              type="button"
              onClick={() => report && exportReportPng(report, insights, title, comparison, freezeMicro)}
              disabled={!report}
            >
              <Download size={15} />
              <span>导出全图表 PNG</span>
            </button>
            <button type="button" onClick={exportMarkdown} disabled={!report}>
              <FileText size={15} />
              <span>导出 MD</span>
            </button>
            <button type="button" onClick={() => window.print()} disabled={!report}>
              <Printer size={15} />
              <span>打印 / PDF</span>
            </button>
            <button type="button" className="ai-report-close" aria-label="关闭报告" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="ai-report-filters no-print">
          <div className="ai-filter-field">
            <span>分析对象（文件夹多选）</span>
            <VehicleFolderPicker vehicles={vehicles} selectedIds={selectedIds} onChange={setSelectedIds} />
          </div>
          <label>
            <span>子系统分析</span>
            <select
              value={subsystem}
              onChange={e => {
                setSubsystem(e.target.value);
                setSignalField("");
              }}
            >
              <option value="">不限子系统</option>
              {SUBSYSTEM_OPTIONS.map(s => (
                <option key={s.path} value={s.path}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {subsystem && (
            <label>
              <span>具体关注信号</span>
              <select value={signalField} onChange={e => handleSelectSignalField(e.target.value)}>
                <option value="">全部信号概览（优先关注异常故障码与高波动）</option>
                {groupedSystemFields.fault_code.length > 0 && (
                  <optgroup label="故障码 · 只看定义解释">
                    {groupedSystemFields.fault_code.map(field => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groupedSystemFields.continuous_trend.length > 0 && (
                  <optgroup label="连续物理量 · 看变化趋势">
                    {groupedSystemFields.continuous_trend.map(field => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groupedSystemFields.cumulative_counter.length > 0 && (
                  <optgroup label="累计计数 · 看起止增量">
                    {groupedSystemFields.cumulative_counter.map(field => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groupedSystemFields.definition_state.length > 0 && (
                  <optgroup label="状态/枚举/配置 · 只看协议定义">
                    {groupedSystemFields.definition_state.map(field => (
                      <option key={field} value={field}>
                        {field}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          )}
          <label>
            <span>开始日期</span>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
          </label>
          <label>
            <span>结束日期</span>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} />
          </label>
          <div className="ai-report-presets">
            <button
              type="button"
              onClick={() => {
                const f = shiftBeijingDate(-6);
                setFrom(f);
                setTo(today);
                void generate({ from: f, to: today });
              }}
            >
              近7天
            </button>
            <button
              type="button"
              onClick={() => {
                const f = shiftBeijingDate(-29);
                setFrom(f);
                setTo(today);
                void generate({ from: f, to: today });
              }}
            >
              近30天
            </button>
            <button
              type="button"
              onClick={() => {
                setFrom("2026-10-30");
                setTo("2026-11-05");
                void generate({ from: "2026-10-30", to: "2026-11-05" });
              }}
            >
              历史模拟周
            </button>
          </div>
          <button type="button" className="primary" onClick={() => void generate()} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            <span>{loading ? "聚合分析中…" : "生成深度报告"}</span>
          </button>
        </div>

        <div className="ai-report-body">
          {error && <div className="ai-report-error">{error}</div>}
          {report && (
            <>
              <section className="ai-report-hero">
                <div className="ai-health-gauge">
                  <svg viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="48" fill="none" stroke="#e5ebe8" strokeWidth="10" />
                    <circle
                      cx="60"
                      cy="60"
                      r="48"
                      fill="none"
                      stroke={healthScore >= 85 ? "#176a56" : healthScore >= 70 ? "#d97706" : "#dc2626"}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${(healthScore / 100) * 301.6} 301.6`}
                      transform="rotate(-90 60 60)"
                    />
                    <text x="60" y="56" textAnchor="middle" fontSize="26" fontWeight="700" fill="#17202a">
                      {healthScore}
                    </text>
                    <text x="60" y="76" textAnchor="middle" fontSize="11" fill="#65717e">
                      健康评分 · {healthGrade}级
                    </text>
                  </svg>
                </div>

                <div className="ai-report-kpis is-six">
                  <article>
                    <Route size={18} />
                    <div>
                      <span>累计 / 日均里程</span>
                      <strong>{Number(summary.totalMileage || 0).toLocaleString()} <small>km (日均 {prediction?.dailyAvgMileage ?? 0})</small></strong>
                    </div>
                  </article>
                  <article>
                    <TrendingUp size={18} />
                    <div>
                      <span>未来 7 天预测里程</span>
                      <strong>{prediction?.projected7DayTotal ?? 0} <small>km · 趋势{prediction?.mileageTrendDirection || "平稳"}</small></strong>
                    </div>
                  </article>
                  <article>
                    <Gauge size={18} />
                    <div>
                      <span>峰值 / 行驶均速</span>
                      <strong>{Number(summary.maxSpeed || 0).toFixed(1)} / {Number(summary.movingAvgSpeed || summary.avgSpeed || 0).toFixed(1)} <small>km/h · 怠速 {summary.idleRate ?? 0}%</small></strong>
                    </div>
                  </article>
                  <article>
                    <Activity size={18} />
                    <div>
                      <span>遥测采样 / 均值SOC</span>
                      <strong>{Number(summary.totalPoints || 0).toLocaleString()} <small>条{summary.avgSoc != null ? ` · SOC ${summary.avgSoc}%` : ""} · 空调 {summary.acUsageRate ?? 0}%</small></strong>
                    </div>
                  </article>
                  <article>
                    <AlertTriangle size={18} />
                    <div>
                      <span>报警 / 百公里报警率</span>
                      <strong>{summary.totalAlarms ?? 0} <small>次 · {summary.alarmsPer100Km ?? 0} 次/100km (未处 {summary.unprocessedAlarms ?? 0})</small></strong>
                    </div>
                  </article>
                  <article>
                    <ShieldAlert size={18} />
                    <div>
                      <span>MTBF / 风险研判</span>
                      <strong>{summary.mtbfKm ?? 0} <small>km · {prediction?.riskLevel || "低风险"} (峰值 {prediction?.peakRiskHour || "—"})</small></strong>
                    </div>
                  </article>
                </div>
              </section>

              {/* 环比上周期 & 故障前后冻结帧多轴微图 */}
              {(comparison || (freezeMicro && freezeMicro.points.length > 1)) && (
                <section className="ai-report-charts">
                  {comparison && (
                    <div className="ai-chart-card">
                      <h4>
                        <GitCompareArrows size={15} />
                        <span>环比上周期 ({comparison.prevFrom} ~ {comparison.prevTo}){comparison.fleetAvgScore != null ? " · 车队均值对照" : ""}</span>
                      </h4>
                      <div className="ai-compare-grid">
                        <article>
                          <span>健康评分 Δ</span>
                          <strong className={comparison.healthScoreDelta >= 0 ? "is-good" : "is-warn"}>
                            {healthScore} ({comparison.healthScoreDelta >= 0 ? "+" : ""}{comparison.healthScoreDelta})
                          </strong>
                          <small>上期 {comparison.prevHealthScore} 分{comparison.fleetAvgScore != null ? ` · 车队均值 ${comparison.fleetAvgScore}` : ""}</small>
                        </article>
                        <article>
                          <span>里程环比</span>
                          <strong>
                            {Number(summary.totalMileage || 0).toFixed(1)} km
                            {comparison.mileageDeltaPct != null ? ` (${comparison.mileageDeltaPct >= 0 ? "+" : ""}${comparison.mileageDeltaPct}%)` : ""}
                          </strong>
                          <small>上期 {comparison.prevMileage.toFixed(1)} km</small>
                        </article>
                        <article>
                          <span>百公里报警率 Δ</span>
                          <strong className={comparison.alarmRateDelta <= 0 ? "is-good" : "is-warn"}>
                            {summary.alarmsPer100Km ?? 0} ({comparison.alarmRateDelta >= 0 ? "+" : ""}{comparison.alarmRateDelta})
                          </strong>
                          <small>上期 {comparison.prevAlarmsPer100Km} 次/100km</small>
                        </article>
                      </div>
                    </div>
                  )}

                  {freezeMicro && freezeMicro.points.length > 1 && (
                    <div className="ai-chart-card">
                      <div className="ai-micro-head">
                        <h4>
                          <Activity size={15} />
                          <span>冻结帧微图：{freezeMicro.plateNo} · {freezeMicro.faultLabel}</span>
                        </h4>
                        {onAskAi && (
                          <button
                            type="button"
                            className="ai-drill-btn no-print"
                            onClick={() =>
                              onAskAi(`请调用故障冻结帧工具排查 ${freezeMicro.plateNo} 在 ${freezeMicro.faultTime} 触发「${freezeMicro.faultLabel}」前后的跨子系统因果根因。`)
                            }
                          >
                            <Bot size={12} /> 问 AI 冻结帧
                          </button>
                        )}
                      </div>
                      <svg className="ai-speed-svg" viewBox="0 0 480 120" preserveAspectRatio="none">
                        <line x1="20" y1="100" x2="465" y2="100" stroke="#dde4e1" strokeWidth="1" />
                        {(() => {
                          const maxSp = Math.max(20, ...freezeMicro.points.map(pt => pt.speed));
                          const ptsSpeed = freezeMicro.points
                            .map((pt, i) => `${24 + (i / (freezeMicro.points.length - 1)) * 435},${98 - (pt.speed / maxSp) * 82}`)
                            .join(" ");
                          const socPts = freezeMicro.points.some(p => p.soc != null)
                            ? freezeMicro.points
                                .map((pt, i) => `${24 + (i / (freezeMicro.points.length - 1)) * 435},${98 - ((pt.soc ?? 0) / 100) * 82}`)
                                .join(" ")
                            : "";
                          const tx = 24 + (freezeMicro.triggerIndex / Math.max(1, freezeMicro.points.length - 1)) * 435;
                          return (
                            <>
                              <polyline fill="none" stroke="#176a56" strokeWidth="2.2" points={ptsSpeed} />
                              {socPts && <polyline fill="none" stroke="#0284c7" strokeWidth="1.8" strokeDasharray="4 3" points={socPts} />}
                              <line x1={tx} y1="12" x2={tx} y2="102" stroke="#dc2626" strokeWidth="1.8" strokeDasharray="3 3" />
                              <text x={Math.min(410, Math.max(24, tx + 4))} y="20" fontSize="9.5" fill="#dc2626">触发时刻</text>
                            </>
                          );
                        })()}
                      </svg>
                      <div className="ai-series-legend">
                        <span><i style={{ background: "#176a56" }} />车速(km/h)</span>
                        <span><i style={{ background: "#0284c7" }} />SOC(%)</span>
                        <span><i style={{ background: "#dc2626" }} />故障时间 ({freezeMicro.faultTime.slice(5, 19)})</span>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 子系统信号语义透视（故障码/枚举查定义，连续量/累计量看变化与增量） */}
              <SubsystemSignalPanel
                analysis={effectiveSubsystemAnalysis}
                subsystem={subsystem}
                signalField={signalField}
                onSelectField={handleSelectSignalField}
              />

              {/* AI 深度诊断与预测建议 */}
              <section className="ai-expert-card">
                <header>
                  <div>
                    <Brain size={17} />
                    <h3>AI 深度诊断与预测建议</h3>
                    <span className="ai-mode-pill">
                      {aiLoading
                        ? "正在结合 RAG 协议推理…"
                        : insights?.mode === "llm-rag"
                          ? `LLM (${insights.modelUsed || "云端"}) + RAG${insights.cached ? " · 缓存" : ""}`
                          : "预测模型 + Hybrid RAG"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="no-print"
                    onClick={() => void fetchAiInsights(report, undefined, true)}
                    disabled={aiLoading}
                  >
                    <Sparkles size={13} />
                    <span>{aiLoading ? "分析中…" : "强制重诊"}</span>
                  </button>
                </header>

                {insights ? (
                  <div className="ai-expert-grid">
                    <div className="ai-expert-block">
                      <h4>总体运行评估</h4>
                      <p>{insights.executiveSummary}</p>
                      <h4>未来 7 天预测与风险研判</h4>
                      <p>{insights.riskForecast}</p>
                    </div>

                    <div className="ai-expert-block">
                      <h4>分级行动清单（P0 / P1 / P2 · 可直接联动）</h4>
                      <ul className="ai-action-plan">
                        {insights.actionPlan.map((item, idx) => (
                          <li key={idx}>
                            <span className={`ai-prio is-${item.priority.toLowerCase()}`}>{item.priority}</span>
                            <div className="ai-action-plan-main">
                              <strong>{item.target}：{item.action}</strong>
                              <small>预期收益：{item.expectedImpact}</small>
                              <div className="ai-inline-ops no-print">
                                {onAskAi && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAskAi(`针对「${item.target}」的[${item.priority}]行动建议（${item.action}），请核查明细数据并按需要生成报警确认卡或排查方案。`)
                                    }
                                  >
                                    <Bot size={11} /> 问 AI 联动
                                  </button>
                                )}
                                {onNavigateWorkspace && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onNavigateWorkspace({
                                        path: /维保|保养|到期/.test(item.target + item.action)
                                          ? "/base/maintenance/remind"
                                          : /回放|超速|轨迹/.test(item.target + item.action)
                                            ? "/history/playline"
                                            : "/base/Irregular",
                                        vehicleId: selectedIds[0],
                                        plateNo: selectedIds.length === 1 ? vehicles.find(v => v.id === selectedIds[0])?.name : undefined,
                                      })
                                    }
                                  >
                                    <ArrowUpRight size={11} /> 直达处置页
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {insights.faultDiagnostics.length > 0 && (
                      <div className="ai-expert-block is-full">
                        <h4>故障码 RAG 协议关联诊断</h4>
                        <div className="ai-diag-list">
                          {insights.faultDiagnostics.map(fd => (
                            <article key={fd.faultCode}>
                              <div>
                                <span className="ai-fault-badge">{fd.faultCode}</span>
                                <strong>{fd.eventType}</strong>
                                <small>{fd.occurrences} 次 · 累计 {fd.durationSeconds}s</small>
                              </div>
                              <p>{fd.diagnosticNote}</p>
                              <div className="ai-diag-foot">
                                <em>协议依据：{fd.protocolRef}</em>
                                {onAskAi && (
                                  <button
                                    type="button"
                                    className="ai-drill-btn no-print"
                                    onClick={() =>
                                      onAskAi(
                                        `请结合故障码 ${fd.faultCode}（${fd.eventType}）和冻结帧，分析 ${selectedIds.length === 1 ? vehicles.find(v => v.id === selectedIds[0])?.name || selectedIds[0] : "车队"} 的排查步骤与是否需要处理报警。`,
                                      )
                                    }
                                  >
                                    <Bot size={11} /> 问 AI 归因
                                  </button>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="ai-chart-empty">{aiLoading ? "正在结合协议知识库生成 AI 深度分析…" : "点击右侧「强制重诊」生成专家建议"}</p>
                )}
              </section>

              {/* 历史里程 + 未来 7 天预测复合曲线 & 24 小时分布 */}
              <section className="ai-report-charts">
                <div className="ai-chart-card">
                  <h4>
                    <TrendingUp size={15} />
                    <span>历史里程与未来 7 天预测曲线（实线历史 / 虚线预测 / 阴影置信带）</span>
                  </h4>
                  {combinedSeries.length > 1 ? (
                    <svg className="ai-speed-svg is-tall" viewBox="0 0 540 180" preserveAspectRatio="none">
                      <line x1="28" y1="150" x2="520" y2="150" stroke="#dde4e1" strokeWidth="1" />
                      {historySeries.length > 0 && forecastSeries.length > 0 && (
                        <polygon
                          fill="#0ea5e922"
                          points={[
                            ...combinedSeries.slice(Math.max(0, historySeries.length - 1)).map((pt, i) => {
                              const idx = Math.max(0, historySeries.length - 1) + i;
                              const x = 32 + (idx / Math.max(1, combinedSeries.length - 1)) * 480;
                              const y = 146 - (pt.high / maxForecastVal) * 124;
                              return `${x},${y}`;
                            }),
                            ...combinedSeries
                              .slice(Math.max(0, historySeries.length - 1))
                              .reverse()
                              .map((pt, i, arr) => {
                                const idx = Math.max(0, historySeries.length - 1) + (arr.length - 1 - i);
                                const x = 32 + (idx / Math.max(1, combinedSeries.length - 1)) * 480;
                                const y = 146 - (pt.low / maxForecastVal) * 124;
                                return `${x},${y}`;
                              }),
                          ].join(" ")}
                        />
                      )}
                      {historySeries.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#176a56"
                          strokeWidth="2.5"
                          points={historySeries
                            .map((pt, idx) => {
                              const x = 32 + (idx / Math.max(1, combinedSeries.length - 1)) * 480;
                              const y = 146 - (pt.mileage / maxForecastVal) * 124;
                              return `${x},${y}`;
                            })
                            .join(" ")}
                        />
                      )}
                      {forecastSeries.length > 0 && (
                        <polyline
                          fill="none"
                          stroke="#0284c7"
                          strokeWidth="2.2"
                          strokeDasharray="5 4"
                          points={combinedSeries
                            .slice(Math.max(0, historySeries.length - 1))
                            .map((pt, i) => {
                              const idx = Math.max(0, historySeries.length - 1) + i;
                              const x = 32 + (idx / Math.max(1, combinedSeries.length - 1)) * 480;
                              const y = 146 - (pt.val / maxForecastVal) * 124;
                              return `${x},${y}`;
                            })
                            .join(" ")}
                        />
                      )}
                      {combinedSeries.map((pt, idx) => {
                        const x = 32 + (idx / Math.max(1, combinedSeries.length - 1)) * 480;
                        const y = 146 - (pt.val / maxForecastVal) * 124;
                        return (
                          <g key={pt.date + idx}>
                            <circle cx={x} cy={y} r="3" fill={pt.isPred ? "#0284c7" : "#176a56"}>
                              <title>{`${pt.date}${pt.isPred ? " (预测)" : ""}: ${pt.val} km`}</title>
                            </circle>
                            {(idx === 0 || idx === historySeries.length - 1 || idx === combinedSeries.length - 1 || idx % 4 === 0) && (
                              <text x={x} y="168" fontSize="9.5" textAnchor="middle" fill="#65717e">
                                {pt.date.slice(5)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  ) : (
                    <p className="ai-chart-empty">当前窗口采样日期不足，请扩大日期范围（如近 7/30 天）以显示预测曲线</p>
                  )}
                </div>

                <div className="ai-chart-card">
                  <h4>
                    <Clock size={15} />
                    <span>24 小时全天活跃度与报警分布（绿：车队采样 / 红：报警高发）</span>
                  </h4>
                  {hourly.length ? (
                    <div className="ai-hourly-chart">
                      {hourly.map(h => (
                        <div
                          key={h.hour}
                          className="ai-hour-col"
                          title={`${h.label} · 采样 ${h.points} 点 · 均速 ${h.avgSpeed} km/h · 报警 ${h.alarms} 次`}
                        >
                          <div className="ai-hour-bars">
                            <span
                              className="is-tele"
                              style={{ height: `${h.points > 0 ? Math.max(6, (h.points / maxHourPoints) * 100) : 2}%` }}
                            />
                            {h.alarms > 0 && (
                              <span
                                className="is-alarm"
                                style={{ height: `${Math.max(12, (h.alarms / maxHourAlarms) * 100)}%` }}
                              />
                            )}
                          </div>
                          <em>{h.hour % 3 === 0 ? String(h.hour).padStart(2, "0") : ""}</em>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="ai-chart-empty">当前时段暂无 24 小时分时采样分布</p>
                  )}
                </div>
              </section>

              {/* 速度分布 + 单车健康排行 */}
              <section className="ai-report-charts">
                <div className="ai-chart-card">
                  <h4>速度区间分布 & 每日车速趋势</h4>
                  <div className="ai-bucket-list">
                    {report.speedBuckets.map(b => (
                      <div key={b.label} className="ai-bucket-row">
                        <span>{b.label}</span>
                        <div>
                          <i style={{ width: `${b.count > 0 ? Math.max(4, (b.count / maxBucket) * 100) : 0}%` }} />
                        </div>
                        <strong>{b.count}</strong>
                      </div>
                    ))}
                  </div>
                  {report.dailySpeed.length > 1 && (
                    <svg className="ai-speed-svg" viewBox="0 0 480 120" preserveAspectRatio="none">
                      <line x1="20" y1="100" x2="465" y2="100" stroke="#d5dde2" strokeWidth="1" />
                      <polyline
                        fill="none"
                        stroke="#176a56"
                        strokeWidth="2.2"
                        points={report.dailySpeed
                          .map((d, i) => `${24 + (i / (report.dailySpeed.length - 1)) * 435},${98 - (d.maxSpeed / maxSpeedTrend) * 84}`)
                          .join(" ")}
                      />
                      <polyline
                        fill="none"
                        stroke="#3b82f6"
                        strokeWidth="1.8"
                        strokeDasharray="4 3"
                        points={report.dailySpeed
                          .map((d, i) => `${24 + (i / (report.dailySpeed.length - 1)) * 435},${98 - (d.avgSpeed / maxSpeedTrend) * 84}`)
                          .join(" ")}
                      />
                    </svg>
                  )}
                </div>

                <div className="ai-chart-card">
                  <h4>单车健康度评分排行（点击可单车透视）</h4>
                  {report.vehicleRanking && report.vehicleRanking.length > 0 ? (
                    <div className="ai-fault-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>车牌</th>
                            <th>里程(km)</th>
                            <th>峰值速</th>
                            <th>报警/故障</th>
                            <th>健康分</th>
                            <th className="no-print">下钻</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.vehicleRanking.map(v => (
                            <tr key={v.vehicleId}>
                              <td><strong>{v.plateNo}</strong></td>
                              <td>{v.mileage}</td>
                              <td>{v.maxSpeed} km/h</td>
                              <td>{v.alarms} / {v.faults}</td>
                              <td>
                                <span className={`ai-score-pill grade-${v.healthGrade.toLowerCase()}`}>
                                  {v.healthScore} ({v.healthGrade})
                                </span>
                              </td>
                              <td className="no-print">
                                <button
                                  type="button"
                                  className="ai-drill-btn"
                                  onClick={() => {
                                    setSelectedIds([v.vehicleId]);
                                    void generate({ ids: [v.vehicleId] });
                                  }}
                                >
                                  透视
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="ai-chart-empty">暂无单车评分排行数据</p>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
