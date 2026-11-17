<template>
  <div class="product-picture" :class="{ 'product-picture--fallback': failed }">
    <img
      v-if="!failed"
      :src="thumbnail ? vehicle.thumbnail : vehicle.image"
      :alt="t(vehicle.name + ' · 威驰腾官网产品参考图')"
      :loading="eager ? 'eager' : 'lazy'"
      :fetchpriority="eager ? 'high' : 'auto'"
      width="1440"
      height="960"
      @error="failed = true"
    />
    <div v-else class="product-picture__fallback" role="img" :aria-label="t(vehicle.name + '图片暂不可用')">
      <span aria-hidden="true">◇</span><strong>{{ t(vehicle.name) }}</strong
      ><small>{{ t("图片暂不可用") }}</small>
    </div>
  </div>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { ref, watch } from 'vue';
import type { PublicVehicle } from '@/shared/gbos/vehicle-types';
const props = defineProps<{ vehicle: PublicVehicle; thumbnail?: boolean; eager?: boolean }>();
const failed = ref(false);
watch(
  () => props.vehicle.id,
  () => (failed.value = false)
);
</script>
