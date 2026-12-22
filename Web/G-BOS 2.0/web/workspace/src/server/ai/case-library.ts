import fs from "node:fs";
import path from "node:path";
import {callGbosBackend,hasPermission,type ToolContext} from "./tools";
import {diagnosticReader} from "./diagnostic-reader";
import {beijingDate} from "../../components/sites/gbos/beijing-time";
import {eventCase,similar,reviewFields,type Case,type Review} from "./case-ranking";

const root=()=>path.resolve(process.env.GBOS2_AI_DIR||".local/ai-sessions","../ai-cases");
export async function caseSearch(ctx:ToolContext,vehicle:string,date:string,key="",save?:Record<string,unknown>){
 const ms=Date.parse(date+"T00:00:00+08:00");
 if(!hasPermission(ctx.identity,"gbos2:alarm:list")||!vehicle.trim()||!Number.isFinite(ms)||beijingDate(new Date(ms))!==date)throw Error("scope");
 const matches=(await diagnosticReader(ctx).cars()).filter(c=>c.aliases.some(v=>v.toLowerCase()===vehicle.trim().toLowerCase()));
 if(matches.length!==1)throw Error("vehicle");
 const car=matches[0],tenant=String(ctx.identity.user.tenantId);
 const from=beijingDate(new Date(ms-30*86400000));
 const records=new Map<string,Case>();
 let partial=false;
 async function load(start:string,to:string){
   let seen=0;
   for(let page=1;page<=5;page++){
     const data=await callGbosBackend<{rows:Record<string,unknown>[];total:number}>(ctx,"POST","/gbos2/events/query",{page,pageSize:100,filters:{vehicleId:car.id,faultOnly:"true",from:start,to}});
     for(const row of data.rows){
       const item=eventCase(tenant,car.id,row);
       if(!item||item.at.slice(0,10)<start||item.at.slice(0,10)>to){partial=true;continue}
       const file=path.join(root(),item.key+".json");
       if(fs.existsSync(file))item.review=JSON.parse(fs.readFileSync(file,"utf8")) as Review;
       records.set(item.key,item);
     }
     seen+=data.rows.length;
     if(seen>=data.total)return;
     if(!data.rows.length)break;
   }
   partial=true;
 }
 await load(date,date);
 const current=[...records.values()].sort((a,b)=>b.at.localeCompare(a.at));
 const ref=key?current.find(c=>c.key===key):current[0];
 if(key&&!ref)throw Error("event");
 if(save&&ref&&key){
   const review={...reviewFields(save),by:String(ctx.identity.user.userId),time:new Date().toISOString()};
   fs.mkdirSync(root(),{recursive:true});
   fs.writeFileSync(path.join(root(),ref.key+".json"),JSON.stringify(review),{flag:"wx",mode:0o600});
   ref.review=review;
 }
 if(ref){try{await load(from,beijingDate(new Date(ms-86400000)))}catch{partial=true}}
 return {name:car.name,id:car.id,from,date,current,ref,partial,similar:ref?similar(ref,[...records.values()]):[]};
}