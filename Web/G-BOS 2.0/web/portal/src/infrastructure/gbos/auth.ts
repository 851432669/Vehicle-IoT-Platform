import type { Captcha, Credentials, Envelope, Identity, Tenant } from '@/shared/gbos/types';
/** 统一经同源BFF请求；登录加密和HttpOnly会话在服务器完成。 */
export async function apiRequest<T>(
  path: string,
  method = 'GET',
  payload?: unknown,
  _encrypted = false,
  timeout = 15000
): Promise<Envelope<T> & { rows?: T; total?: number }> {
  const response = await fetch('/api/gbos' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: payload instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : payload instanceof FormData ? payload : JSON.stringify(payload),
    signal: AbortSignal.timeout(timeout)
  });
  const result = await response.json();
  if (!response.ok || result.code !== 200) throw new Error(result.message || result.msg || '请求未完成');
  return result;
}
/** 读取框架信封中的数据，保持官网认证用例契约。 */
async function request<T>(path: string, payload?: unknown): Promise<T> {
  return (await apiRequest<T>(path, payload === undefined ? 'GET' : 'POST', payload)).data;
}
export const fetchCaptcha = () => request<Captcha>('/auth/code');
export const fetchTenants = () => request<{ voList: Tenant[] }>('/auth/tenant/list');
export const fetchIdentity = () => request<Identity>('/system/user/getInfo');
export type LoginCredentials = Credentials & {
  grantType?: 'password' | 'sms' | 'email';
  phonenumber?: string;
  smsCode?: string;
  email?: string;
  emailCode?: string;
};
export const fetchLoginMethods = () => request<{ loginMethods: { sms: boolean; email: boolean } }>('/config');
export const sendLoginCode = (mode: 'sms' | 'email', value: string) =>
  request('/resource/' + mode + '/code?' + new URLSearchParams({ [mode === 'sms' ? 'phonenumber' : 'email']: value }));
export const authenticate = (data: LoginCredentials) => request('/auth/login', data);
export const revokeSession = () => request('/auth/logout', {});
