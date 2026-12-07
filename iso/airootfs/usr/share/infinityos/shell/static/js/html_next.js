/* html_next.js — слой рейла HTML-модуля.

   Подключается только к страницам со скином (data-html-skin="next" на <html>)
   — вьюеру /html/viewer и обзору /html. Сам рейл и кнопку сворачивания
   рисует module_rail.*, а здесь — выдвижной режим на узких экранах:
   FAB, подложка, Escape и закрытие после выбора пункта.

   Логика страницы не трогается: все действия остаются в её инлайновых
   обработчиках. Скрипт лишь повторяет грамматику ZIM/App Store. */
(function () {
  'use strict';

  var root = document.documentElement;
  if (!root.getAttribute('data-html-skin')) return;

  var scrim = null;

  function isOpen() {
    return document.body.classList.contains('rail-open');
  }

  function setOpen(value) {
    var open = !!value;
    document.body.classList.toggle('rail-open', open);
    var toggle = document.getElementById('htmlRailToggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      var ic = toggle.querySelector('i');
      if (ic) ic.className = 'fa-solid fa-' + (open ? 'xmark' : 'bars');
    }
    if (scrim) scrim.classList.toggle('on', open);
  }

  window.toggleHtmlRail = function () {
    setOpen(!isOpen());
  };

  function start() {
    var rail = document.getElementById('htmlRail') || document.querySelector('.toolbar');
    if (!rail) return;

    scrim = document.createElement('div');
    scrim.className = 'rail-scrim';
    scrim.addEventListener('click', function () { setOpen(false); });
    document.body.appendChild(scrim);

    /* Пункт рейла может сменить вид без перехода: на телефоне меню после
       выбора должно уехать, иначе оно закрывает результат. */
    rail.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      if (target.closest('a.btn, button.btn, .btn-icon')) setOpen(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen()) setOpen(false);
    });

    var mq = window.matchMedia('(min-width: 981px)');
    var onChange = function (e) { if (e.matches) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);

    setOpen(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
