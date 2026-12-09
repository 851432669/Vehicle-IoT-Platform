"use client";
import { beijingTime } from "./beijing-time";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { MotionButton } from "./MotionButton";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ChevronRight, Folder, MapPin } from "lucide-react";
import { DataPage } from "./DataPage";
import { RecordPage, VehicleExtras, recordFields, type RecordField } from "./RecordPage";
import { ProtocolWorkbookDialog } from "./protocol/ProtocolWorkbookDialog";
import { CanSimulationDialog } from "./protocol/CanSimulationDialog";
import { SettingsTable } from "./SettingsTable";
import { FenceEditor } from "./FenceEditor";
import { BackendMedia } from "./BackendMedia";
import { api, useBackendMode, type BusinessPage } from "./business-api";
import { makeRows, orgs, vehicles, type Column, type DemoRow } from "./data";
import { useAccess } from "./AccessContext";
import { GbosSelect } from "./GbosSelect";
import { VehicleFolderPicker } from "./VehicleFolderPicker";
import { useVehicleOrganizations, vehicleOrganizationsPath, buildMonitorGroupTree, useMonitorDirectory, buildOrganizationTree, collectOrganizationIds, collectOrganizationVehicles, mergeOrganizationFleet, notifyVehicleOrganizationsChanged, organizationPaths, unassignedOrganizationId } from "./vehicle-organizations";
import { VehicleOrgTree } from "./VehicleOrgTree";


const orgSelect = orgs;

