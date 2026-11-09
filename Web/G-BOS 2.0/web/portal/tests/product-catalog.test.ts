import { describe, expect, it } from 'vitest';
import { searchVehicles, vehicleCategories, normalizeSearch, findVehicle, relatedVehicles } from '../src/application/gbos/product-catalog';

describe('public vehicle discovery', () => {
  it('merges passenger and bus navigation without dropping bus models',()=>{expect(vehicleCategories.map(c=>c.id)).toEqual(['commercial','bus']);expect(searchVehicles('', 'bus').length).toBeGreaterThan(0);});
  it('supports Chinese terms, English terms and multi-word case-insensitive searches', () => {
    expect(searchVehicles('  物流  ').map((v) => v.id)).toEqual(['electric-van']);
    expect(searchVehicles('HyDrOgEn BUS').map((v) => v.id)).toEqual(['hydrogen-minibus', 'hydrogen-bus']);
    expect(searchVehicles('电巴').map((v) => v.id)).toEqual(['electric-bus']);
  });
  it('combines category and query without inventing passenger products', () => {
    expect(searchVehicles('氢动力', 'bus').map((v) => v.id)).toEqual(['hydrogen-minibus', 'hydrogen-bus']);
    expect(searchVehicles('氢动力', 'commercial').map((v) => v.id)).toEqual(['hydrogen-truck']);
    expect(searchVehicles('', 'passenger')).toEqual([]);
    expect(searchVehicles('不存在的产品')).toEqual([]);
  });
  it('handles malformed URL values and bounds user input', () => {
    expect(normalizeSearch(['氢动力'])).toBe('');
    expect(normalizeSearch('ＢＵＳ')).toBe('BUS');
    expect(normalizeSearch('车'.repeat(100))).toHaveLength(64);
  });
  it('keeps recommendations in the same family and unknown detail IDs explicit', () => {
    const bus = findVehicle('electric-bus')!;
    expect(relatedVehicles(bus).every((v) => v.category === 'bus' && v.id !== bus.id)).toBe(true);
    expect(findVehicle('not-a-verified-model')).toBeUndefined();
  });
});
