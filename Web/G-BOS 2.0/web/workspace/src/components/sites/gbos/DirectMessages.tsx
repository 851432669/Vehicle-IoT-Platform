"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { ArrowLeft, ArrowUpRight, Bot, ChevronDown, FileChartColumn, MessageSquare, Search, X } from "lucide-react";
import { renderAiMarkdown } from "./AiMarkdown";
import { api } from "./business-api";
import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import "./direct-messages.css";

export type ReportShareDraft = { kind: "report"; filters: Record<string, string> };
export type AgentShareDraft = {
  kind: "agent";
  sessionId: string;
  messageId: string;
  preview: { text: string; shortened: boolean };
};
export type ConversationShareDraft = ReportShareDraft | AgentShareDraft;
type Contact = { id: string; name: string; account: string; unread: number };
type Message = {
  id: string; mine: boolean; text: string | null; sharedReport: boolean;
  agentReply: string | null; createdAt: string; read: boolean;
};
type History = { messages: Message[]; before: string | null };
type Props = {
  triggerRef?: Ref<HTMLButtonElement>;
  shareDraft: ConversationShareDraft | null;
  onClearShare: () => void;
  onOpenReport: (report: VehicleProfileReport) => void;
};

const path = "/gbos2/messages";
const clock = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
const errorText = (error: unknown) => error instanceof Error ? error.message : "消息服务暂不可用";

function mergeMessages(left: Message[], right: Message[]) {
  return [...new Map([...left, ...right].map(message => [message.id, message])).values()]
    .sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
}

async function sendAgentReply(peerId: string, clientKey: string, share: AgentShareDraft): Promise<Message> {
  const response = await fetch("/api/ai/share-reply", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ peerId, clientKey, sessionId: share.sessionId, messageId: share.messageId }),
  });
  const payload = await response.json() as { code: number; message?: string; data?: Message };
  if (!response.ok || payload.code !== 200 || !payload.data)
    throw new Error(payload.message || "无法发送 Agent 答复");
  return payload.data;
}

