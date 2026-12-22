import test from "node:test";
import assert from "node:assert/strict";
import {eventCase,similar,reviewFields} from "../src/server/ai/case-ranking.ts";
const make=(id,at,code="A1",desc="电机冷却温度过高",tenant="T")=>eventCase(tenant,"car",{_id:id,开始时间:"2026-12-03 "+at,故障码:code,故障描述:desc,故障等级:1});
const ref=make("a","12:00:00");
test("exclude self and future, prefer matching code, reject unrelated descriptions",()=>{
 const result=similar(ref,[ref,make("b","13:00:00"),make("c","11:00:00","B1"),make("d","10:00:00"),make("e","09:00:00","F","制动")]);
 assert.deepEqual(result.map(c=>c.event),["d","c"]);
 assert.match(result[1].reasons[0],/异码/);
});
test("case references are isolated by tenant and vehicle",()=>{
 assert.notEqual(ref.key,make("a","12:00:00","A1","电机冷却温度过高","B").key);
 assert.equal(eventCase("T","other",{vehicleId:"car",_id:"a",故障码:"A",开始时间:"2026-12-03 12:00:00"}),null);
});
test("review requires evidence and accepts no client identity",()=>{
 assert.throws(()=>reviewFields({cause:"a",repair:"b",proof:" "}));
 assert.deepEqual(reviewFields({cause:"a",repair:"b",proof:"c",by:"demo"}),{cause:"a",repair:"b",proof:"c"});
});