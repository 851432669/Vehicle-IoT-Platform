import { computed, onBeforeUnmount, ref } from 'vue';
import { useGbosSession } from './session';
import { useOperation } from './useOperation';
import { businessApi } from '@/infrastructure/gbos/business';
import { ApiError } from '@/infrastructure/gbos/auth';
import { allowedHandling, type Alarm, type Handling } from '@/shared/gbos/business';

// 报警处置冻结ID和版本。冲突可重读，写入绝不自动重试。
export function useAlarmWorkspace() {
  const session = useGbosSession(),
    fetching = useOperation(),
    handling = useOperation();
  const alarmId = ref(''),
    alarm = ref<Alarm | null>(null),
    target = ref<Handling | ''>(''),
    reason = ref('');
  const requiresReload = ref(false);
  const targets = computed(() => (alarm.value ? allowedHandling(alarm.value.handleState) : []));
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  async function search() {
    if (!alarmId.value) return;
    await fetching.run(async () => {
      alarm.value = null;
      handling.error.value = '';
      handling.notice.value = '';
      target.value = '';
      reason.value = '';
      const result = await businessApi.alarm(alarmId.value);
      if (active) {
        alarm.value = result;
        requiresReload.value = false;
      }
    });
  }
  async function recoverConflict(id: string) {
    requiresReload.value = true;
    const latest = await businessApi.alarm(id);
    if (active) {
      alarm.value = latest;
      target.value = '';
      requiresReload.value = false;
    }
    throw new Error('记录已被更新，已读取最新状态。处理原因已保留，请重新选择操作后提交。');
  }
  async function submit() {
    const current = alarm.value;
    if (!current || !target.value || !reason.value || requiresReload.value) return;
    await handling.run(async () => {
      try {
        const updated = await businessApi.handleAlarm(current.id, {
          expectedVersion: current.version,
          target: target.value as Handling,
          reason: reason.value,
        });
        if (active) {
          alarm.value = updated;
          target.value = '';
          reason.value = '';
          handling.notice.value = '处置已保存，记录版本已更新';
        }
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 409) return recoverConflict(current.id);
        throw failure;
      }
    });
  }
  return { session, fetching, handling, alarmId, alarm, target, reason, targets, requiresReload, search, submit };
}
