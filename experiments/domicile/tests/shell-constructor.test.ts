import assert from "node:assert/strict";
import { test } from "node:test";
import { STYLE_FIELDS, STYLE_GROUPS } from "../src/shell-constructor-css-fields";
import { EXTRA_LIBRARY } from "../src/shell-constructor-extra";
import {
  DEFAULT_LOCK_SETTINGS,
  LIBRARY,
  TEMPLATES,
  canAccept,
  createDefaultDoc,
  createNode,
  createTemplateDoc,
  duplicateNode,
  findNode,
  makeLauncherOverlay,
  makeWifiPopover,
  moveNode,
  nodeCount,
  normaliseLockSettings,
  parseDoc,
  sanitiseDoc,
  serialiseDoc,
  walkNodes,
} from "../src/shell-constructor-model";
import { LOCK_TEMPLATES, createLockTemplateDoc } from "../src/shell-constructor-lock";
import {
  CONSTRUCTOR_THEMES_KEY,
  deleteConstructorTheme,
  readConstructorThemes,
  saveConstructorTheme,
} from "../src/constructor-themes";
import { SCRIPT_PRESETS, SCRIPT_PRESET_GROUPS } from "../src/shell-constructor-script-presets";

test("the default constructor document has a panel and a dock", () => {
  const doc = createDefaultDoc();
  assert.deepEqual(
    doc.root.children.map((child) => child.type),
    ["panel", "dock"],
  );
  assert.ok(doc.display.width >= 1280);
  assert.ok(doc.display.height >= 720);
  assert.ok(nodeCount(doc.root) > 20);
});

test("every library item creates the node type it advertises", () => {
  let count = 0;
  for (const group of LIBRARY) {
    for (const item of group.items) {
      const node = item.create();
      assert.equal(node.type, item.type, item.key);
      assert.ok(node.name.trim().length > 0, item.key);
      count += 1;
    }
  }
  assert.ok(count >= 40);
});

test("every template is valid and Windows no longer overlaps a dock", () => {
  for (const template of TEMPLATES) {
    const doc = template.create();
    assert.ok(sanitiseDoc(JSON.parse(serialiseDoc(doc))) !== null, template.key);
  }
  const windows = createTemplateDoc("windows");
  assert.equal(windows.root.children.filter((child) => child.type === "dock").length, 0);
  const bottomPanel = windows.root.children.find((child) => child.type === "panel");
  assert.equal(bottomPanel?.props.position, "bottom");
  assert.equal(createTemplateDoc("blank").root.children.length, 0);
});

test("a button only accepts a popover, while containers accept widgets", () => {
  const wifi = LIBRARY.flatMap((group) => group.items).find((item) => item.key === "wifi")?.create();
  assert.ok(wifi !== undefined);
  const popover = makeWifiPopover();
  const label = createNode("label", "Label");
  assert.equal(canAccept(wifi, popover), true);
  assert.equal(canAccept(wifi, makeLauncherOverlay()), true);
  assert.equal(canAccept(wifi, label), false);
  assert.equal(canAccept(createNode("row", "Row"), label), true);
});

test("moving nodes reorders and rejects cycles", () => {
  const doc = createDefaultDoc();
  const panel = doc.root.children.find((child) => child.type === "panel");
  assert.ok(panel !== undefined);
  const first = panel.children[0];
  assert.ok(first !== undefined);
  assert.equal(moveNode(doc.root, first.id, doc.root.id), true);
  assert.equal(doc.root.children.some((child) => child.id === first.id), true);
  assert.equal(findNode(panel, first.id) === null, true);
  assert.equal(moveNode(doc.root, panel.id, first.id), false);
});

test("duplicating a subtree regenerates every id", () => {
  const doc = createDefaultDoc();
  const panel = doc.root.children[0];
  assert.ok(panel !== undefined);
  const copy = duplicateNode(panel);
  assert.notEqual(copy.id, panel.id);
  const originalIds = new Set<string>();
  const copyIds = new Set<string>();
  walkNodes(panel, (node) => originalIds.add(node.id));
  walkNodes(copy, (node) => copyIds.add(node.id));
  for (const id of copyIds) assert.equal(originalIds.has(id), false);
});

test("the extra catalog has unique keys and creates its declared types", () => {
  const baseKeys = new Set(LIBRARY.flatMap((group) => group.items.map((item) => item.key)));
  const keys = new Set<string>();
  let count = 0;
  for (const group of EXTRA_LIBRARY) {
    for (const item of group.items) {
      assert.equal(baseKeys.has(item.key), false, item.key);
      assert.equal(keys.has(item.key), false, item.key);
      keys.add(item.key);
      const node = item.create();
      assert.equal(node.type, item.type, item.key);
      count += 1;
    }
  }
  assert.ok(count >= 60);
});

