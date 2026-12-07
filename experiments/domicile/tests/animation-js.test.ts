import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Window } from "happy-dom";
import { validateCustomAnimation } from "../src/animation-script";

const root = path.join(process.cwd(), "..", "..");
const read = (relative: string): string =>
  readFileSync(path.join(root, relative), "utf8");

test("window motion settings persist custom JavaScript", () => {
  const core = read("experiments/domicile/src/core.ts");
  for (const token of ["customWindowJs: string", "customWindowJsEnabled: boolean", "customWindowJs: \"\""]) {
    assert.ok(core.includes(token), token);
  }
  const animations = read("experiments/domicile/src/animations.ts");
  for (const token of ["compileCustomAnimation", "customAnimation", "runCustom", "CustomAnimationContext"]) {
    assert.ok(animations.includes(token), token);
  }
  const customization = read("experiments/domicile/src/customization.ts");
  for (const token of ["customWindowJs", "animation-js-actions", "ctx.play(frames)", "validateCustomAnimation"]) {
    assert.ok(customization.includes(token), token);
  }
});

test("a custom animation defines animate(element, phase, ctx)", () => {
  const good = validateCustomAnimation(
    "function animate(element, phase, ctx) { ctx.play([{ opacity: 0 }, { opacity: 1 }]); }",
  );
  assert.equal(good.ok, true);
  assert.equal(good.error, "");

  const missing = validateCustomAnimation("const value = 1;");
  assert.equal(missing.ok, false);
  assert.match(missing.error, /animate/);

  const broken = validateCustomAnimation("function animate(");
  assert.equal(broken.ok, false);
  assert.notEqual(broken.error, "");
});

test("custom animation JS survives settings normalization", async () => {
  const { normaliseSettings } = await import("../src/core");
  const values = normaliseSettings({
    customWindowJs: "function animate(element, phase, ctx) {}",
    customWindowJsEnabled: true,
  });
  assert.equal(values.customWindowJs, "function animate(element, phase, ctx) {}");
  assert.equal(values.customWindowJsEnabled, true);
});

test("WindowAnimator runs custom JS for open and close", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    performance: window.performance,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { SettingsStore } = await import("../src/core");
  const { WindowAnimator } = await import("../src/animations");
  const calls: { phase: string; duration: number }[] = [];
  (globalThis as { __animationCalls?: unknown }).__animationCalls = calls;
  const settings = new SettingsStore();
  settings.set({
    animations: true,
    reducedMotion: false,
    windowAnimationDuration: 120,
    windowAnimationEasing: "linear",
    customWindowJsEnabled: true,
    customWindowJs: `function animate(element, phase, ctx) {
      globalThis.__animationCalls.push({ phase, duration: ctx.duration });
      ctx.play([{ opacity: 0 }, { opacity: 1 }]);
    }`,
  });
  const host = window.document.createElement("div");
  window.document.body.append(host);
  const animator = new WindowAnimator({ host, settings });
  animator.applySettings(settings.get());
  const element = window.document.createElement("div");
  host.append(element);
  let frames = 0;
  Object.defineProperty(element, "animate", {
    configurable: true,
    value: () => {
      frames += 1;
      return {
        finished: Promise.resolve(),
        cancel: () => {},
      };
    },
  });

  animator.open(element, "none");
  assert.deepEqual(calls, [{ phase: "open", duration: 120 }]);
  assert.equal(frames, 1);

  let closed = false;
  animator.close(element, "none", () => {
    closed = true;
  });
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.deepEqual(calls[1], { phase: "close", duration: 120 });
  assert.equal(closed, true);
  assert.equal(frames, 2);
  animator.destroy();
});
