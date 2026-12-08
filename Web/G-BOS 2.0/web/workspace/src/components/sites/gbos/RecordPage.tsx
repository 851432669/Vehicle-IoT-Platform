"use client";
import { beijingTime } from "./beijing-time";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { useAccess } from "./AccessContext";
import { useState, type ReactNode } from "react";
import { Eye, Pencil, Trash2, Plus, Upload, ChevronDown, ChevronRight } from "lucide-react";
import { DataPage, type DataPageProps } from "./DataPage";
import { GbosDialog } from "./GbosDialog";
import { csvDownload, type DemoRow } from "./data";
import { GbosSelect } from "./GbosSelect";
import { VehicleSelect } from "./VehicleSelect";
import { parseCsv } from "./tableModel";
import { api, featureEndpoint, saveRecord, openRecord, useBackendMode } from "./business-api";

export type RecordField = { label: string; required?: boolean; type?: "date" | "number" | "text" | "email" | "textarea" | "password" | "radio" | "money" | "image"; options?: string[]; section?: string };
export function recordFields(labels: string[]): RecordField[] { return labels.map(label=>({label,type: /日期/.test(label) ? "date" : /费用|费合计|里程|排序|间隔|时长|位长|起始位|偏移量|分辨率/.test(label) ? "number" : "text"})); }

