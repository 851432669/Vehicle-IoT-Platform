import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';

// 运行前先 npm run build；PLAYWRIGHT_MODULE 可指向本机已有的 Playwright 模块。
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const workspace = path.resolve(root, '../workspace');
const publicRoot = path.join(root, 'public/agent-cockpit');
const checks = [];
const hits = new Map();
let queryGate = null;
const metrics = { snapshotDate: '2026-11-05', at: '2026-11-05T15:58:33Z', alarms: 0 };
const vehicles = Array.from({ length: 100 }, (_, i) => ({
  id: `test-${i}`, name: `SIM-${i}`, regionId: 'east-asia', regionName: '中国华东',
  status: '行驶', speed: 45, soc: 80, longitude: 121.47, latitude: 31.23
}));
/** 编译真实宿主组件，接口使用固定夹具，不依赖本机账号和生产数据。 */
const harness = await build({
  stdin: { contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {GlobeScreen} from './src/components/sites/gbos/GlobeScreen';
import {DataPage} from './src/components/sites/gbos/DataPage';
import {MonitorMap} from './src/components/sites/gbos/MonitorMap';
import {setBackendMode} from './src/components/sites/gbos/business-api';
setBackendMode(true);
function Fixture(){const[mode,setMode]=useState('query'),[count,setCount]=useState(0);return <div className="gbos-app"><header className="topbar"><button onClick={()=>setCount(v=>v+1)}>导航标记{count}</button><button onClick={()=>setMode('query')}>报表夹具</button><button onClick={()=>setMode('map')}>地图夹具</button></header><div className="workspace-tabs">工作区</div><div className="route-workspace">{mode==='query'?<DataPage title="今日里程" columns={[{key:'name',label:'车辆'}]} filters={[{kind:'input',label:'车辆'}]} rows={[]} notify={()=>{}}/>:<div style={{height:'100%'}}><MonitorMap vehicles={[{id:'fixture',name:'测试车',regionId:'east-asia',status:'行驶',longitude:121.47,latitude:31.23}]} onSelect={()=>{}} notify={()=>{}}/></div>}</div></div>}
createRoot(document.getElementById('app')).render(location.pathname==='/workspace-fixture'?<Fixture/>:<GlobeScreen/>);
`, resolveDir: workspace, loader: 'tsx' },
  bundle: true, write: false, minify: true, format: 'iife', jsx: 'automatic',
  alias: { react: path.join(workspace, 'node_modules/react'), 'react-dom': path.join(workspace, 'node_modules/react-dom') },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_GBOS2_GLOBE_ASSET': '"/globe/globe.html"' }
});
const css = (await Promise.all(['globals.css','design-system.css','variant.css','atlas-navigation.css','atlas-exact-effects.css','responsive.css','waiting-generating.css'].map(name => fs.readFile(path.join(workspace,'src/app',name),'utf8')))).join('\n');
const types = { '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'application/javascript', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
/** 保留生产的大屏沙箱、CSP、静态目录与无凭据 CORS 语义。 */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    hits.set(url.pathname, (hits.get(url.pathname) || 0) + 1);
    if (url.pathname.startsWith('/api/')) {
      if (queryGate && url.pathname.endsWith('/query')) await queryGate;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ code: 200, data: url.pathname.endsWith('/query') ? { rows: vehicles, total: 100 } : metrics }));
      return;
    }
    if (url.pathname.startsWith('/map-tiles/')) {
      res.setHeader('Content-Type','image/png');res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII=','base64'));return;
    }
    if (url.pathname === '/' || url.pathname === '/workspace-fixture') {
      res.setHeader('Content-Type', 'text/html');
      res.end(`<style>${css}</style><div id="app"></div><script>${harness.outputFiles[0].text}</script>`);
      return;
    }
    if (!url.pathname.startsWith('/globe/')) { res.writeHead(404).end(); return; }
    const file = path.resolve(publicRoot, '.' + url.pathname.slice('/globe'.length));
    if (!file.startsWith(publicRoot + path.sep)) { res.writeHead(403).end(); return; }
    const bytes = await fs.readFile(file);
    if (url.pathname.startsWith('/globe/cache/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    res.setHeader('Content-Type', types[path.extname(file)] || 'text/plain');
    if (['.html', '.js'].includes(path.extname(file)) && req.headers['accept-encoding']?.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.end(gzipSync(bytes));
    } else res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}), headless: true });
/** 等待真实地表首帧，而不是 iframe 的 load 事件。 */
async function ready(page) {
  await page.waitForFunction(() => document.querySelector('main.gbos-globe-screen')?.getAttribute('aria-busy') === 'false');
  assert.equal(await page.locator('.globe-screen-loader').count(), 0);
  return page.frames().find(frame => frame.url().includes('/globe/'));
}
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error('Browser:', error.message); });
  let releaseDay, releaseDetails;
  const dayGate = new Promise(resolve => { releaseDay = resolve; });
  const detailGate = new Promise(resolve => { releaseDetails = resolve; });
  // 刻意卡住关键贴图和非关键资源，验证等待层没有提前消失。
  await page.route('**/globe/cache/**', async route => {
    const url = route.request().url();
    if (url.includes('earth_day_')) await dayGate;
    else if (!url.endsWith('.js') && !url.endsWith('.html')) await detailGate;
    await route.continue();
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('.globe-screen-loader .gbos-generating').waitFor();
  const frame = page.frames().find(frame => frame.url().includes('/globe/')) || await page.waitForEvent('framenavigated', { predicate: frame => frame.url().includes('/globe/') });
  await frame.locator('canvas[data-ready="false"]').waitFor();
  assert.equal(await page.locator('.globe-screen-loader').isVisible(), true);
  releaseDay();
  await ready(page);
  const critical = [...hits.entries()].filter(([url]) => url.includes('earth_day_reference_4k') || (url.includes('/globe-main-') && url.endsWith('.js')));
  assert.equal(critical.length, 2);
  assert(critical.every(([, count]) => count === 1), 'Preload downloaded critical resources twice');
  assert.equal(await frame.locator('canvas').getAttribute('data-assets'), 'pending');
  checks.push('等待关键地表首帧；云层、星表和卫星未完成也能先交互');
  releaseDetails();
  await frame.locator('canvas[data-assets="ready"][data-stars="ready"][data-satellite="iss"]').waitFor({ timeout: 60000 });
  await frame.evaluate(() => document.fonts.ready);
  assert(await frame.evaluate(() => [...document.fonts].some(font => font.family.includes('JetBrains Mono') && font.status === 'loaded')), 'External font failed in sandbox');
  assert.match(await frame.locator('.fleet-kpis').innerText(), /100/);
  assert.match(await frame.locator('.globe-regions button').first().innerText(), /100/);
  assert.equal(await frame.evaluate(() => window.origin), 'null');
  assert.deepEqual(errors, []);
  await frame.getByRole('button', { name: '暂停自转' }).click();
  await frame.getByRole('button', { name: '恢复自转' }).waitFor();
  checks.push('沙箱资源 CORS/CSP、100辆车、卫星解码与缩放可用，无页面异常');
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH });
  await frame.getByRole('button', { name: '放大地球' }).click();
  await frame.getByRole('button', { name: '缩小地球' }).click();
  await page.close();

  const failed = await browser.newPage();
  let failDay = true;
  await failed.route('**/earth_day_*.webp', route => failDay ? route.abort() : route.continue());
  await failed.goto(origin, { waitUntil: 'domcontentloaded' });
  await failed.getByRole('button', { name: '重新加载', exact: true }).waitFor();
  assert.match(await failed.locator('.globe-screen-load-message').innerText(), /地表影像加载失败/);
  failDay = false;
  await failed.getByRole('button', { name: '重新加载', exact: true }).click();
  await ready(failed);
  checks.push('关键影像失败有提示，重试可恢复且不重新登录');
  await failed.close();

  const partial = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await partial.route('**/milkyway*.webp', route => route.abort());
  await partial.goto(origin, { waitUntil: 'domcontentloaded' });
  const mobileFrame = await ready(partial);
  await mobileFrame.locator('canvas[data-assets="partial"]').waitFor();
  assert.equal(await mobileFrame.locator('canvas').getAttribute('data-ready'), 'true');
  checks.push('手机尺寸可用；非关键背景失败不遮挡地球');
  await partial.close();

  const shell = await browser.newPage();
  let releaseScript;
  const scriptGate = new Promise(resolve => { releaseScript = resolve; });
  await shell.route('**/globe/cache/*.js', async route => { await scriptGate; await route.continue(); });
  await shell.goto(origin + '/globe/globe.html', { waitUntil: 'commit' });
  await shell.locator('#globe-loading').waitFor();
  assert.equal(await shell.locator('#root').innerHTML(), '');
  releaseScript();
  await shell.locator('canvas[data-ready="true"]').waitFor();
  await shell.waitForFunction(() => document.getElementById('globe-loading').hidden);
  checks.push('程序尚未下载时，独立 HTML 已显示原版等待动画');
  await shell.close();

  const warm = await browser.newPage();
  await warm.goto(origin + '/globe/globe.html');
  await warm.locator('canvas[data-assets="ready"][data-stars="ready"][data-satellite="iss"]').waitFor({ timeout: 60000 });
  const first = new Map(hits);
  await warm.reload();
  await warm.locator('canvas[data-ready="true"]').waitFor();
  for (const [url, count] of first) {
    if (url.startsWith('/globe/cache/') && !url.endsWith('.html')) assert.equal(hits.get(url), count, 'Repeated asset download: ' + url);
  }
  checks.push('重复打开命中浏览器静态缓存，不重新下载程序与已缓存贴图');
  await warm.close();
  const content = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const external = [];
  await content.route('**/*', route => {
    if (route.request().url().startsWith(origin)) return route.continue();
    external.push(route.request().url());return route.abort();
  });
  await content.goto(origin + '/workspace-fixture');
  await content.locator('.table-card[aria-busy="false"]').waitFor();
  assert.equal(await content.locator('.gbos-generating').count(), 0);
  // 快响应不会闪出动画；同筛选条件的重复查询也使用真实 pending 状态。
  await content.evaluate(() => {
    window.visibleWaitFrames = 0;
    window.stopWaitProbe = false;
    const probe = () => { const e=document.querySelector('.gbos-generating');if(e&&getComputedStyle(e).visibility==='visible'&&Number(getComputedStyle(e).opacity)>.05)window.visibleWaitFrames++;if(!window.stopWaitProbe)requestAnimationFrame(probe); };probe();
  });
  const quick = content.waitForResponse(response => response.url().includes('/reports/today/query'));
  await content.getByRole('button',{name:'查询',exact:true}).click();await quick;
  await content.locator('.table-card[aria-busy="false"]').waitFor();
  assert.equal(await content.evaluate(() => window.visibleWaitFrames),0);
  await content.evaluate(() => { window.stopWaitProbe=true; });
  let releaseQuery;
  queryGate = new Promise(resolve => { releaseQuery=resolve; });
  await content.getByRole('button',{name:'查询',exact:true}).click();
  await content.locator('.table-card[aria-busy="true"]').waitFor();
  await content.locator('.gbos-generating').waitFor();
  const region = await content.locator('.route-workspace').boundingBox(), overlay = await content.locator('.gbos-generating').boundingBox();
  assert(overlay.y >= region.y && overlay.x >= region.x && overlay.y+overlay.height <= region.y+region.height+1,'Loading overlay escaped content region');
  await content.getByRole('button',{name:'导航标记0',exact:true}).click();
  await content.getByRole('button',{name:'导航标记1',exact:true}).waitFor();
  releaseQuery();queryGate=null;
  await content.locator('.table-card[aria-busy="false"]').waitFor();
  assert.equal(await content.locator('.gbos-generating').count(),0);
  checks.push('快查询不闪动画；慢查询仅覆盖内容区，顶部导航可操作，完成即消失');
  await content.getByRole('button',{name:'地图夹具',exact:true}).click();
  await content.waitForFunction(() => [...document.querySelectorAll('.leaflet-tile')].some(image => image.complete&&image.naturalWidth>0));
  assert(external.every(url => !url.includes('openstreetmap.org')), 'Browser still requests external OSM tiles');
  const tileRequests = [...hits.keys()].filter(url => url.startsWith('/map-tiles/'));
  assert(tileRequests.length>0);
  checks.push('浏览器瓦片全部请求本站；外网不可达时夹具地图仍绘制成功');
  await content.close();
  const report = { checks };
  if (process.env.REPORT_PATH) await fs.writeFile(process.env.REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
