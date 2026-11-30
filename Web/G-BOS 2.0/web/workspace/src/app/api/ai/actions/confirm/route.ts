import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { requestIdentity } from "@/server/auth/access";
import {
  callGbosBackend,
  hasPermission,
  type AlarmTargetState,
  type BatchAlarmItem,
  type PendingConfirmation,
} from "@/server/ai/tools";
import { appendLearnedCaseToKnowledge } from "@/server/ai/rag";
import { getAiSessionDetail, updateMessageConfirmationStatus } from "@/server/ai/session-store";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

function findStoredConfirmation(
  identity: Awaited<ReturnType<typeof requestIdentity>>,
  sessionId?: string,
  confirmationId?: string,
): PendingConfirmation | null {
  if (!sessionId || !confirmationId) return null;
  const detail = getAiSessionDetail(identity, sessionId);
  if (!detail) return null;
  for (const msg of detail.messages) {
    const found = msg.confirmations?.find(c => c.id === confirmationId);
    if (found) return found;
  }
  return null;
}

/**
 * 通用人机二次确认执行接口：
 * - 报警处置兼容前端微调状态/理由；
 * - 规则、围栏、车辆档案、维保记录与远程指令等高权限写操作，严格读取服务端会话中保存的 authoritative plan，防止前端篡改或重复提交。
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) return new NextResponse(null, { status: 403 });

  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });

  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效" }, { status: 401 });
  }

  let body: {
    decision?: "approve" | "reject";
    sessionId?: string;
    confirmationId?: string;
    alarmId?: string;
    expectedVersion?: number;
    items?: BatchAlarmItem[];
    target?: AlarmTargetState;
    reason?: string;
    vehicleName?: string;
    alarmType?: string;
    saveToKnowledge?: boolean;
    solutionNote?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ code: 400, message: "请求格式错误" }, { status: 400 });
  }

  const stored = findStoredConfirmation(identity, body.sessionId, body.confirmationId);
  if (stored && stored.status !== "pending") {
    return NextResponse.json(
      { code: 409, message: stored.resultMessage || "该确认卡片已处理，请勿重复提交" },
      { status: 409 },
    );
  }

  if (body.decision === "reject") {
    if (body.sessionId && body.confirmationId) {
      updateMessageConfirmationStatus(identity, body.sessionId, body.confirmationId, "rejected", "用户已取消本次执行");
    }
    return NextResponse.json({ code: 200, data: { status: "rejected", message: "已取消执行" } });
  }

  if (accessLevel(identity) !== "admin") {
    return NextResponse.json({ code: 403, message: "仅管理员可执行高权限写入操作" }, { status: 403 });
  }

  // 分支 A：通用 Tier 2 服务端权威计划（规则、车辆档案、电子围栏、维保台账、远程控制指令）
  if (stored && !["alarm_handling", "batch_alarm_handling"].includes(stored.kind)) {
    const plan = stored.plan;
    if (!plan || !plan.endpoint.startsWith("/gbos2/") || !["POST", "PUT", "DELETE"].includes(plan.method)) {
      return NextResponse.json({ code: 400, message: "未找到有效的服务端待确认执行计划" }, { status: 400 });
    }
    if (!hasPermission(identity, plan.requiredPermission)) {
      return NextResponse.json(
        { code: 403, message: `当前账号缺少 ${plan.requiredPermission} 权限` },
        { status: 403 },
      );
    }

    try {
      await callGbosBackend({ token, identity }, plan.method, plan.endpoint, plan.body);
      const resultMessage = `已确认并执行「${stored.title}」`;
      if (body.sessionId && body.confirmationId) {
        updateMessageConfirmationStatus(identity, body.sessionId, body.confirmationId, "approved", resultMessage);
      }
      return NextResponse.json({
        code: 200,
        data: { status: "approved", message: resultMessage, targetPath: plan.targetPath },
      });
    } catch (err) {
      return NextResponse.json(
        { code: 409, message: err instanceof Error ? err.message : "提交写入失败，可能数据版本已过期" },
        { status: 409 },
      );
    }
  }

  // 分支 B：单条 / 批量报警处置（支持界面微调目标状态、原因和知识库沉淀）
  if (!hasPermission(identity, "gbos2:alarm:handle")) {
    return NextResponse.json({ code: 403, message: "当前账号缺少 gbos2:alarm:handle 权限" }, { status: 403 });
  }

  const reason = (body.reason || stored?.reason || "").trim();
  const target = body.target || stored?.target;
  if (!reason || !target) {
    return NextResponse.json({ code: 400, message: "缺少目标状态或处置说明" }, { status: 400 });
  }

  const batchItems = Array.isArray(stored?.items) && stored.items.length > 0 ? stored.items : body.items;
  if (Array.isArray(batchItems) && batchItems.length > 0) {
    let okCount = 0;
    let failCount = 0;
    for (const item of batchItems.slice(0, 15)) {
      const nextTarget: AlarmTargetState = item.currentStatus === "PROCESSING" ? "HANDLED" : target;
      try {
        await callGbosBackend(
          { token, identity },
          "POST",
          `/gbos2/alarms/${encodeURIComponent(item.alarmId)}/handling`,
          {
            expectedVersion: Number(item.expectedVersion ?? 0),
            target: nextTarget,
            reason: reason.slice(0, 1000),
          },
        );
        okCount++;
      } catch {
        failCount++;
      }
    }
    if (okCount === 0) {
      return NextResponse.json({ code: 409, message: "批量提交全部失败，记录可能已被其他人员处理" }, { status: 409 });
    }
    const learnedNote = (body.solutionNote || reason).trim();
    let learnedAdded = false;
    if (body.saveToKnowledge && learnedNote) {
      const sampleItem = batchItems[0];
      const kbRes = appendLearnedCaseToKnowledge(String(identity.user.tenantId), {
        vehicleName: body.vehicleName || sampleItem?.vehicleName || "批量车队车辆",
        alarmType: body.alarmType || sampleItem?.alarmType || "批量报警",
        targetState: target,
        solutionNote: `${learnedNote}（批量处置 ${okCount} 条）`,
        operator: identity.user.userName || String(identity.user.userId),
      });
      learnedAdded = kbRes.added;
    }
    const resultMessage = `批量处置完成：成功 ${okCount} 条${failCount > 0 ? `，跳过冲突 ${failCount} 条` : ""}${learnedAdded ? " · 已沉淀经验至知识库" : ""}`;
    if (body.sessionId && body.confirmationId) {
      updateMessageConfirmationStatus(identity, body.sessionId, body.confirmationId, "approved", resultMessage);
    }
    return NextResponse.json({ code: 200, data: { status: "approved", message: resultMessage, learnedAdded } });
  }

  const alarmId = (stored?.alarmId || body.alarmId || "").trim();
  const expectedVersion = stored ? stored.expectedVersion : Number(body.expectedVersion ?? 0);
  if (!alarmId) {
    return NextResponse.json({ code: 400, message: "缺少报警 ID" }, { status: 400 });
  }

  try {
    await callGbosBackend(
      { token, identity },
      "POST",
      `/gbos2/alarms/${encodeURIComponent(alarmId)}/handling`,
      {
        expectedVersion,
        target,
        reason: reason.slice(0, 1000),
      },
    );
    const learnedNote = (body.solutionNote || reason).trim();
    let learnedAdded = false;
    if (body.saveToKnowledge && learnedNote) {
      const kbRes = appendLearnedCaseToKnowledge(String(identity.user.tenantId), {
        vehicleName: stored?.vehicleName || body.vehicleName || alarmId,
        alarmType: stored?.alarmType || body.alarmType || "报警处置",
        targetState: target,
        solutionNote: learnedNote,
        operator: identity.user.userName || String(identity.user.userId),
      });
      learnedAdded = kbRes.added;
    }
    const resultMessage = `已成功将报警流转为 ${target}${learnedAdded ? " · 已沉淀维修经验至知识库" : ""}`;
    if (body.sessionId && body.confirmationId) {
      updateMessageConfirmationStatus(identity, body.sessionId, body.confirmationId, "approved", resultMessage);
    }
    return NextResponse.json({ code: 200, data: { status: "approved", message: resultMessage, learnedAdded } });
  } catch (err) {
    return NextResponse.json(
      { code: 409, message: err instanceof Error ? err.message : "提交处置失败，可能记录已被他人更新" },
      { status: 409 },
    );
  }
}
