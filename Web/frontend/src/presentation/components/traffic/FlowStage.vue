<template>
  <svg
    ref="svg"
    class="flow-stage"
    :class="{ 'flow-stage--paused': paused, 'flow-stage--compact': compact }"
    viewBox="0 0 960 540"
    :role="compact ? 'img' : 'group'"
    aria-label="模拟站点汇总指标流向总台展示的动态拓扑，连线不是业务请求转发"
  >
    <defs>
      <pattern :id="ids.grid" width="32" height="32" patternUnits="userSpaceOnUse">
        <path d="M32 0H0V32" fill="none" stroke="#467ca3" stroke-opacity=".13" />
      </pattern>
      <radialGradient :id="ids.halo">
        <stop stop-color="#269bb6" stop-opacity=".22" />
        <stop offset="1" stop-color="#269bb6" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="ids.line">
        <stop stop-color="#458aff" />
        <stop offset=".55" stop-color="#71e3de" />
        <stop offset="1" stop-color="#458aff" />
      </linearGradient>
      <filter :id="ids.glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="3" /></filter>
    </defs>
    <rect width="960" height="540" :fill="`url(#${ids.grid})`" />
    <ellipse cx="493" cy="270" rx="290" ry="245" :fill="`url(#${ids.halo})`" />
    <g class="flow-orbits" fill="none" stroke="#406782" stroke-width="1">
      <circle cx="491" cy="270" r="171" stroke-opacity=".3" />
      <circle cx="491" cy="270" r="193" stroke-dasharray="2 13" stroke-opacity=".7" />
      <ellipse cx="491" cy="270" rx="246" ry="109" stroke-opacity=".25" />
    </g>
    <text class="flow-eyebrow" x="32" y="35">01 / SITE SIGNALS</text>
    <text class="flow-eyebrow" x="385" y="35">02 / METRICS PIPELINE</text>
    <text class="flow-eyebrow" x="755" y="35">03 / OBSERVABILITY</text>
    <g
      v-for="(site, index) in sites"
      :key="site.id"
      :class="['flow-wire', `is-${site.health}`]"
      :style="{ opacity: selected === 'all' || selected === site.id ? 1 : 0.16 }"
    >
      <path
        :id="`${ids.prefix}-in-${index}`"
        :d="incoming(index)"
        fill="none"
        :stroke="`url(#${ids.line})`"
        stroke-width="1.5"
        style="opacity: 0.75"
      />
      <path :d="incoming(index)" fill="none" stroke="currentColor" stroke-width="5" style="opacity: 0.07" />
      <g v-if="site.health !== 'offline'" class="flow-particles">
        <circle v-for="particle in particleCount(site.requests)" :key="particle" r="3" fill="currentColor">
          <animateMotion
            :dur="duration(site.requests) + 's'"
            :begin="(-particle * duration(site.requests)) / particleCount(site.requests) + 's'"
            repeatCount="indefinite"
          >
            <mpath :href="`#${ids.prefix}-in-${index}`" />
          </animateMotion>
        </circle>
      </g>
    </g>
    <path :id="`${ids.prefix}-core`" d="M440 270H555" stroke="#7ce5da" fill="none" stroke-dasharray="3 6" />
    <path
      :id="`${ids.prefix}-out`"
      d="M601 270C680 270 655 151 749 151M601 270C680 270 680 387 749 387"
      stroke="#68a5e8"
      fill="none"
      style="opacity: 0.6"
    />
    <g v-if="sites.some((site) => site.health !== 'offline')" class="flow-particles">
      <circle r="4" fill="#a3fff1">
        <animateMotion dur="1.6s" repeatCount="indefinite"><mpath :href="`#${ids.prefix}-core`" /></animateMotion>
      </circle>
      <circle v-for="particle in 3" :key="`out-${particle}`" r="2.5" fill="#8ebeff">
        <animateMotion dur="5s" :begin="(-particle * 5) / 3 + 's'" repeatCount="indefinite"><mpath :href="`#${ids.prefix}-out`" /></animateMotion>
      </circle>
    </g>
    <g
      v-for="(site, index) in sites"
      :key="`node-${site.id}`"
      :class="['flow-site', `is-${site.health}`, { 'is-selected': selected === site.id }]"
      :style="{ opacity: selected === 'all' || selected === site.id ? 1 : 0.38 }"
      role="button"
      :tabindex="compact ? -1 : 0"
      :aria-label="`查看${site.name}模拟指标`"
      :aria-pressed="selected === site.id"
      @click="emit('select', site.id)"
      @keydown.enter.prevent="emit('select', site.id)"
      @keydown.space.prevent="emit('select', site.id)"
    >
      <title>{{ site.name }} · {{ healthText[site.health] }} · {{ site.requests / 2 }} 请求/秒（模拟）</title>
      <rect x="32" :y="97 + index * 132" width="197" height="88" rx="9" class="flow-node-bg" />
      <rect x="32" :y="116 + index * 132" width="3" height="25" rx="1.5" fill="currentColor" />
      <circle cx="54" :cy="119 + index * 132" r="3" fill="currentColor" />
      <text x="67" :y="124 + index * 132" class="flow-site-name">{{ site.name }}</text>
      <text x="49" :y="146 + index * 132" class="flow-secondary">{{ site.category }}</text>
      <text x="49" :y="169 + index * 132" class="flow-node-value">{{ site.health === 'offline' ? '采集中断' : `${site.requests / 2} req/s` }}</text>
      <text x="207" :y="169 + index * 132" text-anchor="end" class="flow-site-health">{{ healthText[site.health] }}</text>
    </g>
    <g class="flow-hub" transform="translate(399 270)">
      <circle r="65" fill="#0b2236" stroke="#458aff" stroke-opacity=".4" />
      <circle r="57" fill="none" stroke="#67acff" stroke-dasharray="56 10 8 10" class="flow-rotor" />
      <path d="M-16-8L0-18 16-8 0 2ZM-16 0L0 10 16 0M-16 8L0 18 16 8" stroke="#8fc9ff" fill="none" stroke-width="1.5" />
      <text y="92" text-anchor="middle" class="flow-hub-label">白名单采集</text>
      <text y="111" text-anchor="middle" class="flow-secondary">仅汇总运行指标</text>
    </g>
    <g class="flow-hub" transform="translate(580 270)">
      <circle r="48" fill="#0b2b36" stroke="#69dfd0" stroke-opacity=".6" />
      <circle r="58" fill="none" stroke="#69dfd0" stroke-dasharray="3 10" class="flow-rotor flow-rotor--reverse" />
      <path d="M-17 10V-4M0 10V-15M17 10V-9" stroke="#8ef0d8" stroke-width="4" stroke-linecap="round" />
      <text y="92" text-anchor="middle" class="flow-hub-label">指标聚合</text>
      <text y="111" text-anchor="middle" class="flow-secondary">请求 · 延迟 · 状态</text>
    </g>
    <g v-for="(output, index) in outputs" :key="output.title" :transform="`translate(749 ${index ? 343 : 107})`">
      <rect width="179" height="88" rx="9" fill="#0c2032" stroke="#30516c" />
      <text x="16" y="28" class="flow-site-name">{{ output.title }}</text>
      <text x="16" y="51" class="flow-secondary">{{ output.subtitle }}</text>
      <text x="16" y="72" class="flow-site-health">{{ output.tag }}</text>
    </g>
    <g class="flow-footer-labels">
      <text x="32" y="515">SIMULATED TELEMETRY / 2s</text>
      <text x="928" y="515" text-anchor="end">AGGREGATED METRICS ONLY</text>
    </g>
  </svg>
