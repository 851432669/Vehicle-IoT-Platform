"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useEffect, useSyncExternalStore } from "react";
import { businessFromDate, businessDate } from "./simulation-context";
import { Bell, X } from "lucide-react";
import { api, type BusinessPage } from "./business-api";

export type AlarmMessage = { id: string; title: string; message: string; createdAt?: string };
type Snapshot = { unread: number; toast: AlarmMessage | null };
const empty: Snapshot = { unread: 0, toast: null };
let snapshot = empty;
let seen = new Set<string>();
let pending = new Set<string>();
const listeners = new Set<() => void>();
/** 前端消息通道仅负责通知已读，与报警处置状态完全分离。 */
function emit() { listeners.forEach(listener => listener()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** 生产接入方可推送gbos2:alarm事件；相同ID不重复提示，最多保留200个去重标识。 */
export function publishAlarm(message: AlarmMessage, announce = true) {
  if (seen.has(message.id)) return;
  seen.add(message.id); if (seen.size > 200) seen.delete(seen.values().next().value!);
  pending.add(message.id); if (pending.size > 200) pending.delete(pending.values().next().value!); snapshot = { unread: pending.size, toast: announce ? message : snapshot.toast }; emit();
}
/** 查看报警只消除通知未读，不调用业务“处置”接口。 */
function readAll() { pending.clear(); snapshot = { unread: 0, toast: null }; emit(); }
function closeToast() { snapshot = { ...snapshot, toast: null }; emit(); }

/** 提供去重、已读、轮询适配和消息提示；没有后台MQ时不声称接通消息代理。 */
export function AlarmCenter({ route, navigate, backend, ready }: { route: string; navigate: (path: string) => void; backend: boolean; ready: boolean }) {
  useLocale();
  const state = useSyncExternalStore(subscribe, () => snapshot, () => empty);
  useEffect(() => {
    if (!ready) return;
    seen = new Set(); pending = new Set(); snapshot = empty; emit();
    const receive = (event: Event) => { const message = (event as CustomEvent<AlarmMessage>).detail; if (message?.id && message.title) publishAlarm(message); };
    const reset = () => { seen.clear(); readAll(); };
    window.addEventListener("gbos2:alarm", receive); window.addEventListener("gbos2:expired", reset); window.addEventListener("gbos2:session", reset);
    let timer: ReturnType<typeof setInterval> | undefined;
    const controller = new AbortController();
    if (!backend) {
      if (localStorage.getItem("gbos-atlas-alarm-read") !== "yes") publishAlarm({ id: "preview-initial", title: "报警待查看", message: "车辆异常提醒，请进入报警管理查看。" }, false);
    } else {
      let first = true;
      const poll = async () => {
        if (document.hidden) return;
        try {
          const page = await api<BusinessPage>("/gbos2/events/query", "POST", { page: 1, pageSize: 30, filters: businessFromDate()?{from:businessFromDate(),to:businessDate()}:{} }, controller.signal);
          if (controller.signal.aborted) return;
          const fresh = page.rows.filter(row => !seen.has(String(row._id ?? row.id)));
          fresh.slice().reverse().forEach((row, index) => publishAlarm({ id: String(row._id ?? row.id), title: String(row.报警类型 || "新报警"), message: String(row.报警描述 || row.车辆 || "请查看报警详情") }, !first && index === fresh.length - 1)); first = false;
        } catch { if (timer) clearInterval(timer); /* 无权限或网络异常时停止通知轮询，业务页仍提供原有错误处理。 */ }
      };
      void poll(); timer = setInterval(() => { void poll(); }, 30000);
    }
    return () => { controller.abort(); if (timer) clearInterval(timer); window.removeEventListener("gbos2:alarm", receive); window.removeEventListener("gbos2:expired", reset); window.removeEventListener("gbos2:session", reset); };
  }, [backend, ready]);
  useEffect(() => { if (ready && route === "/base/Irregular") { readAll(); if (!backend) localStorage.setItem("gbos-atlas-alarm-read", "yes"); } }, [route, backend, ready, state.unread]);
  useEffect(() => { if (!state.toast) return; const timer = setTimeout(closeToast, 6500); return () => clearTimeout(timer); }, [state.toast]);
  function view() { readAll(); if (!backend) localStorage.setItem("gbos-atlas-alarm-read", "yes"); navigate("/base/Irregular"); }
  return <><button className="atlas-alarm" title={tr(state.unread ? `${state.unread}条未读提醒` : "报警管理")} aria-label={tr("报警管理")} onClick={view}><Bell size={18}/><span>{tr("报警管理")}</span>{state.unread > 0 && <i className="alarm-unread"/>}</button>{state.toast && <aside className="atlas-alarm-toast" role="status"><Bell size={20}/><div><strong>{tr(state.toast.title)}</strong><p>{tr(state.toast.message)}</p><button onClick={view}>{tr("查看报警")}</button></div><button aria-label={tr("关闭报警提醒")} onClick={closeToast}><X size={16}/></button></aside>}</>;
}
