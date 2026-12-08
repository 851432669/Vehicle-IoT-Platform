"use client";

import { Bot, Clock, Flame, Layers, ShieldAlert, TrendingUp, Zap } from "lucide-react";
import { ReportChartCard } from "./ReportChartCard";
import type { ReportChart } from "./report-charts";

export type ReportTemplateKind = "comprehensive" | "fault_vcu" | "fleet_ops" | "regen_trip" | "vcu_data_quality";

export interface RegenReportPayload {
  status: "available" | "unavailable";
  reason?: string;
  selectedDates?: string[];
  speedTimeDays?: { date: string; drivingSeconds: number[]; regenSeconds: number[] }[];
  availableVehicles?: { vehicleId: string; plateNo: string; samples: number }[];
  summary?: {
    vehicleId: string;
    plateNo: string;
    vehicleModel: string;
    streamedRows: number;
    dayCount: number;
    mileageKm: number;
    drivingRawMin: number;
    stopStarts: number;
    avgSpeedKmh: number;
    maxSpeedKmh: number;
    netEnergyKwh: number;
    regenKwh: number;
    dischargeKwh: number;
    drivingDischargeKwh: number;
    parkedDischargeKwh: number;
    chargeKwh: number;
    regenMin: number;
    avgRegenPowerKw: number;
    peakRegenPowerKw: number;
    peakRegenCurrentA: number;
    peakRegenAt: string;
    peakRegenSpeedKmh: number;
    regenContributionPct: number;
    ecWithRegen: number;
    ecWithoutRegen: number;
    ecReductionKwh: number;
    equivalentRangeKm: number;
    savedCostYuan: number | null;
    electricityPrice: number | null;
    ratedBatteryKwh: number | null;
    estimatedCapacityKwh: number | null;
    capacityRangeText: string;
    strictNetEnergyKwh: number;
    strictRegenKwh: number;
    strictChargeKwh: number;
    tripTotalCount: number;
    validTripCount: number;
    microTripCount: number;
    totalRegenSamples: number;
  };
  dailyTable?: {
    date: string;
    mileageKm: number;
    drivingRawMin: number;
    platformDrivingMin: number | null;
    stopStarts: number;
    avgSpeedKmh: number;
    maxSpeedKmh: number;
    netEnergyKwh: number;
    regenKwh: number;
    dischargeKwh: number;
    drivingDischargeKwh: number;
    parkedDischargeKwh: number;
    chargeKwh: number;
    startSoc: number | null;
    endSoc: number | null;
    regenMin: number;
    avgRegenPowerKw: number;
    peakRegenPowerKw: number;
    peakRegenCurrentA: number;
    regenContributionPct: number;
    ecWithRegen: number;
    ecWithoutRegen: number;
    ecReductionKwh: number;
    equivalentRangeKm: number;
    savedCostYuan: number | null;
    strictRegenKwh: number;
    strictNetEnergyKwh: number;
    strictChargeKwh: number;
    speedBucketKwh?: number[];
    pedalKwh?: number[];
    hours?: { hour: number; hasData: boolean; regenKwh: number; netEnergyKwh: number }[];
  }[];
  timeComposition?: {
    date: string;
    drivingMin: number;
    chargingMin: number;
    parkedActiveMin: number;
    onlyMainPowerOffMin: number;
    otherMin: number;
  }[];
  speedBuckets?: { label: string; regenKwh: number; sharePct: number; avgPowerKw: number }[];
  pedalModes?: { label: string; regenKwh: number; sharePct: number; avgPowerKw: number }[];
  scatterCurve?: { speedMid: number; avgPowerKw: number; count: number }[];
  scatterDots?: { speed: number; powerKw: number; mode: string }[];
  trips?: {
    label: string;
    date: string;
    window: string;
    mileageKm: number;
    durationMin: number;
    avgSpeedKmh: number;
    regenKwh: number;
    netEnergyKwh: number;
    contributionPct: number;
    equivalentRangeKm: number;
    regime: string;
  }[];
  chargeWindows?: {
    date: string;
    startTime: string;
    endTime: string;
    durationMin: number;
    chargeKwh: number;
    startSoc: number;
    endSoc: number;
    deltaSoc: number;
    estimatedCapacityKwh: number;
    avgVoltageV: number;
    peakPowerKw: number;
  }[];
  reconciliation?: {
    date: string;
    detailMileageKm: number;
    platformMileageKm: number | null;
    startSoc: number | null;
    endSoc: number | null;
    detailNetEnergyKwh: number;
    platformEnergyKwh: number | null;
    energyDeltaKwh: number | null;
    detailChargeKwh: number;
    platformChargeKwh: number | null;
    detailChargeMin: number;
    platformChargeMin: number | null;
    detailDrivingMin: number;
    platformDrivingMin: number | null;
  }[];
  qualityStats?: {
    date: string;
    totalRows: number;
    validRawRows: number;
    filledValidRows: number;
    offEquipmentRows: number;
    startupTransientsV: number;
    startupTransientsI: number;
    longEmptySegments: number;
    shortDropSegments: number;
    missingVoltInMotionRows: number;
    speedFilledDrivingRows: number;
  }[];
  overviewDays?: {
    date: string;
    mileageKm: number;
    regenKwh: number;
    contributionPct: number;
    startSoc: number | null;
    endSoc: number | null;
    points: { time: string; speed: number; soc: number | null; charging: boolean; offEquipment: boolean }[];
  }[];
}

