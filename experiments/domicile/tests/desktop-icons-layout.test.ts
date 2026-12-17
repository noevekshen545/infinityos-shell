import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Window } from "happy-dom";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("desktop icon grid mirrors columns on the right for macOS without overlaps", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    DragEvent: window.DragEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  window.localStorage.clear();
  Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

  const { DesktopIcons } = await import("../src/desktop-icons");
  const host = document.createElement("div");
  const surface = document.createElement("div");
  document.body.append(surface, host);

  const names = Array.from({ length: 20 }, (_, index) => `file-${String(index).padStart(2, "0")}.txt`);
  const rows = names
    .map((name, index) =>
      [
        name,
        "f",
        String(100 + index * 10),
        String(1766000000 - index * 60),
        `/home/test/Desktop/${name}`,
        "",
      ].join("\0"),
    )
    .join("");
  const output = rows + "__INFINITY_DESKTOP_OK__\0";
  const workArea = { x: 24, y: 40, width: 1200, height: 640 };
  const settings = {
    language: "en" as const,
    desktopAllowModify: true,
    desktopIconSize: 64,
    desktopSort: "name" as "name" | "size" | "type" | "date" | "none",
    shellDesign: "macos" as string,
    panelPosition: "top" as const,
    panelHeight: 30,
    panelSideWidth: 64,
    panelAutoHide: false,
    panelDesign: "inherit" as const,
    dock: "bottom" as const,
    dockSize: 56,
    dockOffset: 50,
    dockAutoHide: false,
    dockDesign: "inherit" as const,
    gaps: 10,
  };
  const icons = new DesktopIcons({
    host,
    surface,
    run: async (argv) => {
      if (argv[0] === "sh" && argv[2]?.includes('printf %s "$HOME"')) return "/home/test";
      if (argv[0] === "sh" && argv[2]?.includes("__INFINITY_DESKTOP_OK__")) return output;
      return "";
    },
    notify: () => undefined,
    confirm: async () => false,
    prompt: async () => null,
    openFile: () => undefined,
    openFolder: () => undefined,
    openWith: () => undefined,
    getSettings: () => settings,
    setSettings: (patch) => Object.assign(settings, patch),
    openSettings: () => undefined,
    workArea: () => workArea,
    contextMenu: () => undefined,
  });
  await new Promise((resolve) => setTimeout(resolve, 10));

  const grid = host.querySelector<HTMLElement>(".desktop-icons-grid");
  assert.ok(grid);
  assert.equal(grid.style.left, "24px");
  assert.equal(grid.style.top, "40px");
  assert.equal(grid.style.width, "1200px");
  assert.equal(grid.style.height, "640px");

  const collect = (): { name: string; left: number; top: number }[] =>
    Array.from(host.querySelectorAll<HTMLElement>(".desktop-icon")).map((element) => ({
      name: element.querySelector(".desktop-icon-label")?.textContent ?? "",
      left: Number.parseFloat(element.style.left),
      top: Number.parseFloat(element.style.top),
    }));

  let tiles = collect();
  assert.equal(tiles.length, 20);
  const pad = 16;
  const tileWidth = 96;
  const tileHeight = 114;
  const rightmost = workArea.width - pad - tileWidth;
  for (const tile of tiles) {
    assert.ok(tile.left <= rightmost, `${tile.name} stays inside the work area`);
    assert.ok(tile.left >= pad, `${tile.name} stays off the left edge`);
    assert.ok(tile.top >= pad, `${tile.name} stays below the panel`);
  }
  const keys = new Set(tiles.map((tile) => `${tile.left}:${tile.top}`));
  assert.equal(keys.size, tiles.length, "no two sorted icons share a slot");
  for (let a = 0; a < tiles.length; a += 1) {
    for (let b = a + 1; b < tiles.length; b += 1) {
      const horizontal = Math.abs(tiles[a].left - tiles[b].left) < tileWidth;
      const vertical = Math.abs(tiles[a].top - tiles[b].top) < tileHeight;
      assert.ok(!(horizontal && vertical), `${tiles[a].name} overlaps ${tiles[b].name}`);
    }
  }
  assert.equal(tiles[0].left, rightmost, "first sorted column hugs the right edge");
  assert.ok(tiles.some((tile) => tile.left === rightmost - tileWidth), "wraps into a second column");

  // Changing sort still lays out a clean multi-column grid.
  settings.desktopSort = "size";
  icons.updateSettings();
  tiles = collect();
  assert.equal(new Set(tiles.map((tile) => `${tile.left}:${tile.top}`)).size, tiles.length);
  assert.equal(tiles[0].left, rightmost);

  // Other designs keep the Windows-style left-anchored grid.
  settings.shellDesign = "domicile";
  settings.desktopSort = "name";
  icons.updateSettings();
  tiles = collect();
  assert.equal(tiles[0].left, pad);
  assert.ok(tiles.some((tile) => tile.left === pad + tileWidth));
  assert.ok(tiles.every((tile) => tile.left <= workArea.width - pad - tileWidth));

  // Moving the panel/dock reflows the grid into the new measured work area.
  workArea.width = 620;
  workArea.height = 420;
  settings.dockSize = 72;
  icons.updateSettings();
  tiles = collect();
  assert.equal(grid.style.width, "620px");
  assert.equal(grid.style.height, "420px");
  assert.equal(new Set(tiles.map((tile) => `${tile.left}:${tile.top}`)).size, tiles.length);
  assert.ok(tiles.every((tile) => tile.left + tileWidth <= 620), "icons stay inside the new width");
  assert.ok(Math.max(...tiles.map((tile) => tile.left)) >= pad + 4 * tileWidth, "wraps to a fifth column");

  icons.destroy();
  host.remove();
  surface.remove();
});

test("macOS CSS never overrides computed desktop icon columns with a fixed edge", () => {
  const css = src(path.join("designs", "macos.css"));
  assert.doesNotMatch(css, /\.desktop-icon\s*\{[^}]*left:\s*auto/);
  assert.doesNotMatch(css, /\.desktop-icon\s*\{[^}]*right:\s*\d+px/);
  assert.doesNotMatch(css, /\.desktop-icons-grid\s*\{[^}]*top:\s*\d+px\s*!important/);
  const desktop = src("desktop-icons.ts");
  assert.match(desktop, /private rightAnchoredIcons\(\): boolean/);
  assert.match(desktop, /shellDesign === "macos"/);
  const shell = src("shell.ts");
  assert.match(shell, /const chrome = this\.measuredWorkAreaChrome\(display\)/);
});

test("macOS launcher layouts keep glass and stay inside the padded safe area", () => {
  const css = src(path.join("designs", "macos.css"));
  const start = css.indexOf("Keep the glass material and safe layout area");
  assert.ok(start > 0);
  const block = css.slice(start, start + 1800);
  for (const layout of ["layout-grid", "layout-spotlight", "layout-sidebar", "layout-classic"]) {
    assert.match(block, new RegExp(`\\.launcher\\.${layout}`));
  }
  assert.match(block, /padding: 40px 24px 110px !important/);
  assert.match(block, /height: auto !important/);
  assert.match(block, /max-height: min\(680px, calc\(100vh - 160px\)\) !important/);
  assert.match(block, /margin: 0 !important/);
});