function OrgTree({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  useLocale();
  const [open, setOpen] = useState<string[]>(["威驰腾"]);
  const toggle = (name: string) => setOpen(old => old.includes(name) ? old.filter(item => item !== name) : [...old, name]);
  return <div className="org-tree">
    <div className="org-tree-head">{tr("组织架构")}</div>
    <div className="org-row is-root"><button aria-label={tr("展开威驰腾")} onClick={() => toggle("威驰腾")}>{open.includes("威驰腾") ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button><Folder size={15} /><button className={value === "威驰腾" ? "active" : ""} onClick={() => onChange("威驰腾")}>{tr("威驰腾")}</button></div>
    {open.includes("威驰腾") && orgSelect.map(org => <div className="org-row" key={org}><span /><Folder size={14} /><button className={value === org ? "active" : ""} onClick={() => onChange(org)}>{tr(org)}</button></div>)}
  </div>;
}

const vehicleFields: RecordField[] = [
  {label:"车牌号",required:true},{label:"车牌颜色",options:["蓝色","黄色","绿色","白色","黑色"]},
  {label:"车型"},{label:"VIN码"},{label:"自编号"},{label:"生产厂家"},{label:"生产序号"},
  {label:"出厂日期",type:"date"},{label:"车辆状态",options:["在用","停用","报废"]},
  {label:"能源类型",options:["纯电动","混合动力","柴油","汽油","氢燃料"]},{label:"车厂",options:["厦门威驰腾"]},
];
export function VehicleManagePage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const backend = useBackendMode();
  const administrator = useAccess() === "admin";
  const { directory, error, refresh } = useVehicleOrganizations();
  const { fleet: monitorFleet, refresh: refreshMonitor } = useMonitorDirectory(backend);
  const [selection, setSelection] = useState(() => typeof location === "undefined" ? "" : new URLSearchParams(location.hash.split("?")[1]).get("organization") ?? "");
  const [vehicleId, setVehicleId] = useState(() => typeof location === "undefined" ? "" : new URLSearchParams(location.hash.split("?")[1]).get("vehicle") ?? "");
  const [targetId, setTargetId] = useState("");
  const [showTransfer, setShowTransfer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transferError, setTransferError] = useState("");

  const allVehicles = useMemo(() => backend ? mergeOrganizationFleet(monitorFleet, directory) : vehicles, [backend, directory, monitorFleet]);
  const byVehicle = useMemo(() => new Map(allVehicles.map(vehicle => [vehicle.id, vehicle])), [allVehicles]);
  const tree = useMemo(() => backend ? buildOrganizationTree(directory, true) : buildMonitorGroupTree(allVehicles), [backend, directory, allVehicles]);
  const paths = useMemo(() => organizationPaths(tree), [tree]);
  const organizationOf = useMemo(() => new Map((directory?.vehicles ?? []).map(item => [item.id, item.organizationId])), [directory]);
  const byOrganization = useMemo(() => new Map(paths.map(item => [item.node.organization.id, item])), [paths]);
  const selectedOrganization = byOrganization.get(selection);
  const members = selectedOrganization ? new Set(collectOrganizationVehicles(selectedOrganization.node)) : null;
  const visibleVehicles = members ? allVehicles.filter(vehicle => members.has(vehicle.id)) : allVehicles;
  const selectedVehicle = visibleVehicles.find(vehicle => vehicle.id === vehicleId);
  const selectedVehicleId = selectedVehicle?.id ?? "";
  const currentOrganizationId = organizationOf.get(selectedVehicleId);
  const currentOrganizationPath = currentOrganizationId ? byOrganization.get(currentOrganizationId)?.path : undefined;
  const groupVehicleIds = selection === unassignedOrganizationId ? visibleVehicles.map(vehicle => vehicle.id).join(",") : "";
  const organizationFilter = backend && selectedOrganization && !groupVehicleIds
    ? collectOrganizationIds(selectedOrganization.node).join(",") : "";
  const fixedFilterQuery = new URLSearchParams({
    ...(organizationFilter ? { organizationIds: organizationFilter } : {}),
    ...(groupVehicleIds ? { vehicleIds: groupVehicleIds } : {}),
    ...(selectedVehicleId ? { vehicleId: selectedVehicleId } : {}),
  }).toString();
  const columns: Column[] = ["序号","车牌号","自编号","组织名称","车牌颜色","车型","VIN码","能源类型","终端类型","终端号","车厂","出厂日期","车辆状态","操作"].map(label=>({key:label,label}));
  const shown = selectedVehicle ? [selectedVehicle] : visibleVehicles;
  const rows = backend ? [] : makeRows(columns, shown.length).map((row, index) => ({
    ...row, _id: shown[index].id, 车牌号: shown[index].name,
    组织名称: shown[index].group, 终端号: shown[index].terminal, 自编号: shown[index].selfNo ?? "",
  }));
  const targets = paths.filter(({ node }) => ![currentOrganizationId, unassignedOrganizationId].includes(node.organization.id));
  const reload = () => { refresh(); refreshMonitor(); };

  function resetTransfer() {
    setShowTransfer(false); setTargetId(""); setTransferError("");
  }
  function select(id: string) {
    if (saving) return;
    setSelection(id); setVehicleId(""); resetTransfer();
  }
  function startTransfer(id: string) {
    if (saving) return;
    resetTransfer(); setVehicleId(id); setShowTransfer(true);
  }
  async function transfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVehicle || !currentOrganizationId || !targetId || saving) return;
    setSaving(true);
    setTransferError("");
    try {
      await api(vehicleOrganizationsPath + "/vehicles/" + encodeURIComponent(selectedVehicle.id) + "/transfer", "PUT", {
        fromOrganizationId: currentOrganizationId, toOrganizationId: targetId,
      });
      setSelection(targetId);
      resetTransfer();
      notifyVehicleOrganizationsChanged();
      window.dispatchEvent(new Event("gbos2:datachange"));
      notify("车辆所属组织已更新");
    } catch (failure) {
      setTransferError(failure instanceof Error ? failure.message : String(failure));
    } finally { setSaving(false); }
  }
  return <div className="manage-split vehicle-management">
    <VehicleOrgTree nodes={tree} selectedId={selection} loading={backend && !directory} error={error}
      onRefresh={backend ? reload : undefined} searchPlaceholder="搜索组织、车辆名或终端号"
      onClearSelection={selection || selectedVehicle ? () => select("") : undefined}
      onSelect={node => select(node.organization.id)}
      vehicleSearch={{
        matches: (id, needle) => {
          const vehicle = byVehicle.get(id);
          return Boolean(vehicle && [vehicle.name, vehicle.selfNo, vehicle.terminal].some(value => value?.toLocaleLowerCase().includes(needle)));
        },
        renderVehicle: (id, organizationId) => {
          const vehicle = byVehicle.get(id);
          if (!vehicle) return null;
          return <button key={id} type="button" className="vehicle-org-search-result" aria-pressed={id === selectedVehicleId}
            disabled={saving} title={vehicle.name} onClick={() => {
              setSelection(organizationId);
              setVehicleId(id);
              resetTransfer();
            }}>{vehicle.name}</button>;
        },
      }}
      onManage={backend && administrator ? () => { location.hash = "#/permission/dept"; } : undefined}
      totalVehicles={allVehicles.length} />
    <div className="manage-split-main">
      {showTransfer && selectedVehicle && <form className="vehicle-transfer-card" onSubmit={transfer}>
        <strong>{selectedVehicle.name} · 当前组织 {currentOrganizationPath ?? "未分配组织"}</strong>
        {targets.length ? <GbosSelect label="目标车辆组织" placeholder="请选择目标车辆组织" value={targetId} disabled={saving}
          onChange={setTargetId} options={targets.map(item => ({ value: item.node.organization.id, label: item.path }))} /> :
          <p className="data-note"><a href="#/permission/dept">新增目标组织或子组织</a></p>}
        {transferError && <p role="alert">{transferError}</p>}
        <div className="filter-buttons">
          <button type="submit" className="primary" disabled={!targetId || saving}>{saving ? "保存中…" : "确认调整"}</button>
          <button type="button" disabled={saving} onClick={resetTransfer}>取消</button>
        </div>
      </form>}
      {visibleVehicles.length > 0 ? <RecordPage key={selection + ":" + selectedVehicleId} fixedFilterQuery={fixedFilterQuery}
        title="车辆管理" noun="车辆" storageKey="vehicles" initialRows={rows} columns={columns} fields={vehicleFields} notify={notify}
        extraRowAction={row => {
          const id = String(row._id);
          return <>
            <a className="vehicle-row-map" href={"#/index?vehicle=" + encodeURIComponent(id)}
              title="地图定位" aria-label={"定位 " + String(row.车牌号)}><MapPin size={14} /></a>
            {backend && administrator && <button type="button" title="调整所属组织" aria-label={"调整 " + String(row.车牌号) + " 的所属组织"}
              disabled={saving || !organizationOf.has(id)} onClick={() => startTransfer(id)}><Folder size={14} /></button>}
          </>;
        }}
        filters={[{kind:"select",label:"能源类型",options:["燃油车","混合动力","燃气车","纯电动","氢燃料"]},{kind:"input",label:"车型"},{kind:"input",label:"终端号"},{kind:"select",label:"车辆状态",options:["在用","停用","报废"]}]}
        extraEditor={(draft,change)=><VehicleExtras draft={draft} change={change}/>}/> :
        directory || !backend ? <p className="data-note">此处暂无车辆。</p> : null}
    </div>
  </div>;
}
export function TerminalManagePage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const columns: Column[] = ["序号","终端号","终端类型","终端型号","手机号码","终端厂家","组织名称","出厂日期","协议类型","GPS数据时区","安装情况","操作"].map(label=>({key:label,label}));
  const fields: RecordField[] = [{label:"终端号",required:true},{label:"终端类型",required:true,options:["TBOX","视频终端","定位终端"]},{label:"终端型号",required:true},{label:"协议类型",required:true,options:["DBC协议","JT/T 808","JT/T 1078"]},{label:"手机号码",required:true},{label:"终端厂家",required:true,options:["演示终端厂"]},{label:"组织名称",required:true,options:orgSelect},{label:"出厂日期",type:"date"},{label:"GPS数据时区",options:["东8区","UTC","西5区"]}];
  return <RecordPage title={"终端管理"} noun="终端" storageKey="terminals" initialRows={makeRows(columns,4).map(row=>({...row,终端类型:"TBOX",终端型号:"HQT401",终端厂家:"演示终端厂",协议类型:"DBC协议",安装情况:"未安装"}))} columns={columns} fields={fields} notify={notify}
    filters={[{kind:"input",label:"终端号"},{kind:"input",label:"手机号码"},{kind:"input",label:"终端型号"},{kind:"select",label:"组织名称",options:orgSelect},{kind:"select",label:"终端厂家",options:["演示终端厂"]},{kind:"select",label:"终端类型",options:["TBOX","视频终端","定位终端"]},{kind:"select",label:"安装情况",options:["已安装","未安装"]}]}/>;
}
export function EmpManagePage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const [org,setOrg]=useState("威驰腾");
  const columns: Column[]=["序号","员工姓名","工号","组织名称","人员类型","操作"].map(label=>({key:label,label}));
  const rows: DemoRow[]=makeRows(columns,3).map((row,i)=>({...row,员工姓名:"演示员工"+(i+1),工号:"EMP00"+(i+1),人员类型:["驾驶员","管理员","维修员"][i],员工状态:"在职"}));
  const fields:RecordField[]=[{label:"员工姓名",required:true},{label:"工号",required:true},{label:"组织名称",required:true,options:orgSelect},{label:"人员类型",options:["驾驶员","管理员","维修员"]},{label:"员工状态",options:["在职","离职"]},{label:"手机号码"}];
  return <div className="manage-split"><OrgTree value={org} onChange={setOrg}/><div className="manage-split-main"><RecordPage key={org} title={"人员管理"} noun="人员" storageKey={"employees-"+org} columns={columns} fields={fields} initialRows={org==="威驰腾"?rows:rows.filter(row=>row.组织名称===org)} notify={notify}
    filters={[{kind:"input",label:"员工姓名"},{kind:"select",label:"人员类型",options:["驾驶员","管理员","维修员"]},{kind:"select",label:"员工状态",options:["在职","离职"]}]}/></div></div>;
}
export const FencePage = FenceEditor;
export function VehicleSettingPage({notify}:{notify:(m:string)=>void}) {
  useLocale();
  const [org,setOrg]=useState("威驰腾");
  const columns:Column[]=["组织名称","车辆","里程方案"].map(label=>({key:label,label}));
  const rows=makeRows(columns,4);
  return <div className="manage-split"><OrgTree value={org} onChange={setOrg}/><div className="manage-split-main"><SettingsTable key={org} storageKey={"vehicle-"+org} title={"车辆"} columns={columns} rows={org==="威驰腾"?rows:rows.filter(r=>r.组织名称===org)} notify={notify} fields={[{label:"里程方案",options:["仪表里程","GPS里程"]},{label:"服务到期时间",type:"date"}]}/></div></div>;
}
export function AlarmSettingPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [org, setOrg] = useState("威驰腾");
  const [tab, setTab] = useState("不规范报警");
  const columns: Column[] = ["组织名称", "报警项", "报警等级"].map(label => ({ key: label, label }));
  if(backend)return <div className="manage-split"><OrgTree value={org} onChange={setOrg}/><div className="manage-split-main"><div className="mini-tabs">{["不规范报警","故障"].map(value=><button key={value} onClick={()=>setTab(value)}>{tr(value)}</button>)}</div><RecordPage title={`报警设置 · ${tab}`} noun="报警配置" storageKey={"alarm-"+tab} fields={[{label:"报警项",required:true},{label:"报警等级",required:true,options:["零级","一级","二级","三级"]}]} columns={[...columns,{key:"操作",label:"操作"}]} initialRows={[]} notify={notify} allowImport={false}/></div></div>;
  return <div className="manage-split">
    <OrgTree value={org} onChange={setOrg} />
    <div className="manage-split-main">
      <div className="mini-tabs" role="tablist">{["不规范报警", "故障"].map(value => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{tr(value)}</button>)}</div>
      <DataPage title={`报警设置 · ${tab}`} notify={notify} columns={columns} rows={[]} emptyText="暂无数据"
        actions={[{ label: "设置", primary: true }, { label: "导出" }]} note="当前演示组织未配置报警项，与原站空状态一致。" />
    </div>
  </div>;
}

