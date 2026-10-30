<template>
  <div class="workspace soft-workspace">
    <header class="workspace-header">
      <RouterLink class="brand" to="/"><span class="brand-mark">G<span>·</span></span><div>G-BOS <b>2.0</b><small>企业车联网工作空间</small></div></RouterLink>
      <span class="workspace-header-caption">车辆与运营，在这里有序相遇。</span>
      <div class="workspace-header-actions"><RouterLink class="home-return" to="/">企业官网 ↗</RouterLink><span class="avatar">{{ (session.identity?.user.nickName || session.identity?.user.userName || '用').slice(0, 1) }}</span><span class="account-name">{{ session.identity?.user.nickName || session.identity?.user.userName }}</span><button type="button" class="header-exit" :disabled="leaving" @click="leave">退出登录</button></div>
    </header>
    <nav class="module-nav" aria-label="主导航"><RouterLink to="/fleet"><span>▦</span>车辆台账</RouterLink><RouterLink to="/terminals"><span>⌁</span>终端与绑定</RouterLink><RouterLink to="/alarms"><span>◎</span>报警处置</RouterLink></nav>
    <div class="main-shell"><header class="topbar"><div><span class="breadcrumb">工作空间 <span>/</span></span>{{ route.meta.title }}</div><span class="scope-label"><span></span>当前登录组织</span></header><main class="page-content"><RouterView :key="String(route.path)" /></main><footer class="workspace-footer"><RouterLink to="/">G-BOS 2.0 · 返回官网</RouterLink><span>档案有据 · 协作有序</span></footer></div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
const session = useGbosSession(),
  route = useRoute(),
  router = useRouter();
const leaving = ref(false);
// 退出即使服务不可达也清除本地会话，再交还登录页。
async function leave() {
  leaving.value = true;
  try {
    await session.logout();
  } catch {
    session.invalidate();
  } finally {
    await router.replace('/login');
    leaving.value = false;
  }
}
</script>
