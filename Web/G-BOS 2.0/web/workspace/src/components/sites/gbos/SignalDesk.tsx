"use client";
import {useMemo,useEffect,useState,useRef,type PointerEvent} from "react";
import {api,setBackendMode,type BusinessPage} from "./business-api";
import {VehicleFolderPicker} from "./VehicleFolderPicker";
import {mergeOrganizationFleet,useVehicleOrganizationDirectory,VehicleOrganizationContext} from "./vehicle-organizations";
import type {Vehicle} from "./data";
import {readMonitorVehicle} from "./fleet-regions";
import {beijingDate,beijingTime,telemetryTime} from "./beijing-time";
import {SUBSYSTEM_OPTIONS,getSignalDefinition} from "./subsystem-analyzer";
import type {WindowData} from "./SignalExplorer";
import {diagnose,summarizeAround,type DiagnosticData} from "./signal-diagnostics";
import {signalReport} from "./signal-report";
import {SignalReportDialog} from "./SignalReportDialog";
import s from "./SignalDesk.module.css";

type Span=[number,number];
type Track=WindowData & {diagnostics?:DiagnosticData;labels?:string[]; changes?:number;partialStates?:boolean;error?:string};
type Incident={title:string;at:number;end?:number;gap?:boolean};
const V="vehicleControlUnit";
const defaults=["车速(km/h)","加速踏板开度(%)","制动踏板开度(%)","电池电压(V)","DC/DC 状态"].map(f=>V+"|"+f);
const colors=["#117e74","#486bdb","#aa611c","#8650bd","#137dbb","#bd426b","#426e45","#8f695e"];
const options=SUBSYSTEM_OPTIONS.flatMap(sys=>sys.fields.map(field=>({
  id:sys.path+"|"+field,field,system:sys.path,title:sys.label,
  state:["definition_state","fault_code"].includes(getSignalDefinition(field).semanticType)
})));
const lookup=new Map(options.map(o=>[o.id,o]));
const tick=(ms:number)=>beijingTime(ms).slice(5);
const stamp=(ms:number)=>beijingTime(ms).slice(11);
const iso=(ms:number)=>new Date(ms).toISOString();
const day=(date:string)=>telemetryTime(date+" 00:00:00");
const empty:Track={points:[],raw:true,input:0,filtered:0};
const seconds=(n:number)=>Math.round(n/1000).toLocaleString()+" 秒";
const label=(t:Track,v:number)=>t.labels?.[v]??String(+v.toFixed(3));
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

async function readTrack(id:string,key:string,[a,b]:Span,raw:boolean,signal:AbortSignal){
  const o=lookup.get(key)!;
  const data=await api<Track>("/gbos2/reports/signal-window/query","POST",{page:1,pageSize:1,filters:{
    vehicleId:id,subsystem:o.system,signalField:o.field,from:iso(a),to:iso(b+1),
    mode:o.state?"state":"number",pixels:String(Math.max(560,window.innerWidth-440)),detail:raw?"raw":"plot"
  }},signal);
  if(!Array.isArray(data?.points))throw new Error("信号响应不完整");
  return data;
}

function sample(t:Track|undefined,ms:number|undefined){
  if(!t||ms==null)return "—";
  let l=0,r=t.points.length;
  while(l<r){const i=(l+r)>>1;if(t.points[i][0]<ms)l=i+1;else r=i}
  const p=t.points[l];
  return p?.[0]===ms?label(t,p[1]):"—";
}

function path(t:Track,x:(n:number)=>number){
  const low=t.metrics?.min??0,high=t.metrics?.max??1;
  const y=(n:number)=>high===low?48:83-70*(n-low)/(high-low);
  return t.points.map(([at,val,gap],i)=>{
    const pos=x(at).toFixed(2),v=y(val).toFixed(2);
    return !i||gap!=null?"M"+pos+" "+v+"h0.2":t.labels?"H"+pos+"V"+v:"L"+pos+" "+v;
  }).join("");
}

