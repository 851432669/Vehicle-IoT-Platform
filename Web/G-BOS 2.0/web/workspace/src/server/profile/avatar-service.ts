import { avatarMime, readAvatar, saveAvatar } from "./avatar-store";
type Identity = { tenantId: string; userId: string };
/** 仅用于图片业务校验，错误在HTTP边界统一转为可读响应。 */
export class AvatarValidationError extends Error {}
/** 将头像持久化结果映射为浏览器所需的二进制与内容类型。 */
export async function userAvatar(identity: Identity) {
  const bytes = await readAvatar(identity);
  return bytes
    ? { bytes, contentType: avatarMime(bytes) || "application/octet-stream" }
    : null;
}
/** 统一头像业务约束后交给仓库原子保存，HTTP层不直接访问存储。 */
export async function updateUserAvatar(identity: Identity, bytes: Buffer) {
  if (bytes.length > 524288)
    throw new AvatarValidationError("请选择小于512KB的头像");
  if (!avatarMime(bytes))
    throw new AvatarValidationError("请选择PNG、JPEG或WebP图片");
  await saveAvatar(identity, bytes);
}
