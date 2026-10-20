import type { Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
/** Node-only collector; never imported by the client app. No paths/bodies recorded. */
export function devTraffic(): Plugin {
  let key = '';
  try {
    key = readFileSync(fileURLToPath(new URL('../../../../../../.local/gbos/traffic-token', import.meta.url)), 'utf8').trim();
  } catch {
    /* unconfigured collector stays off */
  }
  return {
    name: 'gbos-dev-traffic',
    apply: 'serve',
    configureServer(server) {
      if (!key) return;
      server.middlewares.use((req, res, next) => {
        if ((req.url || '').startsWith('/dev-api') || req.method !== 'GET') return next();
        const started = process.hrtime.bigint();
        let bytes = 0;
        const write = res.write.bind(res);
        const end = res.end.bind(res);
        // Node supports overloaded write/end signatures; delegate unchanged.
        res.write = ((...args: any[]) => {
          if (typeof args[0] === 'string') bytes += Buffer.byteLength(args[0], typeof args[1] === 'string' ? (args[1] as BufferEncoding) : 'utf8');
          else if (args[0] instanceof Uint8Array) bytes += args[0].byteLength;
          return (write as any)(...args);
        }) as typeof res.write;
        res.end = ((...args: any[]) => {
          if (typeof args[0] === 'string') bytes += Buffer.byteLength(args[0], typeof args[1] === 'string' ? (args[1] as BufferEncoding) : 'utf8');
          else if (args[0] instanceof Uint8Array) bytes += args[0].byteLength;
          return (end as any)(...args);
        }) as typeof res.end;
        res.once('finish', () => {
          const elapsedNanos = Number(process.hrtime.bigint() - started);
          void fetch('http://127.0.0.1:8081/ops/traffic', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Traffic-Ingest-Key': key },
            body: JSON.stringify({ status: res.statusCode, responseBytes: bytes, elapsedNanos }),
            signal: AbortSignal.timeout(2000)
          }).catch(() => {
            /* best-effort dev collection; never blocks the website */
          });
        });
        next();
      });
    }
  };
}
