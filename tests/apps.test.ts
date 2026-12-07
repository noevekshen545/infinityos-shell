import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN_APP_IDS, isHiddenApp, keyOf, sameApp } from "../src/apps";

test("Domicile reference-shell apps stay out of the InfinityOS menu", () => {
  for (const id of HIDDEN_APP_IDS) {
    assert.equal(isHiddenApp(id), true, id);
    assert.equal(isHiddenApp(id.replace(/\.desktop$/, "")), true, id);
  }
  assert.equal(isHiddenApp("domicile-settings.desktop"), true);
  assert.equal(isHiddenApp("org.example.Editor.desktop"), false);
});

test("desktop ids compare without their extension or case", () => {
  assert.equal(keyOf("Firefox.Desktop"), "Firefox");
  assert.equal(sameApp("firefox.desktop", "Firefox"), true);
  assert.equal(sameApp("domicile-settings.desktop", "domicile-history.desktop"), false);
});
