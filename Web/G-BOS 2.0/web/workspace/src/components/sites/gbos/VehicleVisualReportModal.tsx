"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Brain,
  Download,
  FileText,
  Gauge,
  GitCompareArrows,
  Printer,
  RefreshCw,
  Route,
  Share2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { api, type BusinessPage, useBackendMode } from "./business-api";
import { beijingDate, beijingTime, telemetryTime } from "./beijing-time";
import { routeTitles, type Vehicle } from "./data";
import type { ReportShareDraft } from "./DirectMessages";
import type { AiReportInsights } from "@/server/ai/report-analyzer";
import { buildEvidencePng, buildReportPdf } from "./report-pdf";
import { buildReportEvidence, evidenceMarkdown, VCU_DATA_QUALITY_TITLE, type VcuDataQuality } from "./report-evidence";
import { ReportEvidenceView } from "./ReportEvidenceView";
import { ReportChartCard } from "./ReportChartCard";
import { paintReportChart, reportCharts, REPORT_CHART_COLOR } from "./report-charts";
import { FREEZE_HALF_WINDOW, freezeGeometry, freezeSamples } from "./report-time-series";
import { VehicleFolderPicker } from "./VehicleFolderPicker";
import { SubsystemSignalPanel } from "./SubsystemSignalPanel";
import {
  FaultVcuReportView,
  RegenTripReportView,
  type FaultReportPayload,
  type FleetOpsPayload,
  type RegenReportPayload,
  type ReportTemplateKind,
} from "./ReportSpecialViews";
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
  reportTemplate?: ReportTemplateKind;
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
    operationSamples?: number;
    gpsPoints?: number;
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
  mileageCoverage?: { date: string; status: "observed" | "partial" | "missing" | "incomplete"; vehiclesWithMileage: number; vehiclesInScope: number }[];
  prediction?: {
    status?: "available" | "insufficient";
    reason?: string;
    model?: string;
    observedDays?: number;
    nominalCoverage?: number;
    minCalibrationSamples?: number;
    holdoutMaeKm?: number;
    next7DaysMileage: { date: string; predictedMileage: number; lowerBound: number; upperBound: number }[];
    projected7DayTotal?: number;
    dailyAvgMileage: number;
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
  faultReport?: FaultReportPayload;
  fleetOps?: FleetOpsPayload;
  regenReport?: RegenReportPayload;
  dataQuality?: VcuDataQuality;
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
  eventId?: string;
  faultLabel: string;
  triggerTime: number;
  points: ReturnType<typeof freezeSamples>;
}

interface Props {
  open: boolean;
  vehicles: Vehicle[];
  initialVehicleId?: string;
  initialFrom?: string;
  initialTo?: string;
  initialReport?: VehicleProfileReport | null;
  initialTemplate?: ReportTemplateKind;
  onClose: () => void;
  onShare?: (draft: ReportShareDraft) => void;
  notify?: (message: string) => void;
  onAskAi?: (prompt: string) => void;
  onOpenRepair?: (alarmId: string) => void;
  onNavigateWorkspace?: (target: { path: string; vehicleId?: string; plateNo?: string; from?: string; to?: string }) => void;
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
  const p = report.prediction?.status === "available" ? report.prediction : undefined;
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
  const signals = (report.subsystemAnalysis?.numericSignals || []).slice(0, 3);
  const signalRowHeight = signals.length ? 74 + signals.length * 28 : 0;
  const height = 874 + signalRowHeight + extraRowHeight + aiCardHeight + 48;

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
  const hasHealthBasis =
    (s.operationSamples ?? s.totalPoints ?? 0) > 0 ||
    (s.totalMileage ?? 0) > 0 ||
    (report.dailyMileage?.length ?? 0) > 0 ||
    (s.totalAlarms ?? 0) > 0 ||
    (s.totalFaults ?? 0) > 0;
  ctx.fillText(
    `区间：${report.from} 至 ${report.to}   车辆数：${report.vehicleCount}   综合健康分：${hasHealthBasis ? s.healthScore ?? "—" : "—"} (${s.healthGrade ?? "A"}级)`,
    44,
    88,
  );

  const cards = [
    { label: "累计 / 预测7天里程", value: `${Number(s.totalMileage || 0).toFixed(1)} / ${p?.projected7DayTotal?.toFixed(1) ?? "—"} km` },
    { label: "峰值 / 行驶均速", value: `${Number(s.maxSpeed || 0).toFixed(1)} / ${Number(s.movingAvgSpeed || s.avgSpeed || 0).toFixed(1)} km/h` },
    { label: "百公里报警 / MTBF", value: `${Number(s.alarmsPer100Km || 0).toFixed(1)}次 / ${Number(s.mtbfKm || 0).toFixed(0)} km` },
    { label: "风险等级 / 高发时段", value: `${p?.riskLevel || "—"} · ${p?.peakRiskHour || "—"}` },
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

  const charts = reportCharts(report);
  paintReportChart(ctx, charts.mileage, 44, 268, 1032, 270);
  paintReportChart(ctx, charts.hourlySamples, 44, 560, 332, 290);
  paintReportChart(ctx, charts.hourlyAlarms, 394, 560, 332, 290);
  paintReportChart(ctx, charts.faults, 744, 560, 332, 290);

  let nextY = 874;
  if (signals.length) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(44, nextY, 1032, signalRowHeight - 16, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#17202a";
    ctx.font = "bold 17px 'Microsoft YaHei', sans-serif";
    const sample = report.subsystemAnalysis;
    const coverage = sample?.targetVehicleCount !== undefined
      ? ` · 覆盖 ${sample.sampledVehicleCount ?? 0}/${sample.targetVehicleCount} 辆`
      : "";
    ctx.fillText(`子系统信号范围${coverage}`, 64, nextY + 30);
    ctx.font = "14px 'Microsoft YaHei', sans-serif";
    signals.forEach((signal, index) => {
      const change = signal.representativeVehicle
        ? ` · ${signal.representativeVehicle} 首尾差 ${signal.delta}，累计波动 ${signal.motion?.variation ?? "—"}` : "";
      ctx.fillText(`${signal.field} · ${signal.min} 至 ${signal.max} ${signal.unit || ""}${change}`, 64, nextY + 56 + index * 28, 992);
    });
    nextY += signalRowHeight;
  }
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
      ctx.fillText(`健康评分：${hasHealthBasis ? s.healthScore ?? "—" : "—"} 分（上期 ${comparison.prevHealthScore} 分，Δ ${comparison.healthScoreDelta >= 0 ? "+" : ""}${comparison.healthScoreDelta}）`, 64, nextY + 78);
      ctx.fillText(`里程对比：本期 ${Number(s.totalMileage || 0).toFixed(1)} km / 上期 ${comparison.prevMileage.toFixed(1)} km`, 64, nextY + 114);
      ctx.fillText(`百公里报警：本期 ${Number(s.alarmsPer100Km || 0).toFixed(2)} / 上期 ${comparison.prevAlarmsPer100Km.toFixed(2)}`, 64, nextY + 150);
      if (comparison.fleetAvgScore != null) {
        ctx.fillStyle = "#176a56";
        ctx.fillText(`车队均值对照：健康分 ${comparison.fleetAvgScore} 分 · 百公里报警 ${comparison.fleetAvgAlarmsPer100Km ?? "—"}`, 64, nextY + 186);
      }
    }

