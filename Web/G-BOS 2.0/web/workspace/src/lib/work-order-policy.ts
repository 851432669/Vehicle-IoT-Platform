const ROOT = "/gbos2/repair-orders";
const PREFIX = "gbos2:workorder:";
export const workOrderPermissions = {
  read: PREFIX + "read", dispatch: PREFIX + "dispatch", repair: PREFIX + "repair",
  review: PREFIX + "review", scope: PREFIX + "scope",
};

type Permission = keyof typeof workOrderPermissions;
export function canWorkOrder(permissions: readonly string[], ...actions: Permission[]) {
  return permissions.includes("*:*:*") || permissions.includes("*") ||
    actions.every(action => permissions.includes(workOrderPermissions[action]));
}

export function isWorkOrderEndpoint(endpoint: string) {
  return endpoint === ROOT || endpoint.startsWith(ROOT + "/");
}

export function workOrderRoute(method: string, endpoint: string): Permission[] | null {
  if (endpoint === ROOT && method === "GET") return ["read"];
  if (endpoint === ROOT && method === "POST") return ["read", "dispatch"];
  if (endpoint === ROOT + "/scope" && ["GET", "POST"].includes(method)) return ["read", "scope"];
  if (method === "GET" &&
      (endpoint === ROOT + "/candidates" || /^\/gbos2\/repair-orders\/evidence\/[a-z0-9_-]{1,64}$/i.test(endpoint)))
    return ["read", "dispatch"];
  const item = endpoint.match(/^\/gbos2\/repair-orders\/[a-f0-9-]{36}(?:\/(evidence|repair|review))?$/i);
  if (!item) return null;
  if (method === "GET" && (!item[1] || item[1] === "evidence")) return ["read"];
  if (method === "POST" && item[1] === "repair") return ["read", "repair"];
  if (["GET", "POST"].includes(method) && item[1] === "review") return ["read", "review"];
  return null;
}
