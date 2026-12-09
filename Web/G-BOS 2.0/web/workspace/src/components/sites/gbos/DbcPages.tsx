"use client";
import { beijingDate } from "./beijing-time";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useMemo, useState } from "react";
import { Bus, ChevronLeft, Clock3, Maximize, X } from "lucide-react";
import { DataPage } from "./DataPage";
import { api, useBackendMode, type BusinessPage } from "./business-api";
import { makeRows, vehicles, type Column } from "./data";
import { originalSignalColumns } from "./original-signal-columns";
import { readWorkspaceDrilldown } from "./workspace-links";



export const dbcPages: Record<string, { title: string }> = {
  "/screen/dbcDataQuery/dbcNewEnergy/vehicleControlUnit": { title: "整车控制器" },
  "/screen/dbcDataQuery/dbcNewEnergy/DrivingMotor": { title: "驱动电机" },
  "/screen/dbcDataQuery/dbcNewEnergy/PowerBattery": { title: "动力电池" },
  "/screen/dbcDataQuery/dbcNewEnergy/Extinguisher": { title: "灭火器" },
  "/screen/dbcDataQuery/dbcNewEnergy/HydrogenFuel": { title: "氢燃料" },
  "/screen/dbcDataQuery/dbcNewEnergy/ThermalManagement": { title: "热管理" },
  "/screen/dbcDataQuery/dbcNewEnergy/RangeExtenders": { title: "APU" },
  "/screen/dbcDataQuery/dbcNewEnergy/SingleCharge": { title: "充电" },
  "/screen/dbcDataQuery/powerControl/EngineSystem": { title: "发动机系统" },
  "/screen/dbcDataQuery/powerControl/EngineSystemData": { title: "后处理系统" },
  "/screen/dbcDataQuery/powerControl/TransmissionSystem": { title: "变速箱" },
  "/screen/dbcDataQuery/chassisControlSystem/Ecas": { title: "ECAS" },
  "/screen/dbcDataQuery/chassisControlSystem/Aebs": { title: "AEBS" },
  "/screen/dbcDataQuery/bodyControlSystem/InstrumentSystem": { title: "组合仪表" },
  "/screen/dbcDataQuery/bodyControlSystem/TirePressure": { title: "TPMS" },
  "/screen/dbcDataQuery/bodyControlSystem/Air": { title: "空调系统" },
};

export function DbcQueryPage({ path, notify }: { path: string; notify: (m: string) => void }) {
  useLocale();
  const config = dbcPages[path];
  const system = path.slice(path.lastIndexOf("/") + 1);
  const columns = useMemo<Column[]>(() => [
    ...["序号", "车牌号", "生产序号", "数据时间"].map(label => ({ key: label, label })),
    ...originalSignalColumns[system].map(([key, label]) => ({ key, label: label.replace(/ \[S\d+\]$/, "") })),
  ], [system]);
  return <DataPage title={config.title} notify={notify} columns={columns} rows={makeRows(columns, 2)} pageSize={10} exportName={`${config.title}.csv`} protectCsvFormulas drilldown={readWorkspaceDrilldown()}
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "range", label: "时间", precision: "datetime" }]} />;
}

function linePoints(values: number[], width = 480, height = 120) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  return values.map((value, i) => `${i * width / Math.max(1,values.length - 1)},${height - (value - min) / Math.max(1, max - min) * (height - 16) - 8}`).join(" ");
}

