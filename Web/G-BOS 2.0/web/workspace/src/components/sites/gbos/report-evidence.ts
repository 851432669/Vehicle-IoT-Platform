import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import { formatDurationZh, type FaultReportPayload, type FleetOpsPayload, type RegenReportPayload, type ReportTemplateKind } from "./ReportSpecialViews";
import { reportCharts, type ReportChart } from "./report-charts";
import { beijingDate } from "./beijing-time";

type Value = string | number | null | undefined;
export interface EvidenceTable {
  title: string;
  headers: string[];
  rows: Value[][];
  widths?: number[];
  note?: string;
}
type Daily = NonNullable<RegenReportPayload["dailyTable"]>[number];
export type ReportFigure = { title: string; caption: string } & (
  | import("./signal-report").SignalPlot
  | { kind: "chart"; chart: ReportChart }
  | { kind: "overview"; days: NonNullable<RegenReportPayload["overviewDays"]> }
  | { kind: "heatmap"; days: Daily[]; metric: "regenKwh" | "netEnergyKwh" }
  | { kind: "scatter"; dots: NonNullable<RegenReportPayload["scatterDots"]>; curve: NonNullable<RegenReportPayload["scatterCurve"]> }
);
export interface EvidenceSection {
  title: string;
  note?: string;
  figures?: ReportFigure[];
  tables?: EvidenceTable[];
}
export interface ReportEvidence {
  title: string;
  scope: string;
  metrics: [string, string][];
  findings: { title: string; text: string }[];
  sections: EvidenceSection[];
  methods: string[];
}

export interface VcuDataQuality {
  thresholdSeconds: number;
  requestedVehicles: number;
  vehiclesWithArchive: number;
  checkedVehicles: number;
  days: {
    date: string;
    records: number;
    dcdcPresent: number;
    running: number;
    stopped: number;
    vehiclesWithoutRecords: number;
    vehiclesWithoutDcdc: number;
    packetGaps: number;
    runningPacketGaps: number;
    signalGaps: number;
  }[];
  missingDays: { vehicle: string; date: string; records: number }[];
  gaps: {
    vehicle: string;
    from: string;
    to: string;
    seconds: number;
    kind: "RUNNING_PACKET" | "PACKET" | "RUNNING_SIGNAL";
    before?: string | null;
    after?: string | null;
    recordsWithoutSignal: number;
  }[];
}

const colors = ["#2563a3", "#008273", "#b23b32", "#8762aa", "#9f681f", "#5a7182"];
const format = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 4 });
const n = (value: number | null | undefined, unit = "") =>
  value != null && Number.isFinite(value) ? format.format(value) + unit : "—";
export const evidenceValue = (value: Value) => typeof value === "number" ? n(value) : value ?? "—";
const pct = (value: number) => n(value, "%");
const peak = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce<T | undefined>((best, row) => best === undefined || value(row) > value(best) ? row : best, undefined);
function table(title: string, headers: string[], rows: Value[][], note?: string, widths?: number[]): EvidenceTable {
  return { title, headers, rows, note, widths };
}
function chart(title: string, caption: string, unit: string, kind: ReportChart["kind"], labels: string[],
    series: [string, (number | null)[]][]): ReportFigure {
  return { kind: "chart", title, caption, chart: {
    title, unit, kind, labels,
    series: series.map(([name, values], index) => ({ name, values, color: colors[index % colors.length] })),
  } };
}
function reuse(figure: ReportChart, caption: string): ReportFigure {
  return chart(figure.title, caption, figure.unit, figure.kind, figure.labels, figure.series.map(s => [s.name, s.values]));
}
function dateGroups<T>(rows: T[], max: number): T[][] {
  return Array.from({ length: Math.ceil(rows.length / max) }, (_, index) => rows.slice(index * max, (index + 1) * max));
}

