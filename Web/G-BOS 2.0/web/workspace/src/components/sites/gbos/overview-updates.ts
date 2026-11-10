export type Update = { title: string; detail: string; time: string; day: number; kind: "alarm" | "vehicle" | "service"; path: string };
export const updates: Update[] = [
  { title: "报警已处理", detail: "演示车辆-001 · 超速报警已确认", time: "11:20", day: 0, kind: "alarm", path: "/base/Irregular" },
  { title: "车辆上线", detail: "演示车辆-002 · 终端连接恢复", time: "11:15", day: 0, kind: "vehicle", path: "/index" },
  { title: "维保记录更新", detail: "演示车辆-003 · 例行保养记录已更新", time: "11:00", day: 0, kind: "service", path: "/base/maintenance/MainRecord" },
  { title: "待处理报警", detail: "演示车辆-004 · 请查看异常事件", time: "10:45", day: 0, kind: "alarm", path: "/base/Irregular" },
  { title: "车辆资料更新", detail: "演示车辆-001 · 资产信息已更新", time: "10:30", day: 0, kind: "vehicle", path: "/manageCenter/vehicles" },
  { title: "年检提醒", detail: "演示车辆-002 · 请查看到期提醒", time: "09:58", day: 0, kind: "service", path: "/base/maintenance/expireQuery" },
  { title: "历史轨迹入库", detail: "演示车辆-003 · 行驶记录可回放", time: "09:02", day: 0, kind: "vehicle", path: "/history/playline" },
  { title: "报警已处理", detail: "演示车辆-002 · 昨日异常已确认", time: "16:40", day: 1, kind: "alarm", path: "/base/Irregular" },
  { title: "维保记录新增", detail: "演示车辆-001 · 昨日保养记录", time: "14:10", day: 1, kind: "service", path: "/base/maintenance/MainRecord" },
  { title: "车辆资料更新", detail: "演示车辆-004 · 本周资产信息", time: "10:20", day: 3, kind: "vehicle", path: "/manageCenter/vehicles" },
];
