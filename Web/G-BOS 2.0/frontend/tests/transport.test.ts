import { beforeEach, describe, expect, it, vi } from 'vitest';
const request = vi.hoisted(() => vi.fn());
vi.mock('axios', () => ({ default: { create: () => ({ request }) } }));
vi.mock('../src/infrastructure/security/jsencrypt', () => ({ encrypt: () => 'wrapped', decrypt: () => 'key' }));
vi.mock('../src/infrastructure/security/crypto', () => ({
  generateAesKey: () => 'key',
  encryptBase64: () => 'base64',
  encryptWithAes: () => 'encrypted',
  decryptBase64: () => 'key',
  decryptWithAes: () => '{}',
}));
import { apiRequest, ApiError, clearSession, getSession, setSession } from '../src/infrastructure/gbos/auth';
const values = new Map<string, string>();
const dispatchEvent = vi.fn();

describe('认证与业务错误传输', () => {
  beforeEach(() => {
    request.mockReset();
    values.clear();
    dispatchEvent.mockReset();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => values.get(key) || null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    vi.stubGlobal('window', { dispatchEvent });
  });
  it('与旧站令牌隔离', () => {
    values.set('G-BOS-Session', 'legacy');
    expect(getSession()).toBeNull();
    setSession('new');
    clearSession();
    expect(values.get('G-BOS-Session')).toBe('legacy');
  });
  it('解包R.data并携带Bearer会话', async () => {
    setSession('token');
    request.mockResolvedValue({ status: 200, headers: {}, data: { code: 200, data: { id: 'v' } } });
    expect(await apiRequest('/resource')).toEqual({ id: 'v' });
    expect(request.mock.calls[0][0].headers.Authorization).toBe('Bearer token');
  });
  it('HTTP 409保留领域错误码与message', async () => {
    request.mockResolvedValue({ status: 409, headers: {}, data: { code: 'ALARM_VERSION_CONFLICT', message: '报警已被更新' } });
    await expect(apiRequest('/resource')).rejects.toMatchObject({ status: 409, code: 'ALARM_VERSION_CONFLICT', message: '报警已被更新' });
  });
  it('HTTP 200中的R业务失败不能当成功', async () => {
    request.mockResolvedValue({ status: 200, headers: {}, data: { code: 500, msg: '未完成' } });
    await expect(apiRequest('/resource')).rejects.toBeInstanceOf(ApiError);
  });
  it('身份过期清理会话并通知路由', async () => {
    setSession('token');
    request.mockResolvedValue({ status: 401, headers: {}, data: { code: 401, msg: '已过期' } });
    await expect(apiRequest('/resource')).rejects.toMatchObject({ status: 401 });
    expect(getSession()).toBeNull();
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
  it('拒绝退出或身份切换后的晚到数据', async () => {
    setSession('old');
    request.mockImplementation(async () => {
      setSession('new');
      return { status: 200, headers: {}, data: { code: 200, data: 'private-old' } };
    });
    await expect(apiRequest('/resource')).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
    expect(getSession()).toBe('new');
  });
});
