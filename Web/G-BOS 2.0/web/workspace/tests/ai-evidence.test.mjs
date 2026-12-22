import test from "node:test";
import assert from "node:assert/strict";
import {buildEvidence} from "../src/server/ai/evidence.ts";
import {geometry,reading} from "../src/components/sites/gbos/evidence-series.ts";
const base={id:"a",from:"2026-12-04",to:"2026-12-04",keys:[1],kind:"spike",start:1000,end:9000,times:[3000]};
const checked=(analysis)=>({memory:{lastVehicleId:"a",lastVehicleName:"Car",analysis},trace:[{tool:"signal_window"}]});
test("evidence uses the authorized analysis vehicle and carries no frame payload",()=>{
 const item=buildEvidence(checked(base));
 assert.equal(item.events[0].at,3000);
 assert.deepEqual(item.signals.map(x=>x.system),["vehicleControlUnit","vehicleControlUnit","vehicleControlUnit","DrivingMotor"]);
 assert.equal(buildEvidence(checked({...base,id:"other"})),undefined);
 assert.equal(buildEvidence({...checked(base),trace:[]}),undefined);
 assert.ok(!JSON.stringify(item).includes("points"));
});
test("gaps retain both endpoints and categorical fields",()=>{
 const item=buildEvidence(checked({...base,kind:"gap",keys:[4],times:[1000,9000]}));
 assert.deepEqual(item.events,[{at:1000,end:9000,label:"断档"}]);
 assert.ok(item.signals.every(s=>s.state));
});
test("true time and missing samples never interpolate or fabricate zero",()=>{
 const d={raw:true,points:[[1000,0],[2000,2],[6000,0]]};
 const plot=geometry(d,1000,6000);
 assert.deepEqual(plot.coords.map(p=>p.x),[0,200,1000]);
 assert.equal(plot.gaps[0].width,800);
 assert.equal(plot.path.match(/M/g).length,2);
 assert.equal(reading(d,1000),"0");
 assert.equal(reading(d,3000),"缺测");
 assert.equal(reading({...d,labels:["运行"]},1000),"运行");
 assert.equal(reading({...d,raw:false},2000),"非原始数据");
 assert.equal(reading(undefined,2000),"查询失败");
});
