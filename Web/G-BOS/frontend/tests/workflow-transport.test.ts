import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('sends ZIP FormData with a real multipart boundary and the current G-BOS session', async () => {
  let contentType = '',
    body = '',
    authorization = '';
  const token = randomUUID();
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
  vi.stubEnv('VITE_APP_BASE_API', `http://127.0.0.1:${address.port}`);
  vi.stubEnv('VITE_APP_CLIENT_ID', 'local-test-client-placeholder');
  vi.stubGlobal('sessionStorage', { getItem: () => token, removeItem: () => {}, setItem: () => {} });
  try {
    const { apiRequest } = await import('@/infrastructure/gbos/auth');
    const data = new FormData();
    data.append('file', new File([Uint8Array.of(80, 75, 3, 4)], 'synthetic.zip'));
    expect((await apiRequest<{ ok: boolean }>('/integration/n8n/batches/' + 'a'.repeat(32) + '/files/0', 'POST', data)).data.ok).toBe(true);
    expect(contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(body).toContain('filename="synthetic.zip"');
    expect(body).toContain('PK\x03\x04');
    expect(authorization).toBe('Bearer ' + token);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}, 15000);
