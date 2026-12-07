import assert from "node:assert/strict";
import { test } from "node:test";
// The shell bundle uses the patched SDK build; exercise that exact code.
// @ts-expect-error internal module
import { displays } from "../node_modules/@domicile-desktop/sdk/dist/desktop/displays.js";

test("the patched display wrapper keeps 1.3 HDR and adaptive-sync fields", () => {
  const host = {
    displays: [
      {
        adaptiveSync: "on",
        hdr: "off",
        height: 1080,
        modeHeight: 2160,
        modeWidth: 3840,
        name: "drm-1",
        peakLuminance: 1000,
        refreshMhz: 59_940,
        scale: 2,
        sdrWhite: 250,
        transform: "normal",
        width: 1920,
        x: 0,
        y: 0,
      },
    ],
    addEventListener() {},
    removeEventListener() {},
  };
  const calls = {
    addVirtualMonitor() {},
    setColorTemperature() {},
  };
  const list = displays(host, calls).list;
  assert.equal(list?.length, 1);
  assert.equal(list?.[0]?.hdr, "off");
  assert.equal(list?.[0]?.adaptiveSync, "on");
  assert.equal(list?.[0]?.refreshMhz, 59_940);
  assert.equal(list?.[0]?.sdrWhite, 250);
});

test("an older host with no capability fields reads as unsupported", () => {
  const host = {
    displays: [
      {
        height: 1080,
        modeHeight: 1080,
        modeWidth: 1920,
        name: "drm-1",
        scale: 1,
        transform: "normal",
        width: 1920,
        x: 0,
        y: 0,
      },
    ],
    addEventListener() {},
    removeEventListener() {},
  };
  const list = displays(host, {
    addVirtualMonitor() {},
    setColorTemperature() {},
  }).list;
  assert.equal(list?.[0]?.hdr, "unsupported");
  assert.equal(list?.[0]?.adaptiveSync, "unsupported");
});
