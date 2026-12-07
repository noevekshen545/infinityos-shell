import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_RECOVERIES,
  RECOVERY_WINDOW_MS,
  recoveryAllowed,
  recoveriesInWindow,
  rememberRecovery,
} from "../src/shell-supervisor";

test("only recent, finite recovery timestamps count", () => {
  const now = 1_000_000;
  assert.deepEqual(
    recoveriesInWindow(
      [now - 1000, now - RECOVERY_WINDOW_MS - 1, now + 5, "x", Number.NaN],
      now,
    ),
    [now - 1000],
  );
});

test("the supervisor stops after three reloads in five minutes", () => {
  const now = 2_000_000;
  let events: number[] = [];
  for (let index = 0; index < MAX_RECOVERIES; index += 1) {
    assert.equal(recoveryAllowed(events, now), true);
    events = rememberRecovery(events, now);
  }
  assert.equal(recoveryAllowed(events, now), false);
  assert.equal(recoveryAllowed(events, now + RECOVERY_WINDOW_MS + 1), true);
});

test("a malformed event list cannot disable recovery", () => {
  assert.equal(recoveryAllowed([null, undefined, {}, "1e9"], 5), true);
  assert.deepEqual(rememberRecovery([null, {}], 5), [5]);
});
