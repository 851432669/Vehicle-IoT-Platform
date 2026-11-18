"use client";
import { beijingDate } from "./beijing-time";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useMemo, useState } from "react";
import { Bus, ChevronLeft, Clock3, Maximize, X } from "lucide-react";
import { DataPage } from "./DataPage";
import { api, useBackendMode, type BusinessPage } from "./business-api";
import { makeRows, vehicles, type Column } from "./data";

const cols = (labels: string[]): Column[] => labels.map((label, i) => ({ key: `${label}#${i}`, label }));


export const dbcPages: Record<string, { title: string; columns: string[] }> = {
  "/screen/dbcDataQuery/dbcNewEnergy/vehicleControlUnit": { title: "整车控制器", columns: ["序号", "车牌号", "生产序号", "数据时间", "ASR 阀状态", "DC/AC1 状态", "DC/AC2 状态", "DC/DC 状态", "主负接触器状态", "储能系统数量", "充电 1 接触器状态", "充电 2 接触器状态", "充电状态", "充电限值", "制动踏板开度(%)", "制动踏板指示灯", "功率限制状态", "加速踏板开度(%)", "接触器状态", "整车故障码", "整车故障等级", "档位模式", "正极接触器闭合请求", "氢燃料工作状态", "火灾报警指示灯", "电池参考电压(V)", "电池荷电状态(%)", "电池加热接触器状态", "电池接触器控制允许", "电池放电/充电电流(A)", "电池热管理系统状态", "电池热管理接触器状态", "电池电压(V)", "离合器状态", "绝缘监测仪状态", "绝缘阻值/并联(kΩ)", "绝缘阻值/总正对地(kΩ)", "绝缘阻值/总负对地(kΩ)", "续航里程(km)", "缓速器状态", "负极接触器闭合请求", "车辆状态", "车辆的纬度位置(deg)", "车辆的经度位置(deg)", "车速(km/h)", "辅助接触器闭合请求", "运行准备就绪指示灯", "运行模式", "驱动系统障指示灯", "高压互锁状态", "整车累计行驶里程", "整车故障码(自主)", "集电弓状态", "程序版本(VCU程序号)", "DCAC1输出功率kw", "DCAC2输出功率kw", "DCDC输出功率kw", "VCU单次累计能耗kwh", "DC/AC1 故障码", "DC/AC1 故障等级", "DC/AC2 故障码", "DC/AC2 故障等级", "DC/DC 故障码", "DC/DC 故障等级", "绝缘监测仪故障码", "绝缘监测仪故障等级"] },
  "/screen/dbcDataQuery/dbcNewEnergy/DrivingMotor": { title: "驱动电机", columns: ["序号", "车牌号", "生产序号", "数据时间", "热力指数(佩特来电机)(%)", "电机1故障等级", "电机实际转矩(NM)", "电机瞬时功率(KW)", "电机1故障码", "电机故障状态", "电机工作模式", "电机实际转速(rpm)", "电机运行状态", "电机控制器温度(℃)", "电机控制器直流侧电流(A)", "电机控制器直流侧电压(V)", "电机温度(℃)", "电机转向", "电机2热力指数(佩特来电机)(%)", "电机2实际转矩(NM)", "电机2故障状态", "电机2工作模式", "电机2实际转速(rpm)", "电机2运行状态", "电机2控制器温度(℃)", "电机2温度(℃)", "电机2转向", "电机1转速（旧）rpm", "电机1转矩（旧）nm", "电机2转速（旧）rpm", "电机2转矩N*M", "电机2转矩（旧）n*m", "电机2故障码", "电机2故障等级"] },
  "/screen/dbcDataQuery/dbcNewEnergy/PowerBattery": { title: "动力电池", columns: ["序号", "车牌号", "生产序号", "数据时间", "SOC 下限(%)", "SOC 上限(%)", "充电枪1温度", "充电枪2温度", "充电链接状态", "充电剩余时间(m)", "充电枪1 电压", "充电枪2 电压", "充电枪温度限值(℃)", "充电桩绝缘监测状态", "充电状态", "冷却方式", "单体2 电压", "单体电压下限(V)", "单体电压上限(V)", "单体最低电压(V)", "单体1 电压", "单体最高电压(V)", "单体3 电压", "单体最低电压的包编号", "单体最低电压的单体编号", "单体最高电压的包编号", "单体最高电压的单体编号", "单体电压的包编号", "单次充电电量1(kw· h)", "当前最低允许放电电压(V)", "当前最大允许充电电流(A)", "当前最大允许放电电流(A)", "当前最高允许充电电压(V)", "数据(ASCII 码)1", "数据(ASCII 码)2", "数据(ASCII 码)3", "数据(ASCII 码)4", "数据(ASCII 码)5", "数据(ASCII 码)0", "数据编号", "数据长度", "最低温度监测点的包编号", "最低温度监测点的包内编号", "最高温度的极柱编号", "最高温度监测点的包编号", "最高温度监测点的包内编号", "极柱最高温度(℃)", "温度监测点4 温度(℃)", "温度监测点的包编号", "温度监测点6 温度(℃)", "温度监测点5 温度(℃)", "温度监测点3 温度(℃)", "温度监测点2 温度(℃)", "温度监测点1 温度(℃)", "温度监测点的包内起始编号", "火灾报警温度限值(℃)", "电池流水号", "电池故障码", "电池包编号", "电池软件版本", "电池硬件版本", "电池额定电压(V)", "电池故障等级", "电池健康状态(%)", "电池生产日期", "电池荷电状态(%)", "电池供应商代码", "电池包内串联数量", "电池包内温度探针数量", "电池单体温差限值(℃)", "电池单体压差限值(mv)", "电池放电/充电电流(A)", "电池状态", "电池电压(V)", "电池监测点最高温度(℃)", "电池监测点最低温度(℃)", "电池类型", "电池能量(kw· h)", "监测点温度下限(℃)", "监测点温度上限(℃)", "箱内单体起始编号", "累计充电电量(kw· h)", "单次充电电量2(kw· h)", "热管理配置1", "热管理控制状态", "充电枪配置", "上高压状态", "充电连接状态", "集电弓连接状态", "绝缘检测控制命令", "热管理工作状态", "RTC监控状态", "允许持续充电电流", "允许持续放电电流", "最低单体温度", "最低温箱体平均温度", "累计充电容量", "累计放电容量", "单次能量回收", "充电次数", "充电阶段", "交流充电座温度+", "交流充电座温度-", "直流充电座温度1+", "直流充电座温度1-", "直流充电座温度2+", "直流充电座温度2-", "电池系统额定容量", "软件版本日期（年）", "软件版本日期（月）", "绝缘监测仪状态", "绝缘阻值/总正对地", "绝缘阻值/总负对地", "绝缘阻值/并联", "绝缘监测仪故障等级", "绝缘监测仪故障码", "集电弓温度+", "集电弓温度-", "电池系统编号", "电池系统编号值", "电池管理系统数", "电池管理系统对应电池包数", "整车继电器状态", "正极继电器控制指令", "负极继电器控制指令", "充电允许控制指令", "集电弓充电控制指令", "监控功能", "监控时间配置", "停车发电功能", "V2G功能配置", "智能充电功", "智能识别充", "集电弓位置", "集电弓充电状态", "无线充电启动状态", "无线充电需求", "无线充电允许", "无线充电位置", "热管理配置2"] },
  "/screen/dbcDataQuery/dbcNewEnergy/Extinguisher": { title: "灭火器", columns: ["序号", "车牌号", "生产序号", "数据时间", "子阀门控制指令", "灭火器故障码", "灭火器启动方式", "灭火器火情级别", "电池箱灭火器编号", "灭火系统故障码"] },
  "/screen/dbcDataQuery/dbcNewEnergy/HydrogenFuel": { title: "氢燃料", columns: ["序号", "车牌号", "生产序号", "数据时间", "单片最低电压(V)", "单片最高电压(V)", "单片最低电压编号", "单片最高电压编号", "可加载功率", "氢燃料电池工作状态", "氢燃料故障等级", "最高泄露传感器号", "最高泄露(ppm)", "最高温度传感器号", "最高温度(℃)", "最高瓶压传感器号", "最高瓶压(Mpa)", "氢气消耗率(kg/100km)", "氢燃料故障码", "氢燃料DCDC温度(℃)", "氢燃料DCDC状态", "氢燃料DCDC输出功率(kw)", "氢燃料DCDC输出电流(A)", "氢燃料DCDC输出电压(V)", "氢燃料电池SOC(%)", "氢燃料电池输出功率(kw)", "氢燃料电池电压(V)", "氢燃料电池放电电流(A)", "温度探针数量", "燃料电池急停指令", "燃料电池液位低", "燃料电池运行指令", "燃料电池系统温度(℃)", "电池组1 冷却水温(℃)", "电池组2 冷却水温(℃)", "目标功率(kw)", "管压(bar)", "氢系统氢气剩余质量", "氢系统氢瓶最低温度", "氢系统氢气总消耗量", "燃料电池平均单片电压", "氢系统故障码", "氢系统故障等级"] },
  "/screen/dbcDataQuery/dbcNewEnergy/ThermalManagement": { title: "热管理", columns: ["序号", "车牌号", "生产序号", "数据时间", "ATS传感器温度(℃)", "ATS工作状态", "ATS故障信息", "充电模式", "出水温度(℃)", "压缩机负载率(%)", "热管理工作模式", "热管理控制模式", "热管理系统（VCU）故障码", "热管理系统（VCU）故障等级", "膨胀水箱液位（VCU）(%)", "设定目标温度（VCU）(℃)", "进水温度(℃)", "高压模式", "TMS出水温度(℃)", "TMS进水温度(℃)", "压缩机负载比率(%)", "热管理反馈信号", "热管理启动信号", "热管理当前制冷量(W)", "热管理当前功率(W)", "热管理系统（TMS）故障码", "热管理系统（TMS）故障等级", "热管理累计功耗(KW)", "电池平均温度(℃)", "膨胀水箱液位（TMS）(%)", "设定目标温度（TMS）(℃)", "电池系统电压", "单体最高温度", "单体最低温度", "高压控制", "TMU加热功率", "TMU单次累计能耗", "TMU开启状态", "高压控制状态", "TMU编号1", "TMU编号2", "TMU 加热功率"] },
  "/screen/dbcDataQuery/dbcNewEnergy/RangeExtenders": { title: "APU", columns: ["序号", "车牌号", "生产序号", "数据时间", "APU故障码", "APU故障等级", "APU状态", "APU车速(km/h)", "APU运行指令", "实际功率(KW)", "最大可用发电功率(KW)", "目标功率(KW)"] },
  "/screen/dbcDataQuery/dbcNewEnergy/SingleCharge": { title: "充电", columns: ["序号", "车牌号", "生产序号", "数据时间", "开始SOC", "充电状态", "VIN码", "开始时间", "总里程(KM)", "纬度", "经度", "结束SOC", "结束时间"] },
  "/screen/dbcDataQuery/powerControl/EngineSystem": { title: "发动机系统", columns: ["序号", "车牌号", "生产序号", "数据时间", "MIL故障灯", "制动开关", "发动机保护指示灯", "发动机响应控制装置的地址", "发动机琥珀灯", "发动机红色指示灯", "发动机进气压力", "尿素浓度", "尿素温度", "巡航激活", "巡航状态", "巡航设置车速", "手刹开关", "控制模式1", "控制模式2", "机油压力", "离合器开关", "转速请求/转速限制1(rmp)", "转速请求/转速限制2(rmp)", "尿素浓度2"] },
  "/screen/dbcDataQuery/powerControl/EngineSystemData": { title: "后处理系统", columns: ["序号", "车牌号", "生产序号", "数据时间", "DPF压差（或DPF排气背压）(kg/h)", "DPF排气温度(℃)", "SCR上游NOx传感器输出值(ppm)", "SCR下游NOx传感器输出值(ppm)", "SCR入口温度（后处理上游排气温度）(℃)", "SCR出口温度（后处理下游排气温度）(℃)", "反应剂余量（尿素箱液位）(%)", "发动机冷却液温度(℃)", "发动机净输出扭矩(％)", "发动机总运行时长(hr)", "发动机扭矩模式", "发动机最大基准扭矩（参考扭矩）", "发动机燃料流量(L/h)", "发动机转速(rpm)", "大气压力(kPa)", "实际尿素喷射量(g/h)", "尿素箱温度(℃)", "摩擦扭矩（摩擦扭矩百分比）(％)", "油箱液位(%)", "油门踏板(%)", "瞬时油耗(km/L)", "累计尿素消耗（总尿素消耗）", "累计油耗( L)", "累计里程(km)", "车速(km/h)", "进气量(kg/h)", "SCR上游NOx传感器输出值2(ppm)", "尿素箱温度2(℃)", "累计尿素消耗（总尿素消耗）2", "SCR下游NOx传感器输出值2(ppm)", "实际尿素喷射量2(g/h)"] },
  "/screen/dbcDataQuery/powerControl/TransmissionSystem": { title: "变速箱", columns: ["序号", "车牌号", "生产序号", "数据时间", "变速器油液温度(℃)", "变速箱故障指示灯", "变速箱档位抑制指示灯", "变速箱油温报警灯", "变速箱维护指示灯", "变速箱输出转速(rpm)", "当前挡位", "反应剂余量%", "SCR入口温度℃", "SCR出口温度℃"] },
  "/screen/dbcDataQuery/chassisControlSystem/Ecas": { title: "ECAS", columns: ["序号", "车牌号", "生产序号", "数据时间", "侧跪指示", "期望的前轴高度值", "期望的后轴高度值", "ECAS故障信号", "右前轴高度值(mm)", "右后轴高度值(mm)", "左前轴高度值(mm)", "左后轴高度值(mm)"] },
  "/screen/dbcDataQuery/chassisControlSystem/Aebs": { title: "AEBS", columns: ["序号", "车牌号", "生产序号", "数据时间", "LDWS故障", "与物体碰撞的时间(s)", "先进的紧急制动系统状态", "右偏离报警", "左偏离报警", "控制系统源地址", "相对车速(m/s)", "绝对车速(km/h)", "行人FCW预警", "距离(m)", "车辆制动", "车辆制动激活"] },
  "/screen/dbcDataQuery/bodyControlSystem/InstrumentSystem": { title: "组合仪表", columns: ["序号", "车牌号", "生产序号", "数据时间", "中乘客门打开状态", "中泄气阀打开状态", "位置灯工作状态", "倒挡", "充电指示灯1", "充电指示灯2", "制动开关状态", "前乘客门打开状态", "前气压值(Mpa)", "前泄气阀打开状态", "前雾灯工作状态", "加热器仓高温报警", "卫生间高温报警", "危险警告灯开关", "发动机舱高温报警", "右前制动蹄片磨损报警", "右后制动蹄片磨损报警", "后乘客门打开状态", "后气压值(Mpa)", "后泄气阀打开状态", "后舱门打开状态", "后雾灯工作状态", "喇叭工作状态", "外推窗报警状态", "安全门打开状态", "左前制动蹄片磨损报警", "左后制动蹄片磨损报警", "仪表里程(KM)", "点火锁ACC开关状态", "点火锁ON档开关状态", "点火锁START档电源开关状态", "烟雾报警", "短里程(KM)", "空挡", "空滤堵塞报警指示", "缓速器高温报警", "缓速器工作指示", "膨胀水箱水位低报警", "蓄电池电压(V)", "蓄电池高温报警状态", "转向灯", "远近光灯", "随动桥右侧制动蹄片报警", "随动桥左侧制动蹄片报警", "雨刮器", "驻气压值(Mpa)", "驻车制动开关", "驾驶员离座报警", "高压舱高温报警", "总里程2(KM)", "短里程2(KM)", "驻气压值2(Mpa)", "后气压值2(Mpa)", "前气压值2(Mpa)"] },
  "/screen/dbcDataQuery/bodyControlSystem/TirePressure": { title: "TPMS", columns: ["序号", "车牌号", "生产序号", "数据时间", "轮胎压力状态", "轮胎高温报警", "轮胎传感器状态", "轮胎位置", "轮胎压力(Bar)", "轮胎温度(℃)", "轮胎状态"] },
  "/screen/dbcDataQuery/bodyControlSystem/Air": { title: "空调系统", columns: ["序号", "车牌号", "生产序号", "数据时间"] },
};

