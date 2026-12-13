// SPDX-License-Identifier: MIT
// Copyright (C) 2026 InfinityOS / unkernel adaptation
// App pages inside the shell forward desktop chords to the parent's key
// bridge. Only chords the parent handles are consumed; local editor keys
// (Ctrl+S, Ctrl+C, ...) keep working.
(() => {
  let bridge = null;
  try { bridge = window.parent !== window ? window.parent.__infinityKeyBridge : null; } catch { return; }
  if (!bridge || typeof bridge.handle !== "function") return;
  window.addEventListener("keydown", (event) => {
    if (event.isComposing || (!event.altKey && !event.ctrlKey)) return;
    const handled = bridge.handle({
      code: event.code,
      key: event.key,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
    });
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
})();
