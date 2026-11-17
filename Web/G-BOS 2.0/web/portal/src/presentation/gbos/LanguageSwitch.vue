<template>
  <div class="gbos-language-switch" :class="{ 'gbos-language-switch--inline': inline }" role="group" :aria-label="locale === 'en' ? 'Language' : '语言'">
    <button type="button" lang="zh-CN" aria-label="切换为中文" :aria-pressed="locale === 'zh-CN'" @click="setLocale('zh-CN')">中文</button>
    <span aria-hidden="true">/</span>
    <button type="button" lang="en" aria-label="Switch to English" :aria-pressed="locale === 'en'" @click="setLocale('en')">EN</button>
  </div>
</template>
<script setup lang="ts">
withDefaults(defineProps<{ inline?: boolean }>(), { inline: false });
import { locale, setLocale } from '@/shared/gbos/i18n';
</script>