    if (freezeMicro) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(572, nextY, 504, 236, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#17202a";
      ctx.font = "bold 16px 'Microsoft YaHei', sans-serif";
      ctx.fillText(`故障冻结帧微图：${freezeMicro.plateNo} (${freezeMicro.faultLabel})`, 592, nextY + 34);
      ctx.lineWidth = 2;
      const geometry = freezeGeometry(freezeMicro.points, freezeMicro.triggerTime);
      for (const [runs, color] of [[geometry.speed, "#176a56"], [geometry.soc, "#754bb1"]] as const) {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        for (const run of runs) {
          ctx.beginPath();
          run.forEach(({ x, y }, index) => {
            const px = 600 + x * 448;
            const py = nextY + 196 - y * 120;
            if (run.length === 1) ctx.arc(px, py, 2, 0, Math.PI * 2);
            else if (index === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          if (run.length === 1) ctx.fill(); else ctx.stroke();
        }
      }
      const tx = 824;
      ctx.strokeStyle = "#dc2626";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(tx, nextY + 62);
      ctx.lineTo(tx, nextY + 204);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#465d70";
      ctx.font = "12px 'Microsoft YaHei', sans-serif";
      ctx.fillText("触发前 10 分钟", 600, nextY + 221);
      ctx.fillText("触发后 10 分钟", 958, nextY + 221);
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
  initialTemplate,
  onClose,
  onShare,
  notify,
  onAskAi,
  onOpenRepair,
  onNavigateWorkspace,
}: Props) {
  const backend = useBackendMode();
  const today = useMemo(() => beijingDate(), []);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialReport?.vehicleIds?.length ? initialReport.vehicleIds : initialVehicleId ? [initialVehicleId] : [],
  );
  const [subsystem, setSubsystem] = useState(initialReport?.subsystemAnalysis?.system || "vehicleControlUnit");
  const [signalField, setSignalField] = useState(initialReport?.subsystemAnalysis?.focusedSignal?.field || "");
  const [reportTemplate, setReportTemplate] = useState<ReportTemplateKind>(initialReport?.reportTemplate || initialTemplate || "comprehensive");
  const manualReportRequest = useRef<AbortController | null>(null);
  const [minFaultLevel, setMinFaultLevel] = useState<string>("3");
  const [minFaultDurationSec, setMinFaultDurationSec] = useState<string>("10");
  const [electricityPrice, setElectricityPrice] = useState<string>("");
  const [ratedBatteryKwh, setRatedBatteryKwh] = useState<string>("");
  const [from, setFrom] = useState(initialFrom || shiftBeijingDate(-6));
  const [to, setTo] = useState(initialTo || today);
  const [regenDates, setRegenDates] = useState<string[]>(initialReport?.regenReport?.selectedDates ?? []);
  const appliedRegenDates = useRef(regenDates);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [loadedReport, setReport] = useState<VehicleProfileReport | null>(initialReport || null);
  const report = (loadedReport?.reportTemplate ?? "comprehensive") === reportTemplate ? loadedReport : null;
  const qualityOnly = reportTemplate === "vcu_data_quality";
  const charts = useMemo(() => report ? reportCharts(report) : null, [report]);
  const evidence = useMemo(() => report ? buildReportEvidence(report, reportTemplate) : null, [report, reportTemplate]);
  const [insights, setInsights] = useState<AiReportInsights | null>(null);
  const [comparison, setComparison] = useState<PeriodComparison | null>(null);
  const [freezeMicro, setFreezeMicro] = useState<FreezeFrameMicroChart | null>(null);
  const [backdrop, setBackdrop] = useState<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogOffset = useRef({ x: 0, y: 0 });
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);

  const moveDialog = useCallback((dx: number, dy: number) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inset = 8;
    const x = dialogOffset.current.x + Math.max(inset - rect.left, Math.min(dx, window.innerWidth - inset - rect.right));
    const y = dialogOffset.current.y + Math.max(inset - rect.top, Math.min(dy, window.innerHeight - inset - rect.bottom));
    dialogOffset.current = { x, y };
    dialog.style.setProperty("--report-offset-x", `${x}px`);
    dialog.style.setProperty("--report-offset-y", `${y}px`);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const keepOnscreen = () => moveDialog(0, 0);
    const observer = new ResizeObserver(keepOnscreen);
    observer.observe(dialog);
    window.addEventListener("resize", keepOnscreen);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", keepOnscreen);
      dialogOffset.current = { x: 0, y: 0 };
      drag.current = null;
    };
  }, [open, moveDialog]);

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !dialogRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function dragDialog(event: ReactPointerEvent<HTMLDivElement>) {
    const pointer = drag.current;
    if (pointer?.pointerId !== event.pointerId) return;
    moveDialog(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }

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
            dailyMileage: rep.dailyMileage,
            recentEvents: rep.recentEvents.slice(0, 12),
            summary: rep.summary,
            prediction: rep.prediction,
            faultCodes: rep.faultCodes,
            vehicleRanking: rep.vehicleRanking,
            faultReport: rep.faultReport
              ? { summary: rep.faultReport.summary, clusters: rep.faultReport.clusters?.slice(0, 6) }
              : undefined,
            fleetOps: rep.fleetOps
              ? { lowMileageOutliers: rep.fleetOps.lowMileageOutliers, kpis: rep.fleetOps.kpis }
              : undefined,
            regenReport: rep.regenReport?.status === "available"
              ? { summary: rep.regenReport.summary, speedBuckets: rep.regenReport.speedBuckets, pedalModes: rep.regenReport.pedalModes }
              : undefined,
            subsystemAnalysis: sub
              ? {
                  system: sub.system,
                  sampleCount: sub.sampleCount,
                  sampledVehicleCount: sub.sampledVehicleCount,
                  targetVehicleCount: sub.targetVehicleCount,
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
      else if (targetIds.length > 1) {
        scopeFilters.vehicleIds = targetIds.join(",");
      }

      const topEvt = rep.recentEvents?.[0];
      const topFaultVid = String(topEvt?.vehicleId || "");
      const targetTs = telemetryTime(topEvt?.报警开始时间 || topEvt?.开始时间 || topEvt?.occurredAt);
      const topFaultTime = Number.isFinite(targetTs) ? beijingTime(targetTs) : "";
      const faultLabel = String(topEvt?.原始故障码 || topEvt?.故障码 || topEvt?.报警类型 || "报警");
      const eventId = typeof topEvt?._id === "string" ? topEvt._id : undefined;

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
        topFaultVid && Number.isFinite(targetTs)
          ? api<{ points?: Record<string, unknown>[] }>(
              "/gbos2/telemetry/playback",
              "POST",
              // 回放接口对指定时间窗返回完整 points，pageSize 不分页该集合。
              { page: 1, pageSize: 200, filters: {
                vehicleId: topFaultVid,
                from: new Date(targetTs - FREEZE_HALF_WINDOW).toISOString(),
                to: new Date(targetTs + FREEZE_HALF_WINDOW + 1).toISOString(),
              } },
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

      const freezePoints = pbRes.status === "fulfilled" ? freezeSamples(pbRes.value?.points ?? [], targetTs) : [];
      if (freezePoints.some(point => point.speed !== null || point.soc !== null)) {
        const plate =
          vehicles.find(v => v.id === topFaultVid)?.name ||
          rep.vehicleRanking?.find(v => v.vehicleId === topFaultVid)?.plateNo ||
          topFaultVid;
        setFreezeMicro({
          vehicleId: topFaultVid,
          plateNo: plate,
          faultTime: topFaultTime,
          eventId,
          faultLabel,
          triggerTime: targetTs,
          points: freezePoints,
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
      options?: { template?: ReportTemplateKind; faultLevel?: string; faultDur?: string; elecPrice?: string; ratedKwh?: string },
    ) => {
      if (!backend) {
        throw new Error("当前未连接业务后端，请登录后使用数据库报告聚合功能");
      }
      const duration = Date.parse(targetTo) - Date.parse(targetFrom);
      if (!Number.isFinite(duration) || duration < 0) throw new Error("请选择有效且顺序正确的起止日期。");
      if (duration >= 31 * 86_400_000) throw new Error("图文报告单次最多查询 31 天，请缩小日期范围。");
      const tpl = options?.template ?? reportTemplate;
      const lvl = options?.faultLevel ?? (tpl === "fault_vcu" ? minFaultLevel : "0");
      const dur = options?.faultDur ?? (tpl === "fault_vcu" ? minFaultDurationSec : "0");
      const price = (options?.elecPrice ?? electricityPrice).trim();
      const cap = (options?.ratedKwh ?? ratedBatteryKwh).trim();
      const filters: Record<string, string> = {
        from: targetFrom,
        to: targetTo,
        reportTemplate: tpl,
        minFaultLevel: lvl === "3" ? "0" : lvl,
        minFaultDurationSec: dur,
      };
      if (tpl === "fault_vcu" && lvl === "3") filters.exactFaultLevel = "3";
      if (price) filters.electricityPrice = price;
      if (cap) filters.ratedBatteryKwh = cap;
      if (tpl === "regen_trip") {
        const dates = appliedRegenDates.current.filter(date => date >= targetFrom && date <= targetTo);
        if (dates.length) filters.regenDates = dates.join(",");
      }
      if (targetIds.length === 1) filters.vehicleId = targetIds[0];
      else if (targetIds.length > 1) {
        filters.vehicleIds = targetIds.join(",");
      }
      if (tpl !== "vcu_data_quality") {
        if (targetSubsystem) filters.subsystem = targetSubsystem;
        if (targetField) filters.signalField = targetField;
      }

      const endpoint = "/gbos2/reports/vehicle-profile/query";
      const query = { page: 1, pageSize: 20, filters };
      const background = tpl === "regen_trip" || tpl === "vcu_data_quality";
      let result = await api<VehicleProfileReport | { jobId: string }>(
        background ? endpoint + "?profileJob=start" : endpoint, "POST", query, signal,
      );
      while ("jobId" in result) {
        const jobId = result.jobId;
        const cancelServerJob = () => {
          void fetch("/api/gbos" + endpoint + "?profileJob=" + encodeURIComponent(jobId), {
            method: "DELETE",
            credentials: "same-origin",
            keepalive: true,
          }).catch(() => {});
        };
        try {
          await new Promise<void>((resolve, reject) => {
            if (signal?.aborted) {
              reject(signal.reason);
              return;
            }
            const onAbort = () => { window.clearTimeout(timer); reject(signal?.reason); };
            const timer = window.setTimeout(() => {
              signal?.removeEventListener("abort", onAbort);
              resolve();
            }, 2000);
            signal?.addEventListener("abort", onAbort, { once: true });
          });
          result = await api<VehicleProfileReport | { jobId: string }>(
            endpoint + "?profileJob=" + encodeURIComponent(jobId), "POST", undefined, signal,
          );
        } catch (err) {
          if (signal?.aborted) cancelServerJob();
          throw err;
        }
      }
      result.reportTemplate = tpl;

      if (result.subsystemAnalysis) {
        result.subsystemAnalysis = enrichSubsystemAnalysis(result.subsystemAnalysis);
      }

      // 历史模拟库里程/速度补充
      if (tpl === "comprehensive" && (result.summary?.totalPoints ?? 0) === 0 && targetTo <= "2026-11-05") {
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
            if (result.prediction) {
              result.prediction = {
                ...result.prediction,
                status: "insufficient",
                reason: "历史模拟补充数据只有运行汇总，缺少用于回测的完整日里程。",
                projected7DayTotal: undefined,
                next7DaysMileage: [],
              };
            }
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

      return result;
    },
    [backend, reportTemplate, minFaultLevel, minFaultDurationSec, electricityPrice, ratedBatteryKwh],
  );

  const generate = useCallback(
    async (override?: {
      ids?: string[];
      from?: string;
      to?: string;
      subsystem?: string;
      signalField?: string;
      template?: ReportTemplateKind;
      faultLevel?: string;
      faultDur?: string;
      elecPrice?: string;
      ratedKwh?: string;
    }) => {
      const targetIds = override?.ids ?? selectedIds;
      const targetFrom = override?.from ?? from;
      const targetTo = override?.to ?? to;
      const targetSubsystem = override?.subsystem ?? subsystem;
      const targetField = override?.signalField ?? signalField;
      if ((override?.template ?? reportTemplate) === "regen_trip") {
        appliedRegenDates.current = regenDates.filter(date => date >= targetFrom && date <= targetTo);
      }
      manualReportRequest.current?.abort();
      const controller = new AbortController();
      manualReportRequest.current = controller;
      setLoading(true);
      setError("");
      setInsights(null);
      try {
        const result = await fetchReport(
          targetIds,
          targetFrom,
          targetTo,
          targetSubsystem,
          targetField,
          controller.signal,
          { template: override?.template, faultLevel: override?.faultLevel, faultDur: override?.faultDur, elecPrice: override?.elecPrice, ratedKwh: override?.ratedKwh },
        );
        if (controller.signal.aborted) return;
        setReport(result);
        if (result.reportTemplate === "comprehensive") {
          void fetchAiInsights(result, controller.signal);
          void fetchEnrichments(result, targetIds, controller.signal);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "生成图文报告失败");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [fetchReport, fetchAiInsights, fetchEnrichments, selectedIds, from, to, subsystem, signalField, reportTemplate, regenDates],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    if (initialReport && reportTemplate === (initialReport.reportTemplate || "comprehensive") &&
        from === initialReport.from && to === initialReport.to &&
        (initialReport.vehicleIds?.join(",") || initialReport.vehicleId || "") === selectedIds.join(",")) {
      Promise.resolve().then(() => {
        if (controller.signal.aborted) return;
        setReport(initialReport);
        setLoading(false);
        setError("");
        if (reportTemplate === "comprehensive") {
          void fetchAiInsights(initialReport, controller.signal);
          void fetchEnrichments(initialReport, selectedIds, controller.signal);
        }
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
          if (result.reportTemplate === "comprehensive") {
            void fetchAiInsights(result, controller.signal);
            void fetchEnrichments(result, selectedIds, controller.signal);
          }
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
  }, [open, initialReport, fetchReport, fetchAiInsights, fetchEnrichments, selectedIds, from, to, subsystem, signalField, reportTemplate]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) onClose();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const title = evidence?.title || (qualityOnly ? VCU_DATA_QUALITY_TITLE : (
    selectedIds.length === 1 && report?.vehicle
      ? `${String(report.vehicle.车牌号 || selectedIds[0])} · 综合深度分析`
      : selectedIds.length > 1
        ? `已选 ${selectedIds.length} 辆车 · 深度对比与子系统报告`
        : "授权车队综合深度分析"));
  const rangeDays = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const regenDateOptions = Array.from({ length: rangeDays >= 1 && rangeDays <= 31 ? rangeDays : 0 }, (_, i) => shiftDateString(from, i));

  const summary = report?.summary || {};
  const observedDays = report?.prediction?.observedDays ?? 0;
  const prediction = report?.prediction;
  const forecastAvailable = prediction?.status === "available";
  const healthScore =
    (summary.operationSamples ?? summary.totalPoints ?? 0) > 0 ||
    (summary.totalMileage ?? 0) > 0 ||
    (report?.dailyMileage?.length ?? 0) > 0 ||
    (summary.totalAlarms ?? 0) > 0 ||
    (summary.totalFaults ?? 0) > 0
      ? summary.healthScore ?? null
      : null;
  const healthGrade = summary.healthGrade || "A";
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
  const subsystemRoute = Object.keys(routeTitles).find(path => path.startsWith("/screen/dbcDataQuery/") && path.endsWith("/" + subsystem));

  function openSignalDesk(vehicleId?:string,at?:string,until?:string) {
    const q=new URLSearchParams({
      vehicleId:vehicleId || report?.vehicleId || (selectedIds.length===1?selectedIds[0]:""),
      from:report?.from||from,to:report?.to||to,system:effectiveSubsystemAnalysis?.system||subsystem,
      field:effectiveSubsystemAnalysis?.focusedSignal?.field||signalField,
    });
    if(!vehicleId && selectedIds.length>1) q.set("vehicleIds",selectedIds.join(","));
    if(at)q.set("at",at);
    if(until)q.set("until",until);
    window.open("/signal-analysis?"+q,"_blank","noopener,noreferrer");
  }

  function handleSelectSignalField(nextField: string) {
    setSignalField(nextField);
    if (report?.subsystemAnalysis?.rawRows?.length) {
      const updated = analyzeSubsystemRows(report.subsystemAnalysis.rawRows, subsystem, nextField);
      setReport(prev => (prev ? { ...prev, subsystemAnalysis: updated } : prev));
      return;
    }
    if (nextField && effectiveSubsystemAnalysis) {
      const numMatch = effectiveSubsystemAnalysis.numericSignals.find(s => s.field === nextField && s.series?.length);
      const cumMatch = effectiveSubsystemAnalysis.cumulativeSignals?.find(s => s.field === nextField && s.series?.length);
      const preloaded = numMatch || cumMatch;
      if (preloaded?.series?.length) {
        const def = getSignalDefinition(nextField);
        setReport(prev => {
          if (!prev?.subsystemAnalysis) return prev;
          return {
            ...prev,
            subsystemAnalysis: {
              ...prev.subsystemAnalysis,
              focusedSignal: {
                field: nextField,
                kind: numMatch ? "numeric" : "cumulative",
                semanticType: def.semanticType,
                definition: def,
                points: preloaded.series || [],
                stats: preloaded,
              },
            },
          };
        });
        return;
      }
    }
    void generate({ signalField: nextField });
  }

  function selectReportTemplate(template: ReportTemplateKind) {
    if (template === reportTemplate) return;
    manualReportRequest.current?.abort();
    setReportTemplate(template);
  }

  function shareReport() {
    if (!onShare || !report) return;
    const filters: Record<string, string> = { from: report.from, to: report.to };
    const ids = report.vehicleIds?.length ? report.vehicleIds : report.vehicleId ? [report.vehicleId] : [];
    if (ids.length) filters.vehicleIds = ids.join(",");
    if (qualityOnly) filters.reportTemplate = "vcu_data_quality";
    if (report.subsystemAnalysis?.system) filters.subsystem = report.subsystemAnalysis.system;
    if (report.subsystemAnalysis?.focusedSignal?.field) filters.signalField = report.subsystemAnalysis.focusedSignal.field;
    onShare({ kind: "report", filters });
  }

  async function exportPdf() {
    if (!report || exportingPdf) return;
    setExportingPdf(true);
    setPdfError("");
    try {
      const blob = await buildReportPdf({ ...report, reportTemplate }, title, insights);
      const tag = qualityOnly ? VCU_DATA_QUALITY_TITLE : reportTemplate === "fault_vcu" ? "VCU故障汇报" : reportTemplate === "fleet_ops" ? "总体运行报告" : reportTemplate === "regen_trip" ? "能量回收行程" : "车辆报告";
      downloadBlob(blob, `G-BOS-${tag}-${report.from}-${report.to}.pdf`);
    } catch {
      setPdfError("PDF 生成失败，请重试。");
    } finally {
      setExportingPdf(false);
    }
  }

  async function downloadReportPng() {
    if (!report) return;
    if (!evidence) {
      exportReportPng(report, insights, title, comparison, freezeMicro);
      return;
    }
    try {
      const blob = await buildEvidencePng(evidence);
      downloadBlob(blob, "G-BOS-" + evidence.title + "-" + report.from + "-" + report.to + ".png");
    } catch {
      setPdfError("图册生成失败，请缩小日期范围后重试。");
    }
  }

  function exportMarkdown() {
    if (!report) return;
    if (evidence) {
      downloadBlob(new Blob([evidenceMarkdown(evidence)], { type: "text/markdown;charset=utf-8" }),
        "G-BOS-" + evidence.title + "-" + report.from + "-" + report.to + ".md");
      notify?.("已导出专题分析 Markdown");
      return;
    }
    const subLines = effectiveSubsystemAnalysis
      ? [
          "",
          `## 子系统信号语义分析 (${effectiveSubsystemAnalysis.system})`,
          ...(effectiveSubsystemAnalysis.sampleQuality ? [
            `报告采样 v${effectiveSubsystemAnalysis.sampleQuality.version} · 有效 ${effectiveSubsystemAnalysis.sampleCount} 条 · 重复 ${effectiveSubsystemAnalysis.sampleQuality.duplicates} · 乱序 ${effectiveSubsystemAnalysis.sampleQuality.outOfOrder} · 无效 ${effectiveSubsystemAnalysis.sampleQuality.invalid}`,
          ] : []),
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
                `- **连续变化 ${s.field}${s.unit ? ` (${s.unit})` : ""}**：区间 ${s.min}~${s.max}` +
                (s.representativeVehicle ? `，${s.representativeVehicle} 起 ${s.first} → 止 ${s.last}，首尾差 ${s.delta}，累计波动 ${s.motion?.variation ?? "—"}` : ""),
            ),
          ...(effectiveSubsystemAnalysis.cumulativeSignals || [])
            .slice(0, 4)
            .map(c => `- **累计增量 ${c.field}**：${c.representativeVehicle || ""} 起 ${c.first} → 止 ${c.last}（净增 ${c.increment >= 0 ? "+" : ""}${c.increment}）`),
          ...(effectiveSubsystemAnalysis.stateSignals || [])
            .slice(0, 6)
            .map(st => `- **状态定义 ${st.field}**：采样观察到的切换 ${st.transitions === undefined ? "暂无统计" : `${st.transitions} 次`}（${st.topValues.map(t => `${t.decodedLabel || t.value}:${t.count}`).join("；")}）`),
        ]
      : [];
    const lines = [
      `# ${title}`,
      `- 统计范围：${report.from} 至 ${report.to}（共 ${report.vehicleCount} 辆车）`,
      `- 综合健康评分：**${healthScore ?? "—"} 分（${healthGrade} 级）**`,
      `- 累计里程：${summary.totalMileage ?? 0} km | 预计未来 7 天：${prediction?.projected7DayTotal ?? "数据不足"} km`,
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
    <div ref={setBackdrop} className="ai-report-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={dialogRef} className="ai-report-modal">
        <header className="ai-report-header">
          <div className="ai-report-drag-handle" title="拖动报告窗口"
            onPointerDown={startDrag} onPointerMove={dragDialog} onLostPointerCapture={() => { drag.current = null; }}>
            <h2>{title}</h2>
            <p>
              {report
                ? `${report.from} 至 ${report.to} · ${report.vehicleCount} 辆车${report.dataSourceNote ? ` · ${report.dataSourceNote}` : ""}`
                : "选择车辆和日期生成报告"}
            </p>
          </div>
          <div className="ai-report-actions no-print">
            <button type="button" onClick={()=>openSignalDesk()}>信号分析工作台 ↗</button>
            {onShare && <button type="button" onClick={shareReport} disabled={!report?.vehicleCount || loading}>
              <Share2 size={15} />
              <span>分享报告</span>
            </button>}
            <button
              type="button"
              onClick={() => void downloadReportPng()}
              disabled={!report || loading}
            >
              <Download size={15} />
              <span>导出全图表 PNG</span>
            </button>
            <button type="button" onClick={exportMarkdown} disabled={!report || loading}>
              <FileText size={15} />
              <span>导出 MD</span>
            </button>
            <button type="button" onClick={() => void exportPdf()} disabled={!report || exportingPdf || loading}>
              <Printer size={15} />
              <span>{exportingPdf ? "正在生成 PDF…" : "下载 PDF"}</span>
            </button>
            <button type="button" className="ai-report-close" aria-label="关闭报告" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="ai-report-template-bar no-print">
          <div className="ai-report-tabs" role="tablist" aria-label="报告专题模式">
            <button
              type="button"
              role="tab"
              aria-selected={reportTemplate === "comprehensive"}
              className={reportTemplate === "comprehensive" ? "is-active" : ""}
              onClick={() => selectReportTemplate("comprehensive")}
            >
              综合深度分析
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reportTemplate === "fault_vcu"}
              className={reportTemplate === "fault_vcu" ? "is-active" : ""}
              onClick={() => selectReportTemplate("fault_vcu")}
            >
              VCU 故障情况汇报
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reportTemplate === "fleet_ops"}
              className={reportTemplate === "fleet_ops" ? "is-active" : ""}
              onClick={() => selectReportTemplate("fleet_ops")}
            >
              组织总体运行报告
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reportTemplate === "regen_trip"}
              className={reportTemplate === "regen_trip" ? "is-active" : ""}
              onClick={() => selectReportTemplate("regen_trip")}
            >
              能量回收行程 (1 Hz)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={qualityOnly}
              className={qualityOnly ? "is-active" : ""}
              onClick={() => selectReportTemplate("vcu_data_quality")}
            >
              {VCU_DATA_QUALITY_TITLE}
            </button>
          </div>
          {reportTemplate === "regen_trip" && (
            <div className="ai-report-template-opts">
              <label>
                <span>电价(元/kWh)</span>
                <input
                  type="number"
                  step="0.01"
                  placeholder="可选"
                  style={{ width: 76 }}
                  value={electricityPrice}
                  onChange={e => setElectricityPrice(e.target.value)}
                />
              </label>
              <label>
                <span>铭牌容量(kWh)</span>
                <input
                  type="number"
                  step="1"
                  placeholder="可选"
                  style={{ width: 78 }}
                  value={ratedBatteryKwh}
                  onChange={e => setRatedBatteryKwh(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="ai-drill-btn"
                onClick={() => void generate({ template: "regen_trip", elecPrice: electricityPrice, ratedKwh: ratedBatteryKwh })}
                disabled={loading}
              >
                重算积分
              </button>
              {regenDateOptions.length > 1 && <details className="report-evidence-dates">
                <summary>指定分析日期（可选不连续日期）</summary>
                <p>留空时分析整个日期范围。选择后点击「重算积分」。</p>
                <div>{regenDateOptions.map(date => <label key={date}>
                  <input type="checkbox" checked={regenDates.includes(date)}
                    onChange={event => setRegenDates(previous => event.target.checked
                      ? [...previous, date].sort() : previous.filter(day => day !== date))} />{date}
                </label>)}</div>
              </details>}
            </div>
          )}
          {reportTemplate === "fault_vcu" && (
            <div className="ai-report-template-opts">
              <label>
                <span>最低等级</span>
                <select
                  value={minFaultLevel}
                  onChange={e => {
                    setMinFaultLevel(e.target.value);
                  }}
                >
                  <option value="3">仅 3 级</option>
                  <option value="2">2 级及以上</option>
                  <option value="0">全部等级</option>
                </select>
              </label>
              <label>
                <span>最小时长</span>
                <select
                  value={minFaultDurationSec}
                  onChange={e => {
                    setMinFaultDurationSec(e.target.value);
                  }}
                >
                  <option value="10">持续 ≥ 10 秒</option>
                  <option value="0">不限时长</option>
                  <option value="60">持续 ≥ 1 分钟</option>
                  <option value="1800">持续 ≥ 30 分钟</option>
                </select>
              </label>
            </div>
          )}
        </div>

        <div className="ai-report-filters no-print">
          <div className="ai-filter-field">
            <span>分析对象（文件夹多选）</span>
            <VehicleFolderPicker vehicles={vehicles} selectedIds={selectedIds} onChange={setSelectedIds} overlay={backdrop} />
          </div>
          {!qualityOnly && <label>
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
          </label>}
          {!qualityOnly && subsystem && (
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
          {!loading && qualityOnly && !!report?.dataQuality?.gaps.length && <div className="ai-report-actions no-print">
            {report.dataQuality.gaps.slice(0,3).map(gap=><button type="button" key={gap.vehicle+gap.from} onClick={()=>openSignalDesk(vehicles.find(v=>v.name===gap.vehicle||v.id===gap.vehicle)?.id,gap.from,gap.to)}>
              回放断点 · {gap.vehicle} {gap.from} ↗
            </button>)}
          </div>}
          {pdfError && <div role="alert" className="ai-report-error">{pdfError}</div>}
          {loading && (
            <div className="ai-report-banner" role="status">
              <RefreshCw size={14} className="spin" />
              <span>
                {reportTemplate === "regen_trip" || reportTemplate === "vcu_data_quality"
                  ? "正在后台读取整车控制器（VCU）1 Hz 归档并分段计算，切换条件或模板会自动取消旧任务…"
                  : "正在聚合当前车辆与时间范围内的图文报告数据…"}
              </span>
            </div>
          )}
          {evidence && <ReportEvidenceView evidence={evidence} />}
          {evidence && onAskAi && reportTemplate === "fault_vcu" && report?.faultReport && (
            <details className="ai-chart-card"><summary>展开交互故障明细与 AI 排查</summary>
              <FaultVcuReportView faultReport={report.faultReport} charts={charts} onAskAi={onAskAi} />
            </details>
          )}
          {evidence && onAskAi && reportTemplate === "regen_trip" && report?.regenReport?.status === "available" && (
            <details className="ai-chart-card"><summary>展开交互行程明细与 AI 工况对比</summary>
              <RegenTripReportView regenReport={report.regenReport} charts={charts} onAskAi={onAskAi} />
            </details>
          )}
          {report && (reportTemplate === "comprehensive" || (!report.faultReport && reportTemplate === "fault_vcu") || (!report.fleetOps && reportTemplate === "fleet_ops") || (!report.regenReport && reportTemplate === "regen_trip")) && (
            <>
              <section className="ai-report-findings" aria-label="报告重点">
                <div>
                  <h3>优先关注</h3>
                  <p>{insights?.executiveSummary || (aiLoading ? "正在提炼报警与故障重点…" : report.highlights[0] || "当前暂无分析结论。")}</p>
                  {report.recentEvents.some(event => typeof event._id === "string") && (
                    <details className="ai-report-evidence no-print">
                      <summary>查看报警证据</summary>
                      <ul>{report.recentEvents.filter(event => typeof event._id === "string").slice(0, 3).map(event => {
                        const id = String(event._id);
                        const title = String(event.车辆 || event.车牌号 || event.vehicleId || "车辆");
                        const alarm = String(event.报警类型 || event.eventType || event.故障码 || "报警事件");
                        const time = String(event.报警开始时间 || event.开始时间 || event.occurredAt || "");
                        return <li key={id}>
                          <span><strong>{title} · {alarm}</strong>{time && <small>{time}</small>}</span>
                          {time && <button type="button" className="ai-drill-btn" onClick={()=>openSignalDesk(String(event.vehicleId||""),time,String(event.报警结束时间||event.结束时间||""))}>回放信号 ↗</button>}
                          {onAskAi && <button type="button" className="ai-drill-btn" onClick={() =>
                            onAskAi(`查报警事件 ID ${id}。只给关键证据、缺失数据和首要核查动作。`)}>
                            <Bot size={13} /> 分析此事件
                          </button>}
                        </li>;
                      })}</ul>
                    </details>
                  )}
                </div>
                <dl>
                  <div><dt>运行与遥测采样</dt><dd>{(summary.operationSamples ?? summary.totalPoints ?? 0).toLocaleString()} 条{summary.gpsPoints === 0 ? "（缺定位）" : ""}</dd></div>
                  <div><dt>可比完整日期</dt><dd>{observedDays} 天</dd></div>
                  <div><dt>待处置报警</dt><dd>{summary.unprocessedAlarms ?? 0} 条</dd></div>
                </dl>
              </section>
              <section className="ai-report-hero">
                <div className="ai-health-gauge">
                  <svg viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="48" fill="none" stroke="#e5ebe8" strokeWidth="10" />
                    <circle
                      cx="60"
                      cy="60"
                      r="48"
                      fill="none"
                      stroke={(healthScore ?? 0) >= 85 ? "#176a56" : (healthScore ?? 0) >= 70 ? "#d97706" : "#dc2626"}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={`${((healthScore ?? 0) / 100) * 301.6} 301.6`}
                      transform="rotate(-90 60 60)"
                    />
                    <text x="60" y="56" textAnchor="middle" fontSize="26" fontWeight="700" fill="#17202a">
                      {healthScore ?? "—"}
                    </text>
                    <text x="60" y="76" textAnchor="middle" fontSize="11" fill="#65717e">
                      健康评分 · {healthScore == null ? "数据不足" : healthGrade + "级"}
                    </text>
                  </svg>
                </div>

                <div className="ai-report-kpis is-six">
                  <article>
                    <Route size={18} />
                    <div>
                      <span>累计 / 日均里程</span>
                      <strong>{Number(summary.totalMileage || 0).toLocaleString()} <small>km (日均 {observedDays ? prediction?.dailyAvgMileage ?? "—" : "—"})</small></strong>
                    </div>
                  </article>
                  <article>
                    <TrendingUp size={18} />
                    <div>
                      <span>未来 7 天预测里程</span>
                      <strong>{forecastAvailable ? <>{prediction.projected7DayTotal} <small>km</small></> : "数据不足"}</strong>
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
                      <strong>{summary.mtbfKm ?? 0} <small>km · {prediction?.riskLevel || "—"} (峰值 {prediction?.peakRiskHour || "—"})</small></strong>
                    </div>
                  </article>
                </div>
              </section>

              {charts && (
                <section className="ai-mileage-forecast" aria-labelledby="ai-mileage-forecast-title">
                  <header>
                    <h3 id="ai-mileage-forecast-title">未来 7 天里程预测</h3>
                    <span>{forecastAvailable ? "已计算" : "数据不足"}</span>
                  </header>
                  {forecastAvailable ? <>
                    <p>
                      {prediction.model === "weekday-median" ? "同星期几里程中位数" : "最近 7 天里程中位数"}
                      {prediction.holdoutMaeKm != null && ` · 回测平均绝对误差 ${prediction.holdoutMaeKm} km`}
                      {prediction.nominalCoverage != null && ` · 区间目标覆盖 ${prediction.nominalCoverage * 100}%`}
                    </p>
                    {prediction.minCalibrationSamples != null && <small>每个预测跨度至少使用了 {prediction.minCalibrationSamples} 个留出样本。</small>}
                    <dl className="ai-forecast-days">
                      {prediction.next7DaysMileage.map(day => <div key={day.date}>
                        <dt>{day.date.slice(5)}</dt>
                        <dd><strong>{day.predictedMileage} km</strong></dd>
                        <dd>{day.lowerBound}–{day.upperBound} km</dd>
                      </div>)}
                    </dl>
                  </> : <>
                    <p>{prediction?.reason || "当前没有足够的完整日里程供模型回测。"}</p>
                    <small>当前有 {observedDays} 个可比完整日，至少需要 21 个，并要满足回测样本要求。可选上方「近30天」，再生成报告。</small>
                  </>}
                  <ReportChartCard chart={charts.mileage} />
                </section>
              )}

              {/* 环比上周期 & 故障前后冻结帧多轴微图 */}
              {(comparison || freezeMicro) && (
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
                            {healthScore ?? "—"} ({comparison.healthScoreDelta >= 0 ? "+" : ""}{comparison.healthScoreDelta})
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

                  {freezeMicro && (
                    <div className="ai-chart-card">
                      <div className="ai-micro-head">
                        <h4>
                          <Activity size={15} />
                          <span>冻结帧微图：{freezeMicro.plateNo} · {freezeMicro.faultLabel}</span>
                        </h4>
                        {onOpenRepair && freezeMicro.eventId && <button type="button" className="ai-drill-btn no-print"
                          onClick={() => onOpenRepair(freezeMicro.eventId!)}>查看证据与派单</button>}
                        {onAskAi && (
                          <button
                            type="button"
                            className="ai-drill-btn no-print"
                            onClick={() =>
                              onAskAi(freezeMicro.eventId
                                ? `读取报警事件 ID ${freezeMicro.eventId} 的冻结帧，给出有数据支持的核查措施`
                                : `查 ${freezeMicro.plateNo} 在 ${freezeMicro.faultTime} 前后的冻结帧，列出观察到的证据`)
                            }
                          >
                            <Bot size={12} /> 问 AI 冻结帧
                          </button>
                        )}
                      </div>
                      <svg className="ai-speed-svg ai-report-mini-plot" viewBox="0 0 480 150" role="img" aria-label="故障触发前后各十分钟车速与 SOC">
                        <line x1="40" y1="112" x2="440" y2="112" stroke={REPORT_CHART_COLOR.grid} strokeWidth="1" />
                        {(() => {
                          const graph = freezeGeometry(freezeMicro.points, freezeMicro.triggerTime);
                          const x = (fraction: number) => 40 + fraction * 400;
                          const y = (fraction: number) => 112 - fraction * 82;
                          return (
                            <>
                              {(["speed", "soc"] as const).map((series, i) => {
                                const color = i === 0 ? REPORT_CHART_COLOR.teal : REPORT_CHART_COLOR.violet;
                                return <g key={series}>{graph[series].map((run, j) => run.length === 1
                                  ? <circle key={j} cx={x(run[0].x)} cy={y(run[0].y)} r="2" fill={color} />
                                  : <polyline key={j} fill="none" stroke={color} strokeWidth="1.6" strokeDasharray={i ? "4 3" : undefined}
                                      points={run.map(point => `${x(point.x).toFixed(1)},${y(point.y).toFixed(1)}`).join(" ")} />)}</g>;
                              })}
                              <line x1={x(0.5)} y1="26" x2={x(0.5)} y2="114" stroke={REPORT_CHART_COLOR.coral} strokeWidth="1.8" strokeDasharray="3 3" />
                              <text x={x(0.5)} y="18" textAnchor="middle" fontSize="10" fill={REPORT_CHART_COLOR.coral}>触发时刻</text>
                              <text x="5" y="34" fontSize="10" fill={REPORT_CHART_COLOR.teal}>{graph.speedMax}</text>
                              <text x="462" y="34" fontSize="10" fill={REPORT_CHART_COLOR.violet}>100</text>
                              <text x="40" y="134" fontSize="10" fill={REPORT_CHART_COLOR.muted}>−10 min</text>
                              <text x="440" y="134" fontSize="10" textAnchor="end" fill={REPORT_CHART_COLOR.muted}>+10 min</text>
                            </>
                          );
                        })()}
                      </svg>
                      <div className="ai-series-legend">
                        <span><i style={{ background: REPORT_CHART_COLOR.teal }} />车速(km/h)</span>
                        <span><i style={{ background: REPORT_CHART_COLOR.violet }} />SOC(%)</span>
                        <span><i style={{ background: "#dc2626" }} />故障时间 ({freezeMicro.faultTime.slice(5, 19)})</span>
                        <span>{freezeMicro.points.length} 条实测记录 · 断线表示缺数据</span>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 子系统信号语义透视（故障码/枚举查定义，连续量/累计量看变化与增量） */}
              <SubsystemSignalPanel
                analysis={effectiveSubsystemAnalysis}
                windowDates={backend && (!initialReport || report.generatedAt !== initialReport.generatedAt) ? [report.from,report.to] : undefined}
                subsystem={subsystem}
                signalField={signalField}
                onSelectField={handleSelectSignalField}
                onOpenData={subsystemRoute && onNavigateWorkspace ? () => {
                  const vehicleId = report.vehicleId || (selectedIds.length === 1 ? selectedIds[0] : undefined);
                  onNavigateWorkspace({ path: subsystemRoute, vehicleId, plateNo: vehicles.find(v => v.id === vehicleId)?.name,
                    from: report.from, to: report.to });
                } : undefined}
              />

              {/* 诊断与处理建议 */}
              <section className="ai-expert-card">
                <header>
                  <div>
                    <Brain size={17} />
                    <h3>诊断与处理建议</h3>
                    <span className="ai-mode-pill">
                      {aiLoading
                        ? "正在结合 RAG 协议推理…"
                        : insights?.mode === "llm-rag"
                          ? `LLM (${insights.modelUsed || "云端"}) + RAG${insights.cached ? " · 缓存" : ""}`
                          : "数据规则与协议参考"}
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
                      <h4>趋势判断</h4>
                      <p>{insights.riskForecast}</p>
                    </div>

                    <div className="ai-expert-block">
                      <h4>处理顺序</h4>
                      {!insights.actionPlan.length && <p>当前没有待处置项。</p>}
                      <ul className="ai-action-plan">
                        {insights.actionPlan.map((item, idx) => (
                          <li key={idx}>
                            <span className={`ai-prio is-${item.priority.toLowerCase()}`}>{item.priority}</span>
                            <div className="ai-action-plan-main">
                              <strong>{item.target}：{item.action}</strong>
                              <small>核查目标：{item.expectedImpact}</small>
                              <div className="ai-inline-ops no-print">
                                {onAskAi && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAskAi(item.eventId
                                        ? `读取报警事件 ID ${item.eventId} 的冻结帧，给出有数据支持的核查措施`
                                        : `针对「${item.target}」的[${item.priority}]行动建议（${item.action}），请核查明细数据。`)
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
                                          ? "/base/maintenance/expireQuery"
                                          : /回放|超速|轨迹/.test(item.target + item.action)
                                            ? "/history/playline"
                                            : "/base/Irregular",
                                        vehicleId: selectedIds[0],
                                        plateNo: selectedIds.length === 1 ? vehicles.find(v => v.id === selectedIds[0])?.name : undefined,
                                        from: report.from,
                                        to: report.to,
                                      })
                                    }
                                  >
                                    <ArrowUpRight size={11} /> 新标签页打开处置页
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

              {charts && (
                <section className="ai-report-charts ai-report-plot-grid" aria-label="运营与报警图表">
                  <ReportChartCard chart={charts.speed} />
                  <ReportChartCard chart={charts.hourlySamples} />
                  <ReportChartCard chart={charts.hourlyAlarms} />
                  <ReportChartCard chart={charts.dailyAlarms} />
                  <ReportChartCard chart={charts.faults} />
                  <ReportChartCard chart={charts.speedBuckets} />
                  <ReportChartCard chart={charts.vehicleAlarms} />
                </section>
              )}

              <section>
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
