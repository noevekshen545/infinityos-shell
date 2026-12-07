/* Центр управления Infinity OS */
(function () {
  const state = {
    cfg: null,
    apps: [],
    kb: null,
    hk: null,
    audio: null,
    net: null,
    info: null,
    wallpapers: [],
    theme: 'light',
    accent: '#8a7ae0',
    wallpaper: '',
    layouts: [],
    appUpdates: { updates: [], dirs: [] },
    time: null, power: null, printers: null, bluetooth: null, clipboard: null,
    speechGlobal: null,
    storage: null, updates: null, defaults: null,
    appearanceThemes: null, display: null, image: null, extensions: null,
    custom: null,
    hermesUpdate: null, hermesUpdateCheck: null,
    popover: null,
    a11y: null,
    deTools: null,
    shojiwm: null, shader: null,
    flatpak: null, flatpakSelected: '', flatpakOverrides: null,
    osk: null,
    loaded: {}
  };

  const NAV_ICONS = {
    appearance: 'palette', dock: 'monitor', windows: 'grid', keyboard: 'keyboard',
    speech: 'headphones', ai: 'robot', media: 'playCircle',
    sound: 'volume', network: 'wifi', hotkeys: 'keyboard', apps: 'layers', about: 'info',
    time: 'clock', power: 'battery', devices: 'wifi', storage: 'database', defaults: 'grid',
    display: 'monitor', extensions: 'sparkles', widgets: 'grid', desktop: 'monitor',
    knowledge: 'database', hypr: 'sliders', custom: 'code', uiref: 'code',
    icoSessions: 'layers', 'appearance-hub': 'palette', popovers: 'layers',
    a11y: 'user', detools: 'sliders', shojiwm: 'layers', flatpak: 'layers'
  };
  const HEAD_ICONS = {
    icoPalette: 'palette', icoAccent: 'sliders', icoSliders: 'sliders', icoImage: 'image',
    icoDock: 'monitor', icoSize: 'sliders', icoEye: 'monitor', icoClock: 'clock',
    icoPin: 'pin', icoWindows: 'grid', icoGaps: 'sliders', icoRound: 'grid',
    icoKeyboard: 'keyboard', icoSwap: 'refresh', icoDevices: 'keyboard',
    icoVolume: 'volume', icoSpeaker: 'headphones', icoNet: 'globe', icoWifi: 'wifi',
    icoHost: 'home', icoKbd: 'keyboard', icoList: 'menu', icoModules: 'layers',
    icoHome: 'home', icoInfo: 'info', icoRefresh: 'refresh', icoPower: 'power',
    icoUpdates: 'refresh', icoTime: 'clock', icoLocale: 'globe', icoEnergy: 'battery',
    icoPrint: 'grid', icoBt: 'wifi', icoClip: 'clipboard', icoStorage: 'database', icoClean: 'trash',
    icoSysUpdates: 'refresh', icoDefaults: 'sliders',
    icoTts: 'volume', icoStt: 'headphones', icoSpeechGlobal: 'mic', icoAi: 'robot', icoAiParams: 'sliders',
    icoAiMem: 'database', icoAiServer: 'globe', icoAiGpu: 'cpu',
    icoAiSampling: 'sliders', icoAiHelp: 'sparkles',
    icoAiCore: 'cpu', icoAiEngine: 'terminal', icoMcp: 'link', icoGtk: 'gear',
    icoMediaGfx: 'playCircle', icoMediaTools: 'sliders',
    icoIconPack: 'image', icoCursor: 'palette', icoSlideshow: 'image',
    icoDisplays: 'monitor', icoExtensions: 'sparkles',
    icoWidgets: 'grid', icoWeather: 'cloud', icoWidgetList: 'layers', icoMusic: 'music',
    icoWinButtons: 'sliders', icoDesktop: 'monitor', icoDesktopWall: 'image',
    icoWidgetCustom: 'layers', icoHypr: 'sliders', icoHyprRaw: 'code',
    icoWinColors: 'palette', icoWindowStyle: 'code',
    icoKbQdrant: 'database', icoKbModel: 'robot', icoKbSearch: 'search',
    icoDockLook: 'palette', icoDockLayout: 'grid',
    icoRightButtons: 'sliders', icoCustomCode: 'code', icoCustomDocs: 'info',
    icoAppUi: 'layers', icoHermesUpdate: 'refresh',
    icoHubSummary: 'info', icoHubTheme: 'palette', icoHubDock: 'monitor',
    icoHubWindows: 'grid', icoHubPopovers: 'layers', icoHubDesktop: 'monitor',
    icoHubEffects: 'sparkles', icoHubCustom: 'code', icoHubUiref: 'code',
    icoPopPreview: 'layers', icoPopShape: 'sliders', icoPopColors: 'palette',
    icoPopTabs: 'grid', icoPopMotion: 'sparkles',
    icoA11yReader: 'volume', icoA11yVisual: 'eye',
    icoDePrint: 'grid', icoDeUsers: 'user', icoDeDisks: 'database',
    icoDeNetwork: 'globe', icoDePower: 'battery', icoDeServices: 'layers',
    icoDeLogs: 'terminal',
    icoShojiStatus: 'info', icoShojiWindows: 'grid',
    icoShojiGreeter: 'user', icoShojiShader: 'code',
    icoShojiFrame: 'layers', icoShojiEffects: 'sparkles',
    icoShojiKeys: 'keyboard', icoOsk: 'keyboard',
    icoFlatpak: 'layers', icoFlatpakPerms: 'sliders', icoFlatpakRaw: 'code',
    icoConfigIO: 'database',
    icoScenario: 'power',
    icoAutoLook: 'sun'
  };
  const POPOVER_DEFAULTS = {
    radius: 18, bg: '', bg2: '', gradient: false, gradient_angle: 135,
    opacity: 94, border: 1, border_color: '', shadow: true,
    shadow_range: 30, shadow_opacity: 35, padding: 14, gap: 10,
    text_color: '', muted_color: '', accent: '', blur: true, blur_strength: 18,
    scale: 100, offset: 8, animation: 'jelly', animation_ms: 180,
    tab_style: 'pills', tab_icons: true, show_tabs: true, show_titles: true,
    density: 'comfortable'
  };
  const POPOVER_PRESETS = {
    glass: {
      radius: 18, bg: '#151b23', bg2: '#1d2633', gradient: false, opacity: 86,
      border: 1, border_color: '#2e3a4b', shadow: true, shadow_range: 34,
      shadow_opacity: 38, padding: 14, gap: 10, text_color: '#eef2f8',
      muted_color: '#9aa8bb', accent: '#8a7ae0', blur: true, blur_strength: 24,
      tab_style: 'pills', tab_icons: true, show_tabs: true, show_titles: true,
      density: 'comfortable', animation: 'jelly', animation_ms: 180,
      scale: 100, offset: 8
    },
    midnight: {
      radius: 20, bg: '#0b1020', bg2: '#171d33', gradient: true, gradient_angle: 145,
      opacity: 98, border: 1, border_color: '#2b3a66', shadow: true,
      shadow_range: 42, shadow_opacity: 48, padding: 16, gap: 12,
      text_color: '#e8eefc', muted_color: '#93a4c9', accent: '#7c8cff',
      blur: true, blur_strength: 20, tab_style: 'segmented', tab_icons: true,
      show_tabs: true, show_titles: true, density: 'comfortable',
      animation: 'fade', animation_ms: 160, scale: 100, offset: 10
    },
    light: {
      radius: 18, bg: '#ffffff', bg2: '#f3f4f6', gradient: false, opacity: 97,
      border: 1, border_color: '#d7dbe3', shadow: true, shadow_range: 28,
      shadow_opacity: 24, padding: 14, gap: 10, text_color: '#1a1d24',
      muted_color: '#6b7280', accent: '#4f46e5', blur: false, blur_strength: 0,
      tab_style: 'pills', tab_icons: true, show_tabs: true, show_titles: true,
      density: 'comfortable', animation: 'jelly', animation_ms: 180,
      scale: 100, offset: 8
    },
    neon: {
      radius: 14, bg: '#0a0f1a', bg2: '#15102e', gradient: true, gradient_angle: 160,
      opacity: 93, border: 2, border_color: '#37e6c8', shadow: true,
      shadow_range: 38, shadow_opacity: 52, padding: 14, gap: 10,
      text_color: '#eafffb', muted_color: '#7dd3c7', accent: '#37e6c8',
      blur: true, blur_strength: 28, tab_style: 'underline', tab_icons: true,
      show_tabs: true, show_titles: true, density: 'comfortable',
      animation: 'scale', animation_ms: 160, scale: 100, offset: 8
    },
    minimal: {
      radius: 12, bg: '', bg2: '', gradient: false, opacity: 100, border: 0,
      border_color: '', shadow: false, shadow_range: 0, shadow_opacity: 0,
      padding: 12, gap: 8, text_color: '', muted_color: '', accent: '',
      blur: false, blur_strength: 0, tab_style: 'underline', tab_icons: true,
      show_tabs: true, show_titles: false, density: 'compact',
      animation: 'fade', animation_ms: 160, scale: 96, offset: 6
    }
  };
  // Правые кнопки дока: id совпадают с panel.html (panel.right_order и
  // panel.right_hidden). Порядок массива — стандартный, пользователь меняет
  // его стрелками; незнакомые id игнорируются, новые кнопки добавляются в
  // конец на стороне дока.
  const DOCK_RIGHT_BUTTONS = [
    ['player', 'Мини-плеер'],
    ['restore', 'Вернуть свёрнутые'],
    ['widgets', 'Виджеты'],
    ['ai', 'AI'],
    ['tray', 'Системный трей'],
    ['clip', 'Буфер обмена'],
    ['battery', 'Батарея'],
    ['rec', 'Запись экрана'],
    ['wifi', 'Wi-Fi'],
    ['bluetooth', 'Bluetooth'],
    ['bell', 'Уведомления'],
    ['volume', 'Громкость'],
    ['clock', 'Часы'],
    ['power', 'Питание']
  ];
  // Текущее состояние редактора правых кнопок (порядок + скрытые).
  let dockRightOrder = DOCK_RIGHT_BUTTONS.map(item => item[0]);
  let dockRightHidden = new Set();
  const MODULES = {
    notes: 'Заметки', media: 'Медиа', books: 'Книги', zim: 'ZIM',
    docker: 'Docker', agent: 'Агент', snapshots: 'Снимки системы',
    store: 'Магазин приложений', files: 'Файлы'
  };
  const ACCENTS = [
    '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b',
    '#10b981', '#14b8a6', '#3b82f6', '#06b6d4', '#a855f7', '#64748b'
  ];
  const BUILTIN_HOTKEYS = [
    ['Super + Return', 'Терминал'],
    ['Super + D, Super + Space', 'Меню приложений'],
    ['Super + K, Alt + Space', 'Панель запуска (KRunner)'],
    ['Super + Shift + D', 'Лаунчер fuzzel'],
    ['Super + N', 'Заметки'],
    ['Super + M', 'Медиа'],
    ['Super + Shift + A', 'Агент'],
    ['Super + Alt + A', 'Мини-агент'],
    ['Super + Alt + N', 'Быстрая заметка'],
    ['Super + Q', 'Закрыть окно'],
    ['Super + Shift + E', 'Выйти из сеанса'],
    ['Super + F', 'Полный экран'],
    ['Super + V', 'Плавающее окно'],
    ['Super + P', 'Псевдо-тайлинг'],
    ['Super + J', 'Изменить разбиение'],
    ['Super + 1…5', 'Переключение рабочего стола'],
    ['Super + Shift + 1…5', 'Переместить окно на стол'],
    ['Super + I', 'Установщик (live-сессия)'],
    ['XF86Audio*', 'Громкость и выключение звука']
  ];

  const NA = { strings: {}, nums: {} };

  function setState(id, text, kind) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || '';
    el.style.color = kind === 'error' ? 'var(--red)' : kind === 'muted' ? 'var(--text3)' : 'var(--green)';
  }

  function fillIcons() {
    $$('.nav-item').forEach(el => {
      const span = el.querySelector('.i');
      if (span) span.innerHTML = ico(NAV_ICONS[el.dataset.view] || 'gear');
    });
    Object.keys(HEAD_ICONS).forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = ico(HEAD_ICONS[id]);
    });
    const themeBtn = $('#themeBtn');
    if (themeBtn) themeBtn.innerHTML = ico('palette');
  }

  function toastError(err) {
    toast((err && err.message) ? err.message : 'Не удалось применить настройку');
  }

  function applyThemeUi(id) {
    state.theme = id;
    applyTheme(id);
    $$('#themes .th').forEach(el => el.classList.toggle('active', el.dataset.theme === id));
    const item = THEMES.find(t => t.id === id);
    const line = $('#statusLine');
    if (line) line.textContent = 'Тема: ' + (item ? item.label : id);
  }

  function previewAppearance() {
    applyAppearance({
      appearance: {
        accent: state.accent,
        radius: parseInt($('#radius').value, 10),
        glass: parseInt($('#glass').value, 10),
        scale: parseInt($('#scale').value, 10),
        animations: $('#anim').checked,
        icons: $('#iconStyle .active') ? $('#iconStyle .active').dataset.icons : 'color'
      }
    });
  }

  // ---------- внешний вид ----------
  function renderAppearance() {
    state.theme = state.cfg.theme || 'light';
    state.accent = (state.cfg.appearance && state.cfg.appearance.accent) || '#6366f1';
    state.wallpaper = (state.cfg.appearance && state.cfg.appearance.wallpaper) || '';
    applyThemeUi(state.theme);

    $('#themes').innerHTML = THEMES.map(t =>
      `<button class="th${t.id === state.theme ? ' active' : ''}" data-theme="${t.id}">
        <span class="sw" style="background:${t.sw}"></span><span>${t.label}</span>
      </button>`).join('');
    $('#themes').addEventListener('click', e => {
      const btn = e.target.closest('[data-theme]');
      if (!btn) return;
      state.theme = btn.dataset.theme;
      applyThemeUi(state.theme);
      previewAppearance();
    });

    $('#swatches').innerHTML = ACCENTS.map(color =>
      `<button class="swatch${color.toLowerCase() === state.accent.toLowerCase() ? ' active' : ''}"
        data-accent="${color}" style="background:${color}" title="${color}"></button>`).join('') +
      `<label class="swatch" style="background:linear-gradient(135deg,#f97316,#a855f7)" title="Свой цвет">
        <input type="color" id="accentCustom" value="${esc(state.accent)}"></label>`;
    $('#swatches').addEventListener('click', e => {
      const btn = e.target.closest('[data-accent]');
      if (!btn) return;
      state.accent = btn.dataset.accent;
      markAccent();
      previewAppearance();
    });
    const custom = $('#accentCustom');
    if (custom) custom.addEventListener('input', () => {
      state.accent = custom.value;
      markAccent();
      previewAppearance();
    });

    const look = state.cfg.appearance || {};
    setRange('radius', look.radius != null ? look.radius : 14);
    setRange('glass', look.glass != null ? look.glass : 72);
    setRange('scale', look.scale != null ? look.scale : 100);
    $('#anim').checked = look.animations !== false;
    $$('#iconStyle button').forEach(el =>
      el.classList.toggle('active', el.dataset.icons === (look.icons || 'color')));
    const autoTheme = $('#autoTheme');
    if (autoTheme) autoTheme.checked = !!look.auto_theme;
    const accentWall = $('#accentWall');
    if (accentWall) accentWall.checked = !!look.accent_from_wallpaper;
    if ($('#lightHour')) $('#lightHour').value = look.light_hour == null ? 7 : look.light_hour;
    if ($('#darkHour')) $('#darkHour').value = look.dark_hour == null ? 19 : look.dark_hour;
    const eqBox = $('#dockEqualizer');
    if (eqBox) eqBox.checked = look.dock_equalizer === true;
    const packFiles = $('#iconPackFiles');
    if (packFiles) packFiles.checked = look.icon_pack_files !== false;
    previewAppearance();
    loadWallpapers();
    loadImageConfig();
    loadAppearanceThemes();
  }

  function markAccent() {
    $$('#swatches .swatch[data-accent]').forEach(el =>
      el.classList.toggle('active', el.dataset.accent.toLowerCase() === state.accent.toLowerCase()));
    const custom = $('#accentCustom');
    if (custom) custom.value = state.accent;
  }

  // Ползунок рисует пройденную часть через CSS-переменную --p. Без этого
  // нативная дорожка WebKit выглядит плоской и не показывает текущее
  // значение. Функция безопасна для range без min/max.
  function paintRange(input) {
    if (!input || input.type !== 'range') return;
    const min = parseFloat(input.min);
    const max = parseFloat(input.max);
    const value = parseFloat(input.value);
    let pct = 50;
    if (isFinite(min) && isFinite(max) && max > min && isFinite(value)) {
      pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    }
    input.style.setProperty('--p', pct.toFixed(2) + '%');
  }

  function paintAllRanges(root) {
    try {
      (root || document).querySelectorAll('input[type=range]').forEach(paintRange);
    } catch (e) { /* ignore */ }
  }

  function setRange(id, value) {
    const input = $('#' + id);
    if (input) {
      input.value = String(value);
      paintRange(input);
    }
    const out = $('#' + id + 'Val');
    if (out) out.textContent = String(value);
  }

  async function loadWallpapers() {
    try {
      const data = await api('/api/wallpapers');
      state.wallpapers = data.items || [];
      if (!state.wallpaper && data.current) state.wallpaper = data.current;
      renderWallpapers();
    } catch (e) { /* ignore */ }
  }

  function renderWorkspaceWalls() {
    const box = $('#workspaceWalls');
    if (!box) return;
    const map = (state.cfg.home && state.cfg.home.workspace_wallpapers) || {};
    state.workspaceWalls = Object.assign({}, map);
    const options = '<option value="">Базовые обои</option>' +
      (state.wallpapers || []).map(item =>
        `<option value="${esc(item.path)}">${esc(item.name)}</option>`).join('');
    box.innerHTML = [1, 2, 3, 4].map(n =>
      `<div class="row"><span>Рабочий стол ${n}</span>
        <select class="field" data-ws="${n}" style="width:240px">${options}</select>
      </div>`).join('');
    box.querySelectorAll('select[data-ws]').forEach(sel => {
      sel.value = map[sel.dataset.ws] || '';
      sel.addEventListener('change', () => {
        if (sel.value) state.workspaceWalls[sel.dataset.ws] = sel.value;
        else delete state.workspaceWalls[sel.dataset.ws];
      });
    });
  }

  function renderWallpapers() {
    const box = $('#wallpapers');
    if (!box) return;
    if (!state.wallpapers.length) {
      box.innerHTML = '<div class="hint">Изображения не найдены. Поместите обои в ~/Pictures/Wallpapers.</div>';
      return;
    }
    box.innerHTML = state.wallpapers.map(item =>
      `<button class="wall${item.path === state.wallpaper ? ' active' : ''}" data-path="${esc(item.path)}" title="${esc(item.name)}">
        <img src="${esc(item.url)}" alt="" loading="lazy">
        <span class="wname">${esc(item.name)}</span>
      </button>`).join('');
    renderWorkspaceWalls();
    box.onclick = async e => {
      const btn = e.target.closest('[data-path]');
      if (!btn) return;
      const path = btn.dataset.path;
      try {
        const res = await postJson('/api/wallpaper', { path });
        if (!res.ok) throw new Error('не удалось применить обои');
        state.wallpaper = path;
        $$('#wallpapers .wall').forEach(el => el.classList.toggle('active', el.dataset.path === path));
        setState('stateAppearance', 'Обои применены');
      } catch (err) { toastError(err); }
    };
  }

  async function saveAppearance() {
    const look = {
      accent: state.accent,
      radius: parseInt($('#radius').value, 10),
      glass: parseInt($('#glass').value, 10),
      scale: parseInt($('#scale').value, 10),
      animations: $('#anim').checked,
      dock_equalizer: $('#dockEqualizer') ? $('#dockEqualizer').checked : false,
      icon_pack_files: $('#iconPackFiles') ? $('#iconPackFiles').checked : true,
      icons: $('#iconStyle .active') ? $('#iconStyle .active').dataset.icons : 'color',
      wallpaper: state.wallpaper,
      auto_theme: $('#autoTheme') ? $('#autoTheme').checked : false,
      accent_from_wallpaper: $('#accentWall') ? $('#accentWall').checked : false,
      light_hour: Number(($('#lightHour') || {}).value || 7),
      dark_hour: Number(($('#darkHour') || {}).value || 19)
    };
    try {
      await postJson('/api/config', { theme: state.theme, appearance: look,
        home: { workspace_wallpapers: state.workspaceWalls || {} } });
      await postJson('/api/appearance/auto', {
        auto_theme: look.auto_theme,
        accent_from_wallpaper: look.accent_from_wallpaper,
        light_hour: look.light_hour,
        dark_hour: look.dark_hour,
        apply: true
      });
      await postJson('/api/settings/reload', {});
      state.cfg.theme = state.theme;
      state.cfg.appearance = Object.assign({}, state.cfg.appearance, look);
      setState('stateAppearance', 'Сохранено и применено');
      toast('Оформление сохранено');
    } catch (err) { setState('stateAppearance', 'Ошибка сохранения', 'error'); toastError(err); }
  }

  // ---------- изображение, слайд-шоу ----------
  async function loadImageConfig() {
    try {
      const data = await api('/api/system/image');
      state.image = data || {};
      const mode = $('#wallpaperMode');
      if (mode) {
        const modes = data.modes || [];
        mode.innerHTML = modes.map(m =>
          `<option value="${esc(m.id)}"${m.id === data.mode ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
      }
      const show = data.slideshow || {};
      if ($('#slideshowEnabled')) $('#slideshowEnabled').checked = !!show.enabled;
      if ($('#slideshowFolder')) $('#slideshowFolder').value = show.folder || '~/Pictures/Wallpapers';
      if ($('#slideshowInterval')) $('#slideshowInterval').value = show.interval || 300;
      if ($('#slideshowTransition')) $('#slideshowTransition').value = show.transition || 'fade';
      if ($('#slideshowShuffle')) $('#slideshowShuffle').checked = !!show.shuffle;
      if (Array.isArray(data.wallpapers) && data.wallpapers.length && !state.wallpapers.length) {
        state.wallpapers = data.wallpapers;
        if (!state.wallpaper && data.wallpaper) state.wallpaper = data.wallpaper;
        renderWallpapers();
      }
    } catch (e) { /* ignore */ }
  }

  async function saveImageConfig(patch) {
    try {
      const res = await postJson('/api/system/image', patch);
      if (res && res.ok === false) throw new Error(res.error || 'не удалось сохранить');
      if (res && res.image) state.image = res.image;
      setState('stateAppearance', 'Настройки изображения сохранены');
      return res;
    } catch (err) { setState('stateAppearance', 'Ошибка', 'error'); toastError(err); }
  }

  function bindImageSettings() {
    const mode = $('#wallpaperMode');
    if (mode) mode.addEventListener('change', () => saveImageConfig({ mode: mode.value }));
    const show = $('#slideshowEnabled');
    const folder = $('#slideshowFolder');
    const interval = $('#slideshowInterval');
    const transition = $('#slideshowTransition');
    const shuffle = $('#slideshowShuffle');
    const saveShow = () => saveImageConfig({
      slideshow: {
        enabled: !!(show && show.checked),
        folder: (folder && folder.value) || '',
        interval: parseInt((interval && interval.value) || 300, 10),
        transition: (transition && transition.value) || 'fade',
        transition_ms: 900,
        shuffle: !!(shuffle && shuffle.checked)
      }
    });
    if (show) show.addEventListener('change', saveShow);
    if (folder) folder.addEventListener('change', saveShow);
    if (interval) interval.addEventListener('change', saveShow);
    if (transition) transition.addEventListener('change', saveShow);
    if (shuffle) shuffle.addEventListener('change', saveShow);
  }

  // ---------- паки иконок и курсоров ----------
  async function loadAppearanceThemes() {
    try {
      const data = await api('/api/appearance/themes');
      state.appearanceThemes = data || {};
      const current = data.current || {};
      const icon = $('#iconTheme');
      if (icon) {
        icon.innerHTML = (data.icons || []).map(t =>
          `<option value="${esc(t.id)}"${t.id === current.icon ? ' selected' : ''}>${esc(t.name)}${t.user ? ' · пользовательская' : ''}</option>`).join('');
      }
      const cursor = $('#cursorTheme');
      if (cursor) {
        cursor.innerHTML = (data.cursors || []).map(t =>
          `<option value="${esc(t.id)}"${t.id === current.cursor ? ' selected' : ''}>${esc(t.name)}${t.user ? ' · пользовательская' : ''}</option>`).join('');
      }
      setRange('cursorSize', current.cursor_size || 24);
    } catch (e) { /* ignore */ }
  }

  async function applyThemePack(kind, stateId) {
    const name = kind === 'icon' ? $('#iconTheme').value : $('#cursorTheme').value;
    const body = { kind, name };
    if (kind === 'cursor') body.size = parseInt($('#cursorSize').value, 10);
    try {
      const res = await postJson('/api/appearance/theme', body);
      if (!res.ok) throw new Error(res.error || 'не удалось применить тему');
      state.appearanceThemes = res.themes || state.appearanceThemes;
      setState(stateId, kind === 'icon' ? 'Пакет иконок применён' : 'Курсор применён');
      toast(kind === 'icon' ? 'Пакет иконок применён' : 'Тема курсора применена');
    } catch (err) { setState(stateId, 'Ошибка', 'error'); toastError(err); }
  }

  async function uploadThemePack(kind, stateId, input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file, file.name);
    setState(stateId, 'Устанавливаю…');
    try {
      const res = await fetch('/api/appearance/theme/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'не удалось установить пакет');
      await loadAppearanceThemes();
      setState(stateId, 'Установлено: ' + (data.installed || 'тема'));
      toast('Пакет установлен');
    } catch (err) { setState(stateId, 'Ошибка', 'error'); toastError(err); }
    input.value = '';
  }

  async function downloadThemePack(kind, stateId, urlId) {
    const url = ($('#' + urlId) || {}).value || '';
    if (!url.trim()) { setState(stateId, 'Укажите ссылку', 'error'); return; }
    setState(stateId, 'Скачиваю…');
    try {
      const res = await postJson('/api/appearance/theme/download', { kind, url: url.trim() });
      if (!res.ok) throw new Error(res.error || 'не удалось скачать пакет');
      await loadAppearanceThemes();
      setState(stateId, 'Установлено: ' + (res.installed || 'тема'));
      toast('Пакет скачан и установлен');
    } catch (err) { setState(stateId, 'Ошибка', 'error'); toastError(err); }
  }

  function bindAppearanceThemes() {
    const iconApply = $('#applyIconTheme');
    if (iconApply) iconApply.addEventListener('click', () => applyThemePack('icon', 'stateIconTheme'));
    const cursorApply = $('#applyCursorTheme');
    if (cursorApply) cursorApply.addEventListener('click', () => applyThemePack('cursor', 'stateCursorTheme'));
    const iconFile = $('#iconThemeFile');
    if (iconFile) iconFile.addEventListener('change', () =>
      uploadThemePack('icon', 'stateIconTheme', iconFile));
    const cursorFile = $('#cursorThemeFile');
    if (cursorFile) cursorFile.addEventListener('change', () =>
      uploadThemePack('cursor', 'stateCursorTheme', cursorFile));
    const iconDown = $('#downloadIconTheme');
    if (iconDown) iconDown.addEventListener('click', () =>
      downloadThemePack('icon', 'stateIconTheme', 'iconThemeUrl'));
    const cursorDown = $('#downloadCursorTheme');
    if (cursorDown) cursorDown.addEventListener('click', () =>
      downloadThemePack('cursor', 'stateCursorTheme', 'cursorThemeUrl'));
    const size = $('#cursorSize');
    if (size) size.addEventListener('input', () => {
      const out = $('#cursorSizeVal');
      if (out) out.textContent = size.value;
    });
  }

  // ---------- дисплей ----------
  async function loadDisplay() {
    const box = $('#monitorList');
    if (!box) return;
    box.innerHTML = '<div class="hint">Читаю список мониторов…</div>';
    try {
      const data = await api('/api/system/display');
      state.display = data;
      if (!data.monitors || !data.monitors.length) {
        box.innerHTML = '<div class="hint">Мониторы не найдены. Проверьте подключение и обновите список.</div>';
        return;
      }
      box.innerHTML = data.monitors.map(m => {
        const modes = (m.modes || []).map(raw => {
          const value = String(raw);
          const label = value.replace(/Hz$/, ' Гц');
          return `<option value="${esc(value)}"${value === m.current ? ' selected' : ''}>${esc(label)}</option>`;
        }).join('');
        return `<div class="card" style="margin-bottom:12px">
          <div class="row"><b>${esc(m.name)}</b><span class="hint" style="flex:1">${esc(m.description)}${m.focused ? ' · активный' : ''}</span></div>
          <div class="row"><span>Разрешение и частота</span>
            <select class="field" data-mon="${esc(m.name)}" data-field="mode" style="width:260px">${modes}</select>
          </div>
          <div class="row"><span>Масштаб</span>
            <input class="field" type="number" min="0.5" max="4" step="0.05" value="${m.scale || 1}" data-mon="${esc(m.name)}" data-field="scale" style="width:110px">
          </div>
          <div class="row"><span>Поворот</span>
            <select class="field" data-mon="${esc(m.name)}" data-field="rotation" style="width:130px">
              <option value="0"${m.transform === 0 ? ' selected' : ''}>0°</option>
              <option value="90"${m.transform === 1 ? ' selected' : ''}>90°</option>
              <option value="180"${m.transform === 2 ? ' selected' : ''}>180°</option>
              <option value="270"${m.transform === 3 ? ' selected' : ''}>270°</option>
            </select>
          </div>
          <div class="row"><span>Положение X / Y</span>
            <input class="field" type="number" value="${m.x || 0}" data-mon="${esc(m.name)}" data-field="x" style="width:100px">
            <input class="field" type="number" value="${m.y || 0}" data-mon="${esc(m.name)}" data-field="y" style="width:100px">
          </div>
          <div class="row"><span>Монитор включён</span>
            <label class="switch"><input type="checkbox" data-mon="${esc(m.name)}" data-field="enabled"${m.disabled ? '' : ' checked'}><span></span></label>
          </div>
          <div class="row" style="justify-content:flex-start;padding-top:8px">
            <button class="btn primary" data-apply-mon="${esc(m.name)}">Применить</button>
          </div>
        </div>`;
      }).join('');
      box.querySelectorAll('[data-apply-mon]').forEach(btn => {
        btn.addEventListener('click', () => applyMonitor(btn.dataset.applyMon));
      });
    } catch (err) {
      box.innerHTML = '<div class="hint" style="color:var(--red)">' + esc(err.message) + '</div>';
    }
  }

  async function applyMonitor(name) {
    const get = field => {
      const el = document.querySelector(`[data-mon="${name}"][data-field="${field}"]`);
      return el ? el.value : '';
    };
    const enabledEl = document.querySelector(`[data-mon="${name}"][data-field="enabled"]`);
    const modeRaw = get('mode');
    const match = /^(\d+)x(\d+)@([\d.]+)/.exec(modeRaw || '');
    const body = {
      output: name,
      width: match ? parseInt(match[1], 10) : undefined,
      height: match ? parseInt(match[2], 10) : undefined,
      refresh: match ? parseFloat(match[3]) : undefined,
      scale: parseFloat(get('scale') || '1'),
      rotation: parseInt(get('rotation') || '0', 10),
      x: parseInt(get('x') || '0', 10),
      y: parseInt(get('y') || '0', 10),
      disabled: !(enabledEl && enabledEl.checked)
    };
    try {
      const res = await postJson('/api/system/display', body);
      if (!res.ok) throw new Error(res.error || 'не удалось применить настройки монитора');
      setState('stateDisplay', 'Применено: ' + name);
      toast('Настройки монитора применены');
      await loadDisplay();
    } catch (err) { setState('stateDisplay', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- расширения ----------
  async function loadExtensions() {
    const box = $('#extensionsBox');
    if (!box) return;
    box.innerHTML = '<div class="hint">Читаю список расширений…</div>';
    try {
      const data = await api('/api/extensions');
      state.extensions = data;
      const items = data.extensions || [];
      if (!items.length) {
        box.innerHTML = '<div class="hint">Расширений пока нет. Откройте менеджер расширений, чтобы создать первое.</div>';
        return;
      }
      box.innerHTML = items.map(item => `
        <div class="row" style="padding:8px 0;border-bottom:1px solid var(--border)">
          <span class="i" style="width:22px;height:22px">${ico(item.icon || 'sparkles')}</span>
          <div style="flex:1;min-width:0">
            <b>${esc(item.name)}</b>
            <div class="hint">${esc(item.description || 'Расширение Infinity OS')} · v${esc(item.version)}${item.has_python ? ' · Python' : ''}${item.has_ui ? ' · интерфейс' : ''}</div>
          </div>
          <label class="switch"><input type="checkbox" data-ext-toggle="${esc(item.id)}"${item.enabled ? ' checked' : ''}><span></span></label>
          <button class="btn" data-ext-open="${esc(item.id)}">Открыть</button>
        </div>`).join('');
      box.querySelectorAll('[data-ext-toggle]').forEach(input => {
        input.addEventListener('change', async () => {
          const id = input.dataset.extToggle;
          const action = input.checked ? 'enable' : 'disable';
          try {
            const res = await postJson('/api/extensions/' + encodeURIComponent(id) + '/' + action, {});
            if (res && res.ok === false) throw new Error(res.error || 'не удалось изменить состояние');
            setState('stateExtensions', input.checked ? 'Расширение включено' : 'Расширение отключено');
          } catch (err) { input.checked = !input.checked; setState('stateExtensions', 'Ошибка', 'error'); toastError(err); }
        });
      });
      box.querySelectorAll('[data-ext-open]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          postJson('/api/open', { app: 'ext:' + btn.dataset.extOpen }).catch(toastError);
        });
      });
    } catch (err) {
      box.innerHTML = '<div class="hint" style="color:var(--red)">' + esc(err.message) + '</div>';
    }
  }

  // ---------- док ----------
  function renderDock() {
    const panel = state.cfg.panel || {};
    markSeg('#panelMode', 'mode', panel.mode || 'dock');
    markSeg('#panelPos', 'pos', panel.position || 'bottom');
    markSeg('#dockLayout', 'layout', panel.dock_layout || 'classic');
    markSeg('#menuLayout', 'layout',
      (state.cfg.menu && state.cfg.menu.layout) || 'classic');
    const groupEl = $('#dockGroup');
    if (groupEl) groupEl.checked = panel.dock_group === true;
    setRange('dockHeight', panel.height != null ? panel.height : 62);
    setRange('dockWidth', panel.dock_width != null ? panel.dock_width : 920);
    $('#autohide').checked = panel.autohide === true && panel.autohide_set === true;
    const nowEl = $('#showNowPlaying');
    if (nowEl) nowEl.checked = panel.show_now_playing === true;
    $('#clock24').checked = panel.clock_24h !== false;
    $('#clockSec').checked = !!panel.show_seconds;
    const radiusEl = $('#dockRadius');
    if (radiusEl) setRange('dockRadius', panel.dock_radius != null ? panel.dock_radius : 22);
    const iconEl = $('#iconSize');
    if (iconEl) setRange('iconSize', panel.icon_size != null ? panel.icon_size : 48);
    const gapEl = $('#dockGap');
    if (gapEl) setRange('dockGap', panel.dock_gap != null ? panel.dock_gap : 6);
    const bgOnEl = $('#dockBgOn');
    if (bgOnEl) bgOnEl.checked = !!panel.dock_bg;
    const bgEl = $('#dockBg');
    if (bgEl && /^#[0-9a-fA-F]{6}$/.test(String(panel.dock_bg || ''))) bgEl.value = panel.dock_bg;
    const bg2El = $('#dockBg2');
    if (bg2El && /^#[0-9a-fA-F]{6}$/.test(String(panel.dock_bg2 || ''))) bg2El.value = panel.dock_bg2;
    const gradEl = $('#dockBgGradient');
    if (gradEl) gradEl.checked = panel.dock_grad === true;
    const gradAngleEl = $('#dockGradAngle');
    if (gradAngleEl) setRange('dockGradAngle', panel.dock_grad_angle != null ? panel.dock_grad_angle : 135);
    const opacityEl = $('#dockOpacity');
    if (opacityEl) setRange('dockOpacity', panel.dock_opacity != null ? panel.dock_opacity : 100);
    const textOn = $('#dockTextOn');
    const textColor = $('#dockTextColor');
    if (textOn) textOn.checked = /^#[0-9a-f]{6}$/i.test(String(panel.dock_text_color || ''));
    if (textColor && textOn && textOn.checked) textColor.value = panel.dock_text_color;
    const iconOn = $('#dockIconOn');
    const iconColor = $('#dockIconColor');
    if (iconOn) iconOn.checked = /^#[0-9a-f]{6}$/i.test(String(panel.dock_icon_color || ''));
    if (iconColor && iconOn && iconOn.checked) iconColor.value = panel.dock_icon_color;
    const panelGapEl = $('#panelGap');
    if (panelGapEl) setRange('panelGap', panel.panel_gap != null ? panel.panel_gap : 20);
    const islandGapEl = $('#islandGap');
    if (islandGapEl) setRange('islandGap', panel.island_gap != null ? panel.island_gap : 14);
    const labelsEl = $('#dockLabels');
    if (labelsEl) labelsEl.checked = panel.show_labels === true;
    const indEl = $('#dockIndicator');
    if (indEl) indEl.checked = panel.indicator !== false;
    const wbEl = $('#dockWidgetsBtn');
    if (wbEl) {
      const rightHidden = Array.isArray(panel.right_hidden) ? panel.right_hidden : [];
      wbEl.checked = panel.widgets_button !== false &&
        rightHidden.indexOf('widgets') === -1;
      // Второй способ управлять той же кнопкой — строка «Виджеты» в списке
      // правых кнопок. Синхронизируем оба контрола, чтобы они не спорили.
      if (!wbEl.dataset.syncBound) {
        wbEl.dataset.syncBound = '1';
        wbEl.addEventListener('change', () => {
          if (wbEl.checked) dockRightHidden.delete('widgets');
          else dockRightHidden.add('widgets');
          syncDockRightCfg();
          renderDockRightButtons();
        });
      }
    }
    const hiddenEl = $('#panelHidden');
    if (hiddenEl) hiddenEl.checked = panel.hidden === true;
    // Закреплённые дока — собственный список panel.pinned. home.pinned и
    // menu.pinned независимы: правка дока не трогает главную и меню.
    renderPicker('dockPins', Array.isArray(panel.pinned) ? panel.pinned : [], 'dock');
    renderDockRightButtons();
    ['dockHeight', 'dockWidth', 'dockRadius', 'iconSize', 'dockGap',
      'panelGap', 'islandGap', 'dockGradAngle', 'dockOpacity'].forEach(id => {
      const input = $('#' + id);
      const out = $('#' + id + 'Val');
      if (input && out && !input.dataset.rangeBound) {
        input.dataset.rangeBound = '1';
        input.addEventListener('input', () => { out.textContent = input.value; });
      }
    });
    $$('#panelMode button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#panelMode', 'mode', btn.dataset.mode)));
    $$('#panelPos button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#panelPos', 'pos', btn.dataset.pos)));
    $$('#dockLayout button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#dockLayout', 'layout', btn.dataset.layout)));
    $$('#menuLayout button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#menuLayout', 'layout', btn.dataset.layout)));
  }

  // Порядок/видимость правых кнопок дока. Источник — panel.right_order и
  // panel.right_hidden; пустой right_order означает стандартный порядок.
  // Незнакомые id отбрасываем, новые кнопки из panel.html добавляем в конец.
  function renderDockRightButtons() {
    const box = $('#dockRightButtons');
    if (!box) return;
    const panel = (state.cfg && state.cfg.panel) || {};
    const known = DOCK_RIGHT_BUTTONS.map(item => item[0]);
    const wanted = Array.isArray(panel.right_order) ? panel.right_order : [];
    const order = [];
    wanted.forEach(id => {
      if (known.indexOf(id) !== -1 && order.indexOf(id) === -1) order.push(id);
    });
    DOCK_RIGHT_BUTTONS.forEach(([id], index) => {
      if (order.indexOf(id) !== -1) return;
      const nextKnown = DOCK_RIGHT_BUTTONS.slice(index + 1)
        .map(item => item[0]).find(item => order.indexOf(item) !== -1);
      if (nextKnown) order.splice(order.indexOf(nextKnown), 0, id);
      else order.push(id);
    });
    const hidden = new Set(Array.isArray(panel.right_hidden) ? panel.right_hidden : []);
    // Старое поле widgets_button: false означает «кнопка виджетов скрыта».
    if (panel.widgets_button === false) hidden.add('widgets');
    dockRightOrder = order;
    dockRightHidden = hidden;
    const labels = {};
    DOCK_RIGHT_BUTTONS.forEach(item => { labels[item[0]] = item[1]; });
    box.innerHTML = order.map((id, index) => {
      const checked = hidden.has(id) ? '' : ' checked';
      return '<div class="row" data-right-id="' + esc(id) + '">' +
        '<label class="pick" style="flex:1;min-width:0">' +
          '<input type="checkbox" data-right-show="' + esc(id) + '"' + checked + '>' +
          '<span>' + esc(labels[id] || id) + '</span></label>' +
        '<span style="display:flex;gap:4px;flex-shrink:0">' +
          '<button class="btn" type="button" data-right-move="' + esc(id) + '" data-dir="-1"' +
            (index === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button class="btn" type="button" data-right-move="' + esc(id) + '" data-dir="1"' +
            (index === order.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '</span></div>';
    }).join('');
    box.querySelectorAll('[data-right-show]').forEach(input => {
      input.addEventListener('change', () => {
        const id = input.dataset.rightShow;
        if (input.checked) dockRightHidden.delete(id);
        else dockRightHidden.add(id);
        if (id === 'widgets') {
          const wb = $('#dockWidgetsBtn');
          if (wb) wb.checked = input.checked;
        }
        syncDockRightCfg();
      });
    });
    box.querySelectorAll('[data-right-move]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.rightMove;
        const from = dockRightOrder.indexOf(id);
        const to = from + parseInt(btn.dataset.dir, 10);
        if (from < 0 || to < 0 || to >= dockRightOrder.length) return;
        dockRightOrder.splice(from, 1);
        dockRightOrder.splice(to, 0, id);
        // Сохраняем порядок в локальной копии конфига, чтобы перерисовка
        // строк не откатила перемещение.
        syncDockRightCfg();
        renderDockRightButtons();
      });
    });
  }

  // Переносит текущее состояние строк в локальную копию panel. Нужно перед
  // перерисовкой строк и для синхронизации старого widgets_button.
  function syncDockRightCfg() {
    if (!state.cfg) return;
    state.cfg.panel = Object.assign({}, state.cfg.panel, {
      right_order: dockRightOrder.slice(),
      right_hidden: Array.from(dockRightHidden),
      widgets_button: !dockRightHidden.has('widgets')
    });
  }

  function markSeg(selector, key, value) {
    $$(selector + ' button').forEach(btn => btn.classList.toggle('active', btn.dataset[key] === value));
  }

  async function saveDock() {
    const bgOn = $('#dockBgOn');
    const gradOn = $('#dockBgGradient') && $('#dockBgGradient').checked;
    const pins = collectPicker('dock');
    const panel = {
      mode: ($('#panelMode .active') || {}).dataset ? $('#panelMode .active').dataset.mode : 'dock',
      position: ($('#panelPos .active') || {}).dataset ? $('#panelPos .active').dataset.pos : 'bottom',
      dock_layout: ($('#dockLayout .active') || {}).dataset ? $('#dockLayout .active').dataset.layout : 'classic',
      dock_group: $('#dockGroup').checked,
      island_gap: $('#islandGap') ? parseInt($('#islandGap').value, 10) : 14,
      height: parseInt($('#dockHeight').value, 10),
      dock_width: parseInt($('#dockWidth').value, 10),
      autohide: $('#autohide').checked,
      autohide_set: true,
      show_now_playing: $('#showNowPlaying') ? $('#showNowPlaying').checked : false,
      clock_24h: $('#clock24').checked,
      show_seconds: $('#clockSec').checked,
      pinned: pins,
      dock_radius: parseInt($('#dockRadius').value, 10),
      icon_size: parseInt($('#iconSize').value, 10),
      dock_gap: parseInt($('#dockGap').value, 10),
      panel_gap: $('#panelGap') ? parseInt($('#panelGap').value, 10) : 20,
      dock_bg: bgOn && bgOn.checked ? $('#dockBg').value : '',
      dock_bg2: bgOn && bgOn.checked && gradOn ? $('#dockBg2').value : '',
      dock_grad: !!(bgOn && bgOn.checked && gradOn),
      dock_grad_angle: $('#dockGradAngle') ? parseInt($('#dockGradAngle').value, 10) : 135,
      dock_opacity: parseInt($('#dockOpacity').value, 10),
      dock_text_color: ($('#dockTextOn') && $('#dockTextOn').checked && $('#dockTextColor'))
        ? $('#dockTextColor').value : '',
      dock_icon_color: ($('#dockIconOn') && $('#dockIconOn').checked && $('#dockIconColor'))
        ? $('#dockIconColor').value : '',
      show_labels: $('#dockLabels').checked,
      indicator: $('#dockIndicator').checked,
      widgets_button: !dockRightHidden.has('widgets'),
      hidden: $('#panelHidden') ? $('#panelHidden').checked : false,
      right_order: dockRightOrder.slice(),
      right_hidden: Array.from(dockRightHidden),
      pins_split: true
    };
    const menu = {
      layout: ($('#menuLayout .active') || {}).dataset
        ? $('#menuLayout .active').dataset.layout : 'classic'
    };
    try {
      // Пишем только panel/menu.layout: home.pinned и menu.pinned — независимые
      // списки, сохранение дока не должно их перезаписывать.
      await postJson('/api/config', { panel, menu });
      await postJson('/api/settings/reload', {});
      state.cfg.panel = Object.assign({}, state.cfg.panel, panel);
      state.cfg.menu = Object.assign({}, state.cfg.menu, menu);
      setState('stateDock', 'Применено');
      toast('Док и меню обновлены');
    } catch (err) { setState('stateDock', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- окна ----------
  async function pickWindowButtonIcon(name) {
    const map = { minimize: '#btnIconMin', maximize: '#btnIconMax', close: '#btnIconClose' };
    const input = $(map[name]);
    try {
      const res = await postJson('/api/file/pick', {
        title: 'Иконка кнопки окна', start: '~'
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'диалог недоступен');
      if (res.path && input) input.value = res.path;
    } catch (err) { toastError(err); }
  }

  async function renderWindows() {
    let data;
    try { data = await api('/api/system/windows'); } catch (e) { data = { config: {} }; }
    const cfg = data.config || {};
    // Старый режим «Бесконечное полотно» больше не предлагается. Если он
    // остался в профиле, показываем тайлинг — сохранение переведёт систему
    // на поддерживаемый режим.
    markSeg('#windowMode', 'mode', cfg.mode === 'canvas' ? 'tiling' : (cfg.mode || 'tiling'));
    setRange('gapsIn', cfg.gaps_in != null ? cfg.gaps_in : 4);
    setRange('gapsOut', cfg.gaps_out != null ? cfg.gaps_out : 8);
    setRange('border', cfg.border != null ? cfg.border : 2);
    setRange('rounding', cfg.rounding != null ? cfg.rounding : 12);
    $('#winBlur').checked = cfg.blur !== false;
    $('#csd').checked = !!cfg.csd;
    markSeg('#btnPosition', 'pos', cfg.buttons_position === 'left' ? 'left' : 'right');
    const order = Array.isArray(cfg.button_order) ? cfg.button_order : ['minimize', 'maximize', 'close'];
    const orderVal = order.join(',');
    const orderSel = $('#btnOrder');
    if (orderSel) {
      if (!Array.from(orderSel.options).some(o => o.value === orderVal)) {
        const opt = document.createElement('option');
        opt.value = orderVal;
        opt.textContent = order.map(n => ({ minimize: 'Свернуть', maximize: 'Развернуть', close: 'Закрыть' }[n] || n)).join(' · ');
        orderSel.appendChild(opt);
      }
      orderSel.value = orderVal;
    }
    const buttonIcons = cfg.button_icons && typeof cfg.button_icons === 'object'
      ? cfg.button_icons : {};
    const iconInputs = {
      minimize: $('#btnIconMin'), maximize: $('#btnIconMax'), close: $('#btnIconClose')
    };
    Object.keys(iconInputs).forEach(name => {
      if (iconInputs[name]) iconInputs[name].value = buttonIcons[name] || '';
    });
    $$('[data-btn-icon]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => pickWindowButtonIcon(btn.dataset.btnIcon));
    });
    $$('[data-btn-icon-clear]').forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        const map = { minimize: '#btnIconMin', maximize: '#btnIconMax', close: '#btnIconClose' };
        const input = $(map[btn.dataset.btnIconClear]);
        if (input) input.value = '';
      });
    });
    markSeg('#floatSize', 'size', cfg.float_size === 'percent' ? 'percent' : 'fit');
    setRange('floatScale', Math.round((cfg.float_scale != null ? cfg.float_scale : 0.62) * 100));
    const colorOf = (id, value, fallback) => {
      const el = $('#' + id);
      if (el) el.value = /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : fallback;
    };
    colorOf('borderActive', cfg.border_active, '#8a7ae0');
    colorOf('borderActive2', cfg.border_active2, '#5eead4');
    colorOf('borderInactive', cfg.border_inactive, '#3a3a52');
    $('#borderGradient').checked = !!cfg.border_gradient;
    setRange('borderAngle', cfg.border_angle != null ? cfg.border_angle : 45);
    setRange('winOpacity', Math.round((cfg.opacity != null ? cfg.opacity : 1) * 100));
    setRange('winOpacityInactive',
      Math.round((cfg.opacity_inactive != null ? cfg.opacity_inactive : 1) * 100));
    $('#winShadow').checked = cfg.shadow !== false;
    setRange('winShadowRange', cfg.shadow_range != null ? cfg.shadow_range : 26);
    setRange('winBlurSize', cfg.blur_size != null ? cfg.blur_size : 8);
    setRange('winBlurPasses', cfg.blur_passes != null ? cfg.blur_passes : 2);
    ['gapsIn', 'gapsOut', 'border', 'rounding', 'floatScale', 'borderAngle',
      'winOpacity', 'winOpacityInactive', 'winShadowRange', 'winBlurSize',
      'winBlurPasses'].forEach(id => {
      const input = $('#' + id);
      const out = $('#' + id + 'Val');
      if (input && out && !input.dataset.rangeBound) {
        input.dataset.rangeBound = '1';
        input.addEventListener('input', () => { out.textContent = input.value; });
      }
    });
    const resetColors = $('#resetWinColors');
    if (resetColors && !resetColors.dataset.bound) {
      resetColors.dataset.bound = '1';
      // custom=1 — цвета заданы пользователем; пусто — используются цвета
      // темы. Без этого флага первое сохранение окон навсегда фиксировало
      // бы цвета по умолчанию и ломало смену темы.
      resetColors.dataset.custom = /^#[0-9a-fA-F]{6}$/.test(
        String(cfg.border_active || '')) ? '1' : '';
      resetColors.addEventListener('click', () => {
        const box = $('#resetWinColors');
        if (box) {
          box.dataset.reset = '1';
          box.dataset.custom = '';
        }
        ['borderActive', 'borderActive2', 'borderInactive'].forEach(id => {
          const el = $('#' + id);
          if (el) el.value = '#8a7ae0';
        });
        $('#borderGradient').checked = false;
        setState('stateWindows', 'Цвета будут сброшены при применении');
      });
      // Если после сброса пользователь выбрал новый цвет, сброс отменяется:
      // иначе выбранный цвет молча потерялся бы при сохранении.
      ['borderActive', 'borderActive2', 'borderInactive'].forEach(id => {
        const el = $('#' + id);
        if (!el || el.dataset.bound) return;
        el.dataset.bound = '1';
        el.addEventListener('input', () => {
          const box = $('#resetWinColors');
          if (!box) return;
          box.dataset.custom = '1';
          delete box.dataset.reset;
        });
      });
    }
    $$('#windowMode button').forEach(btn =>
      btn.addEventListener('click', () => {
        markSeg('#windowMode', 'mode', btn.dataset.mode);
        updateWindowStyleCard();
      }));
    $$('#btnPosition button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#btnPosition', 'pos', btn.dataset.pos)));
    $$('#floatSize button').forEach(btn =>
      btn.addEventListener('click', () => markSeg('#floatSize', 'size', btn.dataset.size)));
    await renderWindowStyle();
  }

  async function saveWindows() {
    const active = $('#windowMode .active');
    const posBtn = $('#btnPosition .active');
    const sizeBtn = $('#floatSize .active');
    const orderSel = $('#btnOrder');
    const resetColors = $('#resetWinColors');
    const reset = resetColors && resetColors.dataset.reset === '1';
    const customColors = !reset && resetColors && resetColors.dataset.custom === '1';
    const data = {
      mode: active ? active.dataset.mode : 'tiling',
      gaps_in: parseInt($('#gapsIn').value, 10),
      gaps_out: parseInt($('#gapsOut').value, 10),
      border: parseInt($('#border').value, 10),
      rounding: parseInt($('#rounding').value, 10),
      blur: $('#winBlur').checked,
      csd: $('#csd').checked,
      buttons_position: posBtn ? posBtn.dataset.pos : 'right',
      button_order: orderSel ? orderSel.value.split(',') : ['minimize', 'maximize', 'close'],
      float_size: sizeBtn ? sizeBtn.dataset.size : 'fit',
      float_scale: (parseInt($('#floatScale').value, 10) || 62) / 100,
      border_active: customColors ? $('#borderActive').value : '',
      border_active2: customColors ? $('#borderActive2').value : '',
      border_inactive: customColors ? $('#borderInactive').value : '',
      border_gradient: reset ? false : $('#borderGradient').checked,
      border_angle: parseInt($('#borderAngle').value, 10) || 0,
      opacity: (parseInt($('#winOpacity').value, 10) || 100) / 100,
      opacity_inactive: (parseInt($('#winOpacityInactive').value, 10) || 100) / 100,
      shadow: $('#winShadow').checked,
      shadow_range: parseInt($('#winShadowRange').value, 10) || 0,
      blur_size: parseInt($('#winBlurSize').value, 10) || 0,
      blur_passes: parseInt($('#winBlurPasses').value, 10) || 0,
      button_icons: {
        minimize: ($('#btnIconMin') ? $('#btnIconMin').value : '').trim(),
        maximize: ($('#btnIconMax') ? $('#btnIconMax').value : '').trim(),
        close: ($('#btnIconClose') ? $('#btnIconClose').value : '').trim()
      }
    };
    try {
      const res = await postJson('/api/system/windows', data);
      if (!res.ok) throw new Error(res.error || 'оконный менеджер недоступен');
      if (resetColors) delete resetColors.dataset.reset;
      state.cfg.window = Object.assign({}, state.cfg.window, data);
      renderWindows();
      setState('stateWindows', 'Настройки окон применены');
      toast('Настройки окон применены');
    } catch (err) { setState('stateWindows', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- InfinityBars: стиль панели окон ----------
  // Карточка видна только в плавающем режиме: в тайлинге и «полотне» панели
  // заголовков нет. Файл необязательный — пока его нет, плагин рисует
  // заголовки значениями plugin:hyprbars:*.
  let windowStyleData = null;

  function currentWindowMode() {
    const active = $('#windowMode .active');
    return active ? active.dataset.mode : 'tiling';
  }

  function updateWindowStyleCard() {
    const card = $('#windowStyleCard');
    if (!card) return;
    // InfinityBars не входит в ISO и не поддерживается ShojiWM: не
    // показываем нерабочую карточку, иначе «Применить стиль» даёт ошибку.
    const plugin = !!(windowStyleData && windowStyleData.plugin);
    card.hidden = !plugin || currentWindowMode() !== 'floating';
  }

  async function renderWindowStyle(force) {
    try { windowStyleData = await api('/api/system/window-style'); }
    catch (e) { windowStyleData = null; }
    const data = windowStyleData || {};
    const area = $('#windowCss');
    // Текст в поле не перезаписываем при каждом обновлении вкладки: иначе
    // несохранённые правки пропадали бы после сохранения других настроек.
    if (area && (force || !area.dataset.bound)) {
      area.value = data.active ? (data.css || '') : (data.theme_css || '');
      area.dataset.bound = '1';
    }
    const info = $('#windowCssInfo');
    if (info) {
      if (!data.plugin) {
        info.textContent = 'InfinityBars доступен только в Hyprland. В ShojiWM стиль панели окон не применяется: рамку рисует md3e, а окна Infinity используют GTK-заголовок.';
      } else if (data.active) {
        info.textContent = 'Файл активен: ' + data.path;
      } else {
        info.textContent = 'Файл ещё не создан — панель рисуется по умолчанию. «Применить стиль» сохранит показанный шаблон, «Сбросить к теме» сгенерирует его из темы.';
      }
    }
    updateWindowStyleCard();
  }

  async function saveWindowCss(mode) {
    const area = $('#windowCss');
    const payload = mode === 'theme' ? { theme: true } : { css: area ? area.value : '' };
    try {
      const res = await postJson('/api/system/window-style', payload);
      if (!res.ok) throw new Error(res.error || 'не удалось сохранить стиль');
      if (area) area.dataset.bound = '';
      await renderWindowStyle(true);
      setState('stateWindowCss', res.rules != null
        ? ('Стиль применён: правил — ' + res.rules)
        : 'Стиль применён');
      const info = $('#windowCssInfo');
      if (info && res.warnings) info.textContent = 'Предупреждения: ' + res.warnings;
    } catch (err) { setState('stateWindowCss', 'Ошибка', 'error'); toastError(err); }
  }

  async function removeWindowCss() {
    try {
      const res = await postJson('/api/system/window-style', { remove: true });
      if (!res.ok) throw new Error(res.error || 'не удалось удалить файл');
      const area = $('#windowCss');
      if (area) area.dataset.bound = '';
      await renderWindowStyle(true);
      setState('stateWindowCss', 'Файл удалён — панель как раньше');
    } catch (err) { setState('stateWindowCss', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- композитор ----------
  let hyprState = null;

  function renderHyprOptions() {
    const box = $('#hyprOptions');
    if (!box || !hyprState) return;
    const options = hyprState.options || [];
    box.innerHTML = options.map(opt => {
      const id = esc(opt.id);
      const value = opt.value;
      let control = '';
      if (opt.type === 'bool') {
        control = `<label class="switch"><input type="checkbox" data-hypr="${id}"${value ? ' checked' : ''}><span></span></label>`;
      } else if (opt.type === 'enum') {
        control = `<select class="field" data-hypr="${id}" style="width:180px">` +
          (opt.options || []).map(o => `<option value="${esc(o)}"${String(value) === String(o) ? ' selected' : ''}>${esc(o || 'по умолчанию')}</option>`).join('') +
          '</select>';
      } else if (opt.type === 'int' || opt.type === 'float') {
        const step = opt.step != null ? opt.step : (opt.type === 'int' ? 1 : 0.05);
        const outId = 'hypr_' + String(opt.id).replace(/[^A-Za-z0-9_-]/g, '_') + '_v';
        control = `<span><b class="v" id="${outId}">${esc(String(value))}</b>
          <input type="range" data-hypr="${id}" data-type="${esc(opt.type)}" min="${opt.min != null ? opt.min : 0}" max="${opt.max != null ? opt.max : 100}" step="${step}" value="${esc(String(value))}" style="width:150px;vertical-align:middle"></span>`;
      }
      const hint = opt.hint ? `<div class="hint" style="margin:-4px 0 6px 0">${esc(opt.hint)}</div>` : '';
      return `<div><div class="row"><span>${esc(opt.label || opt.id)}</span>${control}</div>${hint}</div>`;
    }).join('');
    box.querySelectorAll('input[type="range"][data-hypr]').forEach(input => {
      const out = $('#hypr_' + input.dataset.hypr.replace(/[^A-Za-z0-9_-]/g, '_') + '_v');
      input.addEventListener('input', () => { if (out) out.textContent = input.value; });
    });
    paintAllRanges(box);
  }

  async function loadHypr() {
    try { hyprState = await api('/api/system/hypr'); }
    catch (e) { hyprState = { options: [], raw_lua: '' }; }
    const raw = $('#hyprRaw');
    if (raw) raw.value = hyprState.raw_lua || '';
    renderHyprOptions();
  }

  async function saveHypr() {
    if (!hyprState) await loadHypr();
    const options = {};
    $$('#hyprOptions [data-hypr]').forEach(input => {
      const type = input.dataset.type || input.type;
      if (input.type === 'checkbox') options[input.dataset.hypr] = input.checked;
      else if (type === 'float') options[input.dataset.hypr] = parseFloat(input.value);
      else if (type === 'int' || input.type === 'range') options[input.dataset.hypr] = parseInt(input.value, 10);
      else options[input.dataset.hypr] = input.value;
    });
    const raw = $('#hyprRaw');
    try {
      const res = await postJson('/api/system/hypr', {
        options, raw_lua: raw ? raw.value : ''
      });
      if (!res.ok) throw new Error(res.error || 'не удалось применить');
      // Перечитываем нормализованные значения: бэкенд ограничивает
      // диапазоны, поэтому слайдеры должны показать фактически применённое.
      await loadHypr();
      setState('stateHypr', 'Применено');
      toast('Настройки композитора обновлены');
    } catch (err) { setState('stateHypr', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- раскладка ----------
  async function renderKeyboard() {
    try { state.kb = await api('/api/system/keyboard'); } catch (e) { state.kb = null; }
    const kb = state.kb || { layouts: 'us,ru', available: ['us', 'ru'], keyboards: [] };
    state.layouts = String(kb.layouts || 'us').split(',').map(s => s.trim()).filter(Boolean);
    renderLayoutChips();
    const select = $('#switchOptions');
    const options = (state.hk && state.hk.switch_options) || [
      { id: 'grp:alt_shift_toggle', label: 'Alt+Shift' }
    ];
    select.innerHTML = options.map(item =>
      `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join('');
    if (kb.options) select.value = kb.options;
    const gestures = $('#gesturesToggle');
    if (gestures) gestures.checked = kb.gestures !== false;
    const devices = kb.keyboards || [];
    $('#keyboards').innerHTML = devices.length
      ? devices.map(item => `<b>${esc(item.name || 'клавиатура')}</b><span>${esc(item.layout || '')} · ${esc(item.active || '')}</span>`).join('')
      : '<b>Устройства</b><span>не обнаружены</span>';
  }

  function renderLayoutChips() {
    const box = $('#layoutChips');
    box.innerHTML = state.layouts.map((code, index) =>
      `<span class="chip">${esc(code.toUpperCase())}${index === 0 ? ' · основной' : ''}
        <button data-remove="${index}" title="Убрать">×</button></span>`).join('') ||
      '<span class="hint">Добавьте хотя бы один язык.</span>';
    box.onclick = e => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      if (state.layouts.length <= 1) { toast('Нужен хотя бы один язык'); return; }
      state.layouts.splice(parseInt(btn.dataset.remove, 10), 1);
      renderLayoutChips();
      renderAvailableLayouts();
    };
    renderAvailableLayouts();
  }

  function renderAvailableLayouts() {
    const box = $('#layoutAdd');
    if (!box) return;
    const kb = state.kb || {};
    const available = kb.available || ['us', 'ru', 'de', 'fr', 'es', 'ua', 'pl', 'cz', 'tr', 'cn'];
    const rest = available.filter(code => !state.layouts.includes(code));
    box.innerHTML = rest.length
      ? rest.map(code => `<button class="chip" data-add="${esc(code)}" style="background:var(--hover);color:var(--text2)">+ ${esc(code.toUpperCase())}</button>`).join('')
      : '<span class="hint">Все доступные языки добавлены.</span>';
    box.onclick = e => {
      const btn = e.target.closest('[data-add]');
      if (!btn) return;
      state.layouts.push(btn.dataset.add);
      renderLayoutChips();
    };
  }

  async function saveKeyboard() {
    try {
      const res = await postJson('/api/system/keyboard', {
        layouts: state.layouts.join(','),
        options: $('#switchOptions').value,
        gestures: $('#gesturesToggle') ? $('#gesturesToggle').checked : true
      });
      if (!res.ok) throw new Error(res.error || 'не удалось применить');
      state.cfg.input = { kb_layout: res.layouts, kb_options: res.options };
      setState('stateKeyboard', 'Раскладка применена');
      toast('Раскладка сохранена');
    } catch (err) { setState('stateKeyboard', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- экранная клавиатура ----------
  function renderOsk(st) {
    state.osk = st || {};
    const status = $('#oskStatus');
    if (status) {
      status.textContent = !st ? '—'
        : st.running ? (st.managed ? 'включена' : 'включена извне') : 'выключена';
    }
    const backends = $('#oskBackends');
    if (backends) {
      const rows = (st && st.backends) || [];
      const found = rows.filter(item => item.available).map(item => item.name);
      backends.textContent = found.length
        ? found.join(', ')
        : 'не найдены (установите wvkbd или squeekboard)';
    }
    if (st && st.error) setState('stateOsk', st.error, 'error');
  }

  async function refreshOsk() {
    try { renderOsk(await api('/api/system/osk')); }
    catch (e) { setState('stateOsk', 'Недоступно', 'error'); }
  }

  async function oskAction(action) {
    setState('stateOsk', action === 'start' ? 'Запускаю…' : 'Останавливаю…', 'muted');
    try {
      const st = await postJson('/api/system/osk', { action });
      renderOsk(st);
      if (!st.ok) throw new Error(st.error || 'не удалось');
      setState('stateOsk', action === 'start' ? 'Включена' : 'Выключена');
      toast(action === 'start' ? 'Экранная клавиатура включена' : 'Экранная клавиатура выключена');
    } catch (err) { setState('stateOsk', 'Ошибка', 'error'); toastError(err); }
  }

  function bindOsk() {
    const start = $('#oskStart');
    if (start) start.addEventListener('click', () => oskAction('start'));
    const stop = $('#oskStop');
    if (stop) stop.addEventListener('click', () => oskAction('stop'));
  }

  // ---------- звук ----------
  // Опрос раз в 5 c не должен пересобирать список устройств: иначе
  // выбранная строка теряла фокус, а панель заметно мигала.
  let audioSig = '';
  async function refreshAudio(showState) {
    try {
      state.audio = await api('/api/system/audio');
    } catch (e) {
      state.audio = null;
      setState('stateAudio', 'Служба звука недоступна', 'error');
      return;
    }
    const data = state.audio;
    const volume = Math.max(0, Math.min(130, data.volume || 0));
    const slider = $('#vol');
    // Пока пользователь тянет ползунок, не перебиваем его значение опросом.
    if (document.activeElement !== slider) slider.value = String(volume);
    $('#volVal').textContent = String(volume);
    $('#muted').checked = !!data.muted;
    const box = $('#sinks');
    const sinks = data.sinks || [];
    const sig = JSON.stringify(sinks.map(item =>
      [item.name, item.description, !!item.default]));
    if (sig !== audioSig) {
      audioSig = sig;
      box.innerHTML = sinks.length ? sinks.map(item =>
        `<button class="netdev" data-sink="${esc(item.name)}">
          <span class="ico">${ico('speaker' in INFINITY_ICONS ? 'speaker' : 'headphones')}</span>
          <span class="meta"><span class="name">${esc(item.description || item.name)}</span>
          <span class="sub">${item.default ? 'По умолчанию' : 'Нажмите, чтобы выбрать'}</span></span>
          <span class="state-dot${item.default ? ' on' : ''}"></span>
        </button>`).join('') : '<div class="hint">Устройства вывода не найдены.</div>';
      box.onclick = async e => {
        const btn = e.target.closest('[data-sink]');
        if (!btn) return;
        try {
          const res = await postJson('/api/system/audio', { sink: btn.dataset.sink });
          if (!res.ok) throw new Error('pactl не переключил устройство');
          setState('stateAudio', 'Устройство выбрано');
          setTimeout(() => refreshAudio(), 400);
        } catch (err) { toastError(err); }
      };
    }
    if (showState) setState('stateAudio', data.ok ? 'Готово' : (data.reason || 'нет данных'), data.ok ? '' : 'error');
  }

  function bindAudio() {
    const slider = $('#vol');
    const apply = debounce(async value => {
      try {
        await postJson('/api/system/audio', { volume: value });
        setState('stateAudio', 'Громкость ' + value + '%');
      } catch (err) { toastError(err); }
    }, 160);
    slider.addEventListener('input', () => {
      $('#volVal').textContent = slider.value;
      apply(parseInt(slider.value, 10));
    });
    $('#muted').addEventListener('change', async e => {
      try {
        await postJson('/api/system/audio', { muted: e.target.checked });
        setState('stateAudio', e.target.checked ? 'Звук выключен' : 'Звук включён');
      } catch (err) { toastError(err); }
    });
  }

  // ---------- сеть ----------
  let netDevSig = '';
  let netWifiSig = '';
  async function refreshNetwork(showState) {
    try {
      state.net = await api('/api/system/network');
    } catch (e) {
      state.net = null;
      setState('stateNet', 'NetworkManager недоступен', 'error');
      return;
    }
    const data = state.net;
    $('#wifiToggle').disabled = !data.wifi_available;
    $('#wifiToggle').checked = !!data.wifi_enabled;
    const host = $('#hostname');
    if (host && !host.value) host.value = data.hostname || '';

    const devs = data.devices || [];
    const devSig = JSON.stringify(devs.map(dev =>
      [dev.device, dev.type, dev.state, dev.connection, dev.ip]));
    if (devSig !== netDevSig) {
      netDevSig = devSig;
      $('#netdevs').innerHTML = '';
      devs.forEach(dev => {
        const connected = dev.state === 'connected';
        const icon = dev.type === 'wifi' ? 'wifi' : dev.type === 'ethernet' ? 'link' : 'globe';
        const sub = [dev.state, dev.connection, dev.ip].filter(Boolean).join(' · ');
        const row = document.createElement('div');
        row.className = 'netdev';
        row.innerHTML = `<span class="ico">${ico(icon)}</span>
          <span class="meta"><span class="name">${esc(dev.device)}</span>
          <span class="sub">${esc(sub)}</span></span>
          <span class="state-dot${connected ? ' on' : ''}"></span>
          ${connected ? `<button class="btn" data-disconnect="${esc(dev.device)}">Отключить</button>` : ''}`;
        $('#netdevs').appendChild(row);
      });
      if (!devs.length) $('#netdevs').innerHTML = '<div class="hint">Сетевые устройства не найдены.</div>';
      $('#netdevs').onclick = async e => {
        const btn = e.target.closest('[data-disconnect]');
        if (!btn) return;
        try {
          const res = await postJson('/api/system/network', { action: 'disconnect', device: btn.dataset.disconnect });
          if (!res.ok) throw new Error('не удалось отключить');
          setTimeout(() => refreshNetwork(true), 800);
        } catch (err) { toastError(err); }
      };
    }

    const list = $('#wifiList');
    const wifi = data.wifi || [];
    // Пока открыта форма ввода пароля, список не пересобираем: опрос каждые
    // 12 c стирал введённый пароль и снимал фокус с поля.
    const typing = !!list.querySelector('.wifi-form');
    const wifiSig = JSON.stringify([data.wifi_available, wifi.map(net =>
      [net.ssid, !!net.active, net.security])]);
    if (!typing && wifiSig !== netWifiSig) {
      netWifiSig = wifiSig;
      list.innerHTML = '';
      if (!data.wifi_available) {
        list.innerHTML = '<div class="hint">Wi-Fi адаптер не найден.</div>';
      } else if (!wifi.length) {
        list.innerHTML = '<div class="hint">Сети не найдены. Нажмите «Сканировать».</div>';
      }
      wifi.forEach(net => {
        const locked = net.security && net.security !== '--';
        const wrap = document.createElement('div');
        const row = document.createElement('button');
        row.className = 'wifi-row' + (net.active ? ' active' : '');
        const bars = Math.max(1, Math.min(4, Math.ceil((net.signal || 0) / 25)));
        const signal = [0, 1, 2, 3].map(i =>
          `<i class="${i < bars ? 'on' : ''}" style="height:${5 + i * 3}px"></i>`).join('');
        row.innerHTML = `<span class="signal">${signal}</span>
          <span style="flex:1">${esc(net.ssid)}</span>
          ${locked ? `<span class="lock">${ico('keyboard')}</span>` : ''}
          <span class="sub" style="font-size:10.5px">${net.active ? 'подключено' : esc(net.security || '')}</span>`;
        row.addEventListener('click', () => {
          if (net.active) return;
          const existing = wrap.querySelector('.wifi-form');
          if (existing) { existing.remove(); return; }
          const form = document.createElement('div');
          form.className = 'wifi-form';
          form.innerHTML = `<input class="field" type="password" placeholder="Пароль" ${locked ? '' : 'disabled'}>
            <button class="btn primary">Подключить</button>`;
          const submit = async () => {
            const input = form.querySelector('input');
            try {
              const res = await postJson('/api/system/network', {
                action: 'connect', ssid: net.ssid, password: input.value,
                device: data.wifi_device || ''
              });
              if (!res.ok) throw new Error(res.message || 'не удалось подключиться');
              setState('stateNet', 'Подключение: ' + net.ssid);
              setTimeout(() => refreshNetwork(true), 1800);
            } catch (err) { setState('stateNet', 'Ошибка подключения', 'error'); toastError(err); }
          };
          form.querySelector('button').addEventListener('click', submit);
          form.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
          wrap.appendChild(form);
        });
        wrap.appendChild(row);
        list.appendChild(wrap);
      });
    }
    if (showState) setState('stateNet', data.ok ? 'Готово' : (data.reason || 'нет данных'), data.ok ? '' : 'error');
  }

  function bindNetwork() {
    $('#wifiToggle').addEventListener('change', async e => {
      try {
        const res = await postJson('/api/system/network', { action: 'wifi', enabled: e.target.checked });
        if (!res.ok) throw new Error(res.error || 'не удалось переключить Wi-Fi');
        setState('stateNet', e.target.checked ? 'Wi-Fi включён' : 'Wi-Fi выключен');
        setTimeout(() => refreshNetwork(), 1200);
      } catch (err) { toastError(err); }
    });
    $('#refreshNet').addEventListener('click', () => refreshNetwork(true));
    $('#saveHostname').addEventListener('click', async () => {
      try {
        const res = await postJson('/api/system/network', { action: 'hostname', name: $('#hostname').value });
        if (!res.ok) throw new Error(res.error || 'некорректное имя');
        setState('stateNet', 'Имя компьютера изменено');
        toast('Имя сохранено');
      } catch (err) { setState('stateNet', 'Ошибка', 'error'); toastError(err); }
    });
  }

  // ---------- горячие клавиши ----------
  function actionOptions(selected) {
    const actions = (state.hk && state.hk.actions) || [];
    let html = '<optgroup label="Действия">';
    actions.forEach(item => {
      html += `<option value="${esc(item.id)}"${item.id === selected ? ' selected' : ''}>${esc(item.label)}</option>`;
    });
    html += '</optgroup><optgroup label="Запуск приложений">';
    const apps = (state.hk && state.hk.apps) || [];
    apps.forEach(item => {
      const value = 'launch:' + item.id;
      html += `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(item.name)}</option>`;
    });
    html += '</optgroup><optgroup label="Рабочие столы">';
    for (let i = 1; i <= 10; i++) {
      html += `<option value="focus:${i}"${selected === 'focus:' + i ? ' selected' : ''}>Перейти на стол ${i}</option>`;
      html += `<option value="move:${i}"${selected === 'move:' + i ? ' selected' : ''}>Переместить окно на стол ${i}</option>`;
    }
    html += '</optgroup>';
    return html;
  }

  // Запись сочетания прямо в поле: пользователь нажимает нужные клавиши,
  // а не вспоминает точные имена (RETURN, grave, XF86Audio…).
  // Физическая клавиша, а не символ раскладки: на русской раскладке
  // event.key для K равен «л», и сохранение сочетания падало. event.code
  // всегда KeyK, поэтому запись работает в любой раскладке.
  function hotkeyKeyName(event) {
    const code = event.code || '';
    let match = /^Key([A-Z])$/.exec(code);
    if (match) return match[1];
    match = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    if (match) return match[1];
    match = /^F([0-9]{1,2})$/.exec(code);
    if (match) return 'F' + match[1];
    const named = {
      Space: 'SPACE', Enter: 'RETURN', NumpadEnter: 'RETURN',
      Escape: 'ESCAPE', Backspace: 'BACKSPACE', Delete: 'DELETE',
      Insert: 'INSERT', Home: 'HOME', End: 'END', PageUp: 'PAGE_UP',
      PageDown: 'PAGE_DOWN', ArrowUp: 'UP', ArrowDown: 'DOWN',
      ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', PrintScreen: 'PRINT', Tab: 'TAB'
    };
    if (named[code]) return named[code];
    // Запасной путь для браузеров без code (и для функциональных клавиш).
    const key = event.key || '';
    if (/^[A-Za-z]$/.test(key)) return key.toUpperCase();
    if (/^[0-9]$/.test(key)) return key;
    if (/^F\d{1,2}$/i.test(key)) return key.toUpperCase();
    return '';
  }

  function bindHotkeyCapture(input) {
    if (!input || input.dataset.captureBound) return;
    input.dataset.captureBound = '1';
    input.addEventListener('keydown', event => {
      // Голый Tab оставляем для перехода между полями.
      if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return;
      const key = hotkeyKeyName(event);
      if (!key) return;
      const modifiers = [];
      if (event.metaKey) modifiers.push('SUPER');
      if (event.ctrlKey) modifiers.push('CTRL');
      if (event.altKey) modifiers.push('ALT');
      if (event.shiftKey) modifiers.push('SHIFT');
      if (!modifiers.length && !/^F\d{1,2}$/.test(key) && key !== 'PRINT') return;
      event.preventDefault();
      const combo = modifiers.concat(key).join(' + ');
      input.value = combo;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  function hotkeyRow(combo, action) {
    const row = document.createElement('div');
    row.className = 'hk-row';
    row.innerHTML = `<input class="field combo" value="${esc(combo || '')}"
        placeholder="Нажмите сочетание…" spellcheck="false" readonly
        title="Кликните и нажмите нужное сочетание клавиш">
      <select class="field">${actionOptions(action || 'terminal')}</select>
      <button class="icon-btn" title="Удалить">${ico('x')}</button>`;
    bindHotkeyCapture(row.querySelector('.combo'));
    row.querySelector('button').addEventListener('click', () => row.remove());
    return row;
  }

  function renderHotkeys() {
    const box = $('#customHotkeys');
    box.innerHTML = '';
    const items = (state.hk && state.hk.custom) || [];
    if (!items.length) {
      box.innerHTML = '<div class="hint">Свои сочетания не заданы. Добавьте первое ниже.</div>';
    } else {
      items.forEach(item => box.appendChild(hotkeyRow(item.combo, item.action)));
    }
    $('#newAction').innerHTML = actionOptions('terminal');
    bindHotkeyCapture($('#newCombo'));
    const addHotkey = $('#addHotkey');
    if (addHotkey && !addHotkey.dataset.bound) {
      addHotkey.dataset.bound = '1';
      addHotkey.addEventListener('click', () => {
        const combo = $('#newCombo').value.trim();
        const action = $('#newAction').value;
        if (!combo) { toast('Нажмите сочетание клавиш в поле'); return; }
        const empty = box.querySelector('.hint');
        if (empty) empty.remove();
        box.appendChild(hotkeyRow(combo, action));
        $('#newCombo').value = '';
      });
    }

    $('#defaultHotkeys').innerHTML = BUILTIN_HOTKEYS.map(([keys, label]) =>
      `<tr><td>${esc(label)}</td><td><span class="kbd">${esc(keys)}</span></td></tr>`).join('');
  }

  async function saveHotkeys() {
    const items = $$('#customHotkeys .hk-row').map(row => ({
      combo: row.querySelector('.combo').value.trim(),
      action: row.querySelector('select').value
    })).filter(item => item.combo);
    try {
      const res = await postJson('/api/system/hotkeys', { items });
      if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
      state.hk.custom = res.custom;
      setState('stateHotkeys', 'Сохранено и применено');
      toast('Горячие клавиши применены');
    } catch (err) { setState('stateHotkeys', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- виджеты ----------
  let widgetState = null;

  async function loadWidgets() {
    try { widgetState = await api('/api/widgets/state'); }
    catch (e) { widgetState = { enabled: true, big: true, items: [], weather: {}, catalog: [] }; }
    $('#widgetsEnabled').checked = widgetState.enabled !== false;
    $('#widgetsBig').checked = widgetState.big !== false;
    const floatingEl = $('#widgetsFloating');
    if (floatingEl) floatingEl.checked = widgetState.floating !== false;
    const compactEl = $('#widgetsCompact');
    if (compactEl) compactEl.checked = widgetState.compact === true;
    const colsEl = $('#widgetsColumns');
    if (colsEl) colsEl.value = String(widgetState.columns || 0);
    const gapEl = $('#widgetsGap');
    if (gapEl) gapEl.value = widgetState.gap != null ? widgetState.gap : 14;
    const gapValEl = $('#widgetsGapVal');
    if (gapValEl) gapValEl.textContent = widgetState.gap != null ? widgetState.gap : 14;
    if (gapEl && !gapEl.dataset.rangeBound) {
      gapEl.dataset.rangeBound = '1';
      gapEl.addEventListener('input', () => {
        const out = $('#widgetsGapVal');
        if (out) out.textContent = gapEl.value;
      });
    }
    const w = widgetState.weather || {};
    $('#widgetCity').value = w.city || '';
    $('#widgetLat').value = w.lat != null ? w.lat : '';
    $('#widgetLon').value = w.lon != null ? w.lon : '';
    renderWidgetItems();
    renderCustomWidgets();
  }

  function renderCustomWidgets() {
    const box = $('#cwList');
    if (!box || !widgetState) return;
    const items = widgetState.custom || [];
    if (!items.length) { box.innerHTML = '<div class="hint">Своих виджетов пока нет.</div>'; return; }
    box.innerHTML = items.map(item => `
      <div class="row" style="gap:8px">
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.name)}</span>
        <button class="btn" data-cw-edit="${esc(item.id)}" title="Изменить">${ico('edit')}</button>
        <button class="btn danger" data-cw-del="${esc(item.id)}" title="Удалить">${ico('trash')}</button>
      </div>`).join('');
    box.querySelectorAll('[data-cw-edit]').forEach(btn => btn.addEventListener('click', () => {
      const item = items.find(x => x.id === btn.dataset.cwEdit);
      if (!item) return;
      $('#cwName').value = item.name || '';
      $('#cwIcon').value = item.icon || 'layers';
      $('#cwValue').value = item.value || '';
      $('#cwText').value = item.text || '';
      $('#cwLink').value = item.link || '';
      $('#cwAccent').value = item.accent || '#8a7ae0';
      $('#cwSave').dataset.edit = item.id;
      $('#cwSave').textContent = 'Сохранить виджет';
    }));
    box.querySelectorAll('[data-cw-del]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const res = await postJson('/api/widgets/custom/delete', { id: btn.dataset.cwDel });
        widgetState = res.state || widgetState;
        renderCustomWidgets();
        toast('Виджет удалён');
      } catch (err) { toastError(err); }
    }));
  }

  function resetCustomForm() {
    ['cwName', 'cwValue', 'cwText', 'cwLink'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    $('#cwIcon').value = 'layers';
    $('#cwAccent').value = '#8a7ae0';
    const save = $('#cwSave');
    if (save) { delete save.dataset.edit; save.textContent = 'Добавить виджет'; }
    setState('stateCw', '');
  }

  async function saveCustomWidget() {
    const name = ($('#cwName').value || '').trim();
    if (!name) { setState('stateCw', 'Укажите название', 'error'); return; }
    const payload = {
      name,
      icon: $('#cwIcon').value,
      value: ($('#cwValue').value || '').trim(),
      text: ($('#cwText').value || '').trim(),
      link: ($('#cwLink').value || '').trim(),
      accent: $('#cwAccent').value
    };
    const edit = $('#cwSave').dataset.edit;
    if (edit) payload.id = edit;
    try {
      const res = await postJson('/api/widgets/custom', payload);
      if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
      widgetState = res.state || widgetState;
      renderCustomWidgets();
      setState('stateCw', 'Готово');
      toast('Виджет сохранён');
      resetCustomForm();
    } catch (err) { setState('stateCw', 'Ошибка', 'error'); toastError(err); }
  }

  function renderWidgetItems() {
    if (!widgetState) return;
    const active = new Set(widgetState.items || []);
    const catalog = (widgetState.catalog || []).filter(item => item.id !== 'big');
    $('#widgetItems').innerHTML = catalog.map(item =>
      `<div class="row"><span>${esc(item.name)}</span>
        <label class="switch"><input type="checkbox" data-widget="${esc(item.id)}"${active.has(item.id) ? ' checked' : ''}><span></span></label>
      </div>`).join('');
  }

  async function saveWidgets() {
    const items = $$('#widgetItems [data-widget]')
      .filter(input => input.checked).map(input => input.dataset.widget);
    const weather = {
      city: $('#widgetCity').value.trim(),
      lat: parseFloat($('#widgetLat').value),
      lon: parseFloat($('#widgetLon').value)
    };
    try {
      const res = await postJson('/api/widgets', {
        enabled: $('#widgetsEnabled').checked,
        big: $('#widgetsBig').checked,
        floating: $('#widgetsFloating') ? $('#widgetsFloating').checked : true,
        compact: $('#widgetsCompact') ? $('#widgetsCompact').checked : false,
        columns: $('#widgetsColumns') ? parseInt($('#widgetsColumns').value, 10) || 0 : 0,
        gap: $('#widgetsGap') ? parseInt($('#widgetsGap').value, 10) || 14 : 14,
        items, weather
      });
      widgetState = res;
      setState('stateWidgets', 'Сохранено');
      toast('Виджеты обновлены');
      try { await postJson('/api/settings/reload', {}); } catch (e) { /* ignore */ }
    } catch (err) { setState('stateWidgets', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- рабочий стол ----------
  async function loadDesktopSettings() {
    const home = (state.cfg && state.cfg.home) || {};
    $('#desktopOnly').checked = !!home.desktop_only;
    $('#desktopIcons').checked = home.desktop_icons !== false;
    if ($('#homeToolbar')) $('#homeToolbar').checked = home.show_toolbar !== false;
    $('#desktopWallpaperPath').value = home.desktop_wallpaper || '';
    let items = state.wallpapers;
    if (!items) {
      try { items = (await api('/api/wallpapers')).items || []; }
      catch (e) { items = []; }
      state.wallpapers = items;
    }
    const sel = $('#desktopWallpaper');
    const current = home.desktop_wallpaper || '';
    sel.innerHTML = '<option value="">Фон темы</option>' + items.map(item =>
      `<option value="${esc(item.path)}">${esc(item.name || item.path)}</option>`).join('');
    if (current && !Array.from(sel.options).some(o => o.value === current)) {
      const opt = document.createElement('option');
      opt.value = current; opt.textContent = current;
      sel.appendChild(opt);
    }
    sel.value = current;
  }

  async function saveDesktopSettings() {
    const path = ($('#desktopWallpaperPath').value || '').trim();
    const selected = $('#desktopWallpaper').value || '';
    try {
      await postJson('/api/config', {
        home: {
          desktop_only: $('#desktopOnly').checked,
          desktop_icons: $('#desktopIcons').checked,
          show_toolbar: $('#homeToolbar') ? $('#homeToolbar').checked : true,
          desktop_wallpaper: path || selected
        }
      });
      state.cfg.home = Object.assign({}, state.cfg.home, {
        desktop_only: $('#desktopOnly').checked,
        desktop_icons: $('#desktopIcons').checked,
        show_toolbar: $('#homeToolbar') ? $('#homeToolbar').checked : true,
        desktop_wallpaper: path || selected
      });
      setState('stateDesktop', 'Сохранено');
      toast('Рабочий стол обновлён');
    } catch (err) { setState('stateDesktop', 'Ошибка', 'error'); toastError(err); }
  }

  async function pickDesktopWallpaper() {
    try {
      setState('stateDesktop', 'Выбор файла…');
      const res = await postJson('/api/wallpaper/pick', {});
      if (!res || !res.ok) throw new Error((res && res.error) || 'диалог недоступен');
      if (!res.path) { setState('stateDesktop', ''); return; }
      $('#desktopWallpaperPath').value = res.path;
      setState('stateDesktop', 'Выбрано: ' + res.path.split('/').pop());
    } catch (err) { setState('stateDesktop', 'Ошибка', 'error'); toastError(err); }
  }

  async function uploadDesktopWallpaper(file) {
    if (!file) return;
    try {
      const res = await fetch('/api/files/upload?dest=' +
        encodeURIComponent('~/Pictures/Wallpapers') + '&name=' +
        encodeURIComponent(file.name), { method: 'POST', body: file });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'не удалось загрузить');
      state.wallpapers = null;
      $('#desktopWallpaperPath').value = data.path || '';
      setState('stateDesktop', 'Изображение загружено');
      await loadDesktopSettings();
      $('#desktopWallpaperPath').value = data.path || '';
    } catch (err) { setState('stateDesktop', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- приложения ----------
  function renderApps() {
    const modules = state.cfg.modules || {};
    $('#modules').innerHTML = Object.keys(MODULES).map(id =>
      `<div class="row"><span>${esc(MODULES[id])}</span>
        <label class="switch"><input type="checkbox" data-module="${id}"${modules[id] !== false ? ' checked' : ''}><span></span></label>
      </div>`).join('');
    renderPicker('homePins', (state.cfg.home && state.cfg.home.pinned) || [], 'home');
    if ($('#homeSearchAll')) {
      $('#homeSearchAll').checked = !(state.cfg.home && state.cfg.home.search_all_apps === false);
    }
    const mini = state.cfg.miniplayer || {};
    if ($('#miniMode')) $('#miniMode').value = mini.mode || 'docked';
    loadGtkApps();
  }

  // Список GTK/GNOME-приложений: у них собственные заголовки (CSD).
  async function loadGtkApps() {
    const box = $('#gtkApps');
    if (!box) return;
    try {
      const data = await (await fetch('/api/system/gtk-apps', { cache: 'no-store' })).json();
      const apps = data.apps || [];
      if (!apps.length) {
        box.innerHTML = '<div class="hint">GTK/GNOME-приложений не найдено.</div>';
        return;
      }
      const layout = data.layout || ':';
      const note = data.csd
        ? 'Кнопки показаны в порядке оболочки: ' + esc(layout)
        : 'Кнопки в заголовках GTK-приложений скрыты (управление — из дока и горячих клавиш).';
      box.innerHTML = '<div class="hint" style="margin-bottom:8px">' + note + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:4px;max-height:260px;overflow:auto">' +
        apps.map(a => '<div style="display:flex;align-items:center;gap:8px;padding:3px 0">' +
          '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
          esc(a.name) + '</span><code style="font-size:10.5px;color:var(--text3)">' +
          esc(a.id) + '</code></div>').join('') + '</div>' +
        '<div class="hint" style="margin-top:8px">Всего: ' + apps.length + '</div>';
    } catch (err) {
      box.innerHTML = '<div class="hint">Не удалось получить список: ' + esc(err.message) + '</div>';
    }
  }

  async function saveApps() {
    const modules = {};
    $$('#modules [data-module]').forEach(input => { modules[input.dataset.module] = input.checked; });
    const home = Object.assign({}, state.cfg.home, {
      pinned: collectPicker('home'),
      search_all_apps: $('#homeSearchAll') ? $('#homeSearchAll').checked : true
    });
    const miniplayer = { mode: $('#miniMode') ? $('#miniMode').value : 'docked' };
    try {
      // home.pinned — собственный список главной. Меню (menu.pinned) и док
      // (panel.pinned) независимы, поэтому здесь их не перезаписываем.
      await postJson('/api/config', { modules, home, miniplayer });
      state.cfg.modules = Object.assign({}, state.cfg.modules, modules);
      state.cfg.home = home;
      state.cfg.miniplayer = miniplayer;
      await loadApps(true);
      state.apps = await loadApps();
      try { await postJson('/api/settings/reload', {}); } catch (e) { /* ignore */ }
      setState('stateApps', 'Сохранено');
      toast('Состав приложений обновлён');
    } catch (err) { setState('stateApps', 'Ошибка', 'error'); toastError(err); }
  }

  // ---------- поведение окон приложений ----------
  function appUiTable() {
    const win = state.cfg.window || {};
    return (win.app_ui && typeof win.app_ui === 'object') ? win.app_ui : {};
  }

  function appNameById(id) {
    const app = (state.apps || []).find(item => item.id === id);
    return app ? app.name : id;
  }

  function fillAppUiPick() {
    const sel = $('#appUiPick');
    if (!sel) return;
    const current = sel.value;
    const apps = (state.apps || []).slice().sort(
      (a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
    sel.innerHTML = apps.map(app =>
      `<option value="${esc(app.id)}">${esc(app.name || app.id)}</option>`).join('');
    if (current && apps.some(app => app.id === current)) sel.value = current;
  }

  function renderAppUiList() {
    const box = $('#appUiList');
    if (!box) return;
    const table = appUiTable();
    const ids = Object.keys(table);
    if (!ids.length) {
      box.innerHTML = '<div class="hint">Индивидуальных правил пока нет — все приложения используют общий режим окон.</div>';
      return;
    }
    box.innerHTML = ids.map(id => {
      const item = table[id] || {};
      const modeLabel = item.mode === 'floating' ? 'плавающее'
        : item.mode === 'tiling' ? 'тайлинг' : 'как в системе';
      const scaleLabel = item.mode === 'floating'
        ? ' · ' + Math.round((item.scale || 0.62) * 100) + '%' : '';
      return `<div class="row" style="gap:8px">
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(appNameById(id))}</span>
        <span class="hint" style="flex:0 0 auto">${esc(modeLabel + scaleLabel)}</span>
        <button class="btn" data-appui-edit="${esc(id)}">${ico('edit')}</button>
        <button class="btn danger" data-appui-del="${esc(id)}">${ico('trash')}</button>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-appui-edit]').forEach(btn =>
      btn.addEventListener('click', () => {
        const sel = $('#appUiPick');
        if (sel) sel.value = btn.dataset.appuiEdit;
        loadAppUiEditor();
      }));
    box.querySelectorAll('[data-appui-del]').forEach(btn =>
      btn.addEventListener('click', () => {
        const tableNow = Object.assign({}, appUiTable());
        delete tableNow[btn.dataset.appuiDel];
        saveAppUiTable(tableNow);
      }));
  }

  function loadAppUiEditor() {
    fillAppUiPick();
    const sel = $('#appUiPick');
    if (!sel) return;
    const item = appUiTable()[sel.value] || {};
    const mode = item.mode || 'auto';
    $$('#appUiMode button').forEach(btn =>
      btn.classList.toggle('active', btn.dataset.mode === mode));
    setRange('appUiScale', Math.round((item.scale != null ? item.scale : 0.62) * 100));
    $('#appUiTitlebar').checked = item.titlebar !== false;
    renderAppUiList();
  }

  async function saveAppUiTable(table) {
    try {
      const res = await postJson('/api/system/windows', { app_ui: table });
      if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
      state.cfg.window = Object.assign({}, state.cfg.window, { app_ui: table });
      setState('stateAppUi', 'Применено');
      renderAppUiList();
      toast('Поведение окна сохранено');
    } catch (err) { setState('stateAppUi', 'Ошибка', 'error'); toastError(err); }
  }

  function bindAppUi() {
    const sel = $('#appUiPick');
    if (!sel || sel.dataset.bound) return;
    sel.dataset.bound = '1';
    sel.addEventListener('change', loadAppUiEditor);
    $$('#appUiMode button').forEach(btn =>
      btn.addEventListener('click', () =>
        $$('#appUiMode button').forEach(item =>
          item.classList.toggle('active', item === btn))));
    const scale = $('#appUiScale');
    if (scale && !scale.dataset.rangeBound) {
      scale.dataset.rangeBound = '1';
      scale.addEventListener('input', () => {
        const out = $('#appUiScaleVal');
        if (out) out.textContent = scale.value;
      });
    }
    $('#appUiSave').addEventListener('click', () => {
      const id = sel.value;
      if (!id) return;
      const active = $('#appUiMode .active');
      const table = Object.assign({}, appUiTable());
      table[id] = {
        mode: active ? active.dataset.mode : 'auto',
        scale: (parseInt(scale.value, 10) || 62) / 100,
        titlebar: $('#appUiTitlebar').checked
      };
      saveAppUiTable(table);
    });
    $('#appUiReset').addEventListener('click', () => {
      const id = sel.value;
      const table = Object.assign({}, appUiTable());
      delete table[id];
      saveAppUiTable(table);
    });
    loadAppUiEditor();
  }

  // ---------- кастомизация ----------
  // Файлы лежат в ~/.config/infinityos/custom и отдаются сервером через
  // /custom/<name>. Сохранение применяется сразу: ui.py следит за каталогом
  // и рассылает infinityCustomReload всем поверхностям.
  async function loadCustom(preferFile) {
    const code = $('#customCode');
    const fileSel = $('#customFile');
    if (!code || !fileSel) return;
    const name = preferFile || fileSel.value || 'custom.css';
    try {
      const data = await api('/api/custom');
      state.custom = data;
      const files = data.files || {};
      if (files[name] != null) code.value = files[name];
      else code.value = '';
      if (fileSel.value !== name) fileSel.value = name;
      const hint = $('#customDirHint');
      if (hint && data.dir) {
        hint.textContent = 'Файлы лежат в ' + data.dir +
          '. Сохранение применяется сразу: оболочка перезагружает стили, разметку и скрипт без перезапуска.';
      }
      setState('stateCustom', '');
    } catch (err) {
      setState('stateCustom', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function saveCustom() {
    const fileSel = $('#customFile');
    const code = $('#customCode');
    if (!fileSel || !code) return;
    try {
      const res = await postJson('/api/custom/save', {
        file: fileSel.value, content: code.value
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'не удалось сохранить');
      setState('stateCustom', 'Сохранено и применено');
      toast('Кастомизация обновлена');
      // Это окно не входит в список поверхностей shell, поэтому применяем
      // изменения локально — иначе редактор видел бы старый вид до перезапуска.
      if (window.infinityCustomReload) {
        try { await window.infinityCustomReload(); } catch (e) { /* ignore */ }
      }
    } catch (err) {
      setState('stateCustom', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function loadUiReference() {
    const grid = $('#uirefGrid');
    if (!grid) return;
    if (!state.uiRef) {
      try {
        state.uiRef = await api('/api/ui/reference');
      } catch (err) {
        grid.innerHTML = '<div class="hint" style="color:var(--red)">Не удалось загрузить UI-справку</div>';
        return;
      }
    }
    renderUiReference();
  }

  function renderUiReference() {
    const grid = $('#uirefGrid');
    if (!grid) return;
    const term = (($('#uirefSearch') && $('#uirefSearch').value) || '').trim().toLowerCase();
    const pages = ((state.uiRef && state.uiRef.pages) || []).filter(page => {
      if (!term) return true;
      const hay = (page.file + ' ' + page.title + ' ' +
        (page.ids || []).join(' ') + ' ' + (page.classes || []).join(' ')).toLowerCase();
      return hay.includes(term);
    });
    if (!pages.length) {
      grid.innerHTML = '<div class="hint">Ничего не найдено</div>';
      return;
    }
    grid.innerHTML = pages.map(page => {
      const ids = (page.ids || []).map(id =>
        '<span class="uiref-chip id" data-copy="#' + esc(id) +
        '" title="Скопировать #' + esc(id) + '">#' + esc(id) + '</span>').join('');
      const classes = (page.classes || []).map(cls =>
        '<span class="uiref-chip" data-copy=".' + esc(cls) +
        '" title="Скопировать .' + esc(cls) + '">.' + esc(cls) + '</span>').join('');
      return '<div class="uiref-card"><h4>' + esc(page.title || page.file) +
        '</h4><div class="file">' + esc(page.file) + '</div>' +
        '<div class="uiref-sub">id · ' + (page.ids || []).length + '</div>' +
        '<div class="uiref-chips">' + (ids || '<span class="hint">—</span>') + '</div>' +
        '<div class="uiref-sub">class · ' + (page.classes || []).length + '</div>' +
        '<div class="uiref-chips">' + (classes || '<span class="hint">—</span>') + '</div></div>';
    }).join('');
    grid.querySelectorAll('[data-copy]').forEach(el => {
      el.addEventListener('click', async () => {
        const text = el.dataset.copy;
        try {
          await navigator.clipboard.writeText(text);
          toast('Скопировано: ' + text);
        } catch (e) { toast(text); }
      });
    });
  }

  function renderPicker(id, selected, kind) {
    const box = document.getElementById(id);
    if (!box) return;
    const chosen = new Set(selected || []);
    box.innerHTML = state.apps.map(app =>
      `<label class="pick"><input type="checkbox" value="${esc(app.id)}" data-pick="${kind}"
        ${chosen.has(app.id) ? 'checked' : ''}>
        <img src="${esc(app.icon_url || '/api/icon?name=' + encodeURIComponent(app.icon || app.id))}" alt="">
        <span>${esc(app.name)}</span></label>`).join('');
  }

  function collectPicker(kind) {
    return $$('[data-pick="' + kind + '"]').filter(el => el.checked).map(el => el.value);
  }

  // ---------- обновления приложений ----------
  function renderAppUpdates() {
    const box = $('#appUpdates');
    if (!box) return;
    const updates = (state.appUpdates && state.appUpdates.updates) || [];
    const dirs = (state.appUpdates && state.appUpdates.dirs) || [];
    if (!updates.length) {
      box.innerHTML = '<div class="hint">Локальных архивов обновлений не найдено. ' +
        'Приложения из образа уже актуальны.</div>';
    } else {
      box.innerHTML = updates.map(u => {
        const badge = u.newer
          ? '<span class="badge" style="color:#f5b942">новее</span>'
          : '<span class="badge" style="color:var(--text3)">актуально</span>';
        return '<div class="row">' +
          '<span>' + esc(u.name) + ' · ' + esc(u.version) + ' ' + badge +
          '<br><span style="color:var(--text3);font-size:10px">' + esc(u.filename) + '</span></span>' +
          (u.newer ? '<button class="btn primary" data-update="' + esc(u.file) + '">Установить</button>' : '') +
          '</div>';
      }).join('');
    }
    const dirsEl = $('#appUpdatesDirs');
    if (dirsEl) {
      dirsEl.innerHTML = dirs.length
        ? 'Папки обновлений: ' + dirs.map(d => '<code>' + esc(d) + '</code>').join(', ')
        : 'Архивы обновлений кладутся в <code>~/InfinityOS/Updates</code> или на флешку в <code>InfinityOS/Updates</code>.';
    }
  }

  async function loadAppUpdates() {
    try {
      state.appUpdates = await api('/api/store/updates');
    } catch (e) {
      state.appUpdates = { updates: [], dirs: [] };
    }
    renderAppUpdates();
  }

  async function installAppUpdate(file, btn) {
    if (!file || (btn && btn.disabled)) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Установка…'; }
    try {
      const res = await postJson('/api/store/update', { file });
      if (!res.ok) throw new Error(res.error || 'не удалось установить обновление');
      toast('Обновление установлено: ' + res.version);
      await loadAppUpdates();
    } catch (err) {
      toastError(err);
      if (btn) { btn.disabled = false; btn.textContent = 'Установить'; }
    }
  }

  // ---------- о системе ----------
  function fmtBytes(value) {
    const num = Number(value) || 0;
    if (num >= 1024 ** 3) return (num / 1024 ** 3).toFixed(1) + ' ГБ';
    if (num >= 1024 ** 2) return (num / 1024 ** 2).toFixed(0) + ' МБ';
    if (num >= 1024) return (num / 1024).toFixed(0) + ' КБ';
    return num + ' Б';
  }

  function fmtUptime(sec) {
    const total = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return h ? `${h} ч ${m} мин` : `${m} мин`;
  }

  async function loadInfo() {
    try { state.info = await api('/api/system/info'); } catch (e) { state.info = null; }
    if (!state.info) {
      $('#sysinfo').innerHTML = '<b>Система</b><span>данные недоступны</span>';
      return;
    }
    const info = state.info;
    const mem = info.memory || {};
    const disk = info.disk || {};
    const rows = [
      ['Имя компьютера', info.hostname],
      ['Система', info.os],
      ['Ядро', info.kernel],
      ['Архитектура', info.arch],
      ['Процессор', info.cpu],
      ['Ядра', info.cpus],
      ['Загрузка', (info.load || []).map(v => Number(v).toFixed(2)).join(' · ')],
      ['Время работы', fmtUptime(info.uptime)],
      ['Память', `${fmtBytes(mem.used)} из ${fmtBytes(mem.total)}`],
      ['Диск', `${fmtBytes(disk.used)} из ${fmtBytes(disk.total)}`]
    ];
    const box = $('#sysinfo');
    const valueNodes = box.querySelectorAll('span');
    // Опрос раз в 6 c обновляет только значения, не пересобирая разметку:
    // иначе блок «О системе» мигал и терял выделение текста.
    if (valueNodes.length !== rows.length) {
      box.innerHTML = rows.map(([key, value]) =>
        `<b>${esc(key)}</b><span>${esc(value == null ? '—' : value)}</span>`).join('');
    } else {
      rows.forEach(([, value], index) => {
        const node = valueNodes[index];
        const text = String(value == null ? '—' : value);
        if (node && node.textContent !== text) node.textContent = text;
      });
    }
    const pct = mem.total ? Math.round((mem.used / mem.total) * 100) : 0;
    $('#memBar').style.width = Math.max(0, Math.min(100, pct)) + '%';
    const hint = `Использовано оперативной памяти: ${pct}% · свободно ${fmtBytes(mem.available)}`;
    if ($('#memHint').textContent !== hint) $('#memHint').textContent = hint;
  }

  function bindAbout() {
    $('#restartShell').addEventListener('click', async () => {
      try {
        const res = await postJson('/api/shell/restart', {});
        if (!res.ok) throw new Error(res.error || 'оболочка не запущена');
        toast('Оболочка перезапускается');
      } catch (err) { toastError(err); }
    });
    $('#openTerminal').addEventListener('click', async () => {
      try { await postJson('/api/launch', { id: 'foot' }); }
      catch (err) { toastError(err); }
    });
    $('#installBtn').addEventListener('click', async () => {
      try { await postJson('/api/launch', { id: 'infinity-install' }); }
      catch (err) { toastError(err); }
    });
    const check = $('#checkAppUpdates');
    if (check) check.addEventListener('click', async () => {
      check.disabled = true;
      try { await loadAppUpdates(); } finally { check.disabled = false; }
    });
    const store = $('#openStore');
    if (store) store.addEventListener('click', () => openInternal('store'));
    const box = $('#appUpdates');
    if (box) box.addEventListener('click', e => {
      const btn = e.target.closest('[data-update]');
      if (btn) installAppUpdate(btn.dataset.update, btn);
    });
  }

  // ---------- время и язык ----------
  function renderTime() {
    const data = state.time || {};
    $('#timeNow').textContent = (data.local_date || '') + ' ' + (data.local_time || '');
    const tz = $('#tzSelect');
    tz.innerHTML = (data.timezones || []).map(z =>
      `<option value="${esc(z)}"${z === data.timezone ? ' selected' : ''}>${esc(z)}</option>`).join('');
    const lang = $('#langSelect');
    lang.innerHTML = (data.languages || []).map(item =>
      `<option value="${esc(item.id)}"${item.id === data.locale ? ' selected' : ''}>${esc(item.label)} — ${esc(item.id)}</option>`).join('');
    $('#timeFormat').value = data.time_format || '24h';
  }

  async function loadTime() {
    try { state.time = await api('/api/system/time'); } catch (e) { state.time = {}; }
    renderTime();
  }

  async function saveTime() {
    const st = $('#stateTime');
    try {
      const tz = $('#tzSelect').value;
      if (tz && tz !== (state.time || {}).timezone) {
        const res = await postJson('/api/system/time', { timezone: tz });
        if (!res.ok) throw new Error(res.error || 'не удалось сменить пояс');
      }
      const res2 = await postJson('/api/system/time', {
        locale: $('#langSelect').value,
        time_format: $('#timeFormat').value
      });
      if (!res2.ok) throw new Error(res2.error || 'не удалось сменить язык');
      st.textContent = 'Сохранено';
      await loadTime();
    } catch (err) { st.textContent = 'Ошибка'; toastError(err); }
  }

  // ---------- питание ----------
  function renderPower() {
    const data = state.power || {};
    const sel = $('#powerProfile');
    const profiles = data.profiles || [];
    sel.innerHTML = profiles.length
      ? profiles.map(p => `<option value="${esc(p)}"${p === data.profile ? ' selected' : ''}>${esc(p)}</option>`).join('')
      : '<option value="">недоступно</option>';
    sel.disabled = !data.available;
    $('#idleMinutes').value = data.idle_minutes == null ? 0 : data.idle_minutes;
    $('#suspendMinutes').value = data.suspend_minutes == null ? 0 : data.suspend_minutes;
    $('#lidAction').value = data.lid_action || 'suspend';
    const hint = $('#powerHint');
    if (!data.available) {
      hint.textContent = 'power-profiles-daemon не установлен: профиль недоступен, остальные настройки сохраняются в профиле Infinity OS.';
    } else if (!data.hypridle && !data.swayidle) {
      hint.textContent = 'power-profiles-daemon доступен. Демон управления простоями (swayidle) не установлен, поэтому таймауты экрана сохраняются, но применятся после его установки.';
    } else {
      hint.textContent = 'Профиль применяется сразу. Таймауты передаются демону управления простоями.';
    }
  }

  function renderScenario(data) {
    const current = (data && (data.scenario || 'auto')) || 'auto';
    document.querySelectorAll('#scenarioSeg button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.scenario === current);
    });
    const hint = $('#scenarioHint');
    if (!hint) return;
    const effective = (data && data.effective) || current;
    hint.textContent = 'Сценарий: ' + current + ' · сейчас: ' + effective +
      (data && data.on_ac ? ' · питание от сети' : ' · батарея ' + ((data && data.battery) || 100) + '%');
  }

  async function loadScenario() {
    try { state.scenario = await api('/api/system/profile'); }
    catch (e) { state.scenario = {}; }
    renderScenario(state.scenario);
  }

  async function loadPower() {
    try { state.power = await api('/api/system/power'); } catch (e) { state.power = {}; }
    renderPower();
    loadScenario();
  }

  async function savePower() {
    const st = $('#statePower');
    try {
      const res = await postJson('/api/system/power', {
        profile: $('#powerProfile').value,
        idle_minutes: Number($('#idleMinutes').value || 0),
        suspend_minutes: Number($('#suspendMinutes').value || 0),
        lid_action: $('#lidAction').value
      });
      if (!res.ok) throw new Error(res.error || 'не удалось применить');
      st.textContent = 'Сохранено';
      await loadPower();
    } catch (err) { st.textContent = 'Ошибка'; toastError(err); }
  }

  // ---------- устройства ----------
  function renderDevices() {
    const p = state.printers || {};
    const box = $('#printersBox');
    if (!p.available) {
      box.innerHTML = '<div class="hint">CUPS не установлен — печать недоступна.</div>';
      $('#printerHint').textContent = '';
    } else if (!(p.printers || []).length) {
      box.innerHTML = '<div class="hint">Принтеры не найдены.</div>';
      $('#printerHint').textContent = '';
    } else {
      box.innerHTML = (p.printers || []).map(item =>
        `<div class="row"><span>${esc(item.name)}${item.name === p.default ? ' · по умолчанию' : ''}</span>
          <button class="btn" data-printer="${esc(item.name)}">Сделать основным</button></div>`).join('');
      $('#printerHint').textContent = 'Управление заданиями печати доступно через CUPS.';
    }
    const b = state.bluetooth || {};
    $('#btToggle').checked = !!b.enabled;
    $('#btToggle').disabled = !b.available;
    const bbox = $('#bluetoothBox');
    if (!b.available) {
      bbox.innerHTML = '<div class="hint">BlueZ не установлен.</div>';
    } else if (!(b.devices || []).length) {
      bbox.innerHTML = '<div class="hint">Сопряжённых устройств нет.</div>';
    } else {
      bbox.innerHTML = (b.devices || []).map(item =>
        `<div class="row"><span>${esc(item.name)}</span><span class="muted">${esc(item.mac)}</span></div>`).join('');
    }
    const c = state.clipboard || {};
    const known = typeof c.available === 'boolean';
    // Неизвестный статус (запрос не прошёл) не должен блокировать
    // переключатель: иначе настройка выглядит «мёртвой» без объяснения.
    const available = known ? c.available : true;
    const enabled = !!c.enabled;
    const toggle = $('#clipToggle');
    toggle.checked = enabled;
    toggle.disabled = false;
    toggle.title = available ? '' : 'wl-clipboard не найден в системе';
    const status = $('#clipStatus');
    if (status) {
      const dot = '<span class="state-dot' + (enabled ? ' on' : '') + '"></span>';
      const text = !available
        ? 'История недоступна'
        : enabled
          ? 'История включена' + (c.count ? ' · записей: ' + c.count : '')
          : 'История выключена';
      status.innerHTML = dot + '<span>' + text + '</span>';
      status.title = !known ? 'Не удалось проверить состояние — попробуйте включить' : '';
    }
    $('#stateClip').textContent = '';
    $('#clipHint').textContent = !available
      ? 'wl-clipboard не установлен — история недоступна. Установите пакет wl-clipboard.'
      : enabled
        ? 'Хранится только локально, пароли не записываются. Выключение очищает историю. Открыть: SUPER+Shift+V.'
        : 'Выключено. Включите переключатель — новые записи появятся сразу. Пароли не записываются.';
  }

  async function loadDevices() {
    try { state.printers = await api('/api/system/printers'); } catch (e) { state.printers = {}; }
    try { state.bluetooth = await api('/api/system/bluetooth'); } catch (e) { state.bluetooth = {}; }
    try { state.clipboard = await api('/api/clipboard/status'); } catch (e) { state.clipboard = {}; }
    renderDevices();
  }

  // ---------- хранилище ----------
  function renderStorage() {
    const s = state.storage || {};
    const box = $('#storageBox');
    const mounts = s.mounts || [];
    box.innerHTML = mounts.length ? mounts.map(m =>
      `<div class="row"><span>${esc(m.target)}</span>
        <span class="muted">${fmtBytes(m.used)} из ${fmtBytes(m.total)} · ${m.percent}%</span></div>` +
      `<div class="meter"><i style="width:${m.percent}%"></i></div>`).join('')
      : '<div class="hint">Разделы не найдены.</div>';
    const c = s.caches || {};
    $('#cacheBox').innerHTML = [
      ['Кэш пользователя', c.user_cache],
      ['Эскизы', c.thumbnails],
      ['Корзина (карантин)', c.trash],
      ['Кэш пакетов', c.packages]
    ].map(([label, value]) =>
      `<div class="row"><span>${esc(label)}</span><span class="muted">${fmtBytes(value || 0)}</span></div>`).join('');

    const u = state.updates || {};
    const ub = $('#updatesBox');
    if (!u.ok) {
      ub.innerHTML = '<div class="hint">Не удалось проверить обновления.</div>';
    } else if (!(u.updates || []).length) {
      ub.innerHTML = '<div class="hint">Обновлений нет. Локальный репозиторий: ' +
        (u.local_repo ? 'подключён.' : 'не подключён.') + '</div>';
    } else {
      ub.innerHTML = '<div class="hint">Доступно обновлений: <b>' + u.count + '</b></div>' +
        (u.updates || []).slice(0, 12).map(item =>
          `<div class="row"><span>${esc(item.name)}</span><span class="muted">${esc(item.old)} → ${esc(item.new)}</span></div>`).join('');
    }
  }

  async function loadStorage() {
    try { state.storage = await api('/api/system/storage'); } catch (e) { state.storage = {}; }
    try { state.updates = await api('/api/system/updates'); } catch (e) { state.updates = {}; }
    renderStorage();
  }

  async function cleanCaches() {
    const st = $('#stateClean');
    try {
      const res = await postJson('/api/system/storage/clean', {});
      if (!res.ok) throw new Error(res.error || 'не удалось очистить');
      st.textContent = 'Удалено объектов: ' + res.removed;
      await loadStorage();
    } catch (err) { st.textContent = 'Ошибка'; toastError(err); }
  }

  async function syncUpdates() {
    const st = $('#stateUpdates');
    st.textContent = 'Обновляю систему…';
    try {
      const res = await postJson('/api/system/updates/sync', {});
      if (!res.ok) throw new Error(res.error || 'не удалось обновить систему');
      st.textContent = 'Готово';
      await loadStorage();
    } catch (err) { st.textContent = 'Ошибка'; toastError(err); }
  }

  // ---------- приложения по умолчанию ----------
  function renderDefaults() {
    const d = state.defaults || {};
    const query = (($('#defaultsSearch') || {}).value || '').trim().toLowerCase();
    const apps = (d.apps || []).filter(app =>
      !query || String(app.name || '').toLowerCase().includes(query));
    $('#defaultsBox').innerHTML = (d.kinds || []).map(kind =>
      `<div class="row"><span>${esc(kind.label)}</span>
        <select data-kind="${esc(kind.id)}">
          <option value="">системный по умолчанию</option>
          ${apps.map(app => `<option value="${esc(app.id)}.desktop"${app.id + '.desktop' === kind.current ? ' selected' : ''}>${esc(app.name)}</option>`).join('')}
        </select></div>`).join('');
  }

  async function loadDefaults() {
    try { state.defaults = await api('/api/system/defaults'); } catch (e) { state.defaults = {}; }
    const search = $('#defaultsSearch');
    if (search && !search.dataset.bound) {
      search.dataset.bound = '1';
      search.addEventListener('input', renderDefaults);
    }
    renderDefaults();
  }

  function bindExtended() {
    $('#saveTime').addEventListener('click', saveTime);
    $('#savePower').addEventListener('click', savePower);
    const resetDefaults = $('#resetDefaults');
    if (resetDefaults) resetDefaults.addEventListener('click', async () => {
      if (!confirm('Сбросить пользовательские mimeapps.list?')) return;
      try {
        const res = await postJson('/api/system/defaults/reset', {});
        if (!res.ok) throw new Error(res.error || 'не удалось сбросить');
        await loadDefaults();
        setState('stateDefaults', 'Сброшено');
      } catch (err) { toastError(err); }
    });
    document.querySelectorAll('#scenarioSeg button').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const res = await postJson('/api/system/profile', { scenario: btn.dataset.scenario });
          if (!res.ok) throw new Error(res.error || 'не удалось применить сценарий');
          await loadPower();
          toast('Сценарий: ' + (res.effective || res.scenario));
        } catch (err) { toastError(err); }
      });
    });
    $('#cleanCache').addEventListener('click', cleanCaches);
    $('#syncUpdates').addEventListener('click', syncUpdates);
    $('#btToggle').addEventListener('change', async (e) => {
      try {
        const res = await postJson('/api/system/bluetooth', { enabled: e.target.checked });
        if (!res.ok) throw new Error(res.error || 'не удалось переключить Bluetooth');
        await loadDevices();
      } catch (err) { toastError(err); await loadDevices(); }
    });
    $('#clipToggle').addEventListener('change', async (e) => {
      try {
        const res = await postJson('/api/clipboard/toggle', { enabled: e.target.checked });
        if (!res.ok) throw new Error(res.error || 'не удалось переключить историю');
        await loadDevices();
        setState('stateClip', e.target.checked ? 'Включено' : 'Выключено');
      } catch (err) {
        await loadDevices();
        const hint = $('#clipHint');
        if (hint) hint.textContent = (err && err.message) || 'Не удалось переключить историю';
        toastError(err);
      }
    });
    $('#clipOpen').addEventListener('click', async () => {
      try {
        const res = await postJson('/api/clipboard/panel', {});
        if (!res.ok) throw new Error(res.error || 'оболочка не запущена');
      } catch (err) { toastError(err); }
    });
    $('#clipClear').addEventListener('click', async () => {
      try {
        await postJson('/api/clipboard/clear', {});
        $('#stateClip').textContent = 'Очищено';
        await loadDevices();
      } catch (err) { toastError(err); }
    });
    const pbox = $('#printersBox');
    if (pbox) pbox.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-printer]');
      if (!btn) return;
      try {
        const res = await postJson('/api/system/printers', { name: btn.dataset.printer });
        if (!res.ok) throw new Error(res.error || 'не удалось выбрать принтер');
        await loadDevices();
      } catch (err) { toastError(err); }
    });
    const dbox = $('#defaultsBox');
    if (dbox) dbox.addEventListener('change', async (e) => {
      const sel = e.target.closest('select[data-kind]');
      if (!sel) return;
      try {
        const res = await postJson('/api/system/defaults', { kind: sel.dataset.kind, app: sel.value });
        if (!res.ok) throw new Error(res.error || 'не удалось назначить');
        toast('Обработчик обновлён');
      } catch (err) { toastError(err); await loadDefaults(); }
    });
  }

  // ---------- мультимедиа ----------
  let mediaData = null;

  async function loadMedia() {
    try { mediaData = await api('/api/system/media'); }
    catch (e) { mediaData = { config: {}, detected: {} }; }
    const cfg = mediaData.config || {};
    const det = mediaData.detected || {};
    $('#mediaHwdec').value = cfg.hwdec || 'auto';
    $('#mediaSmooth').checked = cfg.video_smooth !== false;
    $('#mediaVm').checked = !!cfg.vm_compat;
    $('#mediaGsk').value = cfg.gsk_renderer || 'auto';
    const yes = v => v ? 'есть' : 'нет';
    $('#mediaDetected').textContent =
      'Обнаружено: ' + (det.vendor || 'неизвестно') + ' ' + (det.product || '') +
      (det.vm ? ' (виртуальная машина)' : ' (физическая машина)') +
      '. GPU: ' + (det.gpu || 'не определён') + '.';
    const tools = $('#mediaTools');
    if (tools) {
      tools.innerHTML = [
        ['mpv', yes(det.mpv)],
        ['VA-API (vainfo)', yes(det.vaapi)],
        ['ffmpeg', yes(det.ffmpeg)]
      ].map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('');
    }
  }

  function bindMedia() {
    const save = $('#saveMedia');
    if (save) save.addEventListener('click', async () => {
      const payload = {
        hwdec: $('#mediaHwdec').value,
        video_smooth: $('#mediaSmooth').checked,
        vm_compat: $('#mediaVm').checked,
        gsk_renderer: $('#mediaGsk').value
      };
      try {
        const res = await postJson('/api/system/media', payload);
        if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
        state.cfg.media = Object.assign({}, state.cfg.media, payload);
        setState('stateMedia', 'Сохранено — перезапустите оболочку', 'ok');
        toast('Настройки мультимедиа сохранены');
        await loadMedia();
      } catch (err) { setState('stateMedia', 'Ошибка', 'error'); toastError(err); }
    });
  }

  // ---------- речь: TTS/STT ----------
  let speechData = null;
  let speechModels = { models: [] };

  function setSelectSafe(sel, value) {
    if (!sel) return;
    const wanted = String(value == null ? '' : value);
    if (Array.prototype.some.call(sel.options, o => o.value === wanted)) {
      sel.value = wanted;
      return;
    }
    const fallback = Array.prototype.find.call(sel.options, o => o.value === 'auto')
      || Array.prototype.find.call(sel.options, o => o.value === 'local')
      || sel.options[0];
    if (fallback) sel.value = fallback.value;
  }

  function renderSpeechModels(kind) {
    const sel = $('#' + kind + 'ModelSelect');
    if (!sel) return;
    const pathInput = $('#' + (kind === 'tts' ? 'ttsModel' : 'sttModel'));
    const current = pathInput ? pathInput.value.trim() : '';
    const list = (speechModels.models || []).filter(m => m.kind === kind);
    sel.innerHTML = '';
    if (!list.length) {
      const empty = document.createElement('option');
      empty.value = '';
      empty.textContent = 'нет доступных моделей';
      sel.appendChild(empty);
      return;
    }
    list.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.title + (m.installed ? ' · скачана' : ' · не скачана');
      if (current && (current === m.target || current === m.configured)) opt.selected = true;
      sel.appendChild(opt);
    });
    const chosen = list.find(m => current && (current === m.target || current === m.configured));
    if (!chosen) sel.value = (list.find(m => m.installed) || list[0]).id;
  }

  async function loadSpeechModels() {
    try { speechModels = await api('/api/speech/models'); }
    catch (e) { speechModels = { models: [] }; }
    renderSpeechModels('tts');
    renderSpeechModels('stt');
    const piperBtn = $('#ttsPiperInstall');
    if (piperBtn) piperBtn.hidden = !!speechModels.piper_bin;
  }

  function watchSpeechDownload(id, kind) {
    const label = $('#' + kind + 'ModelProgress');
    const tick = async () => {
      try {
        const res = await api('/api/speech/models/progress?id=' + encodeURIComponent(id));
        speechModels = res.models || speechModels;
        const job = res.progress || {};
        if (job.state === 'downloading' || job.state === 'queued') {
          const total = job.total || 1;
          const pct = Math.min(100, Math.round((job.downloaded || 0) * 100 / total));
          if (label) label.textContent = 'Скачивание: ' + pct + '%';
          setTimeout(tick, 800);
        } else if (job.state === 'unpacking') {
          if (label) label.textContent = 'Распаковка движка…';
          setTimeout(tick, 800);
        } else if (job.state === 'error') {
          if (label) label.textContent = 'Ошибка: ' + (job.error || 'неизвестно');
          toastError(new Error(job.error || 'Не удалось скачать модель'));
        } else {
          if (label) label.textContent = 'Готово — модель скачана и применена.';
          await loadSpeechModels();
          await loadSpeech();
        }
      } catch (err) {
        if (label) label.textContent = String(err.message || err);
      }
    };
    tick();
  }

  async function downloadSpeechModel(kind, modelId) {
    const sel = $('#' + kind + 'ModelSelect');
    const id = modelId || (sel && sel.value);
    if (!id) { toastError(new Error('Сначала выберите модель')); return; }
    try {
      const res = await postJson('/api/speech/models/download', { id });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Не удалось начать скачивание');
      watchSpeechDownload(id, kind);
    } catch (err) { toastError(err); }
  }

  async function pickSpeechModel(kind) {
    const input = $('#' + (kind === 'tts' ? 'ttsModel' : 'sttModel'));
    try {
      const res = await postJson('/api/file/pick', {
        title: kind === 'tts' ? 'Выберите модель TTS' : 'Выберите модель STT',
        start: '~'
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Диалог недоступен');
      if (!res.path) return;
      const saved = await postJson('/api/speech/models/path', { kind, path: res.path });
      if (!saved || !saved.ok) throw new Error((saved && saved.error) || 'Не удалось сохранить путь');
      if (input) input.value = res.path;
      if ($('#' + kind + 'ModelProgress')) {
        $('#' + kind + 'ModelProgress').textContent = 'Путь сохранён: ' + res.path;
      }
      await loadSpeech();
    } catch (err) { toastError(err); }
  }

  async function loadSpeech() {
    try { speechData = await api('/api/settings/speech'); }
    catch (e) { speechData = { tts: {}, stt: {}, availability: {} }; }
    const tts = speechData.tts || {};
    const stt = speechData.stt || {};
    $('#ttsEnabled').checked = tts.enabled !== false;
    $('#ttsProvider').value = tts.provider || (tts.engine === 'openai' ? 'openai' : 'local');
    setSelectSafe($('#ttsEngine'), tts.engine === 'custom' ? 'command' : (tts.engine || 'auto'));
    if ($('#ttsEngine')) $('#ttsEngine').disabled = $('#ttsProvider').value !== 'local';
    if ($('#ttsProvider').value !== 'local') {
      $('#ttsCloudModel').value = tts.model || '';
      $('#ttsModel').value = '';
    } else {
      $('#ttsModel').value = tts.model || '';
      $('#ttsCloudModel').value = '';
    }
    $('#ttsSpeaker').value = tts.speaker || tts.voice || '';
    $('#ttsRate').value = tts.rate != null ? tts.rate : 1.0;
    $('#ttsPitch').value = tts.pitch != null ? tts.pitch : 0;
    $('#ttsUrl').value = tts.url || '';
    $('#ttsKey').value = tts.api_key || '';
    if ($('#ttsCommand')) $('#ttsCommand').value = tts.command || '';
    $('#sttEnabled').checked = stt.enabled !== false;
    $('#sttProvider').value = stt.provider || (stt.engine === 'openai' ? 'openai' : 'local');
    setSelectSafe($('#sttEngine'), stt.engine || 'local');
    if ($('#sttProvider').value !== 'local') {
      $('#sttCloudModel').value = stt.model || '';
      $('#sttModel').value = '';
    } else {
      $('#sttModel').value = stt.model || '';
      $('#sttCloudModel').value = '';
    }
    $('#sttLanguage').value = stt.language || 'ru';
    $('#sttUrl').value = stt.url || '';
    $('#sttKey').value = stt.api_key || '';
    if ($('#sttCommand')) $('#sttCommand').value = stt.command || '';
    await loadSpeechModels();
    try { state.speechGlobal = await api('/api/speech/global'); }
    catch (e) { state.speechGlobal = {}; }
    renderSpeechGlobal();
    updateSpeechLabels();
    const av = speechData.availability || {};
    const yes = v => v ? 'есть' : 'нет';
    const ttsLocal = (av.tts_engines || []).filter(e => e.kind === 'local' && e.available)
      .map(e => e.label).join(', ') || 'нет';
    const sttLocal = (av.stt_engines || []).filter(e => e.kind === 'local' && e.available)
      .map(e => e.label).join(', ') || 'нет';
    $('#ttsAvail').textContent =
      'Доступно локально: ' + ttsLocal + '. Облако: ' + (av.tts_cloud ? 'выбрано' : 'не выбрано') +
      '. Модель TTS: ' + yes(av.tts && av.tts.model_exists) + '.';
    $('#sttAvail').textContent =
      'Доступно локально: ' + sttLocal + '. Облако: ' + (av.stt_cloud ? 'выбрано' : 'не выбрано') +
      '. Модель STT: ' + yes(av.stt && av.stt.model_exists) + '.';
  }

  function updateSpeechLabels() {
    const rate = $('#ttsRate');
    const pitch = $('#ttsPitch');
    if (rate) $('#ttsRateVal').textContent = parseFloat(rate.value).toFixed(1);
    if (pitch) $('#ttsPitchVal').textContent = pitch.value;
  }

  function renderSpeechGlobal() {
    const g = state.speechGlobal || {};
    $('#gsEnabled').checked = !!g.enabled;
    const bits = [];
    bits.push('TTS: ' + (g.tts_available ? 'готов' : 'не настроен'));
    bits.push('STT: ' + (g.stt_available ? 'готов' : 'не настроен'));
    if (!g.paste_available) bits.push('нет wtype — вставка недоступна');
    if (!g.record_available) bits.push('нет pw-record — микрофон недоступен');
    const states = { reading: 'читает', listening: 'слушает',
      transcribing: 'распознаёт', idle: 'ожидает' };
    const current = states[g.state] || g.state || 'ожидает';
    bits.push('состояние: ' + current);
    if (g.error) bits.push('ошибка: ' + g.error);
    $('#gsState').textContent = bits.join(' · ');
    $('#gsHint').textContent = g.enabled
      ? 'Глобальная речь включена. Бинды активны, микрофон пишется только по нажатию.'
      : 'Пока выключено, бинды молчат и микрофон не пишется. Модели и голос берутся из настроек TTS/STT выше.';
  }

  async function refreshSpeechGlobal() {
    try { state.speechGlobal = await api('/api/speech/global'); }
    catch (e) { /* оставляем прежнее состояние */ }
    renderSpeechGlobal();
  }

  function bindSpeech() {
    ['ttsRate', 'ttsPitch'].forEach(id => {
      const el = $('#' + id);
      if (el) el.addEventListener('input', updateSpeechLabels);
    });
    const save = $('#saveSpeech');
    if (save) save.addEventListener('click', async () => {
      const payload = {
        tts: {
          enabled: $('#ttsEnabled').checked,
          provider: $('#ttsProvider').value,
          engine: $('#ttsEngine').value,
          model: $('#ttsProvider').value === 'local'
            ? $('#ttsModel').value.trim() : $('#ttsCloudModel').value.trim(),
          piper_bin: (speechData && speechData.tts && speechData.tts.piper_bin) || '',
          command: $('#ttsCommand') ? $('#ttsCommand').value.trim() : '',
          speaker: $('#ttsSpeaker').value.trim(),
          voice: $('#ttsSpeaker').value.trim(),
          rate: parseFloat($('#ttsRate').value) || 1.0,
          pitch: parseInt($('#ttsPitch').value, 10) || 0,
          url: $('#ttsUrl').value.trim(),
          api_key: $('#ttsKey').value,
          selection_enabled: true
        },
        stt: {
          enabled: $('#sttEnabled').checked,
          provider: $('#sttProvider').value,
          engine: $('#sttEngine').value,
          model: $('#sttProvider').value === 'local'
            ? $('#sttModel').value.trim() : $('#sttCloudModel').value.trim(),
          command: $('#sttCommand') ? $('#sttCommand').value.trim() : '',
          language: $('#sttLanguage').value,
          url: $('#sttUrl').value.trim(),
          api_key: $('#sttKey').value
        }
      };
      try {
        await postJson('/api/settings/speech', payload);
        state.cfg.tts = payload.tts;
        state.cfg.stt = payload.stt;
        setState('stateSpeech', 'Сохранено');
        toast('Настройки речи сохранены');
        await loadSpeech();
      } catch (err) { setState('stateSpeech', 'Ошибка', 'error'); toastError(err); }
    });
    const gsToggle = $('#gsEnabled');
    if (gsToggle) gsToggle.addEventListener('change', async () => {
      try {
        await postJson('/api/speech/global/enabled', { enabled: gsToggle.checked });
        await refreshSpeechGlobal();
      } catch (err) {
        toastError(err);
        gsToggle.checked = !gsToggle.checked;
      }
    });
    const gsRead = $('#gsReadTest');
    if (gsRead) gsRead.addEventListener('click', async () => {
      try {
        const res = await postJson('/api/speech/global', {
          action: 'read',
          text: 'Привет! Это проверка глобальной речи Infinity OS.'
        });
        if (res && res.ok === false) setState('gsState', res.error || 'Ошибка', 'error');
        setTimeout(refreshSpeechGlobal, 700);
      } catch (err) { toastError(err); }
    });
    const gsMic = $('#gsMicTest');
    if (gsMic) gsMic.addEventListener('click', async () => {
      try {
        const res = await postJson('/api/speech/global', { action: 'dictate' });
        if (res && res.ok === false) setState('gsState', res.error || 'Ошибка', 'error');
        setTimeout(refreshSpeechGlobal, 500);
        setTimeout(refreshSpeechGlobal, 2500);
      } catch (err) { toastError(err); }
    });
    const ttsDownload = $('#ttsModelDownload');
    if (ttsDownload) ttsDownload.addEventListener('click', () => downloadSpeechModel('tts'));
    const sttDownload = $('#sttModelDownload');
    if (sttDownload) sttDownload.addEventListener('click', () => downloadSpeechModel('stt'));
    const ttsPick = $('#ttsModelPick');
    if (ttsPick) ttsPick.addEventListener('click', () => pickSpeechModel('tts'));
    const sttPick = $('#sttModelPick');
    if (sttPick) sttPick.addEventListener('click', () => pickSpeechModel('stt'));
    const piperInstall = $('#ttsPiperInstall');
    if (piperInstall) piperInstall.addEventListener('click', () => {
      const label = $('#ttsModelProgress');
      if (label) label.textContent = 'Скачивание движка Piper…';
      downloadSpeechModel('tts', 'piper-core');
    });
    const ttsProvider = $('#ttsProvider');
    if (ttsProvider) ttsProvider.addEventListener('change', () => {
      if ($('#ttsEngine')) $('#ttsEngine').disabled = ttsProvider.value !== 'local';
    });
  }

  // ---------- AI / llama.cpp ----------
  let aiData = null;

  async function loadAi() {
    try { aiData = await api('/api/ai/status'); }
    catch (e) { aiData = { config: {}, status: {}, models: [] }; }
    const cfg = aiData.config || {};
    $('#aiProvider').value = cfg.provider || 'local';
    $('#aiBaseUrl').value = cfg.base_url || '';
    $('#aiCloudModel').value = cfg.cloud_model || 'gpt-4o-mini';
    $('#aiKey').value = cfg.api_key || '';
    $('#aiFallback').checked = cfg.fallback_local !== false;
    $('#aiUrl').value = cfg.url || 'http://127.0.0.1:8091/v1';
    $('#aiPort').value = cfg.port || 8091;
    $('#aiCtx').value = cfg.ctx || 8192;
    $('#aiGpu').value = cfg.gpu_layers != null ? cfg.gpu_layers : 99;
    $('#aiThreads').value = cfg.threads || 0;
    $('#aiBatch').value = cfg.batch || 2048;
    $('#aiUbatch').value = cfg.ubatch || 512;
    $('#aiParallel').value = cfg.parallel || 1;
    $('#aiFlash').value = cfg.flash_attn || 'auto';
    $('#aiMlock').checked = !!cfg.mlock;
    $('#aiNoMmap').checked = !!cfg.no_mmap;
    $('#aiTopP').value = cfg.top_p != null ? cfg.top_p : 0.95;
    $('#aiTopK').value = cfg.top_k != null ? cfg.top_k : 40;
    $('#aiRepeat').value = cfg.repeat_penalty != null ? cfg.repeat_penalty : 1.1;
    $('#aiSeed').value = cfg.seed != null ? cfg.seed : -1;
    $('#aiMinP').value = cfg.min_p != null ? cfg.min_p : 0.05;
    $('#aiTypicalP').value = cfg.typical_p != null ? cfg.typical_p : 1.0;
    $('#aiRepeatLastN').value = cfg.repeat_last_n != null ? cfg.repeat_last_n : 64;
    $('#aiThreadsBatch').value = cfg.threads_batch != null ? cfg.threads_batch : -1;
    $('#aiThreadsHttp').value = cfg.threads_http != null ? cfg.threads_http : 0;
    $('#aiCacheK').value = cfg.cache_type_k || '';
    $('#aiCacheV').value = cfg.cache_type_v || '';
    $('#aiContBatch').checked = cfg.cont_batching !== false;
    $('#aiJinja').checked = cfg.jinja !== false;
    $('#aiCustomCmd').value = cfg.custom_cmd || '';
    $('#aiMmproj').value = cfg.mmproj || '';
    $('#aiWarmup').checked = cfg.warmup !== false;
    $('#aiNoKvOffload').checked = !!cfg.no_kv_offload;
    $('#aiKvUnified').checked = !!cfg.kv_unified;
    $('#aiCacheReuse').value = cfg.cache_reuse != null ? cfg.cache_reuse : 0;
    $('#aiDefragThold').value = cfg.defrag_thold != null ? cfg.defrag_thold : -1;
    $('#aiNoContextShift').checked = !!cfg.no_context_shift;
    $('#aiSwaFull').checked = !!cfg.swa_full;
    $('#aiAlias').value = cfg.alias || '';
    $('#aiServerKey').value = cfg.server_api_key || '';
    $('#aiServerTimeout').value = cfg.server_timeout || 600;
    $('#aiMetrics').checked = !!cfg.metrics;
    $('#aiSlots').checked = cfg.slots !== false;
    $('#aiNoWebui').checked = !!cfg.no_webui;
    $('#aiNuma').value = cfg.numa || '';
    $('#aiTensorSplit').value = cfg.tensor_split || '';
    $('#aiMainGpu').value = cfg.main_gpu || 0;
    $('#aiSplitMode').value = cfg.split_mode || '';
    $('#aiPrio').value = cfg.prio || 0;
    $('#aiPrioBatch').value = cfg.prio_batch || 0;
    $('#aiNPredict').value = cfg.n_predict != null ? cfg.n_predict : -1;
    $('#aiKeep').value = cfg.keep != null ? cfg.keep : 0;
    $('#aiReasoningBudget').value = cfg.reasoning_budget != null ? cfg.reasoning_budget : -1;
    $('#aiDynatempRange').value = cfg.dynatemp_range != null ? cfg.dynatemp_range : 0;
    $('#aiDynatempExp').value = cfg.dynatemp_exp != null ? cfg.dynatemp_exp : 1;
    $('#aiXtcProbability').value = cfg.xtc_probability != null ? cfg.xtc_probability : 0;
    $('#aiXtcThreshold').value = cfg.xtc_threshold != null ? cfg.xtc_threshold : 0.1;
    $('#aiIgnoreEos').checked = !!cfg.ignore_eos;
    $('#aiRopeScaling').value = cfg.rope_scaling || '';
    $('#aiRopeFreqBase').value = cfg.rope_freq_base || 0;
    $('#aiRopeFreqScale').value = cfg.rope_freq_scale || 0;
    $('#aiTemp').value = cfg.temperature != null ? cfg.temperature : 0.7;
    $('#aiTempVal').textContent = parseFloat($('#aiTemp').value).toFixed(2);
    $('#aiMaxTokens').value = cfg.max_tokens || 2048;
    $('#aiAutostart').checked = cfg.autostart !== false;
    $('#aiModelPath').value = cfg.model || '';
    const models = aiData.models || [];
    $('#aiModel').innerHTML = '<option value="">— из списка моделей —</option>' +
      models.map(m => `<option value="${esc(m.path)}">${esc(m.name)}</option>`).join('');
    if (cfg.model) $('#aiModel').value = cfg.model;
    const st = aiData.status || {};
    const bridge = aiData.bridge || {};
    const provider = cfg.provider || 'local';
    const label = provider === 'local' ? 'llama.cpp' : ('облако · ' + provider);
    $('#aiStatus').textContent = (bridge.running || st.running)
      ? `${label} готов${bridge.model ? ' · ' + bridge.model : ''}. Hermes: ${st.hermes && st.hermes.running ? 'запущен' : 'остановлен'}.`
      : `${label}: не готов. Hermes: ${st.hermes && st.hermes.running ? 'запущен' : 'остановлен'}.`;
    refreshAiCommand();
    refreshAiLog();
    loadMcp();
  }

  // ---------- Обновление Hermes ----------
  function renderHermesUpdate() {
    const st = state.hermesUpdate || {};
    const cur = $('#hermesCurrentVersion');
    if (cur) cur.textContent = st.current || '—';
    const apply = $('#hermesApply');
    if (apply) apply.disabled = !(state.hermesUpdateCheck && state.hermesUpdateCheck.available);
    const info = $('#hermesUpdateInfo');
    if (!info) return;
    const bits = [];
    if (st.profile_exists) bits.push('профиль сохранён');
    if ((st.releases || []).length) bits.push('версий: ' + st.releases.length);
    if ((st.backups || []).length) bits.push('бэкапов: ' + st.backups.length);
    if (st.running) bits.push('Hermes запущен');
    if (!info.dataset.checked) {
      info.textContent = 'Текущая версия: ' + (st.current || '—') +
        (bits.length ? '. ' + bits.join(', ') : '') +
        '. Проверка ещё не выполнялась.';
    }
  }

  async function loadHermesUpdate() {
    try {
      state.hermesUpdate = await api('/api/hermes/update');
      renderHermesUpdate();
    } catch (e) {
      setState('stateHermesUpdate', 'Недоступно', 'error');
    }
  }

  async function checkHermesUpdate() {
    const url = ($('#hermesUpdateUrl') && $('#hermesUpdateUrl').value || '').trim();
    setState('stateHermesUpdate', 'Проверяю…');
    try {
      const res = await postJson('/api/hermes/update/check', { url });
      state.hermesUpdateCheck = res;
      const info = $('#hermesUpdateInfo');
      if (info) info.dataset.checked = '1';
      if (res.error) {
        setState('stateHermesUpdate', 'Ошибка', 'error');
        if (info) info.textContent = res.error;
      } else if (res.available) {
        setState('stateHermesUpdate', 'Есть обновление', 'ok');
        if (info) info.textContent = 'Доступна версия ' + res.latest +
          ' (сейчас ' + res.current + '). ' + ((res.manifest && res.manifest.notes) || '');
      } else {
        setState('stateHermesUpdate', 'Актуально', 'ok');
        if (info) info.textContent = 'Обновлений нет: установлена версия ' + res.current + '.';
      }
      await loadHermesUpdate();
    } catch (err) {
      setState('stateHermesUpdate', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function applyHermesUpdate() {
    const manifest = (state.hermesUpdateCheck || {}).manifest;
    if (!manifest) { toast('Сначала проверьте обновление'); return; }
    setState('stateHermesUpdate', 'Устанавливаю…');
    const btn = $('#hermesApply');
    if (btn) btn.disabled = true;
    try {
      const res = await postJson('/api/hermes/update/apply', { manifest });
      if (!res.ok) throw new Error(res.error || 'обновление не установлено');
      setState('stateHermesUpdate', 'Готово', 'ok');
      toast('Hermes обновлён до ' + (res.version || ''));
      state.hermesUpdateCheck = null;
      await loadHermesUpdate();
    } catch (err) {
      setState('stateHermesUpdate', 'Ошибка', 'error');
      toastError(err);
      await loadHermesUpdate();
    }
  }

  async function rollbackHermesUpdate() {
    if (!confirm('Откатить Hermes к предыдущей версии? Профиль и настройки сохранятся.')) return;
    setState('stateHermesUpdate', 'Откатываю…');
    try {
      const res = await postJson('/api/hermes/update/rollback', {});
      if (!res.ok) throw new Error(res.error || 'откат не выполнен');
      setState('stateHermesUpdate', 'Откат выполнен', 'ok');
      toast('Hermes откатан');
      state.hermesUpdateCheck = null;
      await loadHermesUpdate();
    } catch (err) {
      setState('stateHermesUpdate', 'Ошибка', 'error');
      toastError(err);
    }
  }

  // ---------- MCP ----------
  async function loadMcp() {
    try {
      const data = await api('/api/mcp');
      const cfg = (data && data.config) || {};
      $('#mcpEnabled').checked = cfg.enabled !== false;
      $('#mcpWrite').checked = !!cfg.allow_write;
      $('#mcpAudit').checked = cfg.audit !== false;
      const lines = (data && data.audit && data.audit.lines) || [];
      const log = $('#mcpLog');
      log.textContent = lines.length ? lines.join('\n') : 'Журнал вызовов MCP пуст.';
      if (lines.length) log.scrollTop = log.scrollHeight;
    } catch (e) {
      setState('stateMcp', 'Недоступно', 'error');
    }
  }

  async function saveMcp() {
    try {
      const res = await postJson('/api/mcp', {
        enabled: $('#mcpEnabled').checked,
        allow_write: $('#mcpWrite').checked,
        audit: $('#mcpAudit').checked
      });
      if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
      setState('stateMcp', 'Сохранено');
    } catch (err) {
      setState('stateMcp', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function showAiState(text, kind) { setState('stateAi', text, kind); }

  // Поля формы AI → конфиг. Один источник для сохранения и предпросмотра
  // команды, чтобы они не расходились.
  function aiConfigFromForm() {
    const model = $('#aiModelPath').value.trim() || $('#aiModel').value;
    const num = (sel, dflt) => {
      const v = parseFloat($(sel).value);
      return Number.isFinite(v) ? v : dflt;
    };
    return {
      provider: $('#aiProvider').value,
      url: $('#aiUrl').value.trim(),
      base_url: $('#aiBaseUrl').value.trim(),
      api_key: $('#aiKey').value,
      cloud_model: $('#aiCloudModel').value.trim(),
      fallback_local: $('#aiFallback').checked,
      port: Math.round(num('#aiPort', 8091)),
      model: model,
      ctx: Math.round(num('#aiCtx', 8192)),
      gpu_layers: Math.round(num('#aiGpu', 99)),
      threads: Math.round(num('#aiThreads', 0)),
      batch: Math.round(num('#aiBatch', 2048)),
      ubatch: Math.round(num('#aiUbatch', 512)),
      parallel: Math.round(num('#aiParallel', 1)),
      flash_attn: $('#aiFlash').value,
      mlock: $('#aiMlock').checked,
      no_mmap: $('#aiNoMmap').checked,
      top_p: num('#aiTopP', 0.95),
      top_k: Math.round(num('#aiTopK', 40)),
      repeat_penalty: num('#aiRepeat', 1.1),
      seed: Math.round(num('#aiSeed', -1)),
      min_p: num('#aiMinP', 0.05),
      typical_p: num('#aiTypicalP', 1.0),
      repeat_last_n: Math.round(num('#aiRepeatLastN', 64)),
      threads_batch: Math.round(num('#aiThreadsBatch', -1)),
      threads_http: Math.round(num('#aiThreadsHttp', 0)),
      cache_type_k: $('#aiCacheK').value,
      cache_type_v: $('#aiCacheV').value,
      cont_batching: $('#aiContBatch').checked,
      jinja: $('#aiJinja').checked,
      custom_cmd: $('#aiCustomCmd').value.trim(),
      mmproj: $('#aiMmproj').value.trim(),
      warmup: $('#aiWarmup').checked,
      no_kv_offload: $('#aiNoKvOffload').checked,
      kv_unified: $('#aiKvUnified').checked,
      cache_reuse: Math.round(num('#aiCacheReuse', 0)),
      defrag_thold: num('#aiDefragThold', -1),
      no_context_shift: $('#aiNoContextShift').checked,
      swa_full: $('#aiSwaFull').checked,
      alias: $('#aiAlias').value.trim(),
      server_api_key: $('#aiServerKey').value.trim(),
      server_timeout: Math.round(num('#aiServerTimeout', 600)),
      metrics: $('#aiMetrics').checked,
      slots: $('#aiSlots').checked,
      no_webui: $('#aiNoWebui').checked,
      numa: $('#aiNuma').value,
      tensor_split: $('#aiTensorSplit').value.trim(),
      main_gpu: Math.round(num('#aiMainGpu', 0)),
      split_mode: $('#aiSplitMode').value,
      prio: Math.round(num('#aiPrio', 0)),
      prio_batch: Math.round(num('#aiPrioBatch', 0)),
      n_predict: Math.round(num('#aiNPredict', -1)),
      keep: Math.round(num('#aiKeep', 0)),
      reasoning_budget: Math.round(num('#aiReasoningBudget', -1)),
      dynatemp_range: num('#aiDynatempRange', 0),
      dynatemp_exp: num('#aiDynatempExp', 1),
      xtc_probability: num('#aiXtcProbability', 0),
      xtc_threshold: num('#aiXtcThreshold', 0.1),
      ignore_eos: $('#aiIgnoreEos').checked,
      rope_scaling: $('#aiRopeScaling').value,
      rope_freq_base: num('#aiRopeFreqBase', 0),
      rope_freq_scale: num('#aiRopeFreqScale', 0),
      autostart: $('#aiAutostart').checked,
      temperature: num('#aiTemp', 0.7),
      max_tokens: Math.round(num('#aiMaxTokens', 2048))
    };
  }

  async function refreshAiCommand() {
    try {
      const res = await postJson('/api/ai/command-preview', { config: aiConfigFromForm() });
      $('#aiCommand').textContent = res.command || '—';
    } catch (e) {
      $('#aiCommand').textContent = 'Не удалось собрать команду';
    }
  }

  async function refreshAiLog() {
    setState('stateAiLog', 'Загрузка…', 'muted');
    try {
      const res = await postJson('/api/ai/log', { lines: 200 });
      const lines = (res && res.lines) || [];
      const log = $('#aiLog');
      log.textContent = lines.length
        ? lines.join('\n')
        : (res && res.path
            ? 'Журнал пуст: ' + res.path
            : 'Журнал llama-server появится после запуска движка.');
      log.scrollTop = log.scrollHeight;
      setState('stateAiLog', lines.length ? 'Обновлено' : 'Нет записей', 'muted');
    } catch (err) {
      setState('stateAiLog', 'Ошибка', 'error');
    }
  }

  function bindAi() {
    $('#aiTemp').addEventListener('input', () => {
      $('#aiTempVal').textContent = parseFloat($('#aiTemp').value).toFixed(2);
    });
    $('#aiModel').addEventListener('change', () => {
      if ($('#aiModel').value) $('#aiModelPath').value = '';
    });
    $('#aiTest').addEventListener('click', async () => {
      showAiState('Проверяю…', 'muted');
      try {
        const res = await postJson('/api/ai/test', {
          url: $('#aiUrl').value.trim(),
          provider: $('#aiProvider').value,
          base_url: $('#aiBaseUrl').value.trim(),
          api_key: $('#aiKey').value
        });
        if (res.ok) showAiState('Движок отвечает', 'ok');
        else showAiState(res.error || 'Нет ответа', 'error');
      } catch (err) { showAiState('Ошибка', 'error'); toastError(err); }
    });
    $('#aiStart').addEventListener('click', async () => {
      showAiState('Запускаю…', 'muted');
      try {
        const model = $('#aiModelPath').value.trim() || $('#aiModel').value;
        const res = await postJson('/api/ai/start', { model });
        if (!res.ok) throw new Error(res.error || 'не удалось запустить');
        showAiState('Запущен', 'ok');
        setTimeout(loadAi, 1200);
      } catch (err) { showAiState('Ошибка', 'error'); toastError(err); }
    });
    $('#aiStop').addEventListener('click', async () => {
      try {
        await postJson('/api/ai/stop', {});
        showAiState('Остановлен', 'muted');
        await loadAi();
      } catch (err) { toastError(err); }
    });
    $('#aiLogRefresh').addEventListener('click', () => {
      refreshAiCommand();
      refreshAiLog();
    });
    async function loadAiHelp(refresh) {
      setState('stateAiHelp', 'Читаю --help…', 'muted');
      try {
        const res = await postJson('/api/ai/help', { refresh: !!refresh });
        if (!res.ok) throw new Error(res.error || 'llama-server не найден');
        $('#aiHelp').textContent = res.text || '(пусто)';
        setState('stateAiHelp', res.cached ? 'Из кэша' : 'Загружено', 'ok');
      } catch (err) {
        $('#aiHelp').textContent = String(err.message || err);
        setState('stateAiHelp', 'Ошибка', 'error');
      }
    }
    $('#aiHelpLoad').addEventListener('click', () => loadAiHelp(false));
    $('#aiHelpRefresh').addEventListener('click', () => loadAiHelp(true));
    ['mcpEnabled', 'mcpWrite', 'mcpAudit'].forEach(id => {
      $('#' + id).addEventListener('change', saveMcp);
    });
    $('#mcpLogRefresh').addEventListener('click', async () => {
      await loadMcp();
      setState('stateMcp', 'Обновлено', 'muted');
    });
    $('#saveAi').addEventListener('click', async () => {
      const payload = aiConfigFromForm();
      try {
        const res = await postJson('/api/ai', payload);
        if (!res.ok) throw new Error(res.error || 'не удалось сохранить');
        state.cfg.ai = res.config || payload;
        setState('stateAiSave', 'Сохранено');
        toast('Настройки AI сохранены');
        await loadAi();
      } catch (err) { setState('stateAiSave', 'Ошибка', 'error'); toastError(err); }
    });
  }

  // ---------- поповеры и обзор оформления ----------
  function clampNum(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function colorAlpha(value, percent) {
    if (!value) return '';
    let hex = String(value).trim();
    if (/^#[0-9a-f]{3}$/i.test(hex)) {
      hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    }
    if (/^#[0-9a-f]{6}$/i.test(hex)) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${(percent / 100).toFixed(3)})`;
    }
    return `color-mix(in srgb, ${hex} ${percent}%, transparent)`;
  }

  function popoverValues() {
    const v = id => {
      const el = $('#' + id);
      return el ? el.value : '';
    };
    const c = id => {
      const el = $('#' + id);
      return el ? !!el.checked : false;
    };
    return {
      radius: clampNum(v('popRadius'), 0, 34, 18),
      bg: (v('popBg') || '').trim(),
      bg2: (v('popBg2') || '').trim(),
      gradient: c('popGradient'),
      gradient_angle: clampNum(v('popGradientAngle'), 0, 360, 135),
      opacity: clampNum(v('popOpacity'), 40, 100, 94),
      border: clampNum(v('popBorder'), 0, 4, 1),
      border_color: (v('popBorderColor') || '').trim(),
      shadow: c('popShadow'),
      shadow_range: clampNum(v('popShadowRange'), 0, 70, 30),
      shadow_opacity: clampNum(v('popShadowOpacity'), 0, 80, 35),
      padding: clampNum(v('popPadding'), 6, 30, 14),
      gap: clampNum(v('popGap'), 2, 24, 10),
      text_color: (v('popText') || '').trim(),
      muted_color: (v('popMuted') || '').trim(),
      accent: (v('popAccent') || '').trim(),
      blur: c('popBlur'),
      blur_strength: clampNum(v('popBlurStrength'), 0, 40, 18),
      scale: clampNum(v('popScale'), 80, 140, 100),
      offset: clampNum(v('popOffset'), 0, 32, 8),
      animation: v('popAnimation') || 'jelly',
      animation_ms: clampNum(v('popAnimationMs'), 80, 800, 180),
      tab_style: v('popTabStyle') || 'pills',
      tab_icons: c('popTabIcons'),
      show_tabs: c('popShowTabs'),
      show_titles: c('popShowTitles'),
      density: v('popDensity') || 'comfortable'
    };
  }

  function previewPopover() {
    const p = popoverValues();
    const shell = $('#popPreviewShell');
    if (!shell) return;
    const bg = p.bg || 'var(--bg2)';
    const bg2 = p.bg2 || bg;
    const bgA = p.bg ? colorAlpha(p.bg, p.opacity)
      : `color-mix(in srgb, var(--bg2) ${p.opacity}%, transparent)`;
    const bg2A = p.bg2 ? colorAlpha(p.bg2, p.opacity) : bgA;
    const background = p.gradient && p.bg2
      ? `linear-gradient(${p.gradient_angle}deg, ${bgA}, ${bg2A})`
      : bgA;
    const densityGap = p.density === 'compact' ? Math.max(2, p.gap - 3)
      : p.density === 'spacious' ? p.gap + 4 : p.gap;
    const accent = p.accent || 'var(--accent)';
    shell.style.setProperty('--prev-radius', p.radius + 'px');
    shell.style.setProperty('--prev-bg', background);
    shell.style.setProperty('--prev-tabs-bg', background);
    shell.style.setProperty('--prev-border', p.border + 'px');
    shell.style.setProperty('--prev-border-color', p.border_color || 'transparent');
    shell.style.setProperty('--prev-padding', p.padding + 'px');
    shell.style.setProperty('--prev-gap', densityGap + 'px');
    shell.style.setProperty('--prev-text', p.text_color || 'var(--text)');
    shell.style.setProperty('--prev-muted', p.muted_color || 'var(--text3)');
    shell.style.setProperty('--prev-accent', accent);
    shell.style.setProperty('--prev-accent-soft',
      p.accent ? colorAlpha(p.accent, 18) : 'var(--accent-light)');
    const shadow = p.shadow
      ? `0 ${p.shadow_range}px ${p.shadow_range * 2}px rgba(0, 0, 0, ${(p.shadow_opacity / 100).toFixed(3)})`
      : 'none';
    shell.style.setProperty('--prev-shadow', shadow);
    const tabs = $('#popPreviewTabs');
    if (tabs) tabs.style.display = p.show_tabs ? '' : 'none';
    const title = $('#popPreview .pop-preview-title');
    if (title) title.style.display = p.show_titles ? '' : 'none';
    document.body.dataset.tabStyle = p.tab_style;
  }

  function fillPopover(values) {
    const p = Object.assign({}, POPOVER_DEFAULTS, values || {});
    const set = (id, value) => {
      const el = $('#' + id);
      if (el) el.value = value;
    };
    const check = (id, value) => {
      const el = $('#' + id);
      if (el) el.checked = !!value;
    };
    set('popRadius', p.radius);
    set('popOpacity', p.opacity);
    set('popPadding', p.padding);
    set('popGap', p.gap);
    set('popBorder', p.border);
    set('popShadowRange', p.shadow_range);
    set('popShadowOpacity', p.shadow_opacity);
    set('popBlurStrength', p.blur_strength);
    set('popGradientAngle', p.gradient_angle);
    set('popScale', p.scale);
    set('popOffset', p.offset);
    set('popAnimationMs', p.animation_ms);
    set('popTabStyle', p.tab_style);
    set('popDensity', p.density);
    set('popAnimation', p.animation);
    check('popShadow', p.shadow);
    check('popBlur', p.blur);
    check('popGradient', p.gradient);
    check('popTabIcons', p.tab_icons);
    check('popShowTabs', p.show_tabs);
    check('popShowTitles', p.show_titles);
    set('popBg', p.bg);
    set('popBg2', p.bg2);
    set('popBorderColor', p.border_color);
    set('popText', p.text_color);
    set('popMuted', p.muted_color);
    set('popAccent', p.accent);
    const labels = {
      popRadiusVal: p.radius, popOpacityVal: p.opacity, popPaddingVal: p.padding,
      popGapVal: p.gap, popBorderVal: p.border, popShadowRangeVal: p.shadow_range,
      popShadowOpacityVal: p.shadow_opacity, popBlurStrengthVal: p.blur_strength,
      popGradientAngleVal: p.gradient_angle, popScaleVal: p.scale,
      popOffsetVal: p.offset, popAnimationMsVal: p.animation_ms
    };
    Object.keys(labels).forEach(id => {
      const el = $('#' + id);
      if (el) el.textContent = labels[id];
    });
    const pairs = {
      popBg: ['popBgPick', '#151b23'],
      popBg2: ['popBg2Pick', '#1d2633'],
      popBorderColor: ['popBorderColorPick', '#2e3a4b'],
      popText: ['popTextPick', '#eef2f8'],
      popMuted: ['popMutedPick', '#9aa8bb'],
      popAccent: ['popAccentPick', '#8a7ae0']
    };
    Object.keys(pairs).forEach(textId => {
      const pick = $('#' + pairs[textId][0]);
      const value = ($('#' + textId) || {}).value || '';
      if (pick && /^#[0-9a-f]{6}$/i.test(value)) pick.value = value;
      else if (pick && !pick.dataset.touched) pick.value = pairs[textId][1];
    });
    state.popover = p;
    previewPopover();
  }

  async function loadPopover() {
    const p = Object.assign({}, POPOVER_DEFAULTS,
      (state.cfg && state.cfg.popover) || {});
    fillPopover(p);
    $$('.pop-preset').forEach(btn => btn.classList.remove('active'));
  }

  async function savePopover() {
    const p = popoverValues();
    setState('statePopover', 'Сохраняю…', 'muted');
    try {
      await postJson('/api/config', { popover: p });
      state.cfg = state.cfg || {};
      state.cfg.popover = p;
      state.popover = p;
      renderAppearanceHub();
      setState('statePopover', 'Сохранено');
      toast('Оформление поповеров сохранено');
    } catch (err) {
      setState('statePopover', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function applyPopoverPreset(name) {
    const preset = POPOVER_PRESETS[name];
    if (!preset) return;
    fillPopover(Object.assign({}, POPOVER_DEFAULTS, preset));
    $$('.pop-preset').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.popPreset === name);
    });
    await savePopover();
  }

  function renderAppearanceHub() {
    const cfg = state.cfg || {};
    const app = cfg.appearance || {};
    const panel = cfg.panel || {};
    const p = Object.assign({}, POPOVER_DEFAULTS, cfg.popover || {});
    const themes = {
      light: 'Светлая', dark: 'Тёмная', midnight: 'Полночь', sepia: 'Сепия',
      forest: 'Лес', ocean: 'Океан', rose: 'Роза', paper: 'Бумага'
    };
    const docks = {
      classic: 'Классический', islands: 'Острова', dynamic: 'Динамический',
      minimal: 'Минимальный'
    };
    const set = (id, value) => {
      const el = $('#' + id);
      if (el) el.textContent = value;
    };
    set('hubTheme', themes[cfg.theme] || cfg.theme || '—');
    set('hubAccent', app.accent || 'из темы');
    set('hubDock', docks[panel.dock_layout] || panel.dock_layout || '—');
    set('hubPopover', `${p.radius} px · ${p.opacity}%`);
  }

  function bindAppearanceHub() {
    $$('[data-open-view]').forEach(btn => {
      btn.addEventListener('click', () => openView(btn.dataset.openView));
    });
  }

  function bindPopoverInputs() {
    const refresh = () => previewPopover();
    const ranges = [
      ['popRadius', 'popRadiusVal'], ['popOpacity', 'popOpacityVal'],
      ['popPadding', 'popPaddingVal'], ['popGap', 'popGapVal'],
      ['popBorder', 'popBorderVal'], ['popShadowRange', 'popShadowRangeVal'],
      ['popShadowOpacity', 'popShadowOpacityVal'],
      ['popBlurStrength', 'popBlurStrengthVal'],
      ['popGradientAngle', 'popGradientAngleVal'],
      ['popScale', 'popScaleVal'], ['popOffset', 'popOffsetVal'],
      ['popAnimationMs', 'popAnimationMsVal']
    ];
    ranges.forEach(([id, out]) => {
      const input = $('#' + id);
      if (!input) return;
      const update = () => {
        const el = $('#' + out);
        if (el) el.textContent = input.value;
        refresh();
      };
      input.addEventListener('input', update);
      input.addEventListener('change', update);
    });
    ['popShadow', 'popBlur', 'popGradient', 'popTabIcons', 'popShowTabs',
     'popShowTitles', 'popTabStyle', 'popDensity', 'popAnimation'].forEach(id => {
      const el = $('#' + id);
      if (el) {
        el.addEventListener('change', refresh);
        el.addEventListener('input', refresh);
      }
    });
    const colorPairs = [
      ['popBg', 'popBgPick'], ['popBg2', 'popBg2Pick'],
      ['popBorderColor', 'popBorderColorPick'], ['popText', 'popTextPick'],
      ['popMuted', 'popMutedPick'], ['popAccent', 'popAccentPick']
    ];
    colorPairs.forEach(([textId, pickId]) => {
      const text = $('#' + textId);
      const pick = $('#' + pickId);
      if (text) text.addEventListener('input', () => {
        if (pick && /^#[0-9a-f]{6}$/i.test(text.value.trim())) {
          pick.value = text.value.trim();
          pick.dataset.touched = '1';
        }
        refresh();
      });
      if (pick) pick.addEventListener('input', () => {
        if (text) text.value = pick.value;
        pick.dataset.touched = '1';
        refresh();
      });
    });
    const apply = $('#popApply');
    if (apply) apply.addEventListener('click', savePopover);
    const reset = $('#popReset');
    if (reset) reset.addEventListener('click', async () => {
      fillPopover(POPOVER_DEFAULTS);
      $$('.pop-preset').forEach(btn => btn.classList.remove('active'));
      await savePopover();
    });
    $$('.pop-preset').forEach(btn => {
      btn.addEventListener('click', () => applyPopoverPreset(btn.dataset.popPreset));
    });
  }

  // ---------- доступность ----------
  function applyA11yClasses() {
    const a = state.a11y || {};
    document.body.classList.toggle('a11y-large-targets', a.large_targets === true);
    document.body.classList.toggle('a11y-high-contrast', a.high_contrast === true);
    document.body.classList.toggle('a11y-reduce-motion', a.reduce_motion === true);
    if (window.infinityA11yApply) window.infinityA11yApply();
  }

  function renderA11y(st) {
    state.a11y = st || {};
    const set = (id, value) => {
      const el = $('#' + id);
      if (el) el.checked = !!value;
    };
    set('a11yScreenReader', st && st.screen_reader);
    set('a11yLargeTargets', st && st.large_targets);
    set('a11yHighContrast', st && st.high_contrast);
    set('a11yReduceMotion', st && st.reduce_motion);
    const orca = $('#a11yOrcaState');
    if (orca) {
      orca.textContent = !st ? '—'
        : !st.orca_available ? 'Orca не установлен'
        : st.orca_running ? 'запущен' : 'остановлен';
    }
    const atspi = $('#a11yAtspiState');
    if (atspi) atspi.textContent = st && st.atspi ? 'доступна' : 'не активна';
    applyA11yClasses();
  }

  async function loadA11y() {
    try {
      renderA11y(await api('/api/system/a11y'));
    } catch (err) {
      setState('stateA11y', 'Недоступно', 'error');
    }
  }

  async function saveA11y() {
    const payload = {
      screen_reader: $('#a11yScreenReader').checked,
      large_targets: $('#a11yLargeTargets').checked,
      high_contrast: $('#a11yHighContrast').checked,
      reduce_motion: $('#a11yReduceMotion').checked
    };
    setState('stateA11ySave', 'Сохраняю…', 'muted');
    try {
      const st = await postJson('/api/system/a11y', payload);
      renderA11y(st);
      setState('stateA11ySave', 'Сохранено');
      toast('Настройки доступности сохранены');
    } catch (err) {
      setState('stateA11ySave', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function bindA11y() {
    const save = $('#saveA11y');
    if (save) save.addEventListener('click', saveA11y);
    const launch = $('#a11yLaunch');
    if (launch) launch.addEventListener('click', async () => {
      setState('stateA11y', 'Запускаю…', 'muted');
      try {
        const st = await postJson('/api/system/a11y', { screen_reader: true });
        renderA11y(st);
        setState('stateA11y', st.orca_running ? 'Orca запущен' : 'Orca не запустился', st.orca_running ? 'ok' : 'error');
      } catch (err) {
        setState('stateA11y', 'Ошибка', 'error');
        toastError(err);
      }
    });
    ['a11yLargeTargets', 'a11yHighContrast', 'a11yReduceMotion'].forEach(id => {
      const el = $('#' + id);
      if (!el) return;
      el.addEventListener('change', () => {
        state.a11y = state.a11y || {};
        const key = id.replace('a11y', '').replace(/^./, c => c.toLowerCase());
        state.a11y[key] = el.checked;
        applyA11yClasses();
      });
    });
  }

  // ---------- система и службы ----------
  function renderDeTools(st) {
    state.deTools = st || {};
    const p = st.printers || {};
    const printBox = $('#dePrinters');
    if (printBox) {
      const rows = (p.printers || []).map(item => `
        <div class="row"><span>${esc(item.name)}${item.name === p.default ? ' · по умолчанию' : ''}</span>
          <button class="btn" data-de-printer="${esc(item.name)}">По умолчанию</button></div>`).join('');
      printBox.innerHTML = rows || '<div class="hint">Принтеры не найдены.</div>';
    }
    const scanBox = $('#deScanners');
    if (scanBox) {
      const rows = (p.scanners || []).map(item =>
        `<div class="row"><span>${esc(item.name)}</span><span class="muted">${esc(item.id)}</span></div>`).join('');
      scanBox.innerHTML = rows || '<div class="hint">Сканеры не найдены.</div>';
    }
    const sessions = $('#deSessions');
    if (sessions) {
      const rows = (st.sessions && st.sessions.sessions || []).map(item => `
        <div class="row"><span>${esc(item.user)} · ${esc(item.tty || item.seat || item.id)}${item.current ? ' · текущий' : ''}</span>
          <span style="display:flex;gap:6px">
            ${item.current ? '' : `<button class="btn" data-de-session="${esc(item.id)}" data-de-session-mode="activate">Переключиться</button>`}
            <button class="btn" data-de-session="${esc(item.id)}" data-de-session-mode="terminate">${item.current ? 'Выйти' : 'Завершить'}</button>
          </span></div>`).join('');
      sessions.innerHTML = rows || '<div class="hint">Активные сеансы не найдены.</div>';
    }
    const disks = $('#deDisks');
    if (disks) {
      const rows = (st.disks && st.disks.devices || []).filter(d =>
        ['part', 'crypt', 'lvm'].includes(d.type) || d.mountpoint
      ).slice(0, 24).map(d => {
        const label = d.label || d.model || d.name;
        const action = d.mountpoint
          ? `<button class="btn" data-de-unmount="${esc(d.path)}">Отмонтировать</button>`
          : (d.fstype ? `<button class="btn" data-de-mount="${esc(d.path)}">Смонтировать</button>` : '');
        return `<div class="row"><span>${esc(label)} · ${esc(d.size)} · ${esc(d.fstype || d.type)}${d.mountpoint ? ' → ' + esc(d.mountpoint) : ''}</span>${action}</div>`;
      }).join('');
      disks.innerHTML = rows || '<div class="hint">Разделы не найдены.</div>';
    }
    const net = $('#deNetwork');
    if (net) {
      const rows = (st.network && st.network.connections || []).map(c => `
        <div class="row"><span>${esc(c.name)} · ${esc(c.type)}${c.active ? ' · подключено' : ''}</span>
          <button class="btn" data-de-net="${esc(c.name)}" data-de-up="${c.active ? '0' : '1'}">${c.active ? 'Отключить' : 'Подключить'}</button></div>`).join('');
      net.innerHTML = rows || '<div class="hint">Проводные и VPN-соединения не найдены.</div>';
    }
    const power = $('#dePower');
    if (power) {
      const profiles = (st.power && st.power.profiles) || [];
      const current = (st.power && st.power.profile) || '';
      power.innerHTML = profiles.length
        ? profiles.map(profile => `<button class="btn ${profile === current ? 'primary' : ''}" data-de-power="${esc(profile)}">${esc(profile)}</button>`).join(' ')
        : '<div class="hint">power-profiles-daemon недоступен.</div>';
    }
    const services = $('#deServices');
    if (services) {
      const rows = (st.services && st.services.services || []).slice(0, 80).map(item => `
        <div class="row"><span>${esc(item.unit)}</span>
          <button class="btn" data-de-service="${esc(item.unit)}" data-de-enabled="${item.enabled ? '0' : '1'}">${item.enabled ? 'Выключить' : 'Включить'}</button></div>`).join('');
      services.innerHTML = rows || '<div class="hint">Пользовательские службы не найдены.</div>';
    }
    const logs = $('#deLogs');
    if (logs && st.logs) {
      const lines = st.logs.lines || [];
      logs.textContent = lines.length ? lines.join('\n') : (st.logs.error || 'Журнал пуст.');
    }
  }

  async function loadDeTools() {
    try {
      renderDeTools(await api('/api/system/de'));
      setState('stateDeTools', 'Готово');
    } catch (err) {
      setState('stateDeTools', 'Недоступно', 'error');
    }
  }

  async function deAction(payload) {
    setState('stateDeTools', 'Применяю…', 'muted');
    try {
      const res = await postJson('/api/system/de', payload);
      if (!res.ok) throw new Error(res.error || 'действие не выполнено');
      await loadDeTools();
    } catch (err) {
      setState('stateDeTools', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function bindDeTools() {
    const view = $('#view-detools');
    if (!view) return;
    view.addEventListener('click', async event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.dataset.deLaunch) {
        return deAction({ action: 'launch', tool: target.dataset.deLaunch });
      }
      if (target.dataset.dePrinter) {
        return deAction({ action: 'printer_default', name: target.dataset.dePrinter });
      }
      if (target.dataset.deSession) {
        const mode = target.dataset.deSessionMode || 'terminate';
        if (mode === 'terminate' && !confirm('Завершить сеанс? Текущий сеанс вернёт на экран входа.')) return;
        return deAction({ action: 'session', id: target.dataset.deSession, mode });
      }
      if (target.dataset.deMount) {
        return deAction({ action: 'mount', device: target.dataset.deMount });
      }
      if (target.dataset.deUnmount) {
        return deAction({ action: 'unmount', device: target.dataset.deUnmount });
      }
      if (target.dataset.deNet) {
        return deAction({ action: 'network', name: target.dataset.deNet,
                          up: target.dataset.deUp === '1' });
      }
      if (target.dataset.dePower) {
        setState('stateDeTools', 'Переключаю профиль…', 'muted');
        try {
          const res = await postJson('/api/system/power', { profile: target.dataset.dePower });
          if (!res.ok) throw new Error(res.error || 'профиль не применён');
          await loadDeTools();
        } catch (err) { setState('stateDeTools', 'Ошибка', 'error'); toastError(err); }
        return;
      }
      if (target.dataset.deService) {
        return deAction({ action: 'service', unit: target.dataset.deService,
                          enabled: target.dataset.deEnabled === '1' });
      }
    });
    const refresh = $('#deLogsRefresh');
    if (refresh) refresh.addEventListener('click', () => deAction({ action: 'logs' }));
  }

  // ---------- разрешения Flatpak ----------
  const FLATPAK_GROUP_LABELS = {
    share: 'Сеть и IPC', socket: 'Сокеты', device: 'Устройства',
    filesystem: 'Файлы'
  };
  const FLATPAK_VALUE_LABELS = {
    network: 'Сеть', ipc: 'IPC', wayland: 'Wayland', x11: 'X11',
    pulseaudio: 'Звук', dri: 'GPU (DRI)', all: 'Все устройства',
    home: 'Домашний каталог', host: 'Вся система',
    'xdg-download': 'Загрузки'
  };

  function renderFlatpakApps() {
    const box = $('#flatpakApps');
    if (!box) return;
    const field = $('#flatpakSearch');
    const term = String((field && field.value) || '').trim().toLowerCase();
    const rows = ((state.flatpak && state.flatpak.apps) || []).filter(app =>
      !term || String(app.name || '').toLowerCase().includes(term) ||
      String(app.id || '').toLowerCase().includes(term));
    if (!rows.length) {
      box.innerHTML = '<div class="hint">Приложения Flatpak не найдены.</div>';
      return;
    }
    box.innerHTML = rows.map(app => {
      const active = state.flatpakSelected === app.id;
      return `<button type="button" data-flatpak-app="${esc(app.id)}" style="display:flex;width:100%;justify-content:space-between;gap:8px;text-align:left;background:${active ? 'var(--hover)' : 'none'};border:0;border-radius:8px;padding:6px 8px;color:inherit;cursor:pointer">
        <b>${esc(app.name || app.id)}</b>
        <span class="hint" style="font-size:11px">${esc(app.version || '')}${app.origin ? ' · ' + esc(app.origin) : ''}</span>
      </button>`;
    }).join('');
  }

  function renderFlatpakDetails(st) {
    const box = $('#flatpakDetails');
    const save = $('#saveFlatpakPerms');
    const reset = $('#resetFlatpakPerms');
    if (!box) return;
    if (!st || !st.id || st.available === false) {
      box.innerHTML = '<div class="hint">Выберите приложение слева.</div>';
      if (save) save.disabled = true;
      if (reset) reset.disabled = true;
      return;
    }
    const catalog = st.catalog || {};
    const enabled = (st.permissions && st.permissions.enabled) || {};
    const disabled = (st.permissions && st.permissions.disabled) || {};
    const groups = Object.keys(catalog);
    if (!groups.length) {
      box.innerHTML = '<div class="hint">Нет доступных прав.</div>';
      if (save) save.disabled = true;
      if (reset) reset.disabled = true;
      return;
    }
    box.innerHTML = `<div class="hint" style="margin-bottom:8px">${esc(st.id)}</div>` +
      groups.map(group => {
        const values = catalog[group] || [];
        const on = enabled[group] || [];
        const off = disabled[group] || [];
        return `<div style="margin-bottom:10px"><b>${esc(FLATPAK_GROUP_LABELS[group] || group)}</b>` +
          values.map(value => {
            const checked = on.includes(value);
            const blocked = off.includes(value);
            return `<div class="row"><span>${esc(FLATPAK_VALUE_LABELS[value] || value)}${blocked ? ' · запрещено' : ''}</span>
              <label class="switch"><input type="checkbox" data-flatpak-group="${esc(group)}" data-flatpak-value="${esc(value)}"${checked ? ' checked' : ''}><span></span></label></div>`;
          }).join('') + '</div>';
      }).join('');
    if (save) save.disabled = false;
    if (reset) reset.disabled = false;
    const raw = $('#flatpakRaw');
    if (raw) raw.textContent = st.raw || '—';
  }

  async function selectFlatpakApp(id) {
    state.flatpakSelected = id;
    renderFlatpakApps();
    setState('stateFlatpakPerms', 'Читаю права…', 'muted');
    try {
      const st = await postJson('/api/system/flatpak', {
        action: 'overrides', app: id
      });
      state.flatpakOverrides = st;
      renderFlatpakDetails(st);
      setState('stateFlatpakPerms', st.ok ? 'Готово' : 'Недоступно',
               st.ok ? '' : 'error');
    } catch (err) {
      setState('stateFlatpakPerms', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function loadFlatpak() {
    renderFlatpakApps();
    try {
      const st = await api('/api/system/flatpak');
      state.flatpak = st;
      renderFlatpakApps();
      if (!st.available) setState('stateFlatpak', 'Flatpak не установлен', 'muted');
      else setState('stateFlatpak', `${st.count || 0} приложений`);
      if (state.flatpakSelected) {
        const found = (st.apps || []).some(app => app.id === state.flatpakSelected);
        if (found) selectFlatpakApp(state.flatpakSelected);
      }
    } catch (err) {
      setState('stateFlatpak', 'Недоступно', 'error');
    }
  }

  async function saveFlatpakPerms() {
    if (!state.flatpakSelected) return;
    const permissions = {};
    $$('#flatpakDetails input[data-flatpak-group]').forEach(input => {
      const group = input.dataset.flatpakGroup;
      if (!permissions[group]) permissions[group] = [];
      if (input.checked) permissions[group].push(input.dataset.flatpakValue);
    });
    setState('stateFlatpakPerms', 'Сохраняю…', 'muted');
    try {
      const st = await postJson('/api/system/flatpak', {
        action: 'set_overrides', app: state.flatpakSelected, permissions
      });
      if (!st.ok) throw new Error(st.error || 'не сохранено');
      state.flatpakOverrides = st;
      renderFlatpakDetails(st);
      setState('stateFlatpakPerms', st.saved ? 'Сохранено' : 'Без изменений');
      toast(st.saved ? 'Права Flatpak обновлены' : 'Права не изменились');
    } catch (err) {
      setState('stateFlatpakPerms', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function resetFlatpakPerms() {
    if (!state.flatpakSelected) return;
    if (!confirm('Сбросить все пользовательские overrides для этого приложения?')) return;
    setState('stateFlatpakPerms', 'Сбрасываю…', 'muted');
    try {
      const st = await postJson('/api/system/flatpak', {
        action: 'reset_overrides', app: state.flatpakSelected
      });
      if (!st.ok) throw new Error(st.error || 'не сброшено');
      state.flatpakOverrides = st;
      renderFlatpakDetails(st);
      setState('stateFlatpakPerms', 'Сброшено');
      toast('Overrides сброшены');
    } catch (err) {
      setState('stateFlatpakPerms', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function bindFlatpak() {
    const box = $('#flatpakApps');
    if (box) box.addEventListener('click', e => {
      const btn = e.target.closest('[data-flatpak-app]');
      if (btn) selectFlatpakApp(btn.dataset.flatpakApp);
    });
    const search = $('#flatpakSearch');
    if (search) search.addEventListener('input', renderFlatpakApps);
    const refresh = $('#refreshFlatpak');
    if (refresh) refresh.addEventListener('click', loadFlatpak);
    const save = $('#saveFlatpakPerms');
    if (save) save.addEventListener('click', saveFlatpakPerms);
    const reset = $('#resetFlatpakPerms');
    if (reset) reset.addEventListener('click', resetFlatpakPerms);
  }

  // ---------- ShojiWM ----------
  function shojiVal(id) {
    const el = $('#' + id);
    return el ? el.value : '';
  }
  function shojiNum(id, fallback) {
    const el = $('#' + id);
    const value = el ? Number(el.value) : NaN;
    return Number.isFinite(value) ? value : fallback;
  }
  function shojiChecked(id) {
    const el = $('#' + id);
    return !!(el && el.checked);
  }
  function shojiColor(id, fallback) {
    const el = $('#' + id);
    const value = String((el && el.value) || '');
    return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
  }

  function renderShojiwm(st) {
    state.shojiwm = st || {};
    const s = (st && st.settings) || {};
    const w = s.windows || {};
    const fl = s.floating || {};
    const fx = s.effects || {};
    const f = (st && st.frame) || {};
    const setVal = (id, value) => {
      const el = $('#' + id);
      if (el) el.value = value == null ? '' : String(value);
    };
    const setCheck = (id, value) => {
      const el = $('#' + id);
      if (el) el.checked = !!value;
    };
    setVal('shojiMode', w.mode || 'tiling');
    setVal('shojiGaps', w.gaps != null ? w.gaps : 8);
    setVal('shojiOuter', w.outer_gap != null ? w.outer_gap : 12);
    setCheck('shojiSnap', w.snap !== false);
    setCheck('shojiFocusMouse', !!w.focus_follows_mouse);
    setCheck('shojiFrame', f.enabled !== false);
    setVal('shojiFrameHeight', f.height != null ? f.height : 40);
    setVal('shojiFrameRadius', f.radius != null ? f.radius : 12);
    setVal('shojiFrameBorder', f.border != null ? f.border : 1);
    setVal('shojiFrameOpacity', f.opacity != null ? f.opacity : 0.92);
    setVal('shojiFrameBg', f.bg || '#151b23');
    setVal('shojiFrameFg', f.fg || '#e4e8ef');
    setVal('shojiFrameHover', f.hover || '#ef4444');
    setVal('shojiFrameFont', f.font || 'Inter');
    setVal('shojiFrameSize', f.size != null ? f.size : 12);
    setVal('shojiFrameWeight', f.weight != null ? f.weight : 700);
    setVal('shojiFrameAlign', f.align || 'left');
    setCheck('shojiFrameButtons', f.buttons !== false);
    setVal('shojiButtonSize', f.button_size != null ? f.button_size : 22);
    setVal('shojiButtonGap', f.button_gap != null ? f.button_gap : 6);
    setVal('shojiFloatWidth', fl.width != null ? fl.width : 0.55);
    setVal('shojiFloatHeight', fl.height != null ? fl.height : 0.65);
    setVal('shojiFloatAnchor', fl.anchor || 'center');
    setVal('shojiFloatRadius', fl.radius != null ? fl.radius : 14);
    setVal('shojiFloatBorder', fl.border != null ? fl.border : 1);
    setVal('shojiFloatOpacity', fl.opacity != null ? fl.opacity : 1);
    setCheck('shojiFloatShadow', fl.shadow !== false);
    setCheck('shojiAnimations', fx.animations !== false);
    setVal('shojiSpeed', fx.speed != null ? fx.speed : 1);
    setCheck('shojiBlur', !!fx.blur);
    setVal('shojiBlurStrength', fx.blur_strength != null ? fx.blur_strength : 8);
    setCheck('shojiDim', !!fx.dim_inactive);
    setVal('shojiOpen', fx.open || 'spring');
    setVal('shojiClose', fx.close || 'fade');
    const hk = s.hotkeys || {};
    setVal('shojiHotTerminal', hk.terminal || 'SUPER+Return');
    setVal('shojiHotMenu', hk.menu || 'SUPER+D');
    setVal('shojiHotClose', hk.close || 'SUPER+Q');
    setVal('shojiHotFullscreen', hk.fullscreen || 'SUPER+F');
    setVal('shojiHotFloat', hk.float || 'SUPER+V');
    setVal('shojiHotScreenshot', hk.screenshot || 'PRINT');
    setVal('shojiHotLock', hk.lock || 'SUPER+L');
    const installed = $('#shojiInstalled');
    if (installed) {
      installed.textContent = !st ? '—'
        : !st.installed ? 'не найден'
        : st.executable ? 'установлен' : 'нет бита +x';
    }
    const executable = $('#shojiExecutable');
    if (executable) executable.textContent = st && st.executable ? 'да' : 'нет';
    const session = $('#shojiSession');
    if (session) session.textContent = st && st.session ? 'есть' : 'нет';
    const path = $('#shojiPath');
    if (path) path.textContent = (st && st.path) || '—';
    if (st && st.error) setState('stateShojiwm', st.error, 'error');
  }

  async function loadShojiwm() {
    try {
      renderShojiwm(await api('/api/system/shojiwm'));
      if (!(state.shojiwm && state.shojiwm.error)) setState('stateShojiwm', 'Готово');
    } catch (err) {
      setState('stateShojiwm', 'Недоступно', 'error');
    }
    loadGreeter();
    loadShader();
  }

  function renderShader(st) {
    state.shader = st || null;
    const data = st || {};
    const preset = $('#shaderPreset');
    if (preset) {
      const english = !!(window.InfinityI18n && InfinityI18n.lang === 'en');
      preset.innerHTML = (data.presets || []).map(item =>
        `<option value="${esc(item.id)}">${esc(english ? (item.name_en || item.name) : item.name)}</option>`).join('');
    }
    const code = $('#shaderCode');
    if (code && !data.error) code.value = data.code || '';
    const enabled = $('#shaderEnabled');
    if (enabled) enabled.checked = !!data.enabled;
    if (data.error) setState('stateShader', data.error, 'error');
  }

  async function loadShader() {
    try {
      renderShader(await api('/api/system/shojiwm/shader'));
      if (!(state.shader && state.shader.error)) setState('stateShader', 'Готово');
    } catch (e) {
      setState('stateShader', 'Недоступно', 'error');
    }
  }

  async function saveShader() {
    const codeEl = $('#shaderCode');
    if (!codeEl) return;
    setState('stateShader', 'Сохраняю…', 'muted');
    try {
      const st = await postJson('/api/system/shojiwm/shader', {
        action: 'save',
        code: codeEl.value,
        enabled: shojiChecked('shaderEnabled')
      });
      if (!st.ok) throw new Error(st.error || 'не сохранено');
      renderShader(st);
      setState('stateShader', 'Сохранено');
      toast('Шейдер сохранён. Нажмите Super+Shift+R для перезагрузки конфига');
    } catch (err) {
      setState('stateShader', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function resetShader() {
    if (!confirm('Сбросить шейдер к стандартному?')) return;
    setState('stateShader', 'Сбрасываю…', 'muted');
    try {
      const st = await postJson('/api/system/shojiwm/shader', { action: 'reset' });
      if (!st.ok) throw new Error(st.error || 'не сброшено');
      renderShader(st);
      setState('stateShader', 'Сброшено');
      toast('Шейдер сброшен');
    } catch (err) {
      setState('stateShader', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function applyShaderPreset() {
    const select = $('#shaderPreset');
    const code = $('#shaderCode');
    if (!select || !code || !state.shader) return;
    const item = (state.shader.presets || []).find(p => p.id === select.value);
    if (!item) return;
    code.value = item.code || '';
    setState('stateShader', 'Пресет выбран, нажмите «Сохранить шейдер»');
  }

  function bindShader() {
    const save = $('#shaderSave');
    if (save) save.addEventListener('click', saveShader);
    const reset = $('#shaderReset');
    if (reset) reset.addEventListener('click', resetShader);
    const preset = $('#shaderApplyPreset');
    if (preset) preset.addEventListener('click', applyShaderPreset);
  }

  async function loadGreeter() {
    try {
      const data = await api('/api/system/labs');
      const labs = data.labs || {};
      const select = $('#shojiGreeter');
      if (select) select.value = labs.display_manager === 'infinity-greeter'
        ? 'infinity-greeter' : 'sddm';
      const active = $('#shojiGreeterActive');
      if (active) {
        active.textContent = data.active_display_manager === 'infinity-greeter'
          ? 'Infinity Greeter' : 'SDDM';
      }
    } catch (e) {
      setState('stateShojiGreeter', 'Недоступно', 'error');
    }
  }

  async function saveGreeter() {
    const select = $('#shojiGreeter');
    if (!select) return;
    setState('stateShojiGreeter', 'Сохраняю…', 'muted');
    try {
      const res = await postJson('/api/system/labs', {
        display_manager: select.value
      });
      if (!res.ok) throw new Error(res.error || 'не сохранено');
      const active = $('#shojiGreeterActive');
      if (active) {
        active.textContent = res.active_display_manager === 'infinity-greeter'
          ? 'Infinity Greeter' : 'SDDM';
      }
      if (res.apply_hint) {
        setState('stateShojiGreeter', res.apply_hint);
        toast('Выбор сохранён. Для переключения: ' + res.apply_hint);
      } else {
        setState('stateShojiGreeter', 'Сохранено');
        toast('Greeter уже активен');
      }
    } catch (err) {
      setState('stateShojiGreeter', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function shojiwmPayload() {
    return {
      settings: {
        windows: {
          mode: shojiVal('shojiMode') || 'tiling',
          gaps: shojiNum('shojiGaps', 8),
          outer_gap: shojiNum('shojiOuter', 12),
          snap: shojiChecked('shojiSnap'),
          focus_follows_mouse: shojiChecked('shojiFocusMouse')
        },
        floating: {
          width: shojiNum('shojiFloatWidth', 0.55),
          height: shojiNum('shojiFloatHeight', 0.65),
          anchor: shojiVal('shojiFloatAnchor') || 'center',
          radius: shojiNum('shojiFloatRadius', 14),
          border: shojiNum('shojiFloatBorder', 1),
          opacity: shojiNum('shojiFloatOpacity', 1),
          shadow: shojiChecked('shojiFloatShadow')
        },
        effects: {
          animations: shojiChecked('shojiAnimations'),
          speed: shojiNum('shojiSpeed', 1),
          blur: shojiChecked('shojiBlur'),
          blur_strength: shojiNum('shojiBlurStrength', 8),
          dim_inactive: shojiChecked('shojiDim'),
          open: shojiVal('shojiOpen') || 'spring',
          close: shojiVal('shojiClose') || 'fade'
        },
        hotkeys: {
          terminal: shojiVal('shojiHotTerminal') || 'SUPER+Return',
          menu: shojiVal('shojiHotMenu') || 'SUPER+D',
          close: shojiVal('shojiHotClose') || 'SUPER+Q',
          fullscreen: shojiVal('shojiHotFullscreen') || 'SUPER+F',
          float: shojiVal('shojiHotFloat') || 'SUPER+V',
          screenshot: shojiVal('shojiHotScreenshot') || 'PRINT',
          lock: shojiVal('shojiHotLock') || 'SUPER+L'
        }
      },
      frame: {
        enabled: shojiChecked('shojiFrame'),
        height: shojiNum('shojiFrameHeight', 40),
        radius: shojiNum('shojiFrameRadius', 12),
        border: shojiNum('shojiFrameBorder', 1),
        opacity: shojiNum('shojiFrameOpacity', 0.92),
        bg: shojiColor('shojiFrameBg', '#151b23'),
        fg: shojiColor('shojiFrameFg', '#e4e8ef'),
        hover: shojiColor('shojiFrameHover', '#ef4444'),
        font: shojiVal('shojiFrameFont') || 'Inter',
        size: shojiNum('shojiFrameSize', 12),
        weight: shojiNum('shojiFrameWeight', 700),
        align: shojiVal('shojiFrameAlign') || 'left',
        buttons: shojiChecked('shojiFrameButtons'),
        button_size: shojiNum('shojiButtonSize', 22),
        button_gap: shojiNum('shojiButtonGap', 6)
      }
    };
  }

  async function saveShojiwm() {
    setState('stateShojiwm', 'Сохраняю…', 'muted');
    try {
      const st = await postJson('/api/system/shojiwm', shojiwmPayload());
      if (!st.ok) throw new Error(st.error || 'не сохранено');
      renderShojiwm(st);
      setState('stateShojiwm', 'Сохранено');
      toast('Настройки ShojiWM сохранены');
    } catch (err) {
      setState('stateShojiwm', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function bindShojiwm() {
    const save = $('#saveShojiwm');
    if (save) save.addEventListener('click', saveShojiwm);
    const greeter = $('#saveShojiGreeter');
    if (greeter) greeter.addEventListener('click', saveGreeter);
    bindShader();
  }

  // ---------- экспорт/импорт конфигурации ----------
  async function exportConfig() {
    setState('stateConfigIO', 'Готовлю файл…', 'muted');
    try {
      const data = await api('/api/config/export');
      const blob = new Blob([JSON.stringify(data, null, 2)],
                            { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'infinity-shell-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setState('stateConfigIO', 'Скачано');
    } catch (err) {
      setState('stateConfigIO', 'Ошибка', 'error');
      toastError(err);
    }
  }

  async function importConfigFile(file) {
    if (!file) return;
    setState('stateConfigIO', 'Читаю файл…', 'muted');
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch (err) {
      setState('stateConfigIO', 'Некорректный JSON', 'error');
      return;
    }
    if (!confirm('Импортировать настройки? Текущий конфиг будет сохранён в бэкап.')) {
      setState('stateConfigIO', 'Отменено');
      return;
    }
    try {
      const result = await postJson('/api/config/import', payload);
      if (!result.ok) throw new Error(result.error || 'импорт отклонён');
      setState('stateConfigIO', 'Импортировано');
      toast('Настройки импортированы, перезагружаю…');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      setState('stateConfigIO', 'Ошибка', 'error');
      toastError(err);
    }
  }

  function bindConfigIO() {
    const exportBtn = $('#configExport');
    if (exportBtn) exportBtn.addEventListener('click', exportConfig);
    const importBtn = $('#configImport');
    const fileInput = $('#configImportFile');
    if (importBtn && fileInput) {
      importBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) importConfigFile(fileInput.files[0]);
        fileInput.value = '';
      });
    }
  }

  // ---------- навигация ----------
  function openView(name) {
    const item = document.querySelector('.nav-item[data-view="' + name + '"]');
    if (item) item.click();
  }

  // 24 раздела — длинный список. Фильтр оставляет в меню только совпадения,
  // а заголовки групп прячет, когда в них ничего не нашлось.
  function bindNavFilter() {
    const input = $('#navFilter');
    const empty = $('#navEmpty');
    if (!input) return;
    const items = $$('.nav-item');
    const groups = $$('.nav-group');
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      items.forEach(item => {
        item.hidden = !!q && !(item.textContent || '').toLowerCase().includes(q);
      });
      groups.forEach(group => {
        let node = group.nextElementSibling;
        let any = false;
        while (node && !node.classList.contains('nav-group')) {
          if (node.classList.contains('nav-item') && !node.hidden) { any = true; break; }
          node = node.nextElementSibling;
        }
        group.hidden = !!q && !any;
      });
      if (empty) empty.hidden = !q || items.some(item => !item.hidden);
    };
    input.addEventListener('input', apply);
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        input.value = ''; apply(); input.blur();
      } else if (e.key === 'Enter') {
        const first = items.find(item => !item.hidden);
        if (first) first.click();
      }
    });
    // Ctrl/Cmd+F ищем по настройкам, а не по тексту всей страницы.
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && (e.key || '').toLowerCase() === 'f') {
        e.preventDefault(); input.focus(); input.select();
      }
    });
  }

  // Доступность: у строк «подпись — переключатель» подпись не связана с
  // контролом через for/id, поэтому озвучка читала бы просто «флажок».
  // Переносим текст подписи в aria-label, не меняя разметку и id.
  function enhanceA11y() {
    $$('.row').forEach(row => {
      const span = row.querySelector(':scope > span');
      let label = span ? span.textContent.replace(/\s+/g, ' ').trim() : '';
      if (!label) {
        const prev = row.previousElementSibling;
        if (prev && prev.classList && prev.classList.contains('row')) {
          const prevSpan = prev.querySelector(':scope > span');
          if (prevSpan) label = prevSpan.textContent.replace(/\s+/g, ' ').trim();
        }
      }
      if (!label) return;
      row.querySelectorAll('input, select').forEach(ctrl => {
        if (ctrl.type === 'hidden') return;
        if (!ctrl.getAttribute('aria-label')) ctrl.setAttribute('aria-label', label);
      });
      const seg = row.querySelector(':scope > .seg');
      if (seg && !seg.getAttribute('aria-label')) seg.setAttribute('aria-label', label);
    });
  }

  function bindNav() {
    $$('.nav-item').forEach(item => {
      item.addEventListener('click', () => {
        $$('.nav-item').forEach(el => el.classList.toggle('active', el === item));
        $$('.view').forEach(view => { view.hidden = view.id !== 'view-' + item.dataset.view; });
        const view = item.dataset.view;
        // Новый раздел должен открываться с начала, а не с той прокрутки,
        // на которой остался предыдущий.
        const content = $('#content');
        if (content) content.scrollTop = 0;
        paintAllRanges();
        if (view === 'sound') refreshAudio();
        if (view === 'media') loadMedia();
        if (view === 'speech') loadSpeech();
        if (view === 'ai') loadAi();
        if (view === 'knowledge' && window.loadKb) window.loadKb();
        if (view === 'network') refreshNetwork();
        if (view === 'about') loadInfo();
        if (view === 'time') { state.loaded.time = true; loadTime(); }
        if (view === 'power') { state.loaded.power = true; loadPower(); }
        if (view === 'devices') { state.loaded.devices = true; loadDevices(); }
        if (view === 'storage') { state.loaded.storage = true; loadStorage(); }
        if (view === 'defaults') { state.loaded.defaults = true; loadDefaults(); }
        if (view === 'display') loadDisplay();
        if (view === 'extensions') loadExtensions();
        if (view === 'windows') renderWindows();
        if (view === 'keyboard') refreshOsk();
        if (view === 'flatpak') loadFlatpak();
        if (view === 'widgets') loadWidgets();
        if (view === 'desktop') loadDesktopSettings();
        if (view === 'custom') loadCustom();
        if (view === 'uiref') loadUiReference();
        if (view === 'appearance-hub') renderAppearanceHub();
        if (view === 'popovers') loadPopover();
        if (view === 'a11y') loadA11y();
        if (view === 'detools') loadDeTools();
        if (view === 'shojiwm') loadShojiwm();
      });
    });
  }

  function bindAppearanceInputs() {
    ['radius', 'glass', 'scale'].forEach(id => {
      const input = $('#' + id);
      const out = $('#' + id + 'Val');
      if (input) input.addEventListener('input', () => {
        if (out) out.textContent = input.value;
        previewAppearance();
      });
    });
    $('#anim').addEventListener('change', previewAppearance);
    $$('#iconStyle button').forEach(btn => btn.addEventListener('click', () => {
      $$('#iconStyle button').forEach(el => el.classList.toggle('active', el === btn));
      previewAppearance();
    }));
    $('#saveAppearance').addEventListener('click', saveAppearance);
    $('#saveDock').addEventListener('click', saveDock);
    $('#saveWindows').addEventListener('click', saveWindows);
    const saveWindowCssBtn = $('#saveWindowCss');
    if (saveWindowCssBtn) saveWindowCssBtn.addEventListener('click', () => saveWindowCss());
    const themeWindowCssBtn = $('#themeWindowCss');
    if (themeWindowCssBtn) themeWindowCssBtn.addEventListener('click', () => saveWindowCss('theme'));
    const removeWindowCssBtn = $('#removeWindowCss');
    if (removeWindowCssBtn) removeWindowCssBtn.addEventListener('click', removeWindowCss);
    const saveHyprBtn = $('#saveHypr');
    if (saveHyprBtn) saveHyprBtn.addEventListener('click', saveHypr);
    $('#saveKeyboard').addEventListener('click', saveKeyboard);
    $('#saveHotkeys').addEventListener('click', saveHotkeys);
    $('#saveApps').addEventListener('click', saveApps);
    const refreshGtk = $('#refreshGtk');
    if (refreshGtk) refreshGtk.addEventListener('click', loadGtkApps);
    const openWindowsBtn = $('#openWindows');
    if (openWindowsBtn) openWindowsBtn.addEventListener('click', () => openView('windows'));
    const saveWidgetsBtn = $('#saveWidgets');
    if (saveWidgetsBtn) saveWidgetsBtn.addEventListener('click', saveWidgets);
    const openWidgetsBoard = $('#openWidgetsBoard');
    if (openWidgetsBoard) openWidgetsBoard.addEventListener('click', () => {
      bridge({ t: 'open', app: 'widgets' });
    });
    const cwSave = $('#cwSave');
    if (cwSave) cwSave.addEventListener('click', saveCustomWidget);
    const cwReset = $('#cwReset');
    if (cwReset) cwReset.addEventListener('click', resetCustomForm);
    const saveDesktopBtn = $('#saveDesktop');
    if (saveDesktopBtn) saveDesktopBtn.addEventListener('click', saveDesktopSettings);
    const desktopWallSel = $('#desktopWallpaper');
    if (desktopWallSel) desktopWallSel.addEventListener('change', () => {
      $('#desktopWallpaperPath').value = desktopWallSel.value || '';
    });
    const desktopWallFile = $('#desktopWallFile');
    const desktopWallUpload = $('#desktopWallUpload');
    if (desktopWallUpload && desktopWallFile) {
      desktopWallUpload.addEventListener('click', () => desktopWallFile.click());
      desktopWallFile.addEventListener('change', () => {
        uploadDesktopWallpaper(desktopWallFile.files && desktopWallFile.files[0]);
        desktopWallFile.value = '';
      });
    }
    const desktopWallPick = $('#desktopWallPick');
    if (desktopWallPick) desktopWallPick.addEventListener('click', pickDesktopWallpaper);
    $('#refreshAudio').addEventListener('click', () => refreshAudio(true));
    $('#themeBtn').addEventListener('click', () => {
      const next = cycleTheme();
      state.cfg.theme = next.id;
      applyThemeUi(next.id);
      previewAppearance();
    });
    bindImageSettings();
    bindAppearanceThemes();
    const refreshMonitors = $('#refreshMonitors');
    if (refreshMonitors) refreshMonitors.addEventListener('click', loadDisplay);
    const openExt = $('#openExtensionsApp');
    if (openExt) openExt.addEventListener('click', () => {
      postJson('/api/open', { app: 'extensions' }).catch(toastError);
    });
    const refreshExt = $('#refreshExtensions');
    if (refreshExt) refreshExt.addEventListener('click', loadExtensions);
    // Кастомизация: редактор файлов custom/*.
    const customSave = $('#customSave');
    if (customSave) customSave.addEventListener('click', saveCustom);
    const customReload = $('#customReload');
    if (customReload) customReload.addEventListener('click', () => loadCustom());
    const customFile = $('#customFile');
    if (customFile) customFile.addEventListener('change', () => loadCustom(customFile.value));
    const uirefSearch = $('#uirefSearch');
    if (uirefSearch) uirefSearch.addEventListener('input', renderUiReference);
    const copyShoji = $('#copyShojiCmd');
    if (copyShoji) {
      copyShoji.addEventListener('click', async () => {
        const command = 'infinity-install-shojiwm';
        try {
          await navigator.clipboard.writeText(command);
          toast('Команда скопирована');
        } catch (e) { toast(command); }
      });
    }
    const hermesCheck = $('#hermesCheck');
    if (hermesCheck) hermesCheck.addEventListener('click', checkHermesUpdate);
    const hermesApply = $('#hermesApply');
    if (hermesApply) hermesApply.addEventListener('click', applyHermesUpdate);
    const hermesRollback = $('#hermesRollback');
    if (hermesRollback) hermesRollback.addEventListener('click', rollbackHermesUpdate);
  }

  async function showSettingsDiff() {
    const overlay = $('#diffOverlay');
    const body = $('#diffBody');
    const summary = $('#diffSummary');
    if (!overlay || !body) return;
    let defaults;
    try {
      defaults = await api('/api/config/defaults');
    } catch (err) {
      toastError(err);
      return;
    }
    const flat = (value, prefix, out) => {
      if (Array.isArray(value)) {
        out[prefix] = value;
        return out;
      }
      if (value && typeof value === 'object') {
        Object.keys(value).forEach(key =>
          flat(value[key], prefix ? prefix + '.' + key : key, out));
        return out;
      }
      out[prefix] = value;
      return out;
    };
    const current = flat(state.cfg || {}, '', {});
    const def = flat(defaults || {}, '', {});
    const keys = Array.from(new Set(Object.keys(current).concat(Object.keys(def)))).sort();
    const changed = keys.filter(key =>
      JSON.stringify(current[key]) !== JSON.stringify(def[key]) &&
      !/(token|secret|password|api_key)/i.test(key));
    const fmt = value => {
      if (value === undefined) return '—';
      if (typeof value === 'string') return value || '""';
      return JSON.stringify(value);
    };
    body.replaceChildren();
    if (!changed.length) {
      const empty = document.createElement('div');
      empty.className = 'diff-empty';
      empty.innerHTML = '<b>Всё по умолчанию</b>Текущие настройки совпадают со стандартными.';
      body.appendChild(empty);
    } else {
      const cols = document.createElement('div');
      cols.className = 'diff-cols';
      cols.innerHTML = '<span>Параметр</span><span>Сейчас</span><span>По умолчанию</span>';
      body.appendChild(cols);
      changed.forEach(key => {
        const row = document.createElement('div');
        row.className = 'diff-row';
        const name = document.createElement('code');
        name.textContent = key;
        const cur = document.createElement('span');
        cur.className = 'diff-val';
        cur.textContent = fmt(current[key]);
        const was = document.createElement('span');
        was.className = 'diff-val def';
        was.textContent = fmt(def[key]);
        row.append(name, cur, was);
        body.appendChild(row);
      });
    }
    summary.textContent = changed.length
      ? 'Найдено отличий: ' + changed.length
      : 'Всё совпадает со стандартными настройками';
    overlay.hidden = false;
  }

  (async function init() {
    fillIcons();
    bindNav();
    bindNavFilter();
    const diffBtn = $('#showDiff');
    if (diffBtn) diffBtn.addEventListener('click', showSettingsDiff);
    const diffClose = $('#diffClose');
    const diffOverlay = $('#diffOverlay');
    if (diffClose && diffOverlay) {
      diffClose.addEventListener('click', () => { diffOverlay.hidden = true; });
      diffOverlay.addEventListener('click', e => {
        if (e.target === diffOverlay) diffOverlay.hidden = true;
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !diffOverlay.hidden) diffOverlay.hidden = true;
      });
    }
    // Панель запуска открывает настройки сразу на нужном разделе:
    // /apps/settings?view=windows. Неизвестный раздел игнорируем.
    try {
      const wantedView = new URLSearchParams(location.search).get('view');
      if (wantedView) {
        const nav = document.querySelector('.nav-item[data-view="' + wantedView + '"]');
        if (nav) nav.click();
      }
    } catch (e) { /* ignore */ }
    // Делегированный обработчик покрывает и статические ползунки, и те,
    // что рисуются позже (например, параметры композитора).
    document.addEventListener('input', e => {
      if (e.target && e.target.type === 'range') paintRange(e.target);
    });
    document.addEventListener('change', e => {
      if (e.target && e.target.type === 'range') paintRange(e.target);
    });
    try {
      state.cfg = await initTheme();
    } catch (e) {
      state.cfg = { panel: {}, appearance: {}, modules: {}, home: {}, window: {}, popover: {} };
    }
    applyThemeAndLook(state.cfg, state.cfg.theme);
    try { state.apps = await loadApps(true); } catch (e) { state.apps = []; }
    try { state.hk = await api('/api/system/hotkeys'); } catch (e) { state.hk = null; }

    renderAppearance();
    renderDock();
    await renderWindows();
    await renderKeyboard();
    renderHotkeys();
    renderApps();
    bindAppUi();
    loadAppUpdates();
    loadHermesUpdate();
    bindAppearanceInputs();
    bindAppearanceHub();
    bindPopoverInputs();
    bindA11y();
    bindDeTools();
    bindShojiwm();
    bindOsk();
    bindFlatpak();
    bindConfigIO();
    renderAppearanceHub();
    bindSpeech();
    bindAi();
    bindMedia();
    bindAudio();
    bindNetwork();
    bindAbout();
    bindExtended();

    refreshAudio(true);
    loadInfo();
    paintAllRanges();
    enhanceA11y();

    setInterval(() => { if (!$('#view-sound').hidden) refreshAudio(); }, 5000);
    setInterval(() => { if (!$('#view-network').hidden) refreshNetwork(); }, 12000);
    setInterval(() => { if (!$('#view-about').hidden) loadInfo(); }, 6000);
  })().catch(err => {
    console.error(err);
    toastError(err);
  });
})();
