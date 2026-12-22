"use client";
import {useRef,useState} from "react";
import type {caseSearch} from "@/server/ai/case-library";
import {beijingDate,beijingTime} from "./beijing-time";
import s from "./CaseLibrary.module.css";
type Data=Awaited<ReturnType<typeof caseSearch>>;
export function CaseLibrary(){
 const dialog=useRef<HTMLDialogElement>(null);
 const [vehicle,setVehicle]=useState(""),[date,setDate]=useState(beijingDate());
 const [data,setData]=useState<Data>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function query(key="",review?:Record<string,FormDataEntryValue>){
   setBusy(true);setError("");
   try{
    const r=await fetch("/api/ai/cases",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({vehicle,date,key,review})});
    if(!r.ok){setError((await r.json().catch(()=>null))?.error||"查询失败，请核对权限");return}
    setData(await r.json());
   }catch{setError("服务未连接，请重试")}finally{setBusy(false)}
 }
 const ref=data?.ref;
 function details(c:NonNullable<typeof ref>){
   return <><b>{c.at}　{c.code}</b><p>{c.source} · 等级 {c.level||"未知"} · {c.description}</p>
    <small>事件 {c.event}</small>
    {c.review?<p>已核实 · {c.review.cause}<br/>维修措施　{c.review.repair}<br/>验证依据　{c.review.proof}<br/>确认人 {c.review.by} · {beijingTime(c.review.time)}</p>:<p>仅有历史报码，维修结论待核实</p>}</>;
 }
 return <><button type="button" className="ai-head-btn" onClick={()=>dialog.current?.showModal()}>故障案例库</button>
 <dialog ref={dialog} className={s.modal} aria-label="故障案例库">
 <header><strong>历史故障案例库</strong><button type="button" onClick={()=>dialog.current?.close()}>关闭</button></header>
 <p>选择当天的故障，检索同车此前 30 天及当日更早的相似记录。匹配分仅用于排序。</p>
 <fieldset disabled={busy}>
 <form onSubmit={e=>{e.preventDefault();void query()}}>
 <input required aria-label="案例车辆" placeholder="车辆全名或车牌" value={vehicle} onChange={e=>{setVehicle(e.target.value);setData(undefined)}}/>
 <input required aria-label="案例日期" type="date" value={date} onChange={e=>{setDate(e.target.value);setData(undefined)}}/>
 <button>{busy?"检索中…":"检索案例"}</button></form>
 {error&&<p role="alert">{error}</p>}
 {data&&<p>{data.name} · 当天 {data.current.length} 条报码 {data.partial?"· 历史查询未完成或记录不完整":""}</p>}
 {data&&ref&&<><select aria-label="选择故障事件" value={ref.key} onChange={e=>void query(e.target.value)}>{data.current.map(c=><option value={c.key} key={c.key}>{c.at.slice(11)} · {c.code} · {c.description.slice(0,38)}</option>)}</select>
 <article key={ref.key}>{details(ref)}
 {!ref.review&&<details><summary>登记已核实的维修结果</summary>
 <form onSubmit={e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));if(confirm("确认依据已核实？保存后不可直接覆盖。"))void query(ref.key,body)}}>
 {["故障原因","维修措施","工单编号及维修后验证依据"].map((v,i)=><input required pattern=".*\\S.*" key={v} maxLength={500} name={["cause","repair","proof"][i]} placeholder={v} aria-label={v}/>)}
 <button>确认入库</button></form></details>}</article>
 <strong>相似记录 · {data.from} 起 · 最多 5 条</strong>
 {!data.partial&&!data.similar.length&&<p>未找到更早的匹配记录。</p>}
 {data.similar.map(c=><article key={c.key}><p>{c.score} 分 · {c.reasons.join(" / ")}</p>{details(c)}</article>)}
 </>}
 </fieldset></dialog></>;
}