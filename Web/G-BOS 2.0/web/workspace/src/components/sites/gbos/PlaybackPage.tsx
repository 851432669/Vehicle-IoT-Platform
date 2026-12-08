"use client";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { PlaybackSpeedChart } from "./PlaybackSpeedChart";
import { MotionButton } from "./MotionButton";

import { useEffect, useMemo, useState } from "react";
import { Bus, ChevronRight, Map as MapIcon, PauseCircle, PlayCircle, Search, Settings, StopCircle, Video, X } from "lucide-react";
import { MonitorMap } from "./MonitorMap";
import { BackendMedia } from "./BackendMedia";
import { api, useBackendMode } from "./business-api";
import { businessDate } from "./simulation-context";
import { beijingTime, beijingInputTime, displayTimestamp } from "./beijing-time";
import { vehicles, type Vehicle, type DemoRow } from "./data";
import { VehicleOrgTree } from "./VehicleOrgTree";
import { buildVehicleSelectionTree, mergeOrganizationFleet, useVehicleOrganizations } from "./vehicle-organizations";
import { readWorkspaceDrilldown } from "./workspace-links";

type TrackPoint = { longitude?:number;latitude?:number; time: string; speed: number; terminal: string; location: string; x: number; y: number; drift: boolean; invalid: boolean };
const tabs = ["轨迹明细", "停车分析", "报警明细", "速度分析"];
const defaultStart = () => businessDate()+"T00:00:00";
const defaultEnd = () => businessDate()+"T23:59:59";
const noNotification = () => undefined;

function csv(name: string, rows: (string | number)[][]) {
  const escaped = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + escaped], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const dateText = beijingTime;
function makeTrack(vehicle: Vehicle, start: string, end: string): TrackPoint[] {
  const from = beijingInputTime(start); const to = beijingInputTime(end); const count = Math.min(60, Math.max(2, Math.floor((to - from) / 60000) + 1));
  return Array.from({ length: count }, (_, i) => ({ time: dateText(from + Math.round((to - from) * i / (count - 1))), speed: i % 12 < 2 ? 0 : Math.round(28 + Math.sin(i * .6) * 16 + i % 7), terminal: vehicle.terminal, location: `本地演示道路 · 轨迹点 ${String(i + 1).padStart(2, "0")}`, x: 455 + i * 6.4, y: 470 - i * 2.5 + Math.sin(i * .25) * 30, drift: i === 7, invalid: i === 13 }));
}

function PlaybackVehicleTree({ value, onChange }: { value: Vehicle | null; onChange: (v: Vehicle) => void }) {
  useLocale();
  const backend = useBackendMode();
  const { directory, error, refresh } = useVehicleOrganizations();
  const [search, setSearch] = useState("");
  const fleet = mergeOrganizationFleet(vehicles, directory);
  const byId = new Map(fleet.map(vehicle => [vehicle.id, vehicle]));
  const nodes = buildVehicleSelectionTree(directory, fleet, search, backend);
  return <div className="playback-tree">
    <VehicleOrgTree nodes={nodes} title="车辆组织" rootLabel="全部车辆" searchPlaceholder={null}
      revealBranches={Boolean(search.trim())} loading={backend && !directory} error={error} onRefresh={backend ? refresh : undefined}
      emptyText="没有匹配的车辆"
      headerExtras={<label className="vehicle-org-search"><Search size={15} />
        <input aria-label={tr("回放搜索车辆")} placeholder={tr("搜索组织、车牌或终端号")} value={search} onChange={event => setSearch(event.target.value)} />
      </label>}
      vehicleSelection={{ selected: new Set<string>(), focusVehicleId: value?.id, renderVehicle: id => {
        const vehicle = byId.get(id);
        if (!vehicle) return null;
        return <div key={id} className="vehicle-row">
          <button type="button" className="vehicle-label" aria-pressed={value?.id === id} onClick={() => onChange(vehicle)}>
            <Bus size={16} /><span>{vehicle.name}{vehicle.terminal && <small>{tr("终端号")} {vehicle.terminal}</small>}</span>
          </button>
        </div>;
      } }} />
  </div>;
}

