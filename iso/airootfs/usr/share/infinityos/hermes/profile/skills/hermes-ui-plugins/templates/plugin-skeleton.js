// @name my-plugin
// @desc One-line description of what the plugin does
// @version 1.0.0
// @author me

(function () {
  'use strict';

  // ---------- persistence (versioned key) ----------
  var STORE_KEY = 'my-plugin.v1.data';
  function loadState() {
    try { var v = api.storeGet(STORE_KEY, null); return v == null ? null : v; }
    catch (e) { return null; }
  }
  function saveState(v) {
    try { api.storeSet(STORE_KEY, v); }
    catch (e) { api.log('[my-plugin] store error: ' + e.message); }
  }

  // ---------- optional: lazy CDN library loader (e.g. WinBox) ----------
  // Replace URLS/GLOBAL for other libs. Keep the fallback for offline.
  var LIB_CSS = 'https://cdn.jsdelivr.net/npm/winbox/dist/css/winbox.css';
  var LIB_JS  = 'https://cdn.jsdelivr.net/npm/winbox/dist/winbox.bundle.js';
  var LIB_JS_FALLBACK = 'https://unpkg.com/winbox@0.2.82/dist/winbox.bundle.js';
  var LIB_GLOBAL = 'WinBox';
  var libPromise = null;
  function loadScript(src, done) {
    var s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  function ensureLib() {
    if (libPromise) return libPromise;
    libPromise = new Promise(function (resolve, reject) {
      if (window[LIB_GLOBAL]) { resolve(window[LIB_GLOBAL]); return; }
      var css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = LIB_CSS;
      document.head.appendChild(css);
      loadScript(LIB_JS, function (ok) {
        if (ok && window[LIB_GLOBAL]) { resolve(window[LIB_GLOBAL]); return; }
        // secondary CDN, then give up (caller's fallback keeps feature usable)
        loadScript(LIB_JS_FALLBACK, function (ok2) {
          if (ok2 && window[LIB_GLOBAL]) resolve(window[LIB_GLOBAL]);
          else reject(new Error(LIB_GLOBAL + ' CDN load failed (offline?)'));
        });
      });
    });
    return libPromise;
  }

  // ---------- styles: inject own <style>, reuse app CSS vars ----------
  // --surface, --surface-2/3, --border, --border-2, --accent, --accent-soft,
  // --ok/--ok-soft, --err/--err-soft, --warn, --text/--text-2/3, --sh-1/2/3, --t
  function injectStyles() {
    if (document.getElementById('my-plugin-styles')) return;
    var el = document.createElement('style');
    el.id = 'my-plugin-styles';
    el.textContent = '#myPluginRoot{...}';
    document.head.appendChild(el);
  }

  // ---------- build UI ----------
  var rootEl = null;
  function build() {
    if (rootEl) return;
    injectStyles();
    rootEl = document.createElement('div');
    rootEl.id = 'myPluginRoot';
    document.body.appendChild(rootEl);
    // ... attach listeners, render state ...
    api.log('[my-plugin] built');
  }

  // ---------- lifecycle ----------
  api.on('ready', build);
  // guard: ready may have fired before this plugin loaded
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(build, 0);
  }
  api.on('dispose', function () {
    // remove rootEl and any modal/overlay nodes you created
  });

  // ---------- optional command ----------
  api.registerCommand({
    name: 'mycmd',
    desc: 'What /mycmd does',
    run: function () {
      // return a short status string shown to the user
      return 'done';
    }
  });

  // Timers: ONLY api.setInterval(fn, ms) — raw setInterval/setTimeout
  // are not cleaned up on disposal.

  api.log('[my-plugin] loaded');
})();
