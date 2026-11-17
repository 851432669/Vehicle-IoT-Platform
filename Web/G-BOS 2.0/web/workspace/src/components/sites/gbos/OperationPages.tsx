"use client";
import { t as tr, tv, useLocale, fullText } from "@/lib/i18n/react";

import { Plus } from "lucide-react";
import { SettingsTable } from "./SettingsTable";
import { DataPage, StatCards, BarChart, DonutChart } from "./DataPage";
import { RecordPage, recordFields, type RecordField } from "./RecordPage";
import { makeRows, vehicles, type Column } from "./data";



export function EnergyConsumePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const grouped: {group:string;labels:string[];subgroup?:string}[] = [
    {group:"车辆信息",labels:["组织名称","车辆","车型"]},
    {group:"能耗情况",labels:["日期","出车前SOC(%)","收车后SOC(%)","行驶里程(km)","行驶时长(分钟)","驻车总时长(分钟)","行车空调时长(分钟)","驻车空调时长(分钟)","充电量(kWh)","充电时长(分钟)","总能耗(kWh)","百公里能耗(kWh/100km)"]},
    {group:"档位整体情况",labels:["总条数","D档/条","L档/条","L档占比(%)"]},
    {group:"起步阶段档位统计",labels:["总条数","D档/条","L档/条","L档占比(%)"]},
    {group:"车速",labels:["平均车速(km/h)"]},
    {group:"超速",labels:["50 < 车速 < 55(km/h)","车速 ≥ 55(km/h)"]},
    {group:"评价",labels:["总运行和起步阶段L档占比大于50%(×)"]},
    {group:"全天停车怠速统计",subgroup:"5≤怠速时长<10(分钟)",labels:["怠速次数","怠速时长(分钟)"]},
    {group:"全天停车怠速统计",subgroup:"怠速时长≥10(分钟)",labels:["怠速次数","怠速时长(分钟)"]},
    {group:"制动",labels:["制动总次数"]},
    {group:"加速",labels:["加速踏板深度50以上次数"]},
  ];
  const columns:Column[]=grouped.flatMap(group=>group.labels.map(label=>({key:group.group+":"+(group.subgroup||"")+":"+label,label,group:group.group,subgroup:group.subgroup})));
  return <DataPage title={"车辆能耗"} notify={notify} exportName="车辆能耗-演示.csv"

    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function EnergyAnalysisPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "行驶里程(km)", "总能耗(kWh)", "百公里能耗(kWh/100km)", "充电量(kWh)", "空调能耗(kWh)"].map(label => ({ key: label, label }));
  return <DataPage title={"能耗分析"} notify={notify} exportName="能耗分析-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }]}
    columns={columns} rows={makeRows(columns, 4)}>
    <div className="data-chart-row">
      <BarChart title={"百公里能耗趋势（演示）"} suffix="kWh/100km" data={[{ label: "第1周", value: 72 }, { label: "第2周", value: 68 }, { label: "第3周", value: 75 }, { label: "第4周", value: 63 }]} />
      <DonutChart title={"能耗构成（演示）"} data={[{ label: "行驶能耗", value: 62, color: "#409eff" }, { label: "空调能耗", value: 22, color: "#67c23a" }, { label: "其他", value: 16, color: "#e6a23c" }]} />
    </div>
  </DataPage>;
}

