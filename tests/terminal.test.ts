import assert from "node:assert/strict";
import test from "node:test";
import { isReadlineAbortError } from "../src/terminal.js";

test("recognizes readline cancellation as a normal terminal close", () => {
  const error = new Error("The question was aborted");
  error.name = "AbortError";

  assert.equal(isReadlineAbortError(error), true);
});

test("does not hide unrelated errors", () => {
  assert.equal(isReadlineAbortError(new Error("Unexpected failure")), false);
  assert.equal(isReadlineAbortError("AbortError"), false);
});
