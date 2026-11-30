import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    const adjusted = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}`, import.meta.url).href : specifier;
    if ((adjusted.startsWith(".") || adjusted.startsWith("file:")) &&
        !/\.\w+$/.test(adjusted) && (context.parentURL || "").includes("/src/")) {
      return next(adjusted + ".ts", context);
    }
    return next(adjusted, context);
  },
  load(url, context, next) {
    if (url.endsWith(".json") && !context.importAttributes?.type) {
      return { format: "module", shortCircuit: true, source: "export default " + readFileSync(new URL(url), "utf8") };
    }
    return next(url, context);
  },
});
const {
  parseBeijingTimestamp, toolCorrelateFaultFreezeFrame, toolGetVehicleProfileReport, toolQueryFaultAlarms,
} = await import("../src/server/ai/tools.ts");
const { addCustomKnowledgeDoc, findMaintenanceSop, searchKnowledge } = await import("../src/server/ai/rag.ts");
hooks.deregister();

const ctx = {
  token: "fixture",
  identity: {
    user: { tenantId: "scope-a", userId: 1, status: "0", roles: [{ roleKey: "gbos_admin", status: "0" }] },
    permissions: ["*:*:*"],
  },
};

function mockBackend(t, dispatch) {
  const previous = process.env.GBOS2_API_URL;
  process.env.GBOS2_API_URL = "http://backend.fixture";
  t.after(() => {
    if (previous === undefined) delete process.env.GBOS2_API_URL;
    else process.env.GBOS2_API_URL = previous;
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const data = dispatch(new URL(url).pathname, options.body ? JSON.parse(options.body) : undefined);
    if (data instanceof Error) return Response.json({ code: 403, message: data.message }, { status: 403 });
    return Response.json({ code: 200, data });
  });
}

test("single vehicle report stops for missing or ambiguous vehicles", async t => {
  let resolution = [];
  mockBackend(t, (path) => {
    assert.equal(path, "/gbos2/monitor/vehicles/resolve");
    return resolution;
  });
  assert.match((await toolGetVehicleProfileReport(ctx, { vehicleName: "SIM-404" })).summary, /未在/);
  resolution = [{ id: "v1", name: "SIM-X" }, { id: "v2", name: "SIM-X" }];
  assert.match((await toolGetVehicleProfileReport(ctx, { vehicleName: "SIM-X" })).summary, /多辆车/);
});

test("freeze frame uses alarm vehicle and exact Beijing window; empty and failed queries stay distinct", async t => {
  assert.equal(parseBeijingTimestamp("2026-11-30 00:02:00"), Date.parse("2026-11-29T16:02:00Z"));
  const eventId = "fixture-alarm-1";
  let reads = 0;
  mockBackend(t, (path, body) => {
    if (path === `/gbos2/events/${eventId}`) {
      return { _id: eventId, vehicleId: "v1", 车辆: "SIM-01", 报警开始时间: "2026-11-30 00:02:00", 原始故障码: "01101" };
    }
    reads++;
    assert.deepEqual(body.filters, {
      vehicleId: "v1", from: "2026-11-29T15:52:00.000Z", to: "2026-11-29T16:12:00.000Z",
    });
    if (path.includes("DrivingMotor")) return new Error("fixture permission denied");
    if (path.includes("vehicleControlUnit")) {
      return { total: 2, rows: [
        { vehicleId: "v1", 数据时间: "2026-11-30 00:02:01", 车速: 4 },
        { vehicleId: "v1", 数据时间: "2026-11-30 08:00:00", 车速: 70 },
      ] };
    }
    return { total: 0, rows: [] };
  });
  assert.match((await toolCorrelateFaultFreezeFrame(ctx, { eventId, vehicleId: "wrong" })).summary, /不一致/);
  assert.equal(reads, 0);
  const result = await toolCorrelateFaultFreezeFrame(ctx, { eventId });
  assert.equal(result.data.referenceTime, "2026-11-30 00:02:00");
  assert.equal(result.data.evidence.code, "01101");
  assert.equal(result.data.subsystems[0].sampleCount, 1);
  assert.deepEqual(result.data.subsystems.map(row => row.state), ["partial", "empty", "unavailable", "empty"]);
});

test("alarm evidence carries the database event and filters", async t => {
  mockBackend(t, (path, body) => {
    assert.equal(path, "/gbos2/events/query");
    assert.deepEqual(body.filters, {
      from: "2026-11-24", to: "2026-11-30", vehicleId: "v1", faultOnly: "true",
      faultCode: "01101", 报警等级: "3", 处理状态: "未处理", includeRepeatGroups: "true",
    });
    return {
      total: 2, summary: { repeatGroups: [{ occurrences: 2 }] },
      rows: [{ _id: "event-1", vehicleId: "v1", 车辆: "SIM-01", 原始故障码: "01101", 报警开始时间: "2026-11-29T16:02:00Z" }],
    };
  });
  const answer = await toolQueryFaultAlarms(ctx, {
    from: "2026-11-24", to: "2026-11-30", vehicleId: "v1", faultOnly: true, faultCode: "01101",
    level: 3, unprocessed: true, includeRepeatGroups: true,
  });
  assert.equal(answer.data.evidence[0].occurredAt, "2026-11-30 00:02:00");
  assert.match(answer.widgets[0].askPrompt, /event-1/);
});

test("manufacturer SOP needs exact model, protocol, subsystem and code in the current tenant", t => {
  const directory = mkdtempSync(join(tmpdir(), "gbos-sop-test-"));
  const previous = process.env.GBOS2_AI_DIR;
  process.env.GBOS2_AI_DIR = join(directory, "sessions");
  t.after(() => {
    if (previous === undefined) delete process.env.GBOS2_AI_DIR;
    else process.env.GBOS2_AI_DIR = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  const scope = { vehicleModel: "Fixture", protocolVersion: "V1", subsystem: "VCU", faultCode: "01101" };
  addCustomKnowledgeDoc("scope-a", {
    title: "SOP｜Fixture｜V1｜VCU｜01101", source: "测试手册 V1", content: "测试用核查及复测步骤。",
  });
  assert.equal(findMaintenanceSop("scope-a", scope).length, 1);
  assert.deepEqual(findMaintenanceSop("scope-a", { ...scope, protocolVersion: "V2" }), []);
  assert.deepEqual(findMaintenanceSop("scope-b", scope), []);
  assert.ok(searchKnowledge("Fixture 01101", { tenantId: "scope-a" }).every(hit => !hit.doc.title.startsWith("SOP")));
});