</template>
<script setup lang="ts">
import { onMounted, ref, useId, watch } from 'vue';
import type { TrafficHealth, TrafficSite } from '@/infrastructure/api/ops/traffic-demo';
const props = withDefaults(defineProps<{ sites: TrafficSite[]; selected?: string; paused?: boolean; compact?: boolean }>(), {
  selected: 'all',
  paused: false,
  compact: false
});
const emit = defineEmits<{ select: [siteId: string] }>();
const svg = ref<SVGSVGElement>();
const prefix = `flow-${useId().replace(/:/g, '')}`;
const ids = { prefix, grid: `${prefix}-grid`, halo: `${prefix}-halo`, line: `${prefix}-line`, glow: `${prefix}-glow` };
const healthText: Record<TrafficHealth, string> = { healthy: '正常', warning: '高负载', error: '异常', offline: '无数据' };
const outputs = [
  { title: '运行可观测', subtitle: '趋势 / 延迟 / 可用状态', tag: 'OBSERVE →' },
  { title: '指标事件流', subtitle: '采样 / 阈值演示 / 断流', tag: 'EVENT FEED →' }
];
const incoming = (index: number) => `M229 ${141 + index * 132}C298 ${141 + index * 132} 293 270 334 270`;
const particleCount = (requests: number) => Math.max(1, Math.min(7, Math.ceil(requests / 90)));
const duration = (requests: number) => Math.max(1.3, 5 - requests / 180);
function syncMotion() {
  if (props.paused) svg.value?.pauseAnimations();
  else svg.value?.unpauseAnimations();
}
watch(() => props.paused, syncMotion);
onMounted(syncMotion);
</script>
<style scoped>
.flow-stage {
  display: block;
  width: 100%;
  font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
}
.flow-eyebrow {
  fill: #658398;
  font:
    9px 'Consolas',
    monospace;
  letter-spacing: 1.7px;
}
.flow-wire,
.flow-site {
  color: #73dcde;
}
.is-warning {
  color: #edc473;
}
.is-error {
  color: #fc879a;
}
.is-offline {
  color: #7a8c9e;
}
.flow-node-bg {
  fill: #0b2033;
  stroke: #30516c;
  transition: stroke 0.2s;
}
.flow-site {
  cursor: pointer;
  outline: none;
}
.flow-site:hover .flow-node-bg,
.flow-site:focus .flow-node-bg,
.flow-site.is-selected .flow-node-bg {
  stroke: #9cece4;
  stroke-width: 2;
}
.flow-site-name {
  fill: #e5f0fc;
  font-size: 15px;
  font-weight: 600;
}
.flow-secondary {
  fill: #8ca5b9;
  font-size: 10px;
}
.flow-node-value {
  fill: #d8eaff;
  font:
    12px 'Consolas',
    monospace;
}
.flow-site-health {
  fill: currentColor;
  font-size: 9px;
}
.flow-hub-label {
  fill: #d9eafa;
  font-size: 13px;
}
.flow-footer-labels {
  fill: #5c7c95;
  font:
    8px 'Consolas',
    monospace;
  letter-spacing: 1.5px;
}
.flow-rotor {
  transform-box: fill-box;
  transform-origin: center;
  animation: flow-spin 24s linear infinite;
}
.flow-rotor--reverse {
  animation-direction: reverse;
  animation-duration: 36s;
}
.flow-stage--paused .flow-rotor {
  animation-play-state: paused;
}
.flow-stage--compact {
  pointer-events: none;
}
@keyframes flow-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .flow-rotor {
    animation: none;
  }
  .flow-particles {
    display: none;
  }
}
</style>
