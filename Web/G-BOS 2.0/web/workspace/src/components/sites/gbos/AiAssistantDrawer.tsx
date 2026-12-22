"use client";

import {CaseLibrary} from "./CaseLibrary";
import { AiEvaluation } from "./AiEvaluation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  BookPlus,
  Bot,
  Check,
  CheckCircle2,
  Cpu,
  Ellipsis,
  Eraser,
  FileBarChart2,
  History,
  KeyRound,
  MessageSquarePlus,
  Minimize2,
  Pencil,
  Pin,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Unplug,
  Upload,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import type { VehicleProfileReport } from "./VehicleVisualReportModal";
import type { AgentShareDraft } from "./DirectMessages";
import { renderAiMarkdown } from "./AiMarkdown";
import { agentSharePreview, isAgentShareSource } from "@/lib/agent-share";
import { api } from "./business-api";
import { beijingTime } from "./beijing-time";
import type { WorkspaceDrilldown } from "./workspace-links";
import "./ai-chat-page.css";
import type {
  AiSessionMeta,
  SessionWorkingContext,
  StoredChatMessage,
  StoredTokenUsage,
} from "@/server/ai/session-store";
import type {
  AgentInlineWidget,
  AlarmTargetState,
  AutoExecutedAction,
  PendingConfirmation,
} from "@/server/ai/tools";
import type { MaskedLlmConfig } from "@/server/ai/llm-config";
import {VehicleVersions} from "./VehicleVersions";
import {EvidenceCard} from "./EvidenceCard";
import type {Evidence} from "@/server/ai/evidence";
import {ProtocolSource} from "./ProtocolSource";
import {metadata,keys,type Fit} from "@/server/ai/protocol-tree";
import type { KnowledgeDoc } from "@/server/ai/rag";
import type { UiPageContext } from "@/server/ai/agent";

interface AgentAction {
  type: "navigate" | "open_report" | "focus_vehicle";
  label: string;
  path?: string;
  vehicleId?: string;
  plateNo?: string;
  from?: string;
  to?: string;
}

interface Citation {
  title: string;
  source: string;
  category: string;
  snippet: string; partId?:string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  mode?: "llm" | "local-rag";
  model?: string;
  routedTier?: "local" | "cloud";
  toolTrace?: { tool: string; summary: string }[];
  actions?: AgentAction[];
  citations?: Citation[];
  confirmations?: PendingConfirmation[];
  autoExecutions?: AutoExecutedAction[];
  evidence?: Evidence; widgets?: AgentInlineWidget[];
  reportPayload?: VehicleProfileReport;
  usage?: StoredTokenUsage;
  feedback?: "up" | "down";
}

interface PresetItem {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  fastModel: string;
}

interface Props {
  open: boolean;
  standalone?: boolean;
  headerExtras?: ReactNode;
  onClose?: () => void;
  navigate: (path: string, filters?: WorkspaceDrilldown) => void;
  pageContext?: UiPageContext;
  autoAskRequest?: { id: number; text: string } | null;
  onConsumeAutoAsk?: () => void;
  onOpenRepair?: (alarmId: string) => void;
  onShareReply?: (draft: AgentShareDraft) => void;
  onOpenReport: (params?: { vehicleId?: string; from?: string; to?: string; report?: VehicleProfileReport }) => void;
}

const QUICK_MODELS = [
  { value: "deepseek-chat", label: "deepseek-chat (DeepSeek V3)" },
  { value: "deepseek-reasoner", label: "deepseek-reasoner (DeepSeek R1)" },
  { value: "qwen-plus", label: "qwen-plus (通义千问 Plus)" },
  { value: "qwen-max", label: "qwen-max (通义千问 Max)" },
  { value: "qwen-turbo", label: "qwen-turbo (通义千问 Turbo)" },
  { value: "Qwen/Qwen3-32B", label: "Qwen/Qwen3-32B (SiliconFlow)" },
  { value: "glm-4-plus", label: "glm-4-plus (智谱 GLM)" },
  { value: "gpt-4o", label: "gpt-4o (OpenAI)" },
  { value: "qwen2.5:3b", label: "qwen2.5:3b (本地 Ollama 3050 GPU)" },
  { value: "qwen3:1.7b", label: "qwen3:1.7b (本地 Ollama 轻量)" },
];

const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "可以查车辆、报警和协议。先说车辆或时间范围，也可以直接问某个页面怎么找。",
};

const QUICK_PROMPTS = [
  { label: "今日车队风险", prompt: "生成今日车队风险巡检晨报，先列需处理项" },
  { label: "查询待处置报警", prompt: "查询近7天待处理报警，说明时间范围和涉及车辆" },
  { label: "车辆维保到期", prompt: "查询近期维保到期车辆，按到期时间排序" },
  { label: "找整车控制器历史", prompt: "如何查看整车控制器历史数据？请给出入口和来源" },
];

const TOOL_LABELS: Record<string, string> = {
  navigate_workspace: "匹配页面入口",
  search_vehicles: "查找车辆",
  search_knowledge: "检索知识库",
  inspect_subsystem_signals: "读取子系统信号",
  query_fault_alarms: "查询报警",
  correlate_fault_freeze_frame: "核查故障冻结帧",
  get_vehicle_profile_report: "读取车辆报告",
  signal_event:"异常依据",signal_window:"原始信号与统计",vehicle_scope:"查询范围",vehicle_records:"业务记录",diagnostic_plan:"查询计划",
  get_telemetry_playback: "查询历史轨迹",
  generate_daily_risk_brief: "汇总车队风险",
  context_memory: "加载会话范围",
  auto_compact: "整理会话",
};

function AlarmEvidenceDetails({ eventId }: { eventId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!expanded) return;
    const abort = new AbortController();
    api<Record<string, unknown>>(`/gbos2/events/${encodeURIComponent(eventId)}`, "GET", undefined, abort.signal)
      .then(row => setDetail(row))
      .catch(error => {
        if (!abort.signal.aborted) setError(error instanceof Error ? error.message : "读取原始报警失败");
      });
    return () => abort.abort();
  }, [expanded, eventId]);
  return (
    <details className="ai-msg-citations" onToggle={event => {
      if (event.currentTarget.open && !expanded) setExpanded(true);
    }}>
      <summary><BookOpen size={13} /><span>查看原始报警</span></summary>
      {detail ? (
        <ul>
          <li>
            <strong>{String(detail.车辆 || detail.vehicleId || "车辆")} · {String(detail.报警类型 || "报警")}</strong>
            <small>{beijingTime(String(detail.报警开始时间 || ""))} · {String(detail.报警来源 || "来源未记录")}</small>
            <p>{String(detail.报警描述 || detail.故障描述 || "暂无报警描述")}</p>
          </li>
        </ul>
      ) : <ul><li>{error || "读取报警记录中…"}</li></ul>}
    </details>
  );
}

const ALARM_STATE_LABELS: Record<AlarmTargetState, string> = {
  PROCESSING: "处理中",
  HANDLED: "已处理",
  IGNORED: "已忽略",
  FALSE_POSITIVE: "误报",
};