export function PlatformRulePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const { directory } = useVehicleOrganizations();
  const fleet = mergeOrganizationFleet(vehicles, directory);
  const names = new Set(fleet.map(vehicle => vehicle.name));
  const [tab, setTab] = useState("报警规则");
  const columns: Column[] = ["策略名称", "关联车辆数", "开始时间", "结束时间", "报警限速值(km/h)", "持续时长(秒)", "状态"].map(label => ({ key: label, label }));
  const rows = makeRows(columns, 2).map((row, i) => ({ ...row, 策略名称: [tab === "报警规则" ? "超速80报警" : tab === "超速" ? "平台超速策略" : "疲劳驾驶策略", "夜间限速策略"][i], 关联车辆数: [4, 2][i], 状态: i === 0 ? "有效" : "无效" }));
  return <div className="manage-main">
    <div className="mini-tabs padded" role="tablist">{["报警规则", "超速", "疲劳驾驶"].map(value => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{tr(value)}</button>)}</div>
    <RecordPage key={tab} noun={tab} storageKey={"platform-"+tab} fields={[{label:"策略名称",required:true},{label:"开始时间"},{label:"结束时间"},{label:"报警限速值(km/h)",type:"number"},{label:"持续时长(秒)",type:"number"},{label:"状态",options:["有效","无效"]}]} extraEditor={(draft, change) => {
      const existing = String(draft.关联车辆 || "").split(",").filter(Boolean);
      const selectedIds = fleet.filter(vehicle => existing.includes(vehicle.name)).map(vehicle => vehicle.id);
      return <section className="record-section"><h3>{tr("规则分配")}</h3><VehicleFolderPicker vehicles={fleet}
        selectedIds={selectedIds} searchLabel="搜索规则车辆" emptyMeansAll={false} onChange={ids => {
          const chosen = new Set(ids);
          const assigned = [...existing.filter(name => !names.has(name)), ...fleet.filter(vehicle => chosen.has(vehicle.id)).map(vehicle => vehicle.name)];
          change({ 关联车辆: assigned.join(","), 关联车辆数: assigned.length });
        }} /></section>;
    }} title={tab} notify={notify} columns={columns} initialRows={rows} exportName="平台规则设置-演示.csv"
      filters={[{ kind: "input", label: "策略名称", placeholder: "请输入策略名称" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "规则状态", options: ["有效", "无效"] }]}
      actions={[{ label: "新增", primary: true }, { label: "删除" }]} />
  </div>;
}

