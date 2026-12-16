import type { AiReportInsights } from "@/server/ai/report-analyzer";
import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import { paintReportChart, reportCharts, REPORT_CHART_COLOR, type ReportChart } from "./report-charts";
import { buildReportEvidence, evidenceValue, type EvidenceTable, type ReportEvidence } from "./report-evidence";
import { paintEvidenceFigure, reportFigureHeight } from "./report-figures";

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
    ["运行与遥测 · 条", s.operationSamples ?? s.totalPoints],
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
  if (focused && numeric.length) {
    const primaryVid = [...new Set(numeric.map(point => point.vehicleId))]
      .sort((a, b) => numeric.filter(p => p.vehicleId === b).length - numeric.filter(p => p.vehicleId === a).length)[0];
    const primaryPts = numeric.filter(p => p.vehicleId === primaryVid);
    if (primaryPts.length > 1) {
      const targetBuckets = 16;
      const points: typeof primaryPts = [];
      if (primaryPts.length <= targetBuckets * 2) {
        points.push(...primaryPts);
      } else {
        const step = primaryPts.length / targetBuckets;
        for (let b = 0; b < targetBuckets; b++) {
          const s = Math.floor(b * step);
          const e = Math.min(primaryPts.length, Math.floor((b + 1) * step));
          if (s >= e) continue;
          let minIdx = s, maxIdx = s;
          for (let k = s + 1; k < e; k++) {
            if (Number(primaryPts[k].value) < Number(primaryPts[minIdx].value)) minIdx = k;
            if (Number(primaryPts[k].value) > Number(primaryPts[maxIdx].value)) maxIdx = k;
          }
          if (minIdx === maxIdx) points.push(primaryPts[minIdx]);
          else if (minIdx < maxIdx) points.push(primaryPts[minIdx], primaryPts[maxIdx]);
          else points.push(primaryPts[maxIdx], primaryPts[minIdx]);
        }
      }
      const timeLabel = new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
      });
      chartCard(ctx, {
        title: focused.field,
        unit: focused.definition?.unit || "",
        labels: points.map(point => /(?:Z|[+-]\d{2}:\d{2})$/.test(point.time) && Number.isFinite(Date.parse(point.time))
          ? timeLabel.format(new Date(point.time)) : point.time.slice(11, 19)),
        kind: "line",
        series: [{ name: primaryPts[0]?.plateNo || "采样值", color: REPORT_CHART_COLOR.teal, values: points.map(point => Number(point.value)) }],
      }, 1170);
    } else {
      paragraph(ctx, `${focused.field} · ${focused.points.length} 条时间记录，完整明细可在报告页查看。`, 1210, MUTED);
    }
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

function wrap(ctx: CanvasRenderingContext2D, value: string, width: number, size: number, bold = false) {
  ctx.font = (bold ? "600 " : "") + size + "px " + FONT;
  return value.split("\n").flatMap(fragment => {
    const out: string[] = [];
    let line = "";
    for (const character of fragment) {
      if (line && ctx.measureText(line + character).width > width) {
        out.push(line);
        line = "";
      }
      line += character;
    }
    return [...out, line];
  });
}

async function jpegPage(canvas: HTMLCanvasElement) {
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("报告页面渲染失败")), "image/jpeg", 0.94,
  ));
  return { bytes: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height };
}

function evidencePage(evidence: ReportEvidence, number: number, continued: string) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法创建报告画布");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const header = ctx.createLinearGradient(58, 45, WIDTH - 58, 173);
  header.addColorStop(0, "#12304a");
  header.addColorStop(1, "#245787");
  ctx.fillStyle = header;
  ctx.beginPath();
  ctx.roundRect(54, 44, WIDTH - 108, 139, 12);
  ctx.fill();
  label(ctx, evidence.title, 80, 99, 37, "#fff");
  const scope = wrap(ctx, evidence.scope, 950, 18);
  scope.slice(0, 2).forEach((line, i) => label(ctx, line, 80, 132 + i * 24, 18, "#e0edf9"));
  if (continued) label(ctx, continued, 62, 214, 18, "#245787");
  ctx.fillStyle = "#d7e1ea";
  ctx.fillRect(62, 1500, WIDTH - 124, 1);
  label(ctx, "G-BOS  车辆专题报告", 62, 1534, 16, MUTED);
  label(ctx, String(number), WIDTH - 105, 1534, 16, MUTED);
  return { canvas, ctx };
}

