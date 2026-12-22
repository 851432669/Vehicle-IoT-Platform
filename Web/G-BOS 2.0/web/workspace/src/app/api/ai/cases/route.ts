import {type NextRequest,NextResponse} from "next/server";
import {accessLevel} from "@/lib/access-policy";
import {requestIdentity} from "@/server/auth/access";
import {caseSearch} from "@/server/ai/case-library";
export async function POST(request:NextRequest){
 const token=request.cookies.get("gbos2-session")?.value;
 const identity=await requestIdentity(request).catch(()=>null);
 if(!token||!identity)return new NextResponse(null,{status:401});
 if(accessLevel(identity)!=="admin"||request.headers.get("origin")!==request.nextUrl.protocol+"//"+request.headers.get("host"))return new NextResponse(null,{status:403});
 try{
  const {vehicle,date,key,review}=await request.json();
  if(review&&!key)throw Error("event");
  return NextResponse.json(await caseSearch({token,identity},vehicle,date,key,review),{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){
  const conflict=(error as NodeJS.ErrnoException)?.code==="EEXIST";
  return NextResponse.json({error:conflict?"该案例已有确认记录，请重新查询。":"请核对车辆全名、日期、权限和服务状态。"}, {status:conflict?409:400});
 }
}