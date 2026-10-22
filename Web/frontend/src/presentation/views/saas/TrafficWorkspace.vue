<template>
  <section v-if="allowed" ref="screen" class="traffic-workspace">
    <iframe ref="frame" :src="previewUrl" title="站点流量监控工作空间，当前全部模拟" sandbox="allow-scripts" referrerpolicy="no-referrer" />
    <div v-if="!ready" class="workspace-loading" role="status">{{ failed ? '流量工作空间暂未加载，请刷新重试。' : '正在构建流量视野…' }}</div>
    <p v-if="notice" class="workspace-notice" role="status">{{ notice }}</p>
  </section>
  <el-result v-else icon="warning" title="暂无站点指标查看权限" sub-title="请联系管理员授予 ops:site:view 权限。"
    ><template #extra><router-link to="/metrics">返回总台管理</router-link></template></el-result
  >
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { checkPermi } from '@/application/services/permission';
import { OBSERVATION_SITES, OBSERVATION_SCENARIOS } from '@/infrastructure/api/ops/observatory-demo';
const props = defineProps<{ mode: 'flow' | 'globe' }>();
const route = useRoute(),
  router = useRouter();
const allowed = computed(() => checkPermi(['ops:site:view']));
const screen = ref<HTMLElement>(),
  frame = ref<HTMLIFrameElement>();
const ready = ref(false),
  failed = ref(false),
  notice = ref('');
const settings = ref({ site: 'all', minutes: 15, scenario: 'normal', paused: false });
const initial = new URLSearchParams({ view: props.mode });
for (const key of ['site', 'window', 'scenario', 'paused']) if (typeof route.query[key] === 'string') initial.set(key, String(route.query[key]));
const previewUrl = `${import.meta.env.BASE_URL}agent-cockpit/index.html?${initial}`;
let timeout: ReturnType<typeof setTimeout>;
function mode(value: string) {
  frame.value?.contentWindow?.postMessage({ channel: 'traffic-workspace:command', action: 'view', value }, '*');
}
watch(() => props.mode, mode);
async function receive(event: MessageEvent) {
  if (event.source !== frame.value?.contentWindow) return;
  const data = event.data;
  if (data?.channel === 'traffic-workspace:state') {
    if (
      !['all', ...OBSERVATION_SITES.map((site) => site.id)].includes(data.site) ||
      ![5, 15, 60].includes(data.minutes) ||
      !OBSERVATION_SCENARIOS.some((scene) => scene.id === data.scenario) ||
      typeof data.paused !== 'boolean'
    )
      return;
    settings.value = { site: data.site, minutes: data.minutes, scenario: data.scenario, paused: data.paused };
    if (!ready.value) mode(props.mode);
    ready.value = true;
    failed.value = false;
    clearTimeout(timeout);
  }
  if (data?.channel === 'traffic-workspace:navigate') {
    if (data.target === 'flow' || data.target === 'globe') {
      await router.push({
        path: data.target === 'flow' ? '/index' : '/traffic/globe',
        query: { site: settings.value.site, window: settings.value.minutes, scenario: settings.value.scenario, paused: String(settings.value.paused) }
      });
    } else if (data.target === 'metrics') await router.push('/metrics');
    else if (data.target === 'fullscreen') {
      notice.value = '';
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (screen.value?.requestFullscreen) await screen.value.requestFullscreen();
        else notice.value = '当前浏览器不支持全屏，可放大窗口查看。';
      } catch {
        notice.value = '全屏未能开启，可放大窗口查看。';
      }
    }
  }
}
onMounted(() => {
  window.addEventListener('message', receive);
  timeout = setTimeout(() => {
    if (!ready.value) failed.value = true;
  }, 20000);
});
onBeforeUnmount(() => {
  window.removeEventListener('message', receive);
  clearTimeout(timeout);
});
</script>
<style scoped>
.traffic-workspace {
  height: 100dvh;
  min-height: 440px;
  position: relative;
  background: #040c14;
}
.traffic-workspace iframe {
  border: 0;
  width: 100%;
  height: 100%;
  display: block;
}
.workspace-loading {
  position: absolute;
  inset: 0;
  background: #040c14;
  color: #8bcbd5;
  display: grid;
  place-items: center;
  font-size: 13px;
}
.workspace-notice {
  position: fixed;
  bottom: 20px;
  left: 20px;
  padding: 12px 18px;
  background: #0b2333;
  border: 1px solid #376579;
  color: #e5bd7c;
  font-size: 12px;
  z-index: 10;
}
</style>
