<template>
  <div>
    <i-frame v-if="url" v-model:src="url"></i-frame>
    <el-empty v-else description="任务调度后台尚未启用" />
  </div>
</template>

<script setup lang="ts">
const url = ref(import.meta.env.VITE_APP_SNAILJOB_ADMIN?.trim() || '');
</script>
