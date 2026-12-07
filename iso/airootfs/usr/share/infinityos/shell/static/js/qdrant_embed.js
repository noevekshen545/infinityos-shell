// A2: карточка базы знаний в Настройках.
// Показывает состояние Qdrant и модели эмбеддингов, даёт скачать модель,
// выбрать CPU/GPU, очистить коллекции и проверить поиск.
//
// Файл самостоятельный: api() и postJson() приходят из /assets/common.js,
// поэтому его можно подключать к любой странице оболочки.
(function () {
  'use strict';

  function el(id) { return document.getElementById(id); }
  function setState(id, text, kind) {
    var node = el(id);
    if (!node) return;
    node.textContent = text || '';
    node.className = 'state' + (kind ? ' ' + kind : '');
  }
  function badge(node, ok, text) {
    if (!node) return;
    node.className = 'badge ' + (ok ? 'ok' : 'off');
    node.innerHTML = '<i class="fas fa-circle"></i> ' + text;
  }

  // ── состояние ─────────────────────────────────────────────────────────
  var kbCfg = {};
  var embedPoll = null;
  var jobPoll = null;
  var connDirty = false;

  function connectionPayload() {
    return {
      backend: el('kbBackend') ? el('kbBackend').value : 'qdrant',
      url: el('kbUrl') ? el('kbUrl').value.trim() : '',
      path_prefix: el('kbPathPrefix') ? el('kbPathPrefix').value.trim() : '',
      api_key: el('kbApiKey') ? el('kbApiKey').value : '',
      auth_header: el('kbAuthHeader') ? el('kbAuthHeader').value.trim() : 'api-key',
      auth_prefix: el('kbAuthPrefix') ? el('kbAuthPrefix').value : '',
      collection: el('kbCollection') ? el('kbCollection').value.trim() : 'infinityos'
    };
  }

  function fillConnection(cfg, info) {
    var backend = (info && info.backend) || cfg.backend || 'qdrant';
    if (el('kbBackend')) el('kbBackend').value = backend === 'custom' ? 'custom' : 'qdrant';
    if (el('kbUrl')) el('kbUrl').value = cfg.url || 'http://127.0.0.1:6333';
    if (el('kbPathPrefix')) el('kbPathPrefix').value = cfg.path_prefix || '';
    if (el('kbApiKey')) el('kbApiKey').value = cfg.api_key || '';
    if (el('kbApiKey')) el('kbApiKey').placeholder = 'необязательно';
    if (el('kbAuthHeader')) el('kbAuthHeader').value = cfg.auth_header || 'api-key';
    if (el('kbAuthPrefix')) el('kbAuthPrefix').value = cfg.auth_prefix || '';
    if (el('kbCollection')) el('kbCollection').value = cfg.collection || 'infinityos';
    if (el('kbTestState')) el('kbTestState').textContent = '';
  }

  function testConnection() {
    var btn = el('kbTest');
    if (btn) btn.disabled = true;
    setState('kbTestState', 'Проверяю…', 'muted');
    var payload = connectionPayload();
    postJson('/api/qdrant/test', payload).then(function (d) {
      if (d && d.ok) {
        var extra = d.version ? ' (версия ' + d.version + ')' : '';
        setState('kbTestState', 'Подключено: ' + d.url + extra, 'ok');
        if (el('kbHint')) {
          el('kbHint').textContent = 'Сервер ответил на ' + (d.path || '/') +
            '. Нажмите «Сохранить настройки», чтобы применять его постоянно.';
        }
      } else {
        setState('kbTestState', (d && d.error) || 'Нет соединения', 'error');
      }
    }).catch(function (e) {
      setState('kbTestState', 'Ошибка: ' + (e.message || e), 'error');
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  function loadStatus() {
    return api('/api/qdrant/status').then(function (d) {
      var qdrant = el('kbStatus');
      if (d.available) badge(qdrant, true, 'работает');
      else badge(qdrant, false, 'остановлен');
      kbCfg = d.config || {};
      var info = d.backend || {};
      if (!connDirty) fillConnection(kbCfg, info);
      if (el('kbAutoIndex')) el('kbAutoIndex').checked = kbCfg.auto_index !== false;
      if (el('kbAutoNotes')) el('kbAutoNotes').checked = kbCfg.auto_notes !== false;
      if (el('kbNotesScope')) el('kbNotesScope').value = kbCfg.notes_scope === 'folder' ? 'folder' : 'all';
      if (el('kbNotesFolder')) el('kbNotesFolder').value = kbCfg.notes_folder || '';
      if (el('kbRefreshMode')) el('kbRefreshMode').value = kbCfg.refresh_mode === 'daily' ? 'daily' : 'save';
      if (el('kbSrcNotes')) el('kbSrcNotes').checked = kbCfg.index_notes !== false;
      if (el('kbSrcBooks')) el('kbSrcBooks').checked = !!kbCfg.index_books;
      if (el('kbSrcZim')) el('kbSrcZim').checked = !!kbCfg.index_zim;
      if (el('kbSrcSettings')) el('kbSrcSettings').checked = kbCfg.index_settings !== false;
      if (el('kbIndexMode')) el('kbIndexMode').value = kbCfg.full_index ? 'full' : 'partial';
      var stats = d.stats || {};
      var count = kbCfg.scope === 'personal' ? stats.personal : stats.shared;
      if (count == null) count = stats.shared != null ? stats.shared : stats.personal;
      if (el('kbStats')) el('kbStats').textContent = count != null ? count + ' фрагм.' : '—';
      var job = d.source_job || {};
      var hint = el('kbHint');
      if (hint) {
        if (!d.available && info.backend === 'custom') {
          hint.textContent = 'Свой сервер не отвечает: ' + (info.url || '') +
            '. Проверьте адрес, ключ и что сервер реализует REST-контракт Qdrant.';
        } else if (!d.available) {
          hint.textContent = 'Qdrant не запущен. Выполните: sudo systemctl start qdrant';
        } else if (job.running) {
          var label = { notes: 'заметки', books: 'книги', zim: 'ZIM',
                        settings: 'настройки', all: 'выбранные источники' }[job.source] || job.source;
          hint.textContent = 'Индексация (' + label + '): ' + (job.processed || 0) +
            ' объектов, ' + (job.done || 0) + ' фрагментов…';
        } else if (job.error) {
          hint.textContent = 'Ошибка индексации: ' + job.error;
        } else {
          hint.textContent = info.backend === 'custom'
            ? 'Подключён свой сервер: ' + (info.url || '') + '. Контракт — как у Qdrant.'
            : 'Qdrant слушает только 127.0.0.1:6333 и не выходит в сеть.';
        }
      }
      if (job.running) startJobPoll();
      return d;
    }).catch(function (e) {
      badge(el('kbStatus'), false, 'нет ответа');
      setState('kbState', String(e.message || e), 'error');
    });
  }

  function loadEmbed() {
    return api('/api/qdrant/embed-info').then(function (d) {
      if (d.error && !d.present) {
        badge(el('embStatus'), false, 'нет модели');
        if (el('embMsg')) el('embMsg').textContent = d.error;
        return d;
      }
      if (d.loaded) badge(el('embStatus'), true, 'модель активна');
      else if (d.present) badge(el('embStatus'), true, 'модель в образе');
      else badge(el('embStatus'), false, 'модель не найдена');
      if (el('embModel')) el('embModel').textContent = d.model || '—';
      if (el('embCache')) el('embCache').value = d.cache_dir || '';
      if (el('embLocalOnly')) el('embLocalOnly').checked = !!d.local_only;
      if (el('embDevice')) el('embDevice').value = d.device === 'gpu' ? 'gpu' : 'cpu';
      badge(el('embCuda'), !!d.cuda_available,
            d.cuda_available ? 'CUDA: доступна' : 'CUDA: нет');
      var msg = el('embMsg');
      if (msg && d.last_error && !d.present) {
        msg.textContent = d.last_error;
        msg.style.color = '#ef4444';
      }
      updateLive(d);
      return d;
    }).catch(function (e) {
      badge(el('embStatus'), false, 'нет ответа');
      console.error(e);
    });
  }

  function updateLive(d) {
    var live = el('embLive');
    if (!live) return;
    var lines = [];
    if (d.busy) {
      lines.push('Работает: ' + (d.last_op || 'эмбеддинги'));
      if (d.current_text) lines.push('Текст: «' + d.current_text + '»');
      if (d.total) lines.push('Прогресс: ' + (d.processed || 0) + ' из ' + d.total);
    } else {
      lines.push('Простой');
      if (d.last_op) {
        lines.push('Последняя операция: ' + d.last_op +
                   ' (' + (d.last_duration || 0) + ' с)');
      }
    }
    live.textContent = lines.join('\n');
    live.style.color = d.busy ? 'var(--accent)' : 'var(--text)';
  }

  // ── действия ──────────────────────────────────────────────────────────
  function downloadModel() {
    var btn = el('btnDownloadModel');
    if (btn) { btn.disabled = true; btn.textContent = 'Скачивание…'; }
    if (el('embProg')) el('embProg').style.display = 'block';
    var bar = el('embProg') && el('embProg').firstElementChild;
    if (bar) bar.style.width = '0%';
    postJson('/api/qdrant/download-model', {}).then(function (d) {
      if (d.error) {
        setState('embLevel', 'Ошибка: ' + d.error, 'error');
        if (btn) { btn.disabled = false; btn.textContent = 'Скачать модель'; }
        return;
      }
      if (d.already) {
        setState('embLevel', 'Модель уже есть', 'ok');
        if (btn) { btn.disabled = false; btn.textContent = 'Скачать модель'; }
        if (el('embProg')) el('embProg').style.display = 'none';
        loadEmbed();
        return;
      }
      pollDownload();
    }).catch(function (e) {
      setState('embLevel', 'Ошибка: ' + (e.message || e), 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Скачать модель'; }
    });
  }

  function pollDownload() {
    if (embedPoll) clearInterval(embedPoll);
    embedPoll = setInterval(function () {
      api('/api/qdrant/download-model/status').then(function (s) {
        var bar = el('embProg') && el('embProg').firstElementChild;
        var pct = s.progress != null ? s.progress : (s.running ? 0 : 100);
        if (bar) bar.style.width = pct + '%';
        var size = s.total
          ? ' (' + Math.round((s.downloaded || 0) / 1048576) + ' / ' +
            Math.round(s.total / 1048576) + ' МБ)'
          : '';
        setState('embLevel', (s.stage || '') + size, '');
        if (!s.running) {
          clearInterval(embedPoll);
          embedPoll = null;
          var btn = el('btnDownloadModel');
          if (btn) { btn.disabled = false; btn.textContent = 'Скачать модель'; }
          if (el('embProg')) el('embProg').style.display = 'none';
          if (s.error) setState('embLevel', 'Ошибка: ' + s.error, 'error');
          else setState('embLevel', 'Готово', 'ok');
          loadEmbed();
        }
      }).catch(function () {
        clearInterval(embedPoll);
        embedPoll = null;
        var btn = el('btnDownloadModel');
        if (btn) { btn.disabled = false; btn.textContent = 'Скачать модель'; }
      });
    }, 1000);
  }

  function saveEmbed() {
    var device = el('embDevice') ? el('embDevice').value : 'cpu';
    var localOnly = el('embLocalOnly') ? el('embLocalOnly').checked : true;
    postJson('/api/qdrant/embed-config', {
      embed_device: device,
      embed_local_only: localOnly
    }).then(function (d) {
      if (d.error) setState('embLevel', 'Ошибка: ' + d.error, 'error');
      else { setState('embLevel', 'Сохранено', 'ok'); loadEmbed(); }
    }).catch(function (e) {
      setState('embLevel', 'Ошибка: ' + (e.message || e), 'error');
    });
  }

  async function clearAll() {
    var scope = kbCfg.scope === 'personal' ? 'personal' : 'shared';
    if (!(await InfinityDialogs.askConfirm('Удалить все фрагменты базы знаний? Это необратимо.'))) return;
    postJson('/api/qdrant/clear', { scope: scope }).then(function (d) {
      if (d.error) setState('kbState', 'Ошибка: ' + d.error, 'error');
      else { setState('kbState', 'Очищено', 'ok'); loadStatus(); }
    }).catch(function (e) {
      setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
    });
  }

  function saveAutoIndex() {
    var value = el('kbAutoIndex') ? el('kbAutoIndex').checked : true;
    postJson('/api/config', { knowledge: { auto_index: value } }).then(function () {
      setState('kbState', 'Автоиндексация ' + (value ? 'включена' : 'выключена'), 'ok');
    }).catch(function (e) {
      setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
    });
  }

  function saveSearchOptions() {
    var payload = {
      auto_index: el('kbAutoIndex') ? el('kbAutoIndex').checked : true,
      auto_notes: el('kbAutoNotes') ? el('kbAutoNotes').checked : true,
      notes_scope: el('kbNotesScope') ? el('kbNotesScope').value : 'all',
      notes_folder: el('kbNotesFolder') ? el('kbNotesFolder').value.trim() : '',
      refresh_mode: el('kbRefreshMode') ? el('kbRefreshMode').value : 'save'
    };
    Object.assign(payload, sourcePayload());
    Object.assign(payload, connectionPayload());
    setState('kbState', 'Сохраняю…', 'muted');
    postJson('/api/qdrant/config', payload).then(function (d) {
      if (d.error) { setState('kbState', 'Ошибка: ' + d.error, 'error'); return; }
      connDirty = false;
      setState('kbState', 'Настройки сохранены', 'ok');
      loadStatus();
    }).catch(function (e) {
      setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
    });
  }

  function sourcePayload() {
    return {
      index_notes: el('kbSrcNotes') ? el('kbSrcNotes').checked : true,
      index_books: el('kbSrcBooks') ? el('kbSrcBooks').checked : false,
      index_zim: el('kbSrcZim') ? el('kbSrcZim').checked : false,
      index_settings: el('kbSrcSettings') ? el('kbSrcSettings').checked : true,
      full_index: el('kbIndexMode') ? el('kbIndexMode').value === 'full' : false
    };
  }

  function startJobPoll() {
    if (jobPoll) return;
    jobPoll = setInterval(function () {
      api('/api/qdrant/status').then(function (d) {
        var job = d.source_job || {};
        if (job.running) {
          var hint = el('kbHint');
          if (hint) {
            hint.textContent = 'Индексация: ' + (job.processed || 0) +
              ' объектов, ' + (job.done || 0) + ' фрагментов…';
          }
          return;
        }
        clearInterval(jobPoll);
        jobPoll = null;
        if (job.error) setState('kbState', 'Ошибка: ' + job.error, 'error');
        else if (job.processed) {
          setState('kbState', 'Готово: ' + job.processed + ' объектов, ' +
                     (job.done || 0) + ' фрагментов', 'ok');
        }
        loadStatus();
      }).catch(function () { /* повторим на следующем тике */ });
    }, 2000);
  }

  function startIndex() {
    var btn = el('kbIndexSelected');
    if (btn) btn.disabled = true;
    if (!el('kbSrcNotes') || !(el('kbSrcNotes').checked || el('kbSrcBooks').checked ||
        el('kbSrcZim').checked || el('kbSrcSettings').checked)) {
      setState('kbState', 'Выберите хотя бы один источник', 'error');
      if (btn) btn.disabled = false;
      return;
    }
    var mode = el('kbIndexMode') && el('kbIndexMode').value === 'full' ? 'full' : 'partial';
    setState('kbState', 'Индексация запускается…', 'muted');
    postJson('/api/qdrant/config', sourcePayload()).then(function () {
      return postJson('/api/qdrant/index', { source: 'all', mode: mode });
    }).then(function (d) {
      if (d && d.error) {
        setState('kbState', 'Ошибка: ' + d.error, 'error');
        return;
      }
      setState('kbState', 'Индексация идёт в фоне', 'ok');
      startJobPoll();
    }).catch(function (e) {
      setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  function stopIndex() {
    postJson('/api/qdrant/index/stop', {}).then(function (d) {
      setState('kbState', d && d.stopped ? 'Останавливаю…' : 'Индексация не запущена',
               d && d.stopped ? 'muted' : '');
      setTimeout(function () {
        if (jobPoll) { clearInterval(jobPoll); jobPoll = null; }
        loadStatus();
      }, 700);
    }).catch(function (e) {
      setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
    });
  }

  function runSearch() {
    var query = el('kbQuery') ? el('kbQuery').value.trim() : '';
    var box = el('kbResults');
    if (!box) return;
    if (!query) { box.textContent = 'Введите запрос.'; return; }
    box.textContent = 'Ищу…';
    postJson('/api/qdrant/search', { query: query, limit: 5 }).then(function (d) {
      if (d.error) { box.textContent = 'Ошибка: ' + d.error; return; }
      var hits = d.hits || [];
      if (!hits.length) {
        box.textContent = 'Ничего не найдено. Добавьте материалы кнопкой «В базу знаний» в заметках, книгах или ZIM.';
        return;
      }
      box.innerHTML = '';
      hits.forEach(function (hit) {
        var row = document.createElement('div');
        row.style.cssText = 'padding:8px 0;border-bottom:1px solid var(--border)';
        var head = document.createElement('div');
        head.style.cssText = 'font-size:11.5px;color:var(--text3);margin-bottom:2px';
        head.textContent = (hit.source || 'материал') + ' · ' +
          Math.round((hit.score || 0) * 100) + '%';
        var title = document.createElement('div');
        title.style.cssText = 'font-weight:600;font-size:12.5px;margin-bottom:2px';
        title.textContent = hit.title || 'Без названия';
        var text = document.createElement('div');
        text.style.cssText = 'font-size:12px;color:var(--text2);white-space:pre-wrap';
        text.textContent = (hit.text || '').slice(0, 320);
        row.appendChild(head); row.appendChild(title); row.appendChild(text);
        box.appendChild(row);
      });
      box.style.color = '';
    }).catch(function (e) {
      box.textContent = 'Ошибка: ' + (e.message || e);
    });
  }

  function bind() {
    var refresh = el('kbRefresh');
    if (refresh) refresh.addEventListener('click', function () {
      connDirty = false;
      loadStatus();
      loadEmbed();
    });
    var testBtn = el('kbTest');
    if (testBtn) testBtn.addEventListener('click', testConnection);
    var openChat = el('kbOpenChat');
    if (openChat) openChat.addEventListener('click', function () {
      postJson('/api/open', { app: 'kb' }).catch(function (e) {
        setState('kbState', 'Ошибка: ' + (e.message || e), 'error');
      });
    });
    ['kbBackend', 'kbUrl', 'kbPathPrefix', 'kbApiKey', 'kbAuthHeader',
     'kbAuthPrefix', 'kbCollection'].forEach(function (id) {
      var node = el(id);
      if (!node) return;
      var mark = function () { connDirty = true; };
      node.addEventListener('input', mark);
      node.addEventListener('change', mark);
    });
    var backendSel = el('kbBackend');
    if (backendSel) backendSel.addEventListener('change', function () {
      var custom = backendSel.value === 'custom';
      if (el('kbUrl') && !custom && !el('kbUrl').value.trim()) {
        el('kbUrl').value = 'http://127.0.0.1:6333';
      }
      if (el('kbHint')) {
        el('kbHint').textContent = custom
          ? 'Укажите адрес своего сервера и ключ. Он должен реализовывать REST-контракт Qdrant: /healthz, /collections/{имя}/points/*.'
          : 'Встроенный Qdrant слушает только 127.0.0.1:6333 и не выходит в сеть.';
      }
    });
    var dl = el('btnDownloadModel');
    if (dl) dl.addEventListener('click', downloadModel);
    var save = el('btnSaveEmbed');
    if (save) save.addEventListener('click', saveEmbed);
    var auto = el('kbAutoIndex');
    if (auto) auto.addEventListener('change', saveAutoIndex);
    var saveCfg = el('kbSaveCfg');
    if (saveCfg) saveCfg.addEventListener('click', saveSearchOptions);
    var clearBtn = el('kbClear');
    if (clearBtn) clearBtn.addEventListener('click', clearAll);
    var indexBtn = el('kbIndexSelected');
    if (indexBtn) indexBtn.addEventListener('click', startIndex);
    var stopBtn = el('kbIndexStop');
    if (stopBtn) stopBtn.addEventListener('click', stopIndex);
    var searchBtn = el('kbSearchBtn');
    if (searchBtn) searchBtn.addEventListener('click', runSearch);
    var queryInput = el('kbQuery');
    if (queryInput) queryInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); runSearch(); }
    });
  }

  function loadKb() {
    loadStatus();
    loadEmbed();
  }

  window.loadKb = loadKb;
  window.loadEmbedInfo = loadEmbed;
  window.loadKbStatus = loadStatus;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { bind(); loadKb(); });
  } else {
    bind();
    loadKb();
  }

  // Живой индикатор модели: обновляем только когда вкладка видима.
  setInterval(function () {
    var view = el('view-knowledge');
    if (view && !view.hidden) loadEmbed();
    var status = el('view-knowledge');
    if (status && !status.hidden) loadStatus();
  }, 3000);
})();
