// Synthetic browser regression. Wait for iframe, fonts and paint before pixel assertions.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  fs = require("node:fs"),
  path = require("node:path");
const base = process.env.QA_TOTAL_URL || "http://127.0.0.1:5183";
const out = process.env.QA_OUTPUT || path.resolve(".local/qa-observatory"),
  checks = [],
  errors = [],
  network = [];
let browser;
fs.mkdirSync(out, { recursive: true });
function check(label, passed) {
  checks.push({ label, passed: !!passed });
  if (!passed) throw Error(label);
}
async function tone(p, value) {
  await p.locator(`.obs-app[data-tone="${value}"]`).waitFor();
}
async function pixels(p, selector) {
  return p.locator(selector).evaluate(async (c) => {
    await c.ownerDocument.fonts.ready;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const a = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let red = 0,
      amber = 0,
      hash = 0;
    for (let i = 0; i < a.length; i += 4) {
      const r = a[i],
        g = a[i + 1],
        b = a[i + 2];
      if (r > 150 && r > g * 1.45 && r > b * 1.2) red++;
      if (r > 130 && g > 70 && b < g * 0.8) amber++;
      if (i % 128 === 0) hash = (hash * 31 + r + g) >>> 0;
    }
    return { red, amber, hash };
  });
}
async function fixture(ctx) {
  await ctx.addInitScript(() => {
    if (window.top === window)
      localStorage.setItem("Admin-Token", "task030-ui-fixture");
  });
  await ctx.route("**/dev-api/**", (r) => {
    const u = r.request().url();
    const data = u.includes("getInfo")
      ? {
          roles: ["test"],
          permissions: ["ops:site:view"],
          user: { userName: "ui-test", nickName: "界面验证" },
        }
      : u.includes("getRouters")
        ? []
        : { voList: [], tenantEnabled: false };
    return r.fulfill({ json: { code: 200, data } });
  });
}
(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {}),
  });
  const ctx = await browser.newContext({
      viewport: { width: 1600, height: 1050 },
    }),
    p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (!r.url().startsWith("data:")) network.push(r.url());
  });
  await p.goto(base + "/agent-cockpit/index.html", {
    waitUntil: "networkidle",
  });
  await tone(p, "normal");
  const canvas = ".stage canvas";
  await p.locator(canvas).waitFor();
  await p.waitForTimeout(500);
  const healthy = await pixels(p, canvas);
  check(
    "normal has no active acknowledgement control",
    (await p.getByRole("button", { name: "确认已读", exact: true }).count()) ===
      0,
  );
  await p.getByLabel("运行场景").selectOption("fault");
  await tone(p, "critical");
  await p.waitForTimeout(500);
  check(
    "ATTENTION names HTTP errors",
    await p
      .locator(".obs-alert-band")
      .innerText()
      .then((t) => t.includes("ATTENTION") && t.includes("HTTP 5xx")),
  );
  const bad = await pixels(p, canvas);
  check(
    "fault renders actual red canvas particles and rings",
    bad.red > healthy.red + 100,
  );
  check(
    "error KPI highlighted",
    (await p.locator('.obs-metrics article[data-alert="true"]').count()) === 2,
  );
  await p.screenshot({ path: path.join(out, "fault-030.png"), fullPage: true });
  await p.getByRole("button", { name: "确认已读", exact: true }).click();
  check(
    "read acknowledgement retains critical condition",
    (await p.locator(".obs-alert-band").getAttribute("data-acknowledged")) ===
      "true" &&
      (await p.locator(".obs-app").getAttribute("data-tone")) === "critical",
  );
  await p.getByRole("button", { name: "地球星环 02", exact: true }).click();
  await p.locator(".globe-stage").waitFor();
  check(
    "mode change retains acknowledgement",
    await p
      .getByRole("button", { name: "已读 · 持续监控", exact: true })
      .isDisabled(),
  );
  await p.waitForTimeout(500);
  await p.screenshot({
    path: path.join(out, "globe-fault-030.png"),
    fullPage: true,
  });
  console.log("GLOBE_PIXELS", await pixels(p, ".globe-stage>canvas"));
  check(
    "globe warning ring has red pixels",
    (await pixels(p, ".globe-stage>canvas")).red > 10,
  );
  await p.getByRole("button", { name: "定位关注站点 ↗", exact: true }).click();
  check(
    "focus selects affected G-BOS",
    (await p.getByLabel("观察站点").inputValue()) === "gbos",
  );
  await p.getByLabel("观察站点").selectOption("energy");
  await tone(p, "normal");
  check(
    "unrelated site never enters recovery",
    (await p.locator(".obs-app").getAttribute("data-tone")) === "normal",
  );
  await p.getByLabel("观察站点").selectOption("all");
  await tone(p, "critical");
  await p.getByRole("button", { name: "流量总览", exact: true }).click();
  await p.getByLabel("运行场景").selectOption("latency");
  await tone(p, "warning");
  check(
    "latency is distinct from HTTP errors",
    await p
      .locator(".obs-alert-band")
      .innerText()
      .then((t) => t.includes("响应延迟升高") && !t.includes("HTTP 5xx")),
  );
  await p.waitForTimeout(250);
  check("latency renders amber trails", (await pixels(p, canvas)).amber > 30);
  await p.getByLabel("运行场景").selectOption("peak");
  check(
    "peak label",
    await p
      .locator(".obs-alert-band")
      .innerText()
      .then((t) => t.includes("高峰")),
  );
  await p.getByLabel("运行场景").selectOption("fault");
  await tone(p, "critical");
  await p.getByRole("button", { name: "Ⅱ 暂停", exact: true }).click();
  await p.waitForTimeout(200);
  const frozen = await pixels(p, canvas);
  await p.waitForTimeout(350);
  check(
    "pause freezes canvas alert effects",
    (await pixels(p, canvas)).hash === frozen.hash,
  );
  check(
    "pause freezes border breathing",
    (await p
      .locator(".obs-main")
      .evaluate((e) => getComputedStyle(e, "::after").animationPlayState)) ===
      "paused",
  );
  await p.getByLabel("运行场景").selectOption("normal");
  await tone(p, "recovery");
  await p.waitForTimeout(2300);
  check(
    "paused recovery persists",
    (await p.locator(".obs-app").getAttribute("data-tone")) === "recovery",
  );
  await p.getByRole("button", { name: "▶ 继续", exact: true }).click();
  await tone(p, "normal");
  check(
    "recovery settles after fresh samples",
    await p
      .locator(".obs-alert-band")
      .innerText()
      .then((t) => t.includes("运行平稳")),
  );
  await p.getByLabel("运行场景").selectOption("offline");
  await tone(p, "unknown");
  check(
    "data loss does not claim website offline",
    await p
      .locator(".obs-alert-band")
      .innerText()
      .then((t) => t.includes("状态待确认")),
  );
  await p.waitForTimeout(200);
  const offline = await pixels(p, canvas);
  await p.waitForTimeout(250);
  check(
    "offline flow remains static",
    (await pixels(p, canvas)).hash === offline.hash,
  );
  await p.getByLabel("运行场景").selectOption("fault");
  await tone(p, "critical");
  await p.getByRole("button", { name: "浅色", exact: true }).click();
  await p.screenshot({
    path: path.join(out, "fault-light-030.png"),
    fullPage: true,
  });
  check(
    "light warning uses dark readable signal",
    (await p
      .locator(".obs-app")
      .evaluate((e) =>
        getComputedStyle(e).getPropertyValue("--signal").trim(),
      )) === "#b91b3e",
  );
  for (const width of [1280, 768, 390]) {
    await p.setViewportSize({ width, height: 900 });
    check(
      `flow ${width} no horizontal overflow`,
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    check(
      `flow ${width} alert accessible`,
      await p
        .getByRole("button", { name: "确认已读", exact: true })
        .isVisible(),
    );
    check(
      `flow ${width} alert stays compact`,
      (await p
        .locator(".obs-alert-band")
        .evaluate((e) => e.getBoundingClientRect().height)) < 160,
    );
  }
  await p.screenshot({
    path: path.join(out, "fault-mobile-030.png"),
    fullPage: true,
  });
  await p.getByRole("button", { name: "地球星环 02", exact: true }).click();
  check(
    "mobile globe no horizontal overflow",
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  const reduced = await browser.newContext({
      viewport: { width: 1600, height: 1050 },
      reducedMotion: "reduce",
    }),
    rp = await reduced.newPage();
  rp.on("pageerror", (e) => errors.push(e.message));
  await rp.goto(base + "/agent-cockpit/index.html?scenario=fault", {
    waitUntil: "networkidle",
  });
  await tone(rp, "critical");
  await rp.waitForTimeout(200);
  const staticCanvas = await pixels(rp, canvas);
  await rp.waitForTimeout(300);
  check(
    "reduced motion retains static red effects",
    (await pixels(rp, canvas)).hash === staticCanvas.hash &&
      staticCanvas.red > 100,
  );
  check(
    "reduced motion stops border animation",
    (await rp
      .locator(".obs-main")
      .evaluate((e) => getComputedStyle(e, "::after").animationName)) ===
      "none",
  );
  await fixture(ctx);
  const pp = await ctx.newPage();
  pp.on("pageerror", (e) => errors.push(e.message));
  await pp.goto(base + "/index?scenario=latency", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await pp.locator(".workspace-loading").waitFor({ state: "detached" });
  await pp.locator(".traffic-workspace iframe").waitFor({ timeout: 60000 });
  let f = pp.frameLocator(".traffic-workspace iframe");
  await tone(f, "warning");
  check(
    "Vue wrapper accepts latency scenario",
    (await f.getByLabel("运行场景").inputValue()) === "latency",
  );
  await f.getByRole("button", { name: "确认已读", exact: true }).click();
  await f.getByRole("button", { name: "地球星环 02", exact: true }).click();
  await pp.waitForURL("**/traffic/globe?*");
  f = pp.frameLocator(".traffic-workspace iframe");
  check(
    "protected navigation retains acknowledgement",
    await f
      .getByRole("button", { name: "已读 · 持续监控", exact: true })
      .isDisabled(),
  );
  check(
    "sandbox remains scripts-only",
    (await pp.locator("iframe").getAttribute("sandbox")) === "allow-scripts",
  );
  check(
    "raw preview makes only local requests",
    network.every((u) => new URL(u).origin === new URL(base).origin),
  );
  check("no browser runtime errors", errors.length === 0);
  console.log(JSON.stringify({ passed: checks.length, errors }));
})()
  .catch((e) => {
    console.error(e.stack);
    process.exitCode = 1;
  })
  .finally(async () => {
    fs.writeFileSync(
      path.join(out, "checks-030.json"),
      JSON.stringify({ checks, errors, network }, null, 2),
    );
    await browser?.close();
  });
