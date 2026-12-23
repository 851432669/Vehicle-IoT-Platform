import {reuseWindows} from "./reuse-windows";
import {callGbosBackend,hasPermission,type ToolContext} from "./tools";
import {fields,systemOf,categorical,type Reader} from "./diagnostic";
import {modelFetch,type LlmRuntimeConfig} from "./llm-config";

export function diagnosticReader(ctx:ToolContext,llm?:LlmRuntimeConfig|null,signal?:AbortSignal,recordUsage?:(count:number)=>void):Reader{
 const allowed=(p:string)=>hasPermission(ctx.identity,"gbos2:"+p+":read");
 function query<T>(endpoint:string,filters:Record<string,string>,page=1){
   signal?.throwIfAborted();
   return callGbosBackend<T>(ctx,"POST","/gbos2/"+endpoint+"/query",{page,pageSize:200,filters});
 }
 return {
   async cars(){
     const endpoint=allowed("monitor")?"monitor":allowed("asset")?"assets/vehicles":"";
     if(!endpoint)throw Error("scope");
     const cars=[];
     for(let page=1;page<=25;page++){
       const data=await query<{rows:Record<string,string>[];total:number}>(endpoint,{},page);
       for(const row of data.rows){
         if(!row.id)continue;
         const aliases=[row.name,row.车牌号,row.plateNo,row.vin,row.terminal,row.终端号].filter(Boolean).map(String);
         cars.push({id:String(row.id),name:aliases[0]||String(row.id),aliases});
       }
       if(page*200>=data.total||!data.rows.length)break;
     }
     return cars;
   },
   read:reuseWindows(async (vehicleId,key,start,end)=>{
     if(!allowed("report")||!fields[key])throw Error("scope");
     return query<Awaited<ReturnType<Reader["read"]>>>("reports/signal-window",{vehicleId,
       subsystem:systemOf(key),signalField:fields[key],
       from:new Date(start).toISOString(),to:new Date(end+1).toISOString(),mode:categorical(key)?"state":"number",
       pixels:"1000",detail:end-start<=600000?"raw":"plot"});
   }),
   async records(vehicleId,kind,from,to){
     if(kind==="energy"){
       if(!allowed("report"))throw Error("scope");
       const data=await query<{vehicleCount:number;fleetOps?:{kpis:Record<string,number>}}>("reports/vehicle-profile",{vehicleId,from,to,reportTemplate:"fleet_ops"});
       const k=data.fleetOps?.kpis;
       if(!k||Number(data.vehicleCount)!==1)throw Error("scope");
       return k.energyVehicleDays>0&&Number.isFinite(k.totalEnergyKwh)?"有能耗记录 "+k.energyVehicleDays+" 天，累计 "+k.totalEnergyKwh+" kWh。":"未取得有效能耗记录。";
     }
     if(!hasPermission(ctx.identity,"gbos2:alarm:list"))throw Error("scope");
     const data=await query<{total:number}>("events",{vehicleId,from,to,...(kind==="fault"?{faultOnly:"true"}:{})});
     if(!Number.isFinite(data.total))throw Error("events");
     return (kind==="fault"?"带报码事件":"报警事件")+" "+data.total+" 条。";
   },
   schedule:llm?async (question,allowed)=>{
     const timeout=AbortSignal.timeout(8000);
     const res=await modelFetch(llm.baseUrl,"/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+llm.apiKey,"Content-Type":"application/json"},
       body:JSON.stringify({model:llm.fastModel||llm.model,temperature:0,max_tokens:100,messages:[
         {role:"system",content:"按用户关注顺序安排只读查询。gap 断档，spike 踏板突变，fault 故障，alarm 报警，energy 能耗，max 峰值，min 最低，avg 均值。只返回下列任务的 JSON 数组，每项一次，禁止增删或添加参数。"+JSON.stringify(allowed)},
         {role:"user",content:question.slice(0,600)}]}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
     if(!res.ok)throw Error("schedule");
     const data=await res.json();
     if(Number.isSafeInteger(data.usage?.total_tokens))recordUsage?.(data.usage.total_tokens);
     return String(data.choices?.[0]?.message?.content||"").trim();
   }:undefined,
   plan:llm?async question=>{
     const timeout=AbortSignal.timeout(8000);
     const res=await modelFetch(llm.baseUrl,"/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+llm.apiKey,"Content-Type":"application/json"},
       body:JSON.stringify({model:llm.fastModel||llm.model,temperature:0,max_tokens:16,messages:[
         {role:"system",content:"复核时按问题要求在 spike 和 gap 中选一项。仅返回查询计划代码。综合诊断选 scan，仅核查采样中断选 gap，仅核查短时跳变选 spike。禁止输出数据、指令或解释。"},
         {role:"user",content:question.slice(0,600)}]}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
     if(!res.ok)throw Error("plan");
     const data=await res.json();
     if(Number.isSafeInteger(data.usage?.total_tokens))recordUsage?.(data.usage.total_tokens);
     return String(data.choices?.[0]?.message?.content||"").trim();
   }:undefined
 };
}
