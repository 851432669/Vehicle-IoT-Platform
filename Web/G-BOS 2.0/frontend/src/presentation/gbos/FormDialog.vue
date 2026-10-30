<template>
  <dialog ref="dialog" class="form-dialog" aria-labelledby="dialog-title" @close="$emit('close')" @cancel="cancel">
    <header>
      <div>
        <span class="eyebrow">{{ eyebrow }}</span>
        <h2 id="dialog-title">{{ title }}</h2>
      </div>
      <button class="icon-button" type="button" aria-label="关闭表单" :disabled="busy" @click="dialog?.close()">×</button>
    </header>
    <slot />
  </dialog>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue';
const props = defineProps<{ title: string; eyebrow: string; busy: boolean }>();
defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
// 原生dialog提供焦点约束、Escape和关闭后的焦点恢复，提交中避免丢失表单。
function cancel(event: Event) {
  if (props.busy) event.preventDefault();
}
onMounted(() => dialog.value?.showModal());
</script>
