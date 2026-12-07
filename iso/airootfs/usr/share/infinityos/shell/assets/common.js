/* Infinity OS shell — общие помощники */

const THEMES = [
  { id: 'dark', label: 'Тёмная', sw: '#6366f1' },
  { id: 'light', label: 'Светлая', sw: '#4f46e5' },
  { id: 'midnight', label: 'Полночь', sw: '#8a7ae0' },
  { id: 'ocean', label: 'Океан', sw: '#4aa3df' },
  { id: 'forest', label: 'Лес', sw: '#4aa878' },
  { id: 'rose', label: 'Роза', sw: '#e06a8a' },
  { id: 'warm', label: 'Тёплая', sw: '#d4a574' },
  { id: 'sepia', label: 'Сепия', sw: '#8b6914' },
  { id: 'paper', label: 'Бумага', sw: '#a0522d' }
];

const INTERNAL_IDS = {
  'infinity-notes': 'notes',
  'infinity-media': 'media',
  'infinity-agent': 'agent',
  'infinity-books': 'books',
  'infinity-zim': 'zim',
  'infinity-docker': 'docker',
  'infinity-settings': 'settings',
  'infinity-snapshots': 'snapshots',
  'infinity-security': 'security',
  'infinity-vault': 'vault',
  'infinity-store': 'store',
  'infinity-files': 'files',
  'infinity-screenshots': 'screenshots',
  'infinity-extensions': 'extensions'
};

let CONFIG = null;
let APPS = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function api(path, opts) {
  const res = await fetch(path, Object.assign({ cache: 'no-store' }, opts));
  if (!res.ok) throw new Error((await res.text()) || res.statusText);
  return res.json();
}

function postJson(path, body, method) {
  return api(path, {
    method: method || 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
}

function bridge(payload) {
  try {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.infinity) {
      window.webkit.messageHandlers.infinity.postMessage(payload);
      return true;
    }
  } catch (e) { /* браузерный предпросмотр */ }
  return false;
}

async function loadConfig(force) {
  if (!CONFIG || force) CONFIG = await api('/api/config');
  return CONFIG;
}

async function loadApps(force) {
  if (!APPS || force) APPS = (await api('/api/apps')).apps;
  return APPS;
}

function applyTheme(theme) {
  const id = THEMES.some(t => t.id === theme) ? theme : 'light';
  // Повторное применение той же темы не должно трогать classList: на
  // прозрачных layer-shell поверхностях (док) это вызывает перерисовку
  // и заметное мерцание при каждом обновлении часов.
  if (document.body.dataset.infinityTheme === id) return;
  document.body.dataset.infinityTheme = id;
  document.body.classList.remove(...THEMES.map(t => t.id));
  // Класс темы нужен всегда, включая dark: theme.css держит базовую палитру
  // в :root (теперь светлую), а тёмную базу объявляет в body.dark. Страницы
  // приложений (notes, media, books, design.css) тоже включают тёмные стили
  // только через body.dark. Раньше для id==='dark' класс не добавлялся —
  // заметки и граф оставались светлыми.
  document.body.classList.add(id);
  // «Полночь» — это та же тёмная база. Страницы (медиа, книги, заметки)
  // исторически объявляют палитру только в body.dark и при выборе midnight
  // падали в светлый :root — отсюда «сломанная полночь». Даём ей алиас dark,
  // не убирая сам класс midnight (его палитра в theme.css сильнее).
  if (id === 'midnight') document.body.classList.add('dark');
  try { localStorage.setItem('infinity_theme', id); } catch (e) { /* ignore */ }
  document.documentElement.style.colorScheme =
    (id === 'light' || id === 'sepia' || id === 'paper' || id === 'rose') ? 'light' : 'dark';
}

/* Текущая тема по явному идентификатору, а не по classList. «Полночь»
   вешает ещё и класс dark (алиас для страниц приложений), поэтому поиск
   по классам возвращал «Тёмную» и подсвечивал не тот пункт меню. */
function currentThemeId() {
  const stored = document.body.dataset.infinityTheme;
  if (stored && THEMES.some(t => t.id === stored)) return stored;
  const found = THEMES.find(t => document.body.classList.contains(t.id));
  return found ? found.id : 'light';
}

function mixHex(hex, target, amount) {
  const parse = h => {
    const v = String(h || '').replace('#', '');
    if (v.length !== 6) return null;
    return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16));
  };
  const from = parse(hex), to = parse(target);
  if (!from || !to) return hex;
  const out = from.map((c, i) => Math.round(c + (to[i] - c) * amount));
  return '#' + out.map(c => c.toString(16).padStart(2, '0')).join('');
}

