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
const { sourceContext,addCustomKnowledgeDoc, findMaintenanceSop, searchKnowledge } = await import("../src/server/ai/rag.ts");
const { analyzeVehicleReport } = await import("../src/server/ai/report-analyzer.ts");
const { analyzeSubsystemRows, faultCodeVariants, lookupFaultCode } = await import("../src/components/sites/gbos/subsystem-analyzer.ts");
const { extractEventIdHint, finalizeAgentWidgets, runAgentChat, selectToolsForTurn } = await import("../src/server/ai/agent.ts");
const {planSearch}=await import("../src/server/ai/retrieval-strategy.ts");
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

test("asking whether the fleet needs alarm handling answers directly without a proposal", async t => {
  const prompt = "请结合故障码 0x0476 (01142)（电机水循环冷却温度过高）和冻结帧，分析 车队 的排查步骤与是否需要处理报警。查 2026-12-01 至 2026-12-07。";
  let queries = 0;
  mockBackend(t, (path, body) => {
    queries++;
    assert.equal(path, "/gbos2/events/query");
    assert.deepEqual(body.filters, { from: "2026-12-01", to: "2026-12-07", faultOnly: "true", faultCode: "01142" });
    return { rows: [], total: 0 };
  });
  const result = await runAgentChat(ctx, [{ role: "user", content: prompt }], {
    lastVehicleId: "unrelated-vehicle", lastVehicleName: "SIM-099",
  });
  assert.equal(queries, 1);
  assert.equal(result.mode, "local-rag");
  assert.equal(result.reply, "2026-12-01 至 2026-12-07，授权车队未查到 01142 报警。请提供报警事件 ID，或车牌和触发时间，先核对冻结帧再判断是否处置。");
  assert.deepEqual(result.confirmations, []);
  assert.equal(result.updatedContext.lastVehicleId, undefined);
  assert.ok(result.citations.every(citation => citation.title.startsWith("故障码 01142")));
  for (const compact of [true, false]) {
    const tools = selectToolsForTurn(prompt, compact, ctx.identity).tools;
    assert.ok(tools.every(tool => !/^propose_(?:batch_)?alarm_handling$/.test(tool.function.name)));
  }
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

test("analyzeVehicleReport evaluates operation and CAN data normally even when gpsPoints is 0", async t => {
  const directory = mkdtempSync(join(tmpdir(), "gbos-report-ai-test-"));
  const previous = process.env.GBOS2_AI_DIR;
  process.env.GBOS2_AI_DIR = join(directory, "sessions");
  t.after(() => {
    if (previous === undefined) delete process.env.GBOS2_AI_DIR;
    else process.env.GBOS2_AI_DIR = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  const insights = await analyzeVehicleReport(
    {
      scope: "vehicle",
      vehicleIds: ["sg-1"],
      vehicleCount: 1,
      from: "2026-11-24",
      to: "2026-11-30",
      dailyMileage: [{ date: "2026-11-24", mileage: 46.5 }],
      summary: {
        totalMileage: 46.5,
        totalPoints: 1200,
        operationSamples: 1200,
        gpsPoints: 0,
        maxSpeed: 58,
        movingAvgSpeed: 31.2,
        totalAlarms: 0,
        totalFaults: 0,
      },
      subsystemAnalysis: { system: "vehicleControlUnit", sampleCount: 60 },
    },
    { tenantId: "t1", userId: "u1" },
    { tenantId: "t1", deptId: "1", userId: "u1", permissions: [], roles: [] },
  );
  assert.doesNotMatch(insights.executiveSummary, /缺少有效定位样本/);
  assert.match(insights.executiveSummary, /缺定位仅影响轨迹与 GPS 里程/);

  assert.ok(faultCodeVariants("0x044E").includes("01102"));
  assert.ok(faultCodeVariants("01102").includes("0x044E"));
  const decoded = lookupFaultCode("0x044E");
  assert.equal(decoded.normalizedCode, "01102");
  assert.equal(decoded.matchedDictionary, true);
  assert.match(decoded.description, /蓄电池电压过低/);

  const hexFaultReport = await analyzeVehicleReport(
    {
      scope: "vehicle",
      vehicleIds: ["sg-1"],
      vehicleCount: 1,
      from: "2026-11-24",
      to: "2026-11-30",
      forceRefresh: true,
      summary: { totalMileage: 46.5, totalPoints: 100, operationSamples: 100, gpsPoints: 0, totalAlarms: 1, totalFaults: 1 },
      faultCodes: [{ faultCode: "0x044E", eventType: "整车故障", occurrences: 3, durationSeconds: 180 }],
    },
    { tenantId: "t1", userId: "u1" },
    { tenantId: "t1", deptId: "1", userId: "u1", permissions: [], roles: [] },
  );
  assert.match(hexFaultReport.faultDiagnostics[0].protocolRef, /01102/);
  assert.match(hexFaultReport.faultDiagnostics[0].diagnosticNote, /蓄电池电压过低/);

  // 验证 0xFFFF 上电瞬态值 (6553.5V / 5553.5A) 自动清洗，且停驶占比/低里程异常处理在摘要中透出
  const subCleaned = analyzeSubsystemRows(
    [
      { vehicleId: "v1", 车牌号: "测试车", 数据时间: "2026-10-15T08:00:00Z", "电池电压(V) [S0101010034]": 6553.5, "电池放电/充电电流(A) [S0101010031]": 5553.5 },
      { vehicleId: "v1", 车牌号: "测试车", 数据时间: "2026-10-15T08:00:02Z", "电池电压(V) [S0101010034]": 663.2, "电池放电/充电电流(A) [S0101010031]": -45.0 },
    ],
    "vehicleControlUnit",
  );
  assert.equal(subCleaned.filteredTransientCount, 2);
  const vStat = subCleaned.numericSignals.find(s => s.field.includes("电池电压"));
  assert.equal(vStat?.max, 663.2);

  const deepInsights = await analyzeVehicleReport(
    {
      scope: "fleet",
      vehicleCount: 2,
      from: "2026-11-24",
      to: "2026-11-26",
      forceRefresh: true,
      summary: { totalMileage: 100, totalPoints: 200, operationSamples: 200, gpsPoints: 0, totalAlarms: 10, totalFaults: 10, levelCounts: { level3: 10 } },
      faultCodes: [{ faultCode: "01116", eventType: "充电插枪与行车上电互斥", occurrences: 8, durationSeconds: 50000 }],
      faultReport: {
        summary: { totalCount: 10, vehicleCount: 2, uncataloguedCodeCount: 2, topDurationCode: "01116", topDurationSharePct: 96.2 },
      },
      fleetOps: {
        lowMileageOutliers: [{ date: "2026-10-16", mileageKm: 0.6, energyKwh: 3.04, rawEc100km: 506.67 }],
      },
      regenReport: {
        summary: { plateNo: "香港威力-257510004", regenKwh: 39.1867, regenContributionPct: 19.82, equivalentRangeKm: 49.31, estimatedCapacityKwh: 124.0 },
      },
    },
    { tenantId: "t1", userId: "u1" },
    { tenantId: "t1", deptId: "1", userId: "u1", permissions: [], roles: [] },
  );
  assert.match(deepInsights.executiveSummary, /96\.2%/);
  assert.match(deepInsights.executiveSummary, /2 类未收录码/);
  assert.match(deepInsights.executiveSummary, /39\.19 kWh/);
  assert.match(deepInsights.executiveSummary, /124 kWh/);
});

test("eventId prompts route to freeze-frame lookup and isolate target widgets", async t => {
  const hyphenId = "orig-fault-43573e02-53a7-4184-bf30-5077155fa284-2026-12-03-346";
  const pipeId = "orig-alarm|aaf7715c-722d-47f1-aeef-75abe89b1d96|2026-12-03|1";
  assert.equal(extractEventIdHint(`查报警事件 ID ${hyphenId}。只给关键证据`), hyphenId);
  assert.equal(extractEventIdHint(`核查 ${pipeId}`), pipeId);

  const selected = selectToolsForTurn(`查报警事件 ID ${hyphenId}。`, true, ctx.identity).tools.map(x => x.function.name);
  assert.ok(selected.includes("correlate_fault_freeze_frame"));

  const filtered = finalizeAgentWidgets(
    [
      { kind: "risk_strip", title: "澳洲-268710004 · 超速报警", vehicleId: "other-1", eventId: "orig-alarm|other|2026-12-03|1" },
      { kind: "freeze_strip", title: "冻结帧关联：WZ3357", vehicleId: "43573e02-53a7-4184-bf30-5077155fa284", eventId: hyphenId },
      { kind: "risk_strip", title: "WZ3357 · 超速报警", vehicleId: "43573e02-53a7-4184-bf30-5077155fa284", eventId: "orig-alarm|43573e02|2026-12-01|1" },
    ],
    { eventId: hyphenId, vehicleId: "43573e02-53a7-4184-bf30-5077155fa284", fleetScope: false },
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].kind, "freeze_strip");

  mockBackend(t, path => {
    if (path.startsWith("/gbos2/events/")) {
      return {
        _id: hyphenId,
        vehicleId: "43573e02-53a7-4184-bf30-5077155fa284",
        车辆: "WZ3357",
        故障码: "0x046C",
        原始故障码: "0x046C",
        报警类型: "整车气压（低于6BAR）过低故障",
        报警开始时间: "2026-12-03T04:04:57Z",
        处理状态: "历史归档",
      };
    }
    return { total: 0, rows: [] };
  });
  const res = await toolCorrelateFaultFreezeFrame(ctx, { eventId: hyphenId });
  assert.equal(res.data.vehicleId, "43573e02-53a7-4184-bf30-5077155fa284");
  assert.equal(res.data.evidence?.code, "0x046C");
  assert.equal(res.widgets?.[0]?.kind, "freeze_strip");
});


test("technical parents preserve complete page, select one child and isolate tenants and versions",t=>{
 const dir=mkdtempSync(join(tmpdir(),"gbos-parent-"));
 const old=process.env.GBOS2_AI_DIR;
 process.env.GBOS2_AI_DIR=join(dir,"sessions");
 t.after(()=>{if(old===undefined)delete process.env.GBOS2_AI_DIR;else process.env.GBOS2_AI_DIR=old;rmSync(dir,{recursive:true,force:true})});
 const fit={vehicleModel:"TEST42",controller:"MCU",firmware:"1.1",protocolVersion:"V1"};
 const body="## 第7页\n"+"CANQZ 参数标定。".repeat(160);
 const doc=addCustomKnowledgeDoc("qa",{title:"台架规范",source:"测试.pdf",fit,content:body+"\n## 第8页\n后续章节"});
 const id=doc.docIds[1];
 const context=sourceContext("qa",id);
 assert.equal(context.parts.map(p=>p.content).join("").trim(),body);
 assert.equal(sourceContext("other",id),null);
 const query=f=>searchKnowledge("CANQZ",{tenantId:"qa",fit:f}).filter(h=>h.doc.source==="测试.pdf");
 assert.equal(query(fit).length,1);
 for(const key of Object.keys(fit))assert.equal(query({...fit,[key]:"OTHER"}).length,0);
 assert.equal(sourceContext("qa",doc.docIds.at(-1)).doc.location,"第8页");
});
test("source metadata resolves original rule and protocol pages",()=>{
 const rule=sourceContext("qa","resolve-3").doc;
 assert.equal(rule.location,"(第3行)");
 assert.deepEqual(rule.fit,{vehicleModel:"WSD5351R1EV",controller:"VCU",protocolVersion:"V0.1"});
 const page=sourceContext("qa","mcu-pdf-p15");
 assert.equal(page.doc.fit.controller,"MCU");
 assert.equal(page.parts.length,2);
 assert.match(page.parts.map(p=>p.content).join(""),/MCU 逻辑/);
});

test("retrieval routing distinguishes mechanism, cause, subqueries and explicit selection",()=>{
 assert.equal(planSearch("协议 01142").kind,"direct");
 assert.equal(planSearch("电机过热可能的原因").kind,"hypothesis");
 assert.equal(planSearch("电机限速背后的控制逻辑").kind,"back");
 assert.deepEqual(planSearch("加速踏板和制动踏板").queries,["加速踏板","制动踏板"]);
 assert.equal(planSearch("直接检索：电机过热的原因").kind,"direct");
 assert.equal(planSearch("子问题检索：踏板、制动、电压、车速、扭矩").omitted,true);
});

test("local-rag handles greeting, signal definition, fault meaning, and multi-branch snippet summary", async t => {
  mockBackend(t, path => {
    if (path === "/gbos2/events/query") return { total: 0, rows: [] };
    return { total: 0, rows: [] };
  });

  const greet = await runAgentChat(ctx, [{ role: "user", content: "你好，请问你是谁？能帮我做什么？" }]);
  assert.equal(greet.mode, "local-rag");
  assert.deepEqual(greet.toolTrace, []);
  assert.deepEqual(greet.citations, []);
  assert.match(greet.reply, /G-BOS 车联网智能助手/);

  const colloquial = await runAgentChat(
    ctx,
    [{ role: "user", content: "油门踩了多少看哪个开度信号" }],
    { lastVehicleId: "v-mem", lastVehicleName: "SIM-MEM" },
  );
  assert.equal(colloquial.toolTrace.some(step => step.tool === "search_knowledge"), true);
  assert.match(colloquial.reply, /加速踏板开度/);
  assert.doesNotMatch(colloquial.reply, /请指定一辆可见车辆/);

  const faultMeaning = await runAgentChat(ctx, [{ role: "user", content: "故障码 01136 对应什么" }]);
  assert.match(faultMeaning.reply, /故障码 01136（2级）/);
  assert.match(faultMeaning.reply, /电机温度大于150℃/);

  const back = await runAgentChat(ctx, [{ role: "user", content: "电机限速背后的控制逻辑" }]);
  assert.match(back.reply, /MCU 逻辑/);
  assert.doesNotMatch(back.reply, /\n威驰腾（福建）汽车有限公司$/);

  const split = await runAgentChat(ctx, [{ role: "user", content: "加速踏板开度和制动踏板开度" }]);
  assert.match(split.reply, /加速踏板开度/);
  assert.match(split.reply, /制动踏板开度/);

  const oralGreet = await runAgentChat(ctx, [{ role: "user", content: "你能干啥？" }]);
  assert.deepEqual(oralGreet.toolTrace, []);
  assert.deepEqual(oralGreet.citations, []);
  assert.match(oralGreet.reply, /G-BOS 车联网智能助手/);

  for (const noise of ["？？？", "what？", "wtf", "为什么这样"]) {
    const res = await runAgentChat(ctx, [{ role: "user", content: noise }]);
    assert.deepEqual(res.toolTrace, [], `expected no tool call for ${noise}`);
    assert.deepEqual(res.citations, [], `expected no citations for ${noise}`);
    assert.match(res.reply, /无法定位到具体的车辆或技术资料/);
  }
  assert.equal(planSearch("为什么这样").kind, "direct");

  const offTopic = await runAgentChat(ctx, [{ role: "user", content: "今天天气怎么样" }]);
  assert.deepEqual(offTopic.citations, []);
  assert.match(offTopic.reply, /未在当前知识库中找到/);
});
