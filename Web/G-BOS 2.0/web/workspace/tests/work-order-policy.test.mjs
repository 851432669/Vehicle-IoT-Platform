import test from "node:test";
import assert from "node:assert/strict";
import { canWorkOrder, isWorkOrderEndpoint, workOrderRoute, workOrderPermissions as p } from "../src/lib/work-order-policy.ts";

const base = "/gbos2/repair-orders";
const id = "d621e8cd-0abe-4716-831c-71b66b64e598";
test("work-order paths declare the exact operation permission", () => {
  assert.deepEqual(workOrderRoute("GET", base), ["read"]);
  assert.deepEqual(workOrderRoute("GET", base + "/candidates"), ["read", "dispatch"]);
  assert.deepEqual(workOrderRoute("POST", base), ["read", "dispatch"]);
  assert.deepEqual(workOrderRoute("POST", base + "/" + id + "/repair"), ["read", "repair"]);
  assert.deepEqual(workOrderRoute("POST", base + "/" + id + "/review"), ["read", "review"]);
  assert.deepEqual(workOrderRoute("POST", base + "/scope"), ["read", "scope"]);
  assert(isWorkOrderEndpoint(base + "/unknown"));
  assert.equal(workOrderRoute("PUT", base + "/" + id), null);
  assert.equal(workOrderRoute("GET", base + "/unknown"), null);
});

test("a scoped technician cannot dispatch, review, or grant", () => {
  const technician = [p.read, p.repair];
  assert(canWorkOrder(technician, "read", "repair"));
  for (const action of ["dispatch", "review", "scope"])
    assert.equal(canWorkOrder(technician, "read", action), false);
  assert(canWorkOrder(["*:*:*"], "read", "review"));
});
