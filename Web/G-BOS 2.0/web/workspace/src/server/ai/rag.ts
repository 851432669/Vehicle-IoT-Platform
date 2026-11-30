import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import knowledgeIndex from "./knowledge-index.json" with { type: "json" };
import { modelFetch, getLlmConfig, type LlmOwner } from "./llm-config";

export type KnowledgeCategory = "protocol" | "signal" | "navigation" | "custom";

export interface KnowledgeDoc {
  id: string;
  category: KnowledgeCategory;
  scope: string;
  source: string;
  title: string;
  keywords?: string[];
  path?: string;
  content: string;
  createdAt?: string;
}

export interface KnowledgeHit {
  doc: KnowledgeDoc;
  score: number;
}

export interface MaintenanceSopScope {
  vehicleModel?: string;
  protocolVersion?: string;
  subsystem?: string;
  faultCode?: string;
}

function sopScopeFromTitle(title: string) {
  if (!/^SOP[|｜]/i.test(title)) return null;
  return title.replace(/ \(\d+\/\d+\)$/, "").split(/[|｜]/).slice(1).map(part => part.trim().toLowerCase());
}

/** 维修 SOP 按车型、协议版本、子系统和故障码完整匹配，避免模糊命中其他版本。 */
export function findMaintenanceSop(tenantId: string, scope: MaintenanceSopScope): KnowledgeHit[] {
  const expected = [scope.vehicleModel, scope.protocolVersion, scope.subsystem, scope.faultCode]
    .map(value => value?.trim().toLowerCase() || "");
  if (expected.some(value => !value)) return [];
  return listCustomKnowledgeDocs(tenantId).flatMap(doc => {
    const key = sopScopeFromTitle(doc.title);
    return key?.length === expected.length && key.every((value, i) => value === expected[i])
      ? [{ doc, score: 100 }] : [];
  });
}

const STATIC_DOCS = knowledgeIndex as KnowledgeDoc[];

/** 车联网口语 -> CAN/协议专业术语扩展映射（Hybrid RAG 语义召回层）。 */
const SEMANTIC_EXPANSIONS: [RegExp, string[]][] = [
  [/充不进|充电慢|插枪|唤醒|充电机|obc/i, ["充电", "插枪", "单次充电", "唤醒", "cc", "cp", "bms", "互锁"]],
  [/电堆|氢气|燃料电池|加氢|氢瓶/i, ["氢燃料", "电堆", "瓶压", "管压", "hydrogenfuel", "氢系统"]],
  [/电池|续航|掉电|压差|soc|soh|过温/i, ["动力电池", "powerbattery", "soc", "soh", "单体", "极柱温度", "bms"]],
  [/电机|不走|没动力|过载|逆变器|igbt|mcu/i, ["驱动电机", "drivingmotor", "电机控制器", "转速", "扭矩", "温度"]],
  [/急断|上不了高压|不上高压|高压电|接触器|绝缘/i, ["高压", "急断", "互锁", "绝缘", "接触器", "01101", "vcu"]],
  [/整车控制器|踩油门|加速|挡位|档位/i, ["整车控制器", "vehiclecontrolunit", "油门踏板", "制动", "档位", "dcdc"]],
  [/空调|暖风|压缩机|除霜/i, ["空调", "air", "压缩机", "ptc", "车内温度"]],
  [/刹车|制动|防抱死|紧急制动/i, ["aebs", "abs", "ebs", "制动", "气压", "胎压"]],
  [/轨迹|回放|在哪看|地图|实时位置|监控/i, ["监控中心", "历史回放", "经纬度", "playline"]],
  [/故障码|报错|亮灯|报警|fault|dtc/i, ["故障码", "fault", "报警", "故障等级", "词典"]],
  [/维保|保养|年检|保险|到期/i, ["维保记录", "年检记录", "保险记录", "到期提醒"]],
  [/能耗|电耗|百公里|能耗分析/i, ["车辆能耗", "能耗分析", "充电记录", "电耗"]],
];

// ---- 自定义知识库（按租户持久化在 .local/ai-knowledge/<tenant>.json） ----

function resolveKnowledgeDir(): string {
  if (process.env.GBOS2_AI_DIR) {
    return path.resolve(process.env.GBOS2_AI_DIR, "../ai-knowledge");
  }
  const candidates = [
    path.resolve(process.cwd(), "../.local/ai-knowledge"),
    path.resolve(process.cwd(), ".local/ai-knowledge"),
    path.resolve(process.cwd(), "../../.local/ai-knowledge"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.dirname(dir))) return dir;
  }
  return candidates[0];
}

