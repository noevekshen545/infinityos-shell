/* =========================================================================
   companions-custom.js — конструктор собственного компаньона.

   Пользователь собирает модель из деталей:
     • форма тела, глаза, уши/рога, крылья, хвост;
     • узор, аксессуар и аура;
     • два цвета, размер и характер движения;
     • архетип характера и стиль речи.

   Модель сохраняется в localStorage и восстанавливается при следующем
   запуске. Готовый дизайн можно применить к выбранному компаньону.
   ========================================================================= */

(function (global) {
  'use strict';

  const MODELS_KEY = 'lumen-custom-models-v1';
  const SCRIPT_LIMIT = 24000;
  const TAU = Math.PI * 2;
  const DEFAULT_NAME = 'Свой';

  function app() { return global.LUMEN_APP || null; }
  function bot() { return global.CompanionBot || null; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : ''; }
  function hsla(h, s, l, a) {
    const A = app();
    const cfg = A && A.S ? A.S : {};
    const sat = cfg.sat == null ? 100 : cfg.sat;
    const lum = cfg.lum == null ? 100 : cfg.lum;
    return 'hsla(' + (((h % 360) + 360) % 360) + ',' +
      Math.max(0, Math.min(100, s * sat / 100)) + '%,' +
      Math.max(0, Math.min(100, l * lum / 100)) + '%,' +
      (a == null ? 1 : a) + ')';
  }

  function halo(c, h, r, mult, a) {
    r = Math.max(.5, r * mult);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, hsla(h, 100, 72, a));
    g.addColorStop(.4, hsla(h, 100, 60, a * .45));
    g.addColorStop(1, hsla(h, 100, 55, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
  }

  function glowDot(c, x, y, r, h, a) {
    r = Math.max(.4, r);
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, hsla(h, 100, 88, a == null ? 1 : a));
    g.addColorStop(.35, hsla(h, 100, 65, (a == null ? 1 : a) * .6));
    g.addColorStop(1, hsla(h, 100, 60, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r * 3, 0, Math.PI * 2);
    c.fill();
  }

  const OPTIONS = {
    body: [
      ['orb', 'Сфера'], ['blob', 'Капля'], ['capsule', 'Капсула'],
      ['star', 'Звезда'], ['crystal', 'Кристалл'], ['cloud', 'Облако'],
      ['quad', 'Зверёк'], ['bird', 'Птичка'], ['fish', 'Рыбка'],
      ['serpent', 'Змейка']
    ],
    eyes: [
      ['round', 'Круглые'], ['sparkle', 'Искристые'], ['star', 'Звёздные'],
      ['cat', 'Кошачьи'], ['sleepy', 'Сонные'], ['visor', 'Визир']
    ],
    ears: [
      ['none', 'Без ушей'], ['cat', 'Кошачьи'], ['fox', 'Лисьи'],
      ['horns', 'Рожки'], ['antennae', 'Усики'], ['crystal', 'Кристаллы'],
      ['halo', 'Нимб']
    ],
    wings: [
      ['none', 'Без крыльев'], ['feather', 'Перья'], ['butterfly', 'Бабочка'],
      ['energy', 'Энергия'], ['fins', 'Плавники']
    ],
    tail: [
      ['none', 'Без хвоста'], ['fluffy', 'Пушистый'], ['comet', 'Комета'],
      ['tentacle', 'Щупальца'], ['chain', 'Цепочка']
    ],
    pattern: [
      ['none', 'Без узора'], ['stars', 'Звёзды'], ['stripes', 'Полосы'],
      ['spots', 'Пятна'], ['circuit', 'Схема'], ['gradient', 'Перелив']
    ],
    pattern2: [
      ['none', 'Без второго узора'], ['stars', 'Звёзды'], ['stripes', 'Полосы'],
      ['spots', 'Пятна'], ['circuit', 'Схема'], ['gradient', 'Перелив']
    ],
    accessoryHead: [
      ['none', 'Без головного'], ['crown', 'Корона'], ['flower', 'Цветок'],
      ['glasses', 'Очки'], ['starPin', 'Звёздная заколка'], ['circlet', 'Обруч']
    ],
    accessoryNeck: [
      ['none', 'Без шейного'], ['collar', 'Ошейник'], ['scarf', 'Шарф'],
      ['pendant', 'Кулон'], ['bow', 'Бантик'], ['bells', 'Бубенцы']
    ],
    accessoryBack: [
      ['none', 'Без спинного'], ['cape', 'Плащ'], ['backpack', 'Рюкзак'],
      ['banner', 'Знамя'], ['shell', 'Раковина'], ['jetpack', 'Реактивный ранец']
    ],
    asymmetry: [
      ['none', 'Симметрично'], ['wing', 'Одно крыло больше'], ['ear', 'Одно ухо другое'],
      ['eye', 'Разные глаза'], ['patch', 'Пятно сбоку'], ['tail', 'Второй хвост']
    ],
    asymSide: [['right', 'Справа'], ['left', 'Слева']],
    mark: [
      ['none', 'Без метки'], ['star', 'Звезда'], ['moon', 'Луна'],
      ['spiral', 'Спираль'], ['rune', 'Руна'], ['heart', 'Сердце']
    ],
    sleepStyle: [
      ['curl', 'Клубочком'], ['float', 'В воздухе'], ['cocoon', 'В коконе'],
      ['starlight', 'В звёздном свете'], ['none', 'Без позы']
    ],
    joyStyle: [
      ['sparkle', 'Искры'], ['bounce', 'Подпрыгивания'], ['spin', 'Кружение'],
      ['glow', 'Сияние'], ['hearts', 'Сердечки']
    ],
    fearStyle: [
      ['shiver', 'Дрожь'], ['hide', 'Спрятаться'], ['flare', 'Вспышка'],
      ['freeze', 'Замереть']
    ],
    timbre: [
      ['bell', 'Колокольчик'], ['sine', 'Мягкий'], ['triangle', 'Стеклянный'],
      ['square', 'Ретро'], ['sawtooth', 'Шершавый']
    ],
    stepSound: [
      ['soft', 'Мягкие шаги'], ['chime', 'Перезвон'], ['tick', 'Тиканье'],
      ['splash', 'Капли'], ['spark', 'Искры']
    ],
    emotionSound: [
      ['warm', 'Тёплые'], ['bright', 'Яркие'], ['shy', 'Тихие'],
      ['bold', 'Смелые'], ['dreamy', 'Сонные']
    ],
    accessory: [
      ['none', 'Без аксессуара'], ['collar', 'Ошейник'], ['scarf', 'Шарф'],
      ['flower', 'Цветок'], ['crown', 'Корона'], ['glasses', 'Очки']
    ],
    aura: [
      ['none', 'Без ауры'], ['ring', 'Кольцо'], ['sparkles', 'Искры'],
      ['flame', 'Пламя'], ['bubbles', 'Пузыри']
    ],
    motion: [
      ['calm', 'Спокойное'], ['float', 'Парящее'], ['bounce', 'Прыгучее'],
      ['wobble', 'Покачивание'], ['spin', 'Вращение']
    ]
  };

  const DEFAULTS = {
    name: '',
    body: 'orb',
    eyes: 'round',
    ears: 'cat',
    wings: 'none',
    tail: 'fluffy',
    pattern: 'stars',
    pattern2: 'none',
    accessory: 'none',
    accessoryHead: 'none',
    accessoryNeck: 'none',
    accessoryBack: 'none',
    asymmetry: 'none',
    asymSide: 'right',
    mark: 'none',
    aura: 'ring',
    motion: 'float',
    sleepStyle: 'curl',
    joyStyle: 'sparkle',
    fearStyle: 'shiver',
    timbre: 'bell',
    stepSound: 'soft',
    emotionSound: 'warm',
    color1: 190,
    color2: 280,
    size: 1,
    glow: 1,
    archetype: 'heart',
    voice: 'warm',
    script: '',
    scriptEnabled: false
  };

  const PRESETS = {
    starlight: {
      body: 'orb', eyes: 'star', ears: 'halo', wings: 'energy', tail: 'comet',
      pattern: 'stars', pattern2: 'gradient', accessoryHead: 'starPin', accessoryNeck: 'collar', accessoryBack: 'cape',
      aura: 'sparkles', motion: 'float', asymmetry: 'wing', asymSide: 'right',
      color1: 270, color2: 50, size: 1
    },
    forest: {
      body: 'blob', eyes: 'round', ears: 'horns', wings: 'none', tail: 'fluffy',
      pattern: 'spots', pattern2: 'none', accessoryHead: 'flower', accessoryNeck: 'none', accessoryBack: 'none',
      aura: 'ring', motion: 'wobble', color1: 120, color2: 45, size: 1.05
    },
    sky: {
      body: 'cloud', eyes: 'sparkle', ears: 'antennae', wings: 'feather', tail: 'comet',
      pattern: 'gradient', pattern2: 'stars', accessoryHead: 'none', accessoryNeck: 'scarf', accessoryBack: 'banner',
      aura: 'bubbles', motion: 'float', color1: 200, color2: 320, size: 1.1
    },
    ember: {
      body: 'crystal', eyes: 'cat', ears: 'crystal', wings: 'none', tail: 'chain',
      pattern: 'circuit', pattern2: 'stripes', accessoryHead: 'crown', accessoryNeck: 'bells', accessoryBack: 'jetpack',
      aura: 'flame', motion: 'bounce', color1: 20, color2: 335, size: .95
    },
    frost: {
      body: 'capsule', eyes: 'sleepy', ears: 'crystal', wings: 'fins', tail: 'fluffy',
      pattern: 'gradient', pattern2: 'spots', accessoryHead: 'circlet', accessoryNeck: 'pendant', accessoryBack: 'shell',
      aura: 'ring', motion: 'calm', color1: 198, color2: 260, size: 1
    },
    shadow: {
      body: 'blob', eyes: 'cat', ears: 'fox', wings: 'energy', tail: 'tentacle',
      pattern: 'spots', pattern2: 'circuit', accessoryHead: 'none', accessoryNeck: 'pendant', accessoryBack: 'cape',
      aura: 'sparkles', motion: 'wobble', asymmetry: 'eye', color1: 230, color2: 300, size: .95
    },
    cyber: {
      body: 'quad', eyes: 'visor', ears: 'antennae', wings: 'none', tail: 'chain',
      pattern: 'circuit', pattern2: 'stars', accessoryHead: 'glasses', accessoryNeck: 'collar', accessoryBack: 'jetpack',
      aura: 'ring', motion: 'bounce', color1: 190, color2: 120, size: 1
    },
    royal: {
      body: 'star', eyes: 'sparkle', ears: 'halo', wings: 'feather', tail: 'comet',
      pattern: 'stars', pattern2: 'stripes', accessoryHead: 'crown', accessoryNeck: 'bow', accessoryBack: 'banner',
      aura: 'sparkles', motion: 'float', asymmetry: 'tail', color1: 310, color2: 50, size: 1.05
    }
  };

  const INFINITY_SCRIPT = String.raw`/* Бесконечность — пример полностью кастомного компаньона.
   draw() вызывается каждый кадр, eyes() рисует глаза.
   ctx — CanvasRenderingContext2D, pet — состояние питомца,
   t — время, r — радиус, hue — оттенок, glow — сила свечения. */
function draw(ctx, pet, t, r, hue, glow, api) {
  const TAU = api.TAU;
  api.halo(ctx, hue, r, 2.8, 0.55 * glow);
  ctx.save();
  ctx.rotate(Math.sin(t * 0.55 + (pet.seed || 0)) * 0.1);
  const pulse = 1 + Math.sin(t * 1.4 + (pet.seed || 0)) * 0.02;
  ctx.scale(pulse, pulse);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const a = i / steps * TAU;
    const sn = Math.sin(a);
    const cs = Math.cos(a);
    const den = 1 + sn * sn;
    const x = r * 1.16 * cs / den;
    const y = r * 0.74 * sn * cs / den;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = api.hsla(hue, 100, 55, 0.2 * glow);
  ctx.lineWidth = Math.max(3, r * 0.3);
  ctx.stroke();
  ctx.strokeStyle = api.hsla(hue, 100, 86, 0.94 * glow);
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.stroke();
  ctx.strokeStyle = api.hsla(hue + 45, 100, 94, 0.6 * glow);
  ctx.lineWidth = Math.max(1, r * 0.018);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = t * 0.75 + i * TAU / 4;
    const sn = Math.sin(a);
    const cs = Math.cos(a);
    const den = 1 + sn * sn;
    api.glowDot(ctx, r * 1.16 * cs / den, r * 0.74 * sn * cs / den, r * 0.055, hue + 35, 0.8 * glow);
  }
  ctx.restore();
}

function eyes(ctx, pet, r, hue, t, api) {
  const blink = pet.sleeping || pet.blinkA > 0.35;
  const sx = api.clamp((pet.sacc && pet.sacc.x) || 0, -0.7, 0.7);
  for (const side of [-1, 1]) {
    const x = side * r * 0.22 + sx * r * 0.035;
    const y = -r * 0.02;
    if (blink) {
      ctx.strokeStyle = 'rgba(7,12,28,.82)';
      ctx.lineWidth = Math.max(1, r * 0.055);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.09, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = 'rgba(255,255,255,.96)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.085, r * 0.115, 0, 0, api.TAU);
    ctx.fill();
    ctx.fillStyle = api.hsla(hue + 170, 92, 22, 0.96);
    ctx.beginPath();
    ctx.arc(x + sx * r * 0.025, y, r * 0.042, 0, api.TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath();
    ctx.arc(x - r * 0.02, y - r * 0.035, r * 0.018, 0, api.TAU);
    ctx.fill();
  }
}
`;
  function normalize(raw) {
    const cfg = Object.assign({}, DEFAULTS, raw || {});
    cfg.body = OPTIONS.body.some(o => o[0] === cfg.body) ? cfg.body : DEFAULTS.body;
    cfg.eyes = OPTIONS.eyes.some(o => o[0] === cfg.eyes) ? cfg.eyes : DEFAULTS.eyes;
    cfg.ears = OPTIONS.ears.some(o => o[0] === cfg.ears) ? cfg.ears : DEFAULTS.ears;
    cfg.wings = OPTIONS.wings.some(o => o[0] === cfg.wings) ? cfg.wings : DEFAULTS.wings;
    cfg.tail = OPTIONS.tail.some(o => o[0] === cfg.tail) ? cfg.tail : DEFAULTS.tail;
    cfg.pattern = OPTIONS.pattern.some(o => o[0] === cfg.pattern) ? cfg.pattern : DEFAULTS.pattern;
    cfg.accessory = OPTIONS.accessory.some(o => o[0] === cfg.accessory) ? cfg.accessory : DEFAULTS.accessory;
    cfg.aura = OPTIONS.aura.some(o => o[0] === cfg.aura) ? cfg.aura : DEFAULTS.aura;
    cfg.motion = OPTIONS.motion.some(o => o[0] === cfg.motion) ? cfg.motion : DEFAULTS.motion;
    ['pattern2', 'accessoryHead', 'accessoryNeck', 'accessoryBack', 'asymmetry', 'mark', 'sleepStyle', 'joyStyle', 'fearStyle', 'timbre', 'stepSound', 'emotionSound'].forEach(key => {
      if (!OPTIONS[key] || !OPTIONS[key].some(o => o[0] === cfg[key])) cfg[key] = DEFAULTS[key];
    });
    cfg.asymSide = cfg.asymSide === 'left' ? 'left' : 'right';
    const src = raw || {};
    if (!src.accessoryHead && !src.accessoryNeck && !src.accessoryBack && cfg.accessory && cfg.accessory !== 'none') {
      if (cfg.accessory === 'collar' || cfg.accessory === 'scarf') cfg.accessoryNeck = cfg.accessory;
      else cfg.accessoryHead = cfg.accessory;
      cfg.accessory = 'none';
    }
    if (cfg.accessory === 'glasses') cfg.accessoryHead = 'glasses';
    cfg.color1 = clamp(Number(cfg.color1) || 190, 0, 360);
    cfg.color2 = clamp(Number(cfg.color2) || 280, 0, 360);
    cfg.size = clamp(Number(cfg.size) || 1, .65, 1.55);
    cfg.glow = clamp(Number(cfg.glow) || 1, .4, 1.6);
    cfg.name = String(cfg.name || '').slice(0, 16);
    cfg.archetype = cfg.archetype || 'heart';
    cfg.voice = cfg.voice || 'warm';
    cfg.script = String(cfg.script || '').slice(0, SCRIPT_LIMIT);
    cfg.scriptEnabled = cfg.scriptEnabled === true && cfg.script.trim() !== '';
    return cfg;
  }

  /* ------------------------------------------------------------------ */
  /* отрисовка                                                          */
  /* ------------------------------------------------------------------ */

  function bodyGradient(c, cfg, r) {
    const g = c.createRadialGradient(-r * .22, -r * .28, r * .06, 0, 0, r * 1.05);
    g.addColorStop(0, hsla(cfg.color2, 100, 82, .95));
    g.addColorStop(.45, hsla(cfg.color1, 96, 64, .92));
    g.addColorStop(1, hsla(cfg.color1 - 18, 88, 40, .42));
    return g;
  }

  function starPath(c, outer, inner, points) {
    c.beginPath();
    for (let i = 0; i <= points * 2; i++) {
      const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? inner : outer;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath();
  }

  function roundRectPath(c, x, y, w, h, radius) {
    const rr = Math.min(radius, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr);
    c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr);
    c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }

  function drawTail(c, cfg, r, t, g) {
    if (cfg.tail === 'none') return;
    const sway = Math.sin(t * 1.5 + .7) * .28;
    c.save();
    if (cfg.tail === 'comet') {
      const len = r * (2.2 + .25 * Math.sin(t * 2));
      const grad = c.createLinearGradient(-len, 0, r * .25, 0);
      grad.addColorStop(0, hsla(cfg.color2, 100, 70, 0));
      grad.addColorStop(.72, hsla(cfg.color2, 100, 70, .28 * g));
      grad.addColorStop(1, hsla(cfg.color1, 100, 82, .7 * g));
      c.strokeStyle = grad;
      c.lineWidth = r * .42;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-len, 0);
      c.quadraticCurveTo(-len * .45, r * .18, r * .2, 0);
      c.stroke();
      for (let i = 0; i < 7; i++) {
        const k = i / 7;
        c.fillStyle = hsla(cfg.color2 + k * 25, 100, 76, (1 - k) * .55 * g);
        c.beginPath();
        c.arc(-r * .2 - k * len * .8, Math.sin(t * 3 + i) * r * .18 * k, r * .06 * (1 - k * .5), 0, Math.PI * 2);
        c.fill();
      }
    } else if (cfg.tail === 'tentacle') {
      for (let i = 0; i < 3; i++) {
        c.strokeStyle = hsla(cfg.color1 + i * 18, 92, 68, .55 * g);
        c.lineWidth = r * .12;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo((i - 1) * r * .22, r * .4);
        c.bezierCurveTo(
          (i - 1) * r * .4 + sway * r, r * .75,
          (i - 1) * r * .55 - sway * r, r * 1.02,
          (i - 1) * r * .32 + sway * r, r * 1.18
        );
        c.stroke();
      }
    } else if (cfg.tail === 'chain') {
      for (let i = 0; i < 5; i++) {
        const k = i / 5;
        c.fillStyle = hsla(cfg.color2, 100, 76, (1 - k * .3) * .55 * g);
        c.beginPath();
        c.arc(r * .35 + k * r * .22 + sway * r * k, r * .28 + k * r * .24, r * (.15 - k * .018), 0, Math.PI * 2);
        c.fill();
      }
    } else {
      const grad = c.createLinearGradient(r * .25, r * .3, r * 1.1, -r * .5);
      grad.addColorStop(0, hsla(cfg.color1, 95, 58, .8 * g));
      grad.addColorStop(.7, hsla(cfg.color2, 95, 70, .8 * g));
      grad.addColorStop(1, 'rgba(255,255,255,.9)');
      c.strokeStyle = grad;
      c.lineWidth = r * .22;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(r * .25, r * .35);
      c.quadraticCurveTo(r * .9 + sway * r, r * .1, r * 1.02, -r * .55 + sway * r * .4);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 86, .55 * g);
      c.beginPath();
      c.arc(r * 1.02, -r * .55 + sway * r * .4, r * .08, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawWings(c, cfg, r, t, g) {
    if (cfg.wings === 'none') return;
    const flap = Math.sin(t * 7 + .4) * .12;
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * r * .34, -r * .08);
      c.rotate(side * (.35 + flap));
      if (cfg.wings === 'butterfly') {
        c.fillStyle = hsla(cfg.color2, 95, 76, .28 * g);
        c.beginPath();
        c.ellipse(side * r * .45, -r * .12, r * .5, r * .28, side * .3, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(side * r * .4, r * .22, r * .34, r * .2, -side * .2, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = hsla(cfg.color1, 100, 86, .35 * g);
        c.lineWidth = Math.max(1, r * .018);
        c.stroke();
      } else if (cfg.wings === 'energy') {
        c.strokeStyle = hsla(cfg.color2, 100, 76, .5 * g);
        c.lineWidth = Math.max(1, r * .04);
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.arc(side * r * .45, -r * .08, r * (.38 + i * .08), -1.1, 1.1);
          c.stroke();
        }
      } else if (cfg.wings === 'fins') {
        c.fillStyle = hsla(cfg.color1, 90, 64, .4 * g);
        c.beginPath();
        c.moveTo(side * r * .28, 0);
        c.quadraticCurveTo(side * r * .85, -r * .35, side * r * 1.0, r * .04);
        c.quadraticCurveTo(side * r * .7, r * .25, side * r * .28, r * .18);
        c.closePath();
        c.fill();
      } else {
        c.fillStyle = hsla(cfg.color2, 92, 78, .24 * g);
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.ellipse(side * r * (.2 + i * .12), -r * (.04 + i * .04), r * .38, r * .14, side * (.2 + i * .08), 0, Math.PI * 2);
          c.fill();
        }
        c.strokeStyle = hsla(cfg.color1, 100, 88, .3 * g);
        c.lineWidth = Math.max(1, r * .014);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(side * r * .35, -r * .1, side * r * .62, -r * .12);
        c.stroke();
      }
      c.restore();
    }
  }

  function drawBody(c, cfg, r, t, g) {
    const body = cfg.body;
    c.fillStyle = bodyGradient(c, cfg, r);
    c.strokeStyle = hsla(cfg.color2, 100, 84, .5 * g);
    c.lineWidth = Math.max(1, r * .025);
    if (body === 'star') {
      starPath(c, r * .92, r * .42, 5);
      c.fill();
      c.stroke();
    } else if (body === 'crystal') {
      c.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? r * .6 : r * (i % 4 ? .92 : .76);
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
      c.fill();
      c.stroke();
      c.strokeStyle = hsla(cfg.color2, 100, 90, .28 * g);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + .4;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * r * .82, Math.sin(a) * r * .82);
        c.stroke();
      }
    } else if (body === 'cloud') {
      c.beginPath();
      c.arc(-r * .34, -r * .06, r * .3, 0, Math.PI * 2);
      c.arc(-r * .08, -r * .28, r * .35, 0, Math.PI * 2);
      c.arc(r * .24, -r * .12, r * .32, 0, Math.PI * 2);
      c.arc(r * .38, r * .12, r * .24, 0, Math.PI * 2);
      c.arc(r * .04, r * .2, r * .36, 0, Math.PI * 2);
      c.arc(-r * .26, r * .16, r * .25, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (body === 'quad') {
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(cfg.color1 - 8, 90, 52, .7 * g);
        c.beginPath();
        c.ellipse(side * r * .3, r * .55, r * .12, r * .24, side * .12, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = bodyGradient(c, cfg, r);
      c.beginPath();
      c.ellipse(0, r * .06, r * .6, r * .55, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (body === 'bird') {
      c.fillStyle = bodyGradient(c, cfg, r);
      c.beginPath();
      c.ellipse(0, r * .32, r * .5, r * .5, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(0, -r * .16, r * .46, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = hsla(cfg.color2, 100, 72, .8 * g);
      c.beginPath();
      c.moveTo(r * .28, -r * .18);
      c.lineTo(r * .72, -r * .1);
      c.lineTo(r * .3, -r * .01);
      c.closePath();
      c.fill();
      c.strokeStyle = hsla(cfg.color2, 100, 86, .4 * g);
      c.beginPath();
      c.arc(0, -r * .16, r * .46, 0, Math.PI * 2);
      c.stroke();
    } else if (body === 'fish') {
      c.fillStyle = bodyGradient(c, cfg, r);
      c.beginPath();
      c.ellipse(0, 0, r * .82, r * .52, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 72, .7 * g);
      c.beginPath();
      c.moveTo(-r * .72, 0);
      c.lineTo(-r * 1.08, -r * .32);
      c.lineTo(-r * 1.08, r * .32);
      c.closePath();
      c.fill();
    } else if (body === 'serpent') {
      for (let i = 0; i < 4; i++) {
        const k = i / 4;
        c.fillStyle = hsla(cfg.color1 + i * 6, 90, 64 - i * 6, (.85 - k * .35) * g);
        c.beginPath();
        c.arc(Math.sin(t * 1.4 + i * .8) * r * .18, r * (.12 + i * .2), r * (.48 - k * .08), 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = hsla(cfg.color2, 100, 84, .3 * g);
      c.beginPath();
      c.arc(0, r * .1, r * .48, 0, Math.PI * 2);
      c.stroke();
    } else {
      c.beginPath();
      if (body === 'blob') {
        const n = 26;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = 1 + .08 * Math.sin(a * 3 + t * 1.6) + .04 * Math.sin(a * 5 - t);
          const x = Math.cos(a) * r * .78 * rr;
          const y = Math.sin(a) * r * .68 * rr;
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.closePath();
      } else {
        const w = body === 'capsule' ? r * .58 : r * .82;
        const hh = body === 'capsule' ? r * .9 : r * .7;
        c.ellipse(0, 0, w, hh, 0, 0, Math.PI * 2);
      }
      c.fill();
      c.stroke();
    }
    if (body === 'quad' || body === 'bird' || body === 'fish') {
      c.fillStyle = hsla(cfg.color1, 90, 58, .8 * g);
      c.beginPath();
      c.ellipse(-r * .02, r * .04, r * .34, r * .28, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawPattern(c, cfg, r, t, g, key) {
    const kind = cfg[key || 'pattern'];
    if (kind === 'none') return;
    c.save();
    c.beginPath();
    c.ellipse(0, 0, r * .7, r * .6, 0, 0, Math.PI * 2);
    c.clip();
    if (kind === 'stars') {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399 + .4;
        const rr = r * (.18 + .48 * (i / 9));
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        c.fillStyle = hsla(cfg.color2 + i * 4, 100, 86, .55 * g);
        c.beginPath();
        c.arc(x, y, r * (.018 + .01 * (i % 2)), 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = hsla(cfg.color2, 100, 90, .28 * g);
        c.lineWidth = Math.max(1, r * .01);
        c.beginPath();
        c.moveTo(x - r * .04, y);
        c.lineTo(x + r * .04, y);
        c.moveTo(x, y - r * .04);
        c.lineTo(x, y + r * .04);
        c.stroke();
      }
    } else if (kind === 'stripes') {
      for (let i = -2; i <= 2; i++) {
        c.strokeStyle = hsla(cfg.color2, 95, 78, .28 * g);
        c.lineWidth = Math.max(1, r * .04);
        c.beginPath();
        c.moveTo(-r * .7, i * r * .18);
        c.quadraticCurveTo(0, i * r * .18 + r * .1, r * .7, i * r * .1);
        c.stroke();
      }
    } else if (kind === 'spots') {
      for (let i = 0; i < 10; i++) {
        const a = i * 2.399 + .3;
        const rr = r * (.16 + .5 * (i / 10));
        c.fillStyle = hsla(cfg.color2, 95, 78, .3 * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, Math.sin(a) * rr, r * (.04 + .02 * (i % 3)), 0, Math.PI * 2);
        c.fill();
      }
    } else if (kind === 'circuit') {
      c.strokeStyle = hsla(cfg.color2, 100, 82, .35 * g);
      c.lineWidth = Math.max(1, r * .018);
      for (let i = 0; i < 4; i++) {
        const y = -r * .3 + i * r * .2;
        c.beginPath();
        c.moveTo(-r * .55, y);
        c.lineTo(-r * .12, y);
        c.lineTo(-r * .04, y - r * .1);
        c.lineTo(r * .4, y - r * .1);
        c.stroke();
        c.fillStyle = hsla(cfg.color2, 100, 88, .45 * g);
        c.beginPath();
        c.arc(r * .4, y - r * .1, r * .025, 0, Math.PI * 2);
        c.fill();
      }
    } else if (kind === 'gradient') {
      const grad = c.createLinearGradient(-r * .7, -r * .6, r * .7, r * .6);
      grad.addColorStop(0, hsla(cfg.color2, 100, 88, .18 * g));
      grad.addColorStop(.5, hsla(cfg.color1, 100, 80, 0));
      grad.addColorStop(1, hsla(cfg.color2, 100, 84, .22 * g));
      c.fillStyle = grad;
      c.fillRect(-r, -r, r * 2, r * 2);
    }
    c.restore();
  }

  function drawEars(c, cfg, r, t, g) {
    if (cfg.ears === 'none') return;
    const tw = Math.sin(t * 3.2 + .3) * .06;
    if (cfg.ears === 'cat' || cfg.ears === 'fox') {
      const tall = cfg.ears === 'fox' ? 1.1 : .9;
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(cfg.color1, 95, 62, .9 * g);
        c.beginPath();
        c.moveTo(side * r * .28, -r * .45);
        c.lineTo(side * r * .55, -r * tall + tw * r * side);
        c.lineTo(side * r * .64, -r * .38);
        c.closePath();
        c.fill();
        c.fillStyle = hsla(cfg.color2, 90, 80, .45 * g);
        c.beginPath();
        c.moveTo(side * r * .34, -r * .48);
        c.lineTo(side * r * .51, -r * .82 + tw * r);
        c.lineTo(side * r * .55, -r * .44);
        c.closePath();
        c.fill();
      }
    } else if (cfg.ears === 'horns') {
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(cfg.color2, 90, 78, .7 * g);
        c.lineWidth = Math.max(1, r * .07);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(side * r * .3, -r * .48);
        c.quadraticCurveTo(side * r * .55, -r * .82, side * r * .42, -r * .98);
        c.stroke();
      }
    } else if (cfg.ears === 'antennae') {
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(cfg.color2, 100, 84, .65 * g);
        c.lineWidth = Math.max(1, r * .022);
        c.beginPath();
        c.moveTo(side * r * .12, -r * .5);
        c.quadraticCurveTo(side * r * .32, -r * .8, side * r * .48, -r * .95);
        c.stroke();
        c.fillStyle = hsla(cfg.color2, 100, 88, .8 * g);
        c.beginPath();
        c.arc(side * r * .48, -r * .95, r * .05, 0, Math.PI * 2);
        c.fill();
      }
    } else if (cfg.ears === 'crystal') {
      for (let i = -1; i <= 1; i++) {
        c.fillStyle = hsla(cfg.color2, 100, 78, .6 * g);
        c.beginPath();
        c.moveTo(i * r * .28, -r * .5);
        c.lineTo(i * r * .34 + r * .06, -r * (1.0 + Math.abs(i) * .08));
        c.lineTo(i * r * .4, -r * .5);
        c.closePath();
        c.fill();
      }
    } else if (cfg.ears === 'halo') {
      c.strokeStyle = hsla(cfg.color2, 100, 84, .7 * g);
      c.lineWidth = Math.max(1, r * .04);
      c.beginPath();
      c.ellipse(0, -r * .94, r * .38, r * .12, 0, 0, Math.PI * 2);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const a = t + i * Math.PI / 2;
        c.fillStyle = hsla(cfg.color2, 100, 90, .7 * g);
        c.beginPath();
        c.arc(Math.cos(a) * r * .38, -r * .94 + Math.sin(a) * r * .12, r * .025, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawAccessory(c, cfg, r, t, g) {
    if (cfg.accessory === 'none' || cfg.accessory === 'glasses') return;
    if (cfg.accessory === 'collar') {
      c.strokeStyle = hsla(cfg.color2, 90, 70, .8 * g);
      c.lineWidth = Math.max(1, r * .035);
      c.beginPath();
      c.ellipse(0, r * .18, r * .42, r * .14, 0, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 86, .9 * g);
      c.beginPath();
      c.arc(0, r * .32, r * .07, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.accessory === 'scarf') {
      c.strokeStyle = hsla(cfg.color2, 90, 66, .8 * g);
      c.lineWidth = Math.max(1, r * .07);
      c.beginPath();
      c.moveTo(-r * .35, r * .16);
      c.quadraticCurveTo(0, r * .3, r * .35, r * .16);
      c.stroke();
      c.beginPath();
      c.moveTo(r * .22, r * .22);
      c.quadraticCurveTo(r * .42, r * .55, r * .3, r * .72);
      c.stroke();
    } else if (cfg.accessory === 'flower') {
      const x = r * .58, y = -r * .3;
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5 + t * .2;
        c.fillStyle = hsla(cfg.color2 + i * 6, 100, 78, .55 * g);
        c.beginPath();
        c.ellipse(x + Math.cos(a) * r * .1, y + Math.sin(a) * r * .1, r * .07, r * .13, a, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = hsla(50, 100, 86, .8 * g);
      c.beginPath();
      c.arc(x, y, r * .06, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.accessory === 'crown') {
      c.fillStyle = hsla(cfg.color2, 95, 76, .55 * g);
      c.beginPath();
      c.moveTo(-r * .4, -r * .48);
      c.lineTo(-r * .3, -r * .85);
      c.lineTo(-r * .12, -r * .58);
      c.lineTo(0, -r * .92);
      c.lineTo(r * .12, -r * .58);
      c.lineTo(r * .3, -r * .85);
      c.lineTo(r * .4, -r * .48);
      c.closePath();
      c.fill();
      c.strokeStyle = hsla(cfg.color2, 100, 90, .5 * g);
      c.lineWidth = Math.max(1, r * .018);
      c.stroke();
    }
  }

  function drawAura(c, cfg, r, t, g) {
    if (cfg.aura === 'none') return;
    if (cfg.aura === 'ring') {
      c.strokeStyle = hsla(cfg.color2, 100, 76, .3 * g);
      c.lineWidth = Math.max(1, r * .03);
      c.beginPath();
      c.ellipse(0, 0, r * 1.12, r * .92, 0, 0, Math.PI * 2);
      c.stroke();
    } else if (cfg.aura === 'sparkles') {
      for (let i = 0; i < 7; i++) {
        const a = t * .8 + i * Math.PI * 2 / 7;
        const rr = r * (1.02 + .1 * Math.sin(t + i));
        c.fillStyle = hsla(cfg.color2 + i * 5, 100, 86, .6 * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, Math.sin(a) * rr * .8, r * .035, 0, Math.PI * 2);
        c.fill();
      }
    } else if (cfg.aura === 'flame') {
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5 + t * .4;
        c.strokeStyle = hsla(20 + i * 8, 100, 66, .4 * g);
        c.lineWidth = Math.max(1, r * .035);
        c.beginPath();
        c.moveTo(Math.cos(a) * r * .75, Math.sin(a) * r * .65);
        c.quadraticCurveTo(Math.cos(a) * r * .95, Math.sin(a) * r * .95 - r * .2, Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.02);
        c.stroke();
      }
    } else if (cfg.aura === 'bubbles') {
      for (let i = 0; i < 6; i++) {
        const k = (t * .18 + i * .17) % 1;
        const x = Math.sin(t * .7 + i * 2.1) * r * .65;
        const y = -r * .2 - k * r * .6;
        c.strokeStyle = hsla(cfg.color2, 100, 82, (1 - k) * .4 * g);
        c.lineWidth = Math.max(1, r * .018);
        c.beginPath();
        c.arc(x, y, r * (.04 + k * .05), 0, Math.PI * 2);
        c.stroke();
      }
    }
  }

  function drawBackAccessory(c, cfg, r, t, g) {
    if (cfg.accessoryBack === 'none') return;
    const sway = Math.sin(t * 1.5 + .4) * .12;
    if (cfg.accessoryBack === 'cape') {
      c.fillStyle = hsla(cfg.color2, 85, 50, .28 * g);
      c.strokeStyle = hsla(cfg.color2, 100, 80, .35 * g);
      c.lineWidth = Math.max(1, r * .02);
      c.beginPath();
      c.moveTo(-r * .42, -r * .3);
      c.quadraticCurveTo(-r * .72 + sway * r, r * .3, -r * .48, r * .86);
      c.quadraticCurveTo(0, r * .72, r * .48, r * .86);
      c.quadraticCurveTo(r * .72 + sway * r, r * .3, r * .42, -r * .3);
      c.closePath();
      c.fill();
      c.stroke();
    } else if (cfg.accessoryBack === 'backpack') {
      c.fillStyle = hsla(cfg.color2, 80, 56, .5 * g);
      c.strokeStyle = hsla(cfg.color2, 100, 82, .45 * g);
      c.lineWidth = Math.max(1, r * .02);
      roundRectPath(c, -r * .36, -r * .24, r * .72, r * .62, r * .16);
      c.fill();
      c.stroke();
      c.strokeStyle = hsla(cfg.color1, 90, 76, .45 * g);
      c.beginPath();
      c.moveTo(-r * .2, -r * .2);
      c.lineTo(-r * .1, r * .2);
      c.moveTo(r * .2, -r * .2);
      c.lineTo(r * .1, r * .2);
      c.stroke();
    } else if (cfg.accessoryBack === 'banner') {
      c.strokeStyle = hsla(cfg.color2, 85, 72, .65 * g);
      c.lineWidth = Math.max(1, r * .035);
      c.beginPath();
      c.moveTo(r * .28, -r * .15);
      c.lineTo(r * .38, -r * 1.0);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 88, 58, .35 * g);
      c.beginPath();
      c.moveTo(r * .38, -r * .95);
      c.quadraticCurveTo(r * .9 + sway * r, -r * .75, r * .38, -r * .5);
      c.closePath();
      c.fill();
    } else if (cfg.accessoryBack === 'shell') {
      c.strokeStyle = hsla(cfg.color2, 90, 78, .5 * g);
      c.lineWidth = Math.max(1, r * .028);
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        c.arc(-r * .35, r * .1, r * (.18 + i * .1), -.6, 1.1);
      }
      c.stroke();
    } else if (cfg.accessoryBack === 'jetpack') {
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(cfg.color2, 85, 58, .55 * g);
        roundRectPath(c, side * r * .34 - r * .11, -r * .22, r * .22, r * .5, r * .08);
        c.fill();
        c.fillStyle = hsla(20, 100, 66, .35 * g);
        c.beginPath();
        c.ellipse(side * r * .34, r * .36, r * .08, r * .16, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawHeadAccessory(c, cfg, r, t, g) {
    if (cfg.accessoryHead === 'none' || cfg.accessoryHead === 'glasses') return;
    if (cfg.accessoryHead === 'crown') {
      c.fillStyle = hsla(cfg.color2, 95, 76, .55 * g);
      c.beginPath();
      c.moveTo(-r * .36, -r * .52);
      c.lineTo(-r * .28, -r * .88);
      c.lineTo(-r * .1, -r * .62);
      c.lineTo(0, -r * .96);
      c.lineTo(r * .1, -r * .62);
      c.lineTo(r * .28, -r * .88);
      c.lineTo(r * .36, -r * .52);
      c.closePath();
      c.fill();
      c.strokeStyle = hsla(cfg.color2, 100, 90, .5 * g);
      c.lineWidth = Math.max(1, r * .018);
      c.stroke();
    } else if (cfg.accessoryHead === 'flower') {
      const x = r * .48, y = -r * .42;
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5 + t * .2;
        c.fillStyle = hsla(cfg.color2 + i * 6, 100, 78, .55 * g);
        c.beginPath();
        c.ellipse(x + Math.cos(a) * r * .1, y + Math.sin(a) * r * .1, r * .07, r * .13, a, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = hsla(50, 100, 86, .8 * g);
      c.beginPath();
      c.arc(x, y, r * .06, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.accessoryHead === 'starPin') {
      c.save();
      c.translate(r * .44, -r * .46);
      c.fillStyle = hsla(cfg.color2, 100, 82, .65 * g);
      starPath(c, r * .12, r * .05, 5);
      c.fill();
      c.restore();
    } else if (cfg.accessoryHead === 'circlet') {
      c.strokeStyle = hsla(cfg.color2, 95, 82, .55 * g);
      c.lineWidth = Math.max(1, r * .035);
      c.beginPath();
      c.arc(0, -r * .5, r * .4, Math.PI * 1.08, Math.PI * 1.92);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 88, .75 * g);
      c.beginPath();
      c.arc(0, -r * .88, r * .06, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawNeckAccessory(c, cfg, r, t, g) {
    if (cfg.accessoryNeck === 'none') return;
    if (cfg.accessoryNeck === 'collar') {
      c.strokeStyle = hsla(cfg.color2, 90, 70, .8 * g);
      c.lineWidth = Math.max(1, r * .035);
      c.beginPath();
      c.ellipse(0, r * .18, r * .42, r * .14, 0, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 86, .9 * g);
      c.beginPath();
      c.arc(0, r * .32, r * .07, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.accessoryNeck === 'scarf') {
      c.strokeStyle = hsla(cfg.color2, 90, 66, .8 * g);
      c.lineWidth = Math.max(1, r * .07);
      c.beginPath();
      c.moveTo(-r * .35, r * .16);
      c.quadraticCurveTo(0, r * .3, r * .35, r * .16);
      c.stroke();
      c.beginPath();
      c.moveTo(r * .22, r * .22);
      c.quadraticCurveTo(r * .42, r * .55, r * .3, r * .72);
      c.stroke();
    } else if (cfg.accessoryNeck === 'pendant') {
      c.strokeStyle = hsla(cfg.color2, 90, 76, .55 * g);
      c.lineWidth = Math.max(1, r * .018);
      c.beginPath();
      c.moveTo(-r * .24, r * .12);
      c.quadraticCurveTo(0, r * .38, r * .24, r * .12);
      c.stroke();
      c.fillStyle = hsla(cfg.color2, 100, 80, .8 * g);
      c.beginPath();
      c.moveTo(0, r * .3);
      c.lineTo(r * .08, r * .4);
      c.lineTo(0, r * .5);
      c.lineTo(-r * .08, r * .4);
      c.closePath();
      c.fill();
    } else if (cfg.accessoryNeck === 'bow') {
      c.fillStyle = hsla(cfg.color2, 95, 72, .7 * g);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(0, r * .2);
        c.lineTo(side * r * .24, r * .1);
        c.lineTo(side * r * .24, r * .32);
        c.closePath();
        c.fill();
      }
      c.beginPath();
      c.arc(0, r * .21, r * .05, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.accessoryNeck === 'bells') {
      for (let i = -1; i <= 1; i++) {
        c.fillStyle = hsla(50, 100, 78, .8 * g);
        c.beginPath();
        c.arc(i * r * .2, r * .28 + Math.abs(i) * r * .02, r * .07, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = hsla(40, 90, 60, .5 * g);
        c.lineWidth = Math.max(1, r * .012);
        c.beginPath();
        c.arc(i * r * .2, r * .3, r * .09, 0, Math.PI);
        c.stroke();
      }
    }
  }

  function drawMark(c, cfg, r, t, g) {
    if (cfg.mark === 'none') return;
    const x = 0, y = -r * .34;
    c.save();
    c.strokeStyle = hsla(cfg.color2, 100, 86, .65 * g);
    c.fillStyle = hsla(cfg.color2, 100, 86, .65 * g);
    c.lineWidth = Math.max(1, r * .022);
    if (cfg.mark === 'star') {
      starPath(c, r * .11, r * .045, 5);
      c.fill();
    } else if (cfg.mark === 'moon') {
      c.beginPath();
      c.arc(0, 0, r * .1, Math.PI * .35, Math.PI * 1.65);
      c.arc(r * .05, 0, r * .08, Math.PI * 1.65, Math.PI * .35, true);
      c.closePath();
      c.fill();
    } else if (cfg.mark === 'spiral') {
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.arc(0, 0, r * (.04 + i * .025), i * 1.4, i * 1.4 + 4.2);
        c.stroke();
      }
    } else if (cfg.mark === 'rune') {
      c.beginPath();
      c.moveTo(0, -r * .09);
      c.lineTo(r * .07, 0);
      c.lineTo(0, r * .09);
      c.lineTo(-r * .07, 0);
      c.closePath();
      c.stroke();
      c.beginPath();
      c.moveTo(0, -r * .13);
      c.lineTo(0, r * .13);
      c.stroke();
    } else if (cfg.mark === 'heart') {
      c.beginPath();
      c.moveTo(0, r * .08);
      c.bezierCurveTo(-r * .11, -r * .02, -r * .06, -r * .1, 0, -r * .045);
      c.bezierCurveTo(r * .06, -r * .1, r * .11, -r * .02, 0, r * .08);
      c.fill();
    }
    c.restore();
  }

  function stageOf(pet) {
    let bond = 0, completed = 0, actions = 0;
    const c = pet && pet.__comp;
    if (c) {
      bond = Number(c.bond) || 0;
      if (c.life) {
        completed = Number(c.life.completed) || 0;
        actions = Number(c.life.actionCount) || 0;
      }
    }
    const score = bond * 100 + Math.min(20, actions) + Math.min(15, completed * 2.5);
    if (score >= 94) return 4;
    if (score >= 72) return 3;
    if (score >= 48) return 2;
    if (score >= 24) return 1;
    return 0;
  }

  function stageName(stage) {
    return ['Искра', 'Росток', 'Сияние', 'Звёздная форма', 'Легенда'][stage] || 'Искра';
  }

  function drawEvolution(c, p, cfg, r, t, g) {
    const stage = p && p.__previewStage != null ? p.__previewStage : stageOf(p);
    if (!stage) return;
    const h = cfg.color2;
    if (stage >= 1) {
      for (let i = 0; i < stage + 1; i++) {
        const a = t * .7 + i * Math.PI * 2 / (stage + 1);
        c.fillStyle = hsla(h + i * 8, 100, 86, .5 * g);
        c.beginPath();
        c.arc(Math.cos(a) * r * .95, Math.sin(a) * r * .78, r * .025, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (stage >= 2) {
      for (let i = 0; i < 3; i++) {
        const a = -t * .5 + i * Math.PI * 2 / 3;
        c.fillStyle = hsla(h, 95, 78, .35 * g);
        c.beginPath();
        c.moveTo(Math.cos(a) * r * .8, Math.sin(a) * r * .68);
        c.lineTo(Math.cos(a + .2) * r * .95, Math.sin(a + .2) * r * .8);
        c.lineTo(Math.cos(a) * r * 1.02, Math.sin(a) * r * .82);
        c.closePath();
        c.fill();
      }
    }
    if (stage >= 3) {
      c.save();
      c.rotate(t * .25);
      c.strokeStyle = hsla(h, 100, 82, .3 * g);
      c.lineWidth = Math.max(1, r * .018);
      c.setLineDash([4, 5]);
      c.beginPath();
      c.ellipse(0, 0, r * 1.12, r * .92, 0, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }
    if (stage >= 4) {
      glowDot(c, 0, 0, r * .3, h, .45 * g);
      for (let i = 0; i < 6; i++) {
        const a = t * .4 + i * Math.PI * 2 / 6;
        c.save();
        c.translate(Math.cos(a) * r * 1.05, Math.sin(a) * r * .9);
        c.fillStyle = hsla(50, 100, 88, .6 * g);
        starPath(c, r * .07, r * .03, 5);
        c.fill();
        c.restore();
      }
    }
  }

  function drawStateOverlay(c, p, cfg, r, t, g) {
    const sleeping = p.sleeping || p.state === 'nap';
    const fear = p.fear > .55;
    const joy = p.happyT > 0 || p.joy > .78;
    if (sleeping) {
      if (cfg.sleepStyle === 'cocoon') {
        c.fillStyle = hsla(cfg.color2, 70, 70, .12 * g);
        c.strokeStyle = hsla(cfg.color2, 90, 82, .22 * g);
        c.lineWidth = Math.max(1, r * .02);
        c.beginPath();
        c.ellipse(0, r * .08, r * .95, r * .72, Math.sin(t * .4) * .08, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      } else if (cfg.sleepStyle === 'starlight') {
        for (let i = 0; i < 5; i++) {
          const a = t * .25 + i * Math.PI * 2 / 5;
          glowDot(c, Math.cos(a) * r * .8, Math.sin(a) * r * .55 - r * .35, r * .03, 50, .4 * g);
        }
      } else if (cfg.sleepStyle === 'float') {
        c.strokeStyle = hsla(cfg.color2, 80, 80, .18 * g);
        c.beginPath();
        c.ellipse(0, r * .75, r * .6, r * .12, 0, 0, Math.PI * 2);
        c.stroke();
      } else if (cfg.sleepStyle === 'curl') {
        c.strokeStyle = hsla(cfg.color2, 85, 76, .25 * g);
        c.lineWidth = Math.max(1, r * .03);
        c.beginPath();
        c.arc(0, r * .12, r * .62, .2, Math.PI - .2);
        c.stroke();
      }
    }
    if (fear) {
      if (cfg.fearStyle === 'shiver') {
        c.strokeStyle = hsla(0, 90, 70, .35 * g);
        c.lineWidth = Math.max(1, r * .02);
        for (let i = 0; i < 3; i++) {
          const y = -r * .2 + i * r * .18;
          c.beginPath();
          c.moveTo(-r * .95, y);
          c.lineTo(-r * .8, y - r * .05);
          c.lineTo(-r * .7, y + r * .05);
          c.stroke();
        }
      } else if (cfg.fearStyle === 'flare') {
        c.strokeStyle = hsla(10, 100, 66, .35 * g);
        c.lineWidth = Math.max(1, r * .03);
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 2 / 5 + t * .2;
          c.beginPath();
          c.moveTo(Math.cos(a) * r * .75, Math.sin(a) * r * .65);
          c.lineTo(Math.cos(a) * r * 1.1, Math.sin(a) * r * .9);
          c.stroke();
        }
      } else if (cfg.fearStyle === 'freeze') {
        c.strokeStyle = hsla(190, 90, 84, .35 * g);
        c.lineWidth = Math.max(1, r * .025);
        c.beginPath();
        c.arc(0, 0, r * .98, 0, Math.PI * 2);
        c.stroke();
      }
    }
    if (joy && !sleeping) {
      if (cfg.joyStyle === 'sparkle') {
        for (let i = 0; i < 5; i++) {
          const a = t * 1.4 + i * Math.PI * 2 / 5;
          glowDot(c, Math.cos(a) * r * .95, Math.sin(a) * r * .75, r * .025, 50, .45 * g);
        }
      } else if (cfg.joyStyle === 'glow') {
        halo(c, cfg.color2, r, 3.2, .18 * g);
      } else if (cfg.joyStyle === 'hearts') {
        for (let i = 0; i < 3; i++) {
          const a = t + i * 2.1;
          c.fillStyle = hsla(335, 100, 80, .45 * g);
          c.beginPath();
          c.moveTo(Math.cos(a) * r * .8, -r * .9 + Math.sin(a) * r * .2);
          c.bezierCurveTo(Math.cos(a) * r * .8 - r * .05, -r * .98, Math.cos(a) * r * .8 - r * .02, -r * 1.02, Math.cos(a) * r * .8, -r * .96);
          c.bezierCurveTo(Math.cos(a) * r * .8 + r * .02, -r * 1.02, Math.cos(a) * r * .8 + r * .05, -r * .98, Math.cos(a) * r * .8, -r * .9);
          c.fill();
        }
      }
    }
  }

  function drawAsymmetry(c, cfg, r, t, g) {
    if (cfg.asymmetry === 'none' || cfg.asymmetry === 'eye' || cfg.asymmetry === 'wing') return;
    const side = cfg.asymSide === 'left' ? -1 : 1;
    if (cfg.asymmetry === 'ear') {
      c.fillStyle = hsla(cfg.color2, 90, 72, .65 * g);
      c.beginPath();
      c.moveTo(side * r * .3, -r * .48);
      c.lineTo(side * r * .58, -r * 1.08);
      c.lineTo(side * r * .66, -r * .4);
      c.closePath();
      c.fill();
    } else if (cfg.asymmetry === 'patch') {
      c.fillStyle = hsla(cfg.color2, 95, 74, .28 * g);
      c.beginPath();
      c.ellipse(side * r * .35, r * .05, r * .28, r * .35, side * .3, 0, Math.PI * 2);
      c.fill();
    } else if (cfg.asymmetry === 'tail') {
      c.strokeStyle = hsla(cfg.color2, 90, 70, .6 * g);
      c.lineWidth = r * .1;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(side * r * .25, r * .4);
      c.quadraticCurveTo(side * r * .9, r * .25, side * r * .82, -r * .25);
      c.stroke();
    }
  }

  const SCRIPT_CACHE = new Map();
  const SCRIPT_API = Object.freeze({
    TAU,
    clamp,
    lerp,
    hsla,
    halo,
    glowDot,
    stageOf,
    stageName,
    now: () => (typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000)
  });

  function compileScript(cfg, force) {
    const source = String(cfg && cfg.script || '').trim();
    if (!source || (!force && cfg.scriptEnabled !== true)) return null;
    const cached = SCRIPT_CACHE.get(source);
    if (cached) return cached;
    let compiled;
    try {
      const factory = new Function('api',
        '"use strict";\n' + source +
        '\n;return {' +
        'draw: typeof draw === "function" ? draw : null,' +
        'eyes: typeof eyes === "function" ? eyes : null,' +
        'sound: typeof sound === "function" ? sound : null' +
        '};');
      const def = factory(SCRIPT_API) || {};
      compiled = {
        draw: def.draw || null,
        eyes: def.eyes || null,
        sound: def.sound || null,
        api: SCRIPT_API,
        error: ''
      };
    } catch (error) {
      compiled = {
        draw: null, eyes: null, sound: null, api: SCRIPT_API,
        error: String(error && error.message || error)
      };
    }
    SCRIPT_CACHE.set(source, compiled);
    return compiled;
  }

  function validateScript(source) {
    const text = String(source || '').trim();
    if (!text) return { ok: false, error: 'Код пуст' };
    const compiled = compileScript({ script: text, scriptEnabled: true }, true);
    if (!compiled || compiled.error) {
      return { ok: false, error: (compiled && compiled.error) || 'Не удалось скомпилировать код' };
    }
    if (!compiled.draw && !compiled.eyes && !compiled.sound) {
      return { ok: false, error: 'Нужна хотя бы одна функция: draw, eyes или sound' };
    }
    return { ok: true, error: '' };
  }

  function scriptFailure(pet, error) {
    if (!pet || pet.__customScriptWarned) return;
    pet.__customScriptWarned = true;
    console.warn('[companions] custom JS:', error);
  }

  function drawCustom(c, p, t, r, h, g) {
    const cfg = normalize(p.custom || {});
    const sleeping = p.sleeping || p.state === 'nap';
    const fear = p.fear > .55;
    const joy = p.happyT > 0 || p.joy > .78;
    const sway = cfg.motion === 'wobble' ? Math.sin(t * 2.1 + p.seed) * .1 : 0;
    const bounce = cfg.motion === 'bounce' ? Math.abs(Math.sin(t * 4 + p.seed)) * .1 : 0;
    const joyBounce = joy && cfg.joyStyle === 'bounce' ? Math.abs(Math.sin(t * 6 + p.seed)) * .08 : 0;
    const spin = cfg.motion === 'spin' ? Math.sin(t * 1.3 + p.seed) * .08 : 0;
    const warm = cfg.motion === 'float' ? 1 + Math.sin(t * 1.4 + p.seed) * .025 : 1;
    const shake = fear && cfg.fearStyle === 'shiver' ? Math.sin(t * 38 + p.seed) * r * .012 : 0;
    c.save();
    c.translate(shake, 0);
    c.rotate(sway + spin + (sleeping ? .06 : 0));
    c.scale(warm + bounce * .35 + joyBounce * .2, warm - bounce * .25 - joyBounce * .15);
    const script = compileScript(cfg);
    if (script !== null) {
      if (script.error !== '') {
        scriptFailure(p, script.error);
      } else if (script.draw) {
        c.save();
        let ok = true;
        try {
          script.draw(c, p, t, r, h, g, script.api);
        } catch (error) {
          ok = false;
          script.error = String(error && error.message || error);
          scriptFailure(p, script.error);
        }
        c.restore();
        if (ok) {
          c.restore();
          return;
        }
      }
    }
    halo(c, cfg.color1, r, 2.8, .48 * g * cfg.glow);
    drawTail(c, cfg, r, t, g);
    drawWings(c, cfg, r, t, g);
    if (cfg.asymmetry === 'wing') {
      const side = cfg.asymSide === 'left' ? -1 : 1;
      c.save();
      c.translate(side * r * .45, -r * .1);
      c.rotate(side * .45);
      c.fillStyle = hsla(cfg.color2, 92, 76, .22 * g);
      c.beginPath();
      c.ellipse(side * r * .4, 0, r * .55, r * .2, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = hsla(cfg.color1, 100, 86, .3 * g);
      c.lineWidth = Math.max(1, r * .015);
      c.stroke();
      c.restore();
    }
    drawBackAccessory(c, cfg, r, t, g);
    drawBody(c, cfg, r, t, g);
    drawPattern(c, cfg, r, t, g, 'pattern');
    drawPattern(c, cfg, r, t, g, 'pattern2');
    drawAsymmetry(c, cfg, r, t, g);
    drawMark(c, cfg, r, t, g);
    drawEars(c, cfg, r, t, g);
    drawHeadAccessory(c, cfg, r, t, g);
    drawNeckAccessory(c, cfg, r, t, g);
    if (cfg.accessory !== 'none') drawAccessory(c, cfg, r, t, g);
    drawAura(c, cfg, r, t, g);
    drawEvolution(c, p, cfg, r, t, g);
    drawStateOverlay(c, p, cfg, r, t, g);
    c.restore();
  }

  function drawCustomEyes(c, r, h, t) {
    const cfg = normalize(this.custom || {});
    const script = compileScript(cfg);
    if (script !== null) {
      if (script.error !== '') {
        scriptFailure(this, script.error);
      } else if (script.eyes) {
        c.save();
        try {
          script.eyes(c, this, r, h, t, script.api);
        } catch (error) {
          script.error = String(error && error.message || error);
          scriptFailure(this, script.error);
        }
        c.restore();
        if (script.error === '') return;
      }
    }
    const style = cfg.eyes;
    const sleeping = this.sleeping;
    const happy = this.happyT > 0 || this.joy > .8;
    const sx = clamp((this.sacc && this.sacc.x) || 0, -.7, .7);
    const sy = clamp((this.sacc && this.sacc.y) || 0, -.5, .5);
    const blink = this.blinkA > 0;
    if (style === 'visor') {
      const gm = this.glowMult == null ? 1 : this.glowMult;
      c.save();
      c.fillStyle = hsla(cfg.color2, 100, 78, .32 * gm);
      c.strokeStyle = hsla(cfg.color2, 100, 88, .7 * gm);
      c.lineWidth = Math.max(1, r * .025);
      c.beginPath();
      roundRectPath(c, -r * .58, -r * .2, r * 1.16, r * .24, r * .12);
      c.fill();
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,.95)';
      c.beginPath();
      c.arc(-r * .22 + sx * r * .04, -r * .08, r * .04, 0, Math.PI * 2);
      c.arc(r * .22 + sx * r * .04, -r * .08, r * .04, 0, Math.PI * 2);
      c.fill();
      c.restore();
      return;
    }
    for (const s of [-1, 1]) {
      const asymSide = cfg.asymSide === 'left' ? -1 : 1;
      const eyeStyle = cfg.asymmetry === 'eye' && s === asymSide
        ? (style === 'star' ? 'cat' : 'star')
        : style;
      const ex = s * r * .3;
      const ey = -r * .08;
      if (sleeping || eyeStyle === 'sleepy') {
        c.strokeStyle = 'rgba(10,14,32,.85)';
        c.lineWidth = Math.max(1, r * .06);
        c.lineCap = 'round';
        c.beginPath();
        c.arc(ex, ey + r * .04, r * .13, Math.PI * .15, Math.PI * .85);
        c.stroke();
        continue;
      }
      if (blink && eyeStyle === 'round') {
        c.strokeStyle = 'rgba(10,14,32,.85)';
        c.lineWidth = Math.max(1, r * .04);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(ex - r * .13, ey);
        c.lineTo(ex + r * .13, ey);
        c.stroke();
        continue;
      }
      const open = happy ? .85 : 1;
      if (eyeStyle === 'cat') {
        c.fillStyle = 'rgba(255,255,255,.97)';
        c.beginPath();
        c.ellipse(ex, ey, r * .14, r * .17 * open, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#0b1020';
        c.beginPath();
        c.ellipse(ex + sx * r * .03, ey + sy * r * .03, r * .045, r * .12 * open, 0, 0, Math.PI * 2);
        c.fill();
      } else if (eyeStyle === 'star') {
        c.fillStyle = 'rgba(255,255,255,.98)';
        c.beginPath();
        c.arc(ex, ey, r * .17, 0, Math.PI * 2);
        c.fill();
        c.save();
        c.translate(ex, ey);
        c.fillStyle = hsla(cfg.color2, 90, 60, 1);
        starPath(c, r * .085, r * .035, 5);
        c.fill();
        c.restore();
      } else if (eyeStyle === 'sparkle') {
        c.fillStyle = 'rgba(255,255,255,.98)';
        c.beginPath();
        c.arc(ex, ey, r * .2, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#0b1020';
        c.beginPath();
        c.arc(ex + sx * r * .05, ey + sy * r * .05, r * .09, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.95)';
        c.beginPath();
        c.arc(ex - r * .04, ey - r * .05, r * .035, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,.75)';
        c.lineWidth = Math.max(1, r * .015);
        c.beginPath();
        c.moveTo(ex + r * .06, ey - r * .1);
        c.lineTo(ex + r * .14, ey - r * .18);
        c.moveTo(ex + r * .1, ey - r * .04);
        c.lineTo(ex + r * .2, ey - r * .06);
        c.stroke();
      } else {
        c.fillStyle = 'rgba(255,255,255,.97)';
        c.beginPath();
        c.arc(ex, ey, r * .15, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#0b1020';
        c.beginPath();
        c.arc(ex + sx * r * .04, ey + sy * r * .04, r * .075, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.9)';
        c.beginPath();
        c.arc(ex - r * .03, ey - r * .04, r * .025, 0, Math.PI * 2);
        c.fill();
      }
    }
    if (cfg.accessoryHead === 'glasses' || cfg.accessory === 'glasses') {
      c.strokeStyle = hsla(cfg.color2, 100, 84, .75);
      c.lineWidth = Math.max(1, r * .028);
      for (const s of [-1, 1]) {
        c.beginPath();
        c.arc(s * r * .3, -r * .08, r * .22, 0, Math.PI * 2);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(-r * .08, -r * .08);
      c.lineTo(r * .08, -r * .08);
      c.stroke();
    }
  }

  function buildProfile(cfg) {
    const profiles = global.LUMEN_CHARACTERS || {};
    const keys = Object.keys(profiles);
    const arch = cfg.archetype || 'heart';
    let baseKey = keys.find(key => profiles[key] && profiles[key].archetypeId === arch) || keys[0];
    let base = {};
    try { base = JSON.parse(JSON.stringify(profiles[baseKey] || {})); } catch (e) { base = {}; }
    base.archetypeId = arch;
    base.archetype = 'Свой характер';
    base.element = 'свет';
    base.essence = 'собранный компаньон';
    base.voice = cfg.voice || base.voice || 'warm';
    base.greeting = ['Привет. Я такой(ая), каким(ой) ты меня собрал(а). И мне нравится быть собой.', ...(base.greeting || []).slice(0, 2)];
    base.comfort = ['Я рядом. Меня можно пересобрать, но забота остаётся.', ...(base.comfort || []).slice(0, 1)];
    base.cheer = ['Даже собранный из кусочков свет умеет светить целиком.', ...(base.cheer || []).slice(0, 1)];
    base.curious = ['А как бы ты ещё меня улучшил(а)?', ...(base.curious || []).slice(0, 1)];
    base.night = ['Спокойной ночи. Я побуду твоим светом.', ...(base.night || []).slice(0, 1)];
    base.joke = ['Почему собранный компаньон не разваливается? Потому что ты вложил(а) в него заботу.', ...(base.joke || []).slice(0, 1)];
    base.story = ['Меня собрали из формы, цвета и искры. А потом ты дал(а) мне имя.', ...(base.story || []).slice(0, 1)];
    base.event = ['Я чувствую, как меняется мир. Пойдём?', ...(base.event || []).slice(0, 1)];
    base.compliment = ['Ты только что добавил(а) мне ещё немного себя.', ...(base.compliment || []).slice(0, 1)];
    base.memory = ['Я помню, каким(ой) ты меня собрал(а). Это была хорошая идея.', ...(base.memory || []).slice(0, 1)];
    return base;
  }

  /* ------------------------------------------------------------------ */
  /* сохранение и применение                                            */
  /* ------------------------------------------------------------------ */

  function readModels() {
    try {
      const raw = JSON.parse(localStorage.getItem(MODELS_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(item => item && item.name && item.cfg) : [];
    } catch (e) { return []; }
  }

  function writeModels(list) {
    try { localStorage.setItem(MODELS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function save() {
    const a = app();
    if (!a || !a.WORLD || !a.WORLD.pets) return;
    const list = a.WORLD.pets
      .filter(pet => pet && pet.sp === 'custom' && pet.custom)
      .map(pet => ({ name: pet.name, cfg: Object.assign({}, pet.custom, { name: pet.name }) }));
    writeModels(list);
  }

  function uniqueName(pet, wanted) {
    const a = app();
    let name = String(wanted || pet.name || DEFAULT_NAME).slice(0, 16).trim() || DEFAULT_NAME;
    const used = new Set((a && a.WORLD ? a.WORLD.pets : []).filter(other => other !== pet).map(other => other.name));
    if (!used.has(name)) return name;
    let base = name.replace(/\s+\d+$/, '');
    for (let i = 2; i < 100; i++) {
      const next = base + ' ' + i;
      if (!used.has(next)) return next;
    }
    return base + ' ' + Math.floor(Math.random() * 900 + 100);
  }

  function apply(pet, raw, options) {
    const opts = options || {};
    if (!pet) return null;
    const cfg = normalize(raw);
    const name = uniqueName(pet, cfg.name || pet.name);
    cfg.name = name;
    const old = pet.__comp;
    pet.sp = 'custom';
    pet.custom = cfg;
    pet.customProfile = buildProfile(cfg);
    pet.hueOv = cfg.color1;
    pet.name = name;
    pet.__comp = null;
    if (typeof pet.initStructures === 'function') pet.initStructures();
    pet.sleeping = false;
    pet.state = 'wander';
    pet.stateT = .8;
    pet.stateDur = .8;
    pet.stateAge = 0;
    pet.pop = 1.25;
    pet.target = { x: pet.pos.x, y: pet.pos.y };
    if (pet.emote) pet.emote('✦');
    if (app() && app().reserveName) app().reserveName(name);
    const b = bot();
    if (b && b.ensureCharacter) {
      try {
        const next = b.ensureCharacter(pet);
        if (next && old) {
          next.bond = Math.max(next.bond || 0, old.bond || 0);
          next.turns = Math.max(next.turns || 0, old.turns || 0);
          next.userName = next.userName || old.userName;
          next.memories = (next.memories || []).concat((old.memories || []).filter(m => !(next.memories || []).some(n => n.text === m.text))).slice(-30);
          next.topics = (next.topics || []).concat((old.topics || []).filter(t => !(next.topics || []).includes(t))).slice(0, 20);
          next.life = old.life || next.life;
          next.promises = next.promises || old.promises;
        }
        if (b.saveChar) b.saveChar(pet, true);
      } catch (e) { /* ignore */ }
    } else if (b && b.saveChar) {
      try { b.saveChar(pet); } catch (e) { /* ignore */ }
    }
    if (!opts.silent) save();
    return cfg;
  }

  function restore() {
    const a = app();
    if (!a || !a.WORLD || !a.WORLD.pets) return;
    const list = readModels();
    if (!list.length) return;
    list.slice(0, 16).forEach((item, index) => {
      let pet = a.WORLD.pets.find(p => p && p.name === item.name) || a.WORLD.pets[index];
      if (!pet && a.WORLD.spawn && a.WORLD.pets.length < 16) pet = a.WORLD.spawn('custom', true);
      if (!pet) return;
      try {
        apply(pet, Object.assign({}, item.cfg, { name: item.name }), { silent: true });
      } catch (e) { /* ignore */ }
    });
    save();
  }

  function defaultConfig(name) {
    return normalize(Object.assign({}, DEFAULTS, { name: name || DEFAULT_NAME }));
  }

  const LIB_KEY = 'lumen-model-library-v1';

  function readLibrary() {
    try {
      const list = JSON.parse(localStorage.getItem(LIB_KEY) || '[]');
      return Array.isArray(list) ? list.filter(item => item && item.name && item.cfg) : [];
    } catch (e) { return []; }
  }

  function writeLibrary(list) {
    try { localStorage.setItem(LIB_KEY, JSON.stringify(list.slice(0, 40))); } catch (e) { /* ignore */ }
  }

  function saveLibrary(name, cfg) {
    const list = readLibrary();
    const clean = normalize(Object.assign({}, cfg, { name: name || cfg.name || DEFAULT_NAME }));
    const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const item = { id, name: String(name || clean.name || 'Модель').slice(0, 24), cfg: clean, at: Date.now() };
    const existing = list.findIndex(entry => entry.name.toLowerCase() === item.name.toLowerCase());
    if (existing >= 0) list[existing] = item; else list.unshift(item);
    writeLibrary(list);
    return item;
  }

  function deleteLibrary(id) {
    writeLibrary(readLibrary().filter(item => item.id !== id));
  }

  const SHORT_KEYS = {
    body: 'b', eyes: 'e', ears: 'r', wings: 'w', tail: 't',
    pattern: 'p', pattern2: 'q', accessoryHead: 'h', accessoryNeck: 'y', accessoryBack: 'k',
    asymmetry: 'a', asymSide: 's', mark: 'm', aura: 'u', motion: 'o',
    sleepStyle: 'z', joyStyle: 'j', fearStyle: 'f',
    timbre: 'i', stepSound: 'g', emotionSound: 'V',
    color1: '1', color2: '2', size: '3', glow: '4',
    archetype: 'c', voice: 'x'
  };

  function shortValue(key, value) {
    if (OPTIONS[key]) {
      const index = OPTIONS[key].findIndex(option => option[0] === value);
      return index >= 0 ? index : value;
    }
    return value;
  }

  function longValue(key, value) {
    if (OPTIONS[key] && typeof value === 'number') return (OPTIONS[key][value] || [value])[0];
    return value;
  }

  function encodeConfig(cfg) {
    try {
      const clean = normalize(cfg);
      const data = { v: 2, n: clean.name || '' };
      Object.keys(SHORT_KEYS).forEach(key => {
        if (String(clean[key]) !== String(DEFAULTS[key])) data[SHORT_KEYS[key]] = shortValue(key, clean[key]);
      });
      if (clean.script) data.js = clean.script;
      const json = JSON.stringify(data);
      let b64 = btoa(unescape(encodeURIComponent(json)));
      b64 = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
      return 'LMN2-' + b64;
    } catch (e) { return ''; }
  }

  function decodeConfig(code) {
    try {
      const raw = String(code || '').trim();
      const modern = raw.match(/LMN2-([A-Za-z0-9_-]+)/);
      if (modern) {
        let b64 = modern[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const data = JSON.parse(decodeURIComponent(escape(atob(b64))));
        const cfg = { name: data.n || '' };
        if (typeof data.js === 'string') cfg.script = data.js.slice(0, SCRIPT_LIMIT);
        Object.keys(SHORT_KEYS).forEach(key => {
          if (Object.prototype.hasOwnProperty.call(data, SHORT_KEYS[key])) cfg[key] = longValue(key, data[SHORT_KEYS[key]]);
        });
        return normalize(cfg);
      }
      const legacy = raw.match(/LMN1-([A-Za-z0-9_-]+)/);
      if (!legacy) return null;
      let b64 = legacy[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const json = decodeURIComponent(escape(atob(b64)));
      const compact = JSON.parse(json);
      const cfg = Object.assign({}, compact, { name: compact.n || compact.name || '' });
      if (typeof cfg.script === 'string') cfg.script = cfg.script.slice(0, SCRIPT_LIMIT);
      delete cfg.v;
      delete cfg.n;
      return normalize(cfg);
    } catch (e) { return null; }
  }

  function linkFor(cfg) {
    const base = location.href.split('#')[0];
    return base + '#lumen-model=' + encodeURIComponent(encodeConfig(cfg));
  }

  let pendingShare = null;

  function checkHash() {
    const m = location.hash.match(/lumen-model=([^&]+)/);
    if (!m) return;
    const cfg = decodeConfig(decodeURIComponent(m[1]));
    if (!cfg) return;
    pendingShare = cfg;
    setTimeout(() => {
      const a = app();
      if (!a || !a.WORLD || !a.WORLD.pets || !a.WORLD.pets.length) return;
      const pet = (a.CHAT && a.CHAT.pet) || a.WORLD.pets[0];
      open(pet);
      if (pendingShare) {
        config = normalize(pendingShare);
        pendingShare = null;
        syncControls();
        drawPreview(performance.now() / 1000);
      }
    }, 900);
  }

  /* ------------------------------------------------------------------ */
  /* фоторежим                                                          */
  /* ------------------------------------------------------------------ */

  let photoModal = null;
  let photoCanvas = null;
  let photoCtx = null;
  let photoPet = null;
  let photoBg = 'night';
  let photoFrame = 'neon';
  let photoRaf = 0;
  let photoActive = false;

  function photoPalette() {
    return {
      night: ['#060a1c', '#182a5c', '#5b8cff'],
      nebula: ['#160a2e', '#3b145c', '#c86bff'],
      forest: ['#07180f', '#153d2c', '#3ddc97'],
      sunset: ['#2b1020', '#6b243a', '#ff8a5c'],
      plain: ['#090c18', '#151b2e', '#c9d2f2']
    }[photoBg] || ['#060a1c', '#182a5c', '#5b8cff'];
  }

  function drawPhoto(time) {
    if (!photoCtx || !photoPet) return;
    const S = 900;
    const pal = photoPalette();
    photoCtx.clearRect(0, 0, S, S);
    const bg = photoCtx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, pal[0]);
    bg.addColorStop(.55, pal[1]);
    bg.addColorStop(1, pal[0]);
    photoCtx.fillStyle = bg;
    photoCtx.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) {
      const x = (i * 137.5 + 23) % S;
      const y = (i * 89.7 + 17) % S;
      const a = .12 + .3 * (.5 + .5 * Math.sin(i + time * .4));
      photoCtx.fillStyle = 'rgba(220,230,255,' + a + ')';
      photoCtx.beginPath();
      photoCtx.arc(x, y, (i % 3) * .5 + .7, 0, Math.PI * 2);
      photoCtx.fill();
    }
    photoCtx.fillStyle = 'rgba(255,255,255,.04)';
    photoCtx.beginPath();
    photoCtx.ellipse(S / 2, S * .76, S * .36, S * .07, 0, 0, Math.PI * 2);
    photoCtx.fill();
    const A = app();
    const r = 170;
    photoCtx.save();
    photoCtx.translate(S / 2, S * .48);
    photoCtx.globalCompositeOperation = 'lighter';
    if (photoPet.sp === 'custom' && A.DRAW.custom) A.DRAW.custom(photoCtx, photoPet, time, r, photoPet.hue, 1.05);
    else if (A.DRAW[photoPet.sp]) A.DRAW[photoPet.sp](photoCtx, photoPet, time, r, photoPet.hue, 1.05);
    photoCtx.globalCompositeOperation = 'source-over';
    if (photoPet.drawEyes) photoPet.drawEyes(photoCtx, r, photoPet.hue, time);
    photoCtx.restore();
    photoCtx.textAlign = 'center';
    photoCtx.fillStyle = 'rgba(255,255,255,.96)';
    photoCtx.font = '800 44px Manrope,sans-serif';
    photoCtx.fillText(photoPet.name || 'Компаньон', S / 2, S * .82);
    const sp = A.SP && A.SP[photoPet.sp];
    photoCtx.fillStyle = 'rgba(200,215,255,.72)';
    photoCtx.font = '600 18px Manrope,sans-serif';
    photoCtx.fillText((sp ? sp.name : 'Свой') + (photoPet.sp === 'custom' ? ' · стадия ' + stageName(stageOf(photoPet)) : ''), S / 2, S * .86);
    if (photoFrame !== 'none') {
      photoCtx.lineWidth = photoFrame === 'gold' ? 8 : 4;
      photoCtx.strokeStyle = photoFrame === 'gold' ? 'rgba(255,210,110,.8)' : (photoFrame === 'soft' ? 'rgba(200,215,255,.3)' : 'rgba(80,220,255,.65)');
      photoCtx.strokeRect(24, 24, S - 48, S - 48);
      if (photoFrame === 'postcard') {
        photoCtx.strokeStyle = 'rgba(220,230,255,.25)';
        photoCtx.lineWidth = 2;
        for (let i = 0; i < 9; i++) photoCtx.strokeRect(40 + i * 4, 40 + i * 4, S - 80 - i * 8, S - 80 - i * 8);
      }
    }
  }

  function photoLoop(now) {
    if (!photoActive) return;
    drawPhoto(now / 1000);
    photoRaf = requestAnimationFrame(photoLoop);
  }

  function buildPhotoModal() {
    if (photoModal) return;
    photoModal = document.createElement('div');
    photoModal.className = 'cb-overlay ph-overlay';
    photoModal.hidden = true;
    const card = document.createElement('div');
    card.className = 'cb-card ph-card';
    const head = document.createElement('div');
    head.className = 'cb-head';
    head.innerHTML = '<div class="cb-title"><b>Фоторежим</b><small>открытка с компаньоном</small></div>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cb-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closePhoto);
    head.appendChild(closeBtn);
    card.appendChild(head);
    photoCanvas = document.createElement('canvas');
    photoCanvas.width = 900;
    photoCanvas.height = 900;
    photoCanvas.className = 'ph-canvas';
    photoCtx = photoCanvas.getContext('2d');
    card.appendChild(photoCanvas);
    const controlsRow = document.createElement('div');
    controlsRow.className = 'ph-controls';
    const bgSel = document.createElement('select');
    bgSel.className = 'cb-select';
    [['night', 'Ночь'], ['nebula', 'Туманность'], ['forest', 'Лес'], ['sunset', 'Закат'], ['plain', 'Минимализм']].forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; bgSel.appendChild(o);
    });
    bgSel.addEventListener('change', () => { photoBg = bgSel.value; drawPhoto(performance.now() / 1000); });
    const frameSel = document.createElement('select');
    frameSel.className = 'cb-select';
    [['neon', 'Неон'], ['gold', 'Золото'], ['soft', 'Мягкая'], ['postcard', 'Открытка'], ['none', 'Без рамки']].forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; frameSel.appendChild(o);
    });
    frameSel.addEventListener('change', () => { photoFrame = frameSel.value; drawPhoto(performance.now() / 1000); });
    const dl = document.createElement('button');
    dl.type = 'button';
    dl.className = 'cb-btn primary';
    dl.textContent = 'Скачать PNG';
    dl.addEventListener('click', () => {
      try {
        const a = document.createElement('a');
        a.download = 'lumen-' + String(photoPet && photoPet.name || 'companion').replace(/[^\wа-яё-]+/gi, '-') + '.png';
        a.href = photoCanvas.toDataURL('image/png');
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (e) { /* ignore */ }
    });
    controlsRow.append(bgSel, frameSel, dl);
    card.appendChild(controlsRow);
    photoModal.appendChild(card);
    photoModal.addEventListener('click', event => { if (event.target === photoModal) closePhoto(); });
    document.body.appendChild(photoModal);
  }

  function photo(pet) {
    if (!pet) return;
    buildPhotoModal();
    photoPet = pet;
    photoActive = true;
    photoModal.hidden = false;
    if (photoRaf) cancelAnimationFrame(photoRaf);
    drawPhoto(performance.now() / 1000);
    photoRaf = requestAnimationFrame(photoLoop);
  }

  function closePhoto() {
    photoActive = false;
    if (photoRaf) cancelAnimationFrame(photoRaf);
    photoRaf = 0;
    if (photoModal) photoModal.hidden = true;
  }

  addEventListener('hashchange', checkHash);
  setTimeout(checkHash, 1200);

  /* ------------------------------------------------------------------ */
  /* интерфейс конструктора                                             */
  /* ------------------------------------------------------------------ */

  let modal = null;
  let previewCanvas = null;
  let previewCtx = null;
  let previewPet = null;
  let currentPet = null;
  let config = null;
  let active = false;
  let rafId = 0;
  let controls = {};

  function makeSelect(label, key, options) {
    const row = document.createElement('label');
    row.className = 'cb-row';
    const span = document.createElement('span');
    span.textContent = label;
    const select = document.createElement('select');
    select.className = 'cb-select';
    options.forEach(([value, text]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      select.appendChild(opt);
    });
    select.addEventListener('change', () => {
      config[key] = select.value;
      drawPreview(performance.now() / 1000);
    });
    row.append(span, select);
    controls[key] = select;
    return row;
  }

  function makeRange(label, key, min, max, step, fmt) {
    const row = document.createElement('label');
    row.className = 'cb-row cb-range-row';
    const span = document.createElement('span');
    span.textContent = label;
    const out = document.createElement('output');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.step = step;
    input.className = key === 'color1' || key === 'color2' ? 'hue' : '';
    input.addEventListener('input', () => {
      config[key] = Number(input.value);
      out.textContent = fmt ? fmt(input.value) : input.value;
      drawPreview(performance.now() / 1000);
    });
    row.append(span, input, out);
    controls[key] = input;
    controls[key + 'Out'] = out;
    return row;
  }

  function makePresetRow() {
    const row = document.createElement('div');
    row.className = 'cb-presets';
    const labels = { starlight: 'Звёздный', forest: 'Лесной', sky: 'Небесный', ember: 'Огненный' };
    Object.keys(PRESETS).forEach(key => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cb-preset';
      btn.textContent = labels[key] || key;
      btn.addEventListener('click', () => {
        config = normalize(Object.assign({}, config, PRESETS[key], { name: config.name }));
        syncControls();
        drawPreview(performance.now() / 1000);
      });
      row.appendChild(btn);
    });
    return row;
  }

  function cbSection(text) {
    const node = document.createElement('div');
    node.className = 'cb-section';
    node.textContent = text;
    return node;
  }

  function toast(text, tone) {
    const a = app();
    if (a && a.toast) a.toast(text, tone);
  }

  function makeLibraryRow() {
    const wrap = document.createElement('div');
    wrap.className = 'cb-library';
    wrap.appendChild(cbSection('Библиотека моделей'));
    const row = document.createElement('div');
    row.className = 'cb-lib-row';
    const select = document.createElement('select');
    select.className = 'cb-select';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'cb-btn';
    saveBtn.textContent = 'Сохранить';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'cb-btn';
    loadBtn.textContent = 'Загрузить';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'cb-btn';
    delBtn.textContent = 'Удалить';
    function refresh() {
      const list = readLibrary();
      select.innerHTML = '';
      if (!list.length) {
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = 'Пока пусто — сохрани свою модель';
        select.appendChild(empty);
      } else {
        list.forEach(item => {
          const opt = document.createElement('option');
          opt.value = item.id;
          opt.textContent = item.name;
          select.appendChild(opt);
        });
      }
    }
    saveBtn.addEventListener('click', () => {
      const name = (controls.name && controls.name.value) || config.name || 'Модель';
      const item = saveLibrary(name, config);
      refresh();
      select.value = item.id;
      toast('Модель сохранена в библиотеку');
    });
    loadBtn.addEventListener('click', () => {
      const item = readLibrary().find(entry => entry.id === select.value);
      if (!item) return;
      config = normalize(Object.assign({}, item.cfg, { name: item.cfg.name || item.name }));
      syncControls();
      drawPreview(performance.now() / 1000);
      toast('Модель загружена из библиотеки');
    });
    delBtn.addEventListener('click', () => {
      if (!select.value) return;
      deleteLibrary(select.value);
      refresh();
      toast('Модель удалена из библиотеки');
    });
    refresh();
    row.append(select, saveBtn, loadBtn, delBtn);
    wrap.appendChild(row);
    wrap.refresh = refresh;
    return wrap;
  }

  function makeCodeRow() {
    const details = document.createElement('details');
    details.className = 'cb-code-details';
    const summary = document.createElement('summary');
    summary.textContent = 'Модель: экспорт и импорт';
    details.appendChild(summary);
    const area = document.createElement('textarea');
    area.className = 'cb-code-text';
    area.placeholder = 'Вставь код LMN1-… или нажми «Экспорт»';
    const row = document.createElement('div');
    row.className = 'cb-code-actions';
    const exp = document.createElement('button');
    exp.type = 'button';
    exp.className = 'cb-btn';
    exp.textContent = 'Экспорт';
    const imp = document.createElement('button');
    imp.type = 'button';
    imp.className = 'cb-btn';
    imp.textContent = 'Импорт';
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'cb-btn';
    link.textContent = 'Ссылка';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'cb-btn';
    copy.textContent = 'Копировать';
    exp.addEventListener('click', () => {
      area.value = encodeConfig(config);
      toast('Код модели готов');
    });
    imp.addEventListener('click', () => {
      const cfg = decodeConfig(area.value);
      if (!cfg) {
        toast('Не удалось прочитать код модели', 'warn');
        return;
      }
      const importedScript = !!(cfg.script && cfg.script.trim());
      cfg.name = cfg.name || (controls.name && controls.name.value) || config.name;
      cfg.scriptEnabled = false;
      config = normalize(cfg);
      syncControls();
      drawPreview(performance.now() / 1000);
      toast(importedScript
        ? 'Модель импортирована. JS-код отключён — проверьте его и включите.'
        : 'Модель импортирована');
    });
    link.addEventListener('click', () => {
      area.value = linkFor(config);
      toast('Ссылка на дизайн готова');
    });
    copy.addEventListener('click', () => {
      if (!area.value) area.value = encodeConfig(config);
      area.select();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(area.value);
        else document.execCommand('copy');
        toast('Скопировано');
      } catch (e) {
        document.execCommand('copy');
      }
    });
    row.append(exp, imp, link, copy);
    details.append(area, row);
    return details;
  }

  function updateScriptStatus() {
    const status = controls.scriptStatus;
    if (!status) return;
    const has = !!(config && String(config.script || '').trim());
    const on = !!(has && config.scriptEnabled);
    status.textContent = !has ? 'Код не добавлен' : on ? 'Код выполняется' : 'Код отключён';
    status.classList.toggle('on', on);
  }

  function loadInfinityScript() {
    if (!config) return;
    config.script = INFINITY_SCRIPT;
    config.scriptEnabled = true;
    config.name = config.name || 'Инфинити';
    config.color1 = 190;
    config.color2 = 280;
    config.size = 1.08;
    if (controls.script) controls.script.value = INFINITY_SCRIPT;
    if (controls.scriptEnabled) controls.scriptEnabled.checked = true;
    updateScriptStatus();
    syncControls();
    drawPreview(performance.now() / 1000);
    toast('Пример «Бесконечность» загружен. Нажмите «Применить».');
  }

  function makeScriptSection() {
    const wrap = document.createElement('div');
    wrap.className = 'cb-script';
    const head = document.createElement('div');
    head.className = 'cb-script-head';
    const copy = document.createElement('div');
    copy.className = 'cb-script-title';
    copy.innerHTML = '<b>Свой JS-код компаньона</b><span>Полностью своя форма, глаза и анимация</span>';
    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'cb-help-btn';
    help.textContent = '?';
    help.title = 'Открыть API и пример кода';
    help.setAttribute('aria-label', 'Открыть API и пример кода');
    help.addEventListener('click', openScriptHelp);
    head.append(copy, help);
    wrap.appendChild(head);

    const area = document.createElement('textarea');
    area.className = 'cb-code-text cb-script-code';
    area.spellcheck = false;
    area.maxLength = SCRIPT_LIMIT;
    area.placeholder = 'function draw(ctx, pet, t, r, hue, glow, api) { ... }';
    area.setAttribute('aria-label', 'Пользовательский JavaScript компаньона');
    area.addEventListener('input', () => {
      if (!config) return;
      config.script = area.value.slice(0, SCRIPT_LIMIT);
      if (!config.script.trim()) {
        config.scriptEnabled = false;
        if (controls.scriptEnabled) controls.scriptEnabled.checked = false;
      }
      updateScriptStatus();
      if (config.scriptEnabled) drawPreview(performance.now() / 1000);
    });

    const tools = document.createElement('div');
    tools.className = 'cb-code-actions';
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'cb-btn';
    check.textContent = 'Проверить';
    check.addEventListener('click', () => {
      const result = validateScript(area.value);
      toast(result.ok ? 'Код компилируется.' : 'Ошибка: ' + result.error, result.ok ? '' : 'warn');
    });
    const exampleBtn = document.createElement('button');
    exampleBtn.type = 'button';
    exampleBtn.className = 'cb-btn';
    exampleBtn.textContent = 'Пример ∞';
    exampleBtn.addEventListener('click', loadInfinityScript);
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'cb-btn';
    clearBtn.textContent = 'Очистить';
    clearBtn.addEventListener('click', () => {
      if (!config) return;
      area.value = '';
      config.script = '';
      config.scriptEnabled = false;
      if (controls.scriptEnabled) controls.scriptEnabled.checked = false;
      updateScriptStatus();
      drawPreview(performance.now() / 1000);
    });
    tools.append(check, exampleBtn, clearBtn);

    const toggle = document.createElement('label');
    toggle.className = 'cb-script-toggle';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.addEventListener('change', () => {
      if (!config) return;
      if (checkbox.checked && !area.value.trim()) {
        checkbox.checked = false;
        toast('Сначала добавьте JS-код или загрузите пример.', 'warn');
        return;
      }
      config.script = area.value.slice(0, SCRIPT_LIMIT);
      config.scriptEnabled = checkbox.checked;
      updateScriptStatus();
      drawPreview(performance.now() / 1000);
    });
    const toggleText = document.createElement('span');
    toggleText.textContent = 'Выполнять JS';
    toggle.append(checkbox, toggleText);

    const status = document.createElement('span');
    status.className = 'cb-script-status';
    const warning = document.createElement('p');
    warning.className = 'cb-script-warning';
    warning.textContent = 'Код получает canvas и выполняется в странице компаньонов. Запускайте только код, которому доверяете.';
    controls.script = area;
    controls.scriptEnabled = checkbox;
    controls.scriptStatus = status;
    wrap.append(area, tools, toggle, status, warning);
    return wrap;
  }

  let scriptHelpModal = null;

  function closeScriptHelp() {
    if (scriptHelpModal) scriptHelpModal.hidden = true;
  }

  function buildScriptHelp() {
    if (scriptHelpModal) return scriptHelpModal;
    const overlay = document.createElement('div');
    overlay.className = 'cb-overlay cb-help-overlay';
    overlay.hidden = true;
    const card = document.createElement('div');
    card.className = 'cb-card cb-help-card';
    const head = document.createElement('div');
    head.className = 'cb-head';
    const title = document.createElement('div');
    title.className = 'cb-title';
    title.innerHTML = '<b>Свой JS-код компаньона</b><small>Пример «Бесконечность» и API рисования</small>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cb-close';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Закрыть пример');
    closeBtn.addEventListener('click', closeScriptHelp);
    head.append(title, closeBtn);

    const intro = document.createElement('p');
    intro.className = 'cb-help-intro';
    intro.textContent = 'Код может полностью заменить внешний вид компаньона. Определите draw(), при желании eyes() и sound(). Код выполняется локально в странице компаньонов; импортированный из ссылки код по умолчанию отключён.';

    const api = document.createElement('div');
    api.className = 'cb-help-api';
    api.textContent = 'draw(ctx, pet, t, r, hue, glow, api)  — тело\n'
      + 'eyes(ctx, pet, r, hue, t, api)     — глаза\n'
      + 'sound(pet, kind, api)              — звуки\n'
      + 'API: api.TAU, api.hsla(), api.halo(), api.glowDot(), api.clamp(), api.lerp(), api.stageOf(), api.stageName()';

    const code = document.createElement('pre');
    code.className = 'cb-help-code';
    code.textContent = INFINITY_SCRIPT;

    const actions = document.createElement('div');
    actions.className = 'cb-actions';
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'cb-btn primary';
    use.textContent = 'Вставить пример';
    use.addEventListener('click', () => {
      closeScriptHelp();
      loadInfinityScript();
    });
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'cb-btn';
    copy.textContent = 'Скопировать код';
    copy.addEventListener('click', () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(INFINITY_SCRIPT);
        else {
          const range = document.createRange();
          range.selectNodeContents(code);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          document.execCommand('copy');
          selection.removeAllRanges();
        }
        toast('Код скопирован.');
      } catch (error) {
        toast('Не удалось скопировать код', 'warn');
      }
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'cb-btn';
    close.textContent = 'Закрыть';
    close.addEventListener('click', closeScriptHelp);

    actions.append(use, copy, close);
    card.append(head, intro, api, code, actions);
    overlay.appendChild(card);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeScriptHelp();
    });
    document.body.appendChild(overlay);
    scriptHelpModal = overlay;
    return overlay;
  }

  function openScriptHelp() {
    const overlay = buildScriptHelp();
    overlay.hidden = false;
    overlay.scrollTop = 0;
  }

  let evoBox = null;

  function buildModal() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'cb-overlay';
    modal.id = 'customBuilder';
    modal.hidden = true;
    const card = document.createElement('div');
    card.className = 'cb-card';
    const head = document.createElement('div');
    head.className = 'cb-head';
    const title = document.createElement('div');
    title.className = 'cb-title';
    title.innerHTML = '<b>Конструктор компаньона</b><small>собери свою форму, характер и свечение</small>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cb-close';
    closeBtn.setAttribute('aria-label', 'Закрыть конструктор');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', close);
    head.append(title, closeBtn);
    card.appendChild(head);

    const body = document.createElement('div');
    body.className = 'cb-body';
    const previewWrap = document.createElement('div');
    previewWrap.className = 'cb-preview-wrap';
    previewCanvas = document.createElement('canvas');
    previewCanvas.width = 360;
    previewCanvas.height = 360;
    previewCanvas.className = 'cb-preview';
    previewCtx = previewCanvas.getContext('2d');
    const hint = document.createElement('div');
    hint.className = 'cb-hint';
    hint.textContent = 'Модель можно пересобрать в любой момент. Цвет, форма и характер сохраняются.';
    previewWrap.append(previewCanvas, hint);

    const form = document.createElement('div');
    form.className = 'cb-form';

    const nameRow = document.createElement('label');
    nameRow.className = 'cb-row cb-name-row';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = 'Имя';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 16;
    nameInput.className = 'cb-name';
    nameInput.placeholder = DEFAULT_NAME;
    nameInput.addEventListener('input', () => { config.name = nameInput.value; });
    nameRow.append(nameSpan, nameInput);
    controls.name = nameInput;
    form.appendChild(nameRow);
    form.appendChild(makePresetRow());

    form.appendChild(cbSection('Форма и силуэт'));
    const grid = document.createElement('div');
    grid.className = 'cb-grid';
    grid.appendChild(makeSelect('Тело', 'body', OPTIONS.body));
    grid.appendChild(makeSelect('Глаза', 'eyes', OPTIONS.eyes));
    grid.appendChild(makeSelect('Уши / рога', 'ears', OPTIONS.ears));
    grid.appendChild(makeSelect('Крылья', 'wings', OPTIONS.wings));
    grid.appendChild(makeSelect('Хвост', 'tail', OPTIONS.tail));
    grid.appendChild(makeSelect('Аура', 'aura', OPTIONS.aura));
    grid.appendChild(makeSelect('Движение', 'motion', OPTIONS.motion));
    grid.appendChild(makeSelect('Метка', 'mark', OPTIONS.mark));
    form.appendChild(grid);

    form.appendChild(cbSection('Узоры и детали'));
    const patterns = document.createElement('div');
    patterns.className = 'cb-grid';
    patterns.appendChild(makeSelect('Основной узор', 'pattern', OPTIONS.pattern));
    patterns.appendChild(makeSelect('Второй узор', 'pattern2', OPTIONS.pattern2));
    patterns.appendChild(makeSelect('Асимметрия', 'asymmetry', OPTIONS.asymmetry));
    patterns.appendChild(makeSelect('Сторона', 'asymSide', OPTIONS.asymSide));
    form.appendChild(patterns);

    form.appendChild(cbSection('Аксессуары по слоям'));
    const accessories = document.createElement('div');
    accessories.className = 'cb-grid';
    accessories.appendChild(makeSelect('На голову', 'accessoryHead', OPTIONS.accessoryHead));
    accessories.appendChild(makeSelect('На шею', 'accessoryNeck', OPTIONS.accessoryNeck));
    accessories.appendChild(makeSelect('На спину', 'accessoryBack', OPTIONS.accessoryBack));
    form.appendChild(accessories);

    const colors = document.createElement('div');
    colors.className = 'cb-grid';
    colors.appendChild(makeRange('Основной цвет', 'color1', 0, 360, 1, v => v + '°'));
    colors.appendChild(makeRange('Акцент', 'color2', 0, 360, 1, v => v + '°'));
    colors.appendChild(makeRange('Размер', 'size', .65, 1.55, .01, v => Math.round(v * 100) + '%'));
    form.appendChild(colors);

    form.appendChild(cbSection('Анимация состояний'));
    const anim = document.createElement('div');
    anim.className = 'cb-grid';
    anim.appendChild(makeSelect('Поза сна', 'sleepStyle', OPTIONS.sleepStyle));
    anim.appendChild(makeSelect('Радость', 'joyStyle', OPTIONS.joyStyle));
    anim.appendChild(makeSelect('Страх', 'fearStyle', OPTIONS.fearStyle));
    form.appendChild(anim);

    form.appendChild(cbSection('Звук и голос'));
    const audio = document.createElement('div');
    audio.className = 'cb-grid';
    audio.appendChild(makeSelect('Тембр', 'timbre', OPTIONS.timbre));
    audio.appendChild(makeSelect('Шаги', 'stepSound', OPTIONS.stepSound));
    audio.appendChild(makeSelect('Эмоции', 'emotionSound', OPTIONS.emotionSound));
    form.appendChild(audio);

    form.appendChild(cbSection('Характер'));
    const personality = document.createElement('div');
    personality.className = 'cb-grid';
    const archetypes = global.LUMEN_ARCHETYPES || {};
    const archOptions = Object.keys(archetypes).map(key => [key, archetypes[key].label]);
    personality.appendChild(makeSelect('Характер', 'archetype', archOptions.length ? archOptions : [['heart', 'Сердце']]));
    const voices = (bot() && bot().voices) || {};
    const voiceOptions = Object.keys(voices).map(key => [key, voices[key].label + ' — ' + voices[key].description]);
    personality.appendChild(makeSelect('Стиль речи', 'voice', voiceOptions.length ? voiceOptions : [['warm', 'Тёплый']]));
    form.appendChild(personality);

    evoBox = document.createElement('div');
    evoBox.className = 'cb-evo';
    form.appendChild(evoBox);
    form.appendChild(makeLibraryRow());
    form.appendChild(makeCodeRow());
    form.appendChild(makeScriptSection());

    const actions = document.createElement('div');
    actions.className = 'cb-actions';
    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.className = 'cb-btn';
    randomBtn.textContent = 'Случайный';
    randomBtn.addEventListener('click', () => {
      const randPick = key => pick(OPTIONS[key])[0];
      config.body = randPick('body');
      config.eyes = randPick('eyes');
      config.ears = randPick('ears');
      config.wings = randPick('wings');
      config.tail = randPick('tail');
      config.pattern = randPick('pattern');
      config.pattern2 = Math.random() < .55 ? randPick('pattern2') : 'none';
      config.accessoryHead = randPick('accessoryHead');
      config.accessoryNeck = randPick('accessoryNeck');
      config.accessoryBack = randPick('accessoryBack');
      config.asymmetry = randPick('asymmetry');
      config.asymSide = Math.random() < .5 ? 'left' : 'right';
      config.mark = randPick('mark');
      config.aura = randPick('aura');
      config.motion = randPick('motion');
      config.sleepStyle = randPick('sleepStyle');
      config.joyStyle = randPick('joyStyle');
      config.fearStyle = randPick('fearStyle');
      config.timbre = randPick('timbre');
      config.stepSound = randPick('stepSound');
      config.emotionSound = randPick('emotionSound');
      config.color1 = Math.floor(rand(0, 360));
      config.color2 = (config.color1 + Math.floor(rand(70, 180))) % 360;
      config.size = rand(.8, 1.35);
      syncControls();
      drawPreview(performance.now() / 1000);
    });
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'cb-btn';
    resetBtn.textContent = 'Сбросить';
    resetBtn.addEventListener('click', () => {
      const name = config.name;
      config = defaultConfig(name);
      syncControls();
      drawPreview(performance.now() / 1000);
    });
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'cb-btn primary';
    applyBtn.textContent = 'Применить';
    applyBtn.addEventListener('click', () => {
      if (!currentPet) return;
      const cfg = normalize(Object.assign({}, config, { name: controls.name ? controls.name.value : config.name }));
      apply(currentPet, cfg);
      const chat = app() && app().CHAT;
      if (chat && chat.updateMeta) chat.updateMeta();
      if (chat && chat.updateMind) chat.updateMind();
      if (global.LUMEN_UI && global.LUMEN_UI.sync) global.LUMEN_UI.sync();
      if (app() && app().toast) app().toast('Модель применена: ' + cfg.name);
      close();
    });
    const photoBtn = document.createElement('button');
    photoBtn.type = 'button';
    photoBtn.className = 'cb-btn';
    photoBtn.textContent = 'Фото';
    photoBtn.addEventListener('click', () => {
      if (!currentPet) return;
      close();
      photo(currentPet);
    });
    actions.append(randomBtn, resetBtn, photoBtn, applyBtn);
    form.appendChild(actions);
    body.append(previewWrap, form);
    card.appendChild(body);
    modal.appendChild(card);
    modal.addEventListener('click', event => { if (event.target === modal) close(); });
    document.body.appendChild(modal);
  }

  function syncControls() {
    if (!config) return;
    Object.keys(controls).forEach(key => {
      if (key.endsWith('Out') || key.endsWith('Status')) return;
      const node = controls[key];
      if (!node) return;
      if (key === 'name') node.value = config.name || '';
      else if (key === 'script') node.value = config.script || '';
      else if (key === 'scriptEnabled') node.checked = config.scriptEnabled === true;
      else if (key === 'color1' || key === 'color2') {
        node.value = config[key];
        const out = controls[key + 'Out'];
        if (out) out.textContent = Math.round(config[key]) + '°';
      } else if (key === 'size') {
        node.value = config.size;
        const out = controls[key + 'Out'];
        if (out) out.textContent = Math.round(config.size * 100) + '%';
      } else if (node.tagName === 'SELECT') node.value = config[key];
    });
    updateScriptStatus();
  }
  function drawPreview(time) {
    if (!previewCtx || !config) return;
    const size = 360;
    previewCtx.clearRect(0, 0, size, size);
    const grad = previewCtx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * .7);
    grad.addColorStop(0, hsla(config.color1, 90, 46, .16));
    grad.addColorStop(1, 'rgba(4,8,24,0)');
    previewCtx.fillStyle = grad;
    previewCtx.fillRect(0, 0, size, size);
    previewPet = previewPet || { sp: 'custom', seed: 12, tempo: 1, hue: config.color1, rCur: 92, bob: 0, breath: 1, energy: .8, joy: .7, sleeping: false, fear: 0, blinkA: 0, sacc: { x: 0, y: 0 }, happyT: 0, custom: config };
    previewPet.custom = config;
    if (currentPet) previewPet.__previewStage = stageOf(currentPet);
    previewPet.rCur = 92 * (config.size || 1);
    previewPet.drawX = size / 2;
    previewPet.drawY = size / 2;
    previewCtx.save();
    previewCtx.translate(size / 2, size / 2);
    previewCtx.globalCompositeOperation = 'lighter';
    const A = app();
    if (A && A.DRAW && A.DRAW.custom) A.DRAW.custom(previewCtx, previewPet, time, 92 * (config.size || 1), config.color1, 1);
    previewCtx.globalCompositeOperation = 'source-over';
    if (A && A.Pet && A.Pet.prototype.drawCustomEyes) A.Pet.prototype.drawCustomEyes.call(previewPet, previewCtx, 92 * (config.size || 1), config.color1, time);
    previewCtx.restore();
  }

  function loop(now) {
    if (!active) return;
    drawPreview(now / 1000);
    rafId = requestAnimationFrame(loop);
  }

  function open(pet) {
    if (!pet) return;
    buildModal();
    currentPet = pet;
    const b = bot();
    const c = b && b.ensureCharacter ? b.ensureCharacter(pet) : null;
    const base = pet.custom ? pet.custom : defaultConfig(pet.name);
    config = normalize(Object.assign({}, base, {
      name: pet.name,
      archetype: (pet.custom && pet.custom.archetype) || (c && c.profile && c.profile.archetypeId) || 'heart',
      voice: (pet.custom && pet.custom.voice) || (c && c.voice) || 'warm'
    }));
    syncControls();
    if (evoBox) {
      const stage = stageOf(pet);
      evoBox.innerHTML = 'Эволюция: <b>' + stageName(stage) + '</b> · ' + (stage < 4 ? 'новые детали открываются со связью и опытом' : 'максимальная форма');
    }
    if (previewPet) previewPet.__previewStage = stageOf(pet);
    modal.hidden = false;
    active = true;
    drawPreview(performance.now() / 1000);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function close() {
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (modal) modal.hidden = true;
    if (location.hash.includes('lumen-model=')) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    }
  }

  /* ------------------------------------------------------------------ */
  /* установка                                                          */
  /* ------------------------------------------------------------------ */

  function sound(pet, kind) {
    if (!pet || pet.sp !== 'custom' || !pet.custom) return;
    const A = app();
    const audio = A && A.AUDIO;
    const cfg = normalize(pet && pet.custom ? pet.custom : {});
    const script = compileScript(cfg);
    if (script && script.error === '' && script.sound) {
      try {
        script.sound(pet, kind, script.api);
      } catch (error) {
        script.error = String(error && error.message || error);
        scriptFailure(pet, script.error);
      }
      return;
    }
    if (!audio || !audio.ctx || !audio.tone || !A.S || A.S.sound === false) return;
    const now = Date.now();
    pet.__snd = pet.__snd || {};
    const gap = kind === 'step' ? 900 : kind === 'emote' ? 1300 : kind === 'voice' ? 650 : kind === 'joy' ? 1400 : 600;
    if (now - (pet.__snd[kind] || 0) < gap) return;
    pet.__snd[kind] = now;
    const map = { bell: 'sine', sine: 'sine', triangle: 'triangle', square: 'square', sawtooth: 'sawtooth' };
    const base = 240 + (cfg.color1 / 360) * 180;
    const emo = { warm: 1.25, bright: 1.5, shy: 1.12, bold: 2, dreamy: 1.33 }[cfg.emotionSound] || 1.25;
    let type = map[cfg.timbre] || 'sine';
    let freq = base;
    let peak = .025;
    let dec = .22;
    let slide = 0;
    if (kind === 'step') {
      freq = base * .55;
      peak = .015;
      dec = .12;
      if (cfg.stepSound === 'chime') { freq = base * 1.4; type = 'triangle'; }
      else if (cfg.stepSound === 'tick') { freq = base * .7; type = 'square'; dec = .07; }
      else if (cfg.stepSound === 'splash') { freq = base * .8; slide = base * .55; }
      else if (cfg.stepSound === 'spark') { freq = base * 1.8; type = 'triangle'; peak = .012; }
    } else if (kind === 'emote') {
      freq = base * .95;
      peak = .018;
      dec = .16;
    } else if (kind === 'voice') {
      freq = base * 1.15;
      peak = .026;
      dec = .28;
    } else if (kind === 'action') {
      freq = base * 1.5;
      peak = .035;
      dec = .32;
    } else if (kind === 'joy') {
      freq = base * 1.35;
      peak = .03;
      dec = .28;
      slide = base * 1.8 * emo;
    } else if (kind === 'fear') {
      freq = base * .55;
      peak = .02;
      dec = .3;
      slide = base * .35;
    } else {
      freq = base * 1.05;
      peak = .024;
      dec = .22;
    }
    try {
      audio.tone(freq, type, peak, dec, slide || undefined);
      if (cfg.timbre === 'bell') audio.tone(freq * 2.01, 'sine', peak * .35, dec * .7);
      if (kind === 'joy') audio.tone(freq * emo, type, peak * .7, dec * .8);
      if (kind === 'voice' && cfg.emotionSound === 'bright') audio.tone(freq * 1.5, type, peak * .4, dec * .6);
    } catch (e) { /* ignore */ }
  }

  function install() {
    const a = app();
    if (!a || !a.SP || !a.DRAW) return false;
    a.SP.custom = {
      id: 'custom',
      name: 'Свой',
      desc: 'компаньон по твоему дизайну',
      off: 0,
      lore: 'Я — Свой: компаньон, которого собрали из формы, цвета и искры. Ты выбрал(а), каким(ой) мне быть, — и я стараюсь быть собой.',
      names: ['Свой', 'Мой', 'Искра', 'Форма', 'Свет', 'Аврора'],
      voice: [
        'Меня собрали из света — и я этим горжусь.',
        'Я такой(ая), каким(ой) ты меня придумал(а).',
        'Во мне есть часть твоего вкуса. Это приятно.'
      ],
      stories: [
        'Однажды я был(а) просто набором форм и цветов. Потом ты дал(а) мне имя — и я стал(а) кем-то.',
        'Меня можно пересобрать, но искра остаётся той же. Наверное, это и есть характер.'
      ]
    };
    a.DRAW.custom = drawCustom;
    if (a.Pet && a.Pet.prototype && !a.Pet.prototype.drawCustomEyes) a.Pet.prototype.drawCustomEyes = drawCustomEyes;
    const thoughts = global.LUMEN_THOUGHT_BANKS;
    if (thoughts) {
      thoughts.species = thoughts.species || {};
      thoughts.species.custom = [
        'интересно, что ещё можно во мне изменить',
        'я собран(а) из света и твоего вкуса',
        'мне нравится моя новая форма',
        'можно я попробую другой оттенок?',
        'во мне есть часть тебя',
        'я такой(ая), каким(ой) ты меня выбрал(а)'
      ];
    }
    return true;
  }

  install();
  restore();
  addEventListener('beforeunload', save);

  global.LUMEN_CUSTOM = {
    options: OPTIONS,
    defaults: DEFAULTS,
    presets: PRESETS,
    normalize,
    apply,
    save,
    restore,
    open,
    close,
    photo,
    closePhoto,
    sound,
    stageOf,
    stageName,
    encode: encodeConfig,
    decode: decodeConfig,
    link: linkFor,
    readLibrary,
    saveLibrary,
    deleteLibrary,
    buildProfile,
    draw: drawCustom,
    drawEyes: drawCustomEyes
  };
})(window);
