<template>
  <div ref="page" class="wmx-page">
    <router-link class="wmx-skip" to="/#company-products">跳到车型展廊</router-link>
    <WisdomMotionHeader />
    <main>
      <section id="company-about" ref="hero" class="wmx-hero" aria-labelledby="wmx-hero-title">
        <div ref="heroPin" class="wmx-hero-pin">
          <div class="wmx-hero-scene">
            <div class="wmx-hero-media">
              <img :src="heroImage" alt="威驰腾 24+1 纯电动中型巴士行驶在城市街道" width="2000" height="1200" fetchpriority="high" />
              <svg class="wmx-chassis-lines" viewBox="0 0 2000 1200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs>
                  <linearGradient id="wmx-chassis-glow">
                    <stop stop-color="#c9f45b" stop-opacity="0" />
                    <stop offset=".2" stop-color="#d8ff83" />
                    <stop offset=".8" stop-color="#c9f45b" />
                    <stop offset="1" stop-color="#c9f45b" stop-opacity="0" />
                  </linearGradient>
                  <mask id="wmx-chassis-mask">
                    <rect width="2000" height="1200" fill="white" />
                    <ellipse cx="1430" cy="892" rx="69" ry="82" fill="black" />
                  </mask>
                </defs>
                <g class="wmx-chassis-base" stroke="#c9f45b" fill="none" stroke-width="1" opacity=".2" mask="url(#wmx-chassis-mask)">
                  <path d="M 985 954 L 1605 918" />
                  <path d="M 1000 963 L 1580 929" />
                  <path d="M 1015 972 L 1555 940" />
                </g>
                <g class="wmx-chassis-flow" stroke="url(#wmx-chassis-glow)" fill="none" stroke-width="2" mask="url(#wmx-chassis-mask)">
                  <path d="M 985 954 L 1605 918" />
                  <path d="M 1000 963 L 1580 929" opacity=".7" />
                  <path d="M 1015 972 L 1555 940" opacity=".45" />
                </g>
              </svg>
            </div>
          </div>
          <div class="wmx-hero-shade" aria-hidden="true"></div>
          <div class="wmx-hero-copy">
            <span class="wmx-hero-kicker">WISDOM MOTOR / MOVE WITH THE EARTH</span>
            <h1 id="wmx-hero-title">
              <span class="wmx-title-line"><span>一路向绿，</span></span>
              <span class="wmx-title-line"><span>与城共生。</span></span>
            </h1>
            <div class="wmx-hero-support">
              <p>把洁净留给街道，把安静还给生活。<br />以清洁动力，连接人与城市。</p>
            </div>
          </div>
          <div class="wmx-hero-foot">
            <span class="wmx-model-tag">24+1 <i></i> PURE ELECTRIC</span>
            <router-link to="/#company-products" class="wmx-scroll-cue"><span></span> 滚动，看见改变 <small>SCROLL TO DISCOVER</small></router-link>
          </div>
        </div>
      </section>

      <section
        id="company-products"
        ref="gallery"
        class="wmx-gallery"
        @keydown.left.prevent="selectVehicle(Math.max(0, activeVehicle - 1))"
        @keydown.right.prevent="selectVehicle(Math.min(models.length - 1, activeVehicle + 1))"
        aria-labelledby="wmx-gallery-title"
      >
        <div ref="galleryStage" class="wmx-gallery-stage">
          <div class="wmx-gallery-head wmx-shell">
            <div>
              <span class="wmx-section-kicker">01 / VEHICLES IN MOTION</span>
              <h2 id="wmx-gallery-title">不同道路，<br class="wmx-mobile-only" />同一种向前。</h2>
            </div>
            <div class="wmx-gallery-count">
              <strong>{{ String(activeVehicle + 1).padStart(2, '0') }}</strong
              ><span>/ {{ String(models.length).padStart(2, '0') }}</span>
            </div>
          </div>
          <div ref="galleryViewport" class="wmx-gallery-viewport">
            <div ref="galleryTrack" class="wmx-gallery-track">
              <article
                v-for="(model, index) in models"
                :key="model.id"
                :id="'vehicle-' + model.id"
                class="wmx-vehicle"
                :class="{ 'is-active': activeVehicle === index, 'wmx-vehicle--cutout': index >= 4, 'wmx-vehicle--van': model.id === 'electric-van' }"
              >
                <span class="wmx-vehicle-ghost" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
                <div class="wmx-vehicle-stage">
                  <span class="wmx-vehicle-line" aria-hidden="true"></span>
                  <img
                    :src="model.image"
                    :alt="model.name + '，官方车型参考图'"
                    :width="model.width"
                    :height="model.height"
                    :loading="index === 0 ? 'eager' : 'lazy'"
                  />
                </div>
                <div class="wmx-vehicle-info">
                  <div>
                    <span>{{ model.english }}</span>
                    <h3>{{ model.name }}</h3>
                  </div>
                  <div class="wmx-vehicle-description">
                    <span>{{ model.energy }}</span>
                    <p>{{ model.summary }}</p>
                  </div>
                  <a
                    class="wmx-round-link"
                    :href="model.source"
                    target="_blank"
                    rel="noopener noreferrer"
                    :aria-label="'查看' + model.name + '官方资料'"
                    :tabindex="desktopGallery && activeVehicle !== index ? -1 : 0"
                    >↗</a
                  >
                </div>
              </article>
            </div>
          </div>
          <div class="wmx-gallery-controls wmx-shell">
            <div class="wmx-gallery-arrows" aria-label="逐款浏览车型">
              <button type="button" aria-label="上一款车型" :disabled="activeVehicle === 0" @click="selectVehicle(activeVehicle - 1)">←</button>
              <button type="button" aria-label="下一款车型" :disabled="activeVehicle === models.length - 1" @click="selectVehicle(activeVehicle + 1)">
                →
              </button>
            </div>
            <div class="wmx-model-tabs" aria-label="选择车型">
              <button
                v-for="(model, index) in models"
                :key="model.id"
                type="button"
                :aria-pressed="activeVehicle === index"
                @click="selectVehicle(index)"
              >
                <span>{{ String(index + 1).padStart(2, '0') }}</span
                >{{ model.shortName }}
              </button>
            </div>
            <span class="wmx-gallery-hint">{{ desktopGallery ? '继续滚动，切换车型' : '左右滑动，探索车型' }} <b aria-hidden="true">→</b></span>
          </div>
          <div
            class="wmx-gallery-progress"
            role="progressbar"
            aria-label="车型展廊进度"
            :aria-valuenow="Math.round(galleryProgress * 100)"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span :style="{ transform: `scaleX(${galleryProgress})` }"></span>
          </div>
        </div>
      </section>

      <section id="company-strengths" class="wmx-scene wmx-service" aria-labelledby="wmx-scene-title">
        <div class="wmx-scene-clip">
          <div class="wmx-scene-media">
            <img :src="serviceImage" alt="威驰腾售后技术人员正在细致检查车辆" width="2000" height="1200" loading="lazy" />
          </div>
          <div class="wmx-scene-caption">
            <span>WISDOM CARE / PROFESSIONAL SERVICE</span>
            <p>24+1 VEHICLE WARRANTY</p>
          </div>
        </div>
        <div class="wmx-scene-copy wmx-shell wmx-reveal">
          <span class="wmx-section-kicker">02 / CARE BEYOND THE ROAD</span>
          <h2 id="wmx-scene-title">车行的每一程，<br />都有人守护。</h2>
          <div>
            <p>专业，不止写在参数里。它藏在每一次细致检查、每一次及时回应，也藏在车辆重新出发时，那份看得见的安心。</p>
            <a
              class="wmx-text-link"
              href="https://www.wailik.com.hk/en/authorized-products/wisdom-motor-24-plus-1-pure-electric-power-medium-sized-bus/"
              target="_blank"
              rel="noopener noreferrer"
              >了解车辆保修服务 <span>↗</span></a
            >
          </div>
        </div>
        <div class="wmx-scene-facts wmx-shell wmx-reveal">
          <span><small>细致检查</small>专业维护</span><span><small>及时回应</small>服务支持</span><span><small>长久陪伴</small>全程守护</span>
        </div>
      </section>

      <section id="company-workspace" class="wmx-gbos">
        <div class="wmx-gbos-orbit" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="wmx-shell">
          <div class="wmx-section-label wmx-reveal"><span>03 / CONNECTED INTELLIGENCE</span><span>G-BOS 企业车联网</span></div>
          <div class="wmx-gbos-grid">
            <h2 class="wmx-reveal">看见每辆车，<br /><span>也看见全局。</span></h2>
            <div class="wmx-gbos-copy wmx-reveal">
              <p>让数据回到真实运营，让每一次调度更有分寸。<br />进入独立 G-BOS 工作空间，连接车辆、车队与日常决策。</p>
              <router-link class="wmx-button" to="/login">登录 G-BOS <span>↗</span></router-link>
            </div>
          </div>
          <a
            class="wmx-source-credit"
            href="https://www.wailik.com.hk/en/authorized-products/wisdom-motor-24-plus-1-pure-electric-power-medium-sized-bus/"
            target="_blank"
            rel="noopener noreferrer"
            >车型与图片来源 ↗</a
          >
          <div class="wmx-gbos-word" aria-hidden="true">G-BOS</div>
        </div>
      </section>
    </main>
  </div>
