import type { VehicleProfileReport } from "./VehicleVisualReportModal";

export const REPORT_CHART_COLOR = {
  coral: "#ff826e",
  violet: "#bca8ff",
  teal: "#70d6c3",
  text: "#f1edf6",
  muted: "#aaa4b7",
  panel: "#201e28",
  border: "#3c3748",
  grid: "#393443",
};

const C = REPORT_CHART_COLOR;
const FONT = "system-ui, 'Microsoft YaHei', 'PingFang SC', sans-serif";
const fmt = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

export interface ReportChart {
  title: string;
  unit: string;
  labels: string[];
  kind: "line" | "bar" | "stacked";
  series: {
    name: string;
    color: string;
    values: (number | null)[];
    dashed?: boolean;
    range?: (readonly [number, number] | null)[];
  }[];
}

const DAYS_MS = 86_400_000;

/** 日轴保留空缺日期，连续曲线只连接实际相邻的观测点。 */
export function calendarLabels(from: string, to: string, includeForecast = false) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const count = Math.round((end - start) / DAYS_MS) + 1;
  return Array.from({ length: count > 0 ? count + (includeForecast ? 7 : 0) : 0 },
    (_, index) => new Date(start + index * DAYS_MS).toISOString().slice(0, 10));
}

export function reportCharts(report: VehicleProfileReport) {
  const forecast = report.prediction?.status === "available" ? report.prediction.next7DaysMileage || [] : [];
  const dayLabels = calendarLabels(report.from, report.to);
  const trendLabels = calendarLabels(report.from, report.to, forecast.length > 0);
  const coverage = new Map((report.mileageCoverage || []).map(day => [day.date, day.vehiclesWithMileage]));
  const history = new Map(report.dailyMileage.filter(day => coverage.get(day.date) !== 0)
    .map(day => [day.date, day.mileage]));
  const predicted = new Map(forecast.map(day => [day.date, day]));
  const speeds = new Map(report.dailySpeed.map(day => [day.date, day]));
  const alarms = new Map((report.dailyAlarms || []).map(day => [day.date, day]));
  const hours = report.hourlyProfile || [];
  const vehicles = [...(report.vehicleRanking || [])].filter(vehicle => vehicle.alarms > 0)
    .sort((a, b) => b.alarms - a.alarms).slice(0, 8);
  const faults = report.faultCodes.slice(0, 8);
  return {
    mileage: {
      title: "每日里程", unit: "km", kind: "line", labels: trendLabels,
      series: [
        { name: "实测", color: C.coral, values: trendLabels.map(day => history.get(day) ?? null) },
        ...(forecast.length ? [{
          name: "预测及区间", color: C.violet, dashed: true,
          values: trendLabels.map(day => predicted.get(day)?.predictedMileage ?? (day === report.to ? history.get(day) ?? null : null)),
          range: trendLabels.map(day => {
            const point = predicted.get(day);
            return point ? [point.lowerBound, point.upperBound] as const : null;
          }),
        }] : []),
      ],
    },
    speed: {
      title: "每日车速", unit: "km/h", kind: "line", labels: dayLabels,
      series: [
        { name: "最高车速", color: C.coral, values: dayLabels.map(day => speeds.get(day)?.maxSpeed ?? null) },
        { name: "平均车速", color: C.teal, values: dayLabels.map(day => speeds.get(day)?.avgSpeed ?? null) },
      ],
    },
    dailyAlarms: {
      title: "每日报警与故障", unit: "条", kind: "bar", labels: dayLabels,
      series: [
        { name: "报警", color: C.coral, values: dayLabels.map(day => alarms.get(day)?.alarms ?? null) },
        { name: "故障", color: C.violet, values: dayLabels.map(day => alarms.get(day)?.faults ?? null) },
      ],
    },
    hourlySamples: {
      title: "分时定位采样", unit: "点", kind: "bar", labels: hours.map(hour => hour.label),
      series: [{ name: "定位", color: C.teal, values: hours.map(hour => hour.points) }],
    },
    hourlyAlarms: {
      title: "分时报警", unit: "条", kind: "bar", labels: hours.map(hour => hour.label),
      series: [{ name: "报警", color: C.coral, values: hours.map(hour => hour.alarms) }],
    },
    speedBuckets: {
      title: "车速区间", unit: "点", kind: "bar", labels: report.speedBuckets.map(bucket => bucket.label),
      series: [{ name: "定位", color: C.violet, values: report.speedBuckets.map(bucket => bucket.count) }],
    },
    vehicleAlarms: {
      title: "报警最多的车辆", unit: "条", kind: "bar", labels: vehicles.map(vehicle => vehicle.plateNo),
      series: [{ name: "报警", color: C.coral, values: vehicles.map(vehicle => vehicle.alarms) }],
    },
    faults: {
      title: "高频故障码", unit: "次", kind: "bar", labels: faults.map(fault => fault.faultCode),
      series: [{ name: "故障", color: C.coral, values: faults.map(fault => fault.occurrences) }],
    },
    faultDurationBuckets: {
      title: "故障持续时长分档", unit: "条", kind: "bar",
      labels: (report.faultReport?.durationBuckets || []).map(b => b.label),
      series: [{ name: "故障条数", color: C.coral, values: (report.faultReport?.durationBuckets || []).map(b => b.count) }],
    },
    faultReportHourly: {
      title: "故障发生时段分布 (0–23时)", unit: "条", kind: "bar",
      labels: (report.faultReport?.hourlyDistribution || []).map(h => h.label),
      series: [{ name: "故障条数", color: C.coral, values: (report.faultReport?.hourlyDistribution || []).map(h => h.count) }],
    },
    fleetDailyEnergy: {
      title: "每日总能耗趋势", unit: "kWh", kind: "bar",
      labels: (report.fleetOps?.dailySeries || []).map(d => d.date),
      series: [{ name: "日能耗", color: C.violet, values: (report.fleetOps?.dailySeries || []).map(d => d.activeVehicles > 0 ? d.energyKwh : null) }],
    },
    fleetDailyEc100km: {
      title: "每日百公里电耗（已屏蔽 <1 km 断点）", unit: "kWh/100km", kind: "line",
      labels: (report.fleetOps?.dailySeries || []).map(d => d.date),
      series: [{ name: "百公里电耗", color: C.teal, values: (report.fleetOps?.dailySeries || []).map(d => d.ec100kmValid ? d.ec100km : null) }],
    },
    regenSpeedBuckets: {
      title: "分车速区间能量回收", unit: "kWh", kind: "bar",
      labels: (report.regenReport?.speedBuckets || []).map(b => b.label),
      series: [{ name: "回收电量", color: C.teal, values: (report.regenReport?.speedBuckets || []).map(b => b.regenKwh) }],
    },
    regenPedalModes: {
      title: "分踏板工况回收构成", unit: "kWh", kind: "bar",
      labels: (report.regenReport?.pedalModes || []).map(p => p.label),
      series: [{ name: "回收电量", color: C.violet, values: (report.regenReport?.pedalModes || []).map(p => p.regenKwh) }],
    },
    regenEcComparison: {
      title: "能量回收对百公里电耗降幅对比", unit: "kWh/100km", kind: "bar",
      labels: (report.regenReport?.dailyTable || []).map(d => d.date),
      series: [
        { name: "假设无回收", color: C.muted, values: (report.regenReport?.dailyTable || []).map(d => d.ecWithoutRegen) },
        { name: "实际(含回收)", color: C.teal, values: (report.regenReport?.dailyTable || []).map(d => d.ecWithRegen) },
      ],
    },
  } satisfies Record<string, ReportChart>;
}

