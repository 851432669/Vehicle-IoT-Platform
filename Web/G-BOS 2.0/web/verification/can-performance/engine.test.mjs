import test from 'node:test';import assert from 'node:assert/strict';
import {distribution,expectedFacts,verifySamples,runStage} from './engine.mjs';

const rules=[{'CAN ID':'0x123',通道号:'CAN1',子系统:'整车控制器',报文名称:'车速',起始位:0,位长:8,分辨率:1,偏移量:0,帧字节数:8}];
const collection=[{'CAN ID':'0x123',通道号:'CAN1','上报间隔(ms)':1000,protocolId:'p'}];
test('tail percentiles retain outliers and multi-system frame counts are distinct',()=>{
 assert.equal(distribution([1,2,3,4,500]).p99,500);
 assert.equal(expectedFacts([...rules,{...rules[0],子系统:'动力电池'},{...rules[0],Signal:'second'}],collection),2);
});
test('readback check is independent of encoder and detects corrupted physical data',()=>{
 const rows=[{_id:'run:0',can_id:0x123,channel:'CAN1',data_hex:'1400000000000000',decoded:[{name:'车速',raw:20,value:20}]}];
 assert.equal(verifySamples(rows,rules,'run').checkedSignals,1);
 rows[0].decoded[0].value=21;assert.equal(verifySamples(rows,rules,'run').failures.length,1);
});
function server({timeout=false}={}){
 const saved=new Map();let received='initial';
 return async(endpoint,input)=>{
  if(endpoint==='/gbos2/telemetry/can-frames'){
   if(timeout){const error=new Error('timeout');error.uncertain=true;throw error;}
   let inserted=0;for(const frame of input)if(!saved.has(frame.eventKey)){saved.set(frame.eventKey,frame);inserted++;received=frame.eventKey;}
   return inserted;
  }
  if(endpoint==='/gbos2/monitor/query')return {rows:[{id:'v',status:'在线',lastReceivedAt:received}],total:1};
  if(endpoint.endsWith('/can-frames/query'))return {total:saved.size,rows:[...saved.values()].map(frame=>{const raw=parseInt(frame.dataHex.slice(0,2),16);return {_id:frame.eventKey,can_id:0x123,channel:'CAN1',data_hex:frame.dataHex,decoded:[{name:'车速',raw,value:raw}]};})};
  throw Error('Unexpected endpoint');
 };
}
test('successful stage reconciles stored frames, decoded values and duplicate keepalive',async()=>{
 const result=await runStage({vehicles:[{id:'v'}],rules,collection,seconds:1,concurrency:2,readers:0,call:server(),runId:'run'});
 assert(result.elapsedMs>=1000);assert.equal(result.passed,true);assert.equal(result.storedFrameDelta,1);assert.equal(result.duplicate.receiveTimeUnchanged,true);
 assert.equal(result.correctnessPassed,true);assert.equal(result.loadReached,true);
});
test('transport timeout reports uncertain commits rather than claiming data loss',async()=>{
 const result=await runStage({vehicles:[{id:'v'}],rules,collection,seconds:1,concurrency:1,readers:0,call:server({timeout:true}),runId:'run'});
 assert.equal(result.passed,false);assert.equal(result.unknownFrames,1);assert.equal(result.storageCheck,'inconclusive-after-transport-error');
});
test('failed post-run query keeps the measured request statistics in the report',async()=>{
 const normal=server();let queries=0;
 const call=async(endpoint,input)=>{if(endpoint.endsWith('/can-frames/query')&&++queries>1)throw Object.assign(new Error('service unavailable'),{status:503});return normal(endpoint,input);};
 const result=await runStage({vehicles:[{id:'v'}],rules,collection,seconds:1,concurrency:1,readers:0,call,runId:'run'});
 assert.equal(result.acknowledgedFrames,1);assert.equal(result.ingestLatencyMs.count,1);assert.equal(result.passed,false);assert.equal(result.validationError.status,503);
});
