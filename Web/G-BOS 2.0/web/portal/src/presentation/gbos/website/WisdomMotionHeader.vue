<template>
  <header ref="header" class="wmx-nav" @pointerleave="scheduleClose" @keydown.esc.stop="closeAndFocus">
    <router-link class="wmx-brand" to="/" :aria-label="t('威驰腾首页')" @click="close">
      <BrandGlass />
    </router-link>
    <button
      class="wmx-menu-toggle"
      type="button"
      :aria-expanded="mobile"
      aria-controls="wmx-navigation"
      :aria-label="t(mobile ? '关闭导航' : '打开导航')"
      @click="
        mobile = !mobile;
        open = null;
      "
    >
      <span></span><span></span>
    </button>
    <nav id="wmx-navigation" class="wmx-navigation" :class="{ 'is-open': mobile }" :aria-label="t('主导航')">
      <button
        v-for="category in vehicleCategories"
        :key="category.id"
        :ref="(element) => setTrigger(category.id, element)"
        class="wmx-product-trigger"
        type="button"
        :aria-expanded="open === category.id"
        aria-controls="wmx-product-menu"
        @pointerenter="hover(category.id, $event)"
        @focus="cancelClose"
        @click="open = open === category.id ? null : category.id"
      >
        {{ t(category.name) }} <span aria-hidden="true">⌄</span>
      </button>
      <router-link to="/#company-products" @click="close">{{ t("车型展示") }}</router-link>
      <router-link to="/#company-strengths" @click="close">{{ t("专业服务") }}</router-link>
      
      <router-link class="wmx-login" to="/login" @pointerenter="preloadLogin" @focus="preloadLogin" @click="close">{{ t("G-BOS 登录 ") }}<span aria-hidden="true">↗</span></router-link>
      <div v-if="open" id="wmx-product-menu" class="wmx-mega" @pointerenter="cancelClose">
        <div class="wmx-mega-intro">
          <small>EXPLORE WISDOM MOTOR</small>
          <h2>{{ t(selectedCategory?.name) }}</h2>
          <p>{{ t(selectedCategory?.description) }}</p>
          <router-link :to="listed[0] ? '/#vehicle-' + galleryModelId(listed[0].id) : '/#company-products'" @click="close">
            {{ t(listed.length ? '查看全部' + selectedCategory?.name : '查看栏目') }} <span aria-hidden="true">→</span>
          </router-link>
        </div>
        <div v-if="listed.length" class="wmx-mega-products">
          <router-link v-for="vehicle in listed" :key="vehicle.id" :to="'/#vehicle-' + galleryModelId(vehicle.id)" @click="close">
            <ProductImage :vehicle="vehicle" thumbnail />
            <span class="wmx-mega-energy">{{ t(vehicle.energy) }}</span>
            <strong>{{ t(vehicle.name) }}</strong>
            <small>{{ t(vehicle.summary) }}</small>
            <span class="wmx-mega-arrow" aria-hidden="true">↗</span>
          </router-link>
        </div>
        <div v-else class="wmx-mega-empty">
          <span aria-hidden="true">W</span>
          <h3>{{ t("为下一种出行，留一点想象。") }}</h3>
          <p>{{ t("先探索已经到来的客车与商用车系列。") }}</p>
          <router-link to="/#company-products" @click="close">{{ t("浏览已收录车型 →") }}</router-link>
        </div>
        <button class="wmx-mega-close" type="button" :aria-label="t('关闭产品菜单')" @click="closeAndFocus">×</button>
      </div>
    </nav>
    <LanguageSwitch inline />
  </header>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { VehicleCategory } from '@/shared/gbos/vehicle-types';
import { galleryModelId, searchVehicles, vehicleCategories } from '@/application/gbos/product-catalog';
import ProductImage from './ProductImage.vue';
import BrandGlass from './BrandGlass.vue';
import LanguageSwitch from '../LanguageSwitch.vue';

const route = useRoute();
const header = ref<HTMLElement>();
const open = ref<VehicleCategory | null>(null);
const mobile = ref(false);
const triggers: Partial<Record<VehicleCategory, HTMLButtonElement>> = {};
let timer: ReturnType<typeof setTimeout> | undefined;
const listed = computed(() => (open.value ? searchVehicles('', open.value) : []));
const selectedCategory = computed(() => vehicleCategories.find((category) => category.id === open.value));

/** 指向登录入口才预取页面代码，减少点击后的等待，不读取任何账号数据。 */
function preloadLogin() {
  void import('@/presentation/gbos/WisdomLogin.vue').catch(() => undefined);
}

function setTrigger(id: VehicleCategory, element: unknown) {
  if (element instanceof HTMLButtonElement) triggers[id] = element;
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
  if (event.pointerType === 'mouse') {
    timer = setTimeout(() => {
      open.value = null;
    }, 180);
  }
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
