let snapshotDate = "";
let firstDate = "";
/** 运行时模拟日期只影响报表默认值，不改北京时间的最近7/30天。 */
export function setBusinessSnapshotDate(date: string, fromDate = "") {
  snapshotDate = date;
  firstDate = fromDate;
}
/** 未启用模拟事实库时沿用真实北京时间。 */
export function businessDate() {
  return (
    snapshotDate ||
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(
      new Date(),
    )
  );
}

/** 历史模拟期用于报警待办筛选，不把过去未完成的报警漏掉。 */
export function businessFromDate() {
  return firstDate;
}
