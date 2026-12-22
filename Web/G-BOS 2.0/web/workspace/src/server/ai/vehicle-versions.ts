import fs from "node:fs";
import path from "node:path";
import {createHash,randomUUID} from "node:crypto";
import {metadata,type Fit} from "./protocol-tree.ts";

export const controllers=["VCU","MCU","BMS","DC/DC","OBC","TBOX"];
export type Binding={fit:Fit;source:string;at:string;by:string;revision:string};
function filename(tenant:string,id:string,controller:string){
 const key=createHash("sha256").update(JSON.stringify([tenant,id,controller])).digest("hex");
 return path.resolve(process.env.GBOS2_AI_DIR||".local/ai-sessions","../ai-versions",key+".json");
}
export function binding(tenant:string,id:string,controller:string):Binding|null{
 const file=filename(tenant,id,controller);
 return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):null;
}
export function updateBinding(tenant:string,id:string,actor:string,body:{fit:Fit;source:string;revision:string;remove?:boolean}){
 const fit=metadata(body.fit);
 if(!fit.controller||!controllers.includes(fit.controller))throw Error("请选择控制器");
 const old=binding(tenant,id,fit.controller);
 if((old?.revision||"")!==body.revision)throw Error("记录已更新，请刷新后重试");
 const file=filename(tenant,id,fit.controller);
 if(body.remove===true){
   if(old)fs.unlinkSync(file);
   return null;
 }
 if(!fit.firmware&&!fit.protocolVersion)throw Error("请填写固件或协议版本");
 if(typeof body.source!=="string"||!body.source.trim()||body.source.length>160)throw Error("请填写核实依据，最多 160 字");
 const item={fit,source:body.source.trim(),by:actor,at:new Date().toISOString(),revision:randomUUID()};
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+item.revision;
 fs.writeFileSync(tmp,JSON.stringify(item),"utf8");
 fs.renameSync(tmp,file);
 return item;
}
