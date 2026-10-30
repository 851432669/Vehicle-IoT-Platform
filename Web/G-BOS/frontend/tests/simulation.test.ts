import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { pages, filteredRows, csvCell, permission, type Simulation } from '@/shared/gbos/catalog';
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  session: {
    identity: { user: { tenantId: 'a', userName: 'alice' }, permissions: ['gbos:simulation:read'] } as {
      user: { tenantId: string; userName: string };
      permissions: string[];
    } | null
  }
}));
vi.mock('@/infrastructure/gbos/auth', () => ({ apiRequest: mocks.api }));
vi.mock('@/application/gbos/session', () => ({ useGbosSession: () => mocks.session }));
import { useSimulation } from '@/application/gbos/simulation';
beforeEach(() => {
  setActivePinia(createPinia());
  mocks.api.mockReset();
  mocks.session.identity = { user: { tenantId: 'a', userName: 'alice' }, permissions: ['gbos:simulation:read'] };
});
describe('business catalogue and reports', () => {
  it('covers all 21 requested modules in seven groups', () => {
    const business = pages.filter((p) => p.id !== 'n8n');
    expect(business.length).toBe(21);
    expect(pages.some((p) => p.id === 'n8n')).toBe(true);
    expect(new Set(business.map((p) => p.id)).size).toBe(21);
    expect(new Set(business.map((p) => p.group)).size).toBe(7);
    expect(pages.filter((p) => p.group === '统计报表').length).toBe(4);
    expect(pages.filter((p) => p.auth).map((p) => p.auth)).toEqual(['user', 'role', 'dept']);
  });
  it('combines vehicle, date, search and status filters inclusively', () => {
    const rows = [
      { id: '1', vehicleId: 'v', date: '2026-10-14', name: '模拟充电', status: '已完成' },
      { id: '2', vehicleId: 'b', date: '2026-10-14', name: '模拟充电', status: '已完成' },
      { id: '3', vehicleId: 'v', date: '2026-10-13', name: '模拟充电', status: '已完成' }
    ];
    expect(filteredRows(rows, '充电', 'v', '2026-10-14', '2026-10-14', '已完成').map((r) => r.id)).toEqual(['1']);
    expect(filteredRows(rows, '不存在', '', '', '', '')).toEqual([]);
  });
  it('escapes formulas, commas, quotes and newlines without dropping Chinese', () => {
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('中文,"\n')).toBe('"中文,""\n"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell('-2')).toBe('"\'-2"');
    expect(csvCell(' \t=1+1')).toBe('"\' \t=1+1"');
  });
  it('separates read from write permission', () => {
    expect(permission(['gbos:simulation:read'], 'gbos:simulation:write')).toBe(false);
    expect(permission(['*:*:*'], 'gbos:simulation:read')).toBe(true);
  });
});
describe('simulation account boundary', () => {
  it('ignores an old response after switching account and clears old rows immediately', async () => {
    const store = useSimulation();
    mocks.api.mockResolvedValueOnce({ data: { mode: 'simulation', vehicles: [{ id: 'a' }] } as Simulation });
    await store.load();
    expect(store.data?.vehicles[0].id).toBe('a');
    let resolve!: (v: unknown) => void;
    mocks.api.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const old = store.load();
    mocks.session.identity = { user: { tenantId: 'b', userName: 'bob' }, permissions: ['gbos:simulation:read'] };
    mocks.api.mockResolvedValueOnce({ data: { mode: 'simulation', vehicles: [{ id: 'b' }] } as Simulation });
    const fresh = store.load();
    expect(store.data).toBe(null);
    await fresh;
    resolve({ data: { mode: 'simulation', vehicles: [{ id: 'secret-a' }] } });
    await old;
    expect(store.data?.vehicles[0].id).toBe('b');
  });
  it('logout invalidates in-flight results and unauthenticated loads make no request', async () => {
    const store = useSimulation();
    let resolve!: (v: unknown) => void;
    mocks.api.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const pending = store.load();
    store.reset();
    mocks.session.identity = null;
    resolve({ data: { mode: 'simulation', vehicles: [{ id: 'old' }] } });
    await pending;
    await store.load();
    expect(store.data).toBe(null);
    expect(mocks.api).toHaveBeenCalledTimes(1);
  });
});
