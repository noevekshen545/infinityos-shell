import assert from "node:assert/strict";
import test from "node:test";
import {
  extensionFromRepository,
  normaliseRepositoryUrl,
  parseRepoManifest,
  widgetFromRepository,
  type Repository,
} from "../src/repositories";

const repository: Repository = {
  id: "repo-demo",
  name: "Demo",
  url: "https://example.com/repo.json",
  kind: "mixed",
  enabled: true,
  addedAt: 1,
};

test("a repository manifest keeps supported widgets, extensions and apps", () => {
  const manifest = parseRepoManifest({
    schema: "infinityos.repo.v1",
    id: "demo",
    name: "Demo repository",
    widgets: [
      { id: "clock", name: "Clock", type: "clock", category: "time", value: "seconds" },
      { id: "unsafe", name: "Python", type: "python", text: "import os" },
    ],
    extensions: [{ id: "ext", name: "Extension", css: ".panel{}", js: "infinity.notify('ok')" }],
    apps: [
      { id: "firefox", name: "Firefox", install: "arch:firefox" },
      { id: "code", name: "Code", install: { type: "aur", name: "visual-studio-code-bin" } },
      { id: "calc", name: "Calculator", install: "flatpak:org.gnome.Calculator" },
    ],
  });
  assert.ok(manifest);
  assert.equal(manifest.schema, "infinityos.repo.v1");
  assert.equal(manifest.name, "Demo repository");
  assert.equal(manifest.widgets?.length, 1);
  assert.equal(manifest.widgets?.[0]?.id, "clock");
  assert.equal(manifest.extensions?.[0]?.id, "ext");
  assert.equal(manifest.apps?.length, 3);
  assert.deepEqual(manifest.apps?.[0]?.install, { type: "arch", name: "firefox" });
  assert.deepEqual(manifest.apps?.[2]?.install, {
    type: "flatpak",
    id: "org.gnome.Calculator",
  });
});

test("a manifest without known schema or items is rejected", () => {
  assert.equal(parseRepoManifest({ schema: "other", widgets: [] }), undefined);
  assert.equal(
    parseRepoManifest({ schema: "infinityos.repo.v1", widgets: [{ id: "x" }] }),
    undefined,
  );
});

test("repository URLs must be http or https", () => {
  assert.equal(normaliseRepositoryUrl("https://example.com/repo.json#x"), "https://example.com/repo.json");
  assert.equal(normaliseRepositoryUrl("http://example.com/repo.json"), "http://example.com/repo.json");
  assert.equal(normaliseRepositoryUrl("file:///etc/passwd"), undefined);
  assert.equal(normaliseRepositoryUrl("javascript:alert(1)"), undefined);
});

test("a repository widget keeps position metadata and strips Python", () => {
  const result = widgetFromRepository(
    repository,
    {
      id: "glass",
      name: "Glass",
      type: "custom",
      width: 300,
      height: 200,
      color: "#7ce3b0",
      code: {
        html: "<b>Hello</b>",
        css: "b{font-size:20px}",
        js: "document.body.dataset.ready='1'",
        python: "print('nope')",
      },
    },
    [],
    0,
  );
  assert.equal(result.replaced, false);
  assert.equal(result.widget.title, "Glass");
  assert.equal(result.widget.width, 300);
  assert.equal(result.widget.origin?.repoUrl, repository.url);
  assert.equal(result.widget.origin?.itemId, "glass");
  assert.equal(result.code?.html, "<b>Hello</b>");
  assert.equal(result.code?.python, "");
  assert.notEqual(result.widget.id, "glass");
});

test("reinstalling a repository widget reuses its id", () => {
  const first = widgetFromRepository(
    repository,
    { id: "clock", name: "Clock", type: "clock" },
    [],
    0,
  );
  const second = widgetFromRepository(
    repository,
    { id: "clock", name: "Clock", type: "clock" },
    [first.widget],
    1,
  );
  assert.equal(second.replaced, true);
  assert.equal(second.widget.id, first.widget.id);
});

test("repository extensions never gain commands or Python automatically", () => {
  const result = extensionFromRepository(
    repository,
    {
      id: "ext",
      name: "Extension",
      html: '<div data-role="x">x</div><script>alert(1)</script><img src="x" onerror="alert(2)">',
      css: ".x{}",
      js: "infinity.notify('ok')",
      python: "print('nope')",
      permissions: ["commands", "http", "clipboard"],
    },
    [],
  );
  assert.equal(result.extension.pythonEnabled, false);
  assert.deepEqual(result.extension.permissions, ["http", "clipboard"]);
  assert.ok(!result.extension.html.includes("<script"));
  assert.ok(!result.extension.html.includes("onerror"));
  assert.equal(result.extension.origin?.itemId, "ext");
});
