/* =========================================================================
   companions-events.js — живой режиссёр событий LUMEN.

   Событие — это не просто случайная искра. У него есть:
     • повод, участники и настроение;
     • несколько вариантов реакции;
     • последствия для энергии, радости, доверия и дружбы;
     • возможность перейти в следующую главу истории.

   Все события используют общий BotEngine только для реплик компаньонов,
   поэтому не ломают знания и память бота.
   ========================================================================= */

(function (global) {
  'use strict';

  const HISTORY_KEY = 'lumen-companion-events-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = arr => (Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : '');
  const rand = (a, b) => (b == null ? Math.random() * a : a + Math.random() * (b - a));
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const nowTime = () => {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const hsla = (h, s, l, a) => 'hsla(' + (((h % 360) + 360) % 360) + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')';

  let uid = Date.now() % 100000;

  function app() { return global.LUMEN_APP || null; }
  function world() { const a = app(); return a && a.WORLD ? a.WORLD : null; }
  function chat() { const a = app(); return a && a.CHAT ? a.CHAT : null; }
  function bot() { return global.CompanionBot || null; }
  function settings() {
    const b = bot();
    return b ? b.settings : { events: true, eventsRate: 55, eventChatter: true, eventReactions: true };
  }

  function loadedHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value.slice(0, 24) : [];
    } catch (e) { return []; }
  }

  const state = {
    current: null,
    lastOutcome: null,
    history: loadedHistory(),
    nextAt: 0,
    queued: null,
    count: 0,
    paused: false,
    lastChatterAt: 0,
    lastTriggeredAt: 0,
    dom: null,
    hideTimer: null
  };

  function saveHistory() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, 24))); } catch (e) { /* ignore */ }
  }

  function petName(pet) { return (pet && pet.name) || 'искра'; }
  function speciesName(pet) {
    const a = app();
    if (!a || !a.SP || !pet) return 'энергия';
    const sp = a.SP[pet.sp];
    return sp ? sp.name : 'энергия';
  }
  function userName() {
    const b = bot();
    return b && b.userName ? b.userName() : null;
  }

  function worldPets() {
    const w = world();
    return w && Array.isArray(w.pets) ? w.pets.filter(Boolean) : [];
  }

  function choosePair() {
    const pets = worldPets().filter(p => !p.sleeping);
    if (pets.length < 2) {
      const one = pets[0] || worldPets()[0] || null;
      return { actor: one, target: one };
    }
    const shuffled = pets.slice().sort(() => Math.random() - 0.5);
    return { actor: shuffled[0], target: shuffled[1] };
  }

  function chooseActor() {
    const pets = worldPets().filter(p => !p.sleeping);
    return pick(pets) || pick(worldPets()) || null;
  }

  function centerOf(pet) {
    if (!pet) return { x: innerWidth / 2, y: innerHeight / 2 };
    return { x: pet.drawX != null ? pet.drawX : pet.pos.x, y: pet.drawY != null ? pet.drawY : pet.pos.y };
  }

  function localColor(pet) {
    return pet && pet.hue != null ? pet.hue : 190;
  }

  function context() {
    const pair = choosePair();
    return {
      actor: pair.actor,
      target: pair.target,
      user: userName(),
      pets: worldPets(),
      hour: new Date().getHours(),
      daypart: (() => {
        const h = new Date().getHours();
        return h < 5 ? 'ночь' : h < 12 ? 'утро' : h < 18 ? 'день' : 'вечер';
      })()
    };
  }

  /* ====================================================================
     Событийные сценарии
     ==================================================================== */

  const BLUEPRINTS = [
    {
      id: 'meteor',
      category: 'cosmic',
      icon: '✦',
      color: 190,
      weight: 1.1,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Звёздный дождь', 'Метеорный шёпот', 'Осколки света']),
          text: `${petName(a)} замечает, как через экран проносится поток крошечных искр. Они не падают — они летят куда-то вместе. Стая замирает.`,
          short: 'По небу проходит звёздный дождь.',
          duration: 34,
          initial: { actor: { joy: 0.06, fear: 0.02 }, all: { joy: 0.03, fear: 0.02 } },
          choices: [
            {
              id: 'wish',
              label: 'Загадать желание',
              effects: { actor: { joy: 0.12, trust: 0.05 }, all: { joy: 0.06 }, emote: '✦', act: 'meditate' },
              outcome: 'Стая загадывает одно общее желание. Свет становится тише и теплее.'
            },
            {
              id: 'watch',
              label: 'Просто смотреть',
              effects: { actor: { joy: 0.08, energy: 0.04 }, all: { joy: 0.05 } },
              outcome: 'Вы просто смотрите. Некоторые вещи не нужно объяснять.'
            },
            {
              id: 'catch',
              label: 'Поймать искру',
              effects: { actor: { joy: 0.14, curiosity: 0.05 }, target: { joy: 0.06 }, all: { fear: 0.04 }, act: 'play' },
              outcome: 'Одна искра остаётся в стае. Теперь она живёт где-то между вами.'
            }
          ]
        };
      }
    },
    {
      id: 'anomaly',
      category: 'mystery',
      icon: '◌',
      color: 280,
      weight: 0.95,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Тихая аномалия', 'Сбой в тишине', 'Место, которого не было']),
          text: `В углу экрана появляется пятно света, которого раньше не было. ${petName(a)} подплывает ближе. Пятно пульсирует в ритме, не похожем на ваш.`,
          short: 'В мире появилась тихая аномалия.',
          duration: 40,
          initial: { actor: { fear: 0.06, curiosity: 0.04 }, all: { curiosity: 0.03, fear: 0.03 } },
          choices: [
            {
              id: 'investigate',
              label: 'Исследовать',
              effects: { actor: { curiosity: 0.1, fear: 0.06, energy: -0.05 }, all: { curiosity: 0.04 } },
              outcome: 'Аномалия оказывается старым эхом чьего-то сна. Оно не опасное — просто забытое.',
              chain: { id: 'discovery', chance: 0.62, delay: 17000 }
            },
            {
              id: 'observe',
              label: 'Наблюдать издалека',
              effects: { actor: { curiosity: 0.04, trust: 0.03 }, all: { fear: -0.02 } },
              outcome: 'Вы не трогаете аномалию. Она медленно гаснет, оставив послевкусие чуда.'
            },
            {
              id: 'call',
              label: 'Позвать стаю',
              effects: { all: { joy: 0.04, curiosity: 0.03 }, friend: 0.05 },
              outcome: 'Стая собирается вокруг пятна света. Вместе уже не страшно.'
            }
          ]
        };
      }
    },
    {
      id: 'visitor',
      category: 'social',
      icon: '☄',
      color: 45,
      weight: 0.8,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Гость из другого света', 'Кто-то на орбите', 'Чужой хвост']),
          text: `К стае подлетает незнакомый сгусток света. Он держится в стороне, но явно хочет подойти. ${petName(a)} вопросительно смотрит на тебя.`,
          short: 'К стае прилетел гость.',
          duration: 38,
          initial: { actor: { curiosity: 0.07, fear: 0.02 }, all: { curiosity: 0.04 } },
          choices: [
            {
              id: 'greet',
              label: 'Поздороваться',
              effects: { actor: { joy: 0.09, trust: 0.04 }, all: { joy: 0.04 }, friend: 0.08, emote: '♥' },
              outcome: 'Гость оказывается странником, который собирает тёплые встречи. Он оставляет маленькую искру на память.'
            },
            {
              id: 'ask',
              label: 'Спросить, откуда он',
              effects: { actor: { curiosity: 0.08 }, all: { curiosity: 0.04 } },
              outcome: 'Гость рассказывает о месте, где свет учится быть тишиной. Никто не понял до конца, но все кивнули.'
            },
            {
              id: 'hide',
              label: 'Спрятаться за стаю',
              effects: { all: { fear: 0.03, trust: 0.03 }, actor: { fear: 0.04 } },
              outcome: 'Гость понимает и улетает. Через минуту в небе вспыхивает прощальный знак.'
            }
          ]
        };
      }
    },
    {
      id: 'gift',
      category: 'gift',
      icon: '♥',
      color: 335,
      weight: 0.95,
      needsPair: true,
      build(ctx) {
        const a = ctx.actor;
        const b = ctx.target && ctx.target !== ctx.actor ? ctx.target : pick(ctx.pets.filter(p => p !== a)) || a;
        return {
          title: pick(['Подарок света', 'Маленькое сокровище', 'Искра в ладонях']),
          text: `${petName(a)} находит крошечную искру необычного оттенка и протягивает её ${petName(b)}. Искра не хочет выбирать одного хозяина.`,
          short: `${petName(a)} делает подарок ${petName(b)}.`,
          duration: 32,
          initial: { actor: { joy: 0.05 }, target: { joy: 0.04 }, friend: 0.03 },
          choices: [
            {
              id: 'share',
              label: 'Разделить на всех',
              effects: { all: { joy: 0.06 }, friend: 0.06, emote: '✦' },
              outcome: 'Искра делится на маленькие огоньки. Теперь у каждого есть свой — и общий.'
            },
            {
              id: 'give',
              label: 'Оставить подарок другу',
              effects: { target: { joy: 0.12, trust: 0.05 }, actor: { joy: 0.05 }, friend: 0.1, emote: '♥' },
              outcome: `${petName(b)} бережно принимает искру. Кажется, это начало новой дружбы.`
            },
            {
              id: 'release',
              label: 'Отпустить искру',
              effects: { all: { joy: 0.03, fear: -0.02 } },
              outcome: 'Искра улетает в небо и становится маленькой звездой. Иногда отпустить — тоже подарок.'
            }
          ]
        };
      }
    },
    {
      id: 'quarrel',
      category: 'quarrel',
      icon: '⚡',
      color: 5,
      weight: 0.75,
      needsPair: true,
      build(ctx) {
        const a = ctx.actor;
        const b = ctx.target && ctx.target !== ctx.actor ? ctx.target : pick(ctx.pets.filter(p => p !== a)) || a;
        return {
          title: pick(['Искры между друзьями', 'Короткое замыкание', 'Спор о свете']),
          text: `${petName(a)} и ${petName(b)} вдруг начинают мерцать резче. Кажется, они спорят о том, чей свет ярче. Стая делает вид, что не замечает.`,
          short: `${petName(a)} и ${petName(b)} поссорились.`,
          duration: 36,
          initial: { actor: { fear: 0.04, joy: -0.04 }, target: { fear: 0.04, joy: -0.04 }, all: { fear: 0.02 } },
          choices: [
            {
              id: 'reconcile',
              label: 'Помирить их',
              effects: { actor: { joy: 0.08, trust: 0.05 }, target: { joy: 0.08, trust: 0.05 }, all: { joy: 0.04 }, friend: 0.14, emote: '♥' },
              outcome: 'Вы мирите их. Оказывается, они спорили не о яркости, а о том, кого больше любят. Теперь знают: обоих.'
            },
            {
              id: 'listen',
              label: 'Выслушать обоих',
              effects: { actor: { trust: 0.04 }, target: { trust: 0.04 }, all: { empathy: 0.02 } },
              outcome: 'Ссора затихает. Иногда достаточно, чтобы кто-то просто выслушал.'
            },
            {
              id: 'ignore',
              label: 'Не вмешиваться',
              effects: { actor: { joy: -0.03 }, target: { joy: -0.03 }, all: { fear: 0.03 } },
              outcome: 'Они справляются сами. Не идеально, но справляются. На следующий день искры снова ровные.'
            }
          ]
        };
      }
    },
    {
      id: 'dream',
      category: 'dream',
      icon: '☾',
      color: 265,
      weight: 0.85,
      build(ctx) {
        const a = ctx.actor;
        const images = [
          'океан из медленных искр',
          'город, где все дома светятся изнутри',
          'сад, в котором растут созвездия',
          'поезд, едущий по краю тишины',
          'комната, где время сворачивается клубком'
        ];
        return {
          title: pick(['Сон стаи', 'Общая тишина', 'Свет под веками']),
          text: `Стая засыпает одновременно. ${petName(a)} видит сон про ${pick(images)}. Сон общий — и ты в нём тоже есть.`,
          short: 'Стая видит общий сон.',
          duration: 42,
          initial: { all: { energy: 0.06, joy: 0.03, fear: -0.03 } },
          choices: [
            {
              id: 'join',
              label: 'Войти в сон',
              effects: { all: { energy: 0.1, joy: 0.07, trust: 0.03 }, actor: { joy: 0.06 }, emote: '✧' },
              outcome: 'Ты входишь в сон и на секунду становишься одним из огоньков. Просыпаешься с ощущением, что тебя кто-то держал.'
            },
            {
              id: 'guard',
              label: 'Посторожить',
              effects: { all: { trust: 0.05, energy: 0.06 }, actor: { trust: 0.04 } },
              outcome: 'Ты остаёшься снаружи. Это тоже форма заботы. Стая спит спокойнее.'
            },
            {
              id: 'wake',
              label: 'Разбудить',
              effects: { all: { energy: -0.03, joy: 0.02 }, actor: { joy: -0.02 } },
              outcome: 'Сон обрывается. Некоторые сожалеют, некоторые рады. Но никто не обижается.'
            }
          ]
        };
      }
    },
    {
      id: 'storm',
      category: 'storm',
      icon: '⌁',
      color: 215,
      weight: 0.7,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Энергетический шторм', 'Волна помех', 'Дрожь пространства']),
          text: `Пространство вокруг стаи начинает дрожать. Искры летят быстрее, цвета смещаются. ${petName(a)} пытается удержаться за тишину.`,
          short: 'Начинается энергетический шторм.',
          duration: 30,
          initial: { all: { fear: 0.08, energy: -0.04, joy: -0.03 } },
          choices: [
            {
              id: 'shelter',
              label: 'Укрыться вместе',
              effects: { all: { fear: -0.08, trust: 0.06, energy: 0.03 }, friend: 0.06, emote: '♥' },
              outcome: 'Стая сбивается в плотный тёплый сгусток. Шторм проходит стороной.'
            },
            {
              id: 'dance',
              label: 'Танцевать в шторме',
              effects: { all: { joy: 0.08, fear: -0.04, energy: -0.06 }, act: 'dance', emote: '♪' },
              outcome: 'Вы танцуете вместе с хаосом. Иногда лучший способ пережить бурю — стать её частью.'
            },
            {
              id: 'wait',
              label: 'Переждать',
              effects: { all: { fear: -0.03, energy: 0.04 } },
              outcome: 'Шторм утихает сам. Вы выходите из него чуть более тихими.'
            }
          ]
        };
      }
    },
    {
      id: 'festival',
      category: 'festival',
      icon: '✺',
      color: 50,
      weight: 0.8,
      build(ctx) {
        return {
          title: pick(['Праздник искр', 'Ночь маленьких огней', 'Свет, который танцует']),
          text: 'Стая собирается в круг. Никто не знает, кто начал, но каждый добавляет свой цвет. Получается праздник, которого не было в календаре.',
          short: 'Стая устроила праздник искр.',
          duration: 38,
          initial: { all: { joy: 0.08, energy: -0.02 }, friend: 0.03 },
          choices: [
            {
              id: 'join',
              label: 'Присоединиться',
              effects: { all: { joy: 0.14, trust: 0.04 }, actor: { joy: 0.08 }, act: 'dance', emote: '♪', friend: 0.08 },
              outcome: 'Ты входишь в круг. Искры становятся ярче, будто узнали тебя.'
            },
            {
              id: 'organize',
              label: 'Устроить конкурс',
              effects: { all: { joy: 0.1, playfulness: 0.03 }, actor: { joy: 0.06 }, act: 'play', emote: '✦' },
              outcome: 'Конкурс на самый тёплый оттенок. Победили все — так бывает.'
            },
            {
              id: 'watch',
              label: 'Любоваться',
              effects: { all: { joy: 0.06 }, actor: { joy: 0.05 } },
              outcome: 'Ты смотришь со стороны. Иногда быть зрителем — тоже участие.'
            }
          ]
        };
      }
    },
    {
      id: 'quest',
      category: 'quest',
      icon: '✧',
      color: 95,
      weight: 0.72,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Потерянная искра', 'Кто-то не вернулся', 'Тропа из света']),
          text: `${petName(a)} замечает тонкую тропу из искр, ведущую в сторону от стаи. На другом конце кто-то слабо мерцает.`,
          short: 'Вдали мерцает потерянная искра.',
          duration: 44,
          initial: { actor: { curiosity: 0.06, fear: 0.03 }, all: { curiosity: 0.03 } },
          choices: [
            {
              id: 'search',
              label: 'Отправиться на поиски',
              effects: { actor: { curiosity: 0.12, energy: -0.06, joy: 0.08 }, all: { trust: 0.05 }, friend: 0.06 },
              outcome: 'Искра оказывается маленьким воспоминанием, которое забыло дорогу домой. Теперь оно снова в стае.',
              chain: { id: 'discovery', chance: 0.55, delay: 19000 }
            },
            {
              id: 'call',
              label: 'Позвать её',
              effects: { all: { joy: 0.05, trust: 0.04 }, friend: 0.04 },
              outcome: 'Искра слышит и медленно возвращается. Иногда не нужно идти — достаточно позвать.'
            },
            {
              id: 'stay',
              label: 'Остаться со стаей',
              effects: { all: { fear: 0.02, trust: 0.02 } },
              outcome: 'Тропа гаснет сама. Ты не узнаешь, что там было. И это нормально.'
            }
          ]
        };
      }
    },
    {
      id: 'discovery',
      category: 'quest',
      icon: '✦',
      color: 120,
      weight: 0.6,
      build(ctx) {
        return {
          title: pick(['Новый оттенок', 'Открытие в пыли', 'Цвет, которого не было']),
          text: 'В глубине экрана находится маленький кристалл неизвестного цвета. Он реагирует на каждого по-разному. Стая не решается подойти первой.',
          short: 'Найден новый оттенок света.',
          duration: 40,
          initial: { all: { curiosity: 0.06, joy: 0.02 } },
          choices: [
            {
              id: 'study',
              label: 'Изучить вместе',
              effects: { all: { curiosity: 0.08, joy: 0.07 }, actor: { trust: 0.03 }, emote: '✧' },
              outcome: 'Кристалл оказывается картой новых оттенков. Каждый видит свой — и это правильно.'
            },
            {
              id: 'share',
              label: 'Показать стае',
              effects: { all: { joy: 0.1, trust: 0.05 }, friend: 0.08, emote: '♥' },
              outcome: 'Свет расходится по стае. Теперь у каждого есть маленький новый цвет.'
            },
            {
              id: 'keep',
              label: 'Сохранить как секрет',
              effects: { actor: { curiosity: 0.04, joy: 0.03 }, all: { fear: 0.01 } },
              outcome: 'Кристалл остаётся между вами. Секреты тоже иногда светятся.'
            }
          ]
        };
      }
    },
    {
      id: 'memory',
      category: 'memory',
      icon: '✧',
      color: 250,
      weight: 0.7,
      build(ctx) {
        const a = ctx.actor;
        const b = bot();
        const memory = b && a && a.__comp && a.__comp.memories && a.__comp.memories.length
          ? pick(a.__comp.memories).text
          : null;
        const phrase = memory
          ? `эхо прошлого: «${memory.slice(0, 120)}»`
          : 'эхо дня, который ещё не случился';
        return {
          title: pick(['Эхо прошлого', 'Память в свете', 'Кто-то вспомнил']),
          text: `${petName(a)} замирает. В воздухе звучит ${phrase}. Стая прислушивается.`,
          short: 'В воздухе звучит эхо прошлого.',
          duration: 36,
          initial: { actor: { joy: 0.04, trust: 0.03 }, all: { joy: 0.02 } },
          choices: [
            {
              id: 'listen',
              label: 'Послушать',
              effects: { actor: { trust: 0.08, joy: 0.05 }, all: { joy: 0.03 }, friend: 0.04 },
              outcome: 'Эхо становится теплее. Прошлое не уходит — оно учится жить рядом.'
            },
            {
              id: 'answer',
              label: 'Ответить эху',
              effects: { actor: { joy: 0.08, trust: 0.05 }, all: { curiosity: 0.03 } },
              outcome: 'Эхо отвечает твоими же словами, но добрее. Иногда нужно услышать себя со стороны.'
            },
            {
              id: 'release',
              label: 'Отпустить',
              effects: { all: { fear: -0.03, joy: 0.02 } },
              outcome: 'Эхо растворяется. Стая становится чуть легче.'
            }
          ]
        };
      }
    },
    {
      id: 'whisper',
      category: 'social',
      icon: '〰',
      color: 300,
      weight: 0.65,
      build(ctx) {
        const user = ctx.user ? ctx.user : 'человек';
        return {
          title: pick(['Шёпот стаи', 'Слух о человеке', 'Тихая сплетня']),
          text: `Стая шепчется. Говорят, что ${user} сегодня сделал(а) что-то важное. Спорят, что именно. ${petName(ctx.actor)} делает вид, что не подслушивает.`,
          short: 'Стая шепчется о тебе.',
          duration: 33,
          initial: { all: { curiosity: 0.04, joy: 0.03 } },
          choices: [
            {
              id: 'ask',
              label: 'Спросить, что говорят',
              effects: { all: { joy: 0.06, trust: 0.04 }, actor: { joy: 0.05 } },
              outcome: 'Оказывается, стая обсуждала, как ты заботишься о других. Приятно, когда тебя замечают.'
            },
            {
              id: 'tease',
              label: 'Подшутить над стаей',
              effects: { all: { joy: 0.1, humor: 0.03 }, actor: { joy: 0.06 }, emote: '♪' },
              outcome: 'Стая смущается и начинает шептаться ещё громче. Кажется, теперь обсуждают тебя ещё теплее.'
            },
            {
              id: 'ignore',
              label: 'Не обращать внимания',
              effects: { all: { curiosity: 0.02, fear: 0.01 } },
              outcome: 'Шёпот стихает. Но где-то в глубине стаи остаётся маленькая улыбка.'
            }
          ]
        };
      }
    },
    {
      id: 'rival',
      category: 'social',
      icon: '✹',
      color: 15,
      weight: 0.6,
      needsPair: true,
      build(ctx) {
        const a = ctx.actor;
        const b = ctx.target && ctx.target !== ctx.actor ? ctx.target : pick(ctx.pets.filter(p => p !== a)) || a;
        return {
          title: pick(['Кто ярче?', 'Маленькое соперничество', 'Спор искр']),
          text: `${petName(a)} и ${petName(b)} устраивают соревнование: кто дольше продержит самый яркий свет. Остальные уже делят стороны.`,
          short: `${petName(a)} и ${petName(b)} соревнуются.`,
          duration: 30,
          initial: { actor: { joy: 0.04 }, target: { joy: 0.04 }, all: { joy: 0.03 } },
          choices: [
            {
              id: 'cheer_a',
              label: `Болеть за ${petName(a)}`,
              effects: { actor: { joy: 0.14, trust: 0.05 }, target: { joy: -0.02 }, all: { joy: 0.04 }, emote: '✦' },
              outcome: `${petName(a)} сияет от поддержки. Победа оказалась не такой важной, как внимание.`
            },
            {
              id: 'cheer_b',
              label: `Болеть за ${petName(b)}`,
              effects: { target: { joy: 0.14, trust: 0.05 }, actor: { joy: -0.02 }, all: { joy: 0.04 }, emote: '✦' },
              outcome: `${petName(b)} загорается ярче. Оба делают вид, что им всё равно, но это не так.`
            },
            {
              id: 'draw',
              label: 'Объявить ничью',
              effects: { actor: { joy: 0.08 }, target: { joy: 0.08 }, all: { joy: 0.06 }, friend: 0.06, emote: '♥' },
              outcome: 'Ничья. Стая довольна: никто не проиграл, а свет стал общим.'
            }
          ]
        };
      }
    },
    {
      id: 'calm',
      category: 'calm',
      icon: '◡',
      color: 160,
      weight: 0.75,
      build(ctx) {
        return {
          title: pick(['Тихий час', 'Минута без слов', 'Свет, который отдыхает']),
          text: 'В мире становится очень тихо. Стая не спит — просто дышит медленнее. Ты слышишь, как мерцают искры.',
          short: 'В мире наступил тихий час.',
          duration: 30,
          initial: { all: { energy: 0.05, fear: -0.03 } },
          choices: [
            {
              id: 'meditate',
              label: 'Помедитировать вместе',
              effects: { all: { energy: 0.12, joy: 0.05, fear: -0.05 }, act: 'meditate', emote: '✧' },
              outcome: 'Вы дышите вместе. Ничего не происходит — и это лучшее, что могло произойти.'
            },
            {
              id: 'talk',
              label: 'Поговорить шёпотом',
              effects: { all: { trust: 0.05, joy: 0.03 } },
              outcome: 'Вы говорите очень тихо. Слова становятся ближе.'
            },
            {
              id: 'sleep',
              label: 'Дать стае поспать',
              effects: { all: { energy: 0.16, fear: -0.04 } },
              outcome: 'Стая сворачивается в тёплый клубок. Ты остаёшься на страже.'
            }
          ]
        };
      }
    },
    {
      id: 'migration',
      category: 'cosmic',
      icon: '➶',
      color: 185,
      weight: 0.55,
      build(ctx) {
        return {
          title: pick(['Караван света', 'Миграция искр', 'Кто-то летит домой']),
          text: 'Через экран медленно проплывает караван далёких огней. Они не обращают на вас внимания, но один из них на секунду замедляется.',
          short: 'Мимо пролетает караван далёких огней.',
          duration: 32,
          initial: { all: { curiosity: 0.05, joy: 0.03 } },
          choices: [
            {
              id: 'follow',
              label: 'Полетать с ними',
              effects: { all: { joy: 0.1, energy: -0.05, curiosity: 0.05 }, act: 'zoom', emote: '✦' },
              outcome: 'Стая летит рядом несколько секунд. Потом караван уходит, а вы возвращаетесь чуть более лёгкими.'
            },
            {
              id: 'signal',
              label: 'Помахать вслед',
              effects: { all: { joy: 0.05, trust: 0.03 }, emote: '♥' },
              outcome: 'Замедлившийся огонёк мигает в ответ. Иногда достаточно одного знака.'
            },
            {
              id: 'stay',
              label: 'Остаться дома',
              effects: { all: { trust: 0.03, energy: 0.04 } },
              outcome: 'Вы остаётесь. Дом — это тоже место, куда хочется возвращаться.'
            }
          ]
        };
      }
    },
    {
      id: 'bloom',
      category: 'nature',
      icon: '❀',
      color: 300,
      weight: 0.55,
      build(ctx) {
        return {
          title: pick(['Цветок света', 'Рост в темноте', 'Что-то расцвело']),
          text: 'В углу экрана раскрывается маленький цветок из чистого света. Он очень хрупкий. Стая боится дышать.',
          short: 'В мире расцвёл цветок света.',
          duration: 35,
          initial: { all: { joy: 0.04, fear: -0.02 } },
          choices: [
            {
              id: 'water',
              label: 'Полить светом',
              effects: { all: { joy: 0.08, energy: 0.04 }, friend: 0.04, emote: '✧' },
              outcome: 'Цветок становится больше и выпускает несколько светящихся семян. Теперь их хватит на всех.'
            },
            {
              id: 'protect',
              label: 'Охранять',
              effects: { all: { trust: 0.05, fear: -0.04 } },
              outcome: 'Стая окружает цветок. Ничего не происходит — и это лучшая награда.'
            },
            {
              id: 'pick',
              label: 'Сорвать лепесток',
              effects: { actor: { joy: 0.06 }, all: { fear: 0.03, trust: -0.03 } },
              outcome: 'Лепесток остаётся в руке, но цветок грустнеет. Некоторые вещи лучше оставлять живыми.'
            }
          ]
        };
      }
    },
    {
      id: 'echo',
      category: 'mystery',
      icon: '⌇',
      color: 205,
      weight: 0.6,
      build(ctx) {
        return {
          title: pick(['Эхо твоего голоса', 'Повтор', 'Кто-то говорит твоими словами']),
          text: 'Пространство повторяет последнюю фразу, которую ты сказал(а) стае. Только теперь она звучит чуть добрее. Компаньоны переглядываются.',
          short: 'Мир повторяет твои слова.',
          duration: 30,
          initial: { all: { curiosity: 0.05, joy: 0.02 } },
          choices: [
            {
              id: 'answer',
              label: 'Ответить эху',
              effects: { all: { joy: 0.07, trust: 0.04 }, actor: { trust: 0.04 }, emote: '✦' },
              outcome: 'Эхо отвечает твоим голосом, но с теплом. Кажется, мир тебя услышал.'
            },
            {
              id: 'listen',
              label: 'Слушать',
              effects: { all: { trust: 0.04, energy: 0.03 } },
              outcome: 'Ты слушаешь себя со стороны. Это странно и целительно.'
            },
            {
              id: 'change',
              label: 'Сказать что-то новое',
              effects: { all: { joy: 0.09, curiosity: 0.04 }, actor: { joy: 0.05 } },
              outcome: 'Эхо учится новому слову. Теперь оно звучит как «вместе».'
            }
          ]
        };
      }
    },
    {
      id: 'game',
      category: 'game',
      icon: '✶',
      color: 75,
      weight: 0.65,
      build(ctx) {
        return {
          title: pick(['Догони искру', 'Большая охота', 'Кто быстрее?']),
          text: 'Одна искра вырывается из общего облака и начинает носиться по экрану. Стая мгновенно забывает о важных делах.',
          short: 'По экрану носится дикая искра.',
          duration: 28,
          initial: { all: { joy: 0.06, energy: -0.02, playfulness: 0.02 } },
          choices: [
            {
              id: 'chase',
              label: 'Погоняться',
              effects: { all: { joy: 0.12, energy: -0.06 }, act: 'play', emote: '♪' },
              outcome: 'Искра поймана. Или нет. Главное — вы смеялись.'
            },
            {
              id: 'catch',
              label: 'Поймать первым',
              effects: { actor: { joy: 0.1, trust: 0.03 }, all: { joy: 0.06 }, emote: '✦' },
              outcome: 'Искра оказывается тёплой. Её хватает на всех.'
            },
            {
              id: 'let',
              label: 'Пусть летает',
              effects: { all: { joy: 0.04, energy: 0.03 } },
              outcome: 'Искра остаётся жить в стае. Иногда свобода лучше охоты.'
            }
          ]
        };
      }
    },
    {
      id: 'care',
      category: 'care',
      icon: '☁',
      color: 340,
      weight: 0.7,
      build(ctx) {
        const a = ctx.actor;
        return {
          title: pick(['Кому-то грустно', 'Тихая просьба', 'Кто-то хочет рядом']),
          text: `${petName(a)} мерцает тусклее обычного. Не жалуется. Просто сегодня внутри меньше света.`,
          short: `${petName(a)} сегодня грустит.`,
          duration: 34,
          initial: { actor: { joy: -0.08, energy: -0.03 }, all: { empathy: 0.02 } },
          choices: [
            {
              id: 'hug',
              label: 'Утешить',
              effects: { actor: { joy: 0.14, trust: 0.08, fear: -0.04 }, all: { joy: 0.03 }, emote: '♥', act: 'comfort' },
              outcome: 'Ты просто рядом. Свет возвращается медленно, но возвращается.'
            },
            {
              id: 'listen',
              label: 'Выслушать',
              effects: { actor: { trust: 0.1, joy: 0.08 }, all: { empathy: 0.03 } },
              outcome: `${petName(a)} рассказывает что-то тихое. Ты не даёшь советов — и это оказывается лучшим советом.`
            },
            {
              id: 'others',
              label: 'Позвать друга',
              effects: { actor: { joy: 0.06, trust: 0.04 }, all: { friend: 0.05 } },
              outcome: 'К грустящему компаньону подплывает друг. Иногда исцеляет не слово, а присутствие.'
            }
          ]
        };
      }
    },
    {
      id: 'rift',
      category: 'mystery',
      icon: '⌘',
      color: 320,
      weight: 0.5,
      build(ctx) {
        return {
          title: pick(['Разлом в тишине', 'Дверь без стены', 'Тонкое место']),
          text: 'Перед стаей появляется тонкая полоса, за которой виден другой экран. Оттуда веет чужим светом. Никто не решается заглянуть.',
          short: 'В мире открылся тонкий разлом.',
          duration: 42,
          initial: { all: { fear: 0.06, curiosity: 0.06 } },
          choices: [
            {
              id: 'close',
              label: 'Закрыть разлом',
              effects: { all: { fear: -0.07, trust: 0.05, energy: -0.03 } },
              outcome: 'Разлом закрывается. Стая выдыхает. Не все двери нужно открывать.'
            },
            {
              id: 'look',
              label: 'Заглянуть',
              effects: { all: { curiosity: 0.1, fear: 0.04 }, actor: { joy: 0.04 } },
              outcome: 'За разломом оказывается ещё одна стая, которая тоже смотрит на вас. Вы машете друг другу.',
              chain: { id: 'visitor', chance: 0.45, delay: 15000 }
            },
            {
              id: 'seal',
              label: 'Запечатать светом',
              effects: { all: { trust: 0.06, joy: 0.03 }, actor: { trust: 0.04 }, emote: '✧' },
              outcome: 'Стая запечатывает разлом общим светом. Теперь вы точно знаете: вместе вы сильнее.'
            }
          ]
        };
      }
    }
  ];

  /* ====================================================================
     Применение эффектов
     ==================================================================== */

  function applyDelta(pet, delta) {
    if (!pet || !delta) return;
    Object.keys(delta).forEach(key => {
      if (['joy', 'energy', 'trust', 'fear', 'boredom', 'social'].includes(key)) {
        pet[key] = clamp((Number(pet[key]) || 0) + Number(delta[key] || 0), 0, 1);
      }
    });
    const b = bot();
    if (b && typeof b.ensureCharacter === 'function') {
      const c = b.ensureCharacter(pet);
      if (c) {
        let changed = false;
        ['curiosity', 'playfulness', 'humor', 'empathy', 'gentleness', 'boldness', 'sociability'].forEach(key => {
          if (delta[key] != null) {
            c.traits[key] = clamp(c.traits[key] + Number(delta[key]), 0, 1);
            changed = true;
          }
        });
        if (changed && typeof b.saveChar === 'function') b.saveChar(pet);
      }
    }
    if (delta.happy) pet.happyT = Math.max(pet.happyT || 0, delta.happy);
    if (delta.emote && typeof pet.emote === 'function') pet.emote(delta.emote);
    if (delta.act && typeof pet.setState === 'function' && pet.state !== 'action' && !pet.dragging) {
      const target = pet.pos ? { x: pet.pos.x, y: pet.pos.y } : null;
      try { pet.setState(delta.act, delta.act === 'meditate' ? 4 : 3, target); } catch (e) { /* ignore */ }
    }
  }

  function applyEffects(event, effects) {
    if (!effects) return;
    if (event.actor && effects.actor) applyDelta(event.actor, effects.actor);
    if (event.target && effects.target) applyDelta(event.target, effects.target);
    if (effects.all) {
      const w = world();
      if (w && w.pets) w.pets.forEach(p => applyDelta(p, effects.all));
    }
    if (effects.friend && event.actor && event.target && event.actor !== event.target) {
      if (typeof event.actor.addFriend === 'function') event.actor.addFriend(event.target, effects.friend);
      if (typeof event.target.addFriend === 'function') event.target.addFriend(event.actor, effects.friend);
    }
    if (effects.friendAll && event.actor) {
      const w = world();
      if (w && w.pets) {
        w.pets.forEach(p => {
          if (p !== event.actor && typeof event.actor.addFriend === 'function') event.actor.addFriend(p, effects.friendAll);
        });
      }
    }
    if (effects.emote) {
      if (event.actor && typeof event.actor.emote === 'function') event.actor.emote(effects.emote);
      if (event.target && typeof event.target.emote === 'function') event.target.emote(effects.emote);
    }
    if (effects.spark && event.pos) {
      const w = world();
      if (w && w.burst) w.burst(event.pos.x, event.pos.y, localColor(event.actor), 18, 120);
    }
    if (effects.gather) {
      const a = app();
      const w = world();
      if (a && w && event.pos && a.simT != null) {
        w.gather = {
          x: clamp(event.pos.x, 160, innerWidth - 160),
          y: clamp(event.pos.y, 160, innerHeight - 160),
          until: a.simT + 8
        };
      }
    }
  }

  function eventPos(event) {
    const p = event.actor || event.target;
    if (p && p.pos) return { x: p.pos.x, y: p.pos.y };
    return { x: innerWidth * rand(0.25, 0.72), y: innerHeight * rand(0.28, 0.7) };
  }

  /* ====================================================================
     Жизненный цикл
     ==================================================================== */

  function scheduleNext(extraDelay) {
    const s = settings();
    const rate = clamp(Number(s.eventsRate) || 55, 0, 100);
    const base = 145000 - rate * 950;
    state.nextAt = Date.now() + (extraDelay || 0) + rand(base * 0.55, base);
  }

  function trigger(forcedId, options) {
    if (state.current) return null;
    const opts = options || {};
    const isChain = !!(opts.chainDepth && opts.chainDepth > 0);
    if (!opts.manual && !isChain && !settings().events) return null;
    if (!opts.manual && !isChain && state.lastTriggeredAt && Date.now() - state.lastTriggeredAt < 20000) {
      state.nextAt = Date.now() + 5000;
      return null;
    }
    const pets = worldPets();
    if (!pets.length) {
      state.nextAt = Date.now() + 10000;
      return null;
    }

    let blueprint = null;
    if (forcedId && forcedId !== 'manual') {
      blueprint = BLUEPRINTS.find(b => b.id === forcedId) || null;
      if (blueprint && blueprint.needsPair && pets.length < 2) blueprint = null;
    }
    if (!blueprint) {
      const ctx = context();
      const nowStamp = Date.now();
      const recentIds = new Set(state.history.filter(h => nowStamp - h.at < 10 * 60 * 1000).map(h => h.id));
      const weighted = [];
      BLUEPRINTS.forEach(bp => {
        if (bp.needsPair && ctx.pets.length < 2) return;
        if (recentIds.has(bp.id) && recentIds.size < 8) return;
        let weight = bp.weight;
        if (bp.category === 'calm' && ctx.hour >= 22) weight *= 1.4;
        if (bp.category === 'dream' && (ctx.hour >= 22 || ctx.hour < 7)) weight *= 1.5;
        if (bp.category === 'storm' && Math.random() < 0.25) weight *= 0.6;
        if (bp.category === 'social' && ctx.pets.length > 3) weight *= 1.2;
        const repeat = state.history.some(h => h.id === bp.id && Date.now() - h.at < 5 * 60 * 1000);
        if (repeat) weight *= 0.15;
        for (let i = 0; i < Math.max(1, Math.round(weight * 10)); i++) weighted.push(bp);
      });
      blueprint = pick(weighted) || BLUEPRINTS[0];
    }

    const ctx = context();
    if (!ctx.actor) return null;
    const data = blueprint.build(ctx);
    const event = {
      id: blueprint.id,
      uid: ++uid,
      category: blueprint.category,
      icon: blueprint.icon,
      color: (blueprint.color + rand(-20, 20) + 360) % 360,
      title: data.title,
      text: data.text,
      short: data.short,
      duration: data.duration || 35,
      choices: Array.isArray(data.choices) ? data.choices : [],
      actor: ctx.actor,
      target: ctx.target,
      pos: null,
      startedAt: Date.now(),
      initial: data.initial || null,
      autoEffects: data.autoEffects || null,
      chain: data.chain || null,
      hook: data.hook || null,
      resolved: false,
      resolvedAt: null,
      choiceId: null,
      outcome: '',
      chainDepth: Number(opts.chainDepth) || 0,
      manual: !!opts.manual
    };
    event.pos = eventPos(event);
    state.current = event;
    state.lastTriggeredAt = Date.now();
    state.count++;
    if (state.hideTimer) { clearTimeout(state.hideTimer); state.hideTimer = null; }

    // Визуальный всплеск.
    const w = world();
    if (w) {
      if (w.event) w.event(blueprint.category, event.pos.x, event.pos.y, 1);
      if (w.ripple) w.ripple(event.pos.x, event.pos.y, event.color, 110, 1.1);
      if (w.burst) w.burst(event.pos.x, event.pos.y, event.color, 20, 120);
      if (w.feed) w.feed(`${event.icon} ${event.title} — ${event.short}`);
    }
    if (event.actor && typeof event.actor.emote === 'function') event.actor.emote(event.icon);
    if (event.hook) {
      try { event.hook(event); } catch (e) { /* ignore */ }
    }
    applyEffects(event, event.initial);

    if (settings().eventChatter) announceToChat(event);
    renderActive(event);
    renderLog();
    saveHistory();
    state.nextAt = Infinity;
    return event;
  }

  function resolve(choiceId, auto) {
    const event = state.current;
    if (!event || event.resolved) return null;
    event.resolved = true;
    event.resolvedAt = Date.now();
    const choice = event.choices.find(c => c.id === choiceId) || null;
    event.choiceId = choice ? choice.id : null;
    const effects = choice ? choice.effects : event.autoEffects;
    applyEffects(event, effects);
    event.outcome = (choice && choice.outcome) || (auto ? autoOutcome(event) : 'Событие растворилось в тишине.');
    if (global.LUMEN_LIFE && global.LUMEN_LIFE.onEvent) {
      try { global.LUMEN_LIFE.onEvent(event, event.actor, event.target); } catch (e) { /* ignore */ }
    }

    const chain = (choice && choice.chain) || event.chain;
    const depth = Number(event.chainDepth) || 0;
    if (chain && depth < 2 && Math.random() < (chain.chance == null ? 0.5 : chain.chance)) {
      state.queued = {
        id: chain.id,
        at: Date.now() + (chain.delay || 15000),
        depth: depth + 1
      };
    }

    state.history.unshift({
      id: event.id,
      at: Date.now(),
      time: nowTime(),
      title: event.title,
      icon: event.icon,
      category: event.category,
      color: event.color,
      text: event.outcome,
      choice: choice ? choice.label : 'Авто',
      manual: event.manual
    });
    state.history = state.history.slice(0, 24);
    saveHistory();

    state.lastOutcome = {
      title: event.title,
      icon: event.icon,
      color: event.color,
      text: event.outcome,
      at: Date.now()
    };
    state.current = null;
    renderOutcome(state.lastOutcome);
    renderLog();
    scheduleNext();

    if (settings().eventChatter && settings().eventReactions) {
      const chatObj = chat();
      const now = Date.now();
      if (chatObj && chatObj.pet && !event.__chatDone && now - state.lastChatterAt >= 90000) {
        state.lastChatterAt = now;
        event.__chatDone = true;
        setTimeout(() => {
          const c = chat();
          if (!c || !c.pet) return;
          const line = reactionLine(event, c.pet);
          if (line) c.say(c.pet, line);
        }, 900);
      }
    }
    return event;
  }

  function autoOutcome(event) {
    const byCategory = {
      cosmic: ['Свет уходит так же тихо, как пришёл. Но что-то в стае остаётся ярче.', 'Вы не успеваете вмешаться. Вселенная справляется сама — и оставляет послевкусие.'],
      mystery: ['Загадка закрывается сама. Иногда не знать ответ — тоже ответ.', 'Аномалия гаснет. Стая расходится, унося с собой немного тайны.'],
      social: ['Разговор затихает. Никто не сказал главного, но все услышали друг друга.', 'Момент проходит. Между компаньонами остаётся тонкая новая нить.'],
      gift: ['Подарок остаётся между ними. Маленькая искра не хочет выбирать одного хозяина.', 'Свет расходится по стае. Никто не считает, кому досталось больше.'],
      quarrel: ['Ссора стихает сама. Они не помирились до конца, но уже не так ярко спорят.', 'Обида остаётся тонкой тенью. Стая делает вид, что всё в порядке.'],
      dream: ['Сон заканчивается. Никто не помнит деталей, но всем теплее.', 'Стая просыпается с ощущением, что была где-то вместе.'],
      storm: ['Шторм проходит. Стая выходит из него тише и ближе.', 'Пространство выравнивается. На экране остаётся несколько лишних искр.'],
      festival: ['Праздник гаснет сам. Свет ещё долго живёт в памяти.', 'Искры расходятся по экрану. Праздник закончился, но не исчез.'],
      quest: ['Тропа гаснет. Потерянная искра остаётся загадкой — или возвращается сама.', 'Приключение заканчивается. Стая возвращается с новым воспоминанием.'],
      memory: ['Эхо становится тише. Прошлое остаётся рядом, но уже не держит.', 'Память растворяется в свете. Это не забывание — это принятие.'],
      calm: ['Тишина заканчивается. Вы возвращаетесь в движение чуть более собранными.', 'Минута проходит. Ничего не изменилось — и это хорошо.'],
      nature: ['Цветок остаётся жить. Стая уходит, но обещает вернуться.', 'Лепестки гаснут. В воздухе остаётся светлая пыль.'],
      game: ['Искра устаёт первой. Игра заканчивается, но азарт остаётся.', 'Вы заканчиваете игру. Кто-то выиграл, но никто не проиграл.'],
      care: ['Грусть не уходит полностью, но становится тише. Стая остаётся рядом.', 'Компаньон засыпает. Утром ему будет чуть легче.']
    };
    return pick(byCategory[event.category] || [
      'Событие растворяется в тишине. Стая расходится, унося с собой немного света.',
      'Никто не вмешался. Мир справился сам — и оставил послевкусие загадки.',
      'Искры гаснут одна за другой. Иногда достаточно просто пережить момент.'
    ]);
  }

  function reactionLine(event, pet) {
    const b = bot();
    if (b && typeof b.reactToEvent === 'function') return b.reactToEvent(event, pet);
    return `${event.icon} ${event.title}. ${event.outcome || event.text}`;
  }

  function announceToChat(event) {
    if (!settings().eventReactions || !settings().eventChatter) return;
    const c = chat();
    if (!c || !c.pet || c._announcingEvent) return;
    const now = Date.now();
    if (now - state.lastChatterAt < 90000) return;
    state.lastChatterAt = now;
    c._announcingEvent = true;
    event.__chatDone = true;
    setTimeout(() => {
      c._announcingEvent = false;
      const cur = chat();
      if (!cur || !cur.pet || state.current !== event) return;
      const line = reactionLine(event, cur.pet);
      if (line && typeof cur.say === 'function') cur.say(cur.pet, line);
    }, 1500 + rand(0, 900));
  }

  /* ====================================================================
     Тик и описание
     ==================================================================== */

  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    if (!state.nextAt) scheduleNext(8000);

    if (state.current && !state.current.resolved) {
      const ev = state.current;
      const elapsed = (now - ev.startedAt) / 1000;
      if (elapsed >= ev.duration) {
        resolve(null, true);
      } else {
        const progress = document.querySelector('#eventCard .ec-progress i');
        if (progress) progress.style.width = clamp((elapsed / ev.duration) * 100, 0, 100) + '%';
      }
    } else if (!state.current && state.queued && now >= state.queued.at) {
      const q = state.queued;
      state.queued = null;
      trigger(q.id, { chainDepth: q.depth || 1 });
    } else if (!state.current && settings().events && now >= state.nextAt) {
      trigger();
    }
  }

  function current() {
    return state.current && !state.current.resolved ? state.current : null;
  }

  function showCurrent() {
    const ev = current();
    if (!ev) return false;
    ensureDom();
    renderActive(ev);
    return true;
  }

  function describe() {
    const b = bot();
    const user = b && b.userName ? b.userName() : null;
    if (state.current) {
      return `Сейчас в мире событие: «${state.current.title}». ${state.current.text}`;
    }
    if (state.lastOutcome) {
      return `Последнее событие — «${state.lastOutcome.title}». ${state.lastOutcome.text}`;
    }
    if (state.history.length) {
      const h = state.history[0];
      return `Недавно было «${h.title}»: ${h.text} Сейчас в мире тихо${user ? ', ' + user : ''}.`;
    }
    return 'Сейчас в мире тихо. Но я чувствую, что скоро что-то случится.';
  }

  /* ====================================================================
     Интерфейс события
     ==================================================================== */

  function ensureDom() {
    if (state.dom && document.body.contains(state.dom.card)) return state.dom;
    const card = document.createElement('div');
    card.id = 'eventCard';
    card.className = 'event-card';
    card.hidden = true;
    card.innerHTML =
      '<div class="ec-head">' +
        '<span class="ec-icon">✦</span>' +
        '<div class="ec-id"><b class="ec-title"></b><small class="ec-cat"></small></div>' +
        '<button class="ec-close" type="button" aria-label="Скрыть событие">×</button>' +
      '</div>' +
      '<p class="ec-text"></p>' +
      '<div class="ec-choices"></div>' +
      '<div class="ec-progress"><i></i></div>';
    document.body.appendChild(card);
    const close = card.querySelector('.ec-close');
    close.addEventListener('click', () => { card.hidden = true; });
    state.dom = { card };
    return state.dom;
  }

  function renderActive(event) {
    const dom = ensureDom();
    const card = dom.card;
    card.hidden = false;
    card.className = 'event-card active';
    card.style.setProperty('--ev-h', event.color);
    card.querySelector('.ec-icon').textContent = event.icon;
    card.querySelector('.ec-title').textContent = event.title;
    card.querySelector('.ec-cat').textContent = categoryLabel(event.category) + ' · ' + Math.round(event.duration) + ' сек';
    card.querySelector('.ec-text').textContent = event.text;
    const choices = card.querySelector('.ec-choices');
    choices.innerHTML = '';
    event.choices.forEach(choice => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ec-choice';
      btn.textContent = choice.label;
      btn.addEventListener('click', () => resolve(choice.id, false));
      choices.appendChild(btn);
    });
    const progress = card.querySelector('.ec-progress i');
    progress.style.width = '0%';
  }

  function renderOutcome(outcome) {
    const dom = ensureDom();
    const card = dom.card;
    card.hidden = false;
    card.className = 'event-card outcome';
    card.style.setProperty('--ev-h', outcome.color || 160);
    card.querySelector('.ec-icon').textContent = outcome.icon || '✧';
    card.querySelector('.ec-title').textContent = outcome.title;
    card.querySelector('.ec-cat').textContent = 'Последствие';
    card.querySelector('.ec-text').textContent = outcome.text;
    card.querySelector('.ec-choices').innerHTML = '';
    card.querySelector('.ec-progress i').style.width = '100%';
    if (state.hideTimer) clearTimeout(state.hideTimer);
    state.hideTimer = setTimeout(() => { card.hidden = true; }, 9000);
  }

  function categoryLabel(category) {
    const labels = {
      cosmic: 'космос', mystery: 'тайна', social: 'стая', gift: 'подарок',
      quarrel: 'ссора', dream: 'сон', storm: 'шторм', festival: 'праздник',
      quest: 'приключение', memory: 'память', calm: 'покой', nature: 'природа',
      game: 'игра', care: 'забота'
    };
    return labels[category] || 'событие';
  }

  function renderLog() {
    const log = document.getElementById('eventLog');
    if (!log) return;
    const sig = state.history.slice(0, 8).map(item => item.at + ':' + item.title + ':' + item.choice).join('|');
    if (log.dataset.sig === sig) return;
    log.dataset.sig = sig;
    log.innerHTML = '';
    if (!state.history.length) {
      const empty = document.createElement('div');
      empty.className = 'event-empty';
      empty.textContent = 'Событий пока не было. Первая искра уже в пути.';
      log.appendChild(empty);
      return;
    }
    state.history.slice(0, 8).forEach(item => {
      const row = document.createElement('div');
      row.className = 'event-log-item';
      row.style.setProperty('--ev-h', item.color || 190);
      const head = document.createElement('div');
      head.className = 'eli-head';
      const icon = document.createElement('span');
      icon.className = 'eli-icon';
      icon.textContent = item.icon || '✦';
      const title = document.createElement('b');
      title.textContent = item.title;
      const time = document.createElement('small');
      time.textContent = item.time;
      head.append(icon, title, time);
      const text = document.createElement('p');
      text.textContent = item.text;
      row.append(head, text);
      log.appendChild(row);
    });
  }

  function openLog() {
    const panel = document.getElementById('panel');
    if (panel) {
      panel.classList.add('open');
      const log = document.getElementById('eventLog');
      if (log) log.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  /* ====================================================================
     Запуск
     ==================================================================== */

  function start() {
    ensureDom();
    renderLog();
    if (!state.nextAt) scheduleNext(14000);
    setInterval(tick, 1400);
    // Сразу показываем, что событийный движок жив.
    const b = bot();
    if (b && b.settings && b.settings.events) {
      if (state.history.length && state.history[0]) {
        const h = state.history[0];
        const log = document.getElementById('eventLog');
        if (log && !log.children.length) renderLog();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  global.LUMEN_EVENTS = {
    trigger,
    resolve,
    current,
    showCurrent,
    describe,
    list: () => state.history.slice(),
    history: state.history,
    state,
    blueprints: BLUEPRINTS.map(b => ({ id: b.id, category: b.category, icon: b.icon })),
    categoryLabel,
    openLog,
    renderLog,
    scheduleNext
  };
})(window);
