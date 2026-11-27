import {performance,monitorEventLoopDelay} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
import {simulationFrames} from '../../workspace/src/components/sites/gbos/protocol/can-simulator.ts';

/** 延迟只对实际发出的请求计算；调度落后和未发负载另外报告，避免掩盖饱和。 */
export function distribution(values){
  if(!values.length)return {count:0,p50:null,p95:null,p99:null,max:null};
  const sorted=[...values].sort((a,b)=>a-b);
  const at=p=>Math.round(sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]*100)/100;
  return {count:values.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)};
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const groupKey=row=>`${BigInt(String(row['CAN ID']))}:${String(row['通道号']||'')}`;

/** 一批返回的是子系统事实条数，不是原帧数；跨系统的同一帧可能产生多条事实。 */
export function expectedFacts(rules,collection){
  return collection.reduce((sum,row)=>sum+new Set(rules.filter(rule=>groupKey(rule)===groupKey(row)).map(rule=>rule.子系统)).size,0);
}

/** 独立使用整数掩码验证回读物理值，不复用发送器的逐位编码。 */
export function verifySamples(rows,rules,runId){
  let checkedFrames=0,checkedSignals=0;const failures=[];
  for(const row of rows.filter(row=>String(row._id).startsWith(runId+':')).slice(0,34)){
    const selected=rules.filter(rule=>BigInt(String(rule['CAN ID']))===BigInt(row.can_id)&&String(rule.通道号||'')===row.channel);
    const hex=String(row.data_hex);const bytes=hex.match(/../g)||[];
    const rawFrame=BigInt('0x'+bytes.reverse().join(''));
    for(const rule of selected){
      const raw=(rawFrame>>BigInt(rule.起始位))&((BigInt(1)<<BigInt(rule.位长))-BigInt(1));
      const decoded=row.decoded.find(value=>value.name===String(rule.报文名称));
      if(!decoded){failures.push('missing decoded signal');continue;}
      const value=Number(raw)*Number(rule.分辨率)+Number(rule.偏移量);
      if(String(decoded.raw)!==String(raw)||decoded.value==null||Math.abs(Number(decoded.value)-value)>1e-8*Math.max(1,Math.abs(value)))failures.push('raw or physical value mismatch');
      checkedSignals++;
    }
    checkedFrames++;
  }
  return {checkedFrames,checkedSignals,failures};
}

