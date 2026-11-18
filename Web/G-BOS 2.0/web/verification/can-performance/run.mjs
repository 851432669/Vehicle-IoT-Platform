import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {runStage,expectedFacts} from './engine.mjs';

const args=process.argv.slice(2),option=(key,fallback)=>{const index=args.indexOf('--'+key);return index<0?fallback:args[index+1];};
if(args.includes('--help')){
  console.log('Node 24+ | --base http://127.0.0.1:8084 --session-file <private.json> --protocol-id <id> --stages 1,10,50,100 --seconds 10 --concurrency 8 --readers 1 --output <report.json> [--mode website] [--execute]');process.exit(0);
}
const base=new URL(option('base','http://127.0.0.1:8084')).origin,mode=option('mode','backend');
if(!['backend','website'].includes(mode))throw Error('mode must be backend or website');
const privateFile=option('session-file','');const session=privateFile?JSON.parse(fs.readFileSync(privateFile,'utf8')):{};
const token=session.token||process.env.GBOS_PERF_TOKEN,clientId=session.clientId||process.env.GBOS2_CLIENT_ID;
if(!token)throw Error('Provide --session-file or GBOS_PERF_TOKEN; never put a token in command arguments.');
const protocolId=option('protocol-id','');if(!protocolId)throw Error('protocol-id is required');
const stages=option('stages','1').split(',').map(Number),seconds=Number(option('seconds','5')),concurrency=Number(option('concurrency','8')),readers=Number(option('readers','1'));
if(stages.some(value=>!Number.isInteger(value)||value<1||value>100)||!Number.isInteger(seconds)||seconds<1||seconds>300||!Number.isInteger(concurrency)||concurrency<1||concurrency>32||!Number.isInteger(readers)||readers<0||readers>4)throw Error('Use 1–100 vehicles, 1–300 seconds, 1–32 writers and 0–4 readers.');
async function call(endpoint,payload){
 const headers={'content-type':'application/json',...(mode==='website'?{cookie:'gbos2-session='+token}:{Authorization:'Bearer '+token,...(clientId?{clientid:clientId}:{})})};
 let response;
 try{response=await fetch(base+(mode==='website'?'/api/gbos':'')+endpoint,{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});}
 catch(cause){const error=new Error('Request timeout or transport failure; commit status unknown');error.uncertain=true;throw error;}
 let result;try{result=await response.json();}catch{const error=new Error('Non-JSON response');error.status=response.status;throw error;}
 if(!response.ok||result.code!==200){const error=new Error(String(result.msg||result.message||'Request rejected'));error.status=response.status;throw error;}
 return result.data;
}
async function all(endpoint,filters={}){
 const rows=[];for(let page=1;;page++){const data=await call(endpoint,{page,pageSize:200,filters});rows.push(...data.rows);if(!data.rows.length||rows.length>=data.total)return rows;}
}
const [rules,rawCollection,vehicles]=await Promise.all([all('/gbos2/protocols/resolution/query',{protocolId}),all('/gbos2/protocols/collection/query',{protocolId}),all('/gbos2/monitor/query')]);
if(!rules.length||!rawCollection.length)throw Error('No registered rules for this protocol.');
if(vehicles.length<Math.max(...stages))throw Error('Not enough authorized vehicles; no vehicles will be created automatically.');
const collection=rawCollection.map(row=>({...row,protocolId})),frames=stages.reduce((sum,count)=>sum+count*seconds*collection.length,0);
if(frames>Number(option('max-frames','100000')))throw Error('Planned traffic exceeds max-frames; shorten the run.');
const report={startedAt:new Date().toISOString(),target:base,mode,protocolId,seconds,concurrency,readers,stages,plannedFrames:frames,framesPerVehiclePerSecond:collection.length,factsPerBatch:expectedFacts(rules,collection),client:{platform:os.platform(),cpus:os.availableParallelism()},execution:args.includes('--execute'),results:[]};
const output=path.resolve(option('output',path.join('.local/can-performance',Date.now()+'.json')));fs.mkdirSync(path.dirname(output),{recursive:true});
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');save();
console.log(JSON.stringify({target:base,stages,seconds,plannedFrames:frames,execute:report.execution}));
if(report.execution){
 try{
 for(const count of stages){
  const result=await runStage({vehicles:vehicles.slice(0,count),rules,collection,seconds,concurrency,readers,call});report.results.push(result);save();
  console.log(JSON.stringify({vehicles:count,frames:result.acknowledgedFrames,fps:result.observedFramesPerSecond,p95:result.ingestLatencyMs.p95,queryP95:result.queryLatencyMs.p95,stored:result.storedFrameDelta,passed:result.passed}));
  if(!result.passed){console.log('Stopped before increasing load; inspect the saved report.');break;}
 }
 }catch(error){report.error={status:error.status||0,message:error.message};process.exitCode=1;}
 report.completedAt=new Date().toISOString();save();if(report.results.length!==stages.length||report.results.some(result=>!result.passed))process.exitCode=1;
}
console.log('Report: '+output);
