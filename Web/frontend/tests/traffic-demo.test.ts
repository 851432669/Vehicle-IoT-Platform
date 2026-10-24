import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRenderer, defineComponent, nextTick, ref } from 'vue';
import { createTrafficFrame } from '../src/infrastructure/api/ops/traffic-demo';
import { summarizeTraffic, useTrafficDemo } from '../src/application/hooks/useTrafficDemo';
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('traffic presentation boundary', () => {
  it('filters sites and weights latency by request count', () => {
    const frame = createTrafficFrame(4, 'fault', 1000);
    const selected = summarizeTraffic(frame, 'gbos');
    expect(selected.sites.map((site) => site.id)).toEqual(['gbos']);
    expect(selected.latencyMs).toBe(frame.sites[0].latencyMs);
    const all = summarizeTraffic(frame);
    expect(all.latencyMs).toBe(Math.round(frame.sites.reduce((sum, site) => sum + site.latencyMs * site.requests, 0) / all.requests));
    expect(all.qps).toBe(all.requests / 2);
  });
  it('keeps missing samples distinct from zero latency and zero errors', () => {
    for (const summary of [summarizeTraffic(undefined), summarizeTraffic(createTrafficFrame(1, 'offline', 1000))]) {
      expect(summary.available).toBe(false);
      expect(summary.latencyMs).toBeNull();
      expect(summary.errorPercent).toBeNull();
    }
  });
  it('returns an empty selection for an unknown site instead of all sites', () => {
    const result = summarizeTraffic(createTrafficFrame(1, 'normal', 1000), 'unknown');
    expect(result.sites).toEqual([]);
    expect(result.requests).toBe(0);
    expect(result.available).toBe(false);
  });
  it('isolates the injected fault to G-BOS', () => {
    const frame = createTrafficFrame(1, 'fault', 1000);
    expect(summarizeTraffic(frame, 'gbos').errorPercent).toBeGreaterThan(10);
    expect(summarizeTraffic(frame, 'energy-demo').errorPercent).toBeLessThan(1);
    expect(frame.sites.slice(1).every((site) => site.health === 'healthy')).toBe(true);
  });
});
function mountDemo() {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { matchMedia: () => media });
  const host = createRenderer({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null
  });
  const enabled = ref(true);
  let model!: ReturnType<typeof useTrafficDemo>;
  const app = host.createApp(
    defineComponent({
      setup() {
        model = useTrafficDemo(enabled);
        return () => null;
      }
    })
  );
  app.mount({});
  return { model, enabled, app, doc, media };
}
describe('traffic demo lifecycle', () => {
  it('freezes on pause, resumes once and cancels timers on unmount', async () => {
    const { model, app } = mountDemo();
    await vi.advanceTimersByTimeAsync(4000);
    expect(model.frames.value).toHaveLength(3);
    model.paused.value = true;
    await vi.advanceTimersByTimeAsync(6000);
    expect(model.frames.value).toHaveLength(3);
    model.paused.value = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(model.frames.value).toHaveLength(4);
    app.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('resets on scenario change without mixing normal and fault history', async () => {
    const { model, app } = mountDemo();
    await vi.advanceTimersByTimeAsync(6000);
    model.scenario.value = 'fault';
    await nextTick();
    expect(model.frames.value).toHaveLength(1);
    expect(model.latest.value?.sites[0].health).toBe('error');
    model.reset();
    expect(model.latest.value?.tick).toBe(0);
    app.unmount();
  });
  it('stops hidden sampling, honors reduced motion and cleans up listeners', async () => {
    const { model, app, doc, media } = mountDemo();
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(4000);
    expect(model.frames.value).toHaveLength(1);
    expect(model.motionPaused.value).toBe(true);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    expect(model.motionPaused.value).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(model.frames.value).toHaveLength(2);
    app.unmount();
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    expect(model.reducedMotion.value).toBe(true);
  });
  it('bounds retained history and clears it when access is removed', async () => {
    const { model, app, enabled } = mountDemo();
    await vi.advanceTimersByTimeAsync(610000);
    expect(model.frames.value).toHaveLength(150);
    expect(model.history.value).toHaveLength(30);
    model.windowSeconds.value = 300;
    expect(model.history.value).toHaveLength(150);
    enabled.value = false;
    await nextTick();
    await vi.advanceTimersByTimeAsync(4000);
    expect(model.frames.value).toEqual([]);
    app.unmount();
  });
});
