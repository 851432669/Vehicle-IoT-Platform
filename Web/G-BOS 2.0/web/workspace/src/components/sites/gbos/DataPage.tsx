"use client";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { businessArchiveDate } from "./simulation-context";
import { displayTimestamp } from "./beijing-time";
import { MotionButton } from "./MotionButton";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, featureEndpoint, queryPage, exportAll, useBackendMode, type BusinessPage } from "./business-api";
import { ChevronDown, ChevronLeft, ChevronRight, Settings, Maximize, Minimize, Plus, Minus, Upload, Pencil } from "lucide-react";
import { csvDownload, type Column, type DemoRow, type FilterField } from "./data";
import { Waiting } from "./Waiting";
import { GbosSelect, type SelectChoice } from "./GbosSelect";
import { GbosDateRange } from "./GbosDateRange";
import { BusinessCharts } from "./BusinessCharts";
import { exclusiveDatetimeEnd, filterRows, initialFilters, normalizeRangeEndpoint } from "./tableModel";
import { reportCacheKey, reportCacheTtl, reportPages } from "./report-cache";
import { originalReportColumns } from "./original-signal-columns";
import { VehicleSelect } from "./VehicleSelect";
import type { WorkspaceDrilldown } from "./workspace-links";
import { useVehicleOrganizations } from "./vehicle-organizations";

