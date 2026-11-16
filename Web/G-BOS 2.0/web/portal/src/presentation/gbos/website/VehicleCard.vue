<template>
  <article class="vehicle-card">
    <router-link :to="'/vehicles/' + vehicle.id" class="vehicle-card__image" :aria-label="t('查看' + vehicle.name)"
      ><ProductImage :vehicle="vehicle" thumbnail
    /></router-link>
    <div class="vehicle-card__body">
      <small>{{ t(vehicle.english) }}</small>
      <h3>
        <router-link :to="'/vehicles/' + vehicle.id">{{ t(vehicle.name) }}</router-link>
      </h3>
      <p>{{ t(vehicle.summary) }}</p>
      <div class="vehicle-tags">
        <span v-for="tag in vehicle.tags" :key="tag">{{ t(tag) }}</span>
      </div>
      <router-link :to="'/vehicles/' + vehicle.id" class="vehicle-text-link">{{ t("探索这一系列 ") }}<span aria-hidden="true">↗</span></router-link>
    </div>
  </article>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import type { PublicVehicle } from '@/shared/gbos/vehicle-types';
import ProductImage from './ProductImage.vue';
defineProps<{ vehicle: PublicVehicle }>();
</script>
