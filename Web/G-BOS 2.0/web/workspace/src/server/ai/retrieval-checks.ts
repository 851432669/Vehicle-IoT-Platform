import {retrieve,type KnowledgeHit} from "./rag.ts";
import type {Score} from "./evaluation";
const cases=[
 ["DC/DC 状态","resolve-3"],
 ["油门踩了多少看哪个开度信号","resolve-7"],
 ["刹车踏板的开度怎么读取","resolve-8"],
 ["整车控制器的档位模式","resolve-10"],
 ["整车控制器的高压互锁状态","resolve-15"],
 ["整车控制器中表示剩余电量的电池荷电状态","resolve-20"],
 ["车速信号 CAN ID 是什么","resolve-14"],
 ["CAN2 的 0x0CFF3E27 采集间隔","collect-3"],
 ["VCU 控制最高车速时 MCU 是否处理限速命令","mcu-pdf-p15"],
 ["01142 退出限速温度","fault-01142"],
 ["故障码 01136 对应什么","fault-01136"],
 ["电机水循环冷却温度过高 65℃","fault-01142"]
];
export async function retrievalChecks(tenantId:string,progress?:(r:Score)=>void){
 const rows=[];
 let bm=0,mixed=0,first=0,top3=0,rr=0;
 const engines=new Set<string>();
 for(const [question,expected] of cases){
   const start=Date.now();
   const {lexical,mixed:candidates,hits,engine}=await retrieve(question,{tenantId,limit:10});
   engines.add(engine);
   const rank=(list:KnowledgeHit[])=>list.findIndex(h=>h.doc.id===expected||h.doc.parentId===expected)+1;
   const x=rank(lexical),y=rank(candidates),z=rank(hits);
   bm+=Number(x===1);mixed+=Number(y>0&&y<=10);first+=Number(z===1);top3+=Number(z>0&&z<=3);rr+=z?1/z:0;
   const row={group:"首位命中",question,expected,passed:z===1,ms:Date.now()-start,
    actual:hits.slice(0,3).map(h=>h.doc.title+" · "+h.doc.source).join(" / ")||"无命中",
    tools:[engine,"目标排名 · BM25 "+(x||"—")+" → 混合召回 "+(y||"—")+" → 最终 "+(z||"—")]};
   rows.push(row);progress?.(row);
 }
 const n=cases.length;
 return {rows,model:[...engines].join(" / "),metrics:"BM25 首位 "+bm+"/"+n+" · 混合前十 "+mixed+"/"+n+" · 最终首位 "+first+"/"+n+" · 最终前三 "+top3+"/"+n+" · MRR@10 "+(rr/n).toFixed(3)};
}

import {strategySearch,strategyNames,type Strategy} from "./retrieval-strategy.ts";
export async function strategyChecks(tenantId:string,progress?:(r:Score)=>void){
 const cases:[Strategy,string,string[]][]=[
   ["direct","DC/DC 状态",["resolve-3"]],
   ["hypothesis","低压供电中断可能有哪些原因",["resolve-3","resolve-70"]],
   ["split","加速踏板开度和制动踏板开度",["resolve-7","resolve-8"]],
   ["back","电机限速背后的控制逻辑",["mcu-pdf-p15"]]
 ];
 const rows:Score[]=[],engines=new Set<string>();
 for(const [kind,question,ids] of cases){
   const start=Date.now();
   const result=await strategySearch(question,{tenantId,limit:6});
   const sources=result.hits.map(h=>h.doc.parentId||h.doc.id);
   const ok=result.kind===kind&&ids.every(x=>sources.includes(x));
   const row={group:strategyNames[kind],question,expected:strategyNames[kind]+" · "+ids.join("、"),actual:strategyNames[result.kind]+" · "+sources.join("、"),passed:ok,ms:Date.now()-start,tools:[result.summary]};
   engines.add(result.summary.split(" · ").at(-1)!);
   rows.push(row);progress?.(row);
 }
 return {rows,model:[...engines].join(" / "),metrics:"策略与目标来源同时命中 "+rows.filter(r=>r.passed).length+"/"+rows.length};
}
