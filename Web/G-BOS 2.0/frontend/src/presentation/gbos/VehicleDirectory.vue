<template>
  <div class="vehicle-website">
    <WebsiteHeader />
    <main class="vehicle-directory">
      <header class="vehicle-page-heading">
        <span class="website-eyebrow">EXPLORE OUR VEHICLES</span>
        <h1>每一种出发，<br /><em>都有自己的方向。</em></h1>
        <p>探索威驰腾的客车与商用车产品系列。</p>
      </header>
      <form class="vehicle-directory-search" role="search" @submit.prevent="submit">
        <label for="directory-query">搜索公开产品目录</label>
        <div>
          <input id="directory-query" v-model="draft" type="search" maxlength="64" placeholder="搜索车型、动力或用途" /><button
            class="button primary"
            type="submit"
          >
            搜索车型 →
          </button>
        </div>
      </form>
      <nav class="vehicle-category-tabs" aria-label="车型分类">
        <router-link :to="categoryLocation('all')" :class="{ selected: category === 'all' }" :aria-current="category === 'all' ? 'page' : undefined"
          >全部车型</router-link
        ><router-link
          v-for="item in vehicleCategories"
          :key="item.id"
          :to="categoryLocation(item.id)"
          :class="{ selected: category === item.id }"
          :aria-current="category === item.id ? 'page' : undefined"
          >{{ item.name }}</router-link
        >
      </nav>
      <div class="vehicle-results-heading">
        <p role="status">{{ query ? '“' + query + '” · ' : '' }}{{ result.length }} 个产品系列</p>
        <router-link v-if="query || category !== 'all'" to="/vehicles">重置筛选</router-link>
      </div>
      <div v-if="result.length" class="website-vehicle-grid">
        <RevealBlock v-for="vehicle in result" :key="vehicle.id"><VehicleCard :vehicle="vehicle" /></RevealBlock>
      </div>
      <div v-else class="website-empty vehicle-directory-empty">
        <span aria-hidden="true">◇</span>
        <h2>{{ category === 'passenger' && !query ? '更多出行可能，敬请期待。' : '暂时没有匹配的车型' }}</h2>
        <p>
          {{
            category === 'passenger' && !query
              ? '乘用车栏目正在准备中，先探索已收录的客车与商用车系列。'
              : '试试“纯电动”“氢动力”或“物流”，也可以查看全部车型。'
          }}
        </p>
        <router-link class="button primary" to="/vehicles">查看全部车型 →</router-link>
      </div>
      <p class="vehicle-source-note">
        产品分类与图片来自威驰腾官网；这里展示产品系列，具体型号、参数与配置以正式资料为准。<a
          href="https://www.wisdommotor.com.hk/zh-HK/"
          target="_blank"
          rel="noopener noreferrer"
          >查看来源 ↗</a
        >
      </p>
    </main>
    <WebsiteFooter />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { vehicleCategories, normalizeCategory, normalizeSearch, searchVehicles } from '@/application/gbos/product-catalog';
import type { VehicleCategory } from '@/shared/gbos/vehicle-types';
import WebsiteHeader from './website/WebsiteHeader.vue';
import WebsiteFooter from './website/WebsiteFooter.vue';
import VehicleCard from './website/VehicleCard.vue';
import RevealBlock from './website/RevealBlock.vue';
const route = useRoute(),
  router = useRouter(),
  draft = ref('');
const query = computed(() => normalizeSearch(route.query.q)),
  category = computed(() => normalizeCategory(route.query.category));
const result = computed(() => searchVehicles(query.value, category.value));
watch(query, (value) => (draft.value = value), { immediate: true });
function categoryLocation(value: VehicleCategory | 'all') {
  return { path: '/vehicles', query: { ...(value === 'all' ? {} : { category: value }), ...(query.value ? { q: query.value } : {}) } };
}
function submit() {
  router.push({
    path: '/vehicles',
    query: {
      ...(category.value === 'all' ? {} : { category: category.value }),
      ...(normalizeSearch(draft.value) ? { q: normalizeSearch(draft.value) } : {})
    }
  });
}
</script>