/** [Tier 1 · 免确认直改] 展示已即时自动落库生效的操作凭证与一键撤销/跳转入口。 */
function AutoExecutionCard({
  item,
  onUndo,
  onNavigate,
}: {
  item: AutoExecutedAction;
  onUndo: (prompt: string) => void;
  onNavigate: (path: string) => void;
}) {
  return (
    <div className="ai-auto-card">
      <div className="ai-auto-head">
        <Sparkles size={14} />
        <strong>{item.title}</strong>
        <span className="ai-auto-badge">第一档 · 免确认已生效</span>
      </div>
      <p className="ai-auto-summary">{item.summary}</p>
      {item.diff && item.diff.length > 0 && (
        <div className="ai-diff-list">
          {item.diff.map((d, i) => (
            <div key={i} className="ai-diff-row">
              <span className="ai-diff-field">{d.field}</span>
              <span className="ai-diff-before">{d.before}</span>
              <ArrowRight size={11} />
              <span className="ai-diff-after">{d.after}</span>
            </div>
          ))}
        </div>
      )}
      {(item.undoPrompt || item.navigatePath) && (
        <div className="ai-auto-ops">
          {item.navigatePath && (
            <button type="button" onClick={() => onNavigate(item.navigatePath!)}>
              <ArrowRight size={12} />
              <span>打开查看</span>
            </button>
          )}
          {item.undoPrompt && (
            <button type="button" className="is-undo" onClick={() => onUndo(item.undoPrompt!)}>
              <span>撤销回退</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** [Tier 2 · 二次确认] 通用变更预览与 HITL 审批卡片（支持报警流转与规则/档案/围栏/维保/远程指令）。 */
function ConfirmationCard({
  item,
  sessionId,
  onResolved,
}: {
  item: PendingConfirmation;
  sessionId: string | null;
  onResolved: (id: string, status: "approved" | "rejected", resultMessage: string) => void;
}) {
  const isAlarmKind = item.kind === "alarm_handling" || item.kind === "batch_alarm_handling";
  const [target, setTarget] = useState<AlarmTargetState>(item.target);
  const [reason, setReason] = useState(item.reason);
  const [saveToKnowledge, setSaveToKnowledge] = useState(true);
  const [solutionNote, setSolutionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  async function decide(decision: "approve" | "reject") {
    if (submitting) return;
    setSubmitting(true);
    setErr("");
    try {
      const res = await fetch("/api/ai/actions/confirm", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          sessionId: sessionId || undefined,
          confirmationId: item.id,
          ...(isAlarmKind
            ? {
                target,
                reason,
                saveToKnowledge: decision === "approve" ? saveToKnowledge : false,
                solutionNote: solutionNote.trim() || reason.trim(),
              }
            : {}),
        }),
      });
      const payload = (await res.json()) as { code?: number; message?: string; data?: { message?: string } };
      if (!res.ok || payload.code !== 200) {
        throw new Error(payload.message || "提交失败");
      }
      const nextStatus = decision === "approve" ? "approved" : "rejected";
      onResolved(item.id, nextStatus, payload.data?.message || (decision === "approve" ? "已执行" : "已取消"));
      if (decision === "approve") {
        window.dispatchEvent(new Event("gbos2:datachange"));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={`ai-confirm-card is-${item.status}${item.riskLevel === "high" ? " is-high-risk" : ""}`}>
      <div className="ai-confirm-head">
        <ShieldCheck size={14} />
        <strong>{item.title}</strong>
        <span className={`ai-confirm-badge is-${item.status}${item.riskLevel === "high" && item.status === "pending" ? " is-high-risk" : ""}`}>
          {item.status === "pending"
            ? item.riskLevel === "high"
              ? "第二档 · 高风险待确认"
              : "第二档 · 待确认执行"
            : item.status === "approved"
              ? "已确认生效"
              : item.status === "executing" ? "正在执行"
              : item.status === "failed" ? "请核查执行结果"
              : "已取消"}
        </span>
      </div>
      <div className="ai-confirm-meta">
        <span>{isAlarmKind ? `报警类型：${item.alarmType}` : `变更类型：${item.alarmType}`}</span>
        <span>{item.impactScope || `当前状态：${ALARM_STATE_LABELS[item.currentStatus as AlarmTargetState] || item.currentStatus}`}</span>
      </div>

      {item.diff && item.diff.length > 0 && (
        <div className="ai-diff-list">
          {item.diff.map((d, idx) => (
            <div key={idx} className="ai-diff-row">
              <span className="ai-diff-field">{d.field}</span>
              <span className="ai-diff-before">{d.before}</span>
              <ArrowRight size={11} />
              <span className="ai-diff-after">{d.after}</span>
            </div>
          ))}
        </div>
      )}

      {item.items && item.items.length > 0 && (
        <div className="ai-confirm-batch-list">
          {item.items.slice(0, 8).map(sub => (
            <span key={sub.alarmId}>
              <b>{sub.vehicleName}</b> · {sub.alarmType} ({ALARM_STATE_LABELS[sub.currentStatus as AlarmTargetState] || sub.currentStatus})
            </span>
          ))}
          {item.items.length > 8 && <em>另有 {item.items.length - 8} 条同批次报警</em>}
        </div>
      )}

      {item.status === "pending" ? (
        <div className="ai-confirm-form">
          {isAlarmKind && (
            <>
              <label>
                <span>目标状态</span>
                <select
                  value={target}
                  onChange={e => setTarget(e.target.value as AlarmTargetState)}
                  disabled={submitting || (item.kind === "alarm_handling" && item.currentStatus === "PROCESSING")}
                >
                  {item.kind === "alarm_handling" && item.currentStatus === "PROCESSING" ? (
                    <option value="HANDLED">已处理 (HANDLED)</option>
                  ) : (
                    <>
                      <option value="PROCESSING">处理中 (PROCESSING)</option>
                      <option value="IGNORED">已忽略 (IGNORED)</option>
                      <option value="FALSE_POSITIVE">误报 (FALSE_POSITIVE)</option>
                    </>
                  )}
                </select>
              </label>
              <label>
                <span>处置说明</span>
                <input value={reason} onChange={e => setReason(e.target.value)} disabled={submitting} maxLength={300} />
              </label>
              <label>
                <span>经验沉淀 / 根因备忘（可选，自动写入知识库）</span>
                <input
                  value={solutionNote}
                  onChange={e => setSolutionNote(e.target.value)}
                  disabled={submitting}
                  maxLength={300}
                  placeholder="例如：更换 BMS 温度线束插接件后故障消除"
                />
              </label>
              <label className="ai-confirm-kb-check">
                <input
                  type="checkbox"
                  checked={saveToKnowledge}
                  onChange={e => setSaveToKnowledge(e.target.checked)}
                  disabled={submitting}
                />
                <span>提交闭环后自动沉淀为维修案例（经验反哺 RAG 知识库）</span>
              </label>
            </>
          )}
          {err && <p className="ai-confirm-err">{err}</p>}
          <div className="ai-confirm-btns">
            <button
              type="button"
              className="is-approve"
              onClick={() => void decide("approve")}
              disabled={submitting || (isAlarmKind && !reason.trim())}
            >
              <CheckCircle2 size={13} />
              <span>
                {submitting
                  ? "提交中…"
                  : item.items?.length
                    ? `确认批量处置 (${item.items.length}条)`
                    : item.kind === "command_dispatch"
                      ? "确认下发实车指令"
                      : "确认执行更改"}
              </span>
            </button>
            <button type="button" className="is-reject" onClick={() => void decide("reject")} disabled={submitting}>
              <XCircle size={13} />
              <span>取消</span>
            </button>
          </div>
        </div>
      ) : (
        <p className="ai-confirm-done">{item.resultMessage || (item.status === "approved" ? "已完成处置" : "已取消执行")}</p>
      )}
    </div>
  );
}

/** 右侧滑出式自带 API + 流式 ReAct + 页面上下文感知 + Hybrid RAG + 持久历史会话 AI 智能助手抽屉。 */
export function AiAssistantDrawer({
  open,
  standalone = false,
  headerExtras,
  onClose,
  navigate,
  pageContext,
  autoAskRequest,
  onConsumeAutoAsk,
  onOpenReport,
  onOpenRepair,
  onShareReply,
}: Props) {
  const [sessions, setSessions] = useState<AiSessionMeta[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [workingContext, setWorkingContext] = useState<SessionWorkingContext>({});
  const [showHistory, setShowHistory] = useState(standalone);
  const [showLlmPanel, setShowLlmPanel] = useState(false);
  const [showKnowledgePanel, setShowKnowledgePanel] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [liveStream, setLiveStream] = useState<{ text: string } | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);
  const [meta, setMeta] = useState<{ mode: string; model?: string | null; knowledgeCount: number } | null>(null);

  // 自带模型 API 配置状态
  const [canEvaluate,setCanEvaluate]=useState(false);
  const [llmConfig, setLlmConfig] = useState<MaskedLlmConfig | null>(null);
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [localOllamaAvailable, setLocalOllamaAvailable] = useState(true);
  const [configEditable, setConfigEditable] = useState(false);
  const [cfgProvider, setCfgProvider] = useState("custom");
  const [cfgBaseUrl, setCfgBaseUrl] = useState("");
  const [cfgModel, setCfgModel] = useState("");
  const [cfgFastModel, setCfgFastModel] = useState("");
  const [cfgCustomModelMode, setCfgCustomModelMode] = useState(true);
  const [cfgApiKey, setCfgApiKey] = useState("");
  const [cfgHybridEnabled, setCfgHybridEnabled] = useState(false);
  const [cfgLocalUrl, setCfgLocalUrl] = useState("http://127.0.0.1:11434/v1");
  const [cfgLocalModel, setCfgLocalModel] = useState("qwen2.5:3b");
  const [cfgBusy, setCfgBusy] = useState(false);
  const [cfgNotice, setCfgNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // 自定义知识上传面板状态
  const [customDocs, setCustomDocs] = useState<KnowledgeDoc[]>([]);
  const [sharedKnowledgeCount, setSharedKnowledgeCount] = useState<number | null>(null);
  const [knowledgeWritable, setKnowledgeWritable] = useState(false);
  const [kbSource,setKbSource]=useState("");
  const [kbFit,setKbFit]=useState<Fit>({});
  const [kbTitle, setKbTitle] = useState("");
  const [kbContent, setKbContent] = useState("");
  const [kbBusy, setKbBusy] = useState(false);
  const [kbNotice, setKbNotice] = useState("");

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const refreshMetaAndConfig = useCallback(async (signal?: AbortSignal) => {
    const [chatRes, cfgRes, kbRes] = await Promise.all([
      fetch("/api/ai/chat", { credentials: "same-origin", signal }).catch(() => null),
      fetch("/api/ai/config", { credentials: "same-origin", signal }).catch(() => null),
      fetch("/api/ai/knowledge", { credentials: "same-origin", signal }).catch(() => null),
    ]);
    if (chatRes?.ok && !signal?.aborted) {
      const payload = (await chatRes.json()) as {
        data?: { canEvaluate?:boolean; mode?: string; model?: string | null; knowledgeStats?: { total?: number } };
      };
      if (payload?.data) {
        setCanEvaluate(payload.data.canEvaluate===true);
        setMeta({
          mode: payload.data.mode === "llm" ? `自有 API (${payload.data.model || "已连接"})` : "本地 Hybrid RAG",
          model: payload.data.model,
          knowledgeCount: payload.data.knowledgeStats?.total || 0,
        });
      }
    }
    if (cfgRes?.ok && !signal?.aborted) {
      const payload = (await cfgRes.json()) as {
        data?: { config: MaskedLlmConfig; presets: PresetItem[]; editable: boolean; localOllamaAvailable?: boolean };
      };
      if (payload?.data) {
        const cfg = payload.data.config;
        const hasLocalOllama = payload.data.localOllamaAvailable !== false;
        setLlmConfig(cfg);
        setPresets(payload.data.presets || []);
        setLocalOllamaAvailable(hasLocalOllama);
        setConfigEditable(Boolean(payload.data.editable));
        setCfgHybridEnabled(Boolean(cfg.hybridEnabled));
        setCfgLocalUrl(cfg.localTierUrl || "http://127.0.0.1:11434/v1");
        setCfgLocalModel(cfg.localTierModel || "qwen2.5:3b");
        if (cfg.configured || (cfg.disconnected && (cfg.baseUrl || cfg.model || cfg.maskedKey))) {
          const loadedModel = cfg.model || "";
          setCfgProvider(cfg.provider || "custom");
          setCfgBaseUrl(cfg.baseUrl || "");
          setCfgModel(loadedModel);
          setCfgFastModel(cfg.fastModel || loadedModel);
          setCfgCustomModelMode(cfg.provider === "custom" || !QUICK_MODELS.some(m => m.value === loadedModel));
        } else {
          setCfgProvider("custom");
          setCfgBaseUrl("");
          setCfgModel("");
          setCfgFastModel("");
          setCfgCustomModelMode(true);
        }
        // 打开抽屉时若使用本地 Ollama 或开启端云路由，后台静默预热显存
        if (
          hasLocalOllama &&
          cfg.configured &&
          (cfg.hybridEnabled || /127\.0\.0\.1:11434|localhost:11434/i.test(cfg.baseUrl || ""))
        ) {
          void fetch("/api/ai/config", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "warmup",
              localTierUrl: cfg.hybridEnabled ? cfg.localTierUrl : cfg.baseUrl,
              localTierModel: cfg.hybridEnabled ? cfg.localTierModel : cfg.model,
            }),
            signal,
          }).catch(() => {});
        }
      }
    }
    if (kbRes?.ok && !signal?.aborted) {
      const payload = (await kbRes.json()) as {
        data?: { writable?: boolean; customDocs?: KnowledgeDoc[]; stats?: { custom?: number } };
      };
      if (payload?.data) {
        setCustomDocs(payload.data.customDocs || []);
        setSharedKnowledgeCount(payload.data.stats?.custom ?? null);
        setKnowledgeWritable(payload.data.writable === true);
      }
    }
  }, []);

  const refreshSessions = useCallback(async (query?: string, signal?: AbortSignal) => {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    const res = await fetch(`/api/ai/sessions${qs}`, { credentials: "same-origin", signal });
    if (!res.ok) return [];
    const payload = (await res.json()) as { code?: number; data?: { sessions?: AiSessionMeta[] } };
    const list = payload.data?.sessions || [];
    if (!signal?.aborted) setSessions(list);
    return list;
  }, []);

  const loadSession = useCallback(async (sessionId: string, signal?: AbortSignal) => {
    setLoadingSession(true);
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
        credentials: "same-origin",
        signal,
      });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        code?: number;
        data?: { session: AiSessionMeta; messages: StoredChatMessage[] };
      };
      if (payload.code === 200 && payload.data && !signal?.aborted) {
        setActiveSessionId(payload.data.session.id);
        setWorkingContext(payload.data.session.workingContext || {});
        const loaded: ChatMessage[] = payload.data.messages.map(m => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          mode: m.mode,
          model: m.model,
          routedTier: m.routedTier,
          toolTrace: m.toolTrace,
          actions: m.actions as AgentAction[] | undefined,
          citations: m.citations,
          confirmations: m.confirmations,
          autoExecutions: m.autoExecutions,
          evidence:m.evidence,widgets: m.widgets,
          reportPayload: m.reportPayload as VehicleProfileReport | undefined,
          usage: m.usage,
          feedback: m.feedback,
        }));
        setMessages(loaded.length ? [WELCOME_MESSAGE, ...loaded] : [WELCOME_MESSAGE]);
      }
    } finally {
      if (!signal?.aborted) setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      setActiveSessionId(null);
      setWorkingContext({});
      setMessages([WELCOME_MESSAGE]);
      setLiveStream(null);
      setEditingId(null);
    });
    void refreshMetaAndConfig(controller.signal);
    void refreshSessions(undefined, controller.signal);
    return () => controller.abort();
  }, [open, refreshMetaAndConfig, refreshSessions]);

  useEffect(() => {
    if (!open) return;
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, liveStream, open]);

  useEffect(() => {
    if (!open || standalone) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [open, onClose, standalone]);

  function startNewSession() {
    streamAbortRef.current?.abort();
    setActiveSessionId(null);
    setWorkingContext({});
    setMessages([WELCOME_MESSAGE]);
    setLiveStream(null);
    setEditingId(null);
  }

  function stopStreaming() {
    streamAbortRef.current?.abort();
  }

  async function togglePinSession(session: AiSessionMeta) {
    const res = await fetch(`/api/ai/sessions/${encodeURIComponent(session.id)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !session.pinned }),
    });
    if (res.ok) await refreshSessions(historySearch);
  }

  async function saveRenameSession(sessionId: string) {
    const clean = editingTitle.trim();
    setEditingId(null);
    if (!clean) return;
    const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: clean }),
    });
    if (res.ok) await refreshSessions(historySearch);
  }

  async function removeSession(sessionId: string) {
    const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      const next = await refreshSessions(historySearch);
      if (activeSessionId === sessionId) {
        if (next.length > 0) void loadSession(next[0].id);
        else {
          setActiveSessionId(null);
          setWorkingContext({});
          setMessages([WELCOME_MESSAGE]);
        }
      }
    }
  }

  async function clearContextAnchor() {
    setWorkingContext({});
    if (!activeSessionId) return;
    const res = await fetch(`/api/ai/sessions/${encodeURIComponent(activeSessionId)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearContext: true }),
    });
    if (res.ok) await refreshSessions(historySearch);
  }

  async function runCompactAction() {
    if (!activeSessionId || sending) return;
    await send("/compact");
  }

  async function submitFeedback(messageId: string, feedback: "up" | "down") {
    setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, feedback } : m)));
    if (!activeSessionId) return;
    await fetch(`/api/ai/sessions/${encodeURIComponent(activeSessionId)}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "feedback", messageId, feedback }),
    }).catch(() => {});
  }

  async function handleUploadKnowledge() {
    if (!kbContent.trim() || kbBusy) return;
    setKbBusy(true);
    setKbNotice("");
    try {
      const res = await fetch("/api/ai/knowledge", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: kbTitle.trim() || "维保/协议补充资料",
          source: kbSource.trim()||"用户上传知识",fit:kbFit,
          category: "custom",
          content: kbContent,
        }),
      });
      const payload = (await res.json()) as {
        code?: number;
        message?: string;
        data?: { addedCount?: number; customDocs?: KnowledgeDoc[]; stats?: { total?: number } };
      };
      if (!res.ok || payload.code !== 200) throw new Error(payload.message || "入库失败");
      setCustomDocs(payload.data?.customDocs || []);
      setKbTitle("");setKbSource("");setKbFit({});
      setKbContent("");
      setKbNotice(`已切片入库 ${payload.data?.addedCount ?? 1} 条知识！`);
      void refreshMetaAndConfig();
    } catch (err) {
      setKbNotice(err instanceof Error ? err.message : "上传失败");
    } finally {
      setKbBusy(false);
    }
  }

  async function handleDeleteKnowledge(id: string) {
    const res = await fetch(`/api/ai/knowledge?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (res.ok) {
      const payload = (await res.json()) as { data?: { customDocs?: KnowledgeDoc[] } };
      setCustomDocs(payload.data?.customDocs || []);
      void refreshMetaAndConfig();
    }
  }

  async function handleConfigAction(action: "save" | "test" | "disconnect" | "clear" | "warmup") {
    setCfgBusy(true);
    setCfgNotice(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          provider: cfgProvider,
          baseUrl: cfgBaseUrl,
          model: cfgModel,
          fastModel: cfgFastModel,
          apiKey: cfgApiKey || undefined,
          hybridEnabled: localOllamaAvailable ? cfgHybridEnabled : false,
          localTierUrl: action === "warmup" && !cfgHybridEnabled ? cfgBaseUrl : cfgLocalUrl,
          localTierModel: action === "warmup" && !cfgHybridEnabled ? cfgModel : cfgLocalModel,
        }),
      });
      const payload = (await res.json()) as {
        code?: number;
        message?: string;
        data?: {
          config?: MaskedLlmConfig;
          warmup?: { ok: boolean; model: string; loadMs: number; error?: string };
          testResult?: { ok: boolean; latencyMs: number; model: string; replyPreview?: string; error?: string };
        };
      };
      if (!res.ok || payload.code !== 200) {
        throw new Error(payload.message || "操作失败");
      }
      if (action === "warmup" && payload.data?.warmup) {
        const w = payload.data.warmup;
        setCfgNotice(
          w.ok
            ? { ok: true, text: `已将 ${w.model} 预热至本机显存（耗时 ${w.loadMs}ms，保活 10 分钟）` }
            : { ok: false, text: `本机 Ollama 预热失败：${w.error || "请检查 11434 端口是否运行"}` },
        );
      } else if (action === "test" && payload.data?.testResult) {
        const t = payload.data.testResult;
        if (t.ok) {
          setCfgApiKey("");
          await refreshMetaAndConfig();
          setCfgNotice({
            ok: true,
            text: `连通成功并已自动记忆配置！模型 ${t.model} 延迟 ${t.latencyMs}ms（回复：${t.replyPreview}）`,
          });
        } else {
          setCfgNotice({ ok: false, text: `连通失败：${t.error}` });
        }
      } else {
        setCfgApiKey("");
        await refreshMetaAndConfig();
        setCfgNotice({
          ok: true,
          text:
            action === "disconnect"
              ? "已断开云端大模型连接，已切回本地 Hybrid RAG 模式"
              : action === "clear"
                ? "已彻底清除保存的密钥并切回本地 Hybrid RAG 模式"
                : "自带 API 配置已保存并立即生效！",
        });
      }
    } catch (err) {
      setCfgNotice({ ok: false, text: err instanceof Error ? err.message : "操作失败" });
    } finally {
      setCfgBusy(false);
    }
  }

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: clean };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setSending(true);
    setLiveStream({ text: "" });
    const controller = new AbortController();
    streamAbortRef.current = controller;
    let partialAccum = "";

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          sessionId: activeSessionId || undefined,
          prompt: clean,
          stream: true,
          uiContext: pageContext,
        }),
        signal: controller.signal,
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok && !contentType.includes("text/event-stream")) {
        const errBody = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(errBody.message || `请求失败 (${response.status})`);
      }

      if (!contentType.includes("text/event-stream") || !response.body) {
        const payload = (await response.json()) as {
          code?: number;
          message?: string;
          data?: {
            mode?: "llm" | "local-rag";
            model?: string;
            routedTier?: "local" | "cloud";
            reply: string;
            toolTrace?: { tool: string; summary: string }[];
            actions?: AgentAction[];
            citations?: Citation[];
            confirmations?: PendingConfirmation[];
            autoExecutions?: AutoExecutedAction[];
            evidence?: Evidence; widgets?: AgentInlineWidget[];
            reportPayload?: VehicleProfileReport;
            updatedContext?: SessionWorkingContext;
            usage?: StoredTokenUsage;
            session?: AiSessionMeta;
            assistantMessage?: StoredChatMessage;
          };
        };
        if (!response.ok || payload.code !== 200 || !payload.data) {
          throw new Error(payload.message || "请求失败");
        }
        if (payload.data.session?.id) setActiveSessionId(payload.data.session.id);
        if (payload.data.updatedContext) setWorkingContext(payload.data.updatedContext);
        setMessages(prev => [
          ...prev,
          {
            id: payload.data!.assistantMessage?.id || `${Date.now()}-bot`,
            role: "assistant",
            mode: payload.data!.mode,
            model: payload.data!.model,
            routedTier: payload.data!.routedTier,
            content: payload.data!.reply,
            createdAt: payload.data!.assistantMessage?.createdAt,
            toolTrace: payload.data!.toolTrace,
            actions: payload.data!.actions,
            citations: payload.data!.citations,
            confirmations: payload.data!.confirmations,
            autoExecutions: payload.data!.autoExecutions,
            evidence:payload.data!.evidence,widgets: payload.data!.widgets,
            reportPayload: payload.data!.reportPayload,
            usage: payload.data!.usage,
          },
        ]);
        if (payload.data!.autoExecutions?.length) {
          window.dispatchEvent(new Event("gbos2:datachange"));
        }
        void refreshSessions(historySearch);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleEventBlock = (block: string) => {
        const lines = block.split(/\r?\n/);
        let evtName = "message";
        const dataLines: string[] = [];
        for (const l of lines) {
          if (l.startsWith("event:")) evtName = l.slice(6).trim();
          else if (l.startsWith("data:")) dataLines.push(l.slice(5).trim());
        }
        if (!dataLines.length) return;
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
        } catch {
          return;
        }

        if (evtName === "meta") {
          const s = data.session as AiSessionMeta | undefined;
          if (s?.id) setActiveSessionId(s.id);
        } else if (evtName === "stage" && data.resetText === true) {
          partialAccum = "";
          setLiveStream({ text: "" });
        } else if (evtName === "delta") {
          const chunk = String(data.text || "");
          partialAccum += chunk;
          setLiveStream(prev => ({ text: (prev?.text || "") + chunk }));
        } else if (evtName === "error") {
          throw new Error(String(data.message || "流式处理中断"));
        } else if (evtName === "done") {
          const doneSession = data.session as AiSessionMeta | undefined;
          const doneCtx = data.updatedContext as SessionWorkingContext | undefined;
          const assistantMessage = data.assistantMessage as StoredChatMessage | undefined;
          if (doneSession?.id) setActiveSessionId(doneSession.id);
          if (doneCtx) setWorkingContext(doneCtx);
          setMessages(prev => [
            ...prev,
            {
              id: assistantMessage?.id || `${Date.now()}-bot`,
              role: "assistant",
              mode: (data.mode as "llm" | "local-rag") || undefined,
              model: (data.model as string | undefined) || assistantMessage?.model,
              routedTier: (data.routedTier as "local" | "cloud" | undefined) || assistantMessage?.routedTier,
              content: String(data.reply || ""),
              createdAt: assistantMessage?.createdAt,
              toolTrace: (data.toolTrace as { tool: string; summary: string }[]) || [],
              actions: (data.actions as AgentAction[]) || [],
              citations: (data.citations as Citation[]) || [],
              confirmations: (data.confirmations as PendingConfirmation[]) || [],
              autoExecutions: (data.autoExecutions as AutoExecutedAction[]) || [],
              evidence:assistantMessage?.evidence || data.evidence as Evidence|undefined,
              widgets: (data.widgets as AgentInlineWidget[] | undefined) || assistantMessage?.widgets,
              reportPayload: data.reportPayload as VehicleProfileReport | undefined,
              usage: (data.usage as StoredTokenUsage | undefined) || assistantMessage?.usage,
            },
          ]);
          if (Array.isArray(data.autoExecutions) && data.autoExecutions.length > 0) {
            window.dispatchEvent(new Event("gbos2:datachange"));
          }
          void refreshSessions(historySearch);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() || "";
        for (const block of blocks) {
          if (block.trim()) handleEventBlock(block);
        }
      }
      if (buffer.trim()) handleEventBlock(buffer);
    } catch (err) {
      if (controller.signal.aborted) {
        setMessages(prev => [
          ...prev,
          {
            id: `${Date.now()}-stop`,
            role: "assistant",
            content: partialAccum ? `${partialAccum}\n\n*(已手动停止继续输出)*` : "*(已手动停止生成)*",
          },
        ]);
      } else {
        setMessages(prev => [
          ...prev,
          {
            id: `${Date.now()}-err`,
            role: "assistant",
            content: `处理失败：${err instanceof Error ? err.message : "网络或权限异常"}`,
          },
        ]);
      }
    } finally {
      streamAbortRef.current = null;
      setLiveStream(null);
      setSending(false);
    }
  }

  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(() => {
    if (!open || !autoAskRequest?.text) return;
    const reqText = autoAskRequest.text;
    const timer = window.setTimeout(() => {
      onConsumeAutoAsk?.();
      void sendRef.current(reqText);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, autoAskRequest, onConsumeAutoAsk]);

  function handleAction(action: AgentAction, reportPayload?: VehicleProfileReport) {
    if(action.type==="navigate"&&action.path?.startsWith("/signal-analysis?")){window.open(action.path,"_blank","noopener,noreferrer");return;}
    if (action.type === "focus_vehicle" && action.vehicleId) {
      if (standalone) {
        navigate(action.path || "/index", { vehicleId: action.vehicleId, plateNo: action.plateNo });
        return;
      }
      window.dispatchEvent(
        new CustomEvent("gbos2:focusvehicle", {
          detail: { vehicleId: action.vehicleId, plateNo: action.plateNo || action.vehicleId },
        }),
      );
      if (action.path) navigate(action.path);
      onClose?.();
    } else if (action.type === "navigate" && action.path) {
      navigate(action.path, { vehicleId: action.vehicleId, plateNo: action.plateNo, from: action.from, to: action.to });
      if (!standalone) onClose?.();
    } else if (action.type === "open_report") {
      onOpenReport({
        vehicleId: action.vehicleId,
        from: action.from,
        to: action.to,
        report: reportPayload,
      });
    }
  }

  function handleResolveConfirmation(confirmationId: string, status: "approved" | "rejected", resultMessage: string) {
    setMessages(prev =>
      prev.map(msg =>
        msg.confirmations?.some(c => c.id === confirmationId)
          ? {
              ...msg,
              confirmations: msg.confirmations.map(c =>
                c.id === confirmationId ? { ...c, status, resultMessage } : c,
              ),
            }
          : msg,
      ),
    );
  }

  const hasContextAnchors = Boolean(
    pageContext?.plateNo ||
      workingContext.lastVehicleName ||
      workingContext.lastVehicleId ||
      workingContext.lastSubsystem ||
      workingContext.lastFaultCode ||
      workingContext.rollingSummary ||
      (workingContext.lastFrom && workingContext.lastTo),
  );

  if (!open) return null;

  const Shell = standalone ? "main" : "aside";
  const threadTitle = sessions.find(session => session.id === activeSessionId)?.title;
  const sessionGroups = [
    { title: "置顶", items: sessions.filter(session => session.pinned) },
    { title: "最近", items: sessions.filter(session => !session.pinned) },
  ];
  return (
    <div className={standalone ? "ai-chat-page" : "ai-drawer-backdrop"} onClick={standalone ? undefined : e => e.target === e.currentTarget && onClose?.()}>
      <Shell className={`ai-drawer${showHistory ? " is-wide" : ""}`} role={standalone ? undefined : "dialog"} aria-label="AI 智能助手">
        <header className="ai-drawer-header">
          <div className="ai-drawer-head-top">
            <div className="ai-drawer-title">
              <Bot size={18} />
              <div>
                <h2>{standalone ? threadTitle || "G-BOS AI 对话" : "AI 智能助手"}</h2>
                <small>
                  <Cpu size={12} />
                  <span>{meta ? `知识库总计 ${meta.knowledgeCount} 条` : "车辆查询与知识库"}</span>
                </small>
              </div>
            </div>
            {standalone ? <a className="ai-chat-back" href="/index">返回工作台 <ArrowRight size={14} /></a> :
              <button type="button" className="ai-head-close" aria-label="关闭助手" onClick={onClose}><X size={18} /></button>}
          </div>

          <div className="ai-drawer-head-actions">
            {canEvaluate&&<><CaseLibrary/><AiEvaluation/></>}
            <button
              type="button"
              className={`ai-head-btn${showLlmPanel ? " is-active" : ""}${llmConfig?.configured ? " is-connected" : ""}`}
              onClick={() => {
                setShowLlmPanel(v => !v);
                setShowKnowledgePanel(false);
              }}
              title="填入或切换你自己的大模型 API Key"
            >
              <KeyRound size={13} />
              <span>{llmConfig?.configured ? llmConfig.model : "模型接入"}</span>
            </button>
            {llmConfig?.configured && configEditable && (
              <button
                type="button"
                className="ai-head-btn is-disconnect"
                onClick={() => void handleConfigAction("disconnect")}
                disabled={cfgBusy}
                title="断开云端 API 连接，切回本地 Hybrid RAG"
              >
                <Unplug size={13} />
                <span>断开</span>
              </button>
            )}
            <button
              type="button"
              className={`ai-head-btn${showKnowledgePanel ? " is-active" : ""}`}
              onClick={() => {
                setShowKnowledgePanel(v => !v);
                setShowLlmPanel(false);
              }}
              title="上传自定义维修手册、协议或故障表到 RAG 知识库"
            >
              <BookPlus size={13} />
              <span>企业资料{sharedKnowledgeCount !== null ? ` (${sharedKnowledgeCount} 条)` : ""}</span>
            </button>
            <button
              type="button"
              className={`ai-head-btn${showHistory ? " is-active" : ""}`}
              onClick={() => {
                const next = !showHistory;
                setShowHistory(next);
                if (next) void refreshSessions(historySearch);
              }}
              title="查看历史会话记录"
            >
              <History size={14} />
              <span>历史 ({sessions.length})</span>
            </button>
            {!standalone && <button type="button" className="ai-head-btn" onClick={() => startNewSession()} title="开启新对话">
              <MessageSquarePlus size={14} />
              <span>新对话</span>
            </button>}
            {headerExtras}
          </div>
        </header>

        {/* 自带大模型 API 配置面板 */}
        {showLlmPanel && (
          <section className="ai-llm-panel">
            <div className="ai-llm-panel-head">
              <strong>自带大模型 API 接入（云平台不提供内置 API）</strong>
              <small>
                当前状态：
                {llmConfig?.configured
                  ? `已启用 (${llmConfig.model} · 密钥 ${llmConfig.maskedKey})`
                  : llmConfig?.disconnected && (llmConfig.baseUrl || llmConfig.maskedKey)
                    ? `已断开（已记忆 ${llmConfig.model || llmConfig.baseUrl}${llmConfig.maskedKey ? ` · 密钥 ${llmConfig.maskedKey}` : ""}，当前使用本地 Hybrid RAG）`
                    : "未连接，当前使用本地 Hybrid RAG"}
              </small>
            </div>

            {presets.filter(p => localOllamaAvailable || p.id !== "ollama").length > 0 && (
              <div className="ai-llm-presets">
                {presets
                  .filter(p => localOllamaAvailable || p.id !== "ollama")
                  .map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={cfgProvider === p.id ? "is-selected" : ""}
                    disabled={!configEditable || cfgBusy}
                    onClick={() => {
                      setCfgProvider(p.id);
                      if (p.id === "custom") {
                        setCfgCustomModelMode(true);
                        if (llmConfig?.provider === "custom" && llmConfig.baseUrl) {
                          setCfgBaseUrl(llmConfig.baseUrl);
                          setCfgModel(llmConfig.model);
                          setCfgFastModel(llmConfig.fastModel);
                        } else {
                          setCfgBaseUrl("");
                          setCfgModel("");
                          setCfgFastModel("");
                        }
                        setCfgApiKey("");
                      } else {
                        setCfgBaseUrl(p.baseUrl);
                        setCfgModel(p.model);
                        setCfgFastModel(p.fastModel);
                        setCfgCustomModelMode(!QUICK_MODELS.some(item => item.value === p.model));
                        if (p.id === "ollama") {
                          setCfgApiKey("ollama");
                        }
                      }
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            <div className="ai-llm-form">
              <label>
                <span>Base URL（填「OpenAI 兼容地址」，含 `/v1`）</span>
                <input
                  value={cfgBaseUrl}
                  onChange={e => {
                    setCfgBaseUrl(e.target.value);
                    setCfgProvider("custom");
                  }}
                  disabled={!configEditable || cfgBusy}
                  placeholder="https://ws-xxx.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
                />
              </label>
              <label>
                <span>主推理模型（可选常用或自定义）</span>
                <div className="ai-llm-model-select">
                  <select
                    value={cfgCustomModelMode || !QUICK_MODELS.some(m => m.value === cfgModel) ? "__custom__" : cfgModel}
                    disabled={!configEditable || cfgBusy}
                    onChange={e => {
                      const val = e.target.value;
                      if (val === "__custom__") {
                        setCfgCustomModelMode(true);
                        setCfgProvider("custom");
                        if (QUICK_MODELS.some(m => m.value === cfgModel)) setCfgModel("");
                      } else {
                        setCfgCustomModelMode(false);
                        setCfgModel(val);
                        if (!cfgFastModel || QUICK_MODELS.some(m => m.value === cfgFastModel)) {
                          setCfgFastModel(val);
                        }
                      }
                    }}
                  >
                    {QUICK_MODELS.map(m => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                    <option value="__custom__">自定义模型名称…</option>
                  </select>
                  {(cfgCustomModelMode || !QUICK_MODELS.some(m => m.value === cfgModel)) && (
                    <input
                      value={cfgModel}
                      onChange={e => {
                        setCfgModel(e.target.value);
                        setCfgProvider("custom");
                      }}
                      disabled={!configEditable || cfgBusy}
                      placeholder="输入模型 ID，如 qwen3.8-flash"
                    />
                  )}
                </div>
              </label>
              <label>
                <span>轻量摘要模型（/compact 压缩）</span>
                <input
                  value={cfgFastModel}
                  onChange={e => setCfgFastModel(e.target.value)}
                  disabled={!configEditable || cfgBusy}
                  placeholder="留空则与主模型相同"
                />
              </label>
              <label>
                <span>API Key（初始留空，测试成功自动记忆）</span>
                <input
                  type="password"
                  value={cfgApiKey}
                  onChange={e => setCfgApiKey(e.target.value)}
                  disabled={!configEditable || cfgBusy}
                  placeholder={
                    cfgProvider === "ollama"
                      ? "本地 Ollama 无需真实密钥（可填 ollama 或留空）"
                      : cfgProvider === "custom" && !cfgApiKey && llmConfig?.provider !== "custom"
                        ? "请输入自定义 API Key"
                        : llmConfig?.maskedKey
                          ? `已记忆密钥 ${llmConfig.maskedKey}（留空保持不变）`
                          : "请输入 API Key"
                  }
                />
              </label>
            </div>

            {!/127\.0\.0\.1:11434|localhost:11434/i.test(cfgBaseUrl) && (
              <div className="ai-hybrid-row">
                {localOllamaAvailable ? (
                  <>
                    <label className="ai-hybrid-toggle">
                      <input
                        type="checkbox"
                        checked={cfgHybridEnabled}
                        onChange={e => setCfgHybridEnabled(e.target.checked)}
                        disabled={!configEditable || cfgBusy}
                      />
                      <span>端云协同混合路由：简单查车/维保走本机 Ollama GPU，复杂冻结帧与报告自动交由云端</span>
                    </label>
                    {cfgHybridEnabled && (
                      <div className="ai-hybrid-inputs">
                        <input
                          value={cfgLocalUrl}
                          onChange={e => setCfgLocalUrl(e.target.value)}
                          disabled={!configEditable || cfgBusy}
                          placeholder="http://127.0.0.1:11434/v1"
                        />
                        <input
                          value={cfgLocalModel}
                          onChange={e => setCfgLocalModel(e.target.value)}
                          disabled={!configEditable || cfgBusy}
                          placeholder="qwen2.5:3b"
                        />
                        <button type="button" onClick={() => void handleConfigAction("warmup")} disabled={cfgBusy}>
                          预热显存
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <small>
                    当前为云端部署，服务端无法直接访问本机 127.0.0.1:11434 的 Ollama；如需端云协同或本机 GPU 预热，请使用本地工作台。
                  </small>
                )}
              </div>
            )}

            {cfgNotice && (
              <p className={`ai-llm-notice ${cfgNotice.ok ? "is-ok" : "is-err"}`}>{cfgNotice.text}</p>
            )}

            <div className="ai-llm-actions">
              {configEditable ? (
                <>
                  <button type="button" onClick={() => void handleConfigAction("test")} disabled={cfgBusy}>
                    测试连通性
                  </button>
                  <button type="button" className="is-primary" onClick={() => void handleConfigAction("save")} disabled={cfgBusy}>
                    {!llmConfig?.configured && llmConfig?.disconnected && llmConfig.maskedKey ? "重新连接并启用" : "保存并启用"}
                  </button>
                  {llmConfig?.configured && (
                    <button type="button" className="is-danger" onClick={() => void handleConfigAction("disconnect")} disabled={cfgBusy}>
                      断开连接
                    </button>
                  )}
                  {(llmConfig?.source === "tenant-file" || llmConfig?.disconnected) && (
                    <button type="button" className="is-danger" onClick={() => void handleConfigAction("clear")} disabled={cfgBusy}>
                      清除密钥
                    </button>
                  )}
                </>
              ) : (
                <small>请先登录平台账号后再配置你自己的 API 密钥。</small>
              )}
            </div>
          </section>
        )}

        {/* 自定义知识库上传管理面板 */}
        {showKnowledgePanel && (
          <section className="ai-llm-panel">
            <div className="ai-llm-panel-head">
              <strong>企业共享知识库</strong>
              <small>PDF · XLSX · DOCX · TXT · MD · CSV · JSON</small>
            </div>
            <p>资料入库后保存在平台服务器，供本企业账号的 AI 检索引用。入库只处理文本和检索索引。启用外部模型时，问题和命中的片段可能发送给已配置的模型服务。</p>
            {knowledgeWritable && <>
            <VehicleVersions/>
            <div className="ai-kb-upload-row">
              <input
                value={kbTitle}
                onChange={e => setKbTitle(e.target.value)}
                placeholder="文档标题（SOP｜车型｜协议版本｜子系统｜故障码）"
              />
              <label className="ai-kb-file-btn">
                <Upload size={12} />
                <span>导入技术资料</span>
                <input
                  type="file"
                  disabled={kbBusy} accept=".txt,.md,.csv,.json,.pdf,.xlsx,.docx"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    e.target.value="";
                    setKbBusy(true);setKbContent("");setKbNotice("正在本机解析…");
                    void import("./protocol-import").then(m=>m.parseProtocol(file)).then(({text,blank})=>{
                      setKbTitle(file.name.replace(/\.[^.]+$/, ""));setKbSource(file.name);
                      setKbFit(metadata({},file.name));setKbContent(text);
                      setKbNotice("已解析 "+text.length+" 字符"+(blank?"，"+blank+" 页未提取到文字":"")+"，请核对来源和版本后入库");
                    }).catch(e=>setKbNotice(e.message||"解析失败")).finally(()=>setKbBusy(false));
                  }}
                />
              </label>
            </div>
            <div className="ai-kb-upload-row"><input aria-label="资料来源" placeholder="原文件名或资料来源" value={kbSource} onChange={e=>setKbSource(e.target.value)}/></div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
            {keys.map((k,i)=><label className="ai-kb-upload-row" key={k}>
              {["适用车型","控制器","固件版本","协议版本"][i]}
              <input style={{minWidth:0}} maxLength={80} placeholder={["如 WSD5351R1EV","VCU / MCU / BMS","未指定","未指定"][i]} value={kbFit[k]||""} onChange={e=>setKbFit({...kbFit,[k]:e.target.value})}/>
            </label>)}</div>
            <textarea
              className="ai-kb-textarea"
              rows={3}
              value={kbContent}
              onChange={e => setKbContent(e.target.value)}
              placeholder="在此粘贴维修案例、故障代码补充定义或操作流程…"
            />
            {kbNotice && <p className="ai-llm-notice is-ok">{kbNotice}</p>}
            <div className="ai-llm-actions">
              <button type="button" className="is-primary" onClick={() => void handleUploadKnowledge()} disabled={!knowledgeWritable || kbBusy || !kbContent.trim()}>
                {kbBusy ? "入库中…" : "切片写入 RAG 知识库"}
              </button>
            </div>
            </>}
            {customDocs.length > 0 && (
              <div className="ai-kb-list">
                {customDocs.slice(0, 8).map(doc => (
                  <div key={doc.id}>
                    <span>{doc.title}<ProtocolSource id={doc.id}/></span>
                    {knowledgeWritable && <button type="button" onClick={() => void handleDeleteKnowledge(doc.id)} title="删除该切片">
                      <Trash2 size={12} />
                    </button>}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="ai-drawer-workspace">
          {showHistory && (
            <aside className="ai-history-rail" aria-label="历史会话列表">
              {standalone && <div className="ai-chat-sidebar-head">
                <h2>会话</h2>
                <button type="button" className="ai-chat-new" onClick={startNewSession}><MessageSquarePlus size={16} /> 新对话</button>
              </div>}
              <div className="ai-history-search">
                <Search size={13} />
                <input
                  aria-label="搜索会话"
                  value={historySearch}
                  onChange={e => {
                    const val = e.target.value;
                    setHistorySearch(val);
                    void refreshSessions(val);
                  }}
                  placeholder="搜标题 / 车牌 / 故障码…"
                />
              </div>

              <div className="ai-history-list">
                {sessions.length === 0 && <p className="ai-history-empty">{historySearch.trim() ? "没有匹配的会话" : "暂无会话"}</p>}
                {sessionGroups.filter(group => group.items.length).map(group => <section className="ai-history-group" key={group.title} aria-label={group.title}>
                  <h3>{group.title}</h3>
                  {group.items.map(s => {
                    const isActive = s.id === activeSessionId;
                    const isEditing = editingId === s.id;
                    return (
                      <div key={s.id} className={`ai-history-item${isActive ? " is-active" : ""}`}>
                        {isEditing ? (
                          <div className="ai-history-edit">
                            <input
                              aria-label="会话标题"
                              value={editingTitle}
                              onChange={e => setEditingTitle(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === "Enter") void saveRenameSession(s.id);
                                if (e.key === "Escape") setEditingId(null);
                              }}
                              autoFocus
                            />
                            <button type="button" onClick={() => void saveRenameSession(s.id)} title="保存标题">
                              <Check size={13} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="ai-history-select"
                              aria-current={isActive ? "true" : undefined}
                              title={s.title}
                              onClick={() => void loadSession(s.id)}
                            >
                              <span className="ai-history-title">{s.title}</span>
                            </button>
                            <details className="ai-history-menu" name="gbos-ai-session-actions"
                              onKeyDown={e => { if (e.key === "Escape") e.currentTarget.open = false; }}>
                              <summary aria-label={`会话操作：${s.title}`} title="会话操作"><Ellipsis size={16} /></summary>
                              <div className="ai-history-menu-items">
                                <button type="button" onClick={e => {
                                  e.currentTarget.closest("details")?.removeAttribute("open");
                                  void togglePinSession(s);
                                }}><Pin size={13} /> {s.pinned ? "取消置顶" : "置顶"}</button>
                                <button type="button" onClick={() => { setEditingId(s.id); setEditingTitle(s.title); }}>
                                  <Pencil size={13} /> 重命名
                                </button>
                                <button type="button" className="is-danger" onClick={e => {
                                  e.currentTarget.closest("details")?.removeAttribute("open");
                                  if (window.confirm(`删除会话「${s.title}」？`)) void removeSession(s.id);
                                }}><Trash2 size={13} /> 删除</button>
                              </div>
                            </details>
                          </>
                        )}
                      </div>
                    );
                  })}
                </section>)}
              </div>
            </aside>
          )}

          <div className="ai-drawer-main">
            {standalone && !showHistory && <button type="button" className="ai-chat-new ai-chat-new-inline" onClick={startNewSession}>
              <MessageSquarePlus size={16} /> 新对话
            </button>}
            {hasContextAnchors && (
              <div className="ai-context-bar" title={workingContext.rollingSummary || "跨轮与当前页面自动继承的上下文锚点"}>
                <span>记忆：</span>
                {pageContext?.plateNo && !workingContext.lastVehicleName && (
                  <em title={`当前所在页面：${pageContext.routeTitle || pageContext.route}`}>
                    页面选中 {pageContext.plateNo}
                  </em>
                )}
                {(workingContext.lastVehicleName || workingContext.lastVehicleId) && (
                  <em>车辆 {workingContext.lastVehicleName || workingContext.lastVehicleId}</em>
                )}
                {workingContext.lastSubsystem && <em>{workingContext.lastSubsystem}</em>}
                {workingContext.lastFrom && workingContext.lastTo && (
                  <em>
                    {workingContext.lastFrom} ~ {workingContext.lastTo}
                  </em>
                )}
                {workingContext.lastFaultCode && <em>码 {workingContext.lastFaultCode}</em>}
                {typeof workingContext.lastPromptChars === "number" && (
                  <em title="超过 4500 字或未压缩超过 8 条时自动触发早期历史摘要压缩，保留最近 4 条原文">
                    上下文 {workingContext.lastPromptChars}/4500字
                  </em>
                )}
                {workingContext.rollingSummary && (
                  <em title={workingContext.rollingSummary}>
                    已压缩{workingContext.compactedUpToCount ? `前${workingContext.compactedUpToCount}条` : "摘要"}
                  </em>
                )}
                <div className="ai-context-ops">
                  {activeSessionId && (
                    <button type="button" onClick={() => void runCompactAction()} disabled={sending} title="手动压缩当前长上下文 (/compact)">
                      <Minimize2 size={11} />
                      <span>压缩</span>
                    </button>
                  )}
                  <button type="button" onClick={() => void clearContextAnchor()} disabled={sending} title="清空本会话上下文锚点">
                    <Eraser size={11} />
                    <span>重置</span>
                  </button>
                </div>
              </div>
            )}

            <div className="ai-drawer-prompts">
              <select aria-label="检索与诊断方式" disabled={sending} style={{padding:"5px 10px",border:"1px solid var(--v-line)",background:"var(--v-surface)",color:"inherit",borderRadius:16,fontSize:12}}
                value={input.match(/^(直接检索|假设问题检索|子问题检索|回溯问题检索|多系统联合诊断|自主诊断)：/)?.[1]||""}
                onChange={e=>{
                  const q=input.replace(/^(直接检索|假设问题检索|子问题检索|回溯问题检索|多系统联合诊断|自主诊断)：/,"");
                  setInput((e.target.value?e.target.value+"：":"")+q);
                }}>
                <option value="">自动选择</option>
                {["直接检索","假设问题检索","子问题检索","回溯问题检索","多系统联合诊断","自主诊断"].map(k=><option key={k}>{k}</option>)}
              </select>
              {messages.length <= 1 && !liveStream && QUICK_PROMPTS.map(({ label, prompt }) => (
                <button key={prompt} type="button" onClick={() => void send(prompt)} disabled={sending}>
                  <Sparkles size={12} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div ref={bodyRef} className="ai-drawer-messages" aria-busy={sending}>
              {loadingSession ? (
                <div className="ai-msg is-assistant">
                  <div className="ai-msg-bubble ai-thinking">正在恢复历史会话与上下文轨迹…</div>
                </div>
              ) : (
                messages.map(msg => (
                  <div key={msg.id} className={`ai-msg is-${msg.role}`}>
                    <div className="ai-msg-bubble">{renderAiMarkdown(msg.content)}</div>

                    {msg.role === "assistant" && msg.id !== "welcome" && (
                      <div className="ai-msg-footer">
                        <div className="ai-msg-meta-left">
                          {msg.routedTier && (
                            <span className={`ai-tier-pill is-${msg.routedTier}`}>
                              {msg.routedTier === "local" ? `本地模型 ${msg.model || ""}` : `云端模型 ${msg.model || ""}`}
                            </span>
                          )}
                          {msg.mode === "local-rag" && !msg.routedTier && <small>本地检索</small>}
                          {msg.usage?.totalTokens ? (
                            <small title={`输入 ${msg.usage.promptTokens} + 输出 ${msg.usage.completionTokens}`}>
                              消耗 {msg.usage.totalTokens} tokens
                            </small>
                          ) : null}
                        </div>
                        <div className="ai-msg-feedback">
                          {onShareReply && activeSessionId && msg.content.trim() && !sending &&
                            isAgentShareSource(activeSessionId, msg.id) && (
                            <button type="button" aria-label="分享 Agent 答复" title="分享 Agent 答复"
                              onClick={() => onShareReply({
                                kind: "agent", sessionId: activeSessionId, messageId: msg.id,
                                preview: agentSharePreview(msg.content),
                              })}>
                              <Share2 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className={msg.feedback === "up" ? "is-picked" : ""}
                            onClick={() => void submitFeedback(msg.id, "up")}
                            title="回答有帮助"
                          >
                            <ThumbsUp size={12} />
                          </button>
                          <button
                            type="button"
                            className={msg.feedback === "down" ? "is-picked is-down" : ""}
                            onClick={() => void submitFeedback(msg.id, "down")}
                            title="回答不够准确"
                          >
                            <ThumbsDown size={12} />
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.evidence&&<EvidenceCard evidence={msg.evidence}/>}
                    {msg.widgets && msg.widgets.length > 0 && (
                      <div className="ai-widgets-list">
                        {msg.widgets.map((w, idx) => (
                          <div key={idx} className="ai-widget-card">
                            <div className="ai-widget-head">
                              <strong>{w.title}</strong>
                              {w.badge && <span>{w.badge}</span>}
                            </div>
                            {w.subtitle && <p className="ai-widget-sub">{w.subtitle}</p>}
                            {w.metrics && w.metrics.length > 0 && (
                              <div className="ai-widget-metrics">
                                {w.metrics.map((m, mi) => (
                                  <div key={mi}>
                                    <small>{m.label}</small>
                                    <strong>{m.value}</strong>
                                  </div>
                                ))}
                              </div>
                            )}
                            {w.eventId && <AlarmEvidenceDetails eventId={w.eventId} />}
                            <div className="ai-widget-ops">
                              {onOpenRepair && w.eventId && <button type="button"
                                onClick={() => onOpenRepair(w.eventId!)}>查看证据与派单</button>}
                              {w.vehicleId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction({
                                      type: "focus_vehicle",
                                      label: w.plateNo || w.vehicleId || "",
                                      vehicleId: w.vehicleId,
                                      plateNo: w.plateNo,
                                      path: "/index",
                                    })
                                  }
                                >
                                  聚焦监控
                                </button>
                              )}
                              {w.path && (
                                <button
                                  type="button"
                                  onClick={() => handleAction({ type: "navigate", label: "打开模块", path: w.path })}
                                >
                                  跳转工作台
                                </button>
                              )}
                              {w.askPrompt && (
                                <button type="button" onClick={() => void send(w.askPrompt!)}>
                                  继续深挖
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.autoExecutions && msg.autoExecutions.length > 0 && (
                      <div className="ai-auto-list">
                        {msg.autoExecutions.map(ae => (
                          <AutoExecutionCard
                            key={ae.id}
                            item={ae}
                            onUndo={undoText => void send(undoText)}
                            onNavigate={path => {
                              navigate(path);
                              if (!standalone) onClose?.();
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {msg.confirmations && msg.confirmations.length > 0 && (
                      <div className="ai-confirm-list">
                        {msg.confirmations.map(cf => (
                          <ConfirmationCard
                            key={cf.id}
                            item={cf}
                            sessionId={activeSessionId}
                            onResolved={handleResolveConfirmation}
                          />
                        ))}
                      </div>
                    )}

                    {msg.actions && msg.actions.length > 0 && (
                      <div className="ai-msg-actions">
                        {msg.actions.map((action, idx) => (
                          <button key={idx} type="button" onClick={() => handleAction(action, msg.reportPayload)}>
                            {action.type === "open_report" ? <FileBarChart2 size={14} /> : <ArrowRight size={14} />}
                            <span>{action.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {msg.citations && msg.citations.length > 0 && (
                      <details className="ai-msg-citations">
                        <summary>
                          <BookOpen size={13} />
                          <span>协议与文档参考 ({msg.citations.length} 条)</span>
                        </summary>
                        <ul>
                          {msg.citations.map((c, idx) => (
                            <li key={idx}>
                              <strong>{c.title}</strong>
                              <small>{c.source} · {c.category === "navigation" ? "平台指引" : "知识库"}</small>
                              <p>{c.snippet}</p>
                              {c.partId&&<ProtocolSource id={c.partId}/>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {msg.toolTrace && msg.toolTrace.length > 0 && (
                      <details className="ai-msg-citations ai-query-details">
                        <summary><Wrench size={13} /> 分析依据 ({msg.toolTrace.length})</summary>
                        <ul>{msg.toolTrace.map((step, i) => <li key={i}>
                          <strong>{TOOL_LABELS[step.tool] || "查询记录"}</strong>
                          {step.summary && <p>{step.summary}</p>}
                        </li>)}</ul>
                      </details>
                    )}
                  </div>
                ))
              )}

              {/* 实时流式推送气泡 */}
              {liveStream && (
                <div className="ai-msg is-assistant">
                  <div className="ai-msg-bubble">
                    {liveStream.text ? renderAiMarkdown(liveStream.text) : <p className="ai-thinking" role="status">正在核查…</p>}
                  </div>
                </div>
              )}
            </div>

            <form
              className="ai-drawer-input"
              onSubmit={e => {
                e.preventDefault();
                if (sending) stopStreaming();
                else void send(input);
              }}
            >
              <textarea
                rows={2}
                aria-label="向助手提问"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="输入问题，例如“查这辆车近 7 天的待处置报警”"
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send(input);
                  }
                }}
                disabled={sending}
              />
              {sending ? (
                <button type="button" className="ai-stop-btn" onClick={() => stopStreaming()} title="停止生成" aria-label="停止生成">
                  <Square size={14} />
                </button>
              ) : (
                <button type="submit" className="primary" disabled={!input.trim()} aria-label="发送">
                  <Send size={15} />
                </button>
              )}
            </form>
          </div>
        </div>
      </Shell>
    </div>
  );
}
