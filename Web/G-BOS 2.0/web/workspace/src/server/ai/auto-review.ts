import type {Reader,Scope,Result} from "./diagnostic";
import {beijingTime} from "../../components/sites/gbos/beijing-time.ts";

export async function review(reader:Reader,scopes:Scope[],trace:Result["trace"],value:(t:Awaited<ReturnType<Reader["read"]>>,ms:number)=>string,labels:string[]){
 const spike=scopes.find(s=>s.kind==="spike"&&s.times.length);
 const gap=scopes.find(s=>s.kind==="gap"&&s.times.length===2);
 const base=spike||gap;
 if(!base)return;
 const notes:string[]=[];
 const choices=[...(spike?["spike"]:[]),...(gap?["gap"]:[])];
 let model=false;
 if(reader.plan&&choices.length>1){
   reader.progress?.("根据首轮证据安排交叉验证");
   try{
     const first=await reader.plan("根据证据选择优先验证方向。踏板突变 "+spike!.times.length+" 次，采样间隔 "+(gap!.times[1]-gap!.times[0])/1000+" 秒。仅输出 spike 或 gap。");
     if(choices.includes(first)){choices.sort((a,b)=>a===b?0:a===first?-1:1);model=true}
   }catch{/* deterministic priority */}
   trace.push({tool:"diagnostic_plan",summary:(model?"模型复核":"本地复核")+" · 优先核对"+(choices[0]==="gap"?"断档":"踏板")});
 }
 const read=async(ms:number,keys:number[])=>{
   const values:string[]=[];
   for(const k of keys){
     try{values.push(value(await reader.read(base.id,k,ms,ms),ms))}catch{values.push("查询失败")}
   }
   trace.push({tool:"signal_window",summary:beijingTime(ms)+" · "+keys.map((k,i)=>labels[k]+" "+values[i]).join("，")});
   return values;
 };
 const valid=(v:string)=>!/缺测|未知|无效|查询失败/.test(v);
 for(const choice of choices){
   if(choice==="spike"&&spike){
     reader.progress?.("逐秒核对踏板、车速、制动和实际转矩");
     const times=spike.times.slice(0,3);
     let torque=0,failed=0,stationary=0;
     for(const at of times){
       const [speed,brake,motor]=await read(at,[0,2,5]);
       if(valid(motor))torque++;
       if(speed==="0"&&brake==="0")stationary++;
       if([speed,brake,motor].includes("查询失败"))failed++;
     }
     notes.push("踏板复核 · 同秒原始读数 "+times.length+" 个突变时刻中，"+stationary+" 个车速与制动开度同时为零，"+torque+" 个有实际转矩读数。"+(failed?failed+" 个时刻存在查询失败。":"")+(torque?"同秒读数不足以证明踏板导致动力变化。":"证据不足，无法判断动力响应。")+"建议核对双路踏板电压与请求转矩。");
   }else if(choice==="gap"&&gap){
     reader.progress?.("核对断档中点的整车、仪表和热管理信号");
     const mid=Math.floor((gap.times[0]+gap.times[1])/2000)*1000;
     const vals=await read(mid,[0,8,11]);
     const present=["车速","点火锁","热管理模式"].filter((_,i)=>valid(vals[i]));
     notes.push("断档复核 · "+beijingTime(mid)+" "+(present.length?present.join("、")+"仍有记录，支持部分信号缺测，不能认定整车离线。":"未取得有效对照值，无法判断断档范围。")+(vals.includes("查询失败")?"部分查询失败。":"")+"仅抽查中点，需核查终端供电与补传日志。");
   }
 }
 const first=spike?.times[0]??gap!.times[0];
 const candidates=[...(spike?[6]:[]),...(gap?[7]:[])];
 let key=candidates[0];
 if(reader.plan){
   try{
     const answer=await reader.plan("根据复核结果选择补查。电机转速选 spike，DC/DC 故障等级选 gap。"+notes.join(" "));
     const selected=answer==="spike"?6:answer==="gap"?7:-1;
     if(candidates.includes(selected)){key=selected;model=true}
   }catch{/* retain local choice */}
 }
 const anchor=key===6?first:gap!.times[0];
 reader.progress?.("补查"+labels[key]);
 const [check]=await read(anchor,[key]);
 notes.push("补查 · "+beijingTime(anchor)+" "+labels[key]+" "+check+"。"+(valid(check)?"已核实该时刻读数，原因待验证。":"证据不足，暂不判断部件故障。"));
 trace.push({tool:"diagnostic_plan",summary:"已完成有界复核，最多核查 3 个突变、1 个断档中点和 1 个补充信号"});
 const ordered=[base,...(spike&&gap?[gap]:[])];
 const analysis:Scope={...base,automatic:true,keys:[...(spike?[1,0,2,5,...(key===6?[6]:[])]:[]),...(gap?[4,7,8,11,...(spike?[]:[0])]:[])],
 events:ordered.flatMap(s=>s.events?.slice(0,10)??[])};
 return {analysis,model,notes};
}