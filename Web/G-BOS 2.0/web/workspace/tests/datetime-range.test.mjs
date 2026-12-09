import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith(".") || specifier.startsWith("file:")) &&
        !/\.\w+$/.test(specifier) && (context.parentURL || "").includes("/src/")) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
});
const { exclusiveDatetimeEnd, filterRows, initialFilters, normalizeRangeEndpoint } = await import("../src/components/sites/gbos/tableModel.ts");
const { readWorkspaceDrilldown } = await import("../src/components/sites/gbos/workspace-links.ts");
hooks.deregister();

test("datetime range initializes full-day HH:mm:ss bounds and normalizes partial inputs", () => {
  const init = initialFilters([
    { kind: "select", label: "车辆", options: [] },
    { kind: "range", label: "时间", from: "2026-12-03", to: "2026-12-03", precision: "datetime" },
  ]);
  assert.equal(init["时间:from"], "2026-12-03 00:00:00");
  assert.equal(init["时间:to"], "2026-12-03 23:59:59");

  assert.equal(normalizeRangeEndpoint("2026-12-03 12:04:57", "from", "datetime"), "2026-12-03 12:04:57");
  assert.equal(normalizeRangeEndpoint("2026-12-03T12:04", "from", "datetime"), "2026-12-03 12:04:00");
  assert.equal(normalizeRangeEndpoint("2026-12-03T12:04", "to", "datetime"), "2026-12-03 12:04:59");
  assert.equal(normalizeRangeEndpoint("not-a-date", "from", "datetime"), "");

  // Advancing inclusive UI second by +1s yields half-open [from, to) matching QueryWindow.
  assert.equal(exclusiveDatetimeEnd("2026-12-03 12:04:57"), "2026-12-03 12:04:58");
  assert.equal(exclusiveDatetimeEnd("2026-12-03 23:59:59"), "2026-12-04 00:00:00");
});

test("filterRows filters datetime range columns down to the second", () => {
  const rows = [
    { _id: "1", 数据时间: "2026-12-03 12:04:49" },
    { _id: "2", 数据时间: "2026-12-03 12:04:50" },
    { _id: "3", 数据时间: "2026-12-03 12:04:57" },
    { _id: "4", 数据时间: "2026-12-03 12:05:10" },
    { _id: "5", 数据时间: "2026-12-03 12:05:11" },
  ];
  const filters = [{ kind: "range", label: "时间", precision: "datetime" }];
  const cols = [{ key: "数据时间", label: "数据时间" }];
  const matched = filterRows(rows, filters, { "时间:from": "2026-12-03 12:04:50", "时间:to": "2026-12-03 12:05:10" }, cols);
  assert.deepEqual(matched.map(r => r._id), ["2", "3", "4"]);

  globalThis.window = { location: { hash: "#/screen/dbcDataQuery/dbcNewEnergy/vehicleControlUnit?from=2026-12-03%2012:04:50&to=2026-12-03%2012:05:10" } };
  try {
    const drill = readWorkspaceDrilldown();
    assert.equal(drill.from, "2026-12-03 12:04:50");
    assert.equal(drill.to, "2026-12-03 12:05:10");
  } finally {
    delete globalThis.window;
  }
});
