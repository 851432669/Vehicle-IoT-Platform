"use client";
import { useSyncExternalStore } from "react";
import type { DemoRow } from "./data";
import { reportPages } from "./report-cache";

export type BusinessPage = { rows: DemoRow[]; total: number; page: number; pageSize: number; summary?: Record<string, unknown> };
export type BusinessQuery = { page: number; pageSize: number; filters: Record<string, string> };
let enabled = false;
let sessionVersion = 0;
const subscribers = new Set<() => void>();
let departmentChoices: Record<string, unknown>[] = [];
let roleChoices: Record<string, unknown>[] = [];

/** 后端模式由运行时配置决定，配置失败不自动把服务端错误伪装为模拟成功。 */
export function setBackendMode(value: boolean) { if (enabled !== value) reportPages.clear(); enabled = value; subscribers.forEach(listener => listener()); }
/** React订阅运行时模式，确保异步读取配置后所有表格重新取数。 */
export function useBackendMode() { return useSyncExternalStore(listener => { subscribers.add(listener); return () => { subscribers.delete(listener); }; }, () => enabled, () => false); }
/** 使登录/退出前尚未结束的请求失效，防止跨账号晚到结果污染页面。 */
export function changeSession() { sessionVersion++; reportPages.clear(); departmentChoices=[]; roleChoices=[]; window.dispatchEvent(new Event("gbos2:session")); }
/** 请求边界保留状态码，区分登录失效、会话切换和业务失败。 */
export class BusinessApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
/** 统一解析框架R和领域错误，仅在传输边界处理错误，不在每层重复包装。 */
export async function api<T>(path: string, method = "GET", payload?: unknown, signal?: AbortSignal): Promise<T> {
  const value = await apiEnvelope<{ data: T }>(path, method, payload, signal);
  return value.data;
}
/** 框架分页的rows/total位于顶层，统一保留完整信封供适配层读取。 */
async function apiEnvelope<T>(path: string, method = "GET", payload?: unknown, signal?: AbortSignal): Promise<T> {
  const version = sessionVersion;
  const headers = new Headers(payload instanceof FormData ? {} : { "Content-Type": "application/json" });
  const response = await fetch((path === "/accounts" || path.startsWith("/accounts/") || path.startsWith("/accounts?") ? "/api" : "/api/gbos") + path, { method, headers, body: payload === undefined ? undefined : payload instanceof FormData ? payload : JSON.stringify(payload), credentials: "same-origin", cache: "no-store", signal });
  const value = await response.json().catch(error => {
    signal?.throwIfAborted();
    if (response.ok) throw error;
    return { code: response.status, message: `请求未完成（${response.status}）` };
  });
  if (version !== sessionVersion) throw new BusinessApiError("会话已变化，请重新操作", 0);
  if (response.status === 401 || value.code === 401) {
    sessionVersion++;
    reportPages.clear();
    window.dispatchEvent(new Event("gbos2:expired"));
    if (window.location.pathname !== "/desktop-sync") window.location.assign("/login");
  }
  if (response.status === 403 || value.code === 403) reportPages.clear();
  if (!response.ok || value.code !== 200) throw new BusinessApiError(value.message || value.msg || `请求未完成（${response.status}）`, response.status === 200 ? Number(value.code) : response.status);
  // POST查询不算写操作；真正操作成功后使报表快照失效。
  if (method !== "GET" && method !== "HEAD" && !path.split("?")[0].endsWith("/query")) reportPages.clear();
  return value as T;
}

