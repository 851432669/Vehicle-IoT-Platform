<template>
  <div :inert="introActive"><router-view /></div>
  <BrandIntro v-if="route.path === '/'" @active-change="introActive = $event" />
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import BrandIntro from '@/presentation/gbos/website/BrandIntro.vue';
// 开场只属于公开首页，登录与工作台保持直接访问。
const route = useRoute();
const introActive = ref(false);
</script>
