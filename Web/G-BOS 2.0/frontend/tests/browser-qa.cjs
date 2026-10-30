// 使用独立浏览器上下文与拦截响应验证界面，绝不调用真实写接口。
const { chromium } = require(
  process.env.GBOS2_PLAYWRIGHT ||
    'C:/Users/wsd2026102001/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright',
);
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../.browser-qa');
fs.mkdirSync(out, { recursive: true });
const requests = [],
  errors = [],
  checks = [];
const permissions = [
  'gbos2:vehicle:list',
  'gbos2:vehicle:add',
  'gbos2:vehicle:query',
  'gbos2:vehicle:edit',
  'gbos2:vehicle:remove',
  'gbos2:vehicle:import',
  'gbos2:vehicle:export',
  'gbos2:terminal:add',
  'gbos2:terminal:bind',
  'gbos2:alarm:query',
  'gbos2:alarm:handle',
];
const vehicles = ['沪A·E01820', '沪A·E01821', '沪A·E01822'].map((plateNo, i) => ({
  id: `synthetic-vehicle-${i + 1}`,
  plateNo,
  vin: `SYNTHETICVIN00000${i + 1}`,
  energyType: ['纯电动', '纯电动', '氢燃料'][i],
  version: i,
}));
let alarm = {
  id: 'synthetic-alarm-1',
  vehicleId: vehicles[0].id,
  eventState: 'ENDED',
  handleState: 'UNPROCESSED',
  version: 0,
  startedAt: '2026-10-28T01:15:00Z',
  endedAt: '2026-10-28T01:18:00Z',
};
let conflict = false,
  failList = false,
  expireList = false,
  delayWriteMs = 0,
  totalOverride = null,
  tenantFeature = true,
  sessionPermissions = permissions;
