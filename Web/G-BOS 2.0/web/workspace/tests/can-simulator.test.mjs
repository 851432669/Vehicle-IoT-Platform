import test from 'node:test';
import assert from 'node:assert/strict';
import {simulationFrames} from '../src/components/sites/gbos/protocol/can-simulator.ts';
import {simulationValue,simulationRandom} from '../src/components/sites/gbos/protocol/can-simulation-values.ts';

test('CAN simulator preserves little-endian bytes, scale and channel identity',()=>{
 const rule={'CAN ID':'0x123',通道号:'CAN1',帧字节数:8,起始位:8,位长:16,分辨率:0.1,偏移量:0,范围:'20~20',报文名称:'车速',解析类型:'UNSIGNED',字节序:'INTEL'};
 const input=[{'CAN ID':'0x123',通道号:'CAN1','上报间隔(ms)':1000}];
 const [frame]=simulationFrames([rule],input,'v','p','run',0,new Date('2026-01-01T00:00:00Z'));
 assert.equal(frame.dataHex,'00c8000000000000');assert.equal(frame.source,'SIMULATION');assert.equal(frame.channel,'CAN1');
 assert.notEqual(frame.eventKey,simulationFrames([rule],input,'v','p','run',1)[0].eventKey);
 assert.throws(()=>simulationFrames([rule],[{...input[0],通道号:'CAN2'}],'v','p','run',0),/解析规则/);
 assert.throws(()=>simulationFrames([rule],[{...input[0],'上报间隔(ms)':50}],'v','p','run',0),/1000ms/);
});

const signal={位长:16,分辨率:0.1,偏移量:-1000,范围:'-1000~1000'};
test('physical bounds are quantized to raw integers, including negative and fractional ranges',()=>{
 assert.equal(simulationValue(signal,()=>0).value,-1000);
 assert.equal(simulationValue(signal,()=>1-Number.EPSILON).value,1000);
 for(const range of ['0-100','0～100','0 至 100','0 — 100']){
  const result=simulationValue({...signal,偏移量:0,分辨率:0.4,范围:range},()=>1-Number.EPSILON);
  assert.equal(result.raw,250);assert.equal(result.value,100);
 }
 const result=simulationValue({...signal,偏移量:0,分辨率:0.4,范围:'0.1~0.9'},()=>0);
 assert.equal(result.value,0.4);
 assert.throws(()=>simulationValue({...signal,范围:'1~0'},()=>0),/范围/);
 assert.throws(()=>simulationValue({...signal,范围:'0.11~0.12'},()=>0),/没有可模拟/);
});
test('status sampling uses every defined valid code including faults, never implicit or reserved codes',()=>{
 const rule={位长:4,分辨率:1,偏移量:0,范围:'/', '描述(中文)':'0=正常\n1=故障\n3=预留\n5=未定义\n15=无效'};
 assert.equal(simulationValue(rule,()=>0).raw,0);
 assert.equal(simulationValue(rule,()=>0.99).raw,1);
 assert.equal(simulationValue(rule,()=>0.99).meaning,'故障');
 assert.equal(simulationValue(rule,()=>0.99).rangeSource,'enumeration');
});
test('special invalid codes are excluded from numeric ranges before offset conversion',()=>{
 const rule={位长:8,分辨率:1,偏移量:-40,范围:'-40~215','描述(中文)':'254=异常\n255=信号无效'};
 assert.equal(simulationValue(rule,()=>0.99999).raw,253);
 assert.equal(simulationValue(rule,()=>0.99999).value,213);
 const holes={位长:3,分辨率:1,偏移量:0,'描述(中文)':'0=无效\n2=无效\n3=预留\n7=异常'};
 assert.deepEqual([0,.25,.5,.99].map(draw=>simulationValue(holes,()=>draw).raw),[1,4,5,6]);
});
test('absent range uses complete bit width, wide identifiers stay exact and seeded streams vary',()=>{
 const wide={位长:48,分辨率:1,偏移量:0,范围:'/'};
 assert.equal(simulationValue(wide,()=>1-Number.EPSILON).raw,281474976710655);
 assert.equal(simulationValue(wide,()=>.5).rangeSource,'bit-width');
 assert.notEqual(simulationValue(wide,simulationRandom('48-bit-id')).raw%65536,0);
 const first=simulationRandom('vehicle1'),again=simulationRandom('vehicle1'),other=simulationRandom('vehicle2');
 const a=Array.from({length:20},first);assert.deepEqual(a,Array.from({length:20},again));assert.notDeepEqual(a,Array.from({length:20},other));
 assert(new Set(a).size>1);
});
