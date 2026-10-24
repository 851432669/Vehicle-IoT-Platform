import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useUserStore } from '@/application/store/modules/user';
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
  const user = useUserStore();
  const now = ref(Date.now());
  let clock: ReturnType<typeof setInterval> | undefined;
  const controller = createMetricsPolling<ReturnType<typeof setTimeout>>({
    fetchMetrics: async () => (await getGbosMetrics()).data,
    canRequest: () => checkPermi(['ops:site:view']),
    now: () => Date.now(),
    schedule: (callback, delayMs) => setTimeout(callback, delayMs),
    cancel: (handle) => clearTimeout(handle),
    onStateChange: (next) => {
      state.value = next;
      now.value = Date.now();
    }
  });
  watch(
    () => [user.token, user.userId, user.tenantId, checkPermi(['ops:site:view'])],
    () => controller.invalidate(checkPermi(['ops:site:view']) ? 'auth' : 'permission'),
    { flush: 'sync' }
  );
  let disconnectVisibility: (() => void) | undefined;
  onMounted(() => {
    disconnectVisibility = connectDocumentVisibility(controller, document);
    clock = setInterval(() => {
      now.value = Date.now();
    }, 1_000);
    controller.start();
  });
  onBeforeUnmount(() => {
    disconnectVisibility?.();
    if (clock !== undefined) clearInterval(clock);
    controller.dispose();
  });
  const status = computed<MetricsPollStatus>(() => {
    return deriveMetricsStatus(state.value, now.value);
  });
  return {
    metrics: computed(() => state.value.snapshot),
    lastSuccessAt: computed(() => state.value.lastSuccessAt),
    loading: computed(() => state.value.inFlight),
    status,
    refresh: controller.refresh
  };
}
