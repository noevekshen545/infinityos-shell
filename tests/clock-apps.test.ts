import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const installDom = async (): Promise<Window> => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return window;
};

const press = (window: Window, root: HTMLElement, key: string): void => {
  root.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true }));
};

test("the calculator renders, evaluates and keeps history", async () => {
  const window = await installDom();
  const { CalculatorApp } = await import("../src/calculator-app");
  const app = new CalculatorApp({ lang: "ru" });
  const root = app.element();
  app.open();

  assert.ok(root.querySelector(".calc-keypad"));
  assert.ok(root.querySelector(".calc-scientific"));
  assert.ok(root.querySelector(".calc-history"));
  assert.match(root.textContent ?? "", /Калькулятор/);

  for (const key of ["2", "+", "3", "*", "4", "Enter"]) press(window, root, key);
  assert.equal(root.querySelector(".calc-result")?.textContent, "14");
  assert.ok(root.querySelector(".calc-history-item"));
  assert.match(root.querySelector(".calc-history-item")?.textContent ?? "", /14/);
  assert.ok(!(root.textContent ?? "").includes("\uFFFD"));
});

test("the stopwatch renders its ring, controls and empty laps", async () => {
  await installDom();
  const { StopwatchApp } = await import("../src/stopwatch-app");
  const app = new StopwatchApp({ lang: "ru" });
  const root = app.element();
  app.open();

  assert.ok(root.querySelector(".clock-ring"));
  assert.ok(root.querySelector(".clock-laps"));
  assert.ok(root.querySelector(".clock-empty"));
  assert.equal(root.querySelector(".clock-main")?.textContent, "00:00");
  assert.equal(root.querySelector(".clock-fraction")?.textContent, ".00");
  assert.equal(root.querySelector(".clock-primary")?.textContent, "Старт");
  assert.ok(!(root.textContent ?? "").includes("\uFFFD"));
});

test("the timer renders presets, accepts a preset and formats the countdown", async () => {
  await installDom();
  const { TimerApp } = await import("../src/timer-app");
  const app = new TimerApp({ lang: "ru", notify: () => {} });
  const root = app.element();
  app.open();

  assert.equal(root.querySelectorAll(".clock-preset").length, 8);
  assert.equal(root.querySelectorAll(".clock-input").length, 3);
  const oneMinute = root.querySelector<HTMLButtonElement>('.clock-preset[data-minutes="1"]');
  assert.ok(oneMinute);
  oneMinute.click();
  assert.equal(root.querySelector(".clock-main")?.textContent, "00:01:00");
  assert.equal(root.querySelector(".clock-primary")?.textContent, "Старт");
  assert.ok(!(root.textContent ?? "").includes("\uFFFD"));
});
