import assert from "node:assert/strict";
import { test } from "node:test";
import { companionEmbedUrl, parseCompanionPetState } from "../src/companion-protocol";

test("embed parameters survive in both the query and the hash", () => {
  const url = new URL(
    companionEmbedUrl(
      "http://127.0.0.1:8787/companions.html",
      new URLSearchParams({ embed: "settings", quiet: "1", count: "3" }),
    ),
  );
  assert.equal(url.searchParams.get("embed"), "settings");
  assert.equal(url.searchParams.get("count"), "3");
  assert.match(url.hash, /embed=settings/);
  assert.match(url.hash, /count=3/);
});

test("an absolute base that URL rejects falls back to plain concatenation", () => {
  const url = companionEmbedUrl("http://[bad/", new URLSearchParams({ embed: "desktop" }));
  assert.equal(url, "http://[bad/?embed=desktop#embed=desktop");
});

test("a relative companion URL resolves against the supplied shell base", () => {
  const url = companionEmbedUrl(
    "/companion/companions.html",
    new URLSearchParams({ embed: "desktop" }),
    "domicile://shell/",
  );
  assert.equal(url.startsWith("domicile://shell/companion/companions.html?"), true);
  assert.match(url, /#embed=desktop/);
});

test("remote pet state is capped and tolerates missing fields", () => {
  const pets = parseCompanionPetState(
    Array.from({ length: 40 }, (_, index) => ({ id: index + 1 })),
    5,
  );
  assert.equal(pets.length, 5);
  assert.equal(pets[0]?.name, "");
  assert.equal(pets[0]?.rCur, 30);
});

test("remote pet state drops malformed entries and fills defaults", () => {
  const pets = parseCompanionPetState([
    { id: 1, name: "Люми", sp: "plasma", species: "Плазма", hue: 190, drawX: 10, drawY: 20, rCur: 24, joy: 0.7, energy: 0.4 },
    { id: 2, name: "Bad", rCur: -4, hue: "x" },
    { id: "not-a-number" },
    null,
  ]);
  assert.equal(pets.length, 2);
  assert.equal(pets[0]?.name, "Люми");
  assert.equal(pets[0]?.drawX, 10);
  assert.equal(pets[1]?.rCur, 30);
  assert.equal(pets[1]?.joy, 0.5);
  assert.equal(pets[1]?.state, "idle");
});