function customKnowledgeFile(tenantId: string): string {
  const safeTenant = String(tenantId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = resolveKnowledgeDir();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${safeTenant}.json`);
}

/** 列出当前租户上传的自定义知识切片。 */
export function listCustomKnowledgeDocs(tenantId: string): KnowledgeDoc[] {
  const file = customKnowledgeFile(tenantId);
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? (parsed as KnowledgeDoc[]) : [];
  } catch {
    return [];
  }
}

function writeCustomKnowledgeDocs(tenantId: string, docs: KnowledgeDoc[]): void {
  const file = customKnowledgeFile(tenantId);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(docs, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

/** 将上传的维保手册/协议/CSV 文本按段落切分为 ~650 字重叠知识块写入租户自定义库。 */
export function addCustomKnowledgeDoc(
  tenantId: string,
  input: { title: string; source: string; category?: KnowledgeCategory; content: string },
): { addedCount: number; docIds: string[] } {
  const cleanTitle = input.title.trim().slice(0, 80) || "自定义文档";
  const cleanSource = input.source.trim().slice(0, 80) || "用户上传";
  const sopScope = sopScopeFromTitle(cleanTitle);
  if (sopScope && (sopScope.length !== 4 || sopScope.some(value => !value) || /^用户上传/.test(cleanSource))) {
    throw new Error("维修 SOP 标题需填车型、协议版本、子系统、故障码，来源需填写手册名称及版本。");
  }
  const cleanText = input.content.replace(/\r\n/g, "\n").trim();
  if (!cleanText) throw new Error("文档内容不能为空");

  const chunks: string[] = [];
  const chunkSize = 650;
  const overlap = 100;
  for (let start = 0; start < cleanText.length; start += chunkSize - overlap) {
    const slice = cleanText.slice(start, start + chunkSize).trim();
    if (slice) chunks.push(slice);
    if (start + chunkSize >= cleanText.length) break;
    if (chunks.length >= 60) break;
  }

  const now = new Date().toISOString();
  const groupId = crypto.randomUUID().slice(0, 8);
  const existing = listCustomKnowledgeDocs(tenantId);
  const created: KnowledgeDoc[] = chunks.map((chunk, i) => ({
    id: `custom-${groupId}-${i + 1}`,
    category: input.category || "custom",
    scope: `tenant:${tenantId}`,
    source: cleanSource,
    title: chunks.length > 1 ? `${cleanTitle} (${i + 1}/${chunks.length})` : cleanTitle,
    keywords: tokenize(cleanTitle).slice(0, 12),
    content: chunk,
    createdAt: now,
  }));

  writeCustomKnowledgeDocs(tenantId, [...created, ...existing].slice(0, 600));
  return { addedCount: created.length, docIds: created.map(d => d.id) };
}

/** 故障闭环处置后将工程师确认的根因与维修案例自动沉淀入租户知识库（经验反哺 RAG）。 */
export function appendLearnedCaseToKnowledge(
  tenantId: string,
  entry: {
    vehicleName: string;
    alarmType: string;
    targetState: string;
    solutionNote: string;
    operator?: string;
  },
): { added: boolean; docId?: string } {
  const note = entry.solutionNote.trim();
  if (!note) return { added: false };
  const title = `维修经验：${entry.vehicleName} · ${entry.alarmType}`;
  const dateTag = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" }).format(new Date());
  const content = [
    `适用车辆：${entry.vehicleName}`,
    `报警/故障类型：${entry.alarmType}`,
    `闭环状态：${entry.targetState}`,
    `根因与处置经验：${note}`,
    `记录日期：${dateTag}${entry.operator ? `（提交人：${entry.operator}）` : ""}`,
  ].join("\n");

  const existing = listCustomKnowledgeDocs(tenantId);
  const duplicate = existing.find(
    d => d.source === "故障处置闭环沉淀" && d.title === title && d.content.includes(note.slice(0, 48)),
  );
  if (duplicate) return { added: false, docId: duplicate.id };

  const doc: KnowledgeDoc = {
    id: `case-${crypto.randomUUID().slice(0, 8)}`,
    category: "custom",
    scope: `tenant:${tenantId}`,
    source: "故障处置闭环沉淀",
    title,
    keywords: tokenize(`${entry.vehicleName} ${entry.alarmType} ${note}`).slice(0, 14),
    content,
    createdAt: new Date().toISOString(),
  };
  writeCustomKnowledgeDocs(tenantId, [doc, ...existing].slice(0, 600));
  return { added: true, docId: doc.id };
}

/** 按文档 ID 或 source 删除用户上传的自定义知识条目。 */
export function deleteCustomKnowledgeDoc(tenantId: string, idOrSource: string): number {
  const existing = listCustomKnowledgeDocs(tenantId);
  const filtered = existing.filter(d => d.id !== idOrSource && d.source !== idOrSource);
  const removed = existing.length - filtered.length;
  if (removed > 0) writeCustomKnowledgeDocs(tenantId, filtered);
  return removed;
}

// ---- 分词、语义扩展与可选云端 Embedding 向量重排 ----

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens = new Set<string>();
  for (const part of lower.match(/[a-z0-9_./:-]+|[\u4e00-\u9fff]+/g) || []) {
    if (!part) continue;
    if (/^[a-z0-9_./:-]+$/.test(part)) {
      tokens.add(part);
      if (part.startsWith("0x") && part.length > 2) tokens.add(part.slice(2));
    } else {
      tokens.add(part);
      for (let i = 0; i < part.length - 1; i++) {
        tokens.add(part.slice(i, i + 2));
      }
      if (part.length === 1) tokens.add(part);
    }
  }
  return [...tokens];
}

function expandQueryTerms(query: string): { exactTerms: string[]; expandedTerms: string[] } {
  const exactTerms = tokenize(query);
  const semanticSet = new Set<string>();
  for (const [pattern, extras] of SEMANTIC_EXPANSIONS) {
    if (pattern.test(query)) {
      for (const word of extras) {
        for (const tok of tokenize(word)) {
          if (!exactTerms.includes(tok)) semanticSet.add(tok);
        }
      }
    }
  }
  return { exactTerms, expandedTerms: [...semanticSet] };
}

const embeddingCache = new Map<string, number[]>();
const unsupportedEmbeddingHosts = new Map<string, number>();

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

async function fetchEmbeddings(
  baseUrl: string,
  apiKey: string,
  model: string,
  inputs: string[],
): Promise<number[][] | null> {
  const disabledUntil = unsupportedEmbeddingHosts.get(baseUrl) || 0;
  if (Date.now() < disabledUntil) return null;

  try {
    const res = await modelFetch(baseUrl, "/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, input: inputs }),
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 400) {
        unsupportedEmbeddingHosts.set(baseUrl, Date.now() + 10 * 60_000);
      }
      return null;
    }
    const payload = (await res.json()) as { data?: { embedding?: number[] }[] };
    const vectors = (payload.data || []).map(d => d.embedding).filter((v): v is number[] => Array.isArray(v));
    return vectors.length === inputs.length ? vectors : null;
  } catch {
    unsupportedEmbeddingHosts.set(baseUrl, Date.now() + 2 * 60_000);
    return null;
  }
}

/** 同步精确/语义检索：覆盖静态知识库 + 当前租户自定义上传文档，支持 MMR 来源多样性去重。 */
export function searchKnowledge(
  query: string,
  options?: { category?: KnowledgeCategory | "all"; limit?: number; tenantId?: string },
): KnowledgeHit[] {
  const clean = query.trim();
  if (!clean) return [];
  const category = options?.category || "all";
  const limit = Math.min(Math.max(options?.limit ?? 6, 1), 24);
  const { exactTerms, expandedTerms } = expandQueryTerms(clean);
  const lowerQuery = clean.toLowerCase();

  const normalizedFaultTokens: string[] = [];
  for (const m of clean.match(/\b\d{4,5}\b/g) || []) {
    if (m.length === 4) normalizedFaultTokens.push(`0${m}`);
  }

  const allDocs = options?.tenantId
    ? [...listCustomKnowledgeDocs(options.tenantId), ...STATIC_DOCS]
    : STATIC_DOCS;

  const candidates: KnowledgeHit[] = [];
  for (const doc of allDocs) {
    if (sopScopeFromTitle(doc.title)) continue;
    if (category !== "all" && doc.category !== category) continue;
    if (doc.scope !== "public_protocol" && (!options?.tenantId || doc.scope !== `tenant:${options.tenantId}`)) {
      continue;
    }

    const titleLower = doc.title.toLowerCase();
    const keywordsLower = (doc.keywords || []).join(" ").toLowerCase();
    const contentLower = doc.content.toLowerCase();

    let exactScore = 0;
    if (titleLower.includes(lowerQuery)) exactScore += 22;
    if (keywordsLower.includes(lowerQuery)) exactScore += 18;
    if (contentLower.includes(lowerQuery)) exactScore += 9;

    for (const fc of normalizedFaultTokens) {
      if (titleLower.includes(fc) || keywordsLower.includes(fc)) exactScore += 24;
    }

    for (const term of exactTerms) {
      const weight = term.startsWith("0x") || /^\d{4,6}$/.test(term) ? 10 : term.length >= 2 ? 2.8 : 1;
      if (titleLower.includes(term)) exactScore += weight * 2.3;
      if (keywordsLower.includes(term)) exactScore += weight * 2;
      if (contentLower.includes(term)) exactScore += weight;
    }

    let semanticScore = 0;
    for (const term of expandedTerms) {
      if (titleLower.includes(term)) semanticScore += 3.2;
      else if (keywordsLower.includes(term)) semanticScore += 2.6;
      else if (contentLower.includes(term)) semanticScore += 1.2;
    }

    // 若为用户主动上传的自定义手册且命中关键词，额外小幅加权优先参考
    const customBoost = doc.category === "custom" ? 3 : 0;
    const total = exactScore + Math.min(semanticScore, 24) + (exactScore + semanticScore > 0 ? customBoost : 0);
    if (total > 0) {
      candidates.push({ doc, score: Math.round(total * 100) / 100 });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const selected: KnowledgeHit[] = [];
  const perSourceCount = new Map<string, number>();
  const maxPerSource = Math.max(2, Math.ceil(limit / 2));
  const deferred: KnowledgeHit[] = [];

  for (const hit of candidates) {
    const cnt = perSourceCount.get(hit.doc.source) || 0;
    if (cnt < maxPerSource) {
      selected.push(hit);
      perSourceCount.set(hit.doc.source, cnt + 1);
      if (selected.length >= limit) break;
    } else {
      deferred.push(hit);
    }
  }
  while (selected.length < limit && deferred.length > 0) {
    selected.push(deferred.shift()!);
  }
  return selected;
}

/** 异步真双路混合检索：在 BM25 + 语义扩展召回的候选集上叠加云端 Embedding 向量重排（网关不支持时自动无感降级）。 */
export async function searchKnowledgeHybrid(
  query: string,
  options?: { category?: KnowledgeCategory | "all"; limit?: number; tenantId?: string; owner?: LlmOwner },
): Promise<KnowledgeHit[]> {
  const limit = Math.min(Math.max(options?.limit ?? 6, 1), 12);
  const bm25Hits = searchKnowledge(query, { ...options, limit: Math.max(limit * 3, 14) });
  if (bm25Hits.length <= 1 || !options?.owner) return bm25Hits.slice(0, limit);

  const llm = getLlmConfig(options.owner);
  if (!llm) return bm25Hits.slice(0, limit);

  const embedModel =
    process.env.GBOS2_AI_EMBEDDING_MODEL?.trim() ||
    (llm.baseUrl.includes("aliyuncs.com") ? "text-embedding-v3" : "text-embedding-3-small");

  const toEmbed: { index: number; text: string; key: string }[] = [];
  const qKey = `q:${llm.baseUrl}:${query}`;
  const needTexts: string[] = [];
  let qVec = embeddingCache.get(qKey);
  if (!qVec) needTexts.push(query);

  const candidates = bm25Hits.slice(0, 10);
  for (let i = 0; i < candidates.length; i++) {
    const d = candidates[i].doc;
    const key = `${llm.baseUrl}:${d.id}`;
    if (!embeddingCache.has(key)) {
      toEmbed.push({ index: i, text: `${d.title}\n${d.content.slice(0, 320)}`, key });
      needTexts.push(`${d.title}\n${d.content.slice(0, 320)}`);
    }
  }

  if (needTexts.length > 0) {
    const vectors = await fetchEmbeddings(llm.baseUrl, llm.apiKey, embedModel, needTexts);
    if (!vectors) return bm25Hits.slice(0, limit);
    let cursor = 0;
    if (!qVec) {
      qVec = vectors[cursor++];
      embeddingCache.set(qKey, qVec);
    }
    for (const item of toEmbed) {
      const vec = vectors[cursor++];
      if (vec) embeddingCache.set(item.key, vec);
    }
  }

  if (!qVec) return bm25Hits.slice(0, limit);

  const reranked = candidates.map((hit, rankIdx) => {
    const dVec = embeddingCache.get(`${llm.baseUrl}:${hit.doc.id}`);
    const sim = dVec ? cosineSimilarity(qVec!, dVec) : 0;
    // RRF + 余弦加权融合：兼顾精确码位与口语语义
    const fused = hit.score * (1 / (rankIdx + 2) + 0.65) + Math.max(0, sim) * 28;
    return { doc: hit.doc, score: Math.round(fused * 100) / 100 };
  });
  reranked.sort((a, b) => b.score - a.score);
  return reranked.slice(0, limit);
}

/** 汇总知识库统计（含当前租户自定义上传条目数）。 */
export function knowledgeStats(tenantId?: string) {
  const counts = { protocol: 0, signal: 0, navigation: 0, custom: 0 };
  for (const doc of STATIC_DOCS) {
    if (doc.category in counts) counts[doc.category]++;
  }
  const customDocs = tenantId ? listCustomKnowledgeDocs(tenantId) : [];
  counts.custom = customDocs.length;
  return { total: STATIC_DOCS.length + counts.custom, ...counts };
}
