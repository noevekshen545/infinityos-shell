import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

import type { LockDesignId } from "../src/core";
import {
  LockScreen,
  type LockScreenConfig,
  type LockSnapshot,
} from "../src/lock-screen";
import { LOCK_DESIGN_META } from "../src/lock-designs";

const installDom = (): Window => {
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
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
  }
  return window;
};

const config = (design: LockDesignId): LockScreenConfig => ({
  lang: "ru",
  showClock: true,
  showDate: true,
  showUser: true,
  showAvatar: true,
  clockSeconds: true,
  clockFormat: "24h",
  blur: 28,
  dim: 30,
  layout: "center",
  background: "wallpaper",
  design,
  showActions: true,
  showWidgets: true,
  showNotifications: true,
  widgets: ["calendar", "notes"],
  accent: "#7aa2ff",
  title: "InfinityOS",
});

const snapshot: LockSnapshot = {
  time: new Date(0),
  userName: "Infinity",
  notifications: 2,
};

test("lock screen applies data-lock-design and keeps one trusted password field", () => {
  installDom();

  for (const design of LOCK_DESIGN_META) {
    const screen = new LockScreen({
      config: config(design.id),
      snapshot,
      actions: { unlock: () => undefined },
    });
    const root = screen.element();

    assert.equal(root.dataset.lockDesign, design.id);
    const form = root.querySelector<HTMLFormElement>(".lock-v2-form");
    const password = root.querySelector<HTMLInputElement>(".lock-v2-password");
    assert.ok(form, design.id);
    assert.ok(password, design.id);
    assert.equal(root.querySelectorAll("input").length, 1, design.id);
    assert.equal(password.type, "password", design.id);
    assert.equal(password.name, "password", design.id);
    assert.equal(form.querySelectorAll("input").length, 1, design.id);
    assert.equal(
      form.querySelector(".lock-v2-submit")?.getAttribute("type"),
      "submit",
      design.id,
    );
    screen.destroy();
  }
});

test("updating the lock design preserves the same auth form and password element", () => {
  installDom();
  const screen = new LockScreen({
    config: config("infinity"),
    snapshot,
    actions: { unlock: () => undefined },
  });
  const root = screen.element();
  const formBefore = root.querySelector(".lock-v2-form");
  const passwordBefore = root.querySelector<HTMLInputElement>(".lock-v2-password");
  assert.ok(formBefore);
  assert.ok(passwordBefore);

  screen.update(config("photo"), snapshot);

  assert.equal(root.dataset.lockDesign, "photo");
  assert.equal(root.querySelector(".lock-v2-form"), formBefore);
  assert.equal(root.querySelector(".lock-v2-password"), passwordBefore);
  assert.equal(passwordBefore.type, "password");
  screen.destroy();
});

test("the trusted form submits the password", () => {
  installDom();
  let unlocked = "";
  const screen = new LockScreen({
    config: config("minimal"),
    snapshot,
    actions: { unlock: (value) => { unlocked = value; } },
  });
  const root = screen.element();
  const input = root.querySelector<HTMLInputElement>(".lock-v2-password");
  const form = root.querySelector<HTMLFormElement>(".lock-v2-form");
  assert.ok(input);
  assert.ok(form);
  input.value = "correct horse";
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  assert.equal(unlocked, "correct horse");
  screen.destroy();
});

test("an unknown lock design falls back to infinity", () => {
  installDom();
  const screen = new LockScreen({
    config: config("not-a-design" as LockDesignId),
    snapshot,
    actions: { unlock: () => undefined },
  });
  assert.equal(screen.element().dataset.lockDesign, "infinity");
  screen.destroy();
});