export async function buildEvidencePdf(evidence:ReportEvidence){
  await document.fonts.ready;
  return encodeReportPdf(await evidencePages(evidence));
}

async function evidencePages(evidence: ReportEvidence) {
  const pages: Awaited<ReturnType<typeof jpegPage>>[] = [];
  let page = evidencePage(evidence, 1, "");
  let y = 213;
  const bottom = 1476, left = 62, width = WIDTH - left * 2;
  const blue = "#164d80";
  let continued = "";
  async function flush() {
    pages.push(await jpegPage(page.canvas));
    page.canvas.width = 1;
    page.canvas.height = 1;
    page = evidencePage(evidence, pages.length + 1, continued);
    y = 244;
  }
  async function reserve(height: number) {
    if (y + height > bottom) await flush();
  }
  async function heading(text: string, size: number, following = 0) {
    await reserve(size + 25 + following);
    label(page.ctx, text, left, y + size, size, blue);
    y += size + 24;
  }
  async function write(value: string, size = 20, color = INK) {
    const gap = size + 9;
    for (const line of wrap(page.ctx, value, width - 3, size)) {
      await reserve(gap);
      label(page.ctx, line, left, y + size, size, color);
      y += gap;
    }
    y += 9;
  }
  async function drawTable(table: EvidenceTable) {
    if (!table.rows.length) {
      await heading(table.title, 20, 36);
      await write(table.note ?? "当前范围无记录。", 16, MUTED);
      return;
    }
    const proportions = table.widths || table.headers.map(() => 1);
    const total = proportions.reduce((sum, unit) => sum + unit, 0);
    const widths = proportions.map(unit => width * unit / total);
    const prepared = (values: (string | number | null | undefined)[], isHeader: boolean) => {
      const size = 16;
      const cells = values.map((cell, i) => wrap(page.ctx, evidenceValue(cell), widths[i] - 16, size, isHeader));
      return { cells, height: 16 + Math.max(1, ...cells.map(c => c.length)) * 24, size };
    };
    const paintRow = (row: ReturnType<typeof prepared>, parity: number, isHeader = false) => {
      const { ctx } = page;
      ctx.fillStyle = isHeader ? "#e2edf7" : parity % 2 ? "#f4f7fa" : "#fff";
      ctx.fillRect(left, y, width, row.height);
      let x = left;
      row.cells.forEach((lines, i) => {
        lines.forEach((line, j) => label(ctx, line, x + 8, y + 25 + j * 24, row.size, isHeader ? blue : INK));
        x += widths[i];
      });
      ctx.fillStyle = "#e1e7ef";
      ctx.fillRect(left, y + row.height - 1, width, 1);
      y += row.height;
    };
    const header = prepared(table.headers, true);
    const first = prepared(table.rows[0], false);
    await heading(table.title, 20, header.height + Math.min(first.height, 180));
    paintRow(header, 0, true);
    for (const [index, value] of table.rows.entries()) {
      const row = index === 0 ? first : prepared(value, false);
      if (y + row.height > bottom) {
        await flush();
        await heading(table.title + "（续）", 20, header.height);
        paintRow(header, 0, true);
      }
      // A long source cell can span multiple pages without clipping.
      let offset = 0;
      const maxLines = Math.max(1, ...row.cells.map(lines => lines.length));
      do {
        const available = Math.max(1, Math.floor((bottom - y - 16) / 24));
        const cells = row.cells.map(lines => lines.slice(offset, offset + available));
        const shown = Math.max(1, ...cells.map(lines => lines.length));
        paintRow({ ...row, cells, height: 16 + shown * 24 }, index);
        offset += shown;
        if (offset < maxLines) {
          await flush();
          await heading(table.title + "（续）", 20, header.height);
          paintRow(header, 0, true);
        }
      } while (offset < maxLines);
    }
    y += 11;
    if (table.note) await write(table.note, 16, MUTED);
  }

  if (evidence.metrics.length) {
    const cardWidth = width / evidence.metrics.length;
    evidence.metrics.forEach(([key, value], i) => {
      const x = left + i * cardWidth;
      page.ctx.fillStyle = "#eff5fa";
      page.ctx.fillRect(x, y, cardWidth - 9, 94);
      wrap(page.ctx, key, cardWidth - 31, 16).forEach((line, index) => label(page.ctx, line, x + 11, y + 26 + index * 18, 16, MUTED));
      wrap(page.ctx, value, cardWidth - 31, 23, true).forEach((line, index) => label(page.ctx, line, x + 11, y + 63 + index * 23, 23, blue));
    });
    y += 122;
  }
  await heading("核心结论", 29, 80);
  for (const item of evidence.findings) {
    await reserve(85);
    await write(item.title, 21, blue);
    await write(item.text, 20);
    y += 9;
  }
  const contents=[...evidence.sections.map(section=>section.title),"数据来源与计算口径"];
  await heading("报告目录", 27, contents.length*38);
  const directory=page;
  const directoryIndex=pages.length;
  const positions:number[]=[];
  const pageNumbers:number[]=[];
  for (const [i,title] of contents.entries()){
    positions.push(y+20);
    await write(String(i+1).padStart(2,"0")+"     "+title,20,blue);
  }
  // Keep the directory canvas until pagination of variable-height tables is complete.
  pages.push({bytes:new Uint8Array(0),width:WIDTH,height:HEIGHT});
  page=evidencePage(evidence,pages.length+1,"");
  y=213;
  for (const section of evidence.sections) {
    continued = section.title;
    const next = section.figures?.[0];
    await heading(section.title, 27, next ? reportFigureHeight(next) + 64 : 220);
    pageNumbers.push(pages.length+1);
    if (section.note) await write(section.note, 18, MUTED);
    for (const figure of section.figures ?? []) {
      const height = reportFigureHeight(figure);
      await reserve(height + 30 + wrap(page.ctx, figure.caption, width - 3, 16).length * 25);
      paintEvidenceFigure(page.ctx, figure, left, y, width);
      y += height + 6;
      await write(figure.caption, 16, MUTED);
      y += 15;
    }
    for (const table of section.tables ?? []) await drawTable(table);
  }
  continued = "数据来源与计算口径";
  await heading(continued, 27, 56);
  pageNumbers.push(pages.length+1);
  for (const [index, method] of evidence.methods.entries()) {
    await write(String(index + 1) + "  " + method, 18, MUTED);
  }
  pages.push(await jpegPage(page.canvas));
  pageNumbers.forEach((n,i)=>label(directory.ctx,"P. "+n,WIDTH-138,positions[i],18,MUTED));
  pages[directoryIndex]=await jpegPage(directory.canvas);
  return pages;
}

