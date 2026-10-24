/** Synthetic operations data. No requests, visitor IPs, credentials or business payloads. */
export type ObservationScenario = 'normal' | 'peak' | 'latency' | 'fault' | 'offline';
export type ObservationHealth = 'normal' | 'busy' | 'error' | 'unknown';
export type LatencyBucket = { upperMs: number; count: number };
export interface ObservationSite {
  id: string;
  name: string;
  label: string;
  hostId: string;
  requests: number;
  responseBytes: number;
  errors: number;
  histogram: LatencyBucket[];
  health: ObservationHealth;
  regions: number[];
}
export interface ObservationHost {
  id: string;
  name: string;
  location: string;
  cpu: number | null;
  memory: number | null;
  disk: number | null;
  diskReadMB: number | null;
  diskWriteMB: number | null;
  netInMB: number | null;
  netOutMB: number | null;
}
export interface ObservationSnapshot {
  tick: number;
  at: number;
  scenario: ObservationScenario;
  sites: ObservationSite[];
  hosts: ObservationHost[];
}
export const OBSERVATION_SITES = [
  { id: 'gbos', name: 'G-BOS', label: '车联网业务网站', hostId: 'edge-01', base: 920 },
  { id: 'fleet', name: 'Fleet Link', label: '物流网站 · 虚构', hostId: 'edge-01', base: 560 },
  { id: 'energy', name: 'Energy Hub', label: '能源网站 · 虚构', hostId: 'edge-02', base: 360 },
  { id: 'portal', name: '企业官网', label: '展示网站 · 虚构', hostId: 'edge-02', base: 240 }
];
export const OBSERVATION_REGIONS = [
  { id: 'east-asia', name: '中国华东', country: '中国', lon: 121.5, lat: 31.2, share: 0.32 },
  { id: 'south-asia', name: '中国华南', country: '中国', lon: 113.3, lat: 23.1, share: 0.23 },
  { id: 'singapore', name: '新加坡', country: '新加坡', lon: 103.8, lat: 1.4, share: 0.15 },
  { id: 'japan', name: '日本', country: '日本', lon: 139.7, lat: 35.7, share: 0.11 },
  { id: 'europe', name: '欧洲', country: '欧洲', lon: 8.7, lat: 50.1, share: 0.12 },
  { id: 'america', name: '北美', country: '北美', lon: -122.4, lat: 37.8, share: 0.07 }
];
export const OBSERVATION_SCENARIOS: { id: ObservationScenario; name: string }[] = [
  { id: 'normal', name: '平稳运行' },
  { id: 'peak', name: '访问高峰' },
  { id: 'latency', name: '高延迟' },
  { id: 'fault', name: '站点异常' },
  { id: 'offline', name: '采集中断' }
];
const bounds = [10, 25, 50, 100, 200, 500, 1000, 2000];
function distribute(count: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const result = weights.map((weight) => Math.floor((count * weight) / sum));
  result[result.length - 1] += count - result.reduce((a, b) => a + b, 0);
  return result;
}
export function createObservation(tick: number, scenario: ObservationScenario, at: number): ObservationSnapshot {
  const sites = OBSERVATION_SITES.map((definition, index) => {
    const wave = 1 + Math.sin(tick * 0.31 + index * 1.6) * 0.19 + Math.sin(tick * 0.079 + index) * 0.08;
    const requests = scenario === 'offline' ? 0 : Math.round(definition.base * wave * (scenario === 'peak' ? 2.8 : 1) * 2);
    const failed = scenario === 'fault' && index === 0;
    const slow = scenario === 'latency' && index === 0;
    const weights = failed ? [1, 2, 6, 14, 22, 28, 18, 9] : slow ? [1, 4, 10, 20, 25, 25, 12, 3] : scenario === 'peak' ? [1, 5, 18, 35, 25, 12, 3, 1] : [5, 20, 38, 30, 6, 1, 0, 0];
    const counts = distribute(requests, weights);
    return {
      ...definition,
      requests,
      responseBytes: requests * (1240 + index * 181),
      errors: Math.round(requests * (failed ? 0.12 : 0.002)),
      histogram: bounds.map((upperMs, i) => ({ upperMs, count: counts[i] })),
      health: (scenario === 'offline' ? 'unknown' : failed ? 'error' : slow || scenario === 'peak' ? 'busy' : 'normal') as ObservationHealth,
      regions: distribute(
        requests,
        OBSERVATION_REGIONS.map((region, i) => region.share * (1 + Math.sin(index + i) * 0.2))
      )
    };
  });
  const offline = scenario === 'offline';
  const hosts = ['edge-01', 'edge-02'].map((id, index) => {
    const load = scenario === 'peak' ? 37 : scenario === 'fault' && index === 0 ? 22 : 0;
    return {
      id,
      name: `应用节点 ${index + 1}`,
      location: index ? '新加坡 · 模拟部署' : '华东 · 模拟部署',
      cpu: offline ? null : Math.round(23 + load + index * 8 + Math.sin(tick * 0.19 + index) * 9),
      memory: offline ? null : Math.round(48 + index * 10 + load * 0.25 + Math.sin(tick * 0.07) * 3),
      disk: offline ? null : 42 + index * 15,
      diskReadMB: offline ? null : 12 + load * 0.8 + (1 + Math.sin(tick * 0.17)) * 8,
      diskWriteMB: offline ? null : 4 + load * 0.3 + (1 + Math.cos(tick * 0.23)) * 5,
      netInMB: offline ? null : sites.filter((site) => site.hostId === id).reduce((sum, site) => sum + site.requests * 280, 0) / 2 / 1048576,
      netOutMB: offline ? null : sites.filter((site) => site.hostId === id).reduce((sum, site) => sum + site.responseBytes, 0) / 2 / 1048576
    };
  });
  return { tick, at, scenario, sites, hosts };
}
