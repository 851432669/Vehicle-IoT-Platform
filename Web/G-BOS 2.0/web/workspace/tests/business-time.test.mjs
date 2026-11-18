import assert from 'node:assert/strict';
import test from 'node:test';
import { beijingDate, beijingInputTime, displayTimestamp } from '../src/components/sites/gbos/beijing-time.ts';

test('ISO 时间按北京时间过日和去掉毫秒、时区文字', () => {
  assert.equal(beijingDate(new Date('2026-11-17T16:00:00Z')), '2026-11-18');
  assert.equal(displayTimestamp('2026-11-18T02:29:02.700Z'), '2026-11-18 10:29:02');
  assert.equal(displayTimestamp('2026-11-18T04:29:02+02:00'), '2026-11-18 10:29:02');
  assert.equal(displayTimestamp('2026-11-18 10:29:02'), '2026-11-18 10:29:02');
  assert.equal(displayTimestamp('2026-11-18'), '2026-11-18');
  assert.equal(displayTimestamp(42), 42);
  assert.equal(new Date(beijingInputTime('2026-11-18T10:29:02')).toISOString(), '2026-11-18T02:29:02.000Z');
});
