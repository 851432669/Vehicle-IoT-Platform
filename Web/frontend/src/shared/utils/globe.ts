export type Vector3 = [number, number, number];
const radians = Math.PI / 180;
export function globeVector(lon: number, lat: number): Vector3 {
  return [Math.cos(lat * radians) * Math.sin(lon * radians), Math.sin(lat * radians), Math.cos(lat * radians) * Math.cos(lon * radians)];
}
export function globeProject(vector: Vector3, yaw: number, pitch: number) {
  const lon = yaw * radians,
    lat = pitch * radians;
  const [x, y, z] = vector;
  return {
    x: x * Math.cos(lon) - z * Math.sin(lon),
    y: -x * Math.sin(lat) * Math.sin(lon) + y * Math.cos(lat) - z * Math.sin(lat) * Math.cos(lon),
    z: x * Math.cos(lat) * Math.sin(lon) + y * Math.sin(lat) + z * Math.cos(lat) * Math.cos(lon)
  };
}
export function globeArc(from: Vector3, to: Vector3, progress: number, lift = 0.2): Vector3 {
  const dot = Math.max(
    -1,
    Math.min(
      1,
      from.reduce((sum, value, index) => sum + value * to[index], 0)
    )
  );
  const angle = Math.acos(dot);
  const divisor = Math.sin(angle);
  const a = Math.abs(divisor) < 0.00001 ? 1 - progress : Math.sin((1 - progress) * angle) / divisor;
  const b = Math.abs(divisor) < 0.00001 ? progress : Math.sin(progress * angle) / divisor;
  const vector = from.map((value, index) => value * a + to[index] * b) as Vector3;
  const length = Math.hypot(...vector);
  if (length < 0.00001) return [0, 1 + lift, 0];
  return vector.map((value) => (value / length) * (1 + Math.sin(progress * Math.PI) * lift)) as Vector3;
}
