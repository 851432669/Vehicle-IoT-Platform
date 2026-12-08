"use client";

import { DataPage } from "./DataPage";
import { beijingDate, recentBeijingDays } from "./beijing-time";
import type { FilterField } from "./data";

const reports = {
  running: {
    title: "原站运行统计",
    columns: ["车辆", "日期", "终端号", "组织名称", "里程(km)", "里程计算方式", "运行时长", "停车时长", "离线时长"],
    note: "逐日运行统计包含未运行车辆。"
  },
  offline: {
    title: "原站在离线快照",
    columns: ["车辆", "组织名称", "终端号", "生产序号", "能源类型", "车型", "最后GPS时间", "离线时长", "最后地理位置"],
    note: "按快照日期查询。最后GPS时间保留原站上报时间。"
  },
  alarms: {
    title: "原站报警明细",
    columns: ["车辆", "组织名称", "报警类型", "报警等级", "车速(km/h)", "报警描述", "报警来源", "风险级别", "报警开始时间", "持续时长",
      "报警结束时间", "发生地点", "处理状态", "处理方式", "处理内容", "处理人", "处理时间"],
    note: "处理状态、处理方式和处理记录来自原站导出的报警明细。"
  }
} as const;

export function OriginalPriorityPage({ kind, notify }: { kind: keyof typeof reports; notify: (message: string) => void }) {
  const report = reports[kind];
  const to = beijingDate();
  const from = kind === "offline" ? to : recentBeijingDays(45)[0];
  const filters: FilterField[] = [
    { kind: "range", label: kind === "offline" ? "快照日期" : "日期", from, to },
    { kind: "input", label: "车辆", placeholder: "输入车辆名称" },
  ];
  return <DataPage title={report.title} filters={filters}
    columns={report.columns.map(label => ({ key: label, label }))} rows={[]}
    note={report.note} notify={notify} emptyText="所选范围内暂无归档记录"
    exportName={report.title + ".csv"} protectCsvFormulas />;
}
