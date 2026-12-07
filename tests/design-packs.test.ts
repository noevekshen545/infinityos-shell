import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELL_DESIGNS } from "../src/core";
import { SHELL_DESIGNS_META } from "../src/design-packs";

const NEW_DESIGNS = ["noctalia", "notch", "atelier", "signal", "mosaic"] as const;

test("every shell design has one metadata pack with a valid id", () => {
  const ids = SHELL_DESIGNS_META.map((design) => design.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), [...SHELL_DESIGNS].sort());
  for (const design of SHELL_DESIGNS_META) {
    assert.match(design.id, /^[a-z0-9-]+$/);
    assert.ok(design.nameEn.trim().length > 0);
    assert.ok(design.nameRu.trim().length > 0);
    assert.ok(design.descriptionEn.trim().length > 0);
    assert.ok(design.descriptionRu.trim().length > 0);
  }
});

test("the 2026 concepts are selectable shell designs", () => {
  for (const id of NEW_DESIGNS) {
    assert.ok((SHELL_DESIGNS as readonly string[]).includes(id), id);
    assert.ok(SHELL_DESIGNS_META.some((design) => design.id === id), id);
  }
});
