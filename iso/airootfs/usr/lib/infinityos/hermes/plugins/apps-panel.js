// @name apps-panel
// @desc Панель приложений справа: ячейки, создание/редактирование (имя/иконка/favicon/загрузка картинки/URL/размер окна), drag&drop-порядок, WinBox-окна (iframe); свернуть = окно полностью скрывается (клик по значку разворачивает), крестик закрывает приложение полностью
// @version 1.4.0
// @author Hermes

(function () {
  'use strict';

  var STORE_KEY = 'apps-panel.v1.apps';
  var WINBOX_CSS = 'https://cdn.jsdelivr.net/npm/winbox/dist/css/winbox.css';
  var WINBOX_JS  = 'https://cdn.jsdelivr.net/npm/winbox/dist/winbox.bundle.js';
  var WINBOX_JS_FALLBACK = 'https://unpkg.com/winbox@0.2.82/dist/winbox.bundle.js';
  var PANEL_W = 76;
  var DEF_W = 960, DEF_H = 640;

  // ---------- хранение ----------
  function loadApps() {
    try {
      var v = api.storeGet(STORE_KEY, []);
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function saveApps(list) {
    try { api.storeSet(STORE_KEY, list); }
    catch (e) { api.log('[apps-panel] storeSet error: ' + e.message); }
  }

  // ---------- WinBox (подгрузка с CDN при первом использовании) ----------
  var winboxReady = null; // Promise
  function loadScript(src, done) {
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  function loadCss(href) {
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = href;
    document.head.appendChild(css);
  }
  function ensureWinBox() {
    if (winboxReady) return winboxReady;
    winboxReady = new Promise(function (resolve, reject) {
      if (window.WinBox) { resolve(window.WinBox); return; }
      loadCss(WINBOX_CSS);
      loadScript(WINBOX_JS, function (ok) {
        if (ok && window.WinBox) { resolve(window.WinBox); return; }
        // резервный CDN
        loadScript(WINBOX_JS_FALLBACK, function (ok2) {
          if (ok2 && window.WinBox) resolve(window.WinBox);
          else reject(new Error('Не удалось загрузить Winbox с CDN (нет сети?)'));
        });
      });
    });
    return winboxReady;
  }

  // ---------- стили ----------
  var styleEl = null;
  function injectStyles() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'apps-panel-styles';
    styleEl.textContent =
      '#appsPanel{position:fixed;top:50%;right:10px;transform:translateY(-50%);z-index:200;' +
      'display:flex;flex-direction:column;gap:8px;padding:9px;border-radius:16px;' +
      'background:color-mix(in srgb,var(--surface) 45%,transparent);' +
      'border:1px solid color-mix(in srgb,var(--border) 80%,transparent);' +
      'backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);' +
      'box-shadow:var(--sh-2);max-height:78vh;overflow-y:auto;transition:right .25s ease}' +
      '#appsPanel.collapsed{right:' + (-PANEL_W) + 'px}' +
      '#appsPanelToggle{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:200;' +
      'width:22px;height:54px;border-radius:9px 0 0 9px;border:1px solid var(--border);border-right:none;' +
      'background:color-mix(in srgb,var(--surface) 75%,transparent);color:var(--text-3);' +
      'display:grid;place-items:center;cursor:pointer;backdrop-filter:blur(8px);font-size:11px}' +
      '#appsPanelToggle:hover{color:var(--accent)}' +
      '.ap-cell{position:relative;width:58px;height:58px;border-radius:12px;cursor:pointer;' +
      'background:color-mix(in srgb,var(--surface-2) 80%,transparent);border:1px solid var(--border);' +
      'display:grid;place-items:center;font-size:26px;transition:var(--t);user-select:none}' +
      '.ap-cell:hover{border-color:var(--accent);transform:scale(1.05)}' +
      '.ap-cell.add{color:var(--text-3);font-size:22px;font-weight:300;border-style:dashed}' +
      '.ap-cell.add:hover{color:var(--accent)}' +
      '.ap-cell .ap-ico{pointer-events:none;line-height:1}' +
      '.ap-cell .ap-ico img{width:30px;height:30px;object-fit:contain;border-radius:6px;pointer-events:none}' +
      '.ap-cell .ap-name{position:absolute;bottom:3px;left:0;right:0;text-align:center;font-size:8.5px;' +
      'color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;padding:0 3px}' +
      '.ap-cell.active{border-color:var(--ok);box-shadow:0 0 0 2px var(--ok-soft),var(--sh-1)}' +
      '.ap-cell.active::after{content:"";position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;' +
      'background:var(--ok);box-shadow:0 0 5px var(--ok)}' +
      '.ap-cell.min{border-color:var(--warn,#eab308)}' +
      '.ap-cell.min::after{content:"—";position:absolute;top:1px;right:2px;font-size:10px;' +
      'line-height:1;color:var(--warn,#eab308);font-weight:700}' +
      '.ap-x{position:absolute;top:-5px;right:-5px;width:18px;height:18px;border-radius:50%;z-index:2;' +
      'background:var(--err);color:#fff;border:none;font-size:10px;line-height:1;cursor:pointer;' +
      'opacity:0;transition:var(--t);display:grid;place-items:center;padding:0}' +
      '.ap-cell:hover .ap-x{opacity:1}' +
      '.ap-x:hover{transform:scale(1.15)}' +
      '.ap-edit{position:absolute;top:-5px;left:-5px;width:18px;height:18px;border-radius:50%;z-index:2;' +
      'background:var(--accent);color:#fff;border:none;font-size:9px;line-height:1;cursor:pointer;' +
      'opacity:0;transition:var(--t);display:grid;place-items:center;padding:0}' +
      '.ap-cell:hover .ap-edit{opacity:1}' +
      '.ap-edit:hover{transform:scale(1.15)}' +
      '.ap-cell.dragging{opacity:.35}' +
      '.ap-cell.drop-target{border-color:var(--accent);border-style:dashed;transform:scale(.95)}' +
      '#apModal{position:fixed;inset:0;z-index:1300;display:none;align-items:center;justify-content:center;' +
      'background:rgba(10,12,18,.5);backdrop-filter:blur(3px)}' +
      '#apModal.open{display:flex}' +
      '#apModal .ap-box{width:min(500px,94vw);background:var(--surface);border:1px solid var(--border);' +
      'border-radius:14px;box-shadow:var(--sh-3);overflow:hidden;animation:apIn .22s cubic-bezier(.2,.8,.25,1)}' +
      '@keyframes apIn{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}' +
      '#apModal .ap-head{display:flex;align-items:center;gap:9px;padding:13px 16px;border-bottom:1px solid var(--border)}' +
      '#apModal .ap-head h3{font-size:14.5px;font-weight:650;flex:1}' +
      '#apModal .ap-head i{color:var(--text-3)}' +
      '#apModal .ap-body{padding:16px 18px 18px;max-height:72vh;overflow-y:auto}' +
      '#apModal .ap-fld{margin-bottom:14px}' +
      '#apModal .ap-fld label{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;' +
      'text-transform:uppercase;color:var(--text-3);margin-bottom:6px}' +
      '#apModal .ap-ico-row{display:flex;align-items:center;gap:8px}' +
      '#apModal .ap-ico-row input{flex:1}' +
      '#apModal .ap-ico-prev{width:44px;height:44px;border-radius:10px;border:1px dashed var(--border);' +
      'display:grid;place-items:center;font-size:24px;flex:none;background:var(--surface-2);overflow:hidden}' +
      '#apModal .ap-ico-prev img{width:34px;height:34px;object-fit:contain;border-radius:6px}' +
      '#apModal .ap-ico-tools{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}' +
      '#apModal .ap-ico-tools button{font-size:11px;padding:5px 9px;border-radius:8px;border:1px solid var(--border);' +
      'background:var(--surface-2);color:var(--text-2);cursor:pointer;transition:var(--t)}' +
      '#apModal .ap-ico-tools button:hover{border-color:var(--accent);color:var(--accent)}' +
      '#apModal .ap-emoji-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:5px;margin-top:8px}' +
      '#apModal .ap-emoji-grid.collapsed{display:none}' +
      '#apModal .ap-emoji-grid button{width:100%;aspect-ratio:1;border:1px solid var(--border);border-radius:8px;' +
      'background:var(--surface-2);font-size:17px;cursor:pointer;transition:var(--t);display:grid;place-items:center;padding:0}' +
      '#apModal .ap-emoji-grid button:hover{border-color:var(--accent);background:var(--accent-soft);transform:scale(1.08)}' +
      '#apModal .ap-size-row{display:flex;gap:10px}' +
      '#apModal .ap-size-row .ap-fld{flex:1;margin-bottom:0}' +
      '#apModal .ap-err{display:none;font-size:11.5px;color:var(--err);margin:-6px 0 10px}' +
      '#apModal .ap-err.show{display:block}' +
      '#apModal .ap-foot{display:flex;gap:8px;justify-content:flex-end;padding-top:4px}';
    document.head.appendChild(styleEl);
  }

  // ---------- DOM / состояние ----------
  var panelEl = null, toggleEl = null, modalEl = null;
  var openWins = {};   // name -> живой Winbox-инстанс
  var hiddenWins = {}; // name -> true: окно свёрнуто (полностью скрыто), приложение ещё запущено
  var collapsed = false;
  var dragName = null;      // перетаскиваемое приложение
  var editingName = null;   // редактируемое приложение (null = создание)

  function clearDropMarks() {
    if (!panelEl) return;
    panelEl.querySelectorAll('.drop-target').forEach(function (el) { el.classList.remove('drop-target'); });
  }

  function reorderApp(srcName, targetName) {
    var apps = loadApps();
    var from = -1, to = -1;
    apps.forEach(function (a, i) {
      if (a.name === srcName) from = i;
      if (a.name === targetName) to = i;
    });
    if (from < 0 || to < 0) return;
    var moved = apps.splice(from, 1)[0];
    apps.splice(to, 0, moved);
    saveApps(apps);
    renderPanel();
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalizeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u) && !/^about:/i.test(u)) u = 'https://' + u;
    return u;
  }

  function isImageIcon(icon) {
    return typeof icon === 'string' &&
      (icon.indexOf('data:image') === 0 || /^https?:\/\//i.test(icon));
  }

  function faviconUrl(url) {
    try {
      var host = new URL(url).hostname;
      return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&size=64';
    } catch (e) { return ''; }
  }

  function renderPanel() {
    if (!panelEl) return;
    panelEl.innerHTML = '';
    var apps = loadApps();
    apps.forEach(function (app) {
      var win = openWins[app.name];
      var isHidden = !!hiddenWins[app.name];
      var cls = 'ap-cell';
      if (isHidden) cls += ' min';
      else if (win) cls += ' active';
      var cell = document.createElement('div');
      cell.className = cls;
      var title = app.name + '\n' + app.url;
      if (isHidden) title += '\n(свёрнуто — нажмите, чтобы развернуть)';
      else if (win) title += '\n(открыто — нажмите, чтобы фокусировать)';
      cell.title = title;
      var ico = document.createElement('span');
      ico.className = 'ap-ico';
      if (isImageIcon(app.icon)) {
        var im = document.createElement('img');
        im.src = app.icon; im.alt = app.name;
        im.addEventListener('error', function () { ico.textContent = '📱'; });
        ico.appendChild(im);
      } else {
        ico.textContent = app.icon || '📱';
      }
      cell.appendChild(ico);
      var nm = document.createElement('span');
      nm.className = 'ap-name'; nm.textContent = app.name;
      cell.appendChild(nm);
      cell.addEventListener('click', function () { toggleApp(app); });
      cell.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        openEditModal(app);
      });
      var x = document.createElement('button');
      x.className = 'ap-x'; x.textContent = '×'; x.title = 'Удалить';
      x.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (confirm('Удалить приложение «' + app.name + '»?')) removeApp(app.name);
      });
      cell.appendChild(x);
      var ed = document.createElement('button');
      ed.className = 'ap-edit'; ed.textContent = '✎'; ed.title = 'Редактировать';
      ed.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openEditModal(app);
      });
      cell.appendChild(ed);
      // drag&drop-порядок
      cell.draggable = true;
      cell.addEventListener('dragstart', function (ev) {
        dragName = app.name;
        cell.classList.add('dragging');
        try { ev.dataTransfer.setData('text/plain', app.name); ev.dataTransfer.effectAllowed = 'move'; } catch (e) {}
      });
      cell.addEventListener('dragend', function () {
        dragName = null;
        cell.classList.remove('dragging');
        clearDropMarks();
      });
      cell.addEventListener('dragover', function (ev) {
        if (!dragName || dragName === app.name) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'move';
        cell.classList.add('drop-target');
      });
      cell.addEventListener('dragleave', function () { cell.classList.remove('drop-target'); });
      cell.addEventListener('drop', function (ev) {
        ev.preventDefault();
        cell.classList.remove('drop-target');
        var src = dragName;
        try { src = ev.dataTransfer.getData('text/plain') || dragName; } catch (e) {}
        if (!src || src === app.name) return;
        reorderApp(src, app.name);
      });
      panelEl.appendChild(cell);
    });
    var add = document.createElement('div');
    add.className = 'ap-cell add';
    add.innerHTML = '+';
    add.title = 'Создать приложение';
    add.addEventListener('click', openCreateModal);
    // drop на «+» = перенести в конец списка
    add.addEventListener('dragover', function (ev) {
      if (!dragName) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'move';
      add.classList.add('drop-target');
    });
    add.addEventListener('dragleave', function () { add.classList.remove('drop-target'); });
    add.addEventListener('drop', function (ev) {
      ev.preventDefault();
      add.classList.remove('drop-target');
      var src = dragName;
      try { src = ev.dataTransfer.getData('text/plain') || dragName; } catch (e) {}
      if (!src) return;
      var apps = loadApps();
      var from = -1;
      apps.forEach(function (a, i) { if (a.name === src) from = i; });
      if (from < 0) return;
      var moved = apps.splice(from, 1)[0];
      apps.push(moved);
      saveApps(apps);
      renderPanel();
    });
    panelEl.appendChild(add);
  }

  function removeApp(name) {
    closeApp(name);
    saveApps(loadApps().filter(function (a) { return a.name !== name; }));
    renderPanel();
  }

  // закрыть приложение полностью: окно уничтожается, индикаторы снимаются
  function closeApp(name) {
    var win = openWins[name];
    if (win) { try { win.close(true); } catch (e) {} }
    delete openWins[name];
    delete hiddenWins[name];
  }

  // ---------- WinBox-окно ----------
  function toggleApp(app) {
    var win = openWins[app.name];
    if (win) {
      if (hiddenWins[app.name]) { showWin(app.name); return; }
      try { win.focus(); } catch (e) { api.log('[apps-panel] focus: ' + e.message); }
      return;
    }
    openWin(app);
  }

  // свернуть: окно полностью скрывается (не в док WinBox)
  function hideWin(name) {
    var win = openWins[name];
    if (!win) return;
    try {
      if (typeof win.hide === 'function') win.hide();
      else win.dom.style.display = 'none';
    } catch (e) {
      try { win.dom.style.display = 'none'; } catch (e2) {}
    }
    hiddenWins[name] = true;
    renderPanel();
  }

  // развернуть скрытое окно
  function showWin(name) {
    var win = openWins[name];
    if (!win) return false;
    try {
      if (typeof win.show === 'function') win.show();
      else win.dom.style.display = '';
    } catch (e) {
      try { win.dom.style.display = ''; } catch (e2) {}
    }
    try { win.focus(); } catch (e) {}
    delete hiddenWins[name];
    renderPanel();
    return true;
  }

  // заменяем стандартную кнопку minimize WinBox (сворачивает в док) на полное сворачивание
  function hookMinimizeButton(win, name) {
    try {
      var btn = win.dom.querySelector('.wb-min');
      if (!btn) return;
      var fresh = btn.cloneNode(true);
      btn.parentNode.replaceChild(fresh, btn);
      fresh.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        hideWin(name);
      });
    } catch (e) { api.log('[apps-panel] hookMinimize: ' + e.message); }
  }

  function openWin(app) {
    ensureWinBox().then(function (Winbox) {
      var idx = Object.keys(openWins).length;
      var w = Math.max(200, Math.min(parseInt(app.w, 10) || DEF_W, window.innerWidth - 40));
      var h = Math.max(150, Math.min(parseInt(app.h, 10) || DEF_H, window.innerHeight - 40));
      var win = new Winbox(app.name, {
        width: w,
        height: h,
        x: Math.round((window.innerWidth - w) / 2 + (idx % 4) * 32),
        y: 40 + (idx % 4) * 24,
        color: '#4f46e5',
        // ВАЖНО: НЕ передаём iframe:true и не прокидываем URL вторым аргументом —
        // тогда WinBox игнорирует URL. Контент вешаем сами через setUrl().
        onclose: function () {
          // Крестик = полное закрытие: приложение больше не «запущено».
          delete openWins[app.name];
          delete hiddenWins[app.name];
          renderPanel();
        }
      });
      openWins[app.name] = win;
      hookMinimizeButton(win, app.name);

      // setUrl сам вешает <iframe> в тело окна (wb-body) с указанным src.
      try {
        win.setUrl(app.url);
      } catch (e) {
        // страховка: если setUrl недоступен — ставим iframe вручную
        api.log('[apps-panel] setUrl failed, ручной iframe: ' + e.message);
        try {
          var body = win.body || (win.dom && win.dom.querySelector ? win.dom.querySelector('.wb-body') : null);
          if (body && !body.querySelector('iframe')) {
            var ifr = document.createElement('iframe');
            ifr.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
            body.appendChild(ifr);
            ifr.src = app.url;
          }
        } catch (e2) {
          api.log('[apps-panel] ручной iframe не удался: ' + e2.message);
        }
      }
      renderPanel();
    }).catch(function (err) {
      api.log('[apps-panel] WinBox error: ' + err.message);
      api.toast('WinBox недоступен, открываю в новой вкладке');
      window.open(app.url, '_blank');
    });
  }

  // ---------- модалка создания/редактирования ----------
  var EMOJIS = ['🌐','📧','📝','📁','📊','🧮','🎨','🎵','📺','🛒','📅','📞','🔎','🗺️','🐙','💬',
                '🤖','💻','📦','🔒','📈','🧠','🛠️','🚀','🎮','📚','🏠','💡','🔧','🌙','☁️','🔔'];

  function openCreateModal() {
    editingName = null;
    if (!modalEl) buildModal();
    modalEl.querySelector('.ap-head h3').textContent = 'Новое приложение';
    modalEl.querySelector('#apModalSave').innerHTML = '<i class="fa-solid fa-check"></i> Создать';
    modalEl.querySelector('.ap-name-in').value = '';
    modalEl.querySelector('.ap-ico-in').value = '';
    modalEl.querySelector('.ap-url-in').value = '';
    modalEl.querySelector('.ap-w-in').value = '';
    modalEl.querySelector('.ap-h-in').value = '';
    modalEl.querySelector('#apModalErr').classList.remove('show');
    updateIconPreview();
    modalEl.classList.add('open');
    modalEl.querySelector('.ap-name-in').focus();
  }

  function openEditModal(app) {
    editingName = app.name;
    if (!modalEl) buildModal();
    modalEl.querySelector('.ap-head h3').textContent = 'Редактирование приложения';
    modalEl.querySelector('#apModalSave').innerHTML = '<i class="fa-solid fa-check"></i> Сохранить';
    modalEl.querySelector('.ap-name-in').value = app.name || '';
    modalEl.querySelector('.ap-ico-in').value = app.icon || '';
    modalEl.querySelector('.ap-url-in').value = app.url || '';
    modalEl.querySelector('.ap-w-in').value = app.w || '';
    modalEl.querySelector('.ap-h-in').value = app.h || '';
    modalEl.querySelector('#apModalErr').classList.remove('show');
    updateIconPreview();
    modalEl.classList.add('open');
    modalEl.querySelector('.ap-name-in').focus();
  }

  function updateIconPreview() {
    if (!modalEl) return;
    var prev = modalEl.querySelector('.ap-ico-prev');
    var icon = modalEl.querySelector('.ap-ico-in').value.trim();
    prev.innerHTML = '';
    if (isImageIcon(icon)) {
      var im = document.createElement('img');
      im.src = icon;
      im.addEventListener('error', function () { prev.textContent = '📱'; });
      prev.appendChild(im);
    } else {
      prev.textContent = icon || '📱';
    }
  }

  function buildModal() {
    modalEl = document.createElement('div');
    modalEl.id = 'apModal';
    modalEl.innerHTML =
      '<div class="ap-box">' +
        '<div class="ap-head"><i class="fa-solid fa-plus"></i><h3>Новое приложение</h3>' +
        '<button class="icon-btn" id="apModalClose" title="Закрыть"><i class="fa-solid fa-xmark"></i></button></div>' +
        '<div class="ap-body">' +
          '<div class="ap-fld"><label>Название</label>' +
            '<input class="field ap-name-in" type="text" placeholder="Например: Почта" maxlength="40"></div>' +
          '<div class="ap-fld"><label>Ссылка (URL)</label>' +
            '<input class="field ap-url-in" type="text" placeholder="https://example.com" autocomplete="off"></div>' +
          '<div class="ap-fld"><label>Иконка (эмодзи или ссылка на картинку)</label>' +
            '<div class="ap-ico-row">' +
              '<div class="ap-ico-prev">📱</div>' +
              '<input class="field ap-ico-in" type="text" placeholder="🌐" maxlength="500">' +
            '</div>' +
            '<div class="ap-ico-tools">' +
              '<button type="button" id="apFavBtn"><i class="fa-solid fa-image"></i> Взять favicon сайта</button>' +
              '<button type="button" id="apUploadBtn"><i class="fa-solid fa-upload"></i> Загрузить картинку</button>' +
              '<button type="button" id="apEmojiToggle"><i class="fa-regular fa-face-smile"></i> Эмодзи</button>' +
            '</div>' +
            '<input type="file" id="apFileIn" accept="image/*" style="display:none">' +
            '<div class="ap-emoji-grid collapsed" id="apEmojiGrid"></div></div>' +
          '<div class="ap-fld"><label>Размер окна (пусто = ' + DEF_W + '×' + DEF_H + ')</label>' +
            '<div class="ap-size-row">' +
              '<div class="ap-fld"><input class="field ap-w-in" type="number" min="200" max="7680" placeholder="Ширина, px"></div>' +
              '<div class="ap-fld"><input class="field ap-h-in" type="number" min="150" max="4320" placeholder="Высота, px"></div>' +
            '</div></div>' +
          '<div class="ap-err" id="apModalErr"></div>' +
          '<div class="ap-foot">' +
            '<button class="btn" id="apModalCancel"><i class="fa-solid fa-xmark"></i> Отмена</button>' +
            '<button class="btn primary" id="apModalSave"><i class="fa-solid fa-check"></i> Создать</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modalEl);

    var grid = modalEl.querySelector('#apEmojiGrid');
    EMOJIS.forEach(function (em) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = em;
      b.addEventListener('click', function () {
        modalEl.querySelector('.ap-ico-in').value = em;
        updateIconPreview();
      });
      grid.appendChild(b);
    });

    modalEl.querySelector('.ap-ico-in').addEventListener('input', updateIconPreview);

    modalEl.querySelector('#apEmojiToggle').addEventListener('click', function () {
      grid.classList.toggle('collapsed');
    });

    modalEl.querySelector('#apFavBtn').addEventListener('click', function () {
      var url = normalizeUrl(modalEl.querySelector('.ap-url-in').value);
      if (!url) {
        var e1 = modalEl.querySelector('#apModalErr');
        e1.textContent = 'Сначала укажите ссылку (URL)';
        e1.classList.add('show');
        return;
      }
      modalEl.querySelector('.ap-ico-in').value = faviconUrl(url);
      updateIconPreview();
    });

    var fileIn = modalEl.querySelector('#apFileIn');
    modalEl.querySelector('#apUploadBtn').addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0];
      if (!f) return;
      if (f.size > 512 * 1024) {
        var e2 = modalEl.querySelector('#apModalErr');
        e2.textContent = 'Картинка больше 512 КБ — уменьшите её';
        e2.classList.add('show');
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        modalEl.querySelector('.ap-ico-in').value = String(reader.result || '');
        updateIconPreview();
      };
      reader.onerror = function () { api.log('[apps-panel] FileReader error'); };
      reader.readAsDataURL(f);
      fileIn.value = '';
    });

    modalEl.addEventListener('click', function (ev) {
      if (ev.target === modalEl) modalEl.classList.remove('open');
    });
    modalEl.querySelector('#apModalClose').addEventListener('click', function () { modalEl.classList.remove('open'); });
    modalEl.querySelector('#apModalCancel').addEventListener('click', function () { modalEl.classList.remove('open'); });
    modalEl.querySelector('#apModalSave').addEventListener('click', doSave);
    modalEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') modalEl.classList.remove('open');
      if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'INPUT') doSave();
    });
  }

  function parseSize(inp) {
    var v = parseInt(inp.value, 10);
    if (!isFinite(v) || v <= 0) return 0; // 0 = не задано (будет размер по умолчанию)
    return v;
  }

  function doSave() {
    var name = modalEl.querySelector('.ap-name-in').value.trim();
    var icon = modalEl.querySelector('.ap-ico-in').value.trim();
    var url = normalizeUrl(modalEl.querySelector('.ap-url-in').value);
    var w = parseSize(modalEl.querySelector('.ap-w-in'));
    var h = parseSize(modalEl.querySelector('.ap-h-in'));
    var errEl = modalEl.querySelector('#apModalErr');
    var err = null;
    if (!name) err = 'Укажите название';
    else if (!url) err = 'Укажите ссылку';
    if (err) {
      errEl.textContent = err;
      errEl.classList.add('show');
      return;
    }
    errEl.classList.remove('show');
    var apps = loadApps();
    if (editingName == null) {
      for (var i = 0; i < apps.length; i++) {
        if (apps[i].name === name) { errEl.textContent = 'Такое приложение уже есть'; errEl.classList.add('show'); return; }
      }
      var rec = { name: name, icon: icon || '📱', url: url };
      if (w) rec.w = w;
      if (h) rec.h = h;
      apps.push(rec);
      saveApps(apps);
      modalEl.classList.remove('open');
      renderPanel();
      api.toast('Приложение «' + name + '» создано');
      return;
    }
    // режим редактирования
    var idx = -1;
    apps.forEach(function (a, i) { if (a.name === editingName) idx = i; });
    if (idx < 0) { modalEl.classList.remove('open'); renderPanel(); return; }
    if (name !== editingName) {
      for (var j = 0; j < apps.length; j++) {
        if (apps[j].name === name) { errEl.textContent = 'Такое название уже занято'; errEl.classList.add('show'); return; }
      }
    }
    var oldName = editingName;
    var rec2 = { name: name, icon: icon || '📱', url: url };
    if (w) rec2.w = w;
    if (h) rec2.h = h;
    apps[idx] = rec2;
    saveApps(apps);
    // переносим состояние окна на новое имя
    if (oldName !== name) {
      if (openWins[oldName]) { openWins[name] = openWins[oldName]; delete openWins[oldName]; }
      if (hiddenWins[oldName]) { hiddenWins[name] = true; delete hiddenWins[oldName]; }
    }
    // если окно открыто и URL сменился — перезагружаем iframe
    var win = openWins[name];
    if (win) {
      try {
        var body = win.body || (win.dom && win.dom.querySelector ? win.dom.querySelector('.wb-body') : null);
        var ifr = body && body.querySelector('iframe');
        var cur = ifr ? (ifr.getAttribute('src') || '') : '';
        if (!ifr) win.setUrl(url);
        else if (cur !== url) ifr.src = url;
      } catch (e) { api.log('[apps-panel] reload iframe: ' + e.message); }
    }
    editingName = null;
    modalEl.classList.remove('open');
    renderPanel();
    api.toast('Приложение «' + name + '» обновлено');
  }

  // ---------- watchdog: снимаем живой инстанс, если окно фактически уничтожено ----------
  api.setInterval(function () {
    if (!Object.keys(openWins).length) return;
    var changed = false;
    Object.keys(openWins).forEach(function (name) {
      var win = openWins[name];
      var el = win && win.dom;
      var alive = false;
      try {
        alive = !!(el && el.parentNode && document.documentElement.contains(el));
      } catch (e) { alive = false; }
      if (!alive) {
        delete openWins[name];
        delete hiddenWins[name];
        changed = true;
      }
    });
    if (changed) renderPanel();
  }, 2000);

  // ---------- инициализация ----------
  function buildPanel() {
    if (panelEl || document.getElementById('appsPanel')) return;
    injectStyles();
    panelEl = document.createElement('div');
    panelEl.id = 'appsPanel';
    document.body.appendChild(panelEl);

    toggleEl = document.createElement('button');
    toggleEl.id = 'appsPanelToggle';
    toggleEl.innerHTML = '‹';
    toggleEl.title = 'Скрыть/показать панель приложений';
    toggleEl.addEventListener('click', function () {
      collapsed = !collapsed;
      panelEl.classList.toggle('collapsed', collapsed);
      toggleEl.innerHTML = collapsed ? '‹' : '›';
    });
    document.body.appendChild(toggleEl);

    renderPanel();
    api.log('[apps-panel] панель создана');
  }

  api.on('ready', buildPanel);
  // страховка, если событие ready уже прошло к моменту загрузки плагина
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(buildPanel, 0);
  }

  api.registerCommand({
    name: 'apps',
    desc: 'Показать/скрыть панель приложений',
    run: function () {
      if (!panelEl) buildPanel();
      collapsed = !collapsed;
      panelEl.classList.toggle('collapsed', collapsed);
      if (toggleEl) toggleEl.innerHTML = collapsed ? '‹' : '›';
      return collapsed ? 'Панель приложений скрыта' : 'Панель приложений показана';
    }
  });

  api.registerCommand({
    name: 'apps-close-all',
    desc: 'Закрыть все окна приложений',
    run: function () {
      var n = Object.keys(openWins).length;
      Object.keys(openWins).forEach(closeApp);
      renderPanel();
      return n ? 'Закрыто окон: ' + n : 'Открытых окон нет';
    }
  });

  api.log('[apps-panel] плагин загружен');
})();