test("the script preset catalog is grouped, unique and DOM-free", () => {
  const ids = new Set<string>();
  const groups = new Set(SCRIPT_PRESET_GROUPS.map((group) => group.id));
  assert.ok(SCRIPT_PRESETS.length >= 20);
  for (const preset of SCRIPT_PRESETS) {
    assert.equal(ids.has(preset.id), false, preset.id);
    ids.add(preset.id);
    assert.equal(groups.has(preset.group), true, preset.id);
    assert.ok(preset.nameRu.trim().length > 0);
    assert.ok(preset.code.trim().length > 0);
    assert.equal(/\b(document|window|localStorage|fetch|XMLHttpRequest)\b/.test(preset.code), false, preset.id);
  }
});

test("the CSS descriptor table covers every group without duplicate keys", () => {
  const keys = new Set<string>();
  const groups = new Set(STYLE_GROUPS.map((group) => group.id));
  assert.ok(STYLE_FIELDS.length >= 60);
  for (const field of STYLE_FIELDS) {
    assert.equal(keys.has(String(field.key)), false, String(field.key));
    keys.add(String(field.key));
    assert.equal(groups.has(field.group), true, String(field.key));
    assert.ok(field.labelRu.trim().length > 0);
  }
});

test("sanitising a layout regenerates duplicate ids and drops invalid nesting", () => {
  const parsed = sanitiseDoc({
    version: 1,
    root: {
      id: "root",
      type: "desktop",
      name: "Desktop",
      style: {},
      props: {},
      children: [
        { id: "duplicate", type: "label", name: "A", style: {}, props: {}, children: [] },
        { id: "duplicate", type: "label", name: "B", style: {}, props: {}, children: [] },
        {
          id: "button",
          type: "button",
          name: "Button",
          style: {},
          props: {},
          children: [{ id: "bad-label", type: "label", name: "Bad", style: {}, props: {}, children: [] }],
        },
        {
          id: "panel",
          type: "panel",
          name: "Panel",
          style: {},
          props: {},
          children: [{ id: "nested-desktop", type: "desktop", name: "Nested", style: {}, props: {}, children: [] }],
        },
      ],
    },
  });
  assert.ok(parsed !== null);
  const ids = parsed.root.children.map((child) => child.id);
  assert.equal(new Set(ids).size, ids.length);
  const button = parsed.root.children.find((child) => child.type === "button");
  assert.equal(button?.children.length, 0);
  const panel = parsed.root.children.find((child) => child.type === "panel");
  assert.equal(panel?.children.length, 0);
});

test("layout parsing keeps a valid document and rejects malformed roots", () => {
  const doc = createDefaultDoc();
  const parsed = parseDoc(JSON.parse(serialiseDoc(doc)));
  assert.ok(parsed !== null);
  assert.equal(parsed.root.type, "desktop");
  const noDisplay = parseDoc({
    version: 1,
    root: { id: "desktop", type: "desktop", name: "Desktop", style: {}, props: {}, children: [] },
  });
  assert.ok(noDisplay !== null);
  assert.ok(noDisplay.display.width >= 1280);
  assert.equal(parseDoc({ version: 1, root: { id: "x", type: "label", name: "x", children: [] } }), null);
  assert.equal(parseDoc({ version: 2, root: doc.root }), null);
});

test("lock-screen templates are valid, editable and never contain credentials", () => {
  assert.ok(LOCK_TEMPLATES.length >= 4);
  for (const template of LOCK_TEMPLATES) {
    const doc = template.create();
    assert.equal(doc.screen, "lock", template.key);
    assert.ok(doc.lock !== undefined, template.key);
    assert.ok(nodeCount(doc.root) >= 12, template.key);
    const parsed = sanitiseDoc(JSON.parse(serialiseDoc(doc)));
    assert.ok(parsed !== null, template.key);
    assert.equal(parsed.screen, "lock", template.key);
    let nodes = 0;
    walkNodes(parsed.root, () => {
      nodes += 1;
    });
    assert.equal(nodes, nodeCount(parsed.root), template.key);
    assert.equal(/password|passwd|token|secret/i.test(serialiseDoc(parsed)), false, template.key);
  }
  assert.equal(createLockTemplateDoc("missing").screen, "lock");
});

test("a launcher button carries an editable launcher sheet", () => {
  const item = LIBRARY.flatMap((group) => group.items).find((entry) => entry.key === "launcher");
  assert.ok(item !== undefined);
  const node = item.create();
  const launcher = node.children.find((child) => child.type === "launcher");
  assert.ok(launcher !== undefined);
  assert.ok(launcher.children.length >= 3);
  assert.equal(canAccept(launcher, createNode("label", "Label")), true);
});