export function DirectMessages({ shareDraft, onClearShare, onOpenReport, triggerRef }: Props) {
  const [show, setShow] = useState(false);
  const open = show || shareDraft !== null;
  const [unread, setUnread] = useState(0);
  const [revision, refresh] = useState(0);
  const [q, setQ] = useState("");
  const [lookup, setLookup] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [peer, setPeer] = useState<Contact | null>(null);
  const [history, setHistory] = useState<(History & { peerId: string }) | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [contactError, setContactError] = useState("");
  const [pending, setPending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const lastRead = useRef("");
  const retry = useRef<{ signature: string; key: string } | null>(null);
  const latest = history?.messages.at(-1)?.id;
  const peerId = peer?.id;

  useEffect(() => {
    if (typeof EventSource === "undefined" || typeof crypto.randomUUID !== "function") return;
    const connection = crypto.randomUUID();
    const events = new EventSource("/api/gbos" + path + "/events?connection=" + connection);
    events.onmessage = event => {
      if (event.data === "gbos2:messages:updated") refresh(value => value + 1);
    };
    return () => events.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<number>(path + "/unread", "GET", undefined, controller.signal)
      .then(setUnread).catch(() => {});
    return () => controller.abort();
  }, [open, revision]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh(value => value + 1);
    }, open ? 10_000 : 45_000);
    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api<Contact[]>(path + "/contacts?q=" + encodeURIComponent(lookup), "GET", undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setContacts(result);
        setContactsLoaded(true);
        setContactError("");
      })
      .catch(failure => { if (!controller.signal.aborted) setContactError(errorText(failure)); });
    return () => controller.abort();
  }, [open, lookup, revision]);

  useEffect(() => {
    if (!open || !peerId) return;
    const controller = new AbortController();
    api<History>(path + "/threads/" + peerId, "GET", undefined, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setHistory(current => {
        if (current?.peerId !== peerId) return { ...page, peerId };
        return { peerId, messages: mergeMessages(current.messages, page.messages), before: current.before };
      });
      const incoming = page.messages.findLast(message => !message.mine && !message.read);
      if (incoming && lastRead.current !== incoming.id && document.visibilityState === "visible") {
        lastRead.current = incoming.id;
        void api(path + "/threads/" + peerId + "/read", "POST", { through: incoming.id }).then(() => {
          refresh(value => value + 1);
        }).catch(() => { if (lastRead.current === incoming.id) lastRead.current = ""; });
      }
    }).catch(failure => { if (!controller.signal.aborted) setError(errorText(failure)); });
    return () => controller.abort();
  }, [open, peerId, revision]);

  useEffect(() => {
    if (thread.current && latest) thread.current.scrollTop = thread.current.scrollHeight;
  }, [latest, peerId]);

  function close() {
    setShow(false);
    onClearShare();
  }

  function choose(contact: Contact) {
    if (peerId === contact.id) return;
    setPeer(contact);
    setHistory(null);
    setDraft("");
    setError("");
    lastRead.current = "";
    retry.current = null;
  }

  function backToContacts() {
    setPeer(null);
    setError("");
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(".direct-message-list-heading")?.focus());
  }

  async function older() {
    if (!history?.before || loadingOlder) return;
    const { before, peerId: requested } = history;
    setLoadingOlder(true);
    try {
      const page = await api<History>(path + "/threads/" + requested + "?before=" + before);
      setHistory(current => current?.peerId === requested
        ? { peerId: requested, before: page.before, messages: mergeMessages(page.messages, current.messages) }
        : current);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send() {
    const text = draft.trim();
    if (!peer || pending || (!shareDraft && !text)) return;
    const attachment = shareDraft;
    const signature = JSON.stringify([peer.id, attachment?.kind ?? "text",
      attachment?.kind === "agent" ? [attachment.sessionId, attachment.messageId] : attachment?.filters ?? text]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    const clientKey = retry.current.key;
    setError("");
    setPending(true);
    try {
      const message = attachment?.kind === "agent"
        ? await sendAgentReply(peer.id, clientKey, attachment)
        : await api<Message>(path + "/threads/" + peer.id + (attachment ? "/shares" : "/text"),
          "POST", attachment ? { clientKey, filters: attachment.filters } : { clientKey, text });
      setHistory(current => current?.peerId === peer.id
        ? { ...current, messages: mergeMessages(current.messages, [message]) }
        : current);
      if (attachment) {
        setShow(true);
        onClearShare();
      } else {
        setDraft("");
      }
      retry.current = null;
      setQ("");
      setLookup("");
      refresh(value => value + 1);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  async function viewReport(id: string) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const report = await api<VehicleProfileReport>(path + "/shared-reports/" + id);
      close();
      onOpenReport(report);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return <>
    <button ref={triggerRef} className="direct-message-trigger" type="button" title="用户消息"
      aria-label={unread ? `用户消息，${unread} 条未读` : "用户消息"} onClick={() => setShow(true)}>
      <MessageSquare size={19} />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
    </button>
    <dialog ref={dialog} className={"gbos-work-dialog direct-message-dialog"+(peer ? " has-peer" : "")} aria-labelledby="direct-message-title"
      onCancel={event => { event.preventDefault(); if (!pending) close(); }}>
      {open && <>
        <header className="direct-message-header">
          <h2 id="direct-message-title">
            {shareDraft?.kind === "agent" ? "分享 Agent 答复" : shareDraft ? "分享车队报告" : "用户消息"}
          </h2>
          <button type="button" className="workspace-dialog-dismiss" aria-label="关闭消息" disabled={pending} onClick={close}><X size={17} /></button>
        </header>
        <div className="direct-message-content">
          <aside className="direct-message-contacts" aria-label="联系人">
            <div className="direct-message-list-heading" tabIndex={-1}><strong>{shareDraft ? "选择接收人" : "最近对话"}</strong>
              {!shareDraft && unread > 0 && <span>{unread} 条未读</span>}</div>
            <form className="direct-message-search" onSubmit={event => {
              event.preventDefault();
              const account = q.trim();
              if (account !== lookup) {
                setContactsLoaded(false);
                setContacts([]);
                setContactError("");
                setLookup(account);
              } else {
                refresh(value => value + 1);
              }
            }}>
              <input value={q} maxLength={80} placeholder="输入对方完整账号" aria-label="对方完整账号"
                onChange={event => {
                  setQ(event.target.value);
                  if (!event.target.value && lookup) {
                    setContactsLoaded(false);
                    setContacts([]);
                    setContactError("");
                    setLookup("");
                  }
                }} />
              <button type="submit" aria-label="查找账号" title="查找账号"><Search size={15} /></button>
            </form>
            {contactError && <p role="alert">{contactError}</p>}
            {!contactError && contactsLoaded && !contacts.length &&
              <p className="direct-message-muted">{lookup ? "未找到此账号" : "暂无对话"}</p>}
            {contacts.map(contact => <button key={contact.id} type="button" disabled={pending}
              aria-pressed={peerId === contact.id} onClick={() => choose(contact)}>
              <ContactMark contact={contact} />
              <span className="direct-message-contact-name"><strong>{contact.name || contact.account}</strong>
                {contact.name && contact.name !== contact.account && <small>{contact.account}</small>}</span>
              {contact.unread > 0 && <b aria-label={`${contact.unread} 条未读`}>{contact.unread}</b>}
            </button>)}
          </aside>
          <section className="direct-message-main" aria-label={peer ? `与 ${peer.name || peer.account} 的对话` : "对话"}>
            {peer ? <>
              <div className="direct-message-peer">
                <button className="direct-message-back" type="button" aria-label="返回会话列表" disabled={pending} onClick={backToContacts}>
                  <ArrowLeft size={18} />
                </button>
                <span><strong>{peer.name || peer.account}</strong>
                  {peer.name && peer.name !== peer.account && <small>{peer.account}</small>}</span>
              </div>
              <div className="direct-message-thread" ref={thread} aria-live="polite" aria-relevant="additions">
                {history?.before && <button type="button" className="direct-message-older"
                  disabled={loadingOlder} onClick={() => void older()}>加载更早消息</button>}
                {history && !history.messages.length && <p className="direct-message-muted">暂无消息</p>}
                {history?.messages.map(message => <article key={message.id} className={message.mine ? "is-mine" : ""}>
                  <time dateTime={message.createdAt}>{clock.format(new Date(message.createdAt))}
                    {message.mine && message.read ? " · 已读" : ""}</time>
                  <div className="direct-message-entry">
                    {message.mine ? <span className="direct-message-avatar is-self" aria-hidden="true">我</span>
                      : <ContactMark contact={peer} />}
                    {message.sharedReport
                      ? <button type="button" className="direct-message-report" disabled={pending}
                        onClick={() => void viewReport(message.id)}>
                          <FileChartColumn size={17} />查看车辆体检报告 <ArrowUpRight size={14} />
                        </button>
                      : message.agentReply
                        ? <details className="direct-message-agent">
                          <summary><Bot size={16} /><span>Agent 答复</span><ChevronDown size={14} /></summary>
                          <div>{renderAiMarkdown(message.agentReply)}</div>
                        </details>
                        : <p>{message.text}</p>}
                  </div>
                </article>)}
              </div>
              <form className="direct-message-compose" onSubmit={event => { event.preventDefault(); void send(); }}>
                {shareDraft?.kind === "agent"
                  ? <div className="direct-message-agent-preview">
                    <strong>将发送给 {peer.name || peer.account}</strong>
                    {shareDraft.preview.shortened && <small>答复较长，将发送预览中的前 12,000 个字符。</small>}
                    <div>{renderAiMarkdown(shareDraft.preview.text)}</div>
                  </div>
                  : shareDraft?.kind === "report"
                    ? <span className="direct-message-attachment"><FileChartColumn size={18} />
                      车辆体检报告 · {shareDraft.filters.from} 至 {shareDraft.filters.to}</span>
                    : <textarea rows={2} maxLength={2000} value={draft} disabled={pending} aria-label="消息内容"
                    placeholder="输入消息" onChange={event => setDraft(event.target.value)} />}
                <button className="primary" type="submit" disabled={pending || (!shareDraft && !draft.trim())}>
                  {pending ? "处理中" : shareDraft?.kind === "agent" ? "发送答复"
                    : shareDraft ? "发送报告" : "发送"}
                </button>
              </form>
            </> : <p className="direct-message-empty">{shareDraft ? "选择接收人" : "选择对话或查找账号"}</p>}
            {error && <p className="direct-message-error" role="alert">{error}</p>}
          </section>
        </div>
      </>}
    </dialog>
  </>;
}

function ContactMark({ contact }: { contact: Contact }) {
  const initial = Array.from((contact.name || contact.account).trim())[0] || "·";
  return <span className="direct-message-avatar" aria-hidden="true">{initial.toLocaleUpperCase()}</span>;
}
