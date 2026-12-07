/* =========================================================================
   embeddings-boot.js — ленивая загрузка обученных fastText-векторов.

   Модель не блокирует первый экран:
     1) на http(s) сначала тянется компактный бинарник через fetch;
     2) если fetch недоступен (file://) или бинарника нет — подключается
        embeddings-data.js (тот же набор векторов в base64);
     3) после загрузки семантическая память пересобирает векторы примеров.

   Настройка (необязательно):
     window.BOT_EMBEDDINGS_CONFIG = {
       binary: 'artifacts/ru/embeddings.bin',
       script: 'artifacts/ru/embeddings-data.js',
       delay: 1200,
       preferBinary: true
     };
   ========================================================================= */

(function (global) {
  'use strict';

  const config = Object.assign({
    binary: 'artifacts/ru/embeddings.bin',
    script: 'artifacts/ru/embeddings-data.js',
    delay: 1200,
    preferBinary: true,
    enabled: true
  }, global.BOT_EMBEDDINGS_CONFIG || {});

  let state = 'idle';
  let started = false;

  function api() {
    return global.BotEmbeddings || null;
  }

  function sem() {
    const engine = global.botEngine;
    return engine && engine.semantic ? engine.semantic : null;
  }

  function log(message, detail) {
    try {
      if (detail) console.info('[embeddings] ' + message, detail);
      else console.info('[embeddings] ' + message);
    } catch (error) {
      /* консоль может быть недоступна */
    }
  }

  function warn(message, detail) {
    try {
      if (detail) console.warn('[embeddings] ' + message, detail);
      else console.warn('[embeddings] ' + message);
    } catch (error) {
      /* без консоли */
    }
  }

  function attach() {
    const embeddings = api();
    if (!embeddings) return false;

    // Если модель уже сконфигурирована синхронным <script>, isReady() === true.
    if (typeof embeddings.isReady === 'function' && !embeddings.isReady()) {
      if (global.BOT_EMBEDDINGS && typeof embeddings.configure === 'function') {
        embeddings.configure(global.BOT_EMBEDDINGS);
      }
    }

    if (typeof embeddings.isReady !== 'function' || !embeddings.isReady()) {
      return false;
    }

    const semantic = sem();

    if (semantic && typeof semantic.refreshEmbeddings === 'function') {
      try {
        semantic.refreshEmbeddings();
      } catch (error) {
        warn('не удалось пересобрать векторы тем', error);
        return false;
      }
    }

    state = 'ready';
    log('готово', embeddings.stats ? embeddings.stats() : null);

    try {
      global.dispatchEvent(new CustomEvent('bot-embeddings-ready', {
        detail: embeddings.stats ? embeddings.stats() : null
      }));
    } catch (error) {
      /* CustomEvent может отсутствовать в старых окружениях */
    }

    return true;
  }

  function loadScript(src) {
    return new Promise(resolve => {
      if (!global.document) {
        resolve(false);
        return;
      }

      const existing = document.querySelector('script[data-bot-embeddings]');
      if (existing) {
        existing.addEventListener('load', () => resolve(true), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.dataset.botEmbeddings = '1';
      script.addEventListener('load', () => resolve(true), { once: true });
      script.addEventListener('error', () => {
        warn('не удалось загрузить ' + src);
        resolve(false);
      }, { once: true });
      document.head.appendChild(script);
    });
  }

  async function boot() {
    if (started) return state === 'ready';
    started = true;

    if (!config.enabled) {
      state = 'disabled';
      return false;
    }

    const embeddings = api();

    if (!embeddings) {
      state = 'unavailable';
      warn('js/embeddings.js не подключён');
      return false;
    }

    state = 'loading';

    // 1) Уже загружено синхронным скриптом.
    if (typeof embeddings.isReady === 'function' && embeddings.isReady()) {
      return attach();
    }

    // 2) Бинарник: тот же набор векторов, но без base64 и без парсинга 42 МБ JS.
    const canFetch = config.preferBinary &&
      typeof global.fetch === 'function' &&
      global.location && /^https?:$/.test(global.location.protocol || '') &&
      typeof embeddings.loadBinary === 'function';

    if (canFetch) {
      try {
        const ok = await embeddings.loadBinary(config.binary);
        if (ok) return attach();
        warn('бинарник не загрузился, пробую embeddings-data.js');
      } catch (error) {
        warn('ошибка загрузки бинарника', error);
      }
    }

    // 3) Base64-вариант (нужен для file:// и как резерв).
    if (typeof embeddings.configure === 'function') {
      if (global.BOT_EMBEDDINGS) {
        embeddings.configure(global.BOT_EMBEDDINGS);
        if (attach()) return true;
      }

      const loaded = await loadScript(config.script);
      if (loaded) {
        if (global.BOT_EMBEDDINGS && embeddings.configure(global.BOT_EMBEDDINGS)) {
          if (attach()) return true;
        }
      }
    }

    state = 'unavailable';
    warn('модель не найдена — работаю на PPMI-семантике');
    return false;
  }

  function schedule() {
    const delay = Math.max(0, Number(config.delay) || 0);
    setTimeout(() => boot().catch(error => {
      state = 'error';
      warn('сбой загрузки', error);
    }), delay);
  }

  const ready = new Promise(resolve => {
    const start = () => resolve(boot());

    if (!global.document) {
      // Node: даём тестам возможность загрузить модель вручную.
      resolve(false);
      return;
    }

    if (document.readyState === 'complete') {
      setTimeout(start, Math.max(0, Number(config.delay) || 0));
    } else {
      global.addEventListener('load', () => {
        setTimeout(start, Math.max(0, Number(config.delay) || 0));
      }, { once: true });
    }
  });

  global.BotEmbeddingsBoot = {
    config,
    ready,
    load: boot,
    status: () => state,
    isReady: () => state === 'ready',
    stats: () => (api() && api().stats ? api().stats() : { ready: false })
  };
})(typeof window !== 'undefined' ? window : globalThis);