test("saved constructor lock themes round-trip and can be deleted", () => {
  const values = new Map<string, string>();
  const fake = {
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
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true, writable: true });
  try {
    const doc = LOCK_TEMPLATES[1]?.create();
    assert.ok(doc !== undefined);
    const saved = saveConstructorTheme({
      name: "Night glass",
      kind: "lock",
      doc,
      lock: doc.lock,
      design: "minimal",
    });
    assert.ok(saved !== null);
    assert.equal(values.has(CONSTRUCTOR_THEMES_KEY), true);
    const themes = readConstructorThemes("lock");
    assert.equal(themes.length, 1);
    assert.equal(themes[0]?.name, "Night glass");
    assert.equal(themes[0]?.doc.screen, "lock");
    assert.equal(themes[0]?.design, "minimal");
    assert.equal(deleteConstructorTheme(saved.id), true);
    assert.equal(readConstructorThemes("lock").length, 0);
  } finally {
    if (previous === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
    else Object.defineProperty(globalThis, "localStorage", previous);
  }
});

test("the default dock exposes an editable launcher menu", () => {
  const doc = createDefaultDoc();
  const dock = doc.root.children.find((child) => child.type === "dock");
  assert.ok(dock !== undefined);
  const launcherButton = dock.children.find(
    (child) => child.type === "button" && child.props.action === "openLauncher",
  );
  assert.ok(launcherButton !== undefined);
  const launcher = launcherButton.children.find((child) => child.type === "launcher");
  assert.ok(launcher !== undefined);
  assert.ok(launcher.children.length >= 3);
});

test("settings preserve the applied constructor lock theme id", async () => {
  const { normaliseSettings } = await import("../src/core");
  assert.equal(normaliseSettings({}).lockThemeId, "");
  assert.equal(normaliseSettings({ lockThemeId: " theme-42 " }).lockThemeId, "theme-42");
  assert.equal(normaliseSettings({ lockThemeId: 42 }).lockThemeId, "");
});

test("lock settings clamp blur and malformed theme records fall back safely", async () => {
  assert.equal(normaliseLockSettings({ lockBlur: 99 }).lockBlur, 60);
  assert.equal(normaliseLockSettings({ lockBlur: -5 }).lockBlur, 0);
  const values = new Map<string, string>();
  const fake = {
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
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true, writable: true });
  try {
    const doc = LOCK_TEMPLATES[0]?.create();
    assert.ok(doc !== undefined);
    doc.lock = { ...DEFAULT_LOCK_SETTINGS, lockBlur: 99, lockShowWidgets: false };
    values.set(
      CONSTRUCTOR_THEMES_KEY,
      JSON.stringify([
        {
          id: " padded-id ",
          name: "Malformed payload",
          kind: "lock",
          createdAt: 1,
          doc,
        },
      ]),
    );
    const themes = readConstructorThemes("lock");
    assert.equal(themes.length, 1);
    assert.equal(themes[0]?.id, "padded-id");
    assert.equal(themes[0]?.lock?.lockBlur, 60);
    assert.equal(themes[0]?.lock?.lockShowWidgets, false);
    assert.equal(themes[0]?.design, undefined);
  } finally {
    if (previous === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
    else Object.defineProperty(globalThis, "localStorage", previous);
  }
});

test("sanitising a layout drops non-string CSS values and object props", () => {
  const parsed = sanitiseDoc({
    version: 1,
    root: {
      id: "root",
      type: "desktop",
      name: "Desktop",
      style: {},
      props: {},
      children: [
        {
          id: "bad-style",
          type: "label",
          name: "Label",
          style: {
            extra: 1,
            background: 2,
            width: "wide",
            padding: 8,
            color: "#fff",
          },
          props: {
            label: "ok",
            nested: { nope: true },
            flag: false,
            count: 3,
          },
          children: [],
        },
      ],
    },
  });
  assert.ok(parsed !== null);
  const node = parsed.root.children[0];
  assert.ok(node !== undefined);
  assert.equal(node.style.extra, undefined);
  assert.equal(node.style.background, undefined);
  assert.equal(node.style.width, undefined);
  assert.equal(node.style.padding, 8);
  assert.equal(node.style.color, "#fff");
  assert.equal(node.props.label, "ok");
  assert.equal(node.props.nested, undefined);
  assert.equal(node.props.flag, false);
  assert.equal(node.props.count, 3);
});

test("settings normalise the live constructor layout fields", async () => {
  const { normaliseSettings } = await import("../src/core");
  const parsed = normaliseSettings({
    constructorLayoutEnabled: true,
    constructorLayoutJson: "x".repeat(600_000),
  });
  // Oversized JSON must not be truncated into a permanent broken layout.
  assert.equal(parsed.constructorLayoutEnabled, false);
  assert.equal(parsed.constructorLayoutJson, "");
  const blank = normaliseSettings({
    constructorLayoutEnabled: true,
    constructorLayoutJson: "   ",
  });
  assert.equal(blank.constructorLayoutEnabled, false);
  assert.equal(blank.constructorLayoutJson, "");
  const empty = normaliseSettings({});
  assert.equal(empty.constructorLayoutEnabled, false);
  assert.equal(empty.constructorLayoutJson, "");
});
