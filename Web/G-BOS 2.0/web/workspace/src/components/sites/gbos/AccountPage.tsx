"use client";
import { t as tr, useLocale } from "@/lib/i18n/react";

import { useState } from "react";
import { DataPage } from "./DataPage";
import { GbosDialog, DialogField } from "./GbosDialog";
import { api } from "./business-api";
import type { DemoRow } from "./data";
type Draft = {
  userId?: string;
  userName: string;
  nickName: string;
  email: string;
  phonenumber: string;
  status: string;
  level: string;
  password: string;
};
const empty: Draft = {
  userName: "",
  nickName: "",
  email: "",
  phonenumber: "",
  status: "0",
  level: "viewer",
  password: "",
};
const columns = [
  "用户名称",
  "用户昵称",
  "邮箱",
  "手机号",
  "状态",
  "创建时间",
  "最近登录",
  "操作",
].map((label) => ({ key: label, label }));
/** 账号列表自动取数；固定两类身份，不向用户暴露旧的数据范围角色配置。 */
export function AccountPage({ notify }: { notify: (message: string) => void }) {
  useLocale();
  const [draft, setDraft] = useState<Draft | null>(null),
    [resetting, setResetting] = useState<DemoRow | null>(null),
    [deleting, setDeleting] = useState<DemoRow | null>(null);
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false),
    [opening, setOpening] = useState(false),
    [error, setError] = useState("");
  /** 编辑读取服务器快照，密码字段始终留空。 */
  async function edit(row: DemoRow) {
    setOpening(true);
    setError("");
    try {
      const info = await api<{
        user: {
          userId: string;
          userName: string;
          nickName: string;
          email: string;
          phonenumber: string;
          status: string;
        };
        roleIds: (string | number)[];
        roles: { roleId: string | number; roleKey: string }[];
      }>("/accounts/" + row._id);
      const role = info.roles.find((role) => role.roleKey === "gbos_admin");
      setDraft({
        ...empty,
        ...info.user,
        userId: String(info.user.userId),
        level:
          role && info.roleIds.map(String).includes(String(role.roleId))
            ? "admin"
            : "viewer",
      });
    } catch (failure) {
      notify(failure instanceof Error ? failure.message : "账号详情加载失败");
    } finally {
      setOpening(false);
    }
  }
  /** 保存成功后刷新当前列表；失败保留草稿，不展示或缓存密码。 */
  async function save() {
    if (saving) return;
    if (resetting && password !== confirm) {
      setError("两次密码输入不一致");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (resetting)
        await api("/accounts/" + resetting._id + "/password", "PUT", {
          password,
        });
      else if (deleting) await api("/accounts/" + deleting._id, "DELETE");
      else if (draft)
        await api("/accounts", draft.userId ? "PUT" : "POST", draft);
      setDraft(null);
      setResetting(null);
      setDeleting(null);
      setPassword("");
      setConfirm("");
      window.dispatchEvent(new Event("gbos2:datachange"));
      notify("账号操作已保存；被修改账号需重新登录");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "账号操作失败");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <DataPage
        title={"账号管理"}
        rows={[]}
        columns={columns}
        notify={notify}
        note="管理员可管理账号及车辆业务；非管理员仅可查看车辆信息。组织和角色细分暂不开放。"
        filters={[
          { kind: "input", label: "用户名称" },
          { kind: "select", label: "状态", options: ["正常", "停用"] },
        ]}
        actions={[
          { label: "账号申请", onClick: () => { location.hash = "/permission/user/applications"; } },
          {
            label: "新增账号",
            disabled: opening,
            onClick: () => {
              setError("");
              setDraft({ ...empty });
            },
          },
        ]}
        renderCell={(row, column) =>
          column.key === "操作" ? (
            row._protected === "1" ? (
              <span>{tr("内置管理员")}</span>
            ) : (
              <div className="record-row-actions">
                <button
                  className="text-link"
                  disabled={opening}
                  onClick={() => void edit(row)}
                >{tr("编辑")}</button>
                <button
                  className="text-link"
                  onClick={() => {
                    setResetting(row);
                    setError("");
                    setPassword("");
                    setConfirm("");
                  }}
                >{tr("重置密码")}</button>
                <button
                  className="text-link"
                  onClick={() => {
                    setDeleting(row);
                    setError("");
                  }}
                >{tr("删除")}</button>
              </div>
            )
          ) : undefined
        }
      />
      {draft && (
        <GbosDialog
          title={draft.userId ? "编辑账号" : "新增账号"}
          onClose={() => !saving && setDraft(null)}
          onSave={saving ? undefined : save}
        >
          {error && (
            <p className="form-error" role="alert">
              {tr(error)}
            </p>
          )}
          <DialogField label="登录账号">
            <input
              aria-label={tr("登录账号")}
              required
              minLength={2}
              maxLength={30}
              value={draft.userName}
              onChange={(e) => setDraft({ ...draft, userName: e.target.value })}
            />
          </DialogField>
          <DialogField label="用户昵称">
            <input
              aria-label={tr("用户昵称")}
              required
              maxLength={30}
              value={draft.nickName}
              onChange={(e) => setDraft({ ...draft, nickName: e.target.value })}
            />
          </DialogField>
          <DialogField label="身份">
            <select
              aria-label={tr("身份")}
              value={draft.level}
              onChange={(e) => setDraft({ ...draft, level: e.target.value })}
            >
              <option value="viewer">{tr("非管理员（只读车辆）")}</option>
              <option value="admin">{tr("管理员")}</option>
            </select>
          </DialogField>
          {!draft.userId && (
            <DialogField label="初始密码">
              <input
                aria-label={tr("初始密码")}
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={30}
                value={draft.password}
                onChange={(e) =>
                  setDraft({ ...draft, password: e.target.value })
                }
              />
            </DialogField>
          )}
          <DialogField label="邮箱">
            <input
              aria-label={tr("邮箱")}
              type="email"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </DialogField>
          <DialogField label="手机号">
            <input
              aria-label={tr("手机号")}
              inputMode="tel"
              maxLength={11}
              value={draft.phonenumber}
              onChange={(e) =>
                setDraft({ ...draft, phonenumber: e.target.value })
              }
            />
          </DialogField>
          <DialogField label="状态">
            <select
              aria-label={tr("状态")}
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
            >
              <option value="0">{tr("正常")}</option>
              <option value="1">{tr("停用")}</option>
            </select>
          </DialogField>
        </GbosDialog>
      )}
      {resetting && (
        <GbosDialog
          title={"重置密码：" + resetting.用户名称}
          onClose={() => !saving && setResetting(null)}
          onSave={saving ? undefined : save}
        >
          {error && (
            <p className="form-error" role="alert">
              {tr(error)}
            </p>
          )}
          <p>{tr("新密码将替换原密码，并退出该账号的现有登录。原密码无法查看。")}</p>
          <DialogField label="新密码">
            <input
              aria-label={tr("新密码")}
              autoComplete="new-password"
              type="password"
              required
              minLength={6}
              maxLength={30}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </DialogField>
          <DialogField label="确认密码">
            <input
              aria-label={tr("确认密码")}
              autoComplete="new-password"
              type="password"
              required
              minLength={6}
              maxLength={30}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </DialogField>
        </GbosDialog>
      )}
      {deleting && (
        <GbosDialog
          title={"删除账号"}
          onClose={() => !saving && setDeleting(null)}
          onSave={saving ? undefined : save}
        >
          <p>{tr("确认删除账号“")}{tr(deleting.用户名称)}”？</p>
          {error && (
            <p className="form-error" role="alert">
              {tr(error)}
            </p>
          )}
        </GbosDialog>
      )}
    </>
  );
}