function applyAppearance(cfg) {
  const look = (cfg && cfg.appearance) || {};
  // Помним, какие инлайн-переменные выставили мы сами. Если пользователь
  // сбрасывает кастомизацию (убирает акцент/радиус/стекло), старые значения
  // нужно снять — иначе они висят вечно и перекрывают палитру темы.
  const applied = applyAppearance._applied ||
    (applyAppearance._applied = Object.create(null));
  const rootS = document.documentElement.style;
  const bodyS = document.body.style;
  const dropBoth = names => names.forEach(name => {
    rootS.removeProperty(name);
    bodyS.removeProperty(name);
  });

  const accent = /^#[0-9a-f]{6}$/i.test(look.accent || '') ? look.accent : null;
  if (accent) {
    const rgb = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
    /* Тема задаёт --accent на body.<theme>, а инлайн-переменные на <html>
       наследуются элементами, но проигрывают собственному объявлению body.
       Поэтому пишем акцент в оба места: html — для фона/скроллбаров,
       body — чтобы перекрыть цвет темы во всех дочерних элементах. */
    [rootS, bodyS].forEach(root => {
      root.setProperty('--accent', accent);
      root.setProperty('--accent2', mixHex(accent, '#000000', 0.24));
      root.setProperty('--accent-glow', `rgba(${rgb.join(',')},0.26)`);
      root.setProperty('--accent-light', `rgba(${rgb.join(',')},0.15)`);
    });
    applied.accent = true;
  } else if (applied.accent) {
    dropBoth(['--accent', '--accent2', '--accent-glow', '--accent-light']);
    applied.accent = false;
  }

  if (look.radius != null) {
    const radius = Math.max(0, Math.min(24, parseInt(look.radius, 10) || 0));
    rootS.setProperty('--radius', radius + 'px');
    rootS.setProperty('--radius-sm', Math.max(2, radius - 6) + 'px');
    rootS.setProperty('--radius-lg', (radius + 6) + 'px');
    applied.radius = true;
  } else if (applied.radius) {
    ['--radius', '--radius-sm', '--radius-lg'].forEach(name =>
      rootS.removeProperty(name));
    applied.radius = false;
  }

  if (look.glass != null) {
    const amount = Math.max(20, Math.min(100, parseInt(look.glass, 10) || 72));
    const base = getComputedStyle(document.body).getPropertyValue('--bg2').trim() || '#151b23';
    const hex = base.replace('#', '');
    if (hex.length === 6) {
      const rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
      const glass = `rgba(${rgb.join(',')},${(amount / 100).toFixed(2)})`;
      // Темы объявляют --glass на body, поэтому documentElement-значения
      // недостаточно: для body и потомков побеждает body.<theme>.
      rootS.setProperty('--glass', glass);
      document.body.style.setProperty('--glass', glass);
      applied.glass = true;
    }
  } else if (applied.glass) {
    rootS.removeProperty('--glass');
    document.body.style.removeProperty('--glass');
    applied.glass = false;
  }

  // B9: масштаб применяет ui.py через WebKitWebView.set_zoom_level().
  // CSS `zoom` больше не используется: он ломал hit-testing и давал
  // нечёткий текст на дробных scale.
  if (applied.scale) {
    document.documentElement.style.zoom = '';
    applied.scale = false;
  }

  document.body.classList.toggle('icons-mono', look.icons === 'mono');
  document.body.classList.toggle('no-anim', look.animations === false);
  // Опция дока «эквалайзер по верхней границе» (см. panel.html).
  document.body.classList.toggle('eq-on', look.dock_equalizer === true);
}

