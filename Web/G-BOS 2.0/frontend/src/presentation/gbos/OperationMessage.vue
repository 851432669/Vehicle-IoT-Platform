<template>
  <div v-if="error" class="message message--error" role="alert">{{ error }}</div>
  <div v-if="notice" class="message message--success" role="status">{{ notice }}</div>
</template>
<script setup lang="ts">
defineProps<{ error?: string; notice?: string }>();
</script>
