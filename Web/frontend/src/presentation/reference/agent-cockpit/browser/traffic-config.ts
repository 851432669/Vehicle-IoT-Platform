export { GLYPH, TAU, mulberry32 } from '../src/constants/config';
export const SPIN = 0.13;
export const FONT = '"JetBrains Mono","Microsoft YaHei",ui-monospace,monospace';
export const CONFIG = { workflows: ['站点流量接入', '指标聚合', '运维输出'] };
export const CODEBITS = [
  'REQUEST RATE / req/s',
  'RESPONSE BYTES / MB',
  'LATENCY P95 / ms',
  'HTTP 2xx / 4xx / 5xx',
  'SITE METRICS / AGGREGATED',
  'REGIONAL TRAFFIC / SYNTHETIC'
];
export const SOURCE_CATALOG = [
  { tag: 'SITE_WEB', proto: 'HTTP', bus: 'WEB' },
  { tag: 'API_TOTAL', proto: 'HTTP', bus: 'API' },
  { tag: 'STATIC_TOTAL', proto: 'HTTP', bus: 'CDN' }
];
export const TAG_POOL = ['G-BOS', 'FLEET', 'ENERGY', 'PORTAL', 'METRICS', 'HTTP', 'P95', 'REGION'];
