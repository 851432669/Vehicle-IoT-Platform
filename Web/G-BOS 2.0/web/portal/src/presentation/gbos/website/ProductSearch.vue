<template>
  <dialog ref="dialog" class="vehicle-search-dialog" aria-labelledby="vehicle-search-title" @close="emit('close')" @click="backdropClick">
    <div class="vehicle-search">
      <header>
        <div>
          <small>FIND YOUR VEHICLE</small>
          <h2 id="vehicle-search-title">{{ t("找到适合你的车型") }}</h2>
        </div>
        <button class="website-icon-button" :aria-label="t('关闭搜索')" @click="dialog?.close()">×</button>
      </header>
      <form @submit.prevent="submit">
        <label for="website-search">{{ t("搜索车型、动力或用途") }}</label>
        <div class="vehicle-search__input">
          <input
            id="website-search"
            ref="input"
            v-model="query"
            type="search"
            :placeholder="t('试试“氢动力”“物流”或 bus')"
            maxlength="64"
            autocomplete="off"
          /><button class="button primary" type="submit" :disabled="!matches.length">{{ t("打开首项 →") }}</button>
        </div>
      </form>
      <div class="vehicle-search__suggestions">
        <span>{{ t("热门搜索") }}</span><button v-for="word in ['纯电动', '氢动力', '小巴', '物流']" :key="word" @click="query = word">{{ t(word) }}</button>
      </div>
      <p role="status" class="vehicle-search__count">{{ t(query.trim() ? '匹配到 ' + matches.length + ' 个产品系列' : '探索产品系列') }}</p>
      <div v-if="matches.length" class="vehicle-search__results">
        <router-link v-for="vehicle in matches" :key="vehicle.id" :to="'/vehicles/' + vehicle.id" @click="dialog?.close()"
          ><ProductImage :vehicle="vehicle" thumbnail />
          <div>
            <strong>{{ t(vehicle.name) }}</strong
            ><small>{{ t(vehicle.summary) }}</small>
          </div>
          <span aria-hidden="true">↗</span></router-link
        >
      </div>
      <div v-else class="website-empty">
        <h3>{{ t("暂时没有匹配的车型") }}</h3>
        <p>{{ t("可以换一个关键词，或查看全部产品系列。") }}</p>
        <button
          class="button secondary"
          @click="
            query = '';
            input?.focus();
          "
        >{{ t(" 清空搜索 ") }}</button>
      </div>
    </div>
  </dialog>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { searchVehicles } from '@/application/gbos/product-catalog';
import ProductImage from './ProductImage.vue';
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>(),
  input = ref<HTMLInputElement>(),
  query = ref(''),
  router = useRouter();
const matches = computed(() => searchVehicles(query.value, 'all', t));
let oldOverflow = '';
/** 搜索结果保留在弹窗中，回车直接打开首个详情，不再跳转已删除的目录页。 */
function submit() {
  const first=matches.value[0];if(!first)return;dialog.value?.close();void router.push('/vehicles/'+first.id);
}
function backdropClick(event: MouseEvent) {
  if (event.target !== dialog.value) return;
  const r = dialog.value.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.value.close();
}
onMounted(async () => {
  oldOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  dialog.value?.showModal();
  await nextTick();
  input.value?.focus();
});
onBeforeUnmount(() => {
  document.documentElement.style.overflow = oldOverflow;
});
</script>
