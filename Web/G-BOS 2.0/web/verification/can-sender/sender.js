const element = id => document.getElementById(id);
const checked = () => [...element('vehicles').querySelectorAll('input:checked')];
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit',
  hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' });
let connected = false;
let timer;

async function api(path, input) {
  const response = await fetch(path, input ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  } : undefined);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function message(text, error = false) {
  element('status').textContent = text;
  element('status').classList.toggle('error', error);
}

function selected() {
  element('selected').textContent = `· 已选 ${checked().length} 辆 · 全部同时发送`;
  element('start').disabled = !checked().length || !element('protocol').value;
}

function running(active, stopping = false) {
  element('settings').disabled = active || !connected;
  element('refresh').disabled = active;
  element('stop').hidden = !active;
  element('stop').disabled = stopping;
}

function render(report) {
  if (!report) return;
  const totals = report.totals ?? Object.fromEntries(['sent', 'read', 'signals'].map(field => [
    field, report.results.reduce((sum, receipt) => sum + receipt[field], 0),
  ]));
  const latestCompleted = report.sampleRounds.findLast(round => round.ms !== null);
  const progress = (current, planned) => planned == null ? String(current) : `${current}/${planned}`;
  element('summary').textContent = `已发 ${progress(totals.sent, report.plannedFrames)} 帧 · 回读 ${totals.read} 帧 · 已验证 ${progress(totals.signals, report.plannedSignals)} 个信号` +
    ` · 发送端峰值并发 ${report.peakCanRequests}/${report.vehicles} · 采样 ${progress(report.sampledRounds ?? report.sampleRounds.length, report.rounds)} 轮` +
    (latestCompleted ? ` · 最近完成一轮 ${(latestCompleted.ms / 1000).toFixed(2)} 秒` : '') +
    (!report.finishedAt && report.sampleRounds.length ? ` · ${report.sampleRounds.filter(round=>round.ms===null).length} 轮待确认` : '') +
    (report.finishedAt ? ` · ${totals.locations} 个定位点 · 监控校验 ${totals.locationVehicles}/${report.vehicles} 辆` : '');
  element('empty').hidden = report.results.length > 0;
  element('rows').replaceChildren(...report.results.map(receipt => {
    const row = document.createElement('tr');
    const latest = receipt.track.at(-1);
    const outcome = receipt.issues.length ? '异常' : receipt.onlineConfirmed ? '通过 · ' + receipt.status :
      report.finishedAt ? '未完成或未确认在线' : report.phase === 'verifying' ? '正在回读' : '发送中';
    const position = latest ? `${latest.speed} km/h · ${latest.longitude.toFixed(5)}, ${latest.latitude.toFixed(5)}` : '—';
    for (const value of [receipt.region ? `${receipt.name} · ${receipt.region}` : receipt.name, receipt.sent, receipt.read, receipt.signals, position, outcome]) {
      row.insertCell().textContent = value;
    }
    if (receipt.sample || receipt.issues.length) {
      const details = document.createElement('details');
      const title = document.createElement('summary');
      title.textContent = '查看轨迹、帧与解码';
      const content = document.createElement('pre');
      content.textContent = [...receipt.issues.flatMap(issue => issue.messages),
        ...receipt.track.map(point => `${clock.format(new Date(point.recordedAt))}  ${point.speed} km/h  ${point.longitude}, ${point.latitude}`),
        ...(receipt.sample ? [
          receipt.sample.canId + '  ' + receipt.sample.dataHex,
          ...receipt.sample.decoded.map(signal => `${signal.name}：${signal.value ?? '空'} ${signal.unit ?? ''} ${signal.meaning ?? ''}`.trim()),
        ] : []),
      ].join('\n');
      details.append(title, content);
      row.lastElementChild.append(details);
    }
    return row;
  }));
}

async function poll() {
  clearTimeout(timer);
  try {
    const state = await api('/status');
    render(state.report);
    running(state.running, state.stopping);
    if (state.running) {
      message(state.report?.phase === 'verifying' ? '正在回读当前批次…' :
        state.report?.phase === 'recovering' ? `正在按原采集时间补发：已恢复 ${state.report.recovery.recovered} 批，剩余 ${state.report.recovery.pending} 批…` :
        state.report?.phase === 'draining' ? '正在等待当前批次入库确认…' :
        state.stopping ? '正在等待当前轮结束…' : '正在按同一采样秒向所选车辆安排发送…');
      timer = setTimeout(poll, 450);
    } else if (state.error) message(state.error, true);
    else if (state.report) message(state.report.stopped ? (state.report.passed ? '已停止，已发送数据验证通过。' : '已停止，请查看回执中的未通过项目。') :
      state.report.passed ? '发送、回读与在线验证均通过。' : '存在未通过项目，请查看下方回执。', !state.report.passed);
  } catch (error) {
    running(false);
    message(error.message, true);
  }
}

async function reconnect() {
  message('正在读取本机模拟协议和车辆…');
  try {
    const { protocols, vehicles } = await api('/fleet');
    element('protocol').replaceChildren(...protocols.map(protocol => new Option(protocol.name, protocol.id, false, protocol.preferred)));
    element('vehicles').replaceChildren(...vehicles.map((vehicle, index) => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = vehicle.id;
      box.checked = index === 0;
      label.append(box, vehicle.name);
      return label;
    }));
    connected = Boolean(protocols.length && vehicles.length);
    message(connected ? `已连接 · ${vehicles.length} 辆模拟车 · ${protocols.length} 个模拟协议` : '没有可使用的模拟车或协议。', !connected);
    selected();
    await poll();
  } catch (error) {
    connected = false;
    running(false);
    message(error.message, true);
  }
}

element('refresh').onclick = reconnect;
element('vehicles').onchange = selected;
element('protocol').onchange = selected;
element('continuous').onchange = () => { element('rounds').disabled = element('continuous').checked; };
for (const id of ['all', 'none']) element(id).onclick = () => {
  for (const box of element('vehicles').querySelectorAll('input')) box.checked = id === 'all';
  selected();
};
element('stop').onclick = async () => {
  try { await api('/stop', {}); await poll(); }
  catch (error) { message(error.message, true); }
};
element('config').onsubmit = async event => {
  event.preventDefault();
  const vehicles = checked().map(box => box.value);
  running(true);
  element('rows').replaceChildren();
  element('summary').textContent = '';
  element('empty').hidden = false;
  try {
    await api('/start', { vehicles, protocol: element('protocol').value, rounds: element('continuous').checked ? 'continuous' : element('rounds').value,
      scenario: element('scenario').value, location: element('location').value });
    await poll();
  } catch (error) {
    running(false);
    message(error.message, true);
  }
};

await reconnect();
