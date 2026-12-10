"use client";

import { REPORT_CHART_COLOR } from "./report-charts";

import { AlertTriangle, ArrowUpRight, BookOpen, Cpu, TrendingUp } from "lucide-react";
import {
  SUBSYSTEM_OPTIONS,
  getSemanticLabel,
  getSignalDefinition,
  type CumulativeSignalStat,
  type FaultSignalStat,
  type NumericSignalStat,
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
  const byVehicle = new Map<string, { plateNo: string; pts: { time: string; val: number }[] }>();
  if (isChartKind) {
    for (const pt of points) {
      const val = Number(pt.value);
      if (!Number.isFinite(val)) continue;
      const cur = byVehicle.get(pt.vehicleId) || { plateNo: pt.plateNo || pt.vehicleId, pts: [] };
      cur.pts.push({ time: pt.time, val });
      byVehicle.set(pt.vehicleId, cur);
    }
  }
  const vehicleSeries = [...byVehicle.entries()].slice(0, 6);
  const allVals = vehicleSeries.flatMap(([, s]) => s.pts.map(p => p.val));
  const minVal = allVals.length ? Math.min(...allVals) : 0;
  const maxVal = allVals.length ? Math.max(...allVals) : 1;
  const span = Math.max(0.01, maxVal - minVal);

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

            {focusedNumStat && "delta" in focusedNumStat && (
              <span>
                起始 {focusedNumStat.first} → 结束 {focusedNumStat.last}（Δ {focusedNumStat.delta >= 0 ? "+" : ""}
                {focusedNumStat.delta} · 区间 {focusedNumStat.min}~{focusedNumStat.max} · 均值 {focusedNumStat.avg}）
              </span>
            )}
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

          {/* 2) 连续变化物理量 / 累计增量多车趋势折线图 */}
          {isChartKind && vehicleSeries.length > 0 && (
            <>
              <div className="ai-series-legend">
                {vehicleSeries.map(([vid, s], idx) => (
                  <span key={vid}>
                    <i style={{ background: SERIES_COLORS[idx % SERIES_COLORS.length] }} />
                    {s.plateNo} ({s.pts.length}点)
                  </span>
                ))}
              </div>
              <svg className="ai-speed-svg is-tall ai-report-mini-plot" viewBox="0 0 680 170" preserveAspectRatio="none">
                <line x1="38" y1="145" x2="660" y2="145" stroke={REPORT_CHART_COLOR.grid} strokeWidth="1" />
                <text x="4" y="24" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                  {maxVal.toFixed(1)}
                </text>
                <text x="4" y="146" fontSize="10" fill={REPORT_CHART_COLOR.muted}>
                  {minVal.toFixed(1)}
                </text>
                {vehicleSeries.map(([vid, s], idx) => {
                  const color = SERIES_COLORS[idx % SERIES_COLORS.length];
                  const denom = Math.max(1, s.pts.length - 1);
                  const poly = s.pts
                    .map((p, i) => {
                      const x = s.pts.length === 1 ? 340 : 42 + (i / denom) * 614;
                      const y = 140 - ((p.val - minVal) / span) * 116;
                      return `${x},${y}`;
                    })
                    .join(" ");
                  return (
                    <g key={vid}>
                      {s.pts.length > 1 && <polyline fill="none" stroke={color} strokeWidth="2.2" points={poly} />}
                      {s.pts.map((p, i) => {
                        const x = s.pts.length === 1 ? 340 : 42 + (i / denom) * 614;
                        const y = 140 - ((p.val - minVal) / span) * 116;
                        return (
                          <circle key={i} cx={x} cy={y} r="2.6" fill={color}>
                            <title>{`${s.plateNo} · ${p.time}: ${p.val}${focusedDef?.unit ? ` ${focusedDef.unit}` : ""}`}</title>
                          </circle>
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
                  <th>起 → 止</th>
                  <th>净变化</th>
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
                      {sig.first} → {sig.last}
                    </td>
                    <td style={{ color: sig.delta >= 0 ? "#176a56" : "#b45309", fontWeight: 600 }}>
                      {sig.delta >= 0 ? "+" : ""}
                      {sig.delta}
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
