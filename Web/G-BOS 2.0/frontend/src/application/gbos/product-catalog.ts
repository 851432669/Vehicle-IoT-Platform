import { publicVehicles } from '@/infrastructure/gbos/vehicle-catalog';
import type { PublicVehicle, VehicleCategory } from '@/shared/gbos/vehicle-types';

export const vehicleCategories: { id: VehicleCategory; name: string; description: string }[] = [
  { id: 'passenger', name: '乘用车', description: '更多出行可能，车型资料更新中。' },
  { id: 'commercial', name: '商用车', description: '卡车、物流与专用车辆，让每一程各有所长。' },
  { id: 'bus', name: '客车', description: '纯电动与氢动力，连接日常客运。' }
];
export const vehicles = publicVehicles;
export function normalizeCategory(value: unknown): VehicleCategory | 'all' {
  return vehicleCategories.some((c) => c.id === value) ? (value as VehicleCategory) : 'all';
}
export function normalizeSearch(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim().slice(0, 64) : '';
}
export function searchVehicles(query = '', category: VehicleCategory | 'all' = 'all'): PublicVehicle[] {
  const terms = normalizeSearch(query).toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return publicVehicles.filter((vehicle) => {
    if (category !== 'all' && vehicle.category !== category) return false;
    const text = [vehicle.name, vehicle.english, vehicle.energy, vehicle.summary, ...vehicle.tags, ...vehicle.aliases].join(' ').toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}
export const findVehicle = (id: unknown) => publicVehicles.find((v) => v.id === id);
export const relatedVehicles = (vehicle: PublicVehicle) =>
  publicVehicles.filter((v) => v.category === vehicle.category && v.id !== vehicle.id).slice(0, 2);
