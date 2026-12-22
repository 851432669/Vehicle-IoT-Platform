import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { requestIdentity } from "@/server/auth/access";
import {
  compactSessionTurns,
  runAgentChat,
  type AgentStreamEvent,
  type ChatTurnMessage,
  type UiPageContext,
} from "@/server/ai/agent";
import { getMaskedLlmConfig } from "@/server/ai/llm-config";
import { knowledgeStats } from "@/server/ai/rag";
import {
  appendAiSessionMessages,
  compactAiSessionSummary,
  createAiSession,
  getAiSessionDetail,
  type StoredChatMessage,
} from "@/server/ai/session-store";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

/** 返回当前租户生效的 AI 运行模式、脱敏模型名与知识库统计。 */
export async function GET(request: NextRequest) {
  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  }
  const owner = {
    tenantId: String(identity.user.tenantId),
    userId: String(identity.user.userId),
    isAdmin: accessLevel(identity) === "admin",
  };
  const masked = getMaskedLlmConfig(owner);
  return NextResponse.json({
    code: 200,
    data: {
      canEvaluate: owner.isAdmin,
      mode: masked.configured ? "llm" : "local-rag",
      model: masked.configured ? masked.model : null,
      provider: masked.configured ? masked.provider : null,
      knowledgeStats: knowledgeStats(String(identity.user.tenantId)),
    },
  });
}

function encodeSse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** 处理 AI Bot 对话：支持 SSE 实时流式推送（工具轨迹 + 文本增量）、/compact 压缩及 JSONL 持久化。 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) {
    return new NextResponse(null, { status: 403 });
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  }

  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效，请重新登录" }, { status: 401 });
  }

  let payload: {
    sessionId?: string;
    prompt?: string;
    messages?: ChatTurnMessage[];
    stream?: boolean;
    uiContext?: UiPageContext;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return NextResponse.json({ code: 400, message: "请求格式错误" }, { status: 400 });
  }

  const promptText =
    typeof payload.prompt === "string" && payload.prompt.trim()
      ? payload.prompt.trim().slice(0, 2000)
      : Array.isArray(payload.messages)
        ? [...payload.messages].reverse().find(m => m?.role === "user" && typeof m.content === "string")?.content?.trim().slice(0, 2000) || ""
        : "";

  if (!promptText) {
    return NextResponse.json({ code: 400, message: "请输入消息内容" }, { status: 400 });
  }

  const wantsStream =
    payload.stream === true || (request.headers.get("accept") || "").includes("text/event-stream");

  try {
    let detail = payload.sessionId ? getAiSessionDetail(identity, payload.sessionId) : null;
    if (!detail) {
      const created = createAiSession(identity, promptText === "/compact" ? "压缩会话" : promptText);
      detail = { session: created, messages: [] };
    }

    // 处理 /compact 指令：立即对当前会话历史做摘要压缩并写回工作记忆
    if (promptText === "/compact") {
      const owner = {
        tenantId: String(identity.user.tenantId),
        userId: String(identity.user.userId),
        isAdmin: accessLevel(identity) === "admin",
      };
      const compactUpTo = Math.max(0, detail.messages.length - 4);
      const summary = await compactSessionTurns(
        owner,
        detail.messages.slice(0, compactUpTo).map(m => ({ role: m.role, content: m.content })),
        detail.session.workingContext?.rollingSummary,
      );
      const recentChars =
        detail.messages.slice(compactUpTo).reduce((sum, m) => sum + m.content.length, 0) + summary.length;
      const updatedSession =
        compactAiSessionSummary(identity, detail.session.id, summary, compactUpTo, recentChars) || detail.session;
      const reply = `**已完成上下文压缩（/compact）**\n已将当前会话浓缩为结构化记忆锚点并写入持久化记录：\n> ${summary}`;
      const resultPayload = {
        mode: getMaskedLlmConfig(owner).configured ? "llm" : "local-rag",
        reply,
        toolTrace: [{ tool: "compact_context", summary: "提炼会话关键车牌、故障码与时间窗摘要" }],
        actions: [],
        citations: [],
        confirmations: [],
        autoExecutions: [],
        knowledgeStats: knowledgeStats(String(identity.user.tenantId)),
        updatedContext: updatedSession.workingContext,
        session: updatedSession,
      };
      if (wantsStream) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encodeSse("meta", { session: updatedSession }));
            controller.enqueue(encodeSse("delta", { text: reply }));
            controller.enqueue(encodeSse("done", resultPayload));
            controller.close();
          },
        });
        return new NextResponse(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
          },
        });
      }
      return NextResponse.json({ code: 200, data: resultPayload });
    }

    const now = new Date().toISOString();
    const userMessage: StoredChatMessage = {
      id: `u-${crypto.randomUUID()}`,
      role: "user",
      content: promptText,
      createdAt: now,
    };

    const historyTurns: ChatTurnMessage[] = [
      ...detail.messages.map(m => ({ role: m.role, content: m.content })),
      { role: "user", content: promptText },
    ];

    if (!wantsStream) {
      const result = await runAgentChat(
        { token, identity },
        historyTurns,
        detail.session.workingContext,
        undefined,
        { uiContext: payload.uiContext, abortSignal: request.signal },
      );
      const assistantMessage: StoredChatMessage = {
        id: `a-${crypto.randomUUID()}`,
        role: "assistant",
        mode: result.mode,
        model: result.model,
        routedTier: result.routedTier,
        content: result.reply,
        toolTrace: result.toolTrace,
        actions: result.actions,
        citations: result.citations,
        confirmations: result.confirmations,
        autoExecutions: result.autoExecutions,
        evidence: result.evidence, widgets: result.widgets,
        reportPayload: result.reportPayload,
        usage: result.usage,
        createdAt: new Date().toISOString(),
      };
      const updatedSession = appendAiSessionMessages(
        identity,
        detail.session.id,
        [userMessage, assistantMessage],
        result.updatedContext,
      );
      return NextResponse.json(
        { code: 200, data: { ...result, session: updatedSession, userMessage, assistantMessage } },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const activeDetail = detail;
    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(encodeSse("meta", { session: activeDetail.session, userMessage }));
        try {
          const emit = (evt: AgentStreamEvent) => {
            controller.enqueue(encodeSse(evt.type, evt));
          };
          const result = await runAgentChat(
            { token, identity },
            historyTurns,
            activeDetail.session.workingContext,
            emit,
            { uiContext: payload.uiContext, abortSignal: request.signal },
          );
          const assistantMessage: StoredChatMessage = {
            id: `a-${crypto.randomUUID()}`,
            role: "assistant",
            mode: result.mode,
            model: result.model,
            routedTier: result.routedTier,
            content: result.reply,
            toolTrace: result.toolTrace,
            actions: result.actions,
            citations: result.citations,
            confirmations: result.confirmations,
            autoExecutions: result.autoExecutions,
            evidence: result.evidence, widgets: result.widgets,
            reportPayload: result.reportPayload,
            usage: result.usage,
            createdAt: new Date().toISOString(),
          };
          const updatedSession = appendAiSessionMessages(
            identity,
            activeDetail.session.id,
            [userMessage, assistantMessage],
            result.updatedContext,
          );
          controller.enqueue(
            encodeSse("done", {
              ...result,
              session: updatedSession,
              userMessage,
              assistantMessage,
            }),
          );
        } catch (err) {
          controller.enqueue(
            encodeSse("error", { message: err instanceof Error ? err.message : "AI 助手处理失败" }),
          );
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { code: 500, message: err instanceof Error ? err.message : "AI 助手处理失败" },
      { status: 500 },
    );
  }
}
