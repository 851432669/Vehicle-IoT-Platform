<template>
  <div class="vehicle-website">
    <WebsiteHeader />
    <main v-if="vehicle" class="vehicle-detail">
      <nav class="vehicle-breadcrumb" :aria-label="t('当前位置')">
        <router-link to="/">{{ t("首页") }}</router-link><span>/</span
        ><router-link to="/#company-products">{{ t(vehicle.category === 'bus' ? '客车' : '商用车') }}</router-link
        ><span>/</span><span aria-current="page">{{ t(vehicle.name) }}</span>
      </nav>
      <section class="vehicle-detail-hero">
        <div>
          <span class="website-eyebrow">{{ t(vehicle.english) }}{{ t(" · 产品系列") }}</span>
          <h1>{{ t(vehicle.name) }}</h1>
          <h2>{{ t(vehicle.headline) }}</h2>
          <p>{{ t(vehicle.summary) }}</p>
          <div class="vehicle-tags">
            <span v-for="tag in vehicle.tags" :key="tag">{{ t(tag) }}</span>
          </div>
          <a class="button primary" href="#vehicle-overview">{{ t("了解这一系列 ↓") }}</a>
        </div>
        <ProductImage :vehicle="vehicle" eager />
      </section>
      <nav class="vehicle-detail-nav" :aria-label="t('车型详情分区')">
        <a href="#vehicle-overview">{{ t("系列介绍") }}</a><a href="#vehicle-information">{{ t("产品信息") }}</a><a href="#vehicle-related">{{ t("更多车型") }}</a>
      </nav>
      <section id="vehicle-overview" class="vehicle-detail-section">
        <RevealBlock
          ><div class="vehicle-detail-story">
            <div>
              <span class="website-eyebrow">A DIFFERENT WAY TO MOVE</span>
              <h2>{{ t(vehicle.headline) }}</h2>
            </div>
            <div>
              <p>{{ t(vehicle.story) }}</p>
              <p>{{ t("从产品了解，到日常运营，我们希望让每一段出行都更清晰。") }}</p>
            </div>
          </div></RevealBlock
        >
      </section>
      <section id="vehicle-information" class="vehicle-detail-section vehicle-detail-information">
        <RevealBlock
          ><div class="vehicle-section-heading">
            <span class="website-eyebrow">PRODUCT INFORMATION</span>
            <h2>{{ t("先了解方向，") }}<br />{{ t("再找到适合的配置。") }}</h2>
          </div>
          <dl>
            <div>
              <dt>{{ t("产品系列") }}</dt>
              <dd>{{ t(vehicle.name) }}</dd>
            </div>
            <div>
              <dt>{{ t("车型分类") }}</dt>
              <dd>{{ t(vehicle.category === 'bus' ? '客车' : '商用车') }}</dd>
            </div>
            <div>
              <dt>{{ t("动力方向") }}</dt>
              <dd>{{ t(vehicle.energy) }}</dd>
            </div>
            <div>
              <dt>{{ t("产品资料来源") }}</dt>
              <dd>{{ t("威驰腾香港网站") }}</dd>
            </div>
          </dl>
          <p class="vehicle-source-note">{{ t("续航、座位数、载荷和充电能力需要对应到具体型号，请以正式产品资料为准。") }}</p>
          <a class="button secondary" :href="vehicle.sourcePage" target="_blank" rel="noopener noreferrer">{{ t("查看官方产品资料 ↗") }}</a></RevealBlock
        >
      </section>
      <section id="vehicle-related" class="vehicle-detail-section">
        <div class="vehicle-section-heading">
          <span class="website-eyebrow">KEEP EXPLORING</span>
          <h2>{{ t("还有更多出发的方式。") }}</h2>
        </div>
        <div class="website-vehicle-grid website-vehicle-grid--two">
          <RevealBlock v-for="item in related" :key="item.id"><VehicleCard :vehicle="item" /></RevealBlock>
        </div>
      </section>
    </main>
    <main v-else class="website-empty vehicle-not-found">
      <h1>{{ t("这个车型页面暂未收录") }}</h1>
      <p>{{ t("可以返回首页，继续探索公开产品系列。") }}</p>
      <router-link class="button primary" to="/#company-products">{{ t("返回车型展示 →") }}</router-link>
    </main>
    <WebsiteFooter />
  </div>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { findVehicle, relatedVehicles } from '@/application/gbos/product-catalog';
import WebsiteHeader from './website/WebsiteHeader.vue';
import WebsiteFooter from './website/WebsiteFooter.vue';
import ProductImage from './website/ProductImage.vue';
import RevealBlock from './website/RevealBlock.vue';
import VehicleCard from './website/VehicleCard.vue';
const route = useRoute(),
  vehicle = computed(() => findVehicle(route.params.id));
const related = computed(() => (vehicle.value ? relatedVehicles(vehicle.value) : []));
</script>
