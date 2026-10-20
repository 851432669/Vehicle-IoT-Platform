import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useGbosSession } from './session';
import {
  workflowStatus,
  workflowBatches,
  createWorkflowBatch,
  uploadWorkflowFile,
  workflowBatch,
  startWorkflowBatch,
  type WorkflowStatus,
  type WorkflowBatch
} from '@/infrastructure/gbos/workflows';
import { validateWorkflowFiles } from '@/shared/gbos/workflow-rules';
export const useWorkflows = defineStore('gbos-workflows', () => {
  const status = ref<WorkflowStatus | null>(null),
    batches = ref<WorkflowBatch[]>([]),
    busy = ref(false),
    error = ref(''),
    notice = ref(''),
    activeId = ref('');
  let generation = 0,
    owner = '';
  const identity = () => {
    const user = useGbosSession().identity?.user;
    return user ? user.tenantId + ':' + user.userName : '';
  };
  function reset() {
    generation++;
    owner = '';
    status.value = null;
    batches.value = [];
    error.value = '';
    notice.value = '';
    activeId.value = '';
    busy.value = false;
  }
  async function refresh() {
    const current = identity();
    if (!current) {
      reset();
      return;
    }
    if (owner !== current) reset();
    owner = current;
    const version = ++generation;
    busy.value = true;
    error.value = '';
    try {
      const state = await workflowStatus();
      if (version !== generation || identity() !== current) return;
      const rows = state.enabled && state.tenantConfigured ? await workflowBatches() : [];
      if (version === generation && identity() === current) {
        status.value = state;
        batches.value = rows;
      }
    } catch (e) {
      if (version === generation) {
        status.value = null;
        batches.value = [];
        error.value = e instanceof Error ? e.message : '连接检查失败';
      }
    } finally {
      if (version === generation) busy.value = false;
    }
  }
  async function upload(files: File[]) {
    if (busy.value) return;
    const problem = validateWorkflowFiles(files, status.value);
    if (problem) {
      error.value = problem;
      return;
    }
    const current = identity(),
      version = ++generation;
    busy.value = true;
    error.value = '';
    notice.value = '';
    let id = '';
    try {
      for (const file of files) {
        const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
        if (head[0] !== 80 || head[1] !== 75 || head[2] !== 3 || head[3] !== 4) throw new Error('ZIP文件头无效；尚未创建批次');
      }
      if (version !== generation || identity() !== current) return;
      id = (await createWorkflowBatch(files.length)).batchId;
      if (version !== generation || identity() !== current) return;
      activeId.value = id;
      for (let index = 0; index < files.length; index++) {
        if (version !== generation || identity() !== current) return;
        notice.value = `上传 ${index + 1}/${files.length}`;
        await uploadWorkflowFile(id, index, files[index]);
      }
      if (version === generation && identity() === current) {
        const rows = await workflowBatches();
        if (version !== generation || identity() !== current) return;
        batches.value = rows;
        notice.value = 'ZIP上传完成，尚未运行分析或发送邮件。';
      }
    } catch (e) {
      if (version === generation) {
        error.value = (e instanceof Error ? e.message : '上传未完成') + '；不会自动重试，请先刷新核查回执。';
        if (id && identity() === current) {
          try {
            const row = await workflowBatch(id);
            if (version !== generation || identity() !== current) return;
            batches.value = [row, ...batches.value.filter((b) => b.batchId !== id)];
          } catch {
            /* Preserve the original error; never repeat a write. */
          }
        }
      }
    } finally {
      if (version === generation) busy.value = false;
    }
  }
  async function submit(id: string) {
    if (busy.value) return;
    const current = identity(),
      version = ++generation;
    busy.value = true;
    error.value = '';
    try {
      await startWorkflowBatch(id);
      if (version === generation && identity() === current) {
        const rows = await workflowBatches();
        if (version !== generation || identity() !== current) return;
        batches.value = rows;
        notice.value = '旧工作流已受理，请在n8n核查执行；这不代表分析完成或邮件已发送。';
      }
    } catch (e) {
      if (version === generation) error.value = (e instanceof Error ? e.message : '提交结果未确认') + '；请先核查n8n，勿重复提交。';
    } finally {
      if (version === generation) busy.value = false;
    }
  }
  return { status, batches, busy, error, notice, activeId, refresh, upload, submit, reset };
});
