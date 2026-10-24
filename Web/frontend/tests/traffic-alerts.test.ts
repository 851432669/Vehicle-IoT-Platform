import { describe, expect, it } from 'vitest';
import { assessTraffic, updateTrafficAlert } from '../src/application/services/traffic-alerts';
import { selectObservation } from '../src/application/services/observatory';
import { createObservation, type ObservationScenario } from '../src/infrastructure/api/ops/observatory-demo';
const signal = (scenario: ObservationScenario, site = 'all', tick = 0) =>
  assessTraffic(selectObservation(createObservation(tick, scenario, 0), site));

describe('traffic visual alerts use scoped metrics', () => {
  it('distinguishes healthy, surge, latency, errors and missing observations', () => {
    expect(signal('normal').kind).toBe('normal');
    expect(signal('peak').kind).toBe('surge');
    expect(signal('latency').kind).toBe('latency');
    expect(signal('fault').kind).toBe('error');
    expect(signal('offline').kind).toBe('unknown');
  });
  it('does not dilute a failed site below threshold or mark unrelated sites faulty', () => {
    const snapshot = createObservation(0, 'normal', 0);
    snapshot.sites[3].errors = Math.round(snapshot.sites[3].requests * 0.06);
    const view = selectObservation(snapshot, 'all');
    expect(view.errorPercent).toBeLessThan(5);
    expect(assessTraffic(view).sites).toEqual(['portal']);
    expect(signal('fault', 'energy').kind).toBe('normal');
    expect(signal('latency', 'fleet').kind).toBe('normal');
  });
  it('checks a single site P95 even if the aggregate hides it', () => {
    const snapshot = createObservation(0, 'normal', 0);
    const site = snapshot.sites[3];
    site.histogram = [
      { upperMs: 100, count: site.requests - 40 },
      { upperMs: 1000, count: 40 }
    ];
    expect(assessTraffic(selectObservation(snapshot, 'all')).sites).toEqual(['portal']);
  });
  it('treats partial data loss as unknown, not healthy', () => {
    const snapshot = createObservation(0, 'normal', 0);
    snapshot.sites[0].health = 'unknown';
    expect(assessTraffic(selectObservation(snapshot, 'all')).tone).toBe('unknown');
    expect(assessTraffic(selectObservation(snapshot, 'missing')).kind).toBe('unknown');
  });
});
describe('alert lifecycle', () => {
  it('acknowledgement persists but does not clear an active incident; escalation resets it', () => {
    const warning = { ...updateTrafficAlert(null, signal('peak'), 'all', 0), acknowledged: true };
    const next = updateTrafficAlert(warning, signal('peak', 'all', 1), 'all', 1);
    expect(next.acknowledged).toBe(true);
    expect(next.tone).toBe('warning');
    const escalated = updateTrafficAlert(next, signal('fault'), 'all', 2);
    expect(escalated.acknowledged).toBe(false);
    expect(escalated.tone).toBe('critical');
  });
  it('shows recovery for three new samples; paused ticks do not consume it', () => {
    const failure = updateTrafficAlert(null, signal('fault'), 'all', 2);
    const recovery = updateTrafficAlert(failure, signal('normal'), 'all', 2);
    expect(recovery.tone).toBe('recovery');
    expect(updateTrafficAlert(recovery, signal('normal'), 'all', 2).recoveryUntil).toBe(5);
    expect(updateTrafficAlert(recovery, signal('normal'), 'all', 4).tone).toBe('recovery');
    expect(updateTrafficAlert(recovery, signal('normal'), 'all', 5).tone).toBe('normal');
  });
  it('site filtering does not falsely report a recovery; a new fault interrupts recovery', () => {
    const failure = updateTrafficAlert(null, signal('fault'), 'all', 0);
    expect(updateTrafficAlert(failure, signal('fault', 'energy'), 'energy', 0).tone).toBe('normal');
    const recovery = updateTrafficAlert(failure, signal('normal'), 'all', 1);
    expect(updateTrafficAlert(recovery, signal('latency'), 'all', 2).tone).toBe('warning');
  });
});
