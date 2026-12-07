import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LOCKDOWN_KEYS,
  displayCapability,
  displayVideoConfig,
  keyRepeatConfig,
  lockdownConfig,
  spellcheckConfig,
} from "../src/domicile-settings";

test("a missing display capability is not mistaken for support", () => {
  assert.equal(displayCapability("on"), "on");
  assert.equal(displayCapability("off"), "off");
  assert.equal(displayCapability("unsupported"), "unsupported");
  assert.equal(displayCapability(undefined), "unsupported");
  assert.equal(displayCapability("dolby-vision"), "unsupported");
});

test("key repeat stays inside the Domicile 1.3 schema", () => {
  assert.deepEqual(keyRepeatConfig(300, 30), { delay_ms: 300, rate: 30 });
  assert.deepEqual(keyRepeatConfig(-5, 100_000), { delay_ms: 0, rate: 65_535 });
  assert.deepEqual(keyRepeatConfig(Number.NaN, Number.NaN), { delay_ms: 500, rate: 25 });
});

test("spellcheck drops empty tags and refuses an empty list", () => {
  assert.deepEqual(spellcheckConfig(true, "en-US, ru-RU en-US"), {
    enabled: true,
    languages: ["en-US", "ru-RU"],
  });
  assert.deepEqual(spellcheckConfig(true, " , "), {
    enabled: true,
    languages: ["en-US"],
  });
  assert.deepEqual(spellcheckConfig(false, ""), {
    enabled: false,
    languages: ["en-US"],
  });
});

test("lockdown writes every switch so removing one restores the default", () => {
  const config = lockdownConfig({ disable_camera: true });
  assert.deepEqual(Object.keys(config).sort(), [...LOCKDOWN_KEYS].sort());
  assert.equal(config.disable_camera, true);
  assert.equal(config.disable_printing, false);
  assert.equal(config.disable_microphone, false);
});

test("display video fields are written only when the UI knows them", () => {
  assert.deepEqual(displayVideoConfig(undefined, undefined, undefined), {});
  assert.deepEqual(displayVideoConfig(true, 250.4, true), {
    hdr: true,
    sdr_white: 250,
    adaptive_sync: true,
  });
  assert.deepEqual(displayVideoConfig(false, 250, undefined), { hdr: false });
  assert.deepEqual(displayVideoConfig(true, 0, false), {
    hdr: true,
    sdr_white: 1,
    adaptive_sync: false,
  });
});
