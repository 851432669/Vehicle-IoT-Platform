import { generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rename, stat, chmod } from "node:fs/promises";
import path from "node:path";

// 独立生成部署密钥；已存在的密钥目录不允许覆盖。
const root = path.resolve(process.argv[2] || ".");
const destination = path.join(root, "secrets");
try {
  await stat(destination);
  throw new Error("secrets 已存在，请保留原有密钥；新部署请使用空目录。");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const staging = await mkdtemp(path.join(root, ".secrets-"));
/** 生成 Java 与 Node 都能读取的 DER/Base64 密钥对。 */
function pair() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "der" }
  });
}
const request = pair(), response = pair();
const values = {
  mysql_root_password: randomBytes(32).toString("hex"),
  GBOS2_DB_PASSWORD: randomBytes(32).toString("hex"),
  GBOS2_REDIS_PASSWORD: randomBytes(32).toString("hex"),
  GBOS2_CAPTCHA_SIGNING_KEY: randomBytes(32).toString("hex"),
  GBOS2_MAIN_APPLICATION_CREDENTIAL_60: randomBytes(64).toString("hex"),
  GBOS2_MAIN_APPLICATION_CREDENTIAL_61: randomBytes(16).toString("hex"),
  GBOS2_MAIN_APPLICATION_CREDENTIAL_62: request.publicKey.toString("base64"),
  GBOS2_MAIN_APPLICATION_CREDENTIAL_63: response.publicKey.toString("base64"),
  GBOS2_MAIN_APPLICATION_CREDENTIAL_64: request.privateKey.toString("base64"),
  GBOS2_LOGIN_PUBLIC_KEY: request.publicKey.toString("base64"),
  GBOS2_LOGIN_PRIVATE_KEY: response.privateKey.toString("base64"),
  GBOS2_MONITOR_USERNAME: "gbos-monitor",
  GBOS2_MONITOR_PASSWORD: randomBytes(32).toString("hex")
};
for (const [name, value] of Object.entries(values)) {
  const file = path.join(staging, name);
  await writeFile(file, value + "\n", { mode: 0o400, flag: "wx" });
  // Compose 文件型 secret 是绑定挂载；目录保持0700，单文件需允许容器非root进程读取。
  await chmod(file, 0o444);
}
await rename(staging, destination);
console.log("部署密钥已生成。请保管 secrets 目录并与数据库备份分开保存。");
