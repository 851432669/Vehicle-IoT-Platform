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
