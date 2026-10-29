import { ref } from 'vue';
// 视图边界统一管理待处理、成功和失败；失败不吞成默认业务值。
export function useOperation() {
  const busy = ref(false),
    error = ref(''),
    notice = ref('');
  async function run(action: () => Promise<void>) {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    notice.value = '';
    try {
      await action();
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : '操作未完成，请重试';
    } finally {
      busy.value = false;
    }
  }
  return { busy, error, notice, run };
}
