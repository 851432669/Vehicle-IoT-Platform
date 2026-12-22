import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AccountIdentity } from "@/lib/access-policy";
import type { AgentAction, AgentInlineWidget, AutoExecutedAction, PendingConfirmation } from "./tools";

export interface SessionWorkingContext {
  analysis?: import("./diagnostic").Scope;
  lastVehicleId?: string;
  lastVehicleName?: string;
  lastSubsystem?: string;
  lastFrom?: string;
  lastTo?: string;
  lastFaultCode?: string;
  rollingSummary?: string;
  compactedUpToCount?: number;
  lastPromptChars?: number;
}

export interface StoredCitation {
  title: string;
  source: string;
  category: string;
  snippet: string;
  partId?:string;
}

export interface StoredTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface StoredChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  mode?: "llm" | "local-rag";
  model?: string;
  routedTier?: "local" | "cloud";
  toolTrace?: { tool: string; summary: string }[];
  actions?: AgentAction[];
  citations?: StoredCitation[];
  confirmations?: PendingConfirmation[];
  autoExecutions?: AutoExecutedAction[];
  evidence?: import("./evidence").Evidence;
  widgets?: AgentInlineWidget[];
  reportPayload?: Record<string, unknown>;
  usage?: StoredTokenUsage;
  feedback?: "up" | "down";
}

export interface AiSessionMeta {
  id: string;
  title: string;
  pinned?: boolean;
  messageCount: number;
  lastMessagePreview: string;
  workingContext: SessionWorkingContext;
  createdAt: string;
  updatedAt: string;
}

export interface AiSessionDetail {
  session: AiSessionMeta;
  messages: StoredChatMessage[];
}

const UUID_RE = /^[a-f0-9-]{8,64}$/i;

function resolveAiDataDir(): string {
  if (process.env.GBOS2_AI_DIR) return path.resolve(process.env.GBOS2_AI_DIR);
  const candidates = [
    path.resolve(process.cwd(), "../.local/ai-sessions"),
    path.resolve(process.cwd(), ".local/ai-sessions"),
    path.resolve(process.cwd(), "../../.local/ai-sessions"),
  ];
  for (const dir of candidates) {
    const parent = path.dirname(dir);
    if (fs.existsSync(parent)) return dir;
  }
  return candidates[0];
}

