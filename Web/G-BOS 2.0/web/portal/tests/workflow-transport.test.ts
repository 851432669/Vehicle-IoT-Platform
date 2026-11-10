import { createServer } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('sends ZIP FormData to the same-origin BFF without exposing a bearer token', async () => {
  let contentType = '',
    body = '',
    authorization = '';
  const realFetch = globalThis.fetch;
  const server = createServer((request, response) => {
    contentType = String(request.headers['content-type'] || '');
    authorization = String(request.headers.authorization || '');
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      body = Buffer.concat(chunks).toString('latin1');
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ code: 200, data: { ok: true } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Local test listener not ready');
  // Node没有浏览器相对URL解析；测试代理到独立本机监听器，保留客户端原始请求参数。
  const browserFetch = vi.fn((input: string, init?: RequestInit) => realFetch(new URL(input, `http://127.0.0.1:${address.port}`), init));
  vi.stubGlobal('fetch', browserFetch);
  vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('浏览器不应读取Bearer会话'); } });
  try {
    const { apiRequest } = await import('@/infrastructure/gbos/auth');
    const data = new FormData();
    data.append('file', new File([Uint8Array.of(80, 75, 3, 4)], 'synthetic.zip'));
    expect((await apiRequest<{ ok: boolean }>('/integration/n8n/batches/' + 'a'.repeat(32) + '/files/0', 'POST', data)).data.ok).toBe(true);
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(body).toContain('filename="synthetic.zip"');
    expect(body).toContain('PK\x03\x04');
    expect(authorization).toBe('');
    expect(browserFetch.mock.calls[0][0]).toMatch(/^\/api\/gbos\//);
    expect(browserFetch.mock.calls[0][1]?.credentials).toBe('same-origin');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}, 15000);
