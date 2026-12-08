"use client";
import { t as tr, useLocale, fullText } from "@/lib/i18n/react";

import { MotionButton } from "./MotionButton";
import { useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Grid2X2, List, Maximize, Settings } from "lucide-react";
import { GbosSelect } from "./GbosSelect";
import { VehicleSelect } from "./VehicleSelect";
import { GbosDateRange } from "./GbosDateRange";
import { DataPage } from "./DataPage";
import { BackendMedia } from "./BackendMedia";
import { useBackendMode } from "./business-api";
import { csvDownload, vehicles, type Column } from "./data";

export function MessageHistoryPage({notify}:{notify:(message:string)=>void}) {
  useLocale();
  const columns:Column[]=["车辆","组织名称","终端号","消息内容","发送方式","发送时间","发送人","状态"].map(label=>({key:label,label}));
  return <DataPage title={"消息查询"} rows={[]} columns={columns} notify={notify} collapsedCount={2} filters={[{kind:"select",label:"车辆",options:vehicles.map(v=>v.name)},{kind:"select",label:"发送方式",options:["平台","APP","终端"]},{kind:"range",label:"日期",key:"发送时间"}]}/>;
}
export function PhotoHistoryPage({notify}:{notify:(message:string)=>void}) {
  useLocale();
  const backend=useBackendMode();
  const [sidebar,setSidebar]=useState(true),[mode,setMode]=useState("清单模式"),[more,setMore]=useState(false),[full,setFull]=useState(false),[picker,setPicker]=useState(false);
  const [vehicle,setVehicle]=useState(""),[start,setStart]=useState("2026-10-28"),[end,setEnd]=useState("2026-10-28"),[type,setType]=useState("");
  const [hidden,setHidden]=useState<string[]>([]);
  const columns:Column[]=["序号","车辆","拍照时间","车速(km/h)","通道","拍照类型","位置"].map(label=>({key:label,label}));
  const shown=columns.filter(c=>!hidden.includes(c.key));
  function reset(){setVehicle("");setStart("2026-10-28");setEnd("2026-10-28");setType("");}
  if(backend)return <BackendMedia kind="PHOTO" notify={notify}/>;
  return <main className={"photo-history"+(sidebar?"":" photo-sidebar-hidden")}>
    {sidebar && <aside className="photo-preview"><p>{tr("暂无数据")}</p></aside>}
    <button className="photo-collapse" aria-label={tr(sidebar?"收起照片预览":"展开照片预览")} onClick={()=>setSidebar(!sidebar)}>{sidebar?<ArrowLeft size={18}/>:<ArrowRight size={18}/>}</button>
    <section className="photo-workspace"><form className="data-filters" onSubmit={e=>{e.preventDefault();notify(start>end?"结束日期不能早于开始日期":"查询完成，暂无照片数据");}}>
      <label className="data-field"><span>{tr("车辆")}</span><VehicleSelect label="车辆" value={vehicle} onChange={setVehicle} valueKind="name"/></label>
      <label className="data-field"><span>{tr("拍照日期")}</span><GbosDateRange label="拍照日期" from={start} to={end} onChange={(from,to)=>{setStart(from);setEnd(to);}}/></label>
      {more && <label className="data-field"><span>{tr("拍照类型")}</span><GbosSelect label="拍照类型" value={type} onChange={setType} options={["主动拍照","报警拍照","定时拍照"]}/></label>}
      <div className="filter-buttons"><MotionButton kind="query" className="primary"/><MotionButton kind="reset" onClick={reset}/><button type="button" className="expand-filters" onClick={()=>setMore(!more)}>{tr(more?"收起":"展开")}<ChevronDown size={12}/></button></div>
    </form><section className={"data-card table-card photo-card"+(full?" table-fullscreen":"")}>
      <div className="table-toolbar data-card-head"><div className="data-actions">{["列表导出","统计导出"].map(text=><MotionButton kind="export" className="action-export" key={text} onClick={()=>csvDownload("照片"+text+".csv",text==="列表导出"?shown:[{key:"车辆",label:"车辆"},{key:"照片数量",label:"照片数量"}],[])}>{tr(text)}</MotionButton>)}</div><div className="spacer"/><div className="table-tools"><button aria-label={tr("照片全屏")} onClick={()=>setFull(!full)}><Maximize size={16}/></button><button aria-label={tr("照片显隐数据项")} onClick={()=>setPicker(!picker)}><Settings size={16}/></button>{picker && <div className="data-column-picker">{columns.map(c=><label key={c.key}><input type="checkbox" checked={!hidden.includes(c.key)} onChange={e=>setHidden(e.target.checked?hidden.filter(k=>k!==c.key):[...hidden,c.key])}/>{tr(c.label)}</label>)}</div>}</div></div>
      {mode==="清单模式" ? <div className="data-table-scroll photo-table"><table><thead><tr>{shown.map(c=><th title={fullText(c.label)} key={c.key}>{tr(c.label)}</th>)}</tr></thead></table><div className="photo-empty">{tr("暂无数据")}</div></div> : <div className="photo-grid-empty">{tr("暂无数据")}</div>}
      <div className="photo-view-tabs" role="tablist">{["清单模式","网格模式"].map((text,i)=><button key={text} role="tab" aria-selected={text===mode} className={mode===text?"active":""} onClick={()=>setMode(text)}>{i?<Grid2X2 size={14}/>:<List size={14}/ >}{tr(text)}</button>)}</div>
    </section></section>
  </main>;
}
