import assert from 'node:assert/strict';
import test from 'node:test';
import { drivingTrace, globeAssignments, withConcurrency } from './drive.mjs';
import { fleetRegion, fleetRegions } from '../../workspace/src/components/sites/gbos/fleet-regions.ts';
import { OBSERVATION_REGIONS } from '../../globe/src/infrastructure/api/ops/observatory-demo.ts';

const time = new Date('2026-11-18T00:00:00Z');
const vehicle = { id: 'vehicle-a', longitude: 114.16, latitude: 22.31, speed: 26, soc: 74 };

test('100 辆按大屏的六个节点均匀分布，所有坐标回到自己所属的区域', () => {
  assert.deepEqual(fleetRegions, OBSERVATION_REGIONS.map(({ id, name, lon, lat }) => ({ id, name, lon, lat })));
  const vehicles = Array.from({ length: 100 }, (_, index) => ({ id: `sim-${index}`, name: `SIM-${index}` }));
  const assignments = globeAssignments(vehicles);
  const counts = new Map();
  for (const asset of vehicles) {
    const region = assignments.get(asset.id);
    const { point } = drivingTrace(asset, 'drive', true, region)(time, 'sample');
    assert.equal(fleetRegion(point.longitude, point.latitude)?.id, region.id);
    counts.set(region.id, (counts.get(region.id) ?? 0) + 1);
  }
  assert.deepEqual([...counts.values()].sort(), [16, 16, 17, 17, 17, 17]);
});

test('平稳行驶连续推进坐标，车速和 CAN 同步，单秒速度变化有上限', () => {
  const next = drivingTrace(vehicle, 'drive', true);
  let previous = vehicle;
  for (let tick = 0; tick < 60; tick++) {
    const { point, values } = next(new Date(+time + tick * 1000), `point-${tick}`);
    assert(Math.abs(point.speed - previous.speed) <= 2);
    const meters = 111_320 * Math.hypot(point.latitude - previous.latitude,
      (point.longitude - previous.longitude) * Math.cos(point.latitude * Math.PI / 180));
    assert(Math.abs(meters - (point.speed + previous.speed) / 7.2) < 0.03);
    assert.equal(values.get('车速'), point.speed);
    assert.equal(values.get('点火锁ON档开关状态'), 1);
    previous = point;
  }
});

test('怠速、停车不漂移，速度为零，ACC 区分工况', () => {
  for (const scenario of ['idle', 'parked']) {
    const next = drivingTrace(vehicle, scenario, true);
    for (let tick = 0; tick < 4; tick++) {
      const { point, values } = next(time, `point-${tick}`);
      assert.equal(point.longitude, vehicle.longitude);
      assert.equal(point.latitude, vehicle.latitude);
      assert.equal(point.speed, 0);
      assert.equal(point.accOn, scenario === 'idle');
      assert.equal(values.get('点火锁ON档开关状态'), Number(point.accOn));
    }
  }
});

test('并发槽位填满并复用，不在上一辆车结束前串行等待', async () => {
  const pending = [];
  const started = [];
  const running = withConcurrency([1, 2, 3, 4], 2, vehicleId => new Promise(resolve => {
    started.push(vehicleId);
    pending.push(resolve);
  }));
  assert.deepEqual(started, [1, 2]);
  pending[1]();
  await Promise.resolve();
  assert.deepEqual(started, [1, 2, 3]);
  pending[0]();
  await Promise.resolve();
  assert.deepEqual(started, [1, 2, 3, 4]);
  pending[2]();
  pending[3]();
  await running;
});
