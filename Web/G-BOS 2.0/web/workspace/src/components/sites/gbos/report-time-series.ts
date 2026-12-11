import { telemetryTime } from "./beijing-time";

export const FREEZE_HALF_WINDOW = 10 * 60_000;
type FreezePoint = { time: number; speed: number | null; soc: number | null };

function measured(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function freezeSamples(rows: Record<string, unknown>[], trigger: number): FreezePoint[] {
  return rows.flatMap(row => {
    const time = telemetryTime(row.recordedAt ?? row.gpsTime ?? row.时间);
    return Number.isFinite(time) && Math.abs(time - trigger) <= FREEZE_HALF_WINDOW
      ? [{ time, speed: measured(row.speed ?? row.车速), soc: measured(row.soc ?? row.剩余电量) }] : [];
  }).sort((a, b) => a.time - b.time);
}

export function freezeGeometry(points: FreezePoint[], trigger: number) {
  const intervals = points.slice(1).map((point, index) => point.time - points[index].time)
    .filter(interval => interval > 0).sort((a, b) => a - b);
  const gap = Math.max(2000, (intervals[Math.floor(intervals.length / 2)] ?? 1000) * 4);
  const speedMax = points.reduce((max, point) => Math.max(max, point.speed ?? 0), 20);
  const project = (key: "speed" | "soc", max: number) => {
    const runs: { x: number; y: number }[][] = [];
    let current: { x: number; y: number }[] = [];
    let previous = -Infinity;
    for (const row of points) {
      const value = row[key];
      if (value === null || row.time - previous > gap) current = [];
      if (value !== null) {
        if (!current.length) runs.push(current);
        current.push({ x: (row.time - trigger + FREEZE_HALF_WINDOW) / (2 * FREEZE_HALF_WINDOW), y: value / max });
      }
      previous = row.time;
    }
    return runs;
  };
  return { speed: project("speed", speedMax), soc: project("soc", 100), speedMax };
}
