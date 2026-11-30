import { NextRequest, NextResponse } from "next/server";
import { requestIdentity } from "@/server/auth/access";
import { createAiSession, listAiSessions } from "@/server/ai/session-store";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

/** 列出当前登录用户的历史 AI 会话列表（支持 ?q= 搜索，按置顶与最近更新时间排序）。 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  try {
    const identity = await requestIdentity(request);
    const q = request.nextUrl.searchParams.get("q") || undefined;
    const sessions = listAiSessions(identity, q);
    return NextResponse.json({ code: 200, data: { sessions } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效，请重新登录" }, { status: 401 });
  }
}

/** 创建一条新的空白 AI 会话记录。 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  try {
    const identity = await requestIdentity(request);
    let title = "新对话";
    try {
      const body = (await request.json()) as { title?: string };
      if (body?.title) title = body.title;
    } catch {
      // 允许空 body 创建
    }
    const session = createAiSession(identity, title);
    return NextResponse.json({ code: 200, data: { session } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ code: 401, message: "创建会话失败" }, { status: 401 });
  }
}
