import {createHash} from "node:crypto";
type Rank={ids:number[];scores:number[];sparse:number};
// Only cache rank positions and scores. Permissions and candidate selection run before every lookup.
export function rankCache(run:(input:string)=>Promise<Rank|null>,now=Date.now){
 const entries=new Map<string,{expires:number;result:Rank}>();
 const pending=new Map<string,Promise<Rank|null>>();
 return (input:string,tenant:string)=>{
   const key=createHash("sha256").update(JSON.stringify(tenant)).update(input).digest("hex");
   const hit=entries.get(key);
   if(hit&&hit.expires>now())return Promise.resolve(hit.result);
   if(pending.has(key))return pending.get(key)!;
   const task=run(input).then(result=>{
     if(result?.ids.length&&result.ids.length===result.scores.length&&result.scores.every(Number.isFinite)){
       entries.delete(key);
       if(entries.size>=128)entries.delete(entries.keys().next().value!);
       entries.set(key,{expires:now()+120000,result});
     }
     return result;
   }).finally(()=>pending.delete(key));
   pending.set(key,task);
   return task;
 };
}
