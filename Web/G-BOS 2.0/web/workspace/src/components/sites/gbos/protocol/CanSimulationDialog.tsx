"use client";
import { beijingTime } from "../beijing-time";
import {useEffect,useRef,useState} from "react";
import {t as tr,tv,useLocale} from "@/lib/i18n/react";
import {api,exportAll,type BusinessPage} from "../business-api";
import {GbosSelect,type SelectChoice} from "../GbosSelect";
import {GbosDialog} from "../GbosDialog";
import {vehicles} from "../data";
import {simulationFrames} from "./can-simulator";
import "./protocol-dialogs.css";

/** 有界单车上报及回执验证，主动停止或离开弹窗后不继续发送。 */
export function CanSimulationDialog({onClose,notify}:{onClose:()=>void;notify:(value:string)=>void}) {
  useLocale();
  const [versions,setVersions]=useState<SelectChoice[]>([]),[protocol,setProtocol]=useState("");
  const [vehicle,setVehicle]=useState(vehicles[0]?.id||""),[seconds,setSeconds]=useState(5),[running,setRunning]=useState(false);
  const [status,setStatus]=useState(""),[error,setError]=useState(""),[received,setReceived]=useState<Record<string,unknown>[]>([]);
  const abort=useRef<AbortController|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    api<{协议版本:SelectChoice[]}>("/gbos2/protocols/resolution/options","POST",{},controller.signal).then(result=>setVersions(result.协议版本)).catch(failure=>{if(!controller.signal.aborted)setError(String(failure));});
    return()=>{controller.abort();abort.current?.abort();};
  },[]);
  const close=()=>{abort.current?.abort();onClose();};
  async function run(){
    if(running)return;
    if(!vehicle||!protocol||!Number.isInteger(seconds)||seconds<1||seconds>30){setError("请选择车辆、协议版本和1至30秒时长");return;}
    const controller=new AbortController();abort.current=controller;setRunning(true);setError("");setReceived([]);
    try{
      const [rules,collection]=await Promise.all([exportAll("/gbos2/protocols/resolution",{protocolId:protocol}),exportAll("/gbos2/protocols/collection",{protocolId:protocol})]);
      if(!collection.length)throw new Error("该版本没有采集规则");
      let sent=0,accepted=0;const id=crypto.randomUUID();let latestKeys=new Set<string>();
      for(let tick=0;tick<seconds&&!controller.signal.aborted;tick++){
        const frames=simulationFrames(rules,collection,vehicle,protocol,id,tick);
        latestKeys=new Set(frames.map(frame=>frame.eventKey));
        accepted+=await api<number>("/gbos2/telemetry/can-frames","POST",frames,controller.signal);sent+=frames.length;
        setStatus(`${sent} 帧 / ${accepted} 条解析记录`);
        if(tick+1<seconds)await new Promise<void>(resolve=>{const finish=()=>{clearTimeout(timer);controller.signal.removeEventListener("abort",finish);resolve();};const timer=setTimeout(finish,1000);controller.signal.addEventListener("abort",finish,{once:true});});
      }
      if(!controller.signal.aborted){
        const rows:Record<string,unknown>[]=[];
        for(let page=1;rows.length<latestKeys.size;page++){
          const result=await api<BusinessPage>("/gbos2/telemetry/can-frames/query","POST",{page,pageSize:200,filters:{vehicleId:vehicle,protocolId:protocol}},controller.signal);
          rows.push(...result.rows.filter(row=>latestKeys.has(String(row._id))));
          if(page*200>=result.total)break;
        }
        setReceived(rows);
        if(rows.length!==latestKeys.size)throw new Error("接收帧回读不完整");
        window.dispatchEvent(new Event("gbos2:datachange"));notify("模拟上报完成，接收与解析结果已保存");
      }
    }catch(failure){if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:"模拟失败");}
    finally{setRunning(false);}
  }
  return <GbosDialog title="CAN模拟收发" wide className="protocol-dialog can-simulation-dialog" onClose={close} onSave={running?undefined:run} saveText="开始模拟">
    <p>{tr("仅对选中车辆发送SIMULATION帧，每秒一批，最长30秒。不会发送真实车辆控制命令。")}</p>
    <div className="record-grid">
      <label className="record-field"><span>{tr("车辆")}</span><GbosSelect label="模拟车辆" value={vehicle} onChange={setVehicle} options={vehicles.map(v=>({value:v.id,label:v.name}))} disabled={running}/></label>
      <label className="record-field"><span>{tr("协议版本")}</span><GbosSelect label="模拟协议版本" value={protocol} onChange={setProtocol} options={versions} disabled={running}/></label>
      <label className="record-field"><span>{tr("时长(秒)")}</span><input aria-label={tr("时长(秒)")} type="number" min={1} max={30} value={seconds} onChange={event=>setSeconds(Number(event.target.value))} disabled={running}/></label>
    </div>
    <p role="status">{tv(status)}</p>{running&&<button type="button" onClick={()=>abort.current?.abort()}>{tr("停止模拟")}</button>}
    {error&&<p className="form-error" role="alert">{tr(error)}</p>}
    {received.length>0&&<div className="import-preview"><table><thead><tr>{["CAN ID","通道号","接收时间","原始帧","解析结果"].map(label=><th key={label}>{tr(label)}</th>)}</tr></thead><tbody>{received.map(row=><tr key={String(row._id)}><td>0x{Number(row.can_id).toString(16).toUpperCase()}</td><td>{tv(String(row.channel))}</td><td>{tv(beijingTime(String(row.received_at)))}</td><td>{String(row.data_hex)}</td><td>{(row.decoded as {name:string;raw:unknown;value:unknown;unit:string;meaning:string;quality:string}[]).map(value=><div key={value.name}>{tr(value.name)}: {tv(String(value.value??"—"))} {tv(value.unit)} <small>raw={String(value.raw)}</small>{value.meaning&&` · ${tv(value.meaning)}`}{value.quality==="INVALID"?tr(" 无效"):""}</div>)}</td></tr>)}</tbody></table></div>}
  </GbosDialog>;
}
