import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOOL_POLICY_META,
  canUseTool,
  hasPermission,
  isSelfMonitorPreferenceWrite,
} from "../src/lib/ai-action-policy.ts";

const viewerWithMonitor = {
  user: {
    userId: 10,
    tenantId: "000000",
    deptId: 100,
    userName: "viewer1",
    status: "0",
    roles: [{ roleKey: "viewer", status: "0" }],
  },
  permissions: ["gbos2:monitor:read", "gbos2:report:read"],
};

const viewerNoMonitor = {
  user: {
    userId: 11,
    tenantId: "000000",
    deptId: 100,
    userName: "viewer2",
    status: "0",
    roles: [{ roleKey: "viewer", status: "0" }],
  },
  permissions: ["gbos2:report:read"],
};

const partialAdmin = {
  user: {
    userId: 2,
    tenantId: "000000",
    deptId: 100,
    userName: "ops_admin",
    status: "0",
    roles: [{ roleKey: "gbos_admin", status: "0" }],
  },
  permissions: ["gbos2:monitor:read", "gbos2:rule:write", "gbos2:alarm:handle"],
};

const superAdmin = {
  user: {
    userId: 1,
    tenantId: "000000",
    deptId: 100,
    userName: "admin",
    status: "0",
    roles: [{ roleKey: "superadmin", status: "0" }],
  },
  permissions: ["*:*:*"],
};

test("two-tier policy classifies low-risk self preferences as auto and high-impact mutations as confirm", () => {
  assert.equal(TOOL_POLICY_META.set_vehicle_preference.tier, "auto");
  assert.equal(TOOL_POLICY_META.update_monitor_habit.tier, "auto");
  for (const name of [
    "propose_alarm_handling",
    "propose_batch_alarm_handling",
    "propose_rule_change",
    "propose_vehicle_update",
    "propose_fence_change",
    "propose_maintenance_record",
    "propose_vehicle_command",
  ]) {
    assert.equal(TOOL_POLICY_META[name].tier, "confirm", `${name} must require confirmation`);
    assert.equal(TOOL_POLICY_META[name].requiresAdmin, true, `${name} must require admin`);
  }
});

test("viewer can only use Tier 1 personal preferences when holding monitor:read and never Tier 2 admin writes", () => {
  assert.equal(canUseTool(viewerWithMonitor, "set_vehicle_preference"), true);
  assert.equal(canUseTool(viewerWithMonitor, "update_monitor_habit"), true);
  assert.equal(canUseTool(viewerWithMonitor, "search_vehicles"), true);
  assert.equal(canUseTool(viewerWithMonitor, "propose_alarm_handling"), false);
  assert.equal(canUseTool(viewerWithMonitor, "propose_rule_change"), false);
  assert.equal(canUseTool(viewerWithMonitor, "propose_vehicle_command"), false);

  assert.equal(canUseTool(viewerNoMonitor, "set_vehicle_preference"), false);
  assert.equal(canUseTool(viewerNoMonitor, "update_monitor_habit"), false);
});

test("partial admin only sees tools matching explicit Sa-Token permissions", () => {
  assert.equal(canUseTool(partialAdmin, "propose_rule_change"), true);
  assert.equal(canUseTool(partialAdmin, "propose_alarm_handling"), true);
  assert.equal(canUseTool(partialAdmin, "propose_vehicle_command"), false);
  assert.equal(canUseTool(partialAdmin, "propose_fence_change"), false);
  assert.equal(canUseTool(partialAdmin, "propose_vehicle_update"), false);

  assert.equal(hasPermission(superAdmin, "gbos2:command:write"), true);
  assert.equal(canUseTool(superAdmin, "propose_vehicle_command"), true);
});

test("self-service monitor preference PUT matcher strictly limits endpoints", () => {
  assert.equal(isSelfMonitorPreferenceWrite("PUT", "/gbos2/monitor/habit"), true);
  assert.equal(isSelfMonitorPreferenceWrite("PUT", "/gbos2/monitor/vehicles/VEH-01/preference"), true);
  assert.equal(isSelfMonitorPreferenceWrite("POST", "/gbos2/monitor/habit"), false);
  assert.equal(isSelfMonitorPreferenceWrite("PUT", "/gbos2/fences/1"), false);
  assert.equal(isSelfMonitorPreferenceWrite("DELETE", "/gbos2/monitor/vehicles/VEH-01/preference"), false);
});
