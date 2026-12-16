"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { beijingTime } from "./beijing-time";
import { describeSignalMotion, motionGapLimit, type VehicleMetrics } from "./subsystem-analyzer";
import styles from "./SignalExplorer.module.css";

export type WindowData = {
  input:number; filtered:number; raw:boolean;
  points:[number,number,number?,number?][];
  metrics?:VehicleMetrics & {gapLimit:number};
  longestGap?:[number,number];
};
type Point = { ts: number; val: number; left?:number; right?:number };
type Series = { plateNo: string; pts: Point[]; color: string };
const fmt = (v?: number | null) => v == null ? "—" : v.toLocaleString("zh-CN", { maximumFractionDigits: 3 });
const tick = (ts: number) => beijingTime(ts).slice(5);
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export function signalWindow(pts: Point[], limit: number, range?: string) {
  const bounds = range?.trim().match(/^(-?\d+(?:\.\d+)?)\s*(?:~|～|至|—|-)\s*(-?\d+(?:\.\d+)?)$/);
  const valid = bounds && +bounds[1] < +bounds[2];
  const gaps: [Point, Point][] = [];
  const outside: Point[][] = [];
  const segments: Point[][] = [];
  let prevBad = false;
  pts.forEach((p,i) => {
    const gap = p.left!=null || (i > 0 && p.ts - pts[i-1].ts > limit);
    if (p.left!=null && p.right!=null) gaps.push([{ts:p.left,val:0},{ts:p.right,val:0}]);
    else if (gap) gaps.push([pts[i-1],p]);
    if (!i || gap) segments.push([]);
    segments[segments.length-1].push(p);
    const bad = !!valid && (p.val < +bounds[1] || p.val > +bounds[2]);
    if (bad) {
      if (!prevBad || gap) outside.push([]);
      outside[outside.length-1].push(p);
    }
    prevBad = bad;
  });
  return { gaps, segments, outside, valid };
}

