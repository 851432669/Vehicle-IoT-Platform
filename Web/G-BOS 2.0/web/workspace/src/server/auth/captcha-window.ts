import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CAPTCHA_SECONDS = 60;
export const CAPTCHA_COOKIE = "gbos2-challenge";
const secret =
  process.env.GBOS2_CAPTCHA_SIGNING_KEY || randomBytes(32).toString("hex");

/** 签发服务器可验证的60秒挑战窗口；有效期不依赖浏览器倒计时。 */
export function issueChallenge(uuid: string) {
  const payload = Buffer.from(
    JSON.stringify({ uuid, expiresAt: Date.now() + CAPTCHA_SECONDS * 1000 }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return payload + "." + signature;
}

/** 绑定当前验证码UUID并验证服务端期限，篡改过期时间不能延长登录窗口。 */
export function validChallenge(token: string | undefined, uuid: string) {
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return false;
  const challenge = JSON.parse(
    Buffer.from(payload, "base64url").toString("utf8"),
  );
  return challenge.uuid === uuid && challenge.expiresAt > Date.now();
}
