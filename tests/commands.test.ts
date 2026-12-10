import assert from "node:assert/strict";
import test from "node:test";
import { handleInput } from "../src/commands.js";

test("routes the supported commands", () => {
  assert.deepEqual(handleInput("/help"), { kind: "help" });
  assert.deepEqual(handleInput("/history"), { kind: "history" });
  assert.deepEqual(handleInput("/clear"), { kind: "clear" });
  assert.deepEqual(handleInput("/exit"), { kind: "exit" });
});

test("ordinary text is passed to the agent", () => {
  assert.deepEqual(handleInput("помоги с кодом"), { kind: "input" });
});
