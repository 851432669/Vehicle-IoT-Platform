import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { requestIdentity } from "@/server/auth/access";
import { analyzeVehicleReport, type ReportSummaryInput } from "@/server/ai/report-analyzer";

export const runtime = "nodejs";

/** 结合 RAG 协议知识库与趋势预测结果，为图文报告生成 AI 深度分析与分级维保建议。 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const expectedOrigin = request.nextUrl.protocol + "//" + request.headers.get("host");
  if (origin && origin !== expectedOrigin) {
    return new NextResponse(null, { status: 403 });
  }

  let identity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  }

  let payload: ReportSummaryInput;
  try {
    payload = (await request.json()) as ReportSummaryInput;
  } catch {
    return NextResponse.json({ code: 400, message: "报告摘要格式错误" }, { status: 400 });
  }

  try {
    const insights = await analyzeVehicleReport(payload, {
      tenantId: String(identity.user.tenantId),
      userId: String(identity.user.userId),
      isAdmin: accessLevel(identity) === "admin",
    }, {
      tenantId: String(identity.user.tenantId),
      deptId: String(identity.user.deptId),
      userId: String(identity.user.userId),
      permissions: (identity.permissions || []).slice().sort(),
      roles: (identity.user.roles || []).filter(role => role.status === "0").map(role => role.roleKey).sort(),
    });
    return NextResponse.json({ code: 200, data: insights }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { code: 500, message: err instanceof Error ? err.message : "AI 诊断分析失败" },
      { status: 500 },
    );
  }
}