/** 页面标题映射到领域接口；纯客户端动作不额外创建端点。 */
export function featureEndpoint(title: string): string | undefined {
  const endpoints: Record<string, string> = {
    报警管理: "/gbos2/events",
    原站运行统计: "/gbos2/original-history/running", 原站报警明细: "/gbos2/original-history/alarm-events",
    原站在离线快照: "/gbos2/original-history/offline",
    车辆管理: "/gbos2/assets/vehicles", 终端管理: "/gbos2/assets/terminals", 人员管理: "/gbos2/assets/employees",
    烧录记录: "/gbos2/flash-records",
    维保记录: "/gbos2/maintenance/maintain", 年检记录: "/gbos2/maintenance/inspection", 保险记录: "/gbos2/maintenance/insurance",
    车辆能耗: "/gbos2/reports/energy", 能耗分析: "/gbos2/reports/energy-analysis", 空调使用统计: "/gbos2/reports/air-usage", 空调温度监控: "/gbos2/reports/ac-temperature", 充电记录: "/gbos2/reports/charge", 新能源故障: "/gbos2/reports/fault",
    在离线统计: "/gbos2/reports/offline", 今日里程: "/gbos2/reports/today", 运行统计: "/gbos2/reports/running", 报警统计分析: "/gbos2/reports/alarm-stat", 驾驶评分: "/gbos2/reports/driving",
    到期提醒设置: "/gbos2/rules/reminder/reminder", 到期提醒查询: "/gbos2/rules/reminders",
    车辆: "/gbos2/rules/vehicle/vehicle", 报警规则: "/gbos2/rules/platform/报警规则", 超速: "/gbos2/rules/platform/超速", 疲劳驾驶: "/gbos2/rules/platform/疲劳驾驶",
    协议版本: "/gbos2/protocols/version", 解析规则: "/gbos2/protocols/resolution", 采集规则: "/gbos2/protocols/collection",
    指令下发日志: "/gbos2/commands", 版本更新日志: "/gbos2/commands/version-log", 消息查询: "/gbos2/commands?type=MESSAGE", CAN报文上传: "/gbos2/media/CAN", 照片查询: "/gbos2/media/PHOTO", 录像文件: "/gbos2/media/VIDEO",
    账号管理: "/accounts", 用户管理: "/system/user", 角色管理: "/system/role", 组织管理: "/system/dept",
  };
  if (title.startsWith("报警设置")) return "/gbos2/rules/alarm/" + encodeURIComponent(title.includes("故障") ? "fault" : "alarm");
  const signals: Record<string, string> = { 整车控制器: "vehicleControlUnit", 驱动电机: "DrivingMotor", 动力电池: "PowerBattery", 灭火器: "Extinguisher", 氢燃料: "HydrogenFuel", 热管理: "ThermalManagement", APU: "RangeExtenders", 充电: "SingleCharge", 发动机系统: "EngineSystem", 后处理系统: "EngineSystemData", 变速箱: "TransmissionSystem", ECAS: "Ecas", AEBS: "Aebs", 组合仪表: "InstrumentSystem", TPMS: "TirePressure", 空调系统: "Air" };
  return endpoints[title] || (signals[title] ? "/gbos2/telemetry/signals/" + signals[title] : undefined);
}

/** 先分离查询参数再拼接动作路径，避免消息类型参数落在错误位置。 */
export function actionPath(endpoint: string, action: string) { const [path, query] = endpoint.split("?"); return path + action + (query ? "?" + query : ""); }

/** 拉取所有筛选页用于明确的小批量导出，超限不静默截断。 */
export async function exportAll(endpoint: string, filters: Record<string, string>): Promise<DemoRow[]> {
  const first = await queryPage(endpoint, { page: 1, pageSize: 200, filters });
  if (first.total > 5000) throw new Error("导出最多5000条，请缩小筛选范围");
  const rows = [...first.rows];
  for (let page = 2; (page - 1) * 200 < first.total; page++) rows.push(...(await queryPage(endpoint, { page, pageSize: 200, filters })).rows);
  return rows;
}

