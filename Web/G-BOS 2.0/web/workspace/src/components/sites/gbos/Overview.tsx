"use client";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { businessArchiveDate } from "./simulation-context";
import { MotionButton } from "./MotionButton";
import { useEffect, useState } from "react";
import { Activity, BellRing, Bus, ChevronLeft, ChevronRight, Search, Wrench } from "lucide-react";
import { vehicles as demoVehicles, type Vehicle } from "./data";
import { api, type BusinessPage, useBackendMode } from "./business-api";
import { beijingDate, recentBeijingDays, sampleMileage } from "./beijing-time";
import { useOverviewEntrance } from "./OverviewEntrance";
import { useOverviewPointer } from "./OverviewPointer";
import { updates, type Update } from "./overview-updates";

/** 一屏运营概览：常用桌面下无内外滚动，动态通过分页保留全部记录。 */
export function Overview() {
  useLocale();
  const backend = useBackendMode();
  const [fleet,setFleet] = useState<Vehicle[]>(demoVehicles);
  const [serverTrend,setServerTrend]=useState<{key:string;points:{label:string;value:number}[]}|null>(null),[trendError,setTrendError]=useState("");
  const [liveUpdates,setLiveUpdates]=useState<Update[]>([]);
  const [today, setToday] = useState(() => beijingDate());
  const [range, setRange] = useState("week"), [active, setActive] = useState<number | null>(null);
  const [period, setPeriod] = useState("今天"), [query, setQuery] = useState(""), [kind, setKind] = useState("全部"), [page, setPage] = useState(1);
  // 跨北京时间午夜后刷新日期；不启动持续的视觉动画。
  useEffect(() => { const timer = setInterval(() => setToday(beijingDate()), 30000); return () => clearInterval(timer); }, []);
  const days = range === "week" ? 7 : 30;
  const dates = recentBeijingDays(days, new Date(today + "T12:00:00+08:00"));
  const firstDate=dates[0];
  // 最近7/30天仍以当前北京时间回推；缺少历史样本的自然日明确显示0。
  useEffect(()=>{if(!backend)return;const controller=new AbortController();api<BusinessPage>("/gbos2/reports/mileage-trend/query","POST",{page:1,pageSize:10,filters:{from:firstDate,to:today}},controller.signal).then(result=>{if(controller.signal.aborted)return;setServerTrend({key:firstDate+"~"+today,points:(result.summary?.trend as {label:string;value:number}[])||[]});setTrendError("");}).catch(error=>{if(!controller.signal.aborted)setTrendError(String(error));});return()=>controller.abort();},[backend,firstDate,today]);
  // 最新动态读取真实报警事实；没有事件时保持明确的空态，不回退到静态演示动态。
  useEffect(()=>{if(!backend)return;const controller=new AbortController();api<BusinessPage>("/gbos2/events/query","POST",{page:1,pageSize:50,filters:{from:today,to:today}},controller.signal).then(result=>{if(controller.signal.aborted)return;const next=(result.rows||[]).map((row,index):Update=>{const at=String(row.报警开始时间||row.startedAt||"");return {title:String(row.处理状态)==="UNPROCESSED"?"待处理报警":"报警事件",detail:`${String(row.车辆||row.vehicleId||"")} · ${String(row.报警描述||row.报警类型||"车辆事件")}`,time:at.slice(11,16),day:0,kind:"alarm",path:"/base/Irregular"};});setLiveUpdates(next);}).catch(()=>{if(!controller.signal.aborted)setLiveUpdates([]);});return()=>controller.abort();},[backend,today]);
  // 概览和监控中心共用同一车辆目录，在线/行驶/车辆状态不能读取编译期演示数组。
  useEffect(()=>{if(!backend)return;const controller=new AbortController();api<BusinessPage>("/gbos2/monitor/query","POST",{page:1,pageSize:200,filters:{}},controller.signal).then(result=>{if(controller.signal.aborted)return;setFleet((result.rows||[]).map(row=>({id:String(row.id||row._id),name:String(row.name||row.车牌号),terminal:String(row.terminal||row.终端号||""),status:String(row.status||"未知"),group:String(row.group||row.组织名称||"当前组织"),soc:row.soc==null?null:Number(row.soc),speed:row.speed==null?null:Number(row.speed),longitude:row.longitude==null?undefined:Number(row.longitude),latitude:row.latitude==null?undefined:Number(row.latitude),recordedAt:String(row.recordedAt||""),lastReceivedAt:String(row.lastReceivedAt||""),source:String(row.source||"")})))}).catch(()=>{if(!controller.signal.aborted)setFleet(demoVehicles);});return()=>controller.abort();},[backend]);
  const activeTrend=serverTrend?.key===firstDate+"~"+today?serverTrend.points:null;
  const series = dates.map(date=>({date,value:backend?(activeTrend?.find(point=>point.label===date)?.value||0):sampleMileage(date)}));
  const total = series.reduce((sum, item) => sum + item.value, 0), max = Math.ceil(Math.max(1, ...series.map(item => item.value)) / 200) * 200;
  const entrance = useOverviewEntrance(range);
  useOverviewPointer(entrance);
  const dayOfWeek = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  const filtered = (backend ? liveUpdates : updates).filter(item => (period === "今天" ? item.day === 0 : period === "昨天" ? item.day === 1 : item.day <= dayOfWeek) && (kind === "全部" || item.kind === kind) && (item.title + item.detail).includes(query.trim()));
  const pageCount = Math.max(1, Math.ceil(filtered.length / 5)), current = Math.min(page, pageCount), visible = filtered.slice((current - 1) * 5, current * 5);
  const online = fleet.filter(vehicle => !["离线", "未知"].includes(vehicle.status)).length;
  /** 按北京时间日历日期导出当前窗口，7天与30天的重叠日期保持同一事实。 */
  function exportTrend() {
    const csv = "\ufeff日期（北京时间）,行驶里程(km)\n" + series.map(item => `${item.date},${item.value}`).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `运行里程-${dates[0]}-${today}.csv`; link.click(); URL.revokeObjectURL(url);
  }
  return <main ref={entrance} className="dashboard-overview">
    <header className="dashboard-heading"><div><h1>{tr("运营概览")}</h1><span>{tr(today)}{tr(" · 北京时间")}{tr(businessArchiveDate()&&fleet.some(v=>v.source==="SIMULATION"&&!v.lastReceivedAt)&&` · 车队快照 ${businessArchiveDate()}`)}</span></div><a href="#/index">{tr("进入监控中心")}<ChevronRight size={15}/></a></header>
    <section className="dashboard-stats" aria-label={tr("车队概况")}>{[{ title: "车辆总数", value: fleet.length, note: "当前车辆目录", Icon: Bus, path: "/manageCenter/vehicles" }, { title: "当前在线", value: online, note: `离线或未知 ${fleet.length - online} 辆`, Icon: Activity, path: "/index" }, { title: "行驶车辆", value: fleet.filter(vehicle => vehicle.status === "行驶").length, note: "依据车辆当前状态", Icon: Bus, path: "/index" }].map(item => <a href={`#${item.path}`} key={item.title}><item.Icon size={20}/><span>{tr(item.title)}<small>{tr(item.note)}</small></span><strong><span data-count-value={item.value}>{tr(item.value)}</span><small>{tr("辆")}</small></strong></a>)}</section>
    <div className="dashboard-main">
      <section className="dashboard-panel dashboard-trend" aria-label={tr("运行里程趋势")}><header><h2>{tr("运行里程趋势")}</h2><span className="dashboard-range" data-start={dates[0]} data-end={today}>{tr(dates[0])} — {tr(today)}</span><select aria-label={tr("趋势时间范围")} value={range} onChange={event => { setRange(event.target.value); setActive(null); }}><option value="week">{tr("最近7天")}</option><option value="month">{tr("最近30天")}</option></select><MotionButton kind="export" compact aria-label={tr("导出趋势")} disabled={backend && !activeTrend} onClick={exportTrend}/></header>
        {backend && !activeTrend ? <div className="dashboard-empty"><Activity size={26}/><p>{tr(trendError || "正在读取同一车队的里程统计…")}</p><a href="#/statement/mileage/mile">{tr("打开运行统计")}</a></div> : <><div className="dashboard-total"><strong><span data-count-value={total}>{tr(total.toLocaleString())}</span><small>km</small></strong><span>{tr(days)}{tr("天累计里程")}</span><output aria-live="polite">{tr(active == null ? "悬停或使用方向键查看每日里程" : `${series[active].date}　${series[active].value} km`)}</output></div><div className="dashboard-plot"><div className="dashboard-grid">{[4, 3, 2, 1, 0].map(value => <div key={value}><span>{tr(max * value / 4)}</span></div>)}</div><div className="dashboard-bars" role="group" aria-label={tr("每日里程图表")}>{series.map((item, index) => <button key={item.date} className={active === index ? "is-active" : ""} aria-label={tr(`${item.date}：${item.value}公里`)} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} onKeyDown={event => { if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return; event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? series.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + series.length) % series.length; (event.currentTarget.parentElement?.querySelectorAll("button")[next] as HTMLButtonElement)?.focus(); }}><i style={{ height: `${item.value / max * 100}%` }}/><span>{tr(days === 7 || index % 5 === 0 || index === days - 1 ? item.date.slice(5) : "")}</span></button>)}</div></div><footer><span>{tr("北京时间自然日统计 · 含今天")}</span><a href="#/statement/mileage/mile">{tr("完整报表")}<ChevronRight size={13}/></a></footer></>}
      </section>
      <aside className="dashboard-panel dashboard-updates" aria-label={tr("最新动态")}><header><h2>{tr("最新动态")}</h2><div className="dashboard-periods" role="group" aria-label={tr("动态时间范围")}>{["今天", "昨天", "本周"].map(item => <button key={item} aria-pressed={period === item} onClick={() => { setPeriod(item); setPage(1); }}>{tr(item)}</button>)}</div></header><div className="dashboard-feed-tools"><label><Search size={14}/><input aria-label={tr("搜索动态")} placeholder={tr("搜索车辆或动态")} value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}/></label><select aria-label={tr("动态类型")} value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}><option value="全部">{tr("全部类型")}</option><option value="alarm">{tr("报警")}</option><option value="vehicle">{tr("车辆")}</option><option value="service">{tr("维保")}</option></select></div>
        <ul className="dashboard-feed">{visible.map(item => { const Icon = item.kind === "alarm" ? BellRing : item.kind === "service" ? Wrench : Bus; return <li key={`${item.title}-${item.day}`}><a href={`#${item.path}`}><Icon size={16}/><div><strong>{tr(item.title)}<time>{tr(item.day ? item.day === 1 ? "昨天 " : "本周 " : "")}{tr(item.time)}</time></strong><p>{item.detail}</p></div><ChevronRight size={12}/></a></li>; })}</ul>{!visible.length && <div className="dashboard-empty"><p>{tr(backend ? "请前往报警管理查看业务事件。" : "没有匹配的动态")}</p><a href="#/base/Irregular">{tr("报警管理")}</a></div>}
        <footer><span>{tr("共")}{tr(filtered.length)}{tr("条 · ")}{tr(current)}/{tr(pageCount)}{tr("页")}</span><div><button aria-label={tr("上一页动态")} disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={14}/></button><button aria-label={tr("下一页动态")} disabled={current === pageCount} onClick={() => setPage(current + 1)}><ChevronRight size={14}/></button><a href="#/base/Irregular">{tr("报警管理")}</a></div></footer>
      </aside>
    </div>
    <div className="dashboard-bottom"><section className="dashboard-panel dashboard-vehicles"><header><h2>{tr("车辆状态")}</h2><a href="#/manageCenter/vehicles">{tr("车辆管理")}<ChevronRight size={13}/></a></header><div><table><thead><tr><th title={fullText("车辆")}>{tr("车辆")}</th><th title={fullText("状态")}>{tr("状态")}</th><th>SOC</th><th title={fullText("所属分组")}>{tr("所属分组")}</th></tr></thead><tbody>{fleet.slice(0, 4).map(vehicle => <tr key={vehicle.id}><td><a href="#/index">{vehicle.name}</a></td><td>{tv(vehicle.status)}</td><td>{tv(vehicle.soc == null ? "—" : vehicle.soc.toFixed(1))}%</td><td>{tv(vehicle.group)}</td></tr>)}</tbody></table></div></section><section className="dashboard-panel dashboard-shortcuts"><header><h2>{tr("常用业务")}</h2></header><div>{[{ title: "车辆管理", text: "资产与终端", path: "/manageCenter/vehicles", Icon: Bus }, { title: "报警管理", text: "异常与事件", path: "/base/Irregular", Icon: BellRing }, { title: "运行统计", text: "里程与能耗", path: "/statement/mileage/mile", Icon: Activity }, { title: "到期提醒", text: "维保与年检", path: "/base/maintenance/expireQuery", Icon: Wrench }].map(item => <a href={`#${item.path}`} key={item.title}><item.Icon size={17}/><span>{tr(item.title)}<small>{tr(item.text)}</small></span><ChevronRight size={12}/></a>)}</div></section></div>
  </main>;
}
