<template>
  <div ref="host" class="wm-console" :aria-label="t('G-BOS 交互预览，所有数据为模拟')">
    <div class="wm-console-bar">
      <strong>G-BOS <span>{{ t("企业车联网") }}</span></strong
      ><span>{{ t("演示工作空间 / DEMO") }}</span>
    </div>
    <div class="wm-console-tabs" :aria-label="t('预览功能')">
      <button v-for="(name, i) in tabs" :key="name" :aria-pressed="panel === i" @click="panel = i">{{ t(name) }} <span>↗</span></button>
    </div>
    <div class="wm-console-body">
      <aside>
        <small>FLEET OVERVIEW</small>
        <h3>{{ t("车队视野") }}</h3>
        <p>{{ t("本地合成数据 · 非实车") }}</p>
        <div class="wm-demo-vehicle" v-for="(v, i) in demoVehicles" :key="String(v.id)">
          <span>0{{ t(i + 1) }}</span>
          <div>
            {{ t(v.plate) }}<small>{{ t(v.status) }}</small>
          </div>
          <i :class="{ offline: i === 2 }"></i>
        </div>
        <router-link to="/login">{{ t("进入完整工作空间 ↗") }}</router-link>
      </aside>
      <div class="wm-preview-panel">
        <div v-if="panel < 2" class="wm-preview-map">
          <FleetMap
            v-if="visible"
            :vehicles="demoVehicles"
            :points="demoPoints"
            selected="demo-1"
            :playback="panel === 1"
            :cursor="4"
            :preview="true"
          />
          <div v-else class="wm-map-placeholder">{{ t("地图预览将在进入视口后加载") }}</div>
          <span class="wm-map-caption">{{ t(panel === 1 ? '轨迹回放 · 合成路线示例' : '地图监控 · 合成位置示例') }}</span>
        </div>
        <div v-else-if="panel === 2" class="wm-preview-table">
          <small>{{ t("OPERATION OVERVIEW / 模拟示例") }}</small>
          <h3>{{ t("让运营，有迹可循。") }}</h3>
          <table>
            <thead>
              <tr>
                <th>{{ t("演示车辆") }}</th>
                <th>{{ t("运营状态") }}</th>
                <th>{{ t("动力方向") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(v, i) in demoVehicles" :key="String(v.id)">
                <td>{{ t(v.plate) }}</td>
                <td>{{ t(v.status) }}</td>
                <td>{{ t(i === 1 ? '氢动力' : '纯电动') }}</td>
              </tr>
            </tbody>
          </table>
          <p>{{ t("登录工作空间，查看运营管理与车辆维护。") }}</p>
        </div>
        <div v-else class="wm-preview-table">
          <small>{{ t("REPORT CENTER / 模拟示例") }}</small>
          <h3>{{ t("每一程，都看得清。") }}</h3>
          <div class="wm-report-list">
            <router-link v-for="name in ['位置报表', '里程报表', '告警报表', '车辆报表']" :key="name" to="/login"
              ><span>{{ t(name) }}</span
              ><span>↗</span></router-link
            >
          </div>
          <p>{{ t("四类统计报表入口 · 登录后使用模拟业务数据") }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { defineAsyncComponent, ref, onMounted, onBeforeUnmount } from 'vue';
import type { Row } from '@/shared/gbos/catalog';
const FleetMap = defineAsyncComponent(() => import('../FleetMap.vue'));
const panel = ref(0),
  host = ref<HTMLElement>(),
  visible = ref(false);
const tabs = ['地图监控', '轨迹回放', '运营管理', '统计报表'];
// Explicit synthetic public preview. No workspace endpoints, tokens or fleet records.
const demoVehicles: Row[] = [
  { id: 'demo-1', plate: '演示客车 01', status: '行驶' },
  { id: 'demo-2', plate: '演示客车 02', status: '停靠' },
  { id: 'demo-3', plate: '演示客车 03', status: '离线' }
];
const demoPoints: Row[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ vehicleId: 'demo-1', lat: 31.31 + i * 0.008, lng: 120.64 + i * 0.012 })),
  { vehicleId: 'demo-2', lat: 31.325, lng: 120.73 },
  { vehicleId: 'demo-3', lat: 31.37, lng: 120.65 }
];
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (!('IntersectionObserver' in window)) {
    visible.value = true;
    return;
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        visible.value = true;
        observer?.disconnect();
      }
    },
    { rootMargin: '200px' }
  );
  if (host.value) observer.observe(host.value);
});
onBeforeUnmount(() => observer?.disconnect());
</script>
<style scoped>
.wm-console {
  border: 1px solid #46514b;
  background: #202723;
}
.wm-console-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 22px 26px;
  border-bottom: 1px solid #46514b;
}
.wm-console-bar strong {
  font-size: 18px;
  letter-spacing: 1px;
}
.wm-console-bar strong span {
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0;
  margin-left: 12px;
  color: #9ca9a1;
}
.wm-console-bar > span {
  font-size: 9px;
  letter-spacing: 1px;
  color: #9ca9a1;
}
.wm-console-tabs {
  display: flex;
  border-bottom: 1px solid #46514b;
}
.wm-console-tabs button {
  flex: 1;
  padding: 19px 24px;
  background: none;
  color: #9fac9f;
  font-size: 12px;
  border-bottom: 2px solid transparent;
  text-align: left;
  display: flex;
  justify-content: space-between;
}
.wm-console-tabs button[aria-pressed='true'] {
  color: #fff;
  background: #2d3730;
  border-color: #a89bc8;
}
.wm-console-tabs button:hover {
  color: white;
}
.wm-console-body {
  display: grid;
  grid-template-columns: 240px 1fr;
  min-height: 360px;
}
.wm-console-body aside {
  padding: 30px 24px;
  border-right: 1px solid #46514b;
}
.wm-console-body aside > small,
.wm-preview-table > small {
  font-size: 8px;
  letter-spacing: 1.4px;
  color: #89988e;
}
.wm-console-body h3 {
  font-size: 23px;
  margin: 12px 0;
}
.wm-console-body aside > p {
  font-size: 10px;
  color: #8d9d91;
}
.wm-demo-vehicle {
  padding: 18px 0;
  border-bottom: 1px solid #46514b;
  display: flex;
  gap: 13px;
  align-items: center;
  font-size: 11px;
}
.wm-demo-vehicle > span {
  font-size: 9px;
  color: #8b9e8d;
}
.wm-demo-vehicle small {
  display: block;
  color: #9bad9e;
  font-size: 9px;
  margin-top: 7px;
}
.wm-demo-vehicle i {
  width: 5px;
  height: 5px;
  background: #99c69e;
  border-radius: 50%;
  margin-left: auto;
}
.wm-demo-vehicle i.offline {
  background: #8e9690;
}
.wm-console-body aside > a {
  font-size: 10px;
  display: block;
  margin-top: 26px;
  color: #c9d4cb;
  min-height: 30px;
}
.wm-preview-panel {
  min-width: 0;
}
.wm-preview-map {
  position: relative;
  height: 100%;
  min-height: 370px;
}
.wm-preview-map :deep(.fleet-map) {
  height: 100%;
  min-height: 370px;
  border: 0;
  border-radius: 0;
}
.wm-preview-map :deep(.leaflet-container) {
  height: 100%;
  min-height: 370px;
  filter: saturate(0.35);
}
.wm-preview-map :deep(.leaflet-control-attribution) {
  font-size: 8px;
}
.wm-map-caption {
  position: absolute;
  left: 18px;
  top: 18px;
  background: #18251ee6;
  color: #e1eee3;
  padding: 12px 14px;
  font-size: 10px;
  z-index: 500;
  pointer-events: none;
}
.wm-map-placeholder {
  min-height: 370px;
  display: grid;
  place-items: center;
  font-size: 12px;
  color: #9bac9f;
}
.wm-preview-table {
  padding: 30px;
}
.wm-preview-table h3 {
  margin: 22px 0 30px;
  font-weight: 400;
}
.wm-preview-table table {
  border-collapse: collapse;
  width: 100%;
  font-size: 11px;
  text-align: left;
}
.wm-preview-table th,
.wm-preview-table td {
  border-bottom: 1px solid #46514b;
  padding: 16px 4px;
  font-weight: 400;
}
.wm-preview-table th {
  color: #a0b09f;
}
.wm-preview-table > p {
  font-size: 10px;
  color: #9eae9f;
  margin-top: 22px;
}
.wm-report-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.wm-report-list a {
  border-bottom: 1px solid #46514b;
  padding: 18px 0;
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}
@media (max-width: 700px) {
  .wm-console-bar {
    padding: 18px 15px;
  }
  .wm-console-bar > span {
    font-size: 7px;
  }
  .wm-console-bar strong span {
    display: none;
  }
  .wm-console-tabs button {
    font-size: 10px;
    padding: 16px 10px;
  }
  .wm-console-tabs button span {
    display: none;
  }
  .wm-console-body {
    grid-template-columns: 1fr;
  }
  .wm-console-body aside {
    display: none;
  }
  .wm-preview-map,
  .wm-preview-map :deep(.fleet-map),
  .wm-preview-map :deep(.leaflet-container) {
    min-height: 300px;
    height: 300px;
  }
  .wm-preview-table {
    padding: 25px 15px;
    min-height: 300px;
  }
  .wm-preview-table h3 {
    font-size: 21px;
  }
  .wm-preview-table th,
  .wm-preview-table td {
    font-size: 9px;
    padding: 13px 3px;
  }
}
</style>
