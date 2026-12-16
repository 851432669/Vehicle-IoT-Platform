"use client";
import {useEffect,useRef,useState} from "react";
import {ReportEvidenceView} from "./ReportEvidenceView";
import {evidenceMarkdown,type ReportEvidence} from "./report-evidence";
import {buildEvidencePdf} from "./report-pdf";
import s from "./SignalReportDialog.module.css";

export function SignalReportDialog({report,close}:{report:ReportEvidence;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[]);
  async function save(pdf:boolean){
    setBusy(true);setError("");
    try{
      const blob=pdf?await buildEvidencePdf(report):new Blob([evidenceMarkdown(report)],{type:"text/markdown;charset=utf-8"});
      const a=document.createElement("a");
      a.download=(report.scope.split(" · ")[0]+"_"+report.title+"_"+report.scope.split(" · ")[1]).replace(/[\\/:*?"<>|]/g,"-")+(pdf?".pdf":".md");
      a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch{setError("导出失败，请缩小时间范围后重试。")}finally{setBusy(false)}
  }
  return <dialog className={s.sheet} ref={ref} onCancel={close} aria-label={report.title}>
    <header><strong>专项报告预览</strong><span role="status">{busy?"正在导出…":error}</span>
      <button disabled={busy} onClick={()=>save(false)}>导出 MD</button>
      <button disabled={busy} onClick={()=>save(true)}>下载 PDF</button>
      <button onClick={close}>关闭</button></header>
    <ReportEvidenceView evidence={report}/>
  </dialog>;
}
