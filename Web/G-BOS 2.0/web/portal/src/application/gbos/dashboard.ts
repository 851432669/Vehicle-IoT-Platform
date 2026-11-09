import { defineStore } from 'pinia';
import { ref } from 'vue';
const allowed = ['速度', '电池电量', '电压', '温度', '里程', '告警事件'];
export const useDashboard = defineStore('gbos-dashboard', () => {
  const widgets = ref<string[]>(['速度', '电池电量', '温度', '告警事件']);
  const window = ref('最近1小时');
  const storageKey = (tenant: string, user: string) => `G-BOS-Dashboard:${tenant}:${user}`;
  function load(tenant: string, user: string) {
    widgets.value = ['速度', '电池电量', '温度', '告警事件'];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey(tenant, user)) || 'null');
      if (Array.isArray(saved)) widgets.value = [...new Set(saved.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))];
    } catch {
      /* keep default display preferences */
    }
  }
  function save(tenant: string, user: string) {
    localStorage.setItem(storageKey(tenant, user), JSON.stringify(widgets.value));
  }
  function toggle(name: string) {
    if (!allowed.includes(name)) return;
    widgets.value = widgets.value.includes(name) ? widgets.value.filter((x) => x !== name) : [...widgets.value, name];
  }
  return { widgets, window, allowed, load, save, toggle };
});
