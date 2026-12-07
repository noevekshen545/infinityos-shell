/* Infinity OS i18n: RU/EN для всего интерфейса (словарь + авто-перевод DOM).
 *
 * Строки остаются в HTML на русском; при lang=en модуль заменяет точные
 * совпадения в текстовых узлах, placeholder/title/aria-label. Так один слой
 * работает и для статических страниц, и для динамически отрисованных карточек.
 */
(function () {
  'use strict';

  const DICT_EN = {
    // store
    'Все приложения': 'All apps',
    'Установленные': 'Installed',
    'Доступные': 'Available',
    'Обновления': 'Updates',
    'Обновить все': 'Update all',
    'Проверить обновления': 'Check for updates',
    'Поиск': 'Search',
    'Категории': 'Categories',
    'Магазин приложений': 'App Store',
    'Установить': 'Install',
    'Открыть': 'Open',
    'Удалить': 'Remove',
    'Обновить': 'Update',
    'Описание': 'Description',
    'Версия': 'Version',
    'Размер': 'Size',
    'Лицензия': 'License',
    'Сайт': 'Website',
    'Разработчик': 'Developer',
    'Подробнее': 'Details',
    'Назад': 'Back',
    'Приложения': 'Apps',
    'Установлено': 'Installed',
    'Доступно': 'Available',
    'Обновлений': 'Updates',
    'Каталог': 'Catalog',
    'Репозиторий': 'Repository',
    'Пакеты': 'Packages',
    'Установленные пакеты': 'Installed packages',
    'Доступные пакеты': 'Available packages',
    'Ничего не найдено': 'Nothing found',
    'Загрузка...': 'Loading...',
    'Ошибка': 'Error',
    'Установка': 'Installing',
    'Удаление': 'Removing',
    'Запустить': 'Launch',
    'Системные': 'System',
    'Игры': 'Games',
    'Интернет': 'Internet',
    'Медиа': 'Media',
    'Графика': 'Graphics',
    'Офис': 'Office',
    'Разработка': 'Development',
    'Аудио': 'Audio',
    'Документы': 'Documents',
    'Утилиты': 'Utilities',
    'Наука': 'Science',
    'Образование': 'Education',
    'Настройки': 'Settings',
    'Сеть': 'Network',
    'BIM и черчение': 'BIM & drafting',
    'Тема': 'Theme',
    'Язык': 'Language',
    'Тёмная': 'Dark',
    'Светлая': 'Light',
    'Полночь': 'Midnight',
    'Океан': 'Ocean',
    'Лес': 'Forest',
    'Роза': 'Rose',
    'Тёплая': 'Warm',
    'Сепия': 'Sepia',
    'Бумага': 'Paper',
    'Система': 'System',
    'Питание': 'Power',
    'Дисплей': 'Display',
    'Звук': 'Sound',
    'Принтеры': 'Printers',
    'О системе': 'About',
    'Внешний вид': 'Appearance',
    'Окна': 'Windows',
    'Расширения': 'Extensions',
    'Книги': 'Books',
    'Файлы': 'Files',
    'Заметки': 'Notes',
    'Агент': 'Agent',
    'Докер': 'Docker',
    'Магазин': 'Store',
    'Терминал': 'Terminal',
    'Корзина': 'Trash',
    'Домой': 'Home',
    'Рабочий стол': 'Desktop',
    'Центр управления': 'Control Center',
    'Снимки системы': 'Snapshots',
    'Библиотека': 'Library',
    'Книги и чтение': 'Books & reading',
    'Медиатека': 'Media library',
    'Рабочее пространство': 'Workspace',
    'Свежие обновления': 'Recent updates',
    'Популярное': 'Popular',
    'Рекомендуем': 'Recommended',
    'Все': 'All',
    'Поиск приложений...': 'Search apps...',
    'Поиск приложений и настроек...': 'Search apps and settings...',
    'Найти': 'Find',
    'Закрыть': 'Close',
    'Отмена': 'Cancel',
    'Сохранить': 'Save',
    'Применить': 'Apply',
    'Сбросить': 'Reset',
    'Да': 'Yes',
    'Нет': 'No',
    'Готово': 'Done',
    'Проверка': 'Checking',
    'Обновление': 'Updating',
    'Загрузка': 'Loading',
    'Не удалось': 'Failed',
    'Успешно': 'Success',
    // панель, поповеры, питание, уведомления
    'Уведомления': 'Notifications',
    'Нет уведомлений': 'No notifications',
    'Очистить': 'Clear',
    'Очистить все': 'Clear all',
    'Громкость': 'Volume',
    'Яркость': 'Brightness',
    'Wi-Fi сети': 'Wi-Fi networks',
    'Wi-Fi': 'Wi-Fi',
    'Подключено': 'Connected',
    'Отключено': 'Disconnected',
    'Включить': 'Enable',
    'Выключить': 'Disable',
    'Подключиться': 'Connect',
    'Отключиться': 'Disconnect',
    'Забыть': 'Forget',
    'Пароль': 'Password',
    'Поиск сетей': 'Scan networks',
    'Нет сетей': 'No networks',
    'Bluetooth-устройства': 'Bluetooth devices',
    'Сопряжение': 'Pair',
    'Забыть устройство': 'Forget device',
    'Устройство не найдено': 'No devices found',
    'Завершить сеанс': 'Log out',
    'Перезагрузить': 'Restart',
    'Выключить компьютер': 'Shut down',
    'Спящий режим': 'Sleep',
    'Блокировка': 'Lock',
    'Настройки звука': 'Sound settings',
    'Микрофон': 'Microphone',
    'Вывод': 'Output',
    'Ввод': 'Input',
    'Уровень': 'Level',
    'Ничего не играет': 'Nothing playing',
    'Воспроизвести': 'Play',
    'Пауза': 'Pause',
    'Следующий': 'Next',
    'Предыдущий': 'Previous',
    'Открыть настройки': 'Open settings',
    'Свернуть': 'Minimize',
    'Развернуть': 'Maximize',
    'Восстановить': 'Restore',
    'Закрепить': 'Pin',
    'Открепить': 'Unpin',
    'Переименовать': 'Rename',
    'Копировать': 'Copy',
    'Вставить': 'Paste',
    'Вырезать': 'Cut',
    'Свойства': 'Properties',
    'Открыть в терминале': 'Open in terminal',
    'Открыть с помощью': 'Open with',
    'Новая папка': 'New folder',
    'Новый файл': 'New file',
    '(ПКМ — пауза/продолжить)': '(RMB — pause/resume)',
    'Авто-оформление': 'Auto appearance',
    'Драйвер': 'Driver',
    'Зафиксировать хэши': 'Seal hashes',
    'Игра': 'Game',
    'Не беспокоить': 'Do not disturb',
    'Не показывать уведомления приложения': 'Mute app notifications',
    'Обои по рабочим столам применяются с плавным переходом при переключении.':
      'Per-workspace wallpapers cross-fade when switching.',
    'По индексу (быстро)': 'By index (fast)',
    'Проверяю хэши…': 'Checking hashes…',
    'Процессы': 'Processes',
    'Сбалансированный': 'Balanced',
    'Светлая/тёмная тема по времени': 'Light/dark theme by time',
    'Темп.': 'Temp.',
    'Хэши зафиксированы': 'Hashes sealed',
    'Целостность файлов': 'File integrity',
    'Жесты тачпада (3/4 пальца, pinch)': 'Touchpad gestures (3/4 fingers, pinch)',
    'Индекс файлов строится, попробуйте через несколько секунд':
      'File index is being built, try again in a few seconds',
    'Индекс строится…': 'Building index…',
    'Быстрый индекс файлов': 'Fast file index',
    'Начать': 'Get started',
    'Правый клик по рабочему столу открывает действия.':
      'Right-click the desktop for actions.',
    'Пропустить': 'Skip',
    'камера:': 'camera:',
    'Плавающий режим': 'Floating mode',
    'Скрыть/показать панель': 'Hide/show panel',
    'Эта шпаргалка': 'This cheat sheet',
    'выключена': 'muted',
    'изменён:': 'changed:',
    'не беспокоить': 'do not disturb',
    'процентов': 'percent',
    'удалён:': 'removed:'
  };

  const DICT = { ru: {}, en: DICT_EN };
  const LS_KEY = 'infinity_lang';
  const SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1, KBD: 1, SAMP: 1 };

  let lang = 'ru';
  let observer = null;
  let EN_KEYS = Object.keys(DICT_EN).sort(function (a, b) { return b.length - a.length; });
  let DICT_LOW = {};
  let DICT_NORM = {};

  function normKey(value) {
    return String(value || '').toLowerCase().replace(/ё/g, 'е')
      .replace(/…/g, '...').replace(/[.:;!?]+$/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  function rebuildLow() {
    DICT_LOW = {};
    DICT_NORM = {};
    Object.keys(DICT.en).forEach(function (k) {
      DICT_LOW[k.toLowerCase()] = DICT.en[k];
      var nk = normKey(k);
      if (nk && !DICT_NORM[nk]) DICT_NORM[nk] = DICT.en[k];
    });
  }
  let extraLoaded = false;
  rebuildLow();

  function norm(text) {
    return String(text || '').replace(/^\s+|\s+$/g, '');
  }

  function translateText(text) {
    if (lang !== 'en') return null;
    const key = norm(text);
    if (!key) return null;
    const lead = String(text).match(/^\s*/)[0];
    const trail = String(text).match(/\s*$/)[0];
    if (DICT.en[key]) return lead + DICT.en[key] + trail;
    if (DICT_LOW[key.toLowerCase()]) return lead + DICT_LOW[key.toLowerCase()] + trail;
    var nkey = normKey(key);
    if (nkey && DICT_NORM[nkey]) return lead + DICT_NORM[nkey] + trail;
    // «Установлено: 12», «Обновлений 3», «Установить 5» — переводим префикс.
    for (let i = 0; i < EN_KEYS.length; i++) {
      const k = EN_KEYS[i];
      if (key.length > k.length && key.indexOf(k) === 0) {
        const rest = key.slice(k.length);
        if (/^[\s:()0-9]/.test(rest)) return lead + DICT.en[k] + rest + trail;
      }
    }
    return null;
  }

  function translateAttrs(el) {
    ['placeholder', 'title', 'aria-label'].forEach(function (name) {
      const value = el.getAttribute && el.getAttribute(name);
      if (!value) return;
      const key = norm(value);
      if (lang === 'en' && DICT.en[key]) el.setAttribute(name, DICT.en[key]);
      else if (lang === 'ru' && el.dataset.i18nRu && name === el.dataset.i18nAttr) {
        el.setAttribute(name, el.dataset.i18nRu);
      }
    });
  }

  function applyNode(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      const parent = node.parentNode;
      if (!parent || SKIP[parent.nodeName]) return;
      const out = translateText(node.nodeValue);
      if (out !== null && out !== node.nodeValue) node.nodeValue = out;
      return;
    }
    if (node.nodeType !== 1) return;
    if (SKIP[node.nodeName]) return;
    translateAttrs(node);
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null);
    let text;
    while ((text = walker.nextNode())) {
      const parent = text.parentNode;
      if (parent && !SKIP[parent.nodeName]) {
        const out = translateText(text.nodeValue);
        if (out !== null && out !== text.nodeValue) text.nodeValue = out;
      }
    }
    if (node.querySelectorAll) {
      node.querySelectorAll('[placeholder],[title],[aria-label]').forEach(translateAttrs);
    }
  }

  function apply(root) {
    applyNode(root || document.body);
  }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'ru';
    try { localStorage.setItem(LS_KEY, lang); } catch (e) {}
    document.documentElement.lang = lang;
    try {
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: lang })
      }).catch(function () {});
    } catch (e) {}
    location.reload();
  }


  function loadExtra(cb) {
    if (extraLoaded || lang !== 'en') { if (cb) cb(); return; }
    extraLoaded = true;
    fetch('/static/lang/en.json').then(function (r) { return r.json(); }).then(function (data) {
      Object.keys(data || {}).forEach(function (key) {
        if (!DICT.en[key]) DICT.en[key] = data[key];
      });
      EN_KEYS = Object.keys(DICT.en).sort(function (a, b) { return b.length - a.length; });
      rebuildLow();
      apply(document.body);
      if (cb) cb();
    }).catch(function () { if (cb) cb(); });
  }

  function boot() {
    let stored = '';
    try { stored = localStorage.getItem(LS_KEY) || ''; } catch (e) {}
    const start = function () {
      lang = stored === 'en' ? 'en' : (stored === 'ru' ? 'ru' : lang);
      document.documentElement.lang = lang;
      apply(document.body);
      // Переключатель языка живёт только в Настройках → Язык и регион.
      loadExtra();
      if (!observer && document.body) {
        observer = new MutationObserver(function (items) {
          items.forEach(function (item) {
            item.addedNodes.forEach(function (node) { applyNode(node); });
          });
        });
        observer.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (stored) { start(); return; }
    fetch('/api/config').then(function (r) { return r.json(); }).then(function (cfg) {
      lang = (cfg && cfg.language) === 'en' ? 'en' : 'ru';
      start();
    }).catch(start);
  }

  window.InfinityI18n = { t: function (key) { return lang === 'en' ? (DICT.en[key] || key) : key; },
                          apply: apply, setLang: setLang, get lang() { return lang; } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
