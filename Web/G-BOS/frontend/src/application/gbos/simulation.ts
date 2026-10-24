import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { apiRequest } from '@/infrastructure/gbos/auth';
import { permission, type Row, type Simulation } from '@/shared/gbos/catalog';
import { useGbosSession } from './session';
export const useSimulation = defineStore('simulation', () => {
  const data = ref<Simulation | null>(null);
  const busy = ref(false);
  const error = ref('');
  let generation = 0;
  let owner = '';
  function scope() {
    const user = useGbosSession().identity?.user;
    return user ? user.tenantId + ':' + user.userName : '';
  }
  const canRead = () => permission(useGbosSession().identity?.permissions || [], 'gbos:simulation:read');
  watch(
    () => [scope(), canRead()],
    () => reset(),
    { flush: 'sync' }
  );
  function reset() {
    generation++;
    data.value = null;
    error.value = '';
    owner = '';
    busy.value = false;
  }
  async function load() {
    const current = scope();
    if (!current || !canRead()) {
      reset();
      return;
    }
    if (owner !== current) reset();
    owner = current;
    const version = ++generation;
    busy.value = true;
    error.value = '';
    try {
      const result = (await apiRequest<Simulation>('/gbos/simulation')).data;
      if (version === generation && scope() === current && canRead()) data.value = result;
    } catch (e) {
      if (version === generation) {
        data.value = null;
        error.value = e instanceof Error ? e.message : '模拟数据暂不可用';
      }
    } finally {
      if (version === generation) busy.value = false;
    }
  }
  async function save(resource: string, row: Row, id?: string) {
    await apiRequest(`/gbos/simulation/${resource}${id ? '/' + encodeURIComponent(id) : ''}`, id ? 'PUT' : 'POST', row);
    await load();
  }
  async function remove(resource: string, id: string) {
    await apiRequest(`/gbos/simulation/${resource}/${encodeURIComponent(id)}`, 'DELETE');
    await load();
  }
  async function action(action: string, id: string) {
    await apiRequest('/gbos/simulation/actions', 'POST', { action, id });
    await load();
  }
  return { data, busy, error, load, save, remove, action, reset };
});
