"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ClipboardList, RefreshCw, X } from "lucide-react";
import { canWorkOrder } from "@/lib/work-order-policy";
import { api } from "./business-api";
import { SUBSYSTEM_OPTIONS } from "./subsystem-analyzer";
import { beijingTime } from "./beijing-time";
import type { Vehicle } from "./data";

type State = "DISPATCHED" | "WAITING_REVIEW" | "CLOSED";
type Candidate = { alarmId: string; vehicleId: string; plate: string; code: string; repetitions: number; simulated: boolean; alarmAt: string };
type Evidence = Candidate & { subsystem: string; from: string; to: string; samples: Record<string, unknown>[] };
type Order = Candidate & {
  id: string; subsystem: string; evidenceCount: number; assignee: string; assigneeId: string; state: State; version: number;
  openedAt: string; repairedAt: string | null; closedAt: string | null;
};
type Detail = {
  order: Order; inVehicleScope: boolean; assignedToMe: boolean;
  history: { actor: string; action: string; note: string; at: string; version: number }[];
};
type Check = { repairedAt: string; observedFrom: string; observedTo: string; observedSamples: number;
  recurrences: number; canClose: boolean; recentAlarmIds: string[] };
type Grant = { account: string; vehicleId: string; plate: string };
type Props = { permissions: readonly string[]; alarmId?: string; vehicles: Vehicle[];
  onClose: () => void; onAskAgent?: (text: string) => void };

const ROOT = "/gbos2/repair-orders";
const LABEL: Record<State, string> = { DISPATCHED: "待维修", WAITING_REVIEW: "待复查", CLOSED: "已闭环" };
const ACTION: Record<string, string> = { DISPATCHED: "派单", REPAIR_RECORDED: "记录维修", RETURNED: "退回维修", CLOSED: "复查关闭" };
const META = new Set(["_id", "vehicleId", "车牌号", "生产序号", "数据时间", "source"]);
const fault = (error: unknown) => error instanceof Error ? error.message : "请求未完成";