function ownerNamespace(identity: AccountIdentity): string {
  const tenant = String(identity.user?.tenantId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const userId = String(identity.user?.userId || identity.user?.userName || "anon").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${tenant}__${userId}`;
}

function userDir(identity: AccountIdentity): string {
  const dir = path.join(resolveAiDataDir(), ownerNamespace(identity));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}


// Store aggregate scores only. Raw vehicle readings stay in the live response.
export type EvaluationSummary={suite?:string;failedIds?:string[];version:string;metrics?:string;mode:string;model:string;at:string;passed:number;total:number;ms:number;tokens?:number};
export function evaluationHistory(identity:AccountIdentity,entry?:EvaluationSummary){
 const file=path.join(userDir(identity),"evaluation-summary.json");
 let entries:EvaluationSummary[]=[];
 if(fs.existsSync(file)){
   const values=JSON.parse(fs.readFileSync(file,"utf8"));
   if(!Array.isArray(values))throw Error("评测记录格式错误");
   entries=values;
 }
 if(entry){
   entries=[entry,...entries].slice(0,30);
   const tmp=file+"."+crypto.randomUUID()+".tmp";
   fs.writeFileSync(tmp,JSON.stringify(entries),"utf8");
   fs.renameSync(tmp,file);
 }
 return entries;
}

function assertValidSessionId(sessionId: string): string {
  const clean = sessionId.trim();
  if (!UUID_RE.test(clean)) {
    throw new Error("无效的会话 ID");
  }
  return clean;
}

function indexPath(dir: string): string {
  return path.join(dir, "sessions.json");
}

function transcriptPath(dir: string, sessionId: string): string {
  return path.join(dir, `${assertValidSessionId(sessionId)}.jsonl`);
}

function readIndex(dir: string): AiSessionMeta[] {
  const file = indexPath(dir);
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? (parsed as AiSessionMeta[]) : [];
  } catch {
    return [];
  }
}

function writeIndex(dir: string, items: AiSessionMeta[]): void {
  const sorted = [...items].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  const file = indexPath(dir);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(sorted, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

/** 根据首条用户消息提炼简洁可读的会话标题。 */
export function buildSessionTitle(prompt: string): string {
  const singleLine = prompt.replace(/\s+/g, " ").trim();
  if (!singleLine) return "新对话";
  return singleLine.length > 26 ? `${singleLine.slice(0, 26)}…` : singleLine;
}

/** 裁剪 reportPayload 中超大的原始采样行，保留图表/汇总用于历史回看。 */
function slimReportPayload(payload?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!payload) return undefined;
  const sub = payload.subsystemAnalysis as Record<string, unknown> | undefined;
  if (sub && "rawRows" in sub) {
    const { rawRows: _dropped, ...restSub } = sub;
    void _dropped;
    return { ...payload, subsystemAnalysis: restSub };
  }
  return payload;
}

/** 按当前租户与用户列出全部历史 AI 会话（支持关键词筛选）。 */
export function listAiSessions(identity: AccountIdentity, query?: string): AiSessionMeta[] {
  const dir = userDir(identity);
  const all = readIndex(dir);
  const kw = (query || "").trim().toLowerCase();
  if (!kw) return all;
  return all.filter(s => {
    const hay = [
      s.title,
      s.lastMessagePreview,
      s.workingContext?.lastVehicleName,
      s.workingContext?.lastFaultCode,
      s.workingContext?.lastSubsystem,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(kw);
  });
}

/** 创建一条新的空白 AI 会话并写入索引。 */
export function createAiSession(identity: AccountIdentity, title = "新对话"): AiSessionMeta {
  const dir = userDir(identity);
  const now = new Date().toISOString();
  const meta: AiSessionMeta = {
    id: crypto.randomUUID(),
    title: buildSessionTitle(title),
    pinned: false,
    messageCount: 0,
    lastMessagePreview: "",
    workingContext: {},
    createdAt: now,
    updatedAt: now,
  };
  const items = readIndex(dir);
  items.unshift(meta);
  writeIndex(dir, items);
  return meta;
}

/** 读取单个会话元数据及完整 JSONL 历史消息轨迹。 */
export function getAiSessionDetail(identity: AccountIdentity, sessionId: string): AiSessionDetail | null {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const meta = readIndex(dir).find(s => s.id === cleanId);
  if (!meta) return null;

  const file = transcriptPath(dir, cleanId);
  const messages: StoredChatMessage[] = [];
  if (fs.existsSync(file)) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line) as StoredChatMessage;
        if (message.confirmations) {
          message.confirmations = message.confirmations.map(confirmation => {
            const stateFile = confirmationPath(dir, cleanId, confirmation.id);
            return stateFile ? { ...confirmation, ...readConfirmationState(stateFile) } : confirmation;
          });
        }
        messages.push(message);
      } catch {
        // 忽略损坏单行，保证其余历史可恢复
      }
    }
  }
  return { session: meta, messages };
}

/** 向会话追加一条或多条消息，并同步更新工作记忆锚点与索引。 */
export function appendAiSessionMessages(
  identity: AccountIdentity,
  sessionId: string,
  newMessages: StoredChatMessage[],
  nextContext?: SessionWorkingContext,
): AiSessionMeta {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const items = readIndex(dir);
  let idx = items.findIndex(s => s.id === cleanId);
  const now = new Date().toISOString();

  if (idx === -1) {
    items.unshift({
      id: cleanId,
      title: "新对话",
      pinned: false,
      messageCount: 0,
      lastMessagePreview: "",
      workingContext: {},
      createdAt: now,
      updatedAt: now,
    });
    idx = 0;
  }

  const file = transcriptPath(dir, cleanId);
  const normalized = newMessages.map(m => ({
    ...m,
    createdAt: m.createdAt || now,
    reportPayload: slimReportPayload(m.reportPayload),
  }));
  const lines = normalized.map(m => JSON.stringify(m)).join("\n") + "\n";
  fs.appendFileSync(file, lines, "utf8");

  const meta = items[idx];
  const firstUser = normalized.find(m => m.role === "user");
  if ((meta.messageCount === 0 || meta.title === "新对话") && firstUser?.content) {
    meta.title = buildSessionTitle(firstUser.content);
  }
  const lastMsg = normalized[normalized.length - 1];
  meta.messageCount += normalized.length;
  if (lastMsg?.content) {
    const preview = lastMsg.content.replace(/\s+/g, " ").trim();
    meta.lastMessagePreview = preview.length > 72 ? `${preview.slice(0, 72)}…` : preview;
  }
  if (nextContext) {
    meta.workingContext = { ...meta.workingContext, ...nextContext };
  }
  meta.updatedAt = now;
  items[idx] = meta;
  writeIndex(dir, items);
  return meta;
}

/** 重命名、置顶/取消置顶或重置会话工作锚点。 */
export function updateAiSessionMeta(
  identity: AccountIdentity,
  sessionId: string,
  patch: { title?: string; pinned?: boolean; clearContext?: boolean },
): AiSessionMeta | null {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const items = readIndex(dir);
  const idx = items.findIndex(s => s.id === cleanId);
  if (idx === -1) return null;

  const current = items[idx];
  if (typeof patch.title === "string" && patch.title.trim()) {
    current.title = patch.title.trim().slice(0, 48);
  }
  if (typeof patch.pinned === "boolean") {
    current.pinned = patch.pinned;
  }
  if (patch.clearContext) {
    current.workingContext = {};
  }
  current.updatedAt = new Date().toISOString();
  items[idx] = current;
  writeIndex(dir, items);
  return current;
}

/** 永久删除指定会话及其 JSONL 轨迹文件。 */
export function deleteAiSession(identity: AccountIdentity, sessionId: string): boolean {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const items = readIndex(dir);
  const filtered = items.filter(s => s.id !== cleanId);
  if (filtered.length === items.length) return false;
  writeIndex(dir, filtered);
  const file = transcriptPath(dir, cleanId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(cleanId + ".") && name.endsWith(".confirmation.json")) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  }
  return true;
}

type ConfirmationState = Pick<PendingConfirmation, "status" | "resultMessage">;

function confirmationPath(dir: string, sessionId: string, confirmationId: string): string | null {
  if (!/^cfm-[a-z0-9-]{8,48}$/i.test(confirmationId)) return null;
  return path.join(dir, sessionId + "." + confirmationId + ".confirmation.json");
}

function readConfirmationState(file: string): ConfirmationState | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as ConfirmationState;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    return { status: "failed", resultMessage: "确认记录异常，请先核查业务记录" };
  }
}

/** Each confirmed action has a durable, one-time claim in the shared application volume. */
export function claimAiConfirmation(
  identity: AccountIdentity, sessionId: string, confirmationId: string,
  status: "executing" | "rejected", resultMessage: string,
): boolean {
  const file = confirmationPath(userDir(identity), assertValidSessionId(sessionId), confirmationId);
  if (!file) return false;
  try {
    fs.writeFileSync(file, JSON.stringify({ status, resultMessage }), {
      encoding: "utf8", flag: "wx", mode: 0o600, flush: true,
    });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

export function finishAiConfirmation(
  identity: AccountIdentity, sessionId: string, confirmationId: string,
  status: "approved" | "failed", resultMessage: string,
): void {
  const file = confirmationPath(userDir(identity), assertValidSessionId(sessionId), confirmationId);
  if (!file || !fs.existsSync(file)) return;
  const tmp = file + "." + crypto.randomUUID() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ status, resultMessage }), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** 写入增量压缩摘要到会话记录，同时支持手动 /compact 触发。 */
export function compactAiSessionSummary(
  identity: AccountIdentity,
  sessionId: string,
  summary: string,
  compactedUpToCount?: number,
  lastPromptChars?: number,
): AiSessionMeta | null {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const items = readIndex(dir);
  const idx = items.findIndex(s => s.id === cleanId);
  if (idx === -1) return null;
  items[idx].workingContext = {
    ...items[idx].workingContext,
    rollingSummary: summary.trim().slice(0, 800),
    ...(typeof compactedUpToCount === "number" ? { compactedUpToCount } : {}),
    ...(typeof lastPromptChars === "number" ? { lastPromptChars } : {}),
  };
  items[idx].updatedAt = new Date().toISOString();
  writeIndex(dir, items);
  return items[idx];
}

/** 记录用户对某条助手回复的 👍/👎 评价反馈，方便后续评测与持续优化。 */
export function updateMessageFeedback(
  identity: AccountIdentity,
  sessionId: string,
  messageId: string,
  feedback: "up" | "down",
): boolean {
  const dir = userDir(identity);
  const cleanId = assertValidSessionId(sessionId);
  const file = transcriptPath(dir, cleanId);
  if (!fs.existsSync(file)) return false;

  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  let changed = false;
  const nextLines = lines.map(line => {
    try {
      const msg = JSON.parse(line) as StoredChatMessage;
      if (msg.id === messageId) {
        changed = true;
        msg.feedback = feedback;
        return JSON.stringify(msg);
      }
    } catch {
      // 忽略单行异常
    }
    return line;
  });

  if (changed) {
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, nextLines.join("\n") + "\n", "utf8");
    fs.renameSync(tmp, file);
  }
  return changed;
}