function paintText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, maxWidth?: number) {
  ctx.font = `${size}px ${FONT}`;
  ctx.fillStyle = color;
  if (maxWidth == null) ctx.fillText(text, x, y);
  else ctx.fillText(text, x, y, maxWidth);
}

export function chartDomain(values: number[], kind: ReportChart["kind"], totals: number[] = []) {
  const line = kind === "line";
  const min = Math.min(...values, ...(line ? [] : [0]));
  const max = Math.max(...values, ...totals, ...(line ? [] : [0]));
  const target = Math.max((max - min) / 3, max === min && line ? Math.abs(max) / 20 : 0,
    values.every(Number.isInteger) ? 1 : 0.01);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 2.5, 5, 10].find(n => n * magnitude >= target) ?? 10) * magnitude;
  const lower = line && min === max ? min - step : min;
  const floor = Math.max(min >= 0 ? 0 : -Infinity, Math.floor(lower / step) * step);
  const ceiling = Math.max(Math.ceil(max / step) * step, floor + 3 * step);
  return { floor, ceiling, step };
}

export function previousPointDelta(values: (number | null)[], index: number) {
  const value = values[index];
  if (value == null || !Number.isFinite(value)) return null;
  for (let previous = index - 1; previous >= 0; previous--) {
    const prior = values[previous];
    if (prior != null && Number.isFinite(prior)) return { delta: value - prior, index: previous };
  }
  return null;
}

