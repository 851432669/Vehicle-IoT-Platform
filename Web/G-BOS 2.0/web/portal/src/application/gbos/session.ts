import { defineStore } from 'pinia';
import { ref } from 'vue';
import { authenticate, fetchIdentity, revokeSession, type LoginCredentials } from '@/infrastructure/gbos/auth';
import type { Identity } from '@/shared/gbos/types';
/** 官网与工作台共享服务器Cookie，仅身份视图保存在内存中。 */
export const useGbosSession = defineStore('gbos2-unified-session', () => {
  const identity = ref<Identity | null>(null);
  async function restore() {
    try {
      identity.value = await fetchIdentity();
      return true;
    } catch {
      identity.value = null;
      return false;
    }
  }
  async function login(credentials: LoginCredentials) {
    await authenticate(credentials);
    if (!(await restore())) throw new Error('登录身份读取失败，请重新登录');
  }
  async function logout() {
    try {
      await revokeSession();
    } finally {
      identity.value = null;
    }
  }
  return { identity, restore, login, logout };
});
