import type { BusinessPage, BusinessQuery } from "./business-api";

/** 浏览器会话内的短时LRU，数据变更后拒绝晚到请求重新填入旧快照。 */
export function createReportCache<T>(capacity = 20, ttl = 30_000, now = Date.now) {
  const entries = new Map<string, { value: T; expires: number }>();
  let generation = 0;
  return {
    get generation() { return generation; },
    /** 有效快照以独立副本交给页面，防止表格编辑污染缓存。 */
    read(key: string): T | undefined {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expires <= now()) { entries.delete(key); return undefined; }
      entries.delete(key); entries.set(key, entry);
      return structuredClone(entry.value);
    },
    /** 只保存当前代次的成功结果，容量超限淘汰最久未访问的查询。 */
    write(key: string, value: T, requestedGeneration: number) {
      if (generation !== requestedGeneration) return;
      entries.delete(key);
      entries.set(key, { value: structuredClone(value), expires: now() + ttl });
      if (entries.size > capacity) entries.delete(entries.keys().next().value!);
    },
    /** 登录身份变化、操作成功或刷新时立即清除快照。 */
    clear() { generation++; entries.clear(); },
  };
}

export const reportPages = createReportCache<BusinessPage>();

/** 仅缓存报表，账号、权限、报警处置和实时监控始终向服务端确认。 */
export function reportCacheKey(endpoint: string, query: BusinessQuery): string | undefined {
  if (!endpoint.startsWith("/gbos2/reports/")) return undefined;
  return JSON.stringify([endpoint, query.page, query.pageSize,
    Object.entries(query.filters).sort(([a], [b]) => a.localeCompare(b))]);
}