function faultEvidence(report: VehicleProfileReport, fault: FaultReportPayload, scope: string): ReportEvidence {
  const s = fault.summary;
  const dominant = peak(fault.faultList, row => row.totalDurationSeconds);
  const roster = peak(fault.vehicleProfiles, row => row.count);
  const busiest = peak(fault.dailyTrend, row => row.count);
  const selected = (fault.filters.exactLevel ? "仅 " + fault.filters.exactLevel + " 级故障"
    : fault.filters.minLevel > 0 ? "等级 ≥ " + fault.filters.minLevel : "所有等级") +
    "，单次持续 ≥ " + fault.filters.minDurationSeconds + " 秒";
  const findings: ReportEvidence["findings"] = [];
  if (dominant?.totalDurationSeconds) findings.push({ title: "累计持续时间最集中", text:
    (dominant.displayCode || dominant.faultCode) + " " + dominant.name + "累计 " + formatDurationZh(dominant.totalDurationSeconds) +
    "，占故障累计时长 " + pct(dominant.durationSharePct) + "，涉及 " + dominant.vehicleCount + " 辆车。" });
  if (roster?.count) findings.push({ title: "重点复核车辆", text:
    roster.plateNo + "记录 " + roster.count + " 条，占本期 " + pct(roster.teamSharePct) +
    "，共 " + roster.distinctCodes + " 类。可从该车首次和末次记录之间核查并发事件。" });
  if (busiest?.count) findings.push({ title: "发生高峰", text:
    busiest.date + "记录 " + busiest.count + " 条，涉及 " + busiest.vehicleCount + " 辆。"
    + (fault.peakHours.length ? "较集中的北京时间时段为 " + fault.peakHours.map(h => h.label + "（" + h.count + " 条）").join("、") + "。" : "") });
  if (s.uncataloguedCodeCount) findings.push({ title: "定义表待补充", text:
    s.uncataloguedCodeCount + " 类原报码缺少字典匹配，共 " + s.uncataloguedOccurrences + " 条，保留原始报码供复核。" });
  if (!s.totalCount) findings.push({ title: "本期结果", text: "当前返回的记录中没有命中所选等级和时长条件的故障。" });
  const cluster=peak(fault.clusters,c=>c.count);
  if(cluster&&cluster.count>1)findings.push({title:"集中报码时段",text:cluster.plateNo+" 在 "+cluster.startAt+" 至 "+cluster.endAt+
    " 记录 "+cluster.count+" 条、涉及 "+cluster.distinctCodes+" 类。建议先查该时段首条报码及前后冻结帧，再核对后续报码顺序。"});
  const charts = reportCharts(report);
  return {
    title: fault.filters.exactLevel === 3 ? "VCU 三级故障情况汇报" : "VCU 故障情况汇报", scope: scope + " · " + selected,
    metrics: [["命中记录", n(s.totalCount, " 条")], ["涉及车辆", n(s.vehicleCount, " 辆")],
      ["累计持续", formatDurationZh(s.totalDurationSeconds)], ["单次最长", formatDurationZh(s.maxDurationSeconds)],
      ["故障类别", n(s.distinctCodeCount, " 类")]],
    findings,
    sections: [
      { title: "时长与时间分布", figures: [
        reuse(charts.faultDurationBuckets, "故障按单条记录的持续时长分档。"),
        reuse(charts.faultReportHourly, "以事件开始时间折算至北京时间。"),
        chart("逐日故障量", "单日条数与涉车数见下表。", "条", "bar", fault.dailyTrend.map(d => d.date), [["故障条数", fault.dailyTrend.map(d => d.count)]]),
      ], tables: [
        table("各时长档的主要故障", ["单次持续", "条数", "占比", "最长", "主要故障"], fault.durationBuckets.map(d => [d.label, d.count, pct(d.sharePct), formatDurationZh(d.maxDurationSeconds), d.topFaultsSummary]), undefined, [15, 8, 10, 14, 53]),
        table("逐日记录", ["日期", "故障数", "涉车", "最长", "主要故障"], fault.dailyTrend.map(d => [d.date, d.count, d.vehicleCount, formatDurationZh(d.maxDurationSeconds), d.mainFaults]), undefined, [16, 10, 9, 14, 51]),
      ] },
      { title: "故障清单与记录来源", tables: [
        table("故障码和持续时长", ["等级", "故障码", "故障名称", "处理机制", "条数", "涉车", "平均", "最长", "时长占比"], fault.faultList.map(f => [f.level || "—", f.displayCode || f.faultCode, f.name, f.mechanism, f.count, f.vehicleCount, formatDurationZh(f.avgDurationSeconds), formatDurationZh(f.maxDurationSeconds), pct(f.durationSharePct)]), undefined, [7, 11, 25, 11, 8, 7, 11, 11, 9]),
        table("未收录故障码", ["原报码", "归一化码", "条数", "涉车", "最长", "车辆样本"], fault.uncataloguedCodes.map(f => [f.rawCode, f.canonicalCode, f.occurrences, f.vehicleCount, formatDurationZh(f.maxDurationSeconds), f.sampleVehicles.join("、")]), undefined, [13, 13, 9, 9, 14, 42]),
      ] },
      { title: "车辆集中度与同车并发簇", tables: [
        table("车辆故障画像", ["车辆", "能源", "条数", "本期占比", "类别", "单次最长", "主要故障", "起止时间"], fault.vehicleProfiles.map(v => [v.plateNo, v.energyType, v.count, pct(v.teamSharePct), v.distinctCodes, formatDurationZh(v.maxDurationSeconds), v.topSummary, v.firstAt + " 至 " + v.lastAt]), undefined, [16, 9, 7, 9, 7, 12, 22, 18]),
        table("并发簇", ["车辆", "起止时间", "条数", "类别", "最长", "报码顺序"], fault.clusters.map(c => [c.plateNo, c.startAt + " 至 " + c.endAt, c.count, c.distinctCodes, formatDurationZh(c.maxDurationSeconds), c.codesSummary]), "时间接近的事件可作为联动排查线索。", [15, 22, 8, 8, 14, 33]),
      ] },
      { title: "故障明细附录", tables: [
        table("记录级明细", ["开始时间", "车辆", "等级", "原报码", "归一化码", "名称", "机制", "时长"], fault.details.map(d => [d.startAtFull || d.startAt, d.plateNo, d.level || "—", d.rawCode, d.faultCode, d.name, d.mechanism, formatDurationZh(d.durationSeconds)]),
          "命中 " + fault.detailsTotal + " 条，当前接口返回 " + fault.details.length + " 条明细。", [18, 11, 5, 8, 8, 27, 16, 7]),
      ] },
    ],
    methods: [
      "故障记录来自当前授权车辆的故障与历史归档。故障名称和处理机制沿用平台故障码字典。",
      "筛选前 " + s.rawCount + " 条，筛选后 " + s.totalCount + " 条。统计条件为" + selected + "。",
      "累计持续时间按记录相加。同一车辆的多条故障可能在时间上重叠。并发簇用于发现时序相关性，最终根因需要现场核验。",
    ],
  };
}

