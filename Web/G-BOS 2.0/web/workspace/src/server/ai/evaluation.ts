import {audit} from "./quality.ts";
import {fields,investigate,type Reader,type Result} from "./diagnostic.ts";
import {beijingTime} from "../../components/sites/gbos/beijing-time.ts";

export type Score={group:string;question:string;expected:string;actual:string;passed:boolean;ms:number;tools:string[]};
const date="2025-06-18",base=Date.parse(date+"T00:00:00+08:00");
const car={id:"fixture-a",name:"QA1200",aliases:["QA1200"]};
function fixture():Reader{
 return {
  async cars(){return [car,{id:"fixture-b",name:"QA1300",aliases:["QA1300"]}]},
  async records(id,kind){return kind==="energy"?"累计 45 kWh":kind==="fault"?"带报码事件 2 条":"报警事件 4 条"},
  async read(id,k,a,b){
    const value=(id===car.id?20:60)+k;
    const findings=k===1?[{rule:"spike",from:a,to:a+2000,evidence:"0 → 21 → 0"}]:k===4?[{rule:"runningGap",from:a,to:a+90000,evidence:"两端运行"}]:[];
    return {input:3,filtered:0,raw:true,points:a===b?[[a,value]]:[[a,0],[a+1000,value],[a+2000,0]],
      metrics:{min:0,max:value,avg:value/3,minAt:a,maxAt:a+1000,count:3,first:0,last:0,delta:0,gapLimit:4000,skipped:0,motion:{variation:value*2,ratePerMinute:null,trend:"有升有降",largestStep:null}},
      diagnostics:{findings,totals:Object.fromEntries(findings.map(f=>[f.rule,1])),pressed:[],truncatedRuns:0}};
  }
 };
}
async function score(out:Score[],group:string,q:string,expected:string,run:()=>Promise<Result|null>,verify:(r:Result)=>boolean){
 const start=performance.now();
 let result:Result|null=null,passed=false;
 try{result=await run();passed=!!result&&verify(result)}catch{passed=false}
 out.push({group,question:q,expected,actual:result?.reply||"没有诊断结果",passed,ms:Math.round(performance.now()-start),
 tools:result?.trace.map(t=>t.summary)??[]});
 return result;
}
export async function regression(){
 const out:Score[]=[],reader=fixture();
 const check=(group:string,q:string,expected:string,test:(r:Result)=>boolean,src=reader,prior?:Result|null)=>
   score(out,group,q,expected,()=>investigate(src,q,prior?.memory,undefined,new Date(base)),test);
 const phrases=["今天","今日","6月18日","2025年6月18日","2025-06-18","昨天","前天","最近7天","近三天","近一周"];
 for(const [i,p] of phrases.entries())for(const plate of ["QA1200","qa1300"]){
   const expected="2025-06-"+[18,18,18,18,18,17,16,12,16,12][i];
   await check("对象与日期",plate+p+"最高车速",plate.toUpperCase()+" · 起始 "+expected,r=>r.memory.lastFrom===expected&&r.memory.lastVehicleName===plate.toUpperCase());
 }
 for(const term of ["报警","告警","能耗","电耗","故障记录"])for(const p of ["今天","昨天","近三天"]){
   const answer=/警/.test(term)?"报警事件 4 条":term.includes("故障")?"带报码事件 2 条":"45 kWh";
   await check("工具路由","QA1200"+p+term,answer,r=>r.reply.includes(answer)&&r.trace.some(t=>t.tool==="vehicle_records"));
 }
 for(const [i,term] of ["车速","油门","刹车","电池电压","扭矩"].entries())for(const action of ["最高","最大","最低","最小"]){
   const key=[0,1,2,3,5][i],answer=fields[key]+(/最高|最大/.test(action)?" 最高 "+(20+key):" 最低 0");
   await check("信号统计","QA1200"+term+action,answer,r=>r.reply.includes(answer));
 }
 const prev=await investigate(reader,"QA1200今天加速踏板突变",{},undefined,new Date(base));
 for(const p of ["当时","那时","对应时刻"])for(const [i,k] of ["车速","油门","制动踏板","电压","扭矩"].entries()){
   const answer=fields[[0,1,2,3,5][i]]+" "+[20,21,22,23,25][i];
   await check("多轮对齐",p+k+"多少",answer,r=>r.reply.includes(answer)&&r.reply.includes("00:00:01"),reader,prev);
 }
 for(const p of ["今天","昨日","6月18日","上午","下午"])for(const [term,answer] of [["数据断档","90 秒"],["踏板跳变","1 次突变"],["数据异常","命中 2 项"]]){
   await check("异常筛查","QA1200"+p+term,answer,r=>r.reply.includes(answer));
 }
 for(const p of ["扣除","归零","丢失","空缺","未上传"]){
   await check("缺测保护","当时车速多少（"+p+"）","缺测",r=>r.reply.includes("缺测"),{...reader,read:async()=>({points:[],input:0,filtered:0,raw:true})},prev);
 }
 for(const plate of ["QA0000","QA9999","QB8888","QQ4567","QA1200与QA1300"]){
   await check("范围保护",plate+"车速最高","重新选车",r=>!r.memory.analysis&&!r.actions.length&&r.reply.includes("请指定"),reader,prev);
 }
 for(const p of ["今天","昨日","昨天","近三天","6月18日"]){
   await check("查询失败","QA1200"+p+"车速最高","不返回数值",r=>r.reply.includes("无法取得")&&!r.actions.length,{...reader,read:async()=>{throw Error("denied")}});
 }
 return out;
}

