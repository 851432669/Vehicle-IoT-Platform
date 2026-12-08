"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useAccess } from "./AccessContext";
import { useEffect, useState } from "react";
import { DataPage } from "./DataPage";
import { GbosDialog, DialogField } from "./GbosDialog";
import { businessDate } from "./simulation-context";
import { api } from "./business-api";
import { vehicles, type DemoRow } from "./data";
import { readWorkspaceDrilldown } from "./workspace-links";

const labels: Record<string,string> = { UNPROCESSED: "未处理", PROCESSING: "处理中", HANDLED: "已处理", IGNORED: "已忽略", FALSE_POSITIVE: "误报" };

/** 报警表格与处置状态机接通，五种状态保持服务端语义。 */
export function BackendAlarm({ notify, onOpenRepair }: { notify: (message: string) => void; onOpenRepair?: (alarmId: string) => void }) {
  useLocale();
  const writable = useAccess() === "admin";
  const [editing, setEditing] = useState<DemoRow | null>(null);
  const [target, setTarget] = useState("PROCESSING");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  /** 报警页面按当前用户保存的间隔刷新，卸载后释放定时器。 */
  useEffect(()=>{let active=true;let timer:ReturnType<typeof setInterval>|undefined;const configure=()=>api<{alarmRefresh:number}>("/gbos2/monitor/habit").then(habit=>{if(!active)return;if(timer)clearInterval(timer);timer=setInterval(()=>window.dispatchEvent(new Event("gbos2:datachange")),habit.alarmRefresh*1000);}).catch(failure=>notify(String(failure)));void configure();window.addEventListener("gbos2:habitschange",configure);return()=>{active=false;if(timer)clearInterval(timer);window.removeEventListener("gbos2:habitschange",configure);};},[notify]);
  /** 一次处置提交准确版本，冲突后保留操作理由供用户重新核对。 */
  async function handle() {
    if (!editing || saving) return;
    setSaving(true); setError("");
    try { await api("/gbos2/alarms/" + editing._id + "/handling", "POST", { expectedVersion: Number(editing._version), target, reason }); setEditing(null); window.dispatchEvent(new Event("gbos2:datachange")); notify("处置已保存"); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "处置失败"); }
    finally { setSaving(false); }
  }
  const columns = ["车辆","组织名称","报警类型","报警等级","车速(km/h)","报警描述","报警来源","风险级别","报警开始时间","持续时长","报警结束时间","经度","纬度","发生地点","处理状态","处理方式","处理内容","处理人","处理时间","操作"].map(label => ({ key: label, label }));
  return <><DataPage title={"报警管理"} columns={columns} rows={[]} notify={notify} drilldown={readWorkspaceDrilldown()} filters={[
    { kind: "range", label: "日期",from:businessDate(),to:businessDate() }, { kind: "select", label: "车辆", options: vehicles.map(vehicle => vehicle.name) }, { kind: "select", label: "处理状态", options: Object.values(labels) }, { kind: "input", label: "报警类型" }, {kind:"select",label:"处理方式",options:["人工处理","自动处理"]}, { kind: "select", label: "报警等级", options: ["一级","二级","三级"] },
  ]} renderCell={(row, column) => {
      if (column.label === "处理状态") return labels[String(row.处理状态)] || row.处理状态;
      if (column.label !== "操作") return undefined;
      return <div className="repair-actions">
        {writable && ["UNPROCESSED","PROCESSING"].includes(String(row.处理状态)) &&
          <button className="text-link" onClick={() => { setEditing(row); setTarget(row.处理状态 === "PROCESSING" ? "HANDLED" : "PROCESSING"); setReason(""); setError(""); }}>{tr("处置")}</button>}
        {onOpenRepair && row.原始故障码 && typeof row._id === "string" &&
          <button className="text-link" onClick={() => onOpenRepair(row._id as string)}>查看证据与派单</button>}
      </div>;
    }} />
    {editing && <GbosDialog title={"报警处置"} onClose={() => setEditing(null)} onSave={saving ? undefined : handle}>
      {error && <p className="form-error" role="alert">{tr(error)}</p>}
      <DialogField label="处理状态">{editing.处理状态 === "PROCESSING" ? <input aria-label={tr("处理状态")} value={tr("已处理")} readOnly /> : <select value={target} onChange={event => setTarget(event.target.value)}>{["PROCESSING","IGNORED","FALSE_POSITIVE"].map(value => <option key={value} value={value}>{tr(labels[value])}</option>)}</select>}</DialogField>
      <p className="data-note">{tr(editing.处理状态 === "PROCESSING" ? "当前报警正在处理中，本次操作将完成处置并标记为已处理。" : "未处理报警可开始处理、忽略或标记为误报；开始处理后可完成处置。")}</p>
      <DialogField label="处理原因"><textarea value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} /></DialogField>
    </GbosDialog>}
  </>;
}
