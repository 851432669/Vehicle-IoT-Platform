<template>
  <div class="saas-intro">
    <header class="intro-nav">
      <router-link class="corporate-brand" to="/"
        ><span>V</span>
        <div>Vehicle IoT<small>企业 SaaS 运行平台</small></div></router-link
      >
      <nav aria-label="SaaS介绍导航">
        <a href="#saas-about" @click.prevent="scrollTo('saas-about')">平台介绍</a
        ><a href="#saas-value" @click.prevent="scrollTo('saas-value')">协作方式</a
        ><a href="#saas-space" @click.prevent="scrollTo('saas-space')">工作空间</a>
      </nav>
      <router-link class="corporate-button primary" to="/login">总台登录 ↗</router-link>
    </header>
    <main>
      <section id="saas-about" class="intro-section intro-network">
        <div class="intro-container intro-hero">
          <div class="intro-copy">
            <span class="intro-label">连接站点，也尊重各自的边界</span>
            <h1>一个总台。<br />看清每个站点的<br /><em>运行脉搏。</em></h1>
            <p>让企业业务各自专注，让运行信息清楚可见。<br />用一个汇总视野，连接独立的业务工作空间。</p>
            <div class="intro-actions">
              <router-link class="corporate-button primary" to="/login">进入指标总台 →</router-link
              ><a class="corporate-button secondary" href="#saas-value" @click.prevent="scrollTo('saas-value')">了解平台 ↓</a>
            </div>
            <div class="intro-keywords"><span>独立站点</span><span>汇总指标</span><span>清晰边界</span></div>
          </div>
          <div class="intro-diagram"><NetworkIllustration /><span>站点协作示意 · 业务内容保留在各站</span></div>
        </div>
        <a class="intro-scroll" href="#saas-value" @click.prevent="scrollTo('saas-value')">向下滚动，发现平台的协作方式 ↓</a>
      </section>
      <section id="saas-value" class="intro-section intro-pulse">
        <div class="intro-container intro-story">
          <div class="intro-sticky">
            <span class="intro-label">让业务和运维，各自专注</span>
            <h2>共用运行视野，<br />保有独立空间。</h2>
            <p>总台观察站点的访问与服务质量。车辆、客户和分析内容，由各业务站在自己的授权范围内管理。</p>
          </div>
          <div class="intro-features">
            <article v-for="item in features" :key="item.title">
              <span class="intro-feature-icon" aria-hidden="true">{{ item.icon }}</span>
              <h3>{{ item.title }}</h3>
              <p>{{ item.text }}</p>
            </article>
          </div>
        </div>
      </section>
      <section id="saas-space" class="intro-section intro-workspace">
        <div class="intro-container">
          <div class="intro-final">
            <span class="intro-label">从清楚的入口，走向独立的业务</span>
            <h2>你的业务，自主运行。<br />你的站点，清楚可见。</h2>
            <p>进入总台查看汇总运行指标，或独立访问 G-BOS 车联网工作空间。</p>
          </div>
          <div class="intro-entry-grid">
            <article>
              <span class="intro-entry-mark">V</span>
              <h3>指标总台</h3>
              <p>请求量、响应数据、请求耗时和响应状态。<br />用清晰的汇总指标，观察站点运行。</p>
              <router-link class="corporate-button primary" to="/login">登录指标总台 →</router-link>
            </article>
            <article>
              <span class="intro-entry-mark alternate">G</span>
              <h3>G-BOS 业务站</h3>
              <p>独立的企业车联网平台。<br />业务账号与权限由业务站管理。</p>
              <a class="corporate-button secondary" :href="businessWebsite" target="_blank" rel="noopener noreferrer">打开业务网站 ↗</a>
            </article>
          </div>
        </div>
        <footer class="intro-footer">Vehicle IoT · 企业 SaaS 运行平台<span>业务自主 · 指标汇总</span></footer>
      </section>
    </main>
  </div>
</template>
<script setup lang="ts">
import NetworkIllustration from './NetworkIllustration.vue';
import { gbosWebsiteUrl } from '@/shared/config/site-links';
const businessWebsite = gbosWebsiteUrl();
const features = [
  { icon: '↗', title: '站点自主', text: '业务站独立登录和运行，按自身需求组织业务内容。' },
  { icon: '◎', title: '汇总运行视野', text: '总台汇总访问、输出流量、耗时及响应状态，关注运行质量。' },
  { icon: '◇', title: '业务边界清晰', text: '总台不读取车辆、轨迹、遥测或报告内容，业务资料留在业务站。' }
];
function scrollTo(id: string) {
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}
</script>
