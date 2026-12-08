import type { NextRequest } from "next/server";
import { encryptBody, decryptBody } from "../auth/encryption";
/** 仅在接口边界保留原服务状态及业务说明，不逐层包装异常。 */
export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export type NativeUser = {
  userId: string | number;
  tenantId: string;
  deptId: string | number;
  userName: string;
  nickName: string;
  email: string;
  phonenumber: string;
  sex: string;
  status: string;
  remark: string;
  createTime: string;
  loginDate: string;
  roles?: { roleKey: string; status: string }[];
};
export type NativeRole = {
  roleId: string | number;
  roleKey: string;
  status: string;
};
/** 原生认证、租户及数据范围仍由固定后端执行；密钥与会话不返回客户端。 */
export function accountRepository(request: NextRequest) {
  const session = request.cookies.get("gbos2-session")?.value;
  async function call<T>(
    endpoint: string,
    method = "GET",
    input?: unknown,
    token = session,
  ): Promise<T> {
    if (!token) throw new BackendError("请重新登录", 401);
    const headers: Record<string, string> = {
      Authorization: "Bearer " + token,
      clientid: process.env.GBOS2_CLIENT_ID || "",
      "Content-Type": "application/json",
    };
    let body = input instanceof FormData ? input : input === undefined ? undefined : JSON.stringify(input);
    if (body instanceof FormData) delete headers["Content-Type"];
    if (typeof body === "string" && body && endpoint === "/system/user/resetPwd") {
      const encrypted = encryptBody(body);
      body = encrypted.body;
      headers["encrypt-key"] = encrypted.key;
    }
    const response = await fetch(
      process.env.GBOS2_API_URL!.replace(/\/$/, "") + endpoint,
      {
        method,
        headers,
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      },
    );
    const raw = await response.text(),
      key = response.headers.get("encrypt-key");
    const value = JSON.parse(key ? decryptBody(raw, key) : raw);
    if (!response.ok || value.code !== 200)
      throw new BackendError(
        value.message || value.msg || "账号请求失败",
        response.status !== 200
          ? response.status
          : value.code === 401 || value.code === 403
            ? value.code
            : 400,
      );
    return value as T;
  }
  return { call };
}
