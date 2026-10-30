"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, LockKeyhole, ShieldCheck, User } from "lucide-react";
import { api, changeSession } from "./business-api";

type Captcha = { captchaEnabled: boolean; uuid: string; img: string };
type Tenant = { tenantId: string; companyName: string };

/** 复用后端真实租户、验证码及账号登录，保留原版登录布局。 */
export function BackendLogin({ onEnter, initialError = "" }: { onEnter: () => void; initialError?: string }) {
  const [visible, setVisible] = useState(false);
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [error, setError] = useState(initialError);
  const [pending, setPending] = useState(false);

  /** 验证码只读刷新，错误在登录边界显示。 */
  async function refreshCaptcha() { setCaptcha(await api<Captcha>("/auth/code")); }
  useEffect(() => {
    Promise.all([api<Captcha>("/auth/code"), api<{ voList: Tenant[] }>("/auth/tenant/list")]).then(([code, list]) => { setCaptcha(code); setTenants(list.voList || []); }).catch(failure => setError(failure instanceof Error ? failure.message : "登录配置读取失败"));
  }, []);

  /** 会话保存在服务端HttpOnly Cookie，账号密码不会写入localStorage。 */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true); setError("");
    try { await api("/auth/login", "POST", { ...values, uuid: captcha?.uuid, tenantId: values.tenantId || tenants[0]?.tenantId || "000000" }); changeSession(); onEnter(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "登录失败"); void refreshCaptcha().catch(() => undefined); }
    finally { setPending(false); }
  }

  return <main className="login-page"><a className="login-brand" href="#/login"><span>G</span> G-BOS</a><select className="language" aria-label="语言"><option>简体中文</option></select><form className="login-form" onSubmit={submit}>
    <h1>G-BOS智慧运营系统</h1>
    {error && <p className="form-error" role="alert">{error}</p>}
    {tenants.length > 1 && <label>租户<select name="tenantId" aria-label="租户">{tenants.map(tenant => <option key={tenant.tenantId} value={tenant.tenantId}>{tenant.companyName}</option>)}</select></label>}
    <label><User size={18} /><input name="username" required placeholder="请输入用户名" aria-label="用户名" autoComplete="username" /></label>
    <label><LockKeyhole size={18} /><input name="password" required placeholder="请输入密码" aria-label="密码" type={visible ? "text" : "password"} autoComplete="current-password" /><button type="button" aria-label="切换密码可见性" onClick={() => setVisible(!visible)}>{visible ? <Eye size={16} /> : <EyeOff size={16} />}</button></label>
    {captcha?.captchaEnabled && <label><ShieldCheck size={18} /><input name="code" required placeholder="验证码" aria-label="验证码" /><button type="button" aria-label="刷新验证码" onClick={() => { void refreshCaptcha().catch(failure => setError(String(failure))); }}><img src={"data:image/png;base64," + captcha.img} alt="验证码" /></button></label>}
    <button className="login-button" disabled={pending} type="submit">{pending ? "登录中…" : "登录"}</button>
  </form></main>;
}