/** 3008显示字段与业务字段映射集中在适配层，不改变原版表格结构。 */
export async function queryPage(endpoint: string, query: BusinessQuery, signal?: AbortSignal): Promise<BusinessPage> {
  if (endpoint === "/gbos2/flash-records") {
    const { page, pageSize, filters } = query;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    for (const [field, key] of [["账号", "account"], ["时间:from", "from"], ["时间:to", "to"]]) {
      if (filters[field]) params.set(key, filters[field]);
    }
    const data = await api<{ rows: FlashRecordRow[]; total: number; page: number; pageSize: number }>(
      endpoint + "?" + params, "GET", undefined, signal
    );
    return { ...data, rows: data.rows.map((row, index) => ({
      _id: row.operator + ":" + row.eventId,
      序号: (data.page - 1) * data.pageSize + index + 1,
      操作账号: row.operator, 开始时间: row.startedAt,
      "设备 UID": row.deviceUid, 固件文件: row.firmwareName,
      固件版本: row.firmwareVersion ?? "", 结果: flashResults[row.result] ?? row.result,
      "耗时（秒）": row.durationSeconds ?? "", 失败原因: row.errorMessage ?? "",
      _firmwareSha256: row.firmwareSha256,
    })) };
  }
  const filters = { ...query.filters };
  const { vehicles } = await import("./data");
  const selected = vehicles.find(vehicle => vehicle.name === filters.车辆);
  if (selected) { filters.vehicleId = selected.id; delete filters.车辆; }
  if (endpoint === "/accounts") {
    const parameters = new URLSearchParams({ pageNum: String(query.page), pageSize: String(query.pageSize) });
    if (filters.用户名称) parameters.set("userName", filters.用户名称);
    if (filters.状态) parameters.set("status", filters.状态 === "正常" ? "0" : "1");
    const result = await api<{rows: DemoRow[]; total: number}>("/accounts?" + parameters, "GET", undefined, signal);
    return {...result, page: query.page, pageSize: query.pageSize};
  }
  if (endpoint.startsWith("/system/")) return querySystem(endpoint, { ...query, filters }, signal);
  const result = await api<BusinessPage>(actionPath(endpoint, "/query"), "POST", { ...query, filters }, signal);
  if (endpoint.startsWith("/gbos2/telemetry/signals/")) {
    const { originalSignalColumns } = await import("./original-signal-columns");
    const system = endpoint.slice(endpoint.lastIndexOf("/") + 1);
    for (const row of result.rows) {
      for (const [code, label] of originalSignalColumns[system] ?? []) {
        if (Object.hasOwn(row, code)) continue;
        const previousName = label.replace(/ \[S\d+\]$/, "");
        if (Object.hasOwn(row, previousName)) row[code] = row[previousName];
      }
    }
  }
  const originalReport = originalReportNames[endpoint];
  if (originalReport && result.rows.some(row => row.source === "ORIGINAL_GBOS")) {
    const { originalReportColumns } = await import("./original-signal-columns");
    for (const row of result.rows) {
      if (row.source !== "ORIGINAL_GBOS") continue;
      for (const [key, label] of originalReportColumns[originalReport])
        if (Object.hasOwn(row, key)) row[label] = row[key];
      for (const [key, label] of Object.entries(originalReportAliases))
        if (Object.hasOwn(row, key)) row[label] = row[key];
    }
  }
  return { ...result, rows: result.rows.map(row => {
    const vehicle = vehicles.find(value => value.id === row.vehicleId);
    return { ...row, ...(vehicle ? { 车辆: row.车辆 ?? vehicle.name, 车牌号: row.车牌号 ?? vehicle.name, 终端号: row.终端号 ?? vehicle.terminal, 组织名称: row.组织名称 ?? vehicle.group, 所属组织: row.所属组织 ?? row.组织名称 ?? vehicle.group } : {}) };
  }) };
}

const flashResults = { SUCCEEDED: "成功", FAILED: "失败", INTERRUPTED: "中断" } as const;
const originalReportNames: Record<string, string> = {
  "/gbos2/reports/alarm-stat": "报警统计", "/gbos2/reports/energy": "车辆能耗",
  "/gbos2/reports/charge": "充电记录", "/gbos2/reports/fault": "新能源故障",
};
const originalReportAliases: Record<string, string> = {
  deptName: "所属组织", vinCode: "VIN", faultCode: "故障码", duration: "持续时间(秒)",
  firstSoc: "开始SOC(%)", lastSoc: "结束SOC(%)", parkTime: "停车时长(分钟)",
  airParkTime: "停车空调时长(分钟)", speed50Count: "50至55km/h条数", speed55Count: "55km/h以上条数",
  "203_count": "疲劳驾驶(平台)次数", "202_count": "超速报警(平台)次数",
};
type FlashRecordRow = {
  eventId: string;
  operator: string;
  deviceUid: string;
  firmwareName: string;
  firmwareVersion: string | null;
  firmwareSha256: string;
  result: keyof typeof flashResults;
  errorMessage: string | null;
  durationSeconds: number | null;
  startedAt: string;
};

