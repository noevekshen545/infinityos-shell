import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatLap,
  formatStopwatch,
  formatTimer,
  ringProgress,
} from "../src/clock-utils";

test("stopwatch formats minutes, hours and centiseconds", () => {
  assert.deepEqual(formatStopwatch(0), { main: "00:00", fraction: "00" });
  assert.deepEqual(formatStopwatch(12_345), { main: "00:12", fraction: "34" });
  assert.deepEqual(formatStopwatch(3_661_234), {
    main: "01:01:01",
    fraction: "23",
  });
});

test("timer rounds up to whole seconds", () => {
  assert.equal(formatTimer(0), "00:00:00");
  assert.equal(formatTimer(1000), "00:00:01");
  assert.equal(formatTimer(299_999), "00:05:00");
  assert.equal(formatTimer(3_600_000), "01:00:00");
});

test("lap formatting includes the split", () => {
  assert.equal(formatLap(65_123), "01:05.12");
});

test("ring progress is clamped", () => {
  assert.equal(ringProgress(30, 60), 0.5);
  assert.equal(ringProgress(0, 60), 0);
  assert.equal(ringProgress(90, 60), 1);
  assert.equal(ringProgress(10, 0), 0);
});
