/** Local synthetic fleet only. Coordinates and daily totals are illustrative. */
export const GLOBE_DEMO_VEHICLES_PER_REGION = 3;
export function globeDemoPosition(node: { lon: number; lat: number }, vehicle: number, phase: number) {
  const t = phase * 0.017 + vehicle * 1.7;
  return {
    lon: node.lon + Math.sin(t) * 0.022 + (vehicle - 1) * 0.018,
    lat: node.lat + Math.cos(t * 0.83) * 0.012 + (vehicle - 1) * 0.008
  };
}
export function globeDemoSpeed(node: { lat: number }, vehicle: number, phase: number) {
  const t = phase * 0.017 + vehicle * 1.7;
  const east = Math.cos(t) * 0.022 * 0.017 * 111.32 * Math.cos((node.lat * Math.PI) / 180);
  const north = -Math.sin(t * 0.83) * 0.012 * 0.83 * 0.017 * 111.32;
  return Math.hypot(east, north) * (3600 / 1.5);
}

export type GlobeLinkCondition = 'healthy' | 'latency' | 'fault';
export interface GlobeDemoLink {
  regionId: string;
  condition: GlobeLinkCondition;
  latencyMs: number | null;
  lossPercent: number;
}
export const GLOBE_LINK_LABELS: Record<GlobeLinkCondition, string> = { healthy: '正常', latency: '高延迟', fault: '故障' };
export function createGlobeDemoLinks(at: number, mixed = true): GlobeDemoLink[] {
  const ids = ['east-asia', 'south-asia', 'singapore', 'japan', 'europe', 'america'];
  return ids.map((regionId, index) => {
    const condition: GlobeLinkCondition = mixed ? (index === 2 ? 'fault' : index === 1 || index === 4 ? 'latency' : 'healthy') : 'healthy';
    return {
      regionId,
      condition,
      latencyMs:
        condition === 'fault'
          ? null
          : Math.round((condition === 'latency' ? 1200 : 55 + index * 13) + Math.sin(at / 6000 + index) * (condition === 'latency' ? 130 : 8)),
      lossPercent: condition === 'fault' ? 100 : condition === 'latency' ? 2.4 : 0
    };
  });
}
