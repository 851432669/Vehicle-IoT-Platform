import {createHash} from "node:crypto";
import {beijingTime} from "../../components/sites/gbos/beijing-time.ts";

export type Review={cause:string;repair:string;proof:string;by:string;time:string};
export type Case={key:string;at:string;code:string;level:string;description:string;source:string;event:string;review?:Review};
export function eventCase(tenant:string,vehicle:string,row:Record<string,unknown>):Case|null{
 const at=beijingTime(String(row.开始时间||row.报警开始时间||""));
 const event=String(row._id??"");
 const code=String(row.原始故障码||row.故障码||"").trim().toUpperCase();
 if(!event||!code||at==="—"||/^(未知|无|—|-|NULL)$/.test(code)||row.vehicleId!=null&&String(row.vehicleId)!==vehicle)return null;
 const key=createHash("sha256").update(JSON.stringify([tenant,vehicle,event,at,code])).digest("hex");
 return {key,at,code,event,level:String(row.故障等级??row.报警等级??""),description:String(row.故障描述||row.报警描述||"").slice(0,400),source:String(row.报警来源||row.故障类型||"")};
}
function tokens(s:string){
 const v=s.toLowerCase().replace(/[^a-z0-9一-龥]/g,"");
 return new Set(Array.from(v.slice(1),(_,i)=>v.slice(i,i+2)));
}
export function similar(ref:Case,rows:Case[]){
 const a=tokens(ref.description);
 return rows.flatMap(c=>{
   if(c.at>=ref.at||c.key===ref.key||c.event===ref.event)return [];
   const b=tokens(c.description);
   const overlap=[...a].filter(t=>b.has(t)).length;
   const ratio=overlap/(a.size+b.size-overlap||1);
   const same=c.code===ref.code;
   if(!same&&(overlap<4||ratio<0.55))return [];
   const reasons=[same?"同故障码":"异码，描述相似"];
   const source=c.source&&c.source===ref.source;
   const level=c.level&&c.level===ref.level;
   if(source)reasons.push("同来源");
   if(level)reasons.push("同等级");
   return [{...c,reasons,score:(same?60:0)+Math.round(25*ratio)+(source?10:0)+(level?5:0)}];
 }).sort((x,y)=>y.score-x.score||Number(!!y.review)-Number(!!x.review)||y.at.localeCompare(x.at)).slice(0,5);
}
export function reviewFields(input:Record<string,unknown>){
 const field=(k:string)=>{
  const v=input[k];
  if(typeof v!=="string"||!v.trim()||v.length>500)throw Error("invalid");
  return v.trim();
 };
 return {cause:field("cause"),repair:field("repair"),proof:field("proof")};
}