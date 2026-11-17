<template>
  <header ref="header" class="website-nav" @pointerleave="scheduleClose" @keydown.esc.stop="closeAndFocus">
    <div class="website-nav__row">
      <router-link class="company-brand" to="/" @click="close"
        ><span>W</span>
        <div>{{ t("威驰腾") }}<small>WISDOM MOTOR</small></div></router-link
      ><button
        class="website-icon-button website-mobile-toggle"
        :aria-expanded="mobile"
        aria-controls="website-primary-nav"
        :aria-label="t('打开导航菜单')"
        @click="
          mobile = !mobile;
          open = null;
        "
      >
        {{ t(mobile ? '×' : '☰') }}
      </button>
      <nav id="website-primary-nav" class="website-primary-nav" :class="{ 'website-primary-nav--open': mobile }" :aria-label="t('官网导航')">
        <button
          v-for="category in vehicleCategories"
          :key="category.id"
          :ref="(el) => setTrigger(category.id, el)"
          :aria-expanded="open === category.id"
          aria-controls="vehicle-mega-menu"
          @pointerenter="hover(category.id, $event)"
          @focus="cancelClose"
          @click="open = open === category.id ? null : category.id"
        >
          {{ t(category.name) }} <span aria-hidden="true">⌄</span></button
        ><router-link to="/#company-strengths" @click="close">{{ t("关于威驰腾") }}</router-link
        ><router-link to="/#company-workspace" @click="close">{{ t("车联网服务") }}</router-link>
      </nav>
      <div class="website-nav__actions">
        <button
          class="website-icon-button website-search-trigger"
          :aria-label="t('搜索车型')"
          @click="
            close();
            searching = true;
          "
        >
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.5 15.5 5 5" />
          </svg></button
        ><router-link class="button primary" to="/login" @click="close">{{ t("G-BOS 登录 ↗") }}</router-link>
        <LanguageSwitch inline />
      </div>
    </div>
    <div v-if="open" id="vehicle-mega-menu" class="vehicle-mega" @pointerenter="cancelClose">
      <div class="vehicle-mega__intro">
        <small>EXPLORE WISDOM MOTOR</small>
        <h2>{{ t(selectedCategory?.name) }}</h2>
        <p>{{ t(selectedCategory?.description) }}</p>
        <router-link class="vehicle-text-link" to="/#company-products" @click="close"
          >{{ t(listed.length ? '查看全部' + selectedCategory?.name : '查看栏目') }} →</router-link
        >
      </div>
      <div v-if="listed.length" class="vehicle-mega__products">
        <router-link v-for="vehicle in listed" :key="vehicle.id" :to="'/vehicles/' + vehicle.id" @click="close"
          ><ProductImage :vehicle="vehicle" thumbnail /><strong>{{ t(vehicle.name) }}</strong
          ><small>{{ t(vehicle.summary) }}</small></router-link
        >
      </div>
      <div v-else class="vehicle-mega__empty">
        <span aria-hidden="true">◇</span>
        <h3>{{ t("更多出行可能，敬请期待。") }}</h3>
        <p>{{ t("先探索我们的客车与商用车系列。") }}</p>
        <router-link class="button secondary" to="/#company-products" @click="close">{{ t("浏览已收录车型 →") }}</router-link>
      </div>
      <button class="website-icon-button vehicle-mega__close" :aria-label="t('关闭产品菜单')" @click="closeAndFocus">×</button>
    </div>
  </header>
  <ProductSearch v-if="searching" @close="searching = false" />
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import type { VehicleCategory } from '@/shared/gbos/vehicle-types';
import { vehicleCategories, searchVehicles } from '@/application/gbos/product-catalog';
import ProductImage from './ProductImage.vue';
import LanguageSwitch from '../LanguageSwitch.vue';
import ProductSearch from './ProductSearch.vue';
const route = useRoute(),
  header = ref<HTMLElement>(),
  open = ref<VehicleCategory | null>(null),
  mobile = ref(false),
  searching = ref(false);
const triggers: Partial<Record<VehicleCategory, HTMLButtonElement>> = {};
let timer: ReturnType<typeof setTimeout> | undefined;
const listed = computed(() => (open.value ? searchVehicles('', open.value) : []));
const selectedCategory = computed(() => vehicleCategories.find((c) => c.id === open.value));
function setTrigger(id: VehicleCategory, el: unknown) {
  if (el instanceof HTMLButtonElement) triggers[id] = el;
}
function cancelClose() {
  if (timer) clearTimeout(timer);
}
function close() {
  cancelClose();
  open.value = null;
  mobile.value = false;
}
function scheduleClose(event: PointerEvent) {
  if (event.pointerType === 'mouse')
    timer = setTimeout(() => {
      open.value = null;
    }, 180);
}
function hover(id: VehicleCategory, event: PointerEvent) {
  if (event.pointerType === 'mouse' && matchMedia('(min-width: 1001px)').matches) {
    cancelClose();
    open.value = id;
  }
}
function closeAndFocus() {
  const id = open.value;
  close();
  if (id) triggers[id]?.focus();
}
function outside(event: PointerEvent) {
  if (header.value && !header.value.contains(event.target as Node)) close();
}
function focusChanged(event: FocusEvent) {
  if (header.value && !header.value.contains(event.target as Node)) {
    cancelClose();
    open.value = null;
  }
}
function escapeMenu(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    closeAndFocus();
  }
}
watch(() => route.fullPath, close);
onMounted(() => {
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', focusChanged);
  document.addEventListener('keydown', escapeMenu);
});
onBeforeUnmount(() => {
  cancelClose();
  document.removeEventListener('pointerdown', outside);
  document.removeEventListener('focusin', focusChanged);
  document.removeEventListener('keydown', escapeMenu);
});
</script>
