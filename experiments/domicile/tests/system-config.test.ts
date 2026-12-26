import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const readJson = (name: string): Record<string, any> =>
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), "..", "..", "iso", "airootfs", "etc", "infinityos", name),
      "utf8",
    ),
  );

for (const name of ["domicile.json", "domicile-lite.json"]) {
  test(`${name} matches the Domicile 1.3 config schema`, () => {
    const config = readJson(name);
    assert.equal(typeof config.shell, "string");
    assert.equal(config.shell, "/usr/share/infinityos/domicile/shell.js");
    if (name === "domicile.json") {
      // The normal profile must not pin shell_options over the user's saved
      // settings; only the lite profile is allowed to force its overrides.
      assert.equal(config.shell_options, undefined);
    } else {
      assert.equal(typeof config.shell_options, "object");
    }
    // Domicile consumes XCursor hotspots in image pixels like every XCursor
    // client, so the engine and applications use the same base theme.
    assert.equal(config.theme.cursor_theme, "Adwaita");
    // The live profiles must never blank or lock on an idle timer: a black
    // screen after a few minutes looked like a crash. An empty idle object is
    // Domicile's "never"; zero seconds is rejected by the config schema.
    assert.deepEqual(config.idle, {});
    const keyboard = config.input.keyboard;
    assert.deepEqual(
      keyboard.keymaps.map((keymap: { name: string; xkb_layout: string }) => [
        keymap.name,
        keymap.xkb_layout,
      ]),
      [
        ["us", "us"],
        ["ru", "ru"],
      ],
    );
    // 1.3 refuses xkb_* beside keymaps: each keymap is a whole keymap.
    assert.equal(keyboard.xkb_layout, undefined);
    assert.equal(keyboard.xkb_variant, undefined);
  });
}

test("the live session keeps the backend lazy and activates its seat", () => {
  const session = readFileSync(
    path.join(
      process.cwd(),
      "..",
      "..",
      "iso",
      "airootfs",
      "usr",
      "local",
      "bin",
      "infinity-domicile-session",
    ),
    "utf8",
  );
  assert.doesNotMatch(session, /infinityos-shell-server/);
  assert.doesNotMatch(session, /infinityos-shell-server-supervisor/);
  assert.match(session, /infinityos-autostart/);
  assert.match(session, /loginctl activate/);
  // NVIDIA live defaults to CPU raster: forcing GPU raster there stalled the
  // compositor and replayed queued input. GPU raster stays an explicit opt-in.
  assert.match(session, /--disable-gpu-rasterization/);
  assert.match(session, /domicile\.gpu-raster=0/);
  assert.match(session, /domicile\.gpu-raster=1/);
});

test("the display guard watches new kernel lines and escalates to a VT cycle", () => {
  const guard = readFileSync(
    path.join(
      process.cwd(),
      "..",
      "..",
      "iso",
      "airootfs",
      "usr",
      "local",
      "bin",
      "infinityos-display-guard",
    ),
    "utf8",
  );
  // -w replays the whole ring and would blink the desktop for a boot-time
  // timeout; -W only sees lines that arrive after the service starts.
  assert.match(guard, /dmesg -W/);
  assert.doesNotMatch(guard, /dmesg -w /);
  assert.match(guard, /chvt 2/);
  assert.match(guard, /chvt 1/);
});

test("the live session keeps the recovery flag until the display wake succeeds", () => {
  const session = readFileSync(
    path.join(
      process.cwd(),
      "..",
      "..",
      "iso",
      "airootfs",
      "usr",
      "local",
      "bin",
      "infinity-domicile-session",
    ),
    "utf8",
  );
  assert.match(session, /screens_off":false/);
  assert.match(session, /sleep-displays/);
  assert.match(session, /wake-displays/);
  // wlopm is dead code with Domicile/Smithay and only added churn.
  assert.doesNotMatch(session, /wlopm/);
});

test("the live overlay is sized for a real session", () => {
  const profile = readFileSync(
    path.join(process.cwd(), "..", "..", "iso", "profiledef.sh"),
    "utf8",
  );
  assert.match(profile, /cow_spacesize=4G/);
});

test("the shell options stay render-safe for the lite profile", () => {
  const lite = readJson("domicile-lite.json").shell_options;
  assert.equal(lite.panelBlur, 0);
  assert.equal(lite.windowOpacity, 1);
  assert.equal(lite.animations, false);
  assert.equal(lite.reducedMotion, true);
});
