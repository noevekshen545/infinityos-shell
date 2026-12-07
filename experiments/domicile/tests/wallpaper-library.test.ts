import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isImage,
  loadWallpaperLibrary,
  prettyWallpaperName,
  urlForPath,
} from "../src/wallpaper-picker";

const marker = "__INFINITY_WALLPAPERS__";

test("wallpaper names lose their numeric prefix and separators", () => {
  assert.equal(prettyWallpaperName("/x/01-supernova-w46.jpg"), "Supernova W46");
  assert.equal(prettyWallpaperName("/x/cyber-cube.jpg"), "Cyber Cube");
  assert.equal(prettyWallpaperName("/x/no-extension"), "No Extension");
});

test("image extensions and file URLs handle spaces and Unicode", () => {
  assert.equal(isImage("photo.JPG"), true);
  assert.equal(isImage("photo.webp"), true);
  assert.equal(isImage("notes.txt"), false);
  assert.equal(
    urlForPath("/home/a b/ёж.png"),
    "http://127.0.0.1:8787/api/wallpaper/file?path=%2Fhome%2Fa%20b%2F%D1%91%D0%B6.png",
  );
  // Absolute URL: the shell can live on file:// or a custom origin, where a
  // relative /api/... would resolve to file:///api/... and never reach the
  // backend.  The public wallpaper route is restricted to wallpaper roots.
  assert.equal(
    urlForPath("file:///usr/share/backgrounds/infinityos/start.jpg"),
    "http://127.0.0.1:8787/api/wallpaper/file?path=%2Fusr%2Fshare%2Fbackgrounds%2Finfinityos%2Fstart.jpg",
  );
});

test("the library scan includes stock, space and personal wallpapers", async () => {
  let script = "";
  const items = await loadWallpaperLibrary({
    folder: "/home/infinity/My Walls",
    run: async (argv) => {
      script = argv[2] ?? "";
      return [
        "/usr/share/backgrounds/infinityos/collection/cyber-cube.jpg",
        "/usr/share/backgrounds/infinityos/space/01-supernova-w46.jpg",
        "/usr/share/backgrounds/infinityos/start.jpg",
        "/home/infinity/My Walls/Night Sky.jpg",
        "/usr/share/backgrounds/infinityos/collection/cyber-cube.jpg",
        marker,
      ].join("\n");
    },
  });
  assert.match(script, /__INFINITY_WALLPAPERS__/);
  assert.match(script, /My Walls/);
  assert.equal(items.some((item) => item.path.endsWith("/start.jpg")), false);
  assert.deepEqual(
    items.map((item) => item.path),
    [...new Set(items.map((item) => item.path))],
  );
  const stock = items.filter((item) => item.kind === "stock");
  const personal = items.filter((item) => item.kind === "personal");
  assert.equal(stock.some((item) => item.path.includes("/space/")), true);
  assert.equal(personal.length, 1);
  assert.equal(personal[0]?.name, "Night Sky");
});

test("a failed scan still leaves the shipped collection visible", async () => {
  const items = await loadWallpaperLibrary({
    run: async () => "",
  });
  assert.equal(items.length, 6);
  assert.equal(items.every((item) => item.kind === "stock"), true);
});

test("the scan puts Collection before Space and personal images last", async () => {
  const items = await loadWallpaperLibrary({
    folder: "~/Walls",
    run: async () => [
      "/home/infinity/Walls/z.jpg",
      "/usr/share/backgrounds/infinityos/space/10-black-hole-jet.jpg",
      "/usr/share/backgrounds/infinityos/collection/aurora.jpg",
      marker,
    ].join("\n"),
  });
  const stock = items.filter((item) => item.kind === "stock");
  const personal = items.filter((item) => item.kind === "personal");
  assert.equal(stock[0]?.path.includes("/collection/"), true);
  assert.equal(stock.at(-1)?.path.includes("/space/"), true);
  assert.equal(personal[0]?.path.endsWith("/z.jpg"), true);
});
