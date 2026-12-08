import dns from "node:dns";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export interface LlmRuntimeConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  fastModel?: string;
  hybridEnabled?: boolean;
  localTierUrl?: string;
  localTierModel?: string;
  disabled?: boolean;
  updatedAt?: string;
}

export interface MaskedLlmConfig {
  configured: boolean;
  disconnected?: boolean;
  source: "tenant-file" | "env" | "none";
  provider: string;
  baseUrl: string;
  model: string;
  fastModel: string;
  hybridEnabled?: boolean;
  localTierUrl?: string;
  localTierModel?: string;
  maskedKey: string;
  updatedAt?: string;
}

export const PROVIDER_PRESETS = [
  {
    id: "deepseek",
    label: "DeepSeek (高性价比 / 推荐)",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    fastModel: "deepseek-chat",
  },
  {
    id: "dashscope",
    label: "阿里通义千问 DashScope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    fastModel: "qwen-turbo",
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-plus",
    fastModel: "glm-4-flash",
  },
  {
    id: "siliconflow",
    label: "硅基流动 SiliconFlow (Qwen3)",
    baseUrl: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen3-32B",
    fastModel: "Qwen/Qwen2.5-7B-Instruct",
  },
  {
    id: "openai",
    label: "OpenAI / 兼容网关",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o",
    fastModel: "gpt-4o-mini",
  },
  {
    id: "ollama",
    label: "本地 Ollama (本机 GPU)",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:3b",
    fastModel: "qwen2.5:3b",
  },
  {
    id: "custom",
    label: "自定义",
    baseUrl: "",
    model: "",
    fastModel: "",
  },
] as const;

function normalizeBaseUrl(raw: string): string {
  let cleaned = raw
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  // 兼容阿里云百炼专有网关（无论粘贴 API Host、DashScope /api/v1 还是 /compatible-mode/v1 都能直连 OpenAI 协议）
  const maasBare = cleaned.match(/^(?:https?:\/\/)?(ws-[^/]+\.maas\.aliyuncs\.com)(?:\/api\/v1)?$/i);
  if (maasBare) {
    cleaned = `https://${maasBare[1]}/compatible-mode/v1`;
  }
  return cleaned;
}

function parseBaseUrl(raw: string): string | null {
  try {
    const url = new URL(normalizeBaseUrl(raw));
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

function normalizeLoopbackUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = stripHostBrackets(parsed.hostname);
    if (!["127.0.0.1", "localhost", "::1"].includes(host)) return null;
    parsed.hostname = "127.0.0.1";
    return parsed.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

let networkDefaultsConfigured = false;

function ensureOutboundNetworkDefaults(): void {
  if (networkDefaultsConfigured) return;
  networkDefaultsConfigured = true;
  // 跨地域直连网关（如北京百炼 280–340ms）且容器无 IPv6 路由时，Node 默认 250ms Happy Eyeballs 探测会超时并报错 fetch failed。
  if (typeof dns.setDefaultResultOrder === "function") {
    dns.setDefaultResultOrder("ipv4first");
  }
  if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === "function") {
    const current =
      typeof net.getDefaultAutoSelectFamilyAttemptTimeout === "function"
        ? net.getDefaultAutoSelectFamilyAttemptTimeout()
        : 0;
    if (!current || current < 3_000) {
      net.setDefaultAutoSelectFamilyAttemptTimeout(3_000);
    }
  }
}

function formatNetworkError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const cause = (err as Error & { cause?: unknown }).cause;
  const detailParts: string[] = [];
  if (cause instanceof Error) {
    const aggErrors = (cause as Error & { errors?: unknown[] }).errors;
    if (Array.isArray(aggErrors) && aggErrors.length > 0) {
      for (const item of aggErrors.slice(0, 2)) {
        if (item instanceof Error) {
          const rec = item as Error & { code?: string; address?: string; port?: number };
          const target = rec.address ? `${rec.address}${rec.port ? `:${rec.port}` : ""}` : "";
          detailParts.push([rec.code, target || rec.message].filter(Boolean).join(" "));
        }
      }
    } else {
      const rec = cause as Error & { code?: string; address?: string; port?: number };
      const target = rec.address ? `${rec.address}${rec.port ? `:${rec.port}` : ""}` : "";
      const text = [rec.code, target || rec.message].filter(Boolean).join(" ");
      if (text) detailParts.push(text);
    }
  }
  const suffix = detailParts.filter(Boolean).join("; ");
  return suffix && !err.message.includes(suffix) ? `${err.message} (${suffix})` : err.message;
}

