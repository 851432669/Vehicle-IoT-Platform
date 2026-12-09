"use client";

import { useEffect, useState } from "react";
import { t as tr, useLocale } from "@/lib/i18n/react";
import { api } from "./business-api";
import { beijingTime } from "./beijing-time";

const pageSize = 20;
type Decision = "APPROVED" | "REJECTED";
type Application = {
  id: string; username: string; displayName: string; status: "PENDING" | Decision;
  requestedAt: string; reviewedAt: string | null;
};
type Loaded = { key: string; rows: Application[]; total: number; error?: string };
const statusLabels = { PENDING: "待审批", APPROVED: "已通过", REJECTED: "已拒绝" };

export function AccountApplicationsPage({ notify }: { notify: (message: string) => void }) {
  useLocale();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const [review, setReview] = useState<{ row: Application; decision: Decision }>();
  const [saving, setSaving] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const endpoint = recovery ? "/gbos2/account-recoveries" : "/gbos2/account-applications";
  const key = `${endpoint}:${page}:${revision}`;
  const current = loaded?.key === key ? loaded : undefined;

  useEffect(() => {
    const controller = new AbortController();
    api<Omit<Loaded, "key" | "error">>(`${endpoint}?page=${page}&pageSize=${pageSize}`, "GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setLoaded({ key, ...data }); })
      .catch(error => {
        if (!controller.signal.aborted) setLoaded({ key, rows: [], total: 0, error: error.message || "查询失败" });
      });
    return () => controller.abort();
  }, [endpoint, key, page]);

  function switchMode(next: boolean) {
    setRecovery(next);
    setPage(1);
    setReview(undefined);
  }

  async function decide() {
    if (!review || saving) return;
    setSaving(true);
    try {
      await api(`${endpoint}/${review.row.id}/${review.decision}`, "POST", {});
      notify(review.decision === "REJECTED" ? "申请已拒绝" : recovery ? "找回申请已标记处理" : "账号已通过审批，可以登录");
      setReview(undefined);
    } catch (error) {
      notify(error instanceof Error ? error.message : "审批失败");
    } finally {
      setSaving(false);
      setRevision(value => value + 1);
    }
  }

  return <main className="data-page">
    <section className="data-card table-card" aria-label={tr("账号申请")} aria-busy={!current}>
      <div className="data-card-head table-toolbar">
        <div className="data-actions">
          <button type="button" className={!recovery ? "primary" : "action-default"} aria-pressed={!recovery} disabled={saving}
            onClick={() => switchMode(false)}>{tr("账号注册")}</button>
          <button type="button" className={recovery ? "primary" : "action-default"} aria-pressed={recovery} disabled={saving}
            onClick={() => switchMode(true)}>{tr("密码找回")}</button>
          <button type="button" className="action-default" onClick={() => { location.hash = "/permission/user"; }}>{tr("返回账号管理")}</button>
          <button type="button" className="action-default" onClick={() => setRevision(value => value + 1)}>{tr("手动刷新")}</button>
        </div>
      </div>
      {recovery && <p className="data-note">{tr("核实申请人身份后，在账号管理重置密码，再将申请标记为已处理。")}</p>}
      {review && <div className="data-note" role="group" aria-label={tr("确认审批")}>
        {review.decision === "APPROVED"
          ? tr(recovery ? "确认已处理该密码找回申请" : "通过后该申请人可使用普通账号登录")
          : tr("确认拒绝该账号申请")}
        {" · "}{review.row.username}{" "}
        <button type="button" className="text-link" disabled={saving} onClick={() => void decide()}>{tr("确认")}</button>
        {" "}<button type="button" className="text-link" disabled={saving} onClick={() => setReview(undefined)}>{tr("取消")}</button>
      </div>}
      <div className="data-table-scroll">
        <table>
          <thead><tr>{["账号", ...(!recovery ? ["用户昵称"] : []), "申请时间", "审批时间", "状态", "操作"].map(label =>
            <th key={label} scope="col">{tr(label)}</th>)}</tr></thead>
          <tbody>{current?.rows.map(row => <tr key={row.id}>
            <td>{row.username}</td>{!recovery && <td>{row.displayName}</td>}
            <td>{beijingTime(row.requestedAt)}</td><td>{row.reviewedAt ? beijingTime(row.reviewedAt) : "—"}</td>
            <td>{tr(recovery && row.status === "APPROVED" ? "已处理" : statusLabels[row.status])}</td>
            <td>{row.status === "PENDING" && <div className="record-row-actions">
              <button type="button" className="text-link" disabled={saving} onClick={() => setReview({ row, decision: "APPROVED" })}>{tr(recovery ? "标记已处理" : "通过")}</button>
              <button type="button" className="text-link" disabled={saving} onClick={() => setReview({ row, decision: "REJECTED" })}>{tr("拒绝")}</button>
            </div>}</td>
          </tr>)}</tbody>
        </table>
        {current?.error ? <div className="data-empty" role="alert">{current.error}</div>
          : !current?.rows.length && <div className="data-empty">{tr(current ? "暂无数据" : "正在查询")}</div>}
      </div>
      <div className="data-pager">
        <button type="button" disabled={page <= 1 || saving} onClick={() => setPage(page - 1)}>{tr("上一页")}</button>
        <span>{page}</span>
        <button type="button" disabled={!current || page * pageSize >= current.total || saving}
          onClick={() => setPage(page + 1)}>{tr("下一页")}</button>
      </div>
    </section>
  </main>;
}
