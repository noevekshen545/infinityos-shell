/* Drag & drop между файловым менеджером и рабочим столом Infinity OS.
 *
 * Файловый менеджер штатно работает в режиме «просмотр и копирование»,
 * поэтому его собственные команды перемещения отключены. Здесь добавлен
 * явный жест пользователя: перетаскивание файлов/папок в другую панель
 * или на рабочий стол. Используется разрешённый /api/files/transfer.
 */
(function () {
  'use strict';

  function style() {
    if (document.getElementById('fm-desktop-drop-style')) return;
    var tag = document.createElement('style');
    tag.id = 'fm-desktop-drop-style';
    tag.textContent = '.fm-file-list.fm-drop-active { outline: 2px dashed var(--accent); outline-offset: -7px; background: color-mix(in srgb, var(--accent-light) 65%, transparent); }';
    document.head.appendChild(tag);
  }

  function paneOf(node) {
    var list = node.closest('.fm-file-list');
    return list ? Number(list.dataset.pane) || 1 : 1;
  }

  function destOf(pane) {
    try {
      return (window.FM && FM.state && FM.state.panePaths && FM.state.panePaths[pane]) || '';
    } catch (e) { return ''; }
  }

  function selectedFor(pane, node) {
    try {
      var sel = window.FM && FM.state && FM.state.selectedItems
        && FM.state.selectedItems[pane];
      if (sel && sel.has && sel.has(node.dataset.path) && sel.size) {
        return Array.from(sel);
      }
    } catch (e) { /* ignore */ }
    return node.dataset.path ? [node.dataset.path] : [];
  }

  function itemOf(target) {
    if (!target || !target.closest) return null;
    return target.closest('.fm-grid-item[data-path], .fm-list-row[data-path]');
  }

  function markDraggable(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.fm-grid-item[data-path], .fm-list-row[data-path]').forEach(function (node) {
      node.draggable = true;
    });
  }

  function notify(text) {
    try {
      if (typeof window.showNotification === 'function') window.showNotification(text, 'success');
      else if (typeof window.toast === 'function') window.toast(text);
    } catch (e) { /* ignore */ }
  }

  document.addEventListener('dragstart', function (event) {
    var node = itemOf(event.target);
    if (!node) return;
    var pane = paneOf(node);
    var paths = selectedFor(pane, node);
    if (!paths.length) return;
    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('application/x-infinity-paths', JSON.stringify(paths));
    event.dataTransfer.setData('text/plain', paths.join('\n'));
  });

  document.addEventListener('dragover', function (event) {
    var list = event.target && event.target.closest
      ? event.target.closest('.fm-file-list') : null;
    if (!list) return;
    var types = Array.prototype.slice.call(event.dataTransfer.types || []);
    if (types.indexOf('application/x-infinity-paths') === -1 &&
        types.indexOf('text/plain') === -1) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.ctrlKey ? 'copy' : 'move';
    list.classList.add('fm-drop-active');
  });

  document.addEventListener('dragleave', function (event) {
    var list = event.target && event.target.closest
      ? event.target.closest('.fm-file-list') : null;
    if (!list) return;
    if (event.relatedTarget && list.contains(event.relatedTarget)) return;
    list.classList.remove('fm-drop-active');
  });

  document.addEventListener('drop', async function (event) {
    var list = event.target && event.target.closest
      ? event.target.closest('.fm-file-list') : null;
    if (!list) return;
    var raw = event.dataTransfer.getData('application/x-infinity-paths');
    if (!raw) {
      var text = event.dataTransfer.getData('text/plain');
      if (text && (text.indexOf('/') !== -1 || text.indexOf('\\') !== -1)) {
        raw = JSON.stringify(text.split(/\r?\n/).filter(Boolean));
      }
    }
    if (!raw) return;
    var paths;
    try { paths = JSON.parse(raw); } catch (e) { return; }
    if (!Array.isArray(paths) || !paths.length) {
      paths = String(raw).split(/\r?\n/).filter(Boolean);
    }
    if (!paths.length) return;
    event.preventDefault();
    event.stopPropagation();
    list.classList.remove('fm-drop-active');
    var pane = Number(list.dataset.pane) || 1;
    var dest = destOf(pane);
    if (!dest) return;
    var move = !event.ctrlKey;
    try {
      var res = await fetch('/api/files/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: paths, dest: dest, move: move })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || data.ok === false) {
        notify((data && data.error) || 'Не удалось перенести файлы');
      } else {
        notify(move ? 'Перемещено: ' + paths.length : 'Скопировано: ' + paths.length);
      }
      if (window.FM && typeof FM.navigate === 'function') {
        await FM.navigate(pane, dest);
      } else {
        location.reload();
      }
    } catch (e) {
      notify('Не удалось перенести файлы');
    }
  });

  function boot() {
    style();
    markDraggable(document);
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () { markDraggable(document); })
        .observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
