import test from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { canManageAiKnowledge } from "../src/lib/ai-action-policy.ts";
import {
  allowedModelBaseUrl, getMaskedLlmConfig, isLocalOllamaEnabled, isLocalOllamaUrl,
  modelFetch, saveLlmConfig, testLlmConnection, warmupLocalOllama,
} from "../src/server/ai/llm-config.ts";
import {
  appendAiSessionMessages, claimAiConfirmation, createAiSession, finishAiConfirmation, getAiSessionDetail,
} from "../src/server/ai/session-store.ts";
import { buildReportCacheKey } from "../src/server/ai/report-cache-key.ts";

const admin = {
  user: { tenantId: "test", deptId: 5, userId: 1, userName: "admin", status: "0",
    roles: [{ roleKey: "gbos_admin", status: "0" }] },
  permissions: ["gbos2:maintenance:write"],
};
const viewer = { ...admin, user: { ...admin.user, userId: 2, roles: [] } };

function withDataDir(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "gbos-ai-test-"));
  const previous = process.env.GBOS2_AI_DIR;
  process.env.GBOS2_AI_DIR = path.join(directory, "sessions");
  t.after(() => {
    if (previous === undefined) delete process.env.GBOS2_AI_DIR;
    else process.env.GBOS2_AI_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  });
}

test("only administrators holding the maintenance permission can manage shared knowledge", () => {
  assert.equal(canManageAiKnowledge(admin), true);
  assert.equal(canManageAiKnowledge(viewer), false);
  assert.equal(canManageAiKnowledge({ ...admin, permissions: ["gbos2:maintenance:read"] }), false);
});

test("model requests allow public HTTPS custom endpoints, block SSRF targets, and never follow redirects", async t => {
  const base = "https://api.deepseek.com/v1";
  assert.equal(allowedModelBaseUrl(base + "/chat/completions"), base);
  assert.equal(allowedModelBaseUrl("https://other-provider.example/v1"), "https://other-provider.example/v1");
  assert.equal(allowedModelBaseUrl("https://openrouter.ai/api/v1/chat/completions"), "https://openrouter.ai/api/v1");
  // Reject non-HTTPS, credentials, internal hostnames, loopback/private/metadata IPs
  assert.equal(allowedModelBaseUrl("http://other-provider.example/v1"), null);
  assert.equal(allowedModelBaseUrl("https://user:pass@api.deepseek.com/v1"), null);
  assert.equal(allowedModelBaseUrl("https://localhost/v1"), null);
  assert.equal(allowedModelBaseUrl("https://backend:8082/v1"), null);
  assert.equal(allowedModelBaseUrl("https://model.internal/v1"), null);
  assert.equal(allowedModelBaseUrl("https://127.0.0.1/v1"), null);
  assert.equal(allowedModelBaseUrl("https://10.0.0.5/v1"), null);
  assert.equal(allowedModelBaseUrl("https://172.18.0.2/v1"), null);
  assert.equal(allowedModelBaseUrl("https://192.168.1.10/v1"), null);
  assert.equal(allowedModelBaseUrl("https://169.254.169.254/v1"), null);
  assert.equal(allowedModelBaseUrl("https://[::1]/v1"), null);
  assert.equal(allowedModelBaseUrl("https://[::ffff:127.0.0.1]/v1"), null);

  const fetch = t.mock.method(globalThis, "fetch", async () => new Response());
  await modelFetch(base, "/embeddings", { method: "POST" });
  assert.equal(fetch.mock.calls[0].arguments[0], base + "/embeddings");
  assert.equal(fetch.mock.calls[0].arguments[1].redirect, "error");

  // DNS rebinding to private IP must be blocked before calling fetch
  t.mock.method(dns.promises, "lookup", async () => [{ address: "127.0.0.1", family: 4 }]);
  await assert.rejects(
    () => modelFetch("https://rebind.example.com/v1", "/chat/completions", { method: "POST" }),
    /内网或保留地址/,
  );
  assert.equal(fetch.mock.callCount(), 1);

  const regional = "https://ws-demo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1";
  await modelFetch(regional, "/chat/completions", { method: "POST" });
  assert.equal(fetch.mock.calls[1].arguments[0], regional + "/chat/completions");
  await assert.rejects(
    () => modelFetch("https://ws-demo.cn-beijing.maas.aliyuncs.com.example/v1", "/chat/completions", { method: "POST" }),
    /内网或保留地址/,
  );
  assert.equal(fetch.mock.callCount(), 2);
});

