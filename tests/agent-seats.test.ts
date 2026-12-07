import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

test("agent seats draw their pointer and hand a window back", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { AgentSeatsOverlay } = await import("../src/agent-seats");
  const host = window.document.createElement("div");
  const calls: string[] = [];
  const seats = {
    list: [
      {
        id: "agent-1",
        name: "Scout",
        pointer: { x: 100, y: 120 },
        focused: "app-1",
        holds: ["app-1"],
        taken: [],
      },
    ],
    takeOver: (id: string) => calls.push(`take:${id}`),
    giveBack: (id: string) => calls.push(`give:${id}`),
    on: (_type: string, _listener: () => void) => () => undefined,
  };
  const overlay = new AgentSeatsOverlay({
    host,
    domicile: {
      seats,
      windows: {
        list: [
          { appId: "app-1", title: "Editor", width: 800, height: 600 },
        ],
      },
    } as never,
    lang: () => "en",
  });

  const cursor = host.querySelector(".agent-seat-cursor") as HTMLElement;
  assert.ok(cursor);
  assert.match(cursor.style.transform, /translate3d\(100px, 120px, 0\)/);
  assert.match(cursor.textContent ?? "", /Scout/);

  cursor.click();
  const popover = host.querySelector(".agent-seat-popover") as HTMLElement;
  assert.ok(popover);
  assert.match(popover.textContent ?? "", /Editor/);
  (popover.querySelector(".browser-panel-action") as HTMLButtonElement).click();
  assert.deepEqual(calls, ["take:app-1"]);
  assert.equal(host.querySelector(".agent-seat-popover"), null);

  overlay.destroy();
  assert.equal(host.querySelector(".agent-seat-cursor"), null);
});
