import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDashboard } from '@/application/gbos/dashboard';
describe('independent dashboard preferences', () => {
  let storage: Map<string, string>;
  beforeEach(() => {
    setActivePinia(createPinia());
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value)
    });
  });
  it('keeps enterprise/account display preferences separate', () => {
    const store = useDashboard();
    store.toggle('电压');
    store.save('a', 'user');
    store.load('b', 'user');
    expect(store.widgets).not.toContain('电压');
    store.load('a', 'user');
    expect(store.widgets).toContain('电压');
  });
  it('ignores invalid or foreign persisted widgets', () => {
    storage.set('G-BOS-Dashboard:a:user', JSON.stringify(['速度', '速度', 'unknown', 123]));
    const store = useDashboard();
    store.load('a', 'user');
    expect(store.widgets).toEqual(['速度']);
  });
});
