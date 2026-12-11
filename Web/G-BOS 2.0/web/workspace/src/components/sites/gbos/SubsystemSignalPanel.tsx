"use client";

import { useState } from "react";
import { REPORT_CHART_COLOR } from "./report-charts";
import { telemetryTime } from "./beijing-time";

import { AlertTriangle, ArrowUpRight, BookOpen, Cpu, TrendingUp } from "lucide-react";
import {
  SUBSYSTEM_OPTIONS,
  describeSignalMotion,
  getSemanticLabel,
  getSignalDefinition,
  type CumulativeSignalStat,
  type FaultSignalStat,
  type NumericSignalStat,
  type SignalTimelinePoint,
  type StateSignalStat,
  type SubsystemAnalysis,
} from "./subsystem-analyzer";

interface Props {
  analysis?: SubsystemAnalysis | null;
  subsystem: string;
  signalField: string;
  onSelectField: (field: string) => void;
  onOpenData?: () => void;
}

const SERIES_COLORS = [REPORT_CHART_COLOR.teal, REPORT_CHART_COLOR.violet, REPORT_CHART_COLOR.coral, "#f3cc78", "#7dbbfb", "#f49bc9"];
const BJ_TICK_FMT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatBjTick(ms: number): string {
  return Number.isFinite(ms) ? BJ_TICK_FMT.format(new Date(ms)).replace(/\//g, "-") : "";
}

function splitSegmentsByGap<T extends { ts: number }>(pts: T[], timeSpanMs: number): T[][] {
  if (pts.length <= 1) return pts.length ? [pts] : [];
  const deltas: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i].ts - pts[i - 1].ts;
    if (Number.isFinite(d) && d > 0) deltas.push(d);
  }
  deltas.sort((a, b) => a - b);
  const median = deltas.length ? deltas[Math.floor(deltas.length / 2)] : 0;
  // 跨过明显停驶/离线断档（如大于20分钟或大于4倍常规步长）时断开连线，避免把数小时空档拉成斜线
  const gapThreshold = timeSpanMs >= 2 * 3600_000
    ? Math.max(20 * 60_000, median * 4)
    : Math.max(5 * 60_000, median * 5);

  const segments: T[][] = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    const d = pts[i].ts - pts[i - 1].ts;
    if (Number.isFinite(d) && gapThreshold > 0 && d > gapThreshold) {
      segments.push([pts[i]]);
    } else {
      segments[segments.length - 1].push(pts[i]);
    }
  }
  return segments;
}

