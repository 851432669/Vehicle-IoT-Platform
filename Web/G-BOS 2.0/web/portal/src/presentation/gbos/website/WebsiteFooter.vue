<template>
  <footer class="website-footer">
    <div>
      <router-link to="/" class="website-footer__brand">{{ t("威驰腾 ") }}<span>WISDOM MOTOR</span></router-link>
      <p>{{ t("让绿色技术，驶入每一段日常。") }}</p>
    </div>
    <nav :aria-label="t('页脚导航')">
      <router-link to="/#company-products">{{ t("探索车型") }}</router-link><router-link to="/#company-strengths">{{ t("关于企业") }}</router-link
      ><router-link to="/login">{{ t("G-BOS 登录") }}</router-link
      ><a href="https://www.wisdommotor.com.hk/zh-HK/" target="_blank" rel="noopener noreferrer">{{ t("企业与图片来源 ↗") }}</a>
    </nav>
    <small>{{ t("产品图片与分类参考威驰腾官网，具体型号与配置以正式资料为准。当前G-BOS业务为独立模拟平台。") }}</small>
  </footer>
</template>

<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';
</script>
