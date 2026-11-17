"use client";
import { t as tr, useLocale, fullText } from "@/lib/i18n/react";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { allNavItems } from "./data";

import { useAccess } from "./AccessContext";
import { canOpenPage } from "@/lib/access-policy";

const items = [{ path: "/overview", title: "运营概览" }, ...allNavItems(), { path: "/info/profile", title: "个人中心" }, { path: "/info/habit", title: "使用习惯" }];

/** 顶部功能搜索保留快捷键，界面仅展示功能名称。 */
export function V2Chrome({ navigate }: { navigate: (path: string) => void }) {
  useLocale();
  const level = useAccess();
  const [searchOpen, setSearchOpen] = useState(false), [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null), dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const matches = items.filter(item => canOpenPage(level, item.path) && (item.title + " " + tr(item.title) + " " + fullText(item.title) + " " + item.path).toLowerCase().includes(query.toLowerCase().trim()));
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearchOpen(old => !old); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (searchOpen) { dialog.current?.showModal(); input.current?.focus(); }
    else if (dialog.current?.open) { dialog.current.close(); trigger.current?.focus(); }
  }, [searchOpen]);
  /** 打开原业务路由后关闭搜索并清空关键词。 */
  function go(path: string) { navigate(path); setSearchOpen(false); setQuery(""); }
  return <div className="atlas-header-tools"><div className="atlas-search-shell"><span className="atlas-search-glow" aria-hidden="true"/><span className="atlas-search-ring" aria-hidden="true"/><button ref={trigger} className="atlas-function-search" aria-label={tr("搜索所有功能")} title={tr("功能搜索 (Ctrl K)")} onClick={() => setSearchOpen(true)}><Search size={17}/><span>{tr("功能搜索")}</span></button></div>
    <dialog ref={dialog} className="v2-search-dialog" onCancel={() => setSearchOpen(false)} onClick={event => { if (event.target === event.currentTarget) setSearchOpen(false); }}><div className="v2-search-box"><label className="atlas-search-field"><Search size={20}/><input ref={input} aria-label={tr("搜索页面名称")} placeholder=" " value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && matches[0]) go(matches[0].path); }}/><span>{tr("搜索页面名称，如车辆、报警、动力电池…")}</span></label><button aria-label={tr("关闭功能搜索")} onClick={() => setSearchOpen(false)}><X size={20}/></button></div><div className="v2-search-results">{matches.length ? matches.map(item => <button key={item.path} onClick={() => go(item.path)}><span>{tr(item.title)}</span><ArrowRight size={17}/></button>) : <p>{tr("没有匹配的功能，请尝试其他关键词。")}</p>}</div><footer><span>{tr(matches.length)}{tr(" 个功能入口")}</span><span>{tr("Esc 关闭 · Enter 打开首项")}</span></footer></dialog>
  </div>;
}