export function InstructionPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const requestKey=useRef("");
  const [pending,setPending]=useState(false);
  const [versions,setVersions]=useState<DemoRow[]>([]),[resolutions,setResolutions]=useState<DemoRow[]>([]),[collections,setCollections]=useState<DemoRow[]>([]);
  const [version,setVersion]=useState(""),[resolution,setResolution]=useState(""),[collection,setCollection]=useState("");
  useEffect(()=>{if(!backend)return;Promise.all([api<BusinessPage>("/gbos2/protocols/version/query","POST",{page:1,pageSize:200,filters:{}}),api<BusinessPage>("/gbos2/protocols/resolution/query","POST",{page:1,pageSize:200,filters:{}}),api<BusinessPage>("/gbos2/protocols/collection/query","POST",{page:1,pageSize:200,filters:{}})]).then(([v,r,c])=>{setVersions(v.rows);setResolutions(r.rows);setCollections(c.rows);}).catch(failure=>notify(String(failure)));},[backend,notify]);
  const [step, setStep] = useState(1);
  const [selected,setSelected]=useState<string[]>([]);
  const [search,setSearch]=useState(""); const [applied,setApplied]=useState("");
  const [serial,setSerial]=useState(""),[organization,setOrganization]=useState(""),[appliedSerial,setAppliedSerial]=useState(""),[appliedOrg,setAppliedOrg]=useState("");
  const [command,setCommand]=useState("读取终端版本信息");
  const { directory } = useVehicleOrganizations();
  const tree = buildOrganizationTree(directory, true);
  const paths = organizationPaths(tree);
  const chosenOrganization = paths.find(({ node }) => node.organization.id === appliedOrg);
  const members = chosenOrganization ? new Set(collectOrganizationVehicles(chosenOrganization.node)) : null;
  const fleet = backend && directory ? mergeOrganizationFleet(vehicles, directory) : backend ? [] : vehicles;
  const visibleFleet = fleet.filter(vehicle => vehicle.name.includes(applied) &&
    (!appliedSerial || (vehicle.productionNo || "").includes(appliedSerial)) &&
    (!appliedOrg || (backend ? members?.has(vehicle.id) : vehicle.group === appliedOrg)));
  const steps = ["选择车辆", "选择解析规则", "选择采集规则", "指令下发"];
  return <main className="data-page">
    <section className="data-card step-card">
      <ol className="steps">{steps.map((text, i) => <li key={text} className={step === i + 1 ? "active" : step > i + 1 ? "done" : ""}><i>{tr(i + 1)}</i><span>{tr(text)}</span></li>)}</ol>
      <div className="step-body">
        {step === 1 && <>
          <form className="data-filters inline" onSubmit={event => { event.preventDefault(); setApplied(search);setAppliedSerial(serial);setAppliedOrg(organization); }}>
            <label className="data-field"><span>{tr("车牌号")}</span><input placeholder={tr("请输入车牌号")} value={search} onChange={e=>setSearch(e.target.value)} /></label>
            <label className="data-field"><span>{tr("生产序号")}</span><input placeholder={tr("请输入生产序号")} value={serial} onChange={event=>setSerial(event.target.value)}/></label>
            <label className="data-field"><span>{tr("组织名称")}</span><GbosSelect label="组织名称" value={organization} onChange={setOrganization}
              options={backend ? paths.map(({node,path})=>({value:node.organization.id,label:path})) : orgSelect} /></label>
            <div className="filter-buttons"><MotionButton kind="query" className="primary"/><button type="button" onClick={()=>setSelected(visibleFleet.map(v=>v.id))}>{tr("全选筛选结果")}</button></div>
          </form>
          <table className="inline-table"><thead><tr>{["序号", "车牌号", "生产序号", "VIN码", "终端号", "操作"].map(title => <th title={fullText(title)} key={title}>{tr(title)}</th>)}</tr></thead><tbody>{visibleFleet.map((v, i) => <tr key={v.id}><td>{tv(i + 1)}</td><td>{v.name}</td><td>{tv(backend?v.productionNo||"—":`SN2026102800${i+1}`)}</td><td>{backend?v.vin||"—":`LZGDEMO20261028${i+1}`}</td><td>{v.terminal}</td><td><button className="text-link" onClick={()=>setSelected(old=>old.includes(v.id)?old.filter(id=>id!==v.id):[...old,v.id])}>{tr(selected.includes(v.id)?"取消选择":"选择")}</button></td></tr>)}</tbody></table>
        </>}
        {backend&&step===2&&<div className="step-form"><label>{tr("协议版本")}<select value={version} onChange={event=>{setVersion(event.target.value);setResolution("");setCollection("");}}><option value="">{tr("请选择")}</option>{versions.map(row=><option key={row._id} value={row._id}>{tr(row.协议名称)} {tr(row.协议版本)}</option>)}</select></label><label>{tr("解析规则")}<select value={resolution} onChange={event=>setResolution(event.target.value)}><option value="">{tr("请选择")}</option>{resolutions.filter(row=>{const parent=versions.find(value=>value._id===version);return parent&&row.协议名称===parent.协议名称&&row.协议版本===parent.协议版本;}).map(row=><option key={row._id} value={row._id}>{tr(row.Signal)}</option>)}</select></label></div>}
        {!backend&&step === 2 && <div className="step-form"><label>{tr("协议版本")}<select><option value={"演示协议 V1.0"}>{tr("演示协议 V1.0")}</option><option value={"演示协议 V2.0"}>{tr("演示协议 V2.0")}</option></select></label><label>{tr("解析规则")}<select><option value={"演示解析规则"}>{tr("演示解析规则")}</option></select></label></div>}
        {backend&&step===3&&<div className="step-form"><label>{tr("采集规则")}<select value={collection} onChange={event=>setCollection(event.target.value)}><option value="">{tr("请选择")}</option>{collections.filter(row=>{const parent=versions.find(value=>value._id===version);return parent&&row.协议名称===parent.协议名称&&row.协议版本===parent.协议版本;}).map(row=><option key={row._id} value={row._id}>{tr(row.报文名称)}</option>)}</select></label></div>}
        {!backend&&step === 3 && <div className="step-form"><label>{tr("采集规则")}<select><option value={"演示采集规则"}>{tr("演示采集规则")}</option></select></label><label>{tr("采集间隔")}<select><option value={"1000 ms"}>1000 ms</option><option value={"500 ms"}>500 ms</option></select></label></div>}
        {step === 4 && <div className="step-form"><label>{tr("指令内容")}<textarea aria-label={tr("指令内容")} value={command} onChange={e=>setCommand(e.target.value)} rows={4} /><p>{tr("已选择 ")}{tr(selected.length)}{tr(" 辆车")}</p></label><p className="data-note">{tr(backend?"提交后进入持久化队列；网关发送和设备执行结果分别记录。":"指令只会在本地演示中模拟下发，不会发送到真实终端。")}</p></div>}
      </div>
      <div className="step-actions">
        <button disabled={step === 1} onClick={() => setStep(step - 1)}>{tr("上一步")}</button>
        {step < 4 ? <button className="primary" disabled={!selected.length || backend&&step===2&&(!version||!resolution) || backend&&step===3&&!collection} onClick={() => setStep(step + 1)}>{tr("下一步")}</button> : <><button onClick={() => { setStep(1); notify("已取消指令下发"); }}>{tr("取消")}</button><button className="primary" disabled={pending} onClick={async() => { if(backend){if(pending)return;setPending(true);try{if(!requestKey.current)requestKey.current=crypto.randomUUID();await api("/gbos2/commands","POST",{requestKey:requestKey.current,vehicleIds:selected,type:version?"APPLY_PROTOCOL":"READ_VERSION",payload:{content:command,protocolId:version,resolutionId:resolution,collectionId:collection}});requestKey.current="";setStep(1);notify("指令已排队，实际发送和执行结果请查看日志");}catch(failure){notify(failure instanceof Error?failure.message:"排队失败");}finally{setPending(false);}return;} if(!command.trim()){notify("请输入指令内容");return;} try{const logs=JSON.parse(localStorage.getItem("gbos:command-log")||"[]");localStorage.setItem("gbos:command-log",JSON.stringify([...vehicles.filter(v=>selected.includes(v.id)).map(v=>({_id:crypto.randomUUID(),车牌号:v.name,终端号:v.terminal,组织名称:v.group,操作内容:command,结果:"本地模拟",创建人:"演示用户",创建时间:beijingTime(new Date())})),...logs]));setStep(1);notify("模拟指令已记录，可在指令下发日志中查看");}catch{notify("本地存储不可用，记录失败");} }}>{tr("确定")}</button></>}
      </div>
    </section>
  </main>;
}

