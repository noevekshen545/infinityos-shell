import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), name), "utf8");

const iso = (name: string): string =>
  readFileSync(
    path.join(process.cwd(), "..", "..", "iso", "airootfs", name),
    "utf8",
  );

test("the shell leaves every pointer shape to one native XCursor theme", () => {
  const shell = read("src/shell.ts");
  assert.doesNotMatch(shell, /applyShellCursor|CURSOR_PALETTES|CURSOR_ARROW/);
  assert.doesNotMatch(shell, /setProperty\("cursor"/);
  // Preferences still persist through session.env and the appearance API.
  assert.match(shell, /XCURSOR_THEME=/);
  assert.match(
    shell,
    /\/api\/appearance\/theme[\s\S]{0,160}kind:\s*"cursor"/,
  );
  const settings = read("src/system-settings.ts");
  assert.doesNotMatch(settings, /\$\{name\}-Domicile/);
  assert.match(settings, /name\.slice\(0, -"-Domicile"\.length\)/);
});

test("cursor themes ship every InfinityOS palette with pixel hotspots", () => {
  const packaging = read("packaging/mkcursors.py");
  const isoCopy = iso(path.join("usr", "lib", "infinityos", "mkcursors.py"));
  assert.equal(isoCopy, packaging);
  for (const theme of ["InfinityOS-Ice", "InfinityOS-Crimson"]) {
    assert.match(packaging, new RegExp(`"${theme}"`));
  }
  assert.doesNotMatch(packaging, /dip_hotspots/);
  assert.doesNotMatch(packaging, /return \(4, 2\)/);
  assert.match(packaging, /round\(4 \* size \/ 24\), round\(2 \* size \/ 24\)/);
  assert.match(
    packaging,
    /_hotspot\(shape, param, size\)/,
  );
});

test("Domicile configs select the same base cursor theme as apps", () => {
  for (const name of ["domicile.json", "domicile-lite.json", "domicile-vm.json"]) {
    const config = JSON.parse(
      iso(path.join("etc", "infinityos", name)),
    ) as { theme: { cursor_theme: string } };
    assert.equal(config.theme.cursor_theme, "InfinityOS", name);
  }
  const packaging = JSON.parse(read("packaging/domicile.json")) as {
    theme: { cursor_theme: string };
  };
  assert.equal(packaging.theme.cursor_theme, "InfinityOS");
});

test("the engine cursor name folds the legacy -Domicile alias", () => {
  const system = iso(path.join("usr", "lib", "infinityos", "shell", "system.py"));
  const sync = iso(path.join("usr", "lib", "infinityos", "shell", "theme_sync.py"));
  for (const source of [system, sync]) {
    assert.match(source, /endswith\("-Domicile"\)/);
    assert.match(source, /return value\[:-len\("-Domicile"\)\]/);
    assert.doesNotMatch(source, /\+ "-Domicile"/);
  }
  assert.match(sync, /or cfg\.get\("cursor_theme"\) or "InfinityOS"/);
});
