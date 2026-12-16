"use client";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import dynamic from "next/dynamic";
import { ElectricBrand } from "./ElectricBrand";
import { MotionButton } from "./MotionButton";
/* Hash routing deliberately preserves the source SPA URLs. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, FileChartColumn, Camera, MessageSquare, Users, Building2, ClipboardList, Gauge, Maximize, Grid2X2, Search, RotateCw, Settings, ChevronDown, ChevronRight, Folder, Bus, Star, Map as MapIcon, Video, PanelLeftClose, PanelLeftOpen, Menu, X, ShieldCheck } from "lucide-react";
import { MonitorMap } from "./MonitorMap";
import { BusinessNavigation } from "./BusinessNavigation";
import { monitorVehicleGroup, readMonitorVehicle } from "./fleet-regions";
import { buildMonitorGroupTree, buildOrganizationTree, collectOrganizationVehicles, mergeOrganizationFleet, organizationPaths, useVehicleOrganizationDirectory, useVehicleOrganizations, VehicleOrganizationContext, type OrganizationNode } from "./vehicle-organizations";
import { routeTitles, vehicles, orgs, type Vehicle } from "./data";
import { api, setBackendMode, useBackendMode, type BusinessPage, BusinessApiError } from "./business-api";

import { AlarmCenter } from "./AlarmCenter";
import { MenuMorph } from "./MenuMorph";
import { TopbarMorphBot } from "./TopbarMorphBot";
import { VehicleDetailModal } from "./VehicleDetailModal";
import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import type { ReportTemplateKind } from "./ReportSpecialViews";
import { DirectMessages, type ConversationShareDraft } from "./DirectMessages";
import { Waiting } from "./Waiting";
import { setBusinessSnapshotDate } from "./simulation-context";
import { beijingTime } from "./beijing-time";
import { V2Chrome } from "./V2Chrome";
import { preloadPage } from "./preload-page";
import { reportPages } from "./report-cache";
import { openAssistantTab, openWorkspaceTab, readWorkspaceDrilldown, takeAssistantHandoff } from "./workspace-links";

import { AccessContext, useAccess, navigationFor } from "./AccessContext";
import { accessLevel, canOpenPage, type AccessLevel, type AccountIdentity } from "@/lib/access-policy";
import { canWorkOrder } from "@/lib/work-order-policy";
import "./repair-work-orders.css";

/** 业务页面按入口分块加载，监控首屏不下载回放、报表和管理表单。 */
const RepairWorkOrderDesk = dynamic(() => import("./RepairWorkOrderDesk").then(module => module.RepairWorkOrderDesk), { loading: () => <Waiting/> });
const FlashRecordsPage = dynamic(() => import("./FlashRecordsPage").then(module => module.FlashRecordsPage), { loading: () => <Waiting/> });
const FirmwareLibraryPage = dynamic(() => import("./FirmwareLibraryPage").then(module => module.FirmwareLibraryPage), { loading: () => <Waiting/> });
const AiAssistantDrawer = dynamic(() => import("./AiAssistantDrawer").then(module => module.AiAssistantDrawer), { loading: () => <Waiting/> });
const VehicleVisualReportModal = dynamic(() => import("./VehicleVisualReportModal").then(module => module.VehicleVisualReportModal), { loading: () => <Waiting/> });
const PhotoHistoryPage = dynamic(() => import("./MediaPages").then(module => module.PhotoHistoryPage), { loading: () => <Waiting/> });
const MessageHistoryPage = dynamic(() => import("./MediaPages").then(module => module.MessageHistoryPage), { loading: () => <Waiting/> });
const PlaybackPage = dynamic(() => import("./PlaybackPage").then(module => module.PlaybackPage), { loading: () => <Waiting/> });
const MediaHistoryPage = dynamic(() => import("./PlaybackPage").then(module => module.MediaHistoryPage), { loading: () => <Waiting/> });
const EnergyConsumePage = dynamic(() => import("./OperationPages").then(module => module.EnergyConsumePage), { loading: () => <Waiting/> });
const EnergyAnalysisPage = dynamic(() => import("./OperationPages").then(module => module.EnergyAnalysisPage), { loading: () => <Waiting/> });
const AirUsagePage = dynamic(() => import("./OperationPages").then(module => module.AirUsagePage), { loading: () => <Waiting/> });
const AcTemperaturePage = dynamic(() => import("./OperationPages").then(module => module.AcTemperaturePage), { loading: () => <Waiting/> });
const ChargeRecordPage = dynamic(() => import("./OperationPages").then(module => module.ChargeRecordPage), { loading: () => <Waiting/> });
const MaintenancePage = dynamic(() => import("./OperationPages").then(module => module.MaintenancePage), { loading: () => <Waiting/> });
const ExpireSettingPage = dynamic(() => import("./OperationPages").then(module => module.ExpireSettingPage), { loading: () => <Waiting/> });
const ExpireQueryPage = dynamic(() => import("./OperationPages").then(module => module.ExpireQueryPage), { loading: () => <Waiting/> });
const FaultPage = dynamic(() => import("./OperationPages").then(module => module.FaultPage), { loading: () => <Waiting/> });
const OfflineStatPage = dynamic(() => import("./StatementPages").then(module => module.OfflineStatPage), { loading: () => <Waiting/> });
const OriginalSyncPage = dynamic(() => import("./OriginalSyncPage").then(module => module.OriginalSyncPage), { loading: () => <Waiting/> });
const TodayMileagePage = dynamic(() => import("./StatementPages").then(module => module.TodayMileagePage), { loading: () => <Waiting/> });
const MileageStatPage = dynamic(() => import("./StatementPages").then(module => module.MileageStatPage), { loading: () => <Waiting/> });
const AlarmStatPage = dynamic(() => import("./StatementPages").then(module => module.AlarmStatPage), { loading: () => <Waiting/> });
const DrivingScorePage = dynamic(() => import("./StatementPages").then(module => module.DrivingScorePage), { loading: () => <Waiting/> });
const VehicleManagePage = dynamic(() => import("./ManagePages").then(module => module.VehicleManagePage), { loading: () => <Waiting/> });
const TerminalManagePage = dynamic(() => import("./ManagePages").then(module => module.TerminalManagePage), { loading: () => <Waiting/> });
const EmpManagePage = dynamic(() => import("./ManagePages").then(module => module.EmpManagePage), { loading: () => <Waiting/> });
const FencePage = dynamic(() => import("./ManagePages").then(module => module.FencePage), { loading: () => <Waiting/> });
const VehicleSettingPage = dynamic(() => import("./ManagePages").then(module => module.VehicleSettingPage), { loading: () => <Waiting/> });
const AlarmSettingPage = dynamic(() => import("./ManagePages").then(module => module.AlarmSettingPage), { loading: () => <Waiting/> });
const PlatformRulePage = dynamic(() => import("./ManagePages").then(module => module.PlatformRulePage), { loading: () => <Waiting/> });
const InstructionPage = dynamic(() => import("./ManagePages").then(module => module.InstructionPage), { loading: () => <Waiting/> });
const ProtocolVersionPage = dynamic(() => import("./ManagePages").then(module => module.ProtocolVersionPage), { loading: () => <Waiting/> });
const ResolutionPage = dynamic(() => import("./ManagePages").then(module => module.ResolutionPage), { loading: () => <Waiting/> });
const FilterProtocolPage = dynamic(() => import("./ManagePages").then(module => module.FilterProtocolPage), { loading: () => <Waiting/> });
const CmdLogPage = dynamic(() => import("./ManagePages").then(module => module.CmdLogPage), { loading: () => <Waiting/> });
const VerLogPage = dynamic(() => import("./ManagePages").then(module => module.VerLogPage), { loading: () => <Waiting/> });
const CanUploadPage = dynamic(() => import("./ManagePages").then(module => module.CanUploadPage), { loading: () => <Waiting/> });
const ProfilePage = dynamic(() => import("./PermissionPages").then(module => module.ProfilePage), { loading: () => <Waiting/> });
const HabitPage = dynamic(() => import("./PermissionPages").then(module => module.HabitPage), { loading: () => <Waiting/> });
const BackendAlarm = dynamic(() => import("./BackendAlarm").then(module => module.BackendAlarm), { loading: () => <Waiting/> });
const Overview = dynamic(() => import("./Overview").then(module => module.Overview), { loading: () => <Waiting/> });
const GlobeScreen = dynamic(() => import("./GlobeScreen").then(module => module.GlobeScreen), { loading: () => <Waiting/> });
const AccountPage = dynamic(() => import("./AccountPage").then(module => module.AccountPage), { loading: () => <Waiting/> });
const DeptPage = dynamic(() => import("./PermissionPages").then(module => module.DeptPage), { loading: () => <Waiting/> });
const AccountApplicationsPage = dynamic(() => import("./AccountApplicationsPage").then(module => module.AccountApplicationsPage), { loading: () => <Waiting/> });
const SupportTicketDesk = dynamic(() => import("./SupportTicketDesk").then(module => module.SupportTicketDesk), { loading: () => <Waiting/> });

