import {beijingDate,beijingTime} from "../../components/sites/gbos/beijing-time.ts";
import {diagnose,type DiagnosticData} from "../../components/sites/gbos/signal-diagnostics.ts";
import type {WindowData} from "../../components/sites/gbos/SignalExplorer";
import type {SessionWorkingContext} from "./session-store";
import type {AgentAction} from "./tools";

const DAY=86400000;
export const fields=["车速(km/h)","加速踏板开度(%)","制动踏板开度(%)","电池电压(V)","DC/DC 状态","电机实际转矩(NM)","电机实际转速(rpm)"];
const patterns=[/车速|速度|时速|跑多快/,/加速踏板|油门|电门/,/制动踏板|刹车/,/电池电压|电压/,/dc\s*\/?\s*dc/i,/扭矩|转矩/,/电机转速/];
export type Scope={id:string;from:string;to:string;start:number;end:number;keys:number[];times:number[];kind:string;anchorKind?:string};
type Track=WindowData & {labels?:string[];diagnostics?:DiagnosticData;changes?:number};
type Car={id:string;name:string;aliases:string[]};
export type Reader={
  cars:()=>Promise<Car[]>;
  read:(id:string,key:number,start:number,end:number)=>Promise<Track>;
  records:(id:string,kind:string,from:string,to:string)=>Promise<string>;
  plan?:(question:string)=>Promise<string>;
};
export type Result={reply:string;trace:{tool:string;summary:string}[];actions:AgentAction[];memory:SessionWorkingContext;usedModel:boolean};
const numbers:Record<string,number>={一:1,三:3,七:7,两:2};
export function range(text:string,old?:Scope,now=new Date()){
 const today=beijingDate(now);
 const date=(offset:number)=>beijingDate(new Date(now.getTime()+offset*DAY));
 const matches=[...text.matchAll(/(?:(20\d{2})[年/.-])?(\d{1,2})[月/.-](\d{1,2})(?:日|号)?/g)].filter(m=>m[1]||m[0].includes("月")||!/[A-Za-z0-9-]/.test(text[m.index!-1]||" "));
 const dates=matches.map(m=>(m[1]||today.slice(0,4))+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0"));
 const recent=text.match(/(?:最近|过去|近)\s*(\d+|[一三七两])\s*天/);
 let from=dates[0],to=dates[1]||from;
 if(!from){
   if(recent||/近一周|最近一周/.test(text)){
     const n=recent?numbers[recent[1]]??Number(recent[1]):7;
     if(!n||n>31)throw Error("range");
     from=date(1-n);to=today;
   }else if(/今天|今日|昨天|昨日|前天/.test(text))from=to=date(/昨天|昨日/.test(text)?-1:text.includes("前天")?-2:0);
   else if(old&&!/上午|下午|全天|晚上|\d[:：]/.test(text))return {...old};
   else {from=old?.from||today;to=old?.to||today}
 }
 const base=Date.parse(from+"T00:00:00+08:00"),last=Date.parse(to+"T00:00:00+08:00");
 if(!Number.isFinite(base+last)||beijingDate(new Date(base))!==from||beijingDate(new Date(last))!==to||last<base||last-base>=31*DAY||dates.length>2)throw Error("range");
 const clocks=[...text.matchAll(/(\d{1,2})[:：](\d\d)(?:[:：](\d\d))?/g)].map(m=>{
   if(+m[1]>23||+m[2]>59||+(m[3]||0)>59)throw Error("clock");
   return (+m[1]*3600 + +m[2]*60 + +(m[3]||0))*1000;
 });
 const start=base+(clocks[0]??(/下午/.test(text)?12:/晚上/.test(text)?18:0)*3600000);
 const end=last+(clocks.at(-1)??(/上午/.test(text)?12:/下午/.test(text)?18:24)*3600000-1);
 if(end<start)throw Error("range");
 return {from,to,start,end};
}
export function intent(q:string){
 if(/肯定|一定|坏了|能否确认|确定.*故障|是不是.*故障/.test(q))return "cause";
 if(/前后\s*\d+\s*秒/.test(q))return "around";
 if(/当时|那时|这些时刻|对应时刻|当秒|电机.*响应/.test(q))return "align";
 if(/断档|断点|断流|缺失|缺测|掉线|完整性|丢帧/.test(q))return "gap";
 if(/突变|跳变|尖峰|踏板.*异常|油门.*异常/.test(q))return "spike";
 if(/能耗|耗电|电耗/.test(q))return "energy";
 if(/报警|告警/.test(q))return "alarm";
 if(/故障.*(?:数量|几条|多少|记录|明细)|有哪些故障/.test(q))return "fault";
 if(/异常|排查数据|分析.*数据/.test(q))return "scan";
 if(/最低|最小|最慢/.test(q))return "min";
 if(/平均|均值/.test(q))return "avg";
 if(/最高|最大|峰值|最快|多少|多快|变化|状态/.test(q))return "max";
 return "";
}
const names:Record<string,string>={max:"峰值",min:"最低值",avg:"均值",gap:"断档",spike:"突变",scan:"综合筛查",align:"同步读数",alarm:"报警",fault:"故障",energy:"能耗"};
export async function investigate(reader:Reader,q:string,memory:SessionWorkingContext={},uiId?:string,now=new Date()):Promise<Result|null>{
 const old=memory.analysis?.id===memory.lastVehicleId&&memory.analysis?.from===memory.lastFrom&&memory.analysis?.to===memory.lastTo?memory.analysis:undefined;
 let kind=intent(q);
 const keys=patterns.flatMap((re,i)=>re.test(q)?[i]:[]);
 if(q.includes("踏板")&&!/刹车|制动|加速/.test(q)&&!keys.includes(1))keys.push(1);
 if(/电机.*响应/.test(q)&&!keys.length)keys.push(5,6);
 const hint=q.match(/[a-z]+(?:-[a-z]+)*-?\d{3,}[a-z\d-]*|[\u4e00-\u9fa5]{1,6}-\d{5,}/i)?.[0];
 if(/删除|修改|下发|处置|忽略|误报|处理报警|处理告警|消警|导出|报告|冻结帧|故障码|0x[\da-f]+|充电记录/i.test(q))return null;
 if(!old&&!hint&&!keys.length&&!uiId&&!memory.lastVehicleId&&!/断档|完整性/.test(q))return null;
 if(!kind&&keys.length&&/查看|看看|查询|分析|换成|\d[:：]\d/.test(q))kind="max";
 if(!kind&&old&&/换成|再看|改成|最长|换到|换为/.test(q))kind=old.kind==="align"?"scan":old.kind;
 if(!kind&&hint&&/分析|检查|诊断|看看/.test(q))kind="scan";
 if(/车队|全部车辆|所有车|对比|维修|维保|里程|保养|围栏|未处理|待处理|统计分析报告/.test(q))return null;
 if(!keys.length&&["max","min","avg"].includes(kind)&&(!old||!/最高|最低|最大|最小|均值|平均|峰值|换成|再看/.test(q)))return null;
 if(!kind||(!keys.length&&!hint&&!old&&["max","min","avg","align","cause"].includes(kind)))return null;
 const trace:Result["trace"]=[],actions:AgentAction[]=[];
 let usedModel=false;
 const finish=(reply:string,context:SessionWorkingContext=memory):Result=>({reply,trace,actions,memory:context,usedModel});
 const add=(tool:string,summary:string)=>trace.push({tool,summary});
 if(kind==="cause"&&(!old||hint||(!old.keys.includes(1)&&old.anchorKind!=="spike")))return null;
 try{
 const cars=await reader.cars();
 const cleanName=(v:string)=>v.toLowerCase();
 const match=cars.flatMap(c=>c.aliases.map(v=>({c,v,pos:cleanName(q).indexOf(cleanName(v))})))
   .filter(({v,pos})=>pos>=0&&v.length>=3&&(!/[a-z0-9]/i.test(q[pos+v.length]||"")||/^(?:20\d\d[年-])?\d{1,2}[月-]/.test(q.slice(pos+v.length))));
 const explicit=[...new Set(match.map(x=>x.c))];
 const targets=explicit.length?explicit:hint?[]:cars.filter(c=>c.id===(memory.lastVehicleId||uiId));
 const clean=match.reduce((text,{v})=>text.replace(cleanName(v)," "),cleanName(q));
 let span;
 try{span=range(clean,old,now)}catch{return finish("日期或时段无效，请指定不超过 31 天的有效起止日期。")}
 if(targets.length!==1||explicit.length>1)return finish("请指定一辆可见车辆的完整车牌或车辆名称。",{...memory,lastVehicleId:undefined,lastVehicleName:undefined,analysis:undefined});
 const {id,name}=targets[0];
 const {from,to,start,end}=span;
 const same=old?.id===id&&old.start===start&&old.end===end;
 const label=name+" · "+beijingTime(start)+" 至 "+beijingTime(end)+"（北京时间）";
 add("vehicle_scope",label);
 const changed:SessionWorkingContext={lastVehicleId:id,lastVehicleName:name,lastFrom:from,lastTo:to,analysis:undefined,lastFaultCode:undefined};
 if(kind==="cause"){
   if(!same)return finish("请先在当前车辆和日期内查询踏板异常。",changed);
   return finish("仅凭这些信号不能确认部件损坏。请对照同一时刻的双路踏板电压、请求转矩与实际转矩，再核实故障记录。");
 }
 if(reader.plan&&kind==="scan"){
   try{
     const plan=await reader.plan(clean);
     if(["scan","gap","spike"].includes(plan)){
       kind=plan;usedModel=true;add("diagnostic_plan","模型选择"+names[kind]+"，数值由信号接口计算");
     }else add("diagnostic_plan","计划无效，使用本地规则");
   }catch{add("diagnostic_plan","模型不可用，使用本地规则")}
 }
 if(!keys.length)keys.push(...(kind==="scan"?[0,1,2,3,4]:kind==="gap"?[4]:kind==="spike"?[1]:kind==="align"?[0,2]:old?.keys.length?old.keys:[0]));
 if(kind==="around"){
   if(!same||!old.times.length)return finish("请先在当前车辆和日期内确定异常时刻。",changed);
   const radius=Number(q.match(/前后\s*(\d+)\s*秒/)?.[1]);
   if(!radius||radius>300)return finish("前后时间范围支持 1 至 300 秒。");
   const anchors=old.times.slice(0,2);
   const summaries=[];
   for(const ms of anchors){
     const first=Math.max(start,ms-radius*1000),last=Math.min(end,ms+radius*1000);
     const evidence=[];
     for(const key of keys){
       const t=await reader.read(id,key,first,last);
       const m=t.metrics;
       evidence.push(fields[key]+" "+(!m?.count?"无有效值":t.labels?[...new Set(t.points.map(p=>t.labels![p[1]]))].join("、"):m.min+"～"+m.max));
     }
     const line=beijingTime(ms)+" 前后 "+radius+" 秒，"+evidence.join("，");
     summaries.push(line);add("signal_window",line);
   }
   return finish(name+" "+summaries.join("；")+"。",memory);
 }
 const scope:Scope={id,from,to,start,end,keys,times:[],kind};
 const next:SessionWorkingContext={...memory,lastFaultCode:memory.lastVehicleId===id?memory.lastFaultCode:undefined,lastVehicleId:id,lastVehicleName:name,lastFrom:from,lastTo:to,analysis:scope};
 if(["energy","fault","alarm"].includes(kind)){
   if(start!==Date.parse(from+"T00:00:00+08:00")||end!==Date.parse(to+"T23:59:59.999+08:00"))return finish("此项按天统计，请指定全天日期。",changed);
   const report=await reader.records(id,kind,from,to);
   add("vehicle_records",names[kind]+" · "+report);
   return finish(name+" "+from+(to===from?"":" 至 "+to)+"，"+report,next);
 }
 const open=(key:number,at?:number)=>{
   const params=new URLSearchParams({vehicleId:id,from,to,system:key>=5?"DrivingMotor":"vehicleControlUnit",field:fields[key],...(at!=null?{at:new Date(at).toISOString()}:{})});
   actions.push({type:"navigate",path:"/signal-analysis?"+params,label:at!=null?"核对 "+beijingTime(at).slice(5):"查看信号工作台"});
 };
 if(kind==="align"){
   if(!same||!old.times.length)return finish("当前范围没有可沿用的异常时刻，请先查询突变或断档。",next);
   scope.times=old.times;scope.anchorKind=old.anchorKind??old.kind;
   const rows=[];
   for(const ms of scope.times.slice(0,6)){
     const values=[];
     for(const key of keys){
       const t=await reader.read(id,key,ms,ms);
       const p=t.points.find(pt=>pt[0]===ms);
       values.push(fields[key]+" "+(p&&t.raw?t.labels?.[p[1]]??p[1]:"缺测"));
     }
     rows.push(beijingTime(ms).slice(5)+"　"+values.join("，"));open(keys[0],ms);
   }
   add("signal_window",rows.join("；"));
   return finish(name+" 同秒原始读数"+(scope.times.length>6?"（前 6 个时刻）":"")+"\n\n"+rows.join("\n\n"),next);
 }
 const tracks:Record<string,Track>={},lines:string[]=[];
 for(const key of keys){
   const t=await reader.read(id,key,start,end);
   const m=t.metrics,f=fields[key];
   tracks[(key>=5?"DrivingMotor":"vehicleControlUnit")+"|"+f]=t;
   const detail=!m?.count?"无有效值":start===end?(t.raw&&t.points[0]?.[0]===start?String(t.labels?.[t.points[0][1]]??t.points[0][1]):"缺测"):t.labels?"切换 "+(t.changes??"未知")+" 次":
     kind==="avg"?"均值 "+m.avg:kind==="min"?"最低 "+m.min+"（"+beijingTime(m.minAt)+"）":"最高 "+m.max+"（"+beijingTime(m.maxAt)+"）";
   lines.push(f+" "+detail);
   add("signal_window",f+" · "+(m?.count??0)+" 个有效点 · "+detail);
   if(m&&!t.labels&&["min","max"].includes(kind))scope.times.push(kind==="min"?m.minAt:m.maxAt);
 }
 if(["scan","gap","spike"].includes(kind)){
   const {findings,partial,omitted}=diagnose(tracks);
   const hits=findings.filter(f=>kind==="scan"||(kind==="gap"?/Gap$/.test(f.rule):f.rule==="spike"));
   const incomplete=partial||omitted||Object.values(tracks).some(t=>!t.diagnostics||!t.metrics?.count);
   const gaps=hits.filter(f=>/Gap$/.test(f.rule));
   const gap=q.includes("最长")?gaps.sort((a,b)=>b.to-b.from-(a.to-a.from))[0]:gaps[0],spikes=hits.filter(f=>f.rule==="spike").sort((a,b)=>a.from-b.from);
   scope.times=kind==="spike"?spikes.map(f=>(f.from+f.to)/2):gap?[gap.from,gap.to]:spikes.map(f=>(f.from+f.to)/2);
   for(const f of hits.slice(0,20))add("signal_event",beijingTime(f.from)+" 至 "+beijingTime(f.to)+" · "+f.title+" · "+f.evidence);
   const details=[
    gap?beijingTime(gap.from)+" 至 "+beijingTime(gap.to)+" 间隔 "+(gap.to-gap.from)/1000+" 秒，"+gap.evidence:"",
    spikes.length?spikes.length+" 次突变，"+spikes.slice(0,5).map(f=>beijingTime((f.from+f.to)/2).slice(11)+" "+f.evidence.split("，")[0]).join("；"):""
   ].filter(Boolean);
   if(reader.plan&&hits.length){
     const choices:Record<string,string>={};
     if(gap)choices.gap="建议比对终端在线记录和其他控制器的同期数据，区分整车断流与单路缺测。";
     if(spikes.length)choices.spike="建议对照突变时刻的车速、制动与实际转矩，核实是否有同步响应。";
     try{
       const recommendation=await reader.plan("根据以下证据选优先排查的方向，只返回一个代码。"+JSON.stringify({断档秒数:gap?(gap.to-gap.from)/1000:0,突变次数:spikes.length,允许方向:Object.keys(choices)}));
       if(Object.hasOwn(choices,recommendation)){
         usedModel=true;add("diagnostic_plan","复核建议 · "+choices[recommendation]);details.push(choices[recommendation].slice(0,-1));
       }
     }catch{add("diagnostic_plan","推理不可用，保留已核验的查询结果")}
   }
   open(keys[0],scope.times[0]);
   return finish(name+" "+from+(from===to?"":" 至 "+to)+"，"+names[kind]+"命中 "+hits.length+" 项"+(incomplete?"（数据或明细不完整）":"")+"。"+details.join("。")+(hits.length?"。规则命中需进一步复核。":""),next);
 }
 open(keys[0],scope.times[0]);
 return finish(name+" "+(start===end?beijingTime(start):from+(from===to?"":" 至 "+to))+"，"+lines.join("；")+"。",next);
 }catch{
   add("signal_window","查询未完成，未将失败计为零值");
   return finish("无法取得完整数据，请检查账号权限、车辆范围或服务连接。",{...memory,analysis:undefined,lastVehicleId:undefined,lastVehicleName:undefined});
 }
}
