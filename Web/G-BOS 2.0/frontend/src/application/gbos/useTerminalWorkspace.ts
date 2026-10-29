import { onBeforeUnmount, reactive, ref } from 'vue';
import { useGbosSession } from './session';
import { useOperation } from './useOperation';
import { businessApi } from '@/infrastructure/gbos/business';
import { toInstant, type Terminal } from '@/shared/gbos/business';

// 终端登记仅保存本次回执；绑定提交时将本机时间显式转换为UTC。
export function useTerminalWorkspace(initialVehicleId: string) {
  const session = useGbosSession(),
    register = useOperation(),
    association = useOperation();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const terminal = reactive({ terminalNo: '', protocolType: '' });
  const binding = reactive({ vehicleId: initialVehicleId, terminalId: '', startsAt: '' });
  const created = ref<Terminal | null>(null),
    bindingId = ref('');
  let active = true;
  onBeforeUnmount(() => {
    active = false;
  });
  async function create() {
    await register.run(async () => {
      const result = await businessApi.createTerminal({ ...terminal });
      if (active) {
        created.value = result;
        register.notice.value = '终端登记成功，可继续建立绑定';
      }
    });
  }
  async function bind() {
    await association.run(async () => {
      bindingId.value = '';
      const id = await businessApi.bindTerminal({
        vehicleId: binding.vehicleId,
        terminalId: binding.terminalId,
        startsAt: toInstant(binding.startsAt),
      });
      if (active) {
        bindingId.value = id;
        association.notice.value = '已记录本次绑定';
      }
    });
  }
  return { session, register, association, timezone, terminal, binding, created, bindingId, create, bind };
}
