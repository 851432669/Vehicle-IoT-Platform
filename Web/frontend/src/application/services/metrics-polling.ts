import type { SiteMetrics } from '@/infrastructure/api/ops/metrics';

/** Normal sampling cadence for GET /ops/sites/gbos, unchanged from the previous Dashboard interval. */
export const METRICS_POLL_INTERVAL_MS = 10_000;
/**
 * Display-only staleness threshold: the last successful snapshot is marked stale after two normal
 * polling periods without a success. This is a UI hint, not a production SLA.
 */
export const METRICS_STALE_AFTER_MS = METRICS_POLL_INTERVAL_MS * 2;
/** Upper bound of the retry backoff after consecutive transient failures. */
export const METRICS_BACKOFF_MAX_MS = 60_000;

export type MetricsPollStatus = 'idle' | 'live' | 'degraded' | 'stale' | 'halted';
export type MetricsHaltReason = 'auth' | 'permission';
export type MetricsFailureKind = 'transient' | 'auth';

export interface MetricsPollState {
  /** Last successful sample. Kept (never zeroed) across failures so the view can label it stale instead of showing fake zeros. */
  snapshot: SiteMetrics | null;
  /** Epoch ms of the last successful fetch, or null before the first success. */
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastFailureKind: MetricsFailureKind | null;
  consecutiveTransientFailures: number;
  haltedReason: MetricsHaltReason | null;
  inFlight: boolean;
  /** Total transport requests issued; for tests and the task record. */
  attempts: number;
  /** Planned epoch ms of the next automatic attempt; kept while paused so resume can catch up. */
  scheduledAt: number | null;
}

export function initialMetricsPollState(): MetricsPollState {
  return {
    snapshot: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastFailureKind: null,
    consecutiveTransientFailures: 0,
    haltedReason: null,
    inFlight: false,
    attempts: 0,
    scheduledAt: null
  };
}

/**
 * Bounded backoff for recoverable failures (network errors, HTTP 5xx): the first retry keeps the
 * normal cadence, then the delay doubles up to METRICS_BACKOFF_MAX_MS. A success resets it.
 */
export function nextMetricsBackoffMs(consecutiveFailures: number): number {
  const steps = Math.max(1, Math.floor(consecutiveFailures));
  return Math.min(METRICS_POLL_INTERVAL_MS * 2 ** (steps - 1), METRICS_BACKOFF_MAX_MS);
}

/**
 * Auth failures must stop retrying. The RuoYi response interceptor rejects session expiry with the
 * relogin message string and keeps HTTP 401/403 on error.response.status; both are treated as auth.
 */
export function isAuthMetricsFailure(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  const code = (error as { code?: number } | null)?.code;
  if (status === 401 || status === 403 || code === 401 || code === 403) return true;
  return typeof error === 'string' && error.includes('重新登录');
}

/**
 * Derived display status at a given time. 'stale' is time-based so an aging snapshot is labelled
 * correctly even when no new attempt has finished (e.g. after the page was hidden).
 */
export function deriveMetricsStatus(state: MetricsPollState, now: number): MetricsPollStatus {
  if (state.haltedReason) return 'halted';
  if (state.lastSuccessAt === null) return state.lastFailureAt === null ? 'idle' : 'degraded';
  if (now - state.lastSuccessAt > METRICS_STALE_AFTER_MS) return 'stale';
  const failing = state.lastFailureAt !== null && state.lastFailureAt >= state.lastSuccessAt;
  return failing ? 'degraded' : 'live';
}

export interface MetricsPollingDeps<Handle = unknown> {
  /** Transport for GET /ops/sites/gbos; resolves the SiteMetrics payload. */
  fetchMetrics: () => Promise<SiteMetrics>;
  /** Permission gate (ops:site:view); requests are refused while it returns false. */
  canRequest: () => boolean;
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => Handle;
  cancel: (handle: Handle) => void;
  onStateChange?: (state: MetricsPollState) => void;
}

export interface MetricsPollController {
  /** Begins polling: immediate first attempt, then automatic rescheduling. */
  start: () => void;
  /**
   * Manual refresh. Suppressed while paused, halted or a request is in flight (no duplicate storm);
   * when accepted it replaces the pending timer, and automatic polling continues afterwards.
   */
  refresh: () => boolean;
  /** Pause (page hidden) stops timers; resume (visible) catches up an overdue attempt. */
  setPaused: (paused: boolean) => void;
  /** Stops everything (page unmount); late responses of a disposed session are dropped. */
  dispose: () => void;
  /** Invalidates the current identity/permission and discards all cached and late samples. */
  invalidate: (reason: MetricsHaltReason) => void;
  getState: () => MetricsPollState;
}

