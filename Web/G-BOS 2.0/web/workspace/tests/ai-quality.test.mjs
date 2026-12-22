import test from "node:test";
import assert from "node:assert/strict";
import {qualityChecks} from "../src/server/ai/quality.ts";
import {comparison,estimate} from "../src/server/ai/evaluation-diff.ts";
test("quality guardrail cases",async()=>{
 const rows=await qualityChecks();
 assert.ok(rows.length>=9);
 assert.deepEqual(rows.filter(r=>!r.passed),[]);
});
test("compare matching suites only and distinguish repairs",()=>{
 const r={mode:"live",suite:"a",model:"local",at:"3",version:"3",failedIds:["1","2"]};
 const prior={...r,at:"1",version:"1",failedIds:["2","3"]};
 const diff=comparison(r,[r,{...prior,suite:"other",at:"2"},prior]);
 assert.deepEqual(diff.added,["1"]);
 assert.deepEqual(diff.fixed,["3"]);
 assert.equal(comparison(r,[{...prior,model:"other"}]),undefined);
});
test("absent pricing or usage is unknown",()=>{
 assert.equal(estimate(1000,"12"),"0.012000");
 assert.equal(estimate(1000,""),"未知");
 assert.equal(estimate(undefined,"12"),"未知");
});
