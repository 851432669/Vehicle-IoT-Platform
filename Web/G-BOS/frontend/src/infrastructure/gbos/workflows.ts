import { apiRequest } from './auth';
import type { WorkflowStatus, UploadReceipt, WorkflowBatch } from '@/shared/gbos/workflow-types';
export type { WorkflowStatus, UploadReceipt, WorkflowBatch } from '@/shared/gbos/workflow-types';
const base = '/integration/n8n';
export const workflowStatus = async () => (await apiRequest<WorkflowStatus>(base + '/status', 'GET', undefined, false, 75000)).data;
export const workflowBatches = async () => (await apiRequest<WorkflowBatch[]>(base + '/batches')).data;
export const workflowBatch = async (id: string) => (await apiRequest<WorkflowBatch>(base + '/batches/' + encodeURIComponent(id))).data;
export const createWorkflowBatch = async (count: number) =>
  (await apiRequest<{ batchId: string }>(base + '/batches', 'POST', { count }, false, 45000)).data;
export async function uploadWorkflowFile(id: string, index: number, file: File) {
  const body = new FormData();
  body.append('file', file);
  return (await apiRequest<UploadReceipt>(`${base}/batches/${encodeURIComponent(id)}/files/${index}`, 'POST', body, false, 45000)).data;
}
export const startWorkflowBatch = async (id: string) =>
  (
    await apiRequest<{ status: string }>(
      base + '/batches/' + encodeURIComponent(id) + '/start',
      'POST',
      { confirmExternalEffects: true },
      false,
      45000
    )
  ).data;