/* UI-1: дизайн-вклад расширений.
   Расширение описывает в extension.json секцию ui: токены (CSS-переменные),
   классы body, кнопки/скрытие элементов дока и (с разрешением ui.raw-css)
   сырой CSS. Здесь всё это применяется единообразно на всех страницах
   оболочки. Токены проверены на бэкенде, поэтому подставляются как есть. */
let DESIGN = null;

function applyDesignTokens(design) {
  const tokens = (design && design.tokens) || {};
  const root = document.documentElement;
  const body = document.body;
  const previous = applyDesignTokens._tokens || [];
  previous.forEach(name => {
    if (!(name in tokens)) {
      root.style.removeProperty(name);
      if (body) body.style.removeProperty(name);
    }
  });
  // Пишем и в html, и в body: темы объявляют палитру на body.<theme>, и
  // инлайн-переменная только на html проиграла бы ей (та же причина, что
  // в applyAppearance для акцента).
  Object.keys(tokens).forEach(name => {
    root.style.setProperty(name, tokens[name]);
    if (body) body.style.setProperty(name, tokens[name]);
  });
  applyDesignTokens._tokens = Object.keys(tokens);

  const classes = (design && design.classes) || [];
  const prevClasses = applyDesignTokens._classes || [];
  prevClasses.forEach(name => {
    if (classes.indexOf(name) === -1) document.body.classList.remove(name);
  });
  classes.forEach(name => document.body.classList.add(name));
  applyDesignTokens._classes = classes;

  const css = (design && design.css) || [];
  let node = document.getElementById('infinity-design-css');
  if (css.length) {
    if (!node) {
      node = document.createElement('style');
      node.id = 'infinity-design-css';
      document.head.appendChild(node);
    }
    node.setAttribute('data-extensions', css.map(item => item.id).join(','));
    node.textContent = css.map(item => '/* ' + item.id + ' */\n' + item.css).join('\n');
  } else if (node) {
    node.remove();
  }
}

/* UI-2: правка DOM расширениями. Список ops приходит с бэкенда уже
   проверенным: HTML очищен от script/iframe/on*-атрибутов, селекторы
   ограничены. Применение идемпотентно: перед новым набором откатываем
   предыдущий, а MutationObserver переприменяет ops, если страница
   перерисовала контейнер (например, док обновился по событию Hyprland). */
let DOM_UNDO = [];
let DOM_OBSERVER = null;
const DOM_KINDS = ['replace', 'insert', 'remove', 'text', 'attrs', 'html'];

function domParse(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  return Array.from(tpl.content.childNodes);
}

function domFragment(html) {
  const nodes = domParse(html);
  nodes.forEach(root => {
    const scope = root.nodeType === 1 ? root : null;
    if (!scope) return;
    scope.querySelectorAll('script,iframe,object,embed,link,meta,style,form')
      .forEach(node => node.remove());
    [scope].concat(Array.from(scope.querySelectorAll('*'))).forEach(node => {
      Array.from(node.attributes).forEach(attr => {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc') {
          node.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') &&
                   /^\s*javascript:/i.test(attr.value)) {
          node.removeAttribute(attr.name);
        }
      });
    });
  });
  return nodes;
}

function domTargets(selector, all) {
  try {
    if (all) return Array.from(document.querySelectorAll(selector));
    const one = document.querySelector(selector);
    return one ? [one] : [];
  } catch (e) { return []; }
}

function domCleanup() {
  document.querySelectorAll('[data-infinity-dom="created"]').forEach(node => node.remove());
  document.querySelectorAll('[data-infinity-dom="touch"]').forEach(node => node.removeAttribute('data-infinity-dom'));
}

