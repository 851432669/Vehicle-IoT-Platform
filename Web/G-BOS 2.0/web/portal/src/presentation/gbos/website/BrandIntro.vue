<template>
  <Transition name="brand-intro">
    <section
      v-if="visible"
      ref="dialog"
      class="brand-intro"
      role="dialog"
      aria-modal="true"
      :aria-label="t('威驰腾品牌开场动画')"
      tabindex="-1"
      @keydown.esc.prevent="finish"
    >
      <div class="intro-veil"></div>
      <div ref="traveler" class="intro-traveler"><canvas ref="scene" width="1920" height="1080" aria-hidden="true"></canvas><BrandGlass /></div>
      <button type="button" @click="finish">{{ t("跳过动画 ") }}<span aria-hidden="true">↗</span></button>
    </section>
  </Transition>
</template>

<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import BrandGlass from './BrandGlass.vue';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

const emit = defineEmits<{ 'active-change': [active: boolean] }>();
const sessionKey = 'gbos2-brand-intro-v3';
const traveler = ref<HTMLElement>();
const scene = ref<HTMLCanvasElement>();
let frame = 0;
let flight: Animation | undefined;
/** 每次浏览器会话只播放一次；省流量、减少动态或存储被禁用时直接显示首页。 */
function shouldPlay() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ''))
    return false;
  try {
    if (sessionStorage.getItem(sessionKey)) return false;
    sessionStorage.setItem(sessionKey, 'seen');
    return true;
  } catch {
    return false;
  }
}
const visible = ref(shouldPlay());
const dialog = ref<HTMLElement>();
let timeout: ReturnType<typeof setTimeout> | undefined;
let previousFocus: HTMLElement | null = null;
/** 结束、跳过和播放失败共用退出流程，立即恢复首页操作。 */
function finish() {
  cancelAnimationFrame(frame);
  clearTimeout(timeout);
  flight?.cancel();
  document.documentElement.classList.remove('brand-docking');
  visible.value = false;
  emit('active-change', false);
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
}
/** 飞往当前屏幕上真实的导航标识；首页延迟挂载时有界等待。 */
function dock(attempt = 0) {
  const target = document.querySelector('.wmx-brand .brand-glass');
  if (!target || !traveler.value) {
    if (attempt < 8) timeout = setTimeout(() => dock(attempt + 1), 60);
    else finish();
    return;
  }
  const a = traveler.value.getBoundingClientRect(),
    b = target.getBoundingClientRect();
  document.documentElement.classList.add('brand-docking');
  dialog.value?.classList.add('is-docking');
  flight = traveler.value.animate(
    [
      { transform: 'none' },
      { transform: 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) scale(' + b.width / a.width + ',' + b.height / a.height + ')' }
    ],
    { duration: 780, easing: 'cubic-bezier(.42,0,.18,1)', fill: 'forwards' }
  );
  flight.onfinish = finish;
}
onMounted(async () => {
  emit('active-change', visible.value);
  if (!visible.value) return;
  previousFocus = document.activeElement as HTMLElement;
  await nextTick();
  dialog.value?.querySelector('button')?.focus({ preventScroll: true });
  // 按完整阶段播放，在弱设备上限制单帧时间跨度，防止跳过碎片或字母。
  timeout = setTimeout(finish, 2500);
  try {
    const { prepareIntro } = await import('./intro-scene.js');
    if (!visible.value || !scene.value) return;
    const render = await prepareIntro(scene.value);
    if (!visible.value || !scene.value) return;
    clearTimeout(timeout);
    let elapsed = 0, previous = performance.now();
    const paint = (now:number) => {
      elapsed += Math.max(0, Math.min(now - previous, 55)) / 1000;
      previous = now;
      render(elapsed);
      if (elapsed < 3.1) frame = requestAnimationFrame(paint);
      else dock();
    };
    frame = requestAnimationFrame(paint);
  } catch { finish(); }
});
onBeforeUnmount(() => {
  flight?.cancel();
  document.documentElement.classList.remove('brand-docking');
  cancelAnimationFrame(frame);
  clearTimeout(timeout);
  emit('active-change', false);
});
</script>

<style scoped>
.brand-intro {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  isolation: isolate;
  color: #eef6fc;
}
.intro-veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, #14273a, #04090f 70%);
  z-index: -1;
  transition: opacity 730ms ease;
}
.is-docking .intro-veil,
.is-docking button {
  opacity: 0;
}
.intro-traveler {
  width:min(82vw,680px); aspect-ratio:1154/280; position:relative;
  transform-origin: 0 0;
}
.intro-traveler :deep(.brand-glass) {position:absolute; inset:0; width:100%; height:100%; opacity:0;transition:opacity .24s .52s;}
.intro-traveler canvas { position:absolute;width:166.378%;height:385.714%;left:-29.463%;top:-142.857%;pointer-events:none;transition:opacity .24s .52s; }
.is-docking .intro-traveler canvas {opacity:0}
.is-docking .intro-traveler :deep(.brand-glass) {opacity:1}
:global(.brand-docking .wmx-brand .brand-glass) {
  visibility: hidden;
}
.is-docking.brand-intro-leave-active {
  transition: none;
  visibility: hidden;
}
.brand-intro button {
  position: absolute;
  right: clamp(18px, 4vw, 64px);
  bottom: clamp(22px, 5vh, 54px);
  display: flex;
  align-items: center;
  gap: 20px;
  border: 1px solid #ffffff40;
  border-radius: 30px;
  padding: 12px 20px;
  background: #091522a6;
  color: #f2f7fb;
  font-size: 13px;
  transition:
    background 0.2s,
    border-color 0.2s;
}
.brand-intro button:hover {
  background: #123048;
  border-color: #9bd5ff;
}
.brand-intro button:focus-visible {
  outline: 2px solid #9bd5ff;
  outline-offset: 4px;
}
.brand-intro-leave-active {
  transition: opacity 0.22s;
  pointer-events: none;
}
.brand-intro-leave-to {
  opacity: 0;
}
</style>
