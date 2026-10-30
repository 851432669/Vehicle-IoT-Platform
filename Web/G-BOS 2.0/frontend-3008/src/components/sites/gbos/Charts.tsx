"use client";
/** 显示统计卡片，数值由调用页面提供。 */
export function StatCards({ items, title }: { items: { label: string; value: string | number; suffix?: string; color?: string }[]; title?: string }) {
  return <section className="data-card stat-card">
    {title && <div className="data-card-head"><span>{title}</span></div>}
    <div className="stat-grid">{items.map(item => <div className="stat-item" key={item.label}><span>{item.label}</span><strong style={item.color ? { color: item.color } : undefined}>{item.value}<small>{item.suffix}</small></strong></div>)}</div>
  </section>;
}

/** 渲染柱状趋势，空序列保持空状态。 */
export function BarChart({ title, data, suffix = "" }: { title: string; data: { label: string; value: number }[]; suffix?: string }) {
  const max = Math.max(1, ...data.map(item => item.value));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{title}</span><div className="spacer" /><span className="chart-legend">本地演示数据 · 单位{suffix || "次"}</span></div>
    <div className="bar-chart">{data.map(item => <div className="bar-col" key={item.label}><span>{item.value}</span><div style={{ height: `${Math.max(6, item.value / max * 130)}px` }} /><small>{item.label}</small></div>)}</div>
  </section>;
}

/** 渲染分类占比，颜色与图例一一对应。 */
export function DonutChart({ title, data }: { title: string; data: { label: string; value: number; color: string }[] }) {
  const total = Math.max(1, data.reduce((sum, item) => sum + item.value, 0));
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const offsets = data.map((_, index) => data.slice(0, index).reduce((sum, item) => sum + item.value / total * circumference, 0));
  return <section className="data-card chart-card">
    <div className="data-card-head"><span>{title}</span></div>
    <div className="donut-wrap">
      <svg viewBox="0 0 160 160" role="img" aria-label={title}>
        <circle cx="80" cy="80" r={radius} fill="none" stroke="#eef2f7" strokeWidth="18" />
        {data.map((item, index) => {
          const length = item.value / total * circumference;
          return <circle key={item.label} cx="80" cy="80" r={radius} fill="none" stroke={item.color} strokeWidth="18" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offsets[index]} transform="rotate(-90 80 80)" />;
        })}
        <text x="80" y="76" textAnchor="middle" fontSize="22" fill="#333">{total}</text>
        <text x="80" y="96" textAnchor="middle" fontSize="11" fill="#99a1ab">总数</text>
      </svg>
      <ul className="donut-legend">{data.map(item => <li key={item.label}><i style={{ background: item.color }} />{item.label}<b>{item.value}</b></li>)}</ul>
    </div>
  </section>;
}