export async function buildEvidencePng(evidence: ReportEvidence) {
  await document.fonts.ready;
  const figures = evidence.sections.flatMap(section => section.figures ?? []);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法创建报告画布");
  const width = WIDTH - 124;
  const textLines = (value: string, size: number) => wrap(ctx, value, width, size);
  const lines = [evidence.scope, ...evidence.findings.map(item => item.title + "　" + item.text)].flatMap(value => [...textLines(value, 18), ""]);
  const captions = figures.map(figure => textLines(figure.caption, 17));
  canvas.height = 154 + lines.length * 26 + figures.reduce(
    (sum, figure, i) => sum + reportFigureHeight(figure) + captions[i].length * 24 + 35, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, WIDTH, canvas.height);
  ctx.fillStyle = "#164d80";
  ctx.fillRect(0, 0, WIDTH, 95);
  label(ctx, evidence.title, 62, 61, 32, "#fff");
  let y = 123;
  for (const line of lines) { label(ctx, line, 62, y, 18, INK); y += 26; }
  for (const [i, figure] of figures.entries()) {
    paintEvidenceFigure(ctx, figure, 62, y, width);
    y += reportFigureHeight(figure) + 23;
    for (const line of captions[i]) { label(ctx, line, 62, y, 17, MUTED); y += 24; }
    y += 12;
  }
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error("报告图册生成失败")), "image/png",
  ));
}

export async function buildReportPdf(report: VehicleProfileReport, title: string, insights: AiReportInsights | null) {
  await document.fonts.ready;
  const evidence = buildReportEvidence(report, report.reportTemplate ?? "comprehensive");
  if (evidence) return encodeReportPdf(await evidencePages(evidence));
  const pages = [diagnosticPage(report, title, insights), operationalPage(report, title), detailPage(report, title)];
  return encodeReportPdf(await Promise.all(pages.map(jpegPage)));
}
