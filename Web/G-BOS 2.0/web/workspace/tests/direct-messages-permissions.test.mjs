import assert from "node:assert/strict";
import test from "node:test";
import { viewerRequest } from "../src/lib/access-policy.ts";

test("viewer can use direct messages, but gains no unrelated write endpoints", () => {
  for (const path of ["contacts", "unread", "events", "threads/200", "shared-reports/1"]) {
    assert.equal(viewerRequest("GET", "/gbos2/messages/" + path), true);
  }
  for (const action of ["text", "read", "shares"]) {
    assert.equal(viewerRequest("POST", "/gbos2/messages/threads/200/" + action), true);
  }
  for (const path of ["threads/0/text", "threads/200/remove", "threads/200/agent-shares", "shared-reports/1"]) {
    assert.equal(viewerRequest("POST", "/gbos2/messages/" + path), false);
  }
  assert.equal(viewerRequest("PUT", "/gbos2/messages/threads/200/text"), false);
});
