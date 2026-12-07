/* Dolphin-подобные действия поверх файлового менеджера Infinity OS.
 * Read-only слой скрывает встроенные команды изменения, но пользователь
 * получает явную панель операций. Все операции идут через /api/files/* и
 * используют корзину для удаления.
 */
(function () {
  'use strict';

  var clipboard = null;

  function fm() { return window.FM; }
  function pane() {
    try { return (FM.state.activePane || 1); } catch (e) { return 1; }
  }
  function currentPath() {
    try { return FM.state.panePaths[pane()] || ''; } catch (e) { return ''; }
  }
  function selection() {
    try {
      var sel = FM.state.selectedItems[pane()];
      return sel ? Array.from(sel) : [];
    } catch (e) { return []; }
  }
  function baseName(path) {
    return String(path || '').split(/[\\/]/).pop() || '';
  }
  function notify(text, level) {
    try {
      if (typeof window.showNotification === 'function') {
        window.showNotification(text, level || 'success');
      } else if (typeof window.toast === 'function') {
        window.toast(text);
      }
    } catch (e) { /* ignore */ }
  }
  async function call(url, body) {
    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || 'Операция не удалась');
    }
    return data;
  }
  async function ask(opts) {
    if (window.InfinityDialogs && InfinityDialogs.prompt) return InfinityDialogs.prompt(opts);
    var value = window.prompt(opts.label || opts.title || '', opts.value || '');
    return value === null ? null : String(value);
  }
  async function confirm(opts) {
    if (window.InfinityDialogs && InfinityDialogs.confirm) return InfinityDialogs.confirm(opts);
    return window.confirm(opts.text || opts.title || '');
  }
  function refresh() {
    var path = currentPath();
    if (path && FM && typeof FM.navigate === 'function') FM.navigate(pane(), path);
  }
  function update() {
    var has = selection().length > 0;
    var bar = document.getElementById('fmProbar');
    if (!bar) return;
    bar.querySelectorAll('[data-pro]').forEach(function (btn) {
      var act = btn.dataset.pro;
      if (act === 'paste') btn.disabled = !clipboard;
      else if (act === 'new-folder' || act === 'new-file' ||
               act === 'terminal' || act === 'refresh') btn.disabled = !currentPath();
      else btn.disabled = !has;
    });
  }

  async function newFolder() {
    var name = await ask({ title: 'Новая папка', label: 'Имя папки', value: '', okText: 'Создать', required: true });
    if (!name) return;
    try { await call('/api/files/mkdir', { path: currentPath(), name: name }); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  }
  async function newFile() {
    var name = await ask({ title: 'Новый файл', label: 'Имя файла', value: '', okText: 'Создать', required: true });
    if (!name) return;
    try { await call('/api/files/newfile', { path: currentPath(), name: name }); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  }
  function copy(cut) {
    var paths = selection();
    if (!paths.length) return;
    clipboard = { paths: paths, cut: !!cut };
    notify((cut ? 'Вырезано: ' : 'Скопировано: ') + paths.length);
    update();
  }
  async function paste() {
    if (!clipboard) return;
    try {
      await call('/api/files/transfer', {
        paths: clipboard.paths, dest: currentPath(), move: clipboard.cut
      });
      if (clipboard.cut) clipboard = null;
      refresh();
      notify('Вставлено');
    } catch (e) { notify(e.message, 'error'); }
  }
  async function rename() {
    var paths = selection();
    if (paths.length !== 1) return notify('Выберите один файл', 'error');
    var next = await ask({
      title: 'Переименовать', label: 'Новое имя', value: baseName(paths[0]),
      okText: 'Переименовать', required: true
    });
    if (!next || next === baseName(paths[0])) return;
    try { await call('/api/files/rename', { path: paths[0], name: next }); refresh(); }
    catch (e) { notify(e.message, 'error'); }
  }
  async function remove() {
    var paths = selection();
    if (!paths.length) return;
    var ok = await confirm({
      title: 'Удалить выбранное?',
      text: 'Переместить в корзину: ' + paths.length + ' объект(ов)?',
      okText: 'В корзину', danger: true
    });
    if (!ok) return;
    try { await call('/api/files/delete', { paths: paths }); refresh(); notify('Перемещено в корзину'); }
    catch (e) { notify(e.message, 'error'); }
  }
  async function compress() {
    var paths = selection();
    if (!paths.length) return;
    var name = await ask({
      title: 'Создать архив', label: 'Имя архива (без расширения)',
      value: 'archive', okText: 'Создать', required: true
    });
    if (!name) return;
    try {
      await call('/api/files/compress', { paths: paths, dest: currentPath(), name: name });
      refresh(); notify('Архив создан');
    } catch (e) { notify(e.message, 'error'); }
  }
  async function properties() {
    var paths = selection();
    var path = paths[0] || currentPath();
    if (!path) return;
    try {
      var res = await fetch('/api/files/properties?path=' + encodeURIComponent(path));
      var data = await res.json();
      var lines = [
        data.path || path,
        'Тип: ' + (data.dir ? 'папка' : (data.kind || 'файл')),
        'Размер: ' + (data.size || 0) + ' байт'
      ];
      if (data.mtime) lines.push('Изменён: ' + new Date(data.mtime * 1000).toLocaleString('ru-RU'));
      if (data.count != null) lines.push('Объектов: ' + data.count);
      if (window.InfinityDialogs) InfinityDialogs.alert({ title: 'Свойства', text: lines.join('\n') });
      else window.alert(lines.join('\n'));
    } catch (e) { notify('Не удалось получить свойства', 'error'); }
  }
  async function terminal() {
    try { await call('/api/files/terminal', { path: currentPath() }); }
    catch (e) { notify(e.message, 'error'); }
  }

  function bind() {
    var bar = document.getElementById('fmProbar');
    if (!bar) return;
    bar.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-pro]');
      if (!btn || btn.disabled) return;
      var act = btn.dataset.pro;
      if (act === 'new-folder') newFolder();
      else if (act === 'new-file') newFile();
      else if (act === 'copy') copy(false);
      else if (act === 'cut') copy(true);
      else if (act === 'paste') paste();
      else if (act === 'rename') rename();
      else if (act === 'delete') remove();
      else if (act === 'compress') compress();
      else if (act === 'properties') properties();
      else if (act === 'terminal') terminal();
      else if (act === 'refresh') refresh();
      update();
    });
    setInterval(update, 700);
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind, { once: true });
  } else {
    bind();
  }
})();
