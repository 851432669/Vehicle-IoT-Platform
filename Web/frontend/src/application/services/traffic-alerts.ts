import { aggregateObservation, type selectObservation } from './observatory';
import { OBSERVATION_SITES } from '@/infrastructure/api/ops/observatory-demo';

export type TrafficCondition = 'normal' | 'surge' | 'latency' | 'error' | 'unknown';
export type TrafficTone = 'normal' | 'warning' | 'critical' | 'unknown' | 'recovery';
export interface TrafficSignal {
  kind: TrafficCondition;
  tone: TrafficTone;
  title: string;
  detail: string;
  sites: string[];
  errorPercent: number;
}

/** Demo display thresholds, not production detection or a security incident verdict. */
export function assessTraffic(view: ReturnType<typeof selectObservation>): TrafficSignal {
  const base = { sites: [] as string[], errorPercent: view.errorPercent ?? 0 };
  if (!view.available || view.sites.some((site) => site.health === 'unknown'))
    return {
      ...base,
      kind: 'unknown',
      tone: 'unknown',
      title: '遥测信号中断',
      detail: '缺少采样 · 业务网站状态待确认',
      sites: view.sites.filter((site) => site.health === 'unknown').map((site) => site.id)
    };
  const failed = view.sites.filter((site) => site.requests > 0 && site.errors / site.requests >= 0.05);
  if (failed.length)
    return {
      ...base,
      kind: 'error',
      tone: 'critical',
      title: 'HTTP 5xx 错误突增',
      detail: `${failed.map((site) => site.name).join('、')} · 单站错误率达到 5% 演示阈值`,
      sites: failed.map((site) => site.id)
    };
  const slow = view.sites.filter((site) => (aggregateObservation([site]).p95Ms ?? 0) >= 1000);
  if (slow.length)
    return {
      ...base,
      kind: 'latency',
      tone: 'warning',
      title: '响应延迟升高',
      detail: `${slow.map((site) => site.name).join('、')} · 单站 P95 ≥ 1,000 ms`,
      sites: slow.map((site) => site.id)
    };
  const busy = view.sites.filter((site) => site.requests / 2 >= (OBSERVATION_SITES.find((item) => item.id === site.id)?.base ?? Infinity) * 2);
  if (busy.length)
    return {
      ...base,
      kind: 'surge',
      tone: 'warning',
      title: '流量进入高峰区间',
      detail: `${busy.length} 个站点 ≥ 演示基线的 2 倍 · 关注容量`,
      sites: busy.map((site) => site.id)
    };
  return { ...base, kind: 'normal', tone: 'normal', title: '流量运行平稳', detail: '当前筛选范围内未触发演示阈值' };
}

export interface TrafficAlert {
  signal: TrafficSignal;
  scope: string;
  signature: string;
  tone: TrafficTone;
  acknowledged: boolean;
  recoveryUntil: number | null;
}

/** Three new sample ticks of recovery; pausing does not consume the recovery window. */
export function updateTrafficAlert(previous: TrafficAlert | null, signal: TrafficSignal, scope: string, tick: number): TrafficAlert {
  const signature = `${scope}:${signal.kind}:${signal.sites.join(',')}`;
  const sameScope = previous?.scope === scope;
  let recoveryUntil: number | null = null;
  if (sameScope && signal.kind === 'normal') {
    if (previous.signal.kind !== 'normal') recoveryUntil = tick + 3;
    else if (previous.recoveryUntil !== null && tick < previous.recoveryUntil) recoveryUntil = previous.recoveryUntil;
  }
  return {
    signal,
    scope,
    signature,
    tone: recoveryUntil !== null ? 'recovery' : signal.tone,
    acknowledged: previous?.signature === signature ? previous.acknowledged : false,
    recoveryUntil
  };
}
