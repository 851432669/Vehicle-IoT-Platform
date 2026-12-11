import { useEffect, useRef, useState } from "react";
import { paintReportChart, previousPointDelta, type ReportChart } from "./report-charts";

const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });

export function ReportChartCard({ chart }: { chart: ReportChart }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(-1);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    const { width, height } = size;
    if (!element || !ctx || !width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (element.width !== pixelWidth) element.width = pixelWidth;
    if (element.height !== pixelHeight) element.height = pixelHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    paintReportChart(ctx, chart, 0, 0, width, height, active);
  }, [chart, active, size]);

  const label = chart.labels[active];
  return (
    <figure className="ai-report-plot" aria-label={chart.title}>
      <canvas
        ref={canvas}
        tabIndex={chart.labels.length ? 0 : undefined}
        aria-label={`${chart.title}，灰色区间表示无记录，用左右键查看数据点`}
        onPointerMove={event => {
          const { left, width } = event.currentTarget.getBoundingClientRect();
          const fraction = (event.clientX - left - 56) / (width - 76);
          setActive(fraction >= 0 && fraction < 1 ? Math.floor(fraction * chart.labels.length) : -1);
        }}
        onPointerLeave={() => setActive(-1)}
        onBlur={() => setActive(-1)}
        onKeyDown={event => {
          if (event.key === "Escape") setActive(-1);
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          setActive(index => Math.max(0, Math.min(chart.labels.length - 1, index + (event.key === "ArrowRight" ? 1 : -1))));
        }}
      />
      <div className="ai-report-plot-readout" aria-live="polite">
        {label && (
          <>
            <strong>{label}</strong>
            {chart.series.map(series => {
              const value = series.values[active];
              const band = series.range?.[active];
              const change = chart.kind === "line" && !series.dashed ? previousPointDelta(series.values, active) : null;
              return (
                <span key={series.name}>
                  <i style={{ background: series.color }} />
                  {series.name} {value == null ? "无记录" : `${number.format(value)} ${chart.unit}`}
                  {change && `（较 ${chart.labels[change.index]} ${change.delta > 0 ? "+" : ""}${number.format(change.delta)} ${chart.unit}）`}
                  {band && `（${number.format(band[0])}–${number.format(band[1])}）`}
                </span>
              );
            })}
          </>
        )}
      </div>
    </figure>
  );
}