/** 网页与导出共用刻度、线型、颜色和数值语义。 */
export function paintReportChart(ctx: CanvasRenderingContext2D, chart: ReportChart, x: number, y: number, w: number, h: number, active = -1, zoom = 1, theme: "light" | "dark" = "dark") {
  const C = theme === "light"
    ? { text: "#162d43", muted: "#415568", panel: "#f8fafc", border: "#cbd5e1", grid: "#dbe4ed" }
    : REPORT_CHART_COLOR;
  const left = 56 * zoom;
  const right = w - 20 * zoom;
  const top = 72 * zoom;
  const bottom = h - 34 * zoom;
  const length = chart.labels.length;
  const slot = (right - left) / Math.max(1, length);
  const center = (index: number) => left + (index + 0.5) * slot;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = C.panel;
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, w - 1, h - 1, 11 * zoom);
  ctx.fill();
  ctx.stroke();
  paintText(ctx, chart.title, 16 * zoom, 26 * zoom, 16 * zoom, C.text, w - 32 * zoom);
  let legendX = 16 * zoom;
  for (const series of chart.series) {
    ctx.fillStyle = series.color;
    ctx.beginPath();
    ctx.roundRect(legendX, 43 * zoom, 11 * zoom, 3 * zoom, 1.5 * zoom);
    ctx.fill();
    paintText(ctx, series.name, legendX + 16 * zoom, 48 * zoom, 11 * zoom, C.muted);
    legendX += 27 * zoom + ctx.measureText(series.name).width;
  }
  ctx.textAlign = "right";
  paintText(ctx, chart.unit, right, 48 * zoom, 11 * zoom, C.muted);
  ctx.textAlign = "left";
  const values = chart.series.flatMap(series => [...series.values, ...(series.range || []).flatMap(band => band || [])])
    .filter((value): value is number => value != null && Number.isFinite(value));
  if (!length || !values.length) {
    paintText(ctx, "当前范围暂无记录", 16 * zoom, (top + bottom) / 2, 13 * zoom, C.muted);
    ctx.restore();
    return;
  }
  const totals = chart.kind === "stacked"
    ? chart.labels.map((_, index) => chart.series.reduce((sum, series) => sum + (series.values[index] ?? 0), 0)) : [];
  const { floor, ceiling, step } = chartDomain(values, chart.kind, totals);
  const yPos = (value: number) => bottom - (value - floor) / (ceiling - floor) * (bottom - top);
  for (let i = 0; i <= Math.round((ceiling - floor) / step); i++) {
    const value = floor + i * step;
    const tick = yPos(value);
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    ctx.moveTo(left, tick);
    ctx.lineTo(right, tick);
    ctx.stroke();
    ctx.textAlign = "right";
    paintText(ctx, fmt.format(value), left - 8 * zoom, tick + 4 * zoom, 10 * zoom, C.muted, left - 12 * zoom);
  }
  ctx.textAlign = "center";
  ctx.font = `${10 * zoom}px ${FONT}`;
  let labelEnd = -Infinity;
  chart.labels.forEach((date, index) => {
    const label = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(5) : date;
    const half = ctx.measureText(label).width / 2;
    const x = Math.min(w - half - 4 * zoom, Math.max(half + 4 * zoom, center(index)));
    if (x - half < labelEnd + 10 * zoom) return;
    paintText(ctx, label, x, bottom + 18 * zoom, 10 * zoom, C.muted);
    labelEnd = x + half;
  });
  if (active >= 0 && active < length) {
    ctx.fillStyle = "#ffffff0e";
    ctx.fillRect(left + active * slot, top, slot, bottom - top);
  }
  const stackedBase = Array<number>(length).fill(0);
  const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);
  const missing = chart.labels.map((_, i) => chart.series.every(series => !finite(series.values[i])));
  for (const [i, isMissing] of missing.entries()) {
    if (!isMissing) continue;
    ctx.fillStyle = theme === "dark" ? "#aaa4b72c" : "#64748b28";
    ctx.fillRect(left + i * slot, top, slot, bottom - top);
  }
  for (const [seriesIndex, series] of chart.series.entries()) {
    const valid = (value: number | null): value is number => value != null && Number.isFinite(value);
    if (chart.kind === "bar" || chart.kind === "stacked") {
      const stacked = chart.kind === "stacked";
      const width = Math.min(56 * zoom, slot * 0.68 / (stacked ? 1 : chart.series.length));
      for (const [index, value] of series.values.entries()) {
        if (!valid(value)) continue;
        const barWidth = width * 0.84;
        const leftBar = center(index) + (stacked ? 0 : (seriesIndex - (chart.series.length - 1) / 2) * width) - barWidth / 2;
        if (value === 0) {
          if (!stacked || chart.series.every(series => !series.values[index])) {
            ctx.fillStyle = series.color;
            ctx.fillRect(leftBar, yPos(0) - zoom, barWidth, 2 * zoom);
          }
          continue;
        }
        const base = stacked ? stackedBase[index] : 0;
        const height = Math.abs(yPos(base) - yPos(base + value));
        const barTop = Math.min(yPos(base), yPos(base + value));
        if (stacked) stackedBase[index] += value;
        const radius = stacked ? 0 : Math.min(4 * zoom, width * 0.36, height);
        const fill = ctx.createLinearGradient(0, barTop, 0, barTop + height);
        fill.addColorStop(0, series.color);
        fill.addColorStop(1, `${series.color}82`);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(leftBar, barTop, barWidth, height, [radius, radius, 0, 0]);
        ctx.fill();
      }
      continue;
    }
    const band = (series.range || []).flatMap((value, index) => value?.every(Number.isFinite) ? [{ value, index }] : []);
    if (band.length > 1) {
      ctx.fillStyle = `${series.color}2c`;
      ctx.beginPath();
      for (const point of band) ctx.lineTo(center(point.index), yPos(point.value[1]));
      for (const point of band.toReversed()) ctx.lineTo(center(point.index), yPos(point.value[0]));
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = series.color;
    ctx.lineWidth = 2 * zoom;
    ctx.lineJoin = "round";
    ctx.setLineDash(series.dashed ? [5 * zoom, 4 * zoom] : []);
    ctx.beginPath();
    let previous = false;
    for (const [index, value] of series.values.entries()) {
      if (valid(value)) {
        if (previous) ctx.lineTo(center(index), yPos(value));
        else ctx.moveTo(center(index), yPos(value));
      }
      previous = valid(value);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = series.color;
    for (const [index, value] of series.values.entries()) {
      if (!valid(value)) continue;
      ctx.beginPath();
      ctx.arc(center(index), yPos(value), (index === active ? 4.5 : 2.4) * zoom, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  if (chart.kind === "line" && chart.series.length && chart.series.filter(series => !series.dashed).length === 1) {
    const series = chart.series.find(series => !series.dashed)!;
    const indexes = series.values.flatMap((value, i) => finite(value) ? [i] : []);
    if (indexes.length > 1) {
      const extremum = (compare: (next: number, current: number) => boolean) => indexes.reduce((best, i) =>
        compare(series.values[i]!, series.values[best]!) ? i : best);
      const low = extremum((a, b) => a < b), high = extremum((a, b) => a > b);
      for (const i of new Set([low, high])) {
        const value = series.values[i]!;
        const labelY = yPos(value) < top + 18 * zoom ? yPos(value) + 15 * zoom : yPos(value) - 8 * zoom;
        ctx.textAlign = "center";
        paintText(ctx, fmt.format(value), center(i), labelY, 10 * zoom, C.text);
      }
    }
  }
  ctx.restore();
}