</template>
<script setup lang="ts">
import WisdomMotionHeader from './WisdomMotionHeader.vue';
import { useWisdomMotion } from './useWisdomMotion';
import { publicVehicles } from '@/infrastructure/gbos/vehicle-catalog';
import heroImage from '@/shared/gbos/vehicles/wisdom-24-electric-overview.jpg';
import serviceImage from '@/shared/gbos/vehicles/wisdom-service-warranty.jpg';
import electric19 from '@/shared/gbos/vehicles/wisdom-19-electric.webp';
import range19 from '@/shared/gbos/vehicles/wisdom-19-range.webp';
import electric24 from '@/shared/gbos/vehicles/wisdom-24-electric.webp';
import tractor from '@/shared/gbos/vehicles/wisdom-l4-tractor.webp';
import cutout0 from '@/shared/gbos/vehicles/electric-bus-cutout.webp';
import cutout1 from '@/shared/gbos/vehicles/hydrogen-minibus-cutout.webp';
import cutout2 from '@/shared/gbos/vehicles/hydrogen-truck-cutout.webp';
import cutout3 from '@/shared/gbos/vehicles/hydrogen-bus-cutout.webp';
import cutout4 from '@/shared/gbos/vehicles/electric-van-cutout.webp';
import './wisdom-motion.css';
import './wisdom-enhancements.css';
const cutouts: Record<string, string> = {
  'electric-bus': cutout0,
  'hydrogen-minibus': cutout1,
  'hydrogen-truck': cutout2,
  'hydrogen-bus': cutout3,
  'electric-van': cutout4
};

