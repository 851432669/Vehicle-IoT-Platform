/** 底图适配配置：统一使用WGS84输入；未来百度适配器在此增加坐标转换与授权参数。 */
export const OPEN_MAP = {
  id: "osm",
  name: "OpenStreetMap",
  tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  maxZoom: 19,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
} as const;
