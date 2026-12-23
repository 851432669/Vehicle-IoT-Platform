"use client";
import {useRef,useState} from "react";
import {comparison,estimate} from "@/server/ai/evaluation-diff";
import type {Score} from "@/server/ai/evaluation";
import {beijingDate,beijingTime} from "./beijing-time";
import s from "./AiEvaluation.module.css";

import type {EvaluationSummary} from "@/server/ai/session-store";
type Run=EvaluationSummary & {ids:string[];rows:Score[];history:EvaluationSummary[]};
const names:Record<string,string>={quality:"质量控制",strategies:"四策略",retrieval:"知识检索",live:"实车",regression:"样例",model:"模型计划"};
async function readRun(res:Response,progress:(row:Score)=>void):Promise<Run>{
 if(!res.headers.get("content-type")?.includes("application/x-ndjson"))return res.json();
 if(!res.body)throw Error("未收到评测结果");
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
 let buffer="";
 try{
   for(;;){
     const {done,value}=await reader.read();
     if(done)throw Error("评测连接中断，请重试");
     const lines=(buffer+value).split("\n");
     buffer=lines.pop()||"";
     for(const line of lines){
       if(!line.trim())continue;
       const event=JSON.parse(line);
       if(event.type==="row")progress(event.row);
       if(event.type==="done")return event.data;
       if(event.type==="error")throw Error("请检查车辆全名、日期和查询权限");
     }
   }
 }finally{reader.releaseLock()}
}
export function AiEvaluation(){
 const ref=useRef<HTMLDialogElement>(null);
 const ctrl=useRef<AbortController|null>(null);
 const [history,setHistory]=useState<EvaluationSummary[]>([]);
 const [vehicle,setVehicle]=useState(""),[date,setDate]=useState(beijingDate());
 const [runs,setRuns]=useState<Run[]>([]),[idx,select]=useState(0);
 const [status,notify]=useState(""),[busy,loading]=useState(false),[failed,filter]=useState(false);
 const [partial,setPartial]=useState<Score[]>([]);
 const report=runs[idx],rows=report?.rows||[],pass=rows.filter(r=>r.passed).length;
 const [rate,setRate]=useState("");
 const diff=report&&comparison(report,history);
 async function run(mode:string){
   const controller=new AbortController();ctrl.current=controller;
   setPartial([]);loading(true);notify(mode==="quality"?"正在验证数值冲突、缺测与协议版本…":mode==="strategies"?"正在核对策略选择和协议来源…":mode==="retrieval"?"正在核对知识来源和命中排名…":mode==="model"?"模型计划评测中…":mode==="live"?"正在回查原始帧…":"正在运行固定样例…");
   try{
     const res=await fetch("/api/ai/evaluation",{method:"POST",headers:{Accept:["live","retrieval","strategies"].includes(mode)?"application/x-ndjson":"application/json","Content-Type":"application/json"},
       body:JSON.stringify({mode,vehicle,date}),signal:controller.signal});
     if(!res.ok)throw Error(res.status===412?"请先接入模型":res.status===403?"仅管理员可评测":res.status===409?"当前评测仍在执行":"请检查登录状态、车辆全名、日期和查询权限");
     const data=await readRun(res,row=>setPartial(prev=>[...prev,row]));
     setPartial([]);
     setHistory(data.history);setRuns(old=>[data,...old].slice(0,10));select(0);filter(false);notify("");
   }catch(e){notify(controller.signal.aborted?"已取消":e instanceof Error?e.message:"评测未完成")}
   finally{loading(false);ctrl.current=null}
 }
 function save(){
   const link=document.createElement("a");
   link.href=URL.createObjectURL(new Blob([JSON.stringify({...report,history:undefined},null,2)],{type:"application/json"}));
   link.download="AI-"+report.mode+"-"+report.at.slice(0,10)+".json";link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 }
 return <>
   <button className="ai-head-btn" type="button" onClick={()=>{
     ref.current?.showModal();
     fetch("/api/ai/evaluation",{cache:"no-store"}).then(r=>r.ok?r.json():[]).then(setHistory).catch(()=>setHistory([]));
   }}>AI 评测中心</button>
   <dialog aria-label="AI 评测中心" className={s.modal} ref={ref} onClose={()=>ctrl.current?.abort()}>
    <div className={s.bar}><strong>AI 评测中心　v0.12.10</strong><button onClick={()=>ref.current?.close()}>关闭</button></div>
    <p>固定样例使用模拟车辆。实车复核按北京时间查询一天，核对峰值、断档、突变、多轮追问和跨工具查询。两项都运行本地诊断，不调用外部模型。</p>
    <div className={s.bar}>
     <button disabled={busy} onClick={()=>run("regression")}>自动回归（100 条样例 + 质量检查）</button>
     <button disabled={busy} onClick={()=>run("quality")}>质量控制评测</button>
     <button disabled={busy} onClick={()=>run("retrieval")}>知识库检索评测</button>
     <button disabled={busy} onClick={()=>run("strategies")}>四策略评测</button>
     <input aria-label="车辆全名" placeholder="输入车辆全名或车牌" value={vehicle} onChange={e=>setVehicle(e.target.value)}/>
     <input type="date" aria-label="核验日期" value={date} onChange={e=>setDate(e.target.value)}/>
     <button disabled={busy||!vehicle.trim()||!date} onClick={()=>run("live")}>实车复核</button>
     {busy&&<button onClick={()=>ctrl.current?.abort()}>取消</button>}
    </div>
    <details><summary>可选模型评测与历史记录（{history.length}）</summary>
     <p>模型评测向当前接入的模型发送最多 7 个示例问题，可能产生费用。只评估任务选择，不含车辆数据。请求失败后停止。</p>
     <button disabled={busy} onClick={()=>run("model")}>运行模型计划评测</button>
     <label>模型综合单价（元 / 百万 tokens） <input type="number" min="0" step="any" value={rate} placeholder="按实际计费填写" onChange={e=>setRate(e.target.value)}/></label>
     {history.map(h=><p key={h.at}>{beijingTime(h.at)}　{names[h.mode]} · {h.model}　v{h.version}　{h.passed}/{h.total} 通过　{h.ms} ms {h.metrics} {h.tokens!=null?" · "+h.tokens+" tokens":""}{h.mode==="model"?" · 估算费用（元） "+estimate(h.tokens,rate):""}</p>)}
    </details>
    <p role="status">{status}</p>
    {partial.length>0&&<section aria-live="polite"><strong>本次评测 · 已完成 {partial.length} 项</strong>
     {partial.map(row=><p key={row.question}>{row.passed?"通过":"未通过"} · {row.question}　{row.actual}</p>)}
    </section>}
    {report&&<>
      {report.metrics&&<p><strong>{report.metrics}</strong><br/>{report.model}{report.mode==="retrieval"?" · 通过标准为目标来源排第一":" · 检查策略与目标来源"}</p>}
      <div className={s.bar}>
       <strong>{pass} / {rows.length} 通过　{report.ms} ms</strong>
       <select aria-label="本页评测记录" value={idx} onChange={e=>select(Number(e.target.value))}>
        {runs.map((r,i)=><option key={i} value={i}>{names[r.mode]} · {beijingTime(r.at)}</option>)}
       </select>
       <label><input type="checkbox" checked={failed} onChange={e=>filter(e.target.checked)}/> 仅未通过</label>
       <button onClick={save}>导出 JSON</button>
      </div>
      <p>{diff?"对比 v"+diff.prior.version+" · 新增失败 "+diff.added.length+" 项 · 已修复 "+diff.fixed.length+" 项 · 耗时变化 "+(report.ms-diff.prior.ms)+" ms":"暂无同题组、同模型的可比基线，已保存本轮汇总。"}{report.mode==="model"?" · 已报告 "+(report.tokens??"未知")+" tokens · 估算费用（元） "+estimate(report.tokens,rate):""}</p>
      {diff&&rows.map((r,i)=>diff.added.includes(report.ids[i])||diff.fixed.includes(report.ids[i])?<p key={report.ids[i]}>{r.passed?"已修复":"新增失败"} · {r.question}</p>:null)}
      <p>本页保留最近 10 次明细，当前账号保留最近 30 次汇总。实车缺少对应事件时无法验证该项。</p>
      {rows.filter(r=>!failed||!r.passed).map((r,i)=><details key={report.at+i}>
        <summary><b style={{color:r.passed?"#08785d":"#b74a23"}}>{r.passed?"通过":"未通过"}</b>　{r.group}　{r.question}　{r.ms} ms</summary>
        <p>预期　{r.expected}</p><p>回答　{r.actual}</p>
        {r.tools.map((v,j)=><p key={j}>{v}</p>)}
      </details>)}
    </>}
   </dialog>
 </>;
}
