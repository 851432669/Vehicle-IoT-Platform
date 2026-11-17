"use client";
import { useLocale } from "@/lib/i18n/react";

import { BarChart, DonutChart, StatCards } from "./Charts";
type Point = { label: string; value: number };
const colors = ["#409eff", "#67c23a", "#e6a23c", "#f56c6c", "#909399"];

/** 汇总图表使用服务端完整筛选结果，不能继续显示写死的演示趋势。 */
export function BusinessCharts({ summary }: { summary: Record<string, unknown> }) {
  useLocale();
  const trend = points(summary.trend), composition = points(summary.composition), types = points(summary.types), levels = points(summary.levels), grades = points(summary.grades);
  return <>
    {!!levels.length && <StatCards title={"等级分布"} items={levels.map((point, index) => ({ ...point, suffix: "次", color: colors[index % colors.length] }))} />}
    {!!grades.length && <StatCards title={"车辆安全得分等级分布"} items={grades.map((point, index) => ({ ...point, suffix: "次", color: colors[index % colors.length] }))} />}
    {(!!trend.length || !!composition.length || !!types.length) && <div className="data-chart-row">
      {!!trend.length && <BarChart title={"趋势"} data={trend} />}
      {!!composition.length && <DonutChart title={"能耗构成"} data={composition.map((point, index) => ({ ...point, color: colors[index % colors.length] }))} />}
      {!!types.length && <DonutChart title={"报警分布"} data={types.map((point, index) => ({ ...point, color: colors[index % colors.length] }))} />}
    </div>}
  </>;
}

/** 将只读图表序列转换为数值，未知或空指标不构造替代数值。 */
function points(input: unknown): Point[] {
  if (!Array.isArray(input)) return [];
  return input.filter((value): value is Point => value && typeof value.label === "string" && typeof value.value === "number" && Number.isFinite(value.value));
}
