import test from "node:test";
import assert from "node:assert/strict";
import { HANDWRITTEN_SHAKY_BELOW, SHAKY_BELOW, isClearRead } from "../src/lib/scan-rules";

test("a found total with a confident reading is clear", () => {
  assert.equal(isClearRead({ amount: 12.5, confidence: 0.9 }), true);
  assert.equal(isClearRead({ amount: 12.5, confidence: SHAKY_BELOW }), true);
});

test("a reading with no confidence figure is not held back for that alone", () => {
  assert.equal(isClearRead({ amount: 12.5, confidence: null }), true);
});

test("a shaky reading is not clear", () => {
  assert.equal(isClearRead({ amount: 12.5, confidence: SHAKY_BELOW - 0.01 }), false);
});

test("no total, a zero or negative total, or a non-number is never clear", () => {
  for (const amount of [null, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(isClearRead({ amount, confidence: 0.99 }), false, String(amount));
  }
});

test("a handwritten bill is saved from a lower bar than a printed one", () => {
  assert.equal(isClearRead({ amount: 8.5, confidence: 0.5 }), false);
  assert.equal(isClearRead({ amount: 8.5, confidence: 0.5, handwritten: true }), true);
  assert.equal(isClearRead({ amount: 8.5, confidence: HANDWRITTEN_SHAKY_BELOW, handwritten: true }), true);
});

test("handwriting does not excuse a missing amount or a very unsure reading", () => {
  assert.equal(isClearRead({ amount: null, confidence: 0.9, handwritten: true }), false);
  assert.equal(isClearRead({ amount: 0, confidence: 0.9, handwritten: true }), false);
  assert.equal(isClearRead({ amount: 8.5, confidence: HANDWRITTEN_SHAKY_BELOW - 0.01, handwritten: true }), false);
});
