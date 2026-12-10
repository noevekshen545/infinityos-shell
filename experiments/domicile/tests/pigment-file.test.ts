import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dataUrlBytes,
  planPigmentSave,
  unwrapFileResult,
} from "../src/pigment-file";

test("Pigment projects go to Documents and images go to Pictures", () => {
  assert.deepEqual(planPigmentSave("pigment-project.json", "application/json"), {
    name: "pigment-project.json",
    folder: "Documents/Pigment",
    json: true,
    mime: "application/json",
  });
  assert.deepEqual(planPigmentSave("sunset", "image/png"), {
    name: "sunset.png",
    folder: "Pictures/Pigment",
    json: false,
    mime: "image/png",
  });
  assert.equal(planPigmentSave("photo", "image/jpeg").name, "photo.jpg");
  assert.equal(planPigmentSave("art.webp", "").mime, "image/webp");
});

test("Pigment file names cannot escape their folder", () => {
  const traversal = planPigmentSave("../../.ssh/authorized_keys", "image/png");
  assert.equal(traversal.name, "authorized_keys.png");
  assert.equal(traversal.folder, "Pictures/Pigment");

  assert.equal(planPigmentSave("..", "image/png").name, "pigment.png");
  assert.equal(planPigmentSave("my:art*?", "image/png").name, "myart.png");
  assert.equal(planPigmentSave("   ", "application/json").name, "pigment.json");

  const long = planPigmentSave(`${"x".repeat(300)}.png`, "image/png");
  assert.ok(long.name.length <= 96, long.name);
  assert.ok(long.name.endsWith(".png"));
});

test("data URLs decode as base64 or percent-encoded text", () => {
  assert.deepEqual([...dataUrlBytes("data:image/png;base64,AAEC")], [0, 1, 2]);
  assert.equal(
    new TextDecoder().decode(dataUrlBytes("data:text/plain,hello%20world")),
    "hello world",
  );
  assert.throws(() => dataUrlBytes("not-a-data-url"), /invalid data URL/);
});

test("file Results are unwrapped without losing the engine error", () => {
  assert.deepEqual(
    unwrapFileResult({ isOk: () => true, unwrap: () => "written" }),
    { ok: true, error: "", value: "written" },
  );
  const failure = unwrapFileResult({
    isOk: () => false,
    match: (matchers: { Err: (error: unknown) => unknown }) =>
      matchers.Err({ message: "permission denied" }),
  });
  assert.equal(failure.ok, false);
  assert.equal(failure.error, "permission denied");
  // Older engines return a bare value rather than a Result.
  assert.deepEqual(unwrapFileResult(undefined), { ok: true, error: "", value: undefined });
});
