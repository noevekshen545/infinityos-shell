/* Infinity OS — система виджетов рабочего стола.
   Виджеты живут на свободном полотне поверх главной страницы: их можно
   перетаскивать и менять размер, позиция хранится в widgets.positions.
   Отключение виджета не сдвигает остальные — у каждого своя позиция. */
(function () {
  let board = null;
  let data = null;
  let loading = false;
  let structural = '';
  let dragState = null;
  let saveTimer = 0;
  let localPos = {};
  let localSize = {};

  const W_ICONS = {
    sun: 'sun', cloud: 'cloud', rain: 'rain', snow: 'snow', storm: 'storm'
  };

  const DEFAULT_W = 300;
  const DEFAULT_H = 140;
  const CATALOG_ORDER = ['big', 'clock', 'weather', 'cpu', 'ram', 'disk',
    'network', 'load', 'battery', 'uptime', 'calendar', 'media', 'notes', 'ai'];

  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
    let i = 0, v = n;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (i === 0 ? Math.round(v) : v.toFixed(v >= 10 ? 0 : 1)) + ' ' + units[i];
  }

  function fmtSpeed(bps) {
    const n = Number(bps) || 0;
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' МБ/с';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' КБ/с';
    return Math.round(n) + ' Б/с';
  }

  function bar(pct, warn, key, low) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const bind = key ? ` data-wg-bar="${key}"` : '';
    // low=true — опасным считается низкое значение (заряд батареи),
    // иначе высокое (CPU/RAM/диск/загрузка).
    const bad = low ? p <= 20 : p >= 85;
    return `<div class="wg-bar${warn && bad ? ' warn' : ''}"${bind}><i style="width:${p}%"></i></div>`;
  }

  function weatherIcon(icon) { return W_ICONS[icon] || 'cloud'; }

  function timeParts() {
    const d = new Date();
    const days = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля',
      'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    return {
      time: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'),
      date: days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()]
    };
  }

  function cardHead(icon, title, sub) {
    return `<div class="wg-head">${ico(icon)}<span>${esc(title)}</span>` +
      `<span class="wg-spacer"></span>${sub ? `<span class="wg-sub">${esc(sub)}</span>` : ''}</div>`;
  }

  function clockCard() {
    const t = timeParts();
    return `<div class="wg-card">${cardHead('clock', 'Время')}
      <div class="wg-clock"><span class="t" data-clock>${t.time}</span>
      <span class="d" data-clock-date>${t.date}</span></div></div>`;
  }

  function weatherCard(w) {
    if (!w || w.ok === false) {
      return `<div class="wg-card">${cardHead('cloud', 'Погода')}
        <div class="wg-empty">${esc((w && w.error) ? 'Нет соединения' : 'Загрузка…')}</div></div>`;
    }
    const temp = w.temperature == null ? '—' : Math.round(w.temperature) + '°';
    const days = (w.days || []).slice(0, 4).map(day => {
      const label = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date(day.date + 'T12:00:00').getDay()];
      return `<div class="day"><b>${label}</b>${ico(weatherIcon(day.icon))}` +
        `${day.max == null ? '—' : Math.round(day.max) + '°'}</div>`;
    }).join('');
    return `<div class="wg-card">${cardHead('cloud', 'Погода', w.city || '')}
      <div class="wg-weather">
        <div class="wg-wicon">${ico(weatherIcon(w.icon))}</div>
        <div style="min-width:0"><div class="temp" data-wg="weather-temp">${temp}</div>
        <div class="meta" data-wg="weather-meta">${esc(w.label || '')} · ощущается ${w.feels == null ? '—' : Math.round(w.feels) + '°'}</div>
        <div class="meta"><span data-wg="weather-humidity">Влажность ${w.humidity == null ? '—' : w.humidity + '%'}</span> · <span data-wg="weather-wind">ветер ${w.wind == null ? '—' : Math.round(w.wind) + ' км/ч'}</span></div></div>
      </div><div class="days">${days}</div></div>`;
  }

  function metricCard(id, m) {
    if (!m) return '';
    if (id === 'cpu') {
      const pct = Math.round((m.cpu || {}).percent || 0);
      return `<div class="wg-card wg-metric">${cardHead('cpu', 'Процессор', (m.cpu || {}).count + ' ядер')}
        <div class="row"><span class="val"><span data-wg="cpu">${pct}</span><small>%</small></span>
        <span class="hint">загрузка</span></div>${bar(pct, true, 'cpu')}</div>`;
    }
    if (id === 'ram') {
      const r = m.ram || {};
      return `<div class="wg-card wg-metric">${cardHead('ram', 'Память', fmtBytes(r.total))}
        <div class="row"><span class="val" data-wg="ram-used">${fmtBytes(r.used)}</span>
        <span class="hint">из ${fmtBytes(r.total)}</span></div>
        ${bar(r.percent, true, 'ram')}
        ${r.swap_total ? `<div class="row" style="margin-top:9px;margin-bottom:6px"><span class="hint">Подкачка</span><span class="hint" data-wg="swap">${fmtBytes(r.swap_used)} / ${fmtBytes(r.swap_total)}</span></div>${bar(r.swap_percent)}` : ''}</div>`;
    }
    if (id === 'disk') {
      const d = m.disk || {};
      return `<div class="wg-card wg-metric">${cardHead('disk', 'Диск', 'корень')}
        <div class="row"><span class="val"><span data-wg="disk-free">${fmtBytes(d.free)}</span><small> свободно</small></span></div>
        ${bar(d.percent, true, 'disk')}
        <div class="row" style="margin-top:8px;margin-bottom:0"><span class="hint">Занято <span data-wg="disk-used">${fmtBytes(d.used)}</span></span>
        <span class="hint"><span data-wg="disk-pct">${d.percent || 0}</span>%</span></div></div>`;
    }
    if (id === 'network') {
      const n = m.network || {};
      return `<div class="wg-card wg-metric">${cardHead('wifi', 'Сеть (LAN)', n.hostname || '')}
        <div class="wg-net-row">
          <span>${ico('arrowDown')}<b data-wg="net-down">${fmtSpeed(n.down)}</b></span>
          <span>${ico('arrowUp')}<b data-wg="net-up">${fmtSpeed(n.up)}</b></span>
        </div>
        <div class="row" style="margin-top:10px;margin-bottom:0"><span class="hint">IP</span>
        <span class="hint" style="font-variant-numeric:tabular-nums" data-wg="net-ip">${esc(n.lan || '—')}</span></div></div>`;
    }
    if (id === 'load') {
      const l = m.load || {};
      const pct = Math.min(100, Math.round((l['1'] || 0) * 100 / Math.max(1, (m.cpu || {}).count || 1)));
      return `<div class="wg-card wg-metric">${cardHead('activity', 'Загрузка системы')}
        <div class="row"><span class="val" data-wg="load1">${(l['1'] || 0).toFixed(2)}</span>
        <span class="hint">LA 1 мин</span></div>${bar(pct, true, 'load')}
        <div class="row" style="margin-top:8px;margin-bottom:0"><span class="hint">5 мин <span data-wg="load5">${l['5'] || 0}</span></span>
        <span class="hint">15 мин <span data-wg="load15">${l['15'] || 0}</span></span></div></div>`;
    }
    return '';
  }

  function mediaCard(m) {
    const media = m.media || {};
    const playing = !!media.playing;
    const title = media.title || 'Ничего не играет';
    const sub = playing ? (media.paused ? 'Пауза' : 'Играет') : 'Медиа не запущено';
    return `<div class="wg-card">${cardHead('music', 'Медиа')}
      <div class="wg-media" data-media-open>
        <div class="cover">${ico('music')}</div>
        <div class="info"><div class="title" data-wg="media-title">${esc(title)}</div><div class="sub" data-wg="media-sub">${sub}</div></div>
        <button class="play" data-media-toggle title="${playing ? 'Пауза' : 'Играть'}">${ico(playing && !media.paused ? 'pause' : 'play')}</button>
      </div></div>`;
  }

  function notesCard(m) {
    const count = (m.notes || {}).count || 0;
    return `<div class="wg-card" data-notes-open style="cursor:pointer">${cardHead('notes', 'Заметки', 'всего')}
      <div class="wg-status"><span class="wg-big-count" data-wg="notes">${count}</span>
      <div class="txt">заметок<span class="sub">открыть модуль — клик</span></div></div></div>`;
  }

  function aiCard(m) {
    const ai = m.ai || {};
    const on = !!ai.running;
    const provider = ai.provider === 'local' ? 'локальный' : (ai.provider || 'локальный');
    return `<div class="wg-card">${cardHead('robot', 'AI', provider)}
      <div class="wg-status"><span class="wg-dot ${on ? 'on' : ''}" data-wg-dot></span>
      <div><div class="txt" data-wg="ai-state">${on ? 'Готов' : 'Выключен'}</div>
      <div class="sub" data-wg="ai-model">${esc(ai.model || 'модель не выбрана')}${ai.port ? ' · порт ' + ai.port : ''}</div></div></div></div>`;
  }

  function fmtUptime(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const mins = Math.floor((total % 3600) / 60);
    if (days) return days + ' д ' + hours + ' ч';
    if (hours) return hours + ' ч ' + mins + ' мин';
    return mins + ' мин';
  }

  // Статус из /sys переводим на русский: иначе в карточке видно
  // английское «Discharging» рядом с русскими подписями.
  function batteryStatusText(status) {
    const map = {
      'charging': 'заряжается',
      'discharging': 'от батареи',
      'full': 'заряжена',
      'not charging': 'не заряжается',
      'unknown': ''
    };
    return map[String(status || '').trim().toLowerCase()] || String(status || '');
  }

  function batteryCard(m) {
    const b = m.battery || {};
    if (!b.present) {
      return `<div class="wg-card wg-metric">${cardHead('battery', 'Батарея')}
        <div class="wg-empty" data-wg="battery-none">Нет батареи</div></div>`;
    }
    const pct = Math.max(0, Math.min(100, Math.round(b.percent || 0)));
    const status = b.plugged ? 'заряжается' : (pct <= 15 ? 'низкий заряд' : 'от батареи');
    return `<div class="wg-card wg-metric">${cardHead('battery', 'Батарея', status)}
      <div class="row"><span class="val"><span data-wg="battery">${pct}</span><small>%</small></span>
      <span class="hint" data-wg="battery-status">${esc(batteryStatusText(b.status))}</span></div>
      ${bar(pct, true, 'battery', true)}</div>`;
  }

  function uptimeCard(m) {
    return `<div class="wg-card wg-metric">${cardHead('clock', 'Время работы', 'с загрузки')}
      <div class="row"><span class="val" data-wg="uptime">${fmtUptime((m || {}).uptime)}</span></div>
      <div class="row" style="margin-top:8px;margin-bottom:0"><span class="hint">Хост</span>
      <span class="hint" data-wg="hostname">${esc((m || {}).hostname || '')}</span></div></div>`;
  }

  function calendarCard() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const first = new Date(year, month, 1);
    const start = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
      .map(n => `<span class="wg-cal-name">${n}</span>`).join('');
    let cells = '';
    for (let i = 0; i < start; i++) cells += '<span class="wg-cal-cell empty"></span>';
    for (let d = 1; d <= days; d++) {
      cells += `<span class="wg-cal-cell${d === now.getDate() ? ' today' : ''}">${d}</span>`;
    }
    const title = now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    return `<div class="wg-card">${cardHead('clock', 'Календарь', title)}
      <div class="wg-cal">${names}${cells}</div></div>`;
  }

  function customCard(w) {
    const accent = w.accent ? ` style="border-color:${esc(w.accent)}"` : '';
    const value = w.value ? `<div class="wg-custom-value" style="${w.accent ? 'color:' + esc(w.accent) : ''}">${esc(w.value)}</div>` : '';
    const text = w.text ? `<div class="wg-custom-text">${esc(w.text)}</div>` : '';
    const link = w.link ? `<div class="wg-custom-link">${esc(w.link)}</div>` : '';
    return `<div class="wg-card wg-custom"${accent} data-custom-id="${esc(w.id)}" data-custom-link="${esc(w.link || '')}">
      ${cardHead(w.icon || 'layers', w.name || 'Мой виджет', 'свой')}
      ${value}${text}${link}</div>`;
  }

  function bigCard(m) {
    const t = timeParts();
    const w = m.weather || {};
    const cpu = Math.round(((m.cpu || {}).percent) || 0);
    const ram = (m.ram || {}).percent || 0;
    const disk = (m.disk || {}).percent || 0;
    const net = (m.network || {});
    const temp = w.ok === false || w.temperature == null ? '—' : Math.round(w.temperature) + '°';
    return `<div class="wg-card wg-big">
      <div class="wg-big-top">
        <div class="clock"><div class="t" data-clock>${t.time}</div>
        <div class="d" data-clock-date style="font-size:10px;color:var(--text3)">${t.date}</div></div>
        <div class="weather">${ico(w.ok === false ? 'cloud' : weatherIcon(w.icon))}<div><div class="temp" data-wg="weather-temp">${temp}</div>
        <div style="font-size:9.5px;color:var(--text3)">${esc(w.city || '')}</div></div></div>
      </div>
      <div class="wg-big-grid">
        <div class="wg-mini-metric"><div class="lbl"><span>CPU</span><b><span data-wg="cpu">${cpu}</span>%</b></div>${bar(cpu, true, 'cpu')}</div>
        <div class="wg-mini-metric"><div class="lbl"><span>RAM</span><b><span data-wg="ram-pct">${Math.round(ram)}</span>%</b></div>${bar(ram, true, 'ram')}</div>
        <div class="wg-mini-metric"><div class="lbl"><span>Диск</span><b><span data-wg="disk-pct">${Math.round(disk)}</span>%</b></div>${bar(disk, true, 'disk')}</div>
        <div class="wg-mini-metric"><div class="lbl"><span>Сеть</span><b data-wg="net-down">${fmtSpeed(net.down)}</b></div>${bar(Math.min(100, (net.down || 0) / 125000), false, 'net')}</div>
      </div>
    </div>`;
  }

  function stateSignature(st) {
    return JSON.stringify({
      enabled: st.enabled !== false,
      big: st.big !== false,
      floating: st.floating !== false,
      compact: st.compact === true,
      columns: st.columns || 0,
      gap: st.gap || 14,
      items: st.items || [],
      custom: (st.custom || []).map(c => [c.id, c.name, c.icon, c.text, c.link, c.accent, c.value])
    });
  }

  function defaultSlot(id, vw, vh) {
    let idx = CATALOG_ORDER.indexOf(id);
    if (idx < 0) idx = CATALOG_ORDER.length;
    const h = id === 'big' ? 188 : DEFAULT_H;
    // Колонка справа; когда виджеты не помещаются по высоте — следующая
    // колонка левее, чтобы стартовая раскладка не наезжала сама на себя.
    const top = 86;
    const columnHeight = Math.max(260, (vh || 800) - top - 40);
    let y = top;
    let col = 0;
    for (let i = 0; i < idx; i++) {
      const hi = CATALOG_ORDER[i] === 'big' ? 200 : 152;
      if (y + hi > top + columnHeight) { col += 1; y = top; }
      y += hi;
    }
    if (y + h > top + columnHeight) { col += 1; y = top; }
    const x = Math.max(12, vw - DEFAULT_W - 20 - col * (DEFAULT_W + 12));
    return { x: x, y: y, w: DEFAULT_W, h: h };
  }

  function clampRect(rect, vw, vh) {
    const w = Math.max(180, Math.min(rect.w || DEFAULT_W, vw - 24));
    const h = Math.max(90, Math.min(rect.h || DEFAULT_H, vh - 60));
    const x = Math.max(0, Math.min(rect.x || 0, vw - w - 4));
    const y = Math.max(0, Math.min(rect.y || 0, vh - h - 4));
    return { x, y, w, h };
  }

  function buildNode(id, inner) {
    const node = document.createElement('div');
    node.className = 'wg-float';
    node.dataset.wgId = id;
    node.innerHTML = `<div class="wg-grip" title="Перетащить виджет"></div>` +
      inner + `<div class="wg-resize" title="Изменить размер"></div>`;
    return node;
  }

  /* Раскладка по сетке: columns > 0 заставляет виджеты идти колонками с
     фиксированным зазором; compact уменьшает внутренние отступы карточек.
     Значения приходят из настроек виджетов и применяются через классы и
     CSS-переменные, чтобы сами карточки не пересобирались. */
  function applyLayout(st) {
    if (!board) return;
    board.classList.toggle('wg-compact', st.compact === true);
    // «Свободное размещение» выключено — блокируем перетаскивание и
    // изменение размера, прячем ручки. Раньше переключатель сохранялся,
    // но ни на что не влиял.
    board.classList.toggle('wg-locked', st.floating === false);
    const gap = Math.max(4, Math.min(40, Number(st.gap) || 14));
    board.style.setProperty('--wg-gap', gap + 'px');
    const columns = Math.max(0, Math.min(8, Number(st.columns) || 0));
    board.dataset.wgColumns = columns ? String(columns) : '';
    layout();
  }

  function layout() {
    if (!board) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const st = (data && data.state) || {};
    const columns = Math.max(0, Math.min(8, Number(st.columns) || 0));
    const gap = Math.max(4, Math.min(40, Number(st.gap) || 14));
    // Сетка: делим правое поле на columns колонок и раскладываем по порядку.
    // Высоту ряда считаем по самому высокому виджету в нём: большой виджет
    // (188 px) выше обычной карточки, и при шаге DEFAULT_H следующая строка
    // наезжала бы на него. Если строки не помещаются по высоте — добавляем
    // колонки левее, иначе clampRect прижимал нижние карточки к одному краю
    // и они накладывались друг на друга.
    const gridNodes = Array.from(board.querySelectorAll('.wg-float'));
    const gridH = id => (id === 'big' ? 188 : DEFAULT_H);
    const TOP = 86;
    const availH = Math.max(DEFAULT_H, vh - TOP - 12);
    const measure = cols => {
      const rows = [];
      gridNodes.forEach((node, i) => {
        const row = Math.floor(i / cols);
        rows[row] = Math.max(rows[row] || 0, gridH(node.dataset.wgId));
      });
      const total = rows.reduce((sum, h, i) => sum + h + (i ? gap : 0), 0);
      return { rows, total };
    };
    let gridCols = columns;
    if (gridCols) {
      let info = measure(gridCols);
      while (info.total > availH && gridCols < gridNodes.length) {
        gridCols += 1;
        info = measure(gridCols);
      }
      const tops = [];
      let y = TOP;
      info.rows.forEach((h, i) => { tops[i] = y; y += h + gap; });
      gridNodes.forEach((node, i) => {
        const id = node.dataset.wgId;
        const colW = Math.max(200, Math.floor(
          (vw - 48 - (gridCols - 1) * gap) / gridCols));
        const col = i % gridCols;
        const row = Math.floor(i / gridCols);
        const rect = clampRect({
          x: vw - (gridCols - col) * (colW + gap) + gap,
          y: tops[row] != null ? tops[row] : TOP,
          w: colW,
          h: gridH(id)
        }, vw, vh);
        node.style.left = rect.x + 'px';
        node.style.top = rect.y + 'px';
        node.style.width = rect.w + 'px';
        node.style.height = rect.h + 'px';
      });
      return;
    }
    board.querySelectorAll('.wg-float').forEach(node => {
      const id = node.dataset.wgId;
      const base = defaultSlot(id, vw, vh);
      const stored = Object.assign({}, base,
        (data && data.state && data.state.positions || {})[id] || {},
        localPos[id] || {});
      const size = Object.assign({ w: stored.w, h: stored.h },
        (data && data.state && data.state.sizes || {})[id] || {},
        localSize[id] || {});
      const rect = clampRect({ x: stored.x, y: stored.y, w: size.w, h: size.h }, vw, vh);
      node.style.left = rect.x + 'px';
      node.style.top = rect.y + 'px';
      node.style.width = rect.w + 'px';
      node.style.height = rect.h + 'px';
    });
  }

  function render() {
    if (!board || !data) return;
    const st = data.state || {};
    board.classList.toggle('hidden', st.enabled === false);
    if (st.enabled === false) {
      // Пустой board очищаем только один раз: повторный innerHTML='' каждые
      // 4 секунды заставлял WebKit перерисовывать весь фон рабочего стола.
      // На отдельной странице «Виджеты» класс hidden перекрыт её стилями,
      // поэтому вместо пустоты показываем подсказку; на главной доска
      // скрыта целиком и подсказка не видна.
      if (structural !== 'off') {
        structural = 'off';
        const off = document.createElement('div');
        off.className = 'wg-off-note';
        off.textContent = 'Виджеты выключены в настройках';
        board.replaceChildren(off);
      }
      return;
    }
    const sig = stateSignature(st);
    if (sig !== structural) {
      structural = sig;
      const items = st.items || [];
      const custom = {};
      (st.custom || []).forEach(c => { custom[c.id] = c; });
      const nodes = [];
      if (st.big !== false) nodes.push(buildNode('big', bigCard(data.metrics || {})));
      items.forEach(id => {
        let inner = '';
        if (id === 'clock') inner = clockCard();
        else if (id === 'weather') inner = weatherCard(data.weather);
        else if (id === 'media') inner = mediaCard(data);
        else if (id === 'notes') inner = notesCard(data);
        else if (id === 'ai') inner = aiCard(data);
        else if (id === 'battery') inner = batteryCard(data.metrics || {});
        else if (id === 'uptime') inner = uptimeCard(data.metrics || {});
        else if (id === 'calendar') inner = calendarCard();
        else if (custom[id]) inner = customCard(custom[id]);
        else inner = metricCard(id, data.metrics);
        if (inner) nodes.push(buildNode(id, inner));
      });
      board.replaceChildren(...nodes);
      bind();
      applyLayout(st);
      if (!nodes.length) {
        const empty = document.createElement('div');
        empty.className = 'wg-float wg-float-empty';
        empty.innerHTML = '<div class="wg-card wg-empty">Виджеты выключены в настройках</div>';
        board.replaceChildren(empty);
        applyLayout(st);
      }
    } else {
      applyLayout(st);
    }
    updateValues();
  }

  function setText(sel, value) {
    board.querySelectorAll(sel).forEach(el => {
      if (el.textContent !== String(value)) el.textContent = String(value);
    });
  }

  function updateValues() {
    if (!board || !data) return;
    const m = data.metrics || {};
    const w = data.weather || {};
    const cpu = m.cpu || {};
    const ram = m.ram || {};
    const disk = m.disk || {};
    const net = m.network || {};
    const load = m.load || {};
    const media = m.media || {};
    const ai = m.ai || {};

    setText('[data-wg="cpu"]', Math.round(cpu.percent || 0));
    setText('[data-wg="ram-used"]', fmtBytes(ram.used));
    setText('[data-wg="ram-pct"]', Math.round(ram.percent || 0));
    setText('[data-wg="swap"]', fmtBytes(ram.swap_used) + ' / ' + fmtBytes(ram.swap_total));
    setText('[data-wg="disk-free"]', fmtBytes(disk.free));
    setText('[data-wg="disk-used"]', fmtBytes(disk.used));
    setText('[data-wg="disk-pct"]', disk.percent || 0);
    setText('[data-wg="net-down"]', fmtSpeed(net.down));
    setText('[data-wg="net-up"]', fmtSpeed(net.up));
    setText('[data-wg="net-ip"]', net.lan || '—');
    setText('[data-wg="load1"]', (load['1'] || 0).toFixed(2));
    setText('[data-wg="load5"]', load['5'] || 0);
    setText('[data-wg="load15"]', load['15'] || 0);
    const battery = m.battery || {};
    setText('[data-wg="battery"]', Math.round(battery.percent || 0));
    setText('[data-wg="battery-status"]', batteryStatusText(battery.status) ||
      (battery.present ? '' : 'нет батареи'));
    setText('[data-wg="uptime"]', fmtUptime(m.uptime));
    setText('[data-wg="hostname"]', m.hostname || '');
    const batteryBars = board.querySelectorAll('[data-wg-bar="battery"] i');
    batteryBars.forEach(el => {
      const pct = Math.max(0, Math.min(100, Math.round(battery.percent || 0)));
      el.style.width = pct + '%';
      // Подсветка «низкий заряд» должна включаться и после того, как
      // заряд опустился ниже порога, а не только при первой отрисовке.
      const wrap = el.parentElement;
      if (wrap) wrap.classList.toggle('warn', pct <= 20);
    });
    // Календарь на полночь: перерисовываем раз в сутки, иначе «сегодня»
    // остаётся на вчерашнем числе.
    const todayKey = new Date().toDateString();
    if (todayKey !== updateValues._day) {
      updateValues._day = todayKey;
      structural = '';
    }
    setText('[data-wg="weather-temp"]', w.ok === false || w.temperature == null ? '—' : Math.round(w.temperature) + '°');
    setText('[data-wg="weather-meta"]', (w.label || '') + ' · ощущается ' + (w.feels == null ? '—' : Math.round(w.feels) + '°'));
    setText('[data-wg="weather-humidity"]', 'Влажность ' + (w.humidity == null ? '—' : w.humidity + '%'));
    setText('[data-wg="weather-wind"]', 'ветер ' + (w.wind == null ? '—' : Math.round(w.wind) + ' км/ч'));
    setText('[data-wg="media-title"]', media.title || 'Ничего не играет');
    setText('[data-wg="media-sub"]', media.playing ? (media.paused ? 'Пауза' : 'Играет') : 'Медиа не запущено');
    setText('[data-wg="notes"]', (m.notes || {}).count || 0);
    setText('[data-wg="ai-state"]', ai.running ? 'Готов' : 'Выключен');
    setText('[data-wg="ai-model"]', (ai.model || 'модель не выбрана') + (ai.port ? ' · порт ' + ai.port : ''));
    board.querySelectorAll('[data-wg-dot]').forEach(el => el.classList.toggle('on', !!ai.running));

    const bars = {
      cpu: Math.round(cpu.percent || 0),
      ram: Math.round(ram.percent || 0),
      disk: Math.round(disk.percent || 0),
      load: Math.min(100, Math.round((load['1'] || 0) * 100 / Math.max(1, cpu.count || 1))),
      net: Math.min(100, (net.down || 0) / 125000)
    };
    Object.keys(bars).forEach(key => {
      board.querySelectorAll('[data-wg-bar="' + key + '"] i').forEach(el => {
        el.style.width = Math.max(0, Math.min(100, bars[key])) + '%';
        // Для CPU/RAM/диска/загрузки «плохо» — высокое значение; сеть
        // предупреждением не подсвечиваем (как и при первой отрисовке).
        const wrap = el.parentElement;
        if (wrap && key !== 'net') {
          wrap.classList.toggle('warn', bars[key] >= 85);
        }
      });
    });

    // Иконка play/pause в карточке медиа.
    const toggle = board.querySelector('[data-media-toggle]');
    if (toggle) {
      const wantPause = !!(media.playing && !media.paused);
      const html = ico(wantPause ? 'pause' : 'play');
      if (toggle.dataset.playing !== String(wantPause)) {
        toggle.dataset.playing = String(wantPause);
        toggle.innerHTML = html;
      }
    }
  }

  function bind() {
    if (!board) return;
    const toggle = board.querySelector('[data-media-toggle]');
    if (toggle) toggle.addEventListener('click', e => {
      e.stopPropagation();
      postJson('/api/media/player-command', { action: 'toggle' }).then(refresh).catch(() => {});
    });
    const open = board.querySelector('[data-media-open]');
    if (open) open.addEventListener('click', e => {
      if (e.target.closest('[data-media-toggle]')) return;
      if (!bridge({ t: 'miniplayer', action: 'open' })) {
        postJson('/api/open', { app: 'media' }).catch(() => {});
      }
    });
    const notes = board.querySelector('[data-notes-open]');
    if (notes) notes.addEventListener('click', () => bridge({ t: 'open', app: 'notes' }));

    board.querySelectorAll('[data-custom-id]').forEach(card => {
      const link = card.dataset.customLink || '';
      if (!link) return;
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => {
        if (link.startsWith('app:')) bridge({ t: 'open', app: link.slice(4) });
        else if (link.startsWith('http://') || link.startsWith('https://')) window.open(link, '_blank');
        else bridge({ t: 'open', app: link });
      });
    });

    // Перетаскивание и ресайз доступны только при включённом «свободном
    // размещении» (widgets.floating). Иначе карточки зафиксированы.
    const floating = !data || !data.state || data.state.floating !== false;
    if (floating) board.querySelectorAll('.wg-float').forEach(node => {
      node.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        if (e.target.closest('button,a,input,.wg-resize')) return;
        startDrag(e, node, false);
      });
    });
    if (floating) board.querySelectorAll('.wg-resize').forEach(handle => {
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        startDrag(e, handle.closest('.wg-float'), true);
      });
    });
  }

  function startDrag(event, node, resizing) {
    const rect = node.getBoundingClientRect();
    dragState = {
      node, resizing, id: node.dataset.wgId,
      startX: event.clientX, startY: event.clientY,
      rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
    };
    node.classList.add(resizing ? 'resizing' : 'dragging');
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag, { once: true });
    event.preventDefault();
  }

  function onDragMove(event) {
    if (!dragState) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    let rect = Object.assign({}, dragState.rect);
    if (dragState.resizing) {
      rect.w = dragState.rect.w + dx;
      rect.h = dragState.rect.h + dy;
    } else {
      rect.x = dragState.rect.x + dx;
      rect.y = dragState.rect.y + dy;
    }
    rect = clampRect(rect, vw, vh);
    dragState.rect = rect;
    dragState.startX = event.clientX;
    dragState.startY = event.clientY;
    dragState.node.style.left = rect.x + 'px';
    dragState.node.style.top = rect.y + 'px';
    dragState.node.style.width = rect.w + 'px';
    dragState.node.style.height = rect.h + 'px';
    localPos[dragState.id] = { x: rect.x, y: rect.y };
    localSize[dragState.id] = { w: rect.w, h: rect.h };
  }

  function endDrag() {
    if (!dragState) return;
    const node = dragState.node;
    node.classList.remove('dragging', 'resizing');
    dragState = null;
    window.removeEventListener('pointermove', onDragMove);
    scheduleSave();
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveLayout, 500);
  }

  async function saveLayout() {
    saveTimer = 0;
    if (!data || !data.state) return;
    const positions = Object.assign({}, data.state.positions || {}, localPos);
    const sizes = Object.assign({}, data.state.sizes || {}, localSize);
    data.state.positions = positions;
    data.state.sizes = sizes;
    try {
      await postJson('/api/widgets', { positions: positions, sizes: sizes });
    } catch (e) { /* offline */ }
  }

  function tick() {
    if (!board) return;
    const t = timeParts();
    board.querySelectorAll('[data-clock]').forEach(el => {
      if (el.textContent !== t.time) el.textContent = t.time;
    });
    board.querySelectorAll('[data-clock-date]').forEach(el => {
      if (el.textContent !== t.date) el.textContent = t.date;
    });
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      data = await api('/api/widgets');
      render();
    } catch (e) { /* offline */ }
    loading = false;
  }

  async function initWidgets(root) {
    board = typeof root === 'string' ? document.querySelector(root) : root;
    if (!board) return;
    await refresh();
    setInterval(refresh, 4000);
    setInterval(tick, 1000);
    window.addEventListener('resize', layout);
  }

  window.InfinityWidgets = {
    init: initWidgets,
    refresh: refresh,
    saveLayout: saveLayout
  };
})();
