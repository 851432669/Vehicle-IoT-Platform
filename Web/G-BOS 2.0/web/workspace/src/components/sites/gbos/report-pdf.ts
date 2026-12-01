import type { AiReportInsights } from "@/server/ai/report-analyzer";
import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import { paintReportChart, reportCharts, REPORT_CHART_COLOR, type ReportChart } from "./report-charts";

const WIDTH = 1120;
const HEIGHT = 1584;
const FONT = "'Microsoft YaHei', 'PingFang SC', sans-serif";
const INK = "#172c2a";
const MUTED = "#526561";
const GREEN = "#136c58";
const RED = "#aa3b2b";

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size = 22, color = INK) {
  ctx.font = `${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, WIDTH - x - 66);
}

function paragraph(ctx: CanvasRenderingContext2D, text: string, y: number, color = INK) {
  ctx.font = `22px ${FONT}`;
  let line = "";
  for (const char of text) {
    if (ctx.measureText(line + char).width > 980) {
      label(ctx, line, 68, y, 22, color);
      line = "";
      y += 34;
    }
    line += char;
  }
  if (line) label(ctx, line, 68, y, 22, color);
  return y + 48;
}

function reportPage(report: VehicleProfileReport, title: string, section: string, page: number) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法创建报告画布");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = REPORT_CHART_COLOR.panel;
  ctx.fillRect(0, 0, WIDTH, 182);
  label(ctx, "G-BOS 车联网  /  " + section, 68, 55, 20, REPORT_CHART_COLOR.coral);
  label(ctx, title, 68, 107, 37, "#ffffff");
  label(ctx, `${report.from} 至 ${report.to} · 北京时间 · ${report.vehicleCount} 辆车`, 68, 151, 20, REPORT_CHART_COLOR.muted);
  label(ctx, "G-BOS · 车辆图文报告", 68, 1532, 18, MUTED);
  label(ctx, `${page} / 3`, 984, 1532, 18, MUTED);
  return { canvas, ctx };
}

function diagnosticPage(report: VehicleProfileReport, title: string, insights: AiReportInsights | null) {
  const { canvas, ctx } = reportPage(report, title, "重点结论", 1);
  const s = report.summary;
  label(ctx, "数据覆盖", 68, 240, 28);
  const metrics = [
    ["有效定位 · 点", s.totalPoints],
    ["报警 · 条", s.totalAlarms],
    ["故障 · 条", s.totalFaults],
    ["待处置 · 条", s.unprocessedAlarms],
  ] as const;
  for (const [index, [name, quantity]] of metrics.entries()) {
    const x = 68 + index * 248;
    ctx.fillStyle = "#f2eff6";
    ctx.fillRect(x, 270, 232, 106);
    label(ctx, name, x + 18, 306, 20, MUTED);
    label(ctx, quantity?.toLocaleString("zh-CN") ?? "—", x + 18, 351, 32);
  }
  label(ctx, "优先关注", 68, 455, 28);
  let y = paragraph(ctx, insights?.executiveSummary || report.highlights[0] || "当前暂无诊断结论。", 507);
  y = paragraph(ctx, insights?.riskForecast || "趋势结论见下一页。", y, MUTED);
  for (const item of insights?.actionPlan.slice(0, 3) || []) {
    y = paragraph(ctx, `${item.priority}  ${item.target} · ${item.action}`, y, item.priority === "P0" ? RED : GREEN);
  }
  const chartY = Math.max(y + 43, 780);
  chartCard(ctx, reportCharts(report).faults, chartY - 22);
  for (const [index, fault] of (insights?.faultDiagnostics || []).slice(0, 3).entries()) {
    label(ctx, `${fault.faultCode}  ${fault.eventType}  ·  ${fault.protocolRef}`, 68, chartY + 295 + index * 32, 20, MUTED);
  }
  return canvas;
}

function chartCard(ctx: CanvasRenderingContext2D, chart: ReportChart, y: number) {
  paintReportChart(ctx, chart, 68, y, 984, 260, -1, 1.45);
}

function operationalPage(report: VehicleProfileReport, title: string) {
  const { canvas, ctx } = reportPage(report, title, "运营与安全", 2);
  const charts = reportCharts(report);
  chartCard(ctx, charts.mileage, 229);
  chartCard(ctx, charts.speed, 511);
  chartCard(ctx, charts.dailyAlarms, 793);
  paintReportChart(ctx, charts.hourlySamples, 68, 1075, 480, 260, -1, 1.35);
  paintReportChart(ctx, charts.hourlyAlarms, 572, 1075, 480, 260, -1, 1.35);
  return canvas;
}

function detailPage(report: VehicleProfileReport, title: string) {
  const { canvas, ctx } = reportPage(report, title, "车辆与信号", 3);
  const subsystem = report.subsystemAnalysis;
  const charts = reportCharts(report);
  chartCard(ctx, charts.speedBuckets, 229);
  chartCard(ctx, charts.vehicleAlarms, 511);
  const coverage = subsystem?.targetVehicleCount !== undefined
    ? ` · 覆盖 ${subsystem.sampledVehicleCount ?? 0}/${subsystem.targetVehicleCount} 辆`
    : "";
  label(ctx, `子系统采样 · ${subsystem?.system || "未选"} · ${subsystem?.sampleCount ?? 0} 条${coverage}`, 68, 825, 25);
  let y = 873;
  for (const signal of subsystem?.numericSignals.slice(0, 4) || []) {
    y = paragraph(ctx, `${signal.field}    最低 ${signal.min}  ·  最高 ${signal.max}  ·  平均 ${signal.avg} ${signal.unit || ""}`, y);
  }
  const focused = subsystem?.focusedSignal;
  const numeric = (focused?.points || []).filter(point => typeof point.value === "number");
  if (focused && numeric.length && new Set(numeric.map(point => point.vehicleId)).size === 1) {
    const stride = Math.max(1, Math.ceil(numeric.length / 12));
    const timeLabel = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    });
    const points = numeric.filter((_, i) => i % stride === 0);
    chartCard(ctx, {
      title: focused.field,
      unit: focused.definition?.unit || "",
      labels: points.map(point => /(?:Z|[+-]\d{2}:\d{2})$/.test(point.time) && Number.isFinite(Date.parse(point.time))
        ? timeLabel.format(new Date(point.time)) : point.time.slice(11, 19)),
      kind: "line",
      series: [{ name: "采样值", color: REPORT_CHART_COLOR.teal, values: points.map(point => Number(point.value)) }],
    }, 1170);
  } else if (focused) {
    paragraph(ctx, `${focused.field} · ${focused.points.length} 条时间记录，完整明细可在报告页查看。`, 1210, MUTED);
  }
  return canvas;
}

/** 将按 A4 排版的 JPEG 页面封装为可直接下载的 PDF，保留中文与图形。 */
export function encodeReportPdf(pages: { bytes: Uint8Array<ArrayBuffer>; width: number; height: number }[]) {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const offsets = [0];
  let length = 0;
  function append(content: string | Uint8Array<ArrayBuffer>) {
    const bytes = typeof content === "string" ? encoder.encode(content) : content;
    chunks.push(bytes);
    length += bytes.byteLength;
  }
  function object(id: number, content: string, stream?: Uint8Array<ArrayBuffer>) {
    offsets[id] = length;
    append(`${id} 0 obj\n${content}`);
    if (stream) {
      append("\nstream\n");
      append(stream);
      append("\nendstream");
    }
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  for (const [i, page] of pages.entries()) {
    const pageId = 3 + i * 3;
    const imageId = pageId + 1;
    const streamId = pageId + 2;
    object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /PageImage ${imageId} 0 R >> >> /Contents ${streamId} 0 R >>`);
    object(imageId, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.byteLength} >>`, page.bytes);
    const paint = encoder.encode("q\n595.28 0 0 841.89 0 0 cm\n/PageImage Do\nQ\n");
    object(streamId, `<< /Length ${paint.byteLength} >>`, paint);
  }
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, "0")} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

export async function buildReportPdf(report: VehicleProfileReport, title: string, insights: AiReportInsights | null) {
  await document.fonts.ready;
  const canvases = [diagnosticPage(report, title, insights), operationalPage(report, title), detailPage(report, title)];
  const pages = await Promise.all(canvases.map(async canvas => {
    const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error("报告页面渲染失败")), "image/jpeg", 0.92,
    ));
    return { bytes: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height };
  }));
  return encodeReportPdf(pages);
}
