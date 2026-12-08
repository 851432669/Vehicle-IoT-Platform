import type { Vehicle } from "./data";

export const fleetRegions = [
  { id: "east-asia", name: "中国华东", lon: 121.5, lat: 31.2 },
  { id: "south-asia", name: "中国华南", lon: 113.3, lat: 23.1 },
  { id: "singapore", name: "新加坡", lon: 103.8, lat: 1.4 },
  { id: "japan", name: "日本", lon: 139.7, lat: 35.7 },
  { id: "europe", name: "欧洲", lon: 8.7, lat: 50.1 },
  { id: "america", name: "北美", lon: -122.4, lat: 37.8 },
];

export function fleetRegion(longitude?: number, latitude?: number) {
  if (longitude == null || latitude == null || !Number.isFinite(longitude) ||
      !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90 ||
      (longitude === 0 && latitude === 0)) return undefined;
  const distance = (region: (typeof fleetRegions)[number]) => {
    const lon = ((longitude - region.lon + 540) % 360) - 180;
    return Math.hypot(lon * Math.cos((latitude + region.lat) * Math.PI / 360), latitude - region.lat);
  };
  const nearest = fleetRegions.reduce((best, region) => distance(region) < distance(best) ? region : best);
  return distance(nearest) < 12 ? nearest : undefined;
}

export function monitorVehicleGroup(vehicle: Vehicle): string {
  return vehicle.customGroup || vehicle.regionName ||
    fleetRegion(vehicle.longitude, vehicle.latitude)?.name || vehicle.group || "未分组";
}

/** 监控中心侧栏的分组排序：先按固定区域顺序，其余按中文名称。 */
const monitorRegionOrder = ["中国华东", "中国华南", "新加坡", "日本", "欧洲", "北美"];
export function sortMonitorGroups(a: string, b: string) {
  const ia = monitorRegionOrder.indexOf(a);
  const ib = monitorRegionOrder.indexOf(b);
  if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  return a.localeCompare(b, "zh-CN");
}

/** 把 /gbos2/monitor/query 的一行映射为前端 Vehicle；与监控中心完全一致，供各页面复用分组字段。 */
export function readMonitorVehicle(row: Record<string, unknown>, organization = "当前组织"): Vehicle {
  const longitude = row.longitude == null ? undefined : Number(row.longitude);
  const latitude = row.latitude == null ? undefined : Number(row.latitude);
  const region = Number.isFinite(longitude) && Number.isFinite(latitude) ? fleetRegion(longitude, latitude) : undefined;
  const text = (value: unknown) => String(value ?? "");
  return {
    id: text(row.id || row._id), name: text(row.name || row.车牌号), terminal: text(row.terminal || row.终端号),
    status: text(row.status) || "未知", group: text(row.group || row.组织名称) || organization,
    soc: row.soc == null ? null : Number(row.soc), speed: row.speed == null ? null : Number(row.speed),
    favorite: Boolean(row.favorite), customGroup: text(row.customGroup), importedGroup: text(row.importedGroup),
    importedTerminal: text(row.importedTerminal), selfNo: text(row.selfNo), vin: text(row.vin),
    productionNo: text(row.productionNo), longitude, latitude,
    recordedAt: text(row.recordedAt), lastReceivedAt: text(row.lastReceivedAt), receptionSource: text(row.receptionSource),
    regionId: text(row.regionId) || region?.id || "", regionName: text(row.regionName) || region?.name || "", source: text(row.source),
  };
}