function domRestore() {
  const undo = DOM_UNDO;
  DOM_UNDO = [];
  for (let i = undo.length - 1; i >= 0; i--) {
    try { undo[i](); } catch (e) { /* ignore */ }
  }
  domCleanup();
}

function domDrop() {
  DOM_UNDO = [];
  domCleanup();
}

function installDomObserver() {
  if (typeof MutationObserver === 'undefined') return;
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', installDomObserver, { once: true });
    return;
  }
  if (!DOM_OBSERVER) {
    DOM_OBSERVER = new MutationObserver(function () {
      if (applyDesignDom._applying) return;
      const opsCount = (DESIGN && Array.isArray(DESIGN.dom)) ? DESIGN.dom.length : 0;
      if (!opsCount) return;
      // Проверяем результат, а не только число маркеров: страница могла
      // перерисовать именно тот узел, который правили, оставив маркеры
      // на соседях.
      const checks = applyDesignDom._checks || [];
      let broken = false;
      for (let i = 0; i < checks.length; i++) {
        if (!checks[i]()) { broken = true; break; }
      }
      if (!broken) {
        // Операция не нашла цель при первом применении (док/меню рисуются
        // позже) — повторяем, когда подходящий элемент появился.
        const missing = applyDesignDom._missing || [];
        for (let i = 0; i < missing.length; i++) {
          if (domTargets(missing[i], false).length) { broken = true; break; }
        }
      }
      if (!broken) {
        const expected = applyDesignDom._expected || 0;
        broken = expected > 0 &&
          document.querySelectorAll('[data-infinity-dom]').length < expected;
      }
      if (!broken) return;
      if (applyDesignDom._timer) return;
      applyDesignDom._timer = setTimeout(function () {
        applyDesignDom._timer = 0;
        if (!DESIGN || !Array.isArray(DESIGN.dom) || !DESIGN.dom.length) return;
        // Страница перерисовала контейнер: старые якоря могли исчезнуть,
        // поэтому не откатываем, а снимаем свои вставки и применяем заново.
        domDrop();
        applyDesignDom._signature = null;
        applyDesignDom(DESIGN, true);
      }, 300);
    });
  }
  try {
    DOM_OBSERVER.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-infinity-dom']
    });
  } catch (e) { /* ignore */ }
}