/** 框架系统模块已有接口采用字段适配，避免再造一套用户或角色数据库。 */
async function querySystem(endpoint: string, query: BusinessQuery, signal?: AbortSignal): Promise<BusinessPage> {
  const aliases: Record<string, string> = { 访问类型: "accessType", 用户名称: "userName", 用户昵称: "nickName", 角色名称: "roleName", 权限字符: "roleKey", 组织名称: "deptName", 部门名称: "deptName", 状态: "status" };
  const parameters = new URLSearchParams({ pageNum: String(query.page), pageSize: String(query.pageSize) });
  for (const [name, value] of Object.entries(query.filters)) if (value && aliases[name]) parameters.set(aliases[name], name === "状态" ? value === "正常" ? "0" : "1" : name === "访问类型" ? value === "APP" ? "APP" : "WEB" : value);
  if(query.filters["创建时间:from"])parameters.set("params[beginTime]",query.filters["创建时间:from"]+" 00:00:00");
  if(query.filters["创建时间:to"])parameters.set("params[endTime]",query.filters["创建时间:to"]+" 23:59:59");
  const envelope = await apiEnvelope<{ rows?: Record<string, unknown>[]; data?: Record<string, unknown>[]; total?: number }>(endpoint + "/list?" + parameters, "GET", undefined, signal);
  const values = envelope.rows || envelope.data || [];
  return { rows: values.map(systemView), total: envelope.total ?? values.length, page: query.page, pageSize: query.pageSize };
}

/** 系统数据只映射可见字段，密码不进入列表或本地存储。 */
function systemView(value: Record<string, unknown>): DemoRow {
  const extra:DemoRow={国家:String(value.country||""),时区:value.timeZone==="Asia/Shanghai"?"东8区":value.timeZone==="Etc/GMT-10"?"东10区":String(value.timeZone||"UTC"),组织ID:String(value.organizationCode||value.deptId||""),访问类型:value.accessType==="APP"?"APP":"网站",_parentId:String(value.parentId||0),_deptId:String(value.deptId||""),组织:String(value.deptName||"")};
  return { ...extra, _id: String(value.userId ?? value.roleId ?? value.deptId), 用户编号: String(value.userId ?? ""), 用户名称: String(value.userName ?? ""), 用户昵称: String(value.nickName ?? ""), 角色编号: String(value.roleId ?? ""), 角色名称: String(value.roleName ?? ""), 权限字符: String(value.roleKey ?? ""), 部门名称: String(value.deptName ?? ""), 组织ID: extra.组织ID, 排序: Number(value.orderNum ?? 0), 创建时间: String(value.createTime ?? ""), 状态: value.status === "0" ? "正常" : "停用", 邮箱: String(value.email ?? ""), 性别: value.sex === "0" ? "男" : value.sex === "1" ? "女" : "未知" };
}

/** 表单保存携带CAS版本；关联车辆用可信目录ID映射。 */
export async function saveRecord(endpoint: string, draft: DemoRow, create: boolean): Promise<DemoRow> {
  const { vehicles } = await import("./data");
  const values: Record<string, unknown> = { ...draft };
  const vehicle = vehicles.find(value => value.name === draft.车辆);
  if (vehicle) values.vehicleId = vehicle.id;
  if (draft.关联车辆) values.vehicleIds = vehicles.filter(value => String(draft.关联车辆).split(",").includes(value.name)).map(value => value.id);
  if (endpoint.startsWith("/system/")) return saveSystem(endpoint, draft, create);
  return api<DemoRow>(endpoint + (create ? "" : "/" + encodeURIComponent(String(draft._id))), create ? "POST" : "PUT", { expectedVersion: Number(draft._version ?? 0), values });
}

