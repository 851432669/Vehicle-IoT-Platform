"use client";

/** 指向入口时只预取对应代码块，不拉取业务数据或批量预取所有页面。 */
export function preloadPage(path: string) {
  let request: Promise<unknown> | undefined;
  if (path === "/overview") request = import("./Overview");
  else if (path === "/base/Irregular") request = import("./BackendAlarm");
  else if (path === "/history/playline" || path === "/history/video") request = import("./PlaybackPage");
  else if (path.startsWith("/history/")) request = import("./MediaPages");
  else if (path.startsWith("/statement/")) request = import("./StatementPages");
  else if (path.startsWith("/base/")) request = import("./OperationPages");
  else if (path.startsWith("/manageCenter/")) request = import("./ManagePages");
  else if (path.startsWith("/screen/dbcDataQuery/")) request = import("./DbcPages");
  else if (path === "/permission/user") request = import("./AccountPage");
  else if (path.startsWith("/info/")) request = import("./PermissionPages");
  // 预取失败由正式打开页面时重试，不打断当前操作。
  void request?.catch(() => undefined);
}
