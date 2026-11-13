import type { BusinessPage, BusinessQuery } from "./business-api";

/** 浏览器会话内的分页LRU；过期快照仅用于SWR展示，写操作后拒绝晚到请求回填。 */
export function createReportCache<T>(capacity = 80, ttl = 30_000, now = Date.now) {
  const entries = new Map<string, { value: T; expires: number }>();
  let generation = 0;
  function read(key: string, allowStale: boolean): T | undefined {
    const entry = entries.get(key);
    if (!entry || (!allowStale && entry.expires <= now())) return undefined;
    entries.delete(key); entries.set(key, entry);
    return structuredClone(entry.value);
  }
  return {
    get generation() { return generation; },
    /** 有效快照以独立副本交给页面，防止表格编辑污染缓存。 */
    read(key: string): T | undefined { return read(key, false); },
    /** 过期快照不延长有效期，仅供页面在后台刷新期间避免空白。 */
    readStale(key: string): T | undefined { return read(key, true); },
    /** 只保存当前代次的成功结果，容量超限淘汰最久未访问的查询。 */
    write(key: string, value: T, requestedGeneration: number, entryTtl = ttl) {
      if (generation !== requestedGeneration) return;
      entries.delete(key);
      entries.set(key, { value: structuredClone(value), expires: now() + entryTtl });
      if (entries.size > capacity) entries.delete(entries.keys().next().value!);
    },
    /** 登录身份变化、操作成功或刷新时立即清除新鲜和过期快照。 */
    clear() { generation++; entries.clear(); },
  };
}

export const reportPages = createReportCache<BusinessPage>();

const MINUTE = 60_000;

/** 账号权限、报警、遥测和实时监控不缓存；其他只读分页按稳定性分级。 */
export function reportCacheTtl(endpoint: string): number | undefined {
  const path = endpoint.split("?")[0];
  if (path.startsWith("/gbos2/reports/")) return 30_000;
  if (path.startsWith("/gbos2/protocols/")) return 10 * MINUTE;
  if (path.startsWith("/gbos2/assets/") || path.startsWith("/gbos2/rules/")) return 5 * MINUTE;
  if (path.startsWith("/gbos2/maintenance/")) return 2 * MINUTE;
  if (path.startsWith("/gbos2/media/") || path.startsWith("/gbos2/commands")) return MINUTE;
  return undefined;
}

/** 查询条件完整参与缓存键，防止不同页码、筛选或接口混用数据。 */
export function reportCacheKey(endpoint: string, query: BusinessQuery): string | undefined {
  if (reportCacheTtl(endpoint) === undefined) return undefined;
  return JSON.stringify([endpoint, query.page, query.pageSize,
    Object.entries(query.filters).sort(([a], [b]) => a.localeCompare(b))]);
}