export interface FaultReportPayload {
  filters: { minLevel: number; exactLevel?: number; minDurationSeconds: number };
  from: string;
  to: string;
  summary: {
    totalCount: number;
    rawCount: number;
    vehicleCount: number;
    totalVehiclesInScope: number;
    multiFaultVehicleCount: number;
    totalDurationSeconds: number;
    avgDurationSeconds: number;
    maxDurationSeconds: number;
    distinctCodeCount: number;
    uncataloguedCodeCount: number;
    uncataloguedOccurrences: number;
    topDurationCode: string;
    topDurationSharePct: number;
  };
  durationBuckets: {
    key: string;
    label: string;
    count: number;
    sharePct: number;
    maxDurationSeconds: number;
    topFaultsSummary: string;
  }[];
  faultList: {
    level: number;
    faultCode: string;
    rawCode: string;
    displayCode: string;
    name: string;
    mechanism: string;
    catalogued: boolean;
    count: number;
    vehicleCount: number;
    avgDurationSeconds: number;
    maxDurationSeconds: number;
    totalDurationSeconds: number;
    durationSharePct: number;
  }[];
  uncataloguedCodes: {
    rawCode: string;
    canonicalCode: string;
    occurrences: number;
    vehicleCount: number;
    maxDurationSeconds: number;
    sampleVehicles: string[];
  }[];
  vehicleProfiles: {
    vehicleId: string;
    plateNo: string;
    energyType: string;
    count: number;
    teamSharePct: number;
    maxDurationSeconds: number;
    distinctCodes: number;
    topSummary: string;
    otherKindsCount: number;
    firstAt: string;
    lastAt: string;
  }[];
  hourlyDistribution: { hour: number; label: string; count: number }[];
  peakHours: { hour: number; label: string; count: number }[];
  dailyTrend: {
    date: string;
    count: number;
    vehicleCount: number;
    maxDurationSeconds: number;
    mainFaults: string;
  }[];
  clusters: {
    vehicleId: string;
    plateNo: string;
    startAt: string;
    endAt: string;
    count: number;
    distinctCodes: number;
    maxDurationSeconds: number;
    primaryCode: string;
    primaryName: string;
    isMultiSystemCascade: boolean;
    codesSummary: string;
  }[];
  notablePhenomena: { index: string; title: string; detail: string }[];
  details: {
    _id: string;
    vehicleId: string;
    startAt: string;
    startAtFull: string;
    plateNo: string;
    level: number;
    faultCode: string;
    rawCode: string;
    name: string;
    mechanism: string;
    durationSeconds: number;
  }[];
  detailsTotal: number;
}

export interface FleetOpsPayload {
  from: string;
  to: string;
  organizations: string[];
  roster: {
    no: number;
    vehicleId: string;
    plateNo: string;
    vehicleModel: string;
    manufactureDate: string;
    energyType: string;
    deptName: string;
    serviceManager: string;
    servicePhone: string;
  }[];
  kpis: {
    vehicleCount: number;
    activeVehicleDays: number;
    energyVehicleDays?: number;
    totalCalendarDays: number;
    onlineRatePct: number;
    totalMileageKm: number;
    totalEnergyKwh: number;
    totalChargeKwh: number;
    chargeCount: number;
    avgRunningHoursPerVehicleDay: number;
    avgDailyMileageKm: number;
    avgDailyChargeCount: number;
    avgDailyChargeKwh: number;
    energyPer100Km: number | null;
    avgSpeedKmh: number;
    drivingSeconds: number;
    idleStandingSeconds: number;
    acMinutes: number;
    acNote: string;
  };
  dailySeries: {
    date: string;
    activeVehicles: number;
    energyMeasuredVehicles?: number;
    mileageKm: number;
    energyKwh: number;
    chargeKwh: number;
    chargeCount: number;
    ec100km: number | null;
    ec100kmValid: boolean;
    ec100kmOmitReason: string;
    drivingMinutes: number;
    idleMinutes: number;
  }[];
  lowMileageOutliers: {
    date: string;
    mileageKm: number;
    energyKwh: number;
    rawEc100km: number;
  }[];
  missingTelemetryDates: string[];
}

export function formatDurationZh(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s} 秒`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hours} 小时 ${String(rem).padStart(2, "0")} 分`;
}