function applyDesignDom(design, force) {
  const ops = (design && Array.isArray(design.dom)) ? design.dom : [];
  let signature = '';
  try { signature = JSON.stringify(ops); } catch (e) { signature = ''; }
  if (!force && applyDesignDom._signature === signature) return;
  if (applyDesignDom._signature !== undefined) domRestore();
  applyDesignDom._applying = true;
  const undo = [];
  const checks = [];
  const missing = [];
  ops.forEach(op => {
    if (!op || typeof op !== 'object') return;
    const selector = String(op.selector || '');
    if (!selector) return;
    const kind = String(op.op || '');
    if (DOM_KINDS.indexOf(kind) === -1) return;
    const targets = domTargets(selector, op.all === true);
    if (!targets.length) missing.push(selector);
    targets.forEach(el => {
      if (kind === 'replace') {
        const parent = el.parentNode;
        if (!parent) return;
        const next = el.nextSibling;
        const original = el.outerHTML;
        const nodes = domFragment(op.html);
        nodes.forEach(node => {
          if (node.nodeType === 1) node.setAttribute('data-infinity-dom', 'created');
          parent.insertBefore(node, next);
        });
        parent.removeChild(el);
        undo.push(function () {
          nodes.forEach(node => { if (node.parentNode) node.parentNode.removeChild(node); });
          if (!parent.isConnected) return;
          domParse(original).forEach(node => parent.insertBefore(node, next));
        });
        checks.push(function () {
          const found = document.querySelector(selector);
          return !found || found.hasAttribute('data-infinity-dom');
        });
      } else if (kind === 'insert') {
        const position = String(op.position || 'beforeend');
        const nodes = domFragment(op.html);
        nodes.forEach(node => {
          if (node.nodeType === 1) node.setAttribute('data-infinity-dom', 'created');
        });
        if (position === 'beforebegin' || position === 'afterend') {
          const parent = el.parentNode;
          if (!parent) return;
          const anchor = position === 'beforebegin' ? el : el.nextSibling;
          nodes.forEach(node => parent.insertBefore(node, anchor));
        } else {
          nodes.forEach(node => el.insertBefore(
            node, position === 'afterbegin' ? el.firstChild : null));
        }
        undo.push(function () {
          nodes.forEach(node => { if (node.parentNode) node.parentNode.removeChild(node); });
        });
        if (nodes.length) {
          checks.push(function () {
            return nodes.every(node => document.contains(node));
          });
        }
      } else if (kind === 'remove') {
        const parent = el.parentNode;
        if (!parent) return;
        const next = el.nextSibling;
        parent.removeChild(el);
        if (parent.nodeType === 1) parent.setAttribute('data-infinity-dom', 'touch');
        undo.push(function () {
          if (!parent.isConnected) return;
          if (next && next.parentNode === parent) parent.insertBefore(el, next);
          else parent.appendChild(el);
        });
        checks.push(function () {
          return op.all === true
            ? document.querySelectorAll(selector).length === 0
            : document.querySelector(selector) === null;
        });
      } else if (kind === 'html') {
        // Меняем содержимое, сохраняя сам элемент (и его обработчики).
        // Старые узлы не клонируем, а откладываем — при откате вернём их же.
        const previous = Array.from(el.childNodes);
        previous.forEach(node => el.removeChild(node));
        const nodes = domFragment(op.html);
        nodes.forEach(node => {
          if (node.nodeType === 1) node.setAttribute('data-infinity-dom', 'created');
          el.appendChild(node);
        });
        el.setAttribute('data-infinity-dom', 'touch');
        undo.push(function () {
          if (!el.isConnected) return;
          nodes.forEach(node => { if (node.parentNode === el) el.removeChild(node); });
          previous.forEach(node => el.appendChild(node));
        });
        if (nodes.length) {
          checks.push(function () {
            if (!document.contains(el)) return false;
            return nodes.every(node => node.parentNode === el);
          });
        }
      } else if (kind === 'text') {
        const previous = el.textContent;
        const value = String(op.text == null ? '' : op.text);
        el.textContent = value;
        el.setAttribute('data-infinity-dom', 'touch');
        undo.push(function () {
          if (el.isConnected) el.textContent = previous;
        });
        checks.push(function () {
          return document.contains(el) && el.textContent === value;
        });
      } else if (kind === 'attrs') {
        const attrs = op.attrs || {};
        const previous = {};
        const expected = {};
        Object.keys(attrs).forEach(name => {
          previous[name] = el.hasAttribute(name) ? el.getAttribute(name) : null;
          expected[name] = String(attrs[name]);
          el.setAttribute(name, expected[name]);
        });
        el.setAttribute('data-infinity-dom', 'touch');
        undo.push(function () {
          Object.keys(previous).forEach(name => {
            if (previous[name] === null) el.removeAttribute(name);
            else el.setAttribute(name, previous[name]);
          });
        });
        checks.push(function () {
          if (!document.contains(el)) return false;
          return Object.keys(expected).every(name =>
            el.getAttribute(name) === expected[name]);
        });
      }
    });
  });
  DOM_UNDO = undo;
  applyDesignDom._signature = signature;
  applyDesignDom._applying = false;
  applyDesignDom._checks = checks;
  applyDesignDom._missing = missing;
  applyDesignDom._expected = document.querySelectorAll('[data-infinity-dom]').length;
  installDomObserver();
}

window.infinityApplyDesign = function (design) {
  DESIGN = design && typeof design === 'object' ? design : {};
  applyDesignTokens(DESIGN);
  applyDesignDom(DESIGN);
  try {
    document.dispatchEvent(new CustomEvent('infinity-design', { detail: DESIGN }));
  } catch (e) { /* ignore */ }
};