function fleetEvidence(fleet: FleetOpsPayload, scope: string): ReportEvidence {
  const k = fleet.kpis, d = fleet.dailySeries;
  const active = d.filter(row => row.activeVehicles > 0);
  const hasEnergy = (row: FleetOpsPayload["dailySeries"][number]) =>
    row.activeVehicles > 0 && (row.energyMeasuredVehicles ?? row.activeVehicles) > 0;
  const label = d.map(row => row.date);
  const milePeak = peak(active, row => row.mileageKm);
  const energyPeak = peak(d.filter(hasEnergy), row => row.energyKwh);
  const ecPeak = peak(d.filter(row => row.ec100kmValid && row.ec100km != null), row => row.ec100km ?? 0);
  const rates=d.flatMap(row=>row.ec100kmValid && row.ec100km!=null?[row.ec100km]:[]).sort((a,b)=>a-b);
  const mid=Math.floor(rates.length/2);
  const median=rates.length?(rates[mid]+rates[Math.floor((rates.length-1)/2)])/2:null;
  const partial = active.filter(row => row.ec100kmOmitReason === "INCOMPLETE_ENERGY");
  const excluded = d.flatMap(row => row.ec100kmValid ? [] : [[row.date,
    row.ec100kmOmitReason === "OFFLINE" ? "未见活动记录"
      : row.ec100kmOmitReason === "INCOMPLETE_ENERGY" ? "能耗覆盖不足"
      : row.ec100kmOmitReason === "LOW_MILEAGE" ? "里程不足 1 km"
      : row.ec100kmOmitReason === "ZERO_MILEAGE" ? "里程为 0" : "缺少计算条件",
    row.activeVehicles ? row.mileageKm : null, hasEnergy(row) ? row.energyKwh : null,
    fleet.lowMileageOutliers.find(o => o.date === row.date)?.rawEc100km,
  ]]);
  const findings = [{ title: "统计覆盖", text: "有活动记录 " + k.activeVehicleDays + "/" + (k.vehicleCount * k.totalCalendarDays) +
    " 个车辆日。全车队无活动记录 " + fleet.missingTelemetryDates.length + " 天。"
    + (k.energyVehicleDays != null ? "其中能耗有值的车辆日为 " + k.energyVehicleDays + "。" : "") }];
  if (milePeak) findings.push({ title: "日峰值", text:
    milePeak.date + "的日里程最高，为 " + n(milePeak.mileageKm, " km") +
    (energyPeak ? "。已记录能耗最高日为 " + energyPeak.date + "，" + n(energyPeak.energyKwh, " kWh") : "") +
    (ecPeak ? "。有效日百公里电耗最高为 " + n(ecPeak.ec100km, " kWh/100 km") + "（" + ecPeak.date + "）" : "") + "。" });
  if(median!=null&&ecPeak?.ec100km!=null&&rates.length>=3) findings.push({title:"典型日电耗对照",
    text:rates.length+" 个有效日的百公里电耗中位数为 "+n(median," kWh/100 km")+"，"+ecPeak.date+
      " 的峰值比中位数高 "+n(ecPeak.ec100km-median," kWh/100 km")+"。当日活动车辆 "+ecPeak.activeVehicles+" 辆，里程 "+n(ecPeak.mileageKm," km")+"。"});
  if (excluded.length) findings.push({ title: "趋势断点", text:
    fleet.lowMileageOutliers.length + " 个低里程日和 " + partial.length + " 个能耗覆盖不足日可能扭曲效率比较。所有未计算日期与原因列在异常表。" });
  return {
    title: "新能源车辆总体运行报告", scope: scope + (fleet.roster.length===1?" · "+fleet.roster[0].plateNo:"") + (fleet.organizations.length ? " · " + fleet.organizations.join("、") : ""),
    metrics: [["车辆数", n(k.vehicleCount, " 辆")], ["有活动记录车辆日占比", pct(k.onlineRatePct)],
      ["累计里程", active.length ? n(k.totalMileageKm, " km") : "—"],
      ["已记录能耗", energyPeak ? n(k.totalEnergyKwh, " kWh") : "—"], ["百公里电耗", n(k.energyPer100Km, " kWh/100 km")]],
    findings,
    sections: [
      { title: "车辆台账与运行指标", tables: [
        table("运行与充电", ["指标", "结果"], [
          ["充电量", active.length ? n(k.totalChargeKwh, " kWh") : "—"], ["充电次数", active.length ? n(k.chargeCount, " 次") : "—"],
          ["行驶时长", active.length ? formatDurationZh(k.drivingSeconds) : "—"], ["停车时长", active.length ? formatDurationZh(k.idleStandingSeconds) : "—"],
          ["行驶均速", k.drivingSeconds > 0 ? n(k.avgSpeedKmh, " km/h") : "—"],
          ["每活动车辆日日均里程／充电量", active.length ? n(k.avgDailyMileageKm, " km") + " / " + n(k.avgDailyChargeKwh, " kWh") : "—"],
          ["每活动车辆日日均运行／充电", active.length ? n(k.avgRunningHoursPerVehicleDay, " h") + " / " + n(k.avgDailyChargeCount, " 次") : "—"],
        ], k.acNote, [57, 43]),
        table("车辆档案", ["车辆", "车型", "出厂日期", "能源", "所属组织", "服务经理", "电话"],
          fleet.roster.map(v => [v.plateNo, v.vehicleModel, v.manufactureDate, v.energyType, v.deptName, v.serviceManager, v.servicePhone]), undefined, [17, 15, 12, 10, 20, 13, 13]),
      ] },
      { title: "运营趋势与缺口", figures: [
        chart("每日里程", "无活动记录的日期留空。", "km", "line", label, [["里程", d.map(a => a.activeVehicles ? a.mileageKm : null)]]),
        chart("每日已记录能耗与充电量", "能耗缺失单独保留。充电量按平台归档口径汇总。", "kWh", "bar", label,
          [["已记录能耗", d.map(a => hasEnergy(a) ? a.energyKwh : null)], ["充电量", d.map(a => a.activeVehicles ? a.chargeKwh : null)]]),
        chart("有效日百公里电耗", "低里程、无活动与能耗覆盖不足日期保留断点。", "kWh/100 km", "line", label,
          [["百公里电耗", d.map(a => a.ec100kmValid ? a.ec100km : null)]]),
        chart("每日活动车辆及能耗覆盖", "有活动记录和有能耗值的车辆数分别列示。", "辆", "line", label,
          [["活动车辆", d.map(a => a.activeVehicles)], ["能耗有值", d.map(a => a.energyMeasuredVehicles ?? null)]]),
      ], tables: [
        table("异常与断点", ["日期", "原因", "里程 km", "已记录能耗 kWh", "原始折算 kWh/100 km"], excluded, undefined, [16, 26, 14, 20, 24]),
        table("每日运行明细", ["日期", "活动车辆", "能耗有值", "里程 km", "能耗 kWh", "充电 kWh", "百公里电耗", "行驶 min"], d.map(a =>
          [a.date, a.activeVehicles, a.energyMeasuredVehicles, a.activeVehicles ? a.mileageKm : null, hasEnergy(a) ? a.energyKwh : null, a.activeVehicles ? a.chargeKwh : null, a.ec100km, a.activeVehicles ? a.drivingMinutes : null]), undefined, [15, 11, 11, 13, 12, 12, 14, 12]),
      ] },
    ],
    methods: [
      "输入为车辆档案、原站已归档的能耗及充电记录，以及授权车辆可用的本地遥测汇总。统计日期采用北京时间。",
      "活动车辆日占比为有活动记录车辆日除以范围内车辆数和日历天数之积。各车日日均值使用活动车辆日作分母。",
      "仅对当日里程至少 1 km、活动车辆能耗均有观测的日期计算百公里电耗。低里程日的原始折算留在异常表，汇总按里程加权。",
    ],
  };
}

