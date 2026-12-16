import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const result = <T,>(value: T): { unwrapOr: (fallback: T) => T } => ({
  unwrapOr: () => value,
});

test("file manager menus, search panel, dual bars and history render", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    URL: window.URL,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  window.localStorage.clear();

  const { FilesApp } = await import("../src/files-app");
  const entries = [
    { name: "Documents", fileType: 1 },
    { name: "Backup (2026).zip", fileType: 0 },
  ];
  const app = new FilesApp({
    domicile: {
      files: {
        readDir: async () => result(entries),
        stat: async () => result({ fileType: 0, size: 120, modifiedMs: 0 }),
        readText: async () => result(""),
        read: async () => result(new Uint8Array()),
        write: async () => result(undefined),
      },
      processes: {
        run: async () =>
          result({ code: 0, stdout: "", stderr: "" }),
        launch: () => undefined,
      },
    } as never,
    lang: "en",
    run: async (argv) => (argv[2] === 'printf %s "$HOME"' ? "/home/test" : ""),
    notify: () => undefined,
    confirm: async () => false,
    close: () => undefined,
  });

  document.body.append(app.element());
  await app.open();
  await Promise.resolve();

  const undo = app.element().querySelector<HTMLButtonElement>(".files-undo-toggle");
  const redo = app.element().querySelector<HTMLButtonElement>(".files-redo-toggle");
  assert.ok(undo);
  assert.ok(redo);
  assert.equal(undo.disabled, true);
  assert.equal(redo.disabled, true);
  app.element().dispatchEvent(
    new window.KeyboardEvent("keydown", {
      key: "z",
      code: "KeyZ",
      ctrlKey: true,
      bubbles: true,
    }),
  );
  await Promise.resolve();
  assert.equal(undo.disabled, true);

  const firstRow = app.element().querySelector<HTMLElement>(".files-row");
  assert.ok(firstRow);
  firstRow.dispatchEvent(
    new window.MouseEvent("contextmenu", { bubbles: true, clientX: 20, clientY: 20 }),
  );
  const menu = document.querySelector<HTMLElement>(".files-menu");
  assert.ok(menu);
  assert.ok(menu.querySelectorAll(".files-quick-tile").length >= 4);
  const sort = menu.querySelector<HTMLElement>(".files-sort-trigger");
  assert.ok(sort);
  sort.click();
  assert.equal(menu.querySelector(".files-sort-flyout")?.classList.contains("open"), true);

  (app as unknown as { closeMenus: () => void }).closeMenus();
  const search = app.element().querySelector<HTMLInputElement>("input.files-search");
  assert.ok(search);
  search.click();
  assert.equal(
    app.element().querySelector(".files-search-panel")?.classList.contains("open"),
    true,
  );

  (app as unknown as { toggleDual: () => void }).toggleDual();
  assert.equal(app.element().classList.contains("dual-pane"), true);
  const primary = app.element().querySelector(".files-pane-primary");
  assert.ok(primary?.querySelector(".files-primary-bar"));
  assert.ok(primary?.querySelector(".files-primary-crumbs"));
  assert.ok(primary?.querySelector(".files-primary-status"));

  (app as unknown as { showHistory: () => void }).showHistory();
  assert.ok(document.querySelector(".files-history"));

  await (app as unknown as { showServers: () => Promise<void> }).showServers();
  const servers = document.querySelector<HTMLElement>(".files-servers");
  assert.ok(servers);
  assert.match(servers.textContent ?? "", /GVfs/);
  app.close();
});
