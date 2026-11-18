export function frameKey(canId, channel) {
  return `${BigInt(canId)}:${channel ?? ''}`;
}

export function catalog(rules, collection) {
  if (!rules.length || !collection.length) throw new Error('此协议没有完整的采集和解析规则。');
  const signalsByFrame = new Map();
  for (const frame of collection) {
    const key = frameKey(frame['CAN ID'], frame.通道号);
    if (signalsByFrame.has(key)) throw new Error(`采集规则重复：${key}`);
    signalsByFrame.set(key, []);
  }
  for (const rule of rules) {
    const key = frameKey(rule['CAN ID'], rule.通道号);
    const signals = signalsByFrame.get(key);
    if (!signals) throw new Error(`解析规则未纳入采集：${key}`);
    if (!String(rule.报文名称 ?? '').trim() || signals.some(signal => signal.报文名称 === rule.报文名称)) {
      throw new Error(`帧中的信号名称缺失或重复：${key}`);
    }
    signals.push(rule);
  }
  for (const [key, signals] of signalsByFrame) {
    if (!signals.length) throw new Error(`采集帧没有可解析信号：${key}`);
  }
  return signalsByFrame;
}

function decimal(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parts = String(value).trim().match(/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
  if (!parts || !(parts[2] || parts[3])) return null;
  const fraction = parts[3] ?? '';
  const places = fraction.length - Number(parts[4] ?? 0);
  return { coefficient: BigInt(parts[1] + parts[2] + fraction), places };
}

function equalValue(raw, rule, value) {
  const factor = decimal(rule.分辨率);
  const offset = decimal(rule.偏移量);
  const precision = Math.max(factor.places, offset.places, value.places);
  const scale = number => number.coefficient * 10n ** BigInt(precision - number.places);
  return raw * scale(factor) + scale(offset) === scale(value);
}

export function verifyFrame(sent, stored, rules) {
  const issues = [];
  if (!stored) return { signals: 0, issues: ['未从数据库回读到该帧'] };
  if (stored.vehicle_id !== sent.vehicleId || stored.protocol_id !== sent.protocolId ||
      stored.source !== sent.source || stored.channel !== sent.channel ||
      String(stored.can_id) !== String(Number(sent.canId)) ||
      stored.data_hex?.toLowerCase() !== sent.dataHex.toLowerCase()) {
    issues.push('车辆、协议、CAN ID、通道、来源或原始报文不一致');
  }
  const decoded = Array.isArray(stored.decoded) ? stored.decoded : [];
  const byName = new Map(decoded.map(signal => [signal?.name, signal]));
  if (decoded.length !== rules.length || byName.size !== decoded.length) issues.push('信号数量不符或有重复名称');
  const payload = BigInt('0x' + Buffer.from(sent.dataHex, 'hex').reverse().toString('hex'));
  let signals = 0;
  for (const rule of rules) {
    const signal = byName.get(rule.报文名称);
    const value = decimal(signal?.value);
    if (!signal || !/^\d+$/.test(String(signal.raw)) || !value) {
      issues.push(`${rule.报文名称}：缺少原始值或转换值`);
      continue;
    }
    const raw = (payload >> BigInt(rule.起始位)) & ((1n << BigInt(rule.位长)) - 1n);
    if (BigInt(signal.raw) !== raw || !equalValue(raw, rule, value) || signal.quality !== 'VALID') {
      issues.push(`${rule.报文名称}：原始值、转换值或质量标记不正确`);
      continue;
    }
    signals++;
  }
  return { signals, issues };
}
