<template>
  <div v-if="allowed" ref="screen" class="original-cockpit">
    <header class="original-preview-bar">
      <router-link to="/index" class="original-back">← 总台</router-link>
      <div class="original-preview-label"><strong>AGENT COCKPIT</strong><span>原版效果 · 全部模拟</span></div>
      <div class="original-preview-controls">
        <button :disabled="!ready" :aria-pressed="paused" @click="command('pause', !paused)">{{ paused ? '▶ 继续' : 'Ⅱ 暂停' }}</button>
        <button :disabled="!ready" @click="command('theme', theme === 'dark' ? 'light' : 'dark')">{{ theme === 'dark' ? '浅色' : '深色' }}</button>
        <button :disabled="!ready" @click="command('console')">设置</button>
        <button @click="toggleFullscreen">{{ fullscreen ? '退出全屏' : '全屏 ↗' }}</button>
        <a href="https://github.com/levywang/AgentCockpit" target="_blank" rel="noopener noreferrer" aria-label="查看AgentCockpit源码">来源 ↗</a>
      </div>
    </header>
    <div class="original-frame-container">
      <iframe
        ref="frame"
        class="original-frame"
        :src="previewUrl"
        title="AgentCockpit原版渲染预览，所有数据为模拟"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
      />
      <div v-if="!ready" class="original-loading" role="status">
        {{ loadError ? '原版预览暂未加载，请刷新页面重试。' : '正在启动原版 Canvas 渲染…' }}
      </div>
    </div>
    <p v-if="fullscreenError" class="original-notice" role="status">{{ fullscreenError }}</p>
  </div>
  <el-result v-else icon="warning" title="暂无站点指标查看权限" sub-title="请联系管理员授予 ops:site:view 权限。"
    ><template #extra><router-link to="/index">返回运行总览</router-link></template></el-result
  >
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { checkPermi } from '@/application/services/permission';
const allowed = computed(() => checkPermi(['ops:site:view']));
const previewUrl = `${import.meta.env.BASE_URL}agent-cockpit/original.html`;
const frame = ref<HTMLIFrameElement>();
const screen = ref<HTMLElement>();
const paused = ref(false);
const theme = ref<'dark' | 'light'>('dark');
const ready = ref(false);
const loadError = ref(false);
const fullscreen = ref(false);
const fullscreenError = ref('');
let timeout: ReturnType<typeof setTimeout>;
function receive(event: MessageEvent) {
  if (event.source !== frame.value?.contentWindow || event.data?.channel !== 'agent-cockpit-preview:state') return;
  if (typeof event.data.paused !== 'boolean' || !['dark', 'light'].includes(event.data.theme)) return;
  paused.value = event.data.paused;
  theme.value = event.data.theme;
  ready.value = true;
  loadError.value = false;
  clearTimeout(timeout);
}
function command(action: 'pause' | 'theme' | 'console', value?: boolean | string) {
  // Target has an opaque sandbox origin; only a closed set of visual controls crosses the boundary.
  frame.value?.contentWindow?.postMessage({ channel: 'agent-cockpit-preview:command', action, value }, '*');
}
function fullscreenChange() {
  fullscreen.value = document.fullscreenElement === screen.value;
}
async function toggleFullscreen() {
  fullscreenError.value = '';
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (screen.value?.requestFullscreen) await screen.value.requestFullscreen();
    else fullscreenError.value = '当前浏览器不支持全屏，可放大窗口查看。';
  } catch {
    fullscreenError.value = '全屏未能开启，可放大窗口查看。';
  }
}
onMounted(() => {
  window.addEventListener('message', receive);
  document.addEventListener('fullscreenchange', fullscreenChange);
  timeout = setTimeout(() => {
    if (!ready.value) loadError.value = true;
  }, 20000);
});
onBeforeUnmount(() => {
  clearTimeout(timeout);
  window.removeEventListener('message', receive);
  document.removeEventListener('fullscreenchange', fullscreenChange);
});
</script>
<style scoped>
.original-cockpit {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100dvh;
  min-height: 440px;
  background: #030605;
  color: #c3f8e2;
  font-family: 'Consolas', 'Microsoft YaHei', monospace;
}
.original-preview-bar {
  display: flex;
  align-items: center;
  gap: 20px;
  min-height: 46px;
  padding: 7px 20px;
  border-bottom: 1px solid #143327;
  background: #040a08;
  flex-wrap: wrap;
  font-size: 10px;
}
.original-back {
  color: #8de5bd;
  text-decoration: none;
  white-space: nowrap;
}
.original-preview-label {
  display: flex;
  align-items: center;
  gap: 12px;
}
.original-preview-label strong {
  font-size: 10px;
  color: #9ee5c4;
  letter-spacing: 1px;
}
.original-preview-label span {
  font-size: 10px;
  color: #ccbe8a;
}
.original-preview-controls {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.original-preview-controls button,
.original-preview-controls a {
  border: 1px solid #214633;
  border-radius: 3px;
  padding: 5px 10px;
  background: transparent;
  color: #9fddbc;
  font: inherit;
  font-size: 10px;
  cursor: pointer;
  text-decoration: none;
  white-space: nowrap;
}
.original-preview-controls button:hover,
.original-preview-controls a:hover {
  border-color: #70d6a7;
  background: #0c2016;
}
.original-preview-controls button:disabled {
  opacity: 0.4;
  cursor: wait;
}
.original-preview-bar :is(button, a):focus-visible {
  outline: 2px solid #7dffd0;
  outline-offset: 2px;
}
.original-frame-container {
  position: relative;
  min-height: 0;
}
.original-frame {
  border: 0;
  display: block;
  width: 100%;
  height: 100%;
  background: #030605;
}
.original-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: #030605;
  color: #87bba3;
  font-size: 13px;
}
.original-notice {
  position: absolute;
  bottom: 20px;
  left: 20px;
  z-index: 2;
  color: #e0c98f;
  background: #0c2016;
  padding: 12px;
  font-size: 12px;
}
@media (max-width: 700px) {
  .original-preview-bar {
    padding: 8px 12px;
    gap: 10px;
  }
  .original-preview-controls {
    margin-left: 0;
    width: 100%;
    justify-content: flex-end;
  }
  .original-preview-label {
    gap: 8px;
  }
  .original-preview-label strong {
    font-size: 9px;
  }
}
</style>
