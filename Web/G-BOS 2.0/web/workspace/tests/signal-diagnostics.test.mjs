import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diagnose,summarizeAround} from '../src/components/sites/gbos/signal-diagnostics.ts';

const make=(rule,pressed=[])=>({diagnostics:{findings:rule?[{rule,from:0,to:80000,evidence:rule}]:[],totals:rule?{[rule]:1}:{},pressed,truncatedRuns:0}});
test('same frame boundaries merge without losing DC/DC evidence',()=>{
 const {findings}=diagnose({'a|speed':make('frameGap'),'a|state':make('runningGap'),'b|x':make('frameGap'),'b|value':make('signalGap')});
 assert.equal(findings.length,2);
 assert.equal(findings[0].title,'跨子系统同窗断档');
 assert.match(findings[0].evidence,/runningGap/);
});
test('only three or more exact common seconds qualify',()=>{
 const {findings}=diagnose({'vehicleControlUnit|加速踏板开度(%)':make('',[[0,3000],[6000,11000]]),'vehicleControlUnit|制动踏板开度(%)':make('',[[2000,4000],[8000,10000]])});
 assert.deepEqual(findings.map(f=>[f.from,f.to]),[[8000,10000]]);
});
test('around an alarm never fills absent samples or uses decimated values',()=>{
 const lines=summarizeAround(40000,{a:{raw:true,points:[[0,9],[40000,0]]},b:{raw:false,points:[[40000,1]]}});
 assert.match(lines[0],/无有效值 → 均值 0/);
 assert.match(lines[1],/未取得原始点/);
});

test('merge missing signals only in the same subsystem and window',()=>{
 const {findings}=diagnose({'a|1':make('signalGap'),'a|2':make('signalGap'),'b|3':make('signalGap')});
 assert.equal(findings.length,2);
 assert.deepEqual(findings.map(x=>x.signals.length),[2,1]);
});
