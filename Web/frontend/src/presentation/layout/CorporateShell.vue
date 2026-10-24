<template>
  <div class="corporate-shell">
    <header class="corporate-top">
      <router-link class="corporate-brand" to="/"
        ><span>V</span>
        <div>Vehicle IoT<small>站点运行工作空间</small></div></router-link
      >
      <nav class="corporate-main-nav" aria-label="工作台导航">
        <router-link to="/index">运行总览</router-link><router-link v-if="canViewTraffic" to="/traffic">流量监控</router-link
        ><router-link to="/traffic/globe">地球星环</router-link><router-link to="/metrics#sites">站点视野</router-link
        ><router-link to="/">SaaS介绍 ↗</router-link>
      </nav>
      <div class="corporate-account">
        <span>{{ user.nickname || '企业账号' }}</span
        ><router-link to="/user/profile">账号信息</router-link
        ><button :disabled="leaving" @click="logout">{{ leaving ? '退出中…' : '退出登录' }}</button>
      </div>
    </header>
    <nav v-if="management.length" class="corporate-management" aria-label="授权管理页面">
      <span>账号与访问</span><router-link v-for="item in management" :key="item.path" :to="item.path">{{ item.title }}</router-link>
    </nav>
    <main class="corporate-content"><router-view /></main>
    <footer class="corporate-footer">Vehicle IoT · 独立指标总台<span>业务数据留在各自站点</span></footer>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter, type RouteRecordRaw } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useUserStore } from '@/application/store/modules/user';
import { usePermissionStore } from '@/application/store/modules/permission';
import { checkPermi } from '@/application/services/permission';
const canViewTraffic = computed(() => checkPermi(['ops:site:view']));
const user = useUserStore(),
  permission = usePermissionStore(),
  router = useRouter(),
  leaving = ref(false);
const management = computed(() => {
  const items: { path: string; title: string }[] = [];
  const visit = (routes: RouteRecordRaw[], base = '') => {
    for (const route of routes) {
      if (route.hidden) continue;
      const path = route.path.startsWith('/') ? route.path : (base + '/' + route.path).replace(/\/+/g, '/');
      if (route.children?.length) visit(route.children, path);
      else if (route.meta?.title && path.startsWith('/system/')) items.push({ path, title: String(route.meta.title) });
    }
  };
  visit(permission.getSidebarRoutes());
  return items;
});
async function logout() {
  if (leaving.value) return;
  leaving.value = true;
  try {
    await user.logout();
    await router.replace('/');
  } catch {
    ElMessage.error('退出暂未完成，请重试。');
  } finally {
    leaving.value = false;
  }
}
</script>
