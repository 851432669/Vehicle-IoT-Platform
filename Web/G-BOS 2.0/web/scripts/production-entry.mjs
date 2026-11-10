import { readdir, readFile } from "node:fs/promises";
/** Docker secret 只在进程启动时读取，登录密钥不进入镜像或浏览器。 */
for (const name of await readdir("/run/secrets")) {
  if (name.startsWith("GBOS2_"))
    process.env[name] = (await readFile("/run/secrets/" + name, "utf8")).trim();
}
await import("./server.js");