/** 适配既有系统保存契约，角色菜单使用真实菜单ID。 */
async function saveSystem(endpoint: string, draft: DemoRow, create: boolean): Promise<DemoRow> {
  const common = { status: draft.状态 === "停用" ? "1" : "0" };
  const body = endpoint.endsWith("/user") ? { ...common, userId: create ? undefined : draft._id, userName: draft.用户名称, nickName: draft.用户昵称, email: draft.邮箱, remark:draft.备注, password: draft.用户密码 || undefined, sex: draft.性别 === "男" ? "0" : draft.性别 === "女" ? "1" : "2", deptId: draft._deptId, roleIds: String(draft._roleIds || "").split(",").filter(Boolean).map(String) }
    : endpoint.endsWith("/role") ? { ...common, roleId: create ? undefined : draft._id, roleName: draft.角色名称, roleKey: draft.权限字符, roleSort: 1, dataScope: "3", menuCheckStrictly: true, deptCheckStrictly: true, menuIds: String(draft.菜单权限 || "").split(",").filter(Boolean).map(String), remark: draft.备注 }
    : { ...common, deptId: create ? undefined : draft._id, parentId: String(draft._parentId || "0"), deptName: draft.部门名称, orderNum: Number(draft.排序 || 0) };
  if (endpoint.endsWith("/user")) {
    Object.assign(body,{deptId:departmentChoices.find(value=>value.deptName===draft.组织)?.deptId??draft._deptId,roleIds:draft.角色===draft._originalRole?String(draft._roleIds||"").split(",").filter(Boolean).map(String):roleChoices.filter(value=>value.roleName===draft.角色).map(value=>String(value.roleId))});
  } else if(endpoint.endsWith("/role")) {
    Object.assign(body,{accessType:draft.访问类型==="APP"?"APP":"WEB",dataScope:create?"3":undefined,roleSort:Number(draft._roleSort||1)});
  } else {
    const parent=departmentChoices.find(value=>value.deptName===draft.上级组织);
    const timeZones:Record<string,string>={东8区:"Asia/Shanghai",东10区:"Etc/GMT-10",UTC:"UTC"};
    Object.assign(body,{parentId:parent?.deptId??String(draft._parentId||"0"),country:draft.国家,timeZone:timeZones[String(draft.时区)]||draft.时区||"UTC",organizationCode:draft.组织ID});
  }
  await api(endpoint, create ? "POST" : "PUT", body);
  return draft;
}

/** 删除时携带版本，框架系统资源使用其已有删除路径。 */
export async function deleteRecord(endpoint: string, row: DemoRow) { return api(endpoint + "/" + encodeURIComponent(String(row._id)) + (endpoint.startsWith("/system/") ? "" : "?expectedVersion=" + Number(row._version ?? 0)), "DELETE"); }

/** 编辑先读取完整详情，避免列表投影缺少照片或子表而在保存时覆盖原值。 */
export async function openRecord(endpoint:string,row?:DemoRow):Promise<{draft:DemoRow;options:Record<string,string[]>}> {
  if(!endpoint.startsWith("/system/"))return {draft:row?await api<DemoRow>(endpoint+"/"+encodeURIComponent(String(row._id))):{},options:{}};
  const options:Record<string,string[]>={};
  let draft:DemoRow=row?{...row}:{};
  if(endpoint.endsWith("/user")) {
    const info=await api<{user?:Record<string,unknown>;roleIds?:(number|string)[];roles:Record<string,unknown>[]}>("/system/user/"+(row?row._id:""));
    departmentChoices=await api<Record<string,unknown>[]>("/system/dept/list");roleChoices=info.roles;
    options.组织=departmentChoices.map(value=>String(value.deptName));options.角色=roleChoices.map(value=>String(value.roleName));
    if(info.user){draft=systemView(info.user);draft._deptId=String(info.user.deptId);draft.组织=String(departmentChoices.find(value=>String(value.deptId)===String(info.user?.deptId))?.deptName||"");draft._roleIds=(info.roleIds||[]).join(",");draft.角色=String(roleChoices.find(value=>(info.roleIds||[]).map(String).includes(String(value.roleId)))?.roleName||"");draft._originalRole=draft.角色;}
  } else if(endpoint.endsWith("/role")) {
    if(row){const role=await api<Record<string,unknown>>(endpoint+"/"+row._id);const menus=await api<{checkedKeys:(number|string)[]}>("/system/menu/roleMenuTreeselect/"+row._id);draft=systemView(role);draft.菜单权限=menus.checkedKeys.join(",");draft.备注=String(role.remark||"");draft._roleSort=Number(role.roleSort||1);}
  } else {
    departmentChoices=await api<Record<string,unknown>[]>("/system/dept/list");options.上级组织=departmentChoices.filter(value=>String(value.deptId)!==String(row?._id)).map(value=>String(value.deptName));
    if(row){const dept=await api<Record<string,unknown>>(endpoint+"/"+row._id);draft=systemView(dept);draft._parentId=String(dept.parentId||0);draft.上级组织=String(departmentChoices.find(value=>String(value.deptId)===String(dept.parentId))?.deptName||"");}
  }
  return {draft,options};
}
