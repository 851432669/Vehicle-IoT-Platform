import https from "node:https";

type Tile = { body: Buffer; headers: Record<string, string>; status: number; storedAt: number; expires: number };
type Source = { status: number; headers: Record<string, string>; body: Buffer };
type FetchTile = (key: string, origin: string, previous?: Tile) => Promise<Source>;
const week = 7 * 86400;
// 地图独立连接池兼容已有 HTTPS_PROXY/NO_PROXY，不影响其他业务请求。
const tileAgent = new https.Agent({ keepAlive: true, maxSockets: 16, maxFreeSockets: 4, proxyEnv: process.env });

/** 只允许合法的 OSM 坐标，不接受用户指定上游地址或任意路径。 */
export function tileKey(z: string, x: string, tile: string): string | null {
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}\.png$/.test(tile)) return null;
  const zoom = Number(z), column = Number(x), row = Number(tile.slice(0, -4));
  if (zoom > 19 || column >= 2 ** zoom || row >= 2 ** zoom) return null;
  return `${zoom}/${column}/${row}.png`;
}

/** 直接使用 HTTPS，明确标识应用并保留来源；不转发用户 Cookie 或鉴权头。 */
function requestTile(key: string, origin: string, previous?: Tile): Promise<Source> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { "User-Agent": `G-BOS/2.0 (+${origin})`, Referer: origin + "/" };
    if (previous?.headers.etag) headers["If-None-Match"] = previous.headers.etag;
    if (previous?.headers["last-modified"]) headers["If-Modified-Since"] = previous.headers["last-modified"];
    const request = https.get(`https://tile.openstreetmap.org/${key}`, { headers, agent: tileAgent }, response => {
      const chunks: Buffer[] = [];
      let length = 0;
      response.on("data", (chunk: Buffer) => {
        length += chunk.length;
        if (length > 512 * 1024) response.destroy(new Error("Map tile exceeds size limit"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        const selected: Record<string, string> = {};
        for (const name of ["cache-control", "expires", "etag", "last-modified", "age", "date", "content-type"]) {
          const value = response.headers[name];
          if (typeof value === "string") selected[name] = value;
        }
        resolve({ status: response.statusCode || 502, headers: selected, body: Buffer.concat(chunks) });
      });
    });
    request.setTimeout(10000, () => request.destroy(new Error("Map tile upstream timeout")));
    request.on("error", reject);
  });
}

/** 遵守上游有效期；无缓存头时使用 OSM 要求的七天，不缓存错误页面。 */
function lifetime(headers: Record<string, string>, now: number) {
  if (/no-cache|no-store|private/i.test(headers["cache-control"] || "")) return 0;
  const maximum = headers["cache-control"]?.match(/(?:^|,)\s*max-age=(\d+)/i);
  const seconds = maximum ? Number(maximum[1]) - Number(headers.age || 0) : headers.expires ? (Date.parse(headers.expires) - now) / 1000 : week;
  return Math.max(0, Number.isFinite(seconds) ? seconds : week) * 1000;
}

/** 小型有界 LRU 合并同瓦片并发；生产 Nginx 另有持久缓存，内存不随浏览区域增长。 */
export function createTileService(fetcher: FetchTile = requestTile, capacity = 8 * 1024 * 1024) {
  const cache = new Map<string, Tile>(), pending = new Map<string, Promise<Tile>>();
  let bytes = 0;
  return async function getTile(key: string, origin: string): Promise<Tile> {
    const previous = cache.get(key);
    if (previous && previous.expires > Date.now()) {
      cache.delete(key); cache.set(key, previous);
      return previous;
    }
    const current = pending.get(key);
    if (current) return current;
    const work = (async () => {
      const response = await fetcher(key, origin, previous);
      if (response.status !== 200 && !(response.status === 304 && previous)) throw new Error(`Map upstream HTTP ${response.status}`);
      if (response.status === 200 && !response.headers["content-type"]?.startsWith("image/png")) throw new Error("Map upstream returned a non-PNG response");
      const now = Date.now();
      const headers: Record<string, string> = response.status === 304 ? { ...previous!.headers, ...response.headers, age: response.headers.age || "0" } : { ...response.headers };
      if (!headers["cache-control"] && !headers.expires) headers["cache-control"] = `public, max-age=${week}`;
      const value: Tile = { body: response.status === 304 ? previous!.body : response.body, headers, status: 200, storedAt: now, expires: now + lifetime(headers, now) };
      const existing = cache.get(key);
      if (existing) { bytes -= existing.body.length; cache.delete(key); }
      if (value.expires > now && value.body.length <= capacity) {
        while (bytes + value.body.length > capacity) {
          const oldest = cache.keys().next().value!;
          bytes -= cache.get(oldest)!.body.length; cache.delete(oldest);
        }
        cache.set(key, value); bytes += value.body.length;
      }
      return value;
    })();
    pending.set(key, work);
    try { return await work; } finally { pending.delete(key); }
  };
}

export const getMapTile = createTileService();

/** 回传真实缓存年龄，避免浏览器或网关把旧瓦片当成刚生成的数据。 */
export function tileHeaders(tile: Tile) {
  return { ...tile.headers, age: String(Number(tile.headers.age || 0) + Math.floor((Date.now() - tile.storedAt) / 1000)) };
}
