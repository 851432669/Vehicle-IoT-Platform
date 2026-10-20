import { defineStore } from 'pinia';
import { ref } from 'vue';
import { authenticate, clearSession, fetchIdentity, getSession, revokeSession, setSession } from '@/infrastructure/gbos/auth';
import type { Credentials, Identity } from '@/shared/gbos/types';
export const useGbosSession = defineStore('gbos-session', () => {
  const identity = ref<Identity | null>(null);
  async function restore() {
    if (!getSession()) return false;
    try {
      identity.value = await fetchIdentity();
      return true;
    } catch {
      identity.value = null;
      clearSession();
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
      clearSession();
      identity.value = null;
    }
  }
  return { identity, restore, login, logout };
});
