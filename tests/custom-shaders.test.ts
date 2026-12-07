import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CUSTOM_SHADER_STORAGE,
  MAX_CUSTOM_SHADERS,
  MAX_SHADER_CHARS,
  createCustomShader,
  customShaderToEffect,
  deleteCustomShader,
  isCustomShaderName,
  loadCustomShaders,
  notifyCustomShadersChanged,
  saveCustomShaders,
  type CustomShader,
  type CustomShaderInput,
  type CustomShaderMesh,
} from "../src/custom-shaders";

const FRAGMENT = "half4 main(float2 p) { return half4(1.0); }";
const VERTEX = "Varyings main(const Attributes a) { Varyings v; return v; }";

const storage = (): Storage => {
  const values = new Map<string, string>();
  return {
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
};

const input = (patch: Partial<CustomShaderInput> = {}): CustomShaderInput => ({
  name: "Glow",
  fragment: FRAGMENT,
  vertex: "",
  mesh: { kind: "none" },
  outset: "none",
  ...patch,
});

const make = (
  value: CustomShaderInput,
  existing: readonly CustomShader[] = [],
  editId?: string,
): CustomShader => {
  const result = createCustomShader(value, existing, editId);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

test("ids are slugged, limited and numbered on collision", () => {
  const first = make(input({ name: "  Neon Glow!  " }));
  assert.equal(first.name, "Neon Glow!");
  assert.equal(first.id, "custom-neon-glow");
  assert.equal(isCustomShaderName(first.id), true);
  assert.equal(isCustomShaderName("dissolve"), false);
  assert.equal(isCustomShaderName("custom-"), false);
  assert.equal(isCustomShaderName("custom-Neon"), false);
  assert.equal(isCustomShaderName(`custom-${"a".repeat(41)}`), false);

  const second = make(input({ name: "Neon Glow" }), [first]);
  assert.equal(second.id, "custom-neon-glow-2");
  const third = make(input({ name: "Neon Glow" }), [first, second]);
  assert.equal(third.id, "custom-neon-glow-3");

  const fallback = make(input({ name: "Привет ✦" }));
  assert.equal(fallback.id, "custom-shader");

  const long = make(input({ name: "a".repeat(60) }));
  assert.equal(long.id, `custom-${"a".repeat(40)}`);
  const longSecond = make(input({ name: "a".repeat(60) }), [long]);
  assert.match(longSecond.id, /^custom-[a-z0-9][a-z0-9-]{0,39}$/);
  assert.equal(longSecond.id.length, "custom-".length + 40);
  assert.equal(longSecond.id.endsWith("-2"), true);
});

test("editing keeps the id and creation time", () => {
  const first = make(input({ name: "First" }));
  const edited = make(
    input({
      name: "Second",
      fragment: "half4 main(float2 q) { return half4(0.5); }",
    }),
    [first],
    first.id,
  );
  assert.equal(edited.id, first.id);
  assert.equal(edited.name, "Second");
  assert.equal(edited.createdAt, first.createdAt);
  assert.ok(edited.updatedAt >= first.updatedAt);

  const renamed = make(input({ name: "Second" }), [first]);
  assert.equal(renamed.id, "custom-second");

  for (const id of ["custom-", "custom-ABC", "other-1", "custom--x", "custom-x".repeat(7)]) {
    const result = createCustomShader(input(), [first], id);
    assert.equal(result.ok, false, id);
  }
});

test("names, programs, meshes and outset are validated", () => {
  assert.equal(createCustomShader(input({ name: "   " }), []).ok, false);
  assert.equal(createCustomShader(input({ name: "x".repeat(61) }), []).ok, false);
  assert.equal(createCustomShader(input({ name: "x".repeat(60) }), []).ok, true);

  assert.equal(createCustomShader(input({ fragment: "   " }), []).ok, false);
  assert.equal(
    createCustomShader(
      input({ fragment: "half4 shade(float2 p) { return half4(1.0); }" }),
      [],
    ).ok,
    false,
  );
  assert.equal(
    createCustomShader(
      input({ fragment: FRAGMENT + "x".repeat(MAX_SHADER_CHARS) }),
      [],
    ).ok,
    false,
  );

  assert.equal(
    createCustomShader(
      input({ vertex: "Varyings shade(const Attributes a) { Varyings v; return v; }" }),
      [],
    ).ok,
    false,
  );
  assert.equal(
    createCustomShader(
      input({ vertex: VERTEX + "x".repeat(MAX_SHADER_CHARS) }),
      [],
    ).ok,
    false,
  );
  assert.equal(createCustomShader(input({ vertex: VERTEX }), []).ok, false);

  const grid = (columns: number, rows: number): CustomShaderMesh => ({
    kind: "grid",
    columns,
    rows,
  });
  for (const mesh of [
    grid(0, 1),
    grid(1, 0),
    grid(129, 1),
    grid(1, 129),
    grid(1.5, 1),
    grid(100, 200),
    { kind: "instances", count: 0 },
    { kind: "instances", count: 16_385 },
    { kind: "instances", count: 1.5 },
    { kind: "unknown" } as unknown as CustomShaderMesh,
  ]) {
    assert.equal(createCustomShader(input({ mesh }), []).ok, false, JSON.stringify(mesh));
  }

  assert.equal(
    createCustomShader(input({ vertex: VERTEX, mesh: grid(128, 128) }), []).ok,
    true,
  );
  assert.equal(
    createCustomShader(
      input({ vertex: VERTEX, mesh: { kind: "instances", count: 16_384 } }),
      [],
    ).ok,
    true,
  );
  assert.equal(
    createCustomShader(
      input({
        vertex: VERTEX,
        mesh: grid(8, 8),
        outset: "window" as CustomShaderInput["outset"],
      }),
      [],
    ).ok,
    false,
  );
});

test("fragment-only programs convert to complete engine effects", () => {
  const shader = make(input({ name: "Only" }));
  assert.equal(shader.vertex, "");
  assert.deepEqual(shader.mesh, { kind: "none" });
  assert.deepEqual(customShaderToEffect(shader), { sksl: FRAGMENT, outset: 0 });

  const gridded = make(
    input({
      name: "Grid",
      fragment: `\n${FRAGMENT}\n`,
      vertex: VERTEX,
      mesh: { kind: "grid", columns: 12, rows: 8 },
      outset: "screen",
    }),
  );
  assert.deepEqual(customShaderToEffect(gridded), {
    sksl: FRAGMENT,
    vertex: VERTEX,
    mesh: { grid: [12, 8] },
    outset: "screen",
  });

  const instances = make(
    input({
      name: "Dots",
      vertex: VERTEX,
      mesh: { kind: "instances", count: 50 },
    }),
  );
  assert.deepEqual(customShaderToEffect(instances), {
    sksl: FRAGMENT,
    vertex: VERTEX,
    mesh: { instances: 50 },
    outset: 0,
  });
});

test("custom shaders round-trip through localStorage", () => {
  globalThis.localStorage = storage();
  const first = make(input({ name: "First" }));
  const second = make(
    input({
      name: "Second",
      vertex: VERTEX,
      mesh: { kind: "instances", count: 4 },
      outset: "screen",
    }),
    [first],
  );

  assert.equal(saveCustomShaders([first, second]), true);
  assert.equal(
    globalThis.localStorage.getItem(CUSTOM_SHADER_STORAGE),
    JSON.stringify([first, second]),
  );
  assert.deepEqual(loadCustomShaders(), [first, second]);

  const remaining = deleteCustomShader(first.id);
  assert.deepEqual(remaining, [second]);
  assert.deepEqual(loadCustomShaders(), [second]);

  assert.deepEqual(deleteCustomShader("custom-missing"), [second]);
  assert.deepEqual(loadCustomShaders(), [second]);
});

test("loadCustomShaders recovers from corrupt storage and drops invalid entries", () => {
  const store = storage();
  globalThis.localStorage = store;
  assert.deepEqual(loadCustomShaders(), []);

  const valid = make(input({ name: "Valid" }));
  const entries = [
    null,
    42,
    "shader",
    {},
    valid,
    { ...valid, id: "bad-id" },
    { ...valid, id: "custom-broken-name", name: " " },
    { ...valid, id: "custom-no-main", fragment: "half4 shade(float2 p) { return half4(1.0); }" },
    { ...valid, id: "custom-bad-mesh", mesh: { kind: "grid", columns: 0, rows: 1 } },
    { ...valid, id: "custom-vertex", vertex: VERTEX },
    { ...valid, id: "custom-outset", outset: "window" },
  ];
  store.setItem(CUSTOM_SHADER_STORAGE, JSON.stringify(entries));
  assert.deepEqual(loadCustomShaders(), [valid]);

  store.setItem(CUSTOM_SHADER_STORAGE, "{not json");
  assert.deepEqual(loadCustomShaders(), []);

  store.setItem(CUSTOM_SHADER_STORAGE, JSON.stringify({ shaders: [valid] }));
  assert.deepEqual(loadCustomShaders(), []);

  const throwing = storage();
  throwing.getItem = () => {
    throw new Error("security error");
  };
  globalThis.localStorage = throwing;
  assert.deepEqual(loadCustomShaders(), []);
});

test("loadCustomShaders caps the list at the maximum", () => {
  const store = storage();
  globalThis.localStorage = store;
  const valid = make(input({ name: "Cap" }));
  const entries = Array.from({ length: MAX_CUSTOM_SHADERS + 4 }, (_, index) => ({
    ...valid,
    id: `custom-cap-${(index + 1).toString()}`,
  }));
  store.setItem(CUSTOM_SHADER_STORAGE, JSON.stringify(entries));

  const loaded = loadCustomShaders();
  assert.equal(loaded.length, MAX_CUSTOM_SHADERS);
  assert.equal(loaded[0]?.id, "custom-cap-1");
  assert.equal(loaded.at(-1)?.id, `custom-cap-${MAX_CUSTOM_SHADERS.toString()}`);
});

test("saveCustomShaders reports storage failures", () => {
  const store = storage();
  store.setItem = () => {
    throw new Error("quota exceeded");
  };
  globalThis.localStorage = store;
  assert.equal(saveCustomShaders([make(input())]), false);
});

test("notifyCustomShadersChanged dispatches on window and never throws", () => {
  const holder = globalThis as unknown as { window?: EventTarget };
  const original = holder.window;
  try {
    delete holder.window;
    assert.doesNotThrow(() => notifyCustomShadersChanged());

    const target = new EventTarget();
    const seen: Event[] = [];
    target.addEventListener("infinityos-shaders-change", (event) => {
      seen.push(event);
    });
    holder.window = target;
    notifyCustomShadersChanged();
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.type, "infinityos-shaders-change");
    assert.equal(seen[0] instanceof CustomEvent, true);

    holder.window = {
      dispatchEvent: () => {
        throw new Error("window is gone");
      },
    } as unknown as EventTarget;
    assert.doesNotThrow(() => notifyCustomShadersChanged());
  } finally {
    if (original === undefined) {
      delete holder.window;
    } else {
      holder.window = original;
    }
  }
});
