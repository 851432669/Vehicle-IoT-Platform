<template>
  <div ref="page" class="vehicle-website wisdom-home" :class="{ 'wm-static': reduced, 'wm-motion': motion }" :data-nav="navTone">
    <a class="wm-skip" href="#company-products">跳到客车展示</a>
    <WebsiteHeader />
    <main>
      <section id="company-about" ref="hero" class="wm-hero" aria-labelledby="hero-title">
        <div class="wm-hero-stage">
          <div class="wm-hero-scene">
            <img :src="buses[0].image" alt="威驰腾纯电动巴士驶向城市未来" width="1440" height="864" fetchpriority="high" />
          </div>
          <div class="wm-hero-shade"></div>
          <div class="wm-hero-copy">
            <span class="wm-kicker">WISDOM MOTOR · CLEAN MOBILITY</span>
            <h1 id="hero-title">
              <span>以清洁动力</span><span>连接城市未来<span class="wm-dot">。</span></span>
            </h1>
            <div class="wm-hero-support">
              <p>纯电动与氢动力，<br />让绿色出行，成为城市日常。</p>
              <div class="wm-actions">
                <a class="wm-button wm-button--light" href="#company-products">探索客车 <span>↗</span></a
                ><a class="wm-link" href="#company-strengths">了解威驰腾 <span>↗</span></a>
              </div>
            </div>
          </div>
          <div class="wm-hero-bottom">
            <a href="#brand-manifesto"><span class="wm-scroll-line"></span> 向下探索 <small>SCROLL TO DISCOVER</small></a
            ><span>纯电动巴士 <i>/</i> PURE ELECTRIC BUS</span>
          </div>
          <div class="wm-hero-bridge" aria-hidden="true">
            <span class="wm-kicker">A CLEANER WAY FORWARD</span>
            <p>城市向前。<br />让动力，更清洁。</p>
          </div>
        </div>
      </section>
      <section id="brand-manifesto" ref="manifesto" class="wm-manifesto wm-wrap" aria-labelledby="manifesto-title">
        <span class="wm-kicker">01 / OUR VISION</span>
        <h2 id="manifesto-title">
          <span v-for="line in statement" :key="line">{{ line }}</span>
        </h2>
        <div class="wm-manifesto-foot"><span>清洁动力，连接每一程。</span><span>PURE ELECTRIC & HYDROGEN POWER</span></div>
      </section>
      <section id="company-products" ref="gallery" class="wm-gallery" aria-labelledby="gallery-title">
        <div class="wm-gallery-stage">
          <div class="wm-gallery-heading wm-wrap">
            <div>
              <span class="wm-kicker">02 / THE BUS COLLECTION</span>
              <h2 id="gallery-title">城市不同，绿色同行。</h2>
            </div>
            <router-link class="wm-link" to="/vehicles?category=bus">全部客车 <span>↗</span></router-link>
          </div>
          <div ref="rail" class="wm-rail" @scroll.passive="onRailScroll">
            <article v-for="(bus, i) in buses" :key="bus.id" class="wm-bus" :class="{ 'is-current': activeBus === i }" :style="busStyle(i)">
              <div class="wm-bus-image">
                <ProductImage :vehicle="bus" /><span class="wm-image-index">0{{ i + 1 }} / 03</span>
              </div>
              <div class="wm-bus-copy">
                <div>
                  <span class="wm-kicker">{{ bus.english }}</span>
                  <h3>{{ bus.name }}</h3>
                </div>
                <div>
                  <span class="wm-energy">{{ bus.energy }}</span>
                  <p>{{ bus.summary }}</p>
                </div>
                <router-link
                  :to="'/vehicles/' + bus.id"
                  class="wm-round-link"
                  :aria-label="'探索' + bus.name"
                  :tabindex="desktop && !reduced && activeBus !== i ? -1 : 0"
                  >↗</router-link
                >
              </div>
            </article>
          </div>
          <div class="wm-gallery-footer wm-wrap">
            <div class="wm-model-tabs" aria-label="选择展示客车">
              <button v-for="(bus, i) in buses" :key="bus.id" :aria-pressed="activeBus === i" @click="selectBus(i)">
                <span>0{{ i + 1 }}</span> {{ bus.name }}
              </button>
            </div>
            <span class="wm-gallery-hint">{{ desktop && !reduced ? '向下滚动，探索下一款' : '滑动或点击，探索客车' }} →</span>
          </div>
          <div
            class="wm-progress"
            role="progressbar"
            aria-label="客车展示进度"
            :aria-valuenow="Math.round(galleryProgress * 100)"
            :aria-valuemin="0"
            :aria-valuemax="100"
          >
            <span :style="{ transform: `scaleX(${(galleryProgress * 2 + 1) / 3})` }"></span>
          </div>
        </div>
      </section>
      <section id="company-strengths" class="wm-about wm-wrap">
        <RevealBlock
          ><div class="wm-section-top"><span class="wm-kicker">03 / ABOUT WISDOM MOTOR</span><span>设计 · 研发 · 品质 · 支持</span></div>
          <div class="wm-about-intro">
            <h2>每一程进步，<br />始于每一个细节。</h2>
            <div>
              <p>威驰腾聚焦零排放商用车，以纯电动和氢动力方向，探索绿色运输的更多可能。</p>
              <a class="wm-link" :href="vehicleSource" target="_blank" rel="noopener noreferrer">了解威驰腾 <span>↗</span></a>
            </div>
          </div></RevealBlock
        >
        <div class="wm-strengths">
          <RevealBlock v-for="(item, i) in strengths" :key="item.title"
            ><article>
              <span>0{{ i + 1 }} / {{ item.english }}</span>
              <h3>{{ item.title }}</h3>
              <p>{{ item.text }}</p>
            </article></RevealBlock
          >
        </div>
      </section>
      <section class="wm-commercial wm-wrap" aria-labelledby="commercial-title">
        <RevealBlock
          ><div class="wm-section-top">
            <span class="wm-kicker">04 / BEYOND THE CITY RIDE</span
            ><router-link class="wm-link" to="/vehicles?category=commercial">商用车系列 ↗</router-link>
          </div>
          <h2 id="commercial-title">绿色运输，更多可能。</h2></RevealBlock
        >
        <RevealBlock v-for="(vehicle, i) in commercial" :key="vehicle.id"
          ><article class="wm-story" :class="{ 'wm-story--reverse': i % 2 }">
            <router-link class="wm-story-image" :to="'/vehicles/' + vehicle.id" :aria-label="'查看' + vehicle.name"
              ><ProductImage :vehicle="vehicle"
            /></router-link>
            <div class="wm-story-copy">
              <span class="wm-kicker">{{ vehicle.english }}</span>
              <h3>{{ vehicle.name }}</h3>
              <p>{{ vehicle.summary }}</p>
              <router-link class="wm-link" :to="'/vehicles/' + vehicle.id">探索这一系列 <span>↗</span></router-link>
            </div>
          </article></RevealBlock
        >
      </section>
      <section id="company-workspace" ref="workspace" class="wm-workspace">
        <div class="wm-wrap">
          <RevealBlock
            ><div class="wm-section-top">
              <span class="wm-kicker">05 / CONNECTED FLEET</span><span class="wm-status"><i></i> G-BOS · 模拟演示</span>
            </div>
            <div class="wm-workspace-heading">
              <h2>从车辆，<br />走向车队管理。</h2>
              <div>
                <p>连接地图、行程、运营与报表。<br />让每一次出发，都有清楚的车队视野。</p>
                <router-link class="wm-button wm-button--light" to="/login">登录 G-BOS 工作空间 <span>↗</span></router-link>
              </div>
            </div></RevealBlock
          >
          <RevealBlock><GbosPreview /></RevealBlock>
          <p class="wm-demo-note">当前车辆、定位与运营流程为模拟演示；AI 分析与报告转发仍在规划。工作空间独立登录，业务信息按租户授权。</p>
        </div>
      </section>
      <section class="wm-closing wm-wrap">
        <span class="wm-kicker">MOVE TOWARDS A CLEANER FUTURE</span>
        <h2>下一程，一起向前。</h2>
        <router-link class="wm-link" to="/#company-products">探索威驰腾产品系列 <span>↗</span></router-link>
      </section>
    </main>
    <WebsiteFooter />
  </div>
