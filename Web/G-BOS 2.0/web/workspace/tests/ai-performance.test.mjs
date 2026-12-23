import test from "node:test";
import assert from "node:assert/strict";
import {rankCache} from "../src/server/ai/rank-cache.ts";
import {reuseWindows} from "../src/server/ai/reuse-windows.ts";

test("ranking exact inputs only, isolated, expiring, coalesced, failures retried",async()=>{
 let t=0,n=0;
 const cache=rankCache(async s=>{n++;return s==="bad"?null:{ids:[0],scores:[0.8],sparse:1}},()=>t);
 await Promise.all([cache("a","t"),cache("a","t")]);
 await cache("a","t");assert.equal(n,1);
 await cache("a","y");await cache("b","t");assert.equal(n,3);
 t+=120001;await cache("a","t");assert.equal(n,4);
 await cache("bad","t");await cache("bad","t");assert.equal(n,6);
});
test("window reuse cannot serve raw evidence or another vehicle, field or request",async()=>{
 let n=0;
 const read=async()=>({metrics:{count:++n}});
 const r=reuseWindows(read);
 for(let i=0;i<2;i++)await r("a",1,0,86400000);
 assert.equal(n,1);
 await r("b",1,0,86400000);await r("a",0,0,86400000);
 await reuseWindows(read)("a",1,0,86400000);
 await r("a",1,0,0);await r("a",1,0,0);assert.equal(n,6);
});
