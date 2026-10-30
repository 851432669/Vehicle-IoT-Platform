"use client";
import { useEffect, useState, type FormEvent } from "react";
import { User } from "lucide-react";
import { api, changeSession } from "./business-api";
import { DialogField } from "./GbosDialog";
type Profile = { user: { nickName: string; userName: string; email: string; sex: string; deptName?: string }; roleGroup: string };

/** 个人资料与改密直接调用原认证底座，原密码只在本次提交中使用。 */
export function BackendProfile({ notify }: { notify: (message: string) => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState("基本资料");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { api<Profile>("/system/user/profile").then(setProfile).catch(failure => setError(String(failure))); }, []);
  /** 基本资料和密码使用各自契约，保存失败时保留表单。 */
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (tab === "修改密码" && values.newPassword !== values.confirmPassword) { setError("两次新密码输入不一致"); return; }
    setSaving(true); setError("");
    try {
      if (tab === "基本资料") { await api("/system/user/profile", "PUT", { nickName: values.nickname, email: values.email, sex: values.gender }); setProfile(await api<Profile>("/system/user/profile")); changeSession(); }
      else { await api("/system/user/profile/updatePwd", "PUT", { oldPassword: values.oldPassword, newPassword: values.newPassword }); form.reset(); }
      notify("保存成功");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败"); }
    finally { setSaving(false); }
  }
  return <main className="data-page"><section className="data-card profile-card"><div className="data-card-head"><span>个人信息</span></div>
    <div className="profile-summary"><span className="profile-avatar"><User size={30} /></span><div><h3>{profile?.user.nickName}</h3><p>用户名称：{profile?.user.userName}　组织：{profile?.user.deptName}　角色：{profile?.roleGroup}</p></div></div>
    <div className="mini-tabs padded">{["基本资料", "修改密码"].map(value => <button key={value} className={tab === value ? "active" : ""} onClick={() => { setTab(value); setError(""); }}>{value}</button>)}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {profile && <form key={tab} className="profile-form" onSubmit={save}>{tab === "基本资料" ? <>
      <DialogField label="用户昵称"><input name="nickname" required defaultValue={profile.user.nickName} /></DialogField><DialogField label="邮箱"><input name="email" type="email" defaultValue={profile.user.email} /></DialogField><DialogField label="性别"><select name="gender" defaultValue={profile.user.sex}><option value="0">男</option><option value="1">女</option><option value="2">未知</option></select></DialogField>
    </> : <><DialogField label="原密码"><input name="oldPassword" type="password" autoComplete="current-password" required /></DialogField><DialogField label="新密码"><input name="newPassword" type="password" autoComplete="new-password" required minLength={6} /></DialogField><DialogField label="确认密码"><input name="confirmPassword" type="password" autoComplete="new-password" required minLength={6} /></DialogField></>}
      <div className="filter-buttons"><button className="primary" disabled={saving}>保存</button><button type="button" onClick={() => { window.location.hash = "/index"; }}>关闭</button></div>
    </form>}
  </section></main>;
}