async function loadDesign() {
  try { DESIGN = await api('/api/extensions/ui'); }
  catch (e) { DESIGN = { tokens: {}, classes: [], dock: { hide: [], items: [] }, css: [], dom: [] }; }
  applyDesignTokens(DESIGN);
  applyDesignDom(DESIGN);
  try {
    document.dispatchEvent(new CustomEvent('infinity-design', { detail: DESIGN }));
  } catch (e) { /* ignore */ }
  return DESIGN;
}

/* Публичный API оболочки для расширений и страниц настроек. */
window.InfinityShell = {
  apiVersion: 1,
  design: function () { return DESIGN; },
  reloadDesign: loadDesign,
  applyDesign: window.infinityApplyDesign,
  /* UI-2: доступ к DOM-вкладу расширений из JS. apply() действует до
     следующей смены дизайна/перезагрузки и не сохраняется в конфиг. */
  dom: {
    ops: function () { return (DESIGN && DESIGN.dom) || []; },
    apply: function (ops) {
      const next = Object.assign({}, DESIGN || {}, {
        dom: Array.isArray(ops) ? ops : []
      });
      applyDesignDom(next, true);
      return next.dom;
    },
    clear: function () {
      domRestore();
      applyDesignDom._signature = null;
    }
  },
  setTheme: function (id) { return setTheme(id); },
  cycleTheme: function () { return cycleTheme(); },
  openApp: function (app) {
    if (!app) return false;
    if (bridge({ t: 'open', app: app })) return true;
    postJson('/api/launch', { id: app }).catch(function () {});
    return true;
  },
  /* Единый исполнитель безопасных действий расширений (док, верхняя
     панель, меню и элементы, вставленные через ui.dom). Backend уже
     проверил тип действия, поэтому здесь только три ветки. */
  runAction: function (action) {
    if (!action || typeof action !== 'object') return false;
    if (action.type === 'launch' && action.app) {
      postJson('/api/launch', { id: action.app }).catch(function () {});
      return true;
    }
    if (action.type === 'open' && action.app) {
      if (bridge({ t: 'open', app: action.app })) return true;
      postJson('/api/launch', { id: action.app }).catch(function () {});
      return true;
    }
    if (action.type === 'bridge' && action.payload) {
      bridge(action.payload);
      return true;
    }
    return false;
  },
  onDesign: function (callback) {
    if (typeof callback !== 'function') return;
    document.addEventListener('infinity-design', function (ev) {
      callback(ev.detail || {});
    });
    if (DESIGN) callback(DESIGN);
  }
};

/* Кнопки, вставленные расширением через ui.dom, не могут нести inline
   onclick (их вырезает санитайзер). Вместо этого они помечаются
   data-ext-action='{"type":"open","app":"settings"}'; клик обрабатывается
   здесь делегированием. */
document.addEventListener('click', function (ev) {
  var target = ev.target;
  if (!target || !target.closest) return;
  var node = target.closest('[data-ext-action]');
  if (!node) return;
  var raw = node.getAttribute('data-ext-action');
  if (!raw) return;
  var action = null;
  try { action = JSON.parse(raw); } catch (e) { return; }
  if (!window.InfinityShell.runAction(action)) return;
  ev.preventDefault();
  ev.stopPropagation();
}, true);


async function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('infinity_theme'); } catch (e) { /* ignore */ }
  const cfg = await loadConfig();
  // W2: источник истины — конфиг оболочки. localStorage остаётся лишь
  // подсказкой для первого кадра: раньше сохранённое значение перекрывало
  // выбранную тему, и после смены «Полночи» страницы оставались светлыми.
  applyTheme((cfg && cfg.theme) || saved);
  applyAppearance(cfg);
  /* UI-1: после темы и оформления накладываем дизайн-вклады расширений —
     они могут переопределять токены (цвет дока, радиусы) и добавлять
     кнопки. Ошибка сети не должна ломать загрузку страницы. */
  await loadDesign();
  return cfg;
}

