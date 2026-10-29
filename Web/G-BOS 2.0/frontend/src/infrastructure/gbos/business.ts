import { apiRequest } from './auth';
import type { UpdateVehicle } from '@/shared/gbos/business';
import type {
  VehiclePage,
  Vehicle,
  CreateVehicle,
  Terminal,
  CreateTerminal,
  BindTerminal,
  Alarm,
  HandleAlarm,
} from '@/shared/gbos/business';
// 路径、方法及字段逐项对齐2.0 Controller；不调用旧模拟API。
export const businessApi = {
  vehicles: (page: number, pageSize: number, keyword = '', energyType = '') =>
    apiRequest<VehiclePage>(
      `/gbos2/fleet/vehicles?page=${page}&pageSize=${pageSize}${keyword ? '&keyword=' + encodeURIComponent(keyword) : ''}${energyType ? '&energyType=' + encodeURIComponent(energyType) : ''}`,
    ),
  vehicle: (id: string) => apiRequest<Vehicle>(`/gbos2/fleet/vehicles/${encodeURIComponent(id)}`),
  updateVehicle: (id: string, input: UpdateVehicle) => apiRequest<Vehicle>(`/gbos2/fleet/vehicles/${encodeURIComponent(id)}`, 'PUT', input),
  deleteVehicle: (id: string, version: number) =>
    apiRequest<void>(`/gbos2/fleet/vehicles/${encodeURIComponent(id)}?expectedVersion=${version}`, 'DELETE'),
  importVehicles: (rows: CreateVehicle[]) => apiRequest<Vehicle[]>('/gbos2/fleet/vehicles/import', 'POST', { rows }),
  exportVehicles: (keyword: string, energyType: string) =>
    apiRequest<Vehicle[]>(
      `/gbos2/fleet/vehicles/export?keyword=${encodeURIComponent(keyword)}&energyType=${encodeURIComponent(energyType)}`,
    ),
  createVehicle: (input: CreateVehicle) => apiRequest<Vehicle>('/gbos2/fleet/vehicles', 'POST', input),
  createTerminal: (input: CreateTerminal) => apiRequest<Terminal>('/gbos2/fleet/terminals', 'POST', input),
  bindTerminal: (input: BindTerminal) => apiRequest<string>('/gbos2/fleet/bindings', 'POST', input),
  alarm: (id: string) => apiRequest<Alarm>(`/gbos2/alarms/${encodeURIComponent(id)}`),
  handleAlarm: (id: string, input: HandleAlarm) => apiRequest<Alarm>(`/gbos2/alarms/${encodeURIComponent(id)}/handling`, 'POST', input),
};