</template>
<script setup lang="ts">
import { vehicles } from '@/application/gbos/product-catalog';
import { vehicleSource } from '@/infrastructure/gbos/vehicle-catalog';
import WebsiteHeader from './website/WebsiteHeader.vue';
import WebsiteFooter from './website/WebsiteFooter.vue';
import ProductImage from './website/ProductImage.vue';
import RevealBlock from './website/RevealBlock.vue';
import GbosPreview from './website/GbosPreview.vue';
import { useHomeMotion } from './website/useHomeMotion';
import './website/wisdom-home.css';
const buses = ['electric-bus', 'hydrogen-bus', 'hydrogen-minibus'].map((id) => vehicles.find((v) => v.id === id)!);
const commercial = vehicles.filter((v) => v.category === 'commercial');
const statement = ['让清洁动力，', '成为城市日常。', '让每一次出发，', '驶向更可持续的未来。'];
const strengths = [
  { english: 'DESIGN', title: '设计', text: '关注美学、实用性与可持续出行。' },
  { english: 'ENGINEERING', title: '研发', text: '探索新能源与零排放运输技术。' },
  { english: 'QUALITY', title: '品质', text: '重视车辆认证与产品质量。' },
  { english: 'SUPPORT', title: '售后支持', text: '为车辆交付后的使用提供支持。' }
];
const {
  page,
  hero,
  manifesto,
  gallery,
  rail,
  workspace,
  reduced,
  desktop,
  motion,
  navTone,
  activeBus,
  galleryProgress,
  busStyle,
  selectBus,
  onRailScroll
} = useHomeMotion(buses.length);
</script>