function MiniSignalSparkline({ series, fieldMin, fieldMax }: { series?: SignalTimelinePoint[]; fieldMin: number; fieldMax: number }) {
  if (!series || series.length < 2) {
    return <span style={{ fontSize: "11px", color: "#64748b" }}>单点</span>;
  }
  const byVeh = new Map<string, { ts: number; value: number }[]>();
  for (const pt of series) {
    const v = Number(pt.value);
    const ts = telemetryTime(pt.time);
    if (!Number.isFinite(v) || !Number.isFinite(ts)) continue;
    const vehicle = pt.vehicleId || pt.plateNo;
    const arr = byVeh.get(vehicle) || [];
    arr.push({ ts, value: v });
    byVeh.set(vehicle, arr);
  }
  const primary = [...byVeh.values()].sort((a, b) => b.length - a.length)[0] || [];
  if (primary.length < 2) {
    return <span style={{ fontSize: "11px", color: "#64748b" }}>单点</span>;
  }
  primary.sort((a, b) => a.ts - b.ts);
  const values = primary.map(p => p.value);
  const lo = Number.isFinite(fieldMin) ? Math.min(fieldMin, ...values) : Math.min(...values);
  const hi = Number.isFinite(fieldMax) ? Math.max(fieldMax, ...values) : Math.max(...values);
  const span = Math.max(0.01, hi - lo);
  const start = primary[0].ts, duration = primary.at(-1)!.ts - start;
  const segments = splitSegmentsByGap(primary, duration);
  return (
    <svg width="96" height="24" viewBox="0 0 96 24" aria-hidden="true" style={{ display: "block" }}>
      {segments.map((run, index) => {
        const coords = run.map(p => [duration ? 2 + (p.ts - start) / duration * 92 : 48, 20 - (p.value - lo) / span * 16]);
        return coords.length === 1
          ? <circle key={index} cx={coords[0][0]} cy={coords[0][1]} r="1.3" fill={REPORT_CHART_COLOR.teal} />
          : <polyline key={index} fill="none" stroke={REPORT_CHART_COLOR.teal} strokeWidth="1.6"
              points={coords.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ")} />;
      })}
    </svg>
  );
}

function formatValueMapHint(valueMap?: Record<string, string>, maxItems = 4): string {
  if (!valueMap) return "";
  const entries = Object.entries(valueMap);
  if (!entries.length) return "";
  const shown = entries.slice(0, maxItems).map(([k, v]) => `${k}=${v}`);
  return entries.length > maxItems ? `${shown.join("；")} 等${entries.length}项` : shown.join("；");
}

function faultLevelClass(level?: string): string {
  if (!level || level === "正常") return "is-normal";
  if (level.includes("3")) return "is-l3";
  if (level.includes("2")) return "is-l2";
  return "is-l1";
}

/** 子系统语义分类透视面板：故障码/枚举只看协议与n8n词典定义，连续量/累计量看变化曲线与增量。 */
export function SubsystemSignalPanel({ analysis, subsystem, signalField, onSelectField, onOpenData }: Props) {
  const scopeKey = `${analysis?.system || ""}:${analysis?.focusedSignal?.field || ""}`;
  const [vehicleSelection, setVehicleSelection] = useState<{ scopeKey: string; vehicleIds: string[] | null }>({
    scopeKey: "",
    vehicleIds: null,
  });

  if (!subsystem) return null;
  const sysLabel = SUBSYSTEM_OPTIONS.find(s => s.path === subsystem)?.label || subsystem;

  if (!analysis || analysis.sampleCount === 0) {
    return (
      <section className="ai-subsystem-card">
        <header>
          <div>
            <Cpu size={16} />
            <h3>{sysLabel} · 子系统信号语义透视</h3>
          </div>
          {onOpenData && <button className="ai-drill-btn no-print" type="button" onClick={onOpenData}><ArrowUpRight size={14} /> 打开数据表</button>}
        </header>
        <p className="ai-chart-empty">
          所选车辆在当前时间范围内暂无「{sysLabel}」CAN 解析采样记录。
          {analysis?.targetVehicleCount !== undefined && <> 已覆盖 0/{analysis.targetVehicleCount} 辆。</>}
        </p>
      </section>
    );
  }

  const faultSignals = analysis.faultCodeSignals || [];
  const cumulativeSignals = analysis.cumulativeSignals || [];
  const numericSignals = analysis.numericSignals || [];
  const stateSignals = analysis.stateSignals || [];

  const focused = analysis.focusedSignal;
  const points = focused?.points || [];
  const focusedDef = focused?.definition || (focused?.field ? getSignalDefinition(focused.field) : undefined);
  const focusedType = focused?.semanticType || focusedDef?.semanticType || "continuous_trend";

  // 连续量与累计量按车辆分组绘制多车同框曲线；故障码与定义枚举绝不绘制数值变化曲线
  const isChartKind = focused?.kind === "numeric" || focused?.kind === "cumulative";
  const byVehicle = new Map<string, { plateNo: string; pts: { time: string; ts: number; val: number }[] }>();
  if (isChartKind) {
    for (const pt of points) {
      const val = Number(pt.value);
      const ts = telemetryTime(pt.time);
      if (!Number.isFinite(val) || !Number.isFinite(ts)) continue;
      const cur = byVehicle.get(pt.vehicleId) || { plateNo: pt.plateNo || pt.vehicleId, pts: [] };
      cur.pts.push({ time: pt.time, ts, val });
      byVehicle.set(pt.vehicleId, cur);
    }
  }
  for (const series of byVehicle.values()) series.pts.sort((a, b) => a.ts - b.ts);
  const vehicleSeries = [...byVehicle.entries()]
    .sort((a, b) => (b[1].pts.length > 1 ? 1 : 0) - (a[1].pts.length > 1 ? 1 : 0) || b[1].pts.length - a[1].pts.length)
    .slice(0, 6);
  const selectedIds = vehicleSelection.scopeKey === scopeKey && vehicleSelection.vehicleIds !== null
    ? vehicleSelection.vehicleIds.filter(id => byVehicle.has(id))
    : vehicleSeries.length > 1
      ? [vehicleSeries[0][0]]
      : vehicleSeries.map(([vid]) => vid);
  const displayedSeries = selectedIds.length
    ? vehicleSeries.filter(([vid]) => selectedIds.includes(vid))
    : vehicleSeries.slice(0, 1);
  const allPts = displayedSeries.flatMap(([, s]) => s.pts);
  const allVals = allPts.map(p => p.val);
  const minVal = allVals.length ? Math.min(...allVals) : 0;
  const maxVal = allVals.length ? Math.max(...allVals) : 1;
  const span = Math.max(0.01, maxVal - minVal);
  const validTs = allPts.map(p => p.ts).filter(Number.isFinite);
  const minTimeMs = validTs.length ? Math.min(...validTs) : Number.NaN;
  const maxTimeMs = validTs.length ? Math.max(...validTs) : Number.NaN;
  const timeSpan = Number.isFinite(minTimeMs) && Number.isFinite(maxTimeMs) ? Math.max(0, maxTimeMs - minTimeMs) : 0;
  const displayStats = displayedSeries.length === 1 && displayedSeries[0][1].pts.length > 0
    ? (() => {
        const pts = displayedSeries[0][1].pts;
        const first = pts[0].val;
        const last = pts[pts.length - 1].val;
        const avg = pts.reduce((acc, p) => acc + p.val, 0) / pts.length;
        return {
          first: Number(first.toFixed(2)),
          last: Number(last.toFixed(2)),
          delta: Number((last - first).toFixed(2)),
          min: Number(minVal.toFixed(2)),
          max: Number(maxVal.toFixed(2)),
          avg: Number(avg.toFixed(2)),
          motion: describeSignalMotion(pts.map(p => ({ ts: p.ts, value: p.val }))),
        };
      })()
    : null;

  const focusedFaultStat =
    focused?.kind === "fault_code" ? (focused.stats as FaultSignalStat | undefined) : undefined;
  const focusedNumStat =
    focused?.kind === "numeric" ? (focused.stats as NumericSignalStat | undefined) : undefined;
  const focusedCumStat =
    focused?.kind === "cumulative" ? (focused.stats as CumulativeSignalStat | undefined) : undefined;
  const focusedStateStat =
    focused?.kind === "state" ? (focused.stats as StateSignalStat | undefined) : undefined;

  return (
    <>
    <section className="ai-subsystem-card" aria-label={sysLabel + " · 子系统信号语义分类透视"}>
      <header>
        <div>
          <Cpu size={16} />
          <h3>{sysLabel} · 子系统信号语义分类透视</h3>
          <span className="ai-mode-pill">
            采样 {analysis.sampleCount} 条
            {analysis.targetVehicleCount !== undefined && (
              <> · 覆盖 {analysis.sampledVehicleCount ?? 0}/{analysis.targetVehicleCount} 辆</>
            )}
            {" · "}变化量 {numericSignals.length} · 累计 {cumulativeSignals.length} · 故障码{" "}
            {faultSignals.length} · 定义/状态 {stateSignals.length}
            {(analysis.filteredTransientCount ?? 0) > 0 && (
              <> · 已清洗 {analysis.filteredTransientCount} 点瞬态/超限</>
            )}
          </span>
        </div>
        {focused?.field && (
          <small>
            当前焦点：<strong>{focused.field}</strong>
          </small>
        )}
        {onOpenData && <button className="ai-drill-btn no-print" type="button" onClick={onOpenData}><ArrowUpRight size={14} /> 打开数据表</button>}
      </header>

      {faultSignals.length > 0 && (
        <div className="ai-chart-card">
          <h4>
            <AlertTriangle size={15} />
            <span>故障码与原厂定义解析（按 n8n 故障词典查解释 · 不做变化曲线）</span>
          </h4>
          <div className="ai-fault-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>故障码字段</th>
                  <th>命中状态</th>
                  <th>标准码 / 原值</th>
                  <th>等级</th>
                  <th>n8n 故障字典释义</th>
                </tr>
              </thead>
              <tbody>
                {faultSignals.map(sig => {
                  const primary = sig.occurrences[0];
                  return (
                    <tr
                      key={sig.field}
                      className={signalField === sig.field || focused?.field === sig.field ? "is-focused-row" : ""}
                      onClick={() => onSelectField(sig.field)}
                      style={{ cursor: "pointer" }}
                    >
                      <td>
                        <strong>{sig.field}</strong>
                      </td>
                      <td>
                        {sig.faultSamples > 0 ? (
                          <span className="ai-fault-count-warn">异常 {sig.faultSamples}/{sig.totalSamples}</span>
                        ) : (
                          <span className="ai-fault-count-ok">正常 ({sig.totalSamples})</span>
                        )}
                      </td>
                      <td>
                        <code>{primary?.normalizedCode || "00000"}</code>
                        {primary && primary.rawValue !== primary.normalizedCode && (
                          <small className="ai-muted-sub"> ({primary.rawValue})</small>
                        )}
                      </td>
                      <td>
                        <span className={`ai-fault-level ${faultLevelClass(primary?.level)}`}>
                          {primary?.level || "正常"}
                        </span>
                      </td>
                      <td>
                        {primary?.description || sig.description || "无故障"}
                        {sig.occurrences.length > 1 && (
                          <small className="ai-muted-sub">（另有 {sig.occurrences.length - 1} 项码值，点击行展开详情）</small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="ai-report-charts">
        {cumulativeSignals.length > 0 && (
          <div className="ai-chart-card">
              <h4 style={{ marginTop: 6 }}>累计计数器（看起止累计净增量）</h4>
              <div className="ai-fault-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>累计信号</th>
                      <th>起始 → 结束</th>
                      <th>净增量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cumulativeSignals.map(sig => (
                      <tr
                        key={sig.field}
                        className={signalField === sig.field || focused?.field === sig.field ? "is-focused-row" : ""}
                        onClick={() => onSelectField(sig.field)}
                        style={{ cursor: "pointer" }}
                      >
                        <td>
                          <strong>{sig.field}</strong>
                          {sig.unit && <small className="ai-muted-sub"> ({sig.unit})</small>}
                        </td>
                        <td>
                          {sig.first} → {sig.last}
                        </td>
                        <td style={{ color: "#176a56", fontWeight: 600 }}>
                          {sig.increment >= 0 ? "+" : ""}
                          {sig.increment}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </div>
        )}

        <div className="ai-chart-card">
          <h4>
            <BookOpen size={15} />
            <span>状态 / 枚举 / 配置定义信号（只看协议定义 · 不画变化曲线）</span>
          </h4>
          {stateSignals.length ? (
            <div className="ai-fault-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>信号名称与协议释义</th>
                    <th>跳变</th>
                    <th>采样分布（协议解码）</th>
                  </tr>
                </thead>
                <tbody>
                  {stateSignals.map(sig => {
                    const hint = formatValueMapHint(sig.valueMap, 3) || sig.description;
                    return (
                      <tr
                        key={sig.field}
                        className={signalField === sig.field || focused?.field === sig.field ? "is-focused-row" : ""}
                        onClick={() => onSelectField(sig.field)}
                        style={{ cursor: "pointer" }}
                      >
                        <td>
                          <strong>{sig.field}</strong>
                          {hint && <div className="ai-state-def-hint">{hint}</div>}
                        </td>
                        <td>{sig.transitions === undefined ? "—" : `${sig.transitions} 次`}</td>
                        <td>
                          {sig.topValues
                            .map(t => `${t.decodedLabel || t.value}(${t.count})`)
                            .join(" · ")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ai-chart-empty">暂无状态或枚举定义信号</p>
          )}
        </div>
      </div>
    </section>

    <section className="ai-subsystem-card" aria-label={sysLabel + " · 信号窗口与排行"}>
      {/* 焦点信号透视区：按信号语义切换渲染形态 */}
      {focused?.field && (
        <div className="ai-focused-signal-box">
          <div className="ai-focused-head">
            <div className="ai-focused-title-row">
              <span className={`ai-semantic-badge is-${focusedType}`}>{getSemanticLabel(focusedType)}</span>
              <strong>{focused.field}</strong>
              {focusedDef?.unit && <em className="ai-protocol-hint">单位: {focusedDef.unit}</em>}
              {focusedDef?.range && <em className="ai-protocol-hint">协议范围: {focusedDef.range}</em>}
              {focusedDef?.canId && <em className="ai-protocol-hint">CAN ID: {focusedDef.canId}</em>}
            </div>

            {focusedNumStat && displayStats && (
              <span>
                {displayedSeries[0][1].plateNo} · 起始 {displayStats.first} → 结束 {displayStats.last}
                （首尾差 {displayStats.delta >= 0 ? "+" : ""}{displayStats.delta} · 区间 {displayStats.min}~{displayStats.max} · 均值 {displayStats.avg}）
                · {displayStats.motion.trend}
                {displayStats.motion.variation != null && ` · 累计波动 ${displayStats.motion.variation}`}
                {displayStats.motion.ratePerMinute != null && ` · 最大变化率 ${displayStats.motion.ratePerMinute} ${focusedDef?.unit || ""}/分钟`}
                {displayStats.motion.largestStep && ` · 最大相邻变化 ${displayStats.motion.largestStep.delta} 于 ${formatBjTick(displayStats.motion.largestStep.at)}`}
              </span>
            )}
            {focusedNumStat && displayedSeries.length > 1 && <span>多车对照 · 起止、波动和变化率可切换单车查看</span>}
            {focusedCumStat && "increment" in focusedCumStat && (
              <span>
                起始 {focusedCumStat.first} → 结束 {focusedCumStat.last}（净累计增量 {focusedCumStat.increment >= 0 ? "+" : ""}
                {focusedCumStat.increment} {focusedCumStat.unit || ""}）
              </span>
            )}
            {focusedFaultStat && "occurrences" in focusedFaultStat && (
              <span>
                共 {focusedFaultStat.totalSamples} 次采集 · 触发故障 {focusedFaultStat.faultSamples} 次 · 涉及{" "}
                {focusedFaultStat.distinctFaultCodes} 种非零故障码
              </span>
            )}
            {focusedStateStat && (
              <span>
                共 {focusedStateStat.count} 个样本 · 采样中观察到的切换 {focusedStateStat.transitions === undefined ? "暂无统计" : `${focusedStateStat.transitions} 次`} ·{" "}
                {focusedStateStat.distinctCount} 种状态
              </span>
            )}
          </div>

          {focusedDef?.description && <p className="ai-protocol-desc">协议说明：{focusedDef.description}</p>}
          {focusedDef?.valueMap && (
            <p className="ai-protocol-desc">协议等值定义：{formatValueMapHint(focusedDef.valueMap, 8)}</p>
          )}

          {/* 1) 故障码定义解读视图（绝不绘制折线图） */}
          {focused.kind === "fault_code" && focusedFaultStat && (
            <>
              <div className="ai-fault-def-list">
                {focusedFaultStat.occurrences.map((occ, idx) => (
                  <article key={`${occ.normalizedCode}-${idx}`} className={occ.isNormal ? "is-normal" : "is-fault"}>
                    <span className={`ai-fault-level ${faultLevelClass(occ.level)}`}>
                      {occ.level || (occ.isNormal ? "正常" : "未知等级")}
                    </span>
                    <code>{occ.normalizedCode}</code>
                    {occ.rawValue !== occ.normalizedCode && <small>原始值: {occ.rawValue}</small>}
                    <p>{occ.description}</p>
                    <em>
                      {occ.count} 次{occ.vehicles.length ? ` · ${occ.vehicles.slice(0, 3).join("、")}` : ""}
                    </em>
                  </article>
                ))}
              </div>
              {points.some(p => p.isFault) && (
                <div className="ai-state-timeline">
                  {points
                    .filter(p => p.isFault)
                    .slice(-14)
                    .map((pt, i) => (
                      <span key={i} title={`${pt.plateNo} · ${pt.time}`}>
                        <b>{pt.plateNo}</b> {pt.time.slice(5, 19).replace("T", " ")} →{" "}
                        <em>{pt.decodedValue || String(pt.value)}</em>
                      </span>
                    ))}
                </div>
              )}
            </>
          )}

          {/* 2) 连续变化物理量 / 累计增量趋势折线图（默认聚焦单车，可点选多车对比，断档自动断线） */}
          {isChartKind && vehicleSeries.length > 0 && (
            <>
              <div className="ai-series-legend">
                {vehicleSeries.map(([vid, s], idx) => {
                  const active = selectedIds.includes(vid);
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() =>
                        setVehicleSelection(prev => {
                          const base = prev.scopeKey === scopeKey && prev.vehicleIds !== null
                            ? prev.vehicleIds.filter(id => byVehicle.has(id))
                            : selectedIds;
                          if (base.length === 1 && base[0] === vid) return prev;
                          const next = base.includes(vid) ? base.filter(id => id !== vid) : [vid];
                          return { scopeKey, vehicleIds: next.length ? next : [vid] };
                        })
                      }
                      title="点击切换到该车辆曲线"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        border: active ? "1px solid rgba(20, 184, 166, 0.45)" : "1px solid transparent",
                        borderRadius: "999px",
                        background: active ? "rgba(20, 184, 166, 0.08)" : "transparent",
                        padding: "2px 8px",
                        cursor: "pointer",
                        opacity: active ? 1 : 0.55,
                        fontWeight: active ? 600 : 400,
                        color: "inherit",
                        fontSize: "inherit",
                      }}
                    >
                    <i style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }} />
                    {s.plateNo} ({s.pts.length}点)
                    </button>
                  );
                })}
                {vehicleSeries.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setVehicleSelection({
                        scopeKey,
                        vehicleIds: selectedIds.length === vehicleSeries.length
                          ? [vehicleSeries[0][0]]
                          : vehicleSeries.map(([vid]) => vid),
                      })
                    }
                    style={{
                      border: "none",
                      background: "transparent",
                      color: REPORT_CHART_COLOR.teal,
                      cursor: "pointer",
                      fontSize: "12px",
                    }}
                  >
                    {selectedIds.length === vehicleSeries.length ? "仅看主车" : "全部叠加对比"}
                  </button>
                )}
              </div>
              <svg className="ai-speed-svg is-tall ai-report-mini-plot" viewBox="0 0 680 190">
                <line x1="44" y1="24" x2="660" y2="24" stroke={REPORT_CHART_COLOR.grid} strokeWidth="0.6" strokeDasharray="3 3" />
                <line x1="44" y1="84" x2="660" y2="84" stroke={REPORT_CHART_COLOR.grid} strokeWidth="0.6" strokeDasharray="3 3" />
                <line x1="44" y1="145" x2="660" y2="145" stroke={REPORT_CHART_COLOR.grid} strokeWidth="1" />
                <text x="4" y="27" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                  {maxVal.toFixed(1)}
                </text>
                <text x="4" y="87" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                  {((maxVal + minVal) / 2).toFixed(1)}
                </text>
                <text x="4" y="146" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                  {minVal.toFixed(1)}
                </text>
                {Number.isFinite(minTimeMs) && (
                  <>
                    <text x="44" y="174" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                      {formatBjTick(minTimeMs)}
                    </text>
                    {timeSpan > 0 && (
                      <>
                        <text x="350" y="174" textAnchor="middle" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                          {formatBjTick(minTimeMs + timeSpan / 2)}
                        </text>
                        <text x="658" y="174" textAnchor="end" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                          {formatBjTick(maxTimeMs)}
                        </text>
                      </>
                    )}
                  </>
                )}
                {displayedSeries.map(([vid, s]) => {
                  const colorIdx = Math.max(0, vehicleSeries.findIndex(([id]) => id === vid));
                  const color = SERIES_COLORS[colorIdx % SERIES_COLORS.length];
                  const segments = splitSegmentsByGap(s.pts, timeSpan);
                  const toCoord = (p: (typeof s.pts)[number]) => {
                    const x = timeSpan > 0 ? 44 + ((p.ts - minTimeMs) / timeSpan) * 612 : 350;
                    const y = 140 - ((p.val - minVal) / span) * 114;
                    return { x, y, p };
                  };
                  return (
                    <g key={vid}>
                      {segments.map((seg, segIdx) => {
                        const segCoords = seg.map(toCoord);
                        const poly = segCoords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
                        const area = segCoords.length > 1 && displayedSeries.length === 1
                          ? `${segCoords[0].x.toFixed(1)},145 ${poly} ${segCoords[segCoords.length - 1].x.toFixed(1)},145`
                          : "";
                        return (
                          <g key={segIdx}>
                            {area && <polygon points={area} fill={color} opacity="0.14" />}
                            {segCoords.length > 1 && (
                              <polyline
                                fill="none"
                                stroke={color}
                                strokeWidth={displayedSeries.length === 1 ? "2.2" : "1.8"}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                points={poly}
                              />
                            )}
                            {segCoords.length === 1 && (
                              <circle cx={segCoords[0].x} cy={segCoords[0].y} r="3" fill={color}>
                                <title>{`${s.plateNo} · ${segCoords[0].p.time}: ${segCoords[0].p.val}${focusedDef?.unit ? ` ${focusedDef.unit}` : ""}`}</title>
                          </circle>
                            )}
                            {segCoords.length > 1 && segCoords.map((c, k) => {
                              const stride = segCoords.length <= 24 ? 1 : Math.ceil(segCoords.length / 18);
                              if (k !== 0 && k !== segCoords.length - 1 && k % stride !== 0) return null;
                              return (
                                <circle key={k} cx={c.x} cy={c.y} r="2.2" fill={color} opacity="0.85">
                                  <title>{`${s.plateNo} · ${c.p.time}: ${c.p.val}${focusedDef?.unit ? ` ${focusedDef.unit}` : ""}`}</title>
                                </circle>
                              );
                            })}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            </>
          )}

          {/* 3) 状态 / 枚举定义时间轴（带协议中文解码） */}
          {focused.kind === "state" && (
            <div className="ai-state-timeline">
              {points.slice(-18).map((pt, i) => (
                <span key={i} title={`${pt.plateNo} · ${pt.time}`}>
                  <b>{pt.plateNo}</b> {pt.time.slice(5, 19).replace("T", " ")} →{" "}
                  <em>{pt.decodedValue || String(pt.value)}</em>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="ai-chart-card">
        <h4>
          <TrendingUp size={15} />
          <span>连续变化物理量排行（可看变化曲线 · 点击切换上方视图）</span>
        </h4>
        {numericSignals.length ? (
          <div className="ai-fault-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>信号名称</th>
                  <th>变化曲线</th>
                  <th>样本最多车辆 · 起 → 止</th>
                  <th>首尾差 / 累计波动</th>
                  <th>实际区间 / 协议范围</th>
                </tr>
              </thead>
              <tbody>
                {numericSignals.map(sig => (
                  <tr
                    key={sig.field}
                    className={signalField === sig.field || focused?.field === sig.field ? "is-focused-row" : ""}
                    onClick={() => onSelectField(sig.field)}
                    style={{ cursor: "pointer" }}
                  >
                    <td>
                      <strong>{sig.field}</strong>
                      {sig.unit && <small className="ai-muted-sub"> ({sig.unit})</small>}
                    </td>
                    <td>
                      <MiniSignalSparkline series={sig.series} fieldMin={sig.min} fieldMax={sig.max} />
                    </td>
                    <td>
                      {sig.representativeVehicle ? <>
                        <small className="ai-muted-sub">{sig.representativeVehicle} · </small>{sig.first} → {sig.last}
                      </> : "—"}
                    </td>
                    <td style={{ color: sig.delta >= 0 ? "#176a56" : "#b45309", fontWeight: 600 }}>
                      {sig.representativeVehicle ? `${sig.delta >= 0 ? "+" : ""}${sig.delta} / ${sig.motion?.variation ?? "—"}` : "—"}
                    </td>
                    <td>
                      {sig.min} ~ {sig.max}
                      {sig.protocolRange && <small className="ai-muted-sub"> [协议 {sig.protocolRange}]</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ai-chart-empty">当前子系统暂无连续变化型物理量采样</p>
        )}
      </div>
    </section>
    </>
  );
}