// Re-read exact samples independently of the window metrics. No expected vehicle values are embedded.
export async function live(reader:Reader,vehicle:string,day:string,onRow?:(row:Score)=>void){
 const out:Score[]=[],cars=await reader.cars();
 const target=cars.filter(c=>c.aliases.some(v=>v.toLowerCase()===vehicle.toLowerCase()));
 if(target.length!==1)throw Error("vehicle");
 const id=target[0].id;
 const ref=async(k:number,ms:number)=>{
   const t=await reader.read(id,k,ms,ms);
   return t.raw?t.points.find(p=>p[0]===ms)?.[1]:undefined;
 };
 const src={...reader,cars:async()=>cars};
 const run=async(q:string,expected:string,verify:(r:Result)=>Promise<boolean>,prior?:Result|null)=>{
   const start=performance.now();
   const r=await investigate(src,q,prior?.memory);
   let passed=false;
   try{passed=!!r&&r.memory.analysis?.id===id&&r.memory.lastFrom===day&&await verify(r)}catch{}
   const qc=r&&["max","gap","spike"].includes(r.memory.analysis?.kind||"")?await audit(src,r):null;
   if(qc&&(qc.errors.length||!qc.verified.length))passed=false;
   out.push({group:"实车复核",question:q,expected,actual:qc?qc.grade+" · "+r!.reply:r?.reply||"未取得结果",passed,ms:Math.round(performance.now()-start),tools:r?.trace.map(t=>t.summary)||[]});
   onRow?.(out[out.length-1]);
   return r;
 };
 const prefix=vehicle+" "+day+" ";
 await run(prefix+"最高车速","峰值时刻的原始车速一致",async r=>{
   const ms=r.memory.analysis!.times[0];if(!Number.isFinite(ms))return false;
   const v=await ref(0,ms);return v!=null&&r.reply.includes("最高 "+v+"（"+beijingTime(ms)+"）");
 });
 await run(prefix+"DC/DC 数据断档","两个端点各有原始状态记录",async r=>{
   const [a,b]=r.memory.analysis!.times;
   return b>a&&await ref(4,a)!=null&&await ref(4,b)!=null&&r.reply.includes((b-a)/1000+" 秒");
 });
 const spike=await run(prefix+"加速踏板瞬时突变","首批突变中间帧与前后帧不同",async r=>{
   const times=r.memory.analysis!.times.slice(0,6);
   if(!times.length)return false;
   for(const t of times){
     const v=await ref(1,t),l=await ref(1,t-1000),h=await ref(1,t+1000);
     if(v==null||l==null||h==null||v===l||v===h||!r.reply.includes(beijingTime(t).slice(11)))return false;
   }return true;
 });
 await run("当时车速和制动踏板是多少","同一时刻两路原始值一致",async r=>{
   const times=r.memory.analysis!.times.slice(0,6);
   if(!times.length)return false;
   for(const t of times){
     const speed=await ref(0,t),brake=await ref(2,t);
     if(speed==null||brake==null||!r.reply.includes(beijingTime(t).slice(5)+"　"+fields[0]+" "+speed+"，"+fields[2]+" "+brake))return false;
   }return true;
 },spike);
 await run(prefix+"查报警、故障记录和能耗","按同一车辆日期调用三项记录查询，并逐项核对",async r=>{
   if(!r.trace.some(t=>t.tool==="diagnostic_plan")||r.trace.filter(t=>t.tool==="vehicle_records").length!==3)return false;
   for(const kind of ["alarm","fault","energy"]){
     if(!r.reply.includes(await reader.records(id,kind,day,day)))return false;
   }
   return true;
 });
 await run(prefix+"自主诊断","混合事件分类核对，复查原始帧与报表记录",async r=>
   !!r.memory.analysis?.automatic&&r.trace.filter(t=>t.tool==="vehicle_records").length===3&&!!r.memory.analysis.events?.length);
 return out;
}

export async function modelChecks(plan:NonNullable<Reader["plan"]>,scheduler?:Reader["schedule"]){
 const rows:Score[]=[];
 for(const [question,expected] of [
   ["请分析这台车全天各路信号的异常","scan"],
   ["只核查上午有没有数据中断","gap"],
   ["只找油门信号快速跳起又立即恢复的记录","spike"],
   ["同时检查长时间掉线和踏板瞬时变化","scan"],
   ["优先查两端均在运行但中间缺少帧的时段","gap"],
   ["只分析连续三秒内突变后恢复的情况","spike"]
 ]){
    const start=performance.now();
    let actual="请求失败";
    try{const code=await plan(question);actual=["scan","gap","spike"].includes(code)?code:"未返回有效计划"}catch{}
    rows.push({group:"模型计划",question,expected,actual,passed:actual===expected,ms:Math.round(performance.now()-start),tools:["只发送固定示例问题"]});
    if(actual==="请求失败")break;
 }
 if(scheduler&&rows.every(r=>r.actual!=="请求失败")){
   const question="优先查能耗，再确认报警和故障记录";
   const start=performance.now();
   let actual="请求失败";
   try{
     const codes=JSON.parse(await scheduler(question,["alarm","fault","energy"]));
     actual=JSON.stringify(codes);
   }catch{}
   const expected=JSON.stringify(["energy","alarm","fault"]);
   rows.push({group:"多工具规划",question,expected,actual,passed:actual===expected,ms:Math.round(performance.now()-start),tools:["仅发送固定示例"]});
 }
 return rows;
}
