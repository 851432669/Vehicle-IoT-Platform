import React, { useEffect, useRef, useState } from 'react';
import land from '@/shared/assets/maps/earth-land.json';
import landDots from '@/shared/assets/maps/earth-dots.json';
import { globeArc, globeProject, globeVector, type Vector3 } from '@/shared/utils/globe';
import { OBSERVATION_REGIONS } from '@/infrastructure/api/ops/observatory-demo';
import type { selectObservation } from '@/application/services/observatory';
import type { TrafficAlert } from '@/application/services/traffic-alerts';
import { alertColor } from './traffic-effects';

type TrafficView = ReturnType<typeof selectObservation>;
const coastlines = (land as number[][][][]).flatMap((polygon) => polygon.map((ring) => ring.map(([lon, lat]) => globeVector(lon, lat))));
const surfaceDots = (landDots as number[][]).map(([lon, lat]) => globeVector(lon, lat));
const grid: Vector3[][] = [];
for (let lon = -180; lon < 180; lon += 20) grid.push(Array.from({ length: 91 }, (_, index) => globeVector(lon, -90 + index * 2)));
for (let lat = -60; lat <= 60; lat += 20) grid.push(Array.from({ length: 181 }, (_, index) => globeVector(-180 + index * 2, lat)));
const vectors = OBSERVATION_REGIONS.map((region) => globeVector(region.lon, region.lat));
const routeTargets = [2, 2, 0, 2, 0, 4];
const arcs = vectors.map((from, index) =>
  Array.from({ length: 81 }, (_, step) => globeArc(from, vectors[routeTargets[index]], step / 80, index > 3 ? 0.28 : 0.15))
);
const stars = Array.from({ length: 180 }, (_, index) => ({
  x: ((index * 139.13) % 997) / 997,
  y: ((index * 71.33) % 659) / 659,
  alpha: 0.12 + (index % 5) * 0.06
}));