function regenEvidence(regen: RegenReportPayload, scope: string, from: string, to: string): ReportEvidence {
  const title = "能量回收行程记录分析报告";
  const s = regen.summary;
  if (regen.status !== "available" || !s) return { title, scope, metrics: [], findings: [
    { title: "缺少可积分样本", text: regen.reason || "所选日期没有可用的 VCU 逐秒明细。" },
  ], sections: [], methods: ["数据源为已归档的整车控制器逐秒明细和平台能耗、充电日报。"] };
  const days = regen.dailyTable ?? [];
  const recon = regen.reconciliation ?? [];
  const quality = regen.qualityStats ?? [];
  const good = (date: string) => (quality.find(q => q.date === date)?.filledValidRows ?? 1) > 0;
  const trips = regen.trips ?? [];
  const slots = regen.chargeWindows ?? [];
  const buckets = regen.speedBuckets ?? [];
  const pedals = regen.pedalModes ?? [];
  const time = regen.timeComposition ?? [];
  const observed = days.filter(d => good(d.date));
  const validDates = new Set(observed.map(d => d.date));
  const observedReconciliation = recon.filter(r => validDates.has(r.date) && r.platformEnergyKwh != null);
  const strictByDate = new Map(days.map(d => [d.date, d.strictNetEnergyKwh]));
  const errorSum = observedReconciliation.reduce((sum, r) => sum + Math.abs(r.detailNetEnergyKwh - r.platformEnergyKwh!), 0);
  const strictErrorSum = observedReconciliation.reduce((sum, r) => sum + Math.abs((strictByDate.get(r.date) ?? r.detailNetEnergyKwh) - r.platformEnergyKwh!), 0);
  const bestTrip = peak(trips, t => t.contributionPct);
  const highMileageTrip = peak(trips, t => t.mileageKm);
  const speedZone = peak(buckets, b => b.regenKwh);
  const topMode = peak(pedals, p => p.regenKwh);
  const label = days.map(d => d.date);
  const chosen = regen.selectedDates?.length ? regen.selectedDates : [];
  const rangeStart = Date.parse(from), rangeEnd = Date.parse(to);
  const dayCount = (rangeEnd - rangeStart) / 86400000 + 1;
  const expected = chosen.length ? chosen : Number.isInteger(dayCount) && dayCount > 0 && dayCount <= 31
    ? Array.from({ length: dayCount }, (_, i) => new Date(rangeStart + i * 86400000).toISOString().slice(0, 10))
    : label;
  const noCoverage = expected.filter(date => !validDates.has(date));
  const findings: ReportEvidence["findings"] = [{
    title: "积分覆盖", text: s.plateNo + "（" + s.vehicleModel + "）解码 " + n(s.streamedRows, " 行") +
      "，" + observed.length + " 天有可积分样本。" + (noCoverage.length ? "选中但无有效积分数据的日期为 " + noCoverage.join("、") + "。" : ""),
  }, {
    title: "回收收益与工况", text: "行驶回收 " + n(s.regenKwh, " kWh") + "，占累计放电 " + pct(s.regenContributionPct) +
      (speedZone?.regenKwh ? "。回收电量最高的车速区间为 " + speedZone.label + " km/h（" + pct(speedZone.sharePct) + "）" : "") +
      (topMode?.regenKwh ? "，主要踏板工况为" + topMode.label + "（" + pct(topMode.sharePct) + "）" : "") + "。",
  }];
  if (s.totalRegenSamples > 0) findings.push({ title: "峰值样本", text: s.peakRegenAt + " 在 " + n(s.peakRegenSpeedKmh, " km/h") +
    " 时达到 " + n(s.peakRegenPowerKw, " kW") + "，对应电流 " + n(s.peakRegenCurrentA, " A") + "。" });
  if (bestTrip) findings.push({ title: "重点行程与长途对照", text: bestTrip.date + " " + bestTrip.window + " 的贡献率最高，为 "
    + pct(bestTrip.contributionPct) + "，回收 " + n(bestTrip.regenKwh, " kWh")
    + (highMileageTrip && highMileageTrip !== bestTrip ? "。最长行程 " + highMileageTrip.date + " " + highMileageTrip.window +
      " 行驶 " + n(highMileageTrip.mileageKm, " km") + "，贡献率 " + pct(highMileageTrip.contributionPct) : "") + "。" });
  const discrepancy=peak(observedReconciliation,r=>Math.abs(r.detailNetEnergyKwh-r.platformEnergyKwh!));
  if(discrepancy && Math.abs(discrepancy.detailNetEnergyKwh-discrepancy.platformEnergyKwh!)>=0.01){
    findings.push({title:"优先复核日期",text:discrepancy.date+" 的净能耗差异最大。逐秒积分 "+n(discrepancy.detailNetEnergyKwh," kWh")+
      "，平台日报 "+n(discrepancy.platformEnergyKwh," kWh")+"，相差 "+n(Math.abs(discrepancy.detailNetEnergyKwh-discrepancy.platformEnergyKwh!)," kWh")+
      "。建议对照当日有效样本、缺口及积分边界。"});
  }
  findings.push({ title: "与平台日报对账", text: observedReconciliation.length
    ? "有 " + observedReconciliation.length + " 天可对账。逐日净能耗绝对误差累计为 "
      + n(errorSum, " kWh") + "，严格不补帧口径为 " + n(strictErrorSum, " kWh") + "。"
    : "所选日期暂无明细与平台能耗的可比日。" });
  const speedTime = regen.speedTimeDays?.filter(a => good(a.date)) ?? [];
  const binTotal = (key: "drivingSeconds" | "regenSeconds") =>
    Array.from({ length: Math.max(0, ...speedTime.map(day => day[key].length)) }, (_, i) =>
      speedTime.reduce((sum, day) => sum + (day[key][i] ?? 0), 0));
  const driving = binTotal("drivingSeconds"), recovering = binTotal("regenSeconds");
  const endIndex = driving.findLastIndex((value, i) => value > 0 || (recovering[i] ?? 0) > 0) + 1;
  const speedLabels = Array.from({ length: endIndex }, (_, i) => i === 40 ? "200+" : i * 5 + "–" + (i * 5 + 5));
  const share = (values: number[]) => {
    const sum = values.reduce((a, b) => a + b, 0);
    return values.slice(0, endIndex).map(v => sum ? v * 100 / sum : null);
  };
  const figures: ReportFigure[] = [
    ...dateGroups(regen.overviewDays ?? [], 3).map((items): ReportFigure => ({
      kind: "overview", title: "日内车速与 SOC · " + items.map(d => d.date.slice(5)).join("、"), days: items,
      caption: "按真实时刻排列三分钟桶。车速取桶内最高有效值，SOC 取桶内最后有效值，灰色标记出现全空帧的时间桶。",
    })),
    chart("每日五态时间构成", "累计样本覆盖时长。全空样本单列，供排查设备未就绪或停机。", "分钟", "stacked", time.map(t => t.date), [
      ["行驶", time.map(t => t.drivingMin)], ["充电", time.map(t => t.chargingMin)], ["驻车带电", time.map(t => t.parkedActiveMin)],
      ["全空候选", time.map(t => t.onlyMainPowerOffMin)], ["其他", time.map(t => t.otherMin)],
    ]),
    chart("逐日能量平衡与平台对账", "行驶放电与驻车放电之和减去回收量得到净能耗。平台对照缺失处留空。", "kWh", "bar", label, [
      ["行驶放电", days.map(d => good(d.date) ? d.drivingDischargeKwh : null)], ["驻车放电", days.map(d => good(d.date) ? d.parkedDischargeKwh : null)],
      ["回收", days.map(d => good(d.date) ? d.regenKwh : null)], ["净能耗", days.map(d => good(d.date) ? d.netEnergyKwh : null)],
      ["平台能耗", days.map(d => recon.find(r => r.date === d.date)?.platformEnergyKwh ?? null)],
    ]),
    chart("含回收与假设无回收的百公里电耗", "仅展示可积分且里程超过 0.5 km 的记录。假设只移除回收项，保留实际放电。", "kWh/100 km", "bar", [...label, "合计"], [
      ["含回收", [...days.map(d => d.mileageKm > 0.5 && good(d.date) ? d.ecWithRegen : null), s.mileageKm > 0.5 ? s.ecWithRegen : null]],
      ["无回收", [...days.map(d => d.mileageKm > 0.5 && good(d.date) ? d.ecWithoutRegen : null), s.mileageKm > 0.5 ? s.ecWithoutRegen : null]],
    ]),
    chart("车速分档回收量", "比较各车速段的回收电量，实际贡献率按总放电计算。", "kWh", "bar", buckets.map(b => b.label), [["回收", buckets.map(b => b.regenKwh)]]),
    chart("车速分布按时长加权", "行驶和回收各自以其样本时长为分母。分档间隔 5 km/h。", "%", "line", speedLabels,
      [["行驶时长占比", share(driving)], ["回收时长占比", share(recovering)]]),
    chart("踏板工况回收构成", "比较制动、带油门和滑行工况的回收量。", "kWh", "stacked", label, pedals.map((p, i) => [p.label, days.map(d => good(d.date) ? d.pedalKwh?.[i] ?? null : null)])),
    ...dateGroups(days.filter(d => d.hours?.length), 12).flatMap((items): ReportFigure[] => [
      { kind: "heatmap", title: "逐小时回收电量", days: items, metric: "regenKwh", caption: "灰格无可积样本，白格 0 表示收到有效数据且无回收。" },
      { kind: "heatmap", title: "逐小时净能耗", days: items, metric: "netEnergyKwh", caption: "负值表示当小时回收大于放电。灰格表示无数据。" },
    ]),
    { kind: "scatter", title: "回收功率与车速", caption: "颜色区分踏板工况，曲线表示 5 km/h 分箱均值。散点抽样展示，共 " +
      n(s.totalRegenSamples, " 个原始回收样本") + "。", dots: regen.scatterDots ?? [], curve: regen.scatterCurve ?? [] },
    chart("充电窗口容量估算", "单窗容量为充入电量除以 SOC 升幅。统计量为总充入电量除以累计 SOC 升幅。", "kWh", "bar",
      slots.map(w => w.date.slice(5) + " " + w.startTime), [["估算容量", slots.map(w => w.estimatedCapacityKwh)]]),
  ];
  return {
    title, scope: scope + " · " + s.plateNo + (chosen.length ? " · 指定 " + chosen.length + " 天" : ""),
    metrics: [["累计里程", n(s.mileageKm, " km")], ["净能耗", n(s.netEnergyKwh, " kWh")],
      ["回收电量", n(s.regenKwh, " kWh")], ["回收贡献率", pct(s.regenContributionPct)], ["峰值功率", n(s.peakRegenPowerKw, " kW")]],
    findings,
    sections: [
      { title: "每日运行、收益与能量分布", figures, tables: [
        table("每日行程与能量平衡", ["日期", "里程 km", "行驶 min", "起停", "行驶放电", "驻车放电", "回收", "净能耗", "充电", "贡献率"], days.map(d => [
          d.date, d.mileageKm, d.drivingRawMin, d.stopStarts, good(d.date) ? d.drivingDischargeKwh : null,
          good(d.date) ? d.parkedDischargeKwh : null, good(d.date) ? d.regenKwh : null, good(d.date) ? d.netEnergyKwh : null,
          good(d.date) ? d.chargeKwh : null, good(d.date) ? pct(d.regenContributionPct) : null,
        ]), "电量单位为 kWh。"),
        table("回收收益", ["指标", "结果"], [
          ["含回收／无回收电耗", s.mileageKm > 0.5 ? n(s.ecWithRegen) + " / " + n(s.ecWithoutRegen, " kWh/100 km") : "—"],
          ["等效续航", s.mileageKm > 0.5 && s.netEnergyKwh > 0 ? n(s.equivalentRangeKm, " km") : "—"],
          ["电价／估算节费", s.electricityPrice == null ? "待填电价" : n(s.electricityPrice, " 元/kWh") + " / " + n(s.savedCostYuan, " 元")],
          ["估算电池容量／铭牌值", n(s.estimatedCapacityKwh, " kWh") + " / " + n(s.ratedBatteryKwh, " kWh")],
        ], s.capacityRangeText || undefined, [49, 51]),
        ...dateGroups(observed, 7).flatMap(batch => {
          const dates = batch.map(day => day.date.slice(5));
          const groupRows = (value: (d: Daily, i: number) => number | undefined, rows: typeof buckets) =>
            rows.map((row, i) => [row.label, ...batch.map(day => value(day, i)), row.regenKwh, pct(row.sharePct), row.avgPowerKw]);
          const headers = ["区间或工况", ...dates, "合计 kWh", "回收量占比", "均功率 kW"];
          return [
            table("分日分车速区间回收", headers, groupRows((d, i) => d.speedBucketKwh?.[i], buckets), "各日期列为累计回收电量，单位 kWh。"),
            table("分日分踏板工况回收", headers, groupRows((d, i) => d.pedalKwh?.[i], pedals), "各日期列为累计回收电量，单位 kWh。"),
          ];
        }),
      ] },
      { title: "重点行程与充电窗口", tables: [
        table("有效行程", ["日期", "行程／时段", "里程 km", "均速 km/h", "工况", "回收 kWh", "净能耗 kWh", "贡献率", "等效 km"],
          [...trips].sort((a, b) => b.contributionPct - a.contributionPct).map(t => [t.date, t.label + " " + t.window, t.mileageKm, t.avgSpeedKmh, t.regime, t.regenKwh, t.netEnergyKwh, pct(t.contributionPct), t.equivalentRangeKm]),
          "按回收贡献率排序。有效行程 " + s.validTripCount + " 段，排除微行程 " + s.microTripCount + " 段。", [13, 16, 10, 12, 12, 10, 11, 8, 8]),
        table("充电窗口与容量反推", ["日期", "开始至结束", "充入 kWh", "SOC 起止", "容量 kWh", "峰值 kW"],
          slots.map(w => [w.date, w.startTime + " 至 " + w.endTime, w.chargeKwh, n(w.startSoc, "%") + " 至 " + n(w.endSoc, "%"), w.estimatedCapacityKwh, w.peakPowerKw]), "反推值为运行估算。"),
      ] },
      { title: "数据质量、敏感性与平台对账", tables: [
        table("明细与平台日报并列", ["日期", "里程 km", "净能耗 kWh", "能耗差 kWh", "相对差", "充电 kWh", "时长 min"],
          recon.map(r => [r.date, n(r.detailMileageKm) + " / " + n(r.platformMileageKm), n(good(r.date) ? r.detailNetEnergyKwh : null) + " / " + n(r.platformEnergyKwh),
            good(r.date) ? r.energyDeltaKwh : null, good(r.date) && r.energyDeltaKwh != null && r.platformEnergyKwh != null && r.platformEnergyKwh !== 0 ?
              pct(100 * r.energyDeltaKwh / Math.abs(r.platformEnergyKwh)) : null, n(good(r.date) ? r.detailChargeKwh : null) + " / " + n(r.platformChargeKwh),
            n(r.detailDrivingMin) + " / " + n(r.platformDrivingMin)]), "每格顺序为逐秒明细／平台数据。缺值及分母为零的相对差显示为 —。"),
        table("严格口径与主口径", ["日期", "净能耗 严格／主", "回收 严格／主", "充电 严格／主"],
          observed.map(d => [d.date, n(d.strictNetEnergyKwh) + " / " + n(d.netEnergyKwh), n(d.strictRegenKwh) + " / " + n(d.regenKwh),
            n(d.strictChargeKwh) + " / " + n(d.chargeKwh)]), "电量单位为 kWh。"),
        table("逐秒信号质量", ["日期", "总行数", "原始有效", "补齐后有效", "电压瞬态", "电流瞬态", "全空行", "长空段", "短空段", "行驶缺压"], quality.map(q =>
          [q.date, q.totalRows, q.validRawRows, q.filledValidRows, q.startupTransientsV, q.startupTransientsI, q.offEquipmentRows, q.longEmptySegments, q.shortDropSegments, q.missingVoltInMotionRows]),
          "原始有效表示车速、电压、电流三项均有效。全空帧支持数据质量排查。"),
      ] },
    ],
    methods: [
      "数据源为整车控制器逐秒归档（北京时间）和平台能耗、充电日报。主口径将电压、电流与采样时长相乘后积分，单段最多计 2 秒。",
      "行驶负电流且未标记充电计回收，静止负电流计驻车充电。净能耗为放电减行驶回收。严格口径直接使用有效原始帧，主口径允许近邻前向保持。",
      "电压 100–1000 V，电流 −1000–1000 A，车速 0–200 km/h。6553.5 V 与 5553.5 A 按无效瞬态过滤。车速及行驶时长按原始有效车速统计。",
      "相邻行驶样本间隔超过 180 秒分段。低于 0.1 km 或 1 分钟的片段归为微行程。充电容量估算采用至少 1 kWh 且 SOC 升幅至少 3 个百分点的窗口。",
    ],
  };
}

