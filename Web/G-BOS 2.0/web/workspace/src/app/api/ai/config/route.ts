import { NextRequest, NextResponse } from "next/server";
import { accessLevel } from "@/lib/access-policy";
import { requestIdentity } from "@/server/auth/access";
import {
  PROVIDER_PRESETS,
  clearLlmConfig,
  disconnectLlmConfig,
  getMaskedLlmConfig,
  isLocalOllamaEnabled,
  isLocalOllamaUrl,
  saveLlmConfig,
  testLlmConnection,
  warmupLocalOllama,
  type LlmOwner,
} from "@/server/ai/llm-config";

export const runtime = "nodejs";
const COOKIE_NAME = "gbos2-session";

function ownerFromIdentity(identity: Awaited<ReturnType<typeof requestIdentity>>): LlmOwner {
  return {
    tenantId: String(identity.user.tenantId),
    userId: String(identity.user.userId),
    isAdmin: accessLevel(identity) === "admin",
  };
}

/** 查询当前用户自有云端 LLM 接入状态（脱敏）与可用厂商预设。云平台不提供内置 API，由用户填写本人密钥。 */
export async function GET(request: NextRequest) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ code: 401, message: "请先登录" }, { status: 401 });
  try {
    const identity = await requestIdentity(request);
    return NextResponse.json(
      {
        code: 200,
        data: {
          config: getMaskedLlmConfig(ownerFromIdentity(identity)),
          presets: PROVIDER_PRESETS,
          editable: true,
          localOllamaAvailable: isLocalOllamaEnabled(),
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ code: 401, message: "登录已失效" }, { status: 401 });
  }
}

/** 任何已登录用户均可保存、测试、断开或清除自己名下的云端大模型 API 配置（BYOK）。 */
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
    action?: "save" | "test" | "disconnect" | "clear" | "warmup";
    provider?: string;
    baseUrl?: string;
    model?: string;
    fastModel?: string;
    apiKey?: string;
    hybridEnabled?: boolean;
    localTierUrl?: string;
    localTierModel?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ code: 400, message: "请求格式错误" }, { status: 400 });
  }

  const owner = ownerFromIdentity(identity);
  try {
    if (body.action === "warmup") {
      const warmup = await warmupLocalOllama(body.localTierUrl || body.baseUrl, body.localTierModel || body.model);
      return NextResponse.json({ code: 200, data: { warmup } });
    }
    if (body.action === "test") {
      const testResult = await testLlmConnection(owner, {
        baseUrl: body.baseUrl,
        model: body.model,
        apiKey: body.apiKey,
      });
      let savedConfig: ReturnType<typeof getMaskedLlmConfig> | undefined;
      const active = getMaskedLlmConfig(owner);
      if (testResult.ok && body.baseUrl?.trim() && body.model?.trim() &&
          (active.source !== "env" || body.apiKey?.trim() || isLocalOllamaUrl(body.baseUrl))) {
        savedConfig = saveLlmConfig(owner, {
          provider: body.provider,
          baseUrl: body.baseUrl,
          model: body.model,
          fastModel: body.fastModel,
          apiKey: body.apiKey,
          hybridEnabled: body.hybridEnabled,
          localTierUrl: body.localTierUrl,
          localTierModel: body.localTierModel,
        });
      }
      return NextResponse.json({
        code: 200,
        data: { testResult, ...(savedConfig ? { config: savedConfig, saved: true } : {}) },
      });
    }
    if (body.action === "disconnect") {
      const config = disconnectLlmConfig(owner);
      return NextResponse.json({ code: 200, data: { config } });
    }
    if (body.action === "clear") {
      const config = clearLlmConfig(owner);
      return NextResponse.json({ code: 200, data: { config } });
    }
    const config = saveLlmConfig(owner, {
      provider: body.provider,
      baseUrl: body.baseUrl || "",
      model: body.model || "",
      fastModel: body.fastModel,
      apiKey: body.apiKey,
      hybridEnabled: body.hybridEnabled,
      localTierUrl: body.localTierUrl,
      localTierModel: body.localTierModel,
    });
    return NextResponse.json({ code: 200, data: { config } });
  } catch (err) {
    return NextResponse.json(
      { code: 400, message: err instanceof Error ? err.message : "操作失败" },
      { status: 400 },
    );
  }
}
