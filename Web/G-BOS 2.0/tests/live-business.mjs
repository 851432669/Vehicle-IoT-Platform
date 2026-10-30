import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// 仅面向专用模拟环境；通过私有Cookie变量连接真实3008代理，不关闭认证。
assert.equal(process.env.GBOS2_TEST_ALLOW_SIMULATION,"1","先确认目标为独立模拟环境");
const base=process.env.GBOS2_TEST_BASE_URL||"http://127.0.0.1:3008/api/gbos";
const cookie=process.env.GBOS2_TEST_COOKIE;
assert.ok(cookie,"请通过环境变量提供专用测试会话Cookie");
const prefix="SIM-"+randomUUID().slice(0,8),date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
let checks=0;
/** 只记录方法、路径和状态，不输出会话、请求体或个人数据。 */
async function request(path,method="GET",body,expected=200){
 const result=await fetch(base+path,{method,headers:{Cookie:cookie,Origin:new URL(base).origin,...(body instanceof FormData?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)});
 const value=await result.json();
 assert.equal(result.status,expected,`${method} ${path}: HTTP ${result.status}, ${value.message||value.msg}`);
 if(expected===200)assert.equal(value.code,200,`${method} ${path}: ${value.message||value.msg}`);
 checks++;return value.data;
}
/** 查询始终带明确分页，避免测试依赖内存默认列表。 */
const query=(path,filters={})=>request(path+"/query","POST",{page:1,pageSize:20,filters});
const change=values=>({expectedVersion:0,values});
const identity=await request("/system/user/getInfo");assert.ok(identity.user);
const terminal=await request("/gbos2/assets/terminals","POST",change({终端号:prefix+"-T",协议类型:"DBC协议",终端类型:"TBOX",终端型号:"SIMULATOR",手机号码:"",终端厂家:"合成测试"}));
const vehicle=await request("/gbos2/assets/vehicles","POST",change({车牌号:prefix,能源类型:"纯电动",自编号:prefix+"-SELF",生产序号:prefix+"-SN",_terminals:JSON.stringify([{终端号:prefix+"-T"}])}));
const vehicleId=vehicle._id;
assert.equal((await request(`/gbos2/assets/vehicles/${vehicleId}`)).车牌号,prefix);
await request(`/gbos2/monitor/vehicles/${vehicleId}/preference`,"PUT",{favorite:true,group:prefix});
const favorite=await query("/gbos2/monitor",{favorite:"true",keyword:prefix});assert.equal(favorite.rows[0].customGroup,prefix);
const habit=await request("/gbos2/monitor/habit");await request("/gbos2/monitor/habit","PUT",{...habit,positionRefresh:15});assert.equal((await request("/gbos2/monitor/habit")).positionRefresh,15);
await request("/gbos2/rules/alarm/alarm","POST",change({报警项:prefix+"报警",报警等级:"三级"}));
const event=await request("/gbos2/events","POST",{eventKey:prefix+"-E",vehicleId,startedAt:new Date(Date.now()-60000).toISOString(),type:prefix+"报警",level:0,speed:90,source:"SIMULATION",description:"标准化模拟事件"});
const alarms=await query("/gbos2/events",{vehicleId});assert.equal(alarms.rows[0].报警等级,3);
await request(`/gbos2/alarms/${event}/handling`,"POST",{expectedVersion:0,target:"PROCESSING",reason:"合成测试确认"});
await request(`/gbos2/alarms/${event}/handling`,"POST",{expectedVersion:0,target:"IGNORED",reason:"旧版本必须冲突"},409);
const samples=Array.from({length:8},(_,i)=>({eventKey:prefix+"-P"+i,vehicleId,recordedAt:new Date(Date.now()-(8-i)*60000).toISOString(),longitude:114.05+i*.001,latitude:22.5+i*.001,speed:i<6?40:0,soc:90-i,mileage:100+i,consumedKwh:10+i/10,chargedKwh:0,accOn:true,acOn:true,valid:true,drift:false,source:"SIMULATION",signals:{gear:"D",vehicleControlUnit:{"车速(km/h)":i<6?40:0}}}));
assert.equal(await request("/gbos2/telemetry/ingest","POST",samples),8);
assert.equal(await request("/gbos2/telemetry/ingest","POST",samples),0);
const playback=await request("/gbos2/telemetry/playback","POST",{page:1,pageSize:20,filters:{vehicleId}});assert.ok(playback);
for(const kind of ["maintain","inspection","insurance"]){const fields=kind==="maintain"?{维保日期:date,维保类型:"日常保养","里程(km)":100,配件费:120}:kind==="inspection"?{年检日期:date,到期日期:date}: {保险类型:"交强险",生效日期:date,到期日期:date,保单号:prefix,保险公司:"合成测试",保单详情:JSON.stringify([{name:"交强险",amount:10000,fee:120}])};await request("/gbos2/maintenance/"+kind,"POST",change({vehicleId,...fields}));}
const version=await request("/gbos2/protocols/version","POST",change({协议名称:prefix,协议版本:"V1",协议类型:"DBC"}));
await request("/gbos2/protocols/resolution","POST",change({协议名称:prefix,协议版本:"V1",子系统:"整车控制器","CAN ID":"0x123",Signal:"speed",起始位:0,位长:8,分辨率:1,偏移量:0}));
const commandInput={requestKey:prefix+"-CMD",vehicleIds:[vehicleId],type:"READ_VERSION",payload:{}};
const command=await request("/gbos2/commands","POST",commandInput);assert.equal((await request("/gbos2/commands","POST",commandInput))[0]._id,command[0]._id);
await request(`/gbos2/commands/${command[0]._id}/cancel?expectedVersion=0`,"POST",{});
const form=new FormData();form.append("kind","CAN");form.append("vehicleId",vehicleId);form.append("file",new Blob(["SIMULATION 0x123 28\n"],{type:"text/plain"}),prefix+".log");
const media=await request("/gbos2/media","POST",form);
const content=await fetch(base+`/gbos2/media/${media._id}/content`,{headers:{Cookie:cookie,Range:"bytes=0-2"}});assert.equal(content.status,206);assert.equal((await content.arrayBuffer()).byteLength,3);checks++;
const archive=await fetch(base+`/gbos2/media/archive?ids=${media._id}`,{headers:{Cookie:cookie}});assert.equal(archive.status,200);assert.equal(archive.headers.get("content-type"),"application/zip");const zip=new Uint8Array(await archive.arrayBuffer());assert.equal(zip[0],80);assert.equal(zip[1],75);checks++;
const paths=["/gbos2/assets/vehicles","/gbos2/assets/terminals","/gbos2/assets/employees","/gbos2/maintenance/maintain","/gbos2/maintenance/inspection","/gbos2/maintenance/insurance","/gbos2/rules/vehicle/vehicle","/gbos2/rules/reminder/reminder","/gbos2/rules/reminders","/gbos2/rules/alarm/alarm","/gbos2/rules/alarm/fault","/gbos2/rules/platform/报警规则","/gbos2/rules/platform/超速","/gbos2/rules/platform/疲劳驾驶","/gbos2/fences","/gbos2/protocols/version","/gbos2/protocols/resolution","/gbos2/protocols/collection","/gbos2/commands","/gbos2/commands/version-log","/gbos2/media/PHOTO","/gbos2/media/VIDEO","/gbos2/media/CAN",...['energy','energy-analysis','air-usage','ac-temperature','charge','fault','offline','today','running','alarm-stat','driving'].map(name=>"/gbos2/reports/"+name),...['vehicleControlUnit','DrivingMotor','PowerBattery','Extinguisher','HydrogenFuel','ThermalManagement','RangeExtenders','SingleCharge','EngineSystem','EngineSystemData','TransmissionSystem','Ecas','Aebs','InstrumentSystem','TirePressure','Air'].map(name=>"/gbos2/telemetry/signals/"+name)];
for(const path of paths){const result=await query(path);assert.ok(Array.isArray(result.rows),path);assert.ok(result.total>=0,path);}
await request("/gbos2/reports/screen","POST",{page:1,pageSize:20,filters:{}});
// 两个真实HTTP消费者竞争同一批模拟命令，不连接真实设备或伪报执行成功。
for(let i=0;i<10;i++)await request("/gbos2/commands","POST",{...commandInput,requestKey:prefix+"-CONCURRENT-"+i});
const claims=(await Promise.all([request("/gbos2/commands/claim?limit=5","POST",{}),request("/gbos2/commands/claim?limit=5","POST",{})])).flat();
assert.equal(claims.length,10);assert.equal(new Set(claims.map(row=>row.id)).size,10);
for(const row of claims)await request(`/gbos2/commands/${row.id}/receipt`,"POST",{leaseToken:row.leaseToken,expectedVersion:row.version,state:"FAILED",detail:"模拟消费竞争验收；未向真实设备发送"});

console.log(JSON.stringify({checks,queryEntrances:paths.length,source:"SIMULATION",result:"PASS"}));
