import assert from "node:assert/strict";
import { test } from "node:test";

test("shader effects register, filter and stay off after a GPU loss", async () => {
  const { ShaderEffects } = await import("../src/shader-effects");
  const names: string[] = [];
  let lost: ((name: string) => void) | undefined;
  const host = {
    register: async (name: string) => {
      names.push(name);
      return {
        unwrapOr: () => ({ arguments: 1, update: () => undefined }),
      };
    },
    on: (_type: string, listener: (name: string) => void) => {
      lost = listener;
      return () => undefined;
    },
  };
  const effects = new ShaderEffects(host as never);
  await effects.register();

  assert.equal(effects.has("dissolve"), true);
  assert.equal(effects.has("swarm"), true);
  assert.equal(effects.has("cloth"), true);
  assert.equal(effects.has("liquid-glass"), true);
  assert.equal(effects.has("cube"), true);
  assert.equal(effects.has("frost"), true);
  assert.equal(effects.has("theme-wipe"), true);
  assert.equal(effects.has("slide-blur"), true);
  assert.equal(effects.has("depth-of-field"), true);
  assert.equal(effects.has("none"), false);
  assert.equal(effects.filter("dissolve", 0.5), "domicile-shader(dissolve, 0.500)");
  // happy-dom has no OffscreenCanvas, so the smoke has no noise image.
  assert.equal(effects.has("smoke"), false);
  assert.equal(effects.filter("smoke", 0.5), "none");

  lost?.("dissolve");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(names.filter((name) => name === "dissolve").length, 1);
  assert.equal(effects.has("dissolve"), false);
});

test("custom shaders register and disappear when deleted", async () => {
  const values = new Map<string, string>();
  globalThis.localStorage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (name) => values.get(name) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (name) => {
      values.delete(name);
    },
    setItem: (name, value) => {
      values.set(name, value);
    },
  } as Storage;
  const { createCustomShader, deleteCustomShader, saveCustomShaders } = await import(
    "../src/custom-shaders"
  );
  const made = createCustomShader(
    {
      name: "Test shader",
      fragment: "half4 main(float2 p) { return half4(1.0); }",
      vertex: "",
      mesh: { kind: "none" },
      outset: "none",
    },
    [],
  );
  assert.equal(made.ok, true);
  if (!made.ok) return;
  assert.equal(saveCustomShaders([made.value]), true);

  const names: string[] = [];
  const host = {
    register: async (name: string) => {
      names.push(name);
      return { unwrapOr: () => ({ arguments: 1, update: () => undefined }) };
    },
  };
  const { ShaderEffects } = await import("../src/shader-effects");
  const effects = new ShaderEffects(host as never);
  await effects.register();
  assert.equal(effects.has(made.value.id as `custom-${string}`), true);
  assert.ok(names.includes(made.value.id));

  deleteCustomShader(made.value.id);
  await effects.reloadCustom();
  assert.equal(effects.has(made.value.id as `custom-${string}`), false);
});

test("shader effects stay off without the engine API", async () => {
  const { ShaderEffects } = await import("../src/shader-effects");
  const effects = new ShaderEffects(undefined);
  await effects.register();
  assert.equal(effects.has("dissolve"), false);
  assert.equal(effects.filter("dissolve", 0), "none");
});
