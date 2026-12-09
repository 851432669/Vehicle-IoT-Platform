import { businessDate } from "./simulation-context";
import { beijingInputTime, beijingTime } from "./beijing-time";
import { type Column, type DemoRow, type FilterField } from "./data";

export type FilterValues = Record<string, string>;

const FULL_DATETIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})$/;
const SHORT_DATETIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** 将日期或日期时间统一规整为边界值；precision 为 datetime 时起止分别补齐 00:00:00 / 23:59:59。 */
export function normalizeRangeEndpoint(value: string | undefined, bound: "from" | "to", precision: "date" | "datetime" = "date"): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  if (precision === "date") {
    const day = raw.slice(0, 10);
    return DATE_ONLY.test(day) ? day : "";
  }
  const full = raw.match(FULL_DATETIME);
  if (full) return `${full[1]} ${full[2]}`;
  const hm = raw.match(SHORT_DATETIME);
  if (hm) return `${hm[1]} ${hm[2]}:${bound === "from" ? "00" : "59"}`;
  if (DATE_ONLY.test(raw)) return `${raw} ${bound === "from" ? "00:00:00" : "23:59:59"}`;
  return "";
}

/** 界面结束时间精确到秒（闭区间），提交半开区间 [from, to) 后端时顺延 1 秒以包含末尾该秒。 */
export function exclusiveDatetimeEnd(value: string): string {
  const normalized = normalizeRangeEndpoint(value, "to", "datetime");
  if (!normalized) return value;
  const epochMs = beijingInputTime(normalized.replace(" ", "T"));
  return Number.isFinite(epochMs) ? beijingTime(epochMs + 1000) : normalized;
}

export function initialFilters(filters: FilterField[]): FilterValues {
  return Object.fromEntries(filters.flatMap(field => {
    if (field.kind !== "range") return [[field.label, field.kind === "check" ? "true" : ""]];
    const precision = field.precision || "date";
    const defaultDay = businessDate();
    return [
      [field.label + ":from", normalizeRangeEndpoint(field.from || defaultDay, "from", precision)],
      [field.label + ":to", normalizeRangeEndpoint(field.to || defaultDay, "to", precision)],
    ];
  }));
}
const aliases: Record<string, string[]> = {
  车辆: ["车辆", "车牌号", "车辆名称"], 组织名称: ["组织名称", "组织", "所属组织"],
  用户名称: ["用户名称", "创建人"], 规则状态: ["状态"], 时间: ["数据时间", "开始时间", "创建时间", "日期"],
  日期: ["日期", "数据时间", "开始时间", "创建时间", "提醒日期"],
  "持续时长 >=": ["持续时长(秒)"],
};
export function filterRows(rows: DemoRow[], filters: FilterField[], values: FilterValues, columns: Column[]): DemoRow[] {
  return rows.filter(row => filters.every(field => {
    const keys = field.key ? [field.key] : [field.label, ...(aliases[field.label] || [])];
    const key = keys.find(key => row[key] !== undefined) || columns.find(c => keys.includes(c.label))?.key;
    if (field.kind === "check") return values[field.label] !== "false" || !field.label.includes("未运行") || Number(row["里程(km)"] || row["行驶里程(km)"]) > 0;
    if (field.kind === "range") {
      const from = values[field.label + ":from"], to = values[field.label + ":to"];
      if (!from && !to) return true;
      const precision = field.precision || "date";
      if (precision === "datetime") {
        const stamp = beijingTime(String(key ? row[key] : ""));
        if (stamp === "—") return false;
        const normFrom = normalizeRangeEndpoint(from, "from", "datetime");
        const normTo = normalizeRangeEndpoint(to, "to", "datetime");
        return (!normFrom || stamp >= normFrom) && (!normTo || stamp <= normTo);
      }
      const date = String(key ? row[key] : "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(date) && (!from || date >= from) && (!to || date <= to);
    }
    const value = (values[field.label] || "").trim();
    if (!value || value === "全部" || field.label === "组织名称" && value === "威驰腾") return true;
    const cell = String(key ? row[key] : "");
    if (field.label.includes(">=")) return Number(cell) >= Number(value);
    return field.kind === "select" ? cell === value : cell.toLocaleLowerCase().includes(value.toLocaleLowerCase());
  }));
}

/** RFC4180 CSV, including quoted commas, CRLF and embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], value = "", quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') { if (quoted && input[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (ch === ',' && !quoted) { row.push(value); value = ""; }
    else if ((ch === '\n' || ch === '\r') && !quoted) { if(ch === '\r' && input[i+1] === '\n') i++; row.push(value); if(row.some(Boolean)) rows.push(row); row = []; value = ""; }
    else value += ch;
  }
  if (quoted) throw new Error("CSV 引号未闭合");
  row.push(value); if(row.some(Boolean)) rows.push(row);
  return rows;
}
