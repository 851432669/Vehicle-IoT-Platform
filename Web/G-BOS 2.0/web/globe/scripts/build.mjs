import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const pointerCss = await readFile(path.join(root, '../workspace/public/brand/platform-pointer.css'), 'utf8');
const languageCss = await readFile(path.join(root, '../workspace/public/brand/language-switch.css'), 'utf8');
const waitingCss = await readFile(path.join(root, '../workspace/src/app/waiting-generating.css'), 'utf8');
const source = path.join(root, 'src/presentation/reference/agent-cockpit');
const output = path.join(root, 'public/agent-cockpit');
await mkdir(path.join(output, 'cache'), { recursive: true });
const upstreamCss = (await readFile(path.join(source, 'src/index.css'), 'utf8')).replace(/^@import url\([^\n]+\);\s*/m, '');
let fonts = '';
for (const weight of [400, 500, 600, 700, 800]) {
  const bytes = await readFile(path.join(root, `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff2`));
  // 字体独立指纹缓存，浏览器只下载用到的字重，先用系统字体绘制。
  const name = `jetbrains-${weight}-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.woff2`;
  await writeFile(path.join(output, 'cache', name), bytes);
  fonts += `@font-face{font-family:"JetBrains Mono";font-style:normal;font-weight:${weight};font-display:swap;src:url(/globe/cache/${name}) format('woff2');}`;
}
// 受限 iframe 仅读取公开静态素材，不访问宿主存储、业务接口或父窗口 DOM。
const bootstrap = `const memory=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),clear:()=>memory.clear()}});localStorage.setItem('agent-cockpit-theme','dark');`;
await mkdir(output, { recursive: true });
for (const kind of ['globe']) {
  const traffic = kind !== 'original';
  const globe = kind === 'globe';
  const result = await build({
    entryPoints: [path.join(source, globe ? 'browser/globe-main.tsx' : traffic ? 'browser/traffic-main.tsx' : 'browser/main.tsx')],
    bundle: true,
    write: false,
    outdir: path.join(output, 'cache'),
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    publicPath: '/globe/cache',
    format: 'iife',
    jsx: 'automatic',
    minify: true,
    target: 'es2020',
    alias: { '@': path.join(root, 'src') },
    // 大素材单独缓存，避免首次显示必须解析整包 Base64；解码器仍随程序提供。
    loader: { '.svg': 'dataurl', '.bin': 'file', '.glb': 'file', '.wasm': 'base64' },
    // The Draco UMD wrapper has dormant Node branches; the browser path never requires these.
    external: ['fs', 'path'],
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'compact-globe-textures',
        setup(builder) {
          // 构建时缩小 GPU 纹理并转 WebP，保留原始图片与授权文件。
          builder.onResolve({ filter: /\.jpg$/ }, args => ({
            path: path.resolve(args.resolveDir, args.path) + '.webp', namespace: 'globe-texture'
          }));
          builder.onLoad({ filter: /\.webp$/, namespace: 'globe-texture' }, async args => ({
            contents: await sharp(args.path.slice(0, -5)).resize({ width: 2048, withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
            loader: 'file'
          }));
        }
      },
      {
        name: 'isolated-presentation',
        setup(builder) {
          builder.onResolve({ filter: /components\/Console\/WebConsoleModal$/ }, () => ({ path: path.join(source, 'browser/VisualConsole.tsx') }));
          if (traffic)
            builder.onLoad({ filter: /components[\\/]Stage[\\/]MainStage\.tsx$/ }, async (args) => {
              let contents = await readFile(args.path, 'utf8');
              const replacements = {
                '../../constants/config': '../../../browser/traffic-config',
                '#030605': '#040c14',
                '#06100c': '#081923',
                '#040a08': '#07131c',
                '#34d996': '#4fc5da',
                '#e6fff4': '#e0f9ff',
                '#3dffa6': '#91ffe1',
                '#a6efcf': '#a8d7e5',
                '#3d8f6f': '#508ba2',
                '#143327': '#1a3b4b',
                '#4c9f7f': '#698e9f',
                '#eeede8': '#eef4f5',
                '#f6f5f1': '#f8fbfb',
                '#151515': '#238ca4',
                '#000000': '#153c51',
                '#1a1a1a': '#1c576b',
                '#7d7c77': '#547e8b',
                '#d2d0c9': '#c4d9de',
                '#86857f': '#5d7f8e',
                '61,255,166': '79,197,218',
                '125,255,208': '138,235,218',
                'AGENT REASONING & DISPATCH': 'SITE TRAFFIC INGEST',
                'AI SYNTHESIS & EXECUTION': 'METRIC AGGREGATION',
                'WORKSPACE & RUNTIME KERNEL': 'OPERATIONS OBSERVABILITY',
                'AI AGENT TELEMETRY / PIPELINE STATE': 'SITE METRICS / 2 SECOND WINDOW',
                'ACTIVE AGENTS': 'ACTIVE SITES',
                'EVENTS DISPATCHED': 'RESPONSES OK',
                'Browser preview · simulated telemetry · no desktop connection': '汇总指标视图 · 全部模拟 · 不承载业务请求',
                'Real-time AI telemetry pipeline': '模拟汇总指标通道',
                'Quality:': 'Success ratio:'
              };
              for (const [from, to] of Object.entries(replacements)) contents = contents.split(from).join(to);
              const inject = (anchor, replacement) => {
                if (contents.split(anchor).length !== 2) throw new Error(`Traffic effect anchor changed: ${anchor}`);
                contents = contents.replace(anchor, replacement);
              };
              contents = `import { drawTrafficEffects } from '../../../browser/traffic-effects';\n` + contents;
              inject(
                '// 9. Dark Mode Scanline Glitch',
                `drawTrafficEffects(c, realStageDataRef.current?.trafficAlert, pkts, hubsRef.current, G, t, P.dark, bez);
      // 9. Dark Mode Scanline Glitch`
              );
              contents = contents.replace(
                'const pkts = packetsRef.current;',
                `const pkts = packetsRef.current;
          const events = realStageDataRef.current?.totalEvents || 0;
          const desired = events ? Math.min(168, Math.max(18, Math.round(events / 80))) : 0;
          if (pkts.length > desired) pkts.length = desired;
          while (pkts.length < desired) { const packet = newPacket(true); if (!packet) break; pkts.push(packet); }`
              );
              return { contents, loader: 'tsx', resolveDir: path.dirname(args.path) };
            });
        }
      }
    ]
  });
  await mkdir(path.join(output, 'cache'), { recursive: true });
  for (const file of result.outputFiles) await writeFile(file.path, file.contents);
  const script = result.outputFiles.find(file => file.path.endsWith('.js'));
  const day = result.outputFiles.find(file => path.basename(file.path).startsWith('earth_day_reference_4k'));
  // HTML头部立即发起关键脚本和地表图请求，避免按HTML→程序→贴图串行等待。
  const preloads = `<link rel="preload" as="script" href="/globe/cache/${path.basename(script.path)}"><link rel="preload" as="image" crossorigin="anonymous" href="/globe/cache/${path.basename(day.path)}">`;
  const css =
    upstreamCss +
    (traffic ? await readFile(path.join(source, 'browser/traffic.css'), 'utf8') : '') +
    (globe ? await readFile(path.join(source, 'browser/globe.css'), 'utf8') : '');
  const title = globe
    ? 'Vehicle IoT · 地球星环 · 车队监控（模拟）'
    : traffic
      ? 'Vehicle IoT · 流量监控 · 模拟'
      : 'AgentCockpit 原版浏览器预览 · 全部模拟';
  const loader = `<div id="globe-loading" class="gbos-generating" role="status" aria-label="正在加载地球大屏"><div class="gbos-generating-wrapper" aria-hidden="true">${Array.from('Generating...').map(letter => `<span class="gbos-generating-letter">${letter}</span>`).join('')}<div class="gbos-generating-circle"></div></div></div>`;
  // HTML 先显示原版等待动画；公开素材仅允许从当前站点的固定目录加载。
  const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'"><title>${title}</title>${preloads}<style>${fonts}${css}${pointerCss}${waitingCss}${languageCss}#globe-loading[hidden]{display:none}</style></head><body><div id="root"></div>${loader}<script>${bootstrap}</script><script defer src="/globe/cache/${path.basename(script.path)}" onerror="document.getElementById('globe-loading').textContent='大屏资源加载失败，请重试';window.parent.postMessage({channel:'gbos2:scene',state:'failed',message:'大屏资源加载失败，请重试'},'*')"></script></body></html>`;
  await writeFile(path.join(output, globe ? 'globe.html' : traffic ? 'index.html' : 'original.html'), html);
  // 静态大屏按内容指纹缓存，车队数据仍通过受授权的父窗口消息传入。
  const version = createHash('sha256').update(html).digest('hex').slice(0, 12);
  await mkdir(path.join(output, 'cache'), { recursive: true });
  await writeFile(path.join(output, 'cache', `globe-${version}.html`), html);
  await writeFile(path.join(output, 'manifest.json'), JSON.stringify({ asset: `/globe/cache/globe-${version}.html` }));

  console.log(
    `${globe ? 'Standalone fleet globe' : traffic ? 'Traffic observatory' : 'Original reference'} built (shell ${Math.round(Buffer.byteLength(html) / 1024)} KB; resources ${Math.round(result.outputFiles.reduce((sum, file) => sum + file.contents.length, 0) / 1024)} KB, individually cached)`
  );
}
await writeFile(path.join(output, 'LICENSE'), await readFile(path.join(source, 'LICENSE')));
await writeFile(path.join(output, 'FONT-LICENSE'), await readFile(path.join(source, 'FONT-LICENSE')));
await writeFile(path.join(output, 'REACT-LICENSE'), await readFile(path.join(root, 'node_modules/react/LICENSE')));
await writeFile(path.join(output, 'REACT-DOM-LICENSE'), await readFile(path.join(root, 'node_modules/react-dom/LICENSE')));
for (const name of ['EARTH-MIGRATION-LICENSE', 'THREE-LICENSE', 'DRACO-LICENSE']) {
  await writeFile(path.join(output, name), await readFile(path.join(source, 'browser/globe-assets', name)));
}
await writeFile(
  path.join(output, 'ASSET-NOTICES.txt'),
  `Traffic observatory 3D globe asset notices

- Earth day and cloud maps: Solar System Scope, https://www.solarsystemscope.com/textures/
  CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ (adapted for the simulated globe).
- Earth night/surface maps: three.js example textures (NASA Blue Marble / Black Marble derived),
  MIT-licensed three.js repository. https://github.com/mrdoob/three.js
- Milky Way panorama and 42,000-star catalogue: NASA/Goddard Space Flight Center Scientific
  Visualization Studio, "Deep Star Maps 2020" (Gaia DR2, Hipparcos-2, Tycho-2), public domain.
  https://svs.gsfc.nasa.gov/4851
- International Space Station model: NASA 3D Resources, public domain.
  https://github.com/nasa/NASA-3D-Resources
  NASA does not endorse this project.
- Interactive demo map tiles: © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
  (online requests only for the visible map; no prefetch).
- Draco decoder: Google Draco, Apache License 2.0.
- Three.js: MIT License. Earth-migration visuals: MIT License (see EARTH-MIGRATION-LICENSE).

All vehicle anchors, the Zhangzhou Port headquarters coordinate and all traffic links shown in the
observatory are synthetic demo data. The ISS model is deliberately scaled up for visibility.
`
);