export function ProtocolVersionPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [workbooks,setWorkbooks]=useState(false);
  const [simulation,setSimulation]=useState(false);
  const columns: Column[] = ["序号", "协议名称", "协议版本", "协议类型", "协议描述", "组织名称", "创建人", "创建时间", "原因", "状态", "操作"].map(label => ({ key: label, label }));
  return <><RecordPage noun="协议版本" storageKey="ProtocolVersionPage" fields={recordFields(columns.filter(c=>!["序号","操作","创建人","创建时间","原因","状态"].includes(c.label)).map(c=>c.label)).map((field,i)=>({...field,required:i===0}))} title={"协议版本"} notify={notify} columns={columns} initialRows={makeRows(columns, 3)} exportName="协议版本-演示.csv"
    filters={[{ kind: "input", label: "协议名称", placeholder: "请输入协议名称" }, { kind: "select", label: "协议类型", options: ["DBC", "透传"] }, { kind: "select", label: "协议版本", options: ["V1.0", "V2.0"] }, { kind: "select", label: "组织名称", options: orgSelect }]}
    actions={[{label:"导入协议工作簿",disabled:!backend,onClick:()=>setWorkbooks(true)},{label:"CAN模拟收发",disabled:!backend,onClick:()=>setSimulation(true)},{ label: "下载模板文件", onClick: () => notify("模板文件下载：本地演示不提供真实 DBC 模板") }]} />{workbooks&&<ProtocolWorkbookDialog onClose={()=>setWorkbooks(false)} notify={notify}/>} {simulation&&<CanSimulationDialog onClose={()=>setSimulation(false)} notify={notify}/>}</>;
}

