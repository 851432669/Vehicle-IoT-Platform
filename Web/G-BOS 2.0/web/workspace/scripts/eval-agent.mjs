#!/usr/bin/env node
/**
 * G-BOS AI Agent & Report 自动化回归评测脚本：
 * 1. 验证断开连接配置记忆、经验反哺 RAG 写入与检索、图文报告缓存与 JSON 容错提取；
 * 2. 提取真实 agent.ts 的工具集与 TOOL_INTENT_RULES 校验动态裁剪覆盖率；
 * 3. 若本机 Ollama (127.0.0.1:11434) 在线，对比「全量 14 工具 vs 动态意图裁剪」的实测准确率与 Prompt Token 开销。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier)) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const EVAL_CASES = [
  { id: "c01_search", prompt: "帮我查一下 粤B88210 当前在线状态和电量", expectedTools: ["search_vehicles"], plate: "粤B88210" },
  { id: "c02_battery", prompt: "看看 粤B88210 动力电池子系统信号与故障码", expectedTools: ["inspect_subsystem_signals"] },
  { id: "c03_freeze", prompt: "请做一下 粤B88210 故障前后10分钟跨子系统冻结帧因果分析", expectedTools: ["correlate_fault_freeze_frame"] },
  { id: "c04_brief", prompt: "生成今日车队风险巡检晨报", expectedTools: ["generate_daily_risk_brief"] },
  { id: "c05_maint", prompt: "查一下近期有哪些车辆维保到期或年检提醒", expectedTools: ["query_maintenance_reminders"] },
  { id: "c06_energy", prompt: "查看近7天百公里能耗和充电记录统计", expectedTools: ["query_energy_charging"] },
  { id: "c07_fence", prompt: "查一下电子围栏列表和远程指令下发日志", expectedTools: ["query_fences_commands"] },
  { id: "c08_alarm", prompt: "批量忽略 粤B88210 的超速误报报警", expectedTools: ["propose_batch_alarm_handling", "propose_alarm_handling"] },
  { id: "c09_nav", prompt: "历史回放页面在哪里打开？", expectedTools: ["navigate_workspace", "search_knowledge"] },
  { id: "c10_proto", prompt: "0x0CFF3E27 是什么报文？驱动电机过压怎么定义", expectedTools: ["search_knowledge", "inspect_subsystem_signals"] },
];

async function runCoreAssertions() {
  const { saveLlmConfig, disconnectLlmConfig, getMaskedLlmConfig, clearLlmConfig } = await import(
    "../src/server/ai/llm-config.ts"
  );
  const owner = { tenantId: "__eval__", userId: "__eval__" };
  try {
    saveLlmConfig(owner, {
      provider: "custom",
      baseUrl: "https://example.invalid/v1",
      model: "qwen-plus",
      fastModel: "qwen-turbo",
      apiKey: "sk-eval-12345678",
      hybridEnabled: true,
      localTierModel: "qwen2.5:3b",
    });
    const d = disconnectLlmConfig(owner);
    assert.equal(d.configured, false);
    assert.equal(d.disconnected, true);
    assert.equal(d.baseUrl, "https://example.invalid/v1");
    assert.equal(d.maskedKey, "sk-e****5678");
    assert.equal(d.hybridEnabled, true);
    const masked = getMaskedLlmConfig(owner);
    assert.equal(masked.baseUrl, "https://example.invalid/v1");
    assert.equal(masked.maskedKey, "sk-e****5678");
    const r = saveLlmConfig(owner, {
      provider: "custom",
      baseUrl: d.baseUrl,
      model: d.model,
      fastModel: d.fastModel,
    });
    assert.equal(r.configured, true);
    assert.equal(r.maskedKey, "sk-e****5678");
  } finally {
    clearLlmConfig(owner);
  }
  console.log("[PASS] llm-config 断开记忆与混合路由配置断言通过");

  const { appendLearnedCaseToKnowledge, listCustomKnowledgeDocs, deleteCustomKnowledgeDoc, searchKnowledge } =
    await import("../src/server/ai/rag.ts");
  const testTenant = "__eval_rag__";
  const added = appendLearnedCaseToKnowledge(testTenant, {
    vehicleName: "粤B99999",
    alarmType: "BMS采样线断线",
    targetState: "HANDLED",
    solutionNote: "复紧高压盒 B2 插件并更换 2 号温感线束后恢复",
    operator: "eval",
  });
  assert.equal(added.added, true);
  assert.ok(added.docId);
  const hits = searchKnowledge("BMS采样线断线 粤B99999 温感线束", { tenantId: testTenant, limit: 3 });
  assert.ok(hits.some(h => h.doc.id === added.docId));
  const removed = deleteCustomKnowledgeDoc(testTenant, added.docId);
  assert.equal(removed, 1);
  assert.equal(listCustomKnowledgeDocs(testTenant).length, 0);
  console.log("[PASS] rag.ts 经验案例沉淀入库与检索闭环断言通过");

  const { analyzeVehicleReport } = await import("../src/server/ai/report-analyzer.ts");
  const rep1 = await analyzeVehicleReport(
    {
      scope: "fleet",
      vehicleCount: 3,
      from: "2026-10-30",
      to: "2026-11-05",
      summary: { totalMileage: 1200, alarmsPer100Km: 1.5, healthScore: 91, healthGrade: "A" },
      prediction: { dailyAvgMileage: 171, projected7DayTotal: 1197, projected30DayMileage: 5130 },
    },
    "__eval_no_llm__",
  );
  assert.equal(rep1.mode, "expert-rag");
  assert.ok(rep1.executiveSummary.includes("91分"));
  console.log("[PASS] report-analyzer.ts 离线规则+RAG诊断兜底断言通过");
}

function loadAgentToolsAndSelector() {
  const agentSource = fs.readFileSync(path.join(rootDir, "src/server/ai/agent.ts"), "utf8");
  const toolsMatch = agentSource.match(/const OPENAI_TOOLS = (\[[\s\S]*?\n\]);/);
  const rulesMatch = agentSource.match(
    /const TOOL_INTENT_RULES:[^=]*= (\[[\s\S]*?\n\]);/,
  );
  if (!toolsMatch || !rulesMatch) {
    throw new Error("无法从 agent.ts 提取 OPENAI_TOOLS 或 TOOL_INTENT_RULES");
  }
  const openaiTools = new Function(`return ${toolsMatch[1]}`)();
  const intentRules = new Function(`return ${rulesMatch[1]}`)();

  function selectTools(prompt, isCompactModel) {
    const picked = new Set(["search_vehicles"]);
    let isComplexQuery = prompt.length > 90;
    for (const rule of intentRules) {
      if (rule.pattern.test(prompt)) {
        rule.tools.forEach(t => picked.add(t));
        if (rule.complex) isComplexQuery = true;
      }
    }
    if (picked.size <= 1) {
      if (/(所有|全部功能|全部工具|能做什么)/.test(prompt) || !isCompactModel) {
        return { tools: openaiTools, isComplexQuery };
      }
      ["query_fault_alarms", "inspect_subsystem_signals", "search_knowledge", "navigate_workspace"].forEach(t =>
        picked.add(t),
      );
    }
    const filtered = openaiTools.filter(t => picked.has(t.function.name));
    return { tools: filtered.length ? filtered : openaiTools, isComplexQuery };
  }

  return { openaiTools, selectTools };
}

async function runLiveOllamaComparison(openaiTools, selectTools) {
  let activeModel = null;
  try {
    const tagsRes = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(1500) });
    if (tagsRes.ok) {
      const data = await tagsRes.json();
      activeModel = (data.models || []).map(m => m.name).find(n => n.startsWith("qwen2.5:3b")) || null;
    }
  } catch {
    activeModel = null;
  }
  if (!activeModel) {
    console.log("[SKIP] 本机 127.0.0.1:11434 未运行 qwen2.5:3b，跳过实时推理对比");
    return;
  }

  console.log(`\n[LIVE] 开始在 ${activeModel} 上评测 ${EVAL_CASES.length} 条 G-BOS 用例（全量 14 工具 vs 动态裁剪）…`);
  let baseHit = 0;
  let prunedHit = 0;
  let basePromptTokens = 0;
  let prunedPromptTokens = 0;
  let baseMs = 0;
  let prunedMs = 0;

  async function askOne(prompt, tools) {
    const started = Date.now();
    const res = await fetch("http://127.0.0.1:11434/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer ollama" },
      body: JSON.stringify({
        model: activeModel,
        temperature: 0.1,
        messages: [
          { role: "system", content: "你是 G-BOS 车联网 AI Agent，需要查数据时必须直接调用最匹配的工具。" },
          { role: "user", content: prompt },
        ],
        tools,
        tool_choice: "auto",
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const elapsed = Date.now() - started;
    const body = await res.json();
    const toolNames = (body.choices?.[0]?.message?.tool_calls || []).map(c => c.function?.name).filter(Boolean);
    const pTokens = body.usage?.prompt_tokens || 0;
    return { elapsed, toolNames, pTokens };
  }

  for (const c of EVAL_CASES) {
    const { tools: pruned } = selectTools(c.prompt, true);
    const b = await askOne(c.prompt, openaiTools);
    const p = await askOne(c.prompt, pruned);
    const bOk = b.toolNames.some(n => c.expectedTools.includes(n));
    const pOk = p.toolNames.some(n => c.expectedTools.includes(n));
    if (bOk) baseHit++;
    if (pOk) prunedHit++;
    basePromptTokens += b.pTokens;
    prunedPromptTokens += p.pTokens;
    baseMs += b.elapsed;
    prunedMs += p.elapsed;
    console.log(
      `  ${c.id}: base[${bOk ? "OK" : "MISS"}:${b.toolNames.join(",") || "none"} ${b.pTokens}t ${b.elapsed}ms] | pruned(${pruned.length})[${pOk ? "OK" : "MISS"}:${p.toolNames.join(",") || "none"} ${p.pTokens}t ${p.elapsed}ms]`,
    );
  }

  const savedPct = basePromptTokens > 0 ? (((basePromptTokens - prunedPromptTokens) / basePromptTokens) * 100).toFixed(1) : "0";
  console.log(
    `\n[SUMMARY] 全量14工具: 准确率 ${baseHit}/${EVAL_CASES.length}, 总Prompt=${basePromptTokens}t, 总耗时=${baseMs}ms`,
  );
  console.log(
    `[SUMMARY] 动态意图裁剪: 准确率 ${prunedHit}/${EVAL_CASES.length}, 总Prompt=${prunedPromptTokens}t (节省 ${savedPct}%), 总耗时=${prunedMs}ms`,
  );
}

await runCoreAssertions();
const { openaiTools, selectTools } = loadAgentToolsAndSelector();
for (const c of EVAL_CASES) {
  const { tools } = selectTools(c.prompt, true);
  assert.ok(
    tools.some(t => c.expectedTools.includes(t.function.name)),
    `动态意图规则遗漏用例 ${c.id}: 期望 ${c.expectedTools.join("|")}`,
  );
  assert.ok(tools.length <= 7, `动态意图裁剪后工具仍过多: ${c.id} -> ${tools.length}`);
}
console.log(`[PASS] agent.ts 动态意图工具裁剪规则覆盖全部 ${EVAL_CASES.length}/${EVAL_CASES.length} 条核心用例`);
await runLiveOllamaComparison(openaiTools, selectTools);
