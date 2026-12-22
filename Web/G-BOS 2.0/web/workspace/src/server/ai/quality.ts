import {compatibility,type Fit} from "./protocol-tree.ts";
import {beijingTime} from "../../components/sites/gbos/beijing-time.ts";
import {fields,type Reader,type Result} from "./diagnostic.ts";
import type {Score} from "./evaluation";

export function protocolStatus(fit:Fit,docs:Fit[],bound:boolean){
 if(!docs.length)return "未取得可核对的协议";
 if(docs.some(doc=>compatibility(doc,fit)==="不匹配"))return "版本冲突";
 if(!bound||!fit.protocolVersion||!fit.firmware||docs.some(d=>!d.protocolVersion||compatibility(d,fit)!=="限定条件匹配"))return "候选协议，版本适用性待核实";
 return "协议版本与已关联档案匹配";
}
export async function audit(reader:Reader,r:Result){
 const s=r.memory.analysis;
 const verified:string[]=[],missing:string[]=[],errors:string[]=[];
 const check=(ok:boolean,label:string)=>(ok?verified:errors).push(label);
 if(!s||s.id!==r.memory.lastVehicleId||s.from!==r.memory.lastFrom||s.to!==r.memory.lastTo){
   errors.push("车辆或日期不一致");
 }else{
   const raw=async(k:number,t:number,radius=0)=>{
     if(!Number.isFinite(t)||t<s.start||t>s.end){errors.push("时间越界");return}
     try{
       const f=await reader.read(s.id,k,t-radius,t+radius);
       const points=(radius?[-radius,0,radius]:[0]).map(offset=>f.points.find(p=>p[0]===t+offset)?.[1]);
       if(f.raw&&points.every(v=>Number.isFinite(v)))return points as number[];
     }catch{/* unavailable */}
     missing.push(fields[k]+" "+beijingTime(t).slice(11));
   };
   const events=s.events||[];
   if(s.automatic||s.kind==="spike"||s.kind==="gap"){
     const spikes=events.filter(e=>e.label==="突变").slice(0,5);
     const claims=[...r.reply.matchAll(/(\d\d:\d\d:\d\d)\s+(-?[\d.]+)\s*→\s*(-?[\d.]+)\s*→\s*(-?[\d.]+)/g)];
     if(spikes.length&&s.kind==="spike")check(r.reply.includes("突变命中 "+s.times.length+" 项"),"突变统计");
     if(spikes.length||claims.length)check(claims.length===spikes.length,"突变时刻数量");
     for(const e of spikes){
       const stamp=beijingTime(e.at).slice(11);
       const values=await raw(1,e.at,1000);
       const claim=claims.find(c=>c[1]===stamp);
       if(!claim)errors.push("未找到对应突变时间");
       else if(values)check(values.every((v,i)=>Math.abs(v-Number(claim[i+2]))<0.050001),stamp+" 踏板三帧");
     }
     const gap=events.find(e=>e.end!==undefined);
     if(gap?.end){
       const duration=(gap.end-gap.at)/1000;
       check(duration>0&&r.reply.includes(beijingTime(gap.at)+" 至 "+beijingTime(gap.end)+" 间隔 "+duration+" 秒"),"断档时间与间隔");
       const left=await raw(4,gap.at),right=await raw(4,gap.end);
       if(left&&right)verified.push("断档两端有帧");
     }else if(/间隔 [\d.]+ 秒/.test(r.reply))errors.push("断档缺少事件");
   }
   if(["max","min"].includes(s.kind)&&s.keys.length===1&&s.times.length===1&&s.start!==s.end){
     const k=s.keys[0],at=s.times[0],v=await raw(k,at);
     if(v)check(r.reply.includes(fields[k]+" "+(s.kind==="max"?"最高 ":"最低 ")+v[0]+"（"+beijingTime(at)+"）"),"极值时刻与原始读数");
   }
   const records=r.trace.filter(t=>t.tool==="vehicle_records").map(t=>t.summary.split(" · ").at(-1)!);
   for(const claim of r.reply.matchAll(/(?:报警事件|带报码事件) \d+ 条|累计 [\d.]+ kWh/g)){
     check(records.some(v=>v.includes(claim[0])),"报表数值 "+claim[0]);
   }
   if(/查询失败|未取得|不完整|缺测|证据不足|无法取得/.test(r.reply))missing.push("存在缺测或不完整数据");
   if(/已确诊|确认部件损坏|一定是|已确认硬件故障/.test(r.reply))errors.push("缺少确诊依据");
 }
 const grade=errors.length?"冲突拦截":missing.length||!verified.length?"证据有限":"关键读数通过";
 return {grade,verified,missing,errors};
}

export async function qualityChecks():Promise<Score[]>{
 const t=Date.parse("2026-01-01T00:00:01+08:00");
 const analysis={kind:"spike",id:"fixture",from:"2026-01-01",to:"2026-01-01",start:t-1000,end:t+1000,events:[{label:"突变",at:t}],keys:[1],times:[t]};
 const r:Result={memory:{lastVehicleId:"fixture",lastFrom:analysis.from,lastTo:analysis.to,analysis},trace:[],actions:[],usedModel:false,reply:"突变命中 1 项。00:00:01 0 → 28 → 0"};
 const reader={read:async()=>({raw:true,points:[[t-1000,0],[t,28],[t+1000,0]]})} as unknown as Reader;
 const rows:Score[]=[];
 async function test(question:string,expected:string,run:()=>Promise<string>){
   const start=performance.now(),actual=await run();
   rows.push({question,expected,actual,passed:expected===actual,ms:Math.round(performance.now()-start),group:"质量控制",tools:[]});
 }
 const grade=async(reply:string)=> (await audit(reader,{...r,reply})).grade;
 await test("正确三帧","关键读数通过",()=>grade(r.reply));
 await test("综合诊断中断档不计入突变", "关键读数通过",async()=>{
   const mixed={...analysis,automatic:true,events:[...analysis.events,{label:"断档",at:t-1000,end:t+1000}]};
   const reply=r.reply+" "+beijingTime(t-1000)+" 至 "+beijingTime(t+1000)+" 间隔 2 秒";
   return (await audit(reader,{...r,reply,memory:{...r.memory,analysis:mixed}})).grade;
 });
 await test("伪造踏板开度","冲突拦截",()=>grade(r.reply.replace("28","99")));
 await test("伪造报警条数","冲突拦截",()=>grade(r.reply+" 报警事件 9 条"));
 await test("无依据确诊","冲突拦截",()=>grade(r.reply+" 已确诊"));
 await test("跨车证据","冲突拦截",async()=> (await audit(reader,{...r,memory:{...r.memory,lastVehicleId:"other"}})).grade);
 await test("原始帧读取失败","证据有限",async()=> (await audit({...reader,read:async()=>{throw Error()}},r)).grade);
 const fit={firmware:"v1",protocolVersion:"A"};
 await test("协议冲突","版本冲突",async()=>protocolStatus(fit,[{protocolVersion:"B"}],true));
 await test("无版本绑定","候选协议，版本适用性待核实",async()=>protocolStatus(fit,[fit],false));
 await test("版本均匹配","协议版本与已关联档案匹配",async()=>protocolStatus(fit,[fit],true));
 return rows;
}