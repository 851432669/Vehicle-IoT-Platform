import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { canManageAiKnowledge, hasPermission } from "@/lib/ai-action-policy";
import { requestIdentity } from "@/server/auth/access";
import { callGbosBackend, type AlarmTargetState, type PendingConfirmation } from "@/server/ai/tools";
import { appendLearnedCaseToKnowledge } from "@/server/ai/rag";
import { claimAiConfirmation, finishAiConfirmation, getAiSessionDetail } from "@/server/ai/session-store";

export const runtime = "nodejs";
const alarmTargets = new Set<AlarmTargetState>(["PROCESSING", "HANDLED", "IGNORED", "FALSE_POSITIVE"]);

function failure(status: number, message: string) {
  return NextResponse.json({ code: status, message }, { status });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) return failure(403, "请求来源不受信任");

  const token = request.cookies.get("gbos2-session")?.value;
  if (!token) return failure(401, "请先登录");
  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return failure(401, "登录已失效");
  }
  if (accessLevel(identity) !== "admin") return failure(403, "仅管理员可执行高权限写入操作");

  const body = await request.json().catch(() => null) as {
    decision?: "approve" | "reject";
    sessionId?: string;
    confirmationId?: string;
    target?: AlarmTargetState;
    reason?: string;
    saveToKnowledge?: boolean;
    solutionNote?: string;
  } | null;
  if (!body || !["approve", "reject"].includes(body.decision || "") ||
      typeof body.sessionId !== "string" || typeof body.confirmationId !== "string") {
    return failure(400, "缺少有效的审批决定或确认卡");
  }
  const { sessionId, confirmationId } = body;
  let stored: PendingConfirmation | undefined;
  try {
    stored = getAiSessionDetail(identity, sessionId)?.messages
      .flatMap(message => message.confirmations || [])
      .find(confirmation => confirmation.id === confirmationId);
  } catch {
    return failure(400, "无效的会话");
  }
  if (!stored) return failure(404, "未找到当前账号的待确认计划");
  if (stored.status !== "pending") return failure(409, stored.resultMessage || "该确认卡已处理");

  const alarm = stored.kind === "alarm_handling" || stored.kind === "batch_alarm_handling";
  const plan = stored.plan;
  if (!alarm && (!plan || !plan.endpoint.startsWith("/gbos2/") ||
      !["POST", "PUT", "DELETE"].includes(plan.method) || !plan.requiredPermission)) {
    return failure(400, "未找到有效的服务端待确认执行计划");
  }
  if (!hasPermission(identity, alarm ? "gbos2:alarm:handle" : plan?.requiredPermission)) {
    return failure(403, "当前账号缺少执行此计划的权限");
  }
  const target = body.target ?? stored.target;
  const reason = (typeof body.reason === "string" ? body.reason : stored.reason).trim().slice(0, 1000);
  if (alarm && body.decision === "approve" && (!reason || !alarmTargets.has(target))) {
    return failure(400, "缺少有效的目标状态或处置说明");
  }

  const rejecting = body.decision === "reject";
  const initialMessage = rejecting ? "已取消执行" : "已提交执行，请核查业务记录后再发起新的操作";
  if (!claimAiConfirmation(identity, sessionId, confirmationId, rejecting ? "rejected" : "executing", initialMessage)) {
    return failure(409, "该确认卡已处理或正在执行");
  }
  if (rejecting) return NextResponse.json({ code: 200, data: { status: "rejected", message: initialMessage } });

  try {
    let message: string;
    let learnedAdded = false;
    if (!alarm && plan) {
      await callGbosBackend({ token, identity }, plan.method, plan.endpoint, plan.body);
      message = "已确认并执行「" + stored.title + "」";
    } else {
      const items = stored.items?.length ? stored.items.slice(0, 15) : [{
        alarmId: stored.alarmId,
        expectedVersion: stored.expectedVersion,
        currentStatus: stored.currentStatus,
      }];
      let confirmed = 0;
      for (const item of items) {
        try {
          await callGbosBackend({ token, identity }, "POST",
            "/gbos2/alarms/" + encodeURIComponent(item.alarmId) + "/handling", {
              expectedVersion: item.expectedVersion,
              target: items.length > 1 && item.currentStatus === "PROCESSING" ? "HANDLED" : target,
              reason,
            });
          confirmed++;
        } catch (error) {
          if (items.length === 1) throw error;
        }
      }
      if (!confirmed) throw new Error("未确认任何报警处置结果");
      message = "已确认处置 " + confirmed + " 条" +
        (confirmed < items.length ? "，其余 " + (items.length - confirmed) + " 条请核查" : "");
      if (body.saveToKnowledge && canManageAiKnowledge(identity)) {
        const solutionNote = (typeof body.solutionNote === "string" ? body.solutionNote.trim() : "") || reason;
        try {
          learnedAdded = appendLearnedCaseToKnowledge(String(identity.user.tenantId), {
            vehicleName: stored.vehicleName || stored.alarmId,
            alarmType: stored.alarmType || "报警处置",
            targetState: target,
            solutionNote,
            operator: identity.user.userName || String(identity.user.userId),
          }).added;
          if (learnedAdded) message += " · 已存入知识库";
        } catch {
          message += " · 知识库保存失败";
        }
      }
    }
    finishAiConfirmation(identity, sessionId, confirmationId, "approved", message);
    return NextResponse.json({ code: 200, data: { status: "approved", message, learnedAdded, targetPath: plan?.targetPath } });
  } catch {
    const message = "未能确认执行结果，请先核查业务记录";
    finishAiConfirmation(identity, sessionId, confirmationId, "failed", message);
    return failure(409, message);
  }
}
