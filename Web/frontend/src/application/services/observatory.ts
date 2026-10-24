import {
  createObservation,
  OBSERVATION_REGIONS,
  OBSERVATION_SITES,
  type ObservationScenario,
  type ObservationSite,
  type ObservationSnapshot,
  type LatencyBucket
} from '@/infrastructure/api/ops/observatory-demo';
export function latencyPercentile(histogram: LatencyBucket[], percentile = 0.95): number | null {
  const total = histogram.reduce((sum, bucket) => sum + bucket.count, 0);
  if (!total || percentile <= 0 || percentile > 1) return null;
  let cumulative = 0;
  for (const bucket of [...histogram].sort((a, b) => a.upperMs - b.upperMs)) {
    cumulative += bucket.count;
    if (cumulative >= Math.ceil(total * percentile)) return bucket.upperMs;
  }
  return null;
}
export function aggregateObservation(sites: ObservationSite[]) {
  const histogram = new Map<number, number>();
  for (const site of sites) for (const bucket of site.histogram) histogram.set(bucket.upperMs, (histogram.get(bucket.upperMs) ?? 0) + bucket.count);
  const buckets = Array.from(histogram, ([upperMs, count]) => ({ upperMs, count })).sort((a, b) => a.upperMs - b.upperMs);
  const requests = sites.reduce((sum, site) => sum + site.requests, 0);
  const errors = sites.reduce((sum, site) => sum + site.errors, 0);
  return {
    requests,
    qps: requests / 2,
    bytes: sites.reduce((sum, site) => sum + site.responseBytes, 0),
    errors,
    errorPercent: requests ? (errors / requests) * 100 : null,
    meanMs: requests ? Math.round(buckets.reduce((sum, bucket) => sum + bucket.upperMs * bucket.count, 0) / requests) : null,
    p95Ms: latencyPercentile(buckets),
    available: sites.some((site) => site.health !== 'unknown'),
    regions: OBSERVATION_REGIONS.map((region, index) => ({ ...region, requests: sites.reduce((sum, site) => sum + site.regions[index], 0) }))
  };
}
export function selectObservation(snapshot: ObservationSnapshot, siteId: string) {
  const sites = snapshot.sites.filter((site) => siteId === 'all' || site.id === siteId);
  const hosts = snapshot.hosts.filter((host) => sites.some((site) => site.hostId === host.id));
  return { ...aggregateObservation(sites), sites, hosts };
}
export interface ObservationState {
  siteId: string;
  minutes: 5 | 15 | 60;
  scenario: ObservationScenario;
  paused: boolean;
  hidden: boolean;
  snapshot: ObservationSnapshot;
}
export class ObservatorySession {
  private listeners = new Set<() => void>();
  private state: ObservationState;
  constructor(at = Date.now()) {
    this.state = { siteId: 'all', minutes: 15, scenario: 'normal', paused: false, hidden: false, snapshot: createObservation(0, 'normal', at) };
  }
  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(state: ObservationState) {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
  setSite(siteId: string) {
    if (siteId === 'all' || OBSERVATION_SITES.some((site) => site.id === siteId)) this.publish({ ...this.state, siteId });
  }
  setWindow(minutes: number) {
    if ([5, 15, 60].includes(minutes)) this.publish({ ...this.state, minutes: minutes as 5 | 15 | 60 });
  }
  setScenario(scenario: ObservationScenario) {
    if (!['normal', 'peak', 'latency', 'fault', 'offline'].includes(scenario)) return;
    this.publish({ ...this.state, scenario, snapshot: createObservation(this.state.snapshot.tick, scenario, this.state.snapshot.at) });
  }
  setPaused(paused: boolean) {
    this.publish({ ...this.state, paused });
  }
  setHidden(hidden: boolean) {
    this.publish({ ...this.state, hidden });
  }
  advance(at = Date.now()) {
    if (!this.state.paused && !this.state.hidden)
      this.publish({ ...this.state, snapshot: createObservation(this.state.snapshot.tick + 1, this.state.scenario, at) });
  }
  history() {
    const { snapshot, scenario, siteId, minutes } = this.state;
    // Authorized synthetic history, not fabricated real observations or retained server data.
    return Array.from({ length: minutes + 1 }, (_, index) => {
      const at = snapshot.at - (minutes - index) * 60000;
      const frame = index === minutes ? snapshot : createObservation(Math.floor(at / 60000), scenario, at);
      return { at, ...selectObservation(frame, siteId) };
    });
  }
}