function ok(data) {
  return { code: 200, msg: '操作成功', data };
}
async function fixtures(route) {
  const request = route.request(),
    url = new URL(request.url()),
    endpoint = url.pathname.replace('/dev-api', ''),
    method = request.method();
  const body = ['POST', 'PUT'].includes(method) ? request.postDataJSON() : undefined;
  requests.push({ method, endpoint, search: url.search, body });
  let data,
    status = 200;
  if (endpoint === '/system/user/getInfo')
    data = ok({
      user: { userName: 'test-operator', nickName: '车队运营员', tenantId: 'synthetic-tenant' },
      permissions: sessionPermissions,
      roles: ['fixture-only'],
    });
  else if (endpoint === '/gbos2/fleet/vehicles/export') {
    const q = url.searchParams.get('keyword') || '',
      energy = url.searchParams.get('energyType') || '';
    data = ok(vehicles.filter((v) => (!q || v.vin.includes(q) || v.plateNo.includes(q)) && (!energy || v.energyType === energy)));
  } else if (endpoint === '/gbos2/fleet/vehicles/import') {
    const added = body.rows.map((v, i) => ({ ...v, id: 'synthetic-import-' + i, version: 0 }));
    vehicles.push(...added);
    data = ok(added);
  } else if (/^\/gbos2\/fleet\/vehicles\/[^/]+$/.test(endpoint)) {
    const id = decodeURIComponent(endpoint.split('/').at(-1)),
      v = vehicles.find((v) => v.id === id);
    if (method === 'GET') data = ok({ ...v });
    if (method === 'PUT') {
      Object.assign(v, { vin: body.vin, plateNo: body.plateNo, energyType: body.energyType, version: v.version + 1 });
      data = ok({ ...v });
    }
    if (method === 'DELETE') {
      if (id === 'synthetic-vehicle-1') {
        status = 409;
        data = { code: 'VEHICLE_IN_USE', message: '车辆已有绑定或报警记录，不能删除' };
      } else {
        vehicles.splice(
          vehicles.findIndex((item) => item.id === id),
          1,
        );
        data = ok(null);
      }
    }
  } else if (endpoint === '/gbos2/fleet/vehicles' && method === 'GET') {
    if (expireList) {
      status = 401;
      data = { code: 401, msg: '会话已过期' };
    } else if (failList) {
      status = 503;
      data = { code: 'SERVICE_UNAVAILABLE', message: '测试依赖不可用，请稍后重试' };
    } else {
      const page = Number(url.searchParams.get('page'));
      data = ok({
        rows:
          totalOverride && page === 2
            ? [vehicles[0]]
            : vehicles.filter(
                (v) =>
                  (!url.searchParams.get('keyword') ||
                    v.vin.includes(url.searchParams.get('keyword')) ||
                    v.plateNo.includes(url.searchParams.get('keyword'))) &&
                  (!url.searchParams.get('energyType') || v.energyType === url.searchParams.get('energyType')),
              ),
        total:
          totalOverride ||
          vehicles.filter(
            (v) =>
              (!url.searchParams.get('keyword') ||
                v.vin.includes(url.searchParams.get('keyword')) ||
                v.plateNo.includes(url.searchParams.get('keyword'))) &&
              (!url.searchParams.get('energyType') || v.energyType === url.searchParams.get('energyType')),
          ).length,
        page,
        pageSize: Number(url.searchParams.get('pageSize')),
      });
    }
  } else if (endpoint === '/gbos2/fleet/vehicles' && method === 'POST') {
    const vehicle = { ...body, id: 'synthetic-created', version: 0 };
    vehicles.unshift(vehicle);
    data = ok(vehicle);
  } else if (endpoint === '/gbos2/fleet/terminals') data = ok({ ...body, id: 'synthetic-terminal-1', version: 0 });
  else if (endpoint === '/gbos2/fleet/bindings') data = ok('synthetic-binding-1');
  else if (endpoint === '/gbos2/alarms/synthetic-alarm-1' && method === 'GET') data = ok({ ...alarm });
  else if (endpoint === '/gbos2/alarms/synthetic-alarm-1/handling') {
    if (conflict) {
      alarm = { ...alarm, version: alarm.version + 1, handleState: 'PROCESSING' };
      status = 409;
      data = { code: 'ALARM_VERSION_CONFLICT', message: '报警已被更新' };
    } else {
      alarm = { ...alarm, handleState: body.target, version: alarm.version + 1 };
      data = ok({ ...alarm });
    }
  } else if (endpoint === '/auth/logout') data = ok(null);
  else if (endpoint === '/auth/code') data = ok({ captchaEnabled: false, img: '', uuid: '' });
  else if (endpoint === '/auth/tenant/list')
    data = ok(
      tenantFeature
        ? { tenantEnabled: true, voList: [{ tenantId: 'synthetic-tenant', companyName: '合成测试企业' }] }
        : { tenantEnabled: false },
    );
  else {
    errors.push(`出现未定义接口：${method} ${endpoint}`);
    status = 404;
    data = { code: 404, msg: '未定义测试接口' };
  }
  if (method === 'POST' && delayWriteMs) await new Promise((resolve) => setTimeout(resolve, delayWriteMs));
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
}
function check(name, condition) {
  assert.ok(condition, name);
  checks.push(name);
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.GBOS2_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1060 },
      timezoneId: 'Asia/Shanghai',
      locale: 'zh-CN',
      reducedMotion: 'reduce',
    });
    await context.addInitScript(() => sessionStorage.setItem('G-BOS-2-Session', 'synthetic-fixture-session'));
    await context.route('**/dev-api/**', fixtures);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://127.0.0.1:5176/fleet');
    await page.getByText(vehicles[0].plateNo, { exact: true }).waitFor();
    check('车辆VO列与接口字段绑定', await page.getByText(vehicles[0].vin).isVisible());
    check('接口未支持的定位和在线列未出现', (await page.getByRole('columnheader', { name: '在线状态' }).count()) === 0);
    check('末页下一页气泡禁用', await page.getByRole('button', { name: '下一页', exact: true }).isDisabled());
    await page.screenshot({ path: path.join(out, '01-fleet-desktop.png'), fullPage: true });
    totalOverride = 21;
    await page.getByRole('button', { name: '刷新台账' }).click();
    await page.getByRole('button', { name: '下一页', exact: true }).click();
    await page.getByText('第 2 页', { exact: false }).waitFor();
    check(
      '分页将page传给后台且显示响应页码',
      requests
        .filter((r) => r.endpoint === '/gbos2/fleet/vehicles' && r.method === 'GET')
        .at(-1)
        .search.includes('page=2'),
    );
    await page.getByRole('button', { name: '上一页', exact: true }).click();
    await page.getByText('第 1 页', { exact: false }).waitFor();
    totalOverride = null;
    await page.getByRole('button', { name: '新建车辆', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    check('新建表单打开原生可访问对话框', await dialog.getByRole('heading', { name: '新建车辆档案' }).isVisible());
    await dialog.getByLabel('车辆识别码 / VIN').fill('SYNTHETIC-NEW');
    await dialog.getByLabel('车牌号', { exact: true }).fill('测试新车');
    await dialog.getByLabel('能源类型').fill('electric');
    delayWriteMs = 350;
    await dialog.getByRole('button', { name: '保存车辆' }).click();
    check(
      '提交中气泡和字段不可重复操作',
      (await dialog.getByRole('button', { name: '保存中…' }).isDisabled()) &&
        (await dialog.getByLabel('车牌号', { exact: true }).isDisabled()),
    );
    await dialog.locator('form').evaluate((form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await page.getByText('测试新车', { exact: true }).waitFor();
    delayWriteMs = 0;
    check(
      '重复触发表单只发送一次新建请求',
      requests.filter((r) => r.endpoint === '/gbos2/fleet/vehicles' && r.method === 'POST').length === 1,
    );
    const created = requests.find((r) => r.endpoint === '/gbos2/fleet/vehicles' && r.method === 'POST');
    check('新建车辆仅发送BO字段', JSON.stringify(Object.keys(created.body).sort()) === JSON.stringify(['energyType', 'plateNo', 'vin']));
    check(
      '保存后重读第一页',
      requests
        .filter((r) => r.endpoint === '/gbos2/fleet/vehicles' && r.method === 'GET')
        .at(-1)
        .search.includes('page=1'),
    );
    await page.getByRole('button', { name: '新建车辆', exact: true }).click();
    await page.keyboard.press('Escape');
    check('Escape关闭气泡触发的表单', (await page.getByRole('dialog').count()) === 0);

    await page.getByRole('button', { name: '详情', exact: true }).first().click();
    await page.getByRole('dialog').getByRole('heading', { name: '车辆档案详情' }).waitFor();
    check('详情面板绑定单车读取接口', await page.getByRole('dialog').getByText('SYNTHETIC-NEW', { exact: true }).isVisible());
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '编辑', exact: true }).first().click();
    await page.getByRole('dialog').getByLabel('能源类型').fill('氢燃料');
    await page.getByRole('dialog').getByRole('button', { name: '保存车辆', exact: true }).click();
    await page.getByText('车辆档案已保存', { exact: true }).waitFor();
    check(
      '编辑使用PUT并携带读取时版本',
      requests.find((r) => r.endpoint === '/gbos2/fleet/vehicles/synthetic-created' && r.method === 'PUT').body.expectedVersion === 0,
    );
    await page.getByLabel('车牌 / VIN关键词').fill('测试新车');
    const filteredRequest = page.waitForRequest(
      (request) => request.url().includes('/gbos2/fleet/vehicles?') && request.url().includes('keyword='),
    );
    await page.getByRole('button', { name: '查询车辆', exact: true }).click();
    await filteredRequest;
    await page.locator('tbody tr').filter({ hasText: '测试新车' }).waitFor();
    check(
      '车辆筛选真实请求keyword参数',
      requests
        .filter((r) => r.endpoint === '/gbos2/fleet/vehicles' && r.method === 'GET')
        .at(-1)
        .search.includes('keyword='),
    );
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出 CSV', exact: true }).click();
    const downloaded = await downloadEvent;
    const csv = fs.readFileSync(await downloaded.path(), 'utf8');
    check('导出CSV对应当前服务端筛选范围', csv.includes('测试新车') && !csv.includes('沪A'));
    await page.getByRole('button', { name: '导入 CSV', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByLabel('CSV 内容')
      .fill('vin,plateNo,energyType\nIMPORT-A,导入甲,electric\nIMPORT-B,导入乙,electric');
    check('导入预检前不能提交', await page.getByRole('dialog').getByRole('button', { name: '提交导入', exact: true }).isDisabled());
    await page.getByRole('dialog').getByRole('button', { name: '预检内容', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '提交导入', exact: true }).click();
    await page.getByText('已导入2辆车辆，整批保存成功', { exact: true }).waitFor();
    check('导入只发送标准化三列与rows批次', requests.find((r) => r.endpoint === '/gbos2/fleet/vehicles/import').body.rows.length === 2);
    await page.getByRole('button', { name: '重置筛选', exact: true }).click();
    await page.getByText('导入甲', { exact: true }).waitFor();
    await page.getByRole('row').filter({ hasText: '导入甲' }).getByRole('button', { name: '删除', exact: true }).click();
    check('删除先显示确认对话框', await page.getByRole('dialog').getByRole('heading', { name: '确认删除车辆档案' }).isVisible());
    await page.getByRole('dialog').getByRole('button', { name: '确认删除', exact: true }).click();
    await page.getByText('车辆档案已删除，变更审计已保留', { exact: true }).waitFor();
    check(
      '删除使用DELETE与expectedVersion',
      requests.some((r) => r.method === 'DELETE' && r.search === '?expectedVersion=0'),
    );
    await page.getByRole('row').filter({ hasText: '沪A·E01820' }).getByRole('button', { name: '删除', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '确认删除', exact: true }).click();
    await page.getByText('车辆已有绑定或报警记录，不能删除', { exact: true }).waitFor();
    check('被引用车辆删除失败保留确认窗口', await page.getByRole('dialog').isVisible());
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '绑定终端', exact: true }).first().click();
    await page.getByRole('heading', { name: '车辆与终端绑定', exact: true }).waitFor();
    check('行气泡将车辆ID带入绑定视图', (await page.getByLabel('车辆 ID', { exact: true }).inputValue()) === 'synthetic-created');
    await page.getByLabel('终端号', { exact: true }).fill('SYNTHETIC-TERMINAL');
    await page.getByLabel('协议类型').fill('standard-v1');
    await page.getByRole('button', { name: '登记终端', exact: true }).click();
    await page.getByRole('button', { name: '用于右侧绑定' }).waitFor();
    await page.getByRole('button', { name: '用于右侧绑定' }).click();
    check('终端登记回执传入绑定表单', (await page.getByLabel('终端 ID', { exact: true }).inputValue()) === 'synthetic-terminal-1');
    await page.getByLabel('绑定生效时间').fill('2026-10-28T14:35');
    await page.screenshot({ path: path.join(out, '02-terminals-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: '建立绑定', exact: true }).click();
    await page.getByText('绑定已建立', { exact: true }).waitFor();
    const bound = requests.find((r) => r.endpoint === '/gbos2/fleet/bindings');
    check('本地时间转换UTC且BO命名正确', bound.body.startsAt === '2026-10-28T06:35:00.000Z' && !('tenantId' in bound.body));
    await page.getByRole('link', { name: /报警处置/ }).click();
    await page.getByLabel('报警 ID', { exact: true }).fill('synthetic-alarm-1');
    await page.getByRole('button', { name: '读取事件', exact: true }).click();
    await page.getByRole('heading', { name: '报警事实' }).waitFor();
    check(
      '未处理状态不提供直接结案',
      (await page.getByLabel('本次操作').getByRole('option', { name: '已处理', exact: true }).count()) === 0,
    );
    await page.getByLabel('本次操作').selectOption('PROCESSING');
    await page.getByLabel('处理原因').fill('合成测试：认领并开始核查');
    await page.screenshot({ path: path.join(out, '03-alarm-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: '提交处置', exact: true }).click();
    await page.getByText('处置已保存，记录版本已更新').waitFor();
    check('提交携带原始expectedVersion', requests.find((r) => r.endpoint.endsWith('/handling')).body.expectedVersion === 0);
    check('处置不改变事件恢复事实', await page.getByText('事件已结束', { exact: true }).isVisible());
    conflict = true;
    await page.getByLabel('本次操作').selectOption('HANDLED');
    await page.getByLabel('处理原因').fill('冲突时保留的合成说明');
    const writesBefore = requests.filter((r) => r.endpoint.endsWith('/handling')).length;
    await page.getByRole('button', { name: '提交处置', exact: true }).click();
    await page.getByText(/记录已被更新，已读取最新状态/).waitFor();
    check('409保留原因', (await page.getByLabel('处理原因').inputValue()) === '冲突时保留的合成说明');
    check('409不自动重试写操作', requests.filter((r) => r.endpoint.endsWith('/handling')).length === writesBefore + 1);
    check('409重置动作要求用户重新判断', (await page.getByLabel('本次操作').inputValue()) === '');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(out, '04-alarm-mobile.png'), fullPage: true });
    check('手机视图无整页横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check('手机可以退出登录', await page.getByRole('button', { name: '退出登录', exact: true }).isVisible());
    await page.getByRole('link', { name: /车辆台账/ }).click();
    await page.getByText('测试新车', { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, '05-fleet-mobile.png'), fullPage: true });
    check('手机主导航仅当前视图高亮', (await page.locator('nav .router-link-active').count()) === 1);
    check('手机车辆表格局部滚动，整页不溢出', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    failList = true;
    await page.getByRole('button', { name: '刷新台账' }).click();
    await page.getByText('测试依赖不可用，请稍后重试').waitFor();
    check('查询失败呈现接口原因，保留旧数据', await page.getByText('测试新车', { exact: true }).isVisible());
    failList = false;
    await page.getByRole('button', { name: '退出登录', exact: true }).click();
    await page.getByRole('heading', { name: '登录工作空间' }).waitFor();
    check('退出删除独立会话', (await page.evaluate(() => sessionStorage.getItem('G-BOS-2-Session'))) === null);
    await page.screenshot({ path: path.join(out, '06-login-mobile.png'), fullPage: true });
    await context.close();
    sessionPermissions = ['gbos2:vehicle:list', 'gbos2:alarm:query'];
    const readOnly = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await readOnly.addInitScript(() => sessionStorage.setItem('G-BOS-2-Session', 'read-only-fixture'));
    await readOnly.route('**/dev-api/**', fixtures);
    const viewer = await readOnly.newPage();
    await viewer.goto('http://127.0.0.1:5176/fleet');
    await viewer.getByText('测试新车', { exact: true }).waitFor();
    check('只读角色没有新建气泡', (await viewer.getByRole('button', { name: '新建车辆', exact: true }).count()) === 0);
    check('只读角色没有绑定气泡', (await viewer.getByRole('button', { name: '绑定终端', exact: true }).count()) === 0);
    expireList = true;
    await viewer.getByRole('button', { name: '刷新台账' }).click();
    await viewer.getByRole('heading', { name: '登录工作空间' }).waitFor();
    check('401退出私有视图并删除令牌', (await viewer.evaluate(() => sessionStorage.getItem('G-BOS-2-Session'))) === null);
    tenantFeature = false;
    const tenantResponse = viewer.waitForResponse((response) => response.url().endsWith('/auth/tenant/list'));
    await viewer.reload();
    await tenantResponse;
    await viewer.locator('.login-form .bubble--primary:not(:disabled)').waitFor();
    check('认证接口关闭租户时不要求企业输入', (await viewer.getByLabel('所属企业', { exact: true }).count()) === 0);
    check('验证码关闭时不显示验证码输入', (await viewer.getByLabel('图形验证码', { exact: true }).count()) === 0);
    check('未请求旧模拟或不存在接口', errors.length === 0);
    await readOnly.close();
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify({ checks, errors, requestCount: requests.length, fixtureOnly: true }, null, 2),
    );
    if (fs.existsSync(path.join(out, 'failure.txt'))) fs.unlinkSync(path.join(out, 'failure.txt'));
    console.log(JSON.stringify({ checks: checks.length, errors, screenshots: 6 }));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  fs.writeFileSync(path.join(out, 'failure.txt'), error.stack);
  console.error(error);
  process.exitCode = 1;
});
