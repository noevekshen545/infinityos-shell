/* Infinity OS — интеграция файлового менеджера с оболочкой.
 *
 * Файловый менеджер открывает файлы сам, внутри своего окна (WinBox-iframe).
 * Из-за этого музыка с двойного клика запускалась в отдельном встроенном
 * окне, а не в мини-плеере, хотя с рабочего стола / из системы файл идёт
 * через `infinity-shell --open-file` → мини-плеер.
 *
 * Этот адаптер выравнивает поведение: аудио всегда играет в мини-плеере
 * оболочки. Всё остальное (ассоциации пользователя, видео, книги, архивы,
 * изображения) остаётся штатной логике file_manager.js.
 *
 * Подключается после file_manager_readonly.js, поэтому отдельный файл, а не
 * правка большого file_manager.js: меньше риск задеть чужие ветки.
 */
(function () {
  'use strict';

  if (typeof FileManagerApp === 'undefined') return;
  var proto = FileManagerApp.prototype;
  if (proto.__infinityShellOpen) return;
  proto.__infinityShellOpen = true;

  var AUDIO_EXT = {
    mp3: 1, flac: 1, ogg: 1, oga: 1, opus: 1, wav: 1, m4a: 1,
    aac: 1, wma: 1, ape: 1, alac: 1, aiff: 1, aif: 1, mka: 1,
  };

  function postJson(route, payload) {
    return fetch(route, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }).then(function (res) {
      return res.json().catch(function () { return {}; });
    });
  }

  function isAudio(item) {
    if (!item) return false;
    if (item.media_type === 'audio') return true;
    var ext = String(item.extension || '').toLowerCase().replace(/^\./, '');
    return !!AUDIO_EXT[ext];
  }

  var origOpenFile = proto.openFile;
  if (typeof origOpenFile !== 'function') return;

  proto.openFile = function (pane, item) {
    if (!item || item.type !== 'file' || !isAudio(item)) {
      return origOpenFile.apply(this, arguments);
    }
    var self = this;
    var ext = '.' + String(item.extension || '').toLowerCase().replace(/^\./, '');

    // Сохранённая пользователем ассоциация главнее: если для этого типа он
    // явно выбрал другое приложение, не навязываем мини-плеер.
    return Promise.resolve(self.loadAssociations ? self.loadAssociations() : null)
      .then(function () {
        if (self.assocFor && self.assocFor(ext)) {
          return origOpenFile.call(self, pane, item);
        }
        return postJson('/api/media/play', { path: item.path })
          .then(function (res) {
            if (res && res.ok === false) {
              throw new Error(res.error || 'не удалось воспроизвести файл');
            }
            return postJson('/api/miniplayer', { action: 'open' });
          })
          .then(function (res) {
            if (res && res.ok === false) {
              throw new Error(res.error || 'мини-плеер недоступен');
            }
            if (self.showNotification) {
              self.showNotification('Играет в мини-плеере', 'success');
            }
          });
      })
      .catch(function (err) {
        if (self.showNotification) {
          self.showNotification(
            'Не удалось открыть в мини-плеере: ' +
              String((err && err.message) || err || 'ошибка'), 'error');
        }
      });
  };
})();
