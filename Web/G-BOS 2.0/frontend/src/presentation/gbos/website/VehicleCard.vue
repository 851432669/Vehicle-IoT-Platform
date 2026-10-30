<template>
  <article class="vehicle-card">
    <router-link :to="'/vehicles/' + vehicle.id" class="vehicle-card__image" :aria-label="'查看' + vehicle.name"
      ><ProductImage :vehicle="vehicle" thumbnail
    /></router-link>
    <div class="vehicle-card__body">
      <small>{{ vehicle.english }}</small>
      <h3>
        <router-link :to="'/vehicles/' + vehicle.id">{{ vehicle.name }}</router-link>
      </h3>
      <p>{{ vehicle.summary }}</p>
      <div class="vehicle-tags">
        <span v-for="tag in vehicle.tags" :key="tag">{{ tag }}</span>
      </div>
      <router-link :to="'/vehicles/' + vehicle.id" class="vehicle-text-link">探索这一系列 <span aria-hidden="true">↗</span></router-link>
    </div>
  </article>
</template>
<script setup lang="ts">
import type { PublicVehicle } from '@/shared/gbos/vehicle-types';
import ProductImage from './ProductImage.vue';
defineProps<{ vehicle: PublicVehicle }>();
</script>
