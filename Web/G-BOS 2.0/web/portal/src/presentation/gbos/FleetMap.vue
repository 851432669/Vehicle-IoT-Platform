<template>
  <section class="fleet-map">
    <div ref="container" class="leaflet-container"></div>
    <div class="map-mode-label">模拟车辆 / WGS84</div>
    <div v-if="tileError" class="map-fallback">底图暂不可用，模拟位置与轨迹仍可查看</div>
  </section>
</template>
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Row } from '@/shared/gbos/catalog';
const props = defineProps<{ vehicles: Row[]; points: Row[]; selected: string; cursor?: number; playback?: boolean; preview?: boolean }>();
const emit = defineEmits<{ select: [string] }>();
const container = ref<HTMLElement>();
const tileError = ref(false);
let map: L.Map;
let layer: L.LayerGroup;
let focused = '';
let resizeObserver: ResizeObserver | undefined;
function paint() {
  if (!map || !layer) return;
  layer.clearLayers();
  const chosen = props.points.filter((p) => p.vehicleId === props.selected);
  if (props.playback && chosen.length) {
    L.polyline(
      chosen.map((p) => [Number(p.lat), Number(p.lng)] as L.LatLngTuple),
      { color: '#aba2c8', weight: 4, opacity: 0.7 }
    ).addTo(layer);
    const n = Math.min(props.cursor ?? 0, chosen.length - 1);
    L.polyline(
      chosen.slice(0, n + 1).map((p) => [Number(p.lat), Number(p.lng)] as L.LatLngTuple),
      { color: '#686195', weight: 5 }
    ).addTo(layer);
  }
  for (const vehicle of props.vehicles) {
    const route = props.points.filter((p) => p.vehicleId === vehicle.id);
    const point = props.playback ? (vehicle.id === props.selected ? route[Math.min(props.cursor ?? 0, route.length - 1)] : undefined) : route.at(-1);
    if (!point) continue;
    const color = vehicle.status === '离线' ? '#9290a0' : vehicle.id === props.selected ? '#57507f' : '#8b82ae';
    const marker = L.circleMarker([Number(point.lat), Number(point.lng)], {
      radius: vehicle.id === props.selected ? 11 : 8,
      color: '#fff',
      weight: 2,
      fillColor: color,
      fillOpacity: 1
    }).addTo(layer);
    const label = document.createElement('span');
    label.textContent = String(vehicle.plate);
    marker.bindTooltip(label, { direction: 'top' });
    marker.on('click', () => emit('select', String(vehicle.id)));
    if (vehicle.id === props.selected && focused !== props.selected) {
      map.setView([Number(point.lat), Number(point.lng)], 12);
      focused = props.selected;
    }
  }
}
onMounted(() => {
  if (!container.value) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  map = L.map(container.value, {
    zoomControl: !props.preview,
    scrollWheelZoom: !props.preview,
    dragging: !props.preview,
    touchZoom: !props.preview,
    doubleClickZoom: !props.preview,
    boxZoom: !props.preview,
    keyboard: !props.preview,
    zoomAnimation: !reduced,
    fadeAnimation: !reduced
  }).setView([31.34, 120.7], 11);
  resizeObserver = new ResizeObserver(() => map?.invalidateSize({ pan: false }));
  resizeObserver.observe(container.value);
  const url = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  L.tileLayer(url, {
    maxZoom: 18,
    attribution: import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  })
    .on('tileerror', () => (tileError.value = true))
    .addTo(map);
  layer = L.layerGroup().addTo(map);
  nextTick(() => {
    map.invalidateSize();
    paint();
  });
});
watch(() => [props.vehicles, props.points, props.selected, props.cursor, props.playback], paint, { deep: true });
onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  map?.remove();
});
</script>
