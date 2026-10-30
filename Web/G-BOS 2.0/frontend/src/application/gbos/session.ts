import { defineStore } from 'pinia';
import { ref } from 'vue';
import { authenticate, clearSession, fetchIdentity, getSession, revokeSession, setSession } from '@/infrastructure/gbos/auth';
import { canAccess } from '@/shared/gbos/business';
import type { Credentials, Identity } from '@/shared/gbos/types';
// 复用旧G-BOS的会话用例；本地身份清理集中在一个入口。
export const useGbosSession = defineStore('gbos2-session', () => {
  const identity = ref<Identity | null>(null);
  function invalidate() {
    identity.value = null;
    clearSession();
  }
  async function restore() {
    if (!getSession()) {
      invalidate();
      return false;
    }
    try {
      identity.value = await fetchIdentity();
      return true;
    } catch {
      invalidate();
      return false;
    }
  }
  async function login(credentials: Credentials) {
    const response = await authenticate(credentials);
    setSession(response.access_token);
    if (!(await restore())) throw new Error('登录身份读取失败，请重新登录');
  }
  async function logout() {
    try {
      await revokeSession();
    } finally {
      invalidate();
    }
  }
  function can(code: string) {
    return canAccess(identity.value?.permissions || [], code);
  }
  return { identity, invalidate, restore, login, logout, can };
});
