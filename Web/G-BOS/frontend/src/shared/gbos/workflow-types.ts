export interface WorkflowStatus {
  enabled: boolean;
  tenantConfigured: boolean;
  executionEnabled: boolean;
  ingestReachable: boolean;
  n8nReachable: boolean;
  maxFiles: number;
  maxZipBytes: number;
  ownershipTtlSeconds: number;
}
export interface UploadReceipt {
  batchId: string;
  index: number;
  name: string;
  size: number;
}
export interface WorkflowBatch {
  batchId: string;
  count: number;
  status: string;
  uploads: UploadReceipt[];
}
