import type {ReportEvidence,ReportFigure,EvidenceSection} from "./report-evidence";
import type {WindowData} from "./SignalExplorer";
import {beijingTime} from "./beijing-time";
import {diagnose,compareAround,type DiagnosticData} from "./signal-diagnostics";

type Series=WindowData & {diagnostics?:DiagnosticData;labels?:string[];changes?:number;error?:string;partialStates?:boolean};
type EventRow={at:number;title:string;end?:number};
export type SignalPlot={kind:"signal";start:number;end:number;track:Series;marker?:number};
const field=(key:string)=>key.split("|").pop()!;
const fmt=(ms:number)=>beijingTime(ms).slice(5);
export function signalReport(vehicle:string,start:number,end:number,tracks:Record<string,Series>,
  alarms:EventRow[],note:string,focus?:number):ReportEvidence {
  const all=Object.entries(tracks),good=all.filter(([,t])=>t.metrics?.count);
  const {findings,omitted,partial}=diagnose(tracks);
  const first=findings[0],alert=alarms.find(e=>e.at===focus)??alarms[0];
  const marker=alert?.at??first?.from??(focus!=null&&focus>=start&&focus<=end?focus:undefined);
  const scope=vehicle+" · "+beijingTime(start)+" 至 "+beijingTime(end)+" · 北京时间";
  const figures:ReportFigure[]=good.map(([k,track],i)=>{
    const m=track.metrics!;
    return {kind:"signal",start,end,marker,track,title:"图 "+(i+1)+"   "+field(k),
      caption:(track.labels?"状态切换 "+(track.changes??"—")+" 次"+(track.partialStates?"（状态不完整）":""):
        "峰值 "+m.max+"（"+fmt(m.maxAt)+"），最低 "+m.min+"（"+fmt(m.minAt)+"），均值 "+m.avg+"，首尾差 "+m.delta)+
        "。有效 "+m.count+" 点"+(track.raw?"。":"，图中保留 "+track.points.length+" 点。")};
  });
  const groups=new Map<string,number>();
  for(const f of findings)groups.set(f.title,(groups.get(f.title)??0)+1);
  const sections:EvidenceSection[]=[{title:"信号概况与事件分布",tables:[
    {title:"表 1   窗口统计",headers:["信号","有效点","最小值","最大值","均值","累计变化量"],widths:[2,1,1,1,1,1.4],
      rows:all.map(([k,t])=>[field(k),t.error?"读取失败":t.metrics?.count??0,...(t.labels||!t.metrics?[null,null,null,null]:
        [t.metrics.min,t.metrics.max,t.metrics.avg,t.metrics.motion?.variation])])},
    {title:"表 2   规则命中分布",headers:["类型","条数","涉及信号"],widths:[2,1,4],
      rows:Array.from(groups,([title,n])=>[title,n,[...new Set(findings.filter(f=>f.title===title).flatMap(f=>f.signals.map(field)))].join("、")])}
  ]},{title:"同时间轴信号对照",note:"橙色区域为缺口，蓝点标示数值峰值。"+(marker!=null?"红线标示 "+fmt(marker)+"。":""),figures}];
  if(marker!=null&&good.some(([,t])=>t.raw)){
    const stats=compareAround(marker,tracks);
    sections.push({title:"关键时刻前后对照",note:fmt(marker)+" 前后各取 30 秒，限本窗口，参照时刻归入后段。",
      tables:[{title:"表 3   原始采样对照",headers:["信号","前段","后段"],widths:[2,3,3],
        rows:stats.map(({title,before,after})=>[title,before,after])}]});
  }
  // Only exact samples are comparable here. Never carry a value across a gap.
  const instants=[...new Set(findings.slice(0,6).flatMap(f=>f.rule==="spike"&&f.to-f.from===2000?
    [f.from,f.from+1000,f.to]:[f.from,f.to]))].sort((a,b)=>a-b);
  const raw=good.filter(([,t])=>t.raw);
  if(raw.length&&instants.length){
    const rows=instants.map(ms=>[fmt(ms),...raw.map(([,t])=>{
      const pt=t.points.find(p=>p[0]===ms);
      return pt?t.labels?.[pt[1]]??pt[1]:null;
    })]);
    sections.push({title:"关键帧逐秒复核",tables:[{title:"原始信号同步读数",
      headers:["北京时间",...raw.map(([k])=>field(k))],widths:[1.7,...raw.map(()=>1)],rows,
      note:"取前六条规则命中的两端，三秒突变另列中间帧。只列已返回原始点的信号，同一时刻未采到值记为 —。"}]});
  }
  sections.push({title:"事件追溯",tables:[
    {title:"规则命中明细",headers:["起止时间","信号","类型","判定依据"],widths:[2,2,1.6,3],
      rows:findings.map(f=>[fmt(f.from)+" 至 "+fmt(f.to),f.signals.map(field).join("、"),f.title,f.evidence])},
    {title:"平台报警",headers:["开始","结束","报警类型"],note:note||"仅统计窗口内开始的报警。",
      rows:alarms.map(e=>[fmt(e.at),e.end?fmt(e.end):"—",e.title])}
  ]});
  return {title:"车辆信号专项分析报告",scope,metrics:[["有效信号",good.length+" / "+all.length],
    ["窗口时长",Number(((end-start)/1000).toFixed(2))+" 秒"],["规则命中",String(findings.length)],["平台报警",note?"待核实":String(alarms.length)]],
    findings:[{title:"重点复核",text:first?(first.rule==="runningGap"?"DC/DC 状态":first.signals.map(field).join("、"))+" · "+first.title+"，"+fmt(first.from)+" 至 "+fmt(first.to)+"。"+first.evidence+
        (first.rule==="runningGap"?"。请对照终端在线记录及其他控制器同期采样，无法据此确认中间运行状态。":first.rule==="spike"?"。建议与车速、制动及相邻帧对照，单次跳变不能确认器件故障。":""):
        "已取得的诊断明细中未发现规则命中。"},
      {title:"报警与覆盖范围",text:(note||(alarms.length?"窗口内首条报警为 "+alarms[0].title+"，开始于 "+fmt(alarms[0].at)+"。":"窗口内未返回平台报警。"))+
        (all.length>good.length?"部分信号无有效值，详见表 1。":"")+(omitted||partial?"诊断明细有截断，统计只含返回项。":"")+
        (good.some(([,t])=>!t.diagnostics)?"部分信号未返回诊断信息。":"")+
        (marker!=null&&!good.some(([,t])=>t.raw)?"请缩小窗口获取前后原始采样。":"")}],
    sections,methods:["来源为信号分析工作台当前车辆与时间窗。统计基于全量有效值，曲线按实际时间绘制，缺值不补零。",
      "累计变化量统计连续采样间绝对差之和。状态信号不计算数值均值。不同信号独立采样，点数不可相加作为帧数。",
      "规则命中沿用工作台诊断结果，同时间段的重复帧缺口合并。规则命中与平台报警分别统计，均需结合原始记录复核。"]};
}
