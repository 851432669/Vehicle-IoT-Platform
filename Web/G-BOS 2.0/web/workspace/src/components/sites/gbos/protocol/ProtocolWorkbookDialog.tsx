"use client";
import {useState} from "react";
import {t as tr, useLocale} from "@/lib/i18n/react";
import {api} from "../business-api";
import {GbosDialog} from "../GbosDialog";
import "./protocol-dialogs.css";

/** 成对导入工作簿，并将缺少实车校准依据的版本明确标为仅模拟。 */
export function ProtocolWorkbookDialog({onClose,notify}:{onClose:()=>void;notify:(message:string)=>void}) {
  useLocale();
  const [name,setName]=useState("WSD5351R1EV-256390001"),[version,setVersion]=useState("V0.1");
  const [resolution,setResolution]=useState<File>(),[collection,setCollection]=useState<File>();
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  const read=(file:File)=>new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(new Error("文件读取失败"));reader.readAsDataURL(file);
  });
  async function save() {
    if(saving)return;
    if(!resolution||!collection||!name.trim()||!version.trim()){setError("请填写协议名称、版本并选择两份工作簿");return;}
    if([resolution,collection].some(file=>!file.name.endsWith(".xlsx")||file.size>5*1024*1024)){setError("请选择5MB以内的xlsx工作簿");return;}
    setSaving(true);setError("");
    try {
      const [rules,collect]=await Promise.all([read(resolution),read(collection)]);
      const result=await api<{resolutionCount:number;collectionCount:number}>("/gbos2/protocols/workbooks/import","POST",{name:name.trim(),version:version.trim(),resolution:rules,collection:collect});
      window.dispatchEvent(new Event("gbos2:datachange"));notify(`协议导入成功：${result.resolutionCount}条解析规则，${result.collectionCount}条采集规则`);onClose();
    } catch(failure){setError(failure instanceof Error?failure.message:"导入失败");}
    finally{setSaving(false);}
  }
  return <GbosDialog title="导入协议工作簿" className="protocol-dialog" onClose={saving?()=>{}:onClose} onSave={saving?undefined:save} saveText={saving?"导入中":"确认导入"}>
    <p>{tr("同时选择解析规则和采集规则。原始数据保留，版本标记为待校准、仅模拟，禁止真实设备接入。")}</p>
    <div className="record-grid">
      <label className="record-field"><span>{tr("协议名称")}</span><input aria-label={tr("协议名称")} value={name} onChange={event=>setName(event.target.value)} disabled={saving}/></label>
      <label className="record-field"><span>{tr("协议版本")}</span><input aria-label={tr("协议版本")} value={version} onChange={event=>setVersion(event.target.value)} disabled={saving}/></label>
      <label className="record-field"><span>{tr("解析规则工作簿")}</span><input type="file" accept=".xlsx" aria-label={tr("解析规则工作簿")} onChange={event=>setResolution(event.target.files?.[0])} disabled={saving}/></label>
      <label className="record-field"><span>{tr("采集规则工作簿")}</span><input type="file" accept=".xlsx" aria-label={tr("采集规则工作簿")} onChange={event=>setCollection(event.target.files?.[0])} disabled={saving}/></label>
    </div>
    <p>{tr("模拟约定：Intel、8字节、字节与位从1开始。此约定尚未证明与真实车辆一致。")}</p>
    {error&&<p className="form-error" role="alert">{tr(error)}</p>}
  </GbosDialog>;
}
