<template>
  <div>
    <i-frame v-if="url" v-model:src="url"></i-frame>
    <el-empty v-else description="监控后台尚未启用" />
  </div>
</template>

<script setup lang="ts">
const url = ref(import.meta.env.VITE_APP_MONITOR_ADMIN?.trim() || '');
</script>
