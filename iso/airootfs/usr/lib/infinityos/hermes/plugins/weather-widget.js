// @name weather-widget
// @desc Виджет погоды в светлых тонах: сейчас + прогноз для Кинель-Черкасс (wttr.in, резерв — Open-Meteo)
// @version 1.0.0
// @author Hermes

(function () {
  'use strict';

  var CITY_NAME = 'Кинель-Черкассы';
  var LAT = 52.778, LON = 58.283;
  var STORE_KEY = 'weather-widget.v1.data';
  var REFRESH_MS = 15 * 60 * 1000;   // автообновление каждые 15 минут
  var RETRY_MS = 60 * 1000;          // повтор при ошибке

  // WMO weather code (Open-Meteo) -> [иконка, описание]
  var WMO = {
    0: ['☀️', 'Ясно'], 1: ['🌤️', 'Преимущественно ясно'], 2: ['⛅', 'Переменная облачность'], 3: ['☁️', 'Пасмурно'],
    45: ['🌫️', 'Туман'], 48: ['🌫️', 'Изморозь'],
    51: ['🌦️', 'Лёгкая морось'], 53: ['🌦️', 'Морось'], 55: ['🌦️', 'Сильная морось'],
    56: ['🌧️', 'Ледяная морось'], 57: ['🌧️', 'Сильная ледяная морось'],
    61: ['🌦️', 'Небольшой дождь'], 63: ['🌧️', 'Дождь'], 65: ['🌧️', 'Сильный дождь'],
    66: ['🌧️', 'Ледяной дождь'], 67: ['🌧️', 'Сильный ледяной дождь'],
    71: ['🌨️', 'Лёгкий снег'], 73: ['🌨️', 'Снег'], 75: ['❄️', 'Сильный снег'],
    77: ['❄️', 'Снежные зёрна'],
    80: ['🌦️', 'Небольшие дождливые вспышки'], 81: ['🌧️', 'Дождливые вспышки'], 82: ['⛈️', 'Сильные дождливые вспышки'],
    85: ['🌨️', 'Небольшые снегопады'], 86: ['❄️', 'Сильные снегопады'],
    95: ['⛈️', 'Гроза'], 96: ['⛈️', 'Гроза с градом'], 99: ['⛈️', 'Сильная гроза с градом']
  };

  // worldweatheronline weatherCode (wttr.in) -> [иконка, описание]
  var WWCODE = {
    110: ['☀️', 'Ясно'], 113: ['🌤️', 'Преимущественно ясно'], 116: ['⛅', 'Переменная облачность'],
    119: ['☁️', 'Облачно'], 122: ['☁️', 'Пасмурно'], 143: ['🌫️', 'Туман'], 176: ['🌥️', 'Малооблачно'],
    179: ['🌫️', 'Дымка'], 182: ['🌫️', 'Изморозь'], 185: ['🌫️', 'Густой туман'],
    200: ['⛈️', 'Гроза'], 227: ['🌨️', 'Снежные облака'], 228: ['❄️', 'Гроза со снегом'],
    230: ['🌙', 'Ясно (ночью)'], 248: ['☁️', 'Облачно (ночью)'], 260: ['🌫️', 'Туман (ночью)'],
    263: ['🌦️', 'Лёгкая морось (ночью)'], 266: ['🌦️', 'Морось (ночью)'],
    281: ['🌨️', 'Слабый снег (ночью)'], 284: ['🌨️', 'Снег (ночью)'], 293: ['🌧️', 'Ливень (ночью)'],
    296: ['🌧️', 'Сильный ливень (ночью)'], 299: ['🌧️', 'Ливень (ночью)'],
    302: ['🌧️', 'Сильный ливень (ночью)'], 305: ['🌨️', 'Слабый снег (ночью)'],
    308: ['🌨️', 'Снег (ночью)'], 311: ['🌦️', 'Небольшой дождь (ночью)'], 314: ['🌧️', 'Дождь (ночью)'],
    317: ['🌧️', 'Дождь со снегом (ночью)'], 318: ['🌨️', 'Небольшой дождь (ночью)'], 321: ['🌨️', 'Снегопад (ночью)'],
    324: ['🌧️', 'Сильный дождь (ночью)'], 327: ['🌨️', 'Сильный снегопад (ночью)'], 330: ['⛈️', 'Гроза (ночью)'],
    336: ['❄️', 'Снежные ночи'], 350: ['🌪️', 'Шторм'], 368: ['🌬️', 'Сильный ветер (день)'], 371: ['🌬️', 'Сильный ветер (ночь)'],
    374: ['🌬️', 'Ветрено (день)'], 377: ['🌬️', 'Ветрено (ночь)'],
    392: ['🌬️', 'Ветрено (день)'], 395: ['🌬️', 'Ветрено (ночь)'],
    398: ['🌬️', 'Ветрено (день)'], 401: ['🌧️', 'Лёгкий морось (день)'], 404: ['🌦️', 'Лёгкая морось (день)'],
    419: ['🌫️', 'Изморозь'], 422: ['🌫️', 'Изморозь'], 425: ['🌫️', 'Изморозь'],
    431: ['🌨️', 'Лёгкий снег (день)'], 434: ['🌨️', 'Снег (день)'], 443: ['🌨️', 'Лёгкий снег (день)'],
    452: ['🌨️', 'Снег (день)'], 455: ['🌨️', 'Лёгкий снег (день)'], 461: ['🌦️', 'Лёгкий дождь (день)'],
    464: ['🌧️', 'Дождь (день)'], 467: ['🌧️', 'Дождь (день)'], 470: ['🌧️', 'Сильный дождь (день)'],
    473: ['🌧️', 'Ливень (день)'], 476: ['🌧️', 'Ливень (день)'], 482: ['🌧️', 'Сильный ливень (день)'],
    485: ['🌧️', 'Сильный ливень (день)'], 500: ['🌦️', 'Лёгкий морось (день)'], 503: ['🌦️', 'Морось (день)'],
    511: ['🌦️', 'Небольшой дождь (день)'], 514: ['🌧️', 'Дождь (день)'], 517: ['🌧️', 'Дождь (день)'],
    520: ['🌧️', 'Небольшой дождь (день)'], 524: ['🌧️', 'Сильный дождь (день)'], 527: ['🌧️', 'Сильный дождь (день)'],
    530: ['🌧️', 'Сильный дождь (день)'], 532: ['🌧️', 'Сильный ливень (день)'], 535: ['🌧️', 'Сильный ливень (день)'],
    538: ['🌧️', 'Сильный ливень (день)'], 541: ['🌨️', 'Лёгкий снег (день)'], 544: ['🌨️', 'Снег (день)'],
    547: ['🌨️', 'Снегопад (день)'], 550: ['❄️', 'Сильный снегопад (день)'], 557: ['🌨️', 'Лёгкий снег (день)'],
    560: ['🌨️', 'Снегопад (день)'], 557: ['🌨️', 'Лёгкий снег (день)'], 563: ['🌨️', 'Снег (день)'],
    566: ['❄️', 'Сильный снегопад (день)'], 569: ['❄️', 'Сильный снегопад (день)'], 572: ['❄️', 'Сильный снегопад (день)'],
    575: ['❄️', 'Сильный снегопад (день)'], 581: ['🌧️', 'Ледяной дождь (день)'], 584: ['🌧️', 'Сильный ледяной дождь (день)'],
    590: ['🌧️', 'Ледяной дождь (день)'], 593: ['🌧️', 'Сильный ледяной дождь (день)'],
    608: ['🌬️', 'Ветреный день'], 616: ['🌬️', 'Ветреный день'], 620: ['🌧️', 'Гроза'],
    622: ['⛈️', 'Гроза'], 625: ['❄️', 'Снежный шторм']
  };

  function iconFor(map, code, desc) {
    code = parseInt(code, 10);
    if (map && map[code]) return map[code];
    var d = String(desc || '').toLowerCase();
    if (d.indexOf('гро') >= 0) return ['⛈️', desc];
    if (d.indexOf('снег') >= 0) return ['❄️', desc];
    if (d.indexOf('морос') >= 0) return ['🌦️', desc];
    if (d.indexOf('дожд') >= 0) return ['🌧️', desc];
    if (d.indexOf('туман') >= 0) return ['🌫️', desc];
    if (d.indexOf('ясно') >= 0 || d.indexOf('солн') >= 0) return ['☀️', desc];
    if (d.indexOf('облак') >= 0 || d.indexOf('пасмур') >= 0 || d.indexOf('облачно') >= 0) return ['⛅', desc];
    return ['🌤️', desc || '—'];
  }

  // ---------- источники данных ----------
  // Источник 1: wttr.in (3 дня, текущие условия, русская локаль)
  function fetchWttr() {
    return fetch('https://wttr.in/' + LAT + ',' + LON + '?format=j1&lang=ru')
      .then(function (r) { if (!r.ok) throw new Error('wttr http ' + r.status); return r.json(); })
      .then(function (j) {
        var cc = j.current_condition[0];
        var icon = iconFor(WWCODE, cc.weatherCode, cc.lang_ru[0].value);
        var days = [];
        (j.weather || []).forEach(function (w) {
          var h12 = null;
          (w.hourly || []).forEach(function (h) { if (h.time === '1200') h12 = h; });
          h12 = h12 || (w.hourly && w.hourly[4]) || {};
          var i = iconFor(WWCODE, h12.weatherCode, h12.lang_ru && h12.lang_ru[0] ? h12.lang_ru[0].value : '');
          days.push({
            date: w.date,
            max: Math.round(+w.maxtempC), min: Math.round(+w.mintempC),
            icon: i[0], desc: i[1],
            rain: Math.max.apply(null, (w.hourly || []).map(function (h) { return parseInt(h.chanceofrain, 10) || 0; }))
          });
        });
        return {
          source: 'wttr.in',
          now: {
            temp: Math.round(+cc.temp_C), feels: Math.round(+cc.FeelsLikeC),
            icon: icon[0], desc: icon[1],
            humidity: cc.humidity, wind: Math.round(cc.windspeedKmph / 3.6 * 10) / 10,
            windDir: cc.winddir16Point, pressure: Math.round(cc.pressure * 0.75006), uv: cc.uvIndex,
            visibility: cc.visibility
          },
          days: days
        };
      });
  }

  // Источник 2: Open-Meteo (10 дней, метрики)
  function wmoIcon(code) { return iconFor(WMO, code, (WMO[code] || [null, ''])[1]); }

  function fetchOpenMeteo() {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,precipitation' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Asia/Yekaterinburg&forecast_days=10';
    return fetch(url)
      .then(function (r) { if (!r.ok) throw new Error('open-meteo http ' + r.status); return r.json(); })
      .then(function (j) {
        var c = j.current, d = j.daily;
        var dir = '';
        var dd = (d && d.wind_direction_10m && d.wind_direction_10m[0]) ? d.wind_direction_10m[0] :
                 (c && c.wind_direction_10m);
        var dirs = ['С', 'ССВ', 'СВ', 'ВСВ', 'В', 'ВЮВ', 'ЮВ', 'ЮЮВ', 'Ю', 'ЮЮЗ', 'ЮЗ', 'ЗЮЗ', 'З', 'ЗСЗ', 'СЗ', 'ССЗ'];
        dir = (typeof dd === 'number') ? dirs[Math.round(dd / 22.5) % 16] : '';
        var days = [];
        for (var i = 0; i < d.time.length; i++) {
          var ic = wmoIcon(d.weather_code[i]);
          days.push({
            date: d.time[i],
            max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]),
            icon: ic[0], desc: ic[1],
            rain: (d.precipitation_probability_max || [])[i] || 0
          });
        }
        return {
          source: 'open-meteo.com',
          now: {
            temp: Math.round(c.temperature_2m), feels: Math.round(c.apparent_temperature),
            icon: wmoIcon(c.weather_code)[0], desc: wmoIcon(c.weather_code)[1],
            humidity: c.relative_humidity_2m, wind: Math.round(c.wind_speed_10m * 10) / 10,
            windDir: dir, pressure: null, uv: null, visibility: null
          },
          days: days.slice(0, 7)
        };
      });
  }

  // ---------- состояние ----------
  var data = null;
  var loading = false;
  var panelEl = null, expanded = false, timerId = null;

  function nowStr() {
    try {
      return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function loadCached() {
    try {
      var v = api.storeGet(STORE_KEY, null);
      if (v && v.data && v.data.days && v.data.days.length) {
        data = v.data;
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function persist() {
    try { api.storeSet(STORE_KEY, { data: data, at: Date.now() }); }
    catch (e) { /* ignore */ }
  }

  function fetchData() {
    if (loading) return;
    loading = true;
    if (panelEl) setSpin(true);
    Promise.resolve(fetchWttr())
      .catch(function (e1) {
        api.log('[weather-widget] wttr: ' + e1.message + ' — пробую Open-Meteo');
        return fetchOpenMeteo();
      })
      .then(function (d) {
        data = d;
        persist();
        render();
      })
      .catch(function (e2) {
        api.log('[weather-widget] оба источника недоступны: ' + e2.message);
        if (panelEl) render();
      })
      .then(function () {
        loading = false;
        if (panelEl) setSpin(false);
      });
  }

  // ---------- DOM ----------
  var styleEl = null;
  function injectStyles() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'weather-widget-styles';
    styleEl.textContent =
      '#weatherWidget{position:fixed;left:14px;bottom:14px;z-index:200;width:292px;overflow:hidden;' +
      'border-radius:16px;background:linear-gradient(160deg,#ffffff 0%,#f4f8ff 55%,#eaf3fb 100%);' +
      'border:1px solid #dbe6f3;box-shadow:0 10px 30px rgba(96,132,180,.18),0 2px 6px rgba(96,132,180,.10);' +
      'color:#2b3a4d;font-family:inherit;transition:width .25s ease;user-select:none}' +
      '#weatherWidget.min{width:46px;cursor:pointer}' +
      '#weatherWidget.min .ww-body,#weatherWidget.min #wwHead{display:none}' +
      '#weatherWidget .ww-min-ico{display:none}' +
      '#weatherWidget.min .ww-min-ico{display:flex;align-items:center;justify-content:center;width:44px;height:56px;font-size:22px}' +
      '#wwHead{display:flex;align-items:center;gap:8px;padding:10px 12px 6px}' +
      '#wwHead .ww-city{flex:1;font-size:12.5px;font-weight:650;color:#223145;letter-spacing:.02em}' +
      '#wwHead .ww-upd{font-size:10px;color:#8fa2b8}' +
      '#wwHead button{border:none;background:transparent;color:#8fa2b8;font-size:13px;cursor:pointer;' +
      'width:22px;height:22px;border-radius:7px;line-height:1;transition:all .15s}' +
      '#wwHead button:hover{background:#eaf1fb;color:#3b5b82}' +
      '#wwHead button.spinning{display:inline-block;animation:wwSpin 1s linear infinite}' +
      '@keyframes wwSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}' +
      '.ww-body{padding:2px 12px 12px}' +
      '.ww-now{display:flex;align-items:center;gap:12px;padding:4px 0 8px}' +
      '.ww-now .ww-ico{font-size:38px;line-height:1;filter:drop-shadow(0 2px 4px rgba(96,132,180,.25))}' +
      '.ww-now .ww-temp{font-size:34px;font-weight:300;color:#1f2d40;line-height:1}' +
      '.ww-now .ww-temp sup{font-size:16px;font-weight:400;color:#6f87a3}' +
      '.ww-now .ww-desc{font-size:12px;color:#5b6f88;margin-top:3px}' +
      '.ww-metrics{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin:2px 0 8px}' +
      '.ww-metric{background:rgba(255,255,255,.65);border:1px solid #e3ecf7;border-radius:10px;' +
      'padding:6px 8px;min-width:0}' +
      '.ww-metric b{display:block;font-size:12.5px;font-weight:650;color:#2b3a4d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.ww-metric span{font-size:9.5px;color:#8fa2b8;white-space:nowrap}' +
      '#wwDaysToggle{display:flex;align-items:center;gap:6px;width:100%;border:none;border-top:1px solid #e6eef8;' +
      'background:transparent;color:#5b6f88;font-size:11px;font-weight:650;padding:8px 2px;cursor:pointer;' +
      'letter-spacing:.03em;transition:color .15s}' +
      '#wwDaysToggle:hover{color:#3b5b82}' +
      '#wwDaysToggle .ww-caret{font-size:9px;transition:transform .2s}' +
      '#weatherWidget.open #wwDaysToggle .ww-caret{transform:rotate(180deg)}' +
      '#wwDays{display:none}' +
      '#weatherWidget.open #wwDays{display:block;padding-bottom:2px}' +
      '.ww-day{display:flex;align-items:center;gap:8px;padding:5px 2px;font-size:11.5px}' +
      '.ww-day .dd-name{width:52px;font-weight:650;color:#33455e}' +
      '.ww-day .dd-ico{width:22px;text-align:center;font-size:15px}' +
      '.ww-day .dd-temp{flex:1;color:#5b6f88;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.ww-day .dd-max{font-weight:650;color:#2b3a4d}' +
      '.ww-day .dd-min{color:#93a6bd}' +
      '.ww-day .dd-rain{width:44px;text-align:right;font-size:10px;color:#6d8fb8}' +
      '.ww-err{display:none;padding:8px 2px 4px;font-size:11.5px;color:#b2554f}' +
      '.ww-err.show{display:block}' +
      '.ww-empty{padding:14px 2px;font-size:12px;color:#8fa2b8;text-align:center}';
    document.head.appendChild(styleEl);
  }

  function setSpin(on) {
    if (!panelEl) return;
    var b = panelEl.querySelector('#wwRefresh');
    if (b) { b.textContent = on ? '⟳' : '⟳'; b.classList.toggle('spinning', on); }
  }

  function dayName(dateStr, idx) {
    var today = new Date().toDateString();
    var d = new Date(dateStr + 'T12:00:00');
    if (idx === 0) return 'Сегодня';
    if (idx === 1) return 'Завтра';
    var s = d.toLocaleDateString('ru-RU', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return s;
  }

  function render() {
    if (!panelEl) return;
    var errEl = panelEl.querySelector('.ww-err');
    errEl.classList.remove('show');

    if (!data) {
      panelEl.querySelector('.ww-body').innerHTML =
        '<div class="ww-empty">' + (loading ? 'Загрузка погоды…' : 'Нет данных о погоде') + '</div>' +
        '<div class="ww-err' + (loading ? '' : ' show') + '">' + (loading ? '' : 'Не удалось получить погоду (нет сети?). Нажмите ⟳.') + '</div>';
      return;
    }

    var n = data.now;
    var metrics = [
      { v: 'Влажн. ' + n.humidity + '%', l: 'воздуха' },
      { v: 'Ветер ' + n.wind + ' м/с ' + (n.windDir || ''), l: 'направление' },
      { v: n.pressure ? n.pressure + ' мм' : '—', l: 'давление' },
      { v: 'Ощущ. ' + n.feels + '°', l: 'ощущается как' },
      { v: 'UV ' + (n.uv != null ? n.uv : '—'), l: 'ультрафиолет' },
      { v: n.visibility ? n.visibility + ' км' : '—', l: 'видимость' }
    ];

    var daysHtml = data.days.map(function (d, i) {
      return '<div class="ww-day">' +
        '<span class="dd-name">' + dayName(d.date, i) + '</span>' +
        '<span class="dd-ico">' + d.icon + '</span>' +
        '<span class="dd-temp" title="' + d.desc + '">' + (d.rain > 5 ? '🌧 ' : '') + d.desc + '</span>' +
        '<span class="dd-max">' + d.max + '°</span><span class="dd-min">' + d.min + '°</span>' +
        '<span class="dd-rain">' + (d.rain > 5 ? d.rain + '%' : '') + '</span>' +
        '</div>';
    }).join('');

    panelEl.querySelector('.ww-body').innerHTML =
      '<div class="ww-now">' +
        '<span class="ww-ico">' + n.icon + '</span>' +
        '<div><span class="ww-temp">' + n.temp + '<sup>°C</sup></span>' +
        '<div class="ww-desc">' + n.desc + '</div></div>' +
      '</div>' +
      '<div class="ww-metrics">' + metrics.map(function (m) {
        return '<div class="ww-metric"><b>' + m.v + '</b><span>' + m.l + '</span></div>';
      }).join('') + '</div>' +
      '<button id="wwDaysToggle" title="Прогноз на неделю"><span class="ww-caret">▼</span> ПРОГНОЗ НА ' + data.days.length + ' ДНЕЙ</button>' +
      '<div id="wwDays">' + daysHtml + '</div>' +
      '<div class="ww-err"></div>';

    var up = panelEl.querySelector('.ww-upd');
    if (up) up.textContent = 'обновлено ' + nowStr() + ' · ' + data.source;

    panelEl.querySelector('#wwDaysToggle').addEventListener('click', function () {
      expanded = !expanded;
      panelEl.classList.toggle('open', expanded);
    });
  }

  function buildPanel() {
    if (panelEl || document.getElementById('weatherWidget')) return;
    injectStyles();
    panelEl = document.createElement('div');
    panelEl.id = 'weatherWidget';
    panelEl.title = 'Погода: ' + CITY_NAME;
    panelEl.innerHTML =
      '<div class="ww-min-ico">🌤️</div>' +
      '<div id="wwHead">' +
        '<span class="ww-city">📍 ' + CITY_NAME + '</span>' +
        '<span class="ww-upd"></span>' +
        '<button id="wwRefresh" title="Обновить">⟳</button>' +
        '<button id="wwMin" title="Свернуть/развернуть">—</button>' +
      '</div>' +
      '<div class="ww-body"><div class="ww-empty">Загрузка погоды…</div></div>';
    document.body.appendChild(panelEl);

    panelEl.querySelector('#wwRefresh').addEventListener('click', function (e) {
      e.stopPropagation();
      fetchData();
    });
    panelEl.querySelector('#wwMin').addEventListener('click', function (e) {
      e.stopPropagation();
      panelEl.classList.add('min');
      panelEl.classList.remove('open');
    });
    panelEl.addEventListener('click', function (e) {
      // клик по свёрнутому виджету — разворачивает
      if (panelEl.classList.contains('min') && !e.target.closest('button')) {
        panelEl.classList.remove('min');
      }
    });
    api.log('[weather-widget] виджет создан');
  }

  // ---------- запуск ----------
  function start() {
    buildPanel();
    if (!loadCached()) fetchData(); else render();
    if (!timerId) {
      timerId = api.setInterval(function () {
        if (!loading) fetchData();
      }, REFRESH_MS);
    }
  }
  api.on('ready', start);
  // страховка, если событие ready уже прошло к моменту загрузки плагина
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(function () {
      if (!panelEl) start();
    }, 0);
  }

  api.registerCommand({
    name: 'pogoda',
    desc: 'Обновить виджет погоды (Кинель-Черкассы)',
    run: function () {
      if (!panelEl) buildPanel();
      panelEl.classList.remove('min');
      fetchData();
      return 'Погода для ' + CITY_NAME + ' обновлена';
    }
  });

  api.on('dispose', function () {
    if (timerId) { try { api.clearInterval && api.clearInterval(timerId); } catch (e) {} }
    if (panelEl) { try { panelEl.remove(); } catch (e) {} }
    if (styleEl) { try { styleEl.remove(); } catch (e) {} }
  });

  api.log('[weather-widget] плагин загружен');
})();
