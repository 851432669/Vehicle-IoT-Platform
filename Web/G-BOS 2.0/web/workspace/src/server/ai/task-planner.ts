// Only these read operations may be scheduled. Scope always comes from the authenticated reader.
const labels={gap:"数据断档",spike:"加速踏板突变",fault:"故障记录",alarm:"报警",energy:"能耗",max:"峰值",min:"最低值",avg:"均值"};
export type Task=keyof typeof labels;
export type Planner=(question:string,allowed:Task[])=>Promise<string>;
export function tasksFor(q:string,hasSignals:boolean){
 const tasks:Task[]=[];
 if(/不要|除外|不查|不看|不用|只要|只查|仅查|除了|无需/.test(q))return tasks;
 if(/断档|断点|断流|中断|缺失|缺测|掉线|完整性|丢帧/.test(q))tasks.push("gap");
 if(/突变|跳变|尖峰|踏板.*异常|油门.*异常/.test(q))tasks.push("spike");
 if(/故障|报码/.test(q))tasks.push("fault");
 if(/报警|告警/.test(q))tasks.push("alarm");
 if(/能耗|耗电|电耗/.test(q))tasks.push("energy");
 if(hasSignals){
   if(/最高|最大|峰值|最快/.test(q))tasks.push("max");
   if(/最低|最小|最慢/.test(q))tasks.push("min");
   if(/平均|均值/.test(q))tasks.push("avg");
 }
 if(/自主诊断|全面诊断|全面检查|综合诊断|综合排查|全面排查|整车体检|有什么异常|有哪些异常|有无异常|有没有异常/.test(q)&&(!hasSignals||q.includes("自主诊断")))
   return [...new Set<Task>([...tasks,"gap","spike","fault","alarm","energy"])];
 return tasks;
}
export async function schedule(question:string,required:Task[],planner?:Planner){
 let steps=required,model=false;
 if(planner){
   try{
     const proposed:unknown=JSON.parse(await planner(question,[...required]));
     if(Array.isArray(proposed)&&proposed.length===required.length&&required.every(k=>proposed.includes(k))){
       steps=proposed;model=true;
     }
   }catch{/* Keep the complete deterministic plan. */}
 }
 const source=model?"模型规划":planner?"模型计划不可用，已切换本地规划":"本地规划";
 return {steps,model,summary:source+" · "+steps.map(k=>labels[k]).join(" → ")};
}
