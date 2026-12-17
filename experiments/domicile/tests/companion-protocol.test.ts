import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COMPANION_FALLBACK_SPECIES,
  COMPANION_HTTP_URL,
  companionConfigurePayload,
  companionDesktopParams,
  companionEmbedUrl,
  companionFrameBox,
  companionOrigin,
  companionPageCandidates,
  companionPageUrl,
  companionPostTargetOrigin,
  isAllowedCompanionOrigin,
  parseCompanionPetState,
} from "../src/companion-protocol";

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

test("only the shell and the configured Companion API origin may command it", () => {
  const shell = "domicile://shell";
  const api = "http://127.0.0.1:8787";
  assert.equal(isAllowedCompanionOrigin(shell, shell, api), true);
  assert.equal(isAllowedCompanionOrigin(api, shell, api), true);
  assert.equal(isAllowedCompanionOrigin("https://evil.example", shell, api), false);
  assert.equal(isAllowedCompanionOrigin(api, shell, ""), false);
  assert.equal(
    companionOrigin("http://127.0.0.1:8787/companion/companions.html"),
    api,
  );
  assert.equal(companionOrigin("http://[bad/"), "");
});

test("the companion frame is clamped to one display, not the virtual desktop", () => {
  const primary = companionFrameBox(
    { x: 1920, y: 0, width: 1920, height: 1080 },
    { width: 3840, height: 1080 },
  );
  assert.deepEqual(primary, { left: 1920, top: 0, width: 1920, height: 1080 });
  const fallback = companionFrameBox(undefined, { width: 2560, height: 1440 });
  assert.deepEqual(fallback, { left: 0, top: 0, width: 2560, height: 1440 });
  const invalid = companionFrameBox(
    { x: 0, y: 0, width: 0, height: -1 },
    { width: 1280, height: 720 },
  );
  assert.deepEqual(invalid, { left: 0, top: 0, width: 1280, height: 720 });
});

test("the companion page shares http(s), Domicile and preview origins and keeps the HTTP mirror", () => {
  assert.equal(
    companionPageUrl(undefined, { protocol: "http:", href: "http://127.0.0.1:8917/" }),
    "http://127.0.0.1:8917/companion/companions.html",
  );
  assert.equal(
    companionPageUrl(undefined, {
      protocol: "https:",
      href: "https://shell.example/preview/",
    }),
    "https://shell.example/companion/companions.html",
  );
  assert.equal(
    companionPageUrl(undefined, {
      protocol: "domicile:",
      href: "domicile://shell/index.html",
    }),
    "domicile://shell/companion/companions.html",
  );
  assert.equal(
    companionPageUrl(undefined, { protocol: "file:", href: "file:///tmp/shell.html" }),
    COMPANION_HTTP_URL,
  );
  assert.equal(
    companionPageUrl("/custom/companions.html", { protocol: "domicile:", href: "domicile://shell/" }),
    "/custom/companions.html",
  );
  assert.deepEqual(
    companionPageCandidates(undefined, {
      protocol: "domicile:",
      href: "domicile://shell/index.html",
    }),
    ["domicile://shell/companion/companions.html", COMPANION_HTTP_URL],
  );
  assert.deepEqual(
    companionPageCandidates(undefined, { protocol: "http:", href: "http://127.0.0.1:8899/" }),
    ["http://127.0.0.1:8899/companion/companions.html", COMPANION_HTTP_URL],
  );
  assert.deepEqual(
    companionPageCandidates(undefined, { protocol: "http:", href: "http://127.0.0.1:8787/" }),
    [COMPANION_HTTP_URL],
  );
});

test("desktop embed parameters encode mix and configure payloads live", () => {
  const mix = companionDesktopParams({
    companionSpecies: "mix",
    companionCount: 5,
    companionPopups: false,
    companionAi: true,
    companionAgent: false,
  });
  assert.equal(mix.get("embed"), "desktop");
  assert.equal(mix.get("mix"), "1");
  assert.equal(mix.get("species"), "mix");
  assert.equal(mix.get("count"), "5");
  assert.equal(mix.get("quiet"), "1");
  assert.equal(mix.get("ai"), "1");
  assert.equal(mix.get("agent"), "0");

  const single = companionDesktopParams({ companionSpecies: "plasma", companionCount: 99 });
  assert.equal(single.get("mix"), "0");
  assert.equal(single.get("species"), "plasma");
  assert.equal(single.get("count"), "16");

  const configure = companionConfigurePayload(
    {
      companionSpecies: "crystal",
      companionCount: 3,
      companionPopups: true,
      companionAgent: true,
    },
    [{ id: "m1", command: "firefox", triggers: ["браузер"], enabled: true }],
  );
  assert.equal(configure.type, "infinity-companion-configure");
  assert.equal(configure.mix, false);
  assert.equal(configure.species, "crystal");
  assert.equal(configure.count, 3);
  assert.equal(configure.quiet, false);
  assert.equal(configure.agent, true);
  assert.equal(Array.isArray(configure.macros), true);
  assert.equal(companionConfigurePayload({ companionSpecies: "mix", companionCount: 2 }).mix, true);
  assert.equal(companionPostTargetOrigin("null"), "*");
  assert.equal(companionPostTargetOrigin(""), "*");
  assert.equal(companionPostTargetOrigin("http://127.0.0.1:8787"), "http://127.0.0.1:8787");
});

test("the fallback species table names every selectable companion", () => {
  const ids = new Set(COMPANION_FALLBACK_SPECIES.map((item) => item.id));
  assert.equal(ids.size, COMPANION_FALLBACK_SPECIES.length);
  for (const id of ["plasma", "ion", "aurora", "reactor", "infinity", "crystal", "fox"]) {
    assert.equal(ids.has(id), true, id);
  }
  assert.equal(
    isAllowedCompanionOrigin(
      "http://127.0.0.1:8787",
      "domicile://shell",
      "null",
      "http://127.0.0.1:8787",
    ),
    true,
  );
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
