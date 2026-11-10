import type { NextRequest } from "next/server";
/** 头像访问前向固定业务后端验证当前身份，租户与用户编号均来自可信返回值。 */
export async function profileIdentity(request: NextRequest) {
  const token = request.cookies.get("gbos2-session")?.value,
    upstream = process.env.GBOS2_API_URL;
  if (!token) return null;
  if (!upstream) throw Error("业务后端未配置");
  const response = await fetch(
    upstream.replace(/\/$/, "") + "/system/user/getInfo",
    {
      headers: {
        Authorization: "Bearer " + token,
        clientid: process.env.GBOS2_CLIENT_ID || "",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    },
  );
  const result = await response.json();
  if (response.status === 401 || result.code === 401) return null;
  if (!response.ok || result.code !== 200)
    throw Error("暂时无法验证头像访问身份");
  const user = result.data?.user;
  if (user?.userId == null || user.tenantId == null)
    throw Error("身份缺少租户或用户编号");
  return { tenantId: String(user.tenantId), userId: String(user.userId) };
}
