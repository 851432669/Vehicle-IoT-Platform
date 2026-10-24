import type { Row, Simulation } from '@/shared/gbos/catalog';

export interface VehicleOverview {
  vehicle: Row;
  terminal: Row | null;
  staff: Row | null;
  latestPosition: Row | null;
  pendingAlarms: Row[];
  pendingMaintenance: Row[];
}

const sameId = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);
const byTimeDesc = (a: Row, b: Row) => String(b.time ?? b.date ?? '').localeCompare(String(a.time ?? a.date ?? ''));

export function findVehicle(data: Simulation, vehicleId: string): Row | null {
  return data.vehicles.find((v) => sameId(v.id, vehicleId)) || null;
}

export function associatedTerminal(data: Simulation, vehicle: Row): Row | null {
  const forward = data.terminals.find((t) => sameId(t.id, vehicle.terminalId));
  if (forward) return forward;
  return data.terminals.find((t) => sameId(t.vehicleId, vehicle.id)) || null;
}

export function associatedStaff(data: Simulation, vehicle: Row): Row | null {
  return data.personnel.find((p) => sameId(p.id, vehicle.personId)) || null;
}

export function latestPositionOf(data: Simulation, vehicleId: string): Row | null {
  const points = data.positions.filter((p) => sameId(p.vehicleId, vehicleId));
  if (!points.length) return null;
  return points.reduce((latest, p) => (String(p.time ?? '') > String(latest.time ?? '') ? p : latest));
}

export function pendingAlarmsOf(data: Simulation, vehicleId: string): Row[] {
  return data.alarms
    .filter((a) => sameId(a.vehicleId, vehicleId) && a.status === '待确认')
    .sort(byTimeDesc);
}

export function pendingMaintenanceOf(data: Simulation, vehicleId: string): Row[] {
  return data.maintenance
    .filter((m) => sameId(m.vehicleId, vehicleId) && m.status === '待处理')
    .sort(byTimeDesc);
}

export function buildVehicleOverview(data: Simulation | null, vehicleId: string | null | undefined): VehicleOverview | null {
  if (!data || !vehicleId) return null;
  const vehicle = findVehicle(data, String(vehicleId));
  if (!vehicle) return null;
  return {
    vehicle,
    terminal: associatedTerminal(data, vehicle),
    staff: associatedStaff(data, vehicle),
    latestPosition: latestPositionOf(data, String(vehicleId)),
    pendingAlarms: pendingAlarmsOf(data, String(vehicleId)),
    pendingMaintenance: pendingMaintenanceOf(data, String(vehicleId))
  };
}