const DbcQueryPage = dynamic(() => import("./DbcPages").then(module => module.DbcQueryPage), { loading: () => <Waiting/> });

const assets = "/sites/gbos/";
const monitorPageSize = 200;
const monitorRefreshMs = 2500;

/** 与车辆管理页共用同一映射，保证监控中心与车辆管理的分组完全一致。 */
function readVehicle(row: BusinessPage["rows"][number]): Vehicle {
  return readMonitorVehicle(row, "未分配组织");
}

async function readVehicleDirectory(endpoint: string, signal: AbortSignal) {
  const first = await api<BusinessPage>(endpoint,"POST",{page:1,pageSize:monitorPageSize,filters:{}},signal);
  if (first.total > 5000) throw new Error("车辆目录超过5000辆，请使用资产列表分页和关键词筛选");
  const rows = [...first.rows];
  for(let page=2;(page-1)*monitorPageSize<first.total;page++) {
    rows.push(...(await api<BusinessPage>(endpoint,"POST",{page,pageSize:monitorPageSize,filters:{}},signal)).rows);
  }
  return rows.map(readVehicle);
}

export function GbosApp({ standaloneAssistant = false }: { standaloneAssistant?: boolean }) {
  const locale = useLocale();
  const backend = useBackendMode();
  const [configReady, setConfigReady] = useState(false);
  const [level, setLevel] = useState<AccessLevel>("viewer");
  const menu = navigationFor(level);
  const [sessionReady, setSessionReady] = useState(false);
  const organizationDirectory = useVehicleOrganizationDirectory(backend && sessionReady);
  const [bootstrapError, setBootstrapError] = useState("");
  const [accountPermissions, setAccountPermissions] = useState<string[]>([]);
  const [repairDesk, setRepairDesk] = useState<{ alarmId?: string } | null>(null);
  const canReadOrders = backend && sessionReady && canWorkOrder(accountPermissions, "read");
  const canDispatchOrder = canReadOrders && canWorkOrder(accountPermissions, "dispatch");
  const openRepairAlarm = (alarmId: string) => setRepairDesk({ alarmId });
  const [, catalogChanged] = useState(0);
  const [route, setRoute] = useState("/index");
  const [opened, setOpened] = useState<{ path: string; title: string }[]>([{ path: "/index", title: "监控中心" }]);

  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState(false);
  const [avatarVersion,setAvatarVersion]=useState(0);
  const [aiAutoAskRequest, setAiAutoAskRequest] = useState<{ id: number; text: string } | null>(null);
  const [assistantContext, setAssistantContext] = useState<{ route: string; routeTitle: string; vehicleId?: string; plateNo?: string }>();
  const [uiFocusVehicle, setUiFocusVehicle] = useState<{
    vehicleId: string;
    plateNo: string;
    regionName?: string;
  } | null>(null);
  const launchAssistant = useCallback((prompt?: string) => openAssistantTab({
    route, routeTitle: routeTitles[route] || route, ...(uiFocusVehicle || {}),
  }, prompt), [route, uiFocusVehicle]);
  const [shareDraft, setShareDraft] = useState<ConversationShareDraft | null>(null);
  const messageTrigger = useRef<HTMLButtonElement>(null);
  const [reportModal, setReportModal] = useState<{
    open: boolean;
    template?: ReportTemplateKind;
    vehicleId?: string;
    from?: string;
    to?: string;
    report?: VehicleProfileReport | null;
  }>({ open: false });
  useEffect(()=>{const refresh=()=>setAvatarVersion(Date.now());window.addEventListener("gbos2:profilechange",refresh);return()=>window.removeEventListener("gbos2:profilechange",refresh);},[]);
  useEffect(() => {
    const onFocusVehicle = (event: Event) => {
      const detail = (event as CustomEvent<{ vehicleId?: string; plateNo?: string; regionName?: string }>).detail;
      if (detail?.vehicleId) {
        setUiFocusVehicle({
          vehicleId: detail.vehicleId,
          plateNo: detail.plateNo || detail.vehicleId,
          regionName: detail.regionName,
        });
      }
    };
    window.addEventListener("gbos2:focus-vehicle", onFocusVehicle);
    return () => window.removeEventListener("gbos2:focus-vehicle", onFocusVehicle);
  }, []);
  useEffect(() => {
    const onSelect = (event: Event) => {
      const detail = (event as CustomEvent<{ feature?: "report" | "agent" }>).detail;
      if (detail?.feature === "report") setReportModal({ open: true });
      else if (detail?.feature === "agent") launchAssistant();
    };
    window.addEventListener("gbos2:aibot:select", onSelect);
    return () => window.removeEventListener("gbos2:aibot:select", onSelect);
  }, [launchAssistant]);
  useEffect(() => {
    if (!standaloneAssistant) return;
    const handoff = takeAssistantHandoff();
    if (!handoff) return;
    queueMicrotask(() => {
      setAssistantContext(handoff.context);
      if (handoff.prompt?.trim()) setAiAutoAskRequest({ id: 1, text: handoff.prompt });
    });
  }, [standaloneAssistant]);
  useEffect(() => { document.title = standaloneAssistant ? "G-BOS · AI 对话" : locale === "en" ? "G-BOS · Wisdom Motor Workspace" : "G-BOS · 威驰腾车辆工作台"; }, [locale, standaloneAssistant]);
  const notify = useCallback((message: string) => setNotice(message), []);
  useEffect(() => {
    const closeRepair = () => setRepairDesk(null);
    window.addEventListener("gbos2:session", closeRepair);
    window.addEventListener("gbos2:expired", closeRepair);
    return () => {
      window.removeEventListener("gbos2:session", closeRepair);
      window.removeEventListener("gbos2:expired", closeRepair);
    };
  }, []);

  useEffect(() => {
    let loading: AbortController | undefined;
    /** 登录后刷新受授权的车辆目录；不混入前端固定演示车辆。 */
    async function load(hide = true) {
      loading?.abort();
      const controller = new AbortController();
      loading = controller;
      if(hide)setSessionReady(false);
      setBootstrapError("");
      try {
        const user = await api<AccountIdentity>("/system/user/getInfo", "GET", undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
        if (controller.signal.aborted) return;
        setLevel(accessLevel(user));
        setAccountPermissions(user.permissions || []);
        setSessionReady(true);
        const can=(permission:string)=>(user.permissions||[]).some(value=>value==="*:*:*"||value==="*"||value===permission);
        const endpoint=can("gbos2:monitor:read")?"/gbos2/monitor/query":can("gbos2:asset:read")?"/gbos2/assets/vehicles/query":null;
        const rows = endpoint ? await readVehicleDirectory(endpoint, AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])) : [];
        if (controller.signal.aborted) return;
        vehicles.splice(0,vehicles.length,...rows);
        orgs.splice(0,orgs.length,...new Set(rows.map(row=>row.group)));
        catalogChanged(revision => revision+1);
      } catch (failure) {
        if (controller.signal.aborted) return;
        if(failure instanceof BusinessApiError && (failure.status===0 || failure.status===401))return;
        setBootstrapError(failure instanceof Error && failure.name !== "TimeoutError" ? failure.message : "业务服务响应较慢，请重试");
      }
    }
    const configRequest = new AbortController();
    api<{ enabled: boolean; simulation?:{toDate:string;fromDate:string} }>("/config","GET",undefined,
      AbortSignal.any([configRequest.signal,AbortSignal.timeout(8000)])).then(config => {
      if (configRequest.signal.aborted) return;
      setBusinessSnapshotDate(config.simulation?.toDate||"");
      if (config.enabled) { vehicles.splice(0); orgs.splice(0); }
      setBackendMode(config.enabled);
      setConfigReady(true);
      if (config.enabled) void load();
    }).catch(()=>{if(!configRequest.signal.aborted)setBootstrapError("无法读取工作台配置，请重试");});
    const changed = () => { reportPages.clear(); setShareDraft(null); setReportModal({ open: false }); void load(); };
    const dataChanged=()=>{reportPages.clear();void load(false);};
    window.addEventListener("gbos2:datachange",dataChanged);
    const expired=()=>{loading?.abort();reportPages.clear();setSessionReady(false);setShareDraft(null);setReportModal({open:false});vehicles.splice(0);orgs.splice(0);};
    window.addEventListener("gbos2:expired",expired);
    window.addEventListener("gbos2:session", changed);
    return () => {loading?.abort(); configRequest.abort();window.removeEventListener("gbos2:session", changed);window.removeEventListener("gbos2:expired",expired);window.removeEventListener("gbos2:datachange",dataChanged);};
  }, []);

  useEffect(() => {
    if (standaloneAssistant) return;
    const sync = () => {
      let next = location.hash.slice(1).split("?")[0] || "/index";
      const aliases: Record<string, string> = {
        "/manageCenter/flash-records": "/permission/flash-records",
        "/statement/original-history/running": "/statement/mileage/mile",
        "/statement/original-history/alarm-events": "/base/Irregular",
        "/statement/original-history/offline": "/statement/position/offline",
      };
      const alias = Object.hasOwn(aliases, next) ? aliases[next] : undefined;
      if (alias) {
        const suffix = location.hash.slice(next.length + 1);
        next = alias;
        history.replaceState(history.state, "", "#" + next + suffix);
      }
      setRoute(next);
      if (next !== "/login") setOpened(old => old.some(tab => tab.path === next) ? old : [...old, { path: next, title: routeTitles[next] || "未知页面" }]);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [standaloneAssistant]);

  useEffect(() => {
    if (standaloneAssistant || route !== "/base/Irregular" || !canDispatchOrder) return;
    const { alarmId } = readWorkspaceDrilldown();
    if (!alarmId) return;
    const [tableRoute, query] = location.hash.split("?", 2);
    const params = new URLSearchParams(query);
    params.delete("alarmId");
    history.replaceState(history.state, "", tableRoute + (params.size ? `?${params}` : ""));
    queueMicrotask(() => setRepairDesk({ alarmId }));
  }, [canDispatchOrder, route, standaloneAssistant]);

  useEffect(() => {
    if (!profile) return;
    const close = (event: PointerEvent) => { if (!(event.target as Element).closest(".profile")) setProfile(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setProfile(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
  }, [profile]);

  useEffect(() => { if (!notice) return; const timeout = setTimeout(() => setNotice(""), 3500); return () => clearTimeout(timeout); }, [notice]);

  function navigate(path: string) {
    window.location.assign("#" + path);

    setMobileMenu(false);
  }
  function closeTab(path: string) {
    const remaining = opened.filter(tab => tab.path !== path);
    setOpened(remaining);
    if (route === path) navigate(remaining[remaining.length - 1]?.path || "/index");
  }

  if (backend && !sessionReady && route!=="/login") return <main className="data-page" role="status">{bootstrapError || <Waiting fullscreen/>}{bootstrapError&&<button onClick={()=>window.dispatchEvent(new Event("gbos2:session"))}>{tr("重新加载")}</button>}</main>;
  if (!configReady) return bootstrapError ? <main className="data-page" role="status">{tr(bootstrapError)} <button onClick={()=>location.reload()}>{tr("重新加载")}</button></main> : <Waiting fullscreen/>;
  if (route === "/screen/index") return <VehicleOrganizationContext.Provider value={organizationDirectory}><AccessContext.Provider value={level}><GlobeScreen />{notice && <div className="toast" role="status"><ShieldCheck size={18} />{tr(notice)}</div>}</AccessContext.Provider></VehicleOrganizationContext.Provider>;
  if (route === "/login") return <UnifiedLoginRedirect/>;

  const reportSearchEntries: { template: ReportTemplateKind; title: string; keywords: string }[] = [
    { template: "comprehensive", title: "车辆图文报告生成", keywords: "图文报告 综合深度分析 综合深度体检 图表 导出 PDF" },
    { template: "fault_vcu", title: "VCU 故障情况汇报", keywords: "整车控制器故障汇报 VCU三级故障 故障报告" },
    { template: "fleet_ops", title: "组织总体运行报告", keywords: "车队运行报告 总体运行 组织报表" },
    { template: "regen_trip", title: "能量回收行程 (1 Hz)", keywords: "能量回收报告 再生制动 回收能耗" },
    { template: "vcu_data_quality", title: "整车控制器数据完整性", keywords: "整车数据完整性 数据缺失 VCU报文缺口 DCDC DC/DC" },
  ];

  return <VehicleOrganizationContext.Provider value={organizationDirectory}><AccessContext.Provider value={level}><div className="gbos-app">
    {!standaloneAssistant && <>
    <header className="topbar">
      <ElectricBrand/>
      <button className="mobile-toggle" aria-label={tr("展开导航")} onClick={() => setMobileMenu(!mobileMenu)}><Menu /></button>
      <a className={"v2-top-overview" + (route === "/overview" ? " nav-current" : "")} href="#/overview" onMouseEnter={()=>preloadPage("/overview")} onFocus={()=>preloadPage("/overview")} onClick={() => window.dispatchEvent(new Event("gbos2:overview:enter"))}>{tr("运营概览")}</a>
      <BusinessNavigation navigate={navigate} route={route}/>
      <div className="header-actions">
        <TopbarMorphBot/>
        {canReadOrders && <button className="repair-launch" type="button" aria-label="维修工单"
          title="维修工单" onClick={() => setRepairDesk({})}><ClipboardList size={17} /><span>工单</span></button>}
        <AlarmCenter route={route} navigate={navigate} backend={backend} ready={configReady && (!backend || sessionReady)}/>
        {backend && sessionReady && <DirectMessages shareDraft={shareDraft} triggerRef={messageTrigger}
          onClearShare={() => setShareDraft(null)}
          onOpenReport={report => setReportModal({ open: true, report, vehicleId: report.vehicleId, from: report.from, to: report.to })} />}
        <V2Chrome navigate={navigate} actions={[
          {id:"signal-analysis",title:"信号分析工作台",keywords:"多信号 同步波形 双游标 故障时间轴 事件回放",open:()=>window.open("/signal-analysis","_blank","noopener,noreferrer")},
          ...reportSearchEntries.map(({ template, title, keywords }) => ({
            id: template, title, keywords, open: () => setReportModal({ open: true, template }),
          })),
          { id: "ai-assistant", title: "AI 智能助手", keywords: "AI对话 RAG AI Bot 知识库", open: () => launchAssistant() },
          ...(canReadOrders ? [{ id: "repair-orders", title: "维修工单", keywords: "维修 处置 派单", open: () => setRepairDesk({}) }] : []),
          ...(backend && sessionReady ? [{ id: "messages", title: "用户消息", keywords: "消息 私信 对话 联系人", open: () => messageTrigger.current?.click() }] : []),
        ]}/>
        <div className="profile"><button onClick={() => setProfile(!profile)} aria-label={tr("用户菜单")} aria-expanded={profile}><img src={backend?"/api/profile/avatar?v="+avatarVersion:assets+"avatar.png"} onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=assets+"avatar.png";}} alt={tr("用户头像")} /><MenuMorph open={profile}/></button>{profile && <div className="profile-menu"><a href="#/info/profile" onClick={() => setProfile(false)}>{tr("个人中心")}</a>{level === "admin" && <a href="#/info/habit" onClick={() => setProfile(false)}>{tr("使用习惯")}</a>}</div>}</div>
      </div>
    </header>
    {mobileMenu && <div className="all-menu-panel">{menu.map(section => <section key={section.title}><h3>{tr(section.title)}</h3>{section.groups.flatMap(group => [...(group.items || []), ...(group.subs || []).flatMap(sub => sub.items || [])]).map(item => <button key={item.path} onClick={() => navigate(item.path)}>{tr(item.title)}</button>)}</section>)}</div>}
    <div className="workspace-tabs" role="tablist">{opened.filter(tab => canOpenPage(level, tab.path)).map(tab => <div key={tab.path} className={route === tab.path ? "workspace-tab active" : "workspace-tab"}><button role="tab" aria-selected={route === tab.path} onMouseEnter={()=>preloadPage(tab.path)} onFocus={()=>preloadPage(tab.path)} onClick={() => navigate(tab.path)}>{tab.path!=="/index" && <TabIcon path={tab.path}/ >}{tr(tab.title)}</button>{tab.path !== "/index" && <button aria-label={tr(`关闭${tab.title}`)} onClick={() => closeTab(tab.path)}><X size={12} /></button>}</div>)}<button className="tabs-grid" title={tr("打开所有业务导航")} onClick={() => setMobileMenu(!mobileMenu)}><Grid2X2 size={18} /></button></div>
    <div className="route-workspace" key={route}>{canOpenPage(level, route) ? renderRoute(route, notify, {
      onNavigate: navigate,
      onOpenReport: vehicleId => setReportModal({ open: true, vehicleId }),
      onAskAi: launchAssistant,
      onOpenRepair: canDispatchOrder ? openRepairAlarm : undefined,
    }) : <main className="data-page"><section className="data-card not-found"><h2>{tr("此功能暂未开放")}</h2><p>{tr("当前身份仅可使用已授权入口。组织和角色细分将后续规划。")}</p><a href="#/index">{tr("返回监控中心")}</a></section></main>}</div>
    </>}
    {canReadOrders && repairDesk && <RepairWorkOrderDesk key={repairDesk.alarmId || "queue"}
      permissions={accountPermissions} alarmId={repairDesk.alarmId} vehicles={mergeOrganizationFleet(vehicles, organizationDirectory.directory)}
      onClose={() => setRepairDesk(null)}
      onAskAgent={launchAssistant} />}
    {reportModal.open && <VehicleVisualReportModal
      key={`${reportModal.open}-${reportModal.template || ""}-${reportModal.vehicleId || ""}-${reportModal.from || ""}-${reportModal.to || ""}-${reportModal.report?.generatedAt || ""}`}
      open={reportModal.open}
      vehicles={mergeOrganizationFleet(vehicles, organizationDirectory.directory)}
      initialVehicleId={reportModal.vehicleId}
      initialFrom={reportModal.from}
      initialTo={reportModal.to}
      initialReport={reportModal.report}
      initialTemplate={reportModal.template}
      onShare={backend && sessionReady ? setShareDraft : undefined}
      onClose={() => setReportModal({ open: false })}
      notify={notify}
      onOpenRepair={canDispatchOrder ? alarmId => openWorkspaceTab("/base/Irregular", { alarmId }) : undefined}
      onAskAi={launchAssistant}
      onNavigateWorkspace={({ path, ...filters }) => openWorkspaceTab(path, filters)}
    />}
    {standaloneAssistant && <AiAssistantDrawer
      open
      standalone
      navigate={openWorkspaceTab}
      pageContext={assistantContext}
      headerExtras={backend && sessionReady ? <DirectMessages shareDraft={shareDraft}
        onClearShare={() => setShareDraft(null)}
        onOpenReport={report => setReportModal({ open: true, report, vehicleId: report.vehicleId, from: report.from, to: report.to })} /> : undefined}
      autoAskRequest={aiAutoAskRequest}
      onOpenRepair={canDispatchOrder ? openRepairAlarm : undefined}
      onConsumeAutoAsk={() => setAiAutoAskRequest(null)}
      onShareReply={backend && sessionReady ? setShareDraft : undefined}
      onOpenReport={params => {
        setReportModal({ open: true, ...params });
      }}
    />}
    {notice && <div className="toast" role="status"><ShieldCheck size={18} />{tr(notice)}</div>}
  </div></AccessContext.Provider></VehicleOrganizationContext.Provider>;
}

function TabIcon({path}:{path:string}) {
  useLocale(); const Icon=path.includes("photo")?Camera:path.includes("video")?Video:path.includes("message")?MessageSquare:path.includes("playline")?HistoryIcon:path.includes("vehicles")?Bus:path.includes("permission/user")?Users:path.includes("dept")?Building2:path.includes("statement")?FileChartColumn:path.includes("Irregular")?Bell:path.includes("dbc")?ClipboardList:Gauge; return <Icon size={20}/>; }
const HistoryIcon = Video;
function renderRoute(
  path: string,
  notify: (message: string) => void,
  bridge?: {
    onNavigate: (target: string) => void;
    onOpenReport: (vehicleId: string) => void;
    onAskAi: (prompt: string) => void;
    onOpenRepair?: (alarmId: string) => void;
  },
) {
  switch (path) {
    case "/overview": return <Overview />;
    case "/index": return <Monitoring notify={notify} bridge={bridge} />;
    case "/base/Irregular": return <AlarmPage notify={notify} onOpenRepair={bridge?.onOpenRepair} />;
    case "/history/playline": return <PlaybackPage notify={notify} />;
    case "/history/video": return <MediaHistoryPage kind="video" />;
    case "/history/photo": return <PhotoHistoryPage notify={notify} />;
    case "/history/message": return <MessageHistoryPage notify={notify} />;
    case "/base/energyManage/energyConsume": return <EnergyConsumePage notify={notify} />;
    case "/base/energyManage/ecStatistics": return <EnergyAnalysisPage notify={notify} />;
    case "/base/energyManage/airUsage": return <AirUsagePage notify={notify} />;
    case "/base/energyManage/acTemperature": return <AcTemperaturePage notify={notify} />;
    case "/base/chargeManage/chargeRecord": return <ChargeRecordPage notify={notify} />;
    case "/base/maintenance/MainRecord": return <MaintenancePage kind="maintain" notify={notify} />;
    case "/base/maintenance/inspection": return <MaintenancePage kind="inspection" notify={notify} />;
    case "/base/maintenance/insurance": return <MaintenancePage kind="insurance" notify={notify} />;
    case "/base/maintenance/expireSetting": return <ExpireSettingPage notify={notify} />;
    case "/base/maintenance/expireQuery": return <ExpireQueryPage notify={notify} />;
    case "/base/fault/FaultQuery": return <FaultPage notify={notify} />;
    case "/statement/position/offline": return <OfflineStatPage notify={notify} />;
    case "/statement/original-history/sync": return <OriginalSyncPage />;
    case "/statement/mileage/today": return <TodayMileagePage notify={notify} />;
    case "/statement/mileage/mile": return <MileageStatPage notify={notify} />;
    case "/statement/alarm/lmproper": return <AlarmStatPage notify={notify} />;
    case "/statement/vehicle/statement_menu_driving_behavior_rating": return <DrivingScorePage notify={notify} />;
    case "/manageCenter/vehicles": return <VehicleManagePage notify={notify} />;
    case "/manageCenter/terminal": return <TerminalManagePage notify={notify} />;
    case "/permission/flash-records": return <FlashRecordsPage notify={notify} />;
    case "/permission/firmwares": return <FirmwareLibraryPage notify={notify} />;
    case "/permission/support-tickets": return <SupportTicketDesk notify={notify} />;
    case "/manageCenter/emp": return <EmpManagePage notify={notify} />;
    case "/manageCenter/fence": return <FencePage notify={notify} />;
    case "/manageCenter/ruleManage/vehicle": return <VehicleSettingPage notify={notify} />;
    case "/manageCenter/ruleManage/event": return <AlarmSettingPage notify={notify} />;
    case "/manageCenter/ruleManage/platform": return <PlatformRulePage notify={notify} />;
    case "/manageCenter/dbc/DbcInstruction": return <InstructionPage notify={notify} />;
    case "/manageCenter/dbc/dbcProtocol/dbcVersion": return <ProtocolVersionPage notify={notify} />;
    case "/manageCenter/dbc/dbcProtocol/DbcResolutionProtocol": return <ResolutionPage notify={notify} />;
    case "/manageCenter/dbc/dbcProtocol/DbcFilterProtocol": return <FilterProtocolPage notify={notify} />;
    case "/manageCenter/dbc/dbcLog/CmdLog": return <CmdLogPage notify={notify} />;
    case "/manageCenter/dbc/dbcLog/VerLog": return <VerLogPage notify={notify} />;
    case "/manageCenter/dbc/deviceFileManage": return <CanUploadPage notify={notify} />;
    case "/permission/user": return <AccountPage notify={notify} />;
    case "/permission/dept": return <DeptPage notify={notify} />;
    case "/permission/user/applications": return <AccountApplicationsPage notify={notify} />;
    case "/info/profile": return <ProfilePage notify={notify} />;
    case "/info/habit": return <HabitPage notify={notify} />;
    default:
      if (path.startsWith("/screen/dbcDataQuery/") && routeTitles[path]) return <DbcQueryPage path={path} notify={notify} />;
      return <main className="data-page"><section className="data-card not-found"><h2>{tr("页面未找到")}</h2><p>{tr("路由 ")}{tr(path)}{tr(" 不在本地克隆范围内。")}</p><a className="primary" href="#/index">{tr("返回监控中心")}</a></section></main>;
  }
}

function Monitoring({
  notify,
  bridge,
}: {
  notify: (text: string) => void;
  bridge?: {
    onNavigate: (target: string) => void;
    onOpenReport: (vehicleId: string) => void;
    onAskAi: (prompt: string) => void;
  };
}) {
  useLocale();
  const backend=useBackendMode();
  const writable = useAccess() === "admin";
  const [fleet, setFleet] = useState(() => [...vehicles]);
  const [pollWarning, setPollWarning] = useState(false);
  const [region] = useState(() => new URLSearchParams(location.hash.split("?")[1]).get("region"));
  const [requestedVehicle] = useState(() => new URLSearchParams(location.hash.split("?")[1]).get("vehicle"));
  const initialSelection = useRef(vehicles.length > 0);
  const focusedFromLink = useRef(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>(() =>
    fleet.filter(vehicle => requestedVehicle ? vehicle.id === requestedVehicle : !region || vehicle.regionId === region).map(vehicle => vehicle.id)
  );
  const [treeTab, setTreeTab] = useState<"organization" | "favorites" | "personal">("organization");
  const [status, setStatus] = useState("");
  const [groupExpansion, setGroupExpansion] = useState(() => new Map<string, boolean>());
  const { directory, error: directoryError, refresh: refreshDirectory } = useVehicleOrganizations();
  const [favorites, setFavorites] = useState<string[]>(()=>fleet.filter(v=>v.favorite).map(v=>v.id)); const [video, setVideo] = useState(false); const [size, setSize] = useState(""); const [sidebar, setSidebar] = useState(true);
  const [detailId, setDetailId] = useState<string | null>(null); const [setting, setSetting] = useState(false); const [showTerminal, setShowTerminal] = useState(true);
  const setDetail = (vehicle: Vehicle | null) => setDetailId(vehicle?.id ?? null);
  const [mapFocus, setMapFocus] = useState<{ id: string }>();
  const refreshRequest = useRef<() => void>(() => {});
  /** 收藏和分组由服务端按当前用户持久化，保存失败时保留原状态。 */
  async function preference(v:Vehicle, favorite:boolean, group=v.customGroup||"") {
    try {
      if(backend)await api(`/gbos2/monitor/vehicles/${v.id}/preference`,"PUT",{favorite,group});
      setFleet(old=>old.map(vehicle=>vehicle.id===v.id?{...vehicle,favorite,customGroup:group}:vehicle));
      setFavorites(old=>favorite?[...new Set([...old,v.id])]:old.filter(id=>id!==v.id));
      notify("车辆偏好已保存");
    } catch(failure){notify(failure instanceof Error?failure.message:"保存失败");}
  }
  const focusVehicle = useCallback((vehicle: Vehicle) => {
    setSelected(old => old.includes(vehicle.id) ? old : [...old,vehicle.id]);
    window.dispatchEvent(
      new CustomEvent("gbos2:focus-vehicle", {
        detail: { vehicleId: vehicle.id, plateNo: vehicle.name, regionName: monitorVehicleGroup(vehicle) },
      }),
    );
    if (!Number.isFinite(vehicle.longitude) || !Number.isFinite(vehicle.latitude)) {
      notify("该车辆暂无有效定位"); return;
    }
    setVideo(false);
    setMapFocus({id:vehicle.id});
  }, [notify]);
  const refresh = () => refreshRequest.current();
  useEffect(() => {
    if (!backend) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let inFlight = false;
    const poll = async () => {
      if (inFlight || controller.signal.aborted) return;
      clearTimeout(timer);
      inFlight = true;
      try {
        const rows = await readVehicleDirectory("/gbos2/monitor/query",
          AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
        if (controller.signal.aborted) return;
        setFleet(rows);
        setFavorites(rows.filter(vehicle=>vehicle.favorite).map(vehicle=>vehicle.id));
        if (!initialSelection.current) {
          setSelected(rows.filter(vehicle => requestedVehicle ? vehicle.id === requestedVehicle : !region || vehicle.regionId === region).map(vehicle => vehicle.id));
          initialSelection.current = true;
        }
        // 链接指定车辆时在数据到达的回调里触发地图聚焦，避免在 effect 中同步 setState。
        const requested = requestedVehicle && !focusedFromLink.current ? rows.find(vehicle => vehicle.id === requestedVehicle) : undefined;
        if (requested) { focusedFromLink.current = true; focusVehicle(requested); }
        setPollWarning(false);
      } catch {
        if (!controller.signal.aborted) setPollWarning(true);
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) timer = setTimeout(()=>{void poll();},document.hidden?15000:monitorRefreshMs);
      }
    };
    const reload = () => { void poll(); };
    refreshRequest.current = reload;
    reload();
    document.addEventListener("visibilitychange", reload);
    return () => {
      controller.abort(); clearTimeout(timer);
      document.removeEventListener("visibilitychange",reload);
      refreshRequest.current = () => {};
    };
  },[backend, region, requestedVehicle, focusVehicle]);
  const allVehicles = useMemo(() => mergeOrganizationFleet(fleet, directory), [fleet, directory]);
  const byId = useMemo(() => new Map(allVehicles.map(vehicle => [vehicle.id, vehicle])), [allVehicles]);
  const detail = detailId ? byId.get(detailId) : undefined;
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const pathsByVehicle = useMemo(() => {
    const paths = new Map(organizationPaths(buildOrganizationTree(directory)).map(({ node, path }) => [node.organization.id, path]));
    return new Map((directory?.vehicles ?? []).map(vehicle => [vehicle.id, paths.get(vehicle.organizationId) ?? ""]));
  }, [directory]);
  const searchTerm = search.trim().toLocaleLowerCase();
  const isOnline = (vehicle: Vehicle) => !["离线", "未知"].includes(vehicle.status);
  const filtered = allVehicles.filter(vehicle => {
    const fields = [vehicle.name, vehicle.terminal, vehicle.selfNo, vehicle.importedTerminal, pathsByVehicle.get(vehicle.id)];
    return (!searchTerm || fields.some(value => value?.toLocaleLowerCase().includes(searchTerm))) &&
      (!status || (status === "在线" ? isOnline(vehicle) : vehicle.status === status)) &&
      (treeTab !== "favorites" || favoriteIds.has(vehicle.id));
  });
  const showFilter = Boolean(searchTerm || status || treeTab === "favorites");
  const filteredIds = new Set(filtered.map(vehicle => vehicle.id));
  const tree = treeTab === "personal"
    ? buildMonitorGroupTree(filtered, vehicle => vehicle.customGroup || "未分组")
    : backend ? buildOrganizationTree(directory && { ...directory, vehicles: directory.vehicles.filter(vehicle => filteredIds.has(vehicle.id)) },
        true, showFilter)
      : buildMonitorGroupTree(filtered);
  const picked = allVehicles.filter(vehicle => selectedIds.has(vehicle.id));
  function toggleVehicles(ids: string[], checked: boolean) {
    const target = new Set(ids);
    setSelected(old => checked ? [...new Set([...old, ...ids])] : old.filter(id => !target.has(id)));
  }
  function vehicleRow(id: string) {
    const vehicle = byId.get(id);
    if (!vehicle) return null;
    return <div className="vehicle-row" key={id}>
      <input type="checkbox" aria-label={tr("选择" + vehicle.name)} checked={selectedIds.has(id)}
        onChange={event => toggleVehicles([id], event.target.checked)} />
      <button className="vehicle-label" aria-pressed={mapFocus?.id === id} onClick={() => focusVehicle(vehicle)}>
        <Bus size={21} className={isOnline(vehicle) ? "" : "offline"} />
        <span>{tr(vehicle.name)}<small> [ {showTerminal && vehicle.terminal && tr(`终端号:${vehicle.terminal}　`)}SOC:{tr(vehicle.soc ?? "—")}{tr("%　在用 ]")}</small></span>
      </button>
      <button type="button" disabled={!writable} className={favoriteIds.has(id) ? "favorite selected" : "favorite"}
        aria-label={tr("收藏" + vehicle.name)} aria-pressed={favoriteIds.has(id)} onClick={() => void preference(vehicle, !favoriteIds.has(id))}><Star size={13} /></button>
    </div>;
  }

  const company = directory?.organizations.filter(organization => organization.parentId === "0") ?? [];
  const rootName = company.length === 1 ? company[0].name : (backend && directory ? "全部车辆" : "威驰腾");
  const canUseCompanyRoot = backend && treeTab !== "personal" && company.length === 1 && tree.length === 1 &&
    tree[0].organization.id === company[0].id;
  const root: OrganizationNode = canUseCompanyRoot ? tree[0] : {
    organization: { id: "monitor-root", name: rootName, parentId: "0" },
    children: tree, vehicleIds: [], vehicleCount: filtered.length,
  };
  const loadingDirectory = backend && !directory && treeTab !== "personal";
  const tabs = [
    { id: "organization", label: "全部", icon: Grid2X2 },
    { id: "favorites", label: "收藏", icon: Star },
    { id: "personal", label: "分组", icon: Folder },
  ] as const;

  function group(node: OrganizationNode, parentPath = "", isRoot = false) {
    const { id, name } = node.organization;
    const path = parentPath ? parentPath + " / " + name : name;
    const memberIds = collectOrganizationVehicles(node);
    const selectedCount = memberIds.filter(vehicleId => selectedIds.has(vehicleId)).length;
    const hasContents = node.children.length > 0 || node.vehicleIds.length > 0;
    const openByDefault = isRoot || (requestedVehicle !== null && memberIds.includes(requestedVehicle));
    const open = Boolean(searchTerm) || (groupExpansion.get(id) ?? openByDefault);
    const label = tr("选择 " + path + " 的车辆");
    const toggleGroup = () => setGroupExpansion(previous => new Map(previous).set(id, !open));
    return <div key={id} role="treeitem" aria-label={name} aria-expanded={hasContents ? open : undefined} className={isRoot ? undefined : "subgroup"}>
      <div className="group-row">
        <button type="button" aria-label={tr((open ? "收起 " : "展开 ") + path)} aria-expanded={hasContents ? open : undefined}
          disabled={!hasContents} onClick={toggleGroup}>{open && hasContents ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
        <input type="checkbox" aria-label={isRoot ? tr("选择全部车辆") : label} disabled={!memberIds.length}
          checked={memberIds.length > 0 && selectedCount === memberIds.length}
          ref={input => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < memberIds.length; }}
          onChange={event => toggleVehicles(memberIds, event.target.checked)} />
        <Folder size={17} className="folder" />
        <button type="button" title={path} disabled={!hasContents} onClick={toggleGroup}>
          {tr(name)}<span>{isRoot ? `(${allVehicles.filter(isOnline).length}/${allVehicles.length})` : `(${node.vehicleCount})`}</span>
        </button>
      </div>
      {open && hasContents && <div role="group">
        {node.children.map(child => group(child, path))}
        {node.vehicleIds.map(vehicleRow)}
      </div>}
    </div>;
  }

  return <main className={"monitoring " + (sidebar ? "" : "sidebar-hidden")}>
    {sidebar && <aside className="vehicle-panel">
      <div className="blue-tabs" role="tablist" aria-label={tr("车辆列表视图")}>
        {tabs.map(({ id, label, icon: Icon }) => <button type="button" role="tab" key={id} aria-selected={treeTab === id}
          className={treeTab === id ? "active" : ""} onClick={() => setTreeTab(id)}><Icon size={id === "personal" ? 16 : 17} />{tr(label)}</button>)}
      </div>
      <div className="status-filters">
        {["在线", "行驶", "ACC开"].map((label, index) => <button type="button" className={"status-" + index + (status === label ? " chosen" : "")}
          key={label} aria-pressed={status === label} onClick={() => setStatus(status === label ? "" : label)}>
          {tr(label)}({allVehicles.filter(vehicle => label === "在线" ? isOnline(vehicle) : vehicle.status === label).length})
        </button>)}
      </div>
      <div className="vehicle-search">
        <Search size={14} />
        <input aria-label={tr("搜索车辆")} placeholder={tr("请选择车辆")} value={search} onChange={event => setSearch(event.target.value)} />
        <button type="button" className="primary" aria-label={tr("刷新车辆")} onClick={() => {
          if (backend) { refresh(); refreshDirectory(); }
          else notify("演示车辆列表已刷新");
        }}><RotateCw size={17} /></button>
        <button type="button" className="primary" aria-label={tr("车辆树设置")} aria-expanded={setting} onClick={() => setSetting(!setting)}><Settings size={17} /></button>
      </div>
      {setting && <label className="tree-settings"><input type="checkbox" checked={showTerminal} onChange={event => setShowTerminal(event.target.checked)} />{tr("显示终端号")}</label>}
      <div className="vehicle-tree" role="tree" aria-label={tr(treeTab === "personal" ? "个人分组" : "车辆组织")}>
        {treeTab !== "personal" && directoryError && <div className="no-vehicles" role="alert">{directoryError}</div>}
        {loadingDirectory && !directoryError ? <div className="no-vehicles" role="status">{tr("正在读取车辆组织…")}</div> : group(root, "", true)}
        {!loadingDirectory && !filtered.length && <div className="no-vehicles">{tr(treeTab === "favorites" ? "暂无匹配的收藏车辆" : "没有匹配的车辆")}</div>}
      </div>
      <div className="tree-footer" role="status">{tr(backend ? (pollWarning ? "刷新较慢，保留上次数据" : "车辆状态自动刷新") : "本地演示数据")} · {tr(allVehicles.length)}{tr(" 辆车")}</div>
    </aside>}
    <button className="sidebar-handle" aria-label={tr(sidebar ? "收起车辆树" : "展开车辆树")} onClick={() => setSidebar(!sidebar)}>{sidebar ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}</button>
    <section className={"map-panel " + size}><div className="blue-tabs map-tabs"><button className={!video ? "active" : ""} onClick={() => setVideo(false)}><MapIcon size={17} />{tr("地图模式")}</button><button className={video ? "active" : ""} onClick={() => setVideo(true)}><Video size={17} />{tr("视频模式")}</button><div className="map-expand"><button onClick={() => setSize(size === "map-expanded" ? "" : "map-expanded")}><Maximize size={14} />{tr(size === "map-expanded" ? "地图还原" : "地图展开")}</button><span>|</span><button onClick={() => setSize(size === "table-expanded" ? "" : "table-expanded")}><Grid2X2 size={14} />{tr(size === "table-expanded" ? "表格还原" : "表格展开")}</button></div></div>
      <div className="map-view">{video ? <div className="video-grid">{[0, 1, 2, 3].map(i => <div key={i}><Video size={32} /><span>{picked[i] ? `${picked[i].name} · 未连接视频设备` : "请选择车辆查看视频"}</span></div>)}</div> : <MonitorMap vehicles={picked} focus={mapFocus} onFocusPin={v => setMapFocus({ id: v.id })} onSelect={setDetail} notify={notify} />}</div>
      <div className="vehicle-table"><table><thead><tr>{["序号", "车辆", "车辆状态", "定位时间", "行驶速度(km/h)", "地理位置"].map(s => <th title={fullText(s)} key={s}>{tr(s)}</th>)}</tr></thead><tbody>{picked.map((v, i) => <tr key={v.id} onClick={() => setDetail(v)} tabIndex={0} onKeyDown={e => { if (e.key === "Enter") setDetail(v); }}><td>{tv(i + 1)}</td><td className="link-text">{tv(v.name)}</td><td><span className={v.status === "离线" ? "offline" : "online"}>{tv(v.status)}</span></td><td>{tv(backend?(v.recordedAt?beijingTime(v.recordedAt):"—"):"演示快照")}</td><td>{tv(v.speed==null?"—":v.speed.toFixed(1))}</td><td>{tv(backend?(v.longitude==null?"未知":`${v.longitude.toFixed(6)}, ${v.latitude?.toFixed(6)}`):`演示点位 ${i+1}`)}</td></tr>)}</tbody></table>{!picked.length && <div className="empty-table">{tr("暂无数据")}</div>}</div>
    </section>
    {detail && (
      <VehicleDetailModal
        key={`${detail.id}-${detail.customGroup || ""}`}
        vehicle={detail}
        backend={backend}
        writable={writable}
        favorited={favorites.includes(detail.id)}
        onClose={() => setDetail(null)}
        onSavePreference={preference}
        onFocusMap={focusVehicle}
        onOpenReport={vid => bridge?.onOpenReport(vid)}
        onAskAi={prompt => bridge?.onAskAi(prompt)}
        onNavigate={target => bridge?.onNavigate(target)}
        notify={notify}
      />
    )}
  </main>;
}

function AlarmPage({ notify, onOpenRepair }: { notify: (text: string) => void; onOpenRepair?: (alarmId: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [more, setMore] = useState(false); const [distribution, setDistribution] = useState(true); const [data, setData] = useState(true); const [searched, setSearched] = useState(false);
  function exportCsv() { const url = URL.createObjectURL(new Blob(["\ufeff车辆,组织名称,报警类型,处理状态\n"], { type: "text/csv;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = "报警数据-演示.csv"; a.click(); URL.revokeObjectURL(url); }
  if(backend)return <BackendAlarm notify={notify} onOpenRepair={onOpenRepair}/>;
  return <main className="alarm-page"><form className="alarm-filters" onSubmit={e => { e.preventDefault(); setSearched(true); notify("查询完成，演示数据为空"); }} onReset={() => setSearched(false)}><label>{tr("日期 ")}<input type="date" defaultValue="2026-10-28" aria-label={tr("开始日期")} /> ~ <input type="date" defaultValue="2026-10-28" aria-label={tr("结束日期")} /></label><label>{tr("车辆 ")}<select defaultValue=""><option value="">{tr("请选择车辆")}</option>{vehicles.map(v => <option value={v.name} key={v.id}>{v.name}</option>)}</select></label><label>{tr("处理状态 ")}<select><option value={"全部"}>{tr("全部")}</option><option value={"未处理"}>{tr("未处理")}</option><option value={"已处理"}>{tr("已处理")}</option></select></label><label>{tr("报警类型 ")}<input placeholder={tr("请选择报警类型")} /></label><label>{tr("处理方式 ")}<select><option value={"全部"}>{tr("全部")}</option><option value={"人工处理"}>{tr("人工处理")}</option><option value={"自动处理"}>{tr("自动处理")}</option></select></label>{more && <label>{tr("报警等级 ")}<select><option value={"全部"}>{tr("全部")}</option><option value={"一级"}>{tr("一级")}</option><option value={"二级"}>{tr("二级")}</option><option value={"三级"}>{tr("三级")}</option></select></label>}<div className="filter-buttons"><MotionButton kind="query" className="primary"/><MotionButton kind="reset" type="reset"/><button type="button" onClick={() => setMore(!more)}>{tr(more ? "收起" : "展开")}<ChevronDown size={12} /></button></div></form><section className="alarm-section"><button className="section-title" onClick={() => setDistribution(!distribution)}><ShieldCheck size={24} />{tr("不规范报警分布")}<ChevronDown size={15} /></button>{distribution && <div className="empty-chart"><div className="empty-box">◇</div><span>{tr(searched ? "当前筛选下数据为空" : "数据为空")}</span></div>}</section><section className="alarm-section"><button className="section-title" onClick={() => setData(!data)}><ShieldCheck size={24} />{tr("不规范报警数据")}<ChevronDown size={15} /></button>{data && <><div className="export-bar"><MotionButton kind="export" onClick={exportCsv}/><span>{tr("本地演示 · 共 0 条")}</span></div><div className="alarm-table"><table><thead><tr>{["车辆", "组织名称", "报警类型", "报警等级", "车速(km/h)", "报警描述", "报警来源", "风险级别", "报警开始时间", "持续时长", "处理状态", "操作"].map(s => <th title={fullText(s)} key={s}>{tr(s)}</th>)}</tr></thead></table><div className="empty-table">{tr("暂无数据")}</div></div></>}</section></main>;
}

/** 兼容旧Hash登录入口，统一进入公开登录页。 */
function UnifiedLoginRedirect(){
  useLocale();useEffect(()=>{window.location.replace("/login");},[]);return <Waiting label="正在进入登录页"/>;}
