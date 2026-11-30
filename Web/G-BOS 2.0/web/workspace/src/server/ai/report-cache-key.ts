import { createHash } from "node:crypto";

export interface ReportCacheScope {
  tenantId: string;
  deptId: string;
  userId: string;
  permissions: string[];
  roles: string[];
}

export function buildReportCacheKey<T extends { forceRefresh?: boolean }>(
  { forceRefresh: _forceRefresh, ...input }: T,
  scope: ReportCacheScope,
  model: { baseUrl: string; model: string; updatedAt?: string } | null,
): string {
  const destination = model && [model.baseUrl, model.model, model.updatedAt];
  return createHash("sha256")
    .update(JSON.stringify([scope, destination, input]))
    .digest("hex");
}
