"use client";
import { t as tr, useLocale, LanguageSetting } from "@/lib/i18n/react";

import { useEffect, useState, type FormEvent } from "react";
import { useAccess } from "./AccessContext";
import { api } from "./business-api";
import { DialogField } from "./GbosDialog";
type Profile = {
  user: {
    userName: string;
    nickName: string;
    email: string;
    phonenumber?: string;
    sex: string;
    deptName?: string;
    createTime?: string;
  };
  roleGroup: string;
  postGroup?: string;
};
/** 个人中心复用已有资料和改密接口，头像使用当前租户用户的独立存储适配器。 */
export function BackendProfile({
  notify,
}: {
  notify: (message: string) => void;
}) {
  useLocale();
  const level = useAccess();
  const [profile, setProfile] = useState<Profile | null>(null),
    [tab, setTab] = useState("基本资料"),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [version, setVersion] = useState(0),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [zoom, setZoom] = useState(1);
  useEffect(() => {
    api<Profile>("/system/user/profile")
      .then(setProfile)
      .catch((e) => setError(e instanceof Error ? e.message : "资料读取失败"));
  }, []);
  /** 选择时生成预览，替换或卸载后由effect回收URL，避免额外的同步渲染。 */
  function chooseFile(next: File | null) {
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : "");
  }
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  /** 保存成功后重新读取服务器资料，表单失败时保留输入。 */
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget,
      values = Object.fromEntries(new FormData(form));
    if (tab === "修改密码" && values.newPassword !== values.confirmPassword) {
      setError("两次新密码输入不一致");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (tab === "基本资料") {
        await api("/system/user/profile", "PUT", {
          nickName: values.nickname,
          email: values.email,
          phonenumber: values.phonenumber,
          sex: values.gender,
        });
        setProfile(await api<Profile>("/system/user/profile"));
        window.dispatchEvent(new Event("gbos2:profilechange"));
      } else {
        await api("/system/user/profile/updatePwd", "PUT", {
          oldPassword: values.oldPassword,
          newPassword: values.newPassword,
        });
        form.reset();
      }
      notify("保存成功");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }
  /** 浏览器裁切并重新编码图片，去除原图元数据，避免上传巨大原图。 */
  async function upload() {
    if (!file || saving) return;
    setSaving(true);
    setError("");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const size = Math.min(bitmap.width, bitmap.height) / zoom;
      canvas
        .getContext("2d")!
        .drawImage(
          bitmap,
          (bitmap.width - size) / 2,
          (bitmap.height - size) / 2,
          size,
          size,
          0,
          0,
          256,
          256,
        );
      bitmap.close();
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error("图片转换失败"))),
          "image/jpeg",
          0.9,
        ),
      );
      const body = new FormData();
      body.set("avatar", blob, "avatar.jpg");
      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        credentials: "same-origin",
        body,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.message || "头像保存失败");
      setVersion(Date.now());
      chooseFile(null);
      setZoom(1);
      window.dispatchEvent(new Event("gbos2:profilechange"));
      notify("头像已更新");
    } catch (e) {
      setError(e instanceof Error ? e.message : "头像上传失败");
    } finally {
      setSaving(false);
    }
  }
  /** 退出成功后回到统一登录页，未完成退出时保留当前页面。 */
  async function logout() {
    setSaving(true);
    setError("");
    try {
      await api("/auth/logout", "POST", {});
      window.location.assign("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "退出失败");
      setSaving(false);
    }
  }
  if (level === "viewer") return <main className="data-page account-profile"><section className="data-card account-card"><h1>{tr("个人信息")}</h1><p>{tr("账号：")}{profile?.user.userName || "正在读取"}</p><p>{tr("身份：非管理员（只读车辆）")}</p><p>{tr("仅可查看授权车辆信息、历史和报表，账号修改请联系管理员。")}</p>{error && <p role="alert">{tr(error)}</p>}<LanguageSetting /><button disabled={saving} onClick={() => void logout()}>{tr("退出登录")}</button></section></main>;
  return (
    <main className="data-page account-profile">
      <section className="data-card account-card">
        <header className="account-summary">
          <img
            src={"/api/profile/avatar?v=" + version}
            alt={tr("当前头像")}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = "/sites/gbos/avatar.png";
            }}
          />
          <div>
            <h1>{profile?.user.nickName || "个人中心"}</h1>
            <p>
              {profile?.user.userName} · {tr(profile?.user.deptName || "当前组织")}
            </p>
            <span>{tr(level === "admin" ? "管理员" : "非管理员")}</span>
          </div>
          <button
            type="button"
            className="account-avatar-shortcut"
            onClick={() => setTab("头像设置")}
          >{tr("修改头像")}</button>
        </header>
        <LanguageSetting />
        <nav className="account-tabs" role="tablist" aria-label={tr("个人中心设置")}>
          {["基本资料", "头像设置", "修改密码", "账号信息"].map((name) => (
            <button
              key={name}
              role="tab"
              aria-selected={tab === name}
              onClick={() => {
                setTab(name);
                setError("");
              }}
            >
              {tr(name)}
            </button>
          ))}
        </nav>
        {error && (
          <p className="form-error" role="alert">
            {tr(error)}
          </p>
        )}
        {profile && (tab === "基本资料" || tab === "修改密码") && (
          <form key={tab} className="profile-form account-form" onSubmit={save}>
            {tab === "基本资料" ? (
              <>
                <DialogField label="用户昵称">
                  <input
                    name="nickname"
                    required
                    maxLength={30}
                    defaultValue={profile.user.nickName}
                  />
                </DialogField>
                <DialogField label="手机号">
                  <input
                    name="phonenumber"
                    type="tel"
                    maxLength={20}
                    autoComplete="tel"
                    defaultValue={profile.user.phonenumber || ""}
                  />
                </DialogField>
                <DialogField label="邮箱">
                  <input
                    name="email"
                    type="email"
                    maxLength={80}
                    autoComplete="email"
                    defaultValue={profile.user.email}
                  />
                </DialogField>
                <DialogField label="性别">
                  <select name="gender" defaultValue={profile.user.sex}>
                    <option value="0">{tr("男")}</option>
                    <option value="1">{tr("女")}</option>
                    <option value="2">{tr("未知")}</option>
                  </select>
                </DialogField>
              </>
            ) : (
              <>
                <p className="account-help">{tr("建议使用至少8位、包含字母和数字的新密码。")}</p>
                <DialogField label="原密码">
                  <input
                    name="oldPassword"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </DialogField>
                <DialogField label="新密码">
                  <input
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={30}
                  />
                </DialogField>
                <DialogField label="确认密码">
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={30}
                  />
                </DialogField>
              </>
            )}
            <div className="account-form-actions">
              <button className="primary" disabled={saving}>
                {tr(saving ? "保存中…" : "保存资料")}
              </button>
              <button type="reset" disabled={saving}>{tr("还原输入")}</button>
            </div>
          </form>
        )}
        {tab === "头像设置" && (
          <section className="account-avatar-editor">
            <div className="account-avatar-preview">
              <img
                src={preview || "/api/profile/avatar?v=" + version}
                style={{ transform: `scale(${file ? zoom : 1})` }}
                alt={tr("头像预览")}
              />
            </div>
            <div>
              <h2>{tr("设置你的头像")}</h2>
              <p>{tr("支持 JPG、PNG、WebP，原图不超过5MB。保存为256×256的方形头像。")}</p>
              <label className="account-file-button">{tr("选择图片")}<input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={tr("选择头像图片")}
                  disabled={saving}
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    e.target.value = "";
                    if (!selected) return;
                    if (
                      !["image/png", "image/jpeg", "image/webp"].includes(
                        selected.type,
                      ) ||
                      selected.size > 5 * 1024 * 1024
                    ) {
                      setError("请选择5MB以内的 JPG、PNG 或 WebP 图片");
                      return;
                    }
                    chooseFile(selected);
                    setZoom(1);
                    setError("");
                  }}
                />
              </label>
              {file && (
                <label className="account-zoom">{tr("缩放裁切")}<input
                    type="range"
                    min="1"
                    max="3"
                    step=".05"
                    aria-label={tr("头像裁切缩放")}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                </label>
              )}
              <div className="account-form-actions">
                <button
                  className="primary"
                  disabled={!file || saving}
                  onClick={() => void upload()}
                >
                  {tr(saving ? "保存中…" : "保存头像")}
                </button>
                <button
                  disabled={!file || saving}
                  onClick={() => {
                    chooseFile(null);
                    setZoom(1);
                  }}
                >{tr("取消选择")}</button>
              </div>
            </div>
          </section>
        )}
        {tab === "账号信息" && profile && (
          <section className="account-info">
            <h2>{tr("账号与工作空间")}</h2>
            <dl>
              {[
                ["账号", profile.user.userName],
                ["所属组织", profile.user.deptName || "当前组织"],
                ["角色", profile.roleGroup],
                ["岗位", profile.postGroup || "未设置"],
                ["创建时间", profile.user.createTime || "—"],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{tr(name)}</dt>
                  <dd>{tr(value)}</dd>
                </div>
              ))}
            </dl>
            <p>{tr("账号和权限由企业管理员管理。")}</p>
            <button
              className="account-logout"
              disabled={saving}
              onClick={() => void logout()}
            >{tr("退出当前登录")}</button>
          </section>
        )}
      </section>
    </main>
  );
}
