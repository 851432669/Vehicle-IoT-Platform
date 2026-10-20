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
        <form class="auth-card" @submit.prevent="submit">
          <h2>登录 G-BOS</h2>
          <p>请输入企业分配的账号和密码</p>
          <label v-if="tenants.length > 1"
            >所属企业<select v-model="form.tenantId" required>
              <option v-for="tenant in tenants" :key="tenant.tenantId" :value="tenant.tenantId">{{ tenant.companyName }}</option>
            </select></label
          ><label>账号<input v-model="form.username" autocomplete="username" placeholder="请输入账号" minlength="2" maxlength="30" required /></label
          ><label
            >密码<input
              v-model="form.password"
              type="password"
              autocomplete="current-password"
              placeholder="请输入密码"
              minlength="5"
              maxlength="30"
              required /></label
          ><label
            >图形验证码
            <div class="challenge">
              <input v-model="form.code" autocomplete="off" placeholder="计算或填写验证码" required /><button
                type="button"
                @click="refresh"
                :disabled="refreshing"
                aria-label="刷新验证码"
              >
                <img v-if="image" :src="image" alt="图形验证码" /><span v-else>点击重试</span>
              </button>
            </div></label
          >
          <p v-if="error" role="alert" class="error-message">{{ error }}</p>
          <button class="button primary auth-submit" :disabled="busy || refreshing || !image">{{ busy ? '登录中…' : '登录工作台 →' }}</button
          ><small>账号由企业管理员开通，登录失败请联系管理员。</small>
        </form>
      </section>
    </main>
    <footer class="soft-login-footer"><span>G-BOS · 独立企业工作空间</span><span>账号密码与图形验证码</span></footer>
  </div>
</template>
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
import { fetchCaptcha, fetchTenants } from '@/infrastructure/gbos/auth';
import type { Credentials, Tenant } from '@/shared/gbos/types';
import VehicleIllustration from './VehicleIllustration.vue';
const router = useRouter();
const session = useGbosSession();
const form = reactive<Credentials>({ tenantId: '000000', username: '', password: '', uuid: '', code: '' });
const tenants = ref<Tenant[]>([]);
const image = ref('');
const error = ref('');
const busy = ref(false);
const refreshing = ref(false);
async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  image.value = '';
  form.code = '';
  form.uuid = '';
  try {
    const [captcha, list] = await Promise.all([fetchCaptcha(), fetchTenants()]);
    if (captcha.captchaEnabled === false || !captcha.uuid || !captcha.img) throw new Error('验证码暂不可用');
    image.value = `data:image/png;base64,${captcha.img}`;
    form.uuid = captcha.uuid;
    tenants.value = list.voList || [];
    if (tenants.value.length === 1) form.tenantId = tenants.value[0].tenantId;
  } catch {
    error.value = '登录服务暂不可用，请点击验证码重试。';
  } finally {
    refreshing.value = false;
  }
}
async function submit() {
  if (busy.value || !image.value) return;
  busy.value = true;
  error.value = '';
  try {
    await session.login({ ...form });
    form.password = '';
    await router.replace('/workspace/monitor');
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录未完成';
    await refresh();
  } finally {
    busy.value = false;
  }
}
onMounted(refresh);
</script>
