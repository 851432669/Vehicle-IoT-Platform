import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { runSender } from './run.mjs';

test('每秒同时发出 100 辆，即使上一轮尚未处理完', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gbos-can-fleet-'));
  const output = join(directory, 'report.json');
  const vehicles = Array.from({ length: 100 }, (_, index) => ({ id: `sim-${index}`, name: `SIM-${index}` }));
  const collection = [{ 'CAN ID': '0x18FF0000', 通道号: 'CAN1', '上报间隔(ms)': 1000 }];
  const rules = [{ ...collection[0], 报文名称: '测试信号', 位长: 8, 起始位: 0, 分辨率: 1, 偏移量: 0 }];
  const stored = new Map();
  const positions = new Map();
  const times = new Set();
  let active = 0;
  let peak = 0;
  let overlapped = false;
  let firstSample;
  let rejectedCan;
  let rejectedGps;
  const overloaded = () => Object.assign(new Error('HTTP 503'), { retryable: true });
  const page = rows => ({ rows, total: rows.length });
  async function call(endpoint, body) {
    switch (endpoint) {
      case '/gbos2/monitor/query':
        return page(vehicles.map(vehicle => {
          const point = positions.get(vehicle.id);
          return point ? { ...vehicle, ...point, status: '行驶', receptionSource: 'SIMULATION', lastReceivedAt: point.recordedAt } : vehicle;
        }));
      case '/gbos2/protocols/version/query':
        return page([{ _id: 'test', 协议名称: 'TEST', 协议版本: 'V1', 适用范围: 'SIMULATION_ONLY' }]);
      case '/gbos2/protocols/resolution/query':
        return page(rules);
      case '/gbos2/protocols/collection/query':
        return page(collection);
      case '/gbos2/telemetry/can-frames': {
        peak = Math.max(peak, ++active);
        const [frame] = body;
        firstSample ??= frame.recordedAt;
        if (frame.recordedAt !== firstSample && active > 100) overlapped = true;
        times.add(frame.recordedAt);
        await delay(frame.recordedAt === firstSample ? 1300 : 5);
        active--;
        if (frame.vehicleId === 'sim-0' && frame.recordedAt !== firstSample) {
          if (!rejectedCan) { rejectedCan = body; throw overloaded(); }
          assert.deepEqual(body, rejectedCan);
        }
        const raw = parseInt(frame.dataHex.slice(0, 2), 16);
        const rows = stored.get(frame.vehicleId) ?? [];
        rows.push({
          _id: frame.eventKey, vehicle_id: frame.vehicleId, protocol_id: frame.protocolId,
          can_id: Number(frame.canId), channel: frame.channel, data_hex: frame.dataHex,
          source: frame.source, recorded_at: frame.recordedAt, received_at: frame.recordedAt,
          decoded: [{ name: '测试信号', raw, value: raw, quality: 'VALID' }],
        });
        stored.set(frame.vehicleId, rows);
        return 1;
      }
      case '/gbos2/telemetry/ingest':
        if (body[0].recordedAt === firstSample) {
          if (!rejectedGps) { rejectedGps = body; throw overloaded(); }
          assert.deepEqual(body, rejectedGps);
        }
        for (const point of body) {
          if (!positions.has(point.vehicleId) || point.recordedAt > positions.get(point.vehicleId).recordedAt)
            positions.set(point.vehicleId, point);
        }
        return body.length;
      case '/gbos2/telemetry/can-frames/query':
        return page(stored.get(body.filters.vehicleId) ?? []);
      default:
        throw new Error(`Unexpected endpoint: ${endpoint}`);
    }
  }
  try {
    const result = await runSender({ all: true, execute: true, rounds: 2, 'protocol-id': 'test', call, output });
    assert.equal(peak, 200);
    assert(overlapped);
    assert.deepEqual(result.sampleRounds.map(round => round.peakCanRequests), [100, 100]);
    const [first, second] = [...times];
    assert.equal(Date.parse(second) - Date.parse(first), 1000);
    assert.equal(result.totals.verifiedFrames, 200);
    assert.equal(result.totals.acceptedFacts, 200);
    assert.deepEqual(result.recovery, { pending: 0, recovered: 2, failed: 0 });
    assert.equal(result.passed, true);
  } finally {
    await rm(output, { force: true });
    await rmdir(directory);
  }
});
