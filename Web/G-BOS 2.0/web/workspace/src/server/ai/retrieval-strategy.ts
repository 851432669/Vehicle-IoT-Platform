import {retrieve,type KnowledgeHit} from "./rag.ts";
export const strategyNames={direct:"直接检索",hypothesis:"假设问题检索",split:"子问题检索",back:"回溯问题检索"};
export type Strategy=keyof typeof strategyNames;
export function planSearch(question:string){
 const explicit=(Object.keys(strategyNames) as Strategy[]).find(k=>question.includes(strategyNames[k]));
 const q=question.replace(/(直接|假设问题|子问题|回溯问题)检索[：:， ]*/g,"").trim();
 const electrical=/dc\s*\/?\s*dc|低压供电|断档|掉线/i.test(q),pedal=/踏板|油门|电门/.test(q);
 const thermal=/过热|过温|冷却|温度过高/.test(q);
 const parts=q.split(/以及|分别|同时|还有|[、，；;？?]|和|与/).map(x=>x.trim()).filter(x=>x.length>=2);
 const hasDomainSignal=/dc\s*\/?\s*dc|低压|供电|断档|掉线|踏板|油门|电门|制动|刹车|过热|过温|冷却|温度|动力|限速|跑不快|提速|充电|电池|电压|电流|电机|vcu|bms|mcu|高压|绝缘|故障|报警|车速|转速|扭矩|转矩|能耗|空调|气压|胎压|0x[\da-f]+|\d{5}/i.test(q);
 const isMetaWhy=/^(?:为什么(?:这样|会这样|啊|呢|呀)?|为啥(?:这样|呢|啊|呀)?)[？?！!。]*$/.test(q);
 const kind:Strategy=explicit??(/原理|机制|背后|工作逻辑|控制逻辑/.test(q)?"back":
   !isMetaWhy&&(hasDomainSignal||q.length>=8)&&/可能|原因|为什么|排查|无动力|没动力|跑不快/.test(q)?"hypothesis":
   parts.length>1&&/分别|同时|以及|还有|和|与|、|；/.test(q)?"split":"direct");
 let queries=[q];
 if(kind==="hypothesis"){
   queries=electrical?["DC/DC 状态","DC/DC 故障等级","电池电压"]:
     thermal?["电机水循环冷却温度过高","电机温度大于150℃","电机控制器限速"]:
     /动力|限速|跑不快|提速/.test(q)||pedal?["加速踏板开度","制动踏板开度","VCU 控制最高车速 MCU 限速"]:
     /充电/.test(q)?["充电状态","充电接触器状态","高压互锁状态"]:[q,q+" 触发条件",q+" 保护策略"];
 }else if(kind==="split"){
   queries=parts.length>1?parts:[q,q+" 信号定义",q+" 故障条件"];
 }else if(kind==="back"){
   const general=electrical?"整车控制器 DC/DC 状态":thermal?"电机温度 热保护 退出限速":
     /限速|车速|动力|转矩/.test(q)?"VCU 控制最高车速 MCU 是否处理限速命令":
     pedal?"整车控制器 加速踏板开度":q.replace(/\b[a-z]+-?\d{3,}\b|\d{1,4}[-年月日:]|为什么|工作原理/gi,"").trim()+" 控制逻辑";
   queries=[general,q];
 }
 return {kind,queries:[...new Set(queries.filter(Boolean))].slice(0,4),omitted:kind==="split"&&parts.length>4};
}
export async function strategySearch(question:string,options:NonNullable<Parameters<typeof retrieve>[1]>){
 const plan=planSearch(question);
 const branches:KnowledgeHit[][]=[],engines=new Set<string>(),steps:string[]=[];
 for(const q of plan.queries){
   const result=await retrieve(q,{...options,limit:8});
   engines.add(result.engine);
   const list=result.hits.filter(h=>h.doc.category!=="navigation"||plan.kind==="direct"&&!/信号|协议|开度|电量|报文/.test(q));
   branches.push(list);
   steps.push(q+" → "+(list[0]?.doc.title||"无匹配"));
 }
 const hits:KnowledgeHit[]=[],seen=new Set<string>();
 for(let i=0;i<8;i++)for(const list of branches){
   const hit=list[i];
   if(!hit||hits.length>=(options.limit||5))continue;
   const key=hit.doc.parentId||hit.doc.id;
   if(!seen.has(key)){hits.push(hit);seen.add(key)}
 }
 const summary=strategyNames[plan.kind]+" · "+steps.join("；")+(plan.omitted?"（仅处理前四项）":"")+" · "+[...engines].join("/");
 return {...plan,hits,summary,branches};
}