function applyThemeAndLook(cfg, theme) {
  applyTheme(theme || (cfg && cfg.theme) || 'light');
  applyAppearance(cfg || {});
  // UI-1: токены расширений применяются поверх оформления, иначе смена
  // темы/акцента возвращала бы цвета дока к базовым.
  if (typeof DESIGN !== 'undefined' && DESIGN) applyDesignTokens(DESIGN);
}

/* T1: единая точка применения темы по команде оболочки (ui.py).
   Раньше каждая страница узнавала о смене темы только на своём опросе
   /api/config (док — раз в 15 с), поэтому меню и верхняя полоса уже были
   тёмными, а док ещё несколько секунд оставался светлым. */
window.infinityApplyTheme = function (theme, cfg) {
  if (cfg && typeof cfg === 'object') {
    CONFIG = cfg;
    applyThemeAndLook(cfg, theme);
  } else {
    applyTheme(theme);
  }
};

async function setTheme(id) {
  applyTheme(id);
  try { await postJson('/api/config', { theme: id }); } catch (e) { /* ignore */ }
}

function cycleTheme() {
  const current = THEMES.find(t => t.id === currentThemeId()) || THEMES[0];
  const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
  setTheme(next.id);
  return next;
}

function appIcon(app, cls) {
  const url = app.icon_url || ('/api/icon?name=' + encodeURIComponent(app.icon || app.id));
  // Без loading="lazy": меню создаётся скрытым и показывается позже, из-за
  // чего WebKit так и не запрашивает отложенные иконки — плитки остаются
  // пустыми. Иконки локальные и их немного, грузим сразу.
  return `<img class="${cls || ''}" src="${esc(url)}" alt="">`;
}

function openInternal(app) {
  postJson('/api/open', { app }).then(res => {
    if (res && res.fallback) postJson('/api/launch', { id: 'infinity-' + app }).catch(() => {});
  }).catch(() => {
    postJson('/api/launch', { id: 'infinity-' + app }).catch(() => {});
  });
}

function launchApp(app) {
  const internal = INTERNAL_IDS[app.id];
  if (internal) { openInternal(internal); return; }
  if (app.extension || String(app.id || '').startsWith('ext:')) {
    openInternal(app.id);
    return;
  }
  postJson('/api/launch', { id: app.id }).catch(() => {});
}

function toggleMenu() {
  postJson('/api/menu/toggle', {}).then(res => {
    if (!res || !res.ok) bridge({ t: 'menu-toggle' });
  }).catch(() => bridge({ t: 'menu-toggle' }));
}

function powerAction(action) {
  postJson('/api/power', { action }).then(res => {
    if (!res || !res.ok) bridge({ t: action });
  }).catch(() => bridge({ t: action }));
}

function applyWindowModeChrome(app, cfg) {
  /* Кнопки управления окном рисует нативный Gtk.HeaderBar (только в
     плавающем режиме). В тайлинге окно закрывается сочетанием клавиш, а не
     крестиком, поэтому на всякий случай убираем встроенные кнопки закрытия
     из шапок приложений. Не трогаем произвольные [data-act="close"]: так
     могут называться кнопки закрытия модальных окон внутри приложения. */
  const mode = ((cfg && cfg.window) || {}).mode || 'tiling';
  if (mode !== 'tiling') return;
  document.querySelectorAll(
    '.appbar #closeBtn,.appbar .icon-btn[title="Закрыть"],' +
    '.appbar .btn[title="Закрыть"],.appbar [data-act="close"]'
  ).forEach(el => { el.style.display = 'none'; });
}

/* Клавиатурный фокус для layer-shell WebView.
 *
 * Страницы оболочки живут в layer-shell поверхностях с keyboard-mode
 * ON_DEMAND. На Wayland клик по <input> не всегда поднимает клавиатурную
 * интерактивность: поле получает DOM-фокус, но символы не приходят. Поэтому
 * при любом клике/фокусе на редактируемом элементе просим оболочку явно
 * отдать фокус WebView (тот же приём, что chat-focus). Работает и в обычных
 * окнах приложений — там вызов безвреден. */
