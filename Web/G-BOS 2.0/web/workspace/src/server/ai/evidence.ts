import {fields,systemOf,categorical,type Result} from "./diagnostic.ts";
export type EventRef={at:number;end?:number;label:string;detail?:string};
export type Evidence={
 quality?:string;
 vehicle:string;id:string;from:string;to:string;events:EventRef[];
 signals:{system:string;field:string;state:boolean}[];
 possible:string;verify:string;
};
export function buildEvidence(result:Result):Evidence|undefined{
 const m=result.memory,s=m.analysis;
 if(!s||s.id!==m.lastVehicleId||!result.trace.some(t=>t.tool==="signal_window"))return;
 const kind=s.anchorKind||s.kind;
 const times=[...new Set(s.times.filter(t=>Number.isFinite(t)&&t>=s.start&&t<=s.end))];
 const spike=kind==="spike",gap=kind==="gap";
 const events:EventRef[]=s.events?.length?[...s.events]:gap&&times.length===2?[{at:times[0],end:times[1],label:"断档"}]:
   times.map((at,i)=>({at,label:spike?"突变":kind==="max"||kind==="min"?fields[s.keys[i]]+(kind==="max"?"峰值":"最低值"):"同秒核对"}));
 if(!events.length&&s.automatic)return;
 if(!events.length)events.push({at:s.start,label:s.start===s.end?"指定时刻":"窗口起点"});
 const keys=[...new Set([...s.keys,...(spike?[1,0,2,5]:gap?[4,7]:[])])];
 const signals=keys.filter(k=>fields[k]).map(k=>({system:systemOf(k),field:fields[k],state:categorical(k)}));
 if(!signals.length)return;
 return {id:s.id,vehicle:m.lastVehicleName||s.id,from:s.from,to:s.to,events:events.slice(0,20),signals,
   possible:s.automatic?"突变和断档是独立的观测结果，不能据此确认部件故障或整车离线。":spike?"瞬时输入或采集异常均有可能，单帧不能确认硬件故障。":gap?"终端停发、链路中断或归档缺失均可能造成空白。":"同秒记录只能证明时间重合，无法单独判断因果。",
   verify:s.automatic?"按所选事件核对同期报码、踏板双路电压或终端补传记录。":spike?"核对双路踏板电压、制动和电机实际转矩。":gap?"对照断档两端的运行状态、终端上下电和补传记录。":"核对采样连续性、控制器版本及同期报码。"};
}