export function GlobeStage({ view, paused, theme, alert }: { view: TrafficView; paused: boolean; theme: string; alert: TrafficAlert }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const settings = useRef({ view, paused, theme, alert });
  settings.current = { view, paused, theme, alert };
  const rotation = useRef({ yaw: 105, pitch: 17, zoom: 1, dragging: false, x: 0, y: 0, moved: false, selected: '', dirty: true });
  const hits = useRef<{ x: number; y: number; index: number }[]>([]);
  const [selected, setSelected] = useState('');
  const [failed, setFailed] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const rotating = useRef(true);
  rotating.current = autoRotate;
  useEffect(() => {
    rotation.current.dirty = true;
  }, [view, theme, alert]);
  function focus(index: number) {
    const region = OBSERVATION_REGIONS[index];
    rotation.current.yaw = region.lon;
    rotation.current.pitch = Math.min(40, region.lat * 0.6);
    rotation.current.selected = region.id;
    rotation.current.dirty = true;
    setSelected(region.id);
    setAutoRotate(false);
  }
  function zoom(delta: number) {
    rotation.current.zoom = Math.max(0.72, Math.min(1.45, rotation.current.zoom + delta));
    rotation.current.dirty = true;
  }
  useEffect(() => {
    const element = canvas.current,
      wrapper = container.current;
    const context = element?.getContext('2d');
    if (!element || !wrapper || !context) {
      setFailed(true);
      return;
    }
    let width = 0,
      height = 0,
      frame = 0,
      last = 0,
      time = 0;
    function resize() {
      const box = wrapper!.getBoundingClientRect(),
        dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = box.width;
      height = box.height;
      element!.width = Math.round(width * dpr);
      element!.height = Math.round(height * dpr);
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
      rotation.current.dirty = true;
    }
    const observer = new ResizeObserver(resize);
    observer.observe(wrapper);
    resize();
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(-Math.sign(event.deltaY) * 0.07);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    function paint(now: number) {
      frame = requestAnimationFrame(paint);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const state = settings.current,
        r = rotation.current,
        c = context!;
      if (state.paused && !r.dirty) return;
      r.dirty = false;
      if (!state.paused) {
        time += dt;
        if (!r.dragging && rotating.current) r.yaw += dt * 2.2;
      }
      const dark = state.theme !== 'light';
      const alerting = state.alert.tone !== 'normal';
      const warningColor = alertColor(state.alert.tone, dark);
      const cx = width * (width < 700 ? 0.5 : 0.515),
        cy = height * (width < 700 ? 0.35 : 0.51),
        radius = Math.min(height * 0.42, width * (width < 700 ? 0.34 : 0.275)) * r.zoom;
      const ink = dark ? '#9ceef6' : '#165e78',
        line = dark ? '#3baec1' : '#247f9a',
        bg = dark ? '#040c14' : '#edf4f5';
      c.clearRect(0, 0, width, height);
      c.fillStyle = bg;
      c.fillRect(0, 0, width, height);
      const glow = c.createRadialGradient(cx, cy, radius * 0.7, cx, cy, radius * 1.75);
      glow.addColorStop(0, dark ? '#0b35453b' : '#c2e6e344');
      glow.addColorStop(0.6, dark ? '#10516830' : '#cae8ee66');
      glow.addColorStop(1, 'transparent');
      c.fillStyle = glow;
      c.fillRect(0, 0, width, height);
      for (const star of stars) {
        c.globalAlpha = star.alpha;
        c.fillStyle = line;
        c.fillRect(star.x * width, star.y * height, 1, 1);
      }
      c.globalAlpha = 1;
      const project = (vector: Vector3) => {
        const p = globeProject(vector, r.yaw, r.pitch);
        return { x: cx + p.x * radius, y: cy - p.y * radius, z: p.z };
      };
      function ring(index: number, front: boolean) {
        const rx = radius * (1.33 + index * 0.13),
          ry = radius * (0.3 + index * 0.11),
          angle = [-0.3, 0.36, -0.9][index];
        function point(t: number) {
          const x = Math.cos(t) * rx,
            y = Math.sin(t) * ry;
          return { x: cx + x * Math.cos(angle) - y * Math.sin(angle), y: cy + x * Math.sin(angle) + y * Math.cos(angle) };
        }
        c.beginPath();
        for (let step = 0; step <= 120; step++) {
          const t = (front ? 0 : Math.PI) + (step / 120) * Math.PI,
            p = point(t);
          if (!step) c.moveTo(p.x, p.y);
          else c.lineTo(p.x, p.y);
        }
        c.strokeStyle = alerting && index === 1 ? warningColor : index === 1 ? '#6593ce' : line;
        c.setLineDash(state.alert.tone === 'unknown' ? [5, 10] : []);
        c.globalAlpha = alerting && index === 1 ? (front ? 0.85 : 0.35) : front ? 0.52 : 0.2;
        c.lineWidth = index === 1 ? (alerting ? 1.4 : 0.7) : 1;
        c.stroke();
        c.setLineDash([]);
        if (state.view.available)
          for (let particle = 0; particle < 6; particle++) {
            const t = (time * 0.24 + (particle / 6) * Math.PI * 2 + index) % (Math.PI * 2);
            if (Math.sin(t) >= 0 !== front) continue;
            const p = point(t);
            c.globalAlpha = front ? 0.9 : 0.25;
            c.fillStyle = alerting && (index === 1 || particle % 3 === 0) ? warningColor : index === 1 ? '#8cadfc' : '#a2ffe6';
            c.shadowBlur = 10;
            c.shadowColor = alerting ? warningColor : line;
            c.beginPath();
            c.arc(p.x, p.y, alerting && index === 1 ? 2.4 : 1.6, 0, Math.PI * 2);
            c.fill();
            c.shadowBlur = 0;
          }
        c.globalAlpha = 1;
      }
      [0, 1, 2].forEach((index) => ring(index, false));
      const ocean = c.createRadialGradient(cx - radius * 0.35, cy - radius * 0.4, radius * 0.1, cx, cy, radius);
      ocean.addColorStop(0, dark ? '#11374b' : '#d8f0f5');
      ocean.addColorStop(0.6, dark ? '#092838' : '#c7e8ef');
      ocean.addColorStop(1, dark ? '#05131f' : '#a4ccda');
      c.beginPath();
      c.arc(cx, cy, radius, 0, Math.PI * 2);
      c.fillStyle = ocean;
      c.fill();
      c.save();
      c.beginPath();
      c.arc(cx, cy, radius, 0, Math.PI * 2);
      c.clip();
      function path(points: Vector3[], fill = false) {
        c.beginPath();
        let drawing = false,
          visible = 0;
        for (const vector of points) {
          const p = project(vector);
          if (p.z < 0.005) {
            drawing = false;
            continue;
          }
          visible++;
          if (drawing) c.lineTo(p.x, p.y);
          else {
            c.moveTo(p.x, p.y);
            drawing = true;
          }
        }
        if (fill && visible > 2) {
          c.fillStyle = dark ? '#1b5c6c66' : '#8cc8bd99';
          c.fill();
        }
        c.stroke();
      }
      c.strokeStyle = dark ? '#39788e40' : '#24718c30';
      c.lineWidth = 0.55;
      grid.forEach((points) => path(points));
      c.strokeStyle = dark ? '#5bc1cb88' : '#367e8799';
      c.lineWidth = 0.8;
      coastlines.forEach((points) => path(points));
      for (const vector of surfaceDots) {
        const p = project(vector);
        if (p.z <= 0.01) continue;
        c.globalAlpha = 0.13 + p.z * 0.35;
        c.fillStyle = dark ? '#7ee6d7' : '#378c8d';
        c.fillRect(p.x, p.y, 1.2, 1.2);
      }
      c.globalAlpha = 1;
      for (let i = 0; i < vectors.length; i++)
        for (let point = 0; point < 40; point++) {
          const region = OBSERVATION_REGIONS[i],
            angle = point * 2.399,
            distance = Math.sqrt(point) * 0.7;
          const p = project(globeVector(region.lon + Math.cos(angle) * distance, region.lat + Math.sin(angle) * distance));
          if (p.z <= 0) continue;
          c.fillStyle = dark ? '#6edcd9' : '#1d8b94';
          c.globalAlpha = 0.18 + (point % 4) * 0.1;
          c.fillRect(p.x, p.y, 1, 1);
        }
      c.globalAlpha = 1;
      c.restore();
      c.beginPath();
      c.arc(cx, cy, radius + 1, 0, Math.PI * 2);
      c.strokeStyle = '#79d5ef88';
      c.lineWidth = 1.3;
      c.shadowBlur = 16;
      c.shadowColor = '#35a8d5';
      c.stroke();
      c.shadowBlur = 0;
      hits.current = [];
      if (state.view.available)
        arcs.forEach((arc, index) => {
          const active = !r.selected || OBSERVATION_REGIONS[index].id === r.selected;
          c.strokeStyle = index > 3 ? '#939fdf' : '#6ce0da';
          c.lineWidth = active ? 1.2 : 0.7;
          c.globalAlpha = active ? 0.7 : 0.15;
          c.beginPath();
          let drawing = false;
          for (const vector of arc) {
            const p = project(vector);
            if (p.z < 0 && Math.hypot(p.x - cx, p.y - cy) < radius) {
              drawing = false;
              continue;
            }
            if (drawing) c.lineTo(p.x, p.y);
            else {
              c.moveTo(p.x, p.y);
              drawing = true;
            }
          }
          c.stroke();
          const count = Math.max(1, Math.min(5, Math.ceil(state.view.regions[index].requests / 700)));
          for (let particle = 0; particle < count; particle++) {
            const step = Math.floor(((time * 0.2 + particle / count + index * 0.17) % 1) * 80),
              p = project(arc[step]);
            if (p.z < 0 && Math.hypot(p.x - cx, p.y - cy) < radius) continue;
            c.globalAlpha = active ? 0.95 : 0.2;
            c.fillStyle = '#c9fff2';
            c.shadowBlur = 8;
            c.shadowColor = '#74f0df';
            c.beginPath();
            c.arc(p.x, p.y, 2, 0, Math.PI * 2);
            c.fill();
            c.shadowBlur = 0;
          }
        });
      c.globalAlpha = 1;
      vectors.forEach((vector, index) => {
        const p = project(vector),
          region = OBSERVATION_REGIONS[index];
        if (p.z < 0.08) return;
        hits.current.push({ x: p.x, y: p.y, index });
        const active = r.selected === region.id,
          tone = state.view.available ? '#a5ffe5' : '#7891a1';
        c.strokeStyle = tone;
        c.globalAlpha = 0.35;
        c.beginPath();
        c.arc(p.x, p.y, 8 + Math.sin(time * 1.8 + index) * 2, 0, Math.PI * 2);
        c.stroke();
        c.globalAlpha = 1;
        c.fillStyle = tone;
        c.beginPath();
        c.arc(p.x, p.y, active ? 4 : 2.5, 0, Math.PI * 2);
        c.fill();
        c.font = `${active ? 600 : 400} 10px 'Microsoft YaHei',sans-serif`;
        c.fillStyle = ink;
        c.textAlign = 'left';
        c.fillText(region.name, p.x + 12, p.y - 8);
      });
      [0, 1, 2].forEach((index) => ring(index, true));
      if (alerting) {
        c.strokeStyle = warningColor;
        c.globalAlpha = 0.22 + Math.sin(time * 2) * 0.08;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(cx, cy, radius * 1.08, time * 0.12, time * 0.12 + Math.PI * 1.6);
        c.stroke();
        c.globalAlpha = 1;
      }
      c.strokeStyle = dark ? '#224357' : '#b1cbd4';
      c.lineWidth = 1;
      for (const direction of [-1, 1]) {
        c.beginPath();
        const x = cx + direction * radius * 1.57;
        c.moveTo(x - direction * 20, cy - 20);
        c.lineTo(x, cy - 20);
        c.lineTo(x, cy + 20);
        c.lineTo(x - direction * 20, cy + 20);
        c.stroke();
      }
      c.fillStyle = dark ? '#668c9e' : '#416a7b';
      c.font = '8px Consolas,monospace';
      c.textAlign = 'center';
      c.fillText(alerting ? '站点告警同步 · 星环颜色不表示地区故障定位' : 'REGIONAL AGGREGATES / SYNTHETIC ACCESS ORIGINS', cx, height - 19);
    }
    frame = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
    };
  }, []);
  const selectedData = view.regions.find((region) => region.id === selected);
  return (
    <main className="globe-stage" ref={container}>
      {failed ? (
        <div className="globe-fallback">当前浏览器无法绘制地球，请使用下方地区列表查看模拟流量。</div>
      ) : (
        <canvas
          ref={canvas}
          aria-label="全球访问来源模拟流量地球，可拖动旋转和滚轮缩放"
          onPointerDown={(event) => {
            rotation.current.dragging = true;
            rotation.current.moved = false;
            rotation.current.x = event.clientX;
            rotation.current.y = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const r = rotation.current;
            if (!r.dragging) return;
            const dx = event.clientX - r.x,
              dy = event.clientY - r.y;
            if (Math.abs(dx) + Math.abs(dy) > 2) r.moved = true;
            r.yaw -= dx * 0.25;
            r.pitch = Math.max(-65, Math.min(65, r.pitch + dy * 0.22));
            r.x = event.clientX;
            r.y = event.clientY;
            r.dirty = true;
          }}
          onPointerUp={(event) => {
            const r = rotation.current;
            r.dragging = false;
            if (!r.moved) {
              const box = event.currentTarget.getBoundingClientRect(),
                match = hits.current.find((hit) => Math.hypot(hit.x - (event.clientX - box.left), hit.y - (event.clientY - box.top)) < 18);
              if (match) focus(match.index);
            }
          }}
          onPointerCancel={() => {
            rotation.current.dragging = false;
          }}
        />
      )}
      <div className="globe-title">
        <span>GLOBAL TRAFFIC / 02</span>
        <h1>全球访问 · 星环态势</h1>
        <p>区域汇总流量，让每一次连接清晰可见。</p>
      </div>
      <aside className="globe-regions">
        <header>
          访问来源地区 <small>模拟</small>
        </header>
        {view.regions.map((region, index) => (
          <button key={region.id} className={selected === region.id ? 'active' : ''} onClick={() => focus(index)}>
            <span>
              <i>{String(index + 1).padStart(2, '0')}</i>
              {region.name}
            </span>
            <b>
              {(region.requests / 2).toLocaleString()}
              <small> req/s</small>
            </b>
            <em style={{ width: `${view.requests ? (region.requests / view.requests) * 100 : 0}%` }} />
          </button>
        ))}
      </aside>
      <aside className="globe-detail">
        <span>REGIONAL FOCUS</span>
        <h2>{selectedData?.name ?? '全球汇总'}</h2>
        <strong>
          {((selectedData?.requests ?? view.requests) / 2).toLocaleString()}
          <small>req/s</small>
        </strong>
        <p>
          {selectedData
            ? `占当前筛选流量 ${view.requests ? ((selectedData.requests / view.requests) * 100).toFixed(1) : '—'}%`
            : '点击地区节点，聚焦区域流量。'}
        </p>
        <dl>
          <div>
            <dt>观察站点</dt>
            <dd>{view.sites.length} 个</dd>
          </div>
          <div>
            <dt>站点 P95</dt>
            <dd>{view.p95Ms ?? '—'} ms</dd>
          </div>
          <div>
            <dt>数据状态</dt>
            <dd>{view.available ? '模拟采样' : '采集中断'}</dd>
          </div>
        </dl>
        <p className="globe-boundary">弧线展示模拟指标联系，不表示实际网络路由或车辆轨迹。</p>
      </aside>
      <div className="globe-controls">
        <button onClick={() => zoom(0.1)} aria-label="放大地球">
          ＋
        </button>
        <button onClick={() => zoom(-0.1)} aria-label="缩小地球">
          －
        </button>
        <button aria-pressed={autoRotate} onClick={() => setAutoRotate(!autoRotate)}>
          {autoRotate ? '暂停自转' : '恢复自转'}
        </button>
        <button
          onClick={() => {
            rotation.current = { ...rotation.current, yaw: 105, pitch: 17, zoom: 1, selected: '', dirty: true };
            setSelected('');
            setAutoRotate(true);
          }}
        >
          重置视角
        </button>
        <span>拖动旋转 · 滚轮缩放</span>
      </div>
    </main>
  );
}
