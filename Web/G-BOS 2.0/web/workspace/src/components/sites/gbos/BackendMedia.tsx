"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useAccess } from "./AccessContext";
import { useRef, useState } from "react";
import { DataPage } from "./DataPage";
import { GbosDialog, DialogField } from "./GbosDialog";
import { api } from "./business-api";
import { vehicles, type DemoRow } from "./data";

/** 照片、录像与CAN页面接入真实文件表，上传进度以已完成请求为准。 */
export function BackendMedia({ kind, notify }: { kind: "PHOTO" | "VIDEO" | "CAN"; notify: (message: string) => void }) {
  useLocale();
  const writable = useAccess() === "admin";
  const [selected, setSelected] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [vehicle, setVehicle] = useState(vehicles[0]?.id || "");
  const [preview, setPreview] = useState<DemoRow | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const files = useRef<HTMLInputElement>(null);
  const title = kind === "PHOTO" ? "照片查询" : kind === "VIDEO" ? "录像文件" : "CAN报文上传";
  const columns = (kind === "PHOTO" ? ["序号","车辆","拍照时间","文件名","文件大小（字节）","操作"] : ["序号","车牌号","终端号","文件类型","文件名","文件大小（字节）","上传状态","上传进度","操作"]).map(label => ({ key: label, label }));

  /** 文件逐个确认持久化；某个上传失败会明确保留已完成数量，不伪装整批成功。 */
  async function upload() {
    const chosen = files.current?.files;
    if (!chosen?.length || pending) return;
    setPending(true); setError("");
    let completed = 0;
    try {
      for (const file of Array.from(chosen)) {
        const form = new FormData(); form.append("file", file); form.append("vehicleId", vehicle); form.append("kind", kind);
        await api("/gbos2/media", "POST", form); completed++; setProgress(`${completed}/${chosen.length}`);
      }
      setUploading(false); notify(`已上传 ${completed} 个文件`);
    } catch (failure) { setError(`已完成 ${completed} 个。` + (failure instanceof Error ? failure.message : "上传失败")); }
    finally { setPending(false); window.dispatchEvent(new Event("gbos2:datachange")); }
  }

  /** 批量下载由后端流式ZIP返回，同源Cookie自动携带身份。 */
  function download() {
    if (!selected.length) { notify("请先选择文件"); return; }
    window.location.assign("/api/gbos/gbos2/media/archive?ids=" + selected.map(encodeURIComponent).join(","));
  }

  return <><DataPage title={title} columns={columns} rows={[]} selected={selected} onSelectionChange={setSelected} notify={notify} filters={[
    { kind: "select", label: "车辆", options: vehicles.map(value => value.name) }, { kind: "range", label: "时间" },
  ]} actions={[
    { label: "手动刷新", onClick: () => window.dispatchEvent(new Event("gbos2:datachange")) },
    ...(writable ? [{ label: "批量上传", primary: true, onClick: () => { setError(""); setProgress(""); setUploading(true); } }] : []),
    { label: "批量下载", disabled: !selected.length, onClick: download },
  ]} renderCell={(row, column) => column.label === "操作" ? <div className="record-row-actions">{kind !== "CAN" && <button className="text-link" onClick={() => setPreview(row)}>{tr(kind === "VIDEO" ? "播放" : "预览")}</button>}<a className="text-link" href={"/api/gbos" + row.contentUrl + "?download=true"}>{tr("下载")}</a></div> : undefined} />
    {uploading && <GbosDialog title={"上传文件"} onClose={() => { if (!pending) setUploading(false); }} onSave={pending ? undefined : upload}>
      <DialogField label="车辆"><select value={vehicle} onChange={event => setVehicle(event.target.value)} required><option value="">{tr("请选择")}</option>{vehicles.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}</select></DialogField>
      <DialogField label="文件"><input ref={files} type="file" multiple required accept={kind === "PHOTO" ? "image/png,image/jpeg,image/webp" : kind === "VIDEO" ? "video/mp4,video/webm" : ".bin,.can,.dbc,.log"} /></DialogField>
      {progress && <p role="status">{tr(progress)}</p>}{error && <p className="form-error" role="alert">{tr(error)}</p>}
    </GbosDialog>}
    {preview && <GbosDialog title={kind === "VIDEO" ? "录像播放" : "照片预览"} onClose={() => setPreview(null)}>{kind === "VIDEO" ? <video controls autoPlay src={"/api/gbos" + preview.contentUrl} style={{ width: "100%" }} /> : <img alt={tr(String(preview.文件名))} src={"/api/gbos" + preview.contentUrl} style={{ maxWidth: "100%" }} />}</GbosDialog>}
  </>;
}
