// @name html-preview-live
// @desc Живой предпросмотр HTML 1 Гц: если открыта панель файла (dfFrame) — раз в секунду перечитывает файл с диска и обновляет iframe только при изменении; если панель не открыта — сканирует чат, ищет свежий HTML-код (srcdoc / pre / голый html) и показывает в плавающем окне
// @version 2.0.0
// @author Hermes

(function () {
  'use strict';

  var REFRESH_MS = 1000; // требование: обновление 1 раз в секунду

  var lastDiskText = null;  // кэш последнего чтения файла
  var lastChatHtml = null;  // свежий HTML из чата
  var timerId = null;
  var observer = null;
  var panelEl = null;       // собственное плавающее окно (фолбэк)
  var styleEl = null;
  var started = false;

  // ---------- извлечение HTML из текста чат-сообщения ----------
  function decodeEntities(s) {
    try {
      var t = document.createElement('textarea');
      t.innerHTML = s;
      return t.value;
    } catch (e) { return s; }
  }

  function extractHtml(text) {
    text = String(text || '');
    if (!text) return null;

    try {
      // 1) Парсер: корректно разбирает кавычки и HTML-сущности внутри srcdoc
      var doc = new DOMParser().parseFromString(text, 'text/html');
      var frames = doc.querySelectorAll('iframe[id="dfFrame"]');
      if (frames.length) {
        var f = frames[frames.length - 1];
        var s = f.getAttribute('srcdoc');
        if (s && s.length) return s;
      }
      // 2) <pre>/<code> с целым HTML-документом
      var blocks = doc.querySelectorAll('pre, code');
      for (var i = 0; i < blocks.length; i++) {
        var c = (blocks[i].textContent || '').replace(/^\s+|\s+$/g, '');
        if (/<!doctype/i.test(c) && c.indexOf('<html') >= 0 && c.indexOf('</html>') >= 0) return c;
      }
      // 3) Голый HTML-документ в сообщении
      var m = text.match(/<!doctype\s+html[\s\S]*$/i);
      if (m) return m[0].replace(/\s*$/, '');
    } catch (e) { /* фолбэк ниже */ }

    // 4) Регэксп: srcdoc у iframe#dfFrame
    var m2 = text.match(/<iframe\b[^>]*\bid=["']dfFrame["'][^>]*\bsrcdoc=["']((?:[^"\\]|\\.)*)["']/i) ||
             text.match(/<iframe\b[^>]*\bsrcdoc=["']((?:[^"\\]|\\.)*)["'][^>]*\bid=["']dfFrame["']/i);
    if (m2) return decodeEntities(m2[1]);
    return null;
  }

  function looksLikeHtml(el) {
    var t = el.textContent || '';
    return t.indexOf('dfFrame') >= 0 || t.indexOf('srcdoc') >= 0 || /<!doctype/i.test(t);
  }

  // ---------- источник 1: файл на диске (панель файла открыта) ----------
  function filePanelState() {
    // DF — глобальная переменная 10-files-terminal.js (состояние панели файла)
    try {
      var d = window.DF;
      if (d && d.path && (d.mode === 'preview' || d.mode === 'edit')) return d;
    } catch (e) { /* ignore */ }
    return null;
  }

  function readDiskFile(path) {
    return fetch('/api/fs/read-text?path=' + encodeURIComponent(path))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { return d && typeof d.text === 'string' ? d.text : null; })
      .catch(function () { return null; });
  }

  function applyToFrames(html) {
    var frames = document.querySelectorAll('iframe[id="dfFrame"]');
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      var cur = null;
      try { cur = f.getAttribute('srcdoc'); } catch (e) { /* ignore */ }
      if (cur !== html) {
        try { f.setAttribute('srcdoc', html); } catch (e) { /* ignore */ }
      }
    }
    return frames.length;
  }

  // ---------- тик 1 Гц ----------
  function tick() {
    var df = filePanelState();

    if (df && df.mode === 'preview') {
      // Панель просмотра HTML: перечитываем файл раз в секунду
      readDiskFile(df.path).then(function (text) {
        if (text == null) return;
        if (text !== lastDiskText) {
          lastDiskText = text;
          // держим DF.source в синхроне, чтобы «Правка исходника» не отставала
          try { df.source = text; if (df.baseText !== undefined) df.baseText = text; } catch (e) {}
          var n = applyToFrames(text);
          if (n) {
            // обновить подпись панели, как это делает интерфейс сам
            var msg = document.getElementById('dfMsg');
            if (msg) { msg.textContent = 'Обновлено в реальном времени · ' + new Date().toLocaleTimeString('ru-RU'); msg.classList.add('on'); }
            if (panelEl) hidePanel(); // чатовый dfFrame жив — своё окно не нужно
          }
        }
      });
    } else {
      // Панель файла не открыта — живём от чата: свежий HTML → плавающее окно
      scanChat();
      if (lastChatHtml) {
        applyToFrames(lastChatHtml);
        if (!panelEl) ensurePanel();
      } else if (!panelEl) {
        ensurePanel(); // окно готово и ждёт кода
      }
    }
  }

  // ---------- источник 2: чат (последнее сообщение с HTML) ----------
  var MSG_SELECTORS = '.msg, [class*="message"], .bubble, .md, .md-content, .content, li, p, pre, div';

  function scanChat() {
    var cands = document.querySelectorAll(MSG_SELECTORS);
    var best = null, bestTs = -1;
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      if (!looksLikeHtml(el)) continue;
      var html = extractHtml(el.textContent);
      if (!html) continue;
      var ts = 0, p = el;
      while (p && !ts) {
        ts = parseInt(p.getAttribute && p.getAttribute('data-ts'), 10) || 0;
        p = p.parentElement;
      }
      if (ts > bestTs) { bestTs = ts; best = html; }
    }
    if (!best) {
      for (var j = 0; j < cands.length; j++) {
        var el2 = cands[j];
        if (!looksLikeHtml(el2)) continue;
        var h2 = extractHtml(el2.textContent);
        if (h2) best = h2;
      }
    }
    if (best && best !== lastChatHtml) {
      lastChatHtml = best;
      api.log('[html-preview-live] новый HTML из чата (' + best.length + ' симв.)');
    }
  }

  // ---------- собственное плавающее окно (фолбэк) ----------
  function injectStyles() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'html-preview-live-styles';
    styleEl.textContent =
      '#hplPanel{position:fixed;right:16px;bottom:16px;z-index:1200;width:min(520px,70vw);' +
      'height:min(420px,60vh);display:none;flex-direction:column;border-radius:14px;overflow:hidden;' +
      'border:1px solid var(--border,#3a4150);background:var(--surface,#12141a);' +
      'box-shadow:0 12px 34px rgba(0,0,0,.35)}' +
      '#hplPanel.open{display:flex}' +
      '#hplHead{display:flex;align-items:center;gap:8px;padding:8px 12px;' +
      'border-bottom:1px solid var(--border,#3a4150);font-size:12px;color:var(--text-2,#aab2c2)}' +
      '#hplHead .hpl-dot{width:8px;height:8px;border-radius:50%;background:var(--ok,#3fb96f)}' +
      '#hplHead span.hpl-title{flex:1;font-weight:650;color:var(--text,#e6e9f0)}' +
      '#hplHead button{border:none;background:transparent;color:var(--text-3,#8891a4);cursor:pointer;' +
      'font-size:13px;width:22px;height:22px;border-radius:6px;line-height:1}' +
      '#hplHead button:hover{background:rgba(120,140,190,.15);color:var(--text,#e6e9f0)}' +
      '#hplPanel iframe{flex:1;width:100%;border:none;background:#fff}';
    document.head.appendChild(styleEl);
  }

  function ensurePanel() {
    if (panelEl) { panelEl.classList.add('open'); return; }
    injectStyles();
    panelEl = document.createElement('div');
    panelEl.id = 'hplPanel';
    panelEl.className = 'open';
    panelEl.innerHTML =
      '<div id="hplHead">' +
        '<span class="hpl-dot"></span><span class="hpl-title">HTML-предпросмотр (живой)</span>' +
        '<button id="hplClose" title="Скрыть">✕</button>' +
      '</div>' +
      '<iframe id="dfFrame" sandbox="allow-scripts allow-modals allow-forms allow-popups"></iframe>';
    document.body.appendChild(panelEl);
    panelEl.querySelector('#hplClose').addEventListener('click', hidePanel);
    api.log('[html-preview-live] создано собственное окно предпросмотра');
  }

  function hidePanel() {
    if (panelEl) panelEl.classList.remove('open');
  }

  function start() {
    if (started) return;
    started = true;
    timerId = api.setInterval(tick, REFRESH_MS);
    // ускорение: реакция на новое сообщение/изменение без ожидания следующего тика
    try {
      observer = new MutationObserver(function () { tick(); });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    } catch (e) { /* не критично, таймер всё равно работает */ }
    tick();
    api.log('[html-preview-live] запущен (тик 1 Гц)');
  }

  // 'ready' при hot-load может уже не прийти — стартуем и по готовности DOM
  api.on('ready', start);
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(start, 0);
  } else {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); });
  }

  api.registerCommand({
    name: 'preview',
    desc: 'Предпросмотр HTML: статус / форс-обновление / открыть окно',
    run: function () {
      var df = filePanelState();
      var frames = document.querySelectorAll('iframe[id="dfFrame"]');
      if (df && df.mode === 'preview') {
        return readDiskFile(df.path).then(function (text) {
          if (text == null) return 'Не удалось прочитать файл: ' + df.path;
          lastDiskText = text;
          var n = applyToFrames(text);
          return 'Файл перечитан с диска и применён (' + text.length + ' симв., ' + n + ' окно/окон)';
        });
      }
      if (lastChatHtml) {
        var n2 = applyToFrames(lastChatHtml);
        if (!n2 && !panelEl) ensurePanel();
        return 'Применён HTML из чата (' + lastChatHtml.length + ' симв., ' + n2 + ' окно/окон)';
      }
      return 'HTML пока не найден: откройте HTML-файл в панели (глаз) или пришлите код в чат (iframe#dfFrame со srcdoc, <pre> с документом или голый <html>).';
    }
  });

  api.on('dispose', function () {
    if (timerId) { try { if (api.clearInterval) api.clearInterval(timerId); } catch (e) {} timerId = null; }
    if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
    if (panelEl) { try { panelEl.remove(); } catch (e) {} panelEl = null; }
    if (styleEl) { try { styleEl.remove(); } catch (e) {} styleEl = null; }
    started = false;
  });

  api.log('[html-preview-live] плагин загружен');
})();
