import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  publicEncrypt,
  constants,
} from "node:crypto";
import JSEncrypt from "jsencrypt";
/** 在服务端复用现有RSA/AES登录协议，私钥不进入浏览器构建。 */
export function encryptBody(body: string): { body: string; key: string } {
  const publicKey = process.env.GBOS2_LOGIN_PUBLIC_KEY;
  if (!publicKey) throw new Error("请配置 GBOS2_LOGIN_PUBLIC_KEY 登录加密公钥");
  const characters =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const password = Array.from(
    randomBytes(32),
    (value) => characters[value & 63],
  ).join("");
  const configured = publicKey.replaceAll("\\n", "\n");
  const pem = configured.includes("-----BEGIN")
    ? configured
    : "-----BEGIN PUBLIC KEY-----\n" +
      configured +
      "\n-----END PUBLIC KEY-----";
  const wrapped = publicEncrypt(
    { key: pem, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(Buffer.from(password).toString("base64")),
  ).toString("base64");
  const cipher = createCipheriv("aes-256-ecb", Buffer.from(password), null);
  return {
    body: Buffer.concat([cipher.update(body, "utf8"), cipher.final()]).toString(
      "base64",
    ),
    key: wrapped,
  };
}

/** 仅解密可信业务后端响应，不接受客户端提交的密文或私钥。 */
export function decryptBody(body: string, key: string): string {
  const privateKey = process.env.GBOS2_RESPONSE_PRIVATE_KEY;
  if (!privateKey)
    throw new Error("请配置 GBOS2_RESPONSE_PRIVATE_KEY 响应解密私钥");
  const rsa = new JSEncrypt();
  rsa.setPrivateKey(privateKey.replaceAll("\\n", "\n"));
  const password = rsa.decrypt(key);
  if (!password) throw new Error("业务响应解密失败");
  const decipher = createDecipheriv(
    "aes-256-ecb",
    Buffer.from(password, "base64"),
    null,
  );
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
