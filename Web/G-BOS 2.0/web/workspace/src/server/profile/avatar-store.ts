import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
/** 本机头像仓库可替换为对象存储；文件名由可信租户与用户共同派生，禁止路径参数越权。 */
function filename(identity: { tenantId: string; userId: string }) {
  const key = createHash("sha256")
    .update(identity.tenantId + "\0" + identity.userId)
    .digest("hex");
  return path.join(
    process.env.GBOS2_AVATAR_DIR || path.resolve(".local/avatars"),
    key + ".avatar",
  );
}
/** 只接受无主动脚本能力的PNG/JPEG/WebP，响应时禁用类型猜测。 */
export function avatarMime(bytes: Buffer) {
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}
/** 不存在头像时返回空值；实际存储异常交给HTTP边界报告。 */
export async function readAvatar(identity: {
  tenantId: string;
  userId: string;
}) {
  try {
    return await readFile(filename(identity));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
/** 同目录原子替换文件，上传失败时保留上次头像。 */
export async function saveAvatar(
  identity: { tenantId: string; userId: string },
  bytes: Buffer,
) {
  const target = filename(identity);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = target + "." + randomUUID() + ".tmp";
  await writeFile(temp, bytes, { mode: 0o600 });
  await rename(temp, target);
}
