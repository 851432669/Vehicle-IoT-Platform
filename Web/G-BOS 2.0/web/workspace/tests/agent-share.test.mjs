import assert from "node:assert/strict";
import test from "node:test";
import { AGENT_REPLY_LIMIT, agentSharePreview, isAgentShareSource } from "../src/lib/agent-share.ts";

const id = "62be23a0-c4f3-4d59-8ba6-5d015b096e5d";
test("the share selector accepts persisted assistant replies", () => {
  assert.equal(isAgentShareSource(id, "a-" + id), true);
  assert.equal(isAgentShareSource(id, "u-" + id), false);
  assert.equal(isAgentShareSource(id, "welcome"), false);
  assert.equal(isAgentShareSource("../" + id, "a-" + id), false);
});

test("preview matches the server snapshot and truncates only at a character boundary", () => {
  assert.deepEqual(agentSharePreview("  **结论**\n证据  "), { text: "**结论**\n证据", shortened: false });
  const text = "车".repeat(AGENT_REPLY_LIMIT - 1) + "🚎" + "extra";
  const preview = agentSharePreview(text);
  assert.equal(Array.from(preview.text).length, AGENT_REPLY_LIMIT);
  assert(preview.text.endsWith("🚎"));
  assert.equal(preview.shortened, true);
});
