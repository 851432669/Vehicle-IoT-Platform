import {simulationRandom,simulationValue} from "./can-simulation-values.ts";

export type CanRule=Record<string,unknown>;
export type SimulatedFrame={eventKey:string;vehicleId:string;protocolId:string;recordedAt:string;canId:string;extended:boolean;dataHex:string;source:"SIMULATION";channel:string};
const unlabelledStates = new Set(["车辆状态", "档位模式", "运行模式"]);

/** 每秒采样场景仅用于验证接入闭环，不能当作实际总线10ms周期的重放。 */
export function simulationFrames(rules:CanRule[],collection:CanRule[],vehicleId:string,protocolId:string,run:string,tick:number,at=new Date(),values:ReadonlyMap<string,number>=new Map()):SimulatedFrame[] {
  return collection.map((item,index)=>{
    if(Number(item["上报间隔(ms)"])!==1000)throw new Error("此模拟入口只支持1000ms采样规则");
    const canId=String(item["CAN ID"]),channel=String(item["通道号"]||"");
    const selected=rules.filter(rule=>BigInt(String(rule["CAN ID"]))===BigInt(canId)&&String(rule["通道号"]||"")===channel);
    if(!selected.length)throw new Error("CAN通道缺少对应解析规则");
    const bytes=new Uint8Array(Number(selected[0]["帧字节数"]||8));
    for(const rule of selected){
      if(String(rule.字节序||"INTEL")!=="INTEL" || String(rule.解析类型||"UNSIGNED")!=="UNSIGNED")throw new Error("此模拟入口只支持Intel无符号规则");
      const start=Number(rule.起始位),length=Number(rule.位长),factor=Number(rule.分辨率);
      if(!Number.isInteger(start)||!Number.isInteger(length)||start<0||length<1||start+length>bytes.length*8||!factor)throw new Error("模拟位域或缩放规则无效");
      const name=String(rule.报文名称);
      const seed=JSON.stringify([run,vehicleId,protocolId,canId,channel,rule.Signal,start,values.size&&unlabelledStates.has(name)?0:tick]);
      const raw=BigInt(simulationValue(rule,simulationRandom(seed),values.get(name)).raw),one=BigInt(1);
      for(let bit=0;bit<length;bit++){const position=start+bit,mask=1<<(position%8);bytes[Math.floor(position/8)]=(bytes[Math.floor(position/8)]&~mask)|(((raw>>BigInt(bit))&one)===one?mask:0);}
    }
    return {eventKey:`${run}:${tick}:${index}`,vehicleId,protocolId,recordedAt:at.toISOString(),canId,extended:true,dataHex:Array.from(bytes,value=>value.toString(16).padStart(2,"0")).join(""),source:"SIMULATION",channel};
  });
}
