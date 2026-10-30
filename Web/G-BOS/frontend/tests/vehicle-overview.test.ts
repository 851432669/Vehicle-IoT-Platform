import { describe, expect, it } from 'vitest';
import type { Simulation } from '@/shared/gbos/catalog';
import {
  associatedStaff,
  associatedTerminal,
  buildVehicleOverview,
  latestPositionOf
} from '@/application/gbos/vehicle-overview';

function snapshot(overrides: Partial<Simulation> = {}): Simulation {
  return {
    mode: 'simulation',
    generatedAt: '2026-10-24 10:00',
    vehicles: [],
    positions: [],
    alarms: [],
    energy: [],
    charging: [],
    maintenance: [],
    faults: [],
    terminals: [],
    personnel: [],
    telemetry: [],
    ...overrides
  };
}

const fleet = snapshot({
  vehicles: [
    { id: 'v1', plate: 'SIM-001', name: '一号车', model: '物流重卡', status: '行驶', terminalId: 't1', personId: 'p1', soc: 66, mileage: 1200 },
    { id: 'v2', plate: 'SIM-002', name: '二号车', model: '通勤轻卡', status: '停驶', terminalId: '', personId: 'p2', soc: 30, mileage: 400 }
  ],
  terminals: [
    { id: 't1', name: '车载终端A', serial: 'SIM-T1', vehicleId: 'v1', status: '在线', version: '1.2' },
    { id: 't9', name: '车载终端B', serial: 'SIM-T9', vehicleId: 'v2', status: '离线', version: '2.0' }
  ],
  personnel: [
    { id: 'p1', name: '张三', job: '驾驶员', phone: '138****0001', status: '在岗' },
    { id: 'p2', name: '李四', job: '机务员', phone: '138****0002', status: '离岗' }
  ],
  positions: [
    { id: 'pos1', vehicleId: 'v1', time: '2026-10-22 08:00', lat: 24.4, lng: 118.1, speed: 42, soc: 70, distanceKm: 120 },
    { id: 'pos2', vehicleId: 'v1', time: '2026-10-23 09:30', lat: 24.5, lng: 118.2, speed: 12, soc: 66, distanceKm: 45 },
    { id: 'pos3', vehicleId: 'v2', time: '2026-10-23 10:00', lat: 24.6, lng: 118.3, speed: 0, soc: 30, distanceKm: 0 }
  ],
  alarms: [
    { id: 'a1', vehicleId: 'v1', name: '急加速', level: '中级', status: '待确认', time: '2026-10-22 07:00' },
    { id: 'a2', vehicleId: 'v1', name: '低电量', level: '高级', status: '待确认', time: '2026-10-23 09:00' },
    { id: 'a3', vehicleId: 'v2', name: '超速', level: '高级', status: '待确认', time: '2026-10-23 09:30' },
    { id: 'a4', vehicleId: 'v1', name: '已处理事件', level: '低级', status: '已确认', time: '2026-10-23 10:00' }
  ],
  maintenance: [
    { id: 'm1', vehicleId: 'v1', name: '制动检查', date: '2026-10-21', assignee: '王五', status: '待处理' },
    { id: 'm2', vehicleId: 'v2', name: '轮胎更换', date: '2026-10-22', assignee: '李四', status: '待处理' },
    { id: 'm3', vehicleId: 'v1', name: '已完工项', date: '2026-10-20', assignee: '王五', status: '已完成' }
  ]
});