export function ResolutionPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["序号", "系统", "子系统", "零部件", "协议版本", "协议名称", "CAN ID", "Signal", "报文名称", "报文描述", "报文周期", "单位", "范围", "起始位", "位长", "偏移量", "分辨率", "解析类型", "描述(中文)", "描述(英文)", "操作"].map(label => ({ key: label, label }));
  return <RecordPage noun="解析规则" storageKey="ResolutionPage" fields={recordFields(columns.filter(c=>!["序号","操作","创建人","创建时间","原因","状态"].includes(c.label)).map(c=>c.label)).map((field,i)=>({...field,required:i===0}))} title={"解析规则"} notify={notify} columns={columns} initialRows={makeRows(columns, 3)} exportName="解析规则-演示.csv"
    cascadeFields={["协议版本","系统","子系统","零部件","报文描述"]} collapsedCount={6}
    filters={[...["协议版本","系统","子系统","零部件","报文描述"].map(label=>({kind:"select" as const,label,options:[]})),{ kind: "input", label: "CAN ID", placeholder: "请输入CANID" }]}
    actions={[{ label: "新增", primary: true }, { label: "下载模板文件" }, { label: "批量导入" }]} />;
}

export function FilterProtocolPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["序号", "CAN ID", "报文名称", "协议版本", "协议名称", "帧类型", "通道号", "采集间隔(ms)", "同步间隔(ms)", "上报间隔(ms)", "记录策略", "获取方式", "TP层协议", "操作"].map(label => ({ key: label, label }));
  return <RecordPage noun="采集规则" storageKey="FilterProtocolPage" fields={recordFields(columns.filter(c=>!["序号","操作","创建人","创建时间","原因","状态"].includes(c.label)).map(c=>c.label)).map((field,i)=>({...field,required:i===0}))} title={"采集规则"} notify={notify} columns={columns} initialRows={makeRows(columns, 3)} exportName="采集规则-演示.csv"
    filters={[{ kind: "select", label: "协议版本", options: ["V1.0", "V2.0"] }, { kind: "input", label: "CAN ID", placeholder: "请输入CANID" }, { kind: "input", label: "报文名称", placeholder: "请输入CAN名称" }]}
    actions={[{ label: "新增", primary: true }, { label: "下载模板文件" }, { label: "批量导入" }]} />;
}

