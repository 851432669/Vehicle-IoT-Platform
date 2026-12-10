import { beijingTime } from "./beijing-time";
export const DEMO_DATE = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
export type Vehicle = { regionId?:string;regionName?:string; vin?:string;productionNo?:string;selfNo?:string;favorite?:boolean;customGroup?:string;importedGroup?:string;importedTerminal?:string;longitude?:number;latitude?:number;recordedAt?:string;lastReceivedAt?:string;receptionSource?:string;source?:string; id: string; name: string; terminal: string; status: string; soc: number | null; group: string; speed: number | null };

export const vehicles: Vehicle[] = [
  { id: "demo-01", name: "演示车辆-001", terminal: "DEMO0001", status: "行驶", soc: 86, group: "售后", speed: 42 },
  { id: "demo-02", name: "演示车辆-002", terminal: "DEMO0002", status: "在线", soc: 72, group: "售后", speed: 0 },
  { id: "demo-03", name: "演示车辆-003", terminal: "DEMO0003", status: "ACC开", soc: 63, group: "城巴客户", speed: 0 },
  { id: "demo-04", name: "演示车辆-004", terminal: "DEMO0004", status: "离线", soc: 48, group: "研发中心", speed: 0 },
];

export const orgs = ["威驰腾", "售后", "城巴客户", "研发中心"];

export type NavItem = { title: string; path: string };
export type NavGroup = { title?: string; items?: NavItem[]; subs?: NavGroup[] };
export type NavSection = { title: string; icon: string; groups: NavGroup[] };

