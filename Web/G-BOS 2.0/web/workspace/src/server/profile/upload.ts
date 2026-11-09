import type { NextRequest } from "next/server";
/** 有界读取多段表单，避免图片上传在解析之前无限占用内存。 */
export async function avatarForm(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) return new FormData();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 800000) {
      await reader.cancel();
      throw new RangeError("头像文件过大");
    }
    chunks.push(value);
  }
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: { "Content-Type": request.headers.get("content-type") || "" },
  }).formData();
}
