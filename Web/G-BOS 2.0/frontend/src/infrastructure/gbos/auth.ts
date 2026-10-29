import axios from 'axios';
import type { Captcha, Credentials, Envelope, Identity, LoginTenantList } from '@/shared/gbos/types';
import { generateAesKey, encryptBase64, encryptWithAes, decryptBase64, decryptWithAes } from '@/infrastructure/security/crypto';
import { encrypt, decrypt } from '@/infrastructure/security/jsencrypt';
// 复用旧站认证协议，令牌命名空间与2.0后端保持独立。
const tokenKey = 'G-BOS-2-Session';
export const getSession = () => sessionStorage.getItem(tokenKey);
export const setSession = (token: string) => sessionStorage.setItem(tokenKey, token);
export const clearSession = () => sessionStorage.removeItem(tokenKey);
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string | number,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
const http = axios.create({ baseURL: import.meta.env.VITE_APP_BASE_API || '/dev-api', timeout: 15000 });
// 同时解析框架R和2.0领域错误的code/message，避免409丢失业务原因。
export async function apiRequest<T>(path: string, method = 'GET', payload?: unknown, encrypted = false): Promise<T> {
  const capturedToken = getSession();
  const headers: Record<string, string> = {
    clientid: import.meta.env.VITE_APP_CLIENT_ID || '',
    'Content-Language': 'zh_CN',
    'Content-Type': 'application/json',
  };
  if (capturedToken) headers.Authorization = `Bearer ${capturedToken}`;
  let body = payload;
  if (encrypted) {
    const key = generateAesKey();
    const wrapped = encrypt(encryptBase64(key));
    if (!wrapped) throw new Error('登录加密配置不可用，请配置2.0密钥');
    headers['encrypt-key'] = wrapped;
    body = encryptWithAes(JSON.stringify(payload), key);
  }
  const response = await http.request({ url: path, method, data: body, headers, validateStatus: () => true });
  // 登录/退出或切换会话后，不接受上一身份的晚到结果。
  if (getSession() !== capturedToken) throw new ApiError('会话已变化，请重新操作', 'SESSION_CHANGED', 401);
  let result = response.data as Omit<Envelope<T>, 'code'> & { code: string | number; message?: string };
  if (response.headers['encrypt-key']) {
    const key = decrypt(String(response.headers['encrypt-key']));
    if (!key) throw new Error('登录响应解密失败');
    result = JSON.parse(decryptWithAes(response.data, decryptBase64(key)));
  }
  if (response.status === 401 || result?.code === 401) {
    clearSession();
    window.dispatchEvent(new Event('gbos2:expired'));
  }
  if (response.status < 200 || response.status >= 300 || result?.code !== 200) {
    throw new ApiError(
      result?.message || result?.msg || `请求未完成（${response.status}）`,
      result?.code || response.status,
      response.status,
    );
  }
  return result.data;
}
export const fetchCaptcha = () => apiRequest<Captcha>('/auth/code');
export const fetchTenants = () => apiRequest<LoginTenantList>('/auth/tenant/list');
export const fetchIdentity = () => apiRequest<Identity>('/system/user/getInfo');
export const authenticate = (data: Credentials) =>
  apiRequest<{ access_token: string }>(
    '/auth/login',
    'POST',
    { ...data, clientId: import.meta.env.VITE_APP_CLIENT_ID, grantType: 'password' },
    true,
  );
export const revokeSession = () => apiRequest('/auth/logout', 'POST', {});
