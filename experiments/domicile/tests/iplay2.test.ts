import assert from "node:assert/strict";
import { test } from "node:test";
import { iplay2Url, isIplay2FlagValue } from "../src/iplay2";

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

test("the environment flag accepts common truthy values only", () => {
  for (const value of ["1", "true", "TRUE", "yes", "on", " on "]) {
    assert.equal(isIplay2FlagValue(value), true, value);
  }
  for (const value of ["", "0", "false", "off", "no", null, undefined]) {
    assert.equal(isIplay2FlagValue(value), false, String(value));
  }
});