export function createMetricsPolling<Handle>(deps: MetricsPollingDeps<Handle>): MetricsPollController {
  const { fetchMetrics, canRequest, now, schedule, cancel, onStateChange } = deps;
  let state = initialMetricsPollState();
  let timerHandle: Handle | undefined;
  let paused = false;
  let disposed = false;
  /** Session epoch: bumped on dispose so responses from an unmounted session cannot overwrite state. */
  let session = 0;

  function update(patch: Partial<MetricsPollState>) {
    state = { ...state, ...patch };
    onStateChange?.(state);
  }

  function cancelTimer() {
    if (timerHandle !== undefined) {
      cancel(timerHandle);
      timerHandle = undefined;
    }
  }

  function scheduleNext(delayMs: number) {
    cancelTimer();
    const at = now() + delayMs;
    update({ scheduledAt: at });
    timerHandle = schedule(() => {
      timerHandle = undefined;
      attempt();
    }, delayMs);
  }

  function halt(reason: MetricsHaltReason, failureAt: number) {
    cancelTimer();
    update({
      snapshot: null,
      lastSuccessAt: null,
      inFlight: false,
      haltedReason: reason,
      lastFailureAt: failureAt,
      lastFailureKind: reason === 'auth' ? 'auth' : state.lastFailureKind,
      scheduledAt: null
    });
  }

  function attempt(): boolean {
    if (disposed || paused || state.haltedReason || state.inFlight) return false;
    if (!canRequest()) {
      halt('permission', now());
      return false;
    }
    const attemptSession = session;
    update({ inFlight: true, attempts: state.attempts + 1 });
    fetchMetrics().then(
      (sample) => {
        if (disposed || attemptSession !== session) return;
        if (!canRequest()) {
          halt('permission', now());
          return;
        }
        update({
          inFlight: false,
          snapshot: sample,
          lastSuccessAt: now(),
          lastFailureKind: null,
          consecutiveTransientFailures: 0
        });
        if (!paused) scheduleNext(METRICS_POLL_INTERVAL_MS);
      },
      (error: unknown) => {
        if (disposed || attemptSession !== session) return;
        if (!canRequest()) {
          halt('permission', now());
          return;
        }
        const at = now();
        if (isAuthMetricsFailure(error)) {
          update({ inFlight: false });
          halt('auth', at);
          return;
        }
        const consecutive = state.consecutiveTransientFailures + 1;
        update({
          inFlight: false,
          lastFailureAt: at,
          lastFailureKind: 'transient',
          consecutiveTransientFailures: consecutive
        });
        if (!paused) scheduleNext(nextMetricsBackoffMs(consecutive));
      }
    );
    return true;
  }

  return {
    start() {
      if (disposed) return;
      if (!canRequest()) {
        halt('permission', now());
        return;
      }
      if (state.attempts === 0 && state.scheduledAt === null && timerHandle === undefined) scheduleNext(0);
    },
    refresh() {
      if (disposed || paused || state.haltedReason || state.inFlight) return false;
      cancelTimer();
      update({ scheduledAt: null });
      return attempt();
    },
    setPaused(nextPaused) {
      if (paused === nextPaused || disposed) return;
      paused = nextPaused;
      if (paused) {
        cancelTimer();
        onStateChange?.(state);
      } else if (!state.haltedReason && !state.inFlight) {
        const due = state.scheduledAt ?? now();
        scheduleNext(Math.max(0, due - now()));
      }
    },
    invalidate(reason) {
      session += 1;
      halt(reason, now());
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      session += 1;
      cancelTimer();
      update({ inFlight: false, scheduledAt: null });
    },
    getState() {
      return state;
    }
  };
}

interface VisibilityDocument {
  visibilityState: DocumentVisibilityState;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

/**
 * Wires document visibility to the controller: hidden pauses sampling, visible resumes it.
 * Returns a disconnect function for the caller's unmount cleanup.
 */
export function connectDocumentVisibility(controller: MetricsPollController, doc: VisibilityDocument): () => void {
  const onChange = () => controller.setPaused(doc.visibilityState === 'hidden');
  controller.setPaused(doc.visibilityState === 'hidden');
  doc.addEventListener('visibilitychange', onChange);
  return () => doc.removeEventListener('visibilitychange', onChange);
}