function localOllamaUrl(): string | null {
  const configured = process.env.GBOS2_AI_OLLAMA_URL;
  return configured
    ? parseBaseUrl(configured)
    : process.env.NODE_ENV === "production" ? null : "http://127.0.0.1:11434/v1";
}

/** 判断当前部署环境是否启用了服务端可达的本机 Ollama。 */
export function isLocalOllamaEnabled(): boolean {
  return localOllamaUrl() !== null;
}

export function isLocalOllamaUrl(url: string): boolean {
  const base = parseBaseUrl(url);
  const configured = localOllamaUrl();
  if (!base || !configured) return false;
  if (base === configured) return true;
  const normBase = normalizeLoopbackUrl(base);
  const normConfigured = normalizeLoopbackUrl(configured);
  return Boolean(normBase && normConfigured && normBase === normConfigured);
}

function stripHostBrackets(hostname: string): string {
  const clean = hostname.trim().replace(/\.+$/, "").toLowerCase();
  return clean.startsWith("[") && clean.endsWith("]") ? clean.slice(1, -1) : clean;
}

function expandIpv6(ipRaw: string): number[] | null {
  const clean = ipRaw.split("%")[0].toLowerCase();
  const doubleColon = clean.split("::");
  if (doubleColon.length > 2) return null;
  const parseSide = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes(".")) {
        if (i !== tokens.length - 1 || net.isIPv4(tok) === false) return null;
        const octets = tok.split(".").map(Number);
        groups.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        groups.push(Number.parseInt(tok, 16));
      }
    }
    return groups;
  };
  const left = parseSide(doubleColon[0]);
  const right = doubleColon.length === 2 ? parseSide(doubleColon[1]) : [];
  if (!left || !right) return null;
  if (doubleColon.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPublicIpv4Octets(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return false; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false; // RFC1918 / Docker bridge
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 192 && b === 168) return false; // RFC1918
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false; // Multicast & reserved
  return true;
}

