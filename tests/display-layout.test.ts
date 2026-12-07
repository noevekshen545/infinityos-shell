import assert from "node:assert/strict";
import { test } from "node:test";
import {
  displayAt,
  displayForBox,
  nearestDisplay,
  virtualBounds,
} from "../src/display-layout";

const displays = [
  { name: "left", x: 0, y: 0, width: 1920, height: 1080 },
  { name: "right", x: 1920, y: 0, width: 2560, height: 1440 },
];

test("displayAt finds the monitor under a point", () => {
  assert.equal(displayAt(displays, 10, 10)?.name, "left");
  assert.equal(displayAt(displays, 2000, 100)?.name, "right");
  assert.equal(displayAt(displays, 5000, 5000), undefined);
});

test("nearestDisplay falls back to the closest monitor", () => {
  assert.equal(nearestDisplay(displays, 1900, 500)?.name, "left");
  assert.equal(nearestDisplay(displays, 1950, 500)?.name, "right");
  assert.equal(nearestDisplay([], 10, 10), undefined);
});

test("displayForBox uses the largest overlap, not the primary", () => {
  assert.equal(
    displayForBox(displays, { x: 1800, y: 100, width: 400, height: 300 })?.name,
    "right",
  );
  assert.equal(
    displayForBox(displays, { x: 1700, y: 100, width: 300, height: 300 })?.name,
    "left",
  );
  assert.equal(
    displayForBox(displays, { x: 9000, y: 9000, width: 100, height: 100 })?.name,
    "right",
  );
});

test("virtualBounds covers every monitor", () => {
  assert.deepEqual(virtualBounds(displays, { x: 0, y: 0, width: 1, height: 1 }), {
    x: 0,
    y: 0,
    width: 4480,
    height: 1440,
  });
  assert.deepEqual(virtualBounds([], { x: 1, y: 2, width: 3, height: 4 }), {
    x: 1,
    y: 2,
    width: 3,
    height: 4,
  });
});
