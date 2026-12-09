import { NextRequest, NextResponse } from "next/server";
import { encryptBody, decryptBody } from "@/server/auth/encryption";
import { authorizeRequest, isAccountRequestSubmission } from "@/server/auth/access";
import { SimulationQueryError } from "@/server/simulation/service";
import { localSimulation } from "@/server/simulation/controller";
import { CAPTCHA_SECONDS, CAPTCHA_COOKIE, issueChallenge, validChallenge } from "@/server/auth/captcha-window";
import {
  cancelProfileJob, isOriginalProfileTemplate, profileEndpoint, profileJobOwner, readProfileJob, startProfileJob,
} from "@/server/reports/profile-jobs";

export const runtime = "nodejs";
const cookieName = "gbos2-session";

/** 同源业务代理保留后端状态码、Range和文件响应；目标只能来自服务器配置。 */
async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const upstream = process.env.GBOS2_API_URL;
  if (path.join("/") === "config") return NextResponse.json({ code: 200, data: { enabled: Boolean(upstream), simulation: process.env.GBOS2_SIMULATION_ENABLED === "true" ? {fromDate:"2026-10-01",toDate:"2026-11-05",records:3600000}:null, loginMethods: {sms:process.env.GBOS2_SMS_LOGIN_ENABLED==="true",email:process.env.GBOS2_EMAIL_LOGIN_ENABLED==="true"} } });
  if (!upstream) return NextResponse.json({ code: "BACKEND_NOT_CONFIGURED", message: "尚未配置 GBOS2_API_URL" }, { status: 503 });
  if (!( ["auth", "system", "gbos2"].includes(path[0]) || ["resource/sms/code","resource/email/code"].includes(path.join("/")) ) || path.some(part => part === ".." || part.includes("/") || part.includes("\\"))) return new NextResponse(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const expectedOrigin=request.nextUrl.protocol+"//"+request.headers.get("host");
    if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });
  }
  if(path[0]==="resource"){const key=path[1]==="sms"?"GBOS2_SMS_LOGIN_ENABLED":"GBOS2_EMAIL_LOGIN_ENABLED";if(process.env[key]!=="true")return NextResponse.json({code:"LOGIN_METHOD_DISABLED",message:"该验证码服务尚未开通，请使用账号密码登录"},{status:503});}
  let endpoint = "/" + path.map(encodeURIComponent).join("/");
  if (path[0] === "gbos2" && path[1] === "messages" && path.at(-1) === "agent-shares")
    return new NextResponse(null, { status: 404 });
  if (request.method === "GET" && endpoint === "/system/user") endpoint += "/";
  const headers = new Headers({ "Content-Language": request.cookies.get("gbos2-language")?.value === "en" ? "en_US" : "zh_CN", clientid: process.env.GBOS2_CLIENT_ID || "" });
  for (const name of ["content-type", "range", "if-range"]) { const value = request.headers.get(name); if (value) headers.set(name, value); }
  const session = request.cookies.get(cookieName)?.value;
  if (session) headers.set("Authorization", "Bearer " + session);
  let body: BodyInit | undefined;
  // 请求体上限覆盖5MB文件及JSON表单，避免并发上传无界占用内存。
  const accountRequest = isAccountRequestSubmission(request.method, endpoint);
  const profileJob = endpoint === profileEndpoint && (request.method === "POST" || request.method === "DELETE")
    ? request.nextUrl.searchParams.get("profileJob") : null;
  const maximumBody=accountRequest ? 4096 : profileJob !== null ? 64*1024 : 16*1024*1024;
  if (accountRequest && !headers.get("content-type")?.includes("application/json"))
    return NextResponse.json({code:415,message:"请使用 JSON 提交申请"},{status:415});
  const tooLarge = () => NextResponse.json({code:"BODY_TOO_LARGE",message:profileJob !== null ? "报告查询条件最多 64 KB。" : "单次请求最多16MB"},{status:413});
  if(Number(request.headers.get("content-length")||0)>maximumBody)return tooLarge();
  try {
    const identity = await authorizeRequest(request, endpoint);
    if (identity instanceof NextResponse) return identity;
    const profileOwner = profileJob !== null && identity && session
      ? profileJobOwner(identity.user.tenantId, String(identity.user.deptId), String(identity.user.userId), session) : null;
    if (profileJob !== null) {
      const allowed = identity?.permissions?.some(permission =>
        permission === "*:*:*" || permission === "*" || permission === "gbos2:report:read");
      if (!profileOwner || !allowed)
        return NextResponse.json({ code: 403, msg: "当前账号没有图文报告读取权限。" }, { status: 403 });
      if (profileJob !== "start") {
        const result = request.method === "DELETE"
          ? cancelProfileJob(profileOwner, profileJob)
          : readProfileJob(profileOwner, profileJob);
        return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
      }
      if (request.method === "DELETE") {
        return NextResponse.json({ code: 400, msg: "缺少待取消的报告任务编号。" }, { status: 400 });
      }
      if (!headers.get("content-type")?.includes("application/json"))
        return NextResponse.json({ code: 415, msg: "报告查询需要 JSON 格式。" }, { status: 415 });
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      const chunks:Uint8Array[]=[];let size=0;
      if(request.body){const reader=request.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maximumBody){await reader.cancel();return tooLarge();}chunks.push(value);}}
      const bytes=Buffer.concat(chunks);
      if (headers.get("content-type")?.includes("application/json")) {
        let text = bytes.toString("utf8");
        let payload;
        try{payload=JSON.parse(text);}catch{return NextResponse.json({code:"JSON_INVALID",message:"请求JSON格式错误"},{status:400});}
        const simulated = identity && await localSimulation(request, endpoint, payload, identity);
        if (simulated) return simulated;
        if (profileJob === "start" && profileOwner) {
          if (!isOriginalProfileTemplate(payload?.filters?.reportTemplate))
            return NextResponse.json({ code: 400, msg: "此图文报告类型无需后台生成。" }, { status: 400 });
          const result = startProfileJob(profileOwner, text, async signal => {
            const response = await fetch(upstream.replace(/\/$/, "") + endpoint, {
              method: "POST", headers, body: text, signal, cache: "no-store", redirect: "error",
            });
            return { status: response.status, body: await response.json() };
          });
          return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
        }
        if (accountRequest && !validChallenge(request.cookies.get(CAPTCHA_COOKIE)?.value, String(payload?.uuid || "")))
          return NextResponse.json({code:400,message:"验证码已过期，请刷新验证码（有效期60秒）"},{status:400});
        if (endpoint === "/auth/login") {
          const credentials = payload;
          if (!credentials) return NextResponse.json({message:"缺少登录信息"},{status:400});
          if (!validChallenge(request.cookies.get(CAPTCHA_COOKIE)?.value, String(credentials.uuid || ""))) return NextResponse.json({code:400,message:"验证码已过期，请刷新验证码（有效期60秒）"},{status:400});
          const grantType=String(credentials.grantType||"password");
          if(!["password","sms","email"].includes(grantType))return NextResponse.json({message:"不支持的登录方式"},{status:400});
          if(grantType!=="password"&&process.env[grantType==="sms"?"GBOS2_SMS_LOGIN_ENABLED":"GBOS2_EMAIL_LOGIN_ENABLED"]!=="true")return NextResponse.json({message:"该登录方式暂未开通"},{status:503});
          text = JSON.stringify({ ...credentials, clientId: process.env.GBOS2_CLIENT_ID, grantType });
        }
        if (accountRequest || endpoint === "/auth/login" || endpoint.endsWith("/updatePwd") || endpoint.endsWith("/resetPwd")) {
          const encrypted = encryptBody(text); body = encrypted.body; headers.set("encrypt-key", encrypted.key);
        } else body = text;
      } else body = bytes;
    }
    const messageEvents = endpoint === "/gbos2/messages/events";
    if (messageEvents) headers.set("Accept", "text/event-stream");
    const timeout =
      endpoint.startsWith("/gbos2/messages/shared-reports/") ||
      endpoint.startsWith("/gbos2/vehicle-organizations/vehicles/") ||
      endpoint === "/gbos2/telemetry/ingest" ||
      endpoint === "/gbos2/telemetry/can-frames" ||
      endpoint.startsWith("/gbos2/reports/")
        ? 60_000
        : 30_000;
    const response = await fetch(upstream.replace(/\/$/, "") + endpoint + request.nextUrl.search, { method: request.method, headers, body, cache: "no-store", redirect: "manual", signal: messageEvents ? AbortSignal.any([request.signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout) });
    const resultHeaders = new Headers();
    for (const name of ["content-type", "content-disposition", "content-range", "accept-ranges", "x-content-type-options"]) { const value = response.headers.get(name); if (value) resultHeaders.set(name, value); }
    resultHeaders.set("Cache-Control", "no-store");
    if (messageEvents) resultHeaders.set("X-Accel-Buffering", "no");
    let result: NextResponse;
    const encryptedKey = response.headers.get("encrypt-key");
    if (encryptedKey || response.headers.get("content-type")?.includes("json") || endpoint === "/auth/login") {
      const text = await response.text();
      const value = JSON.parse(encryptedKey ? decryptBody(text, encryptedKey) : text);
      if (endpoint === "/auth/login" && value.code === 200 && value.data?.access_token) {
        const token = String(value.data.access_token);
        delete value.data.access_token;
        result = NextResponse.json(value, { status: response.status });
        result.cookies.set(cookieName, token, { httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: Number(value.data.expire_in) > 0 ? Number(value.data.expire_in) : 7200 });
      } else result = NextResponse.json(value, { status: response.status });
      if (endpoint === "/auth/code" && value.code === 200) {
        value.data.expiresIn = CAPTCHA_SECONDS;
        result = NextResponse.json(value, { status: response.status });
        result.cookies.set(CAPTCHA_COOKIE, issueChallenge(String(value.data.uuid || "")), { httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: CAPTCHA_SECONDS });
      }
      if (accountRequest || endpoint === "/auth/login") result.cookies.delete(CAPTCHA_COOKIE);
      if (response.status === 401 || value.code === 401 || endpoint === "/auth/logout") result.cookies.delete(cookieName);
    } else result = new NextResponse(response.body, { status: response.status, headers: resultHeaders });
    result.headers.set("Cache-Control", "no-store");
    return result;
  } catch (error) {
    if(error instanceof SimulationQueryError)return NextResponse.json({code:400,message:error.message},{status:400});
    return NextResponse.json({ code: "BACKEND_UNAVAILABLE", message: error instanceof Error ? error.message : "业务服务暂时不可用" }, { status: 503 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE, proxy as PATCH, proxy as HEAD };
