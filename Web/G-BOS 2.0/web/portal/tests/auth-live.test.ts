import { describe, it, expect } from 'vitest';

/** 显式开启时验证当前BFF链路；不读取个人凭据，不写生产业务数据。 */
describe.skipIf(process.env.GBOS_LIVE_TEST !== '1')('unified website live contract', () => {
  const base = process.env.GBOS2_TEST_BASE_URL || 'http://127.0.0.1:5175';

  it('serves the unified login page', async () => {
    const response = await fetch(new URL('/login', base));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
  });

  it('provides the real captcha envelope through the BFF', async () => {
    const response = await fetch(new URL('/api/gbos/auth/code', base));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.code).toBe(200);
    expect(body.data.uuid).toEqual(expect.any(String));
    expect(body.data.img).toEqual(expect.any(String));
  });

  it('exposes explicit login-method availability', async () => {
    const response = await fetch(new URL('/api/gbos/config', base));
    const body = await response.json();
    expect(body.code).toBe(200);
    expect(body.data.loginMethods.sms).toEqual(expect.any(Boolean));
    expect(body.data.loginMethods.email).toEqual(expect.any(Boolean));
  });
});
