import test from "node:test";
import assert from "node:assert/strict";
import { mruClampToExistingTabs, mruPush, mruRemove } from "../background/mru.js";

test("mruPush moves tab to front and dedupes", () => {
  assert.deepEqual(mruPush([3, 2, 1], 2), [2, 3, 1]);
  assert.deepEqual(mruPush([], 9), [9]);
});

test("mruRemove removes tab id", () => {
  assert.deepEqual(mruRemove([3, 2, 1], 2), [3, 1]);
});

test("mruClampToExistingTabs removes stale ids", () => {
  const set = new Set([1, 3]);
  assert.deepEqual(mruClampToExistingTabs([3, 2, 1], set), [3, 1]);
});

