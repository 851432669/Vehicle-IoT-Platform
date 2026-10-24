<template>
  <div class="total-console">
    <header class="total-heading">
      <div>
        <h1>站点运行总览</h1>
        <p>汇总各业务网站的访问与运行指标。</p>
      </div>
      <el-button type="primary" :loading="loading" @click="refresh">刷新指标</el-button>
    </header>
    <div class="total-context">
      <span>独立指标总台 · 当前进程累计采样</span><span>最近成功读取：{{ metrics ? formatTime(metrics.collectedAt) : '—' }}</span>
    </div>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />
    <section class="metric-grid">
      <article>
        <span>HTTP请求累计</span><strong>{{ metrics?.requests ?? '—' }}</strong
        ><small>当前后端进程采样期间</small>
      </article>
      <article>
        <span>响应数据累计</span><strong>{{ metrics ? (metrics.responseBytes / 1024).toFixed(1) + ' KB' : '—' }}</strong
        ><small>应用输出字节，不包含协议开销</small>
      </article>
      <article>
        <span>平均请求耗时</span><strong>{{ metrics ? metrics.meanLatencyMs + ' ms' : '—' }}</strong
        ><small>当前采样期间平均耗时</small>
      </article>
      <article>
        <span>HTTP 5xx响应</span><strong>{{ metrics?.statuses5xx ?? '—' }}</strong
        ><small>实际HTTP状态，不等同业务错误码</small>
      </article>
    </section>
    <TrafficPreview v-if="canViewTraffic" />
    <div class="total-workspace">
      <section class="total-card">
        <header>
          <h2>站点连接视野</h2>
          <el-tag :type="error ? 'danger' : metrics ? 'success' : 'info'">{{ error ? '指标暂不可用' : metrics ? '通道已连接' : '正在读取' }}</el-tag>
        </header>
        <div class="total-network">
          <svg viewBox="0 0 760 300" role="img" aria-label="指标总台与G-BOS的汇总指标连接">
            <g fill="none" stroke="#dce5f6">
              <circle cx="380" cy="150" r="83" />
              <circle cx="380" cy="150" r="125" stroke-dasharray="3 9" />
            </g>
            <path d="M210 150H550" stroke="#7a9fe6" stroke-width="2" stroke-dasharray="6 5" />
            <rect x="75" y="98" width="180" height="105" rx="18" fill="#1d4ed8" />
            <rect x="505" y="98" width="180" height="105" rx="18" fill="#fff" stroke="#c6d7f2" />
            <g font-family="Microsoft YaHei,sans-serif" text-anchor="middle">
              <text x="165" y="142" fill="#fff" style="font-size: 22px">Vehicle IoT</text>
              <text x="165" y="170" fill="#fff" style="font-size: 13px">指标总台</text>
              <text x="595" y="142" fill="#172b46" style="font-size: 24px">G-BOS</text>
              <text x="595" y="170" fill="#586b83" style="font-size: 13px">独立业务站</text>
              <text x="380" y="136" fill="#1d4ed8" style="font-size: 13px">汇总运行指标</text>
              <text x="380" y="255" fill="#586b83" style="font-size: 12px">请求 · 字节 · 延时 · HTTP状态</text>
            </g>
          </svg>
        </div>
        <p class="total-network-caption">一个清楚的运行视野，两套独立的业务身份。</p>
      </section>
      <section class="total-card">
        <header>
          <h2>HTTP响应状态</h2>
          <span>实际累计</span>
        </header>
        <div v-for="row in statusRows" :key="row.label" class="total-status-row">
          <div>
            <span>{{ row.label }}</span
            ><strong>{{ metrics ? row.value : '—' }}</strong>
          </div>
          <div class="status-track" :class="row.tone"><i :style="{ width: row.percent + '%' }"></i></div>
        </div>
        <p class="total-status-note">状态分布来自当前采样，未把累计数据描述为24小时历史趋势。</p>
      </section>
    </div>
    <section id="sites" class="total-card total-site-card">
      <header>
        <h2>连接的站点</h2>
        <span>仅接收白名单汇总指标</span>
      </header>
      <div class="site-heading">
        <div>
          <span class="site-icon">G</span>
          <div>
            <h2>G-BOS 车联网业务站</h2>
            <small>独立网站 · 独立账号与权限</small>
          </div>
        </div>
        <a :href="businessWebsite" target="_blank" rel="noopener noreferrer">独立打开业务网站 ↗</a>
      </div>
      <dl class="total-sample-info">
        <div>
          <dt>采样开始</dt>
          <dd>{{ metrics ? formatTime(metrics.sampleStartedAt) : '—' }}</dd>
        </div>
        <div>
          <dt>最近成功读取</dt>
          <dd>{{ metrics ? formatTime(metrics.collectedAt) : '—' }}</dd>
        </div>
        <div>
          <dt>进程运行时间</dt>
          <dd>{{ metrics ? metrics.uptimeSeconds + ' 秒' : '—' }}</dd>
        </div>
      </dl>
      <p class="privacy-note">仅接收汇总指标。车辆、轨迹、遥测、账号、AI与报告内容留在业务站内。</p>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { getGbosMetrics, type SiteMetrics } from '@/infrastructure/api/ops/metrics';
import TrafficPreview from '@/presentation/components/traffic/TrafficPreview.vue';
import { checkPermi } from '@/application/services/permission';
import { gbosWebsiteUrl } from '@/shared/config/site-links';
const businessWebsite = gbosWebsiteUrl();
const canViewTraffic = computed(() => checkPermi(['ops:site:view']));
const metrics = ref<SiteMetrics | null>(null),
  error = ref(''),
  loading = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;
const statusRows = computed(() =>
  [
    ['2xx 成功响应', metrics.value?.statuses2xx ?? 0, ''],
    ['4xx 客户端响应', metrics.value?.statuses4xx ?? 0, 'warning'],
    ['5xx 服务端响应', metrics.value?.statuses5xx ?? 0, 'danger']
  ].map(([label, value, tone]) => ({
    label: String(label),
    value: Number(value),
    tone: String(tone),
    percent: Math.min(100, (Number(value) / Math.max(1, metrics.value?.requests ?? 0)) * 100)
  }))
);
function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN');
}
async function refresh() {
  if (loading.value) return;
  loading.value = true;
  try {
    const response = await getGbosMetrics();
    metrics.value = response.data;
    error.value = '';
  } catch {
    error.value = 'G-BOS指标暂不可用。业务网站独立运行；恢复后可点击刷新。';
    if (timer) clearInterval(timer);
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  refresh();
  timer = setInterval(refresh, 10000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>
