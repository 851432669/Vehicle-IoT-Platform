// Local presentation fixtures only. This adapter never calls a business site or an API.
export type TrafficScenario = 'normal' | 'busy' | 'fault' | 'offline';
export type TrafficHealth = 'healthy' | 'warning' | 'error' | 'offline';
export interface TrafficSite {
  id: string;
  name: string;
  category: string;
  requests: number;
  bytes: number;
  latencyMs: number;
  errors: number;
  health: TrafficHealth;
}
export interface TrafficFrame {
  tick: number;
  collectedAt: number;
  sites: TrafficSite[];
}
export const trafficScenarios: { id: TrafficScenario; label: string }[] = [
  { id: 'normal', label: '平稳运行' },
  { id: 'busy', label: '访问高峰' },
  { id: 'fault', label: '服务异常' },
  { id: 'offline', label: '采集中断' }
];
export const trafficSites = [
  { id: 'gbos', name: 'G-BOS', category: '车联网业务站' },
  { id: 'logistics-demo', name: 'Fleet Link', category: '物流站点 · 虚构' },
  { id: 'energy-demo', name: 'Energy Hub', category: '能源站点 · 虚构' }
];
export const TRAFFIC_STEP_MS = 2000;

export function createTrafficFrame(tick: number, scenario: TrafficScenario, collectedAt: number): TrafficFrame {
  return {
    tick,
    collectedAt,
    sites: trafficSites.map((site, index) => {
      const offline = scenario === 'offline';
      const fault = scenario === 'fault' && index === 0;
      const wave = (Math.sin(tick * 0.43 + index * 1.9) + 1) / 2;
      const requests = offline ? 0 : Math.round((120 - index * 29 + wave * 90) * (scenario === 'busy' ? 3.2 : 1));
      return {
        ...site,
        requests,
        bytes: requests * (740 + index * 130),
        latencyMs: offline ? 0 : Math.round(32 + index * 13 + wave * 28 + (fault ? 460 : scenario === 'busy' ? 80 : 0)),
        errors: offline ? 0 : Math.round(requests * (fault ? 0.16 : 0.002)),
        health: offline ? 'offline' : fault ? 'error' : scenario === 'busy' ? 'warning' : 'healthy'
      };
    })
  };
}
