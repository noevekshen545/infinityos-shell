import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalChord,
  cyrillicChordAlias,
  isLayoutChord,
  isLayoutShortcut,
  keymapsFromEvent,
  normalizeChord,
  physicalKeyFromCode,
} from "../src/keyboard-chords";

test("chord spelling normalizes one-letter keys and Space", () => {
  assert.equal(normalizeChord("Meta+Shift+L"), "Meta+Shift+l");
  assert.equal(normalizeChord("Alt+Space"), "Alt+space");
  assert.equal(normalizeChord("Ctrl+Shift+1"), "Ctrl+Shift+1");
});

test("modifier order is canonical for recorded and typed shortcuts", () => {
  assert.equal(normalizeChord("Shift+Meta+T"), "Meta+Shift+t");
  assert.equal(normalizeChord("Alt+Ctrl+Shift+t"), "Ctrl+Alt+Shift+t");
  assert.equal(normalizeChord("shift+control+alt+meta+Q"), "Meta+Ctrl+Alt+Shift+q");
  assert.equal(normalizeChord("Meta+PageUp"), "Meta+PageUp");
});

test("keymaps are read directly and through the older Listened wrapper", () => {
  const direct = { active: "us", keymaps: [{ name: "us" }, { name: "ru", description: "Russian" }] };
  assert.deepEqual(keymapsFromEvent(direct), direct);
  assert.deepEqual(keymapsFromEvent({ kind: 0, item: direct }), direct);
  assert.equal(keymapsFromEvent({ kind: 1 }), null);
  assert.equal(keymapsFromEvent(null), null);
  assert.deepEqual(
    keymapsFromEvent({ active: "us", keymaps: [{ name: 1 }, { name: "ru" }] }),
    { active: "us", keymaps: [{ name: "ru" }] },
  );
});

test("the physical Alt+Shift chord is recognized in every spelling", () => {
  for (const chord of [
    "Alt+Shift",
    "alt+shift_l",
    "Alt+Shift_R",
    "ALT+SHIFT+SHIFT_L",
    "alt+shift+shift_r",
  ]) {
    assert.equal(isLayoutChord(chord), true, chord);
  }
  assert.equal(isLayoutChord("Meta+Shift+l"), false);
  assert.equal(isLayoutChord("Alt+Shift+Tab"), false);
});

test("Meta+Shift+L is a layout shortcut beside Alt+Shift", () => {
  assert.equal(isLayoutShortcut("Meta+Shift+L"), true);
  assert.equal(isLayoutShortcut("meta+shift+l"), true);
  assert.equal(isLayoutShortcut("Meta+Shift+Cyrillic_de"), true);
  assert.equal(isLayoutShortcut("Alt+Shift"), true);
  assert.equal(isLayoutShortcut("Meta+Shift+T"), false);
});

test("physical key codes are independent of the Russian layout", () => {
  assert.equal(physicalKeyFromCode("KeyQ"), "q");
  assert.equal(physicalKeyFromCode("KeyT"), "t");
  assert.equal(physicalKeyFromCode("KeyL"), "l");
  assert.equal(physicalKeyFromCode("Digit1"), "1");
  assert.equal(physicalKeyFromCode("Enter"), null);
  assert.equal(physicalKeyFromCode("Cyrillic_ie"), null);
});

test("Russian keysyms map back to the physical shortcut", () => {
  assert.equal(cyrillicChordAlias("Meta+Shift+T"), "Meta+Shift+Cyrillic_ie");
  assert.equal(cyrillicChordAlias("Meta+N"), "Meta+Cyrillic_te");
  assert.equal(cyrillicChordAlias("Meta+Return"), null);
  assert.equal(cyrillicChordAlias("Meta+Shift+1"), null);
  assert.equal(canonicalChord("Meta+Shift+Cyrillic_ie"), "Meta+Shift+t");
  assert.equal(canonicalChord("Meta+Shift+Cyrillic_de"), "Meta+Shift+l");
  assert.equal(canonicalChord("Meta+Cyrillic_short_i"), "Meta+q");
  assert.equal(canonicalChord("Meta+Return"), "Meta+Return");
  assert.equal(isLayoutShortcut(canonicalChord("Meta+Shift+Cyrillic_de")), true);
});
