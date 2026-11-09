import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardContext } from '../src/context/DashboardContext';
import { MainStage } from '../src/components/Stage/MainStage';
import { GlobeStage } from './GlobeStage';
import { ObservatorySession, selectObservation, type ObservationState } from '@/application/services/observatory';
import { assessTraffic, updateTrafficAlert } from '@/application/services/traffic-alerts';
import { OBSERVATION_SITES, OBSERVATION_SCENARIOS, type ObservationScenario } from '@/infrastructure/api/ops/observatory-demo';

const session = new ObservatorySession();
const query = new URLSearchParams(location.search);
session.setSite(query.get('site') ?? 'all');
session.setWindow(Number(query.get('window') ?? 15));
session.setScenario((query.get('scenario') ?? 'normal') as ObservationScenario);
if (query.get('paused') === 'true') session.setPaused(true);
const fmt = (number: number | null, digits = 0) => (number === null ? '—' : number.toLocaleString('zh-CN', { maximumFractionDigits: digits }));
const time = (at: number) => new Date(at).toLocaleTimeString('zh-CN', { hour12: false });
function send(payload: object) {
  if (window.parent !== window) window.parent.postMessage(payload, '*');
}

function Spark({ values, color = 'var(--c-line)' }: { values: number[]; color?: string }) {
  const maximum = Math.max(1, ...values),
    minimum = Math.min(0, ...values),
    scale = Math.max(1, maximum - minimum);
  const d = values
    .map((value, index) => `${index ? 'L' : 'M'}${(index / Math.max(1, values.length - 1)) * 280} ${94 - ((value - minimum) / scale) * 80}`)
    .join(' ');
  return (
    <svg className="obs-spark" viewBox="0 0 280 100" preserveAspectRatio="none" role="img" aria-label="模拟历史请求吞吐趋势">
      <path d="M0 15H280M0 55H280M0 95H280" className="obs-chart-grid" />
      <path d={`${d} L280 100 L0 100Z`} fill={color} opacity=".08" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function OperationsPanels({
  state,
  view,
  history
}: {
  state: ObservationState;
  view: ReturnType<typeof selectObservation>;
  history: ReturnType<ObservatorySession['history']>;
}) {
  const [hostId, setHostId] = useState('edge-01');
  const host = view.hosts.find((host) => host.id === hostId) ?? view.hosts[0];
  const signal = assessTraffic(view);
  const events = history.slice(-6).reverse();
  return (
    <section className="panels obs-panels" aria-label="流量与服务器模拟指标">
      <article className="panel">
        <div className="ph">
          <h2>
            运维事件 <i>EVENT STREAM</i>
          </h2>
          <span>模拟</span>
        </div>
        <ol className="obs-events">
          {events.map((event, index) => (
            <li key={event.at}>
              <time>{time(event.at)}</time>
              <span className={`obs-event-dot ${signal.tone}`} />
              <div>
                <b>{signal.kind !== 'normal' ? signal.title : ['站点汇总更新', '运行指标采样', '区域分布更新'][index % 3]}</b>
                <small>{event.available ? `${fmt(event.qps)} req/s · ${view.sites.length} 个站点` : '无样本，业务状态待确认'}</small>
              </div>
            </li>
          ))}
        </ol>
        <div className="pf">仅汇总事件，不含URL或业务内容</div>
      </article>
      <article className="panel">
        <div className="ph">
          <h2>
            请求吞吐 <i>THROUGHPUT</i>
          </h2>
          <span>近 {state.minutes} 分钟</span>
        </div>
        <div className="obs-panel-number">
          {fmt(view.available ? view.qps : null, 1)}
          <small>req/s</small>
        </div>
        <Spark values={history.map((frame) => frame.qps)} />
        <div className="pf obs-between">
          <span>{time(history[0].at)}</span>
          <span>模拟历史 · 1分钟粒度</span>
          <span>{time(state.snapshot.at)}</span>
        </div>
      </article>
      <article className="panel">
        <div className="ph">
          <h2>
            响应质量 <i>RESPONSE QUALITY</i>
          </h2>
          <span>2 秒窗口</span>
        </div>
        <div className="obs-quality">
          <div>
            <span>P95 延迟</span>
            <strong>
              {fmt(view.p95Ms)}
              <small> ms</small>
            </strong>
          </div>
          <div>
            <span>平均耗时</span>
            <b>{fmt(view.meanMs)} ms</b>
          </div>
          <div>
            <span>HTTP 5xx</span>
            <b className={view.errors > 10 ? 'obs-error' : ''}>{fmt(view.errorPercent, 2)} %</b>
          </div>
        </div>
        <div className="obs-status-track">
          <i style={{ width: `${view.available ? 100 - (view.errorPercent ?? 0) : 0}%` }} />
        </div>
        <div className="pf">延迟由模拟直方图桶估算</div>
      </article>
      <article className="panel">
        <div className="ph">
          <h2>
            站点状态 <i>SITE STATUS</i>
          </h2>
          <span>{view.sites.length} 个</span>
        </div>
        <div className="obs-site-matrix">
          {state.snapshot.sites.map((site) => (
            <button
              key={site.id}
              className={state.siteId === site.id ? 'active' : ''}
              aria-pressed={state.siteId === site.id}
              onClick={() => session.setSite(state.siteId === site.id ? 'all' : site.id)}
            >
              <span className={`obs-led ${site.health}`} />
              <span>
                {site.name}
                <small>{site.hostId}</small>
              </span>
              <b>{site.health === 'unknown' ? '无数据' : `${fmt(site.requests / 2)} /s`}</b>
            </button>
          ))}
        </div>
        <div className="pf">点击筛选 · 网站与服务器分别统计</div>
      </article>
      <article className="panel obs-host-panel">
        <div className="ph">
          <h2>服务器性能</h2>
          <select aria-label="选择服务器" value={host?.id ?? ''} onChange={(event) => setHostId(event.target.value)}>
            {view.hosts.map((host) => (
              <option key={host.id} value={host.id}>
                {host.id}
              </option>
            ))}
          </select>
        </div>
        {host ? (
          <>
            <div className="obs-host-resources">
              {[
                ['CPU', host.cpu],
                ['内存', host.memory],
                ['磁盘', host.disk]
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <span>{label}</span>
                  <div>
                    <i style={{ width: `${value ?? 0}%` }} />
                  </div>
                  <b>{fmt(value as number | null)}%</b>
                </div>
              ))}
            </div>
            <div className="obs-host-io">
              <span>
                磁盘读/写{' '}
                <b>
                  {fmt(host.diskReadMB, 1)} / {fmt(host.diskWriteMB, 1)} MB/s
                </b>
              </span>
              <span>
                网络入/出{' '}
                <b>
                  {fmt(host.netInMB, 2)} / {fmt(host.netOutMB, 2)} MB/s
                </b>
              </span>
            </div>
            <div className="pf">{host.location} · 全部模拟</div>
          </>
        ) : (
          <p>当前没有关联节点</p>
        )}
      </article>
    </section>
  );
}

function TrafficApp() {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const view = useMemo(() => selectObservation(state.snapshot, state.siteId), [state.snapshot, state.siteId]);
  const history = useMemo(() => session.history(), [state]);
  const signal = useMemo(() => assessTraffic(view), [view]);
  const [alert, setAlert] = useState(() => updateTrafficAlert(null, signal, state.siteId, state.snapshot.tick));
  useEffect(() => {
    setAlert((previous) => updateTrafficAlert(previous, signal, state.siteId, state.snapshot.tick));
  }, [signal, state.siteId, state.snapshot.tick]);
  const [mode, setMode] = useState<'flow' | 'globe'>(query.get('view') === 'globe' ? 'globe' : 'flow');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [speed, setSpeed] = useState(1);
  const [reduced, setReduced] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [hoverHub, setHoverHub] = useState(-1);
  const [impacts, setImpacts] = useState([0, 0, 0]);
  const triggerHubImpact = useCallback((index: number) => {
    const at = session.getState().snapshot.tick * 2;
    setImpacts((values) => (values[index] === at ? values : values.map((value, i) => (i === index ? at : value))));
  }, []);
  const paused = state.paused || state.hidden || reduced || !view.available;
  const current = useRef({ state, theme, mode });
  current.current = { state, theme, mode };
  function navigate(next: 'flow' | 'globe') {
    setMode(next);
    send({ channel: 'traffic-workspace:navigate', target: next });
    if (window.parent === window) {
      const url = new URL(location.href);
      url.searchParams.set('view', next);
      window.history.replaceState(null, '', url);
    }
  }
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => setReduced(media.matches);
    const visibility = () => session.setHidden(document.hidden);
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.data?.channel !== 'traffic-workspace:command') return;
      const { action, value } = event.data;
      if (action === 'view' && ['flow', 'globe'].includes(value)) setMode(value);
      if (action === 'pause' && typeof value === 'boolean') session.setPaused(value);
    };
    const keys = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest('input,select,button,textarea')) return;
      if (event.code === 'Space') {
        event.preventDefault();
        session.setPaused(!session.getState().paused);
      }
    };
    preference();
    visibility();
    media.addEventListener('change', preference);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('message', receive);
    window.addEventListener('keydown', keys);
    const timer = setInterval(() => session.advance(), 2000);
    return () => {
      clearInterval(timer);
      media.removeEventListener('change', preference);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('message', receive);
      window.removeEventListener('keydown', keys);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    send({
      channel: 'traffic-workspace:state',
      site: state.siteId,
      minutes: state.minutes,
      scenario: state.scenario,
      paused: state.paused,
      view: mode
    });
    if (window.parent === window) {
      const url = new URL(location.href);
      url.searchParams.set('view', mode);
      url.searchParams.set('site', state.siteId);
      url.searchParams.set('window', String(state.minutes));
      url.searchParams.set('scenario', state.scenario);
      url.searchParams.set('paused', String(state.paused));
      window.history.replaceState(null, '', url);
    }
  }, [state.siteId, state.minutes, state.scenario, state.paused, mode]);
  const context = useMemo(
    () => ({
      theme,
      isPaused: paused,
      animSpeed: speed,
      tvNoiseEffect: false,
      hoverHub,
      setHoverHub,
      hubWf: [0, 1, 2],
      hubCh: [-10, -10, -10],
      hubImpacts: impacts,
      triggerHubImpact,
      cfl: view.available ? 0.4 : 0,
      wfs: ['站点接入', '指标聚合', '运维输出'].map((name, i) => ({
        i,
        id: `M${i}`,
        name,
        q: 1 - (view.errorPercent ?? 0) / 100,
        cells: Array.from({ length: 16 }, (_, n) => 0.3 + ((n + state.snapshot.tick) % 8) / 12)
      })),
      feed: history
        .slice(-8)
        .map((frame, i) => ({ n: i, verb: 'SAMPLE', text: `${time(frame.at)} ${fmt(frame.qps)} req/s P95 ${frame.p95Ms ?? '—'} ms` })),
      realCode: {
        file: 'SITE METRICS / 2 SECOND WINDOW',
        agentCode: 'OPS',
        agentName: '站点流量',
        startLine: 1,
        lines: view.sites.flatMap((site) => [
          `SITE ${site.name} / ${site.hostId}`,
          `REQUESTS ${site.requests} / RESPONSE ${(site.responseBytes / 1024).toFixed(0)} KB`,
          `HTTP 5xx ${site.errors} / STATUS ${site.health.toUpperCase()}`,
          'AGGREGATES ONLY · SIMULATED'
        ])
      },
      realStageData: {
        trafficAlert: alert,
        totalEvents: view.requests,
        activeAgents: view.sites.length,
        totalSources: view.sites.length * 3,
        doneOutputs: view.requests - view.errors,
        verifiedCount: view.sites.filter((site) => site.health === 'normal').length,
        pendingCount: 0,
        hotHubIndex: state.snapshot.tick % 3,
        recentPackets: view.sites.map((site) => `${site.name} ${(site.requests / 2).toFixed(0)}/s`),
        sources: view.sites.flatMap((site) =>
          ['WEB', 'API', 'STATIC'].map((channel, index) => ({
            id: `${site.name.slice(0, 6).toUpperCase()}-${channel}`,
            name: site.name,
            bus: site.hostId,
            tag: channel,
            active: site.health !== 'unknown',
            byteRate: `${Math.round((site.requests / 2) * [0.3, 0.55, 0.15][index])}/s`,
            hubIndex: index
          }))
        ),
        hubs: ['SITE TRAFFIC INGEST', 'METRIC QUALITY & AGGREGATION', 'OPERATIONS OBSERVABILITY'].map((name, index) => ({
          id: `HUB-0${index + 1}`,
          name,
          subtitle: ['站点汇总接入', '延迟与响应质量', '运维态势展示'][index],
          status: signal.kind === 'normal' ? 'SAMPLING' : signal.kind === 'unknown' ? 'NO DATA' : 'ATTENTION',
          q: 1 - (view.errorPercent ?? 0) / 100,
          eventsCount: view.requests
        }))
      }
    }),
    [state.snapshot, view, history, theme, paused, speed, hoverHub, impacts, alert, signal]
  );
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (window.parent !== window) send({ channel: 'traffic-workspace:navigate', target: 'fullscreen' });
      else await document.documentElement.requestFullscreen();
    } catch {
      setFullscreenError('全屏不可用，请放大窗口查看。');
    }
  }
  const cpu = view.hosts.filter((host) => host.cpu !== null);
  const metrics = [
    ['请求吞吐', view.available ? view.qps : null, 'req/s', '最近2秒模拟窗口'],
    ['响应速率', view.available ? view.bytes / 2 / 1048576 : null, 'MB/s', '应用响应体字节，不等于网卡带宽'],
    ['平均耗时', view.meanMs, 'ms', '模拟延迟桶上界加权估算'],
    ['P95 延迟', view.p95Ms, 'ms', '汇总模拟直方图的95百分位桶上界'],
    ['HTTP 5xx', view.errorPercent, '%', '服务端HTTP错误占比'],
    ['关联节点 CPU', cpu.length ? cpu.reduce((sum, host) => sum + host.cpu!, 0) / cpu.length : null, '%', '当前站点关联服务器CPU均值 · 模拟']
  ] as const;
  return (
    <DashboardContext.Provider value={context as unknown as NonNullable<React.ComponentProps<typeof DashboardContext.Provider>['value']>}>
      <div className="obs-app" data-view={mode} data-tone={alert.tone} data-condition={signal.kind} data-motion={paused ? 'paused' : 'running'}>
        <header className="obs-header">
          <div className="obs-brand">
            <span>
              V<span />
            </span>
            <div>
              VEHICLE IoT<small>TRAFFIC OBSERVATORY</small>
            </div>
          </div>
          <nav aria-label="流量工作空间">
            <button className={mode === 'flow' ? 'active' : ''} onClick={() => navigate('flow')}>
              流量总览
            </button>
            <button className={mode === 'globe' ? 'active' : ''} onClick={() => navigate('globe')}>
              地球星环 <small>02</small>
            </button>
          </nav>
          <div className="obs-header-right">
            <span className="obs-demo">
              <i />
              模拟数据
            </span>
            <time>{time(state.snapshot.at)}</time>
            <button aria-pressed={state.paused} onClick={() => session.setPaused(!state.paused)}>
              {state.paused ? '▶ 继续' : 'Ⅱ 暂停'}
            </button>
            <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '浅色' : '深色'}</button>
            <button onClick={fullscreen}>全屏 ↗</button>
            <button onClick={() => send({ channel: 'traffic-workspace:navigate', target: 'metrics' })}>站点管理 ↗</button>
          </div>
        </header>
        <section className="obs-toolbar">
          <div>
            <span className={`obs-led ${signal.tone === 'critical' ? 'error' : signal.tone === 'warning' ? 'busy' : signal.tone}`} />
            <b>{mode === 'flow' ? '站点流量 · 运行总览' : '全球车辆 · 总部链路星环'}</b>
            <small>
              {view.sites.length} 个站点 / {view.hosts.length} 台关联服务器
            </small>
          </div>
          <div className="obs-filters">
            <label>
              站点
              <select aria-label="观察站点" value={state.siteId} onChange={(event) => session.setSite(event.target.value)}>
                <option value="all">全部演示站点</option>
                {OBSERVATION_SITES.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              窗口
              <select aria-label="历史窗口" value={state.minutes} onChange={(event) => session.setWindow(Number(event.target.value))}>
                {[5, 15, 60].map((minutes) => (
                  <option key={minutes} value={minutes}>
                    近 {minutes} 分钟
                  </option>
                ))}
              </select>
            </label>
            <label>
              场景
              <select
                aria-label="运行场景"
                value={state.scenario}
                onChange={(event) => session.setScenario(event.target.value as ObservationScenario)}
              >
                {OBSERVATION_SCENARIOS.map((scene) => (
                  <option key={scene.id} value={scene.id}>
                    {scene.name}
                  </option>
                ))}
              </select>
            </label>
            {mode === 'flow' && (
              <label>
                动效
                <select aria-label="动效速度" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
                  {[0.5, 1, 2].map((speed) => (
                    <option key={speed} value={speed}>
                      {speed}×
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </section>
        <section className="obs-metrics" aria-label="当前汇总指标">
          {metrics.map(([name, value, unit, title], index) => (
            <article
              key={name}
              title={title}
              data-alert={
                (index === 4 && signal.kind === 'error') ||
                (index === 3 && ['error', 'latency'].includes(signal.kind)) ||
                (index === 0 && signal.kind === 'surge')
              }
            >
              <span>
                {name}
                <small>0{index + 1}</small>
              </span>
              <strong>
                {fmt(value, index === 1 || index === 4 ? 2 : index === 0 ? 1 : 0)}
                <em>{unit}</em>
              </strong>
              <div className={index === 4 && (value ?? 0) > 3 ? 'obs-error' : ''}>
                {view.available ? (index === 4 ? 'HTTP状态 · 模拟' : index === 5 ? '资源采样 · 模拟' : '汇总采样 · 模拟') : '采集中断 · 暂无指标'}
              </div>
            </article>
          ))}
        </section>
        <section className="obs-alert-band" aria-label="流量监控告警" data-acknowledged={alert.acknowledged}>
          <div className="obs-alert-symbol" aria-hidden="true">
            {alert.tone === 'normal' || alert.tone === 'recovery' ? '✓' : signal.kind === 'unknown' ? '∅' : '!'}
          </div>
          <div className="obs-alert-copy">
            <span className="obs-alert-code">
              {alert.tone === 'recovery'
                ? 'RECOVERY / 信号恢复'
                : alert.tone === 'normal'
                  ? 'SYSTEM NOMINAL / 运行平稳'
                  : signal.kind === 'unknown'
                    ? 'SIGNAL LOST / 采样缺失'
                    : 'ATTENTION / 监控关注'}
            </span>
            <strong role="status" aria-live="polite">
              {alert.tone === 'recovery' ? '模拟指标恢复正常 · 持续观察' : signal.title}
            </strong>
            <p>{alert.tone === 'recovery' ? '连续采样继续观测，三个新样本后退出恢复提示。' : signal.detail}</p>
          </div>
          <div className="obs-alert-actions">
            <span>演示规则 · {signal.sites.length ? `${signal.sites.length} 个站点需关注` : '当前筛选范围'}</span>
            {signal.kind !== 'normal' && (
              <button disabled={alert.acknowledged} onClick={() => setAlert((previous) => ({ ...previous, acknowledged: true }))}>
                {alert.acknowledged ? '已读 · 持续监控' : '确认已读'}
              </button>
            )}
            {signal.sites.length > 0 && state.siteId === 'all' && <button onClick={() => session.setSite(signal.sites[0])}>定位关注站点 ↗</button>}
          </div>
        </section>
        <div className={`obs-main ${mode}`} data-available={view.available}>
          {mode === 'globe' ? (
            <GlobeStage view={view} paused={paused} theme={theme} alert={alert} />
          ) : (
            <>
              <div className="obs-flow-caption">
                <span>FLOW INTELLIGENCE / 01</span>
                <h1>
                  {signal.kind === 'error'
                    ? '异常正在穿过流量网络'
                    : signal.kind === 'latency'
                      ? '捕捉响应变慢的瞬间'
                      : signal.kind === 'surge'
                        ? '访问高峰，保持关注'
                        : signal.kind === 'unknown'
                          ? '等待遥测信号恢复'
                          : '看见每个站点的运行脉搏'}
                </h1>
                <p>{signal.kind === 'normal' ? '站点 → 指标接入 → 汇总监测 → 运维视野' : '告警粒子为视觉提示 · 不代表逐请求抓包或攻击判定'}</p>
              </div>
              <div className="stage-wrapper">
                <MainStage />
              </div>
            </>
          )}
          {(!view.available || state.paused || reduced) && (
            <div className="obs-motion-status" role="status">
              {!view.available ? '采集中断 · 不推断业务网站离线' : reduced ? '静态模式 · 遵循减少动态偏好' : '演示已暂停'}
            </div>
          )}
        </div>
        <OperationsPanels state={state} view={view} history={history} />
        <footer className="obs-footer">
          <span>SIMULATED OPERATIONS DATA · 全部数据为模拟</span>
          <span>车辆锚点与总部坐标均为模拟，不含真实车辆位置或业务内容</span>
          <span>2秒刷新 / Solar System Scope 地表与云层（CC BY 4.0）· NASA 星图 / ISS 模型比例放大</span>
        </footer>
        {fullscreenError && <p role="status">{fullscreenError}</p>}
      </div>
    </DashboardContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<TrafficApp />);
