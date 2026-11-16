"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { beijingDate } from "./beijing-time";

/** 日历显示的是日期文本，不把日期当作浏览器本地时间戳提交。 */
function format(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
/** 从已选日期建立月份视图，空值时使用北京时间的当前月。 */
function monthOf(value: string) {
  const today = new Date(beijingDate() + "T12:00:00");
  const date = new Date((value || beijingDate()) + "T12:00:00");
  return Number.isFinite(date.getTime())
    ? new Date(date.getFullYear(), date.getMonth(), 1)
    : new Date(today.getFullYear(), today.getMonth(), 1);
}
/** 两侧月份独立，初次打开时相同月份的结束面板显示下一月，方便跨月选取。 */
function initialMonths(from: string, to: string) {
  const left = monthOf(from),
    end = monthOf(to || from);
  return [
    left,
    left.getTime() === end.getTime()
      ? new Date(left.getFullYear(), left.getMonth() + 1, 1)
      : end,
  ];
}
/** 日期范围共用选择值，开始/结束面板分别维护自己的浏览月份。 */
export function GbosDateRange({
  label,
  from,
  to,
  onChange,
}: {
  label: string;
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const locale = useLocale();
  const [open, setOpen] = useState(false),
    [anchor, setAnchor] = useState(""),
    [months, setMonths] = useState(() => initialMonths(from, to));
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const root = useRef<HTMLDivElement>(null),
    popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (
        !root.current?.contains(event.target as Node) &&
        !popup.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  /** 打开时对齐输入值，导航后不让另一侧月份跟随移动。 */
  function show() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = root.current?.getBoundingClientRect();
    if (rect)
      setPosition({
        left: Math.max(8, Math.min(rect.left, innerWidth - 766)),
        // 矮窗口不强行撑出屏幕，剩余日期内容在弹窗内滚动。
        top: Math.max(8, Math.min(rect.bottom + 8, innerHeight - 348)),
      });
    setMonths(initialMonths(from, to));
    setAnchor("");
    setOpen(true);
  }
  /** 仅更新被操作面板，允许两边独立浏览任意月份。 */
  function move(index: number, delta: number) {
    setMonths((old) =>
      old.map((month, i) =>
        i === index
          ? new Date(month.getFullYear(), month.getMonth() + delta, 1)
          : month,
      ),
    );
  }
  /** 第二次选取后按日期排序，保持开始日期不晚于结束日期。 */
  function select(value: string) {
    if (!anchor) {
      setAnchor(value);
      return;
    }
    onChange(value < anchor ? value : anchor, value < anchor ? anchor : value);
    setOpen(false);
    setAnchor("");
  }
  /** 快捷范围以当前北京时间回推，保持自然日含首尾的定义。 */
  function shortcut(days: number) {
    const end = beijingDate(),
      start = new Date(end + "T12:00:00Z");
    start.setUTCDate(start.getUTCDate() - days + 1);
    onChange(start.toISOString().slice(0, 10), end);
    setOpen(false);
  }
  return (
    <div
      className="gbos-date-range"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          event.stopPropagation();
        }
      }}
    >
      <button
        type="button"
        aria-label={tr("选择" + label)}
        aria-expanded={open}
        onClick={show}
      >
        <CalendarDays size={14} />
      </button>
      <input
        aria-label={tr(label + "开始")}
        placeholder={tr("开始日期")}
        value={from}
        onClick={() => {
          if (!open) show();
        }}
        onChange={(e) => onChange(e.target.value, to)}
        onBlur={(e) => {
          if (e.target.value && !/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
            onChange("", to);
        }}
      />
      <span>~</span>
      <input
        aria-label={tr(label + "结束")}
        placeholder={tr("结束日期")}
        value={to}
        onClick={() => {
          if (!open) show();
        }}
        onChange={(e) => onChange(from, e.target.value)}
        onBlur={(e) => {
          if (e.target.value && !/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
            onChange(from, "");
        }}
      />
      {(from || to) && (
        <button
          className="date-clear"
          type="button"
          aria-label={tr("清空" + label)}
          onClick={() => {
            onChange("", "");
            setOpen(false);
          }}
        >
          <X size={12} />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={popup}
            className="gbos-calendar"
            style={{
              ...position,
              maxHeight: `calc(100dvh - ${position.top + 8}px)`,
            }}
            role="dialog"
            aria-label={tr(label + "日历")}
          >
            <aside>
              {[1, 7, 30, 365].map((days) => (
                <button type="button" key={days} onClick={() => shortcut(days)}>
                  {tr(days === 1
                    ? "今日"
                    : days === 7
                      ? "近一周"
                      : days === 30
                        ? "近一月"
                        : "近一年")}
                </button>
              ))}
              <button type="button" onClick={() => setOpen(false)}>{tr("关闭")}</button>
            </aside>
            <div className="calendar-months">
              {months.map((date, index) => {
                const side = index === 0 ? "开始日期" : "结束日期",
                  startDay = (date.getDay() + 6) % 7;
                return (
                  <section
                    key={index}
                    aria-label={tr(side + "面板")}
                    data-month={format(date).slice(0, 7)}
                  >
                    <div className="calendar-head">
                      <button
                        type="button"
                        aria-label={tr(side + "上个月")}
                        onClick={() => move(index, -1)}
                      >
                        <ChevronLeft size={15} />
                      </button>
                      <span>
                        <small>{tr(side)}</small>
                        {locale === "en" ? new Intl.DateTimeFormat("en", {month:"long",year:"numeric"}).format(date) : `${date.getFullYear()} 年 ${date.getMonth()+1} 月`}</span>
                      <button
                        type="button"
                        aria-label={tr(side + "下个月")}
                        onClick={() => move(index, 1)}
                      >
                        <ChevronRight size={15} />
                      </button>
                    </div>
                    <div className="calendar-grid">
                      {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
                        <span key={day} className="weekday">
                          {tr(day)}
                        </span>
                      ))}
                      {Array.from({ length: 42 }, (_, i) => {
                        const day = new Date(
                            date.getFullYear(),
                            date.getMonth(),
                            i - startDay + 1,
                          ),
                          value = format(day),
                          outside = day.getMonth() !== date.getMonth(),
                          edge =
                            value === (anchor || from) ||
                            (!anchor && value === to),
                          inRange = !anchor && value > from && value < to;
                        return (
                          <button
                            type="button"
                            key={value}
                            aria-label={tr(value)}
                            aria-pressed={edge}
                            className={
                              (outside ? " outside" : "") +
                              (edge ? " edge" : "") +
                              (inRange ? " in-range" : "")
                            }
                            onClick={() => select(value)}
                          >
                            {tr(day.getDate())}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
            <div className="calendar-hint">
              {tr(anchor ? anchor + "　请选择结束日期" : "选择开始日期和结束日期")}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
