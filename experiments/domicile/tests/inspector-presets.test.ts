import assert from "node:assert/strict";
import { test } from "node:test";
import {
  deleteInspectorPreset,
  readInspectorPresets,
  saveInspectorPreset,
  setInspectorScope,
} from "../src/inspector";

const fakeStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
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

const withStorage = (run: () => void): void => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = fakeStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  try {
    run();
  } finally {
    if (previous === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
    else Object.defineProperty(globalThis, "localStorage", previous);
  }
};

test("a user style preset keeps every color and border declaration", () => {
  withStorage(() => {
    setInspectorScope("default");
    const saved = saveInspectorPreset("Night blue", {
      style: {
        color: "#eef2ff",
        background: "rgba(9, 13, 22, 0.72)",
        borderColor: "rgba(122, 162, 255, 0.42)",
        borderWidth: "1px",
      },
      classes: { add: ["is-glass"] },
    });
    assert.ok(saved !== undefined);
    const presets = readInspectorPresets();
    assert.equal(presets.length, 1);
    assert.equal(presets[0]?.name, "Night blue");
    assert.deepEqual(presets[0]?.rule.style, {
      color: "#eef2ff",
      background: "rgba(9, 13, 22, 0.72)",
      borderColor: "rgba(122, 162, 255, 0.42)",
      borderWidth: "1px",
    });
    assert.deepEqual(presets[0]?.rule.classes, { add: ["is-glass"] });
  });
});

test("presets are scoped by shell design and can be deleted", () => {
  withStorage(() => {
    setInspectorScope("minimal");
    const saved = saveInspectorPreset("Minimal chip", { style: { background: "transparent" } });
    assert.ok(saved !== undefined);
    assert.equal(readInspectorPresets().length, 1);
    setInspectorScope("glass");
    assert.equal(readInspectorPresets().length, 0);
    setInspectorScope("minimal");
    deleteInspectorPreset(saved.id);
    assert.equal(readInspectorPresets().length, 0);
  });
});

test("malformed and empty presets are dropped instead of breaking storage", () => {
  withStorage(() => {
    setInspectorScope("default");
    assert.equal(saveInspectorPreset("empty", {}), undefined);
    const saved = saveInspectorPreset("safe", {
      style: { color: "red", background: "url(x); display:none" },
      text: "not a visual preset",
    });
    assert.ok(saved !== undefined);
    assert.equal(saved.rule.style?.background, undefined);
    assert.equal(saved.rule.text, "not a visual preset");
  });
});
