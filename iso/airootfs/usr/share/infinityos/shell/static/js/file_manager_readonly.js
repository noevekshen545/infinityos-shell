/* Infinity OS — файловый менеджер в режиме «просмотр и копирование».
 *
 * Страница использует эталонный file_manager.js без изменений. Этот слой
 * убирает из интерфейса операции, которые меняют диск (удаление, создание,
 * переименование, перемещение, распаковка, шифрование, публикация), оставляя
 * навигацию, поиск, предпросмотр и копирование.
 *
 * Это именно ограничение интерфейса: серверные эндпоинты этих операций тоже
 * отключены (403) в filemanager_compat.py, поэтому обойти меню бесполезно.
 */
(function () {
  'use strict';

  if (typeof FileManagerApp === 'undefined') return;
  var proto = FileManagerApp.prototype;

  var BLOCKED_LABELS = {
    'Вырезать': 1,
    'Переименовать': 1,
    'Удалить': 1,
    'Новая папка': 1,
    'Новый файл': 1,
    'Текстовый документ': 1,
    'Python файл': 1,
    'HTML файл': 1,
    'Переместить в...': 1,
    'Поделиться…': 1,
    'Извлечь сюда': 1,
    'Извлечь в...': 1,
    'Зашифровать': 1,
    'Расшифровать': 1,
    'Открыть с помощью...': 1,
    'Открыть в проводнике': 1,
    'Открыть как приложение': 1,
    'Установить как расширение': 1,
    'Пакетное переименование': 1
  };

  function filterEntries(entries) {
    var result = [];
    (entries || []).forEach(function (entry) {
      if (!entry) return;
      if (entry.sep) {
        if (result.length && !result[result.length - 1].sep) result.push(entry);
        return;
      }
      if (entry.label && BLOCKED_LABELS[entry.label]) return;
      result.push(entry);
    });
    while (result.length && result[result.length - 1].sep) result.pop();
    return result;
  }

  var originalItemEntries = proto.buildItemMenuEntries;
  proto.buildItemMenuEntries = function (pane, item, path) {
    return filterEntries(originalItemEntries.call(this, pane, item, path));
  };

  proto.buildEmptyMenuEntries = function (pane) {
    var path = this.state.panePaths[pane];
    if (!path) return [];
    var self = this;
    return [
      { icon: 'rotate-right', label: 'Обновить', action: function () { self.navigate(pane, path); }, shortcut: 'F5' },
      { sep: true },
      { icon: 'clipboard-list', label: 'Свойства папки', action: function () { self.showProperties(path); } }
    ];
  };

  proto.buildEmptyToolbarBtns = function () {
    var hasClipboard = this.state.clipboard.items && this.state.clipboard.items.length > 0;
    if (!hasClipboard) return [];
    var self = this;
    return [{
      icon: 'paste',
      title: 'Вставить копию',
      action: function () { self.pasteTo(self.state.activePane); }
    }];
  };

  // Контекстная панель быстрых кнопок строится прямо в showContextMenu,
  // поэтому чистим её после отрисовки.
  var BLOCKED_BUTTONS = {
    'Вырезать': 1, 'Переименовать': 1, 'Удалить': 1,
    'Новая папка': 1, 'Новый файл': 1
  };
  var originalContextMenu = proto.showContextMenu;
  proto.showContextMenu = function (e, pane) {
    originalContextMenu.call(this, e, pane);
    var buttons = document.querySelectorAll('.fm-context-menu .fm-ctx-toolbar-btn');
    for (var i = buttons.length - 1; i >= 0; i--) {
      if (BLOCKED_BUTTONS[(buttons[i].title || '').trim()]) {
        buttons[i].parentNode.removeChild(buttons[i]);
      }
    }
  };

  // Горячие клавиши, которые меняют файлы.
  var originalKeyboard = proto.handleKeyboard;
  proto.handleKeyboard = function (e) {
    var key = e.key || '';
    var ctrl = e.ctrlKey || e.metaKey;
    var blocked = key === 'F2' || key === 'Delete' || key === 'Del' ||
      (ctrl && ['x', 'n', 'z', 'y'].indexOf(key.toLowerCase()) !== -1);
    if (blocked) {
      e.preventDefault();
      return;
    }
    return originalKeyboard.call(this, e);
  };

  // Загрузка файлов в систему выключена (это запись на диск).
  proto.uploadFiles = function () {
    if (this.showNotification) {
      this.showNotification('Файловый менеджер открыт только для просмотра и копирования', 'warn');
    }
    return Promise.resolve();
  };

  // Текстовый «редактор» эталона заменяем просмотром без сохранения.
  proto.openEditor = async function (path) {
    var modal = document.getElementById('fullscreenModal');
    var body = document.getElementById('fullscreenBody');
    var title = document.getElementById('fullscreenTitle');
    var saveBtn = document.getElementById('fullscreenSaveBtn');
    if (!modal || !body) return;
    var p = decodeURIComponent(path);
    var name = p.split(/[/\\]/).pop();
    if (title) title.innerHTML = '<i class="fas fa-file-alt"></i> ' + this.esc(name);
    try {
      var data = await this.api('/read?path=' + encodeURIComponent(p));
      body.innerHTML = '<pre style="height:calc(90vh - 60px);margin:0;padding:18px;' +
        'overflow:auto;white-space:pre-wrap;word-break:break-word;' +
        'font-family:var(--font-mono);font-size:13px;line-height:1.5">' +
        this.esc(data.content || '') + '</pre>';
    } catch (err) {
      body.innerHTML = '<p style="color:var(--red);padding:18px">Ошибка: ' +
        this.esc(err.message) + '</p>';
    }
    if (saveBtn) saveBtn.style.display = 'none';
    modal.style.display = 'flex';
    var closeBtn = document.getElementById('closeFullscreenBtn');
    if (closeBtn) closeBtn.onclick = function () { modal.style.display = 'none'; };
  };
})();