export function AirUsagePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "空调开启时长(分钟)", "行车空调时长(分钟)", "驻车空调时长(分钟)", "空调能耗(kWh)", "占总能耗比例(%)"].map(label => ({ key: label, label }));
  return <DataPage title={"空调使用统计"} notify={notify} exportName="空调使用统计-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function AcTemperaturePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "数据时间", "设定温度(℃)", "车内温度(℃)", "蒸发器温度(℃)", "压缩机状态", "空调模式"].map(label => ({ key: label, label }));
  return <DataPage title={"空调温度监控"} notify={notify} exportName="空调温度监控-演示.csv"
    filters={[{ kind: "range", label: "时间" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function ChargeRecordPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["国家", "组织名称", "时区", "车辆", "车型", "VIN码", "日期", "开始时间", "开始SOC(%)", "结束时间", "结束SOC(%)", "经纬度", "充电量(kWh)"].map(label => ({ key: label, label }));
  return <DataPage title={"充电记录"} notify={notify} exportName="充电记录-演示.csv"
    filters={[{ kind: "range", label: "时间" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "select", label: "充电类型", options: ["快充", "慢充"] }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

const maintainColumns: Column[] = ["车辆", "车牌颜色", "能源类型", "组织名称", "维保类型", "维保日期", "里程(km)", "配件费", "工时费", "其他费", "总费用", "票据号", "经办人", "维保单位", "备注", "创建人", "创建时间", "操作"].map(label => ({ key: label, label }));
const inspectionColumns: Column[] = ["车辆", "能源类型", "组织名称", "年检编号", "年检日期", "到期日期", "年检费", "经办人", "检测机构", "备注", "行驶证图片", "车辆图片", "创建人", "创建时间", "操作"].map(label => ({ key: label, label }));
const insuranceColumns: Column[] = ["车辆", "能源类型", "组织名称", "保单号", "生效日期", "到期日期", "保险类型", "保险公司", "保险费合计", "被保险人", "经办人", "备注", "附件", "创建人", "创建时间", "操作"].map(label => ({ key: label, label }));

export function MaintenancePage({ kind, notify }: { kind: "maintain" | "inspection" | "insurance"; notify: (m: string) => void }) {
  useLocale();

  const config = kind === "maintain"
    ? { title: "维保记录", columns: maintainColumns, filters: [{ kind: "select" as const, label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select" as const, label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "select" as const, label: "维保类型", options: ["常规保养", "维修", "轮胎", "事故维修"] }, { kind: "range" as const, label: "维保日期" }] }
    : kind === "inspection"
      ? { title: "年检记录", columns: inspectionColumns, filters: [{ kind: "select" as const, label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select" as const, label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "range" as const, label: "到期日期" }] }
      : { title: "保险记录", columns: insuranceColumns, filters: [{ kind: "select" as const, label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select" as const, label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "range" as const, label: "到期日期" }] };
  const fields:RecordField[]=kind==="maintain" ? [
    {label:"车辆",required:true,options:vehicles.map(v=>v.name)},{label:"维保类型",required:true,options:["常规保养","维修","轮胎","事故维修"]},{label:"维保日期",required:true,type:"date"},{label:"里程(km)",required:true,type:"number"},
    {label:"票据号"},{label:"经办人"},{label:"配件费",type:"money"},{label:"工时费",type:"money"},{label:"其他费",type:"money"},{label:"总费用",type:"money"},{label:"维保单位"},{label:"备注",type:"textarea"},
  ] : kind==="inspection" ? [
    {label:"车辆",required:true,options:vehicles.map(v=>v.name)},{label:"年检编号"},{label:"年检日期",required:true,type:"date"},{label:"到期日期",required:true,type:"date"},
    {label:"年检费",required:true,type:"money"},{label:"经办人"},{label:"检测机构"},{label:"备注",type:"textarea"},{label:"行驶证图片",type:"image"},{label:"车辆图片",type:"image"},
  ] : [
    {label:"车辆",required:true,options:vehicles.map(v=>v.name)},{label:"保单号"},{label:"生效日期",required:true,type:"date"},{label:"到期日期",required:true,type:"date"},
    {label:"保险类型",required:true,options:["交强险","商业险"]},{label:"保险公司",required:true},{label:"被保险人"},{label:"经办人"},{label:"备注",type:"textarea"},{label:"保单图片",type:"image"},
  ];
  return <RecordPage key={kind} title={config.title} noun={config.title} storageKey={kind} initialRows={makeRows(config.columns,3)} fields={fields} columns={config.columns} filters={config.filters} notify={notify} allowImport={kind==="maintain"}
    extraEditor={kind==="insurance" ? (draft,change)=>{
      const details:{name:string;amount:string;fee:string}[]=(()=>{try{return JSON.parse(String(draft.保单详情||"[]"));}catch{return [];}})();
      const update=(next:typeof details)=>change({保单详情:JSON.stringify(next),保险费合计:next.reduce((sum,row)=>sum+(Number(row.fee)||0),0)});
      return <section className="policy-details"><div><span>{tr("保单详情")}</span><button type="button" onClick={()=>update([...details,{name:"",amount:"",fee:""}])}><Plus size={13}/>{tr("新增")}</button></div><table><thead><tr>{["序号","投保险别","保险金额","保险费","操作"].map(label=><th title={fullText(label)} key={label}>{tr(label)}</th>)}</tr></thead><tbody>{details.map((row,i)=><tr key={i}><td>{tv(i+1)}</td>{(["name","amount","fee"] as const).map((key,j)=><td key={key}><input aria-label={tr(["投保险别","保险金额","保险费"][j]+(i+1))} type={j?"number":"text"} min={0} value={row[key]} onChange={e=>update(details.map((old,index)=>index===i?{...old,[key]:e.target.value}:old))}/></td>)}<td><button type="button" className="text-link" onClick={()=>update(details.filter((_,index)=>index!==i))}>{tr("删除")}</button></td></tr>)}</tbody></table>{!details.length&&<div className="record-terminal-empty">{tr("暂无数据")}</div>}</section>;
    } : undefined}/>;
}
export function ExpireSettingPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["序号", "车辆", "车牌颜色", "组织名称", "能源类型", "维保初始里程(km)", "维保初始日期", "维保间隔里程(km)", "维保间隔天数", "年检提醒提前天数", "保险提醒提前天数", "维保提醒提前天数", "维保提醒提前里程(km)"].map(label => ({ key: label, label }));
  return <SettingsTable storageKey="expiry" fields={recordFields(columns.slice(5).map(c=>c.label))} title={"到期提醒设置"} notify={notify} exportName="到期提醒设置-演示.csv"
    note="备注：红色字体表示当前车辆的到期提醒未设置好。演示数据未接入真实提醒服务。"
    filters={[{ kind: "select", label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "能源类型", options: ["纯电动", "混合动力"] }]}
    columns={columns} rows={makeRows(columns, 4)} actions={[{ label: "批量编辑" }, { label: "保存", primary: true }]} />;
}

export function ExpireQueryPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "VIN码", "能源类型", "维保初始里程(km)", "维保初始日期", "维保间隔里程(km)", "维保间隔天数", "上次维保日期", "上次维保里程(km)", "上次维保后行驶里程(km)", "提前提醒天数", "提前提醒里程(km)", "提醒日期", "到期日期", "提醒内容"].map(label => ({ key: label, label }));
  return <DataPage title={"到期提醒查询"} notify={notify} exportName="到期提醒查询-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "提醒类型", options: ["年检提醒", "保险提醒", "维保提醒"] }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "组织名称", options: ["威驰腾", "售后", "城巴客户", "研发中心"] }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function FaultPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "能源类型", "故障类型", "故障描述", "原始故障码", "开始时间", "结束时间", "持续时长(秒)"].map(label => ({ key: label, label }));
  return <DataPage title={"新能源故障"} notify={notify} exportName="新能源故障-演示.csv"
    filters={[{ kind: "range", label: "时间" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "故障类型", options: ["电池故障", "电机故障", "电控故障", "绝缘故障"] }, { kind: "input", label: "持续时长 >=", placeholder: "秒" }, { kind: "select", label: "故障等级", options: ["零级", "一级", "二级", "三级"] }]}
    columns={columns} rows={makeRows(columns, 4)}>
    <StatCards title={"故障分布（演示）"} items={[{ label: "零级故障", value: 0, suffix: "次", color: "#909399" }, { label: "一级故障", value: 1, suffix: "次", color: "#67c23a" }, { label: "二级故障", value: 1, suffix: "次", color: "#e6a23c" }, { label: "三级故障", value: 0, suffix: "次", color: "#f56c6c" }]} />
  </DataPage>;
}
