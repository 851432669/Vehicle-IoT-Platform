import assert from 'node:assert/strict';
import test from 'node:test';
import { catalog, verifyFrame } from './verify.mjs';

const collection = [{ 'CAN ID': '0x18FF0000', 通道号: '1' }];
const rule = { ...collection[0], 报文名称: '电流', 起始位: 0, 位长: 16, 分辨率: '0.1', 偏移量: '-2000' };
const sent = { vehicleId: 'sim-1', protocolId: 'v1', source: 'SIMULATION', canId: '0x18FF0000', channel: '1', dataHex: '1f4e' };
const stored = {
  vehicle_id: 'sim-1', protocol_id: 'v1', source: 'SIMULATION', can_id: 0x18FF0000, channel: '1', data_hex: '1F4E',
  decoded: [{ name: '电流', raw: '19999', value: '-0.1', quality: 'VALID' }],
};

test('使用十进制精确验证跨字节取值与偏移，允许科学计数法', () => {
  assert.deepEqual(verifyFrame(sent, stored, [rule]), { signals: 1, issues: [] });
  const changed = value => ({ ...stored, decoded: [{ ...stored.decoded[0], value }] });
  assert.equal(verifyFrame(sent, changed('-1e-1'), [rule]).signals, 1);
  assert.equal(verifyFrame(sent, changed('-0.10001'), [rule]).signals, 0);
});

test('有效零值通过，空值、缺字段、错误质量、重复字段都失败', () => {
  const zero = { ...stored, data_hex: '0000', decoded: [{ name: '电流', raw: '0', value: '0', quality: 'VALID' }] };
  const verify = row => verifyFrame({ ...sent, dataHex: '0000' }, row, [{ ...rule, 偏移量: 0 }]);
  assert.deepEqual(verify(zero), { signals: 1, issues: [] });
  for (const value of [null, '', ' ', undefined]) assert.equal(verify({ ...zero, decoded: [{ ...zero.decoded[0], value }] }).signals, 0);
  assert.equal(verify({ ...zero, decoded: [] }).signals, 0);
  assert.equal(verify({ ...zero, decoded: [{ ...zero.decoded[0], quality: 'INVALID' }] }).signals, 0);
  assert.notEqual(verify({ ...zero, decoded: [...zero.decoded, ...zero.decoded] }).issues.length, 0);
});

test('缺帧、回错车辆或原始报文变化均报告失败', () => {
  assert.notEqual(verifyFrame(sent, undefined, [rule]).issues.length, 0);
  assert.notEqual(verifyFrame(sent, { ...stored, vehicle_id: 'sim-2' }, [rule]).issues.length, 0);
  assert.notEqual(verifyFrame(sent, { ...stored, data_hex: '0000' }, [rule]).issues.length, 0);
});

test('采集帧没有信号、存在未采集信号或重复名称时拒绝发送', () => {
  assert.equal(catalog([rule], collection).size, 1);
  assert.throws(() => catalog([rule], [...collection, { ...collection[0], 通道号: '2' }]), /没有可解析信号/);
  assert.throws(() => catalog([rule, { ...rule, 通道号: '2' }], collection), /未纳入采集/);
  assert.throws(() => catalog([rule, rule], collection), /缺失或重复/);
});
