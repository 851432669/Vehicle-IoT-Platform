export const keys=["vehicleModel","controller","firmware","protocolVersion"] as const;
export type Fit=Partial<Record<typeof keys[number],string>>;
export type NodeInfo={parentId?:string;location?:string;part?:number;fit?:Fit;documentId?:string};
export function metadata(raw:unknown,filename=""):Fit{
 const data:Fit={};
 if(raw!=null&&(typeof raw!=="object"||Array.isArray(raw)))throw Error("版本信息格式错误");
 for(const k of keys){
   const x=(raw as Fit|undefined)?.[k];
   if(x!=null&&(typeof x!=="string"||x.length>80))throw Error("车型及版本字段须为 80 字以内的文本");
   if(x?.trim())data[k]=x.trim();
 }
 const model=filename.match(/WSD\d+[A-Z\d]+/i)?.[0];
 const ver=filename.match(/V\d+(?:\.\d+)*(?=版|\.(?:pdf|xlsx|docx)|$)/i)?.[0];
 const ecu=/驱动电机控制器|\bMCU\b/i.test(filename)?"MCU":/整车控制器|\bVCU\b/i.test(filename)?"VCU":/电池管理系统|\bBMS\b/i.test(filename)?"BMS":undefined;
 return {...(model&&{vehicleModel:model}),...(ver&&{protocolVersion:ver}),...(ecu&&{controller:ecu}),...data};
}
export function queryFit(q:string):Fit{
 const model=q.match(/(?:车型[：: ]*([a-z0-9_-]+))|(WSD\d+[a-z0-9]+)/i);
 const controller=q.match(/VCU|MCU|BMS|驱动电机控制器|整车控制器|电池管理系统/i);
 const firmware=q.match(/(?:固件|软件)版本[：: ]*([a-z0-9_.-]+)/i)?.[1];
 const protocolVersion=q.match(/协议(?:版本)?[：: ]*(v?\d[\w.-]*)/i)?.[1];
 return metadata({vehicleModel:model?.[1]||model?.[2],firmware,protocolVersion},controller?.[0]);
}
export function compatibility(fit:Fit={},scope:Fit={}){
 let missing=false;
 for(const key of keys){
   if(!fit[key])continue;
   if(!scope[key])missing=true;
   else if(scope[key]!.trim().toUpperCase()!==fit[key]!.trim().toUpperCase())return "不匹配";
 }
 return missing?"适用性待核对":Object.keys(fit).length?"限定条件匹配":"未限定适用范围";
}
export function describe(f:Fit={}){
 return [f.vehicleModel,f.controller,f.firmware&&"固件 "+f.firmware,f.protocolVersion&&"协议 "+f.protocolVersion].filter(Boolean).join(" · ");
}
export function splitProtocol(text:string,documentId:string,fit:Fit){
 const out:Array<NodeInfo&{content:string}>=[];
 let location="正文",index=0;
 const emit=(s:string)=>{
   if(!s.trim())return;
   const parentId=documentId+"-"+(++index);
   let part=0;
   while(s.length){
     let stop=Math.min(640,s.length);
     if(s.length>stop){
       const edge=Math.max(s.lastIndexOf("\n",stop-1),s.lastIndexOf("。",stop-1));
       if(edge>240)stop=edge+1;
     }
     out.push({parentId,documentId,fit,part:++part,location,content:s.slice(0,stop)});
     s=s.slice(stop);
   }
 };
 let buffer="";
 for(const line of text.split("\n")){
   const heading=/^(?:#{1,6}\s+|第[一二三四五六七八九十百\d]+[章节]|\d+(?:\.\d+)+\s+)/.test(line);
   if(heading||buffer.length>3200){emit(buffer);buffer="";if(heading)location=line.replace(/^#+\s*/,"").slice(0,100)}
   buffer+=line+"\n";
 }
 emit(buffer);
 return out;
}