export type PageAction = { label: string; primary?: boolean; danger?: boolean; disabled?: boolean; onClick?: () => void };
const noFixedFilters: Record<string, string> = {};
export type DataPageProps = {
  title: string; filters?: FilterField[]; columns: Column[]; rows: DemoRow[];
  notify: (message: string) => void; actions?: PageAction[]; children?: ReactNode; note?: string;
  emptyText?: string; pageSize?: number; exportName?: string; protectCsvFormulas?: boolean;
  selected?: string[]; onSelectionChange?: (ids: string[]) => void;
  renderCell?: (row: DemoRow, column: Column) => ReactNode;
  collapsedCount?: number;
  onRowsLoaded?: (rows: DemoRow[]) => void;
  cascadeFields?: string[];
  fixedFilters?: Record<string, string>;
  drilldown?: WorkspaceDrilldown;
  localRows?: boolean;
};
export function DataPage({ title, filters = [], columns: featureColumns, rows, notify, actions, children, note, emptyText = "暂无数据", pageSize = 10, exportName, protectCsvFormulas, selected = [], onSelectionChange, renderCell, collapsedCount = 3, onRowsLoaded, cascadeFields, fixedFilters = noFixedFilters, drilldown, localRows = false }: DataPageProps) {
  useLocale();
  const backendMode = useBackendMode();
  const backend = backendMode && !localRows;
  const { directory } = useVehicleOrganizations();
  const hasVehicleSelect = filters.some(field => field.kind === "select" && field.label === "车辆");
  const endpoint = featureEndpoint(title);
  const originalReport = originalReportColumns[title === "报警统计分析" ? "报警统计" : title];
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(pageSize);
  const [more, setMore] = useState(false);
  const [drillVehicle] = useState(() => drilldown?.plateNo || drilldown?.vehicleId || "");
  const [drillVehicleId] = useState(() => drilldown?.vehicleId);
  const [seedFilters] = useState(() => {
    const seed = initialFilters(filters);
    if (hasVehicleSelect && drillVehicle) seed.车辆 = drillVehicle;
    const range = filters.find(field => field.kind === "range");
    if (range && drilldown?.from) seed[range.label + ":from"] = normalizeRangeEndpoint(drilldown.from, "from", range.precision || "date") || seed[range.label + ":from"];
    if (range && drilldown?.to) seed[range.label + ":to"] = normalizeRangeEndpoint(drilldown.to, "to", range.precision || "date") || seed[range.label + ":to"];
    return seed;
  });
  const [values, setValues] = useState(seedFilters);
  const [choices,setChoices]=useState<Record<string,SelectChoice[]>>({});
  const [choiceKey,setChoiceKey]=useState<string>();
  const cascadeKey=JSON.stringify(cascadeFields?.map(field=>[field,values[field]||""]));
  useEffect(()=>{
    if(!backend || !endpoint || !cascadeKey)return;
    const controller=new AbortController();
    const selected=Object.fromEntries((JSON.parse(cascadeKey) as string[][]).map(([field,value])=>[field==="协议版本"?"protocolId":field,value]));
    api<Record<string,SelectChoice[]>>(endpoint+"/options","POST",selected,controller.signal).then(result=>{if(!controller.signal.aborted){setChoices(result);setChoiceKey(cascadeKey);}})
      .catch(failure=>{if(!controller.signal.aborted)notify(failure instanceof Error?failure.message:"查询失败");});
    return()=>controller.abort();
  },[backend,endpoint,cascadeKey,revision,notify]);
  const [applied, setApplied] = useState(seedFilters);
  const scopedFilters = useMemo(() => {
    const result = { ...applied, ...fixedFilters };
    if (backend) {
      for (const field of filters) {
        if (field.kind !== "range" || field.precision !== "datetime") continue;
        const fromVal = normalizeRangeEndpoint(result[field.label + ":from"], "from", "datetime");
        const toVal = normalizeRangeEndpoint(result[field.label + ":to"], "to", "datetime");
        if (fromVal) result[field.label + ":from"] = fromVal;
        if (toVal) result[field.label + ":to"] = exclusiveDatetimeEnd(toVal);
      }
    }
    if (backend && hasVehicleSelect && result.车辆 && !result.vehicleId) {
      const vehicle = directory?.vehicles.find(item => item.name === result.车辆 || item.id === result.车辆);
      const vehicleId = result.车辆 === drillVehicle && drillVehicleId ? drillVehicleId : vehicle?.id;
      if (vehicleId) { result.vehicleId = vehicleId; delete result.车辆; }
    }
    return result;
  }, [applied, fixedFilters, filters, directory, backend, hasVehicleSelect, drillVehicleId, drillVehicle]);
  const [initialQueryKey] = useState(() => JSON.stringify([endpoint,1,pageSize,scopedFilters,0]));
  const [initialSnapshot] = useState<BusinessPage|undefined>(() => {
    if (!endpoint) return undefined;
    const key=reportCacheKey(endpoint,{page:1,pageSize,filters:scopedFilters});
    return key ? reportPages.read(key) ?? reportPages.readStale(key) : undefined;
  });
  const [remote, setRemote] = useState<BusinessPage>(() => initialSnapshot ?? { rows: [], total: 0, page: 1, pageSize });
  const includesImported = backend && remote.summary?.importedHistory === true;
  const columns = useMemo<Column[]>(() => {
    if (!includesImported || !originalReport) return featureColumns;
    const known = new Set(featureColumns.map(column => column.label));
    const extras = originalReport.filter(([key, label]) => key !== label && !known.has(label))
      .map(([key, label]) => ({key, label}));
    return [{key: "归档日期", label: "归档日期"}, ...featureColumns, ...extras];
  }, [includesImported, originalReport, featureColumns]);
  const [loadedKey, setLoadedKey] = useState(() => initialSnapshot ? initialQueryKey : "");
  const [hidden, setHidden] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [full, setFull] = useState(false);
  const card = useRef<HTMLElement>(null);
  const fullButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  function closeFull() { setPicker(false); setFull(false); }
  useEffect(() => {
    if (restoreFocus.current) fullButton.current?.focus();
    if (!full) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setPicker(false);
      setFull(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  },[full]);
  const shown = useMemo(() => columns.filter(column => !hidden.includes(column.key)), [columns, hidden]);
  const queryKey=JSON.stringify([endpoint,page,limit,scopedFilters,revision]);
  const loaded = useRef(onRowsLoaded);
  useEffect(() => { loaded.current = onRowsLoaded; }, [onRowsLoaded]);
  useEffect(() => {
    if (initialSnapshot && loaded.current) loaded.current(initialSnapshot.rows);
  }, [initialSnapshot]);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    window.addEventListener("gbos2:datachange", refresh);
    return () => window.removeEventListener("gbos2:datachange", refresh);
  }, []);
  useEffect(() => {
    if (!backend || !endpoint) return;
    const controller = new AbortController();
    const key = reportCacheKey(endpoint, { page, pageSize: limit, filters: scopedFilters });
    // 仅组件首次挂载读取缓存；页内翻页和筛选始终请求，避免静默沿用旧页状态。
    const cached = queryKey === initialQueryKey && key ? reportPages.read(key) : undefined;
    const stale = queryKey === initialQueryKey && key && !cached ? reportPages.readStale(key) : undefined;
    if (cached) return;
    const generation = reportPages.generation;
    queryPage(endpoint, { page, pageSize: limit, filters: scopedFilters }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (key) reportPages.write(key, result, generation, reportCacheTtl(endpoint));
      setRemote(result); loaded.current?.(result.rows); setError(""); setLoadedKey(queryKey);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (!stale) {
        setRemote({ rows: [], total: 0, page, pageSize: limit }); loaded.current?.([]);
      }
      setError(failure instanceof Error ? failure.message : "查询失败"); setLoadedKey(queryKey);
    });
    return () => controller.abort();
  }, [backend, endpoint, page, limit, scopedFilters, revision, queryKey, initialQueryKey]);
  const source = backend ? loadedKey !== queryKey ? [] : onRowsLoaded ? rows : remote.rows : rows;
  const filtered = backend ? source : filterRows(source, filters, applied, columns);
  const total = backend ? remote.total : filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const activePage = Math.min(page, pageCount);
  const current = backend ? filtered : filtered.slice((activePage - 1) * limit, activePage * limit);
  const visibleFilters = more ? filters : filters.slice(0, collapsedCount);
  const setValue = (name: string, value: string) => setValues(old => {
    const next={...old,[name]:value};const position=cascadeFields?.indexOf(name)??-1;
    if(position>=0)for(const field of cascadeFields!.slice(position+1))next[field]="";
    return next;
  });
  const identity = (row: DemoRow) => String(row._id ?? source.indexOf(row));
  const selectedOnPage = current.length > 0 && current.every(row => selected.includes(identity(row)));
  const hasSubgroups=shown.some(column=>column.subgroup);
  const groups = shown.reduce<{ label: string; count: number }[]>((all, col) => {
    const label = col.group || "";
    if(all.length && all[all.length - 1].label === label) all[all.length - 1].count++;
    else all.push({label, count: 1});
    return all;
  }, []);
  function query() {
    const submitted = { ...values };
    for (const field of filters) {
      if (field.kind !== "range") continue;
      const precision = field.precision || "date";
      const fromKey = field.label + ":from";
      const toKey = field.label + ":to";
      const fromNorm = submitted[fromKey] ? normalizeRangeEndpoint(submitted[fromKey], "from", precision) : "";
      const toNorm = submitted[toKey] ? normalizeRangeEndpoint(submitted[toKey], "to", precision) : "";
      if (submitted[fromKey] && !fromNorm) { notify(precision === "datetime" ? "开始时间格式无效，请使用 YYYY-MM-DD HH:mm:ss" : "开始日期格式无效"); return; }
      if (submitted[toKey] && !toNorm) { notify(precision === "datetime" ? "结束时间格式无效，请使用 YYYY-MM-DD HH:mm:ss" : "结束日期格式无效"); return; }
      if (fromNorm) submitted[fromKey] = fromNorm;
      if (toNorm) submitted[toKey] = toNorm;
      if (fromNorm && toNorm && fromNorm > toNorm) {
        notify(precision === "datetime" ? "结束时间不能早于开始时间" : "结束日期不能早于开始日期");
        return;
      }
    }
    // 每次主动查询都有独立版本，同条件重查也准确显示请求等待状态。
    reportPages.clear();
    setValues(submitted);
    if(cascadeFields?.includes("协议版本")) {submitted.protocolId=submitted.协议版本||"";delete submitted.协议版本;}
    setApplied(submitted); setPage(1); setRevision(value => value + 1); onSelectionChange?.([]);
  }
  function reset() { reportPages.clear(); setValues(initialFilters(filters)); setApplied(initialFilters(filters)); setPage(1); setRevision(value => value + 1); onSelectionChange?.([]); }
  /** 导出使用服务端全部筛选页；失败时不下载一份伪空文件。 */
  async function exportRows() {
    try {
      const result = backend && endpoint ? await exportAll(endpoint, scopedFilters) : filtered;
      const projected = result.map(row => ({ ...row, ...Object.fromEntries(shown.map(column => [column.key, displayTimestamp(row[column.key] ?? row[column.label] ?? "")])) }));
      csvDownload(includesImported ? title + ".csv" : (exportName || title + ".csv"), shown.filter(c => c.label !== "操作"), projected, includesImported || protectCsvFormulas); notify("已导出当前筛选结果");
    } catch (failure) { notify(failure instanceof Error ? failure.message : "导出失败"); }
  }
  const actionIcon = (label: string) => label.includes("新增") ? <Plus size={13}/> : label.includes("删除") ? <Minus size={13}/> : label.includes("导入") ? <Upload size={13}/> : label.includes("修改") || label.includes("编辑") ? <Pencil size={13}/> : null;
  const tableCard = <section ref={card} className={"data-card table-card" + (full ? " table-fullscreen" : "")} aria-label={tr(title)} aria-busy={Boolean(backend && endpoint && loadedKey !== queryKey)}>
      <div className="data-card-head table-toolbar">
        <div className="data-actions">
          {(actions || []).filter(a=>a.label !== "导出").map(action=><button type="button" key={action.label} disabled={action.disabled} className={"action-" + (action.label.includes("新增") ? "add" : action.label.includes("删除") ? "delete" : action.label.includes("导入") ? "import" : action.primary ? "primary" : "default")} onClick={()=>action.onClick ? action.onClick() : notify("此操作需要连接业务接口，当前尚未配置")}>{tr(actionIcon(action.label))}{tr(action.label)}</button>)}
          <MotionButton kind="export" className="action-export" onClick={exportRows}/>
        </div>
        <div className="spacer"/>
        <div className="table-tools"><button ref={fullButton} type="button" title={tr(full ? "恢复表格" : "表格全屏")} aria-label={tr(full ? "恢复表格" : "表格全屏")} className={full ? "table-fullscreen-exit" : undefined} onClick={()=>{
          restoreFocus.current = true;
          if (full) closeFull();
          else { setPicker(false); setFull(true); }
        }}>{full ? <><Minimize size={16}/>{tr("恢复")}</> : <Maximize size={16}/>}</button><button type="button" title={tr("显隐数据项")} aria-label={tr("显隐数据项")} aria-expanded={picker} onClick={()=>setPicker(!picker)}><Settings size={16}/></button>
          {picker && <div className="data-column-picker"><button type="button" onClick={()=>setHidden([])}>{tr("显示全部")}</button><button type="button" onClick={()=>setPicker(false)}>{tr("关闭")}</button>{columns.map(column=><label key={column.key}><input type="checkbox" checked={!hidden.includes(column.key)} disabled={shown.length === 1 && !hidden.includes(column.key)} onChange={event=>setHidden(old=>event.target.checked ? old.filter(key=>key!==column.key) : [...old,column.key])}/>{tr(column.label)}</label>)}</div>}
        </div>
      </div>
      {note && <p className="data-note">{tr(note)}</p>}
      <div className="data-table-scroll"><table>
        <thead className={hasSubgroups?"grouped-header":""}>{shown.some(c=>c.group) && <tr>{onSelectionChange && <th/>}{groups.map((group,i)=><th title={fullText(group.label)} key={i} colSpan={group.count}>{tr(group.label)}</th>)}</tr>}
          {hasSubgroups ? <><tr>{shown.map((column,index)=>{if(column.subgroup){if(index>0 && shown[index-1].subgroup===column.subgroup)return null;let count=1;while(shown[index+count]?.subgroup===column.subgroup)count++;return <th title={fullText(column.subgroup)} key={column.key} colSpan={count}>{tr(column.subgroup)}</th>;}return <th title={fullText(column.label)} key={column.key} rowSpan={2} style={{minWidth:column.width || 120}}>{tr(column.label)}</th>;})}</tr><tr>{shown.filter(column=>column.subgroup).map(column=><th title={fullText(column.label)} key={column.key} style={{minWidth:column.width || 120}}>{tr(column.label)}</th>)}</tr></> : <tr>{onSelectionChange && <th className="selection-cell"><input type="checkbox" aria-label={tr("选择当前页")} checked={selectedOnPage} onChange={e=>onSelectionChange(e.target.checked ? [...new Set([...selected,...current.map(identity)])] : selected.filter(id=>!current.some(r=>identity(r)===id)))}/></th>}{shown.map(column=><th title={fullText(column.label)} key={column.key} className={column.label==="操作" ? "sticky-actions" : ""} style={{minWidth:column.width || (column.label==="序号" ? 80 : 120)}}>{tr(column.label)}</th>)}</tr>}
        </thead>
        <tbody>{current.map((row,i)=><tr key={identity(row)} className={selected.includes(identity(row)) ? "selected-row" : ""}>{onSelectionChange && <td className="selection-cell"><input type="checkbox" aria-label={tr("选择第" + ((activePage-1)*limit+i+1) + "行")} checked={selected.includes(identity(row))} onChange={e=>onSelectionChange(e.target.checked ? [...selected,identity(row)] : selected.filter(id=>id!==identity(row)))}/></td>}{shown.map(column=><td key={column.key} className={column.label==="操作" ? "sticky-actions" : ""} title={tr(String(displayTimestamp(row[column.key] ?? row[column.label] ?? "")))}>{tv(displayTimestamp(renderCell?.(row,column) ?? (column.label==="序号" ? (activePage-1)*limit+i+1 : row[column.key] ?? row[column.label] ?? "—")))}</td>)}</tr>)}</tbody>
      </table>{backend && endpoint && loadedKey !== queryKey ? <Waiting label="正在查询"/> : !current.length && <div className="data-empty">{tr(emptyText)}</div>}</div>
      <div className="data-pager"><span>{tr("共 ")}{tr(total)}{tr(" 条")}{remote.summary?.source==="SIMULATION"&&businessArchiveDate()&&<small className="simulation-date-note">{tr(" · 模拟数据截至 ")}{tr(businessArchiveDate())}</small>}</span><select aria-label={tr("每页条数")} value={limit} onChange={e=>{setLimit(Number(e.target.value));setPage(1);}}>{[...new Set([pageSize,10,20,50,100])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{tr(n)} {tr("条/页")}</option>)}</select>
        <button type="button" aria-label={tr("上一页")} disabled={activePage<=1} onClick={()=>setPage(activePage-1)}><ChevronLeft size={14}/></button>
        {Array.from({length:Math.min(pageCount,7)},(_,i)=> Math.max(1,Math.min(activePage-3,pageCount-6))+i).map(n=><button type="button" key={n} className={activePage===n?"active":""} onClick={()=>setPage(n)}>{tr(n)}</button>)}
        <button type="button" aria-label={tr("下一页")} disabled={activePage>=pageCount} onClick={()=>setPage(activePage+1)}><ChevronRight size={14}/></button><span>{tr("前往")}</span><input key={activePage} aria-label={tr("跳转页码")} type="number" min="1" max={pageCount} defaultValue={activePage} onBlur={e=>setPage(Math.max(1,Math.min(pageCount,Number(e.target.value)||1)))} onKeyDown={e=>{if(e.key==="Enter") e.currentTarget.blur();}}/><span>{tr("页")}</span>
      </div>
    </section>;
  return <main className="data-page">
    {backend && error && <p className="form-error" role="alert">{tr(error)}</p>}
    {!full && !!filters.length && <form className="data-filters" onSubmit={event => { event.preventDefault(); query(); }}>
      {visibleFilters.map(field => <label className={"data-field"+(field.kind==="check"?" data-field-check":"")} key={field.label}>{field.kind!=="check"&&<span>{tr(field.label)}</span>}
        {field.kind === "range" && <GbosDateRange label={field.label} precision={field.precision} from={values[field.label+":from"] || ""} to={values[field.label+":to"] || ""} onChange={(from,to)=>setValues(old=>({...old,[field.label+":from"]:from,[field.label+":to"]:to}))}/>}
        {field.kind === "select" && (field.label === "车辆" ?
          <VehicleSelect label={field.label} value={values[field.label] || ""} valueKind="name"
            allowedChoices={backend ? choices[field.label] : field.options.filter(Boolean)}
            disabled={backend && (cascadeFields?.indexOf(field.label) ?? -1) > 0 && choiceKey !== cascadeKey}
            onChange={value => setValue(field.label, value)} /> :
          <GbosSelect label={field.label} value={values[field.label] || ""} options={choices[field.label] || field.options.filter(Boolean)}
            disabled={backend && (cascadeFields?.indexOf(field.label) ?? -1) > 0 && choiceKey !== cascadeKey}
            onChange={value => setValue(field.label, value)} />)}
        {field.kind === "input" && <input aria-label={tr(field.label)} placeholder={tr(field.placeholder || "请输入")} value={values[field.label] || ""} onChange={e=>setValue(field.label,e.target.value)}/>}
        {field.kind === "check" && <span className="data-check"><input type="checkbox" aria-label={tr(field.label)} checked={values[field.label] === "true"} onChange={e=>setValue(field.label,String(e.target.checked))}/>{tr(field.text)}</span>}
      </label>)}
      <div className="filter-buttons"><MotionButton kind="query" className="primary"/><MotionButton kind="reset" onClick={reset}/>{filters.length > collapsedCount && <button type="button" className="expand-filters" aria-expanded={more} onClick={()=>setMore(!more)}>{tr(more ? "收起" : "展开")}<ChevronDown size={12}/></button>}</div>
    </form>}
    {!full && (backend ? (children || Object.keys(remote.summary || {}).length > 0) && <BusinessCharts summary={remote.summary || {}} /> : children)}
    {tableCard}
  </main>;
}
export { StatCards, BarChart, DonutChart } from "./Charts";

export type { Column, DemoRow, FilterField } from "./data";
