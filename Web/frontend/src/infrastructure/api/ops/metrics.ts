import request from '@/infrastructure/http/request';
import type { AxiosPromise } from 'axios';
export interface SiteMetrics { siteId: string; sampleStartedAt: string; collectedAt: string; requests: number; responseBytes: number; statuses2xx: number; statuses4xx: number; statuses5xx: number; meanLatencyMs: number; uptimeSeconds: number; frontendRequests: number; apiRequests: number }
export const getGbosMetrics = (): AxiosPromise<SiteMetrics> => request({ url: '/ops/sites/gbos', method: 'get' });
