// All API requests are intercepted with synthetic fixtures, including destructive action tests.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs"),
  path = require("node:path");
const out = process.env.QA_OUTPUT || path.resolve(".local/qa-typecheck");
const base = process.env.QA_TOTAL_URL || "http://127.0.0.1:5183";
fs.mkdirSync(out, { recursive: true });
const checks = [],
  errors = [],
  calls = [];
let browser;
function check(label, ok) {
  checks.push({ label, passed: !!ok });
  if (!ok) throw Error(label);
}
const row = {
  id: "039-i1",
  definitionId: "039-d1",
  instanceId: "039-i1",
  flowName: "模拟审批",
  flowCode: "qa039",
  flowStatus: "1",
  businessCode: "QA039",
  businessTitle: "合成测试",
  formCustom: "N",
  nodeName: "审查",
  nodeType: 1,
  version: "1",
  buttonList: [],
};
async function fixture(context) {
  await context.addInitScript(() =>
    localStorage.setItem("Admin-Token", "synthetic-qa039"),
  );
  await context.route("**/dev-api/**", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    calls.push({
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      method: req.method(),
    });
    let data = [],
      rows = [],
      total = 0;
    if (u.pathname.includes("getInfo"))
      data = {
        roles: ["admin"],
        permissions: ["*:*:*"],
        user: {
          userId: 20,
          tenantId: "qa039",
          userName: "reader",
          nickName: "审查账号",
        },
      };
    else if (u.pathname.includes("/ops/sites/gbos"))
      data = {
        requests: 1,
        responseBytes: 1,
        statuses2xx: 1,
        statuses4xx: 0,
        statuses5xx: 0,
        meanLatencyMs: 1,
        uptimeSeconds: 1,
      };
    else if (u.pathname.includes("/workflow/category/categoryTree"))
      data = [
        { id: "1", label: "车辆审批", parentId: "0", weight: 1, children: [] },
        { id: "2", label: "充电审批", parentId: "0", weight: 2, children: [] },
      ];
    else if (u.pathname.includes("/workflow/instance/pageBy")) {
      rows = [row];
      total = 1;
    } else if (
      u.pathname.includes("/workflow/definition/list") ||
      u.pathname.includes("/workflow/definition/unPublishList")
    ) {
      rows = [{ ...row, isPublish: 0, activityStatus: 1 }];
      total = 1;
    } else if (u.pathname.includes("/workflow/task/getTask")) data = row;
    else if (u.pathname.includes("/auth/tenant/list"))
      data = { tenantEnabled: false, voList: [] };
    await route.fulfill({
      json: { code: 200, msg: "synthetic QA response", data, rows, total },
    });
  });
}
async function host(p, file, props) {
  await p.evaluate(
    async ({ file, props }) => {
      window.qa039 = await import("/tests/browser/legacy-harness.js");
      await window.qa039.mount(file, props);
    },
    { file, props },
  );
  await p.waitForTimeout(250);
}
(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {}),
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await fixture(context);
  const p = await context.newPage();
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "/metrics", { waitUntil: "networkidle" });
  await host(p, "components/FileUpload/index.vue", {
    modelValue: {
      name: "合成文件.pdf",
      url: "/synthetic-only.pdf",
      ossId: "039-f1",
    },
    disabled: true,
  });
  check(
    "single file object renders existing metadata",
    await p
      .locator("#qa-legacy .el-upload-list__item")
      .innerText()
      .then((t) => t.includes("合成文件.pdf")),
  );
  check(
    "single file object never becomes an OSS identifier request",
    !calls.some((c) => c.path.includes("[object")),
  );
  await host(p, "components/DictTag/index.vue", {
    options: [
      { value: "1", label: "普通文本", elTagType: "default", elTagClass: "" },
      { value: "2", label: "状态标签", elTagType: "success" },
    ],
    value: ["1", "2"],
  });
  check(
    "legacy default dictionary style remains plain text",
    await p
      .locator("#qa-legacy")
      .innerText()
      .then((t) => t.includes("普通文本")),
  );
  check(
    "semantic dictionary style remains a tag",
    (await p.locator("#qa-legacy .el-tag--success").innerText()) === "状态标签",
  );
  await host(p, "layout/components/Settings/index.vue");
  await p.evaluate(() => window.qa039.exposed().openSetting());
  await p.locator(".el-drawer").waitFor();
  await p.locator(".nav-wrap .top").click();
  check(
    "top navigation change updates sidebar behavior",
    await p.evaluate(() => window.qa039.stores().app.sidebar.hide),
  );
  await p.locator(".nav-wrap .left").click();
  check(
    "left navigation change restores sidebar",
    await p.evaluate(() => !window.qa039.stores().app.sidebar.hide),
  );
  await p.evaluate(() => window.qa039.unmount());
  await p.evaluate(() => localStorage.setItem("useDarkKey", "dark"));
  await host(p, "layout/components/Sidebar/Logo.vue", { collapse: false });
  check(
    "logo reads the existing shared dark theme state",
    await p.evaluate(() => window.qa039.state().isDark === true),
  );
  await host(p, "views/workflow/processInstance/index.vue");
  await p.locator("#qa-legacy .el-tree-node").first().waitFor();
  await p.getByPlaceholder("请输入流程分类名").fill("车辆");
  check(
    "category filter uses API label and hides unmatched node",
    (await p.locator("#qa-legacy .el-tree-node:visible").count()) === 1,
  );
  await p.getByRole("tab", { name: "已完成", exact: true }).click();
  await p.waitForTimeout(250);
  check(
    "finished tab requests historical instances",
    calls.some((c) => c.path.endsWith("/workflow/instance/pageByFinish")),
  );
  await p.getByRole("tab", { name: "运行中", exact: true }).click();
  await p.waitForTimeout(250);
  await p
    .locator("#qa-legacy .el-table__body-wrapper .el-checkbox")
    .first()
    .click();
  await p
    .locator("#qa-legacy")
    .getByRole("button", { name: "删除", exact: true })
    .first()
    .click();
  await p.getByRole("button", { name: "确定", exact: true }).last().click();
  await p.waitForTimeout(250);
  check(
    "batch delete uses selected IDs instead of a MouseEvent",
    calls.some(
      (c) =>
        c.method === "DELETE" &&
        c.path.endsWith("/workflow/instance/deleteByInstanceIds/039-i1"),
    ),
  );
  await p.evaluate(() =>
    window.qa039
      .state()
      .userSelectCallBack([{ userId: 12 }, { userId: "9007199254740993" }]),
  );
  check(
    "applicant query IDs preserve large string identifiers",
    await p.evaluate(
      () =>
        JSON.stringify(window.qa039.state().queryParams.createByIds) ===
        '["12","9007199254740993"]',
    ),
  );
  await host(p, "views/workflow/processDefinition/index.vue");
  await p.evaluate(() => {
    window.qa039.state().queryParams.category = undefined;
    window.qa039.state().handleAdd();
  });
  check(
    "new definition without category stays empty rather than undefined text",
    await p.evaluate(() => window.qa039.state().form.category === ""),
  );
  await p.evaluate(() => {
    window.qa039.state().modelDialog.visible = false;
    window.qa039.state().design({ id: "039-d1" });
    window.qa039.state().designView({ id: "039-d1" });
  });
  check(
    "workflow design flags are valid string query values",
    await p.evaluate(() => {
      const c = window.qa039.navigationCalls();
      return (
        c.at(-2).query.disabled === "false" &&
        c.at(-1).query.disabled === "true"
      );
    }),
  );
  for (const file of [
    "views/monitor/logininfor/index.vue",
    "views/monitor/operlog/index.vue",
    "views/system/config/index.vue",
    "views/system/dict/index.vue",
    "views/system/oss/index.vue",
    "views/system/role/index.vue",
    "views/system/user/index.vue",
    "views/tool/gen/index.vue",
  ]) {
    await host(p, file);
    const key = file.includes("/oss/") ? "dateRangeCreateTime" : "dateRange";
    await p.evaluate(
      ({ key, dates }) => {
        window.qa039.state()[key] = dates;
      },
      {
        key,
        dates: file.includes("/tool/gen/")
          ? ["2026-10-01", "2026-10-26"]
          : ["2026-10-01 00:00:00", "2026-10-26 23:59:59"],
      },
    );
    await p.waitForFunction(() =>
      document
        .querySelector("#qa-legacy .el-date-editor input")
        ?.value.includes("2026"),
    );
    check(
      file + " formatted date range is accepted",
      await p
        .locator("#qa-legacy .el-date-editor input")
        .first()
        .inputValue()
        .then((v) => v.includes("2026")),
    );
  }
  for (const file of [
    "layout/components/Navbar.vue",
    "layout/components/TopBar/index.vue",
    "components/Process/processMeddle.vue",
    "components/Process/submitVerify.vue",
    "views/workflow/task/allTaskWaiting.vue",
    "views/workflow/task/taskWaiting.vue",
    "views/workflow/task/taskFinish.vue",
  ]) {
    await p.evaluate(async (file) => window.qa039.load(file), file);
    check("real Vue imports resolve: " + file, true);
  }
  await p.evaluate(() => window.qa039.unmount());
  check(
    "legacy component checks have zero runtime errors",
    errors.length === 0,
  );
  console.log(JSON.stringify({ checks, errors }, null, 2));
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    fs.writeFileSync(
      path.join(out, "legacy-browser.json"),
      JSON.stringify({ checks, errors, calls }, null, 2),
    );
    await browser?.close();
  });
