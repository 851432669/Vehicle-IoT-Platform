"use client";

import { useEffect, useState } from "react";
import { t as tr, useLocale } from "@/lib/i18n/react";
import { api } from "./business-api";
import { beijingDate, beijingTime } from "./beijing-time";
import { GbosDateRange } from "./GbosDateRange";
import { GbosSelect } from "./GbosSelect";
import { MotionButton } from "./MotionButton";

const endpoint = "/gbos2/admin/support-tickets";
const pageSize = 20;
type Reply = { author_username: string; message: string; created_at: string };
type Ticket = {
  public_id: string; username: string; subject: string; category: "TECHNICAL" | "OTHER";
  priority: "LOW" | "MEDIUM" | "HIGH"; description: string; status: "OPEN" | "ANSWERED";
  created_at: string; replies: Reply[];
};
type Loaded = { key: string; items: Ticket[]; total: number; error?: string };
const statuses = { OPEN: "待回复", ANSWERED: "已回复" };
const categories = { TECHNICAL: "技术问题", OTHER: "其他问题" };
const priorities = { LOW: "低", MEDIUM: "中", HIGH: "高" };

function initialFilters() {
  const today = beijingDate();
  return { account: "", from: today, to: today };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "操作失败";
}

export function SupportTicketDesk({ notify }: { notify: (text: string) => void }) {
  useLocale();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const [detail, setDetail] = useState<Ticket>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<string[]>([]);
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const query = new URLSearchParams({ page: String(page), size: String(pageSize) });
  for (const [field, value] of Object.entries(applied)) if (value) query.set(field, value);
  const requestPath = endpoint + "?" + query.toString();
  const key = `${revision}:${requestPath}`;
  const current = loaded?.key === key ? loaded : undefined;
  const refresh = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    api<Omit<Loaded, "key">>(requestPath, "GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setLoaded({ key, ...data }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ key, items: [], total: 0, error: message(error) });
      });
    return () => controller.abort();
  }, [requestPath, key]);

  useEffect(() => {
    const controller = new AbortController();
    api<string[]>(endpoint + "/accounts", "GET", undefined, controller.signal)
      .then(items => { if (!controller.signal.aborted) setAccounts(items); })
      .catch(error => { if (!controller.signal.aborted) notify(message(error)); });
    return () => controller.abort();
  }, [revision, notify]);

  function search() {
    if (filters.from && filters.to && filters.from > filters.to) {
      notify("结束日期不能早于开始日期");
      return;
    }
    setApplied(filters);
    setPage(1);
    refresh();
  }

  function reset() {
    const initial = initialFilters();
    setFilters(initial);
    setApplied(initial);
    setPage(1);
    refresh();
  }

  async function open(ticket: Ticket) {
    setBusy(true);
    try { setDetail(await api<Ticket>(`${endpoint}/${ticket.public_id}`)); }
    catch (error) { notify(message(error)); }
    finally { setBusy(false); }
  }

  async function send() {
    if (!detail || busy || !draft.trim()) return;
    setBusy(true);
    try {
      setDetail(await api<Ticket>(`${endpoint}/${detail.public_id}/replies`, "POST", { message: draft.trim() }));
      setDraft("");
      refresh();
      notify("回复已发送");
    } catch (error) { notify(message(error)); }
    finally { setBusy(false); }
  }

  if (detail) return <main className="data-page">
    <section className="data-card" style={{ padding: 24 }}>
      <div className="data-actions">
        <button className="action-default" type="button" disabled={busy} onClick={() => { setDetail(undefined); setDraft(""); }}>
          {tr("返回工单列表")}
        </button>
      </div>
      <h2>{detail.subject}</h2>
      <p>{detail.username} · {tr(categories[detail.category])} · {tr(priorities[detail.priority])} · {beijingTime(detail.created_at)}</p>
      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{detail.description}</p>
      {detail.replies.map((reply, index) => <div key={index} className="data-note">
        <strong>{reply.author_username} · {beijingTime(reply.created_at)}</strong>
        <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{reply.message}</p>
      </div>)}
      <form onSubmit={event => { event.preventDefault(); void send(); }} className="data-field" style={{ marginTop: 16 }}>
        <textarea aria-label={tr("回复内容")} placeholder={tr("请输入回复内容")} rows={4} maxLength={2000}
          value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} />
        <button className="primary" type="submit" disabled={busy || !draft.trim()}>{tr("发送回复")}</button>
      </form>
    </section>
  </main>;

  return <main className="data-page">
    <form className="data-filters" onSubmit={event => { event.preventDefault(); search(); }}>
      <label className="data-field"><span>{tr("账号")}</span>
        <GbosSelect label="账号" value={filters.account} options={accounts}
          onChange={account => setFilters(old => ({ ...old, account }))} />
      </label>
      <label className="data-field"><span>{tr("时间")}</span>
        <GbosDateRange label="时间" from={filters.from} to={filters.to}
          onChange={(from, to) => setFilters(old => ({ ...old, from, to }))} />
      </label>
      <div className="filter-buttons">
        <MotionButton kind="query" className="primary" />
        <MotionButton kind="reset" onClick={reset} />
      </div>
    </form>
    <section className="data-card table-card" aria-label={tr("问题工单")} aria-busy={!current || busy}>
      <div className="data-card-head table-toolbar"><div className="data-actions">
        <button className="action-default" type="button" onClick={refresh}>{tr("手动刷新")}</button>
      </div></div>
      <div className="data-table-scroll"><table>
        <thead><tr>{["提交时间", "账号", "主题", "分类", "优先级", "状态", "操作"].map(label =>
          <th key={label} scope="col">{tr(label)}</th>)}</tr></thead>
        <tbody>{current?.items.map(ticket => <tr key={ticket.public_id}>
          <td>{beijingTime(ticket.created_at)}</td><td>{ticket.username}</td><td>{ticket.subject}</td>
          <td>{tr(categories[ticket.category])}</td><td>{tr(priorities[ticket.priority])}</td>
          <td>{tr(statuses[ticket.status])}</td>
          <td><button type="button" className="text-link" disabled={busy} onClick={() => void open(ticket)}>{tr("查看 / 回复")}</button></td>
        </tr>)}</tbody>
      </table>
      {current?.error ? <div className="data-empty" role="alert">{current.error}</div>
        : !current?.items.length && <div className="data-empty">{tr(current ? "暂无数据" : "正在查询")}</div>}
      </div>
      <div className="data-pager">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>{tr("上一页")}</button>
        <span>{page}</span>
        <button type="button" disabled={!current || page * pageSize >= current.total}
          onClick={() => setPage(page + 1)}>{tr("下一页")}</button>
      </div>
    </section>
  </main>;
}
