import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CONSTRUCTOR_LAYOUTS_CACHE_KEY,
  constructorLayoutJsonFor,
  constructorLayoutOutputs,
  effectiveConstructorLayouts,
  layoutLibraryFileJson,
  normaliseConstructorLayouts,
  normaliseLayoutLibrary,
  readLayoutLibraryCache,
  resolveDisplayLayouts,
  writeLayoutLibraryCache,
} from "../src/constructor-layouts";
import {
  createDefaultDoc,
  createNode,
  sanitiseDoc,
  serialiseDoc,
  type ScDoc,
} from "../src/shell-constructor-model";

const makeDoc = (label: string, output?: string): ScDoc => {
  const doc = createDefaultDoc();
  const free = createNode("free", label);
  doc.root.children.push(free);
  if (output !== undefined) doc.output = output;
  return doc;
};

const displays = [
  { name: "Laptop", x: 0, y: 0, width: 1366, height: 768, primary: true },
  { name: "HDMI-1", x: 1366, y: 0, width: 1920, height: 1080 },
];

const fakeStorage = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string): string | null => values.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
    removeItem: (key: string): void => {
      values.delete(key);
    },
    clear: (): void => values.clear(),
    key: (index: number): string | null => [...values.keys()][index] ?? null,
    get length(): number {
      return values.size;
    },
  } as Storage;
};

test("per-display layout maps reject oversized, blank and prototype keys", () => {
  const laptop = serialiseDoc(makeDoc("Laptop"));
  const map = normaliseConstructorLayouts({
    Laptop: laptop,
    " HDMI-1 ": laptop,
    "": laptop,
    broken: 42,
    huge: "x".repeat(500_001),
    __proto__: laptop,
  });
  assert.deepEqual(Object.keys(map).sort(), ["HDMI-1", "Laptop"]);
  assert.deepEqual(normaliseConstructorLayouts(null), {});
  assert.deepEqual(normaliseConstructorLayouts([]), {});
});

test("the old single layout migrates to a wildcard entry only while enabled", () => {
  const legacy = serialiseDoc(makeDoc("Legacy"));
  const migrated = effectiveConstructorLayouts({}, legacy, true);
  assert.deepEqual(Object.keys(migrated), ["*"]);
  assert.deepEqual(effectiveConstructorLayouts({}, legacy, false), {});
  const explicit = { Laptop: legacy };
  assert.deepEqual(effectiveConstructorLayouts(explicit, "", true), explicit);
  assert.deepEqual(effectiveConstructorLayouts(explicit, "", false), {});
});

test("a layout is resolved for its own output and a wildcard fills the rest", () => {
  const laptop = serialiseDoc(makeDoc("Laptop", "Laptop"));
  const hdmi = serialiseDoc(makeDoc("HDMI", "HDMI-1"));
  const map = { Laptop: laptop, "HDMI-1": hdmi };
  const resolved = resolveDisplayLayouts(map, displays);
  assert.equal(resolved.length, 2);
  assert.deepEqual(
    resolved.map((entry) => [entry.key, entry.display?.name, entry.doc.output]),
    [
      ["Laptop", "Laptop", "Laptop"],
      ["HDMI-1", "HDMI-1", "HDMI-1"],
    ],
  );
  const wildcard = resolveDisplayLayouts({ "*": laptop }, displays);
  assert.deepEqual(
    wildcard.map((entry) => entry.display?.name),
    ["Laptop", "HDMI-1"],
  );
  assert.equal(constructorLayoutJsonFor(map, "Laptop"), laptop);
  assert.equal(constructorLayoutJsonFor(map, "DP-2"), undefined);
});

test("a disconnected output keeps its stored layout for the next hotplug", () => {
  const map = {
    Laptop: serialiseDoc(makeDoc("Laptop", "Laptop")),
    "HDMI-1": serialiseDoc(makeDoc("HDMI", "HDMI-1")),
  };
  const one = resolveDisplayLayouts(map, displays.slice(0, 1));
  assert.equal(one.length, 1);
  assert.equal(one[0]?.display?.name, "Laptop");
  assert.equal(Object.keys(map).length, 2);
  const reconnected = resolveDisplayLayouts(map, displays);
  assert.equal(reconnected.length, 2);
  assert.equal(reconnected.find((entry) => entry.display?.name === "HDMI-1")?.doc.output, "HDMI-1");
  assert.deepEqual([...constructorLayoutOutputs(map, displays)].sort(), ["HDMI-1", "Laptop"]);
  assert.deepEqual([...constructorLayoutOutputs({ "*": map.Laptop ?? "" }, displays)].sort(), [
    "HDMI-1",
    "Laptop",
  ]);
});

