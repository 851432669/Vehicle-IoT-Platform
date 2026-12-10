/** 当前业务身份只有管理员和只读用户；旧数据范围角色不代表管理员。 */
export type AccessLevel = "admin" | "viewer";
export type AccountIdentity = {
  user: {
    userId: string | number;
    tenantId: string;
    deptId: string | number;
    userName: string;
    nickName?: string;
    deptName?: string;
    status: string;
    roles?: { roleKey: string; status: string }[];
  };
  permissions?: string[];
  roles?: string[];
};
/** 使用实时用户角色而非浏览器参数或登录时缓存，降权立即生效。 */
export function accessLevel(identity: AccountIdentity): AccessLevel {
  return identity.user.roles?.some(
    (role) =>
      role.status === "0" &&
      ["superadmin", "gbos_admin"].includes(role.roleKey),
  )
    ? "admin"
    : "viewer";
}
/** 只读身份仅保留车辆、历史、报表和大屏。 */
export function canOpenPage(level: AccessLevel, path: string): boolean {
  if (path === "/permission/role") return false;
  if (level === "admin") return true;
  if (path === "/statement/original-history/sync") return false;
  return (
    [
      "/index",
      "/overview",
      "/screen/index",
      "/base/Irregular",
      "/manageCenter/vehicles",
      "/permission/flash-records",
      "/info/profile",
    ].includes(path) ||
    path.startsWith("/history/") ||
    path.startsWith("/statement/") ||
    path.startsWith("/screen/dbcDataQuery/") ||
    /^\/base\/(energyManage|chargeManage|fault)\//.test(path)
  );
}
/** 普通账号仅能调用列出的接口；烧录摘要由后端绑定当前账号及组织。 */
export function viewerRequest(method: string, endpoint: string): boolean {
  if (method === "GET")
    return (
      [
        "/system/user/getInfo",
        "/system/user/profile",
        "/gbos2/monitor/habit",
        "/gbos2/vehicle-organizations",
        "/gbos2/media/archive",
        "/gbos2/flash-records",
        "/gbos2/flash-records/accounts",
        "/gbos2/flash-records/session",
        "/gbos2/firmwares",
        "/gbos2/support-tickets",
        "/gbos2/support-tickets/unread-count",
        "/gbos2/messages/contacts",
        "/gbos2/messages/unread",
        "/gbos2/messages/events",
      ].includes(endpoint) ||
      /^\/gbos2\/firmwares\/[a-f0-9-]{36}\/file$/.test(endpoint) ||
      /^\/gbos2\/messages\/(threads|shared-reports)\/[1-9]\d*$/.test(endpoint) ||
      /^\/gbos2\/(assets\/vehicles|media\/[^/]+|events|alarms)\/[^/]+$/.test(
        endpoint,
      )
    );
  return (
    method === "POST" &&
    ([
      "/gbos2/monitor/query",
      "/gbos2/monitor/vehicles/resolve",
      "/gbos2/assets/vehicles/query",
      "/gbos2/events/query",
      "/gbos2/flash-records",
      "/gbos2/support-tickets",
      "/gbos2/telemetry/playback",
      "/gbos2/telemetry/can-frames/query",
      "/gbos2/telemetry/can-archive/query",
      "/gbos2/reports/screen",
      "/gbos2/original-history/running/query",
      "/gbos2/original-history/offline/query",
      "/gbos2/original-history/alarm-events/query",
    ].includes(endpoint) ||
      /^\/gbos2\/support-tickets\/[a-f0-9-]{36}\/read$/i.test(endpoint) ||
      /^\/gbos2\/messages\/threads\/[1-9]\d*\/(text|read|shares)$/.test(endpoint) ||
      /^\/gbos2\/reports\/[^/]+\/query$/.test(endpoint) ||
      /^\/gbos2\/telemetry\/signals\/[^/]+\/query$/.test(endpoint) ||
      /^\/gbos2\/media\/(VIDEO|PHOTO)\/query$/.test(endpoint) ||
      endpoint === "/gbos2/commands/query")
  );
}
