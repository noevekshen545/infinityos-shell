import assert from "node:assert/strict";
import { test } from "node:test";
import { isSearchOnlyApp, mergeCatalogEntries, SEARCH_ONLY_APP_IDS } from "../src/apps";
import type { DesktopEntry } from "@domicile-desktop/system-apps/desktop-entry";

const entry = (overrides: Partial<DesktopEntry> & Pick<DesktopEntry, "id" | "name">): DesktopEntry => ({
  comment: "",
  command: ["example"],
  exec: "example",
  mimeTypes: [],
  words: "",
  icon: undefined,
  preview: undefined,
  windowClass: undefined,
  ...overrides,
});

const ids = (entries: readonly DesktopEntry[]): string[] => entries.map((item) => item.id);

test("shell-only apps survive discovery and are searchable in Russian", () => {
  const merged = mergeCatalogEntries([
    entry({ id: "zen.desktop", name: "Zen Browser", command: ["zen-browser"], words: "browser" }),
  ]);
  const all = ids(merged);
  for (const id of [
    "infinity-torrent.desktop",
    "infinity-browser.desktop",
    "infinity-webapps.desktop",
    "infinityhub.desktop",
    "infinity-translator.desktop",
    "infinity-pigment.desktop",
  ]) {
    assert.ok(all.includes(id), `${id} is missing from the catalog`);
  }
  const torrent = merged.find((item) => item.id === "infinity-torrent.desktop");
  assert.ok(torrent);
  assert.match(torrent.words, /торрент/);
  assert.match(`${torrent.name} ${torrent.comment} ${torrent.words}`.toLowerCase(), /торрент/);
  const pigment = merged.find((item) => item.id === "infinity-pigment.desktop");
  assert.ok(pigment);
  assert.match(`${pigment.name} ${pigment.comment} ${pigment.words}`.toLowerCase(), /пигмент|график/);
});

test("an installed torrent entry wins without duplicating the shell fallback", () => {
  const installed = entry({
    id: "infinity-torrent.desktop",
    name: "Торренты",
    comment: "Загрузка и раздача торрентов",
    command: ["infinity-open", "--app", "torrent"],
    exec: "infinity-open --app torrent",
    words: "торренты magnet скачать",
  });
  const merged = mergeCatalogEntries([installed]);
  assert.equal(merged.filter((item) => item.id === "infinity-torrent.desktop").length, 1);
  assert.equal(merged.find((item) => item.id === "infinity-torrent.desktop")?.name, "Торренты");
});

test("the fallback catalog still contains Torrents when discovery returns nothing", () => {
  const merged = mergeCatalogEntries([]);
  const torrent = merged.find((item) => item.id === "infinity-torrent.desktop");
  assert.ok(torrent);
  assert.match(torrent.words, /торрент/);
});

test("hidden Domicile reference apps stay out of the catalog", () => {
  const merged = mergeCatalogEntries([
    entry({ id: "domicile-settings.desktop", name: "Domicile Settings" }),
    entry({ id: "infinity-torrent.desktop", name: "Торренты", command: ["infinity-open", "--app", "torrent"] }),
  ]);
  assert.ok(!ids(merged).includes("domicile-settings.desktop"));
  assert.ok(ids(merged).includes("infinity-torrent.desktop"));
});

test("standalone centres replaced by InfinityHub stay out of the catalog", () => {
  const replaced = [
    "infinity-optimizer.desktop",
    "infinity-security.desktop",
    "infinity-service.desktop",
    "infinity-tools.desktop",
    "infinity-snapshots.desktop",
  ];
  const merged = mergeCatalogEntries(
    replaced.map((id) => entry({ id, name: id, command: ["infinity-open", "--app", id] })),
  );
  for (const id of replaced) {
    assert.ok(!ids(merged).includes(id), `${id} must not appear next to InfinityHub`);
  }
});

test("system and duplicate apps are search-only, not browse-only", () => {
  for (const id of [
    "qt6ct.desktop",
    "yad-settings.desktop",
    "yad-icon-browser.desktop",
    "nm-connection-editor.desktop",
    "blueman-manager.desktop",
    "system-config-printer.desktop",
    "fcitx5-configtool.desktop",
    "timeshift-gtk.desktop",
    "org.bleachbit.BleachBit.desktop",
    "gparted.desktop",
    "transmission-gtk.desktop",
    "calamares.desktop",
  ]) {
    assert.equal(isSearchOnlyApp(id), true, `${id} should be search-only`);
  }
  for (const id of [
    "infinity-files.desktop",
    "infinity-torrent.desktop",
    "zen.desktop",
    "blender.desktop",
  ]) {
    assert.equal(isSearchOnlyApp(id), false, `${id} should stay in the browse list`);
  }
  assert.equal(SEARCH_ONLY_APP_IDS.size >= 20, true);
});

test("a search-only app stays in the catalog so explicit search can find it", () => {
  const merged = mergeCatalogEntries([
    entry({ id: "qt6ct.desktop", name: "Qt6 Settings", words: "qt settings theme" }),
  ]);
  assert.ok(ids(merged).includes("qt6ct.desktop"));
  assert.equal(isSearchOnlyApp("qt6ct"), true);
});

test("iPlay 2.0 appears only when its feature flag is on and never duplicates", () => {
  const off = ids(mergeCatalogEntries([]));
  assert.ok(!off.includes("infinity-iplay2.desktop"));
  // The old iPlay launcher stays hidden even when iPlay 2.0 is disabled; the
  // feature flag controls iPlay 2.0, not a fallback to the legacy app.
  assert.ok(!off.includes("infinity-iplay.desktop"));

  const on = ids(mergeCatalogEntries([], { iplay2: true }));
  assert.equal(on.filter((id) => id === "infinity-iplay2.desktop").length, 1);

  const installed = entry({
    id: "infinity-iplay2.desktop",
    name: "Infinity Play",
    command: ["infinity-open", "--app", "iplay2"],
  });
  const hidden = ids(mergeCatalogEntries([installed]));
  assert.ok(!hidden.includes("infinity-iplay2.desktop"));
  const merged = mergeCatalogEntries([installed], { iplay2: true });
  assert.equal(merged.filter((item) => item.id === "infinity-iplay2.desktop").length, 1);
  assert.equal(merged.find((item) => item.id === "infinity-iplay2.desktop")?.name, "Infinity Play");
});

test("InfinityHub and Infinity Play use the infinity-gamepad icon", () => {
  const installed = [
    entry({ id: "infinityhub.desktop", name: "InfinityHub", icon: "infinityhub" }),
    entry({
      id: "infinity-iplay2.desktop",
      name: "Infinity Play",
      command: ["infinity-open", "--app", "iplay2"],
      icon: "infinity-iplay",
    }),
  ];
  const merged = mergeCatalogEntries(installed, { iplay2: true });
  assert.equal(merged.find((item) => item.id === "infinityhub.desktop")?.icon, "infinity-gamepad");
  assert.equal(merged.find((item) => item.id === "infinity-iplay2.desktop")?.icon, "infinity-gamepad");
  assert.equal(merged.find((item) => item.id === "infinity-iplay.desktop"), undefined);
});

