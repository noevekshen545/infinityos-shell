/* Переходник эталонного интерфейса Infinity Agent на наш backend.
 *
 * Страница и ассеты взяты из эталона без изменений, поэтому все запросы
 * идут на /api/*, /v1/*, /health*. Наша оболочка держит этот API под
 * префиксом /agentai, чтобы не пересекаться с /api/config, /api/files и
 * остальными маршрутами рабочих стола. Здесь ровно одна точка перехвата:
 * меняем адрес, тело и заголовки не трогаем.
 */
(function () {
  'use strict';
  var PREFIX = '/agentai';

  function map(url) {
    if (typeof url !== 'string') return url;
    if (url.indexOf(PREFIX + '/') === 0) return url;
    if (url.indexOf('/api/') === 0) return PREFIX + url;
    if (url === '/health' || url.indexOf('/health/') === 0) return PREFIX + url;
    if (url.indexOf('/v1/') === 0) return PREFIX + url;
    return url;
  }

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      try {
        if (typeof input === 'string') {
          input = map(input);
        } else if (input && typeof input.url === 'string') {
          var mapped = map(input.url);
          if (mapped !== input.url) input = new Request(mapped, input);
        }
      } catch (e) { /* оставляем как есть */ }
      return nativeFetch.call(this, input, init);
    };
  }

  var NativeEventSource = window.EventSource;
  if (NativeEventSource) {
    var Wrapped = function (url, config) {
      var target = map(url);
      var source = new NativeEventSource(target, config);
      // Эталон сначала запускает опрос плагинов и только потом открывает SSE,
      // поэтому таймер опроса остаётся жить рядом с рабочим потоком. Гасим
      // его, как только наблюдение реально подключилось.
      if (String(url).indexOf('/api/plugins/watch') >= 0) {
        source.addEventListener('open', function () {
          try {
            if (typeof PluginFS !== 'undefined' && PluginFS.pollTimer) {
              clearInterval(PluginFS.pollTimer);
              PluginFS.pollTimer = null;
            }
          } catch (e) { /* нет модуля плагинов — нечего гасить */ }
        });
      }
      return source;
    };
    Wrapped.prototype = NativeEventSource.prototype;
    Wrapped.CONNECTING = NativeEventSource.CONNECTING;
    Wrapped.OPEN = NativeEventSource.OPEN;
    Wrapped.CLOSED = NativeEventSource.CLOSED;
    window.EventSource = Wrapped;
  }

  if (window.XMLHttpRequest) {
    var nativeOpen = window.XMLHttpRequest.prototype.open;
    window.XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      args[1] = map(url);
      return nativeOpen.apply(this, args);
    };
  }
}());
