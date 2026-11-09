<template><span class="brand-glass" aria-hidden="true" v-html="svg"></span></template>
<script setup lang="ts">
import source from '@/shared/gbos/vehicles/wisdom-motor-logo-light.svg?raw';

const svg = source.slice(source.indexOf('<svg')).replace('id="Layer_1"', '');
</script>
<style>
.brand-glass {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 184px;
  aspect-ratio: 184/48;
  padding: 0 8%;
  border-radius: 12px;
  border: 1px solid #ffffff42;
  background: linear-gradient(140deg, #ffffff30, #e6effa12 55%, #c6e1ff24);
  box-shadow:
    inset 0 1px 0 #ffffff38,
    0 3px 12px #0002;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}
.brand-glass svg {
  width: 100%;
  height: auto;
  display: block;
}
</style>
