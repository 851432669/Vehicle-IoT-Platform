import { NextResponse, type NextRequest } from "next/server";
import {
  accessLevel,
  viewerRequest,
  type AccountIdentity,
} from "@/lib/access-policy";
import { accountRepository, BackendError } from "../accounts/repository";
import { canWorkOrder, isWorkOrderEndpoint, workOrderRoute } from "@/lib/work-order-policy";

export function isAccountRequestSubmission(method: string, endpoint: string): boolean {
  return method === "POST" && ["/auth/account-applications", "/auth/account-recoveries"].includes(endpoint);
}
/** 每次验证原生会话及实时账号状态，不缓存跨请求的权限结果。 */
export async function requestIdentity(
  request: NextRequest,
): Promise<AccountIdentity> {
  const result = await accountRepository(request).call<{
    data: AccountIdentity;
  }>("/system/user/getInfo");
  if (result.data.user.status !== "0")
    throw new BackendError("账号已停用，请重新登录", 401);
  return result.data;
}
/** 同源代理统一授权，旧角色的系统权限不能绕过两类业务身份策略。 */
export async function authorizeRequest(
  request: NextRequest,
  endpoint: string,
): Promise<AccountIdentity | NextResponse | null> {
  if (isAccountRequestSubmission(request.method, endpoint)) return null;
  if (
    ["/auth/code", "/auth/login", "/auth/logout", "/auth/tenant/list"].includes(
      endpoint,
    )
  )
    return null;
  // 发送登录验证码发生在取得会话之前，供应商开关在代理入口检查。
  if (
    request.method === "GET" &&
    ["/resource/sms/code", "/resource/email/code"].includes(endpoint)
  )
    return null;
  try {
    const identity = await requestIdentity(request);
    const level = accessLevel(identity);
    if (isWorkOrderEndpoint(endpoint)) {
      const actions = workOrderRoute(request.method, endpoint);
      if (!actions) return new NextResponse(null, { status: 404 });
      if (!canWorkOrder(identity.permissions || [], ...actions))
        return NextResponse.json({ code: 403, message: "当前账号缺少相应工单权限" }, { status: 403 });
      return identity;
    }
    if (endpoint === "/system/user/getInfo" && request.method === "GET")
      return NextResponse.json(
        { code: 200, data: identity },
        { headers: { "Cache-Control": "no-store" } },
      );
    // 账号写入只从固定业务服务进入；暂不开放组织、角色及原生系统管理代理。
    const systemAllowed =
      endpoint === "/system/user/getInfo" ||
      endpoint === "/system/user/profile" ||
      endpoint.startsWith("/system/user/profile/");
    if (
      (endpoint.startsWith("/system/") && !systemAllowed) ||
      (level === "viewer" && !viewerRequest(request.method, endpoint))
    )
      return NextResponse.json(
        {
          code: 403,
          message: "非管理员仅可查看车辆信息；权限管理入口暂未开放",
        },
        { status: 403 },
      );
    return identity;
  } catch (error) {
    if (!(error instanceof BackendError)) throw error;
    const result = NextResponse.json(
      { code: error.status, message: error.message },
      { status: error.status },
    );
    if (error.status === 401) result.cookies.delete("gbos2-session");
    return result;
  }
}
