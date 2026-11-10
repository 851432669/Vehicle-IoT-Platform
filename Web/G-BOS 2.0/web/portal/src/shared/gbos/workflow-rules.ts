import type { WorkflowBatch, WorkflowStatus } from './workflow-types';
export function canSubmit(status: WorkflowStatus | null, batch: WorkflowBatch, confirmed: boolean) {
  return Boolean(
    status?.enabled &&
    status.executionEnabled &&
    status.ingestReachable &&
    status.n8nReachable &&
    confirmed &&
    batch.status === 'ready' &&
    batch.uploads.length === batch.count
  );
}
export const workflowPhase = (phase: string) =>
  ({
    created: '等待上传',
    uploading: '部分上传',
    ready: '上传就绪，未执行',
    submitting: '提交中，勿重复操作',
    submitted: '已受理，结果待核查',
    uncertain: '提交结果不确定，需人工核查'
  })[phase] || '待核查';
export function validateWorkflowFiles(files: File[], status: WorkflowStatus | null): string {
  if (!status?.enabled || !status.tenantConfigured || !status.ingestReachable) return '工作流上传服务尚未就绪';
  if (!files.length || files.length > status.maxFiles) return `请选择1至${status.maxFiles}个ZIP文件`;
  if (files.some((file) => !file.name.toLowerCase().endsWith('.zip') || file.size < 4 || file.size > status.maxZipBytes))
    return `仅允许非空ZIP，每个文件不超过${Math.floor(status.maxZipBytes / 1048576)}MB`;
  return '';
}