/** 校验 IP 是否为可公开路由地址，拦截回环、内网、链路本地、云元数据及保留段。 */
export function isPublicIpAddress(ipRaw: string): boolean {
  const clean = stripHostBrackets(ipRaw.split("%")[0]);
  const family = net.isIP(clean);
  if (family === 4) {
    const [a, b, c] = clean.split(".").map(Number);
    return isPublicIpv4Octets(a, b, c);
  }
  if (family === 6) {
    const groups = expandIpv6(clean);
    if (!groups) return false;
    const allZeroPrefix5 = groups.slice(0, 5).every(g => g === 0);
    if (allZeroPrefix5 && groups[5] === 0 && groups[6] === 0 && (groups[7] === 0 || groups[7] === 1)) {
      return false; // :: 或 ::1
    }
    if ((allZeroPrefix5 && groups[5] === 0xffff) || (allZeroPrefix5 && groups[5] === 0)) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff;
      return isPublicIpv4Octets(a, b, c);
    }
    const g0 = groups[0];
    if ((g0 & 0xfe00) === 0xfc00) return false; // fc00::/7 ULA
    if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return false; // fe80::/10, fec0::/10
    if ((g0 & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (g0 === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return false; // 100::/64 discard
    if (g0 === 0x2001 && groups[1] === 0x0db8) return false; // 2001:db8::/32 documentation
    return true;
  }
  return false;
}

function isAllowedRemoteModelHostname(hostnameRaw: string): boolean {
  const host = stripHostBrackets(hostnameRaw);
  if (!host) return false;
  if (net.isIP(host) !== 0) return isPublicIpAddress(host);
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localdomain") ||
    host.endsWith(".arpa") ||
    !host.includes(".")
  ) {
    return false;
  }
  return true;
}

function isExplicitlyApprovedBaseUrl(base: string): boolean {
  return (
    PROVIDER_PRESETS.some(p => p.baseUrl === base) ||
    // 百炼官方工作空间网关与厂商预设共用 HTTPS 信任规则，限定区域、域名和兼容 API 路径。
    /^https:\/\/(?:ws|llm)-[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?(?:\.(?:cn-beijing|cn-hongkong|ap-southeast-1|ap-northeast-1|eu-central-1|us-east-1))?\.maas\.aliyuncs\.com\/compatible-mode\/v1$/.test(base) ||
    [process.env.GBOS2_AI_BASE_URL, ...(process.env.GBOS2_AI_ALLOWED_BASE_URLS || "").split(",")]
      .some(url => url && parseBaseUrl(url) === base)
  );
}

/** 放行预置厂商、环境变量显式配置及所有公网 HTTPS 自定义网关，严禁内网/回环/元数据地址（防 SSRF）。 */
export function allowedModelBaseUrl(raw: string): string | null {
  const base = parseBaseUrl(raw);
  if (!base) return null;
  if (isLocalOllamaUrl(base)) return base;
  if (!base.startsWith("https://")) return null;
  if (isExplicitlyApprovedBaseUrl(base)) return base;
  return isAllowedRemoteModelHostname(new URL(base).hostname) ? base : null;
}

async function assertPublicDnsResolution(hostnameRaw: string): Promise<void> {
  const host = stripHostBrackets(hostnameRaw);
  if (net.isIP(host) !== 0) {
    if (!isPublicIpAddress(host)) throw new Error("此模型地址解析到内网或保留地址，已拦截");
    return;
  }
  let records: dns.LookupAddress[] = [];
  try {
    records = await dns.promises.lookup(host, { all: true });
  } catch {
    return;
  }
  if (records.some(rec => !isPublicIpAddress(rec.address))) {
    throw new Error("此模型地址解析到内网或保留地址，已拦截");
  }
}

export async function modelFetch(baseUrl: string, endpoint: string, options: RequestInit): Promise<Response> {
  const base = allowedModelBaseUrl(baseUrl);
  if (!base) throw new Error("此模型地址未获平台允许");
  if (!isLocalOllamaUrl(base) && !isExplicitlyApprovedBaseUrl(base)) {
    await assertPublicDnsResolution(new URL(base).hostname);
  }
  ensureOutboundNetworkDefaults();
  const root = endpoint === "/api/tags" || endpoint === "/api/chat" ? base.replace(/\/v1$/i, "") : base;
  return fetch(root + endpoint, { ...options, redirect: "error" });
}

export type LlmOwner =
  | string
  | { tenantId?: string; userId?: string | number; isAdmin?: boolean };

function resolveConfigDir(): string {
  if (process.env.GBOS2_AI_DIR) {
    return path.resolve(process.env.GBOS2_AI_DIR, "../ai-config");
  }
  const candidates = [
    path.resolve(process.cwd(), "../.local/ai-config"),
    path.resolve(process.cwd(), ".local/ai-config"),
    path.resolve(process.cwd(), "../../.local/ai-config"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.dirname(dir))) return dir;
  }
  return candidates[0];
}

function configFile(owner?: LlmOwner): string {
  const tenantId = typeof owner === "string" ? owner : owner?.tenantId;
  const userId = typeof owner === "object" ? owner?.userId : undefined;
  const isAdmin = typeof owner === "object" ? Boolean(owner?.isAdmin) : false;

  const safeTenant = String(tenantId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = resolveConfigDir();
  fs.mkdirSync(dir, { recursive: true });
  const legacyFile = path.join(dir, `${safeTenant}.json`);
  if (userId == null || userId === "") return legacyFile;

  const safeUser = String(userId).replace(/[^a-zA-Z0-9_-]/g, "_");
  const userFile = path.join(dir, `${safeTenant}__${safeUser}.json`);
  // 若旧版存在单租户配置，仅在原管理员首次读取时迁移到其专属账号文件，不共享给其他用户
  if (!fs.existsSync(userFile) && isAdmin && fs.existsSync(legacyFile)) {
    try {
      fs.renameSync(legacyFile, userFile);
    } catch {
      // 忽略并发迁移竞争
    }
  }
  return userFile;
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (!clean) return "";
  if (clean.length <= 10) return `${clean.slice(0, 2)}****${clean.slice(-2)}`;
  return `${clean.slice(0, 4)}****${clean.slice(-4)}`;
}

/** 读取磁盘中已记住的用户配置（包含已断开暂停状态的记录，绝不自动抛出解析异常）。 */
function readStoredRecord(owner?: LlmOwner): Partial<LlmRuntimeConfig> | null {
  try {
    const file = configFile(owner);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as Partial<LlmRuntimeConfig>;
  } catch {
    return null;
  }
}

/** 读取当前用户专属的云端 LLM 配置（用户自带 API Key 绑定当前账号，已断开返回 null）。 */
export function getLlmConfig(owner?: LlmOwner): (LlmRuntimeConfig & { source: "tenant-file" | "env" }) | null {
  const parsed = readStoredRecord(owner);
  if (parsed) {
    if (parsed.disabled) return null;
    const baseUrl = parsed.baseUrl && allowedModelBaseUrl(parsed.baseUrl);
    if (parsed.apiKey && baseUrl && parsed.model) {
      return {
        provider: parsed.provider || "custom",
        baseUrl,
        apiKey: parsed.apiKey.trim(),
        model: parsed.model.trim(),
        fastModel: (parsed.fastModel || parsed.model).trim(),
        hybridEnabled: Boolean(parsed.hybridEnabled),
        localTierUrl: parsed.localTierUrl?.trim() || "http://127.0.0.1:11434/v1",
        localTierModel: parsed.localTierModel?.trim() || "qwen2.5:3b",
        updatedAt: parsed.updatedAt,
        source: "tenant-file",
      };
    }
  }

  const envKey = process.env.GBOS2_AI_API_KEY?.trim();
  const baseUrl = allowedModelBaseUrl(process.env.GBOS2_AI_BASE_URL || "https://api.openai.com/v1");
  if (!envKey || !baseUrl) return null;
  const model = (process.env.GBOS2_AI_MODEL || "gpt-4o-mini").trim();
  return {
    provider: "env",
    baseUrl,
    apiKey: envKey,
    model,
    fastModel: (process.env.GBOS2_AI_FAST_MODEL || model).trim(),
    source: "env",
  };
}

/** 对外暴露脱敏后的模型连接状态（绝不回传明文 API Key；断开后保留已记忆的配置供界面回显）。 */
export function getMaskedLlmConfig(owner?: LlmOwner): MaskedLlmConfig {
  const active = getLlmConfig(owner);
  if (!active) {
    const stored = readStoredRecord(owner);
    const hasRemembered = Boolean(stored && (stored.baseUrl || stored.model || stored.apiKey));
    return {
      configured: false,
      disconnected: Boolean(stored?.disabled),
      source: hasRemembered ? "tenant-file" : "none",
      provider: stored?.provider || "custom",
      baseUrl: stored?.baseUrl ? stored.baseUrl.replace(/\/$/, "") : "",
      model: stored?.model?.trim() || "",
      fastModel: (stored?.fastModel || stored?.model || "").trim(),
      hybridEnabled: Boolean(stored?.hybridEnabled),
      localTierUrl: stored?.localTierUrl?.trim() || "http://127.0.0.1:11434/v1",
      localTierModel: stored?.localTierModel?.trim() || "qwen2.5:3b",
      maskedKey: stored?.apiKey ? maskApiKey(stored.apiKey) : "",
      updatedAt: stored?.updatedAt,
    };
  }
  return {
    configured: true,
    disconnected: false,
    source: active.source,
    provider: active.provider,
    baseUrl: active.baseUrl,
    model: active.model,
    fastModel: active.fastModel || active.model,
    hybridEnabled: Boolean(active.hybridEnabled),
    localTierUrl: active.localTierUrl || "http://127.0.0.1:11434/v1",
    localTierModel: active.localTierModel || "qwen2.5:3b",
    maskedKey: active.source === "env" ? "" : maskApiKey(active.apiKey),
    updatedAt: active.updatedAt,
  };
}

/** 保存当前用户自己的云端 API 配置（仅绑定本人账号，不修改 Key 时保留原密钥）。 */
export function saveLlmConfig(
  owner: LlmOwner | undefined,
  input: {
    provider?: string;
    baseUrl: string;
    model: string;
    fastModel?: string;
    apiKey?: string;
    hybridEnabled?: boolean;
    localTierUrl?: string;
    localTierModel?: string;
  },
): MaskedLlmConfig {
  const cleanUrl = allowedModelBaseUrl(input.baseUrl);
  if (!cleanUrl) throw new Error("此模型地址未获平台允许");
  const cleanModel = input.model.trim();
  if (!cleanModel) {
    throw new Error("请填写主模型名称（如 deepseek-chat / qwen3.8-flash）");
  }

  const stored = readStoredRecord(owner);
  const resolvedKey =
    input.apiKey?.trim() ||
    (stored?.baseUrl && allowedModelBaseUrl(stored.baseUrl) === cleanUrl ? stored.apiKey?.trim() : "") ||
    (isLocalOllamaUrl(cleanUrl) ? "ollama" : "");
  if (!resolvedKey) {
    throw new Error("请填写你自己的 API Key");
  }

  const record: LlmRuntimeConfig = {
    provider: (input.provider || "custom").trim(),
    baseUrl: cleanUrl,
    apiKey: resolvedKey,
    model: cleanModel,
    fastModel: (input.fastModel || cleanModel).trim(),
    hybridEnabled:
      typeof input.hybridEnabled === "boolean"
        ? input.hybridEnabled
        : Boolean(stored?.hybridEnabled),
    localTierUrl: localOllamaUrl() || undefined,
    localTierModel: (input.localTierModel || stored?.localTierModel || "qwen2.5:3b").trim(),
    disabled: false,
    updatedAt: new Date().toISOString(),
  };

  const file = configFile(owner);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);
  return getMaskedLlmConfig(owner);
}

/** 断开当前账号的云端大模型连接，立即切回本地 Hybrid RAG 模式。 */
export function disconnectLlmConfig(owner?: LlmOwner): MaskedLlmConfig {
  const file = configFile(owner);
  const prev = readStoredRecord(owner) || {};
  const record: Partial<LlmRuntimeConfig> = {
    ...prev,
    disabled: true,
    updatedAt: new Date().toISOString(),
  };
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);
  return getMaskedLlmConfig(owner);
}

