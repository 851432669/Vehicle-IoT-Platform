import { paintReportChart } from "./report-charts";
import type { ReportFigure } from "./report-evidence";

import {beijingTime} from "./beijing-time";
const ink = "#162d43";
const secondary = "#465d70";
const line = "#dbe4ed";
const blue = "#245ba1";
const purple = "#754bb1";
const f = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

export function reportFigureHeight(figure: ReportFigure) {
  if (figure.kind === "overview") return 75 + 145 * figure.days.length;
  if (figure.kind === "heatmap") return 118 + 29 * figure.days.length;
  return figure.kind === "scatter" ? 330 : 290;
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size = 17, color = ink) {
  ctx.fillStyle = color;
  ctx.font = size + "px 'Microsoft YaHei', sans-serif";
  ctx.fillText(value, x, y);
}

export function paintEvidenceFigure(ctx: CanvasRenderingContext2D, figure: ReportFigure, x: number, y: number, width: number) {
  const height = reportFigureHeight(figure);
  if (figure.kind === "chart") {
    paintReportChart(ctx, figure.chart, x, y, width, height, -1, 1.45, "light");
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = line;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  text(ctx, figure.title, 20, 31, 22);
  if (figure.kind === "signal") {
    signalPlot(ctx,figure,width);
  } else if (figure.kind === "overview") {
    overview(ctx, figure, width);
  } else if (figure.kind === "heatmap") {
    heatmap(ctx, figure, width);
  } else {
    scatter(ctx, figure, width);
  }
  ctx.restore();
}


function signalPlot(ctx:CanvasRenderingContext2D,fig:Extract<ReportFigure,{kind:"signal"}>,width:number){
  const {start,end,track,marker}=fig,m=track.metrics!;
  const x=(at:number)=>128+(width-184)*(at-start)/Math.max(1,end-start);
  const y=(v:number)=>m.max===m.min?145:226-160*(v-m.min)/(m.max-m.min);
  const ticks=track.labels?[...new Set(track.points.map(p=>p[1]))].sort((a,b)=>a-b):[m.min,(m.min+m.max)/2,m.max];
  for(const v of new Set(ticks)){
    ctx.strokeStyle=line;ctx.beginPath();ctx.moveTo(x(start),y(v));ctx.lineTo(x(end),y(v));ctx.stroke();
    ctx.textAlign="right";
    text(ctx,track.labels?.[v]?.slice(0,7)??String(+v.toFixed(3)),116,y(v)+6,15,secondary);
  }
  for(let i=0;i<=4;i++){
    const ms=start+(end-start)*i/4;
    ctx.textAlign=i===4?"right":i===0?"left":"center";
    text(ctx,beijingTime(ms).slice(end-start>=86400000?5:11),x(ms),267,16,secondary);
  }
  ctx.beginPath();
  track.points.forEach(([at,v,l,r],i)=>{
    if(l!=null&&r!=null){ctx.fillStyle="#f8bb493b";ctx.fillRect(x(l),52,x(r)-x(l),188)}
    if(!i||l!=null){ctx.moveTo(x(at),y(v));ctx.lineTo(x(at)+0.3,y(v))}
    else if(track.labels)ctx.lineTo(x(at),y(track.points[i-1][1]));
    ctx.lineTo(x(at),y(v));
  });
  ctx.lineWidth=2;ctx.lineCap="round";ctx.strokeStyle="#08796d";ctx.stroke();
  if(marker!=null){
    ctx.strokeStyle="#c94740";ctx.beginPath();ctx.setLineDash([6,4]);ctx.moveTo(x(marker),48);ctx.lineTo(x(marker),242);ctx.stroke();
  }
  if(!track.labels){
    ctx.beginPath();ctx.arc(x(m.maxAt),y(m.max),5,0,2*Math.PI);ctx.fillStyle=blue;ctx.fill();
    ctx.textAlign="right";text(ctx,"峰值 "+m.max+"   "+beijingTime(m.maxAt).slice(5),width-24,30,17,blue);
  }
}

function overview(ctx: CanvasRenderingContext2D, figure: Extract<ReportFigure, {kind: "overview"}>, width: number) {
  const left = 88, right = width - 80;
  const position = (slot: number) => left + (right - left) * slot / 480;
  text(ctx, "车速 km/h", left, 57, 15, blue);
  text(ctx, "SOC %", left + 126, 57, 15, purple);
  text(ctx, "浅黄 充电", left + 221, 57, 15, "#815507");
  text(ctx, "浅灰 含全空帧", left + 341, 57, 15, secondary);
  for (const [index, day] of figure.days.entries()) {
    const top = 94 + index * 145, bottom = top + 81;
    text(ctx, day.date, left, top - 9, 16);
    const slots = new Map(day.points.map(p => {
      const [hour, minute] = p.time.split(":").map(Number);
      return [Math.floor((hour * 60 + minute) / 3), p] as const;
    }));
    const maximumSpeed = Math.max(20, Math.ceil(Math.max(0, ...day.points.map(p => p.speed)) / 20) * 20);
    const speeds: (number | null)[] = [], soc: (number | null)[] = [];
    for (let i = 0; i < 480; i++) {
      const point = slots.get(i);
      if (point?.charging || point?.offEquipment) {
        ctx.fillStyle = point.charging ? "#fbeab7" : "#e2e8f0";
        ctx.fillRect(position(i), top, position(i + 1) - position(i) + 0.25, 81);
      }
      speeds.push(point?.speed ?? null);
      soc.push(point?.soc ?? null);
    }
    for (let hour = 0; hour <= 24; hour += 4) {
      const x = position(hour * 20);
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      text(ctx, String(hour).padStart(2, "0") + ":00", x - 19, bottom + 19, 13, secondary);
    }
    text(ctx, f.format(maximumSpeed), left - 42, top + 12, 14, blue);
    text(ctx, "0", left - 25, bottom + 4, 14, blue);
    text(ctx, "100", right + 12, top + 12, 14, purple);
    text(ctx, "0", right + 12, bottom + 4, 14, purple);
    const polyline = (values: (number | null)[], max: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let previous = false;
      values.forEach((value, i) => {
        if (value == null) { previous = false; return; }
        const x = position(i + 0.5), y = bottom - 81 * value / max;
        if (previous) ctx.lineTo(x, y);
        else { ctx.moveTo(x, y); ctx.lineTo(x + 1, y); }
        previous = true;
      });
      ctx.stroke();
    };
    polyline(speeds, maximumSpeed, blue);
    polyline(soc, 100, purple);
  }
}

function heatmap(ctx: CanvasRenderingContext2D, figure: Extract<ReportFigure, {kind: "heatmap"}>, width: number) {
  const left = 123;
  const cell = (width - left - 23) / 24;
  const magnitude = Math.max(0.1, ...figure.days.flatMap(day => (day.hours ?? [])
    .filter(h => h.hasData).map(h => Math.abs(h[figure.metric]))));
  for (let hour = 0; hour < 24; hour++) text(ctx, String(hour).padStart(2, "0"), left + hour * cell + 6, 62, 15, secondary);
  for (const [index, day] of figure.days.entries()) {
    const y = 73 + index * 29;
    const byHour = new Map((day.hours || []).map(hour => [hour.hour, hour]));
    text(ctx, day.date.slice(5), 32, y + 20, 16, secondary);
    for (let h = 0; h < 24; h++) {
      const hour = byHour.get(h);
      const value = hour?.hasData ? hour[figure.metric] : null;
      const opacity = value ? 0.15 + Math.abs(value) / magnitude * 0.72 : 0;
      ctx.fillStyle = value == null ? "#dbe2e9" : !value ? "#ffffff"
        : value < 0 ? "rgba(150,72,21," + opacity + ")" : "rgba(12,120,101," + opacity + ")";
      const x = left + h * cell;
      ctx.fillRect(x, y, cell - 2, 27);
      if (value != null) text(ctx, f.format(value), x + 3, y + 18, 13, opacity > 0.6 ? "#ffffff" : ink);
    }
  }
  text(ctx, "北京时间 · kWh   灰色 无数据   0 有有效样本", left, 101 + figure.days.length * 29, 15, secondary);
}

function scatter(ctx: CanvasRenderingContext2D, figure: Extract<ReportFigure, {kind: "scatter"}>, width: number) {
  if (!figure.dots.length && !figure.curve.length) {
    text(ctx, "当前范围没有回收样本", 24, 93, 18, secondary);
    return;
  }
  const left = 83, right = width - 48, top = 91, bottom = 279;
  const maxSpeed = Math.max(20, Math.ceil(Math.max(0, ...figure.dots.map(p => p.speed), ...figure.curve.map(p => p.speedMid)) / 20) * 20);
  const maxPower = Math.max(20, Math.ceil(Math.max(0, ...figure.dots.map(p => p.powerKw), ...figure.curve.map(p => p.avgPowerKw)) / 20) * 20);
  const x = (speed: number) => left + (right - left) * speed / maxSpeed;
  const y = (kw: number) => bottom - (bottom - top) * kw / maxPower;
  for (let i = 0; i <= 4; i++) {
    const v = maxPower * i / 4, speed = maxSpeed * i / 4;
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v));
    ctx.moveTo(x(speed), top); ctx.lineTo(x(speed), bottom);
    ctx.stroke();
    text(ctx, f.format(v), 30, y(v) + 4, 15, secondary);
    text(ctx, f.format(speed), x(speed) - 11, bottom + 21, 15, secondary);
  }
  text(ctx, "kW", 30, 76, 15, secondary);
  text(ctx, "km/h", right - 12, bottom + 38, 15, secondary);
  const modes: Record<string, string> = { 制动回收: "#b23b32", 带油门回收: "#9f681f", 滑行回收: "#008273" };
  for (const dot of figure.dots) {
    ctx.fillStyle = (modes[dot.mode] ?? "#64748b") + "83";
    ctx.beginPath();
    ctx.arc(x(dot.speed), y(dot.powerKw), 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = blue;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let previous = -Infinity;
  for (const p of figure.curve) {
    if (p.speedMid - previous <= 5) ctx.lineTo(x(p.speedMid), y(p.avgPowerKw));
    else ctx.moveTo(x(p.speedMid), y(p.avgPowerKw));
    previous = p.speedMid;
  }
  ctx.stroke();
  for (const p of figure.curve) {
    ctx.fillStyle = blue;
    ctx.beginPath();
    ctx.arc(x(p.speedMid), y(p.avgPowerKw), 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
  Object.entries({ ...modes, "5 km/h 分箱均值": blue }).forEach(([name, color], i) => text(ctx, name, 83 + i * 140, 61, 15, color));
}