describe('vehicle overview association', () => {
  it('keeps association conservation: every pending record belongs to exactly one vehicle overview', () => {
    const overviews = fleet.vehicles.map((v) => buildVehicleOverview(fleet, String(v.id)));
    const alarmIds = overviews.flatMap((o) => o?.pendingAlarms ?? []).map((a) => String(a.id));
    const maintenanceIds = overviews.flatMap((o) => o?.pendingMaintenance ?? []).map((m) => String(m.id));
    expect(alarmIds.sort()).toEqual(['a1', 'a2', 'a3']);
    expect(maintenanceIds.sort()).toEqual(['m1', 'm2']);
    expect(new Set(alarmIds).size).toBe(3);
  });
  it('never mixes another vehicle records into the requested overview', () => {
    const v1 = buildVehicleOverview(fleet, 'v1')!;
    expect(v1.pendingAlarms.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(v1.pendingMaintenance.map((m) => m.id)).toEqual(['m1']);
    expect(v1.latestPosition?.id).toBe('pos2');
    expect(v1.vehicle.plate).toBe('SIM-001');
    const v2 = buildVehicleOverview(fleet, 'v2')!;
    expect(v2.pendingAlarms.map((a) => a.id)).toEqual(['a3']);
    expect(v2.latestPosition?.id).toBe('pos3');
  });
  it('resolves the terminal forward by terminalId and backwards by terminal.vehicleId', () => {
    const v1 = fleet.vehicles[0];
    const v2 = fleet.vehicles[1];
    expect(associatedTerminal(fleet, v1)?.id).toBe('t1');
    expect(associatedTerminal(fleet, v2)?.id).toBe('t9');
    const lone = snapshot({ terminals: [{ id: 't7', name: '反向绑定', serial: 'S7', vehicleId: 'v1', status: '在线', version: '1' }] });
    expect(associatedTerminal(lone, { id: 'v1', plate: 'SIM-X', terminalId: null })?.id).toBe('t7');
    expect(associatedTerminal(lone, { id: 'ghost', plate: 'SIM-Y', terminalId: null })).toBe(null);
  });
  it('resolves the associated staff only by this vehicle personId', () => {
    expect(associatedStaff(fleet, fleet.vehicles[0])?.id).toBe('p1');
    expect(associatedStaff(fleet, fleet.vehicles[1])?.id).toBe('p2');
    expect(associatedStaff(fleet, { id: 'v3', plate: 'SIM-003', personId: 'p999' })).toBe(null);
  });
  it('picks the latest position by time and returns null when the vehicle has none', () => {
    expect(latestPositionOf(fleet, 'v1')?.time).toBe('2026-10-23 09:30');
    expect(latestPositionOf(fleet, 'ghost')).toBe(null);
    expect(latestPositionOf(snapshot(), 'v1')).toBe(null);
  });
});

describe('vehicle overview boundaries', () => {
  it('returns null for missing data, empty id or unknown vehicle', () => {
    expect(buildVehicleOverview(null, 'v1')).toBe(null);
    expect(buildVehicleOverview(fleet, null)).toBe(null);
    expect(buildVehicleOverview(fleet, '')).toBe(null);
    expect(buildVehicleOverview(fleet, 'ghost')).toBe(null);
  });
  it('keeps empty associations empty instead of inventing data', () => {
    const data = snapshot({
      vehicles: [{ id: 'solo', plate: 'SIM-SOLO', name: '无关联车', model: '测试', status: '停驶' }]
    });
    const overview = buildVehicleOverview(data, 'solo')!;
    expect(overview.terminal).toBe(null);
    expect(overview.staff).toBe(null);
    expect(overview.latestPosition).toBe(null);
    expect(overview.pendingAlarms).toEqual([]);
    expect(overview.pendingMaintenance).toEqual([]);
    expect(overview.vehicle.plate).toBe('SIM-SOLO');
  });
  it('follows a refreshed snapshot without reusing stale rows or mutating source arrays', () => {
    const first = buildVehicleOverview(fleet, 'v1')!;
    expect(first.pendingAlarms.map((a) => a.id)).toEqual(['a2', 'a1']);
    const refreshed = snapshot({
      ...fleet,
      vehicles: [{ ...fleet.vehicles[0], plate: 'SIM-001改' }],
      alarms: fleet.alarms.filter((a) => a.id !== 'a2')
    });
    const second = buildVehicleOverview(refreshed, 'v1')!;
    expect(second.vehicle.plate).toBe('SIM-001改');
    expect(second.pendingAlarms.map((a) => a.id)).toEqual(['a1']);
    expect(fleet.alarms.map((a) => a.id)).toEqual(['a1', 'a2', 'a3', 'a4']);
    const removed = snapshot({ vehicles: fleet.vehicles.slice(1) });
    expect(buildVehicleOverview(removed, 'v1')).toBe(null);
  });
});