export const navTree: NavSection[] = [
  { title: "监控中心", icon: "road-map-line", groups: [{ items: [{ title: "监控中心", path: "/index" }] }] },
  {
    title: "历史回放",
    icon: "history_manages",
    groups: [{ items: [
      { title: "历史回放", path: "/history/playline" },
      { title: "录像文件", path: "/history/video" },
      { title: "照片查询", path: "/history/photo" },
      { title: "消息查询", path: "/history/message" },
    ] }],
  },
  {
    title: "运营管理",
    icon: "operate-manage",
    groups: [
      { items: [{ title: "报警管理", path: "/base/Irregular" }] },
      { title: "能耗管理", items: [
        { title: "车辆能耗", path: "/base/energyManage/energyConsume" },
        { title: "能耗分析", path: "/base/energyManage/ecStatistics" },
        { title: "空调使用统计", path: "/base/energyManage/airUsage" },
        { title: "空调温度监控", path: "/base/energyManage/acTemperature" },
      ] },
      { title: "充电管理", items: [{ title: "充电记录", path: "/base/chargeManage/chargeRecord" }] },
      { title: "机务管理", items: [
        { title: "维保记录", path: "/base/maintenance/MainRecord" },
        { title: "年检记录", path: "/base/maintenance/inspection" },
        { title: "保险记录", path: "/base/maintenance/insurance" },
        { title: "到期提醒设置", path: "/base/maintenance/expireSetting" },
        { title: "到期提醒查询", path: "/base/maintenance/expireQuery" },
      ] },
      { title: "故障查询", items: [{ title: "新能源故障", path: "/base/fault/FaultQuery" }] },
    ],
  },
  {
    title: "统计报表",
    icon: "statistical-statement",
    groups: [
      { title: "定位报表", items: [{ title: "在离线统计", path: "/statement/position/offline" }] },
      { title: "里程报表", items: [
        { title: "今日里程", path: "/statement/mileage/today" },
        { title: "运行统计", path: "/statement/mileage/mile" },
      ] },
      { title: "报警报表", items: [
        { title: "报警统计分析", path: "/statement/alarm/lmproper" },
      ] },
      { title: "原站同步", items: [
        { title: "同步管理", path: "/statement/original-history/sync" },
      ] },
      { title: "车辆报表", items: [{ title: "驾驶评分", path: "/statement/vehicle/statement_menu_driving_behavior_rating" }] },
    ],
  },
  {
    title: "管理中心",
    icon: "maintenance-manage",
    groups: [
      { items: [
        { title: "车辆组织管理", path: "/permission/dept" },
        { title: "车辆管理", path: "/manageCenter/vehicles" },
        { title: "终端管理", path: "/manageCenter/terminal" },
        { title: "人员管理", path: "/manageCenter/emp" },
        { title: "电子围栏", path: "/manageCenter/fence" },
      ] },
      { title: "规则管理", items: [
        { title: "车辆设置", path: "/manageCenter/ruleManage/vehicle" },
        { title: "报警设置", path: "/manageCenter/ruleManage/event" },
        { title: "平台规则设置", path: "/manageCenter/ruleManage/platform" },
      ] },
      { title: "CAN报文管理", items: [
        { title: "指令下发", path: "/manageCenter/dbc/DbcInstruction" },
        { title: "协议版本", path: "/manageCenter/dbc/dbcProtocol/dbcVersion" },
        { title: "解析规则", path: "/manageCenter/dbc/dbcProtocol/DbcResolutionProtocol" },
        { title: "采集规则", path: "/manageCenter/dbc/dbcProtocol/DbcFilterProtocol" },
        { title: "指令下发日志", path: "/manageCenter/dbc/dbcLog/CmdLog" },
        { title: "版本更新日志", path: "/manageCenter/dbc/dbcLog/VerLog" },
        { title: "CAN报文上传", path: "/manageCenter/dbc/deviceFileManage" },
      ] },
    ],
  },
  {
    title: "大数据中心",
    icon: "computer-line",
    groups: [
      { items: [{ title: "大屏展示", path: "/screen/index" }] },
      { title: "整车数据", subs: [
        { title: "新能源系统", items: [
          { title: "整车控制器", path: "/screen/dbcDataQuery/dbcNewEnergy/vehicleControlUnit" },
          { title: "驱动电机", path: "/screen/dbcDataQuery/dbcNewEnergy/DrivingMotor" },
          { title: "动力电池", path: "/screen/dbcDataQuery/dbcNewEnergy/PowerBattery" },
          { title: "灭火器", path: "/screen/dbcDataQuery/dbcNewEnergy/Extinguisher" },
          { title: "氢燃料", path: "/screen/dbcDataQuery/dbcNewEnergy/HydrogenFuel" },
          { title: "热管理", path: "/screen/dbcDataQuery/dbcNewEnergy/ThermalManagement" },
          { title: "APU", path: "/screen/dbcDataQuery/dbcNewEnergy/RangeExtenders" },
          { title: "充电", path: "/screen/dbcDataQuery/dbcNewEnergy/SingleCharge" },
        ] },
        { title: "动力控制系统", items: [
          { title: "发动机系统", path: "/screen/dbcDataQuery/powerControl/EngineSystem" },
          { title: "后处理系统", path: "/screen/dbcDataQuery/powerControl/EngineSystemData" },
          { title: "变速箱", path: "/screen/dbcDataQuery/powerControl/TransmissionSystem" },
        ] },
        { title: "底盘控制系统", items: [
          { title: "ECAS", path: "/screen/dbcDataQuery/chassisControlSystem/Ecas" },
          { title: "AEBS", path: "/screen/dbcDataQuery/chassisControlSystem/Aebs" },
        ] },
        { title: "车身控制系统", items: [
          { title: "组合仪表", path: "/screen/dbcDataQuery/bodyControlSystem/InstrumentSystem" },
          { title: "TPMS", path: "/screen/dbcDataQuery/bodyControlSystem/TirePressure" },
          { title: "空调系统", path: "/screen/dbcDataQuery/bodyControlSystem/Air" },
        ] },
      ] },
    ],
  },
  {
    title: "权限管理",
    icon: "database-line",
    groups: [{ items: [
      { title: "账号管理", path: "/permission/user" },
      { title: "烧录记录", path: "/permission/flash-records" },
      { title: "固件管理", path: "/permission/firmwares" },
      { title: "问题工单", path: "/permission/support-tickets" },
      { title: "角色管理", path: "/permission/role" },
    ] }],
  },
];

export const routeTitles: Record<string, string> = { "/overview": "运营概览", "/login": "登录", "/info/profile": "个人中心", "/info/habit": "使用习惯" };
routeTitles["/permission/user/applications"] = "账号申请";
for (const section of navTree) for (const group of section.groups) for (const item of group.items || []) routeTitles[item.path] = item.title;
for (const section of navTree) for (const group of section.groups) for (const sub of group.subs || []) for (const item of sub.items || []) routeTitles[item.path] = item.title;