test("a saved personal model key is scoped to its endpoint and the platform key stays platform-owned", async t => {
  withDataDir(t);
  const owner = { tenantId: "test", userId: "1" };
  const base = "https://api.deepseek.com/v1";
  const other = "https://api.siliconflow.cn/v1";
  const previous = process.env.GBOS2_AI_API_KEY;
  process.env.GBOS2_AI_API_KEY = "placeholder-platform-key";
  t.after(() => {
    if (previous === undefined) delete process.env.GBOS2_AI_API_KEY;
    else process.env.GBOS2_AI_API_KEY = previous;
  });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  assert.equal(getMaskedLlmConfig(owner).maskedKey, "");
  assert.equal((await testLlmConnection(owner, { baseUrl: base, model: "deepseek-chat" })).ok, false);
  assert.throws(() => saveLlmConfig(owner, { baseUrl: base, model: "deepseek-chat" }), /API Key/);
  saveLlmConfig(owner, { baseUrl: base, model: "deepseek-chat", apiKey: "placeholder-personal-key" });
  assert.equal((await testLlmConnection(owner, { baseUrl: other, model: "other" })).ok, false);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await testLlmConnection(owner)).ok, true);
  assert.equal(fetch.mock.calls[0].arguments[1].headers.Authorization, "Bearer placeholder-personal-key");
});

test("report identities and independently changing diagnostics get distinct cache keys", () => {
  const scope = { tenantId: "one", deptId: "a", userId: "3", permissions: ["read"], roles: ["viewer"] };
  const input = { vehicleIds: ["one"], summary: { maxSpeed: 42 } };
  const key = buildReportCacheKey(input, scope, null);
  assert.notEqual(key, buildReportCacheKey({ ...input, vehicleIds: ["two"] }, scope, null));
  assert.notEqual(key, buildReportCacheKey({ ...input, summary: { maxSpeed: 82 } }, scope, null));
  assert.notEqual(key, buildReportCacheKey(input, { ...scope, deptId: "b" }, null));
  assert.notEqual(key, buildReportCacheKey(input, { ...scope, userId: "4" }, null));
  assert.equal(key, buildReportCacheKey({ ...input, forceRefresh: true }, scope, null));
});

test("a confirmation is consumed once and remains settled when the session is reread", async t => {
  withDataDir(t);
  const session = createAiSession(admin);
  const id = "cfm-fixture01";
  appendAiSessionMessages(admin, session.id, [{
    id: "assistant-test", role: "assistant", content: "maintenance plan",
    createdAt: "2026-11-30T00:00:00Z", confirmations: [{ id, status: "pending" }],
  }]);
  const results = await Promise.all([1, 2].map(async () =>
    claimAiConfirmation(admin, session.id, id, "executing", "in progress")));
  assert.deepEqual(results, [true, false]);
  assert.equal(getAiSessionDetail(admin, session.id).messages[0].confirmations[0].status, "executing");
  assert.equal(getAiSessionDetail(viewer, session.id), null);
  finishAiConfirmation(admin, session.id, id, "approved", "saved");
  assert.equal(getAiSessionDetail(admin, session.id).messages[0].confirmations[0].status, "approved");
  assert.equal(claimAiConfirmation(admin, session.id, id, "executing", "retry"), false);
});

test("outbound fetch raises autoSelectFamily timeout, surfaces root causes, and matches loopback Ollama hosts", async t => {
  const previousUrl = process.env.GBOS2_AI_OLLAMA_URL;
  process.env.GBOS2_AI_OLLAMA_URL = "http://127.0.0.1:11434/v1";
  t.after(() => {
    if (previousUrl === undefined) delete process.env.GBOS2_AI_OLLAMA_URL;
    else process.env.GBOS2_AI_OLLAMA_URL = previousUrl;
  });

  assert.equal(isLocalOllamaEnabled(), true);
  assert.equal(isLocalOllamaUrl("http://127.0.0.1:11434/v1"), true);
  assert.equal(isLocalOllamaUrl("http://localhost:11434/v1"), true);

  t.mock.method(dns.promises, "lookup", async () => [{ address: "101.201.58.201", family: 4 }]);
  const mockFetch = t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === "http://127.0.0.1:11434/api/chat") {
      return new Response(JSON.stringify({ message: { content: "OK" } }), { status: 200 });
    }
    const inner = Object.assign(new Error("connect ETIMEDOUT 101.201.58.201:443"), {
      code: "ETIMEDOUT",
      address: "101.201.58.201",
      port: 443,
    });
    const agg = new AggregateError([inner], "");
    const err = new TypeError("fetch failed", { cause: agg });
    throw err;
  });

  const warm = await warmupLocalOllama("http://localhost:11434/v1", "qwen2.5:3b");
  assert.equal(warm.ok, true);
  assert.equal(mockFetch.mock.calls[0].arguments[0], "http://127.0.0.1:11434/api/chat");

  const conn = await testLlmConnection(
    { tenantId: "test", userId: "1" },
    { baseUrl: "https://ws-demo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", apiKey: "sk-test" },
  );
  assert.equal(conn.ok, false);
  assert.match(conn.error || "", /ETIMEDOUT/);
  assert.match(conn.error || "", /101\.201\.58\.201:443/);

  if (typeof net.getDefaultAutoSelectFamilyAttemptTimeout === "function") {
    assert.ok(net.getDefaultAutoSelectFamilyAttemptTimeout() >= 3_000);
  }
});