/** 彻底移除当前账号保存的自定义配置与密钥。 */
export function clearLlmConfig(owner?: LlmOwner): MaskedLlmConfig {
  const file = configFile(owner);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return getMaskedLlmConfig(owner);
}

/** 实测云端 OpenAI 兼容接口连通性（发送最小 1-token 验证请求，验证鉴权与模型名可用）。 */
export async function testLlmConnection(
  owner: LlmOwner | undefined,
  override?: { baseUrl?: string; model?: string; apiKey?: string },
): Promise<{ ok: boolean; latencyMs: number; model: string; replyPreview?: string; error?: string }> {
  const existing = getLlmConfig(owner);
  const stored = readStoredRecord(owner);
  const baseUrl = allowedModelBaseUrl(override?.baseUrl || existing?.baseUrl || stored?.baseUrl || "");
  const model = (override?.model || existing?.model || stored?.model || "").trim();
  const apiKey = (
    override?.apiKey ||
    (baseUrl && existing?.baseUrl === baseUrl && (existing.source !== "env" || existing.model === model) ? existing.apiKey : "") ||
    (baseUrl && stored?.baseUrl && allowedModelBaseUrl(stored.baseUrl) === baseUrl ? stored.apiKey : "") ||
    (baseUrl && isLocalOllamaUrl(baseUrl) ? "ollama" : "")
  ).trim();

  if (!baseUrl || !model || !apiKey) {
    return { ok: false, latencyMs: 0, model, error: baseUrl ? "请填写模型名与当前服务的 API Key" : "此模型地址未获平台允许" };
  }

  const started = Date.now();
  try {
    const res = await modelFetch(baseUrl, "/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Reply with OK only." }],
        max_tokens: 16,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(isLocalOllamaUrl(baseUrl) ? 30_000 : 15_000),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      let availableHint = "";
      if (res.status === 400 || res.status === 404) {
        try {
          const mRes = await modelFetch(baseUrl, "/models", {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(3_500),
          });
          if (mRes.ok) {
            const mBody = (await mRes.json()) as { data?: { id?: string }[] };
            const ids = (mBody.data || []).map(d => d.id).filter(Boolean).slice(0, 6);
            if (ids.length) availableHint = `；该网关可用模型参考: ${ids.join(", ")}`;
          }
        } catch {
          // 忽略可选 /models 探测错误
        }
      }
      return {
        ok: false,
        latencyMs,
        model,
        error: `HTTP ${res.status}: ${errText.slice(0, 180) || "鉴权或模型名错误"}${availableHint}`,
      };
    }
    const payload = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = payload.choices?.[0]?.message?.content?.trim() || "OK";
    return { ok: true, latencyMs, model, replyPreview: text.slice(0, 80) };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      model,
      error: formatNetworkError(err, "连接超时或网络不可达"),
    };
  }
}