export function buildReportEvidence(report: VehicleProfileReport, template: ReportTemplateKind): ReportEvidence | null {
  let scope = report.from + " 至 " + report.to + " · 北京时间 · " + report.vehicleCount + " 辆";
  if (report.generatedAt && Number.isFinite(Date.parse(report.generatedAt))) {
    scope += " · 出具 " + beijingDate(new Date(report.generatedAt));
  }
  if (template === "vcu_data_quality") {
    const quality = buildDataQualityEvidence(report.dataQuality);
    return {
      title: VCU_DATA_QUALITY_TITLE,
      scope,
      metrics: [],
      findings: quality ? [quality.finding] : [{ title: "核查结果", text: "当前报告未取得完整性分析结果。" }],
      sections: quality ? [quality.section] : [],
      methods: quality?.methods ?? [],
    };
  }
  let evidence: ReportEvidence | null = null;
  if (template === "fault_vcu" && report.faultReport) evidence = faultEvidence(report, report.faultReport, scope);
  if (template === "fleet_ops" && report.fleetOps) evidence = fleetEvidence(report.fleetOps, scope);
  if (template === "regen_trip" && report.regenReport) evidence = regenEvidence(report.regenReport, scope, report.from, report.to);
  return evidence;
}

export const VCU_DATA_QUALITY_TITLE = "整车控制器数据完整性";

