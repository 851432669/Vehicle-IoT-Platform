"use client";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, RotateCw, Search, Settings, Maximize, ListFilter, Plus, Minus, Upload, Pencil } from "lucide-react";
import { csvDownload, type Column, type DemoRow, type FilterField } from "./data";
import { GbosSelect } from "./GbosSelect";
import { GbosDateRange } from "./GbosDateRange";
import { filterRows, initialFilters } from "./tableModel";

export type PageAction = { label: string; primary?: boolean; danger?: boolean; disabled?: boolean; onClick?: () => void };
export type DataPageProps = {
  title: string; filters?: FilterField[]; columns: Column[]; rows: DemoRow[];
  notify: (message: string) => void; actions?: PageAction[]; children?: ReactNode; note?: string;
  emptyText?: string; pageSize?: number; exportName?: string;
  selected?: string[]; onSelectionChange?: (ids: string[]) => void;
  renderCell?: (row: DemoRow, column: Column) => ReactNode;
  collapsedCount?: number;
};
export function DataPage({ title, filters = [], columns, rows, notify, actions, children, note, emptyText = "暂无数据", pageSize = 10, exportName, selected = [], onSelectionChange, renderCell, collapsedCount = 3 }: DataPageProps) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(pageSize);
  const [more, setMore] = useState(false);
  const [values, setValues] = useState(() => initialFilters(filters));
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [compact, setCompact] = useState(false);
  const [full, setFull] = useState(false);
  const card = useRef<HTMLElement>(null);
  const shown = useMemo(() => columns.filter(column => !hidden.includes(column.key)), [columns, hidden]);
  const filtered = filterRows(rows, filters, applied, columns);
  const pageCount = Math.max(1, Math.ceil(filtered.length / limit));
  const activePage = Math.min(page, pageCount);
  const current = filtered.slice((activePage - 1) * limit, activePage * limit);
  const visibleFilters = more ? filters : filters.slice(0, collapsedCount);
  const setValue = (name: string, value: string) => setValues(old => ({ ...old, [name]: value }));
  const identity = (row: DemoRow) => String(row._id ?? rows.indexOf(row));
  const selectedOnPage = current.length > 0 && current.every(row => selected.includes(identity(row)));
  const hasSubgroups=shown.some(column=>column.subgroup);
  const groups = shown.reduce<{ label: string; count: number }[]>((all, col) => {
    const label = col.group || "";
    if(all.length && all[all.length - 1].label === label) all[all.length - 1].count++;
    else all.push({label, count: 1});
    return all;
  }, []);
  function query() {
    if(filters.some(field => field.kind === "range" && values[field.label + ":from"] && values[field.label + ":to"] && values[field.label + ":from"] > values[field.label + ":to"])) { notify("结束日期不能早于开始日期"); return; }
    setApplied({ ...values }); setPage(1); onSelectionChange?.([]);
  }
  function reset() { setValues(initialFilters(filters)); setApplied({}); setPage(1); onSelectionChange?.([]); }
  function exportRows() { csvDownload(exportName || title + ".csv", shown.filter(c => c.label !== "操作"), filtered); notify("已导出当前筛选结果"); }
  const actionIcon = (label: string) => label.includes("新增") ? <Plus size={13}/> : label.includes("删除") ? <Minus size={13}/> : label.includes("导入") ? <Upload size={13}/> : label.includes("修改") || label.includes("编辑") ? <Pencil size={13}/> : null;
  return <main className={"data-page" + (compact ? " compact-rows" : "")}>
    {!!filters.length && <form className="data-filters" onSubmit={event => { event.preventDefault(); query(); }}>
      {visibleFilters.map(field => <label className="data-field" key={field.label}><span>{field.label}</span>
        {field.kind === "range" && <GbosDateRange label={field.label} from={values[field.label+":from"] || ""} to={values[field.label+":to"] || ""} onChange={(from,to)=>setValues(old=>({...old,[field.label+":from"]:from,[field.label+":to"]:to}))}/>}
        {field.kind === "select" && <GbosSelect label={field.label} value={values[field.label] || ""} options={field.options.filter(Boolean)} onChange={value=>setValue(field.label,value)}/>}
        {field.kind === "input" && <input aria-label={field.label} placeholder={field.placeholder || "请输入"} value={values[field.label] || ""} onChange={e=>setValue(field.label,e.target.value)}/>}
        {field.kind === "check" && <span className="data-check"><input type="checkbox" aria-label={field.label} checked={values[field.label] === "true"} onChange={e=>setValue(field.label,String(e.target.checked))}/>{field.text}</span>}
      </label>)}
      <div className="filter-buttons"><button className="primary"><Search size={14}/>查询</button><button type="button" onClick={reset}><RotateCw size={14}/>重置</button>{filters.length > collapsedCount && <button type="button" className="expand-filters" aria-expanded={more} onClick={()=>setMore(!more)}>{more ? "收起" : "展开"}<ChevronDown size={12}/></button>}</div>
    </form>}
    {children}
    <section ref={card} className={"data-card table-card" + (full ? " table-fullscreen" : "")} aria-label={title}>
      <div className="data-card-head table-toolbar">
        <div className="data-actions">
          {(actions || []).filter(a=>a.label !== "导出").map(action=><button type="button" key={action.label} disabled={action.disabled} className={"action-" + (action.label.includes("新增") ? "add" : action.label.includes("删除") ? "delete" : action.label.includes("导入") ? "import" : action.primary ? "primary" : "default")} onClick={()=>action.onClick ? action.onClick() : notify("此操作需要连接业务接口，当前尚未配置")}>{actionIcon(action.label)}{action.label}</button>)}
          <button type="button" className="action-export" onClick={exportRows}><Download size={13}/>导出</button>
        </div>
        <div className="spacer"/>
        <div className="table-tools"><button type="button" title={full ? "退出全屏" : "表格全屏"} aria-label="表格全屏" onClick={()=>setFull(!full)}><Maximize size={16}/></button><button type="button" title="切换行密度" aria-label="切换行密度" onClick={()=>setCompact(!compact)}><ListFilter size={16}/></button><button type="button" title="显隐数据项" aria-label="显隐数据项" aria-expanded={picker} onClick={()=>setPicker(!picker)}><Settings size={16}/></button>
          {picker && <div className="data-column-picker"><button type="button" onClick={()=>setHidden([])}>显示全部</button><button type="button" onClick={()=>setPicker(false)}>关闭</button>{columns.map(column=><label key={column.key}><input type="checkbox" checked={!hidden.includes(column.key)} disabled={shown.length === 1 && !hidden.includes(column.key)} onChange={event=>setHidden(old=>event.target.checked ? old.filter(key=>key!==column.key) : [...old,column.key])}/>{column.label}</label>)}</div>}
        </div>
      </div>
      {note && <p className="data-note">{note}</p>}
      <div className="data-table-scroll"><table>
        <thead className={hasSubgroups?"grouped-header":""}>{shown.some(c=>c.group) && <tr>{onSelectionChange && <th/>}{groups.map((group,i)=><th key={i} colSpan={group.count}>{group.label}</th>)}</tr>}
          {hasSubgroups ? <><tr>{shown.map((column,index)=>{if(column.subgroup){if(index>0 && shown[index-1].subgroup===column.subgroup)return null;let count=1;while(shown[index+count]?.subgroup===column.subgroup)count++;return <th key={column.key} colSpan={count}>{column.subgroup}</th>;}return <th key={column.key} rowSpan={2} style={{minWidth:column.width || 120}}>{column.label}</th>;})}</tr><tr>{shown.filter(column=>column.subgroup).map(column=><th key={column.key} style={{minWidth:column.width || 120}}>{column.label}</th>)}</tr></> : <tr>{onSelectionChange && <th className="selection-cell"><input type="checkbox" aria-label="选择当前页" checked={selectedOnPage} onChange={e=>onSelectionChange(e.target.checked ? [...new Set([...selected,...current.map(identity)])] : selected.filter(id=>!current.some(r=>identity(r)===id)))}/></th>}{shown.map(column=><th key={column.key} className={column.label==="操作" ? "sticky-actions" : ""} style={{minWidth:column.width || (column.label==="序号" ? 80 : 120)}}>{column.label}</th>)}</tr>}
        </thead>
        <tbody>{current.map((row,i)=><tr key={identity(row)} className={selected.includes(identity(row)) ? "selected-row" : ""}>{onSelectionChange && <td className="selection-cell"><input type="checkbox" aria-label={"选择第" + ((activePage-1)*limit+i+1) + "行"} checked={selected.includes(identity(row))} onChange={e=>onSelectionChange(e.target.checked ? [...selected,identity(row)] : selected.filter(id=>id!==identity(row)))}/></td>}{shown.map(column=><td key={column.key} className={column.label==="操作" ? "sticky-actions" : ""} title={String(row[column.key] ?? "")}>{renderCell?.(row,column) ?? (column.label==="序号" ? (activePage-1)*limit+i+1 : row[column.key] ?? "—")}</td>)}</tr>)}</tbody>
      </table>{!current.length && <div className="data-empty">{emptyText}</div>}</div>
      <div className="data-pager"><span>共 {filtered.length} 条</span><select aria-label="每页条数" value={limit} onChange={e=>{setLimit(Number(e.target.value));setPage(1);}}>{[...new Set([pageSize,10,20,50,100])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}条/页</option>)}</select>
        <button type="button" aria-label="上一页" disabled={activePage<=1} onClick={()=>setPage(activePage-1)}><ChevronLeft size={14}/></button>
        {Array.from({length:Math.min(pageCount,7)},(_,i)=> Math.max(1,Math.min(activePage-3,pageCount-6))+i).map(n=><button type="button" key={n} className={activePage===n?"active":""} onClick={()=>setPage(n)}>{n}</button>)}
        <button type="button" aria-label="下一页" disabled={activePage>=pageCount} onClick={()=>setPage(activePage+1)}><ChevronRight size={14}/></button><span>前往</span><input key={activePage} aria-label="跳转页码" type="number" min="1" max={pageCount} defaultValue={activePage} onBlur={e=>setPage(Math.max(1,Math.min(pageCount,Number(e.target.value)||1)))} onKeyDown={e=>{if(e.key==="Enter") e.currentTarget.blur();}}/><span>页</span>
      </div>
    </section>
  </main>;
}
export function StatCards({ items, title }: { items: { label: string; value: string | number; suffix?: string; color?: string }[]; title?: string }) {
  return <section className="data-card stat-card">
    {title && <div className="data-card-head"><span>{title}</span></div>}
    <div className="stat-grid">{items.map(item => <div className="stat-item" key={item.label}><span>{item.label}</span><strong style={item.color ? { color: item.color } : undefined}>{item.value}<small>{item.suffix}</small></strong></div>)}</div>
  </section>;
}

