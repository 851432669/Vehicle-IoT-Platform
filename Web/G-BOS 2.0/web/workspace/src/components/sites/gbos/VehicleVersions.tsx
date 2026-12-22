"use client";
import {useState} from "react";
import type {Binding} from "@/server/ai/vehicle-versions";
type Car={id:string;name:string;model:string;items:Binding[]};
const url="/api/ai/vehicle-versions";
export function VehicleVersions(){
 const [cars,list]=useState<Car[]>([]), [types,setTypes]=useState<string[]>([]);
 const [id,select]=useState(""),[controller,choose]=useState("VCU"),[query,search]=useState("");
 const [notice,message]=useState(""),[busy,setBusy]=useState(false);
 const car=cars.find(c=>c.id===id),record=car?.items.find(v=>v.fit.controller===controller);
 const visible=cars.filter(c=>(c.name+" "+c.model).toLowerCase().includes(query.trim().toLowerCase()));
 async function refresh(){
   setBusy(true);
   try{
     const r=await fetch(url,{cache:"no-store"});
     if(!r.ok)throw Error();
     const data=await r.json();list(data.cars);setTypes(data.controllers);
   }catch{message("无法读取车辆，请检查资产权限和服务连接")}finally{setBusy(false)}
 }
 async function save(form:HTMLFormElement,remove=false){
   if(!car||busy||remove&&!confirm("解除 "+car.name+" 的 "+controller+" 版本关联？"))return;
   const {source,...fit}=Object.fromEntries(new FormData(form));
   setBusy(true);
   try{
     const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,fit:{...fit,controller},source,revision:record?.revision||"",remove})});
     if(!r.ok){message((await r.json()).message||"无法保存");return}
     message(remove?"已解除关联":"版本已保存");await refresh();
   }catch{message("操作未确认，请刷新核对")}finally{setBusy(false)}
 }
 return <details onToggle={e=>{if(e.currentTarget.open&&!cars.length)void refresh()}} style={{padding:"10px 0"}}>
 <summary style={{cursor:"pointer",fontWeight:600}}>车辆与控制器版本关联</summary>
 <p>供当前企业的知识检索使用。每个控制器单独确认，未知版本请留空。</p>
 <div className="ai-kb-upload-row">
 <input placeholder="搜索车牌或车型" value={query} onChange={e=>{search(e.target.value);select("");message("")}}/>
 <button type="button" disabled={busy} onClick={()=>void refresh()}>刷新</button></div>
 <div className="ai-kb-upload-row" style={{marginBlock:8}}>
 <select aria-label="关联车辆" style={{flex:1,minWidth:0}} value={id} onChange={e=>{select(e.target.value);message("")}}>
 <option value="">选取车辆（{visible.length}）</option>{visible.map(c=><option key={c.id} value={c.id}>{c.name} · 已关联 {c.items.length}</option>)}</select>
 <select aria-label="控制器类型" value={controller} onChange={e=>{choose(e.target.value);message("")}}>{types.map(k=><option key={k}>{k}</option>)}</select></div>
 {car&&<form key={JSON.stringify([id,controller,record?.revision])} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
 {(["vehicleModel","firmware","protocolVersion","source"] as const).map((k,i)=><label className="ai-kb-upload-row" style={{marginBlock:6}} key={k}>{["适用车型","固件版本","协议版本","核实依据"][i]}<input name={k} maxLength={k==="source"?160:80} required={k==="source"} defaultValue={k==="source"?record?.source:record?.fit[k]||(k==="vehicleModel"?car.model:"")}/></label>)}
 <small>{record?"上次确认 "+new Date(record.at).toLocaleString():"尚未关联"}</small>
 <div className="ai-kb-upload-row"><button disabled={busy} type="submit">保存关联</button>
 {record&&<button type="button" disabled={busy} onClick={e=>void save(e.currentTarget.form!,true)}>解除关联</button>}</div>
 </form>}<p role="status">{notice}</p></details>
}
