import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { simulationFrames } from '../../workspace/src/components/sites/gbos/protocol/can-simulator.ts';
import { catalog, frameKey, verifyFrame } from './verify.mjs';
import { drivingTrace, globeAssignments, scenarios, withConcurrency } from './drive.mjs';

const monitor = '/gbos2/monitor/query';
const reception = '/gbos2/telemetry/can-frames';
const positioning = '/gbos2/telemetry/ingest';
const protocolName = 'WSD5351R1EV-256390001';
const protocolVersion = 'V0.1';
const sampleInterval = 1_000;
const pageSize = 200;
const readbackConcurrency = 4;
const rollingWindowRounds = 20;
const counters = ['sent', 'read', 'verifiedFrames', 'signals', 'acceptedFacts'];

function integer(value, min, max, name) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${name} 必须是 ${min}–${max} 的整数。`);
  return number;
}

export async function connection(options) {
  const base = new URL(options.base ?? (options['via-web'] ? 'http://127.0.0.1:5175' : 'http://127.0.0.1:8084'));
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) || base.protocol !== 'http:' ||
      base.pathname !== '/' || base.search || base.hash || base.username || base.password) {
    throw new Error('请指定本机 HTTP 地址，例如 http://127.0.0.1:8084。');
  }
  const session = options['session-file'] ? JSON.parse(await readFile(options['session-file'], 'utf8')) : {};
  const token = options.token ?? session.token ?? process.env.GBOS_CAN_TOKEN;
  const clientId = session.clientId ?? process.env.GBOS2_CLIENT_ID;
  if (!token) throw new Error('请提供本地登录会话：--session-file 或 GBOS_CAN_TOKEN。');
  const headers = {
    'content-type': 'application/json', 'content-language': 'zh_CN',
    ...(options['via-web'] ? { cookie: `gbos2-session=${token}` } : { authorization: `Bearer ${token}`, ...(clientId ? { clientid: clientId } : {}) }),
  };
  const prefix = options['via-web'] ? '/api/gbos' : '';
  return async (endpoint, payload) => {
    let response;
    try {
      response = await fetch(base.origin + prefix + endpoint, {
        method: 'POST', headers, body: JSON.stringify(payload), redirect: 'error',
        signal: AbortSignal.timeout([reception, positioning].includes(endpoint) ? 60_000 : 15_000),
      });
    } catch {
      throw Object.assign(new Error(`${endpoint} 连接失败或超时；写入状态需查回执。`), { retryable: true });
    }
    const result = await response.json().catch(() => null);
    if ([401, 403].includes(response.status) || [401, 403].includes(Number(result?.code))) {
      throw new Error('本地会话已过期或没有权限，请重新登录并使用拥有模拟接收权限的账号。');
    }
    if (!response.ok || result?.code !== 200) {
      const error = new Error(`${endpoint} 请求失败（HTTP ${response.status}，业务码 ${result?.code ?? '未知'}）：${result?.msg ?? result?.message ?? ''}`);
      throw Object.assign(error, { retryable: [429,502,503,504].includes(response.status) });
    }
    return result.data;
  };
}

async function all(call, endpoint, filters = {}) {
  const rows = [];
  for (let page = 1; ; page++) {
    const result = await call(endpoint, { page, pageSize, filters });
    rows.push(...result.rows);
    if (rows.length >= result.total || result.rows.length === 0) return rows;
  }
}

function simulatedVehicles(rows) {
  return rows.filter(row => /^SIM-/i.test(row.name ?? ''));
}

export async function fleet(call) {
  const [versions, rows] = await Promise.all([all(call, '/gbos2/protocols/version/query'), all(call, monitor)]);
  return {
    protocols: versions.filter(row => row.适用范围 === 'SIMULATION_ONLY').map(row => ({
      id: row._id, name: row.协议名称 + ' ' + row.协议版本,
      preferred: row.协议名称 === protocolName && row.协议版本 === protocolVersion,
    })),
    vehicles: simulatedVehicles(rows).map(({ id, name, status }) => ({ id, name, status })),
  };
}

function selectVehicles(rows, options) {
  const simulated = simulatedVehicles(rows);
  if (!simulated.length) throw new Error('当前账号下没有车牌以 SIM- 开头的模拟车。');
  if (options.all) return simulated;
  if (options.vehicle) {
    return [...new Set(options.vehicle.map(name => {
      const matches = simulated.filter(row => row.id === name || row.name === name);
      if (matches.length !== 1) throw new Error(`无法唯一找到有权访问的模拟车：${name}`);
      return matches[0];
    }))];
  }
  return simulated.slice(0, integer(options.vehicles ?? 1, 1, simulated.length, '--vehicles'));
}

async function readback(call, frames) {
  const keys = new Set(frames.map(frame => frame.eventKey));
  const rows = new Map();
  const { vehicleId, protocolId } = frames[0];
  for (let page = 1; page <= Math.ceil(frames.length / pageSize) + 2; page++) {
    const data = await call(reception + '/query', { page, pageSize, filters: { vehicleId, protocolId } });
    for (const row of data.rows) {
      if (keys.has(row._id)) rows.set(row._id, row);
    }
    if (rows.size === keys.size || page * pageSize >= data.total || data.rows.length === 0) break;
  }
  return rows;
}

async function verifySent(call, frames, definitions, receipt, verifyMotion) {
  if (!frames.length) return;
  const stored = await readback(call, frames);
  const track = new Map(receipt.track.map(point => [point.recordedAt, point]));
  receipt.read += stored.size;
  for (const frame of frames) {
    const rules = definitions.get(frameKey(frame.canId, frame.channel));
    const row = stored.get(frame.eventKey);
    const { signals, issues } = verifyFrame(frame, row, rules);
    const point = track.get(frame.recordedAt);
    if (row && Date.parse(row.recorded_at) !== Date.parse(frame.recordedAt)) issues.push('采集时间与发送时不一致');
    const speed = verifyMotion && row?.decoded?.find(signal => signal.name === '车速');
    if (speed && point && Number(speed.value) !== point.speed) issues.push('CAN 解码车速与同秒定位速度不一致');
    receipt.signals += signals;
    if (issues.length) receipt.issues.push({ eventKey: frame.eventKey, canId: frame.canId, messages: issues });
    else receipt.verifiedFrames++;
    if (row) {
      receipt.lastReceivedAt = Math.max(receipt.lastReceivedAt, Date.parse(row.received_at) || 0);
      receipt.sample ??= { eventKey: frame.eventKey, canId: frame.canId, dataHex: frame.dataHex, decoded: row.decoded };
    }
  }
}

async function main() {
  const { values: options } = parseArgs({ options: {
    help: { type: 'boolean' }, base: { type: 'string' }, 'session-file': { type: 'string' }, 'via-web': { type: 'boolean' },
    'protocol-id': { type: 'string' }, vehicles: { type: 'string' }, all: { type: 'boolean' }, vehicle: { type: 'string', multiple: true },
    rounds: { type: 'string' }, scenario: { type: 'string' }, location: { type: 'string' }, execute: { type: 'boolean' }, output: { type: 'string' },
  } });
  if (options.help) {
    console.log('Node 24+ | --session-file <私有会话.json> [--via-web] [--base <本机地址>] [--vehicles N | --all | --vehicle <车牌或ID>] [--rounds 正整数|continuous] [--scenario drive|idle|parked] [--location globe|current] [--protocol-id <ID>] [--output <报告.json>] [--execute]');
    return;
  }
  let stop = false;
  const stopSampling = () => { stop = true; console.log('停止新增采样，正在处理已发送的批次。'); };
  process.once('SIGINT', stopSampling);
  const report = await runSender(options, data => {
    if (data.finishedAt) {
      console.log(`发送 ${data.totals.sent} 帧，回读 ${data.totals.read} 帧；通过帧 ${data.totals.verifiedFrames}，通过信号 ${data.totals.signals}；在线 ${data.totals.onlineVehicles}/${data.vehicles} 辆。${data.passed ? '验证通过。' : '验证未通过，请查看报告。'}`);
    } else if (!data.results.length) {
      console.log(`${data.protocol} | ${data.vehicles} 辆 · ${data.rounds === null ? '持续采样' : data.rounds+' 轮'} | ${data.execute ? '发送并验证' : '预览（不写数据库）'}`);
      console.log('报告：' + data.output);
    } else if (data.phase === 'sending') {
      const last = data.sampleRounds.at(-1);
      if (last) console.log(`采样 ${data.sampledRounds ?? data.sampleRounds.length}${data.rounds === null ? '' : '/'+data.rounds} 轮，CAN 峰值并发 ${last.peakCanRequests}/${data.vehicles}，待入库确认 ${data.pendingRounds} 轮`);
    } else if (data.phase === 'draining') {
      console.log('采样已结束，等待已发送的数据完成入库。');
    } else if (data.phase === 'recovering') {
      console.log(`补发未确认批次：已恢复 ${data.recovery.recovered}，待补发 ${data.recovery.pending}。`);
    } else if (data.phase === 'verifying') {
      console.log('发送已结束，正在逐帧回读验证。');
    }
  }, () => stop).finally(() => process.removeListener('SIGINT', stopSampling));
  if (report.execute && !report.passed) process.exitCode = 1;
}

export async function runSender(options, onUpdate = () => {}, shouldStop = () => false) {
  if ([options.all, options.vehicles, options.vehicle].filter(Boolean).length > 1) throw new Error('只可选用一种车辆选择方式。');
  const rounds = options.rounds === 'continuous' ? null : integer(options.rounds ?? 5, 1, Number.MAX_SAFE_INTEGER, '每车采样轮数');
  const scenario = options.scenario ?? 'drive';
  if (!scenarios.has(scenario)) throw new Error('请选择平稳行驶、怠速或停车。');
  const location = options.location ?? 'globe';
  if (!['globe', 'current'].includes(location)) throw new Error('请选择地球星环分布或车辆当前位置。');
  const call = options.call ?? await connection(options);
  const versions = await all(call, '/gbos2/protocols/version/query', options['protocol-id'] ? {} : { 协议名称: protocolName });
  const matches = versions.filter(row => options['protocol-id'] ? row._id === options['protocol-id'] :
    row.协议名称 === protocolName && row.协议版本 === protocolVersion);
  if (matches.length !== 1 || matches[0].适用范围 !== 'SIMULATION_ONLY') throw new Error('找不到唯一的仅模拟协议，请检查协议导入或指定 --protocol-id。');
  const protocolId = matches[0]._id;
  const filters = { protocolId };
  const [rules, collection, monitorRows] = await Promise.all([
    all(call, '/gbos2/protocols/resolution/query', filters), all(call, '/gbos2/protocols/collection/query', filters), all(call, monitor),
  ]);
  const vehicles = selectVehicles(monitorRows, options);
  const definitions = catalog(rules, collection);
  const runId = randomUUID();
  const currentProtocol = matches[0].协议名称 === protocolName && matches[0].协议版本 === protocolVersion;
  const regions = location === 'globe' ? globeAssignments(simulatedVehicles(monitorRows)) : new Map();
  const traces = vehicles.map(vehicle => drivingTrace(vehicle, scenario, currentProtocol, regions.get(vehicle.id)));
  const preview = drivingTrace(vehicles[0], scenario, currentProtocol, regions.get(vehicles[0].id))(new Date(), 'preview');
  simulationFrames(rules, collection, vehicles[0].id, protocolId, runId, 0, new Date(), preview.values);
  const report = {
    runId, protocol: `${matches[0].协议名称} ${matches[0].协议版本}`, protocolId, rounds, scenario, location,
    vehicles: vehicles.length, framesPerVehiclePerRound: collection.length, signalsPerVehiclePerRound: rules.length,
    plannedFrames: rounds === null ? null : vehicles.length * rounds * collection.length,
    plannedSignals: rounds === null ? null : vehicles.length * rounds * rules.length,
    execute: Boolean(options.execute), startedAt: new Date().toISOString(), results: [], sampleRounds: [], peakCanRequests: 0,
    recovery: { pending: 0, recovered: 0, failed: 0 },
  };
  const output = resolve(options.output ?? `.local/can-sender/${runId}.json`);
  report.output = output;
  const plan = { vehicles, regions, traces, definitions, call, rules, collection, protocolId, currentProtocol };
  if (!report.execute || (rounds !== null && rounds <= 60)) return runWindow(plan, report, onUpdate, shouldStop);
  return runRolling(plan, report, onUpdate, shouldStop);
}

async function runWindow(plan, report, onUpdate, shouldStop) {
  const { vehicles, regions, traces, definitions, call, rules, collection, protocolId, currentProtocol } = plan;
  const { output, rounds, runId } = report;
  await mkdir(dirname(output), { recursive: true });
  const save = async () => {
    await writeFile(output, JSON.stringify(report, null, 2) + '\n');
    onUpdate(report);
  };
  await save();
  if (!report.execute) return report;

  const attempted = vehicles.map(() => []);
  const receipts = vehicles.map(vehicle => ({
    vehicleId: vehicle.id, name: vehicle.name, region: regions.get(vehicle.id)?.name, sent: 0, read: 0, verifiedFrames: 0, signals: 0,
    acceptedFacts: 0, lastReceivedAt: 0, track: [], issues: [],
  }));
  const inflightRounds = [];
  const retryQueue = new Map();
  function noteFailure(at, receipts, send, error) {
    if (error.retryable) {
      const pending = retryQueue.get(at) ?? [];
      pending.push({ receipts, send, error });
      retryQueue.set(at, pending);
      report.recovery.pending++;
    } else {
      for (const receipt of receipts) receipt.issues.push({ at, messages: [error.message] });
    }
  }
  try {
    report.results = receipts;
    report.phase = 'sending';
    const now = Date.now();
    const firstSecond = Math.floor(now / sampleInterval) * sampleInterval + sampleInterval;
    const firstDue = performance.now() + firstSecond - now;
    for (let tick = 0; tick < rounds && !shouldStop(); tick++) {
      const due = firstDue + tick * sampleInterval;
      await delay(Math.max(0, Math.ceil(due - performance.now())));
      if (shouldStop()) break;
      const at = new Date(firstSecond + tick * sampleInterval);
      const batches = receipts.map((receipt, index) => {
        const run = `${runId}:${index}`;
        const { point, values } = traces[index](at, `gps:${run}:${tick}`);
        const frames = simulationFrames(rules, collection, receipt.vehicleId, protocolId, run, tick, at, values);
        return { receipt, index, point, frames };
      });
      let inFlight = 0;
      let peakCanRequests = 0;
      let lastCanSettled = 0;
      const firstDispatch = performance.now();
      const round = { at: at.toISOString(), lagMs: Math.max(0, Math.round(firstDispatch - due)),
        dispatchedAt: new Date().toISOString(), peakCanRequests: 0, dispatchMs: 0, canMs: null, ms: null };
      const pending = batches.map(async ({ receipt, index, frames }) => {
        const send = async () => {
          const accepted = await call(reception, frames);
          receipt.acceptedFacts += accepted;
        };
        try {
          receipt.sent += frames.length;
          attempted[index].push(...frames);
          peakCanRequests = Math.max(peakCanRequests, ++inFlight);
          try {
            await send();
          } finally {
            inFlight--;
            lastCanSettled = performance.now();
          }
        } catch (error) {
          noteFailure(round.at, [receipt], send, error);
        }
      });
      round.dispatchMs = Math.round(performance.now() - firstDispatch);
      round.peakCanRequests = peakCanRequests;
      report.peakCanRequests = Math.max(report.peakCanRequests, peakCanRequests);
      report.sampleRounds.push(round);
      const locations = [];
      for (let offset = 0; offset < batches.length; offset += 1000) {
        const batch = batches.slice(offset, offset + 1000);
        const send = async (replay = false) => {
          const accepted = await call(positioning, batch.map(item => item.point));
          if (!(Number.isInteger(accepted) && accepted >= 0 && accepted <= batch.length &&
            (replay || accepted === batch.length))) throw new Error('模拟定位入库回执数量不符。');
          for (const { receipt, point: { signals: _signals, ...position } } of batch) receipt.track.push(position);
        };
        locations.push((async () => {
          try {
            await send();
          } catch (error) {
            noteFailure(round.at, batch.map(item=>item.receipt), send, error);
          }
        })());
      }
      inflightRounds.push(Promise.all([...pending, ...locations]).then(() => {
        round.canMs = Math.round(lastCanSettled - firstDispatch);
        round.ms = Math.round(performance.now() - due);
      }));
      report.pendingRounds = report.sampleRounds.filter(sample => sample.ms === null).length;
      onUpdate(report);
    }
    report.phase = 'draining';
    onUpdate(report);
    await Promise.all(inflightRounds);
    report.pendingRounds = 0;
    if (retryQueue.size) {
      report.phase = 'recovering';
      onUpdate(report);
      for (const [at, entries] of [...retryQueue.entries()].sort(([left],[right])=>left.localeCompare(right))) {
        await Promise.all(entries.map(async entry => {
          let failure = entry.error;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              if (attempt) await delay(attempt * 500);
              await entry.send(true);
              report.recovery.recovered++;
              return;
            } catch (error) {
              failure = error;
              if (!error.retryable) break;
            }
          }
          report.recovery.failed++;
          for (const receipt of entry.receipts) receipt.issues.push({ at, messages: [failure.message] });
        }));
        report.recovery.pending -= entries.length;
        onUpdate(report);
      }
    }
    for (const receipt of receipts) receipt.track.sort((left, right) => left.recordedAt.localeCompare(right.recordedAt));
    report.phase = 'verifying';
    await save();
    await withConcurrency(receipts, readbackConcurrency, async (receipt, index) => {
      try {
        await verifySent(call, attempted[index], definitions, receipt, currentProtocol);
      } catch (error) {
        receipt.issues.push({ messages: [error.message] });
      }
    });
    const monitored = new Map((await all(call, monitor)).map(row => [row.id, row]));
    for (const receipt of report.results) {
      const row = monitored.get(receipt.vehicleId);
      receipt.status = row?.status ?? '未知';
      receipt.onlineConfirmed = receipt.lastReceivedAt > 0 && ['在线', '行驶', 'ACC开'].includes(receipt.status) &&
        row?.receptionSource === 'SIMULATION' && Date.parse(row.lastReceivedAt) >= receipt.lastReceivedAt;
      const last = receipt.track.at(-1);
      const expectedStatus = last?.speed > 0 ? '行驶' : last?.accOn ? 'ACC开' : '在线';
      receipt.locationConfirmed = Boolean(last && row && row.status === expectedStatus && Number(row.speed) === last.speed &&
        Math.abs(Number(row.longitude) - last.longitude) < 1e-7 &&
        Math.abs(Number(row.latitude) - last.latitude) < 1e-7 &&
        Date.parse(row.recordedAt) === Date.parse(last.recordedAt));
    }
  } finally {
    await Promise.all(inflightRounds);
    report.stopped = shouldStop();
    report.finishedAt = new Date().toISOString();
    report.phase = 'finished';
    report.totals = Object.fromEntries(counters.map(field => [field, report.results.reduce((sum, receipt) => sum + receipt[field], 0)]));
    report.totals.onlineVehicles = report.results.filter(receipt => receipt.onlineConfirmed).length;
    report.totals.locations = report.results.reduce((sum, receipt) => sum + receipt.track.length, 0);
    report.totals.locationVehicles = report.results.filter(receipt => receipt.locationConfirmed).length;
    const completedRounds = report.stopped ? report.sampleRounds.length : rounds;
    report.fullConcurrency = completedRounds > 0 && report.sampleRounds.length === completedRounds &&
      report.sampleRounds.every(round => round.peakCanRequests === vehicles.length);
    const expectedFrames = vehicles.length * completedRounds * collection.length;
    const expectedSignals = vehicles.length * completedRounds * rules.length;
    report.passed = report.fullConcurrency && report.totals.sent === expectedFrames && report.totals.read === expectedFrames &&
      report.totals.verifiedFrames === expectedFrames && report.totals.signals === expectedSignals &&
      report.totals.locations === vehicles.length * completedRounds && report.totals.locationVehicles === vehicles.length &&
      report.totals.onlineVehicles === vehicles.length && report.results.every(receipt => receipt.issues.length === 0);
    await save();
  }
  return report;
}

async function runRolling(plan, report, onUpdate, shouldStop) {
  const directory = report.output + '.windows';
  await mkdir(directory, { recursive: true });
  const previous = new Map();
  let completed = 0;
  let windows = 0;
  let recovered = 0;
  let failed = 0;
  let passed = true;
  let locations = 0;
  const resultsWith = (current) => current.results.map(row => {
    const old = previous.get(row.vehicleId);
    return { ...row, ...Object.fromEntries(counters.map(key => [key, (old?.[key] ?? 0) + row[key]])),
      track: [...(old?.track ?? []), ...row.track].slice(-20),
      issues: [...(old?.issues ?? []), ...row.issues].slice(-10) };
  });
  onUpdate(report);
  while (!shouldStop() && (report.rounds === null || completed < report.rounds)) {
    const count = report.rounds === null ? rollingWindowRounds : Math.min(rollingWindowRounds, report.rounds - completed);
    const current = { ...report, runId: randomUUID(), rounds: count, sampleRounds: [], results: [],
      plannedFrames: report.vehicles * count * report.framesPerVehiclePerRound,
      plannedSignals: report.vehicles * count * report.signalsPerVehiclePerRound,
      startedAt: new Date().toISOString(), output: join(directory, String(++windows).padStart(6, '0')+'.json'),
      recovery: { pending: 0, recovered: 0, failed: 0 }, peakCanRequests: 0, totals: undefined };
    await runWindow(plan, current, state => {
      if (!state.results.length || state.finishedAt) return;
      onUpdate({ ...report, phase: state.phase, sampleRounds: state.sampleRounds,
        sampledRounds: completed + state.sampleRounds.length, pendingRounds: state.pendingRounds,
        peakCanRequests: Math.max(report.peakCanRequests, state.peakCanRequests),
        recovery: { pending: state.recovery.pending, recovered: recovered + state.recovery.recovered, failed: failed + state.recovery.failed },
        results: resultsWith(state), totals: undefined });
    }, shouldStop);
    if (shouldStop() && !current.sampleRounds.length) break;
    const results = resultsWith(current);
    results.forEach(row => previous.set(row.vehicleId, row));
    completed += current.sampleRounds.length;
    recovered += current.recovery.recovered;
    failed += current.recovery.failed;
    locations += current.totals.locations;
    if (current.sampleRounds.length) passed &&= current.passed;
    report.sampleRounds = current.sampleRounds;
    report.sampledRounds = completed;
    report.results = results;
    report.windows = windows;
    report.peakCanRequests = Math.max(report.peakCanRequests, current.peakCanRequests);
    report.recovery = { pending: 0, recovered, failed };
    report.totals = Object.fromEntries(counters.map(field => [field, results.reduce((sum,row)=>sum+row[field],0)]));
    report.totals.locations = locations;
    report.totals.onlineVehicles = current.totals.onlineVehicles;
    report.totals.locationVehicles = current.totals.locationVehicles;
    await writeFile(report.output, JSON.stringify(report, null, 2) + '\n');
    if (!passed) break;
  }
  report.totals ??= { ...Object.fromEntries(counters.map(key=>[key,0])), locations:0, onlineVehicles:0, locationVehicles:0 };
  report.stopped = shouldStop();
  report.finishedAt = new Date().toISOString();
  report.phase = 'finished';
  report.passed = completed > 0 && passed && (report.stopped || completed === report.rounds);
  await writeFile(report.output, JSON.stringify(report, null, 2) + '\n');
  onUpdate(report);
  return report;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
