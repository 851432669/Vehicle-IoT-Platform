<template>
  <button
    :type="type"
    class="bubble"
    :class="[`bubble--${tone}`, { 'bubble--compact': compact }]"
    :disabled="disabled || busy"
    :aria-busy="busy"
    :title="hint || undefined"
  >
    <span class="bubble-icon" aria-hidden="true">{{ busy ? '◌' : icon }}</span
    ><span>{{ busy ? busyLabel : label }}</span>
  </button>
</template>
<script setup lang="ts">
// 每个气泡均有可见文字与独立动作；禁用和处理中遵循原生按钮语义。
withDefaults(
  defineProps<{
    label: string;
    icon?: string;
    tone?: 'primary' | 'neutral' | 'warning';
    type?: 'button' | 'submit';
    busy?: boolean;
    busyLabel?: string;
    disabled?: boolean;
    compact?: boolean;
    hint?: string;
  }>(),
  { icon: '↗', tone: 'neutral', type: 'button', busyLabel: '处理中…' },
);
</script>
