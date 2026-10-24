import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'src/presentation/reference/agent-cockpit');
const output = path.join(root, 'public/agent-cockpit');
const upstreamCss = (await readFile(path.join(source, 'src/index.css'), 'utf8')).replace(/^@import url\([^\n]+\);\s*/m, '');
let fonts = '';
for (const weight of [400, 500, 600, 700, 800]) {
  const bytes = await readFile(path.join(root, `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff2`));
  fonts += `@font-face{font-family:"JetBrains Mono";font-style:normal;font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');}`;
}
// Opaque-origin iframe: no host storage, network, desktop bridge, or parent DOM access.
const bootstrap = `const memory=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),clear:()=>memory.clear()}});localStorage.setItem('agent-cockpit-theme','dark');`;
await mkdir(output, { recursive: true });
for (const traffic of [false, true]) {
  const result = await build({
    entryPoints: [path.join(source, traffic ? 'browser/traffic-main.tsx' : 'browser/main.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    minify: true,
    target: 'es2020',
    alias: { '@': path.join(root, 'src') },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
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
              inject('// 9. Dark Mode Scanline Glitch', `drawTrafficEffects(c, realStageDataRef.current?.trafficAlert, pkts, hubsRef.current, G, t, P.dark, bez);
      // 9. Dark Mode Scanline Glitch`);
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
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const css = upstreamCss + (traffic ? await readFile(path.join(source, 'browser/traffic.css'), 'utf8') : '');
  const title = traffic ? 'Vehicle IoT · 流量监控 · 模拟' : 'AgentCockpit 原版浏览器预览 · 全部模拟';
  const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>${title}</title><style>${fonts}${css}</style></head><body><div id="root"></div><script>${bootstrap}${js}</script></body></html>`;
  await writeFile(path.join(output, traffic ? 'index.html' : 'original.html'), html);
  console.log(`${traffic ? 'Traffic observatory' : 'Original reference'} built (${Math.round(Buffer.byteLength(html) / 1024)} KB, self-contained)`);
}
await writeFile(path.join(output, 'LICENSE'), await readFile(path.join(source, 'LICENSE')));
await writeFile(path.join(output, 'FONT-LICENSE'), await readFile(path.join(source, 'FONT-LICENSE')));
await writeFile(path.join(output, 'REACT-LICENSE'), await readFile(path.join(root, 'node_modules/react/LICENSE')));
await writeFile(path.join(output, 'REACT-DOM-LICENSE'), await readFile(path.join(root, 'node_modules/react-dom/LICENSE')));
