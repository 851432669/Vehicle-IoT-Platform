"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

type SpeedPoint = { time: string; speed: number };
const height = 154,
  left = 58,
  right = 20,
  top = 20,
  bottom = height - 34;
const number = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

/** 回放时间文本统一按北京时间解释，横轴按真实时间间隔绘制。 */
function timestamp(text: string) {
  return Date.parse(
    /^\d{4}-\d{2}-\d{2} /.test(text) ? text.replace(" ", "T") + "+08:00" : text,
  );
}
/** 鼠标目标时间通过二分查找匹配最近样本，不创建成千上万个交互节点。 */
function nearest(times: number[], target: number) {
  let low = 0,
    high = times.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (times[mid] < target) low = mid + 1;
    else high = mid;
  }
  return low > 0 &&
    Math.abs(times[low - 1] - target) < Math.abs(times[low] - target)
    ? low - 1
    : low;
}
/** 速度分析提供时间/速度坐标、样本指示与键盘导航，显示值保留一位小数。 */
export function PlaybackSpeedChart({ points }: { points: SpeedPoint[] }) {
  useLocale();
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900),
    [active, setActive] = useState<number | null>(null);
  const series = useMemo(
    () =>
      points
        .map((point) => ({ ...point, at: timestamp(point.time) }))
        .filter(
          (point) => Number.isFinite(point.at) && Number.isFinite(point.speed),
        )
        .sort((a, b) => a.at - b.at),
    [points],
  );
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(320, entries[0].contentRect.width)),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [series.length]);
  if (!series.length) return <p className="playback-empty">{tr("暂无数据")}</p>;
  const times = series.map((point) => point.at),
    start = times[0],
    end = Math.max(start + 1, times[times.length - 1]);
  const maximum = series.reduce(
      (value, point) => Math.max(value, point.speed),
      0,
    ),
    ceiling = Math.max(10, Math.ceil(maximum / 10) * 10);
  const average =
    series.reduce((sum, point) => sum + point.speed, 0) / series.length;
  const x = (at: number) =>
    left + ((at - start) / (end - start)) * (width - left - right);
  const y = (speed: number) => bottom - (speed / ceiling) * (bottom - top);
  const chosen =
    active == null ? null : series[Math.min(active, series.length - 1)];
  /** 将指针坐标换算为时间，提示该时刻最近的真实记录。 */
  function inspect(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect(),
      position = ((event.clientX - box.left) / box.width) * width;
    if (position < left || position > width - right) {
      setActive(null);
      return;
    }
    setActive(
      nearest(
        times,
        start + ((position - left) / (width - left - right)) * (end - start),
      ),
    );
  }
  const multiDay =
    series[0].time.slice(0, 10) !== series[series.length - 1].time.slice(0, 10);
  return (
    <>
      <div className="speed-summary">{tr("最高速度 ")}<strong>{tr(number.format(maximum))}</strong>{tr(" km/h　平均速度")}{tr(" ")}
        <strong>{tr(number.format(average))}</strong> km/h
      </div>
      <div
        ref={host}
        className="speed-chart"
        data-series-length={series.length}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={tr("速度分析：横轴时间（北京时间），纵轴速度（km/h）")}
          tabIndex={0}
          onPointerMove={inspect}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(0)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (
              !["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(
                event.key,
              )
            )
              return;
            event.preventDefault();
            if (event.key === "Escape") {
              setActive(null);
              return;
            }
            setActive((old) =>
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? series.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        series.length - 1,
                        (old ?? 0) + (event.key === "ArrowRight" ? 1 : -1),
                      ),
                    ),
            );
          }}
        >
          <text className="speed-axis-title" x={left} y={11}>{tr("速度（km/h）")}</text>
          {[0, 1, 2, 3, 4].map((tick) => {
            const value = (ceiling * tick) / 4;
            return (
              <g key={tick}>
                <line
                  className="speed-grid"
                  x1={left}
                  x2={width - right}
                  y1={y(value)}
                  y2={y(value)}
                />
                <text
                  className="speed-axis-tick"
                  x={left - 8}
                  y={y(value) + 4}
                  textAnchor="end"
                >
                  {tr(Number.isInteger(value) ? value : value.toFixed(1))}
                </text>
              </g>
            );
          })}
          <line
            className="speed-axis"
            x1={left}
            x2={left}
            y1={top}
            y2={bottom}
          />
          <line
            className="speed-axis"
            x1={left}
            x2={width - right}
            y1={bottom}
            y2={bottom}
          />
          {[0, 1, 2, 3, 4].map((tick) => {
            const at = start + ((end - start) * tick) / 4,
              date = new Date(at + 8 * 3600000).toISOString();
            return (
              <g key={tick}>
                <line
                  className="speed-axis"
                  x1={x(at)}
                  x2={x(at)}
                  y1={bottom}
                  y2={bottom + 4}
                />
                <text
                  className="speed-axis-tick"
                  x={x(at)}
                  y={bottom + 16}
                  textAnchor={
                    tick === 0 ? "start" : tick === 4 ? "end" : "middle"
                  }
                >
                  {tr(multiDay ? date.slice(5, 10) + " " : "")}
                  {tr(date.slice(11, 16))}
                </text>
              </g>
            );
          })}
          <text
            className="speed-axis-title"
            x={width - right}
            y={height - 3}
            textAnchor="end"
          >{tr("时间（北京时间）")}</text>
          <polyline
            className="speed-line"
            points={series
              .map((point) => `${x(point.at)},${y(point.speed)}`)
              .join(" ")}
          />
          {chosen && (
            <g className="speed-crosshair">
              <line x1={x(chosen.at)} x2={x(chosen.at)} y1={top} y2={bottom} />
              <line
                x1={left}
                x2={width - right}
                y1={y(chosen.speed)}
                y2={y(chosen.speed)}
              />
              <circle cx={x(chosen.at)} cy={y(chosen.speed)} r={4} />
            </g>
          )}
        </svg>
        {chosen && (
          <div
            className="speed-tooltip"
            role="status"
            data-time={chosen.time}
            data-speed={chosen.speed}
            style={{
              left: Math.max(6, Math.min(x(chosen.at) + 12, width - 222)),
              top: 8,
            }}
          >
            <time>{tr(chosen.time)}</time>
            <span>{tr("速度 ")}<strong>{tr(number.format(chosen.speed))}</strong> km/h
            </span>
          </div>
        )}
      </div>
    </>
  );
}
