import { describe, it, expect } from 'vitest';
import { createObservation } from '../src/infrastructure/api/ops/observatory-demo';
import { aggregateObservation, latencyPercentile, ObservatorySession, selectObservation } from '../src/application/services/observatory';
import { globeArc, globeProject, globeVector } from '../src/shared/utils/globe';

describe('synthetic operations consistency', () => {
  it('conserves region and histogram counts for all scenarios and site selections', () => {
    for (const scene of ['normal', 'peak', 'latency', 'fault', 'offline'] as const)
      for (const tick of [0, 7, 41]) {
        const snapshot = createObservation(tick, scene, 100000);
        for (const site of snapshot.sites) {
          expect(site.regions.reduce((sum, count) => sum + count, 0)).toBe(site.requests);
          expect(site.histogram.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(site.requests);
        }
        for (const id of ['all', 'gbos', 'fleet', 'energy', 'portal']) {
          const view = selectObservation(snapshot, id);
          expect(view.regions.reduce((sum, region) => sum + region.requests, 0)).toBe(view.requests);
          expect(view.qps).toBe(view.requests / 2);
        }
      }
  });
  it('computes combined P95 from counts, not from an average of site percentiles', () => {
    const base = createObservation(0, 'normal', 1000).sites[0];
    const fast = { ...base, requests: 990, histogram: [{ upperMs: 10, count: 990 }] };
    const slow = { ...base, requests: 10, histogram: [{ upperMs: 1000, count: 10 }] };
    const combined = aggregateObservation([fast, slow]);
    expect(combined.p95Ms).toBe(10);
    expect(combined.p95Ms).not.toBe((10 + 1000) / 2);
    expect(latencyPercentile([])).toBeNull();
    expect(latencyPercentile([{ upperMs: 10, count: 0 }])).toBeNull();
  });
  it('marks missing observations unknown while retaining site-to-host relationships', () => {
    const snapshot = createObservation(1, 'offline', 1000),
      view = selectObservation(snapshot, 'gbos');
    expect(view.available).toBe(false);
    expect(view.p95Ms).toBeNull();
    expect(view.errorPercent).toBeNull();
    expect(view.hosts.map((host) => host.id)).toEqual(['edge-01']);
    expect(view.hosts[0].cpu).toBeNull();
  });
  it('does not leak other sites into a selection or fall back for invalid identifiers', () => {
    const snapshot = createObservation(1, 'fault', 1000);
    expect(selectObservation(snapshot, 'gbos').errorPercent).toBeGreaterThan(10);
    expect(selectObservation(snapshot, 'energy').errorPercent).toBeLessThan(1);
    expect(selectObservation(snapshot, 'missing').sites).toEqual([]);
    expect(selectObservation(snapshot, 'missing').hosts).toEqual([]);
  });
});
describe('shared flow/globe session', () => {
  it('preserves filters on ticks and produces bounded, explicitly synthetic windows', () => {
    const session = new ObservatorySession(3600000);
    session.setSite('gbos');
    session.setWindow(60);
    session.advance(3602000);
    expect(session.getState().siteId).toBe('gbos');
    expect(session.history()).toHaveLength(61);
    expect(session.history()[0].at).toBe(2000);
    expect(session.history().at(-1)?.requests).toBe(selectObservation(session.getState().snapshot, 'gbos').requests);
    session.setWindow(5);
    expect(session.history()).toHaveLength(6);
    session.setWindow(500);
    expect(session.getState().minutes).toBe(5);
  });
  it('freezes snapshots on pause and hidden pages, and resumes without extra steps', () => {
    const session = new ObservatorySession(1000);
    session.setPaused(true);
    session.advance(3000);
    expect(session.getState().snapshot.at).toBe(1000);
    session.setPaused(false);
    session.setHidden(true);
    session.advance(5000);
    expect(session.getState().snapshot.at).toBe(1000);
    session.setHidden(false);
    session.advance(7000);
    expect(session.getState().snapshot.tick).toBe(1);
    expect(session.getState().snapshot.at).toBe(7000);
  });
  it('rejects arbitrary identifiers/scenarios and releases subscriptions', () => {
    const session = new ObservatorySession(1000);
    let count = 0;
    const release = session.subscribe(() => count++);
    session.setSite('arbitrary');
    session.setScenario('invalid' as never);
    expect(count).toBe(0);
    session.advance(3000);
    expect(count).toBe(1);
    release();
    session.advance(5000);
    expect(count).toBe(1);
  });
});
describe('globe geometry', () => {
  it('projects front/back hemispheres and keeps the camera target centered', () => {
    const front = globeProject(globeVector(105, 17), 105, 17),
      back = globeProject(globeVector(-75, -17), 105, 17);
    expect(front.x).toBeCloseTo(0);
    expect(front.y).toBeCloseTo(0);
    expect(front.z).toBeCloseTo(1);
    expect(back.z).toBeCloseTo(-1);
  });
  it('keeps arcs finite, elevated and anchored even at degenerate endpoints', () => {
    const a = globeVector(121, 31),
      b = globeVector(103, 1);
    expect(globeArc(a, b, 0)).toEqual(a);
    globeArc(a, b, 1).forEach((value, i) => expect(value).toBeCloseTo(b[i]));
    expect(Math.hypot(...globeArc(a, b, 0.5))).toBeGreaterThan(1);
    expect(globeArc([0, 0, 1], [0, 0, -1], 0.5).every(Number.isFinite)).toBe(true);
  });
});
