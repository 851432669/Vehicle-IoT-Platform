<template>
  <form
    class="auth-card aura-auth-card login-refined"
    :class="{ 'login-with-note': mode !== 'password' || Boolean(help) || Boolean(error) }"
    :aria-busy="busy"
    @submit.prevent="submit"
  >
    <h2>{{ t("登录 G-BOS") }}</h2>
    <p class="login-description">{{ t("连接你的车辆与企业工作空间") }}</p>
    <label v-if="tenants.length > 1" class="login-label"
      >{{ t("所属企业") }}<select v-model="form.tenantId">
        <option v-for="tenant in tenants" :key="tenant.tenantId" :value="tenant.tenantId">{{ t(tenant.companyName) }}</option>
      </select></label
    >
    <template v-if="mode === 'password'">
      <label class="login-label"
        ><span>{{ t("账号") }}</span>
        <div class="login-input-shell">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M5 21v-2a7 7 0 0 1 14 0v2" /></svg
          ><input v-model="form.username" autocomplete="username" :placeholder="t('请输入账号')" minlength="2" maxlength="30" required /></div
      ></label>
      <label class="login-label"
        ><span>{{ t("密码") }}</span>
        <div class="login-input-shell">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="10" width="14" height="11" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg
          ><input
            v-model="form.password"
            :type="showPassword ? 'text' : 'password'"
            :aria-label="t('密码')"
            autocomplete="current-password"
            :placeholder="t('请输入密码')"
            minlength="5"
            maxlength="30"
            required
          /><button
            class="login-eye"
            type="button"
            :aria-label="t(showPassword ? '隐藏密码' : '显示密码')"
            :aria-pressed="showPassword"
            @click="showPassword = !showPassword"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              <path v-if="showPassword" d="m3 3 18 18" />
            </svg>
          </button></div
      ></label>
    </template>
    <template v-else>
      <label class="login-label"
        ><span>{{ t(mode === 'sms' ? '手机号' : '邮箱') }}</span>
        <div class="login-input-shell">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="3" />
            <path d="m4 6 8 7 8-7" /></svg
          ><input
            v-model="identifier"
            :type="mode === 'sms' ? 'tel' : 'email'"
            :placeholder="t(mode === 'sms' ? '请输入绑定的手机号' : '请输入绑定的邮箱')"
            required
          /></div
      ></label>
      <label class="login-label"
        ><span>{{ t(mode === 'sms' ? '短信验证码' : '邮箱验证码') }}</span>
        <div class="login-input-shell">
          <input v-model="oneTimeCode" inputmode="numeric" :placeholder="t('请输入收到的验证码')" required /><button
            class="login-send-code"
            type="button"
            :disabled="!available || sending || countdown > 0 || !identifier"
            @click="sendCode"
          >
            {{ t(countdown > 0 ? countdown + '秒后重发' : sending ? '发送中…' : '获取验证码') }}
          </button>
        </div></label
      >
      <p v-if="!available" class="login-method-note" role="status">{{ t(mode === 'sms' ? '短信' : '邮箱') }}{{ t("服务暂未开通，请使用账号密码登录。") }}</p>
      <button type="button" class="login-return" @click="changeMode('password')">{{ t("返回账号密码登录") }}</button>
    </template>
    <label class="login-label"
      ><span>{{ t("图形验证码") }}</span>
      <div class="login-captcha">
        <div class="login-input-shell"><input v-model="form.code" autocomplete="off" :placeholder="t('计算或填写验证码')" required /></div>
        <button type="button" @click="refresh" :disabled="refreshing" :aria-label="t('刷新验证码')">
          <img v-if="image" :src="image" :alt="t('图形验证码')" /><span v-else>{{ t("点击重试") }}</span>
        </button>
      </div></label
    >
    <div class="captcha-lifetime" :class="{ expired: captchaRemaining === 0 }" role="status">
      {{ t(captchaRemaining > 0 ? `验证码 ${captchaRemaining} 秒内有效` : '验证码已过期，点击图片刷新') }}
    </div>
    <div v-if="mode === 'password'" class="login-options">
      <label><input v-model="remember" type="checkbox" />{{ t("记住账号") }}</label
      ><button type="button" @click="help = '请联系企业管理员重置密码或开通账号。'">{{ t("忘记密码？") }}</button>
    </div>
    <p v-if="error" role="alert" class="error-message">{{ t(error) }}</p>
    <p v-if="help" role="status" class="login-help">{{ t(help) }}</p>
    <button class="animated-button login-submit" type="submit" :disabled="busy || refreshing || !image || !available || captchaRemaining === 0">
      <svg viewBox="0 0 24 24" class="arr-2" aria-hidden="true"><path d="m13 5 7 7-7 7-1.4-1.4 4.6-4.6H4v-2h12.2l-4.6-4.6L13 5Z" /></svg>
      <span class="text">{{ t(busy ? '登录中…' : '登录') }}</span
      ><span class="circle" aria-hidden="true"></span>
      <svg viewBox="0 0 24 24" class="arr-1" aria-hidden="true"><path d="m13 5 7 7-7 7-1.4-1.4 4.6-4.6H4v-2h12.2l-4.6-4.6L13 5Z" /></svg>
    </button>
    <p class="login-admin-note">{{ t("企业账号由管理员开通") }}</p>
    <div class="login-divider"><span>{{ t("其他登录方式") }}</span></div>
    <div class="login-alternatives">
      <button type="button" :aria-pressed="mode === 'sms'" @click="changeMode('sms')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="7" y="2" width="10" height="20" rx="2" />
          <path d="M10 18h4" /></svg
        >{{ t("手机号登录") }}</button
      ><button type="button" :aria-pressed="mode === 'email'" @click="changeMode('email')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" /></svg
        >{{ t("邮箱登录 ") }}</button>
    </div>
  </form>