function TrendChart({ title, values, unit, color }: { title: string; values: number[]; unit: string; color: string }) {
  useLocale();
  return <section className="bs-chart">
    <div className="bs-chart-head"><h3>{tr(title)}</h3><span>{tr("实际数据区间")}</span></div>
    <svg viewBox="0 0 480 140" preserveAspectRatio="none" aria-label={tr(title)}>
      <defs><linearGradient id={`fill-${title}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".45" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[24, 58, 92, 126].map(y => <line key={y} x1="0" y1={y} x2="480" y2={y} stroke="#ffffff14" />)}
      <polyline points={linePoints(values)} fill="none" stroke={color} strokeWidth="2.5" />
      <polyline points={`0,126 ${linePoints(values)} 480,126`} fill={`url(#fill-${title})`} stroke="none" />
      <text x="8" y="14" fontSize="11" fill="#92f8ff">{tr(unit)}</text>
    </svg>
    <div className="bs-chart-axis"><span>{tr("起始")}</span><span>{tr("数据时间")}</span><span>{tr("结束")}</span></div>
  </section>;
}

export function BigScreen({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [snapshot,setSnapshot]=useState<{monitor:BusinessPage;operation:BusinessPage;today:BusinessPage;safety:BusinessPage}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{if(!backend)return;let active=true;const refresh=()=>api<{monitor:BusinessPage;operation:BusinessPage;today:BusinessPage;safety:BusinessPage}>("/gbos2/reports/screen","POST",{page:1,pageSize:200,filters:{}}).then(value=>{if(active){setSnapshot(value);setError("");}}).catch(failure=>{if(active)setError(String(failure));});void refresh();const timer=setInterval(()=>{void refresh();},60000);return()=>{active=false;clearInterval(timer);};},[backend]);
  const monitoring=snapshot?.monitor.summary||{},operation=snapshot?.operation.summary||{},safety=snapshot?.safety.summary||{},today=snapshot?.today.summary||{};
  const [mode, setMode] = useState<"运营大屏" | "安全大屏">("运营大屏");
  const [carousel, setCarousel] = useState(true);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (!carousel) return; const timer = setInterval(() => setMode(old => old === "运营大屏" ? "安全大屏" : "运营大屏"), 12000); return () => clearInterval(timer); }, [carousel]);
  const total = backend?Number(monitoring.total||0):vehicles.length;
  const offline = backend?Number(monitoring.offline||0):vehicles.filter(v => v.status === "离线").length;
  const running = backend?Number(monitoring.running||0):vehicles.filter(v => v.status === "行驶").length;
  const online = backend?Number(monitoring.todayOnline||0):vehicles.filter(v => ["在线", "行驶", "ACC开"].includes(v.status)).length;
  const trend = backend?((operation.trend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(1200 + Math.sin(i / 3) * 480 + (i % 5) * 46));
  const speedTrend = backend?((operation.speedTrend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(30 + Math.sin(i / 4) * 8 + (i % 4) * 1.5));
  const hourTrend = backend?((operation.hourTrend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(210 + Math.cos(i / 3.4) * 62 + (i % 3) * 9));
  return <div className="bigscreen">
    <header className="bs-header">
      <div className="bs-brand"><img src="/sites/gbos/logo.png" alt={tr("威驰腾")} /><span>{tr("威驰腾车辆监控云平台")}</span></div>
      <nav className="bs-tabs">{(["运营大屏", "安全大屏"] as const).map(value => <button key={value} className={mode === value ? "active" : ""} onClick={() => setMode(value)}>{tr(value)}</button>)}</nav>
      <div className="bs-tools">
        <label><input type="checkbox" checked={carousel} onChange={event => setCarousel(event.target.checked)} />{tr("自动轮播")}</label>
        <span>{tr(beijingDate(now))}</span>
        <span>{tr(now.toTimeString().slice(0, 5))}</span>
        <a href="#/index" className="bs-exit"><X size={16} />{tr("退出大屏")}</a>
      </div>
    </header>
    <div className="bs-map">
      <svg viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice" aria-label={tr("大屏演示地图")}>
        <rect width="1440" height="760" fill="#1c1c24" />
        {Array.from({ length: 24 }, (_, i) => <line key={`v${i}`} x1={i * 60} y1="0" x2={i * 60 - 180} y2="760" stroke="#2b2d38" strokeWidth="1" />)}
        {Array.from({ length: 14 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 56} x2="1440" y2={i * 56 + 60} stroke="#262833" strokeWidth="1" />)}
        <path d="M0 520 Q220 430 460 500 T920 470 T1440 540" fill="none" stroke="#2e5d74" strokeWidth="2" opacity=".7" />
        <text x="1240" y="700" fontSize="12" fill="#4c5a66">{tr("演示地图 · 非真实地理数据")}</text>
        {vehicles.map((v, i) => <g key={v.id} transform={`translate(${480 + i * 185} ${320 + (i % 2) * 160})`}>
          <circle r="26" fill="#33D9FE22" stroke="#33D9FE" strokeWidth="1.5"><animate attributeName="r" values="20;30;20" dur="3s" repeatCount="indefinite" /></circle>
          <circle r="15" fill="#07131c" stroke="#33D9FE" strokeWidth="2" />
          <Bus x="-9" y="-9" width="18" height="18" color="#33D9FE" />
          <rect x="-58" y="20" width="116" height="22" rx="3" fill="#0d1b26dd" stroke="#2A5D75" />
          <text y="35" textAnchor="middle" fontSize="11" fill="#8fe9ff">{v.name}</text>
        </g>)}
      </svg>
      {mode === "运营大屏" ? <>
        <section className="bs-panel bs-status">
          <h2>{tr("当前车辆状态")}</h2>
          <div className="bs-kpis">
            <div><span>{tr("车辆总数")}</span><b>{tr(total)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("停运车辆")}</span><b>{tr(backend?"—":0)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("报废车辆")}</span><b>{tr(backend?"—":0)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("今日总里程")}</span><b>{tr(backend?String(today.mileage??"—"):"168.4")}</b><small>KM</small></div>
            <div><span>{tr("平均车速")}</span><b>{tr(backend?String(today.averageSpeed??"—"):"34.6")}</b><small>KM/H</small></div>
          </div>
          <div className="bs-online">
            <div className="bs-donut">
              <svg viewBox="0 0 120 120" aria-label={tr("在线车辆占比")}>
                <circle cx="60" cy="60" r="46" fill="none" stroke="#ffffff1a" strokeWidth="12" />
                <circle cx="60" cy="60" r="46" fill="none" stroke="#33D9FE" strokeWidth="12" strokeDasharray={`${total?online / total * 289:0} 289`} strokeDashoffset="72" transform="rotate(-90 60 60)" strokeLinecap="round" />
                <text x="60" y="58" textAnchor="middle" fontSize="20" fill="#33D9FE">{tr(online)}</text>
                <text x="60" y="76" textAnchor="middle" fontSize="10" fill="#8ca3b4">{tr("今日在线(辆)")}</text>
              </svg>
            </div>
            <ul>
              <li><span>{tr("今日在线")}</span><b>{tr(online)}{tr(" [辆]")}</b></li>
              <li><span>{tr("昨日在线")}</span><b>{tr(backend?String(monitoring.yesterdayOnline??"—"):"2")}{tr(" [辆]")}</b></li>
              <li><span>{tr("离线1~3天")}</span><b>{tr(backend?String(monitoring.offline1to3??"—"):offline)}{tr("辆")}</b></li>
              <li><span>{tr("离线3~7天")}</span><b>{tr(backend?String(monitoring.offline3to7??"—"):0)}{tr("辆")}</b></li>
              <li><span>{tr("长期搁置")}</span><b>{tr(backend?String(monitoring.offline7??"—"):0)}{tr("辆")}</b></li>
            </ul>
          </div>
        </section>
        <div className="bs-charts">
          <TrendChart title={"总里程趋势(单位:KM)"} values={trend} unit="KM" color="#33D9FE" />
          <TrendChart title={"平均车速趋势(单位:KM/H)"} values={speedTrend} unit="KM/H" color="#C8E13B" />
          <TrendChart title={"运行时长趋势(单位:H)"} values={hourTrend} unit="H" color="#2AE285" />
        </div>
      </> : <>
        <section className="bs-panel bs-security">
          <h2>{tr("安全大屏 · 报警概览")}</h2>
          <div className="bs-kpis"><div><span>{tr("报警总数")}</span><b>{tr(backend?String(safety.alarmCount??"—"):0)}</b><small>{tr("次")}</small></div><div><span>{tr("今日在线")}</span><b>{tr(online)}</b><small>{tr("辆")}</small></div><div><span>{tr("行驶车辆")}</span><b>{tr(running)}</b><small>{tr("辆")}</small></div></div>
          <div className="bs-alarm-note">{tr(backend?"近30天已入库报警；可在报警管理中查看详情。":"报警证据：本地演示无真实报警图片或视频。")}</div>
          <ul className="bs-alarm-list">{(backend?((safety.types as {label:string;value:number}[]|undefined)||[]):[{label:"超速报警",value:0},{label:"疲劳驾驶",value:0},{label:"围栏报警",value:0}]).map(item=><li key={item.label}><span>{tr(item.label)}</span><b>{tr(item.value)}</b></li>)}</ul>
        </section>
        <div className="bs-charts">
          <TrendChart title={"报警趋势(单位:次)"} values={backend?((safety.trend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(2 + Math.cos(i / 2.6) * 2 + (i % 4)))} unit="次" color="#ff6b6b" />
          <section className="bs-chart"><div className="bs-chart-head"><h3>{tr("近30天车辆报警Top10")}</h3><span>{tr(backend?"入库事实":"演示")}</span></div>{backend&&Array.isArray(safety.top10)&&safety.top10.length?<ol>{(safety.top10 as Record<string,unknown>[]).map(row=><li key={String(row.vehicleId)}>{tr(String(row.车牌号||row.vehicleId))}　{tr(String(row.报警次数))}{tr("次")}</li>)}</ol>:<div className="bs-empty">{tr("当前区间暂无报警")}</div>}</section>
          <section className="bs-chart"><div className="bs-chart-head"><h3>{tr("报警证据")}</h3><span>{tr("演示")}</span></div><div className="bs-empty">{tr("未接入报警图片 / 视频")}</div></section>
        </div>
      </>}
      <div className="bs-side-tools"><button aria-label={tr("全屏")} onClick={() => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => notify("当前浏览器不支持全屏")); else document.exitFullscreen(); }}><Maximize size={16} /></button><a href="#/index" aria-label={tr("返回监控中心")}><ChevronLeft size={16} />{tr("返回")}</a></div>
      <div className="bs-clock"><Clock3 size={14} />{tr(backend?(error||"数据来自入库事实，每分钟更新"):"本地演示 · 数据非实时")}</div>
    </div>
  </div>;
}
