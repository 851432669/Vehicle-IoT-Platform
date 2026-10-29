<template>
  <div class="vehicle-website">
    <WebsiteHeader />
    <main v-if="vehicle" class="vehicle-detail">
      <nav class="vehicle-breadcrumb" aria-label="当前位置">
        <router-link to="/">首页</router-link><span>/</span
        ><router-link :to="{ path: '/vehicles', query: { category: vehicle.category } }">{{
          vehicle.category === 'bus' ? '客车' : '商用车'
        }}</router-link
        ><span>/</span><span aria-current="page">{{ vehicle.name }}</span>
      </nav>
      <section class="vehicle-detail-hero">
        <div>
          <span class="website-eyebrow">{{ vehicle.english }} · 产品系列</span>
          <h1>{{ vehicle.name }}</h1>
          <h2>{{ vehicle.headline }}</h2>
          <p>{{ vehicle.summary }}</p>
          <div class="vehicle-tags">
            <span v-for="tag in vehicle.tags" :key="tag">{{ tag }}</span>
          </div>
          <a class="button primary" href="#vehicle-overview">了解这一系列 ↓</a>
        </div>
        <ProductImage :vehicle="vehicle" eager />
      </section>
      <nav class="vehicle-detail-nav" aria-label="车型详情分区">
        <a href="#vehicle-overview">系列介绍</a><a href="#vehicle-information">产品信息</a><a href="#vehicle-related">更多车型</a>
      </nav>
      <section id="vehicle-overview" class="vehicle-detail-section">
        <RevealBlock
          ><div class="vehicle-detail-story">
            <div>
              <span class="website-eyebrow">A DIFFERENT WAY TO MOVE</span>
              <h2>{{ vehicle.headline }}</h2>
            </div>
            <div>
              <p>{{ vehicle.story }}</p>
              <p>从产品了解，到日常运营，我们希望让每一段出行都更清晰。</p>
            </div>
          </div></RevealBlock
        >
      </section>
      <section id="vehicle-information" class="vehicle-detail-section vehicle-detail-information">
        <RevealBlock
          ><div class="vehicle-section-heading">
            <span class="website-eyebrow">PRODUCT INFORMATION</span>
            <h2>先了解方向，<br />再找到适合的配置。</h2>
          </div>
          <dl>
            <div>
              <dt>产品系列</dt>
              <dd>{{ vehicle.name }}</dd>
            </div>
            <div>
              <dt>车型分类</dt>
              <dd>{{ vehicle.category === 'bus' ? '客车' : '商用车' }}</dd>
            </div>
            <div>
              <dt>动力方向</dt>
              <dd>{{ vehicle.energy }}</dd>
            </div>
            <div>
              <dt>产品资料来源</dt>
              <dd>威驰腾香港网站</dd>
            </div>
          </dl>
          <p class="vehicle-source-note">续航、座位数、载荷和充电能力需要对应到具体型号，请以正式产品资料为准。</p>
          <a class="button secondary" :href="vehicle.sourcePage" target="_blank" rel="noopener noreferrer">查看官方产品资料 ↗</a></RevealBlock
        >
      </section>
      <section id="vehicle-related" class="vehicle-detail-section">
        <div class="vehicle-section-heading">
          <span class="website-eyebrow">KEEP EXPLORING</span>
          <h2>还有更多出发的方式。</h2>
        </div>
        <div class="website-vehicle-grid website-vehicle-grid--two">
          <RevealBlock v-for="item in related" :key="item.id"><VehicleCard :vehicle="item" /></RevealBlock>
        </div>
      </section>
    </main>
    <main v-else class="website-empty vehicle-not-found">
      <h1>这个车型页面暂未收录</h1>
      <p>可以返回目录，继续探索公开产品系列。</p>
      <router-link class="button primary" to="/vehicles">返回车型目录 →</router-link>
    </main>
    <WebsiteFooter />
  </div>
</template>
<script setup lang="ts">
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