export function CmdLogPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const [logs]=useState<DemoRow[]>(()=>{try{return JSON.parse(localStorage.getItem("gbos:command-log")||"[]");}catch{return [];}});
  const columns: Column[] = ["车牌号", "生产序号", "能源类型", "终端号", "操作内容", "结果", "协议版本", "协议名称", "创建人", "创建时间"].map(label => ({ key: label, label }));
  return <DataPage title={"指令下发日志"} notify={notify} columns={columns} rows={[...logs,...makeRows(columns, 3)]} exportName="指令下发日志-演示.csv"
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "range", label: "时间" }, { kind: "select", label: "组织名称", options: orgSelect }, { kind: "input", label: "用户名称", placeholder: "请输入用户名" }, { kind: "select", label: "结果", options: ["成功", "失败"] }]} />;
}

export function VerLogPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["协议名称", "协议版本", "协议类型", "操作内容", "结果", "备注", "组织名称", "创建人", "创建时间", "操作"].map(label => ({ key: label, label }));
  return <DataPage title={"版本更新日志"} notify={notify} columns={columns} rows={makeRows(columns, 3)} exportName="版本更新日志-演示.csv"
    filters={[{ kind: "input", label: "用户名称", placeholder: "请输入用户名" }, { kind: "select", label: "协议类型", options: ["DBC", "透传"] }, { kind: "range", label: "时间" }, { kind: "select", label: "结果", options: ["成功", "失败"] }, { kind: "select", label: "组织名称", options: orgSelect }]} />;
}

