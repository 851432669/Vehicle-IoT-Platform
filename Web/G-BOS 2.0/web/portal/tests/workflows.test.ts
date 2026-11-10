import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { canSubmit, validateWorkflowFiles, workflowPhase } from '@/shared/gbos/workflow-rules';
import type { WorkflowStatus, WorkflowBatch } from '@/shared/gbos/workflow-types';
const mock = vi.hoisted(() => ({
  status: vi.fn(),
  batches: vi.fn(),
  create: vi.fn(),
  upload: vi.fn(),
  batch: vi.fn(),
  start: vi.fn(),
  session: { identity: { user: { tenantId: '000000', userName: 'admin' } } as { user: { tenantId: string; userName: string } } | null }
}));
vi.mock('@/application/gbos/session', () => ({ useGbosSession: () => mock.session }));
vi.mock('@/infrastructure/gbos/workflows', () => ({
  workflowStatus: mock.status,
  workflowBatches: mock.batches,
  createWorkflowBatch: mock.create,
  uploadWorkflowFile: mock.upload,
  workflowBatch: mock.batch,
  startWorkflowBatch: mock.start
}));
import { useWorkflows } from '@/application/gbos/workflows';
const status: WorkflowStatus = {
  enabled: true,
  tenantConfigured: true,
  executionEnabled: false,
  ingestReachable: true,
  n8nReachable: true,
  maxFiles: 2,
  maxZipBytes: 1024,
  ownershipTtlSeconds: 86400
};
const row: WorkflowBatch = {
  batchId: 'a'.repeat(32),
  count: 1,
  status: 'ready',
  uploads: [{ batchId: 'a'.repeat(32), index: 0, name: 'synthetic.zip', size: 4 }]
};
const zip = () => new File([Uint8Array.of(80, 75, 3, 4)], 'synthetic.zip');
beforeEach(() => {
  setActivePinia(createPinia());
  for (const fn of [mock.status, mock.batches, mock.create, mock.upload, mock.batch, mock.start]) fn.mockReset();
  mock.session.identity = { user: { tenantId: '000000', userName: 'admin' } };
  mock.status.mockResolvedValue({ ...status });
  mock.batches.mockResolvedValue([]);
});
describe('workflow execution boundary', () => {
  it('requires execution opt-in, healthy engines, all files and explicit acknowledgement', () => {
    expect(canSubmit(status, row, true)).toBe(false);
    const enabled = { ...status, executionEnabled: true };
    expect(canSubmit(enabled, row, false)).toBe(false);
    expect(canSubmit(enabled, { ...row, uploads: [] }, true)).toBe(false);
    expect(canSubmit(enabled, { ...row, status: 'submitted' }, true)).toBe(false);
    expect(canSubmit({ ...enabled, n8nReachable: false }, row, true)).toBe(false);
    expect(canSubmit(enabled, row, true)).toBe(true);
  });
  it('does not label submitted as complete and distinguishes uncertain results', () => {
    expect(workflowPhase('submitted')).toContain('待核查');
    expect(workflowPhase('uncertain')).toContain('人工核查');
    expect(workflowPhase('ready')).toContain('未执行');
  });
  it('validates count, ZIP suffix, size and upload availability', () => {
    expect(validateWorkflowFiles([], status)).not.toBe('');
    expect(validateWorkflowFiles([zip(), zip(), zip()], status)).not.toBe('');
    expect(validateWorkflowFiles([new File(['test'], 'x.txt')], status)).not.toBe('');
    expect(validateWorkflowFiles([zip()], { ...status, ingestReachable: false })).not.toBe('');
    expect(validateWorkflowFiles([zip()], status)).toBe('');
  });
});
describe('workflow upload orchestration', () => {
  it('uploads once and never starts analysis automatically', async () => {
    const store = useWorkflows();
    await store.refresh();
    mock.create.mockResolvedValue({ batchId: row.batchId });
    mock.upload.mockResolvedValue(row.uploads[0]);
    mock.batches.mockResolvedValue([row]);
    await store.upload([zip()]);
    expect(mock.create).toHaveBeenCalledTimes(1);
    expect(mock.upload).toHaveBeenCalledTimes(1);
    expect(mock.start).not.toHaveBeenCalled();
    expect(store.batches[0].status).toBe('ready');
  });
  it('stops on uncertain upload and reads the receipt without repeating the write', async () => {
    const store = useWorkflows();
    await store.refresh();
    mock.create.mockResolvedValue({ batchId: row.batchId });
    mock.upload.mockRejectedValue(new Error('timeout'));
    mock.batch.mockResolvedValue(row);
    await store.upload([zip()]);
    expect(mock.upload).toHaveBeenCalledTimes(1);
    expect(mock.batch).toHaveBeenCalledTimes(1);
    expect(store.error).toContain('不会自动重试');
    expect(mock.start).not.toHaveBeenCalled();
  });
  it('invalid header creates no batch', async () => {
    const store = useWorkflows();
    await store.refresh();
    await store.upload([new File(['oops'], 'x.zip')]);
    expect(mock.create).not.toHaveBeenCalled();
    expect(store.error).toContain('ZIP文件头无效');
  });
  it('drops late account responses after reset', async () => {
    const store = useWorkflows();
    let resolve!: (value: unknown) => void;
    mock.status.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const pending = store.refresh();
    store.reset();
    mock.session.identity = null;
    resolve({ ...status });
    await pending;
    expect(store.status).toBe(null);
    expect(store.batches).toEqual([]);
  });
});
