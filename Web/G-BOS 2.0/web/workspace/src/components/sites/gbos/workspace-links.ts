export type WorkspaceDrilldown = { vehicleId?: string; plateNo?: string; from?: string; to?: string; alarmId?: string };
type AssistantContext = { route: string; routeTitle: string; vehicleId?: string; plateNo?: string };
type AssistantHandoff = { context: AssistantContext; prompt?: string; expires: number };
const handoffKey = "gbos2:assistant-handoff:";
const handoffLifetime = 90_000;

/** 新标签页用原有工作台路由，筛选条件只保留在同源 URL 片段。 */
export function openWorkspaceTab(path: string, filters: WorkspaceDrilldown = {}) {
  if (!/^\/(?!\/)/.test(path)) return;
  const [route, query] = path.split("?", 2);
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (route === "/index" && filters.vehicleId) params.set("vehicle", filters.vehicleId);
  window.open(`/index#${route}${params.size ? `?${params}` : ""}`, "_blank", "noopener,noreferrer");
}

export function readWorkspaceDrilldown(): WorkspaceDrilldown {
  const hash = typeof window === "undefined" ? "" : window.location.hash;
  const params = new URLSearchParams(hash.split("?", 2)[1]);
  const date = (name: string) => {
    const value = (params.get(name) || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))) return value;
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(value) && Number.isFinite(Date.parse(value.replace(" ", "T") + "+08:00"))) {
      return value.replace("T", " ");
    }
    return undefined;
  };
  return { vehicleId: params.get("vehicleId") || undefined, plateNo: params.get("plateNo") || undefined,
    from: date("from"), to: date("to"), alarmId: params.get("alarmId") || undefined };
}

/** 新页面通过一次性同源交接读取提问，URL 片段只保存随机标识。 */
export function openAssistantTab(context: AssistantContext, prompt?: string) {
  let target = "/ai-assistant";
  try {
    const nonce = crypto.randomUUID();
    const key = handoffKey + nonce;
    const handoff: AssistantHandoff = { context, prompt, expires: Date.now() + handoffLifetime };
    localStorage.setItem(key, JSON.stringify(handoff));
    window.setTimeout(() => localStorage.removeItem(key), handoffLifetime);
    target += "#handoff=" + nonce;
  } catch { /* 存储不可用时仍可打开普通对话页。 */ }
  window.open(target, "_blank", "noopener,noreferrer");
}

export function takeAssistantHandoff(): AssistantHandoff | undefined {
  if (!window.location.hash) return;
  const nonce = new URLSearchParams(window.location.hash.slice(1)).get("handoff") || "";
  history.replaceState(history.state, "", window.location.pathname + window.location.search);
  if (!/^[\da-f-]{36}$/i.test(nonce)) return;
  try {
    const key = handoffKey + nonce;
    const raw = localStorage.getItem(key);
    localStorage.removeItem(key);
    if (!raw) return;
    const value = JSON.parse(raw) as AssistantHandoff;
    if (value.expires > Date.now() && value.context) return value;
  } catch { /* 忽略不存在或无效的页面交接。 */ }
}
