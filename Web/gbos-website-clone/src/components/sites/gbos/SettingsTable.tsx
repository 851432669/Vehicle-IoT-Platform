"use client";
import { useState } from "react";
import { DataPage, type DataPageProps } from "./DataPage";
import { GbosDialog, DialogField } from "./GbosDialog";
import { type DemoRow } from "./data";
import { type RecordField } from "./RecordPage";

export function SettingsTable({storageKey,fields,...props}:DataPageProps & {storageKey:string;fields:RecordField[]}) {
  const [rows,setRows]=useState<DemoRow[]>(()=>{try{return JSON.parse(localStorage.getItem("gbos:settings:"+storageKey)||"null") || props.rows;}catch{return props.rows;}});
  const [selected,setSelected]=useState<string[]>([]),[draft,setDraft]=useState<DemoRow|null>(null);
  const [dirty,setDirty]=useState(false);
  return <><DataPage {...props} rows={rows} selected={selected} onSelectionChange={setSelected} actions={[
    {label:"批量编辑",disabled:!selected.length,onClick:()=>setDraft(Object.fromEntries(fields.map(f=>[f.label,""])))},
    {label:"保存",primary:true,disabled:!dirty,onClick:()=>{try{localStorage.setItem("gbos:settings:"+storageKey,JSON.stringify(rows));setDirty(false);props.notify("设置已保存到本地");}catch{props.notify("本地存储不足，未能保存设置");}}},
  ]} renderCell={(row,col)=>fields.some(f=>f.label===col.label)?<button className="editable-setting" onClick={()=>{setSelected([String(row._id)]);setDraft(Object.fromEntries(fields.map(f=>[f.label,row[f.label]??""])));}}>{row[col.key] || "未设置"}</button>:undefined}/>
    {draft && <GbosDialog title={props.title+"设置"} onClose={()=>setDraft(null)} onSave={()=>{const patch=Object.fromEntries(Object.entries(draft).filter(([,v])=>v!==""));setRows(rows.map(row=>selected.includes(String(row._id))?{...row,...patch}:row));setDirty(true);setDraft(null);}}>
      <p>修改选中的 {selected.length} 辆车，留空字段保持原值。</p>{fields.map(f=><DialogField key={f.label} label={f.label}>{f.options?<select value={draft[f.label]} onChange={e=>setDraft({...draft,[f.label]:e.target.value})}><option value="">不修改</option>{f.options.map(option=><option key={option}>{option}</option>)}</select>:<input type={f.type || "text"} min={f.type==="number"?0:undefined} value={draft[f.label]} onChange={e=>setDraft({...draft,[f.label]:e.target.value})}/>}</DialogField>)}
    </GbosDialog>}
  </>;
}
