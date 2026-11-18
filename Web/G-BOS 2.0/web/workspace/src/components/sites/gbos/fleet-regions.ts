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
