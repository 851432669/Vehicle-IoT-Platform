import { NextRequest, NextResponse } from "next/server";
import { agentSharePreview, isAgentShareSource } from "@/lib/agent-share";
import { getAiSessionDetail } from "@/server/ai/session-store";
import { accountRepository, BackendError } from "@/server/accounts/repository";
import { requestIdentity } from "@/server/auth/access";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
function failure(status: number, message: string) {
  return NextResponse.json({ code: status, message }, { status, headers });
}

/** 只取发送者已保存的单条最终答复，投递时继续使用其本人的业务会话。 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.protocol + "//" + request.headers.get("host"))
    return failure(403, "不能从其他站点发起分享");

  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return failure(400, "分享请求格式无效");
  }
  if (!parsed || typeof parsed !== "object") return failure(400, "分享请求格式无效");
  const { sessionId, messageId, peerId, clientKey } = parsed as Record<string, unknown>;
  if (typeof sessionId !== "string" || typeof messageId !== "string" || !isAgentShareSource(sessionId, messageId) ||
      typeof peerId !== "string" || !/^[1-9]\d{0,18}$/.test(peerId) ||
      typeof clientKey !== "string" || clientKey.length !== 36) {
    return failure(400, "分享请求格式无效");
  }

  try {
    const identity = await requestIdentity(request);
    const source = getAiSessionDetail(identity, sessionId)?.messages
      .find(message => message.id === messageId && message.role === "assistant" && typeof message.content === "string");
    if (!source) return failure(404, "这条 Agent 答复不存在或不可访问");
    const { text } = agentSharePreview(source.content);
    if (!text) return failure(400, "这条答复没有可分享的文字");
    const result = await accountRepository(request).call<unknown>(`/gbos2/messages/threads/${peerId}/agent-shares`,
      "POST", { clientKey, reply: text });
    return NextResponse.json(result, { headers });
  } catch (error) {
    if (error instanceof BackendError) return failure(error.status, error.message);
    return failure(503, "无法发送 Agent 答复，请稍后重试");
  }
}
