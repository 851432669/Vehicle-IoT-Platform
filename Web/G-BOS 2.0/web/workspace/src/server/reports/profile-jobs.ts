import { createHash, randomUUID } from "node:crypto";

type Result = { status: number; body: unknown };
type Job = { id: string; owner: string; fingerprint: string; result?: Result; expiresAt: number };
const jobs = new Map<string, Job>();
const maxActive = 2;
const maxResults = 12;
const waitTime = 8 * 60_000;
const resultTime = 2 * 60_000;

export const profileEndpoint = "/gbos2/reports/vehicle-profile/query";

/** 仅逐秒专题使用异步代理，其他报表沿用原有接口。 */
export function isOriginalProfileTemplate(template: unknown) {
  return template === "regen_trip" || template === "vcu_data_quality";
}

/** 同账号的新会话与不同租户均不能查询旧会话的报告结果。 */
export function profileJobOwner(tenant: string, department: string, user: string, session: string) {
  return createHash("sha256").update(JSON.stringify([tenant, department, user, session])).digest("hex");
}

function pending(job: Job): Result {
  return { status: 202, body: { code: 200, data: { jobId: job.id } } };
}

function prune(now: number) {
  for (const [id, job] of jobs) if (job.result && job.expiresAt <= now) jobs.delete(id);
}

/** 重试同一份查询复用运行中的报告，避免重复消耗 COS 和后端连接。 */
export function startProfileJob(
  owner: string, body: string, run: (signal: AbortSignal) => Promise<Result>,
): Result {
  const now = Date.now();
  prune(now);
  const fingerprint = createHash("sha256").update(body).digest("hex");
  const active = [...jobs.values()].filter(job => !job.result);
  const existing = active.find(job => job.owner === owner && job.fingerprint === fingerprint);
  if (existing) return pending(existing);
  if (active.length >= maxActive) {
    return { status: 429, body: { code: 429, msg: "服务器正在生成逐秒报告，请稍后重试。" } };
  }
  const job: Job = { id: randomUUID(), owner, fingerprint, expiresAt: now + waitTime };
  jobs.set(job.id, job);
  if (jobs.size > maxResults) {
    const completed = [...jobs.values()].find(known => known.result !== undefined);
    if (completed) jobs.delete(completed.id);
  }
  const signal = AbortSignal.timeout(waitTime);
  void Promise.resolve().then(() => run(signal)).then(
    result => { job.result = result; },
    () => {
      job.result = signal.aborted
        ? { status: 504, body: { code: 504, msg: "逐秒报告读取超时，请缩短日期范围后重试。" } }
        : { status: 502, body: { code: 502, msg: "暂时无法读取报告数据，请稍后重试。" } };
    },
  ).finally(() => { job.expiresAt = Date.now() + resultTime; });
  return pending(job);
}

/** 轮询只返回当前登录会话创建的报告。 */
export function readProfileJob(owner: string, id: string): Result {
  prune(Date.now());
  const job = jobs.get(id);
  if (!job || job.owner !== owner) {
    return { status: 404, body: { code: 404, msg: "报告任务不存在或已过期，请重新生成。" } };
  }
  return job.result ?? pending(job);
}
