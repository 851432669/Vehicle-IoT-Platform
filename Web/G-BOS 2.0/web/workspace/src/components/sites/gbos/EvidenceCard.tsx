"use client";
import {useEffect,useState} from "react";
import type {Evidence,EventRef} from "@/server/ai/evidence";
import {api,BusinessApiError} from "./business-api";
import {beijingTime} from "./beijing-time";
import {geometry,reading,type Frame} from "./evidence-series";
import css from "./EvidenceCard.module.css";

const colors=["#087c6b","#306cbd","#a06322","#7455be"];
const clock=(t:number)=>beijingTime(t).slice(11);
const systems:Record<string,string>={vehicleControlUnit:"整车",DrivingMotor:"电机",InstrumentSystem:"仪表",ThermalManagement:"热管理",Air:"空调",PowerBattery:"电池",TirePressure:"胎压",Ecas:"ECAS"};
type Props={evidence:Evidence};
function Timeline({evidence:e,event,at}:{evidence:Evidence;event:EventRef;at:number}){
 const [rows,setRows]=useState<(Frame|undefined)[]>([]);
 const [reload,retry]=useState(0);
 const [cursor,move]=useState(at);
 const [radius,zoom]=useState(30);
 const [raw,expand]=useState(false);
 const lo=at-61000,hi=at+61000,start=at-radius*1000,end=at+radius*1000;
 const x=(t:number)=>100*(t-start)/(end-start);
 useEffect(()=>{
   const controller=new AbortController();
   async function read(){
     const results:(Frame|undefined)[]=[];
     for(const s of e.signals){
       if(controller.signal.aborted)return;
       let frame:Frame|undefined;
       for(let attempt=0;attempt<2;attempt++){
         if(controller.signal.aborted)return;
         try{
           const data=await api<Frame>("/gbos2/reports/signal-window/query","POST",{page:1,pageSize:1,filters:{
             vehicleId:e.id,subsystem:s.system,signalField:s.field,mode:s.state?"state":"number",pixels:"1000",detail:"raw",
             from:new Date(lo).toISOString(),to:new Date(hi+1).toISOString()
           }},controller.signal);
           if(Array.isArray(data.points))frame=data;
           break;
         }catch(error){
           if(controller.signal.aborted)return;
           if(attempt || (error instanceof BusinessApiError && error.status<500 && error.status!==429))break;
           await new Promise(resolve=>setTimeout(resolve,400));
         }
       }
       results.push(frame);
       if(!controller.signal.aborted)setRows([...results]);
     }
   }
   void read();return ()=>controller.abort();
 },[lo,hi,e.id,e.signals,reload]);
 const link=(s:Evidence["signals"][number])=>"/signal-analysis?"+new URLSearchParams({vehicleId:e.id,system:s.system,field:s.field,from:e.from,to:e.to,at:new Date(cursor).toISOString()});
 const available=rows.filter(r=>r?.raw&&r.points.some(p=>p[0]>=start&&p[0]<=end)).length;
 const gap=event.end;
 return <>
 <div className={css.controls}>
 <strong>{beijingTime(cursor)} <small>北京时间</small></strong>
 <div>{[10,30,60].map(r=><button key={r} aria-pressed={radius===r} onClick={()=>{zoom(r);move(at)}}>±{r} 秒</button>)}</div>
 </div>
 <div className={css.plot} onPointerMove={ev=>{
    if(raw||ev.pointerType==="touch")return;
    const box=ev.currentTarget.getBoundingClientRect();move(start+1000*Math.round((ev.clientX-box.left)/box.width*2*radius));
 }} onPointerLeave={()=>{if(!raw)move(at)}} onClick={ev=>{
    const box=ev.currentTarget.getBoundingClientRect();
    move(start+1000*Math.round((ev.clientX-box.left)/box.width*2*radius));expand(true);
 }}>
 {e.signals.map((s,i)=>{
   const r=rows[i],color=colors[i%colors.length],drawing=r&&geometry(r,start,end);
   const value=i>=rows.length?"读取中…":reading(r,cursor);
   const point=drawing?.coords.find(p=>p.t===cursor);
   return <div key={s.system+s.field} className={css.track}>
     <div><span><i style={{background:color}}/>{systems[s.system]} · {s.field}</span><b style={{color}}>{value}</b></div>
     {drawing?.coords.length?<div className={css.graph}>
       <svg viewBox="0 0 1000 52" preserveAspectRatio="none">
         {drawing.gaps.map(g=><rect key={g.x} {...g} height="52" fill="#db97201a"/>)}
         <path d={drawing.path} stroke={color} strokeWidth="1.9" fill="none" vectorEffect="non-scaling-stroke"/>
       </svg>
       {drawing.coords.map((p,j)=>p.t===cursor||((!j||p.t-drawing.coords[j-1].t>1000)&&(!drawing.coords[j+1]||drawing.coords[j+1].t-p.t>1000))?<i key={p.t} style={{left:x(p.t)+"%",top:p.y/52*100+"%",background:color,width:p===point?8:5,height:p===point?8:5}}/>:null)}
     </div>:null}
   </div>
 })}
 {gap&&<div className={css.band} style={{left:Math.max(0,x(event.at))+"%",right:Math.max(0,100-x(gap))+"%"}}/>}
 <div className={css.marker} style={{left:x(at)+"%"}}/>
 <div className={css.cross} style={{left:x(cursor)+"%"}}/>
 </div>
 <div className={css.axis}><span>{clock(start)}</span><b>{event.label} · {clock(at)}</b><span>{clock(end)}</span></div>
 <input aria-label="逐秒查看信号" type="range" min={start} max={end} step={1000} value={cursor} onChange={ev=>{move(Number(ev.target.value));expand(true)}}/>
 <div className={css.controls}>{rows.length===e.signals.length&&rows.includes(undefined)&&<button onClick={()=>{setRows([]);retry(n=>n+1)}}>重新读取</button>}<small>{rows.length<e.signals.length?"正在读取原始帧":available+"/"+rows.length+" 路有帧"} · 各行独立量程 · 浅橙色为采样间隔</small>
 <button onClick={()=>expand(!raw)}>{raw?"收起原始帧":"查看原始帧"}</button></div>
 {raw&&<div className={css.table}><table><thead><tr><th>信号 / 工作台 ↗</th>{[-1,0,1].map(i=><th key={i}>{clock(cursor+i*1000)}</th>)}</tr></thead>
 <tbody>{e.signals.map((s,i)=><tr key={i}><td><a href={link(s)} target="_blank" rel="noopener noreferrer">{s.field} ↗</a></td>
 {[-1,0,1].map(n=><td key={n}>{i>=rows.length?"读取中":reading(rows[i],cursor+n*1000)}</td>)}</tr>)}</tbody></table></div>}
 <a href={link(e.signals[0])} target="_blank" rel="noopener noreferrer">在信号分析工作台定位此刻 ↗</a>
 </>;
}
export function EvidenceCard({evidence:e}:Props){
 const [idx,choose]=useState(0),[right,side]=useState(false),[opened,open]=useState(false);
 const event=e.events[idx]||e.events[0];
 if(!event||!e.signals.length)return null;
 const at=right&&event.end||event.at;
 return <section className={css.card} aria-label="诊断证据">
 <header><strong>诊断证据 · {e.vehicle}</strong><small>{e.signals.length} 路信号 · 按需读取</small></header>
 {e.quality&&<details><summary style={{cursor:"pointer",color:e.quality.startsWith("关键读数通过")?"#07715d":"#965608"}}>质量检查 · {e.quality.split(" · ")[0]}　查看依据</summary><p>{e.quality}</p></details>}
 <div className={css.chips}>{e.events.map((ev,i)=><button key={i} aria-pressed={opened&&i===idx} onClick={()=>{choose(i);side(false);open(true)}}>{ev.label} · {beijingTime(ev.at).slice(5)}{ev.end?" · "+(ev.end-ev.at)/1000+" 秒":""}</button>)}</div>
 {opened&&<><div className={css.controls}><strong>记录定位 · {event.label}</strong><button onClick={()=>open(false)}>收起曲线</button></div>
 {event.detail&&<p>{event.detail}</p>}
 {event.end&&<div className={css.controls}><button aria-pressed={!right} onClick={()=>side(false)}>断档前 {clock(event.at)}</button><span>间隔 {(event.end-event.at)/1000} 秒</span><button aria-pressed={right} onClick={()=>side(true)}>恢复后 {clock(event.end)}</button></div>}
 <Timeline key={idx+"-"+at} evidence={e} event={event} at={at}/>
 <p><b>可能原因与限制</b>　{e.possible}</p><p><b>待验证</b>　{e.verify}</p></>}
 {!opened&&<small>点击上方结论，查看同秒曲线、原始帧和核查建议。</small>}
 </section>;
}
