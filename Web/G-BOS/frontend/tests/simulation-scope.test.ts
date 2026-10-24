import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useGbosSession } from '@/application/gbos/session';
import { useSimulation } from '@/application/gbos/simulation';
import type { Simulation } from '@/shared/gbos/catalog';
const transport = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/infrastructure/gbos/auth', () => ({ apiRequest: transport.request }));
const snapshot = { vehicles: [{ id: 'same-id', plate: 'tenant-a' }] } as Simulation;
function prepare() {
  const session = useGbosSession();
  session.identity = { user: { tenantId: 'a', userName: 'reader', nickName: 'reader' }, roles: [], permissions: ['gbos:simulation:read'] };
  return { session, store: useSimulation() };
}
describe('readable simulation snapshot ownership', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    transport.request.mockReset();
  });
  it('clears the snapshot synchronously on a tenant/account switch even with colliding vehicle IDs', async () => {
    const { session, store } = prepare();
    transport.request.mockResolvedValue({ data: snapshot });
    await store.load();
    expect(store.data?.vehicles[0].plate).toBe('tenant-a');
    session.identity!.user.tenantId = 'b';
    expect(store.data).toBeNull();
  });
  it('clears on permission removal and makes no subsequent read request', async () => {
    const { session, store } = prepare();
    transport.request.mockResolvedValue({ data: snapshot });
    await store.load();
    session.identity!.permissions = [];
    expect(store.data).toBeNull();
    await store.load();
    expect(transport.request).toHaveBeenCalledTimes(1);
  });
  it('drops a response that arrives after read permission is removed', async () => {
    const { session, store } = prepare();
    let resolve!: (value: { data: Simulation }) => void;
    transport.request.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    const pending = store.load();
    session.identity!.permissions = [];
    resolve({ data: snapshot });
    await pending;
    expect(store.data).toBeNull();
    expect(store.busy).toBe(false);
  });
});
