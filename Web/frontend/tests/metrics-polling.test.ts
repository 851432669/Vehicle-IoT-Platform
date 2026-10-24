import { describe, expect, it, vi } from 'vitest';
import {
  METRICS_BACKOFF_MAX_MS,
  METRICS_POLL_INTERVAL_MS,
  METRICS_STALE_AFTER_MS,
  connectDocumentVisibility,
  createMetricsPolling,
  deriveMetricsStatus,
  initialMetricsPollState,
  isAuthMetricsFailure,
  nextMetricsBackoffMs,
  type MetricsPollState
} from '../src/application/services/metrics-polling';
import type { SiteMetrics } from '../src/infrastructure/api/ops/metrics';

function sampleMetrics(requests: number): SiteMetrics {
  return {
    siteId: 'gbos',
    sampleStartedAt: '2026-10-24T00:00:00.000Z',
    collectedAt: '2026-10-24T00:00:00.000Z',
    requests,
    responseBytes: 2048 * requests,
    statuses2xx: requests,
    statuses4xx: 0,
    statuses5xx: 0,
    meanLatencyMs: 12,
    uptimeSeconds: 100 + requests,
    frontendRequests: requests,
    apiRequests: 0
  };
}

/** Deterministic clock: due timers run in time order; helpers exist for the async harness. */
class FakeScheduler {
  now = 0;
  private seq = 0;
  private timers = new Map<number, { at: number; run: () => void }>();
  schedule(run: () => void, delayMs: number) {
    const id = ++this.seq;
    this.timers.set(id, { at: this.now + Math.max(0, delayMs), run });
    return id;
  }
  cancel(id: number) {
    this.timers.delete(id);
  }
  /** Timers not later than `target`, for the harness' due-timer scan. */
  dueTimers(target: number) {
    return [...this.timers.entries()].filter(([, timer]) => timer.at <= target);
  }
  /** Runs one timer at its scheduled time and removes it. */
  runAt(id: number, at: number) {
    const timer = this.timers.get(id);
    if (!timer) return;
    this.now = at;
    this.timers.delete(id);
    timer.run();
  }
  /** Moves the idle clock to the target time without firing anything. */
  jumpTo(target: number) {
    this.now = target;
  }
  /** Moves the clock forward when nothing else is due (legacy reproduction test). */
  advance(ms: number) {
    const target = this.now + ms;
    for (;;) {
      let dueId = -1;
      let due: { at: number; run: () => void } | null = null;
      for (const [id, timer] of this.timers) {
        if (timer.at <= target && (!due || timer.at < due.at)) {
          dueId = id;
          due = timer;
        }
      }
      if (!due) break;
      this.now = due.at;
      this.timers.delete(dueId);
      due.run();
    }
    this.now = target;
  }
}

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function deferredSample() {
  let resolve!: (sample: SiteMetrics) => void;
  const promise = new Promise<SiteMetrics>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const ok = (requests: number) => () => Promise.resolve(sampleMetrics(requests));
const failWith = (error: unknown) => () => Promise.reject(error);
const networkError = () => new Error('Network Error');
const httpError = (status: number) => ({ response: { status } });

interface Harness {
  controller: ReturnType<typeof createMetricsPolling<number>>;
  /** Fake-clock timestamps of accepted transport calls. */
  calls: number[];
  states: MetricsPollState[];
  /**
   * Advances the fake clock, flushing microtasks after every fired timer so a fetch handler
   * registers its next timer before the clock moves on (real time settles long before 10s).
   */
  tick: (ms: number) => Promise<void>;
}

/**
 * Wires a controller to the fake clock. `fetch` receives the 1-based attempt number and the
 * current fake time; returning a promise drives that attempt's outcome.
 */
function createHarness(fetch: (attempt: number, now: number) => Promise<SiteMetrics>, canRequest: () => boolean = () => true): Harness {
  const sched = new FakeScheduler();
  const calls: number[] = [];
  const states: MetricsPollState[] = [];
  const controller = createMetricsPolling<number>({
    fetchMetrics: () => {
      calls.push(sched.now);
      return fetch(calls.length, sched.now);
    },
    canRequest,
    now: () => sched.now,
    schedule: (run, delayMs) => sched.schedule(run, delayMs),
    cancel: (id) => sched.cancel(id),
    onStateChange: (state) => states.push(state)
  });
  const tick = async (ms: number) => {
    const target = sched.now + ms;
    for (;;) {
      let dueId = -1;
      let due: { at: number; run: () => void } | null = null;
      for (const [id, timer] of sched.dueTimers(target)) {
        if (!due || timer.at < due.at) {
          dueId = id;
          due = timer;
        }
      }
      if (!due) break;
      sched.runAt(dueId, due.at);
      await flush();
    }
    sched.jumpTo(target);
  };
  return { controller, calls, states, tick };
}

describe('reproduction: the Dashboard policy before this task stalls permanently', () => {
  it('clears the interval on the first failure and a manual refresh success never re-arms it', async () => {
    // Mirrors Dashboard.vue refresh()/onMounted() at dev@bbbbe41: fixed 10s interval, the catch
    // branch clears it, and no code path schedules again.
    const sched = new FakeScheduler();
    const results = [ok(0), failWith(networkError()), ok(2)];
    let inFlight = false;
    let attempts = 0;
    let timer: number | undefined;
    const legacyRefresh = () => {
      if (inFlight) return;
      inFlight = true;
      attempts += 1;
      results[attempts - 1]().then(
        () => {
          inFlight = false;
        },
        () => {
          inFlight = false;
          if (timer !== undefined) {
            sched.cancel(timer);
            timer = undefined;
          }
        }
      );
    };
    legacyRefresh();
    timer = sched.schedule(legacyRefresh, METRICS_POLL_INTERVAL_MS);
    await flush();
    sched.advance(METRICS_POLL_INTERVAL_MS);
    await flush();
    expect(attempts).toBe(2); // the interval died with this failure
    legacyRefresh(); // manual 刷新指标 click succeeds
    await flush();
    sched.advance(120_000);
    await flush();
    expect(attempts).toBe(3); // polling never resumes: this is the reported defect
  });
});

describe('metrics polling controller', () => {
  it('samples every 10 seconds while healthy', async () => {
    const h = createHarness((attempt) => Promise.resolve(sampleMetrics(attempt)));
    h.controller.start();
    await h.tick(0); // immediate first sample
    await h.tick(10_000);
    await h.tick(10_000);
    await h.tick(10_000);
    expect(h.calls).toEqual([0, 10_000, 20_000, 30_000]);
    expect(deriveMetricsStatus(h.controller.getState(), 30_000)).toBe('live');
  });

  it('recovers automatically with bounded backoff and returns to the 10s cadence', async () => {
    const script = [ok(0), failWith(httpError(502)), failWith(networkError()), ok(3), ok(4)];
    const h = createHarness((attempt) => (script[attempt - 1] ?? ok(attempt))());
    h.controller.start();
    await h.tick(0);
    await h.tick(10_000); // 502 -> backoff step 1 keeps the normal cadence
    await h.tick(10_000); // network error -> step 2 doubles to 20s
    await h.tick(20_000); // recovery at t=40
    await h.tick(10_000); // back to the normal cadence at t=50
    await h.tick(10_000); // t=60 keeps sampling
    expect(h.calls).toEqual([0, 10_000, 20_000, 40_000, 50_000, 60_000]);
    const state = h.controller.getState();
    expect(state.snapshot?.requests).toBe(6); // the sixth sample (script fallback) is current
    expect(state.consecutiveTransientFailures).toBe(0);
    expect(state.scheduledAt).toBe(70_000);
    expect(deriveMetricsStatus(state, 60_000)).toBe('live');
  });

  it('manual refresh after a failure polls immediately and does not lose the automatic cadence', async () => {
    const script = [ok(0), failWith(networkError()), ok(2), ok(3)];
    const h = createHarness((attempt) => script[attempt - 1]());
    h.controller.start();
    await h.tick(0);
    await h.tick(10_000); // failure reschedules to t=20
    await h.tick(5_000); // now at t=15
    expect(h.controller.refresh()).toBe(true); // replaces the pending timer
    await flush();
    expect(h.calls).toEqual([0, 10_000, 15_000]);
    await h.tick(10_000); // t=25: automatic polling continues
    expect(h.calls).toEqual([0, 10_000, 15_000, 25_000]);
  });

  it('stops retrying after 401, 403 and the business relogin rejection', async () => {
    for (const authFailure of [httpError(401), httpError(403), '无效的会话，或者会话已过期，请重新登录。']) {
      const script = [ok(0), failWith(authFailure)];
      const h = createHarness((attempt) => script[attempt - 1]());
      h.controller.start();
      await h.tick(0);
      await h.tick(10_000);
      const state = h.controller.getState();
      expect(state.haltedReason).toBe('auth');
      expect(deriveMetricsStatus(state, 10_000)).toBe('halted');
      expect(h.controller.refresh()).toBe(false); // no meaningless retries, manual included
      await h.tick(300_000);
      expect(h.calls).toEqual([0, 10_000]);
    }
  });

  it('issues no request without ops:site:view and halts with the permission reason', async () => {
    const h = createHarness(
      () => Promise.resolve(sampleMetrics(1)),
      () => false
    );
    h.controller.start();
    await flush();
    expect(h.calls).toEqual([]);
    expect(h.controller.getState().haltedReason).toBe('permission');
    expect(deriveMetricsStatus(h.controller.getState(), 0)).toBe('halted');
  });

  it('halts with the permission reason when the permission is revoked mid-session', async () => {
    let allowed = true;
    const h = createHarness(
      () => Promise.resolve(sampleMetrics(1)),
      () => allowed
    );
    h.controller.start();
    await h.tick(0);
    allowed = false;
    h.controller.refresh();
    await flush();
    expect(h.calls.length).toBe(1);
    expect(h.controller.getState().haltedReason).toBe('permission');
  });

  it('pauses while hidden, catches up on visible and cleans up on dispose', async () => {
    const h = createHarness((attempt) => Promise.resolve(sampleMetrics(attempt)));
    h.controller.start();
    await h.tick(0);
    await h.tick(5_000);
    h.controller.setPaused(true); // tab hidden
    await h.tick(100_000); // nothing fires while hidden
    expect(h.calls).toEqual([0]);
    h.controller.setPaused(false); // tab visible: the overdue t=10 sample fires now
    await h.tick(0);
    expect(h.calls).toEqual([0, 105_000]);
    h.controller.dispose();
    await h.tick(300_000);
    expect(h.calls).toEqual([0, 105_000]); // unmounted: timers are gone
  });

  it('drops a late response that resolves after dispose', async () => {
    const pending = deferredSample();
    const h = createHarness(() => pending.promise);
    h.controller.start();
    await h.tick(0); // the request starts and stays pending
    expect(h.controller.getState().inFlight).toBe(true);
    h.controller.dispose(); // unmount while the request is in flight
    pending.resolve(sampleMetrics(1)); // the transport answer arrives late
    await flush();
    const state = h.controller.getState();
    expect(state.snapshot).toBeNull();
    expect(state.lastSuccessAt).toBeNull();
    expect(deriveMetricsStatus(state, 500)).toBe('idle');
  });

  it('suppresses duplicate requests from the timer and the manual refresh while one is in flight', async () => {
    const pending = deferredSample();
    const h = createHarness(() => pending.promise);
    h.controller.start(); // t=0 request stays pending
    await h.tick(0);
    await h.tick(10_000); // timer fires while in flight
    expect(h.controller.refresh()).toBe(false); // manual click while in flight
    expect(h.calls).toEqual([0]); // no concurrent request storm
    pending.resolve(sampleMetrics(1));
    await flush(); // completion reschedules from now (t=10)
    await h.tick(10_000);
    expect(h.calls).toEqual([0, 20_000]);
  });
});

describe('derived status keeps unknown and stale snapshots honest', () => {
  const state = (patch: Partial<MetricsPollState>): MetricsPollState => ({ ...initialMetricsPollState(), ...patch });
  it('first failure without a snapshot shows degraded with no data, never zeros', () => {
    const after = state({ lastFailureAt: 1_000, lastFailureKind: 'transient', consecutiveTransientFailures: 1 });
    expect(deriveMetricsStatus(after, 2_000)).toBe('degraded');
    expect(after.snapshot).toBeNull();
    expect(after.lastSuccessAt).toBeNull();
  });
  it('keeps the last successful snapshot and marks it stale only after two full periods', () => {
    const failing = state({
      snapshot: sampleMetrics(5),
      lastSuccessAt: 0,
      lastFailureAt: 10_000,
      lastFailureKind: 'transient',
      consecutiveTransientFailures: 1
    });
    expect(deriveMetricsStatus(failing, 19_999)).toBe('degraded');
    expect(deriveMetricsStatus(failing, 20_000)).toBe('degraded'); // threshold is strictly greater
    expect(deriveMetricsStatus(failing, 20_001)).toBe('stale');
    expect(failing.snapshot?.requests).toBe(5); // not cleared, not zeroed
  });
  it('a success after failures is live again; halt wins over everything', () => {
    const recovered = state({ snapshot: sampleMetrics(6), lastSuccessAt: 30_000, lastFailureAt: 20_000 });
    expect(deriveMetricsStatus(recovered, 30_500)).toBe('live');
    const halted = state({ snapshot: sampleMetrics(6), lastSuccessAt: 0, haltedReason: 'auth' });
    expect(deriveMetricsStatus(halted, 999_999)).toBe('halted');
  });
});

describe('backoff bounds and auth classification', () => {
  it('doubles from the normal cadence and caps at 60 seconds', () => {
    expect(nextMetricsBackoffMs(1)).toBe(METRICS_POLL_INTERVAL_MS);
    expect(nextMetricsBackoffMs(2)).toBe(20_000);
    expect(nextMetricsBackoffMs(3)).toBe(40_000);
    expect(nextMetricsBackoffMs(4)).toBe(METRICS_BACKOFF_MAX_MS);
    expect(nextMetricsBackoffMs(12)).toBe(METRICS_BACKOFF_MAX_MS);
    expect(METRICS_STALE_AFTER_MS).toBe(2 * METRICS_POLL_INTERVAL_MS);
  });
  it('treats only 401/403 and the relogin rejection as auth failures', () => {
    expect(isAuthMetricsFailure(httpError(401))).toBe(true);
    expect(isAuthMetricsFailure(httpError(403))).toBe(true);
    expect(isAuthMetricsFailure('无效的会话，或者会话已过期，请重新登录。')).toBe(true);
    expect(isAuthMetricsFailure(networkError())).toBe(false);
    expect(isAuthMetricsFailure(httpError(502))).toBe(false);
    expect(isAuthMetricsFailure(httpError(504))).toBe(false);
    expect(isAuthMetricsFailure('系统接口502异常')).toBe(false);
  });
});

describe('document visibility wiring', () => {
  const fakeDocument = (visibilityState: 'visible' | 'hidden') => {
    const listeners = new Map<string, () => void>();
    return {
      visibilityState,
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
      fire: () => listeners.get('visibilitychange')?.()
    };
  };
  const controllerStub = () => ({ setPaused: vi.fn() }) as unknown as Parameters<typeof connectDocumentVisibility>[0];

  it('pauses and resumes the controller on visibilitychange and stops after disconnect', () => {
    const doc = fakeDocument('visible');
    const controller = controllerStub();
    const disconnect = connectDocumentVisibility(controller, doc);
    expect(controller.setPaused).toHaveBeenCalledWith(false); // initial sync with the current state
    doc.visibilityState = 'hidden';
    doc.fire();
    doc.visibilityState = 'visible';
    doc.fire();
    expect(controller.setPaused).toHaveBeenNthCalledWith(2, true);
    expect(controller.setPaused).toHaveBeenNthCalledWith(3, false);
    disconnect();
    doc.visibilityState = 'hidden';
    doc.fire();
    expect(controller.setPaused).toHaveBeenCalledTimes(3);
  });
  it('starts paused when connected while the tab is already hidden', () => {
    const doc = fakeDocument('hidden');
    const controller = controllerStub();
    connectDocumentVisibility(controller, doc);
    expect(controller.setPaused).toHaveBeenCalledWith(true);
  });
});

describe('review regressions: authorization during polling', () => {
  it('recognizes an HTTP 200 business 403 preserved by the shared interceptor', () => {
    expect(isAuthMetricsFailure(Object.assign(new Error('forbidden'), { code: 403 }))).toBe(true);
  });
  it('drops an in-flight sample after permission revocation', async () => {
    let allowed = true;
    const pending = deferredSample();
    const h = createHarness(
      () => pending.promise,
      () => allowed
    );
    h.controller.start();
    await h.tick(0);
    allowed = false;
    pending.resolve(sampleMetrics(77));
    await flush();
    expect(h.controller.getState().snapshot).toBeNull();
    expect(h.controller.getState().haltedReason).toBe('permission');
    await h.tick(60000);
    expect(h.calls).toHaveLength(1);
  });
  it('discards the old snapshot and a late response on identity invalidation', async () => {
    const pending = deferredSample();
    const h = createHarness((attempt) => (attempt === 1 ? ok(4)() : pending.promise));
    h.controller.start();
    await h.tick(0);
    await h.tick(10000);
    h.controller.invalidate('auth');
    pending.resolve(sampleMetrics(77));
    await flush();
    expect(h.controller.getState().snapshot).toBeNull();
    expect(h.controller.getState().haltedReason).toBe('auth');
    expect(h.controller.getState().inFlight).toBe(false);
  });
});
