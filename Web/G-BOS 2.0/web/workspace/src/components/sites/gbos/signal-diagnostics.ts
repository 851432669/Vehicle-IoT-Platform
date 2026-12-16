type Span = [number,number];
type Evidence = {rule:string;from:number;to:number;evidence:string};
export type DiagnosticData = {
  findings:Evidence[];
  totals:Record<string,number>;
  pressed:Span[];
  truncatedRuns:number;
};
export type Finding=Evidence & {signals:string[];title:string};
const names:Record<string,string>={
  runningGap:"运行状态两端断档",frameGap:"归档帧间隔",signalGap:"信号缺测",
  zero:"短时归零",spike:"瞬时突变",flat:"疑似冻结",range:"范围或编码异常"
};
const field=(key:string)=>key.split("|")[1];
export function diagnose(tracks:Record<string,{diagnostics?:DiagnosticData}>){
  const findings:Finding[]=[];
  let omitted=0;
  const missing=new Map<string,Finding>();
  const frames=new Map<string,Finding>();
  const vcu="vehicleControlUnit|";
  const gas=vcu+"加速踏板开度(%)",brake=vcu+"制动踏板开度(%)";
  for(const [key,track] of Object.entries(tracks)){
    const d=track.diagnostics;
    if(!d)continue;
    omitted+=Object.values(d.totals).reduce((n,t)=>n+t,0)-d.findings.length;
    for(const item of d.findings){
      const f={...item,signals:[key],title:names[item.rule]??item.rule};
      if(item.rule==="frameGap"||item.rule==="runningGap"){
        const id=item.from+"-"+item.to;
        const prior=frames.get(id);
        if(prior){
          prior.signals.push(key);
          if(item.rule==="runningGap")Object.assign(prior,item,{title:f.title});
        }else frames.set(id,f);
      }else if(item.rule==="signalGap"){
        const id=key.split("|")[0]+"-"+item.from+"-"+item.to;
        const prior=missing.get(id);
        if(prior)prior.signals.push(key);
        else missing.set(id,f);
      }else findings.push(f);
    }
  }
  for(const f of missing.values()){
    if(f.signals.length>1){
      f.title="多信号同窗缺测";
      f.evidence=f.signals.length+" 路信号在相同时间段缺少有效值，期间仍有归档记录";
    }
    findings.push(f);
  }
  for(const f of frames.values()){
    const systems=new Set(f.signals.map(k=>k.split("|")[0]));
    if(systems.size>1)f.title="跨子系统同窗断档";
    f.evidence+="。"+systems.size+" 个子系统，"+f.signals.length+" 路信号共用此间隔，无法据此确认中断原因";
    findings.push(f);
  }
  const l=tracks[gas]?.diagnostics?.pressed??[],r=tracks[brake]?.diagnostics?.pressed??[];
  for(let i=0,j=0;i<l.length&&j<r.length;){
    const from=Math.max(l[i][0],r[j][0]),to=Math.min(l[i][1],r[j][1]);
    if(to-from>=2000)findings.push({from,to,rule:"pedals",title:"双踏板重叠",signals:[gas,brake],
      evidence:"加速与制动踏板开度连续 "+((to-from)/1000+1)+" 个同秒样本均 ≥20%，请核对工况及标定"});
    if(l[i][1]<=r[j][1])i++;else j++;
  }
  findings.sort((a,b)=>Number(b.rule==="runningGap")-Number(a.rule==="runningGap")||(b.to-b.from)-(a.to-a.from)||a.from-b.from);
  return {findings,omitted,partial:[gas,brake].some(k=>tracks[k]?.diagnostics?.truncatedRuns),
    pedals:!!tracks[gas]?.diagnostics&&!!tracks[brake]?.diagnostics};
}

export function compareAround(at:number,tracks:Record<string,{
  raw:boolean;points:[number,number,...unknown[]][];labels?:string[];error?:string;
}>){
  return Object.entries(tracks).map(([k,t])=>{
    const title=field(k);
    if(t.error||!t.raw)return {title,before:"未取得原始点",after:"—"};
    const before=t.points.filter(p=>p[0]<at&&p[0]>=at-30000);
    const after=t.points.filter(p=>p[0]>=at&&p[0]<=at+30000);
    function describe(pts:typeof before){
      if(!pts.length)return "无有效值";
      const vals=pts.map(p=>p[1]);
      if(t.labels)return [...new Set(vals.map(v=>t.labels![v]))].join("、")+"（"+vals.length+" 点）";
      return "均值 "+Number((vals.reduce((x,y)=>x+y,0)/vals.length).toFixed(2))+"，范围 "+Math.min(...vals)+"～"+Math.max(...vals)+"（"+vals.length+" 点）";
    }
    return {title,before:describe(before),after:describe(after)};
  });
}

export function summarizeAround(...args:Parameters<typeof compareAround>){
  return compareAround(...args).map(({title,before,after})=>title+" · "+before+(after==="—"?"":" → "+after));
}
