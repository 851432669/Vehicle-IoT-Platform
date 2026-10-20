import axios from 'axios';
import type { Captcha, Credentials, Envelope, Identity, Tenant } from '@/shared/gbos/types';
import { generateAesKey, encryptBase64, encryptWithAes, decryptBase64, decryptWithAes } from '@/infrastructure/security/crypto';
import { encrypt, decrypt } from '@/infrastructure/security/jsencrypt';

const tokenKey = 'G-BOS-Session';
export const getSession = () => sessionStorage.getItem(tokenKey);
export const setSession = (token: string) => sessionStorage.setItem(tokenKey, token);
export const clearSession = () => sessionStorage.removeItem(tokenKey);
const http = axios.create({ baseURL: import.meta.env.VITE_APP_BASE_API, timeout: 15000 });
async function envelope<T>(
  path: string,
  payload?: unknown,
  encrypted = false,
  method?: string,
  timeout = 15000
): Promise<Envelope<T> & { rows?: T; total?: number }> {
  const headers: Record<string, string> = {
    clientid: import.meta.env.VITE_APP_CLIENT_ID,
    'Content-Language': 'zh_CN',
    'Content-Type': 'application/json'
  };
  const token = getSession();
  if (typeof FormData !== 'undefined' && payload instanceof FormData) delete headers['Content-Type'];
  if (token && !path.startsWith('/auth/')) headers.Authorization = `Bearer ${token}`;
  if (token && path === '/auth/logout') headers.Authorization = `Bearer ${token}`;
  let body = payload;
  if (encrypted) {
    const key = generateAesKey();
    const wrapped = encrypt(encryptBase64(key));
    if (!wrapped) throw new Error('登录加密配置不可用');
    headers['encrypt-key'] = wrapped;
    body = encryptWithAes(JSON.stringify(payload), key);
  }
  const response = await http.request({ url: path, method: method || (payload === undefined ? 'GET' : 'POST'), data: body, headers, timeout });
  let result: Envelope<T> = response.data;
  const wrapped = response.headers['encrypt-key'];
  if (wrapped) {
    const key = decrypt(String(wrapped));
    if (!key) throw new Error('登录响应不可用');
    result = JSON.parse(decryptWithAes(response.data, decryptBase64(key)));
  }
  if (result.code !== 200) {
    if (result.code === 401) clearSession();
    throw new Error(result.msg || '请求未完成');
  }
  return result;
}
async function request<T>(path: string, payload?: unknown, encrypted = false): Promise<T> {
  return (await envelope<T>(path, payload, encrypted)).data;
}
export const apiRequest = <T>(path: string, method = 'GET', payload?: unknown, encrypted = false, timeout = 15000) =>
  envelope<T>(path, payload, encrypted, method, timeout);
export const fetchCaptcha = () => request<Captcha>('/auth/code');
export const fetchTenants = () => request<{ voList: Tenant[] }>('/auth/tenant/list');
export const fetchIdentity = () => request<Identity>('/system/user/getInfo');
export const authenticate = (data: Credentials) =>
  request<{ access_token: string }>('/auth/login', { ...data, clientId: import.meta.env.VITE_APP_CLIENT_ID, grantType: 'password' }, true);
export const revokeSession = () => request('/auth/logout', {});