test("a specific layout overrides the wildcard on its output only", () => {
  const wildcard = serialiseDoc(makeDoc("All"));
  const laptop = serialiseDoc(makeDoc("Laptop", "Laptop"));
  const resolved = resolveDisplayLayouts({ "*": wildcard, Laptop: laptop }, displays);
  assert.equal(resolved.length, 2);
  assert.equal(resolved[0]?.key, "Laptop");
  assert.equal(resolved[1]?.key, "*");
});

test("the named layout library validates docs and keeps the newest duplicate", () => {
  const older = makeDoc("Older", "Laptop");
  const newer = makeDoc("Newer", "HDMI-1");
  const lock = createDefaultDoc();
  lock.screen = "lock";
  const parsed = normaliseLayoutLibrary({
    version: 1,
    layouts: [
      { id: "layout-a", name: "Work", updatedAt: 1, output: "Laptop", doc: older },
      { id: "layout-a", name: "Work newer", updatedAt: 5, output: "HDMI-1", doc: newer },
      { id: "layout-b", name: "   ", updatedAt: 3, doc: newer },
      { id: "layout-c", name: "Lock", updatedAt: 4, doc: lock },
      { id: "layout-d", name: "No doc", updatedAt: 2 },
    ],
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.id, "layout-a");
  assert.equal(parsed[0]?.name, "Work newer");
  assert.equal(parsed[0]?.output, "HDMI-1");
  assert.equal(parsed[0]?.doc.output, "HDMI-1");
});

test("named layouts round-trip through the file format and the local cache", () => {
  const storage = fakeStorage();
  const layout = {
    id: "layout-test",
    name: "Desk",
    updatedAt: 42,
    output: "Laptop",
    doc: makeDoc("Desk", "Laptop"),
  };
  assert.equal(writeLayoutLibraryCache([layout], storage), true);
  assert.equal(storage.values.has(CONSTRUCTOR_LAYOUTS_CACHE_KEY), true);
  const cached = readLayoutLibraryCache(storage);
  assert.equal(cached.length, 1);
  assert.equal(cached[0]?.id, "layout-test");
  assert.equal(cached[0]?.name, "Desk");
  assert.equal(cached[0]?.output, "Laptop");
  assert.equal(cached[0]?.doc.output, "Laptop");
  assert.equal(cached[0]?.doc.root.children.length, layout.doc.root.children.length);
  const file = layoutLibraryFileJson([layout]);
  assert.equal(JSON.parse(file).app, "infinityos-shell");
  const fromFile = normaliseLayoutLibrary(JSON.parse(file));
  assert.equal(fromFile.length, 1);
  assert.equal(fromFile[0]?.id, "layout-test");
  assert.equal(fromFile[0]?.doc.output, "Laptop");
  storage.setItem(CONSTRUCTOR_LAYOUTS_CACHE_KEY, "{not json");
  assert.deepEqual(readLayoutLibraryCache(storage), []);
});

test("sanitising preserves the output target of a shell layout", () => {
  const doc = makeDoc("Output", "HDMI-1");
  const parsed = sanitiseDoc(JSON.parse(serialiseDoc(doc)) as unknown);
  assert.equal(parsed?.output, "HDMI-1");
  const inherited = sanitiseDoc({ ...doc, output: "  " });
  assert.equal(inherited?.output, undefined);
});

test("settings normalise a per-display layout map and keep the flag in sync", async () => {
  const { normaliseSettings } = await import("../src/core");
  const laptop = serialiseDoc(makeDoc("Laptop", "Laptop"));
  const parsed = normaliseSettings({
    constructorLayoutEnabled: true,
    constructorLayouts: { Laptop: laptop, bad: 1 },
  });
  assert.deepEqual(parsed.constructorLayouts, { Laptop: laptop });
  assert.equal(parsed.constructorLayoutEnabled, true);
  const disabled = normaliseSettings({
    constructorLayoutEnabled: false,
    constructorLayouts: { Laptop: laptop },
  });
  assert.equal(disabled.constructorLayoutEnabled, false);
  assert.deepEqual(disabled.constructorLayouts, { Laptop: laptop });
  const legacy = normaliseSettings({
    constructorLayoutEnabled: true,
    constructorLayoutJson: laptop,
  });
  assert.equal(legacy.constructorLayoutEnabled, true);
  assert.deepEqual(legacy.constructorLayouts, {});
});