export function DbcQueryPage({ path, notify }: { path: string; notify: (m: string) => void }) {
  useLocale();
  const config = dbcPages[path];
  const columns = useMemo(() => cols(config.columns), [config]);
  return <DataPage title={config.title} notify={notify} columns={columns} rows={makeRows(columns, 2)} pageSize={10} exportName={`${config.title}-演示.csv`}
    note="整车 CAN 信号查询演示：列结构与原站一致，数值为本地生成的演示信号，不代表真实车辆状态。"
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "range", label: "时间" }]} />;
}

function linePoints(values: number[], width = 480, height = 120) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  return values.map((value, i) => `${i * width / Math.max(1,values.length - 1)},${height - (value - min) / Math.max(1, max - min) * (height - 16) - 8}`).join(" ");
}

function TrendChart({ title, values, unit, color }: { title: string; values: number[]; unit: string; color: string }) {
  useLocale();
  return <section className="bs-chart">
    <div className="bs-chart-head"><h3>{tr(title)}</h3><span>{tr("实际数据区间")}</span></div>
    <svg viewBox="0 0 480 140" preserveAspectRatio="none" aria-label={tr(title)}>
      <defs><linearGradient id={`fill-${title}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".45" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[24, 58, 92, 126].map(y => <line key={y} x1="0" y1={y} x2="480" y2={y} stroke="#ffffff14" />)}
      <polyline points={linePoints(values)} fill="none" stroke={color} strokeWidth="2.5" />
      <polyline points={`0,126 ${linePoints(values)} 480,126`} fill={`url(#fill-${title})`} stroke="none" />
      <text x="8" y="14" fontSize="11" fill="#92f8ff">{tr(unit)}</text>
    </svg>
    <div className="bs-chart-axis"><span>{tr("起始")}</span><span>{tr("数据时间")}</span><span>{tr("结束")}</span></div>
  </section>;
}

export function BigScreen({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const backend=useBackendMode();
  const [snapshot,setSnapshot]=useState<{monitor:BusinessPage;operation:BusinessPage;today:BusinessPage;safety:BusinessPage}|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{if(!backend)return;let active=true;const refresh=()=>api<{monitor:BusinessPage;operation:BusinessPage;today:BusinessPage;safety:BusinessPage}>("/gbos2/reports/screen","POST",{page:1,pageSize:200,filters:{}}).then(value=>{if(active){setSnapshot(value);setError("");}}).catch(failure=>{if(active)setError(String(failure));});void refresh();const timer=setInterval(()=>{void refresh();},60000);return()=>{active=false;clearInterval(timer);};},[backend]);
  const monitoring=snapshot?.monitor.summary||{},operation=snapshot?.operation.summary||{},safety=snapshot?.safety.summary||{},today=snapshot?.today.summary||{};
  const [mode, setMode] = useState<"运营大屏" | "安全大屏">("运营大屏");
  const [carousel, setCarousel] = useState(true);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (!carousel) return; const timer = setInterval(() => setMode(old => old === "运营大屏" ? "安全大屏" : "运营大屏"), 12000); return () => clearInterval(timer); }, [carousel]);
  const total = backend?Number(monitoring.total||0):vehicles.length;
  const offline = backend?Number(monitoring.offline||0):vehicles.filter(v => v.status === "离线").length;
  const running = backend?Number(monitoring.running||0):vehicles.filter(v => v.status === "行驶").length;
  const online = backend?Number(monitoring.todayOnline||0):vehicles.filter(v => ["在线", "行驶", "ACC开"].includes(v.status)).length;
  const trend = backend?((operation.trend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(1200 + Math.sin(i / 3) * 480 + (i % 5) * 46));
  const speedTrend = backend?((operation.speedTrend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(30 + Math.sin(i / 4) * 8 + (i % 4) * 1.5));
  const hourTrend = backend?((operation.hourTrend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(210 + Math.cos(i / 3.4) * 62 + (i % 3) * 9));
  return <div className="bigscreen">
    <header className="bs-header">
      <div className="bs-brand"><img src="/sites/gbos/logo.png" alt={tr("威驰腾")} /><span>{tr("威驰腾车辆监控云平台")}</span></div>
      <nav className="bs-tabs">{(["运营大屏", "安全大屏"] as const).map(value => <button key={value} className={mode === value ? "active" : ""} onClick={() => setMode(value)}>{tr(value)}</button>)}</nav>
      <div className="bs-tools">
        <label><input type="checkbox" checked={carousel} onChange={event => setCarousel(event.target.checked)} />{tr("自动轮播")}</label>
        <span>{tr(beijingDate(now))}</span>
        <span>{tr(now.toTimeString().slice(0, 5))}</span>
        <a href="#/index" className="bs-exit"><X size={16} />{tr("退出大屏")}</a>
      </div>
    </header>
    <div className="bs-map">
      <svg viewBox="0 0 1440 760" preserveAspectRatio="xMidYMid slice" aria-label={tr("大屏演示地图")}>
        <rect width="1440" height="760" fill="#1c1c24" />
        {Array.from({ length: 24 }, (_, i) => <line key={`v${i}`} x1={i * 60} y1="0" x2={i * 60 - 180} y2="760" stroke="#2b2d38" strokeWidth="1" />)}
        {Array.from({ length: 14 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 56} x2="1440" y2={i * 56 + 60} stroke="#262833" strokeWidth="1" />)}
        <path d="M0 520 Q220 430 460 500 T920 470 T1440 540" fill="none" stroke="#2e5d74" strokeWidth="2" opacity=".7" />
        <text x="1240" y="700" fontSize="12" fill="#4c5a66">{tr("演示地图 · 非真实地理数据")}</text>
        {vehicles.map((v, i) => <g key={v.id} transform={`translate(${480 + i * 185} ${320 + (i % 2) * 160})`}>
          <circle r="26" fill="#33D9FE22" stroke="#33D9FE" strokeWidth="1.5"><animate attributeName="r" values="20;30;20" dur="3s" repeatCount="indefinite" /></circle>
          <circle r="15" fill="#07131c" stroke="#33D9FE" strokeWidth="2" />
          <Bus x="-9" y="-9" width="18" height="18" color="#33D9FE" />
          <rect x="-58" y="20" width="116" height="22" rx="3" fill="#0d1b26dd" stroke="#2A5D75" />
          <text y="35" textAnchor="middle" fontSize="11" fill="#8fe9ff">{v.name}</text>
        </g>)}
      </svg>
      {mode === "运营大屏" ? <>
        <section className="bs-panel bs-status">
          <h2>{tr("当前车辆状态")}</h2>
          <div className="bs-kpis">
            <div><span>{tr("车辆总数")}</span><b>{tr(total)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("停运车辆")}</span><b>{tr(backend?"—":0)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("报废车辆")}</span><b>{tr(backend?"—":0)}</b><small>{tr("辆")}</small></div>
            <div><span>{tr("今日总里程")}</span><b>{tr(backend?String(today.mileage??"—"):"168.4")}</b><small>KM</small></div>
            <div><span>{tr("平均车速")}</span><b>{tr(backend?String(today.averageSpeed??"—"):"34.6")}</b><small>KM/H</small></div>
          </div>
          <div className="bs-online">
            <div className="bs-donut">
              <svg viewBox="0 0 120 120" aria-label={tr("在线车辆占比")}>
                <circle cx="60" cy="60" r="46" fill="none" stroke="#ffffff1a" strokeWidth="12" />
                <circle cx="60" cy="60" r="46" fill="none" stroke="#33D9FE" strokeWidth="12" strokeDasharray={`${total?online / total * 289:0} 289`} strokeDashoffset="72" transform="rotate(-90 60 60)" strokeLinecap="round" />
                <text x="60" y="58" textAnchor="middle" fontSize="20" fill="#33D9FE">{tr(online)}</text>
                <text x="60" y="76" textAnchor="middle" fontSize="10" fill="#8ca3b4">{tr("今日在线(辆)")}</text>
              </svg>
            </div>
            <ul>
              <li><span>{tr("今日在线")}</span><b>{tr(online)}{tr(" [辆]")}</b></li>
              <li><span>{tr("昨日在线")}</span><b>{tr(backend?String(monitoring.yesterdayOnline??"—"):"2")}{tr(" [辆]")}</b></li>
              <li><span>{tr("离线1~3天")}</span><b>{tr(backend?String(monitoring.offline1to3??"—"):offline)}{tr("辆")}</b></li>
              <li><span>{tr("离线3~7天")}</span><b>{tr(backend?String(monitoring.offline3to7??"—"):0)}{tr("辆")}</b></li>
              <li><span>{tr("长期搁置")}</span><b>{tr(backend?String(monitoring.offline7??"—"):0)}{tr("辆")}</b></li>
            </ul>
          </div>
        </section>
        <div className="bs-charts">
          <TrendChart title={"总里程趋势(单位:KM)"} values={trend} unit="KM" color="#33D9FE" />
          <TrendChart title={"平均车速趋势(单位:KM/H)"} values={speedTrend} unit="KM/H" color="#C8E13B" />
          <TrendChart title={"运行时长趋势(单位:H)"} values={hourTrend} unit="H" color="#2AE285" />
        </div>
      </> : <>
        <section className="bs-panel bs-security">
          <h2>{tr("安全大屏 · 报警概览")}</h2>
          <div className="bs-kpis"><div><span>{tr("报警总数")}</span><b>{tr(backend?String(safety.alarmCount??"—"):0)}</b><small>{tr("次")}</small></div><div><span>{tr("今日在线")}</span><b>{tr(online)}</b><small>{tr("辆")}</small></div><div><span>{tr("行驶车辆")}</span><b>{tr(running)}</b><small>{tr("辆")}</small></div></div>
          <div className="bs-alarm-note">{tr(backend?"近30天已入库报警；可在报警管理中查看详情。":"报警证据：本地演示无真实报警图片或视频。")}</div>
          <ul className="bs-alarm-list">{(backend?((safety.types as {label:string;value:number}[]|undefined)||[]):[{label:"超速报警",value:0},{label:"疲劳驾驶",value:0},{label:"围栏报警",value:0}]).map(item=><li key={item.label}><span>{tr(item.label)}</span><b>{tr(item.value)}</b></li>)}</ul>
        </section>
        <div className="bs-charts">
          <TrendChart title={"报警趋势(单位:次)"} values={backend?((safety.trend as {value:number}[]|undefined)||[]).map(point=>point.value):Array.from({ length: 30 }, (_, i) => Math.round(2 + Math.cos(i / 2.6) * 2 + (i % 4)))} unit="次" color="#ff6b6b" />
          <section className="bs-chart"><div className="bs-chart-head"><h3>{tr("近30天车辆报警Top10")}</h3><span>{tr(backend?"入库事实":"演示")}</span></div>{backend&&Array.isArray(safety.top10)&&safety.top10.length?<ol>{(safety.top10 as Record<string,unknown>[]).map(row=><li key={String(row.vehicleId)}>{tr(String(row.车牌号||row.vehicleId))}　{tr(String(row.报警次数))}{tr("次")}</li>)}</ol>:<div className="bs-empty">{tr("当前区间暂无报警")}</div>}</section>
          <section className="bs-chart"><div className="bs-chart-head"><h3>{tr("报警证据")}</h3><span>{tr("演示")}</span></div><div className="bs-empty">{tr("未接入报警图片 / 视频")}</div></section>
        </div>
      </>}
      <div className="bs-side-tools"><button aria-label={tr("全屏")} onClick={() => { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => notify("当前浏览器不支持全屏")); else document.exitFullscreen(); }}><Maximize size={16} /></button><a href="#/index" aria-label={tr("返回监控中心")}><ChevronLeft size={16} />{tr("返回")}</a></div>
      <div className="bs-clock"><Clock3 size={14} />{tr(backend?(error||"数据来自入库事实，每分钟更新"):"本地演示 · 数据非实时")}</div>
    </div>
  </div>;
}