/** 固定总时长的目标输入，车辆在每秒内均匀错峰；不因响应变慢而悄悄降低目标率。 */
export async function runStage({vehicles,rules,collection,seconds=5,concurrency=8,readers=1,maxLagMs=2000,call,runId=randomUUID()}){
  const rowsPerBatch=expectedFacts(rules,collection);
  const query={page:1,pageSize:200,filters:{protocolId:collection[0].protocolId}};
  const protocolId=collection[0].protocolId;
  const before=await call('/gbos2/telemetry/can-frames/query',query);
  const metrics={runId,vehicles:vehicles.length,seconds,concurrency,readers,targetFramesPerSecond:vehicles.length*collection.length,
    plannedRequests:vehicles.length*seconds,plannedFrames:vehicles.length*seconds*collection.length,
    attemptedRequests:0,attemptedFrames:0,acknowledgedFrames:0,acknowledgedFacts:0,errors:[],unknownFrames:0,skippedRequests:0,ackMismatches:0};
  const delays=[],latencies=[],confirmationLatencies=[],readLatencies=[],readErrors=[];let next=0,stop=false,consecutiveErrors=0,firstBatch;
  const perVehicle=new Map();
  const lag=monitorEventLoopDelay({resolution:20});lag.enable();const cpu=process.cpuUsage(),started=performance.now(),wallStarted=Date.now();
  async function worker(){
    while(!stop){
      const job=next++;if(job>=metrics.plannedRequests)return;
      const index=job%vehicles.length,tick=Math.floor(job/vehicles.length),vehicle=vehicles[index];
      const previous=perVehicle.get(vehicle.id)||Promise.resolve();let release;
      const gate=new Promise(resolve=>{release=resolve;});perVehicle.set(vehicle.id,gate);
      try{
        await previous;
        const due=started+(tick+index/vehicles.length)*1000;await sleep(due-performance.now());
        const delay=Math.max(0,performance.now()-due);delays.push(delay);
        if(delay>maxLagMs){metrics.skippedRequests++;continue;}
        const frames=simulationFrames(rules,collection,vehicle.id,protocolId,runId+':'+index,tick,new Date(wallStarted+(tick+index/vehicles.length)*1000));
        metrics.attemptedRequests++;metrics.attemptedFrames+=frames.length;
        const at=performance.now();
        try{
          const accepted=await call('/gbos2/telemetry/can-frames',frames);
          latencies.push(performance.now()-at);
          confirmationLatencies.push(performance.now()-due);
          if(accepted!==rowsPerBatch)metrics.ackMismatches++;
          metrics.acknowledgedFrames+=frames.length;metrics.acknowledgedFacts+=accepted;firstBatch??=frames;consecutiveErrors=0;
        }catch(error){
          latencies.push(performance.now()-at);
          if(error.uncertain)metrics.unknownFrames+=frames.length;
          metrics.errors.push({kind:error.uncertain?'timeout-or-transport':'response',status:error.status||0,message:error.message});
          if(++consecutiveErrors>=3)stop=true;
        }
      }finally{release();}
    }
  }
  async function reader(){
    let tick=0;
    while(performance.now()-started<seconds*1000&&!stop){
      await sleep(started+tick++*1000-performance.now());const at=performance.now();
      try{await call('/gbos2/monitor/query',{page:1,pageSize:200,filters:{}});readLatencies.push(performance.now()-at);}
      catch(error){readErrors.push({status:error.status||0,message:error.message});}
    }
  }
  await Promise.all([...Array.from({length:Math.min(concurrency,metrics.plannedRequests)},worker),...Array.from({length:readers},reader)]);
  const deadline=started+seconds*1000;
  while(!stop&&performance.now()<deadline)await sleep(deadline-performance.now());
  metrics.elapsedMs=Math.round(performance.now()-started);lag.disable();const used=process.cpuUsage(cpu);
  metrics.client={cpuPercentOfOneCore:Math.round((used.user+used.system)/1000/metrics.elapsedMs*10000)/100,rssBytes:process.memoryUsage().rss,eventLoopP99Ms:Math.round(lag.percentile(99)/1e4)/100};
  metrics.unattemptedRequests=metrics.plannedRequests-metrics.attemptedRequests;
  metrics.ingestLatencyMs=distribution(latencies);metrics.confirmationLatencyMs=distribution(confirmationLatencies);metrics.queryLatencyMs=distribution(readLatencies);metrics.schedulingDelayMs=distribution(delays);metrics.queryErrors=readErrors;
  metrics.observedFramesPerSecond=Math.round(metrics.acknowledgedFrames/(metrics.elapsedMs/1000)*100)/100;
  try {
  const after=await call('/gbos2/telemetry/can-frames/query',query);
  metrics.storedFrameDelta=after.total-before.total;
  metrics.storageCheck=metrics.unknownFrames?'inconclusive-after-transport-error':metrics.storedFrameDelta===metrics.acknowledgedFrames?'matched':'mismatch-or-other-writer';
  const sample=await call('/gbos2/telemetry/can-frames/query',{page:1,pageSize:200,filters:{vehicleId:vehicles[0].id,protocolId}});
  metrics.decoding=verifySamples(sample.rows,rules,runId);
  const monitor=await call('/gbos2/monitor/query',{page:1,pageSize:200,filters:{}});
  metrics.onlineVehicles=monitor.rows.filter(row=>vehicles.some(vehicle=>vehicle.id===row.id)&&!['未知','离线'].includes(row.status)).length;
  if(firstBatch){
    const id=firstBatch[0].vehicleId,received=monitor.rows.find(row=>row.id===id)?.lastReceivedAt;
    const duplicate=await call('/gbos2/telemetry/can-frames',firstBatch);
    const checked=await call('/gbos2/monitor/query',{page:1,pageSize:200,filters:{}});
    metrics.duplicate={acceptedFacts:duplicate,receiveTimeUnchanged:received===checked.rows.find(row=>row.id===id)?.lastReceivedAt};
  }
  }catch(error){metrics.validationError={status:error.status||0,message:error.message};}
  metrics.correctnessPassed=!metrics.validationError&&metrics.errors.length===0&&metrics.ackMismatches===0&&readErrors.length===0&&metrics.storageCheck==='matched'&&metrics.decoding?.checkedFrames>0&&metrics.decoding.failures.length===0&&metrics.onlineVehicles===vehicles.length&&metrics.duplicate?.acceptedFacts===0&&metrics.duplicate?.receiveTimeUnchanged;
  metrics.loadReached=metrics.attemptedRequests===metrics.plannedRequests&&metrics.observedFramesPerSecond>=metrics.targetFramesPerSecond*.95&&metrics.schedulingDelayMs.p95<=100;
  metrics.passed=metrics.correctnessPassed&&metrics.loadReached;
  return metrics;
}
