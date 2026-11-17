<template>
  <section
    ref="root"
    id="company-about"
    class="vehicle-spotlight"
    :aria-label="t('威驰腾车型精选')"
    aria-roledescription="轮播"
    @pointerenter="hovered = true"
    @pointerleave="hovered = false"
    @focusin="focused = true"
    @focusout="focusOut"
  >
    <Transition name="vehicle-slide" mode="out-in"
      ><article :key="current.id" class="vehicle-spotlight__slide">
        <div class="vehicle-spotlight__copy">
          <span class="website-eyebrow">{{ t("车型精选 · ") }}{{ t(current.english) }}</span>
          <h1>
            {{ t(current.name) }}<em>{{ t(current.headline) }}</em>
          </h1>
          <p>{{ t(current.summary) }}</p>
          <div class="vehicle-spotlight__actions">
            <router-link class="button primary" :to="'/vehicles/' + current.id">{{ t("探索这一系列 ") }}<span aria-hidden="true">↗</span></router-link
            ><router-link class="vehicle-text-link" to="/#company-products">{{ t("全部车型 →") }}</router-link>
          </div>
          <div class="vehicle-spotlight__tags">
            <span v-for="tag in current.tags" :key="tag">{{ t(tag) }}</span>
          </div>
        </div>
        <div class="vehicle-spotlight__visual"><ProductImage :vehicle="current" eager /><small>{{ t("威驰腾官网产品参考图") }}</small></div>
      </article></Transition
    >
    <div class="vehicle-spotlight__bottom">
      <div class="vehicle-spotlight__switcher" :aria-label="t('选择展示车型')">
        <button
          v-for="(vehicle, index) in slides"
          :key="vehicle.id"
          :aria-pressed="active === index"
          :class="{ selected: active === index }"
          :aria-label="t('展示' + vehicle.name)"
          @click="select(index)"
        >
          <span>0{{ t(index + 1) }}</span
          >{{ t(vehicle.name) }}
        </button>
      </div>
      <div class="vehicle-spotlight__controls">
        <span aria-hidden="true">0{{ t(active + 1) }} / 0{{ t(slides.length) }}</span
        ><button class="website-icon-button" :aria-label="t('上一款车型')" @click="select((active + slides.length - 1) % slides.length)">←</button
        ><button class="website-icon-button" :aria-label="t('下一款车型')" @click="select((active + 1) % slides.length)">→</button
        ><button class="vehicle-spotlight__pause" :disabled="reduced" :aria-pressed="paused || reduced" @click="paused = !paused">
          {{ t(reduced ? '动态已暂停' : paused ? '播放轮播' : '暂停轮播') }}
        </button>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { vehicles } from '@/application/gbos/product-catalog';
import ProductImage from './ProductImage.vue';
const slides = [vehicles[0], vehicles[3], vehicles[2], vehicles[4]];
const active = ref(0),
  paused = ref(false),
  hovered = ref(false),
  focused = ref(false),
  reduced = ref(false),
  hidden = ref(false),
  root = ref<HTMLElement>();
const current = computed(() => slides[active.value]);
let timer: ReturnType<typeof setInterval> | undefined, media: MediaQueryList | undefined;
function restart() {
  if (timer) clearInterval(timer);
  if (!paused.value && !hovered.value && !focused.value && !reduced.value && !hidden.value)
    timer = setInterval(() => {
      active.value = (active.value + 1) % slides.length;
    }, 6500);
}
function select(index: number) {
  active.value = index;
  restart();
}
function focusOut(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) focused.value = false;
}
function visibilityChanged() {
  hidden.value = document.visibilityState !== 'visible';
}
function motionChanged() {
  reduced.value = !!media?.matches;
}
watch([paused, hovered, focused, reduced, hidden], restart);
onMounted(() => {
  media = matchMedia('(prefers-reduced-motion: reduce)');
  motionChanged();
  visibilityChanged();
  media.addEventListener('change', motionChanged);
  document.addEventListener('visibilitychange', visibilityChanged);
  restart();
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  media?.removeEventListener('change', motionChanged);
  document.removeEventListener('visibilitychange', visibilityChanged);
});
</script>
