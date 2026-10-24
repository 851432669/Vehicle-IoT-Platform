import type { TrafficAlert, TrafficTone } from '@/application/services/traffic-alerts';
import type { BezierCurve, DynamicPacket } from '../src/types';

export function alertColor(tone: TrafficTone, dark: boolean) {
  return {
    normal: dark ? '#8aebda' : '#167768',
    critical: dark ? '#ff526e' : '#bd173e',
    warning: dark ? '#ffc265' : '#995500',
    unknown: dark ? '#91a4b8' : '#526779',
    recovery: dark ? '#6effbe' : '#08784a'
  }[tone];
}

/** Shares the original stage clock; pause/hidden/reduced motion freeze every effect. */
export function drawTrafficEffects(
  c: CanvasRenderingContext2D,
  alert: TrafficAlert | undefined,
  packets: DynamicPacket[],
  hubs: { x: number; y: number }[],
  geometry: { cx: number; cy: number; R2: number; narrow: boolean },
  time: number,
  dark: boolean,
  point: (curve: BezierCurve, t: number) => number[]
) {
  if (!alert || alert.tone === 'normal') return;
  const { tone, signal } = alert;
  const color = alertColor(tone, dark);
  const interrupted = tone === 'unknown';
  const pulse = 0.5 + Math.sin(time * 2) * 0.5;
  c.save();
  c.globalCompositeOperation = 'source-over';
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineCap = 'round';
  // Segmented perimeter scanner: slow movement instead of full-screen flashing.
  for (let segment = 0; segment < 9; segment++) {
    const start = (segment * Math.PI * 2) / 9 + (interrupted ? 0 : time * 0.14);
    c.globalAlpha = interrupted ? 0.3 : 0.18 + pulse * 0.23;
    c.lineWidth = tone === 'critical' ? 3 : 1.5;
    c.beginPath();
    c.arc(geometry.cx, geometry.cy, geometry.R2 + 10, start, start + (interrupted ? 0.18 : 0.44));
    c.stroke();
  }
  // These are symbolic warning packets, not individual captured network requests.
  if (tone === 'critical' || tone === 'warning') {
    const fraction = tone === 'critical' ? Math.max(0.28, Math.min(0.65, signal.errorPercent / 25)) : 0.24;
    for (let index = 0; index < packets.length; index++) {
      if (((index * 37) % 100) / 100 > fraction) continue;
      const packet = packets[index];
      const head = signal.kind === 'latency' ? packet.u * 0.7 : packet.u;
      const tail = Math.max(0, head - (signal.kind === 'latency' ? 0.16 : 0.07));
      c.beginPath();
      for (let step = 0; step <= 10; step++) {
        const [x, y] = point(packet.q, tail + ((head - tail) * step) / 10);
        if (!step) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.globalAlpha = dark ? 0.9 : 0.8;
      c.lineWidth = signal.kind === 'latency' ? 2 : 2.6;
      c.shadowColor = color;
      c.shadowBlur = dark ? 9 : 0;
      c.stroke();
      const [x, y] = point(packet.q, head);
      c.fillRect(x - 2, y - 2, 4, 4);
    }
  }
  c.shadowBlur = 0;
  // Nodes remain identifiable even without color or motion.
  hubs.forEach((hub, index) => {
    const radius = 22 + (interrupted ? 0 : ((time * 0.28 + index * 0.3) % 1) * 30);
    c.setLineDash(interrupted ? [4, 7] : []);
    c.globalAlpha = interrupted ? 0.45 : 0.65 - (radius - 22) / 70;
    c.lineWidth = 1;
    c.beginPath();
    c.arc(hub.x - 6, hub.y, radius, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
    c.font = `600 ${geometry.narrow ? 7 : 9}px Consolas,monospace`;
    c.textAlign = 'right';
    c.fillText(interrupted ? 'SIGNAL LOST' : tone === 'recovery' ? 'RECOVERED' : 'ATTENTION', hub.x - 28, hub.y + 34);
  });
  c.restore();
}
