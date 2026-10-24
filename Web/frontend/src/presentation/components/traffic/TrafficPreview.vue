<template>
  <router-link to="/traffic" class="traffic-preview" aria-label="打开流量监控动态大屏（模拟数据）">
    <div class="traffic-preview-copy">
      <span>TRAFFIC OBSERVATORY / 01</span>
      <h2>站点流量 · 动态座舱</h2>
      <p>飞轮与光纤呈现运行脉搏。<br />切换地球星环，查看区域流量。</p>
      <strong>进入流量监控 <i>↗</i></strong
      ><small>模拟数据 · 效果预览</small>
    </div>
    <img :src="previewImage" alt="流量监控飞轮与光纤效果截图，画面数据为模拟" loading="lazy" />
  </router-link>
</template>
<script setup lang="ts">
import previewImage from '@/shared/assets/images/traffic-preview.png';
</script>
<style scoped>
.traffic-preview {
  display: grid;
  grid-template-columns: minmax(230px, 0.8fr) minmax(0, 1.5fr);
  align-items: center;
  background: radial-gradient(ellipse at 70% 50%, #0c291c, #030b07 65%);
  color: #e8f4ff;
  border: 1px solid #294b62;
  border-radius: 12px;
  overflow: hidden;
  text-decoration: none;
  margin-bottom: 24px;
  transition: border-color 0.2s;
}
.traffic-preview:hover {
  border-color: #5292b0;
}
.traffic-preview:focus-visible {
  outline: 3px solid #5083d7;
  outline-offset: 4px;
}
.traffic-preview-copy {
  padding: 28px 32px;
}
.traffic-preview-copy > span {
  font:
    9px 'Consolas',
    monospace;
  letter-spacing: 1.6px;
  color: #86bfd6;
}
.traffic-preview h2 {
  font-size: 24px;
  color: #e8f4ff;
  font-weight: 500;
  margin: 14px 0;
}
.traffic-preview p {
  font-size: 12px;
  line-height: 1.9;
  color: #a0b8cb;
  margin: 0 0 22px;
}
.traffic-preview strong {
  font-size: 12px;
  font-weight: 400;
  display: inline-flex;
  align-items: center;
  gap: 45px;
  color: #b9e7ee;
}
.traffic-preview i {
  font-style: normal;
}
.traffic-preview small {
  display: block;
  color: #cfb88b;
  font-size: 10px;
  margin-top: 14px;
}
.traffic-preview img {
  width: 100%;
  height: 280px;
  object-fit: cover;
  object-position: center;
}
@media (max-width: 700px) {
  .traffic-preview {
    grid-template-columns: 1fr;
  }
  .traffic-preview-copy {
    padding: 24px;
  }
  .traffic-preview img {
    height: 220px;
  }
  .traffic-preview h2 {
    font-size: 22px;
  }
}
</style>
