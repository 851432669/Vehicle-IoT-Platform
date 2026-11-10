/** 统一以北京时间的日历日处理展示与查询窗口，不依赖浏览器时区。 */
export function beijingDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
/** 包含北京时间今天在内，倒推指定日数；每个点都对应一个真实日历日。 */
export function recentBeijingDays(days: number, now: Date = new Date()): string[] {
  const end = Date.parse(beijingDate(now) + "T00:00:00+08:00");
  return Array.from({ length: days }, (_, index) => beijingDate(new Date(end - (days - 1 - index) * 86400000)));
}
/** 返回示例日里程，日期相同则数值相同，切换7天/30天不会改变重叠日期。 */
export function sampleMileage(date: string): number { return 280 + (Math.floor(Date.parse(date + "T00:00:00Z") / 86400000) * 47 % 421); }
