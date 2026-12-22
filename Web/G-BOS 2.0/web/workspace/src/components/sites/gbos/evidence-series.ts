export type Frame={points:[number,number][];labels?:string[];raw:boolean};
export function reading(data:Frame|undefined,ms:number){
 if(!data)return "查询失败";
 if(!data.raw)return "非原始数据";
 const p=data.points.find(x=>x[0]===ms);
 if(!p||!Number.isFinite(p[1]))return "缺测";
 return data.labels?data.labels[p[1]]||"缺测":String(p[1]);
}
export function geometry(data:Frame,start:number,end:number){
 const pts=data.raw?data.points.filter(([t,v])=>Number.isFinite(v)&&t>=start&&t<=end):[];
 const values=pts.map(p=>p[1]);
 const min=Math.min(...values),max=Math.max(...values);
 const coords=pts.map(([t,v])=>({t,x:1000*(t-start)/(end-start),y:max===min?26:45-38*(v-min)/(max-min)}));
 const gaps:{x:number;width:number}[]=[];
 const path=coords.map(({t,x,y},i)=>{
   const prev=coords[i-1];
   if(!prev)return "M"+x+" "+y;
   if(t-prev.t>1000){gaps.push({x:prev.x,width:x-prev.x});return "M"+x+" "+y}
   return data.labels?"H"+x+"V"+y:"L"+x+" "+y;
 }).join(" ");
 return {path,coords,gaps};
}
