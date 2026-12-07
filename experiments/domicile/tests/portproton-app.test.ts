import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

/**
 * A double-clicked .exe must go through PortProton's detached launcher, not a
 * short-lived `run`, and its .ppdb must carry a real prefix before the CLI
 * starts. This test exercises the launch plumbing without Wine.
 */
test("silent Windows launch prepares a prefix and detaches PortProton", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { PortProtonApp } = await import("../src/portproton-app");
  const calls: string[][] = [];
  const launched: string[][] = [];
  const app = new PortProtonApp({
    lang: "en",
    run: async (argv) => {
      calls.push(argv);
      if (argv[0] === "sh" && argv[2]?.includes("printf %s \"$HOME\"")) {
        return "/home/infinity";
      }
      if (argv[0] === "sh" && argv[2]?.includes("bin=no")) {
        return "bin=yes\ndata=yes\ndist=yes\nconfig=yes\nyad=yes";
      }
      return "";
    },
    notify: () => {},
    confirm: async () => false,
    close: () => {},
    launch: (argv) => launched.push([...argv]),
  });

  const ok = await app.launchExternalSilent("/home/infinity/Downloads/setup.exe");
  assert.equal(ok, true);

  const edit = calls.find((argv) => argv.join(" ").includes("--edit-db"));
  assert.ok(edit, "the .ppdb prefix is written before launch");
  assert.match(edit?.join(" ") ?? "", /PW_PREFIX_NAME=DEFAULT/, "a new game gets the DEFAULT prefix");

  assert.equal(launched.length, 1, "PortProton is started exactly once");
  const script = launched[0]?.join(" ") ?? "";
  assert.match(script, /portproton cli --launch '\/home\/infinity\/Downloads\/setup\.exe'/);
  assert.doesNotMatch(script, /& echo __IPLAY_OK__/, "the launcher is detached, not backgrounded by run");
});
