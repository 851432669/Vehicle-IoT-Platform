<template>
  <div ref="root" class="aura-login">
    <div class="aura-login-backdrop" aria-hidden="true">
      <div class="aura-video-fallback"></div>
      <video
        ref="video"
        :src="videoEnabled && !videoFailed ? backgroundVideo : undefined"
        autoplay
        loop
        muted
        playsinline
        preload="none"
        @error="videoFailed = true"
        @loadeddata="syncVideo"
      ></video>
      <div class="aura-video-shade"></div>
      <div class="aura-ambient aura-ambient--one"></div>
      <div class="aura-ambient aura-ambient--two"></div>
    </div>
    <header class="aura-login-nav">
      <router-link to="/" class="aura-login-brand" :aria-label="t('威驰腾首页')"
        ><img :src="logo" width="172" height="38" :alt="t('Wisdom Motor 威驰腾')"
      /></router-link>
      <span class="aura-nav-divider"></span><span class="aura-nav-product">G-BOS <small>CONNECTED WORKSPACE</small></span>
      <LanguageSwitch inline />
    </header>
    <main class="aura-login-layout">
      <section class="aura-login-story" aria-labelledby="aura-login-title">
        <div class="aura-login-eyebrow"><span></span> CONNECTED. CLEAR. IN CONTROL.</div>
        <h1 id="aura-login-title"><span>{{ t("每一程，") }}</span><span class="aura-shiny">{{ t("尽在掌握。") }}</span></h1>
        <p>{{ t("连接车辆与车队，") }}<br />{{ t("让每一天的运营，清晰而从容。") }}</p>
        <div class="aura-capabilities">
          <span
            ><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
              <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16" /></svg
            >{{ t("地图监控") }}</span
          >
          <span
            ><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
              <circle cx="5" cy="5" r="2" />
              <circle cx="19" cy="19" r="2" />
              <path d="M5 7v8a4 4 0 0 0 4 4h8M9 5h5a5 5 0 0 1 5 5v3" /></svg
            >{{ t("轨迹回放") }}</span
          >
          <span
            ><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
              <path d="M4 20V4m0 16h17M9 16V9m5 7V5m5 11v-5" /></svg
            >{{ t("运营报表") }}</span
          >
        </div>
        <div class="aura-story-foot">
          <span class="aura-orbit-mark" aria-hidden="true">↗</span><span>{{ t("车辆之外，是全局。") }}<small>THE BIGGER PICTURE OF EVERY JOURNEY.</small></span>
        </div>
      </section>
      <section class="aura-login-panel" :aria-label="t('企业账号登录')">
        <div class="aura-glass-highlight" aria-hidden="true"></div>
        <GbosLoginForm appearance="glass" />
        <div class="aura-panel-caption"><span></span>{{ t(" 独立工作空间 · 按企业权限访问") }}</div>
      </section>
    </main>
    <footer class="aura-login-footer">
      <span>WISDOM MOTOR <i>/</i> G-BOS</span><span>{{ t("当前车辆、定位与运营流程为模拟演示") }}</span><span>{{ t("清洁动力，连接城市未来。") }}</span>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { t, locale } from '@/shared/gbos/i18n';

import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import gsap from 'gsap';
import GbosLoginForm from './GbosLoginForm.vue';
import LanguageSwitch from './LanguageSwitch.vue';
import logo from '@/shared/gbos/vehicles/wisdom-motor-logo-light.svg';
import './website/wisdom-login.css';
import './website/login-refined.css';
const backgroundVideo = '/brand/media/login-0c0b83121906.mp4';
const root = ref<HTMLElement>(),
  video = ref<HTMLVideoElement>(),
  videoFailed = ref(false),
  videoEnabled = ref(false);
let media: MediaQueryList, animations: gsap.MatchMedia | undefined;
/** 使用同源小视频；省流量、低速网络及减少动态时不下载视频。 */
function syncVideo() {
  if (!video.value) return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  videoEnabled.value = !media?.matches && !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType || '');
  if (document.hidden || !videoEnabled.value || videoFailed.value) video.value.pause();
  else
    void video.value.play().catch(() => {
      /* Poster and ambient light remain visible if autoplay is unavailable. */
    });
}
const previousTitle = document.title;
watch(locale, () => { document.title = t('G-BOS 登录 · 威驰腾 WISDOM MOTOR'); }, { immediate: true });
onMounted(() => {
  document.title = t('G-BOS 登录 · 威驰腾 WISDOM MOTOR');
  media = matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', syncVideo);
  document.addEventListener('visibilitychange', syncVideo);
  syncVideo();
  animations = gsap.matchMedia();
  animations.add(
    '(prefers-reduced-motion: no-preference)',
    () => {
      gsap.from('.aura-login-nav', { y: -12, opacity: 0, duration: 0.65, ease: 'power3.out' });
      gsap.from('.aura-login-story > *', { y: 24, opacity: 0, duration: 0.9, stagger: 0.12, delay: 0.1, ease: 'power3.out' });
      gsap.from('.aura-login-panel', { y: 28, opacity: 0, duration: 1, delay: 0.3, ease: 'power3.out' });
    },
    root.value
  );
});
onBeforeUnmount(() => {
  document.title = previousTitle;
  animations?.revert();
  video.value?.pause();
  media?.removeEventListener('change', syncVideo);
  document.removeEventListener('visibilitychange', syncVideo);
});
</script>
