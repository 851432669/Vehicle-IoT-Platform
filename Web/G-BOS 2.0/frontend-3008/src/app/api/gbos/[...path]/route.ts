import { NextRequest, NextResponse } from "next/server";
import { createCipheriv, createDecipheriv, randomBytes, publicEncrypt, constants } from "node:crypto";
import JSEncrypt from "jsencrypt";

export const runtime = "nodejs";
const cookieName = "gbos2-session";

/** 在服务端复用现有RSA/AES登录协议，私钥不进入浏览器构建。 */
function encryptBody(body: string): { body: string; key: string } {
  const publicKey = process.env.GBOS2_LOGIN_PUBLIC_KEY;
  if (!publicKey) throw new Error("请配置 GBOS2_LOGIN_PUBLIC_KEY 登录加密公钥");
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const password = Array.from(randomBytes(32), value => characters[value & 63]).join("");
  const configured=publicKey.replaceAll("\\n","\n");
  const pem=configured.includes("-----BEGIN")?configured:"-----BEGIN PUBLIC KEY-----\n"+configured+"\n-----END PUBLIC KEY-----";
  const wrapped=publicEncrypt({key:pem,padding:constants.RSA_PKCS1_PADDING},Buffer.from(Buffer.from(password).toString("base64"))).toString("base64");
  const cipher = createCipheriv("aes-256-ecb", Buffer.from(password), null);
  return { body: Buffer.concat([cipher.update(body, "utf8"), cipher.final()]).toString("base64"), key: wrapped };
}

/** 仅解密可信业务后端响应，不接受客户端提交的密文或私钥。 */
function decryptBody(body: string, key: string): string {
  const privateKey = process.env.GBOS2_RESPONSE_PRIVATE_KEY;
  if (!privateKey) throw new Error("请配置 GBOS2_RESPONSE_PRIVATE_KEY 响应解密私钥");
  const rsa = new JSEncrypt();
  rsa.setPrivateKey(privateKey.replaceAll("\\n", "\n"));
  const password = rsa.decrypt(key);
  if (!password) throw new Error("业务响应解密失败");
  const decipher = createDecipheriv("aes-256-ecb", Buffer.from(password, "base64"), null);
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
}

/** 同源业务代理保留后端状态码、Range和文件响应；目标只能来自服务器配置。 */
async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const upstream = process.env.GBOS2_API_URL;
  if (path.join("/") === "config") return NextResponse.json({ code: 200, data: { enabled: Boolean(upstream) } });
  if (!upstream) return NextResponse.json({ code: "BACKEND_NOT_CONFIGURED", message: "尚未配置 GBOS2_API_URL" }, { status: 503 });
  if (!["auth", "system", "gbos2"].includes(path[0]) || path.some(part => part === ".." || part.includes("/") || part.includes("\\"))) return new NextResponse(null, { status: 404 });
  if (!["GET", "HEAD"].includes(request.method)) {
    const origin = request.headers.get("origin");
    const expectedOrigin=request.nextUrl.protocol+"//"+request.headers.get("host");
    if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });
  }
  let endpoint = "/" + path.map(encodeURIComponent).join("/");
  if (request.method === "GET" && endpoint === "/system/user") endpoint += "/";
  const headers = new Headers({ "Content-Language": "zh_CN", clientid: process.env.GBOS2_CLIENT_ID || "" });
  for (const name of ["content-type", "range", "if-range"]) { const value = request.headers.get(name); if (value) headers.set(name, value); }
  const session = request.cookies.get(cookieName)?.value;
  if (session) headers.set("Authorization", "Bearer " + session);
  let body: BodyInit | undefined;
  // 请求体上限覆盖5MB文件及JSON表单，避免并发上传无界占用内存。
  const maximumBody=16*1024*1024;
  if(Number(request.headers.get("content-length")||0)>maximumBody)return NextResponse.json({code:"BODY_TOO_LARGE",message:"单次请求最多16MB"},{status:413});
  try {
    if (!["GET", "HEAD"].includes(request.method)) {
      const chunks:Uint8Array[]=[];let size=0;
      if(request.body){const reader=request.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maximumBody){await reader.cancel();return NextResponse.json({code:"BODY_TOO_LARGE",message:"单次请求最多16MB"},{status:413});}chunks.push(value);}}
      const bytes=Buffer.concat(chunks);
      if (headers.get("content-type")?.includes("application/json")) {
        let text = bytes.toString("utf8");
        try{JSON.parse(text);}catch{return NextResponse.json({code:"JSON_INVALID",message:"请求JSON格式错误"},{status:400});}
        if (endpoint === "/auth/login") {
          const credentials = JSON.parse(text);
          text = JSON.stringify({ ...credentials, clientId: process.env.GBOS2_CLIENT_ID, grantType: "password" });
        }
        if (endpoint === "/auth/login" || endpoint.endsWith("/updatePwd") || endpoint.endsWith("/resetPwd")) {
          const encrypted = encryptBody(text); body = encrypted.body; headers.set("encrypt-key", encrypted.key);
        } else body = text;
      } else body = bytes;
    }
    const response = await fetch(upstream.replace(/\/$/, "") + endpoint + request.nextUrl.search, { method: request.method, headers, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(30000) });
    const resultHeaders = new Headers();
    for (const name of ["content-type", "content-disposition", "content-range", "accept-ranges", "x-content-type-options"]) { const value = response.headers.get(name); if (value) resultHeaders.set(name, value); }
    resultHeaders.set("Cache-Control", "no-store");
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
      if (response.status === 401 || value.code === 401 || endpoint === "/auth/logout") result.cookies.delete(cookieName);
    } else result = new NextResponse(response.body, { status: response.status, headers: resultHeaders });
    result.headers.set("Cache-Control", "no-store");
    return result;
  } catch (error) {
    return NextResponse.json({ code: "BACKEND_UNAVAILABLE", message: error instanceof Error ? error.message : "业务服务暂时不可用" }, { status: 503 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE, proxy as PATCH, proxy as HEAD };
