import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const targets = [
  { path: "/login", expected: 200 },
  { path: "/api/gbos/config", expected: 200 },
  { path: "/actuator/health", expected: 404 },
];

function urlFor(origin) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw new Error("Pass the HTTPS origin only.");
  return url.origin;
}

export function summarize(attempts) {
  const latency = attempts.filter(result => result.ok).map(result => result.ms).sort((a, b) => a - b);
  const percentile = p => latency.length ? latency[Math.ceil(latency.length * p) - 1] : null;
  return { attempts: attempts.length, passed: latency.length, failed: attempts.length - latency.length,
    p50Ms: percentile(0.5), p95Ms: percentile(0.95), samples: attempts };
}

export async function publicProbe(origin, samples, { fetcher = fetch, pause = setTimeout } = {}) {
  const base = urlFor(origin);
  if (!Number.isInteger(samples) || samples < 1 || samples > 10) throw new Error("Use 1–10 samples per route.");
  const findings = [];
  for (const target of targets) {
    const results = [];
    for (let n = 0; n < samples; n++) {
      const mark = performance.now();
      try {
        const res = await fetcher(base + target.path, {
          method: "GET", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8_000),
        });
        const ms = Math.round(performance.now() - mark);
        await res.body?.cancel();
        results.push({ ok: res.status === target.expected, status: res.status, ms });
      } catch (error) {
        results.push({
          ok: false, status: null, ms: Math.round(performance.now() - mark),
          error: error.cause?.code || error.code || error.name || "UNKNOWN",
        });
      }
      await pause(250);
    }
    findings.push({ route: target.path, expected: target.expected, ...summarize(results) });
  }
  return { origin: base, from: "public HTTPS client", at: new Date().toISOString(), findings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await publicProbe(process.argv[2], Number(process.argv[3] || 3));
    console.log(JSON.stringify(result, null, 2));
    if (result.findings.some(item => item.failed)) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
