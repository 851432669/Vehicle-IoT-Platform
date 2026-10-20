import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { execFileSync } from 'node:child_process';
describe.skipIf(process.env.GBOS_LIVE_TEST !== '1')('new frontend authentication transport', () => {
  it('logs in via the actual new client and invalidates its session on logout', async () => {
    const config = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../.local/gbos/secrets.json', import.meta.url)), 'utf8'));
    const storage = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    });
    vi.stubEnv('VITE_APP_BASE_API', 'http://127.0.0.1:8081');
    vi.stubEnv('VITE_APP_CLIENT_ID', config.clientId);
    vi.stubEnv('VITE_APP_RSA_PUBLIC_KEY', config.requestPublic);
    vi.stubEnv('VITE_APP_RSA_PRIVATE_KEY', config.responsePrivate);
    const api = await import('@/infrastructure/gbos/auth');
    const challenge = await api.fetchCaptcha();
    const python = fileURLToPath(new URL('../../../../.local/platform-venv/Scripts/python.exe', import.meta.url));
    // Own disposable development challenge only; never bypass captcha on production.
    const helper =
      'import importlib.util,json,sys; from pathlib import Path; p=Path.cwd()/"Web/G-BOS/scripts/verify.py"; s=importlib.util.spec_from_file_location("v",p); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); value=json.loads(m.redis("GET","global:captcha_codes:"+sys.argv[1])); print(value[-1] if isinstance(value,list) else value)';
    const code = execFileSync(python, ['-c', helper, challenge.uuid], {
      cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
      encoding: 'utf8'
    }).trim();
    let fixtureId = '';
    try {
      const result = await api.authenticate({ tenantId: '000000', username: 'admin', password: config.adminPassword, uuid: challenge.uuid, code });
      api.setSession(result.access_token);
      expect((await api.fetchIdentity()).user.userName).toBe('admin');
      expect(storage.has('G-BOS-Session')).toBe(true);
      const records = await api.apiRequest<{ vehicles: unknown[] }>('/gbos/simulation');
      expect(records.data.vehicles.length).toBeGreaterThanOrEqual(6);
      const roles = await api.apiRequest<unknown[]>('/system/role/list?pageNum=1&pageSize=100');
      expect(Array.isArray(roles.rows)).toBe(true);
      const person = await api.apiRequest<{ id: string }>('/gbos/simulation/personnel', 'POST', {
        name: '模拟客户端测试员',
        job: '调度员',
        status: '在岗'
      });
      fixtureId = person.data.id;
      const updated = await api.apiRequest<{ name: string }>(
        '/gbos/simulation/personnel/' + encodeURIComponent(fixtureId),
        'PUT',
        { name: '模拟客户端测试员更新' },
        true
      );
      expect(updated.data.name).toBe('模拟客户端测试员更新');
      await api.apiRequest('/gbos/simulation/personnel/' + encodeURIComponent(fixtureId), 'DELETE');
      fixtureId = '';
      await api.revokeSession();
      await expect(api.fetchIdentity()).rejects.toThrow();
    } finally {
      if (fixtureId) await api.apiRequest('/gbos/simulation/personnel/' + encodeURIComponent(fixtureId), 'DELETE');
      api.clearSession();
    }
    expect(storage.size).toBe(0);
  }, 30000);
});
