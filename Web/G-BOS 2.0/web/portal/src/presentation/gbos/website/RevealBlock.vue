<template>
  <div ref="node" class="website-reveal" :class="{ 'website-reveal--ready': ready, 'website-reveal--visible': visible }"><slot /></div>
</template>
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
const node = ref<HTMLElement>(),
  ready = ref(false),
  visible = ref(false);
let observer: IntersectionObserver | undefined, media: MediaQueryList | undefined;
function reveal() {
  visible.value = true;
  observer?.disconnect();
}
function motionChanged() {
  if (media?.matches) reveal();
}
onMounted(() => {
  media = matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', motionChanged);
  if (media.matches || !('IntersectionObserver' in window)) {
    reveal();
    return;
  }
  ready.value = true;
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) reveal();
    },
    { threshold: 0.08 }
  );
  if (node.value) observer.observe(node.value);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  media?.removeEventListener('change', motionChanged);
});
</script>