(function installInputFocusBridge() {
  let last = 0;
  function isEditable(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
      !!el.isContentEditable;
  }
  function requestFocus(el) {
    if (!isEditable(el)) return;
    const now = Date.now();
    // Не спамим мостом при перетаскивании/повторных кликах.
    if (now - last < 400) return;
    last = now;
    bridge({ t: 'input-focus' });
  }
  document.addEventListener('pointerdown', e => requestFocus(e.target), true);
  document.addEventListener('focusin', e => requestFocus(e.target), true);
})();

window.addEventListener('DOMContentLoaded', () => {
  const app = document.body.dataset.app;
  if (!app) return;
  loadConfig().then(cfg => {
    applyWindowModeChrome(app, cfg);
  }).catch(() => {});
});

function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

function clockParts(cfg, now) {
  const d = now || new Date();
  const h24 = !cfg || cfg.panel.clock_24h !== false;
  const showSec = !!(cfg && cfg.panel.show_seconds);
  let h = d.getHours();
  let suffix = '';
  if (!h24) { suffix = h >= 12 ? ' PM' : ' AM'; h = h % 12 || 12; }
  const time = `${h24 ? String(h).padStart(2, '0') : h}:${String(d.getMinutes()).padStart(2, '0')}` +
    (showSec ? ':' + String(d.getSeconds()).padStart(2, '0') : '') + suffix;
  const date = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' });
  return { time, date };
}

function debounce(fn, ms) {
  let timer = 0;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
}

function toast(message) {
  let el = $('#infToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'infToast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ── Пользовательская кастомизация ───────────────────────────────────────
// Файлы живут в ~/.config/infinityos/custom и отдаются сервером по
// /custom/<name>. Оболочка присылает infinityCustomReload() после
// сохранения файла (ui.py следит за каталогом) и при первом показе.
// CSS перезаписывается в <style>, HTML — в контейнеры [data-infinity-custom],
// JS выполняется через indirect eval (как обычный <script>).
async function infinityCustomReload() {
  if (!document.body) return false;
  const getText = async (name) => {
    try {
      const res = await fetch('/custom/' + name, { cache: 'no-store' });
      return res.ok ? await res.text() : '';
    } catch (e) { return ''; }
  };
  const css = await getText('custom.css');
  let style = document.getElementById('infinityCustomCss');
  if (!style) {
    style = document.createElement('style');
    style.id = 'infinityCustomCss';
    document.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
  const mounts = document.querySelectorAll('[data-infinity-custom]');
  for (const mount of mounts) {
    const name = mount.getAttribute('data-infinity-custom');
    if (!name) continue;
    const html = await getText(name);
    if (mount.dataset.infinityCustomHtml !== html) {
      mount.innerHTML = html;
      mount.dataset.infinityCustomHtml = html;
      // <script> внутри innerHTML браузер не выполняет: пересоздаём узлы,
      // чтобы JS из dock.html/menu.html/home.html работал как обычный тег.
      // При каждом сохранении файла скрипт выполняется заново — как и
      // custom.js; обработчики стоит навешивать один раз (флаг на window).
      mount.querySelectorAll('script').forEach(old => {
        const fresh = document.createElement('script');
        for (const attr of Array.from(old.attributes)) {
          fresh.setAttribute(attr.name, attr.value);
        }
        fresh.textContent = old.textContent;
        old.replaceWith(fresh);
      });
    }
  }
  const js = await getText('custom.js');
  if (js.trim()) {
    try { (0, eval)(js); }
    catch (e) { console.warn('infinity custom.js:', e); }
  }
  return true;
}
window.infinityCustomReload = infinityCustomReload;
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { infinityCustomReload(); });
} else {
  infinityCustomReload();
}
