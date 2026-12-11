const beijingDay = new Intl.DateTimeFormat("sv-SE", { timeZone:"Asia/Shanghai", year:"numeric", month:"2-digit", day:"2-digit" });
const beijingClock = new Intl.DateTimeFormat("sv-SE", { timeZone:"Asia/Shanghai", year:"numeric", month:"2-digit", day:"2-digit",
  hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23" });
const dateTime = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

/** 统一以北京时间的日历日处理展示与查询窗口，不依赖浏览器时区。 */
export function beijingDate(now: Date = new Date()): string {
  return beijingDay.format(now);
}
export function beijingTime(value: string | number | Date): string {
  if (typeof value === "string") {
    const parts = value.match(dateTime);
    if (parts && !parts[3]) return parts[1] + " " + parts[2];
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : beijingClock.format(date);
}

export function displayTimestamp<T>(value: T): T | string {
  return typeof value === "string" && dateTime.test(value) ? beijingTime(value) : value;
}

export function beijingInputTime(value: string): number {
  return Date.parse(value + "+08:00");
}
/** 归档中的无时区时间为北京时间，ISO 偏移和 UTC 原样解释。 */
export function telemetryTime(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return Number.NaN;
  const iso = value.trim().replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + "+08:00");
}
/** 包含北京时间今天在内，倒推指定日数；每个点都对应一个真实日历日。 */
export function recentBeijingDays(days: number, now: Date = new Date()): string[] {
  const end = Date.parse(beijingDate(now) + "T00:00:00+08:00");
  return Array.from({ length: days }, (_, index) => beijingDate(new Date(end - (days - 1 - index) * 86400000)));
}
/** 返回示例日里程，日期相同则数值相同，切换7天/30天不会改变重叠日期。 */
export function sampleMileage(date: string): number { return 280 + (Math.floor(Date.parse(date + "T00:00:00Z") / 86400000) * 47 % 421); }
