import {NextResponse,type NextRequest} from "next/server";
import {accessLevel} from "@/lib/access-policy";
import {requestIdentity} from "@/server/auth/access";
import {getLlmConfig} from "@/server/ai/llm-config";
import {evaluationHistory} from "@/server/ai/session-store";
import {regression,live,modelChecks} from "@/server/ai/evaluation";
import {diagnosticReader} from "@/server/ai/diagnostic-reader";

export const runtime="nodejs";
const running=new Set<string>();
export async function GET(request:NextRequest){
 const identity=await requestIdentity(request).catch(()=>null);
 if(!identity)return new NextResponse(null,{status:401});
 if(accessLevel(identity)!=="admin")return new NextResponse(null,{status:403});
 return NextResponse.json(evaluationHistory(identity),{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(request:NextRequest){
 const origin=request.headers.get("origin");
 if(origin&&origin!==request.nextUrl.protocol+"//"+request.headers.get("host"))return new NextResponse(null,{status:403});
 const token=request.cookies.get("gbos2-session")?.value;
 if(!token)return new NextResponse(null,{status:401});
 const identity=await requestIdentity(request).catch(()=>null);
 if(!identity)return new NextResponse(null,{status:401});
 if(accessLevel(identity)!=="admin")return new NextResponse(null,{status:403});
 const body=await request.json().catch(()=>null);
 if(!body||!["regression","live","model"].includes(body.mode))return new NextResponse(null,{status:400});
 const {vehicle,date}=body;
 if(body.mode==="live"&&(typeof vehicle!=="string"||!vehicle.trim()||vehicle.length>80||typeof date!=="string"||!/^20\d\d-\d\d-\d\d$/.test(date)||
   !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))return new NextResponse(null,{status:400});
 const key=JSON.stringify([identity.user.tenantId,identity.user.userId]);
 if(running.has(key))return new NextResponse(null,{status:409});
 running.add(key);
 try{
   const start=Date.now();
   const llm=body.mode==="model"?getLlmConfig({tenantId:String(identity.user.tenantId),userId:String(identity.user.userId),isAdmin:true}):null;
   if(body.mode==="model"&&!llm)return new NextResponse(null,{status:412});
   let tokens:number|undefined;
   const reader=diagnosticReader({token,identity},llm,request.signal,n=>{tokens=(tokens??0)+n});
   const rows=body.mode==="live"?await live(reader,vehicle.trim(),date):body.mode==="model"?await modelChecks(reader.plan!):await regression();
   const summary={mode:body.mode,ms:Date.now()-start,at:new Date().toISOString(),version:"0.12.0",model:llm?.fastModel||llm?.model||"本地规则",
     passed:rows.filter(r=>r.passed).length,total:rows.length,tokens};
   const history=evaluationHistory(identity,summary);
   return NextResponse.json({rows,...summary,history},
     {headers:{"Cache-Control":"private, no-store"}});
 }catch{return new NextResponse(null,{status:422})}
 finally{running.delete(key)}
}