export default function SignalDesk(){
  const [fleet,setFleet]=useState<Vehicle[]>([]);
  const [overlay,setOverlay]=useState<HTMLDivElement|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [active,pickCar]=useState("");
  const [ready,setReady]=useState(false);
  const directory=useVehicleOrganizationDirectory(ready);
  const cars=mergeOrganizationFleet(fleet,directory.directory);
  const byId=new Map(cars.map(c=>[c.id,c]));
  const selectedIds=selected.filter(id=>byId.has(id));
  const car=selectedIds.includes(active)?active:selectedIds[0]??"";
  const [dates,setDates]=useState<[string,string]>(["",""]);
  const [windowMs,setWindow]=useState<Span>();
  const [keys,setKeys]=useState<string[]>([]);
  const [tracks,setTracks]=useState<Record<string,Track>>({});
  const [events,setEvents]=useState<Incident[]>([]);
  const [eventNote,setNote]=useState("");
  const [error,setError]=useState("");
  const [find,setFind]=useState("");
  const [group,setGroup]=useState("");
  const [cursor,move]=useState<number>();
  const [drag,setDrag]=useState<number>();
  const down=useRef<number|undefined>(undefined);
  const startDrag=setDrag;
  const [playing,play]=useState(false);
  const [hover,setHover]=useState<{ms:number;values:Record<string,Track>}>();
  const [pins,pin]=useState<number[]>([]);
  const [exact,setExact]=useState<Record<string,Track>>({});
  const [focus,choose]=useState<number>();
  const [radius,setRadius]=useState(300);
  const [scheme,setScheme]=useState<Record<string,string[]>>({});
  const [owner,setOwner]=useState("");
  const [rule,setRule]=useState("");
  const [retry,refresh]=useState(0);
  const [a,b]=windowMs??[day(dates[0]),day(dates[1])+86400000-1];
  const valid=Number.isFinite(a)&&b>a&&b-a<31*86400000;
  const x=(t:number)=>1000*(t-a)/(b-a);
  const reset=()=>{play(false);pin([]);move(undefined);startDrag(undefined)};
  const zoom=(span?:Span)=>{reset();setWindow(span)};
  const compare=(left:number,right:number)=>{
    const margin=clamp(Math.round((right-left)*.12),30000,300000);
    zoom([Math.max(a,left-margin),Math.min(b,right+margin)]);
    choose(left);
    pin([left,right]);
  };
  const center=(at:number,n=radius)=>{choose(at);setRadius(n);zoom([at-n*1000,at+n*1000])};

  useEffect(()=>{
    const controller=new AbortController();
    const q=new URLSearchParams(location.search);
    async function init(){
    await Promise.resolve();
    if(controller.signal.aborted)return;
    const date=q.get("from")||beijingDate();
    setDates([date,q.get("to")||date]);
    const key=(q.get("system")||V)+"|"+q.get("field");
    setKeys([...new Set([...(lookup.has(key)?[key]:[]),...defaults.filter(k=>lookup.has(k))])]);
    const at=telemetryTime(q.get("at"));
    const until=telemetryTime(q.get("until"));
    if(Number.isFinite(at)){
      choose(at);
      if(until>at && until-at<30*86400000){setWindow([at-60000,until+60000]);pin([at,until])}
      else setWindow([at-300000,at+300000]);
    }
      const user=await api<{permissions:string[];user:{userId:string;tenantId:string}}>("/system/user/getInfo","GET",undefined,controller.signal);
      const can=(v:string)=>user.permissions?.some(p=>p==="*"||p==="*:*:*"||p===v);
      if(!can("gbos2:report:read"))throw new Error("当前账号没有报表读取权限");
      if(controller.signal.aborted)return;
      setBackendMode(true);
      setReady(true);
      setSelected([...new Set([q.get("vehicleId")||"",...q.getAll("vehicleIds").flatMap(v=>v.split(","))].filter(Boolean))]);
      const storage="signal-schemes:"+user.user.tenantId+":"+user.user.userId;
      setOwner(storage);
      try{setScheme(JSON.parse(localStorage.getItem(storage)||"{}"))}catch{}
      const endpoint=can("gbos2:monitor:read")?"/gbos2/monitor/query":"/gbos2/assets/vehicles/query";
      const list=[];
      for(let page=1;page<=25;page++){
        const res=await api<BusinessPage>(endpoint,"POST",{page,pageSize:200,filters:{}},controller.signal);
        list.push(...res.rows.map(row=>readMonitorVehicle(row)));
        if(list.length>=res.total||!res.rows.length)break;
      }
      if(controller.signal.aborted)return;
      setFleet(list);
    }
    init().catch(e=>{if(!controller.signal.aborted)setError(e.message)});
    return ()=>controller.abort();
  },[]);

  const [report,setReport]=useState<ReturnType<typeof signalReport>>();
  const [loadedScope,setLoadedScope]=useState("");
  const token=JSON.stringify([car,a,b,keys,retry,!!windowMs]);
  useEffect(()=>{
    const controller=new AbortController(), sig=controller.signal;
    queueMicrotask(()=>{
    if(sig.aborted)return;
    setLoadedScope("");
    setTracks({});setEvents([]);setNote("");setRule("");
    if(!car||!valid)return;
    async function alarms(){
      const found:Incident[]=[];
      for(let page=1;page<=10;page++){
        const res=await api<BusinessPage>("/gbos2/events/query","POST",{page,pageSize:200,filters:{vehicleId:car,from:iso(a),to:iso(b+1)}},sig);
        for(const r of res.rows){
          if(r.vehicleId && String(r.vehicleId)!==car)continue;
          const at=telemetryTime(r.报警开始时间||r.开始时间||r.occurredAt);
          const end=telemetryTime(r.报警结束时间||r.结束时间||r.恢复时间);
          if(at>=a&&at<=b)found.push({at,title:String(r.报警类型||r.故障类型||r.故障码||"报警"),end:end>=at?end:undefined});
        }
        if(page*200>=res.total)break;
        if(page===10)setNote("仅显示前 2000 条报警");
      }
      if(!sig.aborted)setEvents(found);
    }
    const alarmTask=alarms().catch(()=>{if(!sig.aborted)setNote("报警查询不可用，请检查报警权限")});
    async function run(){
      for(const key of keys){
        if(sig.aborted)break;
        let t:Track;
        try{t=await readTrack(car,key,[a,b],!!windowMs,sig)}
        catch(e){t={...empty,error:e instanceof Error?e.message:"读取失败"}}
        if(!sig.aborted)setTracks(old=>({...old,[key]:t}));
      }
    }
    void Promise.all([alarmTask,run()]).then(()=>{if(!sig.aborted)setLoadedScope(token)});
    });
    return ()=>controller.abort();
  },[car,a,b,valid,keys,windowMs,retry,token]);

  useEffect(()=>{
    const c=new AbortController();
    async function run(){
      await Promise.resolve();
      if(c.signal.aborted)return;
      setExact({});
      for(const ms of pins)for(const key of keys){
        if(c.signal.aborted)return;
        if(tracks[key]?.raw||!tracks[key]||sample(tracks[key],ms)!=="—")continue;
        try{
          const val=await readTrack(car,key,[ms,ms],true,c.signal);
          if(!c.signal.aborted)setExact(old=>({...old,[key+ms]:val}));
        }catch{if(!c.signal.aborted)setExact(old=>({...old,[key+ms]:{...empty,error:"读取失败"}}))}
      }
    }
    void run();
    return ()=>c.abort();
  },[pins,keys,car,tracks]);

  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>move(old=>Math.min((old??a)+1000,b)),1000);
    return ()=>clearInterval(timer);
  },[playing,a,b]);
  useEffect(()=>{
    if(cursor!==b||!playing)return;
    const stop=setTimeout(()=>play(false),0);
    return ()=>clearTimeout(stop);
  },[cursor,b,playing]);
  useEffect(()=>{
    if(cursor==null||drag!=null||!car||!keys.every(key=>tracks[key]))return;
    const c=new AbortController();
    const timer=setTimeout(async()=>{
      const values:Record<string,Track>={};
      for(const key of keys){
        if(c.signal.aborted)return;
        if(tracks[key].raw||sample(tracks[key],cursor)!=="—")continue;
        try{values[key]=await readTrack(car,key,[cursor,cursor],true,c.signal)}catch{continue}
      }
      if(!c.signal.aborted)setHover({ms:cursor,values});
    },350);
    return ()=>{clearTimeout(timer);c.abort()};
  },[cursor,drag,keys,tracks,car]);

  const diagnosis=useMemo(()=>diagnose(tracks),[tracks]);
  const filtered=diagnosis.findings.filter(f=>!rule||f.title===rule);
  const checked=Object.values(tracks).filter(t=>t.diagnostics&&t.points.length).length;
  const missingPedals=["加速踏板开度(%)","制动踏板开度(%)"].map(f=>V+"|"+f).filter(k=>lookup.has(k)&&!keys.includes(k));
  const incidents=[...events];
  for(const key of keys){
    const t=tracks[key],o=lookup.get(key)!;
    for(const [, ,l,r] of t?.points??[])if(l!=null&&r!=null)
      incidents.push({at:l,end:r,title:o.field+" · 采样间隔",gap:true});
  }
  incidents.sort((i,j)=>Number(!!i.gap)-Number(!!j.gap)||(i.gap?(j.end!-j.at)-(i.end!-i.at):i.at-j.at));
  const time=(e:PointerEvent<SVGSVGElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    return clamp(Math.round((a+(b-a)*(e.clientX-rect.left)/rect.width)/1000)*1000,a,b);
  };
  const read=(key:string,t:number)=>{
    const item=exact[key+t];
    if(item?.error)return "查询失败";
    return sample(item??tracks[key],t);
  };
  const setSignals=(next:string[])=>{reset();setKeys(next)};
  const save=()=>{
    const name=prompt("方案名称（保存在本机当前账号）")?.trim();
    if(!name||!owner)return;
    const next={...scheme,[name]:keys};
    try{localStorage.setItem(owner,JSON.stringify(next));setScheme(next)}catch{setError("本机存储不可用")}
  };
  const current=byId.get(car);
  function selectVehicles(ids:string[],next=ids.find(id=>!selectedIds.includes(id))??(ids.includes(car)?car:ids[0]??"")){
    setSelected(ids);
    pickCar(next);
    if(next!==car){
      choose(undefined);
      zoom();
      setHover(undefined);
      setExact({});
      setTracks({});
      setEvents([]);
    }
  }
  const total=Object.keys(tracks).length;
  const at=cursor??pins.at(-1)??focus;
  return <VehicleOrganizationContext.Provider value={directory}>
    <div ref={setOverlay}/>
    {report&&<SignalReportDialog report={report} close={()=>setReport(undefined)}/>}
    <main className={s.desk}>
    <header><a href="/index">G-BOS　/　工作台</a><h1>信号分析</h1><small>v0.11.3</small><span>北京时间 · UTC+8</span></header>
    <div className={s.toolbar}>
      <VehicleFolderPicker vehicles={cars} selectedIds={selectedIds} onChange={selectVehicles}
        emptyMeansAll={false} searchLabel="搜索工作台车辆" overlay={overlay}/>
      {dates.map((d,i)=><label key={i}>{i?"至":"从"} <input type="date" value={d} onChange={e=>{setDates(i?[dates[0],e.target.value]:[e.target.value,dates[1]]);choose(undefined);zoom()}}/></label>)}
      <button onClick={()=>refresh(n=>n+1)}>重新读取</button>
      <button disabled={!keys.length||!owner} onClick={save}>保存方案</button>
      <select aria-label="使用方案" value="" onChange={e=>{if(e.target.value)setSignals(scheme[e.target.value].filter(k=>lookup.has(k)).slice(0,8))}}>
        <option value="">我的方案</option>{Object.keys(scheme).map(k=><option key={k}>{k}</option>)}
      </select>
    </div>
    {selectedIds.length>1&&<nav className={s.cars} aria-label="切换已选车辆">
      <strong>当前分析</strong>
      {selectedIds.map(id=><button key={id} type="button" aria-pressed={car===id}
        onClick={()=>selectVehicles(selectedIds,id)}>{byId.get(id)?.name}</button>)}
    </nav>}
    {directory.directory && selected.length>selectedIds.length&&<p role="status">有 {selected.length-selectedIds.length} 辆车不在当前车辆目录中，请重新选择。</p>}
    <div className={s.grid}>
      <aside><h2>信号库　{keys.length} / 8</h2>
        <input placeholder="搜索信号或子系统" value={find} onChange={e=>setFind(e.target.value)}/>
        <select aria-label="子系统" value={group} onChange={e=>setGroup(e.target.value)}><option value="">全部子系统</option>{SUBSYSTEM_OPTIONS.map(o=><option key={o.path} value={o.path}>{o.label}</option>)}</select>
        <div className={s.list}>{SUBSYSTEM_OPTIONS.filter(o=>!group||group===o.path).map(o=>{
          const matches=options.filter(f=>f.system===o.path&&(o.label+f.field).toLowerCase().includes(find.toLowerCase()));
          return matches.length?<details key={o.path} open={!!find||!!group||o.path===V}><summary>{o.label} · {matches.length}</summary>
            {matches.map(f=><label key={f.id}><input type="checkbox" checked={keys.includes(f.id)} disabled={keys.length>=8&&!keys.includes(f.id)} onChange={()=>setSignals(keys.includes(f.id)?keys.filter(k=>k!==f.id):[...keys,f.id])}/>{f.field}</label>)}
          </details>:null;
        })}</div>
      </aside>
      <section>
        <div className={s.heading}><h2>{current?.name||"同步波形"}</h2>
          {valid&&<span>{tick(a)} — {tick(b)}</span>}
          <button disabled={!valid||token!==loadedScope||!current||!keys.some(k=>tracks[k]?.metrics?.count)}
            title={windowMs?"按框选时间与当前信号生成":"按当前时间窗生成，可拖动框选缩小范围"}
            onClick={()=>{play(false);setReport(signalReport(current!.name,a,b,tracks,[...events].sort((l,r)=>l.at-r.at),eventNote,focus))}}>
            {windowMs?"框选生成专项报告":"生成专项报告"}</button>
          <button onClick={()=>{choose(undefined);zoom()}}>恢复全窗</button>
          {car&&valid&&<button onClick={()=>{if(!playing && (cursor==null||cursor>=b))move(pins[0]??focus??a);play(!playing)}}>{playing?"暂停":"逐秒播放"}</button>}
          <button onClick={reset}>清除游标</button>
        </div>
        {error&&<p role="alert">{error}　<a href="/index">返回工作台登录</a></p>}
        {!car||!valid||!keys.length?<p>{!car?"请选择车辆":!valid?"请选择 1 至 31 天的有效区间":"从左侧选择信号"}</p>:<>
          <div className={s.help}>拖选放大 · 点击设置 A / B 游标 · 双击恢复　{total}/{keys.length} 路已响应
            <b>{at!=null?tick(at):"移动查看同一秒绘图值"}</b></div>
          <div className={s.chart}>
            <div className={s.row}><strong>事件时间轴</strong>
              <div className={s.rail}>{events.map((e,i)=><button key={i} title={e.title+" "+tick(e.at)} style={{left:x(e.at)/10+"%",width:Math.max(.45,(x(Math.min(b,e.end??e.at))-x(e.at))/10)+"%"}} onClick={()=>center(e.at,radius)}/>)}
              {!events.length&&<small>{eventNote||"本窗未返回报警"}</small>}</div>
            </div>
            {keys.map((key,i)=>{
              const t=tracks[key],o=lookup.get(key)!,color=colors[i],m=t?.metrics;
              const readings=pins.map(p=>read(key,p));
              const delta=pins.length===2&&!t?.labels&&readings.every(v=>Number.isFinite(Number(v)))?+(Number(readings[1])-Number(readings[0])).toFixed(3):null;
              return <div key={key} className={s.row}>
                <div className={s.info} style={{borderColor:color}}>
                  <button title="移除此信号" onClick={()=>setSignals(keys.filter(k=>key!==k))}>×</button>
                  <small>{o.title}</small><strong>{o.field}</strong>
                  <b style={{color}}>{sample((hover && hover.ms===at ? hover.values[key]:undefined)??exact[key+at]??t,at)}</b>
                  {m&&<small>{t.labels?t.changes+" 次切换":m.min+" ~ "+m.max} · {m.count.toLocaleString()} 点{t.raw?"":" · 抽稀"}</small>}
                </div>
                <div className={s.lane}>
                  {!t?.points.length&&<small>{!t?"读取中…":t.error||"该时段没有有效记录"}</small>}
                  <svg viewBox="0 0 1000 96" preserveAspectRatio="none" aria-label={o.field}
                    onPointerDown={e=>{if(e.button!==0)return;play(false);e.currentTarget.setPointerCapture(e.pointerId);down.current=time(e);startDrag(down.current);move(down.current)}}
                    onPointerMove={e=>{if(!playing)move(time(e))}} onPointerLeave={()=>{if(drag==null&&!playing)move(undefined)}} onPointerCancel={()=>{down.current=undefined;reset()}}
                    onDoubleClick={()=>{choose(undefined);zoom()}}
                    onPointerUp={e=>{
                      const drag=down.current;down.current=undefined;
                      if(drag==null)return;
                      const end=time(e);startDrag(undefined);
                      if(Math.abs(x(end)-x(drag))>7&&Math.abs(end-drag)>=2000)zoom([Math.min(end,drag),Math.max(end,drag)]);
                      else pin(old=>old.length===2?[end]:[...old,end]);
                    }}>
                    {t?.points.map(([, ,l,r],idx)=>l!=null&&r!=null?<rect key={idx} x={x(l)} width={x(r)-x(l)} y="0" height="96" fill="#f7b544" opacity=".18"/>:null)}
                    {events.map((e,k)=><g key={k}>
                      {e.end&&<rect x={x(e.at)} width={x(Math.min(e.end,b))-x(e.at)} height="96" fill="#df4646" opacity=".08"/>}
                      <line x1={x(e.at)} x2={x(e.at)} y2="96" stroke="#d95858" strokeDasharray="3 3"/>
                      {e.end&&<line x1={x(e.end)} x2={x(e.end)} y2="96" stroke="#188363" strokeDasharray="3 3"/>}
                    </g>)}
                    {t&&<path d={path(t,x)} fill="none" stroke={color} strokeLinecap="round" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>}
                    {drag!=null&&cursor!=null&&<rect x={Math.min(x(drag),x(cursor))} width={Math.abs(x(cursor)-x(drag))} height="96" fill="#198aaf" opacity=".14"/>}
                    {[pins[0],pins[1],at].map((n,k)=>n!=null&&<line key={k} x1={x(n)} x2={x(n)} y2="96" stroke={["#1459be","#9c41a7","#334950"][k]} strokeDasharray={k===2?"4 3":undefined}/>)}
                  </svg>
                  {!!pins.length&&<div className={s.pins}>A {readings[0]}　{pins.length>1&&<>B {readings[1]}　{delta!=null&&<>Δ {delta}</>}</>}</div>}
                </div>
              </div>
            })}
            <div className={s.axis}>{[0,.25,.5,.75,1].map(k=><span key={k}>{b-a>=86400000?tick(Math.round((a+k*(b-a))/1000)*1000):stamp(Math.min(b,Math.round((a+k*(b-a))/1000)*1000))}</span>)}</div>
          </div>
          <div className={s.help}>🟠 采样间隔　🔴 报警开始　🟢 报警结束　悬停回查同秒记录，— 表示未取到有效值。
          {pins.length>0&&<b>A {tick(pins[0])} {pins.length===2&&<>　B {tick(pins[1])}　相隔 {seconds(Math.abs(pins[1]-pins[0]))}</>}</b>}</div>
          <div className={s.diagnostics}>
            <div className={s.heading}>
              <h2>异常事件中心</h2><span>{current?.name} · 已核查 {checked}/{keys.length} 路 · {diagnosis.findings.length} 项待核查</span>
              <select aria-label="筛选异常类型" value={rule} onChange={e=>setRule(e.target.value)}>
                <option value="">全部类型</option>
                {Array.from(new Set(diagnosis.findings.map(f=>f.title))).map(title=><option key={title}>{title}</option>)}
              </select>
              {missingPedals.length>0&&<button disabled={keys.length+missingPedals.length>8||!missingPedals.length}
                onClick={()=>setSignals([...keys,...missingPedals])}>加入双踏板核查</button>}
            </div>
            <details><summary>查看判定规则与限制</summary>
              原始归档相邻帧间隔 ≥60 秒，或有效信号间隔 ≥60 秒且中间有缺值。车速、电池电压、踏板开度连续三秒中间点相对两端突变至少 30 km/h、100 V、60 个百分点，两端差不超过阈值的 10%。非零值连续 300 秒完全相同提示复核。双踏板均 ≥20% 持续至少三个同秒采样。越界使用原有物理筛选与踏板百分比范围。均为筛查条件，不代表故障确诊。
            </details>
            {!!diagnosis.omitted&&<small>各信号每条规则最多保留 40 项证据，另有 {diagnosis.omitted} 项未展开。</small>}
            {diagnosis.partial&&<small>踏板区间过多，仅核对前 2048 段，请缩小范围。</small>}
            {total===keys.length&&checked<total&&<p>部分信号不可用或缺少有效数据，请检查波形提示。</p>}
            <div className={s.findings}>
            {filtered.slice(0,100).map((f,i)=><article key={i}>
              <div><strong>{f.title}</strong>　{tick(f.from)}{f.to!==f.from&&" — "+tick(f.to)+" · "+seconds(f.to-f.from)}
              <div>{f.evidence}</div>
              <small>{f.signals.map(key=>lookup.get(key)?.field).join(" · ")}</small></div>
              <button onClick={()=>f.to>f.from?compare(f.from,f.to):center(f.from,30)}>{f.from===f.to?"定位":"对照两端"}</button>
            </article>)}
            </div>
            {!filtered.length&&<p>{total<keys.length?"正在读取并核查原始记录…":!checked?"当前范围没有可核查的有效信号":rule?"该类型本窗无匹配项":"已核查信号未命中上述规则"}</p>}
            {filtered.length>100&&<small>显示前 100 项，请按类型筛选或缩小时间范围。</small>}
            {focus!=null && focus-a===30000 && b-focus===30000 && <div className={s.context}>
              <strong>事件前后对比 · {tick(focus)} 前 30 秒 → 触发时刻至后 30 秒</strong>
              {summarizeAround(focus,tracks).map((line,i)=><div key={i}>{line}</div>)}
            </div>}
          </div>
          <div className={s.heading}><h2>事件回放</h2>
            <span>以事件或 A 游标为中心</span>
            {[30,300,1800].map(n=><button key={n} disabled={pins[0]==null&&focus==null&&!incidents.length}
              onClick={()=>center(pins[0]??focus??incidents[0].at,n)}>± {n===30?"30 秒":n/60+" 分钟"}</button>)}
          </div>
          {eventNote&&<small>{eventNote}</small>}
          <div className={s.events}>{incidents.length===0?<p>当前区间没有可回放的事件</p>:incidents.slice(0,200).map((e,i)=>
            <div key={i}><b style={{color:e.gap?"#995510":"#c13944"}}>{e.title}</b>
            <button onClick={()=>center(e.at,radius)}>{tick(e.at)}</button>
            {!e.gap&&<button onClick={()=>center(e.at,30)}>报警前后分析</button>}
            {e.end!=null?<><span>{seconds(e.end-e.at)}</span><button onClick={()=>center(e.end!,radius)}>{e.gap?"间隔后":"结束"} {tick(e.end)}</button>
            {e.end>e.at&&e.end<=b&&<button onClick={()=>compare(e.at,e.end!)}>对照两端</button>}</>:<small>无结束记录</small>}</div>)}</div>
          {incidents.length>200&&<small>展示前 200 项，缩小时间窗可查看其他记录。</small>}
          <div className={s.summary}><strong>窗口分析</strong>
            {pins.length===2&&<p>双游标相隔 {seconds(Math.abs(pins[1]-pins[0]))}。{keys.map(k=>{
              const l=read(k,pins[0]),r=read(k,pins[1]);
              if(l==="—"||r==="—"||!tracks[k]?.labels)return null;
              return <span key={k}>{lookup.get(k)?.field} {l===r?"两端均为"+l:l+" → "+r}。 </span>;
            })}两端读数无法证明中间状态连续。</p>}
            {keys.map(key=>{
              const t=tracks[key],m=t?.metrics;
              if(!m)return null;
              const step=m.motion.largestStep;
              return <p key={key}>{lookup.get(key)?.field} · {t.labels?
                <>起始 {label(t,m.first)}，结束 {label(t,m.last)}，观测到 {t.changes} 次状态切换{t.partialStates?"（波形仅展示部分切换）":""}</>:
                <>均值 {m.avg}，峰值 <button onClick={()=>center(m.maxAt)}>{m.max} @ {tick(m.maxAt)}</button>
                {step&&<>，最大相邻变化 <button onClick={()=>center(step.at)}>{step.delta} @ {tick(step.at)}</button></>}</>}
                {t.longestGap&&<>。最长采样间隔 {seconds(t.longestGap[1]-t.longestGap[0])}，{tick(t.longestGap[0])} 至 {tick(t.longestGap[1])}</>}</p>;
            })}
          </div>
        </>}
      </section>
    </div>
  </main></VehicleOrganizationContext.Provider>
}
