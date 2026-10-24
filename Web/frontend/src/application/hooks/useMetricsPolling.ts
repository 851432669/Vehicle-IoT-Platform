import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { getGbosMetrics } from '@/infrastructure/api/ops/metrics';
import { checkPermi } from '@/application/services/permission';
import {
  connectDocumentVisibility,
  createMetricsPolling,
  deriveMetricsStatus,
  initialMetricsPollState,
  type MetricsPollState,
  type MetricsPollStatus
} from '@/application/services/metrics-polling';

/**
 * Page binding for the /ops/sites/gbos polling controller: starts on mount, pauses while the
 * tab is hidden, stops on unmount, and exposes the last successful snapshot plus a derived
 * live/degraded/stale/halted status for the view.
 */
export function useMetricsPolling() {
  const state = ref<MetricsPollState>(initialMetricsPollState());
  // Time-derived status (stale) is recomputed on every controller transition.
  const tick = ref(0);
  const controller = createMetricsPolling<ReturnType<typeof setTimeout>>({
    fetchMetrics: async () => (await getGbosMetrics()).data,
    canRequest: () => checkPermi(['ops:site:view']),
    now: () => Date.now(),
    schedule: (callback, delayMs) => setTimeout(callback, delayMs),
    cancel: (handle) => clearTimeout(handle),
    onStateChange: (next) => {
      state.value = next;
      tick.value += 1;
    }
  });
  let disconnectVisibility: (() => void) | undefined;
  onMounted(() => {
    disconnectVisibility = connectDocumentVisibility(controller, document);
    controller.start();
  });
  onBeforeUnmount(() => {
    disconnectVisibility?.();
    controller.dispose();
  });
  const status = computed<MetricsPollStatus>(() => {
    void tick.value;
    return deriveMetricsStatus(state.value, Date.now());
  });
  return {
    metrics: computed(() => state.value.snapshot),
    lastSuccessAt: computed(() => state.value.lastSuccessAt),
    loading: computed(() => state.value.inFlight),
    status,
    refresh: controller.refresh
  };
}
