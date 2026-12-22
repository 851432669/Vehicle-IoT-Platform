import test from "node:test";
import assert from "node:assert/strict";
import {investigate,range} from "../src/server/ai/diagnostic.ts";
import {regression} from "../src/server/ai/evaluation.ts";

test("diagnostic evaluation keeps the fixed bank reproducible",async()=>{
 const rows=await regression();
 assert.equal(rows.length,100);
 assert.deepEqual(rows.filter(r=>!r.passed),[]);
});
test("time windows are Beijing local, bounded and reject impossible calendar dates",()=>{
 const d=range("2026年4月3日上午");
 assert.equal(new Date(d.start).toISOString(),"2026-04-02T16:00:00.000Z");
 assert.equal(d.end-d.start+1,43200000);
 assert.throws(()=>range("2026年2月30日"));
 assert.throws(()=>range("近32天"));
});
const fixture={
 cars:async()=>[{id:"a",name:"QA800",aliases:["QA800"]},{id:"b",name:"QA900",aliases:["QA900"]}],
 read:async(id,k,a,b)=>({raw:true,points:[[a,7]],metrics:{count:1,max:7,maxAt:a},
  diagnostics:{totals:{spike:1},findings:[{rule:"spike",from:a,to:a+2000,evidence:"0 → 7 → 0"}]}})
};
test("model plan cannot introduce facts or change read scope",async()=>{
 for(const plan of [async()=>{throw Error("timeout")},async()=>"invented 777",async()=>"spike"]){
  const r=await investigate({...fixture,plan},"QA800 2026年1月3日数据异常");
  assert.equal(r.memory.analysis.id,"a");
  assert.ok(!r.reply.includes("777"));
  assert.ok(r.reply.includes("突变"));
  assert.equal(r.usedModel,(await plan().catch(()=>""))==="spike");
 }
});
test("revalidate the vehicle every turn and clear event anchors on a date change",async()=>{
 const prev=await investigate(fixture,"QA800 2026年1月3日油门跳变");
 const denied=await investigate({...fixture,cars:async()=>[]},"当时车速是多少",prev.memory);
 assert.equal(denied.memory.analysis,undefined);
 assert.ok(!denied.reply.includes("QA800"));
 const next=await investigate(fixture,"QA900当时车速是多少",prev.memory);
 assert.ok(next.reply.includes("没有可沿用"));
 const date=await investigate(fixture,"2026年1月4日当时车速是多少",prev.memory);
 assert.ok(date.reply.includes("没有可沿用"));
});
test("unrelated questions stay on existing routes",async()=>{
 for(const q of ["QA800里程多少","如何查看车辆轨迹","QA800处理报警","QA800生成报告","打开冻结帧"]){
   assert.equal(await investigate(fixture,q),null);
 }
});

test("evaluation history cannot cross accounts or tenants",async t=>{
 const {evaluationHistory}=await import("../src/server/ai/session-store.ts");
 const fs=await import("node:fs");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const root=fs.mkdtempSync(join(tmpdir(),"gbos-eval-"));
 const original=process.env.GBOS2_AI_DIR;
 process.env.GBOS2_AI_DIR=root;
 t.after(()=>{if(original==null)delete process.env.GBOS2_AI_DIR;else process.env.GBOS2_AI_DIR=original;fs.rmSync(root,{recursive:true,force:true})});
 const owner={user:{tenantId:"A",userId:11}};
 for(let i=0;i<31;i++)evaluationHistory(owner,{mode:"live",ms:i});
 assert.equal(evaluationHistory(owner).length,30);
 assert.equal(evaluationHistory(owner)[0].ms,30);
 assert.deepEqual(evaluationHistory({user:{tenantId:"B",userId:11}}),[]);
 assert.deepEqual(evaluationHistory({user:{tenantId:"A",userId:12}}),[]);
});
test("model assessment counts invalid plans and stops on network errors",async()=>{
 const {modelChecks}=await import("../src/server/ai/evaluation.ts");
 const a=await modelChecks(async()=>"not a plan");
 assert.equal(a.length,6);assert.ok(a.every(r=>!r.passed));
 const b=await modelChecks(async()=>{throw Error("offline")});
 assert.equal(b.length,1);assert.ok(!b[0].passed);
});

