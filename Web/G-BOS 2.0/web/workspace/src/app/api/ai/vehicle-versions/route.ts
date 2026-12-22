import {NextResponse,type NextRequest} from "next/server";
import {canManageAiKnowledge} from "@/lib/ai-action-policy";
import {requestIdentity} from "@/server/auth/access";
import {callGbosBackend,hasPermission} from "@/server/ai/tools";
import {binding,controllers,updateBinding} from "@/server/ai/vehicle-versions";
async function respond(request:NextRequest){
 const identity=await requestIdentity(request).catch(()=>null);
 const token=request.cookies.get("gbos2-session")?.value;
 if(!identity||!token)return new NextResponse(null,{status:401});
 if(!canManageAiKnowledge(identity)||!hasPermission(identity,"gbos2:asset:read"))return new NextResponse(null,{status:403});
 const write=request.method==="POST";
 const origin=request.headers.get("origin");
 if(write&&origin!==request.nextUrl.protocol+"//"+request.headers.get("host"))return new NextResponse(null,{status:403});
 const body=write?await request.json().catch(()=>null):null;
 const tenant=String(identity.user.tenantId);
 const cars=[];
 try{
   for(let page=1;page<=50;page++){
     const data=await callGbosBackend<{total:number;rows:Record<string,string>[]}>({identity,token},"POST","/gbos2/assets/vehicles/query",{page,pageSize:200,filters:{}});
     for(const row of data.rows){
       const id=String(row.vehicleId||row._id||row.id||"");
       if(id)cars.push({id,name:row.车牌号||row.车辆||id,model:row.车型||""});
     }
     if(page*200>=data.total||!data.rows.length)break;
   }
 }catch{return new NextResponse(null,{status:502})}
 if(write){
   const car=cars.find(v=>v.id===body?.id);
   if(!car)return new NextResponse(null,{status:403});
   if(car.model&&car.model!=="—"&&body.fit?.vehicleModel&&body.fit.vehicleModel!==car.model)return NextResponse.json({message:"车型与车辆档案冲突"},{status:409});
   try{return NextResponse.json({item:updateBinding(tenant,car.id,String(identity.user.userId),body)})}
   catch(e){return NextResponse.json({message:e instanceof Error&&e.message.startsWith("请")?e.message:"保存失败，请刷新后重试"},{status:400})}
 }
 return NextResponse.json({controllers,cars:cars.map(c=>({...c,items:controllers.map(k=>binding(tenant,c.id,k)).filter(Boolean)}))},{headers:{"Cache-Control":"private,no-store"}});
}
export const GET=respond;
export const POST=respond;