export function RepairWorkOrderDesk({ permissions, alarmId, vehicles, onClose, onAskAgent }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canDispatch = canWorkOrder(permissions, "read", "dispatch");
  const canRepair = canWorkOrder(permissions, "read", "repair");
  const canReview = canWorkOrder(permissions, "read", "review");
  const canScope = canWorkOrder(permissions, "read", "scope");
  const [view, setView] = useState<"orders" | "candidates" | "scope">(alarmId ? "candidates" : "orders");
  const [revision, refresh] = useState(0);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [eventId, setEventId] = useState(alarmId || "");
  const [orderId, setOrderId] = useState("");
  const [subsystem, setSubsystem] = useState("vehicleControlUnit");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [scopeUser, setScopeUser] = useState("");
  const [scopeVehicle, setScopeVehicle] = useState("");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = detail?.order;
  const canReviewSelected = Boolean(canReview && detail?.inVehicleScope && !detail.assignedToMe &&
    selected?.state === "WAITING_REVIEW");

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (view === "candidates" && canDispatch) {
      api<Candidate[]>(ROOT + "/candidates", "GET", undefined, controller.signal)
        .then(setCandidates).catch(e => { if (!controller.signal.aborted) setError(fault(e)); });
    } else if (view === "orders") {
      const query = new URLSearchParams({ state, page: String(page) }).toString();
      api<{ rows: Order[]; hasMore: boolean }>(ROOT + "?" + query, "GET", undefined, controller.signal)
        .then(data => { setOrders(data.rows); setHasMore(data.hasMore); })
        .catch(e => { if (!controller.signal.aborted) setError(fault(e)); });
    }
    return () => controller.abort();
  }, [view, canDispatch, state, page, revision]);

  useEffect(() => {
    if (!eventId || view !== "candidates" || !canDispatch) return;
    const controller = new AbortController();
    api<Evidence>(ROOT + "/evidence/" + encodeURIComponent(eventId) + "?subsystem=" + encodeURIComponent(subsystem),
      "GET", undefined, controller.signal).then(setEvidence)
      .catch(e => { if (!controller.signal.aborted) setError(fault(e)); });
    return () => controller.abort();
  }, [eventId, subsystem, view, canDispatch, revision]);

  useEffect(() => {
    if (!orderId || view !== "orders") return;
    const controller = new AbortController();
    const route = ROOT + "/" + encodeURIComponent(orderId);
    api<Detail>(route, "GET", undefined, controller.signal).then(async data => {
      if (controller.signal.aborted) return;
      setDetail(data);
      if (canReview && data.inVehicleScope && !data.assignedToMe && data.order.state === "WAITING_REVIEW")
        setCheck(await api<Check>(route + "/review", "GET", undefined, controller.signal));
    }).catch(e => { if (!controller.signal.aborted) setError(fault(e)); });
    return () => controller.abort();
  }, [view, orderId, canReview, revision]);

  function resetDetail() {
    setDetail(null); setCheck(null); setEvidence(null); setNote(""); setReviewed(false); setError("");
  }

  function chooseView(next: typeof view) {
    if (next === view) return;
    resetDetail(); setOrderId(""); setEventId(""); setView(next);
  }

  function chooseAlarm(id: string) {
    resetDetail(); setEventId(id);
  }

  function chooseOrder(id: string) {
    resetDetail(); setOrderId(id);
  }

  async function mutate(path: string, payload: unknown) {
    setBusy(true); setError("");
    try {
      const updated = await api<Detail>(path, "POST", payload);
      setView("orders"); setOrderId(updated.order.id); setEventId(""); setState(""); setPage(1);
      setDetail(updated); setCheck(null); setEvidence(null); setNote(""); setReviewed(false);
      refresh(value => value + 1);
    } catch (failure) {
      setError(fault(failure));
    } finally {
      setBusy(false);
    }
  }

  function dispatch() {
    if (!evidence || evidence.alarmId !== eventId || evidence.subsystem !== subsystem || !reviewed) return;
    void mutate(ROOT, { alarmId: eventId, subsystem, account: account.trim(), instruction: note, reviewed });
  }

  async function fetchOrderEvidence() {
    if (!orderId) return;
    setBusy(true); setError("");
    try { setEvidence(await api<Evidence>(ROOT + "/" + encodeURIComponent(orderId) + "/evidence")); }
    catch (failure) { setError(fault(failure)); } finally { setBusy(false); }
  }

  async function manageGrant(enabled?: boolean) {
    setBusy(true); setError("");
    try {
      setGrants(enabled === undefined
        ? await api<Grant[]>(ROOT + "/scope?account=" + encodeURIComponent(scopeUser.trim()))
        : await api<Grant[]>(ROOT + "/scope", "POST", { account: scopeUser.trim(), vehicleId: scopeVehicle.trim(), enabled }));
    } catch (failure) {
      setError(fault(failure));
    } finally {
      setBusy(false);
    }
  }

  const selection = view === "candidates" ? eventId : orderId;
  return <dialog ref={dialog} className="repair-desk" aria-labelledby="repair-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header>
      <h2 id="repair-title"><ClipboardList size={19} />维修工单</h2>
      <button type="button" disabled={busy} aria-label="关闭维修工单" onClick={onClose}><X size={19} /></button>
    </header>
    <nav aria-label="工单视图">
      <button type="button" aria-pressed={view === "orders"} disabled={busy} onClick={() => chooseView("orders")}>工单</button>
      {canDispatch && <button type="button" aria-pressed={view === "candidates"} disabled={busy}
        onClick={() => chooseView("candidates")}>近 7 天重复报码</button>}
      {canScope && <button type="button" aria-pressed={view === "scope"} disabled={busy}
        onClick={() => chooseView("scope")}>车辆授权</button>}
      <button type="button" disabled={busy} aria-label="刷新数据" onClick={() => { setError(""); refresh(value => value + 1); }}>
        <RefreshCw size={15} />
      </button>
    </nav>
    {error && <p className="repair-error" role="alert">{error}</p>}

    {view === "scope" ? <section className="repair-scope">
      <div className="repair-fields">
        <label>完整登录账号<input value={scopeUser} maxLength={30} disabled={busy} onChange={e => { setScopeUser(e.target.value); setGrants([]); }} /></label>
        <label>车辆 ID<input value={scopeVehicle} maxLength={64} list="repair-vehicle-options" disabled={busy}
          onChange={e => setScopeVehicle(e.target.value)} /></label>
        <datalist id="repair-vehicle-options">
          {vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}</option>)}
        </datalist>
      </div>
      <div className="repair-actions">
        <button type="button" disabled={busy || !scopeUser.trim()} onClick={() => void manageGrant()}>查询授权</button>
        <button type="button" disabled={busy || !scopeUser.trim() || !scopeVehicle.trim()} onClick={() => void manageGrant(true)}>授权车辆</button>
        <button type="button" disabled={busy || !scopeUser.trim() || !scopeVehicle.trim()} onClick={() => void manageGrant(false)}>撤销车辆授权</button>
      </div>
      <ul>{grants.map(grant => <li key={grant.vehicleId}>{grant.plate} · {grant.vehicleId}</li>)}</ul>
    </section> : <div className={"repair-layout" + (selection ? " has-selection" : "")}>
      <aside aria-label={view === "orders" ? "工单列表" : "重复报码列表"}>
        {view === "orders" ? <>
          <label>工单状态<select value={state} disabled={busy} onChange={e => { setState(e.target.value); setPage(1); }}>
            <option value="">全部</option>{Object.entries(LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {!orders.length && <p>暂无工单</p>}
          {orders.map(order => <button key={order.id} type="button" aria-pressed={orderId === order.id}
            disabled={busy} onClick={() => chooseOrder(order.id)}>
            <strong>{order.plate || order.vehicleId} · {order.code}</strong>
            <span>{LABEL[order.state]} · {order.assignee || order.assigneeId}{order.simulated ? " · 模拟" : ""}</span>
          </button>)}
          {(page > 1 || hasMore) && <div className="repair-actions">
            <button type="button" disabled={busy || page <= 1} onClick={() => setPage(value => value - 1)}>上一页</button>
            <button type="button" disabled={busy || !hasMore} onClick={() => setPage(value => value + 1)}>下一页</button>
          </div>}
        </> : <>
          {!candidates.length && <p>暂无符合范围的重复报码</p>}
          {candidates.map(candidate => <button key={candidate.alarmId} type="button" aria-pressed={eventId === candidate.alarmId}
            disabled={busy} onClick={() => chooseAlarm(candidate.alarmId)}>
            <strong>{candidate.plate} · {candidate.code}</strong><span>{candidate.repetitions} 次{candidate.simulated ? " · 模拟" : ""}</span>
          </button>)}
        </>}
      </aside>
      <article>
        {selection && <button type="button" className="repair-mobile-back" disabled={busy} onClick={() => {
          resetDetail(); setOrderId(""); setEventId("");
        }}><ArrowLeft size={14} />返回列表</button>}
        {view === "candidates" && eventId ? <>
          <label>报警证据的子系统<select value={subsystem} disabled={busy} onChange={event => {
            setSubsystem(event.target.value); setEvidence(null); setReviewed(false); setError("");
          }}>{SUBSYSTEM_OPTIONS.map(option => <option key={option.path} value={option.path}>{option.label}</option>)}</select></label>
          {evidence ? <>
            <EvidencePanel evidence={evidence} onAskAgent={onAskAgent} />
            <div className="repair-fields">
              <label>接单人完整账号<input value={account} maxLength={30} disabled={busy} onChange={e => setAccount(e.target.value)} /></label>
              <label>核查或维修要求<textarea rows={2} maxLength={1750} value={note} disabled={busy} onChange={e => setNote(e.target.value)} /></label>
            </div>
            <label className="repair-check"><input type="checkbox" checked={reviewed}
              disabled={busy || !evidence.samples.length || evidence.repetitions < 2}
              onChange={e => setReviewed(e.target.checked)} />已核对报警证据</label>
            <button className="primary" type="button" disabled={busy || !reviewed || !account.trim() || !note.trim()} onClick={dispatch}>派发工单</button>
          </> : !error && <p>正在读取报警证据…</p>}
        </> : view === "orders" && selected ? <>
          <h3>{selected.plate || selected.vehicleId} · {selected.code}</h3>
          <p>{LABEL[selected.state]} · 接单人 {selected.assignee || selected.assigneeId} · {selected.repetitions} 次报码</p>
          {evidence ? <EvidencePanel evidence={evidence} onAskAgent={onAskAgent} /> :
            <button type="button" disabled={busy} onClick={() => void fetchOrderEvidence()}>查看报警证据</button>}
          {canReviewSelected && check && <section className="repair-observation">
            <h4>维修后复查</h4>
            <p>同码复发 {check.recurrences} 次 · 有效采样 {check.observedSamples} 条</p>
            <small>观测从 {beijingTime(new Date(check.observedFrom))} 开始。维修满 15 分钟后须有至少两条同类子系统采样。</small>
            {!!check.recentAlarmIds.length && <ul>{check.recentAlarmIds.map(id => <li key={id}>
              <span>{id}</span>{onAskAgent && <button type="button" onClick={() => onAskAgent(`分析复查期间的报警事件 ID ${id}，给出证据和首要核查动作。`)}>分析复发报警</button>}
            </li>)}</ul>}
          </section>}
          {((canRepair && detail?.assignedToMe && selected.state === "DISPATCHED") || canReviewSelected) && <>
            <label>{selected.state === "DISPATCHED" ? "维修结果" : "复查说明"}
              <textarea rows={2} maxLength={1750} value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
            </label>
            <div className="repair-actions">
              {selected.state === "DISPATCHED" ?
                <button className="primary" type="button" disabled={busy || !note.trim()} onClick={() =>
                  void mutate(ROOT + "/" + selected.id + "/repair", { expectedVersion: selected.version, result: note })}>提交复查</button> :
                <>
                  <button className="primary" type="button" disabled={busy || !note.trim() || !check?.canClose} onClick={() =>
                    void mutate(ROOT + "/" + selected.id + "/review", { expectedVersion: selected.version, close: true, conclusion: note })}>复查通过</button>
                  <button type="button" disabled={busy || !note.trim()} onClick={() =>
                    void mutate(ROOT + "/" + selected.id + "/review", { expectedVersion: selected.version, close: false, conclusion: note })}>退回维修</button>
                </>}
            </div>
          </>}
          <h4>处理记录</h4>
          <ol className="repair-audit">{detail?.history.map(item => <li key={item.version}>
            <strong>{ACTION[item.action] || item.action} · {item.actor}</strong>
            <small>{beijingTime(new Date(item.at))}</small><p>{item.note}</p>
          </li>)}</ol>
        </> : <p>{selection ? "正在读取…" : "选择一项查看详情"}</p>}
      </article>
    </div>}
  </dialog>;
}

