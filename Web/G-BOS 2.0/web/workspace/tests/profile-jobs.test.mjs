import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  isOriginalProfileTemplate, profileJobOwner, readProfileJob, startProfileJob,
} from "../src/server/reports/profile-jobs.ts";

test("specialized archive reports return a ticket while COS reads are still running", async () => {
  const owner = profileJobOwner("tenant", "dept", "member", "session");
  let finish;
  let calls = 0;
  const run = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
  const first = startProfileJob(owner, '{"template":"regen_trip"}', run);
  assert.equal(first.status, 202);
  const id = first.body.data.jobId;
  assert.deepEqual(startProfileJob(owner, '{"template":"regen_trip"}', run), first);
  assert.deepEqual(readProfileJob(owner, id), first);
  assert.equal(readProfileJob(profileJobOwner("tenant", "dept", "member", "other-session"), id).status, 404);
  assert.equal(readProfileJob(profileJobOwner("tenant", "other-dept", "member", "session"), id).status, 404);
  assert.equal(readProfileJob(profileJobOwner("other-tenant", "dept", "member", "session"), id).status, 404);
  await setImmediate();
  assert.equal(calls, 1);
  const report = { status: 200, body: { code: 200, data: { regenReport: { status: "available" } } } };
  finish(report);
  await setImmediate();
  assert.deepEqual(readProfileJob(owner, id), report);
});

test("only VCU data quality and energy recovery use the specialized path", () => {
  assert.equal(isOriginalProfileTemplate("regen_trip"), true);
  assert.equal(isOriginalProfileTemplate("vcu_data_quality"), true);
  assert.equal(isOriginalProfileTemplate("comprehensive"), false);
});
