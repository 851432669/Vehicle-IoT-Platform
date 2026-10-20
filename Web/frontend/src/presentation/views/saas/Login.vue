<template>
  <div class="corporate-login">
    <header>
      <router-link class="corporate-brand" to="/"
        ><span>V</span>
        <div>Vehicle IoT<small>企业 SaaS 运行平台</small></div></router-link
      ><router-link to="/">返回平台介绍 ↗</router-link>
    </header>
    <main class="corporate-login-main">
      <div class="corporate-login-heading">
        <h1>你的站点运行工作空间</h1>
        <p>清晰的工作视野，从这里开始。</p>
      </div>
      <el-form ref="loginRef" :model="loginForm" :rules="loginRules" label-position="top" class="login-form" @submit.prevent="handleLogin"
        ><h2>登录指标总台</h2>
        <p>使用分配的企业账号登录。</p>
        <el-form-item v-if="tenantEnabled" label="所属企业" prop="tenantId"
          ><el-select v-model="loginForm.tenantId" filterable placeholder="选择所属企业" style="width: 100%" aria-label="所属企业"
            ><el-option v-for="item in tenantList" :key="item.tenantId" :label="item.companyName" :value="item.tenantId" /></el-select></el-form-item
        ><el-form-item label="账号" prop="username"
          ><el-input v-model="loginForm.username" autocomplete="username" placeholder="输入账号" aria-label="账号" /></el-form-item
        ><el-form-item label="密码" prop="password"
          ><el-input
            v-model="loginForm.password"
            type="password"
            autocomplete="current-password"
            placeholder="输入密码"
            aria-label="密码" /></el-form-item
        ><el-form-item v-if="captchaEnabled" label="图形验证码" prop="code"
          ><div class="login-challenge">
            <el-input v-model="loginForm.code" autocomplete="off" placeholder="输入验证码" aria-label="图形验证码" /><button
              type="button"
              :disabled="refreshing"
              aria-label="刷新验证码"
              @click="getCode"
            >
              <img v-if="codeUrl" :src="codeUrl" alt="图形验证码" /><span v-else>点击重试</span>
            </button>
          </div></el-form-item
        ><el-alert v-if="error" :title="error" type="warning" :closable="false" /><el-checkbox v-model="loginForm.rememberMe"
          >记住账号和企业</el-checkbox
        ><el-button
          class="login-submit"
          type="primary"
          native-type="submit"
          :loading="loading"
          :disabled="refreshing || (captchaEnabled && !codeUrl)"
          >{{ loading ? '登录中…' : '进入指标总台 →' }}</el-button
        ><small class="login-help">账号由管理员开通。密码只用于本次认证，不保存在浏览器中。</small></el-form
      >
      <p class="corporate-login-note">账号密码与图形验证码 · 独立指标总台</p>
    </main>
    <footer class="corporate-footer">Vehicle IoT<span>业务自主 · 指标汇总</span></footer>
  </div>
</template>
<script setup lang="ts">
import { ref, watch, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import type { FormInstance, FormRules } from 'element-plus';
import { getCodeImg, getTenantList } from '@/infrastructure/api/login';
import { useUserStore } from '@/application/store/modules/user';
import type { LoginData, TenantVO } from '@/infrastructure/api/types';
const router = useRouter(),
  userStore = useUserStore(),
  loginRef = ref<FormInstance>();
const loginForm = ref<LoginData>({ tenantId: '000000', username: '', password: '', rememberMe: false, code: '', uuid: '' } as LoginData);
const loginRules: FormRules = {
  tenantId: [{ required: true, message: '请选择所属企业', trigger: 'change' }],
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
  code: [{ required: true, message: '请输入验证码', trigger: 'blur' }]
};
const tenantList = ref<TenantVO[]>([]),
  codeUrl = ref(''),
  tenantEnabled = ref(true),
  captchaEnabled = ref(true),
  loading = ref(false),
  refreshing = ref(false),
  error = ref(''),
  redirect = ref('/index');
watch(
  () => router.currentRoute.value.query.redirect,
  (value) => {
    let candidate = typeof value === 'string' ? value : '/index';
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      candidate = '/index';
    }
    redirect.value = candidate.startsWith('/') && !candidate.startsWith('//') && candidate !== '/' ? candidate : '/index';
  },
  { immediate: true }
);
async function getCode() {
  if (refreshing.value) return;
  refreshing.value = true;
  codeUrl.value = '';
  loginForm.value.code = '';
  try {
    const { data } = await getCodeImg();
    captchaEnabled.value = data.captchaEnabled ?? true;
    if (captchaEnabled.value) {
      if (!data.img || !data.uuid) throw new Error('invalid challenge');
      codeUrl.value = 'data:image/gif;base64,' + data.img;
      loginForm.value.uuid = data.uuid;
    }
  } catch {
    error.value = '验证码暂不可用，请点击重试。';
  } finally {
    refreshing.value = false;
  }
}
async function initTenantList() {
  try {
    const { data } = await getTenantList(false);
    tenantEnabled.value = data.tenantEnabled ?? true;
    tenantList.value = data.voList || [];
    if (tenantList.value.length && !tenantList.value.some((t) => t.tenantId === loginForm.value.tenantId))
      loginForm.value.tenantId = tenantList.value[0].tenantId;
  } catch {
    error.value = '企业登录信息暂不可用，请稍后重试。';
  }
}
async function handleLogin() {
  if (loading.value || refreshing.value) return;
  const valid = await loginRef.value?.validate().catch(() => false);
  if (!valid) return;
  loading.value = true;
  error.value = '';
  try {
    await userStore.login(loginForm.value);
    if (loginForm.value.rememberMe) {
      localStorage.setItem('tenantId', String(loginForm.value.tenantId));
      localStorage.setItem('username', loginForm.value.username);
      localStorage.setItem('rememberMe', 'true');
    } else {
      for (const key of ['tenantId', 'username', 'rememberMe']) localStorage.removeItem(key);
    }
    loginForm.value.password = '';
    await router.replace(redirect.value);
  } catch {
    error.value = '登录未完成，请检查账号、密码与验证码。';
    if (captchaEnabled.value) await getCode();
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  localStorage.removeItem('password');
  if (localStorage.getItem('rememberMe') === 'true') {
    loginForm.value.rememberMe = true;
    loginForm.value.username = localStorage.getItem('username') || '';
    loginForm.value.tenantId = localStorage.getItem('tenantId') || '000000';
  }
  getCode();
  initTenantList();
});
</script>