export function RecordPage({ fields, storageKey, noun, initialRows, extraEditor, extraRowAction, allowImport = true, twoColumns = false, forceReadOnly = false, ...props }: Omit<DataPageProps,"rows"|"selected"|"onSelectionChange"|"renderCell"> & {
  fields: RecordField[]; storageKey: string; noun: string; initialRows: DemoRow[]; allowImport?: boolean; twoColumns?: boolean; forceReadOnly?: boolean;
  extraEditor?: (draft: DemoRow, change: (patch: DemoRow)=>void)=>ReactNode;
  extraRowAction?: (row: DemoRow) => ReactNode;
}) {
  useLocale();
  const backend = useBackendMode();
  const level = useAccess();
  const readOnly = forceReadOnly || (backend && level !== "admin");
  const endpoint = featureEndpoint(props.title);
  const [saving, setSaving] = useState(false);
  const [opening,setOpening]=useState(false);
  const [optionMap,setOptionMap]=useState<Record<string,string[]>>({});
  const key = "gbos:records:v2:" + storageKey;
  const [rows, setRows] = useState<DemoRow[]>(()=> {
    if(typeof window !== "undefined") try { const saved = JSON.parse(localStorage.getItem(key) || "null"); if(Array.isArray(saved)) return saved; } catch { /* Fall back to the versioned seed. */ }
    return initialRows.map((row,i)=>({...row,_id:row._id || "seed-" + i}));
  });
  const [treeOpen, setTreeOpen] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<DemoRow | null>(null);
  const [mode, setMode] = useState<"add"|"edit"|"view">("add");
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [importRows, setImportRows] = useState<DemoRow[]>([]);
  const [importError, setImportError] = useState("");
  const [formError, setFormError] = useState("");
  function commit(next: DemoRow[]) {
    setRows(next);
    try { localStorage.setItem(key,JSON.stringify(next)); props.notify("已保存到本地"); }
    catch { props.notify("浏览器存储空间不足，修改仅保留在当前页面"); }
  }
  /** 打开表单时加载服务器完整快照，不从分页列表猜测隐藏字段。 */
  async function open(row?: DemoRow, view = false) {
    if(opening)return;
    setOpening(true);setFormError("");
    try {
      setMode(view ? "view" : row ? "edit" : "add");
      const initial=Object.fromEntries(fields.map(field=>[field.label,field.type==="radio"?field.options?.[0]||"":""]));
      if(backend&&endpoint){const prepared=await openRecord(endpoint,row);setOptionMap(prepared.options);setEditing({...initial,...prepared.draft});}
      else setEditing(row?{...row}:initial);
    }catch(failure){props.notify(failure instanceof Error?failure.message:"详情加载失败");}
    finally{setOpening(false);}
  }
  /** 表单提交仅在服务器成功后关闭，失败保留草稿和版本供用户处理。 */
  async function save() {
    if(!editing || saving) return;
    if (backend) {
      if (!endpoint) { setFormError("当前页面缺少业务接口映射"); return; }
      setSaving(true);
      try {
        await saveRecord(endpoint, editing, mode === "add");
        setEditing(null); setSelected([]); window.dispatchEvent(new Event("gbos2:datachange")); props.notify("保存成功");
      } catch (failure) { setFormError(failure instanceof Error ? failure.message : "保存失败"); }
      finally { setSaving(false); }
      return;
    }
    const identity = ({车辆:"车牌号",终端:"终端号",用户:"用户名称",角色:"权限字符"} as Record<string,string>)[noun];
    if(identity && rows.some(row=>row[identity] === editing[identity] && row._id !== editing._id)) { setFormError(identity + "已存在，请使用其他值"); return; }
    const now = beijingTime(new Date());
    const safeDraft = Object.fromEntries(Object.entries(editing).filter(([label])=>!fields.some(f=>f.label===label && f.type==="password")));
    const next = {...safeDraft, _id:editing._id || crypto.randomUUID(), 创建时间:editing.创建时间 || now, 更新时间:now, 创建人:editing.创建人 || "演示用户", 更新人:"演示用户"};
    commit(mode === "add" ? [next,...rows] : rows.map(row=>row._id===next._id ? next : row)); setEditing(null); setSelected([]);
  }
  async function readImport(file?: File) {
    setImportRows([]); setImportError(""); if(!file) return;
    if(file.size > 5 * 1024 * 1024) {setImportError("文件不能超过 5 MB");return;}
    try {
      const [headers,...lines] = parseCsv(await file.text());
      if(!headers || !lines.length) throw new Error("文件没有数据行");
      const required = fields.filter(f=>f.required).map(f=>f.label);
      if(required.some(label=>!headers.includes(label))) throw new Error("缺少必填列：" + required.filter(label=>!headers.includes(label)).join("、"));
      const imported: DemoRow[] = lines.map((line,i)=> {
        const row: DemoRow = Object.fromEntries(headers.map((label,j)=>[label,line[j] || ""]));
        if(required.some(label=>!String(row[label] || "").trim())) throw new Error("第 " + (i+2) + " 行有必填项为空");
        return {...row,_id:crypto.randomUUID()};
      });
      const identity = ({车辆:"车牌号",终端:"终端号",用户:"用户名称",角色:"权限字符"} as Record<string,string>)[noun]; const existing = new Set(rows.map(r=>r[identity]));
      if(identity) for(const row of imported) {if(existing.has(row[identity])) throw new Error(identity+"重复："+row[identity]);existing.add(row[identity]);}
      setImportRows(imported);
    } catch(error) {setImportError(error instanceof Error ? error.message : "文件解析失败");}
  }
  const maintenance=["维保记录","年检记录","保险记录"].includes(noun);
  const sections = [...new Set(fields.map(field=>field.section || "基本信息"))];
  const dynamicFilters=props.filters?.map(field=>field.kind==="select" && field.label==="车辆" ? {...field,options:[...new Set([...field.options,...rows.map(row=>String(row.车辆 || row.车牌号 || "")).filter(Boolean)])]} : field);
  const actions = [
    {label:"新增",onClick:()=>open()},
    ...(["用户","角色","组织"].includes(noun) ? [{label:"修改",disabled:selected.length!==1,onClick:()=>open(rows.find(r=>r._id===selected[0]))}] : []),
    {label:"删除",disabled:!selected.length || noun==="组织" && selected.includes("org-0"),onClick:()=>setDeleting(selected)},
    ...(noun==="组织" ? [{label:treeOpen?"折叠":"展开",onClick:()=>setTreeOpen(!treeOpen)}] : []),
    ...(allowImport ? [{label:"导入",onClick:()=>{setImporting(true);setImportRows([]);setImportError("");}}] : []),
    ...(props.actions || []).filter(action=>!["新增","修改","删除","导入","批量导入","下载模板文件"].includes(action.label)),
    ...((props.actions || []).some(a=>a.label==="下载模板文件") ? [{label:"下载模板文件",onClick:()=>csvDownload(noun+"导入模板.csv",fields.map(f=>({key:f.label,label:f.label})),[])}] : []),
  ];
  return <><DataPage {...props} onRowsLoaded={backend ? setRows : undefined} filters={dynamicFilters} rows={noun==="组织" && !treeOpen ? rows.filter(r=>!r.上级组织) : rows} actions={readOnly ? [] : actions} selected={selected} onSelectionChange={readOnly ? undefined : setSelected} renderCell={(row,col)=>col.label==="部门名称" ? <div className="org-name-cell" style={{paddingLeft:row.上级组织?24:0}}>{!row.上级组织 && <button type="button" aria-label={tr("展开折叠组织")} onClick={()=>setTreeOpen(!treeOpen)}>{treeOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</button>}{tr(row[col.key])}</div> : col.label==="操作" ? <div className="record-row-actions">{extraRowAction?.(row)}<button hidden={readOnly} title={tr("编辑")} aria-label={tr("编辑"+String(row[fields[0].label]))} onClick={()=>open(row)}><Pencil size={14}/></button><button hidden={readOnly} disabled={noun==="组织" && row._id==="org-0"} title={tr("删除")} aria-label={tr("删除"+String(row[fields[0].label]))} onClick={()=>setDeleting([String(row._id)])}><Trash2 size={14}/></button><button title={tr("详情")} aria-label={tr("详情"+String(row[fields[0].label]))} onClick={()=>open(row,true)}><Eye size={14}/></button></div> : undefined}/>
    {editing && <GbosDialog wide className={noun==="角色"?"role-dialog":maintenance?"maintenance-dialog":""} saveText={["用户","角色"].includes(noun)?"确定":"保存"} cancelText={["用户","角色"].includes(noun)?"取消":"关闭"} title={(mode==="add" ? (maintenance?(noun==="维保记录"?"维保单":noun):["用户","角色"].includes(noun)?"添加":"新增") : mode==="edit" ? "编辑" : "查看")+(mode==="add"&&maintenance?"新增":noun)} onClose={()=>setEditing(null)} onSave={mode==="view" ? undefined : save}>
      {formError && <p className="form-error" role="alert">{tr(formError)}</p>}
      {sections.map(section=><section key={section} className={"record-section"+(twoColumns?" record-two-columns":"")}><h3><span>⋙</span>{tr(section)}</h3><div className="record-grid">{fields.filter(field=>(field.section || "基本信息")===section).map(field=><label className={"record-field"+(field.type==="textarea"?" field-full":"")} key={field.label}><span>{field.required && <b>*</b>}{tr(field.label)}</span>{field.type==="image" ? <RecordImage label={field.label} value={String(editing[field.label] || "")} disabled={mode==="view"} onChange={value=>setEditing({...editing,[field.label]:value})}/> : field.type==="money" ? <span className="money-field"><input aria-label={tr(field.label)} type="number" min={0} step="0.01" required={field.required} readOnly={mode==="view"} value={String(editing[field.label] || "").replace(/[^0-9.-]/g,"")} onChange={e=>setEditing({...editing,[field.label]:e.target.value})}/><GbosSelect label={field.label+"单位"} placeholder={tr("单位")} searchable={false} options={["元","美元"]} value={String(editing[field.label+"单位"]||"")} onChange={value=>setEditing({...editing,[field.label+"单位"]:value})} required={field.required} disabled={mode==="view"}/></span> : field.type==="radio" ? <span className="record-radios">{field.options?.map(option=><label key={option}><input type="radio" name={field.label} value={option} checked={editing[field.label]===option} disabled={mode==="view"} onChange={()=>setEditing({...editing,[field.label]:option})}/>{tr(option)}</label>)}</span> : field.options && field.label === "车辆" ? <VehicleSelect label={field.label} valueKind="name" value={String(editing[field.label] || "")} onChange={value=>setEditing({...editing,[field.label]:value})} allowedChoices={optionMap[field.label]} required={field.required} disabled={mode==="view"}/> : field.options ? <GbosSelect label={field.label} value={String(editing[field.label] || "")} onChange={value=>setEditing({...editing,[field.label]:value})} options={optionMap[field.label] || field.options} required={field.required} disabled={mode==="view"}/> : field.type==="textarea" ? <textarea maxLength={500} aria-label={tr(field.label)} disabled={mode==="view"} value={String(editing[field.label] || "")} onChange={e=>setEditing({...editing,[field.label]:e.target.value})}/> : <input aria-label={tr(field.label)} type={field.type || "text"} min={field.type==="number" ? 0 : undefined} step="any" required={field.required} readOnly={mode==="view"} placeholder={tr("请输入"+field.label)} value={String(editing[field.label] || "")} onChange={e=>setEditing({...editing,[field.label]:e.target.value})}/>}</label>)}</div></section>)}
      {extraEditor && <fieldset disabled={readOnly || mode === "view"} style={{border:0, padding:0, margin:0}}>{tr(extraEditor(editing,patch=>setEditing({...editing,...patch})))}</fieldset>}
    </GbosDialog>}
    {deleting && <GbosDialog title={"删除确认"} saveText="删除" onClose={()=>setDeleting(null)} onSave={async()=>{if(saving)return;setSaving(true);try{if(backend&&endpoint){if(endpoint.startsWith("/system/")){await api(endpoint+"/"+deleting.map(encodeURIComponent).join(","),"DELETE");}else{await api(endpoint+"/batch-delete","POST",deleting.map(id=>{const row=rows.find(value=>String(value._id)===id);if(!row)throw new Error("请刷新后重新选择记录");return {id,expectedVersion:Number(row._version??0)};}));}window.dispatchEvent(new Event("gbos2:datachange"));}else commit(rows.filter(row=>!deleting.includes(String(row._id))));setSelected([]);setDeleting(null);}catch(failure){props.notify(failure instanceof Error?failure.message:"删除失败");}finally{setSaving(false);}}}><p>{tr("确认删除选中的 ")}{tr(deleting.length)}{tr(" 条")}{tr(noun)}{tr("记录？")}</p></GbosDialog>}
    {importing && <GbosDialog title={"导入"+noun} onClose={()=>setImporting(false)} onSave={importRows.length ? async()=>{if(saving)return;setSaving(true);try{if(backend&&endpoint){const {vehicles}=await import("./data");await api(endpoint+"/import","POST",importRows.map(row=>({expectedVersion:0,values:{...row,vehicleId:vehicles.find(vehicle=>vehicle.name===row.车辆)?.id}})));window.dispatchEvent(new Event("gbos2:datachange"));}else commit([...importRows,...rows]);setImporting(false);}catch(failure){setImportError(failure instanceof Error?failure.message:"导入失败");}finally{setSaving(false);}} : undefined} saveText="确认导入"><p>{tr("上传 CSV 文件，预览验证后提交。后端模式将原子保存全部记录。")}</p><button className="text-link" type="button" onClick={()=>csvDownload(noun+"导入模板.csv",fields.map(f=>({key:f.label,label:f.label})),[])}>{tr("下载模板文件")}</button><label className="import-drop"><Upload size={25}/><span>{tr("选择 CSV 文件")}</span><input type="file" accept=".csv,text/csv" aria-label={tr("导入CSV文件")} onChange={e=>void readImport(e.target.files?.[0])}/></label>{importError && <p role="alert" className="form-error">{tr(importError)}</p>}{importRows.length>0 && <><p>{tr("验证通过，共 ")}{tr(importRows.length)}{tr(" 条记录")}</p><div className="import-preview"><table><thead><tr>{fields.slice(0,4).map(f=><th title={fullText(f.label)} key={f.label}>{tr(f.label)}</th>)}</tr></thead><tbody>{importRows.slice(0,5).map((row,i)=><tr key={i}>{fields.slice(0,4).map(f=><td key={f.label}>{tv(row[f.label])}</td>)}</tr>)}</tbody></table></div></>}</GbosDialog>}
  </>;
}

export function VehicleExtras({ draft, change }: {draft: DemoRow;change:(patch:DemoRow)=>void}) {
  useLocale();
  const terminals: DemoRow[] = (()=>{try{return JSON.parse(String(draft._terminals || "[]"));}catch{return [];}})();
  return <><section className="record-section"><h3><span>⋙</span>{tr("终端信息")}</h3><div className="record-terminal-actions"><button type="button" onClick={()=>change({_terminals:JSON.stringify([...terminals,{终端号:"",终端类型:"TBOX",终端厂商:""}])})}><Plus size={13}/>{tr("新增")}</button></div><table className="record-terminal-table"><thead><tr>{["终端号","终端类型","终端厂商","操作"].map(label=><th title={fullText(label)} key={label}>{tr(label)}</th>)}</tr></thead><tbody>{terminals.map((row,i)=><tr key={i}>{["终端号","终端类型","终端厂商"].map(label=><td key={label}><input aria-label={tr(label+"第"+(i+1)+"行")} value={row[label]} onChange={e=>change({_terminals:JSON.stringify(terminals.map((t,j)=>j===i ? {...t,[label]:e.target.value} : t))})}/></td>)}<td><button type="button" className="text-link" onClick={()=>change({_terminals:JSON.stringify(terminals.filter((_,j)=>j!==i))})}>{tr("删除")}</button></td></tr>)}</tbody></table>{!terminals.length && <div className="record-terminal-empty">{tr("暂无数据")}</div>}</section><section className="record-section"><h3><span>⋙</span>{tr("附件信息")}</h3><div className="record-attachments">{["车辆照片","其他照片"].map(label=><label key={label}><span>{tr(label)}</span><span className="image-upload">{draft[label] ? <img src={String(draft[label])} alt={tr(label)}/> : <Plus size={30}/>}<input type="file" accept="image/*" aria-label={tr(label)} onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>1024*1024){e.target.setCustomValidity("图片不得超过1MB");e.target.reportValidity();return;}e.target.setCustomValidity("");const reader=new FileReader();reader.onload=()=>change({[label]:String(reader.result)});reader.readAsDataURL(file);}}/></span></label>)}</div></section></>;
}










function RecordImage({label,value,onChange,disabled}:{label:string;value:string;onChange:(value:string)=>void;disabled:boolean}) {
  useLocale();
  const [error,setError]=useState("");
  return <div className="record-image-field"><label className="image-upload">{value?<img src={value} alt={tr(label)}/>:<Plus size={28}/>}<input type="file" accept="image/*" disabled={disabled} aria-label={tr("上传"+label)} onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")||file.size>1024*1024){setError("请选择1MB以内的图片");return;}setError("");const reader=new FileReader();reader.onload=()=>onChange(String(reader.result));reader.readAsDataURL(file);}}/></label>{value&&!disabled&&<button type="button" onClick={()=>onChange("")}>{tr("移除")}</button>}{error&&<span role="alert">{tr(error)}</span>}</div>;
}