export function BarChart({ title, data, suffix = "" }: { title: string; data: { label: string; value: number }[]; suffix?: string }) {
  const max = Math.max(1, ...data.map(item => item.value));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{title}</span><div className="spacer" /><span className="chart-legend">本地演示数据 · 单位{suffix || "次"}</span></div>
    <div className="bar-chart">{data.map(item => <div className="bar-col" key={item.label}><span>{item.value}</span><div style={{ height: `${Math.max(6, item.value / max * 130)}px` }} /><small>{item.label}</small></div>)}</div>
  </section>;
}

export function DonutChart({ title, data }: { title: string; data: { label: string; value: number; color: string }[] }) {
  const total = Math.max(1, data.reduce((sum, item) => sum + item.value, 0));
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const offsets = data.map((_, index) => data.slice(0, index).reduce((sum, item) => sum + item.value / total * circumference, 0));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{title}</span></div>
    <div className="donut-wrap">
      <svg viewBox="0 0 160 160" role="img" aria-label={title}>
        <circle cx="80" cy="80" r={radius} fill="none" stroke="#eef2f7" strokeWidth="18" />
        {data.map((item, index) => {
          const length = item.value / total * circumference;
          return <circle key={item.label} cx="80" cy="80" r={radius} fill="none" stroke={item.color} strokeWidth="18" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offsets[index]} transform="rotate(-90 80 80)" />;
        })}
        <text x="80" y="76" textAnchor="middle" fontSize="22" fill="#333">{total}</text>
        <text x="80" y="96" textAnchor="middle" fontSize="11" fill="#99a1ab">总数</text>
      </svg>
      <ul className="donut-legend">{data.map(item => <li key={item.label}><i style={{ background: item.color }} />{item.label}<b>{item.value}</b></li>)}</ul>
    </div>
  </section>;
}

export type { Column, DemoRow, FilterField };




