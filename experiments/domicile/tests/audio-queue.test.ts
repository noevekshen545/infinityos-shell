import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Window } from "happy-dom";

import { MiniPlayer } from "../src/mini-player";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

const installDom = (): Window => {
  const window = new Window({ url: "https://infinityos.local/" });
  const globals: Record<string, unknown> = {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    location: window.location,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLImageElement: window.HTMLImageElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    FocusEvent: window.FocusEvent,
    InputEvent: window.InputEvent,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    matchMedia: window.matchMedia.bind(window),
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    Image: window.Image,
    URL: window.URL,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
  }
  return window;
};

test("mini player exposes hand-off, queue and queue selection actions", () => {
  const player = read("mini-player.ts");
  for (const token of [
    "openPlayer?: () => void;",
    "queue?: () => Promise<MiniPlayerQueue>;",
    "queueSelect?: (index: number) => void;",
    "mini-player-queue",
    'icon("external"',
    'icon("list"',
  ]) {
    assert.ok(player.includes(token), token);
  }
});

test("mini player queue re-reads the backend when the track changes", () => {
  const player = read("mini-player.ts");
  assert.match(player, /this\.queueOpen && title !== this\.lastQueueTitle/);
  assert.match(player, /void this\.loadQueue\(\)/);
  assert.match(player, /queueRequest/);
});

test("selected audio files become one mpv queue, not separate one-track plays", () => {
  const shell = read("shell.ts");
  assert.match(shell, /private openAudioSelection\(paths: readonly string\[\]\): boolean/);
  assert.match(shell, /post\("\/api\/media\/play", \{ path: audio\[0\], playlist: audio \}\)/);
  assert.match(shell, /openFiles: \(paths\) => \{/);
});

test("expanding the mini player hands the current position to Media", () => {
  const shell = read("shell.ts");
  assert.match(shell, /private openMediaApp\(\): void/);
  assert.match(shell, /\?play=\$\{encodeURIComponent\(path\)\}/);
  assert.match(shell, /openPlayer: \(\) => \{/);
});

test("auto-hidden dock keeps a grace window while the pointer crosses to it", () => {
  const shell = read("shell.ts");
  assert.match(shell, /const DOCK_HIDE_DELAY_MS = 420;/);
  assert.match(shell, /const scheduleHide = \(\): void => \{/);
  assert.match(shell, /reveal\?\.matches\(":hover"\) === true/);
  assert.match(shell, /dock\.addEventListener\("pointerenter", show\)/);
});

test("the dock equalizer is mounted outside the clipping dock box", () => {
  const shell = read("shell.ts");
  const dock = shell.slice(shell.indexOf("private dockElement("), shell.indexOf("private mountDockEqualizer("));
  assert.doesNotMatch(dock, /dockEqualizer\.element\(\)/);
  assert.doesNotMatch(dock, /class: "dock-eq-slot"/);
  assert.match(shell, /private mountDockEqualizer/);
  assert.match(shell, /class: "dock-eq-float"/);
  assert.match(read("style.css"), /\.dock-eq-float\s*\{/);
});

test("mini player queue button renders the backend queue and selects a row", async () => {
  installDom();
  const host = document.createElement("div");
  document.body.append(host);
  let selected = -1;
  let handedOff = false;
  const player = new MiniPlayer({
    host,
    lang: "en",
    track: {
      active: true,
      playing: true,
      title: "First",
      artist: "Artist",
      position: 12,
      duration: 90,
    },
    actions: {
      playPause: () => undefined,
      previous: () => undefined,
      next: () => undefined,
      seek: () => undefined,
      volume: () => undefined,
      queue: async () => ({
        items: [
          { title: "First", path: "/music/first.mp3" },
          { title: "Second", path: "/music/second.mp3" },
        ],
        index: 0,
      }),
      queueSelect: (index) => {
        selected = index;
      },
      openPlayer: () => {
        handedOff = true;
      },
      collapse: () => undefined,
      close: () => undefined,
    },
  });
  player.open();
  const queueButton = host.querySelector<HTMLButtonElement>(".mini-player-queue-btn");
  assert.ok(queueButton !== null);
  queueButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const rows = host.querySelectorAll<HTMLButtonElement>(".mini-player-queue-item");
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.dataset.current, "true");
  rows[1]?.click();
  assert.equal(selected, 1);
  host.querySelector<HTMLButtonElement>(".mini-player-tool[title='Open in Media']")?.click();
  assert.equal(handedOff, true);
  player.destroy();
  host.remove();
});
