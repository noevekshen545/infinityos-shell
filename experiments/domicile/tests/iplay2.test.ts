import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  iplay2FlagOverride,
  iplay2Url,
  isIplay2FlagValue,
  isWindowsLaunchFile,
} from "../src/iplay2";

test("iPlay 2.0 page receives the executable path and language", () => {
  const page = "http://127.0.0.1:8787/apps/iplay2.html";
  const url = new URL(iplay2Url(page, { path: "/home/infinity/Games/Game.exe", lang: "ru" }));
  assert.equal(url.pathname, "/apps/iplay2.html");
  assert.equal(url.searchParams.get("path"), "/home/infinity/Games/Game.exe");
  assert.equal(url.searchParams.get("lang"), "ru");
  assert.equal(url.searchParams.get("game"), null);
});

test("iPlay 2.0 page can open its library without a path", () => {
  const page = "http://127.0.0.1:8787/apps/iplay2.html";
  assert.equal(new URL(iplay2Url(page)).searchParams.get("path"), null);
  const game = new URL(iplay2Url(page, { game: "portal-2" }));
  assert.equal(game.searchParams.get("game"), "portal-2");
});

test("only a double-click asks iPlay 2.0 to launch the file", () => {
  const page = "http://127.0.0.1:8787/apps/iplay2.html";
  assert.equal(new URL(iplay2Url(page, { path: "/games/Game.exe" })).searchParams.get("launch"), null);
  assert.equal(
    new URL(iplay2Url(page, { path: "/games/Game.exe", launch: true })).searchParams.get("launch"),
    "1",
  );
  assert.equal(
    new URL(iplay2Url(page, { path: "/games/Game.exe", launch: false })).searchParams.get("launch"),
    null,
  );
});

test("the environment flag accepts common truthy values only", () => {
  for (const value of ["1", "true", "TRUE", "yes", "on", " on "]) {
    assert.equal(isIplay2FlagValue(value), true, value);
  }
  for (const value of ["", "0", "false", "off", "no", null, undefined]) {
    assert.equal(isIplay2FlagValue(value), false, String(value));
  }
});

test("INFINITY_IPLAY2=false is an explicit off override, unset defers to settings", () => {
  for (const value of ["1", "true", "yes", "on"]) {
    assert.equal(iplay2FlagOverride(value), true, value);
  }
  for (const value of ["0", "false", "FALSE", "no", "off", " off "]) {
    assert.equal(iplay2FlagOverride(value), false, value);
  }
  for (const value of ["", "   ", null, undefined, "maybe"]) {
    assert.equal(iplay2FlagOverride(value), undefined, String(value));
  }
});

test("double-click routing recognises Windows launcher files", () => {
  for (const path of [
    "/home/infinity/Game.EXE",
    "/home/infinity/setup.msi",
    "/home/infinity/Play.lnk",
    "/home/infinity/run.bat",
    "/home/infinity/run.cmd",
    "/home/infinity/legacy.com",
    "/home/infinity/patch.reg",
  ]) {
    assert.equal(isWindowsLaunchFile(path), true, path);
  }
  for (const path of ["/home/infinity/save.zip", "/home/infinity/game", "/home/infinity/readme.exe.txt"]) {
    assert.equal(isWindowsLaunchFile(path), false, path);
  }
});

test("Windows double-click routes to iPlay 2.0 and keeps a legacy fallback", () => {
  const shell = readFileSync(path.join(process.cwd(), "src", "shell.ts"), "utf8");
  assert.match(shell, /isWindowsLaunchFile\(path\)/);
  assert.match(
    shell,
    /openIplay2App\(\s*path,\s*\(\) => this\.openWindowsFileLegacy\(path, false, false\),\s*true,?\s*\)/s,
  );
  assert.match(shell, /launchExternalSilent\(path\)/);
});