test("multi-tool routes retain scope and follow up only on observed spikes",async()=>{
 const calls=[];
 const reader={...fixture,records:async(id,k,f,t)=>{calls.push([id,k,f,t]);return k}};
 const r=await investigate(reader,"QA800 2026-01-03 有什么异常");
 assert.deepEqual(calls,["fault","alarm","energy"].map(k=>["a",k,"2026-01-03","2026-01-03"]));
 assert.match(r.reply,/同秒原始读数/);
 assert.equal(r.memory.analysis.kind,"spike");
 const follow=await investigate(reader,"当时车速多少",r.memory);
 assert.match(follow.reply,/QA800 同秒/);
});
test("planner cannot add, omit or duplicate tasks, and partial failures are preserved",async()=>{
 for(const proposal of ['["delete"]','["alarm","alarm"]','["alarm"]','["energy","alarm"]']){
   const calls=[];
   const r=await investigate({...fixture,schedule:async()=>proposal,records:async(id,k)=>{
     calls.push(k);if(k==="alarm")throw Error("denied");return "12 kWh";
   }},"QA800 昨天报警及能耗");
   assert.deepEqual(calls,proposal.startsWith('["energy"')?["energy","alarm"]:["alarm","energy"]);
   assert.match(r.reply,/12 kWh/);assert.match(r.reply,/无法取得/);
   assert.equal(r.usedModel,calls[0]==="energy");
 }
});
test("compound statistics reuse signal data and reject ambiguous cars",async()=>{
 let calls=0;
 const reader={...fixture,read:async(...args)=>{calls++;return fixture.read(...args)}};
 await investigate(reader,"QA800 QA900 今天车速最高和平均");
 assert.equal(calls,0);
 await investigate(reader,"QA800 今天车速最高和平均");
 assert.equal(calls,1);
});

test("joint diagnosis requires exact raw timestamps, preserves zeros, and isolates unavailable systems",async()=>{
 const reader={...fixture,read:async(id,k,t,end)=>{
   assert.equal(id,"a");assert.equal(t,end);
   if(k===5)throw Error("MCU unavailable");
   if(k===0)return {raw:true,points:[[t,0]]};
   if(k===11)return {raw:true,points:[[t,0]],labels:["水冷关闭模式"]};
   if(k===8)return {raw:false,points:[[t,999]]};
   return {raw:true,points:[[t+1000,888]]};
 }};
 const r=await investigate(reader,"多系统联合诊断：QA800 2026-12-01 08:36:59");
 assert.match(r.reply,/2 个系统有有效值/);assert.match(r.reply,/车速\(km\/h\) 0/);
 assert.match(r.reply,/查询失败 1 路/);assert.doesNotMatch(r.reply,/999|888/);
 assert.equal(r.actions.length,2);
 assert.match(r.reply,/水冷关闭模式/);
 const follow=await investigate(reader,"当时再做联合分析",r.memory);
 assert.match(follow.reply,/08:36:59/);
});
test("joint diagnosis retains event times without using another vehicle",async()=>{
 const calls=[];
 const reader={...fixture,read:async(...args)=>{calls.push(args);return fixture.read(...args)}};
 const r=await investigate(reader,"QA800 2026-12-04 加速踏板突变多系统联合诊断");
 assert.ok(calls.some(c=>c[1]===5&&c[2]===c[3]));
 assert.ok(calls.every(c=>c[0]==="a"));
 assert.equal(r.memory.analysis.anchorKind,"spike");
});

test("autonomous review preserves the time scope and uses bounded model decisions",async()=>{
 for(const online of [true,false]){
  const progress=[];
  const reader={...fixture,progress:m=>progress.push(m),schedule:async(_,steps)=>online?JSON.stringify(steps.reverse()):"[]",plan:async()=>{if(!online)throw Error("offline");return "spike"}};
  const r=await investigate(reader,"QA800 2026-01-03 自主诊断");
  assert.equal(r.usedModel,online);
  assert.match(r.reply,/电机实际转速/);
  assert.equal(progress.filter(m=>m.startsWith("诊断 ")).length,5);
  const prev=await investigate(reader,"再看看前一天",r.memory);
  assert.equal(prev.memory.lastFrom,"2026-01-02");
  assert.equal(prev.memory.lastVehicleId,"a");
  assert.ok(prev.memory.analysis.automatic);
  assert.match((await investigate(reader,"其他车呢",r.memory)).reply,/指定/);
 }
});
