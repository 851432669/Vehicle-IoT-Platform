"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useState } from "react";
/** 显示统计卡片，数值由调用页面提供。 */
export function StatCards({ items, title }: { items: { label: string; value: string | number; suffix?: string; color?: string }[]; title?: string }) {
  useLocale();
  return <section className="data-card stat-card">
    {title && <div className="data-card-head"><span>{tr(title)}</span></div>}
    <div className="stat-grid">{items.map(item => <div className="stat-item" key={item.label}><span>{tr(item.label)}</span><strong style={item.color ? { color: item.color } : undefined}>{tr(item.value)}<small>{tr(item.suffix)}</small></strong></div>)}</div>
  </section>;
}

/** 渲染柱状趋势，空序列保持空状态。 */
export function BarChart({ title, data, suffix = "" }: { title: string; data: { label: string; value: number }[]; suffix?: string }) {
  useLocale();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map(item => item.value));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{tr(title)}</span><div className="spacer" /><span className="chart-legend">{tr("本地演示数据 · 单位")}{tr(suffix || "次")}</span></div>
    <div className="bar-chart">{data.map((item, index) => <div className="bar-col" key={item.label}><span>{tr(item.value)}</span><button type="button" className={active === index ? "is-active" : ""} aria-label={tr(`${item.label}：${item.value}${suffix}`)} style={{ height: `${Math.max(6, item.value / max * 130)}px` }} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} onKeyDown={event => { if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return; event.preventDefault(); const next = (index + (event.key === "ArrowRight" ? 1 : -1) + data.length) % data.length; (event.currentTarget.closest(".bar-chart")?.querySelectorAll("button")[next] as HTMLButtonElement)?.focus(); }}>{active === index && <b role="tooltip">{tr(item.label)} · {tr(item.value)}{tr(suffix)}</b>}</button><small>{tr(item.label)}</small></div>)}</div>
  </section>;
}

/** 渲染分类占比，颜色与图例一一对应。 */
export function DonutChart({ title, data }: { title: string; data: { label: string; value: number; color: string }[] }) {
  useLocale();
  const total = Math.max(1, data.reduce((sum, item) => sum + item.value, 0));
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const offsets = data.map((_, index) => data.slice(0, index).reduce((sum, item) => sum + item.value / total * circumference, 0));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{tr(title)}</span></div>
    <div className="donut-wrap">
      <svg viewBox="0 0 160 160" role="img" aria-label={tr(title)}>
        <circle cx="80" cy="80" r={radius} fill="none" stroke="#eef2f7" strokeWidth="18" />
        {data.map((item, index) => {
          const length = item.value / total * circumference;
          return <circle key={item.label} cx="80" cy="80" r={radius} fill="none" stroke={item.color} strokeWidth="18" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offsets[index]} transform="rotate(-90 80 80)" />;
        })}
        <text x="80" y="76" textAnchor="middle" fontSize="22" fill="#333">{tr(total)}</text>
        <text x="80" y="96" textAnchor="middle" fontSize="11" fill="#99a1ab">{tr("总数")}</text>
      </svg>
      <ul className="donut-legend">{data.map(item => <li key={item.label}><i style={{ background: item.color }} />{tr(item.label)}<b>{tr(item.value)}</b></li>)}</ul>
    </div>
  </section>;
}
