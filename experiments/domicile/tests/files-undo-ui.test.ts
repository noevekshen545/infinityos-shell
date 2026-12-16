import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const result = <T,>(value: T): { unwrapOr: (fallback: T) => T } => ({
  unwrapOr: () => value,
});

test("the toolbar journal runs the inverse commands and redo re-applies them", async () => {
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

  const commands: string[][] = [];
  const notifications: string[] = [];
  const existing = new Set(["/home/test", "/home/test/New folder", "/home/test/copied"]);
  let confirmations = 0;
  const { FilesApp } = await import("../src/files-app");
  const { copyAction, createFolderAction } = await import("../src/files-undo");
  const app = new FilesApp({
    domicile: {
      files: {
        readDir: async () => result([]),
        stat: async () => result({ fileType: 0, size: 0, modifiedMs: 0 }),
        readText: async () => result(""),
        read: async () => result(new Uint8Array()),
        write: async () => result(undefined),
      },
      processes: {
        run: async (argv: readonly string[]) => {
          commands.push([...argv]);
          if (argv[0] === "rmdir" || argv[0] === "rm") existing.delete(argv.at(-1) ?? "");
          if (argv[0] === "mkdir") existing.add(argv.at(-1) ?? "");
          return result({ code: 0, stdout: "", stderr: "" });
        },
        launch: () => undefined,
      },
    } as never,
    lang: "en",
    run: async (argv) => {
      if (argv[2] === 'printf %s "$HOME"') return "/home/test";
      if (argv[2]?.includes("command -v gio")) return "no";
      if (argv[2]?.startsWith("test -e")) {
        const path = /test -e '([^']*)'/.exec(argv[2])?.[1] ?? "";
        return existing.has(path) ? "yes" : "no";
      }
      return "";
    },
    notify: (message) => notifications.push(message),
    confirm: async () => {
      confirmations += 1;
      return true;
    },
    close: () => undefined,
  });
  document.body.append(app.element());
  await app.open();
  await Promise.resolve();

  const internals = app as unknown as {
    recordUndo: (action: unknown) => void;
    undo: () => Promise<void>;
    redo: () => Promise<void>;
  };
  internals.recordUndo(createFolderAction("/home/test/New folder"));
  const undoButton = app.element().querySelector<HTMLButtonElement>(".files-undo-toggle");
  assert.equal(undoButton?.disabled, false);

  await internals.undo();
  assert.ok(
    commands.some(
      (argv) => argv[0] === "rmdir" && argv.includes("/home/test/New folder"),
    ),
  );
  assert.match(notifications.at(-1) ?? "", /Undid/);
  const redoButton = app.element().querySelector<HTMLButtonElement>(".files-redo-toggle");
  assert.equal(redoButton?.disabled, false);

  await internals.redo();
  assert.ok(
    commands.some(
      (argv) => argv[0] === "mkdir" && argv.includes("/home/test/New folder"),
    ),
  );
  assert.match(notifications.at(-1) ?? "", /Redid/);

  internals.recordUndo(
    copyAction([{ source: "/home/test/source", target: "/home/test/copied" }]),
  );
  await internals.undo();
  assert.equal(confirmations, 1);
  assert.ok(
    commands.some(
      (argv) => argv[0] === "rm" && argv.includes("/home/test/copied"),
    ),
  );
  app.close();
});
