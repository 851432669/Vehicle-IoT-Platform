<template>
  <div class="soft-login-page">
    <header class="soft-login-header">
      <router-link to="/" class="wordmark"
        ><span class="mark">G</span>
        <div>G-BOS<small>企业车联网工作空间</small></div></router-link
      ><router-link to="/">返回企业介绍 ↗</router-link>
    </header>
    <main class="soft-login-layout">
      <section class="soft-login-story">
        <span class="soft-story-symbol">G</span>
        <h1>每一程，<br />都值得好好照顾。</h1>
        <p>让车辆、行程与运营，<br />在一个温和有序的工作空间里相遇。</p>
        <VehicleIllustration /><small>为你的每一天，多一份清晰。</small>
      </section>
      <section class="soft-login-form">
        <GbosLoginForm />
      </section>
    </main>
    <footer class="soft-login-footer"><span>G-BOS · 独立企业工作空间</span><span>账号密码与图形验证码</span></footer>
  </div>
</template>
<script setup lang="ts">
import VehicleIllustration from './VehicleIllustration.vue';
import GbosLoginForm from './GbosLoginForm.vue';
</script>
