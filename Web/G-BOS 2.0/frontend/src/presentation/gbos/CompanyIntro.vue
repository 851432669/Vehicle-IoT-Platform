<template>
  <div class="company-intro vehicle-website">
    <WebsiteHeader />
    <main>
      <VehicleSpotlight />
      <section id="company-strengths" class="company-scene company-strength-scene">
        <div class="company-container company-strength-layout">
          <RevealBlock
            ><div class="company-sticky">
              <span class="company-label">关于威驰腾</span>
              <h2>让出行的进步，<br />从每一个细节开始。</h2>
              <p>威驰腾聚焦零排放商用车，以纯电动和氢动力方向，探索绿色运输的更多可能。</p>
              <a class="company-source" :href="vehicleSource" target="_blank" rel="noopener noreferrer">了解参考企业官网 ↗</a>
            </div></RevealBlock
          >
          <div class="company-strengths">
            <RevealBlock v-for="item in strengths" :key="item.title"
              ><article>
                <span aria-hidden="true">{{ item.icon }}</span>
                <h3>{{ item.title }}</h3>
                <p>{{ item.text }}</p>
              </article></RevealBlock
            >
          </div>
        </div>
      </section>
      <section id="company-products" class="company-scene company-product-scene">
        <div class="company-container">
          <RevealBlock
            ><div class="company-section-heading">
              <span class="company-label">多种路线，同一个绿色方向</span>
              <h2>为不同场景，<br />寻找更合适的商用出行。</h2>
              <p>从城市客运到物流配送，探索不同的产品系列。</p>
            </div></RevealBlock
          >
          <div class="website-vehicle-grid">
            <RevealBlock v-for="vehicle in featured" :key="vehicle.id"><VehicleCard :vehicle="vehicle" /></RevealBlock>
          </div>
          <div class="website-view-all"><router-link class="button secondary" to="/vehicles">探索全部车型 →</router-link></div>
        </div>
      </section>
      <section id="company-workspace" class="company-scene company-service-scene">
        <div class="company-container company-service-layout">
          <RevealBlock
            ><div>
              <span class="company-label">车辆与运营，也需要一个清楚的工作空间</span>
              <h2>从企业介绍，<br />走向你的车队视野。</h2>
              <p>G-BOS 2.0 提供独立的企业账号入口，连接车辆档案、终端登记与报警处置。</p>
              <router-link class="button primary" to="/login">登录 G-BOS 工作空间 →</router-link>
              <p class="company-demo-note">当前工作空间已提供车辆台账、终端绑定与报警处置入口，实际业务数据以企业授权范围为准。</p>
            </div></RevealBlock
          ><RevealBlock
            ><article class="company-workspace-card">
              <span class="company-workspace-mark">G</span>
              <h3>G-BOS 企业车联网平台</h3>
              <div class="company-service-tags">
                <span>车辆台账</span><span>终端登记</span><span>车辆绑定</span><span>报警查询</span><span>人工处置</span><span>企业账号</span>
              </div>
              <VehicleIllustration /><small>工作空间独立登录，业务信息按租户授权。</small>
            </article></RevealBlock
          >
        </div>
      </section>
    </main>
    <WebsiteFooter />
  </div>
</template>
<script setup lang="ts">
import { vehicles } from '@/application/gbos/product-catalog';
import { vehicleSource } from '@/infrastructure/gbos/vehicle-catalog';
import VehicleIllustration from './VehicleIllustration.vue';
import WebsiteHeader from './website/WebsiteHeader.vue';
import WebsiteFooter from './website/WebsiteFooter.vue';
import VehicleSpotlight from './website/VehicleSpotlight.vue';
import VehicleCard from './website/VehicleCard.vue';
import RevealBlock from './website/RevealBlock.vue';
const featured = [vehicles[0], vehicles[2], vehicles[4]];
const strengths = [
  { icon: '◇', title: '设计', text: '关注美学、实用性与可持续出行。' },
  { icon: '◎', title: '研发', text: '探索新能源与零排放运输技术。' },
  { icon: '✓', title: '认证与品质', text: '重视车辆认证与产品质量。' },
  { icon: '↗', title: '售后支持', text: '为车辆交付后的使用提供支持。' }
];
</script>
