import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_SETTINGS,
  LOCK_DESIGNS,
  normaliseLockDesign,
  normaliseSettings,
} from "../src/core";
import {
  LOCK_DESIGN_META,
  lockDesignById,
  lockDesignModified,
  lockDesignPatch,
} from "../src/lock-designs";

const ALLOWED_PATCH_KEYS = new Set([
  "lockBackground",
  "lockBlur",
  "lockDim",
  "lockLayout",
  "lockShowClock",
  "lockShowDate",
  "lockShowUser",
  "lockShowAvatar",
  "lockClockSeconds",
  "lockShowWidgets",
  "lockShowActions",
  "lockShowNotifications",
]);

test("every lock design has unique metadata and a complete patch", () => {
  const ids = LOCK_DESIGN_META.map((design) => design.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], "infinity");
  assert.deepEqual([...ids].sort(), [...LOCK_DESIGNS].sort());

  for (const design of LOCK_DESIGN_META) {
    assert.ok(design.nameRu.trim().length > 0);
    assert.ok(design.nameEn.trim().length > 0);
    assert.ok(design.descriptionRu.trim().length > 0);
    assert.ok(design.descriptionEn.trim().length > 0);
    assert.equal(lockDesignById(design.id).id, design.id);
    assert.deepEqual(lockDesignPatch(design.id), design.patch);
  }
});

test("lock design patches do not touch widgets, title or auth fields", () => {
  for (const design of LOCK_DESIGN_META) {
    assert.ok(!("lockWidgets" in design.patch), design.id);
    assert.ok(!("lockTitle" in design.patch), design.id);
    assert.ok(!("clockFormat" in design.patch), design.id);
    for (const key of Object.keys(design.patch)) {
      assert.ok(ALLOWED_PATCH_KEYS.has(key), `${design.id}.${key}`);
    }
  }
});

test("lock designs normalise to built-ins", () => {
  assert.equal(DEFAULT_SETTINGS.lockDesign, "infinity");
  assert.equal(normaliseLockDesign(undefined), "infinity");
  assert.equal(normaliseLockDesign("aurora"), "aurora");
  assert.equal(normaliseLockDesign("photo"), "photo");
  assert.equal(normaliseLockDesign("neon"), "infinity");
  assert.equal(normaliseLockDesign("../evil"), "infinity");
  assert.equal(normaliseSettings({}).lockDesign, "infinity");
  assert.equal(
    normaliseSettings({ lockDesign: "minimal" }).lockDesign,
    "minimal",
  );
});

test("the selected preset reports manual changes", () => {
  const base = normaliseSettings({
    ...DEFAULT_SETTINGS,
    ...lockDesignPatch("minimal"),
    lockDesign: "minimal",
  });
  assert.equal(lockDesignModified(base, "minimal"), false);
  assert.equal(
    lockDesignModified({ ...base, lockBlur: 12 }, "minimal"),
    true,
  );
});
