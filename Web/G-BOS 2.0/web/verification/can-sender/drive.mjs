import { simulationRandom } from '../../workspace/src/components/sites/gbos/protocol/can-simulation-values.ts';
import { fleetRegions } from '../../workspace/src/components/sites/gbos/fleet-regions.ts';

export const scenarios = new Set(['drive', 'idle', 'parked']);
const defaultLocation = { longitude: 114.1694, latitude: 22.3193 };
const degrees = Math.PI / 180;
const round = (number, places) => Number(number.toFixed(places));

export function globeAssignments(vehicles) {
  return new Map([...vehicles].sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
    .map((vehicle, index) => [vehicle.id, fleetRegions[index % fleetRegions.length]]));
}

export function drivingTrace(vehicle, scenario, currentProtocol, region) {
  const random = simulationRandom(vehicle.id);
  const knownLocation = typeof vehicle.longitude === 'number' && typeof vehicle.latitude === 'number' &&
    Math.abs(vehicle.longitude) <= 180 && Math.abs(vehicle.latitude) <= 85 &&
    (vehicle.longitude !== 0 || vehicle.latitude !== 0) &&
    (!region || Math.hypot(vehicle.longitude - region.lon, vehicle.latitude - region.lat) < 0.12);
  let longitude = knownLocation ? vehicle.longitude : (region?.lon ?? defaultLocation.longitude) + (random() - 0.5) * 0.045;
  let latitude = knownLocation ? vehicle.latitude : (region?.lat ?? defaultLocation.latitude) + (random() - 0.5) * 0.045;
  const cruiseSpeed = 30 + Math.round(random() * 16);
  let speed = scenario === 'drive' ? Math.round(Math.max(0, Math.min(80, vehicle.speed ?? 0))) : 0;
  let mileage = 100000 + Math.round(random() * 50000);
  const accOn = scenario !== 'parked';
  const soc = typeof vehicle.soc === 'number' && vehicle.soc >= 0 && vehicle.soc <= 100 ? vehicle.soc : 70 + 8 * random();
  let heading = random() * 360;
  return (at, eventKey) => {
    const previous = speed;
    if (scenario === 'drive') {
      const target = cruiseSpeed + Math.round((random() - 0.5) * 6);
      speed += Math.max(-2, Math.min(2, target - speed));
      heading += (random() - 0.5) * 2;
      const meters = (previous + speed) / 7.2;
      latitude += meters * Math.cos(heading * degrees) / 111_320;
      longitude += meters * Math.sin(heading * degrees) / (111_320 * Math.cos(latitude * degrees));
      longitude = ((longitude + 540) % 360) - 180;
      mileage += meters / 1000;
    }
    const point = {
      eventKey, vehicleId: vehicle.id, recordedAt: at.toISOString(),
      longitude: round(longitude, 7), latitude: round(latitude, 7), speed,
      soc: round(soc, 1), mileage: round(mileage, 3), accOn, acOn: false, valid: true, drift: false, source: 'SIMULATION',
    };
    const values = new Map();
    if (currentProtocol) {
      for (const [name, value] of Object.entries({
        车速: speed, 点火锁ON档开关状态: Number(accOn), 驻车制动开关: Number(scenario !== 'drive'),
        制动开关状态: Number(speed < previous), 充电指示灯1: 0, 前乘客门打开状态: 0, 后乘客门打开状态: 0,
        加速踏板开度: speed > previous ? 20 : speed > 0 ? 12 : 0, 制动踏板开度: speed < previous ? 12 : 0,
        电池荷电状态: point.soc, 制动踏板指示灯: 1,
      })) values.set(name, value);
    }
    point.signals = { vehicleControlUnit: {
      '车辆的经度位置(deg)': point.longitude, '车辆的纬度位置(deg)': point.latitude, '车速(km/h)': speed,
    } };
    return { point, values };
  };
}

export async function withConcurrency(items, limit, operation) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await operation(items[index], index);
    }
  }));
}