const signatureModels = [
  {
    id: '19-electric',
    name: '19+1 纯电动小巴',
    shortName: '19+1 纯电',
    english: 'PURE ELECTRIC MINIBUS',
    energy: '纯电动',
    summary: '紧凑车身与城市视野，为日常公共出行提供清洁选择。',
    image: electric19,
    source: 'https://www.wailik.com.hk/en/authorized-products/wisdom-motor-19-plus-1-pure-electric-power-minibus/'
  },
  {
    id: '19-range',
    name: '19+1 增程电动小巴',
    shortName: '19+1 增程',
    english: 'EXTENDED RANGE ELECTRIC MINIBUS',
    energy: '增程电动',
    summary: '在电动驾驶体验之上，探索更灵活的运营半径。',
    image: range19,
    source: 'https://www.wailik.com.hk/en/authorized-products/wisdom-motor-19-plus-1-extended-range-electric-minibus/'
  },
  {
    id: '24-electric',
    name: '24+1 纯电动中型巴士',
    shortName: '24+1 纯电',
    english: 'PURE ELECTRIC MEDIUM-SIZED BUS',
    energy: '纯电动',
    summary: '完整车身比例与纯电动力，为更宽阔的城市旅程而生。',
    image: electric24,
    source: 'https://www.wailik.com.hk/en/authorized-products/wisdom-motor-24-plus-1-pure-electric-power-medium-sized-bus/'
  },
  {
    id: 'l4-tractor',
    name: 'L4 自动驾驶牵引车',
    shortName: 'L4 牵引车',
    english: 'L4 AUTONOMOUS TRACTOR',
    energy: '自动驾驶 · 电动',
    summary: '面向物流运输场景，让智能驾驶进入更广阔的工业路径。',
    image: tractor,
    source: 'https://www.wailik.com.hk/en/authorized-products/wisdom-motor-l4-autonomous-tractor/'
  }
];
const models = [
  ...signatureModels.map((model) => ({ ...model, width: 550, height: 420 })),
  ...publicVehicles
    .filter((vehicle) => vehicle.id !== 'special-vehicle')
    .map((vehicle) => ({
      id: vehicle.id,
      name: vehicle.name,
      shortName: vehicle.name,
      english: vehicle.english,
      energy: vehicle.energy,
      summary: vehicle.summary,
      image: cutouts[vehicle.id] || vehicle.image,
      source: vehicle.sourcePage,
      width: 1440,
      height: 864
    }))
];
const { page, hero, heroPin, gallery, galleryStage, galleryViewport, galleryTrack, activeVehicle, galleryProgress, desktopGallery, selectVehicle } =
  useWisdomMotion(models.length);
</script>