</template>
<script setup lang="ts">
import { t } from '@/shared/gbos/i18n';

import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import { useGbosSession } from '@/application/gbos/session';
import { fetchCaptcha, fetchTenants, fetchLoginMethods, sendLoginCode } from '@/infrastructure/gbos/auth';
import type { LoginCredentials } from '@/infrastructure/gbos/auth';
import type { Tenant } from '@/shared/gbos/types';
withDefaults(defineProps<{ appearance?: 'default' | 'glass' }>(), { appearance: 'glass' });
const session = useGbosSession(),
  mode = ref<'password' | 'sms' | 'email'>('password'),
  identifier = ref(''),
  oneTimeCode = ref(''),
  methods = ref({ sms: false, email: false }),
  form = reactive<LoginCredentials>({ tenantId: '000000', username: '', password: '', uuid: '', code: '' }),
  tenants = ref<Tenant[]>([]),
  image = ref(''),
  error = ref(''),
  help = ref(''),
  busy = ref(false),
  refreshing = ref(false),
  showPassword = ref(false),
  remember = ref(false),
  sending = ref(false),
  countdown = ref(0);
let captchaTimer: ReturnType<typeof setInterval> | undefined;
const captchaRemaining = ref(60);
let timer: ReturnType<typeof setInterval> | undefined;
const available = computed(() => mode.value === 'password' || methods.value[mode.value]);
/** 切换方式保留图形验证码，清除不应随另一种登录方式发送的密码和一次性码。 */
function changeMode(value: typeof mode.value) {
  mode.value = value;
  form.password = '';
  oneTimeCode.value = '';
  error.value = '';
  help.value = '';
}
/** 同源读取验证码、租户与启用方式，不在浏览器保留Token。 */
async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  image.value = '';

  form.code = '';
  form.uuid = '';
  try {
    const [captcha, list, config] = await Promise.all([fetchCaptcha(), fetchTenants(), fetchLoginMethods()]);
    if (!captcha.uuid || !captcha.img) throw Error('验证码暂不可用');
    image.value = 'data:image/png;base64,' + captcha.img;
    captchaRemaining.value = 60;
    const expiresAt = Date.now() + 60000;
    if (captchaTimer) clearInterval(captchaTimer);
    captchaTimer = setInterval(() => {
      captchaRemaining.value = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      if (captchaRemaining.value === 0 && captchaTimer) clearInterval(captchaTimer);
    }, 1000);
    form.uuid = captcha.uuid;
    tenants.value = list.voList || [];
    if (tenants.value.length === 1) form.tenantId = tenants.value[0].tenantId;
    methods.value = config.loginMethods || { sms: false, email: false };
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录服务暂不可用';
  } finally {
    refreshing.value = false;
  }
}
/** 只有实际启用发送服务时才允许请求验证码，成功响应后开始倒计时。 */
async function sendCode() {
  if (!available.value || mode.value === 'password' || sending.value || countdown.value) return;
  sending.value = true;
  error.value = '';
  try {
    await sendLoginCode(mode.value, identifier.value);
    countdown.value = 60;
    help.value = '验证码已发送，请查收。';
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      if (--countdown.value <= 0 && timer) clearInterval(timer);
    }, 1000);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '验证码发送失败';
  } finally {
    sending.value = false;
  }
}
/** 登录成功并确认身份后进入工作台；可选仅记住账号名称。 */
async function submit() {
  if (busy.value || !image.value || !available.value || captchaRemaining.value === 0) return;
  busy.value = true;
  error.value = '';
  try {
    const body: LoginCredentials = { ...form, grantType: mode.value };
    if (mode.value === 'sms') Object.assign(body, { phonenumber: identifier.value, smsCode: oneTimeCode.value });
    if (mode.value === 'email') Object.assign(body, { email: identifier.value, emailCode: oneTimeCode.value });
    await session.login(body);
    try {
      if (remember.value && mode.value === 'password') localStorage.setItem('gbos2-login-name', form.username);
      else localStorage.removeItem('gbos2-login-name');
    } catch {
      /* 可选账号偏好不可用时仍正常进入工作台。 */
    }
    form.password = '';
    window.location.assign('/index');
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录未完成';
    await refresh();
  } finally {
    busy.value = false;
  }
}
onMounted(() => {
  try {
    const saved = localStorage.getItem('gbos2-login-name');
    if (saved) {
      form.username = saved;
      remember.value = true;
    }
  } catch {
    /* 不要求浏览器启用持久存储。 */
  }
  void refresh();
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (captchaTimer) clearInterval(captchaTimer);
});
</script>
