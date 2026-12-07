/* Мост между интерфейсом расширения и Infinity OS.
   Подключается в HTML расширения:
     <script src="/assets/extension-api.js" data-ext="my-extension"></script>
   После загрузки доступен объект window.infinity. */
(function () {
  const script = document.currentScript;
  let extId = (script && script.dataset && script.dataset.ext) || '';
  if (!extId) {
    const m = location.pathname.match(/^\/(?:extensions|ext)\/([^/]+)\//);
    if (m) extId = decodeURIComponent(m[1]);
  }
  if (!extId) extId = 'unknown';

  // P4-3: на отдельном origin (:8788) API оболочки недоступен напрямую.
  // Все операции идут через мост /bridge/<id>/<op>; токен лежит в
  // HttpOnly-cookie, выданной сервером расширений при отдаче HTML.
  const onExtOrigin = /^\/ext\//.test(location.pathname);

  async function request(path, opts) {
    const res = await fetch(path, Object.assign({ cache: 'no-store' }, opts || {}));
    const type = res.headers.get('Content-Type') || '';
    const body = type.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      const message = (body && body.error) || body || res.statusText;
      throw new Error(typeof message === 'string' ? message : JSON.stringify(message));
    }
    return body;
  }

  function post(path, body) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
  }

  const base = (onExtOrigin ? '/bridge/' : '/api/extensions/') + encodeURIComponent(extId);

  const storage = {
    async get(key) {
      const data = await request(base + '/storage');
      return key == null ? data : (data ? data[key] : undefined);
    },
    async list() { return request(base + '/storage'); },
    set(key, value) { return post(base + '/storage', { key, value }); },
    remove(key) { return request(base + '/storage/' + encodeURIComponent(key), { method: 'DELETE' }); },
    clear() { return post(base + '/storage', { clear: true }); }
  };

  const config = {
    get() { return request(base + '/config'); },
    set(values) { return post(base + '/config', values || {}); },
    patch(values) { return post(base + '/config', values || {}); }
  };

  window.infinity = {
    ext: { id: extId, name: extId, version: '' },
    request,
    storage,
    config,
    call(method, payload) { return post(base + '/call', { method, payload: payload || {} }); },
    notify(title, body, level) {
      if (onExtOrigin) {
        return post(base + '/notify', {
          title: title || 'Расширение', body: body || '', level: level || 'info'
        });
      }
      return post('/api/notifications', {
        action: 'add', title: title || 'Расширение', body: body || '',
        app: extId, level: level || 'info'
      });
    },
    openApp(appId) {
      if (onExtOrigin) return post(base + '/open', { app: appId });
      return post('/api/open', { app: appId });
    },
    openExtension(id) {
      return this.openApp('ext:' + id);
    },
    settings: {
      get() {
        if (onExtOrigin) return request(base + '/settings');
        return request('/api/config');
      },
      patch(patch) {
        if (onExtOrigin) return post(base + '/settings', patch || {});
        return post('/api/config', patch || {});
      }
    },
    theme() {
      let saved = 'light';
      try { saved = localStorage.getItem('infinity_theme') || saved; } catch (e) { /* ignore */ }
      const style = getComputedStyle(document.body);
      return {
        theme: saved,
        accent: (style.getPropertyValue('--accent') || '').trim(),
        background: (style.getPropertyValue('--bg') || '').trim(),
        text: (style.getPropertyValue('--text') || '').trim()
      };
    },
    /* Системные данные только на чтение (нужно разрешение "system").
       Возвращает CPU/RAM/диск/сеть/батарею/дисплей/питание — тот же
       снимок, что и системные виджеты. На обычном origin используется
       публичный /api/widgets/system, на отдельном — мост расширения. */
    system() {
      if (onExtOrigin) return request(base + '/system');
      return request('/api/widgets/system');
    },
    ai(prompt, context) {
      if (onExtOrigin) {
        return post(base + '/ask', { question: String(prompt || ''), context: context || '' });
      }
      return post('/api/ask', { question: String(prompt || ''), context: context || '' });
    },
    log(text) { return post(base + '/log', { text: String(text == null ? '' : text) }); }
  };

  try {
    request(base + '/manifest').then(meta => {
      if (meta && meta.extension) {
        window.infinity.ext = {
          id: meta.extension.id,
          name: meta.extension.name,
          version: meta.extension.version
        };
      }
    }).catch(() => { /* расширение могло быть запущено из редактора */ });
  } catch (e) { /* ignore */ }
})();
