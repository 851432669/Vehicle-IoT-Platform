import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { createTrafficFrame, TRAFFIC_STEP_MS, type TrafficFrame, type TrafficScenario } from '@/infrastructure/api/ops/traffic-demo';

export function summarizeTraffic(frame: TrafficFrame | undefined, siteId = 'all') {
  const sites = frame?.sites.filter((site) => siteId === 'all' || site.id === siteId) ?? [];
  const requests = sites.reduce((sum, site) => sum + site.requests, 0);
  const errors = sites.reduce((sum, site) => sum + site.errors, 0);
  return {
    sites,
    requests,
    qps: requests / (TRAFFIC_STEP_MS / 1000),
    bytes: sites.reduce((sum, site) => sum + site.bytes, 0),
    latencyMs: requests ? Math.round(sites.reduce((sum, site) => sum + site.latencyMs * site.requests, 0) / requests) : null,
    errorPercent: requests ? (errors / requests) * 100 : null,
    errors,
    available: !!sites.length && sites.some((site) => site.health !== 'offline')
  };
}

export function useTrafficDemo(enabled: Ref<boolean>) {
  const scenario = ref<TrafficScenario>('normal');
  const selectedSite = ref('all');
  const windowSeconds = ref(60);
  const paused = ref(false);
  const hidden = ref(false);
  const reducedMotion = ref(false);
  const frames = ref<TrafficFrame[]>([]);
  let tick = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let media: MediaQueryList | undefined;
  const latest = computed(() => frames.value.at(-1));
  const summary = computed(() => summarizeTraffic(latest.value, selectedSite.value));
  const history = computed(() => frames.value.slice(-windowSeconds.value / (TRAFFIC_STEP_MS / 1000)));
  const motionPaused = computed(() => paused.value || hidden.value || reducedMotion.value || scenario.value === 'offline');

  function reset() {
    tick = 0;
    frames.value = enabled.value ? [createTrafficFrame(tick, scenario.value, Date.now())] : [];
  }
  function update() {
    if (!enabled.value || paused.value || hidden.value) return;
    frames.value = [...frames.value.slice(-149), createTrafficFrame(++tick, scenario.value, Date.now())];
  }
  function visibility() {
    hidden.value = document.hidden;
  }
  function preference() {
    reducedMotion.value = media?.matches ?? false;
  }
  watch([scenario, enabled], reset);
  onMounted(() => {
    visibility();
    media = window.matchMedia('(prefers-reduced-motion: reduce)');
    preference();
    media.addEventListener('change', preference);
    document.addEventListener('visibilitychange', visibility);
    reset();
    timer = setInterval(update, TRAFFIC_STEP_MS);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    media?.removeEventListener('change', preference);
    document.removeEventListener('visibilitychange', visibility);
  });
  return { scenario, selectedSite, windowSeconds, paused, reducedMotion, frames, latest, summary, history, motionPaused, reset };
}
