/** 大屏的车队事实只来自父工作台授权消息，不再维护独立的18辆演示车。 */
export type FleetVehicle = {
  id: string;
  name: string;
  regionId?: string;
  regionName?: string;
  status: string;
  speed?: number | null;
  soc?: number | null;
  longitude?: number;
  latitude?: number;
  recordedAt?: string;
  mileageKm?: number;
  runtimeHours?: number;
};
export type FleetSnapshot = {
  vehicles: FleetVehicle[];
  metrics: {
    at?: string;
    snapshotDate?: string;
    source?: string;
    alarms?: number;
    alarmsByVehicle?: Record<string, number>;
  };
};
/** 选择区域后各面板使用同一子集；全球总数等于监控中心可见车辆数。 */
export function selectGlobeFleet(
  snapshot: FleetSnapshot | null,
  regionId = "",
) {
  const vehicles = (snapshot?.vehicles || []).filter(
    (v) => !regionId || v.regionId === regionId,
  );
  const running = vehicles.filter((v) => v.status === "行驶").length,
    offline = vehicles.filter((v) =>
      ["离线", "未知"].includes(v.status),
    ).length;
  return {
    at: snapshot?.metrics.at ? Date.parse(snapshot.metrics.at) : null,
    vehicles,
    regions: new Set(vehicles.map((v) => v.regionId).filter(Boolean)).size,
    total: vehicles.length,
    online: vehicles.length - offline,
    running,
    offline,
    parked: vehicles.length - running - offline,
    alarms: snapshot?.metrics.alarmsByVehicle
      ? vehicles.reduce(
          (sum, v) => sum + (snapshot.metrics.alarmsByVehicle?.[v.id] || 0),
          0,
        )
      : (snapshot?.metrics.alarms ?? null),
    mileageKm: vehicles.reduce((sum, v) => sum + (v.mileageKm || 0), 0),
    runtimeHours: vehicles.reduce((sum, v) => sum + (v.runtimeHours || 0), 0),
    averageSpeed: vehicles.length
      ? vehicles.reduce((sum, v) => sum + (v.speed || 0), 0) / vehicles.length
      : null,
  };
}