/** 端云协同探测：在 350ms 内检测本地 Ollama 及目标轻量模型是否就绪，就绪则返回可执行配置。 */
export async function probeLocalOllamaTier(llm: LlmRuntimeConfig): Promise<LlmRuntimeConfig | null> {
  if (!llm.hybridEnabled || isLocalOllamaUrl(llm.baseUrl)) return null;
  const localBase = localOllamaUrl();
  if (!localBase) return null;
  const localModel = (llm.localTierModel || "qwen2.5:3b").trim();
  try {
    const res = await modelFetch(localBase, "/api/tags", { signal: AbortSignal.timeout(400) });
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: { name?: string }[] };
    const names = (data.models || []).map(m => m.name || "");
    if (!names.some(n => n === localModel || n.startsWith(`${localModel}:`))) return null;
    return {
      provider: "ollama-hybrid",
      baseUrl: localBase,
      apiKey: "ollama",
      model: localModel,
      fastModel: localModel,
      source: "tenant-file",
    } as LlmRuntimeConfig;
  } catch {
    return null;
  }
}

/** 静默预热本地 Ollama 模型进 GPU 显存（10 分钟保活），减少首轮交互冷加载等待。 */
export async function warmupLocalOllama(
  baseUrl?: string,
  model?: string,
): Promise<{ ok: boolean; model: string; loadMs: number; error?: string }> {
  const targetModel = (model || "qwen2.5:3b").trim();
  const localBase = localOllamaUrl();
  if (!localBase) {
    return { ok: false, model: targetModel, loadMs: 0, error: "当前云端部署未启用服务端本机 Ollama，请使用本地工作台（127.0.0.1:5175）" };
  }
  if (baseUrl && !isLocalOllamaUrl(baseUrl)) {
    return { ok: false, model: targetModel, loadMs: 0, error: "当前部署仅允许预热本机 Ollama（127.0.0.1:11434）" };
  }
  const started = Date.now();
  try {
    const res = await modelFetch(localBase, "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: targetModel,
        messages: [{ role: "user", content: "OK" }],
        stream: false,
        keep_alive: "10m",
        options: { num_predict: 1 },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      return { ok: false, model: targetModel, loadMs: Date.now() - started, error: `HTTP ${res.status}` };
    }
    return { ok: true, model: targetModel, loadMs: Date.now() - started };
  } catch (err) {
    const detail = formatNetworkError(err, "预热失败");
    const isUnreachable = /ECONNREFUSED|fetch failed|ETIMEDOUT/i.test(detail);
    return {
      ok: false,
      model: targetModel,
      loadMs: Date.now() - started,
      error: isUnreachable ? `${detail}；请确认本机已运行 ollama serve 并拉取模型 ${targetModel}` : detail,
    };
  }
}
