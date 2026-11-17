<template>
  <div :inert="introActive" :data-locale="locale"><router-view /></div>
  <BrandIntro v-if="route.path === '/'" @active-change="introActive = $event" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { locale, t } from '@/shared/gbos/i18n';
import '../../../../workspace/public/brand/language-switch.css';
import { useRoute } from 'vue-router';
import BrandIntro from '@/presentation/gbos/website/BrandIntro.vue';
// 开场只属于公开首页，登录与工作台保持直接访问。
const route = useRoute();
const introActive = ref(false);
watch([locale, () => route.path], () => { document.title = route.path === '/login' ? t('G-BOS 登录 · 威驰腾 WISDOM MOTOR') : t('威驰腾 Wisdom Motor · 城市向前'); }, { immediate: true, flush: 'post' });
</script>