export function PlaybackPage({ notify = noNotification }: { notify?: (message: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [serverStops,setServerStops]=useState<TrackPoint[]>([]);
  const [serverAlarms,setServerAlarms]=useState<DemoRow[]>([]);
  const [drilldown] = useState(readWorkspaceDrilldown);
  const { directory } = useVehicleOrganizations();
  const [chosenVehicle, setVehicle] = useState<Vehicle | null>(null);
  const vehicle = chosenVehicle ?? (drilldown.vehicleId ? mergeOrganizationFleet(vehicles, directory).find(item => item.id === drilldown.vehicleId) : null) ?? null;
  const [start, setStart] = useState(() => drilldown.from ? drilldown.from + "T00:00:00" : defaultStart());
  const [end, setEnd] = useState(() => drilldown.to ? drilldown.to + "T23:59:59" : defaultEnd());
  const [track, setTrack] = useState<TrackPoint[]>([]); const [filterDrift, setFilterDrift] = useState(true); const [filterInvalid, setFilterInvalid] = useState(true);
  const [index, setIndex] = useState(0); const [playing, setPlaying] = useState(false); const [speed, setSpeed] = useState(1); const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState(tabs[0]); const [video, setVideo] = useState(false); const [page, setPage] = useState(1); const [detail, setDetail] = useState<TrackPoint | null>(null); const [message, setMessage] = useState("");
  const points = useMemo(() => track.filter(point => (!filterDrift || !point.drift) && (!filterInvalid || !point.invalid)), [track, filterDrift, filterInvalid]);
  const current = points[Math.min(index, Math.max(points.length - 1, 0))];
  useEffect(() => { if (!playing || !points.length) return; const timer = setInterval(() => setIndex(old => Math.min(old + 1, points.length - 1)), 1000 / speed); return () => clearInterval(timer); }, [playing, points.length, speed]);
  const activePlaying = playing && index < points.length - 1;
  /** 后端模式查询已入库轨迹和报警，播放进度仍由客户端控制。 */
  async function query() {
    if(!vehicle){setMessage("请先在左侧选择车辆");return;}
    if(!start||!end||beijingInputTime(start)>=beijingInputTime(end)){setMessage("结束时间必须晚于开始时间");return;}
    if(!backend){setTrack(makeTrack(vehicle,start,end));setIndex(0);setPage(1);setPlaying(false);setMessage("已加载本地演示轨迹");return;}
    try {
      const filters={vehicleId:vehicle.id,from:new Date(beijingInputTime(start)).toISOString(),to:new Date(beijingInputTime(end)+1000).toISOString(),filterDrift:"false",filterInvalid:"false"};
      type Point={recordedAt:string;longitude:number;latitude:number;speed:number;valid:boolean;drift:boolean};
      const [result,alarms]=await Promise.all([api<{points:Point[];stops:{startedAt:string;longitude:number;latitude:number}[]}>("/gbos2/telemetry/playback","POST",{page:1,pageSize:200,filters}),api<{rows:DemoRow[]}>("/gbos2/events/query","POST",{page:1,pageSize:200,filters})]);
      const minX=Math.min(...result.points.map(point=>point.longitude)),maxX=Math.max(...result.points.map(point=>point.longitude));
      const minY=Math.min(...result.points.map(point=>point.latitude)),maxY=Math.max(...result.points.map(point=>point.latitude));
      const convert=(point:Point):TrackPoint=>({time:dateText(new Date(point.recordedAt).getTime()),speed:point.speed,longitude:point.longitude,latitude:point.latitude,terminal:vehicle.terminal,location:point.longitude.toFixed(6)+","+point.latitude.toFixed(6),x:350+(point.longitude-minX)/Math.max(maxX-minX,0.00001)*600,y:550-(point.latitude-minY)/Math.max(maxY-minY,0.00001)*320,invalid:!point.valid,drift:point.drift});
      setTrack(result.points.map(convert));setServerStops(result.stops.map(point=>convert({...point,recordedAt:point.startedAt,speed:0,valid:true,drift:false})));setServerAlarms(alarms.rows);setIndex(0);setPage(1);setPlaying(false);setMessage(`已加载 ${result.points.length} 个入库点；轨迹已按WGS84坐标绘制。`);
    }catch(failure){setTrack([]);setServerStops([]);setServerAlarms([]);setMessage(failure instanceof Error?failure.message:"轨迹查询失败");}
  }
  function choose(v: Vehicle) { setVehicle(v); setTrack([]); setIndex(0); setPage(1); setPlaying(false); setMessage(""); }
  const stops = backend ? serverStops : points.filter(point => point.speed === 0);
  const pageCount = Math.max(1, Math.ceil((tab === "停车分析" ? stops.length : points.length) / 10));
  const rows = (tab === "停车分析" ? stops : points).slice((page - 1) * 10, page * 10);
  return <main className="playback-page"><aside className="playback-sidebar"><PlaybackVehicleTree value={vehicle} onChange={choose} /><div className="playback-controls"><div className="playback-control-row"><button aria-label={tr(activePlaying ? "暂停回放" : "播放轨迹")} disabled={!points.length} onClick={() => { if (index >= points.length - 1) setIndex(0); setPlaying(!activePlaying); }}>{activePlaying ? <PauseCircle size={19} /> : <PlayCircle size={19} />}</button><button aria-label={tr("停止回放")} disabled={!points.length} onClick={() => { setPlaying(false); setIndex(0); }}><StopCircle size={19} /></button><input aria-label={tr("回放进度")} type="range" min="0" max={Math.max(0, points.length - 1)} value={Math.min(index, Math.max(0, points.length - 1))} disabled={!points.length} onChange={e => setIndex(Number(e.target.value))} /><button aria-label={tr("回放设置")} onClick={() => setSettings(!settings)}><Settings size={18} /></button></div><div className="playback-rate"><label>{tr("播放倍速 ")}<select aria-label={tr("播放倍速")} value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[1, 2, 4, 8, 16].map(v => <option key={v} value={v}>{tr(v)}×</option>)}</select></label><span>{tr(points.length ? `${Math.min(index + 1, points.length)} / ${points.length}` : "0 / 0")}</span></div>{settings && <div className="playback-settings"><label>{tr("播放速度")}<input aria-label={tr("播放速度滑块")} type="range" min="1" max="16" value={speed} onChange={e => setSpeed(Number(e.target.value))} /></label><p>{tr("每秒前进 ")}{tr(speed)}{tr(" 个轨迹点。可拖动进度或点击轨迹明细定位。")}</p></div>}<div className="playback-checks"><label><input type="checkbox" checked={filterDrift} onChange={e => { setFilterDrift(e.target.checked); setIndex(0); }} />{tr("漂移")}</label><label><input type="checkbox" checked={filterInvalid} onChange={e => { setFilterInvalid(e.target.checked); setIndex(0); }} />{tr("无效")}</label></div><label className="playback-date">{tr("开始时间")}<input aria-label={tr("回放开始时间")} type="datetime-local" step={1} value={start} onChange={e => setStart(e.target.value)} /></label><label className="playback-date">{tr("结束时间")}<input aria-label={tr("回放结束时间")} type="datetime-local" step={1} value={end} onChange={e => setEnd(e.target.value)} /></label><MotionButton kind="query" className="primary playback-query" onClick={query}/><p className="playback-feedback" role="status">{tr(message || "仅展示本地演示车辆")}</p></div></aside><section className="playback-workspace"><div className="playback-map-tabs"><button className={!video ? "active" : ""} onClick={() => setVideo(false)}><MapIcon size={17} />{tr("地图模式")}</button><button className={video ? "active" : ""} onClick={() => setVideo(true)}><Video size={17} />{tr("视频模式")}</button>{vehicle && <span>{vehicle.name}{tr(" · 演示回放")}</span>}</div><div className="playback-map-area">{video ? <div className="playback-video"><Video size={42} /><p>{tr("未连接视频设备")}</p><span>{tr("此演示没有真实录像源，可在地图模式查看演示轨迹。")}</span></div> : <><MonitorMap track={backend?points:undefined} vehicles={vehicle?[{...vehicle,...(current?.longitude!=null?{longitude:current.longitude,latitude:current.latitude}:{})}]:[]} onSelect={() => undefined} notify={notify} />{!backend && points.length > 0 && <svg className="playback-track-overlay" viewBox="100 130 1050 520" preserveAspectRatio="xMidYMid slice" aria-label={tr("本地演示轨迹")}><polyline points={points.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#83b7e8" strokeWidth="4" /><polyline points={points.slice(0, index + 1).map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#1686f4" strokeWidth="5" /><circle cx={points[0].x} cy={points[0].y} r="9" fill="#6cbf4c" stroke="white" strokeWidth="3" /><circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="9" fill="#f17869" stroke="white" strokeWidth="3" />{current && <g transform={`translate(${current.x} ${current.y})`}><circle r="17" fill="white" stroke="#218ffc" strokeWidth="2" /><Bus x="-10" y="-10" width="20" height="20" color="#218ffc" /><rect x="-85" y="-43" width="170" height="22" rx="3" fill="white" /><text textAnchor="middle" y="-28" fontSize="11" fill="#555">{tr(current.time)}　{tr(current.speed)}km/h</text></g>}</svg>}{points.length > 0 && <span className="playback-demo-caption">{tr(backend?"入库轨迹示意 · 蓝色线为播放进度":"本地模拟轨迹 · 蓝色线为播放进度")}</span>}</>}</div><div className="playback-analysis"><div className="playback-table-toolbar"><span>{vehicle?.name || tr("请选择车辆")}{tr(current && `　${current.time}`)}</span><div><button disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={tr("回放上一页")}><ChevronRight className="playback-prev" size={15} /></button><span>{tr(page)}/{tr(pageCount)}</span><button disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label={tr("回放下一页")}><ChevronRight size={15} /></button><MotionButton kind="export" disabled={!points.length} onClick={() => csv("演示轨迹明细.csv", [["序号", "定位时间", "车速(km/h)", "终端号", "位置"], ...points.map((p, i) => [i + 1, p.time, p.speed, p.terminal, p.location])])}>{tr("导出轨迹明细")}</MotionButton></div></div>{tab === "速度分析" ? <div className="playback-speed-analysis"><PlaybackSpeedChart points={points}/></div> : <div className="playback-data-scroll"><table><thead><tr>{(tab === "停车分析" ? ["序号", "停车开始时间", "车速(km/h)", "终端号", "停车位置"] : tab === "报警明细" ? ["序号", "报警类型", "报警时间", "车辆", "报警描述"] : ["序号", "定位时间", "车速(km/h)", "终端号", "位置"]).map(title => <th title={fullText(title)} key={title}>{tr(title)}</th>)}</tr></thead><tbody>{backend && tab === "报警明细" && serverAlarms.map((row,i)=><tr key={String(row._id)}><td>{tv(i+1)}</td><td>{tv(row.报警类型)}</td><td>{tv(displayTimestamp(row.报警开始时间))}</td><td>{tv(row.车辆)}</td><td>{tv(row.报警描述)}</td></tr>)}{tab !== "报警明细" && rows.map((p,i) => <tr key={p.time} className={current?.time === p.time ? "playback-current-row" : ""} onClick={() => { setIndex(points.indexOf(p)); setDetail(p); }} tabIndex={0} onKeyDown={e => { if(e.key === "Enter") {setIndex(points.indexOf(p));setDetail(p);} }}><td>{tv((page-1)*10+i+1)}</td><td>{tv(p.time)}</td><td>{tv(p.speed)}</td><td>{p.terminal}</td><td>{tv(p.location)}</td></tr>)}</tbody></table>{(tab === "报警明细" ? !serverAlarms.length : !rows.length) && <div className="playback-empty">{tr(tab === "报警明细" && points.length ? "本次演示轨迹无报警记录" : "暂无数据")}</div>}</div>}</div><div className="playback-bottom-tabs" role="tablist" aria-label={tr("回放分析类型")}>{tabs.map(t => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => { setTab(t); setPage(1); }}>{tr(t)}</button>)}</div></section>{detail && <div className="playback-modal-backdrop" onClick={() => setDetail(null)}><section className="playback-modal" role="dialog" aria-label={tr("轨迹点详情")} aria-modal="true" onClick={e => e.stopPropagation()}><h2>{tr("轨迹点详情")}<button aria-label={tr("关闭轨迹点详情")} onClick={() => setDetail(null)}><X size={18} /></button></h2><dl><dt>{tr("车辆")}</dt><dd>{vehicle?.name}</dd><dt>{tr("定位时间")}</dt><dd>{tr(detail.time)}</dd><dt>{tr("行驶速度")}</dt><dd>{tr(detail.speed)} km/h</dd><dt>{tr("终端号")}</dt><dd>{detail.terminal}</dd><dt>{tr("位置")}</dt><dd>{tr(detail.location)}</dd><dt>{tr("数据来源")}</dt><dd>{tr("本地模拟数据，不代表真实行驶轨迹")}</dd></dl></section></div>}</main>;
}

type MediaKind = "video" | "photo" | "message";
export function MediaHistoryPage({ kind = "video" }: { kind: MediaKind }) {
  useLocale();
  const backend=useBackendMode();
  const [vehicle, setVehicle] = useState<Vehicle | null>(null); const [start, setStart] = useState(defaultStart); const [end, setEnd] = useState(defaultEnd); const [location, setLocation] = useState("设备");
  const [queried, setQueried] = useState(false); const [message, setMessage] = useState(""); const [dialog, setDialog] = useState(false);
  const title = kind === "video" ? "录像文件" : kind === "photo" ? "照片查询" : "消息查询";
  function query() { if(!vehicle) {setMessage("请先在左侧选择车辆");return;} if(!start || !end || new Date(start) >= new Date(end)) {setMessage("结束时间必须晚于开始时间");return;}setQueried(true);setMessage("查询完成：未接入真实设备，以下为文件信息演示，不含可播放录像。"); }
  if(backend)return <BackendMedia kind={kind==="photo"?"PHOTO":"VIDEO"} notify={setMessage}/>;
  return <main className="playback-page playback-media-page"><aside className="playback-sidebar"><PlaybackVehicleTree value={vehicle} onChange={v => {setVehicle(v);setQueried(false);}} /><div className="playback-media-side-note">{tr("本地演示车辆 · ")}{tr(title)}</div></aside><section className="playback-media-workspace"><form className="playback-media-filters" onSubmit={e => {e.preventDefault();query();}}><label>{tr("开始时间")}<input type="datetime-local" aria-label={tr("录像开始时间")} value={start} onChange={e=>setStart(e.target.value)} /></label><label>{tr("结束时间")}<input type="datetime-local" aria-label={tr("录像结束时间")} value={end} onChange={e=>setEnd(e.target.value)} /></label><fieldset><legend>{tr("录像位置")}</legend>{["设备","服务器"].map(value=><label key={value}><input type="radio" name="record-location" value={value} checked={location===value} onChange={()=>setLocation(value)} />{tr(value)}</label>)}</fieldset><MotionButton kind="query" className="primary"/></form>{message && <p className="playback-media-feedback" role="status">{tr(message)}</p>}<div className="playback-media-summary"><table><thead><tr>{["车辆","总数量","总大小","总时长","查询结果"].map(t=><th title={fullText(t)} key={t}>{tr(t)}</th>)}</tr></thead><tbody>{queried && <tr><td>{vehicle?.name}</td><td>{tr("1（演示）")}</td><td>{tr("12 MB（演示）")}</td><td>{tr("00:02:00（演示）")}</td><td>{tr("未连接录像设备")}</td></tr>}</tbody></table>{!queried && <div className="playback-empty">{tr("暂无数据")}</div>}</div><div className="playback-media-files"><table><thead><tr>{["序号","车辆","通道号","开始时间","结束时间","录像时长","录像大小","资源类型","码流类型","来源","上传到服务器","状态","播放","文件操作"].map(t=><th title={fullText(t)} key={t}>{tr(t)}</th>)}</tr></thead><tbody>{queried && <tr><td>1</td><td>{vehicle?.name}</td><td>1</td><td>{tv(start.replace("T"," "))}</td><td>{tv(end.replace("T"," "))}</td><td>00:02:00</td><td>12 MB</td><td>{tr("音视频（演示）")}</td><td>{tr("主码流")}</td><td>{tv(location)}</td><td>{tr("未上传")}</td><td>{tr("未接入设备")}</td><td><button className="playback-table-link" onClick={()=>setDialog(true)}>{tr("播放")}</button></td><td><MotionButton kind="export" className="playback-table-link" onClick={()=>csv('录像演示文件信息.csv', [['车辆','通道号','开始时间','结束时间','状态'],[vehicle?.name || '',1,start,end,'本地演示，无真实录像文件']])}>{tr("导出信息")}</MotionButton></td></tr>}</tbody></table>{!queried && <div className="playback-empty">{tr("暂无数据")}</div>}</div></section>{dialog && <div className="playback-modal-backdrop" onClick={()=>setDialog(false)}><section className="playback-modal" role="dialog" aria-label={tr("录像播放")} aria-modal="true" onClick={e=>e.stopPropagation()}><h2>{tr("录像播放")}<button aria-label={tr("关闭录像播放")} onClick={()=>setDialog(false)}><X size={18} /></button></h2><div className="playback-video"><Video size={42}/><p>{tr("未连接真实录像源")}</p><span>{tr("此项是文件列表交互演示，不提供虚构视频。")}</span></div></section></div>}</main>;
}
