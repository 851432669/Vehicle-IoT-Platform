import assert from "node:assert/strict";
import test from "node:test";
import { publicProbe, summarize } from "../scripts/probe-public.mjs";

test("probe reports failures and computes percentiles only from accepted responses", async () => {
  assert.deepEqual(summarize([{ ok: true, ms: 10 }, { ok: false, ms: 240 }]).p95Ms, 10);
  const visible = [];
  const result = await publicProbe("https://example.test", 1, {
    fetcher: async (url, init) => {
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "manual");
      visible.push(new URL(url).pathname);
      return new Response(null, { status: url.endsWith("/actuator/health") ? 404 : 200 });
    }, pause: async () => {},
  });
  assert.deepEqual(visible, ["/login", "/api/gbos/config", "/actuator/health"]);
  assert(result.findings.every(route => route.passed === 1));
  await assert.rejects(() => publicProbe("http://example.test", 1));
  await assert.rejects(() => publicProbe("https://example.test", 11));
});

test("failed TLS requests are never recorded as latency or a success sample", async () => {
  const result = await publicProbe("https://example.test", 1, {
    fetcher: async () => { throw new Error("test", { cause: { code: "CERT_UNTRUSTED" } }); },
    pause: async () => {},
  });
  assert(result.findings.every(route => route.p95Ms === null && route.failed === 1));
  assert(result.findings.every(route => route.samples[0].error === "CERT_UNTRUSTED"));
});
