// Synthetic browser fixtures only. Never use a customer session or send business writes.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs");
const path = require("node:path");
const out = process.env.QA_OUTPUT || path.resolve(".local/qa-platform");
fs.mkdirSync(out, { recursive: true });
const totalUrl = process.env.QA_TOTAL_URL || "http://127.0.0.1:5183";
const gbosUrl = process.env.QA_GBOS_URL || "http://127.0.0.1:5184";
const checks = [],
  errors = [];
function check(label, ok) {
  checks.push({ label, passed: !!ok });
  if (!ok) throw Error(label);
}
const metrics = {
  siteId: "gbos",
  requests: 321,
  responseBytes: 65000,
  statuses2xx: 319,
  statuses4xx: 1,
  statuses5xx: 1,
  meanLatencyMs: 12,
  uptimeSeconds: 99,
  frontendRequests: 200,
  apiRequests: 121,
  sampleStartedAt: "2026-10-24T00:00:00Z",
  collectedAt: "2026-10-24T01:00:00Z",
};
const snap = {
  mode: "simulation",
  vehicles: [
    {
      id: "v1",
      plate: "模拟沪A001",
      name: "审查车辆",
      model: "纯电巴士",
      status: "在线",
      mileage: 1200,
      soc: 60,
      terminalId: "t1",
      personId: "p1",
    },
  ],
  terminals: [
    {
      id: "t1",
      vehicleId: "v1",
      name: "演示终端",
      serial: "SIM-001",
      status: "在线",
      version: "v1",
    },
  ],
  personnel: [
    {
      id: "p1",
      name: "模拟司机",
      job: "驾驶员",
      phone: "测试资料",
      status: "在职",
    },
  ],
  positions: [
    {
      id: "pos1",
      vehicleId: "v1",
      time: "2026-10-24T10:00:00+08:00",
      lat: 31.23,
      lng: 121.47,
      speed: 30,
      soc: 60,
      distanceKm: 12,
    },
  ],
  alarms: [
    {
      id: "a1",
      vehicleId: "v1",
      name: "模拟低电量",
      status: "待确认",
      time: "2026-10-24 10:00",
      level: "一般",
    },
  ],
  maintenance: [
    {
      id: "m1",
      vehicleId: "v1",
      name: "模拟检查",
      status: "待处理",
      date: "2026-10-24",
      assignee: "模拟维修员",
    },
  ],
  energy: [],
  charging: [],
  faults: [],
  newEnergy: [],
  power: [],
  chassis: [],
  body: [],
};
let browser;
async function context(kind, permissions) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await ctx.addInitScript((k) => {
    if (k === "gbos") sessionStorage.setItem("G-BOS-Session", "review-fixture");
    else localStorage.setItem("Admin-Token", "review-fixture");
  }, kind);
  const calls = [];
  let respond = async (r) => r.fulfill({ json: { code: 200, data: metrics } });
  await ctx.route("**/dev-api/**", async (r) => {
    const url = r.request().url();
    calls.push({ path: new URL(url).pathname, method: r.request().method() });
    if (url.includes("/ops/sites/gbos")) return respond(r);
    const data = url.includes("getInfo")
      ? {
          roles: ["reader"],
          permissions,
          user: {
            tenantId: "review-a",
            userId: 20,
            userName: "reader",
            nickName: "审查只读账号",
          },
        }
      : url.includes("/gbos/simulation")
        ? snap
        : url.includes("getRouters")
          ? []
          : { voList: [], tenantEnabled: false };
    return r.fulfill({ json: { code: 200, data } });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(20000);
  return {
    ctx,
    page,
    calls,
    setResponder(fn) {
      respond = fn;
    },
  };
}
(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {}),
  });
  const a = await context("gbos", ["gbos:simulation:read"]),
    p = a.page;
  await p.goto(gbosUrl + "/workspace/vehicles", { waitUntil: "networkidle" });
  const trigger = p.getByRole("button", { name: "详情", exact: true }).first();
  await trigger.click();
  await p.getByRole("dialog", { name: "车辆详情 模拟沪A001" }).waitFor();
  check(
    "A vehicles opens related overview",
    await p
      .getByRole("dialog")
      .innerText()
      .then(
        (t) =>
          t.includes("演示终端") &&
          t.includes("模拟司机") &&
          t.includes("模拟低电量") &&
          t.includes("模拟检查"),
      ),
  );
  check(
    "A readonly does not expose add/write buttons",
    (await p.getByRole("button", { name: "新增", exact: true }).count()) === 0,
  );
  await p.keyboard.press("Tab");
  await p.keyboard.press("Tab");
  check(
    "A Tab stays in modal",
    await p
      .getByRole("dialog")
      .evaluate((e) => e.contains(document.activeElement)),
  );
  await p.keyboard.press("Shift+Tab");
  check(
    "A reverse Tab stays in modal",
    await p
      .getByRole("dialog")
      .evaluate((e) => e.contains(document.activeElement)),
  );
  await p.keyboard.press("Escape");
  await p.getByRole("dialog").waitFor({ state: "detached" });
  check(
    "A Escape restores trigger focus",
    await trigger.evaluate((e) => e === document.activeElement),
  );
  await trigger.click();
  await p.setViewportSize({ width: 390, height: 844 });
  check(
    "A drawer fits 390px",
    await p
      .getByRole("dialog")
      .evaluate(
        (e) =>
          e.getBoundingClientRect().left >= 0 &&
          e.getBoundingClientRect().right <= innerWidth + 1,
      ),
  );
  await p.screenshot({ path: out + "/vehicle-mobile.png" });
  await p.evaluate(async () => {
    const { useGbosSession } = await import("/src/application/gbos/session.ts");
    useGbosSession().identity.user.tenantId = "review-b";
  });
  await p.getByRole("dialog").waitFor({ state: "detached" });
  check(
    "A tenant switch clears cached overview",
    await p.evaluate(async () => {
      const { useSimulation } =
        await import("/src/application/gbos/simulation.ts");
      return useSimulation().data === null;
    }),
  );
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.goto(gbosUrl + "/workspace/monitor", { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "查看车辆详情", exact: true }).click();
  await p.getByRole("dialog").waitFor();
  check(
    "A monitor uses same vehicle overview",
    await p
      .getByRole("dialog")
      .innerText()
      .then((t) => t.includes("模拟沪A001")),
  );
  await p.evaluate(async () => {
    const { useGbosSession } = await import("/src/application/gbos/session.ts");
    useGbosSession().identity.permissions = [];
  });
  await p.getByRole("dialog").waitFor({ state: "detached" });
  check(
    "A permission revoke removes overview content",
    (await p
      .getByRole("button", { name: "查看车辆详情", exact: true })
      .count()) === 0,
  );
  check(
    "A drawer interactions make no business writes",
    a.calls.every((r) => r.method === "GET"),
  );
  await a.ctx.close();
  const no = await context("gbos", []);
  await no.page.goto(gbosUrl + "/workspace/vehicles", {
    waitUntil: "networkidle",
  });
  check(
    "A no-read permission makes no simulation request",
    !no.calls.some((r) => r.path.includes("/gbos/simulation")),
  );
  await no.ctx.close();
  const b = await context("total", ["ops:site:view"]),
    q = b.page;
  let n = 0,
    held;
  b.setResponder((r) => {
    n++;
    return n === 1
      ? r.fulfill({ json: { code: 200, data: metrics } })
      : new Promise((resolve) => {
          held = () =>
            r
              .fulfill({ json: { code: 200, data: metrics } })
              .then(resolve)
              .catch(resolve);
        });
  });
  await q.clock.install();
  await q.goto(totalUrl + "/metrics", { waitUntil: "networkidle" });
  await q.getByText("321", { exact: true }).waitFor();
  check("B initial actual aggregate appears", true);
  await q.clock.fastForward(10001);
  await q.waitForTimeout(100);
  await q.clock.fastForward(11000);
  await q.getByText("数据陈旧", { exact: true }).waitFor();
  check("B hung request snapshot becomes stale by clock", n === 2);
  await q.evaluate(async () => {
    const { useUserStore } =
      await import("/src/application/store/modules/user.ts");
    useUserStore().permissions = [];
  });
  await q.getByText("已停止读取", { exact: true }).waitFor();
  check(
    "B revoke clears old metric snapshot",
    (await q.getByText("321", { exact: true }).count()) === 0,
  );
  if (held) await held();
  await q.waitForTimeout(100);
  check(
    "B late revoked sample stays hidden",
    (await q.getByText("321", { exact: true }).count()) === 0,
  );
  await q.clock.fastForward(60000);
  check("B revoke stops further requests", n === 2);
  await b.ctx.close();
  const c = await context("total", ["ops:site:view"]);
  let count = 0;
  c.setResponder((r) => {
    count++;
    return r.fulfill({ json: { code: 403, msg: "审查模拟无权限" } });
  });
  await c.page.clock.install();
  await c.page.goto(totalUrl + "/metrics", { waitUntil: "networkidle" });
  await c.page.getByText("已停止读取", { exact: true }).waitFor();
  await c.page.clock.fastForward(60000);
  check("B HTTP200 business403 stops polling", count === 1);
  await c.ctx.close();
  const d = await context("total", ["ops:site:view"]);
  let attempts = 0;
  d.setResponder((r) => {
    attempts++;
    return attempts === 1
      ? r.fulfill({ status: 503, json: { msg: "review transient" } })
      : r.fulfill({ json: { code: 200, data: metrics } });
  });
  await d.page.clock.install();
  await d.page.goto(totalUrl + "/metrics", { waitUntil: "networkidle" });
  await d.page.getByText("采集受阻 · 自动重试中", { exact: true }).waitFor();
  check(
    "B first failure stays unknown",
    (await d.page.getByText("321", { exact: true }).count()) === 0,
  );
  await d.page.clock.fastForward(10001);
  await d.page.getByText("321", { exact: true }).waitFor();
  check("B transient503 recovers automatically", attempts === 2);
  await d.ctx.close();
  check("both pages zero runtime errors", errors.length === 0);
  console.log(JSON.stringify({ checks, errors }, null, 2));
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    fs.writeFileSync(
      out + "/browser.json",
      JSON.stringify({ checks, errors }, null, 2),
    );
    await browser?.close();
  });
