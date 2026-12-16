import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";

const hooks=registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.endsWith("/signal-report.ts") && ["./beijing-time","./signal-diagnostics"].includes(specifier)){
    return next(specifier+".ts",context);
  }
  return next(specifier,context);
}});
const {signalReport}=await import("../src/components/sites/gbos/signal-report.ts");
hooks.deregister();

const series={raw:true,points:[[0,0],[1000,42],[2000,0]],metrics:{count:3,min:0,max:42,minAt:0,maxAt:1000,avg:14,delta:0},
 diagnostics:{totals:{spike:1},findings:[{rule:"spike",from:0,to:2000,evidence:"rise"}]}};
test("exact frame table preserves zero and missing status separately",()=>{
 const report=signalReport("demo",0,2000,{"x|speed":series,"x|state":{...series,points:[[0,0]],labels:["on"],diagnostics:undefined}},[]);
 const frames=report.sections.find(s=>s.title==="关键帧逐秒复核").tables[0];
 assert.deepEqual(frames.rows.map(row=>row.slice(1)),[[0,"on"],[42,null],[0,null]]);
 assert.equal(report.metrics[2][1],"1");
 assert.equal(report.metrics[3][1],"0");
});
test("plot-only data retains full stats but does not imply exact readings or no alarms",()=>{
 const r=signalReport("demo",0,2000,{"x|speed":{...series,raw:false,points:[[0,0],[2000,0]]}},[],"unavailable");
 assert.equal(r.sections[0].tables[0].rows[0][3],42);
 assert.equal(r.metrics[3][1],"待核实");
 assert.ok(!r.sections.some(s=>s.title==="关键帧逐秒复核"));
});
