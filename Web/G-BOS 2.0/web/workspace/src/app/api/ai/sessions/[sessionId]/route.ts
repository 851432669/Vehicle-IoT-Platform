import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { requestIdentity } from "@/server/auth/access";
import { compactSessionTurns } from "@/server/ai/agent";
import {
  compactAiSessionSummary,
  deleteAiSession,
  getAiSessionDetail,
  updateAiSessionMeta,
  updateMessageFeedback,
} from "@/server/ai/session-store";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

async function authenticate(request: NextRequest, checkOrigin: boolean) {
  if (checkOrigin) {
    const origin = request.headers.get("origin");
    const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
    if (origin && origin !== expectedOrigin) {
      return { error: new NextResponse(null, { status: 403 }) };
    }
  }
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return { error: NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 }) };
  }
  try {
    const identity = await requestIdentity(request);
    return { identity };
  } catch {
    return { error: NextResponse.json({ code: 401, message: "登录已失效，请重新登录" }, { status: 401 }) };
  }
}

/** 读取单条历史会话详情与完整消息/工具轨迹记录。 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const auth = await authenticate(request, false);
  if ("error" in auth) return auth.error;
  const { sessionId } = await context.params;
  try {
    const detail = getAiSessionDetail(auth.identity, sessionId);
    if (!detail) return NextResponse.json({ code: 404, message: "会话不存在" }, { status: 404 });
    return NextResponse.json({ code: 200, data: detail }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { code: 400, message: err instanceof Error ? err.message : "无效请求" },
      { status: 400 },
    );
  }
}

/** 更新历史会话标题、置顶状态、重置工作记忆或触发 /compact 压缩摘要。 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const auth = await authenticate(request, true);
  if ("error" in auth) return auth.error;
  const { sessionId } = await context.params;
  try {
    const body = (await request.json()) as {
      action?: "compact" | "feedback";
      messageId?: string;
      feedback?: "up" | "down";
      title?: string;
      pinned?: boolean;
      clearContext?: boolean;
    };
    if (body.action === "feedback" && body.messageId && (body.feedback === "up" || body.feedback === "down")) {
      const ok = updateMessageFeedback(auth.identity, sessionId, body.messageId, body.feedback);
      if (!ok) return NextResponse.json({ code: 404, message: "消息不存在" }, { status: 404 });
      return NextResponse.json({ code: 200, data: { saved: true } });
    }
    if (body.action === "compact") {
      const detail = getAiSessionDetail(auth.identity, sessionId);
      if (!detail) return NextResponse.json({ code: 404, message: "会话不存在" }, { status: 404 });
      const summary = await compactSessionTurns(
        {
          tenantId: String(auth.identity.user.tenantId),
          userId: String(auth.identity.user.userId),
          isAdmin: accessLevel(auth.identity) === "admin",
        },
        detail.messages.map(m => ({ role: m.role, content: m.content })),
        detail.session.workingContext?.rollingSummary,
      );
      const updated = compactAiSessionSummary(auth.identity, sessionId, summary);
      return NextResponse.json({ code: 200, data: { session: updated, summary } });
    }
    const updated = updateAiSessionMeta(auth.identity, sessionId, body);
    if (!updated) return NextResponse.json({ code: 404, message: "会话不存在" }, { status: 404 });
    return NextResponse.json({ code: 200, data: { session: updated } });
  } catch (err) {
    return NextResponse.json(
      { code: 400, message: err instanceof Error ? err.message : "更新会话失败" },
      { status: 400 },
    );
  }
}

/** 永久删除一条历史会话及其 JSONL 轨迹。 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
) {
  const auth = await authenticate(request, true);
  if ("error" in auth) return auth.error;
  const { sessionId } = await context.params;
  try {
    const removed = deleteAiSession(auth.identity, sessionId);
    if (!removed) return NextResponse.json({ code: 404, message: "会话不存在" }, { status: 404 });
    return NextResponse.json({ code: 200, data: { deleted: true } });
  } catch (err) {
    return NextResponse.json(
      { code: 400, message: err instanceof Error ? err.message : "删除会话失败" },
      { status: 400 },
    );
  }
}
