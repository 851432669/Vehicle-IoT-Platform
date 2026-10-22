<template>
  <section v-if="allowed" ref="screen" class="traffic-cockpit">
    <header class="traffic-header">
      <div class="traffic-heading">
        <span class="traffic-overline">VEHICLE IoT / TRAFFIC OBSERVATORY</span>
        <h1>看见站点的每一次脉动<span>01</span></h1>
        <p>独立业务站点，一张流动的运行视图。</p>
      </div>
      <div class="traffic-header-actions">
        <span class="traffic-demo-badge"><i></i>模拟数据 · 效果预览</span
        ><button class="traffic-button" @click="toggleFullscreen">{{ fullscreen ? '退出全屏 ↙' : '全屏查看 ↗' }}</button>
      </div>
    </header>
    <div class="traffic-controls">
      <div class="traffic-filter">
        <label for="traffic-site">观察站点</label
        ><select id="traffic-site" v-model="selectedSite">
          <option value="all">全部演示站点</option>
          <option v-for="site in trafficSites" :key="site.id" :value="site.id">{{ site.name }}</option>
        </select>
      </div>
      <div class="traffic-filter">
        <label for="traffic-scenario">运行场景</label
        ><select id="traffic-scenario" v-model="scenario">
          <option v-for="item in trafficScenarios" :key="item.id" :value="item.id">{{ item.label }}</option>
        </select>
      </div>
      <div class="traffic-control-tail">
        <span v-if="reducedMotion" class="traffic-static-note">已遵循减少动态偏好</span
        ><button class="traffic-button" :aria-pressed="paused" @click="paused = !paused">{{ paused ? '▶ 继续演示' : 'Ⅱ 暂停演示' }}</button
        ><button class="traffic-reset" @click="reset">重置样本</button>
      </div>
    </div>
    <div class="traffic-stats">
      <article>
        <span>请求吞吐 <small>REQUEST RATE</small></span
        ><strong>{{ number(summary.qps) }}<em>req/s</em></strong>
        <div class="traffic-stat-foot">
          <i :class="{ offline: !summary.available }"></i>{{ summary.available ? '最近 2 秒模拟窗口' : '采集中断 · 无新指标' }}
        </div>
        <svg viewBox="0 0 220 35" preserveAspectRatio="none" aria-hidden="true"><path :d="sparkPath('qps', 220, 35)" /></svg>
      </article>
      <article>
        <span>响应流量 <small>RESPONSE VOLUME</small></span
        ><strong>{{ (summary.bytes / 1024 / 2).toFixed(1) }}<em>KB/s</em></strong>
        <div class="traffic-stat-foot">应用响应体 · 模拟字节</div>
        <svg viewBox="0 0 220 35" preserveAspectRatio="none" aria-hidden="true"><path :d="sparkPath('bytes', 220, 35)" /></svg>
      </article>
      <article>
        <span>平均响应耗时 <small>MEAN LATENCY</small></span
        ><strong>{{ summary.latencyMs ?? '—' }}<em>ms</em></strong>
        <div class="traffic-stat-foot">按模拟请求数加权</div>
        <svg viewBox="0 0 220 35" preserveAspectRatio="none" aria-hidden="true"><path :d="sparkPath('latencyMs', 220, 35)" /></svg>
      </article>
      <article :class="{ 'traffic-stat-alert': (summary.errorPercent ?? 0) > 3 }">
        <span>HTTP 5xx 占比 <small>SERVER ERRORS</small></span
        ><strong>{{ summary.errorPercent?.toFixed(2) ?? '—' }}<em>%</em></strong>
        <div class="traffic-stat-foot">{{ summary.available ? `${summary.errors} 次 / 当前模拟窗口` : '无样本，不推断服务故障' }}</div>
        <svg viewBox="0 0 220 35" preserveAspectRatio="none" aria-hidden="true"><path :d="sparkPath('errors', 220, 35)" /></svg>
      </article>
    </div>
    <div class="traffic-main-grid">
      <section class="traffic-panel traffic-stage-panel">
        <header class="traffic-panel-header">
          <div>
            <span class="traffic-section-index">01</span>
            <h2>站点流量拓扑</h2>
          </div>
          <span class="traffic-signal" :class="{ 'traffic-signal--off': !summary.available || paused }"
            ><i></i>{{ paused ? '演示已暂停' : summary.available ? '演示采样中' : '采集已中断' }}</span
          >
        </header>
        <div class="traffic-topology">
          <FlowStage :sites="latest?.sites ?? []" :selected="selectedSite" :paused="motionPaused" @select="selectedSite = $event" />
        </div>
        <footer class="traffic-stage-footer">
          <div>
            <span class="traffic-legend"><i></i>正常</span><span class="traffic-legend warning"><i></i>高负载</span
            ><span class="traffic-legend error"><i></i>服务异常</span><span class="traffic-legend offline"><i></i>采集中断</span>
          </div>
          <span>节点可点击 · 连线表示汇总指标传输</span>
        </footer>
      </section>
      <aside class="traffic-panel traffic-sites-panel">
        <header class="traffic-panel-header">
          <div>
            <span class="traffic-section-index">02</span>
            <h2>站点视野</h2>
          </div>
          <span class="traffic-count">{{ summary.sites.length.toString().padStart(2, '0') }}</span>
        </header>
        <button
          v-for="(site, index) in latest?.sites ?? []"
          :key="site.id"
          class="traffic-site-card"
          :class="{ 'traffic-site-card--selected': selectedSite === site.id }"
          :aria-pressed="selectedSite === site.id"
          @click="selectedSite = selectedSite === site.id ? 'all' : site.id"
        >
          <div class="traffic-site-card-heading">
            <span class="traffic-site-avatar">{{ ['G', 'F', 'E'][index] }}</span>
            <div>
              <strong>{{ site.name }}</strong
              ><small>{{ site.category }}</small>
            </div>
            <span class="traffic-health" :class="site.health">{{ healthText[site.health] }}</span>
          </div>
          <div class="traffic-site-numbers">
            <span
              ><b>{{ site.requests / 2 }}</b> req/s</span
            ><span
              ><b>{{ site.health === 'offline' ? '—' : site.latencyMs }}</b> ms</span
            >
          </div>
          <div class="traffic-load-track"><i :class="site.health" :style="{ width: `${Math.min(100, site.requests / 7)}%` }"></i></div>
        </button>
        <div class="traffic-focus">
          <span>当前观察</span
          ><strong>{{ selectedSite === 'all' ? '全部演示站点' : trafficSites.find((site) => site.id === selectedSite)?.name }}</strong>
          <p>
            {{ scenario === 'offline' ? '模拟采集连接中断。没有样本不代表业务站已停止服务。' : '点击站点或拓扑节点，可同步筛选指标、趋势与事件。' }}
          </p>
          <button v-if="selectedSite !== 'all'" class="traffic-text-button" @click="selectedSite = 'all'">查看全部站点 →</button>
        </div>
      </aside>
    </div>
    <div class="traffic-bottom-grid">
      <section class="traffic-panel traffic-trend-panel">
        <header class="traffic-panel-header">
          <div>
            <span class="traffic-section-index">03</span>
            <h2>吞吐变化</h2>
          </div>
          <div class="traffic-window" aria-label="趋势时间窗口">
            <button
              v-for="seconds in [60, 300]"
              :key="seconds"
              :class="{ active: windowSeconds === seconds }"
              :aria-pressed="windowSeconds === seconds"
              @click="windowSeconds = seconds"
            >
              {{ seconds / 60 }} 分钟
            </button>
          </div>
        </header>
        <div class="traffic-trend-heading">
          <strong>{{ number(summary.qps) }}<small>req/s</small></strong
          ><span>{{ history.length }} 个模拟样本 · 从进入或重置时开始记录</span>
        </div>
        <div class="traffic-trend-chart">
          <div class="traffic-chart-labels">
            <span>{{ number(chartMax) }}</span
            ><span>{{ number(chartMax / 2) }}</span
            ><span>0</span>
          </div>
          <svg viewBox="0 0 720 100" preserveAspectRatio="none" role="img" :aria-label="`${windowSeconds / 60}分钟内已收集的模拟请求吞吐趋势`">
            <defs>
              <linearGradient id="traffic-chart-fill" x1="0" y1="0" x2="0" y2="1">
                <stop stop-color="#4a9efe" stop-opacity=".3" />
                <stop offset="1" stop-color="#4a9efe" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d="M0 6H720M0 50H720M0 94H720" stroke="#233d53" stroke-dasharray="3 5" fill="none" />
            <path :d="`${trendPath}L720 94L0 94Z`" fill="url(#traffic-chart-fill)" />
            <path :d="trendPath" stroke="#76d9ee" stroke-width="2" fill="none" vector-effect="non-scaling-stroke" />
          </svg>
        </div>
        <div class="traffic-chart-time">
          <span>{{ time(history[0]?.collectedAt) }}</span
          ><span>{{ paused ? '采样已暂停' : '每 2 秒生成一个模拟样本' }}</span
          ><span>{{ time(latest?.collectedAt) }}</span>
        </div>
      </section>
      <section class="traffic-panel traffic-feed-panel">
        <header class="traffic-panel-header">
          <div>
            <span class="traffic-section-index">04</span>
            <h2>指标事件</h2>
          </div>
          <span class="traffic-count">最近 6 条</span>
        </header>
        <ol class="traffic-event-list">
          <li v-for="event in events" :key="event.key">
            <span class="traffic-event-dot" :class="event.health"></span>
            <div>
              <strong>{{ event.title }}</strong>
              <p>{{ event.detail }}</p>
            </div>
            <time>{{ time(event.at) }}</time>
          </li>
        </ol>
      </section>
    </div>
    <footer class="traffic-disclosure">
      <span>DEMO / 01</span>
      <p>全部数值与事件为本地合成，G-BOS也使用模拟指标；另外两个站点为虚构。总台仅展示汇总指标，车辆、轨迹、人员及工作流内容保留在业务站。</p>
      <router-link to="/metrics">查看真实汇总指标 ↗</router-link>
    </footer>
    <p v-if="fullscreenError" class="traffic-feedback" role="status">{{ fullscreenError }}</p>
  </section>
  <el-result v-else icon="warning" title="暂无站点指标查看权限" sub-title="请联系管理员授予 ops:site:view 权限。"
    ><template #extra><router-link to="/index">返回运行总览</router-link></template></el-result
  >
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import FlowStage from '@/presentation/components/traffic/FlowStage.vue';
import { useTrafficDemo, summarizeTraffic } from '@/application/hooks/useTrafficDemo';
import { checkPermi } from '@/application/services/permission';
import { trafficScenarios, trafficSites, type TrafficHealth } from '@/infrastructure/api/ops/traffic-demo';
const allowed = computed(() => checkPermi(['ops:site:view']));
const { scenario, selectedSite, windowSeconds, paused, reducedMotion, latest, summary, history, motionPaused, reset } = useTrafficDemo(allowed);
const screen = ref<HTMLElement>();
const fullscreen = ref(false);
const fullscreenError = ref('');
const healthText: Record<TrafficHealth, string> = { healthy: '正常', warning: '高负载', error: '异常', offline: '中断' };
const chartMax = computed(() => Math.max(100, ...history.value.map((frame) => summarizeTraffic(frame, selectedSite.value).qps)) * 1.12);
function linePath(values: number[], width: number, height: number, maximum = Math.max(1, ...values)) {
  if (!values.length) return `M0 ${height - 6}L${width} ${height - 6}`;
  const points = values.length === 1 ? [values[0], values[0]] : values;
  return points
    .map(
      (value, index) =>
        `${index ? 'L' : 'M'}${((index / (points.length - 1)) * width).toFixed(1)} ${(height - 6 - (value / maximum) * (height - 12)).toFixed(1)}`
    )
    .join('');
}
const trendPath = computed(() =>
  linePath(
    history.value.map((frame) => summarizeTraffic(frame, selectedSite.value).qps),
    720,
    100,
    chartMax.value
  )
);
function sparkPath(key: 'qps' | 'bytes' | 'latencyMs' | 'errors', width: number, height: number) {
  return linePath(
    history.value.slice(-24).map((frame) => summarizeTraffic(frame, selectedSite.value)[key] ?? 0),
    width,
    height
  );
}
const events = computed(() =>
  history.value
    .slice(-6)
    .reverse()
    .map((frame) => {
      const result = summarizeTraffic(frame, selectedSite.value);
      const unhealthy = result.sites.find((site) => site.health !== 'healthy');
      return {
        key: frame.tick,
        at: frame.collectedAt,
        health: unhealthy?.health ?? 'healthy',
        title: !result.available
          ? '采集连接中断（模拟）'
          : unhealthy?.health === 'error'
            ? '服务异常采样（模拟）'
            : unhealthy?.health === 'warning'
              ? '访问高峰采样（模拟）'
              : '汇总样本更新',
        detail: !result.available
          ? '无新指标，不推断业务服务可用性'
          : `${result.sites.length} 个站点 · ${result.requests} 次请求 · ${result.errors} 次 5xx`
      };
    })
);
const number = (value: number) => value.toLocaleString('zh-CN', { maximumFractionDigits: 1 });
const time = (value?: number) => (value === undefined ? '—' : new Date(value).toLocaleTimeString('zh-CN', { hour12: false }));
function fullscreenChange() {
  fullscreen.value = document.fullscreenElement === screen.value;
}
async function toggleFullscreen() {
  fullscreenError.value = '';
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (screen.value?.requestFullscreen) await screen.value.requestFullscreen();
    else fullscreenError.value = '当前浏览器暂不支持全屏，可放大窗口查看。';
  } catch {
    fullscreenError.value = '全屏未能开启，可放大窗口继续查看。';
  }
}
onMounted(() => document.addEventListener('fullscreenchange', fullscreenChange));
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', fullscreenChange));
</script>
<style scoped>
.traffic-cockpit {
  --traffic-muted: #86a0b8;
  --traffic-border: #253b51;
  color: #e5effb;
  background: #081421;
  background-image: radial-gradient(ellipse at 52% -10%, #153753 0, transparent 55%);
  border-radius: 16px;
  padding: 30px;
  font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
  min-width: 0;
}
.traffic-cockpit:fullscreen {
  border-radius: 0;
  overflow-y: auto;
  padding: 32px 4vw;
}
.traffic-cockpit *,
.traffic-cockpit *::before,
.traffic-cockpit *::after {
  box-sizing: border-box;
}
.traffic-header,
.traffic-header-actions,
.traffic-controls,
.traffic-control-tail,
.traffic-panel-header,
.traffic-panel-header > div,
.traffic-stage-footer,
.traffic-stage-footer > div,
.traffic-site-card-heading,
.traffic-site-numbers,
.traffic-trend-heading,
.traffic-chart-time,
.traffic-disclosure {
  display: flex;
  align-items: center;
}
.traffic-header {
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 28px;
}
.traffic-overline {
  color: #84b9d6;
  font:
    10px 'Consolas',
    monospace;
  letter-spacing: 2.5px;
}
.traffic-heading h1 {
  color: #eef6ff;
  margin: 12px 0 9px;
  font-size: clamp(22px, 2.2vw, 32px);
  font-weight: 500;
  letter-spacing: 1px;
}
.traffic-heading h1 > span {
  display: inline-block;
  vertical-align: top;
  color: #6cb9c1;
  font:
    11px 'Consolas',
    monospace;
  margin-left: 12px;
}
.traffic-heading p {
  color: var(--traffic-muted);
  font-size: 12px;
  margin: 0;
}
.traffic-header-actions {
  gap: 16px;
  flex-wrap: wrap;
}
.traffic-demo-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #edc787;
  font-size: 11px;
  white-space: nowrap;
}
.traffic-demo-badge i,
.traffic-signal i,
.traffic-stat-foot i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #e9be79;
  display: inline-block;
}
.traffic-button,
.traffic-reset,
.traffic-filter select,
.traffic-window button,
.traffic-text-button {
  font: inherit;
  cursor: pointer;
}
.traffic-button {
  font-size: 11px;
  border: 1px solid #3b5268;
  padding: 9px 14px;
  border-radius: 6px;
  background: #12263a;
  color: #dcecff;
}
.traffic-button:hover {
  border-color: #78baca;
  background: #173349;
}
.traffic-cockpit :is(button, select, a):focus-visible {
  outline: 2px solid #9df5dc;
  outline-offset: 3px;
}
.traffic-controls {
  gap: 25px;
  padding: 14px 0;
  border-block: 1px solid var(--traffic-border);
  margin-bottom: 24px;
  flex-wrap: wrap;
}
.traffic-filter {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
}
.traffic-filter label {
  color: var(--traffic-muted);
}
.traffic-filter select {
  background: #102338;
  color: #e3eefb;
  border: 1px solid #304960;
  padding: 8px 28px 8px 11px;
  border-radius: 5px;
  font-size: 12px;
  max-width: 100%;
}
.traffic-control-tail {
  margin-left: auto;
  gap: 16px;
}
.traffic-reset {
  color: #a4bad0;
  background: none;
  border: none;
  font-size: 11px;
  padding: 8px;
}
.traffic-static-note {
  color: #93bfc8;
  font-size: 10px;
}
.traffic-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}
.traffic-stats article {
  position: relative;
  padding: 20px 20px 18px;
  border: 1px solid var(--traffic-border);
  background: linear-gradient(115deg, #11273b 0, #0c1b2b 90%);
  border-radius: 9px;
  overflow: hidden;
}
.traffic-stats article > span {
  color: #b2c7d9;
  font-size: 12px;
  display: flex;
  justify-content: space-between;
  gap: 10px;
}
.traffic-stats article > span small {
  color: #617f99;
  font:
    8px 'Consolas',
    monospace;
  letter-spacing: 1px;
}
.traffic-stats strong {
  position: relative;
  z-index: 1;
  font:
    34px 'Consolas',
    monospace;
  display: block;
  margin: 17px 0 12px;
  letter-spacing: -1px;
}
.traffic-stats strong em {
  color: #92aabd;
  font:
    11px 'Consolas',
    monospace;
  margin-left: 8px;
  letter-spacing: 0;
}
.traffic-stat-foot {
  color: #7f9ab0;
  font-size: 10px;
  position: relative;
  z-index: 1;
}
.traffic-stat-foot i {
  margin-right: 7px;
  background: #78dbc0;
}
.traffic-stat-foot i.offline {
  background: #7b8797;
}
.traffic-stats svg {
  position: absolute;
  width: 48%;
  height: 33px;
  right: 0;
  bottom: 26px;
  opacity: 0.32;
}
.traffic-stats svg path {
  stroke: #62bfde;
  stroke-width: 1.3;
  fill: none;
}
.traffic-stats article.traffic-stat-alert {
  border-color: #814656;
}
.traffic-stat-alert strong {
  color: #ff9cae;
}
.traffic-main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: 18px;
  margin-bottom: 18px;
}
.traffic-panel {
  border: 1px solid var(--traffic-border);
  border-radius: 9px;
  background: #0b1b2a;
  min-width: 0;
  overflow: hidden;
}
.traffic-panel-header {
  justify-content: space-between;
  gap: 10px;
  padding: 18px 20px;
  border-bottom: 1px solid #1c3349;
}
.traffic-panel-header > div {
  gap: 10px;
}
.traffic-section-index {
  color: #5a8eac;
  font:
    10px 'Consolas',
    monospace;
}
.traffic-panel-header h2 {
  color: #dbe9f6;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.5px;
  margin: 0;
}
.traffic-signal {
  color: #8ccfc5;
  font-size: 10px;
  display: flex;
  gap: 7px;
  align-items: center;
}
.traffic-signal i {
  background: #7cddc7;
  box-shadow: 0 0 8px #7cddc766;
}
.traffic-signal--off {
  color: #a8a4a0;
}
.traffic-signal--off i {
  background: #8f999e;
  box-shadow: none;
}
.traffic-count {
  color: #7995ad;
  font:
    10px 'Consolas',
    monospace;
}
.traffic-stage-panel {
  display: flex;
  flex-direction: column;
}
.traffic-topology {
  min-height: 260px;
  display: flex;
  align-items: center;
}
.traffic-stage-footer {
  justify-content: space-between;
  gap: 16px;
  padding: 13px 18px;
  border-top: 1px solid #1c3349;
  color: #819db4;
  font-size: 9px;
  flex-wrap: wrap;
}
.traffic-stage-footer > div {
  gap: 17px;
  flex-wrap: wrap;
}
.traffic-legend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #82d5cd;
}
.traffic-legend i {
  background: currentColor;
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
}
.traffic-legend.warning {
  color: #e5bb71;
}
.traffic-legend.error {
  color: #f4869f;
}
.traffic-legend.offline {
  color: #7e95aa;
}
.traffic-site-card {
  display: block;
  text-align: left;
  width: calc(100% - 28px);
  margin: 13px 14px 0;
  padding: 13px;
  border-radius: 7px;
  border: 1px solid #253c52;
  background: #102235;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.traffic-site-card:hover,
.traffic-site-card--selected {
  background: #153044;
  border-color: #65a8bb;
}
.traffic-site-card-heading {
  gap: 9px;
}
.traffic-site-avatar {
  display: grid;
  place-items: center;
  color: #abd2f1;
  background: #1c3852;
  border: 1px solid #36556e;
  border-radius: 6px;
  width: 30px;
  height: 32px;
  font:
    16px 'Consolas',
    monospace;
  flex-shrink: 0;
}
.traffic-site-card strong {
  color: #dbe9f6;
  font-size: 12px;
  font-weight: 500;
}
.traffic-site-card small {
  display: block;
  font-size: 9px;
  color: var(--traffic-muted);
  margin-top: 4px;
}
.traffic-health {
  margin-left: auto;
  font-size: 9px;
  white-space: nowrap;
}
.healthy {
  color: #81d4c1;
}
.warning {
  color: #e6c37d;
}
.error {
  color: #ff8caa;
}
.offline {
  color: #8095a9;
}
.traffic-site-numbers {
  justify-content: space-between;
  font:
    9px 'Consolas',
    monospace;
  color: #88a3b9;
  padding: 17px 0 10px;
}
.traffic-site-numbers b {
  font-size: 16px;
  font-weight: 400;
  color: #d6e9fc;
}
.traffic-load-track {
  background: #233a50;
  height: 2px;
}
.traffic-load-track i {
  display: block;
  height: 2px;
  background: currentColor;
  transition: width 0.5s;
}
.traffic-focus {
  margin: 19px 20px 15px;
}
.traffic-focus > span {
  display: block;
  font-size: 9px;
  color: #6e8ea6;
  margin-bottom: 7px;
}
.traffic-focus > strong {
  color: #dbe9f6;
  font-size: 12px;
  font-weight: 400;
}
.traffic-focus p {
  font-size: 10px;
  line-height: 1.8;
  color: #88a1b6;
  margin: 8px 0;
}
.traffic-text-button {
  border: 0;
  background: none;
  color: #92d2df;
  font-size: 10px;
  padding: 0;
}
.traffic-bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(300px, 1fr);
  gap: 18px;
}
.traffic-window {
  gap: 4px !important;
}
.traffic-window button {
  color: #86a4bf;
  border: 1px solid transparent;
  background: none;
  border-radius: 4px;
  padding: 5px 9px;
  font-size: 10px;
}
.traffic-window button.active {
  border-color: #3a5d78;
  background: #19334a;
  color: #c7e5fa;
}
.traffic-trend-heading {
  padding: 19px 20px 12px;
  justify-content: space-between;
  gap: 12px;
}
.traffic-trend-heading strong {
  font:
    24px 'Consolas',
    monospace;
  font-weight: 400;
}
.traffic-trend-heading strong small {
  font-size: 10px;
  color: #7897ad;
  margin-left: 8px;
}
.traffic-trend-heading > span {
  color: #7e9ab1;
  font-size: 9px;
}
.traffic-trend-chart {
  display: flex;
  padding: 0 20px;
  gap: 10px;
}
.traffic-chart-labels {
  width: 32px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  font:
    9px 'Consolas',
    monospace;
  color: #7191aa;
  padding: 4px 0;
}
.traffic-trend-chart svg {
  height: 100px;
  flex: 1;
  min-width: 0;
}
.traffic-chart-time {
  padding: 15px 20px 18px 62px;
  justify-content: space-between;
  color: #6c8ca4;
  font:
    9px 'Consolas',
    'Microsoft YaHei',
    monospace;
  gap: 12px;
}
.traffic-event-list {
  list-style: none;
  margin: 0;
  padding: 4px 18px;
  max-height: 223px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #355a73 #0c2031;
}
.traffic-event-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid #1b3145;
}
.traffic-event-list li:last-child {
  border-bottom: 0;
}
.traffic-event-dot {
  display: block;
  background: currentColor;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  flex-shrink: 0;
  margin-top: 6px;
}
.traffic-event-list strong {
  font-size: 11px;
  color: #c1d6e8;
  font-weight: 400;
}
.traffic-event-list p {
  font-size: 9px;
  color: #7896ae;
  margin: 5px 0 0;
  line-height: 1.5;
}
.traffic-event-list time {
  color: #7190a8;
  margin-left: auto;
  padding-top: 3px;
  font:
    9px 'Consolas',
    monospace;
  white-space: nowrap;
}
.traffic-disclosure {
  gap: 16px;
  color: #7791a9;
  font-size: 10px;
  margin-top: 20px;
  line-height: 1.8;
}
.traffic-disclosure > span {
  border: 1px solid #344b60;
  border-radius: 4px;
  padding: 3px 8px;
  color: #a3bbce;
  font:
    9px 'Consolas',
    monospace;
  white-space: nowrap;
}
.traffic-disclosure p {
  margin: 0;
}
.traffic-disclosure a {
  margin-left: auto;
  color: #9ac4e8;
  white-space: nowrap;
  text-decoration: none;
}
.traffic-feedback {
  color: #edc787;
  font-size: 12px;
}
@media (min-width: 1600px) {
  .traffic-main-grid {
    grid-template-columns: minmax(0, 1fr) 310px;
  }
  .traffic-topology {
    flex: 1;
    max-height: 580px;
  }
  .traffic-topology svg {
    height: 100%;
    max-height: 580px;
  }
  .traffic-site-card {
    margin-top: 20px;
    padding: 19px;
  }
}
@media (max-width: 1150px) {
  .traffic-cockpit {
    padding: 20px;
  }
  .traffic-header {
    align-items: flex-start;
  }
  .traffic-header-actions {
    flex-direction: column;
    align-items: flex-end;
  }
  .traffic-main-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .traffic-sites-panel {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: 0 10px 12px;
    gap: 10px;
  }
  .traffic-sites-panel .traffic-panel-header {
    grid-column: 1/-1;
    margin: 0 -10px;
  }
  .traffic-site-card {
    width: 100%;
    margin: 0;
  }
  .traffic-focus {
    grid-column: 1/-1;
    margin: 6px 8px;
  }
  .traffic-stats article {
    padding: 15px;
  }
  .traffic-stats article > span small {
    display: none;
  }
  .traffic-bottom-grid {
    grid-template-columns: minmax(0, 1fr) minmax(280px, 0.8fr);
  }
}
@media (max-width: 700px) {
  .traffic-cockpit {
    padding: 17px 12px;
    border-radius: 10px;
  }
  .traffic-header {
    flex-direction: column;
    gap: 15px;
    margin-bottom: 18px;
  }
  .traffic-header-actions {
    flex-direction: row;
    width: 100%;
    justify-content: space-between;
    align-items: center;
  }
  .traffic-overline {
    font-size: 8px;
    letter-spacing: 1.4px;
  }
  .traffic-heading h1 {
    font-size: 23px;
    letter-spacing: 0;
  }
  .traffic-controls {
    gap: 12px;
  }
  .traffic-filter {
    flex: 1 1 100%;
    justify-content: space-between;
  }
  .traffic-filter select {
    width: 65%;
  }
  .traffic-control-tail {
    width: 100%;
    justify-content: flex-end;
    gap: 8px;
  }
  .traffic-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .traffic-stats strong {
    font-size: 27px;
    margin: 15px 0 10px;
  }
  .traffic-stats article {
    padding: 13px 11px;
  }
  .traffic-stat-foot {
    font-size: 9px;
  }
  .traffic-stats strong em {
    font-size: 9px;
  }
  .traffic-main-grid {
    gap: 12px;
  }
  .traffic-topology {
    min-height: 0;
    overflow-x: auto;
  }
  .traffic-topology svg {
    min-width: 700px;
  }
  .traffic-stage-footer {
    padding: 12px;
    font-size: 9px;
    gap: 10px;
  }
  .traffic-stage-footer > div {
    gap: 12px;
  }
  .traffic-sites-panel {
    display: block;
    padding: 0 10px 10px;
  }
  .traffic-sites-panel .traffic-panel-header {
    margin-bottom: 10px;
  }
  .traffic-site-card {
    margin-top: 9px;
  }
  .traffic-focus {
    margin: 16px 5px 4px;
  }
  .traffic-bottom-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .traffic-panel-header {
    padding: 15px 13px;
  }
  .traffic-trend-heading {
    padding: 17px 13px;
    align-items: flex-start;
  }
  .traffic-trend-heading > span {
    max-width: 130px;
    line-height: 1.6;
  }
  .traffic-trend-chart {
    padding: 0 13px;
  }
  .traffic-chart-time {
    padding: 14px 13px 16px 48px;
    font-size: 8px;
  }
  .traffic-chart-time > span:nth-child(2) {
    display: none;
  }
  .traffic-disclosure {
    flex-wrap: wrap;
    gap: 10px;
  }
  .traffic-disclosure p {
    flex-basis: 100%;
    order: 2;
  }
  .traffic-disclosure a {
    font-size: 10px;
  }
}
</style>
