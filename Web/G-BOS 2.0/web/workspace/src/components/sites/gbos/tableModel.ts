import { businessDate } from "./simulation-context";
import { type Column, type DemoRow, type FilterField } from "./data";

export type FilterValues = Record<string, string>;
export function initialFilters(filters: FilterField[]): FilterValues {
  return Object.fromEntries(filters.flatMap(field => field.kind === "range"
    ? [[field.label + ":from", field.from || businessDate()], [field.label + ":to", field.to || businessDate()]]
    : [[field.label, field.kind === "check" ? "true" : ""]]));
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
