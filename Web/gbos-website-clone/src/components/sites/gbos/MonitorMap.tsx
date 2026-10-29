"use client";
import { useRef, useState } from 'react';
import { Plus, Minus, LocateFixed, Bus } from 'lucide-react';
import type { Vehicle } from './data';
export function MonitorMap({ vehicles, onSelect, notify }: { vehicles: Vehicle[]; onSelect: (v: Vehicle) => void; notify: (text: string) => void }) {
  const [zoom, setZoom] = useState(1); const [pan, setPan] = useState([0, 0]); const [fence, setFence] = useState(false);
  const drag = useRef<{ x: number; y: number; pan: number[] } | null>(null);
  const tiles = [10,11,12,13,14].flatMap(x => [3,4,5].map(y=>({x,y})));
  return <div className="monitor-map">
    <svg className="geo-map" aria-label="车辆监控演示地图，可拖动和缩放" viewBox="100 130 1050 520" preserveAspectRatio="xMidYMid slice" onWheel={e => setZoom(z => Math.max(.75, Math.min(4, z + (e.deltaY < 0 ? .15 : -.15))))} onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, pan }; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={e => { if (drag.current) { const ratio = 1050 / e.currentTarget.getBoundingClientRect().width; setPan([Math.max(-500,Math.min(500,drag.current.pan[0] + (e.clientX - drag.current.x) * ratio)), Math.max(-350,Math.min(350,drag.current.pan[1] + (e.clientY - drag.current.y) * ratio))]); } }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <rect x="-2000" y="-2000" width="6000" height="6000" fill="#f0f2f8" />
      <g transform={`translate(${pan[0]} ${pan[1]}) translate(625 390) scale(${zoom}) translate(-625 -390)`}>
        {tiles.map(({x,y})=><image key={`${x}-${y}`} href={`/sites/gbos/tile-${x}-${y}.png`} x={(x-10)*256} y={(5-y)*256} width="256" height="256" />)}
        {fence && <ellipse cx="720" cy="430" rx="105" ry="70" fill="#329dff22" stroke="#329dff" strokeWidth="2" strokeDasharray="6 4" />}
        {vehicles.map((v,i) => <g key={v.id} role="button" tabIndex={0} aria-label={'地图车辆' + v.name} className="vehicle-marker" transform={`translate(${600+i*48} ${350+i*40})`} onPointerDown={e => e.stopPropagation()} onClick={() => onSelect(v)} onKeyDown={e => { if(e.key === 'Enter') onSelect(v); }}><circle r="17" fill="white" stroke="#269aff" strokeWidth="2" /><Bus x="-10" y="-10" width="20" height="20" color="#269aff" /><rect x="-55" y="21" width="110" height="23" rx="3" fill="white" /><text y="37" textAnchor="middle" fontSize="12" fill="#555">{v.name}</text></g>)}
      </g>
    </svg>
    <div className="map-zoom"><button aria-label="地图复位" onClick={() => { setZoom(1); setPan([0,0]); }}><LocateFixed size={15} /></button><button aria-label="地图放大" onClick={() => setZoom(Math.min(4,zoom+.25))}><Plus size={19} /></button><button aria-label="地图缩小" onClick={() => setZoom(Math.max(.75,zoom-.25))}><Minus size={19} /></button></div>
    <select className="map-provider" aria-label="地图类型" defaultValue="cached" onChange={e => { notify('当前为本地缓存底图，在线地图需配置授权 Key'); e.currentTarget.value='cached'; }}><option value="cached">百度地图 · 本地</option><option value="online">在线地图（未配置）</option></select>
    <div className="map-options"><label><input type="checkbox" checked={fence} onChange={e => setFence(e.target.checked)} /><span>▥</span>电子围栏</label><button onClick={() => notify('卫星图层需接入已授权的地图服务')}>▧　卫星</button></div>
    <div className="map-scale"><span>{Math.round(300/zoom)} km</span><div /></div><div className="map-attribution">© 百度地图 · 有限区域缓存 · 演示点位</div>
  </div>;
}
