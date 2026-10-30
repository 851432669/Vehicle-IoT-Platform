<template>
  <main class="login-page">
    <section class="login-story">
      <RouterLink class="brand" to="/"
        ><span class="brand-mark">G<span>·</span></span>
        <div>G-BOS <b>2.0</b><small>车队工作空间</small></div></RouterLink
      >
      <div>
        <span class="eyebrow">A CLEARER WAY FORWARD</span>
        <h1>每一程，<br />都值得好好照顾<span>。</span></h1>
        <p>让车辆、终端与事件，<br />在一个温和有序的工作空间里相遇。</p>
      </div>
      <VehicleIllustration />
      <small>车队档案 · 终端连接 · 事件处置</small>
    </section>
    <section class="login-form"><RouterLink class="login-back-home" to="/">← 返回企业官网</RouterLink>
      <form @submit.prevent="submit">
        <span class="eyebrow">WELCOME BACK</span>
        <h2>登录工作空间</h2>
        <p>使用企业分配的账号继续工作</p>
        <fieldset :disabled="operation.busy.value">
          <label v-if="tenantEnabled"
            >所属企业<select v-if="tenants.length" v-model="form.tenantId" required>
              <option v-for="tenant in tenants" :key="tenant.tenantId" :value="tenant.tenantId">{{ tenant.companyName }}</option></select
            ><input v-else v-model.trim="form.tenantId" required placeholder="企业标识" /></label
          ><label>账号<input v-model.trim="form.username" autocomplete="username" maxlength="30" required placeholder="请输入账号" /></label
          ><label
            >密码<input
              v-model="form.password"
              type="password"
              autocomplete="current-password"
              maxlength="64"
              required
              placeholder="请输入密码" /></label
          ><label v-if="captchaEnabled"
            >图形验证码
            <div class="captcha-field">
              <input v-model.trim="form.code" required autocomplete="off" placeholder="填写验证码" /><button
                type="button"
                :disabled="refreshing"
                aria-label="刷新验证码"
                @click="refresh"
              >
                <img v-if="image" :src="image" alt="图形验证码" /><span v-else>重新获取</span>
              </button>
            </div></label
          ><OperationMessage :error="operation.error.value || refreshError" /><BubbleButton
            label="进入工作空间"
            icon="→"
            tone="primary"
            type="submit"
            :busy="operation.busy.value"
            :disabled="refreshing || !ready"
            busy-label="登录中…"
          />
        </fieldset>
        <BubbleButton v-if="refreshError" label="重新连接登录服务" icon="↻" :busy="refreshing" @click="refresh" />
        <p class="form-hint">账号与权限由企业管理员开通。</p>
      </form>
    </section>
  </main>
</template>
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useGbosSession } from '@/application/gbos/session';
import { useOperation } from '@/application/gbos/useOperation';
import { fetchCaptcha, fetchTenants } from '@/infrastructure/gbos/auth';
import type { Credentials, Tenant } from '@/shared/gbos/types';
import VehicleIllustration from './VehicleIllustration.vue';
import BubbleButton from './BubbleButton.vue';
import OperationMessage from './OperationMessage.vue';
const session = useGbosSession(),
  router = useRouter(),
  operation = useOperation();
const tenants = ref<Tenant[]>([]),
  image = ref(''),
  refreshing = ref(false),
  refreshError = ref(''),
  captchaEnabled = ref(true),
  tenantEnabled = ref(true),
  ready = ref(false);
const form = reactive<Credentials>({ tenantId: '', username: '', password: '', code: '', uuid: '' });
// 复用旧登录协议；验证码是否启用按接口返回，不硬编码为开启。
async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  refreshError.value = '';
  ready.value = false;
  image.value = '';
  form.code = '';
  form.uuid = '';
  try {
    const [captcha, list] = await Promise.all([fetchCaptcha(), fetchTenants()]);
    captchaEnabled.value = captcha.captchaEnabled !== false;
    image.value = captcha.img ? `data:image/png;base64,${captcha.img}` : '';
    form.uuid = captcha.uuid || '';
    tenants.value = list.voList || [];
    tenantEnabled.value = list.tenantEnabled !== false;
    if (!tenantEnabled.value) form.tenantId = '';
    else if (tenants.value.length) form.tenantId = tenants.value[0].tenantId;
    ready.value = !captchaEnabled.value || Boolean(image.value && form.uuid);
    if (!ready.value) refreshError.value = '验证码暂不可用，请重试';
  } catch (failure) {
    refreshError.value = failure instanceof Error ? failure.message : '登录服务暂不可用';
  } finally {
    refreshing.value = false;
  }
}
async function submit() {
  await operation.run(async () => {
    try {
      await session.login({ ...form });
      form.password = '';
      await router.replace('/fleet');
    } catch (failure) {
      form.password = '';
      await refresh();
      throw failure;
    }
  });
}
onMounted(refresh);
</script>
