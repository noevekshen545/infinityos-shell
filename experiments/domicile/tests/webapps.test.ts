import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

/**
 * A DOM smoke test for the Web Apps manager. It installs a local folder and a
 * website, checks the registry/desktop files, and verifies that launching an
 * entry asks the engine for an app window instead of a normal browser tab.
 */
test("web apps install sites and local folders as app windows", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { WebAppsApp } = await import("../src/webapps-app");

  const files = new Map<string, string>();
  const opened: { url: string; id?: string; reuse?: number }[] = [];
  const browserWindows: {
    id: string;
    title: string;
    url: string;
    isApp?: boolean;
    appId?: string;
  }[] = [];
  const domicile = {
    files: {
      async readText(path: string) {
        return files.get(path) ?? "";
      },
      async write(path: string, data: string) {
        files.set(path, data);
      },
      async createDir() {
        return "created";
      },
    },
    browser: {
      windows: browserWindows,
      openApp(url: string, options?: { id?: string; reuse?: number }) {
        opened.push({ url, id: options?.id, reuse: options?.reuse });
      },
      open(url: string) {
        opened.push({ url });
      },
    },
  };
  const app = new WebAppsApp({
    domicile: domicile as never,
    lang: "en",
    run: async (argv) => {
      const path = argv[argv.length - 1] ?? "";
      return path.endsWith("site") ? "dir" : "file";
    },
    notify: () => {},
  });
  const internals = app as unknown as {
    name: string;
    url: string;
    kind: "url" | "local";
    add: () => Promise<void>;
    apps: { id: string; name: string; url: string; kind: string }[];
  };

  app.open();
  await new Promise((resolve) => window.setTimeout(resolve, 0));

  internals.name = "Local docs";
  internals.url = "/home/infinity/site";
  internals.kind = "local";
  await internals.add();

  assert.equal(internals.apps.length, 1);
  assert.equal(internals.apps[0]?.url, "file:///home/infinity/site/");
  assert.equal(internals.apps[0]?.kind, "local");
  const registry = JSON.parse(files.get(".local/share/infinityos/webapps.json") ?? "[]") as unknown[];
  assert.equal(registry.length, 1);
  const desktop = files.get(
    `.local/share/applications/infinity-webapp-${internals.apps[0]?.id}.desktop`,
  ) ?? "";
  assert.match(desktop, /^Exec=domicile open --app --id webapp:webapp-/m);
  assert.match(desktop, /file:\/\/\/home\/infinity\/site\//);

  internals.name = "Example";
  internals.url = "example.com";
  internals.kind = "url";
  await internals.add();
  assert.equal(internals.apps[0]?.url, "https://example.com/");

  const first = internals.apps[0];
  assert.ok(first);
  const open = (item: typeof first): void =>
    (app as unknown as { openApp: (value: typeof first) => void }).openApp(item);
  open(first);
  assert.equal(opened.at(-1)?.url, "https://example.com/");
  assert.equal(opened.at(-1)?.id, `webapp:${first.id}`);
  // No matching app window: open a new one instead of asking to focus a
  // window that no longer exists.
  assert.equal(opened.at(-1)?.reuse, 0);

  browserWindows.push({
    id: "window-1",
    title: "Example",
    url: "https://example.com/",
    isApp: true,
    appId: `webapp:${first.id}`,
  });
  open(first);
  assert.equal(opened.at(-1)?.reuse, 1);

  browserWindows.length = 0;
  open(first);
  assert.equal(opened.at(-1)?.reuse, 0);
});
