/* Infinity Shell accessibility layer.
 *
 * Единый слой для всех поверхностей: семантические роли, подписи,
 * roving focus, Enter/Space, стрелки, Escape, trap фокуса в диалогах и
 * live-region для Orca. Подключается после прикладных скриптов и
 * дообогащает динамически созданные узлы через MutationObserver.
 */
(function () {
  'use strict';

  const path = (location.pathname || '').toLowerCase();
  const surface = path.includes('/panel') ? 'panel'
    : path.includes('/menu') ? 'menu'
    : path.includes('/popover') ? 'popover'
    : path.includes('/dockpop') ? 'dockpop'
    : path.includes('/power') ? 'power'
    : path.includes('/osd') ? 'osd'
    : path.includes('/palette') ? 'palette'
    : path.includes('/workspaces') ? 'workspaces'
    : path.includes('/settings') ? 'settings' : 'home';

  document.documentElement.setAttribute('data-a11y-surface', surface);
  document.body.setAttribute('data-a11y-surface', surface);

  let live = document.getElementById('infinityA11yLive');
  if (!live) {
    live = document.createElement('div');
    live.id = 'infinityA11yLive';
    live.className = 'a11y-sr-only';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    document.body.appendChild(live);
  }

  function announce(text) {
    if (!text) return;
    live.textContent = '';
    setTimeout(() => { live.textContent = String(text); }, 30);
  }
  window.infinityAnnounce = announce;

  function visible(el) {
    if (!el || el.disabled) return false;
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function textOf(el) {
    if (!el) return '';
    const by = el.getAttribute('aria-label') || el.getAttribute('title') ||
      el.getAttribute('data-tooltip') || el.getAttribute('placeholder');
    if (by) return by.trim();
    const img = el.querySelector('img[alt]');
    if (img && img.alt.trim()) return img.alt.trim();
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text;
    return '';
  }

  function ensureLabel(el) {
    if (!el || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return;
    const label = el.closest('label');
    if (label) {
      const clone = label.cloneNode(true);
      clone.querySelectorAll('input, select, textarea, button').forEach(n => n.remove());
      const value = (clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (value) { el.setAttribute('aria-label', value); return; }
    }
    const value = textOf(el);
    if (value) el.setAttribute('aria-label', value.slice(0, 180));
    else if (el.tagName === 'BUTTON') el.setAttribute('aria-label', 'Действие');
  }

  function nativeInteractive(el) {
    return /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(el.tagName || '');
  }

  const clickSelector = [
    'button', 'a[href]', 'input:not([type="hidden"])', 'select', 'textarea',
    '[role="button"]', '[onclick]', '.app', '.tile', '.mi', '.dev-item',
    '.notif', '.tray-item', '.tray-row', '.cal-day', '.workspace', '.folder-item',
    '.quick-item', '.cc-item', '.pop-tab'
  ].join(',');

  function enhance(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll(clickSelector).forEach(el => {
      if (el.closest('.a11y-sr-only')) return;
      if (el.tagName === 'BUTTON') {
        if (!el.getAttribute('type')) el.setAttribute('type', 'button');
      } else if (!nativeInteractive(el)) {
        if (!el.getAttribute('role')) el.setAttribute('role', 'button');
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      }
      ensureLabel(el);
      el.querySelectorAll('svg, .i, .icon, img').forEach(icon => {
        if (!icon.getAttribute('aria-label') && !icon.getAttribute('role')) {
          icon.setAttribute('aria-hidden', 'true');
          if (icon.tagName === 'IMG' && !icon.hasAttribute('alt')) icon.alt = '';
        }
      });
    });

    scope.querySelectorAll('input, select, textarea').forEach(el => {
      if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) ensureLabel(el);
    });

    scope.querySelectorAll('img').forEach(img => {
      if (!img.hasAttribute('alt')) img.alt = '';
    });

    // Переключатели-обёртки без нативного input.
    scope.querySelectorAll('.toggle').forEach(el => {
      if (!el.getAttribute('role')) el.setAttribute('role', 'switch');
      el.setAttribute('aria-checked', el.classList.contains('on') ? 'true' : 'false');
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      ensureLabel(el);
    });

    // Вкладки поповера и палитры.
    const tablist = scope.querySelector('#popTabs, [class*="tabs"]');
    if (tablist && !tablist.getAttribute('role')) tablist.setAttribute('role', 'tablist');
    scope.querySelectorAll('.pop-tab, [role="tab"]').forEach((tab, index) => {
      if (!tab.getAttribute('role')) tab.setAttribute('role', 'tab');
      const selected = tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true';
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.setAttribute('tabindex', selected ? '0' : '-1');
      ensureLabel(tab);
    });
  }

  function markLandmarks() {
    const body = document.body;
    if (surface === 'panel') {
      const dock = document.querySelector('#dock, .dock, #panel, .panel, #root');
      if (dock) {
        dock.setAttribute('role', 'toolbar');
        dock.setAttribute('aria-label', 'Панель задач Infinity OS');
      }
      body.setAttribute('role', 'application');
      body.setAttribute('aria-label', 'Панель задач');
    } else if (surface === 'menu') {
      const menu = document.querySelector('#menu, .menu, main');
      if (menu) {
        menu.setAttribute('role', 'dialog');
        menu.setAttribute('aria-modal', 'true');
        menu.setAttribute('aria-label', 'Меню приложений');
      }
      const grid = document.querySelector('#apps, .apps, .grid, .app-grid');
      if (grid) grid.setAttribute('role', 'menu');
    } else if (surface === 'home') {
      const main = document.querySelector('main, #home, .home, #root') || document.body;
      if (main) {
        main.setAttribute('role', 'main');
        main.setAttribute('aria-label', 'Рабочий стол Infinity OS');
      }
    } else if (surface === 'popover') {
      const card = document.querySelector('.card, #controlCard, #notifCard');
      if (card) {
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        const title = card.querySelector('.pop-title, .cc-title');
        const label = title ? textOf(title) : 'Поповер';
        card.setAttribute('aria-label', label);
      }
    } else if (surface === 'dockpop') {
      const menu = document.querySelector('.menu, #root, #menu');
      if (menu) {
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Контекстное меню дока');
      }
    } else if (surface === 'power') {
      const dialog = document.querySelector('.card, #card, #root');
      if (dialog) {
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Питание');
      }
    } else if (surface === 'osd') {
      const osd = document.querySelector('#osd, .osd, body');
      if (osd) {
        osd.setAttribute('role', 'status');
        osd.setAttribute('aria-live', 'polite');
        osd.setAttribute('aria-label', 'Экранное уведомление');
      }
    } else if (surface === 'palette') {
      const dialog = document.querySelector('.palette, .card, #root');
      if (dialog) {
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Палитра команд');
      }
      const input = document.querySelector('input');
      if (input) {
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-label', 'Поиск команд');
      }
      const list = document.querySelector('.results, #results, .list');
      if (list) list.setAttribute('role', 'listbox');
    } else if (surface === 'workspaces') {
      const list = document.querySelector('.workspaces, #workspaces, #root');
      if (list) {
        list.setAttribute('role', 'listbox');
        list.setAttribute('aria-label', 'Рабочие столы');
      }
    }
  }

  function focusables(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(
      'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex="0"], [role="menuitem"], [role="option"], [role="tab"], [role="button"]'
    )).filter(el => visible(el) && el.getAttribute('tabindex') !== '-1');
  }

  function rovingContainer(el) {
    return el && el.closest('[role="menu"], [role="toolbar"], [role="listbox"], [role="tablist"], [role="grid"], [role="tabpanel"]');
  }

  function moveFocus(container, step) {
    const items = focusables(container);
    if (!items.length) return false;
    const index = items.indexOf(document.activeElement);
    const next = index < 0 ? 0 : (index + step + items.length) % items.length;
    items[next].focus();
    return true;
  }

  function closeSurface() {
    const close = document.querySelector('[data-close], .close, .modal-close, .pop-close, #powerClose, #menuClose');
    if (close && visible(close)) { close.click(); return true; }
    if (window.bridge) {
      if (surface === 'popover') { window.bridge({ t: 'popover', open: false }); return true; }
      if (surface === 'dockpop') { window.bridge({ t: 'dock-pop-close' }); return true; }
    }
    // Меню, палитра и питание имеют собственные обработчики Escape.
    // Не перехватываем их, иначе клавиша перестаёт закрывать окно.
    return false;
  }

  document.addEventListener('keydown', function (event) {
    const target = event.target;
    const key = event.key;

    if (key === 'Escape') {
      if (closeSurface()) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }

    if ((key === 'Enter' || key === ' ') && target && !nativeInteractive(target) &&
        target.getAttribute('role') === 'button') {
      event.preventDefault();
      target.click();
      return;
    }

    if (key === 'Tab') {
      const dialog = target && target.closest('[aria-modal="true"]');
      if (dialog) {
        const items = focusables(dialog);
        if (items.length) {
          const first = items[0], last = items[items.length - 1];
          if (!event.shiftKey && target === last) { event.preventDefault(); first.focus(); }
          else if (event.shiftKey && target === first) { event.preventDefault(); last.focus(); }
        }
      }
      return;
    }

    const container = rovingContainer(target);
    if (!container) return;
    const role = container.getAttribute('role');
    const step = (key === 'ArrowRight' || key === 'ArrowDown') ? 1
      : (key === 'ArrowLeft' || key === 'ArrowUp') ? -1 : 0;
    if (step) {
      if (role === 'menu' || role === 'listbox') {
        if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
      }
      if (role === 'toolbar' || role === 'tablist') {
        if (key !== 'ArrowRight' && key !== 'ArrowLeft') return;
      }
      if (moveFocus(container, step)) event.preventDefault();
      return;
    }
    if (key === 'Home' || key === 'End') {
      const items = focusables(container);
      if (items.length) {
        event.preventDefault();
        items[key === 'Home' ? 0 : items.length - 1].focus();
      }
    }
  }, true);

  function applyPrefs() {
    fetch('/api/config', { cache: 'no-store' }).then(r => r.json()).then(cfg => {
      const a = (cfg && cfg.a11y) || {};
      document.body.classList.toggle('a11y-large-targets', a.large_targets === true);
      document.body.classList.toggle('a11y-high-contrast', a.high_contrast === true);
      document.body.classList.toggle('a11y-reduce-motion', a.reduce_motion === true);
    }).catch(() => {});
  }
  window.infinityA11yApply = applyPrefs;

  function ensureSkipLink() {
    if (document.querySelector('.a11y-skip')) return;
    const main = document.querySelector('main, #home, #root, #menu, #dock, #panel, body');
    if (main && !main.id) main.id = 'infinity-a11y-main';
    if (main && !main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    const link = document.createElement('a');
    link.className = 'a11y-skip';
    link.href = '#' + ((main && main.id) || 'infinity-a11y-main');
    link.textContent = 'Перейти к содержимому';
    link.addEventListener('click', function (event) {
      event.preventDefault();
      if (main) main.focus();
    });
    document.body.insertBefore(link, document.body.firstChild);
  }

  function init() {
    markLandmarks();
    ensureSkipLink();
    enhance(document);
    if (surface === 'menu') {
      const search = document.querySelector('input[type="search"], input');
      if (search) setTimeout(() => { if (visible(search)) search.focus(); }, 80);
    } else if (surface === 'palette') {
      const input = document.querySelector('input');
      if (input) setTimeout(() => input.focus(), 80);
    } else if (surface === 'popover' || surface === 'power') {
      const items = focusables(document.querySelector('[aria-modal="true"]') || document);
      if (items.length) setTimeout(() => items[0].focus(), 100);
    }
    applyPrefs();
  }

  let pending = 0;
  const observer = new MutationObserver(() => {
    if (pending) return;
    pending = setTimeout(() => { pending = 0; enhance(document); }, 90);
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'disabled', 'aria-label', 'title'] });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
