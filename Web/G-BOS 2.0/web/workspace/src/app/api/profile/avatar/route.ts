import { authorizeRequest } from "@/server/auth/access";
import { avatarForm } from "@/server/profile/upload";
import { NextRequest, NextResponse } from "next/server";
import { profileIdentity } from "@/server/profile/identity";
import {
  userAvatar,
  updateUserAvatar,
  AvatarValidationError,
} from "@/server/profile/avatar-service";
export const runtime = "nodejs";
/** 当前用户专属头像读取；默认头像不携带任何业务数据。 */
export async function GET(request: NextRequest) {
  try {
    const identity = await profileIdentity(request);
    if (!identity)
      return NextResponse.json({ message: "请先登录" }, { status: 401 });
    const avatar = await userAvatar(identity);
    if (!avatar)
      return new NextResponse(null, {
        status: 307,
        headers: {
          Location: "/sites/gbos/avatar.png",
          "Cache-Control": "private, no-store",
        },
      });
    return new NextResponse(new Uint8Array(avatar.bytes), {
      headers: {
        "Content-Type": avatar.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { message: "头像读取暂时不可用" },
      { status: 503 },
    );
  }
}
/** 保存经过当前用户授权的头像，大小和类型校验仅在上传边界执行。 */
export async function POST(request: NextRequest) {
  try {
    const authorized = await authorizeRequest(request, "/profile/avatar");
    if (authorized instanceof NextResponse) return authorized;
    if (
      request.headers.get("origin") !==
      request.nextUrl.protocol + "//" + request.headers.get("host")
    )
      return NextResponse.json({ message: "请求来源不匹配" }, { status: 403 });
    if (
      !authorized ||
      authorized.user.tenantId == null ||
      authorized.user.userId == null
    )
      return NextResponse.json({ message: "请先登录" }, { status: 401 });
    if (Number(request.headers.get("content-length") || 0) > 800000)
      return NextResponse.json({ message: "头像文件过大" }, { status: 413 });
    const form = await avatarForm(request),
      file = form.get("avatar");
    if (!(file instanceof File))
      return NextResponse.json({ message: "请选择头像图片" }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    await updateUserAvatar(
      {
        tenantId: String(authorized.user.tenantId),
        userId: String(authorized.user.userId),
      },
      bytes,
    );
    return NextResponse.json(
      { code: 200, data: { url: "/api/profile/avatar?v=" + Date.now() } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AvatarValidationError)
      return NextResponse.json({ message: error.message }, { status: 400 });
    if (error instanceof RangeError)
      return NextResponse.json({ message: "头像文件过大" }, { status: 413 });
    return NextResponse.json(
      { message: "头像保存失败，请稍后重试" },
      { status: 503 },
    );
  }
}