function EvidencePanel({ evidence, onAskAgent }: { evidence: Evidence; onAskAgent?: Props["onAskAgent"] }) {
  return <section className="repair-observation">
    <h3>{evidence.plate} · {evidence.code}{evidence.simulated ? " · 模拟" : ""}</h3>
    <p>报警时间 {beijingTime(new Date(evidence.alarmAt))} · 同车同码 {evidence.repetitions} 次</p>
    <small>报警窗口 {beijingTime(new Date(evidence.from))} 至 {beijingTime(new Date(evidence.to))}</small>
    <h4>报警窗口 CAN 采样</h4>
    {!evidence.samples.length && <p>该窗口无对应子系统采样。</p>}
    <div className="repair-samples">{evidence.samples.map((sample, index) =>
      <details key={String(sample._id || index)}><summary>{beijingTime(new Date(String(sample.数据时间)))} · {String(sample.source)}</summary>
        <dl>{Object.entries(sample).filter(([key]) => !META.has(key)).map(([key, value]) =>
          <div key={key}><dt>{key}</dt><dd>{String(value ?? "—")}</dd></div>)}</dl>
      </details>)}</div>
    {onAskAgent && <button type="button" onClick={() =>
      onAskAgent(`读取报警事件 ID ${evidence.alarmId} 的冻结帧证据，给出最关键的观测、缺失数据和首要动作。`)}>问 Agent</button>}
  </section>;
}
