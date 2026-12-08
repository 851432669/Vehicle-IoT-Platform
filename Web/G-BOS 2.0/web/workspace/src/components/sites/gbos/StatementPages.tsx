"use client";
import { useLocale } from "@/lib/i18n/react";

import { DataPage, StatCards, BarChart, DonutChart } from "./DataPage";
import { makeRows, vehicles, type Column } from "./data";


const orgSelect = ["威驰腾", "售后", "城巴客户", "研发中心"];

export function OfflineStatPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "终端号", "生产序号", "能源类型", "车型", "最后GPS时间", "离线时长", "最后地理位置"].map(label => ({ key: label, label }));
  return <DataPage title={"在离线统计"} notify={notify} exportName="在离线统计-演示.csv"
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "input", label: "终端号", placeholder: "请输入终端号" }, { kind: "select", label: "能源类型", options: ["纯电动", "混合动力"] }, { kind: "select", label: "离线天数", options: ["1天以上", "3天以上", "7天以上", "30天以上"] }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function TodayMileagePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "组织名称", "车辆状态", "最后车速(km/h)", "里程计算方式", "当日已行驶里程(km)", "最后上线时间", "最后地理位置"].map(label => ({ key: label, label }));
  return <DataPage title={"今日里程"} notify={notify} exportName="今日里程-演示.csv"
    filters={[{ kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "组织名称", options: orgSelect }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

export function MileageStatPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  const columns: Column[] = ["车辆", "日期", "终端号", "组织名称", "里程(km)", "里程计算方式", "运行时长", "停车时长", "离线时长"].map(label => ({ key: label, label }));
  return <DataPage title={"运行统计"} notify={notify} exportName="运行统计-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "check", label: "显示未运行车辆", text: "显示未运行车辆" }, { kind: "select", label: "统计方式", options: ["按天", "汇总"] }]}
    columns={columns} rows={makeRows(columns, 4)} />;
}

const alarmTypes = [
  "超速报警", "超速报警(平台)", "疲劳驾驶", "疲劳驾驶(平台)",
  "进入围栏报警", "离开围栏报警", "线路偏离报警", "围栏超速", "进线路报警", "出线路报警", "路段超速报警", "前向碰撞报警",
  "车道偏离报警", "车距过近报警", "行人碰撞报警", "频繁变道报警", "道路标识超限报警", "障碍物报警", "急加速报警", "急减速报警", "急转弯报警",
];

const alarmColumns: Column[] = [
  "车辆", "所属组织", "报警次数", "总里程(km)", "百公里报警次数",
  ...alarmTypes.flatMap(type => [`${type}次数`, `${type}百公里次数`]),
].map(label => ({ key: label, label }));

export function AlarmStatPage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  return <DataPage title={"报警统计分析"} notify={notify} exportName="报警统计分析-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "组织名称", options: orgSelect }, { kind: "select", label: "报警类型", options: ["超速报警", "疲劳驾驶", "围栏报警", "ADAS报警"] }, { kind: "select", label: "报警等级", options: ["一级", "二级", "三级"] }]}
    columns={alarmColumns} rows={makeRows(alarmColumns, 3)} pageSize={10}>
    <div className="data-chart-row">
      <BarChart title={"报警趋势（演示）"} data={[{ label: "10-24", value: 2 }, { label: "10-25", value: 5 }, { label: "10-26", value: 3 }, { label: "10-27", value: 6 }, { label: "10-28", value: 4 }]} />
      <DonutChart title={"报警占比（演示）"} data={[{ label: "超速报警(平台)", value: 8, color: "#409eff" }, { label: "疲劳驾驶(平台)", value: 2, color: "#67c23a" }, { label: "前向碰撞报警", value: 0, color: "#e6a23c" }, { label: "车道偏离报警", value: 0, color: "#909399" }]} />
    </div>
  </DataPage>;
}

const scoreColumns: Column[] = [
  "日期", "车辆", "组织名称", "评分等级", "总评分", "行驶里程(km)", "百公里报警次数", "报警总次数", "车速控制", "规范操作", "区域路线限制",
  "ADAS: 高级驾驶辅助系统", "DSM: 驾驶员状态监测系统", "超速报警", "超速报警(平台)", "疲劳驾驶", "疲劳驾驶(平台)", "进入围栏报警",
  "离开围栏报警", "线路偏离报警", "围栏超速", "进线路报警", "出线路报警", "路段超速报警", "前向碰撞报警", "车道偏离报警",
].map(label => ({ key: label, label }));

export function DrivingScorePage({ notify }: { notify: (m: string) => void }) {
  useLocale();
  return <DataPage title={"驾驶评分"} notify={notify} exportName="驾驶评分-演示.csv"
    filters={[{ kind: "range", label: "日期" }, { kind: "select", label: "车辆", options: vehicles.map(v => v.name) }, { kind: "select", label: "统计方式", options: ["天", "月"] }]}
    columns={scoreColumns} rows={makeRows(scoreColumns, 3)}>
    <StatCards title={"车辆安全得分等级分布（演示）"} items={[{ label: "A", value: 3, suffix: "次", color: "#67c23a" }, { label: "B", value: 1, suffix: "次", color: "#409eff" }, { label: "C", value: 0, suffix: "次", color: "#e6a23c" }, { label: "D", value: 0, suffix: "次", color: "#f56c6c" }]} />
  </DataPage>;
}
