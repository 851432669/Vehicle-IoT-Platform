"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, Bell, BatteryCharging, Bus, Camera, ChartNoAxesCombined, ChevronLeft, ChevronRight, ClipboardList, Cpu, FileClock, Folder, Gauge, History, MapPinned, MessageSquare, Monitor, Settings2, ShieldCheck, Users, Video, Wrench, Zap } from "lucide-react";
import { MenuMorph } from "./MenuMorph";
import { type NavGroup, type NavItem } from "./data";

import { navigationFor, useAccess } from "./AccessContext";
import { preloadPage } from "./preload-page";

type Entry = { title: string; path?: string; children?: Entry[] };
/** 从原功能目录生成菜单，保留所有入口和原有层级。 */
function entries(groups: NavGroup[]): Entry[] {
  return groups.flatMap(group => group.title ? [{ title: group.title, children: [...(group.items || []), ...entries(group.subs || [])] }] : [...(group.items || []), ...entries(group.subs || [])]);
}
/** 使用同一套SVG组件覆盖全部菜单图标，避免外部图片缺失。 */
function iconFor(title: string) {
  return /报警|告警/.test(title) ? Bell : /监控|围栏|地图|定位/.test(title) ? MapPinned : /历史回放/.test(title) ? History : /录像|视频/.test(title) ? Video : /照片/.test(title) ? Camera : /消息/.test(title) ? MessageSquare : /权限/.test(title) ? ShieldCheck : /人员|用户|角色|组织/.test(title) ? Users : /大数据|大屏/.test(title) ? Monitor : /能耗|动力电池/.test(title) ? BatteryCharging : /充电/.test(title) ? Zap : /机务|维保|年检|保险|到期/.test(title) ? Wrench : /统计报表|分析|统计/.test(title) ? ChartNoAxesCombined : /CAN|协议|解析|采集|指令/.test(title) ? Cpu : /日志|记录/.test(title) ? FileClock : /故障|系统|控制/.test(title) ? Activity : /车辆|管理中心/.test(title) ? Bus : /规则|设置/.test(title) ? Settings2 : /报表/.test(title) ? ClipboardList : /评分/.test(title) ? Gauge : Folder;
}
/** 当前叶子及其父级共同保持选中态。 */
function contains(item: Entry, route: string): boolean { return item.path === route || Boolean(item.children?.some(child => contains(child, route))); }

/** 子菜单保留父项高亮；焦点和鼠标使用相同的展开反馈。 */
function MenuBranch({ items, route, navigate }: { items: Entry[]; route: string; navigate: (path: string) => void }) {
  useLocale();
  const [active, setActive] = useState("");
  const [left, setLeft] = useState(false);
  return <div className="business-menu" role="menu">{items.map(item => {
    const Icon = iconFor(item.title), expanded = active === item.title, selected = contains(item, route);
    const open = (element: HTMLElement) => { if (item.path) preloadPage(item.path); setActive(item.title); setLeft(element.getBoundingClientRect().right + 230 > window.innerWidth); };
    return <div className="business-menu-entry" key={item.title} onMouseEnter={event => open(event.currentTarget)} onMouseLeave={() => setActive("")}>
      <button role="menuitem" className={expanded || selected ? "menu-highlight" : ""} aria-current={item.path === route ? "page" : undefined} aria-haspopup={item.children ? "menu" : undefined} aria-expanded={item.children ? expanded : undefined} onFocus={event => open(event.currentTarget)} onClick={event => item.path ? navigate(item.path) : open(event.currentTarget)}><Icon size={18}/><span>{tr(item.title)}</span>{item.children && <ChevronRight className="menu-chevron" size={14}/>}</button>
      {item.children && expanded && <div className={"business-flyout" + (left ? " opens-left" : "")}><MenuBranch items={item.children} route={route} navigate={navigate}/></div>}
    </div>;
  })}</div>;
}

/** 顶部导航保持原分组和CAN协议层级，并按当前路由标识所属模块。 */
export function BusinessNavigation({ navigate, route }: { navigate: (path: string) => void; route: string }) {
  const locale = useLocale();
  const menu = navigationFor(useAccess());
  const [open, setOpen] = useState<number | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 60 });
  const [scroll, setScroll] = useState({ overflow: false, left: false, right: false });
  const navId = useId();
  const nav = useRef<HTMLDivElement>(null), popup = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!nav.current || !rail.current) return;
    const observer = new ResizeObserver(() => {
      if (nav.current && rail.current) updateScroll(nav.current, rail.current);
    });
    observer.observe(nav.current);
    observer.observe(rail.current);
    return () => observer.disconnect();
  }, [locale, menu.length]);

  useEffect(() => {
    const close = (event: PointerEvent) => { if (!nav.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(null); };
    const reposition = () => setOpen(null);
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", escape); window.addEventListener("resize", reposition);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); window.removeEventListener("resize", reposition); };
  }, []);

  function updateScroll(container: HTMLDivElement, element: HTMLElement) {
    const overflow = element.scrollWidth > container.clientWidth + 1;
    const left = overflow && element.scrollLeft > 1;
    const right = overflow && element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setScroll(previous => previous.overflow === overflow && previous.left === left && previous.right === right
      ? previous : { overflow, left, right });
  }

  function slide(direction: -1 | 1) {
    const element = rail.current;
    if (!element) return;
    setOpen(null);
    element.scrollBy({
      left: direction * element.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  function contents(index: number) {
    const result = entries(menu[index].groups), can = result.find(item => item.title === "CAN报文管理");
    if (can?.children) { const list = can.children as NavItem[]; can.children = [list[0], { title: "协议管理", children: list.slice(1, 4) }, { title: "日志管理", children: list.slice(4, 6) }, list[6]]; }
    return result;
  }
  return <div className="business-navigation" ref={nav}>
    {scroll.overflow && <button type="button" className="business-nav-arrow" aria-controls={navId}
      aria-label={tr("向左滚动菜单")} disabled={!scroll.left} onClick={() => slide(-1)}><ChevronLeft size={17} /></button>}
    <nav className="business-nav" id={navId} ref={rail} aria-label={tr("业务导航")} onScroll={event => {
      if (nav.current) updateScroll(nav.current, event.currentTarget);
      setOpen(null);
    }}>{menu.map((section, index) => {
    const selected = entries(section.groups).some(item => contains(item, route));
    return <button key={section.title} className={selected ? "nav-current" : ""} aria-haspopup="menu" aria-expanded={open === index} onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setPosition({ left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)), top: Math.max(8, Math.min(rect.bottom + 7, window.innerHeight - Math.min(entries(section.groups).length * 40 + 14, window.innerHeight - 16) - 8)) }); setOpen(open === index ? null : index); }}><span>{tr(section.title)}</span><MenuMorph open={open === index}/></button>;
    })}</nav>
    {scroll.overflow && <button type="button" className="business-nav-arrow" aria-controls={navId}
      aria-label={tr("向右滚动菜单")} disabled={!scroll.right} onClick={() => slide(1)}><ChevronRight size={17} /></button>}
    {open !== null && createPortal(<div ref={popup} className="business-popup" style={position}><MenuBranch key={open} items={contents(open)} route={route} navigate={path => { setOpen(null); navigate(path); }}/></div>, document.body)}
  </div>;
}