export function formatHmsZh(seconds: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h} 时 ${m} 分 ${s} 秒`;
}

export function FaultVcuReportView({
  faultReport,
  charts,
  onAskAi,
}: {
  faultReport: FaultReportPayload;
  charts: Record<string, ReportChart> | null;
  onAskAi?: (prompt: string) => void;
}) {
  const s = faultReport.summary;
  const maxCodeCount = Math.max(1, ...faultReport.faultList.map(r => r.count));
  const maxVehCount = Math.max(1, ...faultReport.vehicleProfiles.map(v => v.count));
  const levelLabel = faultReport.filters.minLevel > 0 ? `${faultReport.filters.minLevel} 级及以上` : "全部等级";
  const durLabel = faultReport.filters.minDurationSeconds > 0 ? `持续 ≥ ${faultReport.filters.minDurationSeconds} s` : "不限时长";

  return (
    <>
      <div className="ai-callout-note">
        <strong>统计口径：</strong>{levelLabel} · {durLabel} · 同车重复发生按条计数，未收录定义表故障码保留原始码；原始总故障 {s.rawCount} 条，当前筛选命中 <strong>{s.totalCount} 条</strong>。
      </div>

      <section className="ai-report-kpis ai-kpi-five">
        <article>
          <ShieldAlert size={18} />
          <div><span>故障条数</span><strong>{s.totalCount} <small>条 ({s.distinctCodeCount} 类)</small></strong></div>
        </article>
        <article>
          <Layers size={18} />
          <div><span>涉及车辆</span><strong>{s.vehicleCount} <small>/ {s.totalVehiclesInScope} 台</small></strong></div>
        </article>
        <article>
          <Clock size={18} />
          <div><span>累计持续时长</span><strong>{formatDurationZh(s.totalDurationSeconds)}</strong></div>
        </article>
        <article>
          <Flame size={18} />
          <div><span>单次最长</span><strong>{formatDurationZh(s.maxDurationSeconds)}</strong></div>
        </article>
        <article>
          <Zap size={18} />
          <div><span>未收录定义码</span><strong>{s.uncataloguedCodeCount} 类 <small>({s.uncataloguedOccurrences} 条)</small></strong></div>
        </article>
      </section>

      {faultReport.notablePhenomena.length > 0 && (
        <section>
          <h4 style={{ margin: "0 0 8px", fontSize: 14 }}>一、总体情况（自动化研判）</h4>
          <div className="ai-phenomena-grid">
            {faultReport.notablePhenomena.map(item => (
              <article key={item.index} className="ai-phenomena-card">
                <h5><span className="ai-phenomena-idx">{item.index}</span>{item.title}</h5>
                <p>{item.detail}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="ai-chart-card">
        <h4>二、故障时长分布（区分长时停驶 vs 瞬时自恢复）</h4>
        <div className="ai-report-table-scroll">
          <table>
            <thead>
              <tr><th>单次持续档位</th><th>条数</th><th>占比分布</th><th>档内最长</th><th>主要故障构成</th></tr>
            </thead>
            <tbody>
              {faultReport.durationBuckets.map(b => (
                <tr key={b.key}>
                  <td><strong>{b.label}</strong></td>
                  <td>{b.count}</td>
                  <td>
                    <span className="ai-bucket-track"><span className="ai-bucket-fill" style={{ width: `${Math.min(100, b.sharePct)}%` }} /></span>
                    <small style={{ marginLeft: 6 }}>{b.sharePct}%</small>
                  </td>
                  <td>{formatDurationZh(b.maxDurationSeconds)}</td>
                  <td>{b.topFaultsSummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ai-chart-card">
        <h4>三、本期故障清单（按条数与时长占比排序）</h4>
        {faultReport.faultList.length ? (
          <div className="ai-report-table-scroll">
            <table>
              <thead>
                <tr><th>等级</th><th>故障码</th><th>故障名称</th><th>机制</th><th>条数</th><th>涉及车</th><th>单次平均</th><th>单次最长</th><th>时长占比</th></tr>
              </thead>
              <tbody>
                {faultReport.faultList.map(row => (
                  <tr key={`${row.faultCode}-${row.rawCode}`}>
                    <td><span className={`ai-fault-level is-l${Math.min(3, Math.max(1, row.level || 1))}`}>{row.level || "—"}</span></td>
                    <td><code>{row.displayCode || row.faultCode}</code></td>
                    <td>{row.name}</td>
                    <td>{row.mechanism}</td>
                    <td>
                      <span className="ai-bucket-track" style={{ width: 64 }}><span className="ai-bucket-fill" style={{ width: `${Math.round((row.count / maxCodeCount) * 100)}%` }} /></span>
                      <strong style={{ marginLeft: 6 }}>{row.count}</strong>
                    </td>
                    <td>{row.vehicleCount}</td>
                    <td>{formatDurationZh(row.avgDurationSeconds)}</td>
                    <td>{formatDurationZh(row.maxDurationSeconds)}</td>
                    <td><strong>{row.durationSharePct}%</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="ai-chart-empty">当前筛选条件暂无故障清单记录</p>}
      </section>

      <section className="ai-chart-card">
        <h4>四、车辆故障画像（按单车故障数量降序）</h4>
        {faultReport.vehicleProfiles.length ? (
          <div className="ai-report-table-scroll">
            <table>
              <thead>
                <tr><th>车辆</th><th>能源</th><th>条数 / 占比</th><th>单次最长</th><th>故障构成（Top 2）</th><th>时间窗</th></tr>
              </thead>
              <tbody>
                {faultReport.vehicleProfiles.map(v => (
                  <tr key={v.vehicleId}>
                    <td><strong>{v.plateNo}</strong></td>
                    <td>{v.energyType}</td>
                    <td>
                      <span className="ai-bucket-track" style={{ width: 56 }}><span className="ai-bucket-fill" style={{ width: `${Math.round((v.count / maxVehCount) * 100)}%` }} /></span>
                      <strong style={{ marginLeft: 6 }}>{v.count}</strong> <small>({v.teamSharePct}%)</small>
                    </td>
                    <td>{formatDurationZh(v.maxDurationSeconds)}</td>
                    <td>{v.topSummary}</td>
                    <td><small>{v.firstAt} ～ {v.lastAt}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="ai-chart-empty">暂无单车故障画像</p>}
      </section>

      {charts && (
        <section className="ai-report-charts">
          <ReportChartCard chart={charts.faultReportHourly} />
          <ReportChartCard chart={charts.faultDurationBuckets} />
        </section>
      )}

      {faultReport.clusters.length > 0 && (
        <section className="ai-chart-card">
          <h4>五、故障时空并发簇（同车 120s 内连环触发 / 长停驶事件簇）</h4>
          <div className="ai-report-table-scroll">
            <table>
              <thead>
                <tr><th>车辆</th><th>时段</th><th>条数 / 种类</th><th>最长</th><th>首发码与并发序列</th><th className="no-print">操作</th></tr>
              </thead>
              <tbody>
                {faultReport.clusters.map((c, i) => (
                  <tr key={`${c.vehicleId}-${i}`}>
                    <td><strong>{c.plateNo}</strong></td>
                    <td><small>{c.startAt} ～ {c.endAt}</small></td>
                    <td>
                      {c.count} 条 / {c.distinctCodes} 类
                      {c.isMultiSystemCascade && <span className="ai-cluster-badge" style={{ marginLeft: 6 }}>多码并发</span>}
                    </td>
                    <td>{formatDurationZh(c.maxDurationSeconds)}</td>
                    <td>{c.codesSummary}</td>
                    <td className="no-print">
                      {onAskAi && (
                        <button
                          type="button"
                          className="ai-drill-btn"
                          onClick={() => onAskAi(`分析 ${c.plateNo} 在 ${c.startAt} 附近发生的故障并发簇（${c.codesSummary}），判断起始根因与排查顺序。`)}
                        >
                          <Bot size={11} /> 问 AI 归因
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="ai-chart-card">
        <h4>六、逐日故障量与明细附表（展示 {faultReport.details.length} / {faultReport.detailsTotal} 条）</h4>
        {faultReport.dailyTrend.length > 0 && (
          <div className="ai-report-table-scroll" style={{ marginBottom: 12 }}>
            <table>
              <thead><tr><th>日期</th><th>条数</th><th>涉及车</th><th>单次最长</th><th>主要故障</th></tr></thead>
              <tbody>
                {faultReport.dailyTrend.map(d => (
                  <tr key={d.date}>
                    <td>{d.date}</td><td><strong>{d.count}</strong></td><td>{d.vehicleCount}</td>
                    <td>{formatDurationZh(d.maxDurationSeconds)}</td><td>{d.mainFaults}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {faultReport.details.length > 0 && (
          <div className="ai-report-table-scroll">
            <table>
              <thead><tr><th>开始时间</th><th>车辆</th><th>等级</th><th>故障码</th><th>故障名称</th><th>机制</th><th>持续</th></tr></thead>
              <tbody>
                {faultReport.details.slice(0, 120).map(d => (
                  <tr key={d._id}>
                    <td><small>{d.startAt}</small></td>
                    <td><strong>{d.plateNo}</strong></td>
                    <td>{d.level || "—"}</td>
                    <td><code>{d.rawCode || d.faultCode}</code></td>
                    <td>{d.name}</td>
                    <td>{d.mechanism}</td>
                    <td>{formatDurationZh(d.durationSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export function FleetOpsReportView({
  fleetOps,
  charts,
}: {
  fleetOps: FleetOpsPayload;
  charts: Record<string, ReportChart> | null;
}) {
  const k = fleetOps.kpis;
  return (
    <>
      <div className="ai-callout-note">
        <strong>总体运行口径：</strong>覆盖 {fleetOps.organizations.join("、") || "当前授权组织"}（{fleetOps.from} ~ {fleetOps.to}，共 {k.totalCalendarDays} 天）。{k.acNote}
        {fleetOps.missingTelemetryDates.length > 0 && ` 无数据断点日期（${fleetOps.missingTelemetryDates.length} 天）：${fleetOps.missingTelemetryDates.slice(0, 6).join("、")}${fleetOps.missingTelemetryDates.length > 6 ? "…" : ""}。`}
      </div>

      <section className="ai-chart-card">
        <h4>一、车辆保有情况（共 {fleetOps.roster.length} 台）</h4>
        <div className="ai-report-table-scroll">
          <table>
            <thead>
              <tr><th>序号</th><th>车型</th><th>出厂日期</th><th>平台车辆号 / 车牌</th><th>能源类型</th><th>所属组织</th><th>服务经理</th></tr>
            </thead>
            <tbody>
              {fleetOps.roster.map(r => (
                <tr key={r.vehicleId}>
                  <td>{r.no}</td>
                  <td>{r.vehicleModel}</td>
                  <td>{r.manufactureDate}</td>
                  <td><strong>{r.plateNo}</strong></td>
                  <td>{r.energyType}</td>
                  <td>{r.deptName}</td>
                  <td>{r.serviceManager}{r.servicePhone && r.servicePhone !== "—" ? ` (${r.servicePhone})` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ai-chart-card">
        <h4>二、车辆运行总体情况（含上线率、充放电、百公里电耗与待机对比）</h4>
        <div className="ai-report-kpis is-six" style={{ marginBottom: 12 }}>
          <article><TrendingUp size={17} /><div><span>上线率 / 有效车日</span><strong>{k.onlineRatePct}% <small>({k.activeVehicleDays}/{k.vehicleCount * k.totalCalendarDays})</small></strong></div></article>
          <article><Zap size={17} /><div><span>总里程 / 日均里程</span><strong>{k.totalMileageKm.toLocaleString()} km <small>(日均 {k.avgDailyMileageKm})</small></strong></div></article>
          <article><Zap size={17} /><div><span>总充电量 / 充电次数</span><strong>{k.totalChargeKwh.toLocaleString()} kWh <small>({k.chargeCount} 次 · 日均 {k.avgDailyChargeKwh})</small></strong></div></article>
          <article><Flame size={17} /><div><span>总能耗 / 百公里电耗</span><strong>{k.totalEnergyKwh.toLocaleString()} kWh <small>({k.energyPer100Km != null ? `${k.energyPer100Km} kWh/100km` : "—"})</small></strong></div></article>
          <article><Clock size={17} /><div><span>行驶时长 / 日均小时</span><strong>{formatHmsZh(k.drivingSeconds)} <small>(日均 {k.avgRunningHoursPerVehicleDay} h)</small></strong></div></article>
          <article><Clock size={17} /><div><span>停车待机时长（上线未行）</span><strong>{formatHmsZh(k.idleStandingSeconds)} <small>(均速 {k.avgSpeedKmh} km/h)</small></strong></div></article>
        </div>
      </section>

      {fleetOps.lowMileageOutliers.length > 0 && (
        <div className="ai-callout-note" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>
          <strong>低里程异常百公里电耗已自动屏蔽：</strong>
          {fleetOps.lowMileageOutliers.map(o => `${o.date}（行驶仅 ${o.mileageKm} km，能耗 ${o.energyKwh} kWh，原始折算 ${o.rawEc100km} kWh/100km）`).join("；")}。趋势图已按断点处理，避免单日短距移动拉高全期曲线。
        </div>
      )}

      {charts && (
        <section className="ai-report-charts">
          <ReportChartCard chart={charts.mileage} />
          <ReportChartCard chart={charts.fleetDailyEnergy} />
          <ReportChartCard chart={charts.fleetDailyEc100km} />
          <ReportChartCard chart={charts.speed} />
        </section>
      )}
    </>
  );
}

export function RegenTripReportView({
  regenReport,
  charts,
  onAskAi,
}: {
  regenReport: RegenReportPayload;
  charts: Record<string, ReportChart> | null;
  onAskAi?: (prompt: string) => void;
}) {
  if (regenReport.status !== "available" || !regenReport.summary) {
    return (
      <div className="ai-callout-note">
        <strong>1 Hz 能量回收与行程物理分析未解锁：</strong>{regenReport.reason || "当前所选车辆/时段暂无已同步的整车控制器(VCU) 1 Hz 明细数据。"}
      </div>
    );
  }
  const s = regenReport.summary;
  const daily = regenReport.dailyTable || [];
  const trips = regenReport.trips || [];
  const topTrips = [...trips].sort((a, b) => b.contributionPct - a.contributionPct).slice(0, 8);
  const chargeWindows = regenReport.chargeWindows || [];
  const recon = regenReport.reconciliation || [];
  const quality = regenReport.qualityStats || [];
  const timeComp = regenReport.timeComposition || [];
  const curve = regenReport.scatterCurve || [];
  const dots = regenReport.scatterDots || [];
  const maxDotSpeed = Math.max(85, ...dots.map(d => d.speed), ...curve.map(c => c.speedMid));
  const maxDotKw = Math.max(50, ...dots.map(d => d.powerKw), ...curve.map(c => c.avgPowerKw));

  return (
    <>
      <div className="ai-callout-note">
        <strong>1 Hz 物理积分与校验口径：</strong>主分析车辆 <strong>{s.plateNo}</strong>（{s.vehicleModel}），流式解码 {s.streamedRows.toLocaleString()} 行（{s.dayCount} 天）；自动剔除 <code>6553.5 V / 5553.5 A</code> 上电瞬态，积分采用 <code>ffill(limit=1)</code> 丢帧补偿，行驶时长/均速严格使用原始未补齐车速；驻车充电单独核算，不计入能量回收。
        {regenReport.availableVehicles && regenReport.availableVehicles.length > 1 && (
          <> 当前范围共有 {regenReport.availableVehicles.length} 辆车具 1 Hz 档案（可单选车辆切换透视）。</>
        )}
      </div>

      <section className="ai-report-kpis is-six">
        <article><TrendingUp size={17} /><div><span>行驶里程 / 原始行驶时长</span><strong>{s.mileageKm} km <small>({s.drivingRawMin} min · 起停 {s.stopStarts} 次)</small></strong></div></article>
        <article><Zap size={17} /><div><span>能量回收 / 贡献率</span><strong>{s.regenKwh.toFixed(2)} kWh <small>({s.regenContributionPct}% · 等效多跑 {s.equivalentRangeKm} km)</small></strong></div></article>
        <article><Flame size={17} /><div><span>百公里电耗（无回收 → 实测）</span><strong>{s.ecWithoutRegen} → {s.ecWithRegen} <small>kWh/100km (降 {s.ecReductionKwh})</small></strong></div></article>
        <article><Clock size={17} /><div><span>平均 / 峰值回收功率</span><strong>{s.avgRegenPowerKw} / {s.peakRegenPowerKw} kW <small>(峰值 {s.peakRegenCurrentA} A @ {s.peakRegenSpeedKmh} km/h)</small></strong></div></article>
        <article><Zap size={17} /><div><span>电池容量反推 / 铭牌对照</span><strong>{s.estimatedCapacityKwh != null ? `${s.estimatedCapacityKwh} kWh` : "样本不足"} <small>{s.ratedBatteryKwh != null ? `铭牌 ${s.ratedBatteryKwh} kWh` : s.capacityRangeText}</small></strong></div></article>
        <article><Layers size={17} /><div><span>本周期回收省下电费</span><strong>{s.savedCostYuan != null ? `¥${s.savedCostYuan.toFixed(2)}` : "待填电价"} <small>{s.electricityPrice != null ? `${s.electricityPrice} 元/kWh` : "可在上方填入电价"}</small></strong></div></article>
      </section>

      {regenReport.overviewDays && regenReport.overviewDays.length > 0 && (
        <section className="ai-chart-card">
          <h4>一、每日运行总览（车速 · SOC · 充电/只上总闸时段）与五态耗时构成</h4>
          <div style={{ display: "grid", gap: 10 }}>
            {regenReport.overviewDays.map(day => {
              const pts = day.points || [];
              const maxS = Math.max(80, ...pts.map(p => p.speed));
              const spdPath = pts.map((p, i) => `${24 + (i / Math.max(1, pts.length - 1)) * 690},${74 - (p.speed / maxS) * 60}`).join(" ");
              const socPts = pts.filter(p => p.soc != null);
              const socPath = socPts.length > 1
                ? pts.map((p, i) => p.soc == null ? null : `${24 + (i / Math.max(1, pts.length - 1)) * 690},${74 - (p.soc / 100) * 60}`).filter(Boolean).join(" ")
                : "";
              return (
                <div key={day.date} style={{ border: "1px solid var(--v-line)", borderRadius: 8, padding: "8px 10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                    <strong>{day.date} · 里程 {day.mileageKm} km · 回收 {day.regenKwh.toFixed(2)} kWh（贡献 {day.contributionPct}%）</strong>
                    <small>SOC {day.startSoc ?? "—"}% → {day.endSoc ?? "—"}%</small>
                  </div>
                  <svg viewBox="0 0 730 82" style={{ width: "100%", height: 74, background: "#f8fafc", borderRadius: 6 }}>
                    {pts.map((p, i) => {
                      const x = 24 + (i / Math.max(1, pts.length - 1)) * 690;
                      const w = 690 / Math.max(1, pts.length) + 1;
                      if (p.charging) return <rect key={`c-${i}`} x={x} y={6} width={w} height={68} fill="#fef3c7" />;
                      if (p.offEquipment) return <rect key={`o-${i}`} x={x} y={6} width={w} height={68} fill="#e2e8f0" />;
                      return null;
                    })}
                    {spdPath && <polyline fill="none" stroke="#2563eb" strokeWidth="1.6" points={spdPath} />}
                    {socPath && <polyline fill="none" stroke="#7c3aed" strokeWidth="1.6" strokeDasharray="3 2" points={socPath} />}
                  </svg>
                </div>
              );
            })}
          </div>
          {timeComp.length > 0 && (
            <div className="ai-report-table-scroll" style={{ marginTop: 10 }}>
              <table>
                <thead><tr><th>日期</th><th>行驶(min)</th><th>插枪充电(min)</th><th>驻车设备已启动(min)</th><th>只上总闸未启动(min)</th><th>其他/瞬态(min)</th></tr></thead>
                <tbody>
                  {timeComp.map(t => (
                    <tr key={t.date}>
                      <td>{t.date}</td><td><strong>{t.drivingMin}</strong></td><td>{t.chargingMin}</td>
                      <td>{t.parkedActiveMin}</td><td>{t.onlyMainPowerOffMin}</td><td>{t.otherMin}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="ai-chart-card">
        <h4>二、分日行程与能量平衡明细（放电 − 回收 = 净能耗）</h4>
        <div className="ai-report-table-scroll">
          <table>
            <thead>
              <tr><th>日期</th><th>里程</th><th>均/极速</th><th>起停</th><th>行驶放电</th><th>驻车放电</th><th>回收电量</th><th>净能耗</th><th>贡献率</th><th>含/无回收电耗</th><th>省电(元)</th></tr>
            </thead>
            <tbody>
              {daily.map(d => (
                <tr key={d.date}>
                  <td><strong>{d.date}</strong></td><td>{d.mileageKm}</td><td>{d.avgSpeedKmh}/{d.maxSpeedKmh}</td><td>{d.stopStarts}</td>
                  <td>{d.drivingDischargeKwh.toFixed(2)}</td><td>{d.parkedDischargeKwh.toFixed(2)}</td>
                  <td style={{ color: "#176a56", fontWeight: 700 }}>{d.regenKwh.toFixed(2)}</td>
                  <td><strong>{d.netEnergyKwh.toFixed(2)}</strong></td><td>{d.regenContributionPct}%</td>
                  <td>{d.ecWithRegen} / {d.ecWithoutRegen}</td>
                  <td>{d.savedCostYuan != null ? `¥${d.savedCostYuan.toFixed(2)}` : "待填"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {charts && (
        <section className="ai-report-charts">
          <ReportChartCard chart={charts.regenEcComparison} />
          <ReportChartCard chart={charts.regenSpeedBuckets} />
          <ReportChartCard chart={charts.regenPedalModes} />
          <div className="ai-chart-card">
            <h4>回收功率随车速分布与 5 km/h 均值包络（{s.totalRegenSamples} 点 · 峰值 {s.peakRegenPowerKw} kW）</h4>
            <svg viewBox="0 0 480 185" style={{ width: "100%", height: 185, background: "#201e28", borderRadius: 10 }}>
              <line x1="38" y1="158" x2="462" y2="158" stroke="#3c3748" strokeWidth="1" />
              <line x1="38" y1="14" x2="38" y2="158" stroke="#3c3748" strokeWidth="1" />
              {dots.map((d, i) => {
                const cx = 38 + (d.speed / maxDotSpeed) * 420;
                const cy = 158 - (d.powerKw / maxDotKw) * 140;
                const fill = d.mode === "制动回收" ? "#ff826e88" : d.mode === "带油门回收" ? "#f59e0b88" : "#70d6c388";
                return <circle key={i} cx={cx} cy={cy} r="2.2" fill={fill} />;
              })}
              {curve.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.4"
                  points={curve.map(c => `${38 + (c.speedMid / maxDotSpeed) * 420},${158 - (c.avgPowerKw / maxDotKw) * 140}`).join(" ")}
                />
              )}
              <text x="42" y="174" fontSize="10" fill="#aaa4b7">0 km/h</text>
              <text x="422" y="174" fontSize="10" fill="#aaa4b7">{Math.round(maxDotSpeed)} km/h</text>
              <text x="6" y="24" fontSize="10" fill="#aaa4b7">{Math.round(maxDotKw)} kW</text>
            </svg>
            <div className="ai-series-legend">
              <span><i style={{ background: "#ff826e" }} />制动回收</span>
              <span><i style={{ background: "#70d6c3" }} />滑行回收</span>
              <span><i style={{ background: "#f59e0b" }} />带油门回收</span>
              <span><i style={{ background: "#ffffff" }} />5 km/h 均值曲线</span>
            </div>
          </div>
        </section>
      )}

      {daily.some(d => d.hours?.length) && (
        <section className="ai-chart-card">
          <h4>三、逐小时能量回收热力分布（灰底＝无数据 · 数值＝该小时回收 kWh）</h4>
          <div className="ai-report-table-scroll">
            <table>
              <thead>
                <tr><th>日期</th>{Array.from({ length: 24 }, (_, h) => <th key={h}>{String(h).padStart(2, "0")}</th>)}</tr>
              </thead>
              <tbody>
                {daily.map(d => (
                  <tr key={d.date}>
                    <td><strong>{d.date.slice(5)}</strong></td>
                    {(d.hours || []).map(cell => {
                      const intensity = cell.hasData && cell.regenKwh > 0 ? Math.min(0.85, cell.regenKwh / 8.0) : 0;
                      const bg = !cell.hasData ? "#e5e7eb" : cell.regenKwh > 0 ? `rgba(23,106,86,${0.12 + intensity})` : "#ffffff";
                      return (
                        <td key={cell.hour} style={{ background: bg, color: intensity > 0.45 ? "#fff" : "#111827", fontSize: 10.5, textAlign: "center", padding: "4px 2px" }}>
                          {cell.hasData ? cell.regenKwh.toFixed(1) : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="ai-report-charts">
        <div className="ai-chart-card">
          <div className="ai-micro-head">
            <h4>四、重点行程切分（共 {s.validTripCount} 段有效行程，过滤 {s.microTripCount} 段微行程）</h4>
            {onAskAi && (
              <button type="button" className="ai-drill-btn no-print" onClick={() => onAskAi(`分析 ${s.plateNo} 的单趟能量回收贡献率与工况差异，并给出驾驶优化建议。`)}>
                <Bot size={11} /> 问 AI 工况对比
              </button>
            )}
          </div>
          {topTrips.length ? (
            <div className="ai-report-table-scroll">
              <table>
                <thead><tr><th>行程</th><th>时段</th><th>里程</th><th>均速</th><th>工况</th><th>回收</th><th>净能耗</th><th>贡献率</th></tr></thead>
                <tbody>
                  {topTrips.map(t => (
                    <tr key={`${t.date}-${t.label}`}>
                      <td><strong>{t.label}</strong></td><td><small>{t.window}</small></td>
                      <td>{t.mileageKm}</td><td>{t.avgSpeedKmh}</td><td>{t.regime}</td>
                      <td>{t.regenKwh.toFixed(2)}</td><td>{t.netEnergyKwh.toFixed(2)}</td><td><strong>{t.contributionPct}%</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="ai-chart-empty">暂无满足 ≥0.1 km 且 ≥1 min 的有效行程</p>}
        </div>

        <div className="ai-chart-card">
          <h4>五、驻车充电窗口与电池容量反推（加权 {s.estimatedCapacityKwh ?? "—"} kWh）</h4>
          {chargeWindows.length ? (
            <div className="ai-report-table-scroll">
              <table>
                <thead><tr><th>日期</th><th>窗口</th><th>时长(m)</th><th>充入(kWh)</th><th>SOC起→末</th><th>反推容量</th><th>均压/峰值kW</th></tr></thead>
                <tbody>
                  {chargeWindows.map((cw, i) => (
                    <tr key={`${cw.date}-${i}`}>
                      <td>{cw.date.slice(5)}</td><td>{cw.startTime}–{cw.endTime}</td><td>{cw.durationMin}</td>
                      <td><strong>{cw.chargeKwh.toFixed(2)}</strong></td><td>{cw.startSoc}→{cw.endSoc}%</td>
                      <td><strong>{cw.estimatedCapacityKwh}</strong></td><td>{cw.avgVoltageV}V / {cw.peakPowerKw}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="ai-chart-empty">当前窗口未捕捉到 ≥1 kWh 且 ΔSOC≥3% 的连续插枪充电窗口</p>}
        </div>
      </section>

      <section className="ai-chart-card">
        <h4>六、平台统计对账与 1 Hz 数据质量校验（严格口径净能耗 {s.strictNetEnergyKwh.toFixed(2)} vs ffill(1) {s.netEnergyKwh.toFixed(2)} kWh）</h4>
        <div className="ai-report-table-scroll">
          <table>
            <thead>
              <tr><th>日期</th><th>总能耗(明细 / 平台 · 差值)</th><th>充电量(明细 / 平台)</th><th>行驶时长(明细 / 平台 min)</th><th>总行 / 原始有效 / 瞬态V / 总闸未启行</th></tr>
            </thead>
            <tbody>
              {recon.map((r, idx) => {
                const q = quality[idx];
                return (
                  <tr key={r.date}>
                    <td><strong>{r.date}</strong></td>
                    <td>{r.detailNetEnergyKwh.toFixed(2)} / {r.platformEnergyKwh ?? "—"}{r.energyDeltaKwh != null ? ` (Δ ${r.energyDeltaKwh >= 0 ? "+" : ""}${r.energyDeltaKwh})` : ""}</td>
                    <td>{r.detailChargeKwh.toFixed(2)} / {r.platformChargeKwh ?? "—"}</td>
                    <td>{r.detailDrivingMin} / {r.platformDrivingMin ?? "—"}</td>
                    <td>{q ? `${q.totalRows} / ${q.validRawRows} / ${q.startupTransientsV} / ${q.offEquipmentRows}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