/** 网页和各导出格式共用计数、分类、原始端点及覆盖提示。 */
export function buildDataQualityEvidence(quality?: VcuDataQuality) {
  if (!quality) return null;
  if (!quality.checkedVehicles || !quality.days.some(day => day.records > 0)) {
    const text = "报告范围内没有可用于核查的已同步整车控制器原始明细，数据完整性待核查。";
    return { finding: { title: VCU_DATA_QUALITY_TITLE, text }, section: { title: VCU_DATA_QUALITY_TITLE, note: text } as EvidenceSection, methods: [] };
  }
  const sum = (key: "packetGaps" | "runningPacketGaps" | "signalGaps" | "vehiclesWithoutDcdc") =>
    quality.days.reduce((total, day) => total + day[key], 0);
  const packetGaps = sum("packetGaps");
  const runningGaps = sum("runningPacketGaps");
  const signalGaps = sum("signalGaps");
  const missingDcdc = sum("vehiclesWithoutDcdc");
  const coverage = `已逐秒核查 ${quality.checkedVehicles}/${quality.requestedVehicles} 辆，` +
    `${quality.vehiclesWithArchive} 辆有原站整车控制器归档。` +
    (quality.checkedVehicles < quality.vehiclesWithArchive ? "大范围报告只核查部分已归档车辆。" : "");
  const biggest = quality.gaps.find(gap => gap.kind === "RUNNING_PACKET");
  const summary = `相邻报文间隔至少 ${quality.thresholdSeconds} 秒的缺口有 ${packetGaps} 处，` +
    `其中 ${runningGaps} 处两端 DC/DC 均为运行。两次运行状态之间仍有报文但状态缺失的区间有 ${signalGaps} 处，` +
    `有报文但全日未见 DC/DC 状态共 ${missingDcdc} 车日。`;
  const longest = biggest ? `最长的双端运行缺口在 ${biggest.vehicle}，${biggest.from} 至 ${biggest.to}（${formatDurationZh(biggest.seconds)}）。` : "";
  const shown = quality.gaps.length;
  const detailNote = shown < packetGaps + signalGaps ? `下表按类型列出最长的 ${shown} 处，逐日计数包含全部缺口。` : undefined;
  const labels = { RUNNING_PACKET: "双端运行 · 无报文", PACKET: "无报文", RUNNING_SIGNAL: "双端运行 · 有报文缺状态" };
  const section: EvidenceSection = {
    title: VCU_DATA_QUALITY_TITLE,
    note: coverage + summary,
    figures: [
      chart("逐日整车控制器报文与 DC/DC 状态覆盖", "按核查车辆汇总。状态覆盖统计原始报文中记录了 S0101010007 的秒数。",
        "秒", "bar", quality.days.map(day => day.date.slice(5)), [
          ["报文记录", quality.days.map(day => day.records)],
          ["有 DC/DC 状态", quality.days.map(day => day.dcdcPresent)],
        ]),
    ],
    tables: [
      table("逐日完整性", ["日期", "报文秒数", "DC/DC 有值", "运行", "停机", "无报文车辆", "有报文无状态车辆", "报文缺口", "双端运行缺口", "有报文缺状态区间"],
        quality.days.map(day => [day.date, day.records, day.dcdcPresent, day.running, day.stopped, day.vehiclesWithoutRecords,
          day.vehiclesWithoutDcdc, day.packetGaps, day.runningPacketGaps, day.signalGaps])),
      ...(quality.missingDays.length ? [table("未观测到 DC/DC 状态的日期", ["车辆", "日期", "报文秒数", "观测结果"],
        quality.missingDays.map(day => [day.vehicle, day.date, day.records, day.records ? "有报文，DC/DC 状态全空" : "没有已同步报文"]))] : []),
      ...(shown ? [table("报文与状态缺口明细", ["车辆", "类别", "前一观测时间", "后一观测时间", "间隔", "前端状态", "后端状态", "中间缺状态的报文秒数"],
        quality.gaps.map(gap => [gap.vehicle, labels[gap.kind], gap.from, gap.to, formatDurationZh(gap.seconds),
          gap.before ?? "未记录", gap.after ?? "未记录", gap.recordsWithoutSignal]), detailNote, [1, 1.4, 1.45, 1.45, 0.95, 0.8, 0.8, 1])] : []),
    ],
  };
  return {
    finding: { title: VCU_DATA_QUALITY_TITLE, text: coverage + summary + longest },
    section,
    methods: [
      `数据完整性使用已同步的原 G-BOS 整车控制器逐秒明细。同车同秒合并，缺口按后一端点的北京时间归日。相邻报文间隔达到 ${quality.thresholdSeconds} 秒即记为报文缺口。`,
      "DC/DC 状态使用 S0101010007。两次运行之间若仍有报文但该状态缺失，单列状态缺失区间，可能与报文缺口重叠。空值保留为未记录，缺口期间的设备状态和中断原因待核查。",
    ],
  };
}