export function allNavItems(): NavItem[] {
  const items: NavItem[] = [];
  for (const section of navTree) for (const group of section.groups) {
    items.push(...(group.items || []));
    for (const sub of group.subs || []) items.push(...(sub.items || []));
  }
  return items;
}

export type DemoRow = Record<string, string | number>;
export type Column = { key: string; label: string; width?: number; group?: string; subgroup?: string };
export type FilterField = { key?: string } & (
  | { kind: "range"; label: string; from?: string; to?: string; precision?: "date" | "datetime" }
  | { kind: "select"; label: string; options: string[] }
  | { kind: "input"; label: string; placeholder?: string }
  | { kind: "check"; label: string; text: string });

export function demoValue(label: string, i: number): string {
  const pick = vehicles[i % vehicles.length];
  if (/^序号$/.test(label)) return String(i + 1);
  if (/申诉|车牌号|^车辆$|^车辆信息$|^车辆名称$/.test(label)) return pick.name;
  if (/组织名称|所属组织/.test(label)) return pick.group;
  if (/终端号/.test(label)) return pick.terminal;
  if (/生产序号/.test(label)) return "SN2026102800" + (i + 1);
  if (/VIN/.test(label)) return "LZGDEMO202610280" + (i + 1);
  if (/车型/.test(label)) return "威驰腾 WSD6110";
  if (/能源类型/.test(label)) return "纯电动";
  if (/车牌颜色/.test(label)) return "黄色";
  if (/^日期$/.test(label)) return DEMO_DATE;
  if (/最后GPS时间|最后上线时间|创建时间|更新时间/.test(label)) return `${DEMO_DATE} ${String(8 + i % 12).padStart(2,"0")}:2${i % 10}:00`;
  if (/开始时间|结束时间|数据时间|报警时间|定位时间/.test(label)) return `${DEMO_DATE} ${String(8 + i % 12).padStart(2,"0")}:3${i % 10}:00`;
  if (/SOC/.test(label)) return `${60 + i * 7}%`;
  if (/里程/.test(label)) return String(35 + i * 12);
  if (/速度|车速/.test(label)) return String(32 + i * 6);
  if (/时长/.test(label)) return `01:2${i}:35`;
  if (/费用|费合计|年检费|保险费|配件费|工时费|其他费|总费用/.test(label)) return "¥" + (1200 + i * 800);
  if (/状态/.test(label)) return ["正常", "离线", "在线"][i % 3];
  if (/结果/.test(label)) return "成功";
  if (/次数/.test(label)) return String(3 + i * 2);
  if (/报警等级|故障等级/.test(label)) return ["一级", "二级", "三级"][i % 3];
  if (/评分等级/.test(label)) return ["A", "B", "C"][i % 3];
  if (/总评分/.test(label)) return String(92 - i * 5);
  if (/充电量|总能耗|能耗/.test(label)) return String(68 + i * 17);
  if (/金额/.test(label)) return "¥" + (3000 + i * 500);
  if (/手机号码|电话/.test(label)) return "138****000" + (i + 1);
  if (/备注|描述/.test(label)) return "本地演示数据";
  if (/图片|附件/.test(label)) return "演示图片";
  if (/操作/.test(label)) return "—";
  if (/经纬度/.test(label)) return "22.31, 114.17（演示）";
  if (/地理位置/.test(label)) return "演示地理位置 " + (i + 1);
  if (/时区/.test(label)) return "东8区";
  if (/国家/.test(label)) return "中国";
  if (/方案/.test(label)) return "仪表里程";
  return "10" + (i + 1);
}

/** 无授权车辆时不生成演示行，避免空目录报错或泄露占位数据。 */
export function makeRows(columns: Column[], count = 3): DemoRow[] {
  if (!vehicles.length) return [];
  return Array.from({ length: count }, (_, i) => ({ ...Object.fromEntries(columns.map(c => [c.key, demoValue(c.label, i)])), _id: `demo-${i + 1}`, 组织名称: vehicles[i % vehicles.length].group }));
}

export function csvDownload(name: string, columns: Column[], rows: DemoRow[], protectFormulas = false) {
  const escape = (value: string | number) => {
    const text = protectFormulas && typeof value === "string" && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)
      ? "'" + value : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const text = [columns.map(c => escape(c.label)).join(","), ...rows.map(row => columns.map(c => escape(row[c.key] ?? "")).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function todayText(time: number) {
  return beijingTime(time);
}