export default function SignalExplorer({ series:sample, unit = "", range, metrics, load }: {
  load?:(pixels:number,zoom:[number,number]|undefined,signal:AbortSignal)=>Promise<WindowData[]>;
  series: Series[]; unit?: string; range?: string; metrics?: VehicleMetrics;
}) {
  const [zoom,setZoom] = useState<[number,number]>();
  const [drag,setDrag] = useState<number>();
  const [cursor,setCursor] = useState<number>();
  const host = useRef<HTMLDivElement>(null);
  const [pixels,setPixels] = useState(0);
  const [retry,setRetry] = useState(0);
  const [loaded,setLoaded] = useState<{ key:string; data?:WindowData[]; error?:string }>();
  const key = JSON.stringify([zoom,pixels,retry]);
  const full = loaded?.key===key ? loaded.data : undefined;
  const error = loaded?.key===key ? loaded.error : undefined;
  const loader = useRef(load);
  useEffect(()=>{loader.current=load;},[load]);
  useEffect(()=>{
    if (!host.current || !loader.current) return;
    const node=host.current;
    const measure=()=>setPixels(Math.max(320,Math.round(node.clientWidth/80)*80));
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if (!pixels || !loader.current) return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const data=await loader.current!(pixels,zoom,controller.signal);
        if (data.some(s=>!Array.isArray(s?.points))) throw new Error("信号响应不完整");
        if (!controller.signal.aborted) setLoaded({key,data});
      } catch (cause) {
        if (!controller.signal.aborted) setLoaded({key,error:cause instanceof Error ? cause.message : "读取失败"});
      }
    },140);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[pixels,zoom,key]);
  const series=sample.map((s,i)=>full ? {...s,pts:full[i].points.map(([ts,val,left,right])=>({ts,val,left,right}))} : s);
  const reset=()=>{setZoom(undefined);setCursor(undefined);setDrag(undefined);};
  if(load && !full) return <div ref={host} className={styles.root}>
    <div className={styles.note} role="status">{error ? "全量信号读取失败 · "+error : zoom ? "正在读取选区原始记录…" : "正在计算全量信号指标…"}
      {error && <button type="button" onClick={()=>setRetry(n=>n+1)}>重试</button>}
      {zoom && <button type="button" onClick={reset}>恢复全窗</button>}
    </div>
  </div>;
  if(!series.some(s=>s.pts.length)) return <div ref={host} className={styles.root}>
    <div className={styles.note}>此范围没有有效信号，缺测不补零。{zoom && <button type="button" onClick={reset}>恢复全窗</button>}</div>
  </div>;
  const all = series.flatMap(s => s.pts);
  const fullA = Math.min(...all.map(p=>p.ts)), fullB = Math.max(...all.map(p=>p.ts));
  const [a,b] = zoom ?? [fullA,fullB];
  const short = b-a < 86400000 && tick(a).slice(0,5) === tick(b).slice(0,5);
  const x = (ts:number) => b===a ? 416 : 68+700*(ts-a)/(b-a);
  const time = (e:PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    const px = m ? new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()).x : 68;
    return a + clamp((px-68)/700,0,1)*(b-a);
  };
  const view = series.map((s,i)=>{
    const pts = s.pts.filter(p=>p.ts>=a && p.ts<=b);
    const limit = full?.[i].metrics?.gapLimit ?? motionGapLimit(s.pts);
    return {...s,pts,limit,...signalWindow(pts,full ? Infinity : limit,range)};
  });
  const points = view.flatMap(s=>s.pts);
  const low = points.reduce((l,p)=>p.val<l.val?p:l,points[0]);
  const high = points.reduce((h,p)=>p.val>h.val?p:h,points[0]);
  const single = series.length===1;
  const v = view[0];
  const stat = full ? (single ? full[0].metrics : undefined) : !zoom ? metrics : undefined;
  const motion = stat?.motion ?? describeSignalMotion(v.pts.map(p=>({ts:p.ts,value:p.val})),v.limit);
  const step = motion.largestStep;
  const jump = points.find(p=>p.ts===step?.at);
  const maxGap = full?.[0].longestGap?.map(ts=>({ts})) ?? [...v.gaps].sort(([l,r],[u,w])=>(w.ts-u.ts)-(r.ts-l.ts))[0];
  const span = high?.val-low?.val;
  const y = (val:number) => span ? 212-162*(val-low.val)/span : 131;
  const badCount = view.reduce((n,s)=>n+s.outside.flat().length,0);
  function select(l:number,r:number) {
    const first = Math.min(l,r), last = Math.max(l,r);
    if (Math.floor(last) < Math.ceil(first) || last-first < 1 || (!load && !all.some(p=>p.ts>=first && p.ts<=last))) return;
    setCursor(undefined);
    setZoom([first,last]);
  }
  function focus(t:number) {
    const radius = Math.max(1000,Math.min((b-a)/8,v.limit*3));
    select(Math.max(a,t-radius),Math.min(b,t+radius));
  }
  const marks = single ? [
    {p:high,label:"最高",color:"#087960",line:0},
    ...(span ? [{p:low,label:"最低",color:"#3267ae",line:2}] : []),
    ...(jump ? [{p:jump,label:"突变",color:"#7651bd",line:1}] : [])
  ] : [];
  const first = stat?.first ?? v.pts[0]?.val;
  const last = stat?.last ?? v.pts.at(-1)?.val;
  const skipped = stat?.skipped ?? v.gaps.length;
  const count = stat?.count ?? v.pts.length;
  return <div ref={host} className={styles.root}>
    {single && points.length>0 && <div className={styles.cards}>
      {[
        ["首尾差",fmt(stat?.delta ?? last!-first),fmt(first)+" → "+fmt(last)],
        ["累计波动",fmt(motion.variation),"相邻有效变化的绝对值之和"],
        ["最大变化率",fmt(motion.ratePerMinute),(unit || "信号单位")+"/分钟 · 按间隔折算"],
        ["采样连续性",skipped+" 处长间隔",count+" 个有效点 · 波动计算已跳过长间隔"]
      ].map(([label,value,hint])=><div key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></div>)}
    </div>}
    <div className={styles.bar}>
      <b>{full ? (zoom?"选区":"全窗")+" · 全量计算 · "+(full.every(f=>f.raw)?"原始点":"峰谷抽稀")+" "+points.length+" 点" : zoom?"选区 · 绘图采样":"全窗 · 报告采样"}　{unit}</b>
      {full && zoom && !full.every(f=>f.raw) && <span>选区超过 8,192 个有效点，继续放大可看逐点记录</span>}
      <span>拖选放大 · 双击还原</span>
      <button type="button" disabled={!zoom} onClick={reset}>恢复全窗</button>
    </div>
    <div className={styles.scroller}>
    <svg className="ai-report-mini-plot" viewBox="0 0 800 276" role="img" aria-label="信号随北京时间变化曲线"
      onDoubleClick={reset} onPointerDown={e=>{
        if(e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);setDrag(time(e));setCursor(time(e));
      }} onPointerMove={e=>setCursor(time(e))} onPointerLeave={()=>{if(drag==null)setCursor(undefined)}}
      onPointerCancel={()=>{setDrag(undefined);setCursor(undefined)}}
      onPointerUp={e=>{if(drag!=null && Math.abs(x(time(e))-x(drag))>6)select(drag,time(e));setDrag(undefined)}}>
      {(span?[0,.25,.5,.75,1]:[.5]).map(k=><g key={k}>
        <line x1="68" x2="768" y1={212-162*k} y2={212-162*k} stroke="currentColor" opacity=".12"/>
        <text x="61" y={216-162*k} textAnchor="end">{fmt(low.val+k*span)}</text>
      </g>)}
      {(a===b?[0]:short?[0,.25,.5,.75,1]:[0,.5,1]).map(k=><text key={k} x={x(a+k*(b-a))} y="267" textAnchor={k===0?"start":k===1?"end":"middle"}>{tick(a+k*(b-a)).slice(short?6:0)}</text>)}
      {view.map(s=><g key={s.color}>
        {s.gaps.map(([l,r])=><rect key={l.ts} x={x(l.ts)} y="46" width={x(r.ts)-x(l.ts)} height="170" fill="#f59e0b" opacity={single ? .18 : .055}><title>{s.plateNo} 间隔 {tick(l.ts)} — {tick(r.ts)}</title></rect>)}
        {s.outside.map(group=><rect key={group[0].ts} x={x(group[0].ts)-3} width={6+x(group.at(-1)!.ts)-x(group[0].ts)} y="46" height="170" fill="#dc2626" opacity=".19"/>)}
        {s.segments.map(seg=><polyline key={seg[0].ts} points={seg.map(p=>x(p.ts)+","+y(p.val)).join(" ")} stroke={s.color} strokeWidth="1.7" fill="none"/>)}
        {s.pts.map(p=><circle key={p.ts} cx={x(p.ts)} cy={y(p.val)} r={s.pts.length>150?1.2:2.4} fill={s.color}/>)}
        {s.outside.flat().map(p=><circle key={"bad"+p.ts} cx={x(p.ts)} cy={y(p.val)} r="3" fill="#dc2626"/>)}
      </g>)}
      {marks.map(({p,label,color,line})=><g key={label}>
        <line x1={x(p.ts)} x2={x(p.ts)} y1={y(p.val)} y2={line===2?229:20+line*19} stroke={color} strokeDasharray="3 3"/>
        <circle cx={x(p.ts)} cy={y(p.val)} r="4" fill={color} stroke="white"/>
        <text x={clamp(x(p.ts),116,708)} textAnchor="middle" y={line===2?242:14+line*19} style={{fill:color,fontWeight:600}}>{label} {fmt(line===1?step?.delta:p.val)}</text>
      </g>)}
      {cursor!=null && <line x1={x(cursor)} x2={x(cursor)} y1="43" y2="218" stroke="currentColor" opacity=".6"/>}
      {drag!=null && cursor!=null && <rect x={Math.min(x(drag),x(cursor))} y="43" height="175" width={Math.abs(x(cursor)-x(drag))} fill="#168eac" opacity=".2"/>}
    </svg></div>
    <div className={styles.readout}>
      {cursor==null ? "北京时间 · 移动查看采样值" : view.map(s=>{
        const p=s.pts.reduce((best,q)=>Math.abs(q.ts-cursor)<Math.abs(best.ts-cursor)?q:best,s.pts[0]);
        return <span key={s.color}>{s.plateNo}　{p && Math.abs(p.ts-cursor)<=s.limit/2 ? tick(p.ts)+"  "+fmt(p.val)+" "+unit : tick(cursor)+" 附近无采样"}</span>;
      })}
    </div>
    <div className={styles.bar}>
      <span style={{color:"#bd7116"}}>■ 采样长间隔</span>
      {v.valid && <span style={{color:"#cf4242"}}>■ 超出协议范围 {range}（{badCount} 点）</span>}
      {marks.map(({p,label,color})=><button key={label} type="button" style={{color}} onClick={()=>focus(p.ts)}>{label} · {tick(p.ts)}</button>)}
    </div>
    <div className={styles.note}>
      <b>分析结论　</b>
      {single ? <>
        {v.plateNo} 在当前窗口{motion.trend}，范围 {fmt(low.val)} 至 {fmt(high.val)} {unit}，均值 {fmt(stat?.avg ?? v.pts.reduce((sum,p)=>sum+p.val,0)/v.pts.length)}。
        {step && <>最大相邻变化为 {fmt(step.delta)} {unit}，发生于 {tick(step.at)}。</>}
        {maxGap && <>最长采样间隔从 {tick(maxGap[0].ts)} 到 {tick(maxGap[1].ts)}，间隔内状态未知。</>}
        {stat && stat.count>v.pts.length && <>统计使用抽稀前数据。{full ? "拖选后重新读取所选时段。" : "选区仅使用绘图点。"}</>}
      </> : <>已叠加 {series.length} 辆车，按北京时间对齐。选择单车查看指标和极值。</>}
      {full && single && <>共读取 {full[0].input} 条记录，过滤 {full[0].filtered} 个无效值。</>}
      {badCount>0 && <>有 {badCount} 个绘图点越界，需结合原始记录核对。</>}
      {!v.valid && <>未提供可解析的协议范围，未判定越界。</>}
    </div>
  </div>;
}