function escapeCell(text: string) {
  return text.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replace(/\r?\n/g, " ");
}

export function evidenceMarkdown(evidence: ReportEvidence) {
  const lines = ["# " + evidence.title, "", evidence.scope, "", "## 核心结论", ""];
  for (const [key, value] of evidence.metrics) lines.push("- " + key + " " + value);
  lines.push("");
  for (const item of evidence.findings) lines.push("**" + item.title + "**", "", item.text, "");
  lines.push(...evidenceSectionsMarkdown(evidence.sections));
  lines.push("## 数据来源与计算口径", "", ...evidence.methods.map(text => "- " + text));
  return lines.join("\n");
}

export function evidenceSectionsMarkdown(sections: EvidenceSection[]) {
  const lines: string[] = [];
  for (const section of sections) {
    lines.push("## " + section.title, "", ...(section.note ? [section.note, ""] : []));
    for (const item of section.figures ?? []) lines.push("- " + item.title + " · " + item.caption);
    for (const item of section.tables ?? []) {
      lines.push("", "### " + item.title, "", ...(item.note ? [item.note, ""] : []));
      if (!item.rows.length) { lines.push("当前范围无记录。"); continue; }
      const row = (columns: Value[]) => "| " + columns.map(x => escapeCell(evidenceValue(x))).join(" | ") + " |";
      lines.push(row(item.headers), row(item.headers.map(() => "---")), ...item.rows.map(row));
    }
    lines.push("");
  }
  return lines;
}