export function CanUploadPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [progress, setProgress] = useState(0);
  const columns: Column[] = ["序号", "车牌号", "生产序号", "组织名称", "终端号", "文件类型", "文件名", "文件大小（字节）", "上传状态", "上传进度", "操作"].map(label => ({ key: label, label }));
  const rows = makeRows(columns, 2).map((row, i) => ({ ...row, "文件类型": "CAN报文", "文件名": `demo-can-${i + 1}.bin`, "文件大小（字节）": 102400 + i * 20480, "上传状态": progress >= (i + 1) * 40 ? "已上传" : "待上传", "上传进度": `${Math.min(100, progress)}%` }));
  if(backend)return <BackendMedia kind="CAN" notify={notify}/>;
  return <DataPage title={"CAN报文上传"} notify={notify} columns={columns} rows={rows} exportName="CAN报文上传-演示.csv"
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "range", label: "时间" }, { kind: "select", label: "文件位置", options: ["设备", "服务器"] }, { kind: "select", label: "组织名称", options: orgSelect }]}
    note="本地演示：手动刷新、批量上传与下载只模拟进度，不会上传真实文件。"
    actions={[{ label: "手动刷新", onClick: () => { setProgress(old => Math.min(100, old + 25)); notify("已刷新上传进度（演示）"); } }, { label: "批量上传", primary: true, onClick: () => { setProgress(old => Math.min(100, old + 50)); notify("批量上传：模拟进度已更新"); } }, { label: "批量下载", onClick: () => notify("批量下载：本地演示没有真实报文文件") }]} />;
}
