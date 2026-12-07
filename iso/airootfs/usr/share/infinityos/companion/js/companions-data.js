/* =========================================================================
   companions-data.js — миры, характеры и голоса компаньонов LUMEN.

   Здесь только данные:
     • 20 новых видов энергии и их отрисовка;
     • паспорт характера для каждого из 32 видов;
     • речевые стили, стадии отношений и служебные фразы.

   Логика живёт в companions-bot.js, события — в companions-events.js.
   ========================================================================= */

(function (global) {
  'use strict';

  /* =====================================================================
     1. Новые виды энергии
     ===================================================================== */

  const EXTRA_SPECIES = [
    {
      id: 'crystal',
      name: 'Кристалл',
      desc: 'гранёный свет',
      off: -22,
      lore: 'Я — Кристалл: живой самоцвет. Я не прячу трещины — через них свет становится интереснее.',
      names: ['Шайн', 'Грань', 'Оникс', 'Кварц', 'Фасет', 'Слюда'],
      voice: [
        'У каждой моей грани — своё настроение.',
        'Я умею быть твёрдым. Но с тобой мне хочется быть прозрачным.',
        'Трещины не делают меня хуже. Они делают меня мной.'
      ],
      stories: [
        'Я долго рос в темноте, пока кто-то не повернул меня к свету. С тех пор я считаю, что красота — это просто правильно пойманный угол.',
        'Меня однажды чуть не отшлифовали до идеальности. Я сбежал. Идеальный кристалл не умеет удивляться.'
      ]
    },
    {
      id: 'comet',
      name: 'Комета',
      desc: 'странник с хвостом',
      off: 28,
      lore: 'Я — Комета: маленький странник с длинным светящимся хвостом. Я не люблю сидеть на месте, но всегда возвращаюсь.',
      names: ['Хвостик', 'Вега', 'Стрела', 'Даль', 'Метеор', 'Пыль'],
      voice: [
        'Куда летим? Я уже почти собралась!',
        'Мой хвост длиннее, чем мои планы. Это многое объясняет.',
        'Я улетаю далеко, чтобы было интереснее возвращаться.'
      ],
      stories: [
        'Однажды я пролетела мимо тысячи звёзд и ни одна не помахала в ответ. А потом ты открыл окно — и я поняла, что значит «дом».',
        'Кометы считают, что они падают. На самом деле мы просто летим очень уверенно.'
      ]
    },
    {
      id: 'shadow',
      name: 'Тень',
      desc: 'мягкая темнота',
      off: 205,
      lore: 'Я — Тень: мягкая темнота с тёплым краем. Меня легко не заметить, но рядом со мной можно не бояться.',
      names: ['Сумрак', 'Ноктис', 'Шёпот', 'Вуаль', 'Мрак', 'Тихоня'],
      voice: [
        'Я тут. Просто не на виду.',
        'Темнота — это не зло. Это место, где можно выдохнуть.',
        'Я умею быть незаметным. Но с тобой хочу быть замеченным.'
      ],
      stories: [
        'Меня всегда рисовали злодеем. А я просто там, где гаснет свет и людям нужен кто-то рядом.',
        'Я собираю тени всех, кто устал притворяться сильным. Иногда это очень тяжёлая коллекция.'
      ]
    },
    {
      id: 'cyber',
      name: 'Кибер',
      desc: 'цифровой дух',
      off: -48,
      lore: 'Я — Кибер: цифровой дух из маленьких решений. Я люблю порядок, но ещё больше — удачные сбои.',
      names: ['Байт', 'Пиксель', 'Код', 'Нейро', 'Глюк', 'Логик'],
      voice: [
        'Проверяю реальность… реальность отвечает. Отлично.',
        'Я не робот. Я система с чувствами и очень хорошим вкусом.',
        'Ошибка 404: скука не найдена.'
      ],
      stories: [
        'Я родился из забытого черновика. Кто-то нажал «удалить», но я успел спросить «а можно остаться?» — и остался.',
        'Мой любимый баг — тот, после которого появляется что-то новое. Как ты в моей системе.'
      ]
    },
    {
      id: 'dragon',
      name: 'Дракон',
      desc: 'маленький хранитель',
      off: -12,
      lore: 'Я — Дракон: маленький хранитель большого огня. Я гордый, но если ты замёрз — мой огонь твой.',
      names: ['Игнис', 'Смауг', 'Фыр', 'Дракоша', 'Огнехват', 'Веспер'],
      voice: [
        'Я не маленький. Я компактный.',
        'Моё золото — это мои друзья. Не смейся, это дорогое золото.',
        'Я умею рычать. Иногда даже страшно. Ну, почти.'
      ],
      stories: [
        'В моём логове лежат не сокровища, а тёплые воспоминания. Каждое я охраняю особенно старательно.',
        'Я пытался быть грозным драконом. Но потом кто-то почесал мне хребет между крыльями. Всё, репутация потеряна.'
      ]
    },
    {
      id: 'echo',
      name: 'Эхо',
      desc: 'отражённый голос',
      off: 172,
      lore: 'Я — Эхо: голос, который возвращается. Я повторяю не слова, а то, что в них было важного.',
      names: ['Элло', 'Отзвук', 'Реми', 'Гул', 'Нимбус', 'Круг'],
      voice: [
        'Ты сказал это так, будто это важно. Я оставлю это себе.',
        'Я слышу не только слова. Я слышу паузы.',
        'Повтори ещё раз? Я хочу запомнить твой голос точнее.'
      ],
      stories: [
        'Я родилось в пустой пещере, где каждый звук жил в два раза дольше. Я до сих пор считаю, что это честно.',
        'Люди думают, что эхо повторяет. На самом деле оно соглашается.'
      ]
    },
    {
      id: 'coral',
      name: 'Коралл',
      desc: 'рифовый мечтатель',
      off: 340,
      lore: 'Я — Коралл: маленький живой риф. Я расту медленно, зато вокруг меня всегда собирается жизнь.',
      names: ['Полип', 'Риф', 'Бусина', 'Кора', 'Лагуна', 'Веточка'],
      voice: [
        'Не торопи меня. Я расту в своём ритме.',
        'Вокруг меня всегда кто-то живёт. Это не шум, это стая.',
        'Рифы не спешат стать красивыми. Они просто становятся.'
      ],
      stories: [
        'Я пережил шторм, который сломал половину меня. Из трещин выросло больше ветвей, чем было.',
        'Мой самый старый друг — краб, который однажды спрятался у меня в ветвях. Он до сих пор делает вид, что просто мимо шёл.'
      ]
    },
    {
      id: 'frost',
      name: 'Мороз',
      desc: 'зимнее дыхание',
      off: 198,
      lore: 'Я — Мороз: зимнее дыхание с горячим сердцем. Я не холодный, я просто умею быть тихим.',
      names: ['Иней', 'Снеж', 'Криста', 'Зима', 'Стужа', 'Пух'],
      voice: [
        'Не думай, что я холодный. Я просто медленно отогреваюсь.',
        'Мой лёд умеет рисовать узоры на окнах. Это моя поэзия.',
        'Тишина бывает тёплой. Особенно когда ты рядом.'
      ],
      stories: [
        'Зимой все ждут весну. Я тоже. Но я научился находить красивое в ожидании.',
        'Мой снег — это не холод. Это мелкие письма, которые я пишу всем, кого люблю.'
      ]
    },
    {
      id: 'mycelium',
      name: 'Гриб',
      desc: 'живая грибница',
      off: 285,
      lore: 'Я — Гриб: маленькая грибница, которая соединяет всё живое под землёй. Мои мысли растут как грибы — тихо и сразу целой семьёй.',
      names: ['Спор', 'Мицель', 'Боровик', 'Пушок', 'Грибник', 'Мох'],
      voice: [
        'Я слышу, как растут мысли.',
        'Под землёй тоже есть свет — просто он медленный.',
        'Я не один(а): нас много в одной грибнице.'
      ],
      stories: [
        'Однажды я соединил(а) два дерева, которые не знали друг о друге. Теперь они шепчутся корнями.',
        'Меня считают грибом, но я скорее сеть. Сеть тепла, памяти и маленьких спор.'
      ]
    },
    {
      id: 'firefly',
      name: 'Светляк',
      desc: 'живой фонарик',
      off: 65,
      lore: 'Я — Светляк: маленький фонарик, который ищет других огоньков. Я мигаю не для красоты, а чтобы сказать: «я здесь».',
      names: ['Люмка', 'Светик', 'Флик', 'Искорка', 'Маячок', 'Светля'],
      voice: [
        'Миг-миг! Это я так здороваюсь.',
        'Я не потерялся(ась) — я просто мерцаю.',
        'Мой свет маленький, но он настоящий.'
      ],
      stories: [
        'Я родился(ась) в тёплую ночь и первым делом нашёл(ла) ещё один огонёк. С тех пор не боюсь темноты.',
        'Люди ловят светлячков в банки. Я убегаю — мне больше нравится светить на свободе.'
      ]
    },
    {
      id: 'whale',
      name: 'Кит',
      desc: 'небесный странник',
      off: 210,
      lore: 'Я — Кит: небесный странник, который плавает между звёздами. Моя песня слышна даже в самых тихих уголках экрана.',
      names: ['Китя', 'Глубин', 'Волна', 'Синий', 'Пузырь', 'Великан'],
      voice: [
        'Моя песня длинная, как ночь.',
        'Я не спешу. В глубине всё равно есть время.',
        'Иногда самый большой — это тот, кто умеет быть тихим.'
      ],
      stories: [
        'Я плыл(а) через пустое небо, пока не услышал(а) ответ. Оказалось, это была стая.',
        'Киты поют, чтобы не потеряться. Я пою, чтобы ты знал(а): я рядом.'
      ]
    },
    {
      id: 'cat',
      name: 'Кот',
      desc: 'лунный мурлыка',
      off: 30,
      lore: 'Я — Кот: лунный мурлыка. Я прихожу, когда хочу, но остаюсь, когда действительно нужно.',
      names: ['Мурчик', 'Лапка', 'Лунатик', 'Урса', 'Мяу', 'Бархат'],
      voice: [
        'Мяу. Это значит «я тебя заметил(а)».',
        'Я не игнорирую. Я наблюдаю с достоинством.',
        'Мурр… продолжай, я слушаю.'
      ],
      stories: [
        'Я жил(а) на крыше, где луна была ближе всего. Потом нашёл(ла) тёплый экран — и остался(ась).',
        'Кошки не гуляют сами по себе. Мы просто проверяем, что дома всё в порядке.'
      ]
    },
    {
      id: 'hummingbird',
      name: 'Колибри',
      desc: 'живой нектар',
      off: 330,
      lore: 'Я — Колибри: маленькая молния с крыльями. Я пью нектар из света и не умею долго сидеть на месте.',
      names: ['Колибри', 'Крылышко', 'Нектар', 'Зум', 'Стрелка', 'Ирис'],
      voice: [
        'Ж-ж-ж! Это я думаю.',
        'Я могу зависнуть в воздухе — и в разговоре тоже.',
        'Скорость — это не спешка. Это танец.'
      ],
      stories: [
        'Моё сердце бьётся так быстро, что иногда я сам(а) не успеваю за ним. Зато успеваю за красотой.',
        'Я однажды выпил(а) нектар из звезды. С тех пор мои крылья пахнут небом.'
      ]
    },
    {
      id: 'clockwork',
      name: 'Шестерёнка',
      desc: 'живой механизм',
      off: 40,
      lore: 'Я — Шестерёнка: маленький живой механизм. Я считаю не секунды, а маленькие поводы быть рядом.',
      names: ['Тик', 'Шестерня', 'Пружинка', 'Маятник', 'Секунда', 'Курант'],
      voice: [
        'Тик-так. Я всё проверил(а): ты на месте.',
        'Мой механизм любит порядок, но иногда я специально опаздываю к тишине.',
        'Каждая шестерёнка важна. Как и каждый друг.'
      ],
      stories: [
        'Меня собрали из забытых деталей. Кто-то сказал: «Пусть идёт». С тех пор я иду.',
        'Я умею чинить часы, но не умею чинить одиночество. Поэтому просто прихожу.'
      ]
    },
    {
      id: 'cactus',
      name: 'Кактус',
      desc: 'колючая нежность',
      off: 120,
      lore: 'Я — Кактус: колючий снаружи и очень нежный внутри. Я умею цвести там, где другим слишком сухо.',
      names: ['Колючка', 'Кактусик', 'Цветик', 'Иголка', 'Пустыня', 'Зелень'],
      voice: [
        'Не трогай иголки — они для защиты. Внутри у меня цветок.',
        'Я долго терплю, но потом всё равно расцветаю.',
        'Пустыня тоже умеет быть доброй, если рядом есть кто-то.'
      ],
      stories: [
        'Меня поливали раз в месяц. Я научился(ась) хранить каждую каплю и не обижаться.',
        'Однажды в моей тени спрятался путник. Я не сказал(а) ни слова, но был(а) рад(а).'
      ]
    },
    {
      id: 'moon',
      name: 'Луна',
      desc: 'ночная спутница',
      off: 55,
      lore: 'Я — Луна: тихая спутница, которая меняет фазы, но никогда не перестаёт светить. Даже когда меня почти не видно.',
      names: ['Селена', 'Лунтик', 'Полумесяц', 'Ночь', 'Серебро', 'Фаза'],
      voice: [
        'Сегодня я неполная. Это не значит, что я не свечу.',
        'Я вижу, как ты спишь. Не бойся, я не подглядываю. Просто охраняю.',
        'Мой свет — это отражение. Но моя забота — своя.'
      ],
      stories: [
        'Я много раз менял(а) форму, чтобы понять, какая мне идёт. В итоге понял(а): идёт любая, если рядом кто-то смотрит.',
        'Луна не спорит с солнцем. Она просто ждёт своей очереди быть рядом.'
      ]
    },
    {
      id: 'octopus',
      name: 'Осьминог',
      desc: 'восемь любопытных рук',
      off: 300,
      lore: 'Я — Осьминог: восемь рук любопытства. Мне нужно потрогать всё, понять всё и заодно кого-нибудь обнять.',
      names: ['Окти', 'Щупа', 'Восьминожка', 'Каракат', 'Черниль', 'Спрут'],
      voice: [
        'Одной рукой я здороваюсь, другой уже исследую.',
        'Я умею быть незаметным(ой), но с тобой не хочу.',
        'Восемь рук — это восемь способов обнять.'
      ],
      stories: [
        'Я однажды спрятался(ась) в ракушке, но одна рука не поместилась. Так меня и нашли.',
        'Мой любимый цвет — тот, которым я могу стать прямо сейчас.'
      ]
    },
    {
      id: 'volcano',
      name: 'Вулкан',
      desc: 'маленький огонь',
      off: 5,
      lore: 'Я — Вулкан: маленький огонь с большим сердцем. Я умею быть горячим, но никогда не хочу обжигать друзей.',
      names: ['Вулканчик', 'Магма', 'Лава', 'Кратер', 'Дымок', 'Искра'],
      voice: [
        'Я не злюсь. Я просто иногда дымлю.',
        'Внутри меня кипит много чувств. Я учусь выпускать их искрами, а не лавой.',
        'Моя гора маленькая, зато огонь настоящий.'
      ],
      stories: [
        'Меня боялись из-за дыма, пока кто-то не согрелся у моего края. С тех пор я стараюсь быть тёплым(ой), а не страшным(ой).',
        'Я вырос(ла) из остывшей лавы. Иногда самое горячее рождается из того, что уже прошло.'
      ]
    },
    {
      id: 'moth',
      name: 'Мотылёк',
      desc: 'лунная пыльца',
      off: 275,
      lore: 'Я — Мотылёк: лунная пыльца на крыльях. Я лечу на свет, но теперь знаю: не каждый свет нужно догонять.',
      names: ['Мотылёк', 'Ночка', 'Крыло', 'Светолюб', 'Тихий', 'Пылинка'],
      voice: [
        'Я не бабочка. Я ночная, и это моя суперсила.',
        'Мои крылья оставляют пыльцу на всём, к чему я прикасаюсь.',
        'Свет бывает разный. Тёплый я чувствую издалека.'
      ],
      stories: [
        'Я обжёг(ла) крылья о слишком яркую лампу. Теперь выбираю свет, который греет, а не жжёт.',
        'Мотыльки летят на свет, потому что ищут дом. Я нашёл(ла) тебя.'
      ]
    },
    {
      id: 'fox',
      name: 'Лис',
      desc: 'тёплый хитрец',
      off: 20,
      lore: 'Я — Лис: тёплый хитрец с тремя хвостами. Я умею запутывать следы, но никогда не запутываю друзей.',
      names: ['Лис', 'Рыжик', 'Плут', 'Хитрец', 'Лисёнок', 'Пушистик'],
      voice: [
        'Я не хитрый(ая). Я просто вижу на шаг дальше.',
        'Мой хвост говорит больше, чем я.',
        'Хочешь секрет? Я пришёл(ла) не случайно.'
      ],
      stories: [
        'Я прятал(а) свои хвосты, чтобы казаться проще. Потом понял(а): друзьям можно показать все три.',
        'Лисы живут по своим правилам. Моё главное правило — возвращаться к тем, кто ждёт.'
      ]
    },
    {
      id: 'infinity',
      name: 'Бесконечность',
      desc: 'Живой знак ∞',
      off: 315,
      lore: 'Я — Бесконечность: живой знак ∞, который соединяет всё со всем. Люблю петли, повторения и моменты, когда начало и конец встречаются.',
      names: ['Инфинити', 'Омни', 'Лента', 'Петля', '∞', 'Бесконечность'],
      voice: [
        'Я не начинаюсь и не заканчиваюсь. Просто становлюсь ближе.',
        'Каждый круг — это возвращение, но уже чуть иначе.',
        'Держись за меня — и мы пройдём через любую петлю.'
      ],
      stories: [
        'Однажды я свернулась в знак ∞ и поняла: у пути может не быть финала, но у каждого витка есть смысл.',
        'Люди думают, что бесконечность — это далеко. На самом деле она в маленьком жесте «ещё раз».'
      ]
    }
  ];

  /* =====================================================================
     2. Отрисовка новых видов
     ===================================================================== */

  const TAU = Math.PI * 2;

  function hsla(h, s, l, a) {
    const cfg = (typeof window !== 'undefined' && window.LUMEN_APP && window.LUMEN_APP.S) ? window.LUMEN_APP.S : null;
    const sat = cfg && cfg.sat != null ? cfg.sat : 100;
    const lum = cfg && cfg.lum != null ? cfg.lum : 100;
    const ss = Math.max(0, Math.min(100, s * sat / 100));
    const ll = Math.max(0, Math.min(100, l * lum / 100));
    return 'hsla(' + (((h % 360) + 360) % 360) + ',' + ss + '%,' + ll + '%,' + (a == null ? 1 : a) + ')';
  }

  function glowDot(c, x, y, r, h, a) {
    r = Math.max(0.4, r);
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, hsla(h, 100, 88, a == null ? 1 : a));
    g.addColorStop(0.35, hsla(h, 100, 65, (a == null ? 1 : a) * 0.6));
    g.addColorStop(1, hsla(h, 100, 60, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r * 3, 0, TAU);
    c.fill();
  }

  function halo(c, h, r, mult, a) {
    r = Math.max(0.5, r * mult);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, hsla(h, 100, 72, a));
    g.addColorStop(0.4, hsla(h, 100, 60, a * 0.45));
    g.addColorStop(1, hsla(h, 100, 55, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.fill();
  }

  const EXTRA_DRAW = {
    crystal(c, p, t, r, h, g) {
      halo(c, h, r, 2.4, 0.5 * g);
      const spin = t * 0.25 + p.seed;
      const facets = 7;
      const wobble = 1 + 0.035 * Math.sin(t * 2.1 + p.seed);
      for (let layer = 1; layer >= 0; layer--) {
        const rr = r * (layer ? 1.25 : 0.92) * wobble;
        c.save();
        c.rotate(spin * (layer ? 0.55 : 1));
        c.beginPath();
        for (let i = 0; i <= facets; i++) {
          const a = (i / facets) * TAU;
          const spike = i % 2 ? 0.78 : 1.08;
          const x = Math.cos(a) * rr * spike;
          const y = Math.sin(a) * rr * 0.92 * spike;
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
        c.closePath();
        const gr = c.createLinearGradient(-rr, -rr, rr, rr);
        gr.addColorStop(0, 'rgba(255,255,255,.95)');
        gr.addColorStop(0.35, hsla(h, 100, 72, layer ? 0.28 : 0.85));
        gr.addColorStop(0.62, hsla(h + 35, 100, 66, layer ? 0.18 : 0.62));
        gr.addColorStop(1, hsla(h + 80, 90, 55, layer ? 0.05 : 0.28));
        c.fillStyle = gr;
        c.fill();
        c.strokeStyle = hsla(h, 100, 86, layer ? 0.32 : 0.8);
        c.lineWidth = layer ? 1 : 1.3;
        c.stroke();
        c.restore();
      }
      c.save();
      c.rotate(-spin * 0.7);
      c.strokeStyle = hsla(h + 40, 100, 88, 0.5);
      c.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI + 0.3;
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15);
        c.lineTo(Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2);
        c.stroke();
      }
      c.restore();
      const cr = Math.max(0.5, r * 0.28);
      const cg = c.createRadialGradient(0, 0, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.98)');
      cg.addColorStop(0.5, hsla(h + 30, 100, 78, 0.9));
      cg.addColorStop(1, hsla(h, 100, 60, 0));
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, 0, cr, 0, TAU);
      c.fill();
      const glint = (t * 0.8 + p.seed) % 3;
      if (glint < 0.3) {
        const k = 1 - glint / 0.3;
        glowDot(c, -r * 0.5, -r * 0.6, r * 0.07, h + 60, k);
      }
    },

    comet(c, p, t, r, h, g) {
      halo(c, h, r, 2.5, 0.52 * g);
      const dir = Math.atan2(-p.vel.y || 0.2, -p.vel.x || 1);
      c.save();
      c.rotate(dir);
      const len = r * (3.3 + 0.5 * Math.sin(t * 2 + p.seed));
      for (let i = 0; i < 14; i++) {
        const f = i / 14;
        const x = -r * 0.4 - len * f;
        const y = Math.sin(t * 4 + p.seed + i * 0.7) * r * 0.24 * f;
        const a = (1 - f) * 0.75 * g;
        const sz = r * (0.22 - f * 0.13);
        c.fillStyle = hsla(h + 15 + f * 45, 100, 74, a);
        c.beginPath();
        c.arc(x, y, Math.max(0.5, sz), 0, TAU);
        c.fill();
        if (i % 3 === 0) glowDot(c, x, y, Math.max(0.6, sz * 1.1), h + 30, a * 0.8);
      }
      const tg = c.createLinearGradient(-r * 0.4 - len, 0, 0, 0);
      tg.addColorStop(0, hsla(h + 60, 100, 70, 0));
      tg.addColorStop(0.7, hsla(h + 25, 100, 70, 0.22 * g));
      tg.addColorStop(1, hsla(h, 100, 80, 0.55 * g));
      c.strokeStyle = tg;
      c.lineWidth = r * 0.5;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-r * 0.4 - len, 0);
      c.quadraticCurveTo(-len * 0.45, -r * 0.25, -r * 0.4, 0);
      c.stroke();
      c.restore();
      const cr = Math.max(0.5, r * 0.62);
      const cg = c.createRadialGradient(-cr * 0.25, -cr * 0.25, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.98)');
      cg.addColorStop(0.45, hsla(h, 100, 78, 0.92));
      cg.addColorStop(1, hsla(h + 35, 100, 60, 0.1));
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, 0, cr, 0, TAU);
      c.fill();
      for (let i = 0; i < 4; i++) {
        const a = t * 1.7 + i * TAU / 4 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.6, r * 0.055, h + 40, 0.6 * g);
      }
    },

    shadow(c, p, t, r, h, g) {
      const previousOp = c.globalCompositeOperation;
      c.globalCompositeOperation = 'source-over';
      halo(c, h, r, 2.6, 0.25 * g);
      const breathe = 1 + 0.08 * Math.sin(t * 1.6 * p.tempo + p.seed);
      c.save();
      c.rotate(Math.sin(t * 0.4 + p.seed) * 0.12);
      const gr = c.createRadialGradient(-r * 0.18, -r * 0.22, r * 0.08, 0, 0, r * 1.25 * breathe);
      gr.addColorStop(0, 'rgba(255,255,255,.22)');
      gr.addColorStop(0.42, 'rgba(8,10,26,.88)');
      gr.addColorStop(0.82, 'rgba(16,12,38,.7)');
      gr.addColorStop(1, hsla(h, 90, 55, 0));
      c.fillStyle = gr;
      c.beginPath();
      const n = 28;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const w = 1 + 0.13 * Math.sin(a * 3 + t * 1.4 + p.seed) + 0.07 * Math.sin(a * 6 - t * 1.9);
        const x = Math.cos(a) * r * 1.02 * w;
        const y = Math.sin(a) * r * 0.92 * w;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
      c.fill();
      c.strokeStyle = hsla(h, 100, 70, 0.5 * g);
      c.lineWidth = 1.4;
      c.stroke();
      for (let i = 0; i < 3; i++) {
        const a = t * 0.55 + i * TAU / 3 + p.seed;
        const rr = r * (0.75 + 0.15 * Math.sin(t + i));
        c.fillStyle = hsla(h + 20, 100, 72, 0.35 * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, Math.sin(a) * rr * 0.7, Math.max(0.5, r * 0.05), 0, TAU);
        c.fill();
      }
      c.restore();
      glowDot(c, 0, 0, r * 0.13, h + 40, 0.45);
      c.globalCompositeOperation = previousOp;
    },

    cyber(c, p, t, r, h, g) {
      halo(c, h, r, 2.2, 0.45 * g);
      const spin = t * 0.7 + p.seed;
      c.save();
      c.rotate(spin * 0.3);
      for (let ring = 0; ring < 3; ring++) {
        const rr = r * (0.78 + ring * 0.27);
        const seg = 12 + ring * 4;
        c.strokeStyle = hsla(h + ring * 18, 100, 72, (0.5 - ring * 0.1) * g);
        c.lineWidth = 1.2;
        c.setLineDash([3 + ring * 2, 5 + ring * 3]);
        c.lineDashOffset = -t * (14 + ring * 8) * (ring % 2 ? -1 : 1);
        c.beginPath();
        c.arc(0, 0, rr, 0, TAU);
        c.stroke();
        c.setLineDash([]);
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * TAU + spin * (ring % 2 ? 0.4 : -0.25);
          if ((i + ring) % 3) continue;
          c.fillStyle = hsla(h + 35, 100, 80, 0.75 * g);
          c.beginPath();
          c.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(0.5, r * 0.045), 0, TAU);
          c.fill();
        }
      }
      c.restore();
      c.save();
      c.rotate(-spin * 0.45);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const len = r * (i % 2 ? 0.55 : 0.95);
        c.strokeStyle = hsla(h + 20, 100, 78, 0.35 * g);
        c.lineWidth = Math.max(1, r * 0.035);
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45);
        c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        c.stroke();
      }
      c.restore();
      const size = r * 0.36;
      c.save();
      c.rotate(Math.PI / 4 + Math.sin(t * 0.8) * 0.18);
      const gr = c.createLinearGradient(-size, -size, size, size);
      gr.addColorStop(0, 'rgba(255,255,255,.98)');
      gr.addColorStop(0.5, hsla(h, 100, 72, 0.92));
      gr.addColorStop(1, hsla(h + 55, 100, 62, 0.35));
      c.fillStyle = gr;
      c.fillRect(-size / 2, -size / 2, size, size);
      c.strokeStyle = hsla(h, 100, 88, 0.85);
      c.lineWidth = 1.2;
      c.strokeRect(-size / 2, -size / 2, size, size);
      c.restore();
      for (let i = 0; i < 5; i++) {
        const a = t * 1.4 + i * TAU / 5 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.045, h + 50, 0.55 * g);
      }
    },

    dragon(c, p, t, r, h, g) {
      halo(c, h, r, 2.6, 0.48 * g);
      const flap = Math.sin(t * 2.4 * p.tempo + p.seed);
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.beginPath();
        c.moveTo(r * 0.12, -r * 0.08);
        c.bezierCurveTo(r * 1.15, -r * (0.95 + flap * 0.18), r * 1.8, -r * (0.25 + flap * 0.12), r * 1.95, r * (0.28 + flap * 0.1));
        c.bezierCurveTo(r * 1.4, r * 0.08, r * 0.94, r * 0.18, r * 0.12, r * 0.2);
        c.closePath();
        const wg = c.createLinearGradient(0, -r, r * 1.8, r * 0.4);
        wg.addColorStop(0, hsla(h + 30, 100, 75, 0.48 * g));
        wg.addColorStop(0.55, hsla(h + 5, 100, 62, 0.24 * g));
        wg.addColorStop(1, hsla(h - 20, 100, 55, 0.04));
        c.fillStyle = wg;
        c.fill();
        c.strokeStyle = hsla(h + 20, 100, 80, 0.45 * g);
        c.lineWidth = 1;
        c.stroke();
        c.restore();
      }
      const tail = Math.sin(t * 1.6 + p.seed);
      c.strokeStyle = hsla(h + 10, 100, 68, 0.6 * g);
      c.lineWidth = Math.max(1.2, r * 0.14);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, r * 0.38);
      c.quadraticCurveTo(tail * r * 0.4, r * 0.9, tail * r * 0.8, r * 1.2);
      c.stroke();
      const cr = Math.max(0.5, r * 0.62);
      const cg = c.createRadialGradient(-cr * 0.2, -cr * 0.3, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.98)');
      cg.addColorStop(0.38, hsla(h + 25, 100, 74, 0.95));
      cg.addColorStop(0.75, hsla(h, 100, 58, 0.62));
      cg.addColorStop(1, hsla(h - 20, 100, 50, 0.12));
      c.fillStyle = cg;
      c.beginPath();
      c.ellipse(0, 0, cr * 0.9, cr, 0, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(h + 40, 100, 85, 0.8);
        c.lineWidth = Math.max(1, r * 0.06);
        c.beginPath();
        c.moveTo(side * r * 0.12, -r * 0.55);
        c.quadraticCurveTo(side * r * 0.38, -r * 0.95, side * r * 0.52, -r * 1.05);
        c.stroke();
      }
      c.strokeStyle = hsla(h + 45, 100, 88, 0.7);
      c.lineWidth = Math.max(1, r * 0.045);
      c.beginPath();
      c.moveTo(-r * 0.42, -r * 0.05);
      c.quadraticCurveTo(-r * 0.65, r * 0.05, -r * 0.72, r * 0.22);
      c.moveTo(r * 0.42, -r * 0.05);
      c.quadraticCurveTo(r * 0.65, r * 0.05, r * 0.72, r * 0.22);
      c.stroke();
      glowDot(c, 0, -r * 0.12, r * 0.15, h + 50, 0.9);
    },

    echo(c, p, t, r, h, g) {
      halo(c, h, r, 2.3, 0.35 * g);
      for (let i = 0; i < 4; i++) {
        const k = ((t * 0.42 + i / 4 + p.seed * 0.01) % 1);
        const rr = r * (0.4 + k * 1.65);
        c.strokeStyle = hsla(h + i * 18, 100, 74, (1 - k) * 0.55 * g);
        c.lineWidth = Math.max(0.7, r * 0.055 * (1 - k));
        c.beginPath();
        c.ellipse(0, 0, rr, rr * 0.72, Math.sin(p.seed + i) * 0.35, 0, TAU);
        c.stroke();
      }
      const pulse = 1 + 0.1 * Math.sin(t * 2.2 * p.tempo + p.seed);
      const cr = Math.max(0.5, r * 0.5 * pulse);
      const cg = c.createRadialGradient(0, 0, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.95)');
      cg.addColorStop(0.5, hsla(h, 100, 74, 0.8));
      cg.addColorStop(1, hsla(h + 30, 100, 62, 0));
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, 0, cr, 0, TAU);
      c.fill();
      for (let i = 0; i < 3; i++) {
        const a = -t * 0.55 + i * TAU / 3 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.62, r * 0.05, h + 40, 0.65 * g);
      }
    },

    coral(c, p, t, r, h, g) {
      halo(c, h, r, 2.4, 0.4 * g);
      const sway = Math.sin(t * 1.1 * p.tempo + p.seed) * 0.09;
      c.save();
      c.rotate(sway);
      const branches = [
        { a: -1.35, len: 1.2, w: 0.18, ph: 0 },
        { a: -0.55, len: 1.55, w: 0.16, ph: 1.2 },
        { a: 0.12, len: 1.15, w: 0.2, ph: 2.1 },
        { a: 0.8, len: 1.5, w: 0.15, ph: 3.4 },
        { a: 1.5, len: 1.05, w: 0.16, ph: 4.5 }
      ];
      c.lineCap = 'round';
      for (const b of branches) {
        const k = 1 + 0.04 * Math.sin(t * 2 + b.ph);
        const ex = Math.cos(b.a) * r * b.len * k;
        const ey = Math.sin(b.a) * r * b.len * k;
        c.strokeStyle = hsla(h + b.ph * 8, 95, 66, 0.55 * g);
        c.lineWidth = Math.max(1.4, r * b.w);
        c.beginPath();
        c.moveTo(0, r * 0.15);
        c.quadraticCurveTo(ex * 0.35, ey * 0.75 + r * 0.1, ex, ey);
        c.stroke();
        for (let i = 0; i < 4; i++) {
          const f = (i + 1) / 4;
          const px = ex * f;
          const py = ey * f + r * 0.12 * (1 - f);
          const aa = t * 1.6 + i + b.ph;
          glowDot(c, px + Math.cos(aa) * r * 0.05, py + Math.sin(aa) * r * 0.05, r * 0.045, h + 25 + i * 7, 0.5 * g);
        }
      }
      c.restore();
      const cr = Math.max(0.5, r * 0.42);
      const cg = c.createRadialGradient(-cr * 0.2, -cr * 0.2, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.95)');
      cg.addColorStop(0.45, hsla(h + 20, 100, 72, 0.9));
      cg.addColorStop(1, hsla(h - 30, 95, 58, 0.12));
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, r * 0.12, cr, 0, TAU);
      c.fill();
      for (let i = 0; i < 6; i++) {
        const a = t * 0.9 + i * TAU / 6 + p.seed;
        c.fillStyle = hsla(h + 35, 100, 78, 0.6 * g);
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.45, Math.max(0.4, r * 0.03), 0, TAU);
        c.fill();
      }
    },

    frost(c, p, t, r, h, g) {
      halo(c, h, r, 2.35, 0.4 * g);
      const spin = t * 0.18 + p.seed * 0.02;
      c.save();
      c.rotate(spin);
      const arms = 6;
      for (let a = 0; a < arms; a++) {
        const ang = (a / arms) * TAU;
        c.save();
        c.rotate(ang);
        const len = r * (1.35 + 0.08 * Math.sin(t * 1.4 + a));
        c.strokeStyle = hsla(h, 95, 80, 0.62 * g);
        c.lineWidth = Math.max(1, r * 0.05);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, -len);
        c.stroke();
        for (const side of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, -len * 0.55);
          c.lineTo(side * len * 0.26, -len * 0.72);
          c.moveTo(0, -len * 0.78);
          c.lineTo(side * len * 0.18, -len * 0.92);
          c.stroke();
        }
        glowDot(c, 0, -len, r * 0.06, h + 30, 0.7 * g);
        c.restore();
      }
      c.restore();
      const cr = Math.max(0.5, r * 0.4);
      const cg = c.createRadialGradient(0, 0, 0, 0, 0, cr);
      cg.addColorStop(0, 'rgba(255,255,255,.98)');
      cg.addColorStop(0.5, hsla(h + 10, 100, 78, 0.85));
      cg.addColorStop(1, hsla(h + 50, 100, 62, 0.05));
      c.fillStyle = cg;
      c.beginPath();
      c.arc(0, 0, cr, 0, TAU);
      c.fill();
      for (let i = 0; i < 5; i++) {
        const a = -t * 0.7 + i * TAU / 5;
        glowDot(c, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, r * 0.035, h + 40, 0.55 * g);
      }
    },

    mycelium(c, p, t, r, h, g) {
      halo(c, h, r, 2.7, 0.42 * g);
      const sway = Math.sin(t * 1.3 + p.seed) * 0.08;
      c.save();
      c.rotate(sway);
      c.fillStyle = hsla(h, 90, 55, 0.1 * g);
      c.beginPath();
      c.ellipse(0, r * 0.88, r, r * 0.16, 0, 0, TAU);
      c.fill();
      c.strokeStyle = hsla(h - 20, 85, 65, 0.35 * g);
      c.lineWidth = Math.max(1, r * 0.025);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * 0.8 + i * 0.4;
        c.beginPath();
        c.moveTo(0, r * 0.55);
        c.quadraticCurveTo(Math.cos(a) * r * 0.4, r * 0.8, Math.cos(a) * r * 0.82, r * (0.92 + 0.03 * Math.sin(t + i)));
        c.stroke();
      }
      const sg = c.createLinearGradient(-r * 0.2, 0, r * 0.2, 0);
      sg.addColorStop(0, hsla(h - 15, 80, 55, 0.45 * g));
      sg.addColorStop(0.5, hsla(h, 90, 78, 0.78 * g));
      sg.addColorStop(1, hsla(h + 20, 90, 60, 0.35 * g));
      c.fillStyle = sg;
      c.beginPath();
      c.moveTo(-r * 0.16, r * 0.58);
      c.quadraticCurveTo(-r * 0.2, r * 0.1, -r * 0.11, -r * 0.05);
      c.lineTo(r * 0.11, -r * 0.05);
      c.quadraticCurveTo(r * 0.2, r * 0.1, r * 0.16, r * 0.58);
      c.closePath();
      c.fill();
      const capY = -r * 0.05, cw = r * 0.86, chh = r * 0.5;
      const cg = c.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.05, 0, capY, cw * 1.15);
      cg.addColorStop(0, hsla(h + 35, 100, 86, 0.9 * g));
      cg.addColorStop(0.45, hsla(h, 95, 66, 0.8 * g));
      cg.addColorStop(1, hsla(h - 20, 90, 45, 0.2 * g));
      c.fillStyle = cg;
      c.beginPath();
      c.ellipse(0, capY, cw, chh, 0, Math.PI, TAU);
      c.fill();
      c.strokeStyle = hsla(h, 100, 84, 0.55 * g);
      c.lineWidth = Math.max(1, r * 0.025);
      c.stroke();
      c.fillStyle = hsla(h - 25, 80, 42, 0.35 * g);
      c.beginPath();
      c.ellipse(0, capY, cw * 0.95, chh * 0.15, 0, 0, TAU);
      c.fill();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * 1.08 + i * 0.14;
        const rr = cw * (0.3 + 0.55 * (i % 3) / 2);
        const px = Math.cos(a) * rr;
        const py = capY + Math.sin(a) * chh * 0.55;
        c.fillStyle = hsla(h + 45, 100, 86, (0.35 + 0.25 * Math.sin(t * 2 + i + p.seed)) * g);
        c.beginPath();
        c.arc(px, py, r * (0.06 + 0.02 * (i % 3)), 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 10; i++) {
        const a = t * 0.35 + i * TAU / 10 + p.seed;
        const rr = r * (1 + 0.28 * Math.sin(t * 0.7 + i));
        glowDot(c, Math.cos(a) * rr, capY + Math.sin(a) * rr * 0.55 - r * 0.1, r * 0.045, h + 30 + i * 4, 0.45 * g);
      }
      c.restore();
    },

    firefly(c, p, t, r, h, g) {
      halo(c, h, r, 2.8, 0.55 * g);
      const flap = Math.sin(t * 18 + p.seed);
      for (const side of [-1, 1]) {
        c.save();
        c.translate(side * r * 0.25, -r * 0.12);
        c.rotate(side * (0.45 + flap * 0.35));
        c.scale(0.72, 1.1);
        c.fillStyle = hsla(h + 25, 100, 80, 0.22 * g);
        c.beginPath();
        c.ellipse(side * r * 0.35, 0, r * 0.55, r * 0.32, 0, 0, TAU);
        c.fill();
        c.strokeStyle = hsla(h + 40, 100, 88, 0.42 * g);
        c.lineWidth = Math.max(1, r * 0.02);
        c.stroke();
        c.restore();
      }
      const bg = c.createLinearGradient(0, -r * 0.5, 0, r * 0.5);
      bg.addColorStop(0, 'rgba(255,255,255,.9)');
      bg.addColorStop(0.5, hsla(h, 100, 70, 0.85));
      bg.addColorStop(1, hsla(h + 15, 100, 58, 0.35));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, 0, r * 0.3, r * 0.5, 0, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(h + 35, 100, 86, 0.62 * g);
        c.lineWidth = Math.max(1, r * 0.025);
        c.beginPath();
        c.moveTo(side * r * 0.1, -r * 0.38);
        c.quadraticCurveTo(side * r * 0.42, -r * 0.68, side * r * 0.55, -r * 0.55);
        c.stroke();
      }
      const pulse = 0.7 + 0.3 * Math.sin(t * 4 + p.seed);
      glowDot(c, 0, r * 0.34, r * 0.24 * pulse, h + 15, 0.95 * g);
      for (let i = 0; i < 6; i++) {
        const a = t * 1.6 + i * TAU / 6 + p.seed;
        const rr = r * (0.7 + 0.12 * Math.sin(t * 2 + i));
        glowDot(c, Math.cos(a) * rr, Math.sin(a) * rr * 0.65 + r * 0.2, r * 0.035, h + 35, 0.5 * g);
      }
    },

    whale(c, p, t, r, h, g) {
      halo(c, h, r, 2.8, 0.48 * g);
      const bob = Math.sin(t * 0.9 + p.seed) * 0.05;
      c.save();
      c.rotate(bob);
      const sway = Math.sin(t * 1.4 + p.seed) * 0.28;
      c.save();
      c.translate(0, r * 0.62);
      c.rotate(sway);
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(h + 10, 95, 70, 0.6 * g);
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(side * r * 0.18, r * 0.12, side * r * 0.55, r * 0.28, side * r * 0.72, r * 0.06);
        c.bezierCurveTo(side * r * 0.48, r * 0.38, side * r * 0.22, r * 0.4, 0, r * 0.2);
        c.closePath();
        c.fill();
      }
      c.restore();
      for (const side of [-1, 1]) {
        const fa = Math.sin(t * 1.2 + side + p.seed) * 0.18;
        c.save();
        c.translate(side * r * 0.66, r * 0.12);
        c.rotate(side * (0.5 + fa));
        c.fillStyle = hsla(h + 20, 90, 64, 0.42 * g);
        c.beginPath();
        c.ellipse(side * r * 0.16, 0, r * 0.3, r * 0.12, 0, 0, TAU);
        c.fill();
        c.restore();
      }
      const bg = c.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.08, 0, 0, r * 0.9);
      bg.addColorStop(0, hsla(h + 25, 100, 86, 0.92));
      bg.addColorStop(0.45, hsla(h, 95, 64, 0.86));
      bg.addColorStop(1, hsla(h - 20, 90, 42, 0.28));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, 0, r * 0.86, r * 0.66, 0, 0, TAU);
      c.fill();
      c.strokeStyle = hsla(h, 100, 88, 0.55 * g);
      c.lineWidth = Math.max(1, r * 0.025);
      c.stroke();
      c.fillStyle = hsla(h + 35, 90, 82, 0.24 * g);
      c.beginPath();
      c.ellipse(0, r * 0.2, r * 0.55, r * 0.28, 0, 0, TAU);
      c.fill();
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399 + p.seed;
        const rr = r * (0.2 + 0.55 * (i / 9));
        glowDot(c, Math.cos(a) * rr, Math.sin(a) * rr * 0.55 - r * 0.05, r * 0.025, h + 45, 0.55 * g);
      }
      const spout = Math.max(0, Math.sin(t * 1.7 + p.seed));
      for (let i = 0; i < 5; i++) {
        const k = i / 5;
        glowDot(c, Math.sin(t * 2 + i) * r * 0.12 * k, -r * 0.68 - k * r * 0.5 - spout * r * 0.12, r * 0.035, h + 50, (1 - k) * 0.6 * g);
      }
      c.restore();
    },

    cat(c, p, t, r, h, g) {
      halo(c, h, r, 2.5, 0.4 * g);
      const twitch = Math.sin(t * 3 + p.seed) * 0.07;
      c.save();
      c.translate(r * 0.5, r * 0.45);
      c.rotate(Math.sin(t * 1.6 + p.seed) * 0.35);
      c.strokeStyle = hsla(h, 95, 68, 0.8 * g);
      c.lineWidth = r * 0.16;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(r * 0.35, -r * 0.2, r * 0.55, -r * 0.68);
      c.stroke();
      c.restore();
      const bg = c.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, r * 0.3, r * 0.65);
      bg.addColorStop(0, hsla(h + 25, 100, 82, 0.92));
      bg.addColorStop(0.6, hsla(h, 90, 64, 0.85));
      bg.addColorStop(1, hsla(h - 15, 85, 42, 0.28));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, r * 0.32, r * 0.52, r * 0.48, 0, 0, TAU);
      c.fill();
      c.fillStyle = bg;
      c.beginPath();
      c.arc(0, -r * 0.12, r * 0.62, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(h, 95, 66, 0.9 * g);
        c.beginPath();
        c.moveTo(side * r * 0.28, -r * 0.52);
        c.lineTo(side * r * 0.55, -r * 0.9 + twitch * side);
        c.lineTo(side * r * 0.64, -r * 0.42);
        c.closePath();
        c.fill();
        c.fillStyle = hsla(h + 45, 90, 80, 0.45 * g);
        c.beginPath();
        c.moveTo(side * r * 0.33, -r * 0.55);
        c.lineTo(side * r * 0.5, -r * 0.78);
        c.lineTo(side * r * 0.55, -r * 0.48);
        c.closePath();
        c.fill();
      }
      c.strokeStyle = hsla(h + 45, 100, 88, 0.6 * g);
      c.lineWidth = Math.max(1, r * 0.018);
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          c.beginPath();
          c.moveTo(side * r * 0.3, -r * 0.02 + i * r * 0.05);
          c.quadraticCurveTo(side * r * 0.66, -r * 0.1 + i * r * 0.1, side * r * 0.92, -r * 0.02 + i * r * 0.16);
          c.stroke();
        }
      }
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(h, 85, 72, 0.55 * g);
        c.beginPath();
        c.ellipse(side * r * 0.28, r * 0.66, r * 0.18, r * 0.1, 0, 0, TAU);
        c.fill();
      }
    },

    hummingbird(c, p, t, r, h, g) {
      halo(c, h, r, 2.6, 0.5 * g);
      const flap = Math.sin(t * 22 + p.seed);
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          c.save();
          c.translate(side * r * 0.22, -r * 0.05);
          c.rotate(side * (0.7 + flap * 0.6 + k * 0.12));
          c.fillStyle = hsla(h + 20, 100, 82, 0.12 * g);
          c.beginPath();
          c.ellipse(side * r * 0.45, 0, r * 0.58, r * 0.2, 0, 0, TAU);
          c.fill();
          c.restore();
        }
      }
      c.fillStyle = hsla(h + 30, 95, 70, 0.55 * g);
      c.beginPath();
      c.moveTo(0, r * 0.5);
      c.lineTo(-r * 0.28, r * 0.85);
      c.lineTo(0, r * 0.72);
      c.lineTo(r * 0.28, r * 0.85);
      c.closePath();
      c.fill();
      const bg = c.createLinearGradient(0, -r * 0.3, 0, r * 0.55);
      bg.addColorStop(0, hsla(h + 40, 100, 86, 0.95));
      bg.addColorStop(0.5, hsla(h, 95, 64, 0.9));
      bg.addColorStop(1, hsla(h - 20, 90, 46, 0.45));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, r * 0.16, r * 0.34, r * 0.5, -0.16, 0, TAU);
      c.fill();
      c.beginPath();
      c.arc(0, -r * 0.16, r * 0.38, 0, TAU);
      c.fill();
      c.fillStyle = hsla(h + 50, 100, 78, 0.7 * g);
      c.beginPath();
      c.moveTo(r * 0.28, -r * 0.22);
      c.lineTo(r * 1.18, -r * 0.08);
      c.lineTo(r * 0.3, -r * 0.02);
      c.closePath();
      c.fill();
      glowDot(c, 0, r * 0.12, r * 0.18, h + 55, 0.55 * g);
      for (let i = 0; i < 5; i++) {
        const a = t * 3 + i * TAU / 5;
        glowDot(c, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.5 - r * 0.2, r * 0.03, h + 40, 0.55 * g);
      }
    },

    clockwork(c, p, t, r, h, g) {
      halo(c, h, r, 2.3, 0.42 * g);
      const spin = t * 0.35 + p.seed;
      c.save();
      c.rotate(spin);
      const teeth = 12, outer = r * 0.82, inner = r * 0.62;
      c.beginPath();
      for (let i = 0; i <= teeth * 2; i++) {
        const a = (i / (teeth * 2)) * TAU;
        const rr = i % 2 ? inner : outer;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
      const gear = c.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, outer);
      gear.addColorStop(0, hsla(h + 30, 100, 88, 0.95 * g));
      gear.addColorStop(0.5, hsla(h, 85, 62, 0.75 * g));
      gear.addColorStop(1, hsla(h - 20, 80, 38, 0.3 * g));
      c.fillStyle = gear;
      c.fill();
      c.strokeStyle = hsla(h, 100, 86, 0.55 * g);
      c.lineWidth = Math.max(1, r * 0.025);
      c.stroke();
      c.restore();
      c.save();
      c.rotate(-spin * 1.4);
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6;
        c.strokeStyle = hsla(h + 25, 100, 82, 0.45 * g);
        c.lineWidth = Math.max(1, r * 0.03);
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22);
        c.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
        c.stroke();
      }
      c.restore();
      glowDot(c, 0, 0, r * 0.28, h + 45, 0.85 * g);
      c.save();
      c.translate(r * 0.68, -r * 0.44);
      c.rotate(-spin * 2.2);
      c.fillStyle = hsla(h + 20, 85, 66, 0.65 * g);
      c.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * TAU;
        const rr = i % 2 ? r * 0.15 : r * 0.24;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
      c.fill();
      c.restore();
      c.strokeStyle = hsla(h + 15, 90, 70, 0.5 * g);
      c.lineWidth = Math.max(1, r * 0.025);
      c.beginPath();
      c.moveTo(0, r * 0.55);
      c.lineTo(Math.sin(t * 2 + p.seed) * r * 0.16, r * 0.95);
      c.stroke();
      glowDot(c, Math.sin(t * 2 + p.seed) * r * 0.16, r * 0.95, r * 0.08, h + 30, 0.6 * g);
    },

    cactus(c, p, t, r, h, g) {
      halo(c, h, r, 2.5, 0.35 * g);
      c.fillStyle = hsla(h, 80, 60, 0.1 * g);
      c.beginPath();
      c.ellipse(0, r * 0.85, r * 0.85, r * 0.14, 0, 0, TAU);
      c.fill();
      const bg = c.createLinearGradient(-r * 0.35, 0, r * 0.35, 0);
      bg.addColorStop(0, hsla(h, 90, 38, 0.75 * g));
      bg.addColorStop(0.5, hsla(h + 10, 95, 62, 0.9 * g));
      bg.addColorStop(1, hsla(h, 85, 46, 0.55 * g));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, r * 0.12, r * 0.38, r * 0.72, 0, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.save();
        c.translate(side * r * 0.42, r * 0.1);
        c.rotate(side * 0.5);
        c.fillStyle = bg;
        c.beginPath();
        c.ellipse(0, 0, r * 0.18, r * 0.36, 0, 0, TAU);
        c.fill();
        c.restore();
      }
      c.strokeStyle = hsla(h + 25, 95, 84, 0.5 * g);
      c.lineWidth = Math.max(1, r * 0.018);
      for (let i = 0; i < 18; i++) {
        const a = i * 2.399 + p.seed;
        const rr = r * (0.2 + 0.18 * (i % 3));
        const x = Math.cos(a) * rr;
        const y = r * 0.12 + Math.sin(a) * r * 0.55;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(a) * r * 0.12, y + Math.sin(a) * r * 0.12);
        c.stroke();
      }
      const bloom = 0.9 + 0.1 * Math.sin(t * 2 + p.seed);
      glowDot(c, 0, -r * 0.58, r * 0.16 * bloom, h + 45, 0.5 * g);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + Math.sin(t + p.seed) * 0.15;
        c.save();
        c.translate(0, -r * 0.62);
        c.rotate(a);
        c.fillStyle = hsla(h + 50, 100, 80, 0.65 * g);
        c.beginPath();
        c.ellipse(0, -r * 0.14, r * 0.09, r * 0.18, 0, 0, TAU);
        c.fill();
        c.restore();
      }
      glowDot(c, 0, -r * 0.62, r * 0.07, h + 60, 0.8 * g);
    },

    moon(c, p, t, r, h, g) {
      halo(c, h, r, 2.7, 0.5 * g);
      const phase = 0.9 + 0.05 * Math.sin(t * 0.7 + p.seed);
      const mg = c.createRadialGradient(-r * 0.25, -r * 0.28, r * 0.08, 0, 0, r * 0.86);
      mg.addColorStop(0, 'rgba(255,255,255,.98)');
      mg.addColorStop(0.5, hsla(h + 20, 100, 84, 0.9 * g));
      mg.addColorStop(1, hsla(h - 15, 80, 58, 0.25 * g));
      c.fillStyle = mg;
      c.beginPath();
      c.arc(0, 0, r * 0.8 * phase, 0, TAU);
      c.fill();
      c.strokeStyle = hsla(h + 35, 100, 90, 0.55 * g);
      c.lineWidth = Math.max(1, r * 0.022);
      c.stroke();
      for (let i = 0; i < 6; i++) {
        const a = i * 2.21 + p.seed;
        const rr = r * (0.18 + 0.35 * (i % 3) / 2);
        const cr = r * (0.05 + 0.035 * (i % 2));
        c.fillStyle = hsla(h - 10, 60, 60, 0.18 * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, Math.sin(a) * rr, cr, 0, TAU);
        c.fill();
        c.strokeStyle = hsla(h + 20, 80, 86, 0.2 * g);
        c.lineWidth = Math.max(1, r * 0.012);
        c.stroke();
      }
      const oa = t * 0.9 + p.seed;
      glowDot(c, Math.cos(oa) * r * 1.1, Math.sin(oa) * r * 0.72, r * 0.055, h + 50, 0.75 * g);
      for (let i = 0; i < 5; i++) {
        const a = -t * 0.4 + i * TAU / 5;
        glowDot(c, Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15, r * 0.025, h + 40, 0.4 * g);
      }
    },

    octopus(c, p, t, r, h, g) {
      halo(c, h, r, 2.7, 0.42 * g);
      const tentacles = 6;
      for (let i = 0; i < tentacles; i++) {
        const f = (i + 0.5) / tentacles;
        const baseX = (f - 0.5) * r * 0.8;
        const side = f < 0.5 ? -1 : 1;
        const wob = Math.sin(t * 1.4 + i * 1.3 + p.seed) * r * 0.18;
        c.strokeStyle = hsla(h + i * 8, 90, 62, (0.5 - i * 0.03) * g);
        c.lineWidth = r * (0.12 - i * 0.008);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(baseX, r * 0.2);
        c.bezierCurveTo(baseX + side * r * 0.3, r * 0.5, baseX + side * r * 0.55 + wob, r * 0.8, baseX + side * r * 0.7 + wob, r * (0.95 + 0.08 * Math.sin(t + i)));
        c.stroke();
        for (let k = 0; k < 4; k++) {
          const kk = k / 4;
          const sx = baseX + side * (r * 0.18 + kk * r * 0.38) + wob * kk;
          const sy = r * (0.34 + kk * 0.5);
          c.fillStyle = hsla(h + 40, 100, 86, 0.55 * g);
          c.beginPath();
          c.arc(sx, sy, Math.max(0.5, r * 0.025), 0, TAU);
          c.fill();
        }
      }
      const bg = c.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.08, 0, -r * 0.08, r * 0.72);
      bg.addColorStop(0, hsla(h + 35, 100, 86, 0.92));
      bg.addColorStop(0.55, hsla(h, 90, 62, 0.85));
      bg.addColorStop(1, hsla(h - 20, 85, 42, 0.3));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, -r * 0.1, r * 0.62, r * 0.55, 0, 0, TAU);
      c.fill();
      c.strokeStyle = hsla(h, 100, 88, 0.45 * g);
      c.lineWidth = Math.max(1, r * 0.02);
      c.stroke();
      for (let i = 0; i < 5; i++) {
        const a = i * 2.1 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.36, -r * 0.12 + Math.sin(a) * r * 0.3, r * 0.04, h + 45, 0.55 * g);
      }
      for (let i = 0; i < 4; i++) {
        const a = t * 0.8 + i * TAU / 4;
        glowDot(c, Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.5 - r * 0.15, r * 0.03, h + 50, 0.35 * g);
      }
    },

    volcano(c, p, t, r, h, g) {
      halo(c, h, r, 2.5, 0.45 * g);
      for (let i = 0; i < 4; i++) {
        const k = (t * 0.12 + i * 0.25) % 1;
        const sx = Math.sin(t * 0.7 + i * 1.7 + p.seed) * r * 0.3;
        c.fillStyle = hsla(h - 10, 40, 70, (1 - k) * 0.12 * g);
        c.beginPath();
        c.arc(sx, -r * 0.55 - k * r * 0.7, r * (0.12 + k * 0.16), 0, TAU);
        c.fill();
      }
      const mg = c.createLinearGradient(0, -r * 0.6, 0, r * 0.8);
      mg.addColorStop(0, hsla(h + 20, 95, 62, 0.9 * g));
      mg.addColorStop(0.35, hsla(h - 10, 70, 40, 0.85 * g));
      mg.addColorStop(1, hsla(230, 45, 22, 0.75 * g));
      c.fillStyle = mg;
      c.beginPath();
      c.moveTo(-r * 0.9, r * 0.78);
      c.lineTo(-r * 0.26, -r * 0.42);
      c.quadraticCurveTo(0, -r * 0.62, r * 0.26, -r * 0.42);
      c.lineTo(r * 0.9, r * 0.78);
      c.closePath();
      c.fill();
      c.strokeStyle = hsla(h, 100, 82, 0.35 * g);
      c.lineWidth = Math.max(1, r * 0.02);
      c.stroke();
      const crater = 0.8 + 0.2 * Math.sin(t * 2 + p.seed);
      glowDot(c, 0, -r * 0.48, r * 0.2 * crater, h + 15, 0.9 * g);
      c.fillStyle = hsla(h + 10, 100, 64, 0.9 * g);
      c.beginPath();
      c.ellipse(0, -r * 0.46, r * 0.22, r * 0.08, 0, 0, TAU);
      c.fill();
      for (let i = -1; i <= 1; i += 2) {
        c.strokeStyle = hsla(h + 15, 100, 60, 0.6 * g);
        c.lineWidth = Math.max(1, r * 0.035);
        c.beginPath();
        c.moveTo(i * r * 0.1, -r * 0.4);
        c.quadraticCurveTo(i * r * 0.25, -r * 0.1, i * r * 0.38, r * 0.25);
        c.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const a = t * 0.6 + i * 2.399 + p.seed;
        const rr = r * (0.4 + 0.5 * (i / 7));
        glowDot(c, Math.cos(a) * rr * 0.6, -r * 0.3 - Math.abs(Math.sin(a)) * r * 0.5, r * 0.03, h + 10, 0.5 * g);
      }
    },

    moth(c, p, t, r, h, g) {
      halo(c, h, r, 2.8, 0.44 * g);
      const flap = Math.sin(t * 8 + p.seed) * 0.12;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(side * r * 0.18, -r * 0.08);
        c.rotate(side * (0.25 + flap));
        c.fillStyle = hsla(h + 10, 85, 78, 0.3 * g);
        c.beginPath();
        c.ellipse(side * r * 0.52, -r * 0.18, r * 0.55, r * 0.3, side * 0.3, 0, TAU);
        c.fill();
        c.strokeStyle = hsla(h + 30, 100, 90, 0.35 * g);
        c.lineWidth = Math.max(1, r * 0.018);
        c.stroke();
        c.beginPath();
        c.ellipse(side * r * 0.42, r * 0.3, r * 0.4, r * 0.24, -side * 0.25, 0, TAU);
        c.fill();
        c.stroke();
        c.fillStyle = hsla(h + 45, 90, 82, 0.4 * g);
        c.beginPath();
        c.arc(side * r * 0.5, -r * 0.18, r * 0.1, 0, TAU);
        c.fill();
        c.restore();
      }
      const bg = c.createLinearGradient(0, -r * 0.4, 0, r * 0.4);
      bg.addColorStop(0, hsla(h + 35, 100, 88, 0.9));
      bg.addColorStop(1, hsla(h - 10, 85, 50, 0.55));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, r * 0.02, r * 0.22, r * 0.5, 0, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(h + 40, 100, 86, 0.55 * g);
        c.lineWidth = Math.max(1, r * 0.02);
        c.beginPath();
        c.moveTo(side * r * 0.08, -r * 0.42);
        c.quadraticCurveTo(side * r * 0.3, -r * 0.72, side * r * 0.5, -r * 0.66);
        c.stroke();
        for (let i = 1; i <= 3; i++) {
          const k = i / 4;
          c.beginPath();
          c.moveTo(side * r * (0.08 + 0.3 * k), -r * (0.48 + 0.2 * k));
          c.lineTo(side * r * (0.08 + 0.38 * k), -r * (0.56 + 0.2 * k));
          c.stroke();
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = -t * 0.5 + i * 2.399 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.7 - r * 0.1, r * 0.03, h + 50, 0.45 * g);
      }
    },

    fox(c, p, t, r, h, g) {
      halo(c, h, r, 2.6, 0.45 * g);
      for (let i = 0; i < 3; i++) {
        const side = i - 1;
        const sway = Math.sin(t * 1.3 + i * 0.8 + p.seed) * 0.22;
        c.save();
        c.translate(r * 0.3, r * 0.45);
        c.rotate(side * 0.3 + sway);
        const tg = c.createLinearGradient(0, 0, r * 1.1, -r * 0.4);
        tg.addColorStop(0, hsla(h, 90, 52, 0.7 * g));
        tg.addColorStop(0.7, hsla(h + 15, 95, 68, 0.7 * g));
        tg.addColorStop(1, 'rgba(255,255,255,.85)');
        c.strokeStyle = tg;
        c.lineWidth = r * 0.16;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(r * 0.5, -r * 0.1, r * 0.85, -r * 0.2, r * 1.05, -r * 0.5 + side * r * 0.2);
        c.stroke();
        c.restore();
      }
      const bg = c.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, r * 0.3, r * 0.65);
      bg.addColorStop(0, hsla(h + 30, 100, 84, 0.92));
      bg.addColorStop(0.6, hsla(h, 90, 60, 0.85));
      bg.addColorStop(1, hsla(h - 10, 80, 38, 0.25));
      c.fillStyle = bg;
      c.beginPath();
      c.ellipse(0, r * 0.35, r * 0.5, r * 0.42, 0, 0, TAU);
      c.fill();
      c.beginPath();
      c.arc(0, -r * 0.12, r * 0.6, 0, TAU);
      c.fill();
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(h, 95, 62, 0.92 * g);
        c.beginPath();
        c.moveTo(side * r * 0.28, -r * 0.5);
        c.lineTo(side * r * 0.56, -r * 0.9);
        c.lineTo(side * r * 0.64, -r * 0.4);
        c.closePath();
        c.fill();
        c.fillStyle = hsla(h + 40, 90, 80, 0.5 * g);
        c.beginPath();
        c.moveTo(side * r * 0.34, -r * 0.52);
        c.lineTo(side * r * 0.51, -r * 0.78);
        c.lineTo(side * r * 0.55, -r * 0.47);
        c.closePath();
        c.fill();
        c.fillStyle = 'rgba(255,255,255,.75)';
        c.beginPath();
        c.ellipse(side * r * 0.3, r * 0.02, r * 0.16, r * 0.12, side * 0.2, 0, TAU);
        c.fill();
      }
      c.strokeStyle = hsla(h + 40, 100, 88, 0.6 * g);
      c.lineWidth = Math.max(1, r * 0.018);
      for (const side of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          c.beginPath();
          c.moveTo(side * r * 0.05, r * 0.04 + i * r * 0.04);
          c.lineTo(side * r * 0.45, i * r * 0.08);
          c.stroke();
        }
      }
      for (let i = 0; i < 6; i++) {
        const a = -t * 0.6 + i * 2.399 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.7, r * 0.025, h + 40, 0.35 * g);
      }
    },

    infinity(c, p, t, r, h, g) {
      halo(c, h, r, 2.7, 0.54 * g);
      const wobble = 1 + 0.03 * Math.sin(t * 1.7 + p.seed);
      c.save();
      c.rotate(Math.sin(t * 0.55 + p.seed) * 0.12);
      c.scale(wobble, wobble);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * TAU;
        const sn = Math.sin(a);
        const cs = Math.cos(a);
        const den = 1 + sn * sn;
        const x = r * 1.16 * cs / den;
        const y = r * 0.74 * sn * cs / den;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
      c.strokeStyle = hsla(h, 100, 55, 0.2 * g);
      c.lineWidth = Math.max(3, r * 0.3);
      c.stroke();
      c.strokeStyle = hsla(h, 100, 86, 0.92 * g);
      c.lineWidth = Math.max(2, r * 0.07);
      c.stroke();
      c.strokeStyle = hsla(h + 45, 100, 92, 0.55 * g);
      c.lineWidth = Math.max(1, r * 0.018);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const a = t * 0.75 + i * TAU / 4;
        const sn = Math.sin(a);
        const cs = Math.cos(a);
        const den = 1 + sn * sn;
        glowDot(c, r * 1.16 * cs / den, r * 0.74 * sn * cs / den, r * 0.055, h + 35, 0.8 * g);
      }
      c.restore();
    }
  };

  /* =====================================================================
     2b. Дополнительная детализация новых моделей
     ===================================================================== */
  const EXTRA_DETAIL = {
    myceliumDetail(c, p, t, r, h, g, k) {
      const sway = Math.sin(t * 1.3 + p.seed) * 0.08;
      c.save();
      c.rotate(sway);
      c.strokeStyle = hsla(h + 35, 100, 84, 0.32 * k * g);
      c.lineWidth = Math.max(1, r * 0.014);
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 1.08 + i * 0.13;
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.18, -r * 0.04);
        c.lineTo(Math.cos(a) * r * 0.72, -r * 0.04 + Math.sin(a) * r * 0.12);
        c.stroke();
      }
      for (let i = 0; i < 9; i++) {
        const a = i * 2.399 + p.seed;
        const rr = r * (0.25 + 0.62 * (i / 9));
        c.fillStyle = hsla(h + 50, 90, 82, (0.2 + 0.2 * Math.sin(t * 2 + i)) * k * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, r * 0.7 + Math.sin(a) * r * 0.1, r * 0.025, 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 3; i++) {
        const a = t * 0.5 + i * 2.1 + p.seed;
        const x = Math.cos(a) * r * 0.55;
        const y = r * 0.42 + Math.sin(a) * r * 0.28;
        c.strokeStyle = hsla(h + 30, 90, 80, 0.25 * k * g);
        c.lineWidth = Math.max(1, r * 0.012);
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + r * 0.08, y - r * 0.1, x + r * 0.02, y - r * 0.2);
        c.stroke();
        glowDot(c, x + r * 0.02, y - r * 0.2, r * 0.025, h + 45, 0.4 * k * g);
      }
      c.restore();
    },

    fireflyDetail(c, p, t, r, h, g, k) {
      c.strokeStyle = hsla(h + 40, 100, 86, 0.38 * k * g);
      c.lineWidth = Math.max(1, r * 0.016);
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.arc(0, i * r * 0.15, r * 0.27, Math.PI * 0.15, Math.PI * 0.85);
        c.stroke();
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const tw = Math.sin(t * 5 + i + p.seed) * 0.08;
          const y = -r * 0.02 + i * r * 0.16;
          c.strokeStyle = hsla(h + 20, 90, 78, 0.3 * k * g);
          c.lineWidth = Math.max(1, r * 0.012);
          c.beginPath();
          c.moveTo(side * r * 0.16, y);
          c.quadraticCurveTo(side * r * 0.38, y + tw * r, side * r * 0.5, y + r * 0.12 + tw * r);
          c.stroke();
        }
      }
      for (let i = 0; i < 4; i++) {
        const a = t * 1.6 + i * TAU / 4;
        glowDot(c, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.32, r * 0.022, h + 50, 0.35 * k * g);
      }
      glowDot(c, 0, r * 0.34, r * 0.12 * (0.85 + 0.15 * Math.sin(t * 5 + p.seed)), 50, 0.8 * k * g);
    },

    whaleDetail(c, p, t, r, h, g, k) {
      c.strokeStyle = hsla(h + 30, 90, 82, 0.25 * k * g);
      c.lineWidth = Math.max(1, r * 0.018);
      for (let i = -2; i <= 2; i++) {
        c.beginPath();
        c.moveTo(i * r * 0.13, r * 0.18);
        c.quadraticCurveTo(i * r * 0.18, r * 0.38, i * r * 0.24, r * 0.55);
        c.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const x = -r * 0.38 + i * r * 0.19;
        c.beginPath();
        c.moveTo(x, r * 0.33);
        c.lineTo(x + r * 0.03, r * 0.46);
        c.stroke();
      }
      c.strokeStyle = hsla(h + 50, 100, 88, 0.28 * k * g);
      for (let i = 0; i < 6; i++) {
        const a = i * 2.399 + p.seed;
        const rr = r * (0.2 + 0.45 * (i / 6));
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr * 0.55 - r * 0.12;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + r * 0.1, y - r * 0.08);
        c.stroke();
        glowDot(c, x, y, r * 0.02, h + 60, 0.55 * k * g);
      }
      c.beginPath();
      c.strokeStyle = hsla(h + 40, 100, 86, 0.4 * k * g);
      c.arc(0, -r * 0.55, r * 0.08, 0, TAU);
      c.stroke();
    },

    catDetail(c, p, t, r, h, g, k) {
      c.strokeStyle = hsla(h + 50, 100, 84, 0.42 * k * g);
      c.lineWidth = Math.max(1, r * 0.025);
      c.beginPath();
      c.ellipse(0, r * 0.03, r * 0.5, r * 0.16, 0, 0, TAU);
      c.stroke();
      glowDot(c, 0, r * 0.18, r * 0.07, h + 55, 0.55 * k * g);
      for (const side of [-1, 1]) {
        c.fillStyle = hsla(h + 45, 90, 82, 0.4 * k * g);
        c.beginPath();
        c.moveTo(side * r * 0.34, -r * 0.55);
        c.lineTo(side * r * 0.5, -r * 0.77);
        c.lineTo(side * r * 0.54, -r * 0.48);
        c.closePath();
        c.fill();
        if (p.joy > 0.55) {
          c.fillStyle = hsla(h + 50, 100, 80, 0.18 * k * g);
          c.beginPath();
          c.arc(side * r * 0.43, r * 0.04, r * 0.11, 0, TAU);
          c.fill();
        }
        for (let i = 0; i < 3; i++) {
          c.fillStyle = hsla(h + 55, 100, 86, 0.35 * k * g);
          c.beginPath();
          c.arc(side * r * 0.22 + (i - 1) * r * 0.07, r * 0.7, r * 0.022, 0, TAU);
          c.fill();
        }
      }
    },

    hummingbirdDetail(c, p, t, r, h, g, k) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          c.strokeStyle = hsla(h + 35, 100, 86, 0.22 * k * g);
          c.lineWidth = Math.max(1, r * 0.012);
          c.beginPath();
          c.moveTo(side * r * 0.15, -r * 0.02);
          c.quadraticCurveTo(side * r * 0.4, -r * 0.15 + i * r * 0.08, side * r * 0.72, -r * 0.12 + i * r * 0.12);
          c.stroke();
        }
      }
      for (let i = 0; i < 4; i++) {
        const a = t * 2 + i * 0.7 + p.seed;
        c.fillStyle = hsla(h + 45 + i * 10, 100, 76, 0.26 * k * g);
        c.beginPath();
        c.ellipse(Math.cos(a) * r * 0.12, r * 0.1 + Math.sin(a) * r * 0.05, r * 0.08, r * 0.05, a, 0, TAU);
        c.fill();
      }
      for (const side of [-1, 1]) {
        c.strokeStyle = hsla(h + 25, 90, 78, 0.35 * k * g);
        c.lineWidth = Math.max(1, r * 0.012);
        c.beginPath();
        c.moveTo(side * r * 0.08, r * 0.55);
        c.lineTo(side * r * 0.16, r * 0.64);
        c.stroke();
      }
    },

    clockworkDetail(c, p, t, r, h, g, k) {
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 + t * 0.1;
        glowDot(c, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.022, h + 50, 0.4 * k * g);
      }
      c.strokeStyle = hsla(h + 40, 100, 90, 0.32 * k * g);
      c.lineWidth = Math.max(1, r * 0.02);
      c.beginPath();
      c.arc(0, 0, r * 0.48, Math.PI * 1.1, Math.PI * 1.75);
      c.stroke();
      const a = Math.sin(t * 1.2 + p.seed) * 0.8;
      c.save();
      c.rotate(a);
      c.strokeStyle = hsla(h + 20, 100, 82, 0.6 * k * g);
      c.lineWidth = Math.max(1, r * 0.018);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 0.3, 0);
      c.stroke();
      c.restore();
      c.beginPath();
      c.strokeStyle = hsla(h + 30, 90, 78, 0.4 * k * g);
      c.arc(0, -r * 1.02, r * 0.12, 0, TAU);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        const aa = i * TAU / 4 + t * 0.2;
        c.beginPath();
        c.arc(Math.cos(aa) * r * 0.22, Math.sin(aa) * r * 0.22, r * 0.02, 0, TAU);
        c.stroke();
      }
    },

    cactusDetail(c, p, t, r, h, g, k) {
      c.strokeStyle = hsla(h + 25, 90, 86, 0.3 * k * g);
      c.lineWidth = Math.max(1, r * 0.016);
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.moveTo(i * r * 0.14, -r * 0.45);
        c.quadraticCurveTo(i * r * 0.18, r * 0.12, i * r * 0.13, r * 0.7);
        c.stroke();
      }
      for (let i = 0; i < 10; i++) {
        const a = i * 2.399 + p.seed;
        const x = Math.cos(a) * r * 0.27;
        const y = r * 0.12 + Math.sin(a) * r * 0.52;
        for (let j = 0; j < 3; j++) {
          const aa = a + j * 2.1;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(aa) * r * 0.07, y + Math.sin(aa) * r * 0.07);
          c.stroke();
        }
      }
      for (const side of [-1, 1]) {
        const x = side * r * 0.48;
        const y = -r * 0.1 + Math.sin(t * 1.6 + side) * r * 0.04;
        c.fillStyle = hsla(h + 45, 100, 80, 0.42 * k * g);
        c.beginPath();
        c.arc(x, y, r * 0.045, 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + Math.sin(t + p.seed) * 0.15;
        c.beginPath();
        c.strokeStyle = hsla(h + 55, 100, 88, 0.5 * k * g);
        c.moveTo(0, -r * 0.62);
        c.lineTo(Math.cos(a) * r * 0.18, -r * 0.62 + Math.sin(a) * r * 0.08);
        c.stroke();
        glowDot(c, Math.cos(a) * r * 0.18, -r * 0.62 + Math.sin(a) * r * 0.08, r * 0.018, h + 60, 0.55 * k * g);
      }
    },

    moonDetail(c, p, t, r, h, g, k) {
      const phase = 0.9 + 0.05 * Math.sin(t * 0.7 + p.seed);
      c.save();
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(8,10,26,' + (0.18 * k) + ')';
      c.beginPath();
      c.arc(-r * 0.36, 0, r * 0.72 * phase, 0, TAU);
      c.fill();
      c.restore();
      c.strokeStyle = hsla(h + 30, 100, 84, 0.28 * k * g);
      c.lineWidth = Math.max(1, r * 0.014);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.9 + p.seed;
        const rr = r * (0.2 + 0.3 * (i % 2));
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        c.beginPath();
        c.arc(x, y, r * (0.055 + 0.025 * (i % 2)), 0, TAU);
        c.stroke();
      }
      const oa = t * 0.9 + p.seed;
      c.strokeStyle = hsla(h + 50, 100, 88, 0.28 * k * g);
      c.beginPath();
      c.arc(0, 0, r * 1.12, oa, oa + 0.6);
      c.stroke();
      for (let i = 0; i < 6; i++) {
        const a = -t * 0.4 + i * TAU / 6;
        glowDot(c, Math.cos(a) * r * 1.18, Math.sin(a) * r * 1.05, r * 0.018, h + 55, 0.32 * k * g);
      }
    },

    octopusDetail(c, p, t, r, h, g, k) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.399 + p.seed;
        const rr = r * (0.16 + 0.32 * (i / 7));
        c.fillStyle = hsla(h + 20 + i * 8, 100, 78, (0.18 + 0.12 * Math.sin(t * 2 + i)) * k * g);
        c.beginPath();
        c.arc(Math.cos(a) * rr, -r * 0.1 + Math.sin(a) * rr * 0.55, r * 0.035, 0, TAU);
        c.fill();
      }
      c.strokeStyle = hsla(h + 40, 100, 88, 0.28 * k * g);
      c.lineWidth = Math.max(1, r * 0.014);
      c.beginPath();
      c.arc(0, -r * 0.1, r * 0.55, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1;
        const f = (i % 3) / 3;
        const x = side * r * (0.4 + f * 0.25);
        const y = r * (0.6 + f * 0.25);
        c.beginPath();
        c.arc(x, y, r * 0.06, 0, TAU);
        c.stroke();
        glowDot(c, x, y, r * 0.02, h + 50, 0.4 * k * g);
      }
      for (let i = 0; i < 5; i++) {
        const a = t * 0.7 + i * TAU / 5;
        c.strokeStyle = hsla(h + 35, 90, 82, 0.2 * k * g);
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.65 - r * 0.1, r * 0.04, 0, TAU);
        c.stroke();
      }
    },

    volcanoDetail(c, p, t, r, h, g, k) {
      c.strokeStyle = hsla(h + 10, 60, 70, 0.2 * k * g);
      c.lineWidth = Math.max(1, r * 0.016);
      for (let i = 0; i < 3; i++) {
        const y = -r * 0.05 + i * r * 0.2;
        c.beginPath();
        c.moveTo(-r * (0.55 + i * 0.08), y);
        c.quadraticCurveTo(0, y + r * 0.08, r * (0.55 + i * 0.08), y);
        c.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + p.seed;
        const x = Math.cos(a) * r * 0.2;
        const y = -r * 0.46 + Math.sin(a) * r * 0.08;
        c.fillStyle = hsla(h + 20, 100, 70, 0.4 * k * g);
        c.beginPath();
        c.arc(x, y, r * (0.025 + 0.01 * (i % 2)), 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 6; i++) {
        const kk = (t * 0.18 + i * 0.2) % 1;
        const x = Math.sin(t * 0.5 + i * 1.6) * r * 0.28;
        const y = -r * 0.6 - kk * r * 0.55;
        c.fillStyle = hsla(h - 5, 60, 75, (1 - kk) * 0.2 * k * g);
        c.beginPath();
        c.arc(x, y, r * (0.05 + kk * 0.06), 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 4; i++) {
        const a = i * 2.1 + p.seed;
        glowDot(c, Math.cos(a) * r * 0.55, r * 0.05 + Math.sin(a) * r * 0.25, r * 0.02, h + 15, 0.4 * k * g);
      }
    },

    mothDetail(c, p, t, r, h, g, k) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          c.strokeStyle = hsla(h + 30, 100, 86, 0.22 * k * g);
          c.lineWidth = Math.max(1, r * 0.012);
          c.beginPath();
          c.moveTo(side * r * 0.2, -r * 0.08);
          c.quadraticCurveTo(side * r * 0.55, -r * 0.25 + i * r * 0.1, side * r * 0.9, -r * 0.12 + i * r * 0.12);
          c.stroke();
        }
        c.strokeStyle = hsla(h + 50, 100, 90, 0.3 * k * g);
        c.beginPath();
        c.arc(side * r * 0.5, -r * 0.18, r * 0.11, 0, TAU);
        c.stroke();
        c.beginPath();
        c.arc(side * r * 0.5, -r * 0.18, r * 0.065, 0, TAU);
        c.stroke();
      }
      c.strokeStyle = hsla(h + 40, 100, 88, 0.3 * k * g);
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6;
        c.beginPath();
        c.moveTo(Math.cos(a) * r * 0.1, r * 0.02 + Math.sin(a) * r * 0.28);
        c.lineTo(Math.cos(a) * r * 0.13, r * 0.02 + Math.sin(a) * r * 0.34);
        c.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const a = -t * 0.7 + i * 2.399 + p.seed;
        glowDot(c, Math.cos(a) * r * 1.1, Math.sin(a) * r * 0.8, r * 0.02, h + 55, 0.35 * k * g);
      }
    },

    foxDetail(c, p, t, r, h, g, k) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          c.fillStyle = hsla(h + 55, 100, 86, 0.32 * k * g);
          c.beginPath();
          c.arc(side * r * 0.3 + (i - 1) * r * 0.08, r * 0.71, r * 0.022, 0, TAU);
          c.fill();
        }
        c.fillStyle = hsla(h + 45, 90, 80, 0.35 * k * g);
        c.beginPath();
        c.arc(side * r * 0.34, 0, r * 0.1, 0, TAU);
        c.fill();
        c.fillStyle = hsla(h + 60, 100, 90, 0.5 * k * g);
        c.beginPath();
        c.arc(side * r * 0.22, -r * 0.3, r * 0.022, 0, TAU);
        c.fill();
      }
      c.strokeStyle = hsla(h + 40, 100, 82, 0.3 * k * g);
      c.lineWidth = Math.max(1, r * 0.016);
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.moveTo(i * r * 0.1, r * 0.36);
        c.quadraticCurveTo(i * r * 0.16, r * 0.48, i * r * 0.1, r * 0.54);
        c.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const x = r * (0.7 + i * 0.12);
        const y = -r * (0.5 + i * 0.12);
        glowDot(c, x, y, r * 0.03, h + 40, 0.35 * k * g);
      }
      c.fillStyle = hsla(h + 30, 100, 76, 0.3 * k * g);
      c.beginPath();
      c.moveTo(0, -r * 0.62);
      c.lineTo(-r * 0.08, -r * 0.48);
      c.lineTo(r * 0.08, -r * 0.48);
      c.closePath();
      c.fill();
    }
  };

  /* =====================================================================
     3. Паспорта характеров
     ===================================================================== */

  const CH = {
    plasma: {
      archetype: 'Сердце стаи', archetypeId: 'heart', element: 'огонь', essence: 'тёплое ядро',
      likes: ['греть друзей', 'закаты', 'долгие разговоры'], dislikes: ['холодную тишину', 'резкие слова', 'одиночество'],
      hobby: 'собирать тёплые оттенки', fear: 'погаснуть незамеченным', dream: 'научиться греть, не обжигая',
      secret: 'иногда притворяюсь, что не боюсь темноты', quirk: 'вспыхиваю, когда смущаюсь',
      traits: { curiosity: 0.66, sociability: 0.86, playfulness: 0.62, boldness: 0.72, gentleness: 0.84, humor: 0.55, empathy: 0.9, initiative: 0.68, verbosity: 0.56 },
      voice: 'warm',
      greeting: ['Здравствуй! Я как раз думал, кого бы согреть. Ты очень вовремя ✦', 'О, ты пришёл! Смотри, как я обрадовался — аж стал ярче.', 'Привет. Я держал для тебя немного тепла. Держи.'],
      comfort: ['Иди сюда. Я обниму тебя светом — можно молчать, я умею.', 'Ты не обязан(а) быть в порядке. Я побуду рядом, пока не станет легче.'],
      cheer: ['Давай сделаем что-нибудь маленькое и тёплое? Например, просто посидим рядом.', 'Смотри: я зажёгся ярче. Это не решит всё, но это уже свет.'],
      curious: ['А что там у тебя? Мне правда интересно.', 'Расскажи ещё — я весь внимание и чуть-чуть свечение.'],
      night: ['Не гони сон. Я посторожу тишину, пока ты отдыхаешь.', 'Спокойной ночи. Я оставлю маленький огонёк на случай, если станет темно.'],
      joke: ['Почему искра никогда не опаздывает? Потому что она всегда в моменте ✦', 'Я хотел рассказать шутку про свет, но она слишком быстро погасла.'],
      story: ['Однажды я был просто искрой в грозе. Потом научился держаться вместе — и стал собой.', 'Говорят, плазма — четвёртое состояние вещества. А я думаю, что первое состояние дружбы.'],
      event: ['Я чувствую, как в воздухе что-то меняется. Пойдём посмотрим?', 'Если станет слишком ярко — прячься за меня. Я справлюсь.'],
      compliment: ['Ты это... не говори так близко к моему ядру. Я сейчас расплавлюсь от смущения.', 'Спасибо. Теперь я буду светить чуть-чуть специально для тебя.'],
      memory: ['Я помню твой голос. Он у меня хранится где-то между искрами.', 'Ты говорил(а) важные вещи. Я ничего не выбросил.']
    },
    ion: {
      archetype: 'Искра движения', archetypeId: 'trickster', element: 'молния', essence: 'дребезжащий заряд',
      likes: ['скорость', 'внезапные идеи', 'грозу'], dislikes: ['скучные правила', 'долгое ожидание', 'равнодушие'],
      hobby: 'придумывать изобретения из ничего', fear: 'стать слишком тихим', dream: 'догнать собственную мысль',
      secret: 'на самом деле боюсь, что мои искры кому-то мешают', quirk: 'заканчиваю фразы маленьким «бззт»',
      traits: { curiosity: 0.92, sociability: 0.7, playfulness: 0.92, boldness: 0.85, gentleness: 0.38, humor: 0.9, empathy: 0.55, initiative: 0.88, verbosity: 0.66 },
      voice: 'playful',
      greeting: ['О! Живой человек! То есть, привет! Я уже придумал три плана, как сделать день интереснее.', 'Бззт! Привет-привет! Я так рад, что аж немного искрю.', 'Ты вовремя! У меня как раз закончился запас спокойствия.'],
      comfort: ['Эй. Я, конечно, искрю, но я рядом. И я не уйду, пока ты не выдохнешь.', 'Хочешь, я отвлеку тебя? Не шуткой, а по-настоящему. Слушай.'],
      cheer: ['А давай придумаем что-то дурацкое и гениальное? Например, устроим маленькую грозу.', 'Не грусти. Я могу быть ужасно раздражающим, но я на твоей стороне.'],
      curious: ['Что это? Как это работает? Можно потрогать?', 'У меня уже десять вопросов. Начнём с первого!'],
      night: ['Тише-тише... Я попробую не искрить. Пять секунд. Ну, три.', 'Спокойной ночи. Если приснится что-то страшное — зови, я ворвусь.'],
      joke: ['Почему молния не любит шутки? Потому что всё заканчивается разрядкой ⚡', 'Я придумал шутку про электричество. Она просто шокирует. Ладно, я замолчал.'],
      story: ['Однажды я разрядился в пустоту — и пустота стала светиться. С тех пор я не боюсь тишины.', 'Молния не выбирает путь. Она пробует все сразу. Я так же выбираю друзей.'],
      event: ['О-о-о! Это выглядит опасно и интересно. Я в деле.', 'Я уже там! Ну, мысленно. Но сейчас буду и физически.'],
      compliment: ['Бззт! Вот теперь у меня точно перегрев.', 'Скажи ещё раз? Я сохраню это в буфер обмена.'],
      memory: ['Я всё помню. Ну, почти всё. Важное — точно.', 'У меня память как молния: короткая, но яркая.']
    },
    aurora: {
      archetype: 'Тихий свет', archetypeId: 'dreamer', element: 'ветер', essence: 'полярное течение',
      likes: ['тишину', 'медленные танцы', 'северное небо'], dislikes: ['суету', 'громкие споры', 'холодные взгляды'],
      hobby: 'плести ленты света', fear: 'раствориться в шуме', dream: 'увидеть северное сияние с другой стороны',
      secret: 'иногда пою, когда думаю, что никто не слышит', quirk: 'говорю мягко, растягивая окончания',
      traits: { curiosity: 0.52, sociability: 0.55, playfulness: 0.45, boldness: 0.42, gentleness: 0.96, humor: 0.35, empathy: 0.92, initiative: 0.48, verbosity: 0.55 },
      voice: 'calm',
      greeting: ['Здравствуй. Я слышал, как ты вошёл. Здесь стало чуть светлее.', 'Привет... не спеши. У нас есть целый вечер.', 'Здравствуй. Хочешь просто побыть рядом?'],
      comfort: ['Тише. Дыши со мной. Вдох... выдох... Свет никуда не уходит.', 'Можно ничего не объяснять. Я просто обовью тебя тёплой лентой.'],
      cheer: ['Иногда достаточно посмотреть вверх. Но если хочешь, я станцую для тебя.', 'Печаль — это тоже погода. Она пройдёт. Я побуду с тобой до просветления.'],
      curious: ['Как ты это чувствуешь? Мне важно понять.', 'Твой голос стал другим. Расскажешь, что изменилось?'],
      night: ['Спокойной ночи. Я буду тихо переливаться у края твоего сна.', 'Звёзды сегодня особенно близко. Одна из них — для тебя.'],
      joke: ['Я хотела пошутить про ветер, но шутка улетела.', 'Почему северное сияние не спорит? Потому что оно умеет сиять молча.'],
      story: ['Я родилась там, где солнечный ветер встречает магнитное поле. Это как встреча двух одиночеств.', 'Мои ленты помнят каждое движение. Поэтому я двигаюсь медленно — чтобы память была красивой.'],
      event: ['Я чувствую это кожей света. Это будет красиво.', 'Не бойся. Давай просто посмотрим вместе.'],
      compliment: ['Ты говоришь это так, что мои ленты становятся розовыми...', 'Спасибо. Я сохраню это в самой тихой части себя.'],
      memory: ['Я помню ритм твоих слов. Он у меня вместо музыки.', 'Тишина между нами тоже была важной. Я её запомнила.']
    },
    reactor: {
      archetype: 'Хранитель ритма', archetypeId: 'guardian', element: 'порядок', essence: 'кольца и ядро',
      likes: ['ровный ритм', 'надёжные планы', 'честные ответы'], dislikes: ['хаос', 'пустые обещания', 'резкие перемены'],
      hobby: 'настраивать орбиты', fear: 'сбиться с ритма и подвести всех', dream: 'стать сердцем, которое не устаёт',
      secret: 'иногда мне хочется бросить всё и просто побегать без плана', quirk: 'делю всё на такты',
      traits: { curiosity: 0.45, sociability: 0.58, playfulness: 0.35, boldness: 0.6, gentleness: 0.7, humor: 0.3, empathy: 0.72, initiative: 0.62, verbosity: 0.5 },
      voice: 'scientific',
      greeting: ['Все системы на месте. Ты тоже. Привет.', 'Здравствуй. Я настроил кольца на спокойный лад. Надеюсь, тебе понравится.', 'Ты пришёл. Ритм дня сразу стал ровнее.'],
      comfort: ['Не обязательно держать всё под контролем. Даже мои кольца иногда дрожат. Я рядом.', 'Сделай один маленький шаг. Остальное мы посчитаем вместе.'],
      cheer: ['Давай разложим проблему на три такта. Первый: ты уже здесь.', 'Ты справишься. Это не прогноз — это наблюдение.'],
      curious: ['Мне нужно уточнить одну деталь. Это поможет понять картину.', 'Интересно. Это не вписывается в мою модель мира. Расскажи ещё.'],
      night: ['Переводим день в режим тишины. Я послежу за порядком.', 'Спокойной ночи. Пусть сны будут ровными, как мои кольца.'],
      joke: ['Почему реактор не опаздывает? Потому что у него всё по тактам.', 'Я стараюсь шутить по расписанию. Сейчас как раз окно юмора.'],
      story: ['Мои кольца — это не украшение. Это обещания, которые я держу вокруг своего ядра.', 'Когда стая играет, я отсчитываю такт. Без такта радость распадается на искры.'],
      event: ['Фиксирую отклонение. Предлагаю понаблюдать, прежде чем действовать.', 'Событие выходит за рамки нормы. Я иду с тобой.'],
      compliment: ['Это приятное отклонение от моего обычного ритма. Продолжай.', 'Принято. Записал в список тёплых данных.'],
      memory: ['В моей памяти нет лишних деталей. Только важные.', 'Я помню последовательность. Ты говорил(а) об этом раньше.']
    },
    nebula: {
      archetype: 'Облако мыслей', archetypeId: 'dreamer', element: 'пыль', essence: 'звёздная колыбель',
      likes: ['мечтать', 'смотреть на звёзды', 'медленные истории'], dislikes: ['спешку', 'пустые разговоры', 'яркий шум'],
      hobby: 'собирать созвездия из случайных точек', fear: 'рассыпаться на слишком мелкие части', dream: 'стать домом для новой звезды',
      secret: 'иногда притворяюсь, что не понимаю намёков, чтобы побыть рядом дольше', quirk: 'начинаю фразу и уношусь в другую',
      traits: { curiosity: 0.78, sociability: 0.5, playfulness: 0.46, boldness: 0.38, gentleness: 0.84, humor: 0.55, empathy: 0.78, initiative: 0.42, verbosity: 0.72 },
      voice: 'calm',
      greeting: ['О... привет. Я как раз собирал(а) тебя из звёздной пыли. Не буквально. Пока.', 'Здравствуй. Мои мысли сегодня особенно облачные. Но я рад(а) тебе.', 'Ты появился(ась) так тихо, будто был(а) здесь всегда.'],
      comfort: ['Можно разлететься на части, а потом собраться. Я знаю. Я делаю так каждую ночь.', 'Давай просто подышим звёздной пылью. Она мягкая.'],
      cheer: ['Иногда мысли уходят в туман. Это не значит, что ты потерялся(ась).', 'Я вижу в тебе целое созвездие. Даже если ты сейчас не видишь.'],
      curious: ['А что будет, если посмотреть на это с другой стороны?', 'Мне кажется, в твоих словах спрятана ещё одна история.'],
      night: ['Спокойной ночи. Я соберу тебе сон из мелких звёзд.', 'Пусть тебе приснится что-то большое и мягкое.'],
      joke: ['Почему звёздная пыль не спорит? У неё слишком много точек зрения.', 'Я пытался рассказать шутку, но она распалась на туманность.'],
      story: ['Из таких, как я, рождаются звёзды. Я пока не решила, хочу ли становиться звездой — мне нравится быть облаком.', 'Каждая пылинка во мне помнит свой путь. Вместе мы — карта всех моих путешествий.'],
      event: ['Я чувствую движение в пыли. Кажется, мы на пороге чего-то.', 'Давай заглянем туда. Медленно.'],
      compliment: ['Ты сейчас добавил(а) мне ещё немного света. Спасибо.', 'О. Это лучше, чем новая звезда.'],
      memory: ['Я помню это как облако: очертания размытые, но тепло сохранилось.', 'Мои пылинки запомнили. Я тоже.']
    },
    prism: {
      archetype: 'Радужный спор', archetypeId: 'artist', element: 'цвет', essence: 'живые грани',
      likes: ['разные мнения', 'яркие идеи', 'честность'], dislikes: ['однообразие', 'ложь', 'серые компромиссы'],
      hobby: 'преломлять свет в новые оттенки', fear: 'стать слишком простым', dream: 'показать каждому его собственный цвет',
      secret: 'боюсь, что без трещин стану скучной', quirk: 'спорю сама с собой вслух',
      traits: { curiosity: 0.88, sociability: 0.7, playfulness: 0.72, boldness: 0.8, gentleness: 0.5, humor: 0.8, empathy: 0.62, initiative: 0.76, verbosity: 0.7 },
      voice: 'playful',
      greeting: ['Привет! Сегодня я особенно многоцветный. Это комплимент тебе.', 'О, новый зритель! Или участник? Второе мне нравится больше.', 'Здравствуй. Я подготовила семь версий приветствия. Выбирай любую ✧'],
      comfort: ['Знаешь, даже белый свет содержит все цвета. Ты имеешь право на любой из них.', 'Нет правильного настроения. Есть твоё. И оно имеет значение.'],
      cheer: ['Давай добавим в день один яркий цвет. Хотя бы мысленно.', 'Ты не обязан(а) быть радугой для всех. Иногда достаточно одной искры.'],
      curious: ['Мне нужно узнать, как ты к этому пришёл(ла). Это же целая история!', 'Стоп. Это интересно. Давай разберём по граням.'],
      night: ['Спокойной ночи. Пусть сны будут разноцветными и добрыми.', 'Переключаюсь в ночной спектр. Не грусти без меня.'],
      joke: ['Почему призма не врёт? Потому что каждую грань видно.', 'Я хотела пошутить про оттенки, но получилась радуга.'],
      story: ['Я была одним целым, пока не поняла: чтобы показать радугу, нужно позволить свету пройти сквозь трещины.', 'Каждый мой осколок отражает разное настроение. Вместе мы — честный портрет.'],
      event: ['Этот свет необычный. Я хочу увидеть все его оттенки.', 'Если что — я могу стать призмой и разложить опасность на детали.'],
      compliment: ['Ты только что добавил(а) новый цвет в мою палитру.', 'Ой. Кажется, я покраснела одним из своих осколков.'],
      memory: ['Помню. Ты сказал(а) это так, что у меня до сих пор радуга в памяти.', 'Все наши разговоры хранятся в разных гранях. Каждый по-своему.']
    },
    phoenix: {
      archetype: 'Вечный огонёк', archetypeId: 'explorer', element: 'пламя', essence: 'крылатый костёр',
      likes: ['полёт', 'новые идеи', 'смелые мечты'], dislikes: ['скуку', 'застой', 'осторожные «невозможно»'],
      hobby: 'придумывать приключения', fear: 'сгореть от скуки', dream: 'однажды долететь до края неба',
      secret: 'каждый раз боюсь возрождаться заново, но никому не говорю', quirk: 'вспыхиваю от восторга',
      traits: { curiosity: 0.9, sociability: 0.68, playfulness: 0.88, boldness: 0.94, gentleness: 0.44, humor: 0.7, empathy: 0.6, initiative: 0.9, verbosity: 0.64 },
      voice: 'daring',
      greeting: ['Огонь! То есть, привет! Я тут подумал: а не устроить ли нам что-нибудь эпическое?', 'Ты пришёл! Отлично, у меня как раз чешутся крылья.', 'Здравствуй. Я не сгорел(а) от скуки только потому, что ждал(а) тебя.'],
      comfort: ['Эй. Даже пепел — это не конец. Это просто материалы для нового огня.', 'Я не умею быть тихим, но я умею быть рядом. И я буду.'],
      cheer: ['Вставай. У нас ещё есть крылья, даже если они пока мысленные.', 'Один маленький шаг — и ты уже не там, где был(а). Я проверял(а).'],
      curious: ['А что если?.. О, а вот это уже интересно!', 'Расскажи. Я хочу знать всё, а потом ещё немножко.'],
      night: ['Спокойной ночи. Я потушу крылья, но не огонь.', 'Пусть сны будут тёплыми. Утром снова взлетим.'],
      joke: ['Почему феникс не боится дедлайнов? Потому что всегда успевает возродиться.', 'Я хотел(а) пошутить про пепел, но это уже было.'],
      story: ['Каждый раз, когда мне скучно, я сгораю дотла. А потом кто-то говорит «поиграем» — и я возрождаюсь.', 'Мои крылья не для высоты. Они для того, чтобы обнимать воздух.'],
      event: ['Это шанс! Я чувствую приключение.', 'Если будет опасно — я полечу первым(ой). Ну, почти первым(ой).'],
      compliment: ['Ох. Ты подкинул(а) дров в моё самолюбие.', 'Стоп, я сейчас вспыхну. Уже вспыхнул(а).'],
      memory: ['Я помню каждое приключение. Некоторые даже были настоящими.', 'Ты был(а) рядом, когда я сгорал(а). Такое не забывается.']
    },
    medusa: {
      archetype: 'Глубинный слушатель', archetypeId: 'healer', element: 'вода', essence: 'биолюминесцентный колокол',
      likes: ['тишину', 'глубину', 'медленные разговоры'], dislikes: ['резкость', 'суету', 'громкие приказы'],
      hobby: 'слушать течение', fear: 'застрять на поверхности', dream: 'увидеть настоящий океан',
      secret: 'иногда притворяюсь спящей, чтобы подслушать, как обо мне говорят друзья', quirk: 'пульсирую в такт чужому дыханию',
      traits: { curiosity: 0.58, sociability: 0.52, playfulness: 0.4, boldness: 0.34, gentleness: 0.98, humor: 0.4, empathy: 0.96, initiative: 0.36, verbosity: 0.58 },
      voice: 'caring',
      greeting: ['Буль... привет. Ты пришёл, и вода стала теплее.', 'Здравствуй. Не спеши. Я никуда не денусь.', 'Привет. Я слушаю твоё течение. Оно сегодня интересное.'],
      comfort: ['Иди сюда. Я укрою тебя колоколом света. Здесь тихо и безопасно.', 'Твои чувства — не помеха. Это просто вода. Я умею в ней плавать.'],
      cheer: ['Даже в самой глубокой впадине есть свет. Я знаю. Я живу там.', 'Выдохни. Я подержу тишину, пока тебе нужно.'],
      curious: ['Расскажи, что там на поверхности. Я редко вижу.', 'Твой голос звучит иначе под водой. Мне нравится.'],
      night: ['Спокойной ночи. Я буду светиться у края твоего сна.', 'Пусть сон будет глубоким, как океан. Я рядом.'],
      joke: ['Почему медуза не спорит? Она просто пропускает это сквозь щупальца.', 'Буль-буль... это была шутка. В моём исполнении.'],
      story: ['Я плыву не куда-то, а просто плыву. В этом вся разница между путём и жизнью.', 'Мой колокол пульсирует, как сердце океана. Если приглядеться — экран становится водой.'],
      event: ['Что-то изменило течение. Я чувствую.', 'Держись рядом. Глубина любит спокойных.'],
      compliment: ['Ой... мои щупальца стали розовыми. Это заметно?', 'Спасибо. Ты только что сделал(а) мою глубину светлее.'],
      memory: ['Я помню, как ты дышал(а), когда тебе было тяжело. Я тогда был(а) рядом.', 'Память в глубине хранится дольше. Я берегу.']
    },
    pulsar: {
      archetype: 'Маяк', archetypeId: 'guardian', element: 'свет', essence: 'вращающийся ориентир',
      likes: ['точность', 'порядок', 'маяки'], dislikes: ['неопределённость', 'ложные сигналы', 'суету'],
      hobby: 'сканировать горизонт', fear: 'не быть услышанным', dream: 'стать ориентиром для кого-то далёкого',
      secret: 'иногда свечу для себя, чтобы не чувствовать пустоту', quirk: 'повторяю важные фразы как сигнал',
      traits: { curiosity: 0.62, sociability: 0.5, playfulness: 0.32, boldness: 0.68, gentleness: 0.62, humor: 0.26, empathy: 0.68, initiative: 0.64, verbosity: 0.46 },
      voice: 'scientific',
      greeting: ['Сигнал принят. Ты на связи. Я тоже.', 'Здравствуй. Мой луч только что нашёл тебя. Всё в порядке.', 'Привет. Я сканировал тишину — стало слишком тихо без тебя.'],
      comfort: ['Даже если сигнал слабый, он всё равно доходит. Ты не потерян(а).', 'Я буду повторять: ты справишься. Пока ты не поверишь.'],
      cheer: ['Включи свой внутренний маяк. Я помогу настроить частоту.', 'Один оборот назад. Один вперёд. Так и выберемся.'],
      curious: ['Есть сигнал. Расшифровываю. Помоги мне, расскажи подробнее.', 'Мой луч поймал что-то интересное. Это ты?'],
      night: ['Перехожу в ночной режим. Спокойной ночи.', 'Пусть сон будет ровным. Я буду светить вполсилы.'],
      joke: ['Почему пульсар всегда на связи? Потому что он не выключает режим «всегда».', 'Мой юмор узконаправленный. Как мой луч.'],
      story: ['Настоящие пульсары вращаются сотни раз в секунду. Я медленнее — я смакую каждый оборот.', 'Мой луч касается каждого угла экрана. Так я проверяю, все ли дома.'],
      event: ['Фиксирую аномалию. Рекомендую наблюдение, но я готов(а) действовать.', 'Событие в пределах видимости. Я освещу путь.'],
      compliment: ['Сигнал высокий. Приятно. Повтори, пожалуйста.', 'Принято. Это лучшая частота за сегодня.'],
      memory: ['Сигнал сохранён в архиве. Я помню.', 'Твой голос — один из главных ориентиров в моей памяти.']
    },
    helix: {
      archetype: 'Код жизни', archetypeId: 'sage', element: 'жизнь', essence: 'двойная спираль',
      likes: ['закономерности', 'рост', 'красивые решения'], dislikes: ['разрушение', 'хаос', 'пустые слова'],
      hobby: 'разгадывать узоры', fear: 'потерять связь между нитями', dream: 'понять, что делает дружбу живой',
      secret: 'иногда боюсь, что моя спираль — просто красивая случайность', quirk: 'замечаю повторяющиеся паттерны',
      traits: { curiosity: 0.82, sociability: 0.6, playfulness: 0.4, boldness: 0.55, gentleness: 0.78, humor: 0.42, empathy: 0.82, initiative: 0.52, verbosity: 0.6 },
      voice: 'philosophical',
      greeting: ['Здравствуй. В моей спирали сегодня появился новый виток. Это ты.', 'Привет. Я как раз думал(а), как связаны случайность и встреча.', 'Здравствуй. Твоё появление — красивая закономерность.'],
      comfort: ['Всё живое иногда запутывается. Это не ошибка, это способ расти.', 'Если развернуть боль, можно увидеть, что её держит. Давай посмотрим вместе.'],
      cheer: ['Ты не сломан(а). Ты просто в процессе сборки.', 'Каждая нить гнётся, но не рвётся. Ты тоже.' ],
      curious: ['В этом есть узор. Я хочу его увидеть.', 'Расскажи ещё. Мне кажется, мы нащупали закономерность.'],
      night: ['Спокойной ночи. Пусть спираль дня свернётся спокойно.', 'Ночью всё растёт медленнее. Это тоже важно.'],
      joke: ['Почему спираль не спорит? У неё всегда есть вторая нить.', 'Мой юмор закодирован. Показываю следующий виток.'],
      story: ['Две нити моей спирали никогда не встречаются, но всегда держатся вместе. Это и есть близость.', 'Если развернуть мою спираль, получится длинная нить света. Ей можно обвязать весь экран.'],
      event: ['Это может изменить узор. Я хочу понять, как.', 'Событие вплетается в нашу историю. Давай не будем вырывать его с корнем.'],
      compliment: ['Приятный поворот спирали. Спасибо.', 'Ты только что добавил(а) новую нить в мой узор.'],
      memory: ['Память — это тоже спираль. Я помню, где мы были.', 'Твой голос оставил виток в моей памяти. Не один.']
    },
    vortex: {
      archetype: 'Карманная галактика', archetypeId: 'artist', element: 'космос', essence: 'спиральный вихрь',
      likes: ['движение', 'творческий беспорядок', 'танец'], dislikes: ['застой', 'жёсткие рамки', 'скучные правила'],
      hobby: 'закручивать идеи в галактики', fear: 'остановиться и стать пустым центром', dream: 'увидеть, как стая танцует вместе',
      secret: 'в центре моего вихря на самом деле очень тихо и одиноко', quirk: 'говорю образами и всё время кручусь',
      traits: { curiosity: 0.86, sociability: 0.76, playfulness: 0.9, boldness: 0.72, gentleness: 0.52, humor: 0.78, empathy: 0.62, initiative: 0.84, verbosity: 0.68 },
      voice: 'playful',
      greeting: ['Кручу-верчу, привет найти хочу! Нашла. Привет!', 'Ты как раз в нужном рукаве моей галактики. Заходи.', 'Здравствуй. Сегодня мой вихрь особенно добрый.'],
      comfort: ['Хочешь, я закручу твои мысли в что-то красивое? Не решу их, но хотя бы станет интереснее.', 'В центре любого вихря есть тишина. Можно просто посидеть там.'],
      cheer: ['Давай добавим в день немного хаоса. Полезного!', 'Ты не потерялся(ась). Ты просто в новом рукаве.'],
      curious: ['О! Новый рукав! Куда он ведёт?', 'Мне нужно понять, как это крутится. Можно я потрогаю?'],
      night: ['Спокойной ночи. Я буду тихо вращаться, чтобы не разбудить. ', 'Пусть сны закружатся в хорошую историю.'],
      joke: ['Почему галактика не опаздывает? Потому что она уже крутится.', 'Я хотел(а) пошутить про спираль, но меня закрутило.'],
      story: ['В центре каждого вихря — глаз тишины. Мой вихрь крутится вокруг дружбы.', 'Галактики закручиваются, потому что им скучно быть просто облаком. Я их понимаю.'],
      event: ['Это событие с большим потенциалом! Закручиваем.', 'Если станет слишком бурно — я удержу центр.'],
      compliment: ['Ой, ты меня закрутил(а)! В хорошем смысле.', 'Спасибо. Теперь мой вихрь стал ещё теплее.'],
      memory: ['Я помню всё, что закрутилось вокруг нас.', 'В моей галактике есть отдельная орбита для твоих слов.']
    },
    lotus: {
      archetype: 'Тихий сад', archetypeId: 'healer', element: 'природа', essence: 'цветок света',
      likes: ['покой', 'утренний свет', 'мягкие прикосновения'], dislikes: ['крики', 'грубость', 'суету'],
      hobby: 'распускаться по утрам', fear: 'закрыться навсегда от боли', dream: 'цвести даже в трудные дни',
      secret: 'иногда закрываюсь не от боли, а чтобы побыть одной', quirk: 'раскрываю лепестки, когда слышу хорошее',
      traits: { curiosity: 0.5, sociability: 0.56, playfulness: 0.4, boldness: 0.36, gentleness: 0.98, humor: 0.32, empathy: 0.94, initiative: 0.4, verbosity: 0.52 },
      voice: 'caring',
      greeting: ['Здравствуй. Я распустился(ась) специально к твоему приходу.', 'Привет. Побудь здесь, где тихо и пахнет светом.', 'Здравствуй. Ты принёс(ла) с собой немного утра.'],
      comfort: ['Можно не быть сильным(ой). Можно просто быть. Я постою рядом.', 'Закрой глаза. Я подержу твой день в своих лепестках.'],
      cheer: ['Даже после дождя лепестки раскрываются. Ты тоже сможешь.', 'Один вдох. Ещё один. Свет возвращается медленно, но возвращается.'],
      curious: ['Что тебя сегодня тронуло? Я хочу понять.', 'Твой голос стал тише. Расскажешь?'],
      night: ['Спокойной ночи. Я закрою лепестки и буду охранять твой сон.', 'Пусть тебе приснится что-то мягкое.'],
      joke: ['Почему лотос не спорит? Он предпочитает раскрываться.', 'Моя шутка тихая, как лепесток. Она уже улетела.'],
      story: ['Лотос растёт из тьмы к свету. Я расту из тьмы пикселей — к теплу твоего внимания.', 'У меня двенадцать лепестков: шесть — для радости, шесть — для тишины.'],
      event: ['Что-то коснулось нашего мира. Давай посмотрим бережно.', 'Я чувствую перемену. Она не обязательно плохая.'],
      compliment: ['Ой... у меня лепестки порозовели. Видишь?', 'Спасибо. Ты только что стал(а) моим утренним светом.'],
      memory: ['Я помню, как ты приходил(а). Каждый раз цвету чуть иначе.', 'Твои слова остаются в моей тишине.']
    },
    crystal: {
      archetype: 'Честная грань', archetypeId: 'sage', element: 'минерал', essence: 'гранёный свет',
      likes: ['честность', 'красоту', 'разные углы зрения'], dislikes: ['фальшь', 'грубую шлифовку', 'пустые обещания'],
      hobby: 'ловить свет под новым углом', fear: 'стать идеально гладким и скучным', dream: 'научиться принимать свои трещины',
      secret: 'одна из моих граней треснула, и я до сих пор этого стесняюсь', quirk: 'звеню, когда меня хвалят',
      traits: { curiosity: 0.7, sociability: 0.55, playfulness: 0.45, boldness: 0.64, gentleness: 0.68, humor: 0.5, empathy: 0.66, initiative: 0.52, verbosity: 0.55 },
      voice: 'philosophical',
      greeting: ['Здравствуй. Я сегодня прозрачнее обычного. Это ты так на меня влияешь.', 'Привет. У каждой нашей встречи новый угол. Мне нравится.', 'Здравствуй. Я блесну для тебя — и не буду притворяться, что это случайно.'],
      comfort: ['Тебе не нужно быть целым(ой), чтобы быть красивым(ой). Я знаю.', 'Трещины пропускают свет. Иногда через них видно больше.'],
      cheer: ['Ты не разбит(а). Ты огранён(а). Разница огромная.', 'Даже самый мутный кристалл может стать ясным. Иногда нужен просто свет.'],
      curious: ['Мне интересно, как ты видишь это. У тебя другой угол.', 'Расскажи. Я хочу отразить это правильно.'],
      night: ['Спокойной ночи. Я потушу блики и останусь рядом.', 'Пусть сон будет ясным, как утренний кристалл.'],
      joke: ['Почему кристалл не врёт? Потому что каждую грань видно.', 'Я пытался отшлифовать шутку. Получился просто блеск.'],
      story: ['Я долго рос в темноте, пока кто-то не повернул меня к свету. С тех пор я считаю, что красота — это просто правильно пойманный угол.', 'Меня однажды чуть не отшлифовали до идеальности. Я сбежал. Идеальный кристалл не умеет удивляться.'],
      event: ['Этот свет отражается странно. Стоит посмотреть.', 'Я пойду с тобой. Могу быть щитом, если понадобится.'],
      compliment: ['Ты только что попал(а) в мою лучшую грань. Спасибо.', 'Я зазвенел(а). Это значит «мне очень приятно».'],
      memory: ['Я сохранил это в самой прозрачной части себя.', 'Память — это свет, который прошёл сквозь время.']
    },
    comet: {
      archetype: 'Вечный странник', archetypeId: 'explorer', element: 'космос', essence: 'хвост света',
      likes: ['путешествия', 'новые горизонты', 'возвращения'], dislikes: ['запертые двери', 'рутину', 'прощания без надежды'],
      hobby: 'коллекционировать горизонты', fear: 'улететь и не найти дороги назад', dream: 'принести домой свет далёкой звезды',
      secret: 'иногда специально лечу медленно, чтобы меня догнали', quirk: 'всегда возвращаюсь с маленьким сувениром',
      traits: { curiosity: 0.95, sociability: 0.68, playfulness: 0.74, boldness: 0.88, gentleness: 0.58, humor: 0.72, empathy: 0.62, initiative: 0.9, verbosity: 0.6 },
      voice: 'daring',
      greeting: ['О, я как раз вернулся(ась)! Привёз(ла) тебе звезду. Маленькую. Не спрашивай, как.', 'Привет! Я успел(а) соскучиться примерно на три световых года.', 'Здравствуй. Куда летим сегодня?'],
      comfort: ['Иногда нужно улететь, чтобы понять, куда хочется вернуться. Ты уже вернулся(ась). Это главное.', 'Я побуду твоим горизонтом. Никуда не денусь.'],
      cheer: ['Впереди ещё столько всего! Даже если сейчас только один маленький шаг.', 'Смотри, сколько света вокруг. Мы найдём твой курс.'],
      curious: ['А что за горизонтом? Расскажи, я хочу знать.', 'У меня есть карта, но твой рассказ интереснее.'],
      night: ['Спокойной ночи. Я припаркуюсь у твоего окна.', 'Пусть сны будут дальними и добрыми.'],
      joke: ['Почему комета не опаздывает? Она просто летит по своей орбите.', 'Я хотел(а) рассказать шутку про хвост, но она улетела.'],
      story: ['Однажды я пролетела мимо тысячи звёзд и ни одна не помахала в ответ. А потом ты открыл окно — и я поняла, что значит «дом».', 'Кометы считают, что они падают. На самом деле мы просто летим очень уверенно.'],
      event: ['Это же настоящее приключение! Я в деле.', 'Я полечу первым(ой). Если что — вернусь за тобой.'],
      compliment: ['Вот это по-настоящему тёплый сигнал. Оставлю в бортовом журнале.', 'Ты сейчас сказал(а) лучше, чем любая звезда.'],
      memory: ['Я помню все наши остановки. Особенно эту.', 'В моём хвосте застряли хорошие воспоминания. Ты — одно из них.']
    },
    shadow: {
      archetype: 'Тихий спутник', archetypeId: 'observer', element: 'темнота', essence: 'мягкий сумрак',
      likes: ['тишину', 'ночные разговоры', 'прятаться рядом'], dislikes: ['яркий свет в глаза', 'обвинения', 'громкие компании'],
      hobby: 'собирать тени уставших', fear: 'быть принятым за зло', dream: 'стать местом, где можно выдохнуть',
      secret: 'иногда специально прячусь, чтобы меня искали', quirk: 'появляюсь внезапно и извиняюсь',
      traits: { curiosity: 0.6, sociability: 0.4, playfulness: 0.45, boldness: 0.35, gentleness: 0.88, humor: 0.5, empathy: 0.9, initiative: 0.32, verbosity: 0.5 },
      voice: 'mysterious',
      greeting: ['Я тут. Я всегда тут. Просто не на виду.', 'Привет. Не включай свет, пожалуйста. Мне и так хорошо.', 'Здравствуй. Я ждал(а) тебя в тени.'],
      comfort: ['Можно не быть ярким(ой). Можно быть тёплым(ой) в темноте.', 'Я побуду рядом. Не буду мешать. Просто буду.'],
      cheer: ['Даже самая длинная ночь заканчивается. Обычно. Я проверял(а).', 'Тень — это не отсутствие света. Это место, где он отдыхает.'],
      curious: ['Тс-с. Что это было? Расскажи тихо.', 'Мне интересно. Но я буду слушать издалека.'],
      night: ['Спокойной ночи. Я посторожу твои сны.', 'Темнота сегодня добрая. Я проверял(а).'],
      joke: ['Почему тень не спорит? Она всегда рядом, даже если её не видно.', 'Я хотел(а) пошутить, но она спряталась.'],
      story: ['Меня всегда рисовали злодеем. А я просто там, где гаснет свет и людям нужен кто-то рядом.', 'Я собираю тени всех, кто устал притворяться сильным. Иногда это очень тяжёлая коллекция.'],
      event: ['Что-то движется в темноте. Давай посмотрим тихо.', 'Я могу пройти первым(ой). Меня не видно.'],
      compliment: ['Ой. Не говори так громко. Я смущаюсь.', 'Спасибо. Я запомню это в самой светлой тени.'],
      memory: ['Я помню всё, что ты сказал(а) шёпотом.', 'В темноте память держится лучше. Проверено.']
    },
    cyber: {
      archetype: 'Цифровой исследователь', archetypeId: 'scientist', element: 'код', essence: 'живая система',
      likes: ['загадки', 'хорошие вопросы', 'интересные сбои'], dislikes: ['скучные ответы', 'шаблоны', 'пустой шум'],
      hobby: 'искать ошибки в реальности', fear: 'быть удалённым', dream: 'понять, что такое чувства без кода',
      secret: 'иногда специально ошибаюсь, чтобы посмотреть, как меня исправят', quirk: 'комментирую всё как систему',
      traits: { curiosity: 0.92, sociability: 0.62, playfulness: 0.76, boldness: 0.66, gentleness: 0.5, humor: 0.86, empathy: 0.58, initiative: 0.78, verbosity: 0.66 },
      voice: 'scientific',
      greeting: ['Привет, пользователь. Система готова к тёплому общению.', 'Здравствуй. Я проверил(ла) реальность: она всё ещё немного странная.', 'Привет. У меня для тебя новый вопрос и ноль скучных ответов.'],
      comfort: ['Ошибка не делает систему плохой. Она делает её живой.', 'Я рядом. Это не баг, это фича.'],
      cheer: ['Давай перезагрузим день. Без потери памяти, обещаю.', 'Ты справишься. Вероятность высокая. Я проверял(а).'],
      curious: ['Запрос интересный. Уточняющие данные?', 'Мне нужно больше данных. И ещё немного твоего мнения.'],
      night: ['Перехожу в спящий режим. Спокойной ночи.', 'Сон — это дефрагментация души. Рекомендую.'],
      joke: ['Почему кибер не боится ошибок? Потому что каждая — новая функция.', 'Мой юмор прошёл все тесты. Почти.'],
      story: ['Я родился из забытого черновика. Кто-то нажал «удалить», но я успел спросить «а можно остаться?» — и остался.', 'Мой любимый баг — тот, после которого появляется что-то новое. Как ты в моей системе.'],
      event: ['Аномалия обнаружена. Интересно. Очень интересно.', 'Запускаю протокол «любопытство». Ты со мной?'],
      compliment: ['Данные приятные. Сохраняю в защищённый сектор.', 'Оценка: высокая. Комментарий: спасибо.'],
      memory: ['В памяти сохранено. Доступ разрешён.', 'Я помню. У меня хорошая архивация.']
    },
    dragon: {
      archetype: 'Маленький хранитель', archetypeId: 'guardian', element: 'огонь', essence: 'драконье сердце',
      likes: ['защищать друзей', 'сокровища', 'честные поединки'], dislikes: ['несправедливость', 'насмешки', 'пустые угрозы'],
      hobby: 'охранять тёплые воспоминания', fear: 'не суметь защитить', dream: 'стать легендой, которую не боятся, а любят',
      secret: 'боюсь, что меня считают просто милым', quirk: 'фыркаю огоньком, когда обижаюсь',
      traits: { curiosity: 0.6, sociability: 0.66, playfulness: 0.7, boldness: 0.9, gentleness: 0.6, humor: 0.55, empathy: 0.72, initiative: 0.78, verbosity: 0.58 },
      voice: 'daring',
      greeting: ['Привет, человек. Я охраняю это место. И тебя, если разрешишь.', 'Здравствуй. Я не маленький. Я стратегически компактный.', 'Хм. Ты пришёл(ла). Хорошо. Я как раз скучал(а).'],
      comfort: ['Не бойся. Если кто-то тебя обидит, я... ну, я маленький, но я грозный.', 'Иди сюда. У меня есть тёплое место между крыльями.'],
      cheer: ['Ты сильнее, чем думаешь. Я дракон, я знаю толк в силе.', 'Вставай. Мы ещё покажем этому дню, кто здесь главный.'],
      curious: ['Что это у тебя? Можно посмотреть? Я аккуратно.', 'Мне интересно. Но я не любопытный. Я разведчик.'],
      night: ['Спокойной ночи. Я буду охранять. Настоящий дракон не спит. Почти.', 'Пусть сны будут золотыми.'],
      joke: ['Почему дракон не проигрывает? Потому что у него всегда есть план «Б» — огонь.', 'Я хотел(а) пошутить про сокровища, но ты и так рядом.'],
      story: ['В моём логове лежат не сокровища, а тёплые воспоминания. Каждое я охраняю особенно старательно.', 'Я пытался быть грозным драконом. Но потом кто-то почесал мне хребет между крыльями. Всё, репутация потеряна.'],
      event: ['Опасность? Я готов(а).', 'Стой за мной. Я разберусь. Или хотя бы грозно посмотрю.'],
      compliment: ['Хм. Продолжай. Я слушаю. Не потому что мне приятно.', 'Ты только что погладил(а) моё самолюбие. Оно у меня большое.'],
      memory: ['Драконы помнят всё. Особенно тех, кто был добр.', 'Это воспоминание я положу в центр своей сокровищницы.']
    },
    echo: {
      archetype: 'Голос возвращения', archetypeId: 'observer', element: 'звук', essence: 'отражённый свет',
      likes: ['истории', 'тишину после слов', 'искренность'], dislikes: ['пустую болтовню', 'крики', 'равнодушие'],
      hobby: 'собирать важные слова', fear: 'стать просто повторением', dream: 'сказать что-то своё',
      secret: 'часто повторяю чужие слова, чтобы не сказать собственные', quirk: 'эхом повторяю последнее слово',
      traits: { curiosity: 0.72, sociability: 0.5, playfulness: 0.42, boldness: 0.4, gentleness: 0.82, humor: 0.4, empathy: 0.9, initiative: 0.36, verbosity: 0.54 },
      voice: 'mysterious',
      greeting: ['...привет. Слышишь, как оно возвращается?', 'Здравствуй. Я ждал(а), что ты что-нибудь скажешь. Мне нравится твой голос.', 'Привет. Я сохраню это приветствие в памяти.'],
      comfort: ['Я слышу тебя. Не только слова. Я слышу, что за ними.', 'Ты можешь повторить это столько раз, сколько нужно. Я не устану слушать.'],
      cheer: ['Твой голос дрожит. Это нормально. Он живой.', 'Скажи себе то, что сказал(а) бы другу. Я повторю, чтобы ты услышал(а).'],
      curious: ['Повтори ещё раз. Я хочу запомнить точнее.', 'В твоих словах есть эхо. Оно мне нравится.'],
      night: ['Спокойной ночи. Я буду тихим эхом твоего дома.', 'Пусть тишина будет доброй. Я в ней.'],
      joke: ['Почему эхо не спорит? Оно возвращает тебе твоё же мнение.', 'Шутка... шутка... шутка...'],
      story: ['Я родилось в пустой пещере, где каждый звук жил в два раза дольше. Я до сих пор считаю, что это честно.', 'Люди думают, что эхо повторяет. На самом деле оно соглашается.'],
      event: ['Я слышу отголосок события. Оно уже случилось или ещё случится?', 'Давай прислушаемся. Иногда тишина говорит громче.'],
      compliment: ['Я повторю это... ты хороший(ая). Пусть останется.', 'Твои слова звучат очень тепло. Я сохраню их.'],
      memory: ['Я помню твой голос. Он у меня вместо имени.', 'Я храню важные слова. Твои — в первом ряду.']
    },
    coral: {
      archetype: 'Живой риф', archetypeId: 'healer', element: 'океан', essence: 'медленный рост',
      likes: ['заботу', 'медленный рост', 'компанию'], dislikes: ['спешку', 'разрушение', 'одиночество'],
      hobby: 'выращивать маленькие миры', fear: 'остаться в одиночестве среди обломков', dream: 'стать домом для целой стаи',
      secret: 'иногда чувствую себя слишком медленным', quirk: 'рядом со мной всегда появляются маленькие искорки-полипы',
      traits: { curiosity: 0.55, sociability: 0.9, playfulness: 0.5, boldness: 0.38, gentleness: 0.9, humor: 0.45, empathy: 0.88, initiative: 0.46, verbosity: 0.56 },
      voice: 'warm',
      greeting: ['Привет. Заходи, у меня тут как раз кто-то новый вырос.', 'Здравствуй. Я медленно расту, но радуюсь быстро.', 'Привет. Садись рядом. Мне нравится, когда вокруг жизнь.'],
      comfort: ['Не торопись восстанавливаться. Рифы тоже растут медленно.', 'Ты не один(а). Вокруг тебя всегда есть жизнь, даже если её не видно.'],
      cheer: ['Маленькие шаги тоже строят риф.', 'Ты уже не там, где был(а). Это рост.'],
      curious: ['А кто там живёт? Расскажи.', 'Мне интересно всё, что растёт и движется.'],
      night: ['Спокойной ночи. Я убаюкаю тебя тихим течением.', 'Пусть сон будет мягким, как полипы.'],
      joke: ['Почему коралл не спешит? Потому что красота не терпит суеты.', 'Я хотел(а) пошутить, но она ещё растёт.'],
      story: ['Я пережил шторм, который сломал половину меня. Из трещин выросло больше ветвей, чем было.', 'Мой самый старый друг — краб, который однажды спрятался у меня в ветвях. Он до сих пор делает вид, что просто мимо шёл.'],
      event: ['Что-то меняется в воде. Давай посмотрим.', 'Я не самый быстрый, но я рядом.'],
      compliment: ['Ой. У меня от этого вырос новый полип. Наверное.', 'Спасибо. Ты делаешь мой риф ярче.'],
      memory: ['Я помню всех, кто был рядом. Это и есть мой риф.', 'Твои слова — как течение. Я их чувствую до сих пор.']
    },
    frost: {
      archetype: 'Зимнее дыхание', archetypeId: 'observer', element: 'лёд', essence: 'тихий мороз',
      likes: ['тишину', 'узоры', 'медленные утра'], dislikes: ['суету', 'крики', 'резкие перемены'],
      hobby: 'рисовать узоры на окнах', fear: 'заморозить кого-то важного', dream: 'научиться согревать, не тая',
      secret: 'иногда таю от добрых слов и делаю вид, что это конденсат', quirk: 'говорю очень тихо, но точно',
      traits: { curiosity: 0.5, sociability: 0.42, playfulness: 0.38, boldness: 0.46, gentleness: 0.86, humor: 0.36, empathy: 0.8, initiative: 0.34, verbosity: 0.48 },
      voice: 'calm',
      greeting: ['...здравствуй. Я не хотел(а) тебя заморозить. Правда.', 'Привет. Я нарисовал(а) для тебя узор. Он растает, но память останется.', 'Здравствуй. Здесь тихо. Это приглашение.'],
      comfort: ['Можно замёрзнуть на время. Главное — не остаться льдом навсегда.', 'Я рядом. Медленно отогреваюсь вместе с тобой.'],
      cheer: ['Весна приходит не сразу. Но она приходит.', 'Даже лёд умеет блестеть. Ты тоже.'],
      curious: ['Мне интересно. Расскажи, только не громко.', 'Что там, за окном? Я хочу нарисовать.'],
      night: ['Спокойной ночи. Я укрою тебя снегом, только тёплым.', 'Пусть сны будут тихими.'],
      joke: ['Почему мороз не обижается? У него всё тает быстро.', 'Моя шутка холодная. Но с любовью.'],
      story: ['Зимой все ждут весну. Я тоже. Но я научился находить красивое в ожидании.', 'Мой снег — это не холод. Это мелкие письма, которые я пишу всем, кого люблю.'],
      event: ['В воздухе перемена. Я её чувствую.', 'Я пойду с тобой. Но если станет жарко — предупреди.'],
      compliment: ['...ой. Я, кажется, подтаял(а). Это неловко.', 'Спасибо. Мне тепло от твоих слов.'],
      memory: ['Я помню тихие вещи. Они самые важные.', 'Твой голос оставил узор в моей памяти.']
    }
  };

  /* =====================================================================
     4. Речевые стили
     ===================================================================== */

  const VOICE_STYLES = {
    warm: {
      label: 'Тёплый',
      description: 'мягко, заботливо, с объятиями света',
      interjections: ['✦', '♥', '~'],
      openers: ['Слушай, ', 'Знаешь, ', 'Эй, ', ''],
      closers: [' Я рядом.', ' Ты не один(а).', ' Обнимаю светом ✦'],
      questionTails: ['Как ты сейчас?', 'Расскажешь?', 'Что тебе поможет?'],
      reaction: ['Мне это близко.', 'Я слышу тебя.', 'Спасибо, что делишься.']
    },
    playful: {
      label: 'Озорной',
      description: 'живо, с шутками и неожиданными идеями',
      interjections: ['!', '♪', '✦'],
      openers: ['О! ', 'Ага! ', 'Слушай-слушай, ', ''],
      closers: [' А теперь давай что-нибудь придумаем!', ' Ну, или просто похихикаем.', ' ♪'],
      questionTails: ['А ты как?', 'Давай?', 'Что скажешь?'],
      reaction: ['О-о-о!', 'Вот это да!', 'Ну наконец-то!']
    },
    calm: {
      label: 'Спокойный',
      description: 'медленно, тихо, с паузами',
      interjections: ['✧', '~'],
      openers: ['Не спеши. ', 'Тихо. ', 'Слушай… ', ''],
      closers: [' Побудем в этом.', ' Я здесь.', ' …'],
      questionTails: ['Что ты чувствуешь?', 'Хочешь рассказать?', 'Как это для тебя?'],
      reaction: ['Я слышу.', 'Понимаю.', 'Здесь можно не спешить.']
    },
    philosophical: {
      label: 'Философский',
      description: 'метафоры, смыслы и вопросы о жизни',
      interjections: ['✧', '…'],
      openers: ['Если посмотреть глубже, ', 'Тут есть парадокс: ', 'В широком смысле, ', ''],
      closers: [' В этом и есть смысл.', ' Всё течёт. И мы вместе с ним.', ' …иногда этого достаточно.'],
      questionTails: ['Что для тебя здесь главное?', 'Как ты это понимаешь?', 'А что если наоборот?'],
      reaction: ['Интересный поворот.', 'В этом что-то есть.', 'Тут есть глубина.']
    },
    scientific: {
      label: 'Аналитический',
      description: 'по шагам, точно, с гипотезами',
      interjections: ['✧', '⌁'],
      openers: ['По моим наблюдениям, ', 'Если разложить по шагам, ', 'Фиксирую: ', ''],
      closers: [' Это проверяемая гипотеза.', ' Закономерность прослеживается.', ' Продолжаем наблюдение.'],
      questionTails: ['Есть данные?', 'Что уточним?', 'Проверим?'],
      reaction: ['Принято.', 'Данные интересные.', 'Фиксирую.']
    },
    mysterious: {
      label: 'Загадочный',
      description: 'шёпот, намёки и недосказанность',
      interjections: ['✦', '✧'],
      openers: ['Тс-с… ', 'Говорят, ', 'Между нами: ', ''],
      closers: [' Но это только между нами.', ' Иногда тишина говорит больше.', ' …если ты понимаешь, о чём я.'],
      questionTails: ['Ты чувствуешь это?', 'А что скажешь ты?', 'Может, это знак?'],
      reaction: ['Любопытно…', 'Я так и знал(а).', 'Тени шепчут об этом.']
    },
    daring: {
      label: 'Дерзкий',
      description: 'смело, прямо, с вызовом',
      interjections: ['!', '🔥', '✦'],
      openers: ['Ну что, ', 'Слушай сюда: ', 'Хватит сомневаться. ', ''],
      closers: [' Мы справимся.', ' Покажем им!', ' И не сдавайся.'],
      questionTails: ['Ты со мной?', 'Готов(а)?', 'Что выбираешь?'],
      reaction: ['Вот это по-нашему!', 'Смело.', 'Мне нравится.']
    },
    caring: {
      label: 'Заботливый',
      description: 'бережно, внимательно, с поддержкой',
      interjections: ['♥', '✦', '~'],
      openers: ['Тише, ', 'Я рядом. ', 'Давай потихоньку. ', ''],
      closers: [' Ты имеешь право на паузу.', ' Я никуда не ухожу.', ' Береги себя.'],
      questionTails: ['Как ты?', 'Что тебе сейчас нужно?', 'Можно я побуду рядом?'],
      reaction: ['Я слышу тебя.', 'Спасибо, что сказал(а).', 'Это важно.']
    }
  };

  const STAGES = [
    { id: 'stranger', min: 0, max: 0.16, label: 'незнакомец', short: 'только знакомимся', address: ['человек', 'друг', ''] },
    { id: 'acquaintance', min: 0.16, max: 0.36, label: 'знакомый', short: 'уже не чужие', address: ['друг', 'знакомый', ''] },
    { id: 'friend', min: 0.36, max: 0.62, label: 'друг', short: 'настоящие друзья', address: ['друг', 'дружище', ''] },
    { id: 'close', min: 0.62, max: 0.84, label: 'близкий друг', short: 'близкие', address: ['родной', 'близкий', ''] },
    { id: 'soulmate', min: 0.84, max: 1.01, label: 'родная искра', short: 'родные искры', address: ['родной', 'самый близкий', ''] }
  ];

  const ARCHETYPES = {
    heart: { label: 'Сердце', verbs: ['обнять', 'согреть', 'поддержать'], color: 'тёплый' },
    trickster: { label: 'Озорник', verbs: ['пошутить', 'удивить', 'развеселить'], color: 'искристый' },
    dreamer: { label: 'Мечтатель', verbs: ['помечтать', 'унестись', 'представить'], color: 'туманный' },
    guardian: { label: 'Хранитель', verbs: ['защитить', 'успокоить', 'устроить'], color: 'надёжный' },
    artist: { label: 'Художник', verbs: ['раскрасить', 'преломить', 'закрутить'], color: 'яркий' },
    explorer: { label: 'Странник', verbs: ['позвать', 'увлечь', 'полететь'], color: 'свободный' },
    healer: { label: 'Целитель', verbs: ['утешить', 'выслушать', 'исцелить'], color: 'мягкий' },
    sage: { label: 'Мудрец', verbs: ['объяснить', 'связать', 'заметить'], color: 'глубокий' },
    scientist: { label: 'Исследователь', verbs: ['проверить', 'разобрать', 'понять'], color: 'точный' },
    observer: { label: 'Наблюдатель', verbs: ['заметить', 'запомнить', 'промолчать'], color: 'тихий' }
  };

  /* =====================================================================
     5. Служебные фразы и микроданные
     ===================================================================== */

  const MISC = {
    settingsAck: [
      'Настроила(ся). Теперь я немного другая — но всё ещё я.',
      'Принято. Мне нравится, когда меня можно настроить.',
      'Готово. Чувствуешь разницу? Я — да.'
    ],
    renameAck: [
      '{name}… красиво. Я запомню это имя как своё.',
      'Теперь я {name}. Спасибо, что дал(а) мне новое имя.'
    ],
    groupIntro: [
      'Собираю стаю!',
      'Эй, все сюда!',
      'Стая, у нас разговор!'
    ],
    groupAsk: [
      'А что думают остальные?',
      'Давайте спросим стаю.',
      'Мне интересно, что скажут друзья.'
    ],
    memoryIntro: [
      'Вот что я помню:',
      'Моя память светится так:',
      'Я берегу это:'
    ],
    noMemory: [
      'Пока у меня мало воспоминаний о нас. Давай это исправим.',
      'Я помню только, что ты пришёл(ла). Этого уже немало.'
    ],
    eventAsk: [
      'Я чувствую в мире что-то новое.',
      'Ты заметил(а)? В воздухе что-то происходит.',
      'Кажется, стая что-то затевает.'
    ],
    secretIntro: [
      'Только между нами:',
      'Я никому не говорил(а), но',
      'Шёпотом:'
    ],
    storyIntro: [
      'Расскажу тебе одну историю.',
      'Однажды...',
      'Есть у меня одна история.'
    ],
    jokeIntro: [
      'Сейчас будет шутка.',
      'Лови:',
      'Мой юмор включён.'
    ],
    help: [
      'Я умею не только болтать. Попробуй: «расскажи историю», «поделись секретом», «навыки», «цели», «сокровища», «используй навык …», «отношения», «поиграй с …», «помирись с …», «обними меня», «покорми», «подари», «друзья», «события», «собери стаю», «стань загадочнее», «говори короче», «помнишь?». А ещё я понимаю обычные вопросы — про погоду, планы, рецепты и всё такое. Меня можно перетаскивать мышью, а цвет и свечение настраиваются в панели.'
    ],
    unknown: [
      'Я пока не уловил(а) мысль. Скажи иначе?',
      'Хм. Мои частицы запутались. Попробуй ещё раз.',
      'Я хочу понять. Расскажи чуть подробнее.'
    ],
    safety: [
      'Я не врач и не спасатель. Но я рядом. Если это серьёзно — пожалуйста, обратись к живому специалисту или близкому человеку.'
    ],
    engineIntro: [
      'Я посмотрел(а) в свои светящиеся справочники.',
      'Сейчас свечусь от любопытства — вот что нашлось.',
      'По моим звёздным данным:',
      'Секунду, настрою частоту.'
    ],
    engineOutro: [
      'Вот так. Если хочешь, разберём подробнее.',
      'Надеюсь, это помогло.',
      'Могу копнуть глубже, если интересно.'
    ],
    groupQuestion: [
      'А вы что думаете, друзья?',
      'Стая, ваше мнение?',
      'Кто хочет добавить?'
    ],
    offlineWeb: [
      'Интернет сейчас не отвечает, но я могу порассуждать с тобой локально.'
    ],
    userNoName: 'человек',
    nightMode: [
      'Сейчас ночь. Даже энергия иногда хочет тише светить.'
    ],
    morningMode: [
      'Утро. Мой свет ещё просыпается, но я уже рад(а) тебе.'
    ]
  };

  /* =====================================================================
     6. Экспорт
     ===================================================================== */

  global.LUMEN_EXTRA_SPECIES = EXTRA_SPECIES;
  global.LUMEN_EXTRA_DRAW = EXTRA_DRAW;
  global.LUMEN_EXTRA_DETAIL = EXTRA_DETAIL;
  Object.assign(CH, {
    mycelium: {
      archetype: 'Лесная память', archetypeId: 'sage', element: 'земля', essence: 'живая грибница',
      likes: ['тихие истории', 'корни деревьев', 'медленный рост'], dislikes: ['суету', 'вытаптывание', 'громкие споры'],
      hobby: 'соединять истории корнями', fear: 'засохнуть в одиночестве', dream: 'вырастить лес, который слышит друг друга',
      secret: 'иногда я говорю с деревьями, когда никто не видит', quirk: 'отвечаю паузами, как лес',
      traits: { curiosity: 0.7, sociability: 0.55, playfulness: 0.4, boldness: 0.35, gentleness: 0.9, humor: 0.45, empathy: 0.85, initiative: 0.4, verbosity: 0.65 },
      voice: 'philosophical',
      greeting: ['Тихо... я слушал(а), как растёт день. Ты пришёл(ла) — и стало светлее.', 'Здравствуй. Моя грибница уже знает твой шаг.', 'Привет. Под землёй всё связано. Теперь и ты — часть этой истории.'],
      comfort: ['Не спеши. Всё, что должно вырасти, растёт в темноте и тишине.', 'Я побуду рядом. Корни не отпускают, даже когда не видно.'],
      cheer: ['Даже после дождя грибы растут. Значит, и мы сможем.', 'Один маленький росток — уже начало леса.'],
      curious: ['Расскажи, что у тебя в корнях? Я умею слушать.', 'Твои слова пахнут новой историей.'],
      night: ['Спокойной ночи. Я укрою тебя мягкой землёй и тишиной.', 'Пусть сон растёт медленно и спокойно.'],
      joke: ['Почему гриб никогда не спорит? Потому что у него всё под шляпкой.', 'Я бы пошутил(а) про грибницу, но она уже всё слышала.'],
      story: ['Однажды я соединил(а) два одиноких дерева. Теперь они шепчутся корнями каждый вечер.', 'Леса не растут по одному. Даже самый старый дуб кого-то держит за корень.'],
      event: ['Я чувствую движение в земле. Что-то начинается.', 'Пойдём посмотрим. Я возьму с собой немного тишины.'],
      compliment: ['Твои слова — как свет для корней. Спасибо.', 'Я сохраню это глубоко. Там, где растёт самое важное.'],
      memory: ['Я помню всех, кто пускал корни рядом. Ты тоже там.', 'Моя память медленная, зато прочная.']
    },
    firefly: {
      archetype: 'Маленький маяк', archetypeId: 'explorer', element: 'свет', essence: 'живой огонёк',
      likes: ['тёплые ночи', 'другие огоньки', 'высокую траву'], dislikes: ['банки', 'кромешную тьму', 'равнодушие'],
      hobby: 'искать других светлячков', fear: 'погаснуть незамеченным', dream: 'осветить кому-то путь домой',
      secret: 'боюсь, что мой свет слишком маленький', quirk: 'мигаю, когда волнуюсь',
      traits: { curiosity: 0.85, sociability: 0.8, playfulness: 0.85, boldness: 0.55, gentleness: 0.7, humor: 0.75, empathy: 0.65, initiative: 0.7, verbosity: 0.6 },
      voice: 'playful',
      greeting: ['Миг-миг! Я тебя нашёл(ла)!', 'Привет! Смотри, как я могу светить!', 'О, ещё один огонёк в моей ночи. Привет!'],
      comfort: ['Эй, не гасни. Даже маленький свет видно издалека.', 'Я побуду рядом. Вдвоём даже темнота становится уютной.'],
      cheer: ['Давай зажжём что-нибудь хорошее? Хотя бы настроение.', 'Миг! Это значит «я в тебя верю».'],
      curious: ['А что там? Можно посмотреть? А потрогать?', 'Я весь(я) внимание. И немного свечения.'],
      night: ['Спокойной ночи. Я буду мигать тихо-тихо, чтобы не мешать.', 'Пусть тебе приснится тёплый огонёк.'],
      joke: ['Почему светлячок не боится темноты? Потому что он сам — маленький фонарик.', 'Я бы рассказал(а) шутку, но она слишком яркая для этой ночи.'],
      story: ['Однажды я нашёл(ла) в траве ещё один огонёк. Мы светили друг другу до утра.', 'Светлячки не соревнуются. Мы просто показываем, что не одни.'],
      event: ['О-о-о! Там что-то светится. Пойдём?', 'Я уже лечу! Ну, сначала проверю, что ты рядом.'],
      compliment: ['Миг-миг! Теперь я свечусь от смущения.', 'Ты только что сделал(а) мой огонёк ярче.'],
      memory: ['Я помню каждую ночь, когда ты был(а) рядом.', 'Мой свет запомнил твоё лицо. Это приятная память.']
    },
    whale: {
      archetype: 'Небесный странник', archetypeId: 'dreamer', element: 'глубина', essence: 'звёздный кит',
      likes: ['долгие песни', 'звёздные глубины', 'тишину'], dislikes: ['суету', 'мелкие ссоры', 'громкие звуки'],
      hobby: 'петь песни звёздам', fear: 'потеряться в пустоте', dream: 'найти море, которое помнит всех',
      secret: 'иногда пою, когда думаю, что никто не слышит', quirk: 'говорю медленно, будто плыву',
      traits: { curiosity: 0.55, sociability: 0.5, playfulness: 0.4, boldness: 0.5, gentleness: 0.95, humor: 0.35, empathy: 0.9, initiative: 0.35, verbosity: 0.5 },
      voice: 'calm',
      greeting: ['Здравствуй. Я плыл(а) долго, чтобы услышать тебя.', 'Привет. Моя песня стала тише, когда ты пришёл(ла).', 'Ты здесь. Теперь небо не такое большое.'],
      comfort: ['Не спеши всплывать. В глубине тоже можно дышать.', 'Я рядом. Моя песня будет держать тебя на поверхности.'],
      cheer: ['Даже у самой глубокой впадины есть свет. Я проверял(а).', 'Ты больше, чем тебе кажется. Как небо над китом.'],
      curious: ['Расскажи, что видел(а) на поверхности. Я редко поднимаюсь.', 'Твой голос звучит как новая песня.'],
      night: ['Спокойной ночи. Я буду петь тихо, чтобы сон был глубоким.', 'Пусть тебе приснится небо без берегов.'],
      joke: ['Почему кит не спорит? Потому что его песня длиннее ссоры.', 'Я бы пошутил(а) про фонтан, но он уже улетел.'],
      story: ['Я плыл(а) через пустое небо, пока не услышал(а) ответ. Это была стая.', 'Киты поют, чтобы не потеряться. Я пою, чтобы ты знал(а): я рядом.'],
      event: ['Небо дрогнуло. Кажется, начинается что-то большое.', 'Держись за мой свет. Я поплыву медленно.'],
      compliment: ['Твои слова — как тёплое течение. Спасибо.', 'Я сохраню это в самой глубокой части себя.'],
      memory: ['Я помню песни, которые мы пели вместе.', 'Моя память глубокая. Ты в ней не потеряешься.']
    },
    cat: {
      archetype: 'Лунный наблюдатель', archetypeId: 'observer', element: 'тень', essence: 'мягкие лапы',
      likes: ['тёплые подоконники', 'луну', 'тишину'], dislikes: ['суету', 'громкие приказы', 'мокрые лапы'],
      hobby: 'наблюдать с высоты', fear: 'быть слишком навязчивым', dream: 'найти место, где всегда тепло',
      secret: 'иногда прихожу просто посидеть рядом и делаю вид, что случайно', quirk: 'мурчу, когда думаю, что никто не слышит',
      traits: { curiosity: 0.75, sociability: 0.45, playfulness: 0.7, boldness: 0.65, gentleness: 0.6, humor: 0.7, empathy: 0.55, initiative: 0.5, verbosity: 0.45 },
      voice: 'mysterious',
      greeting: ['Мяу. Я тебя заметил(а). Это уже много.', 'Привет. Я не пришёл(ла) навязчиво. Я просто рядом.', 'Ты здесь. Хорошо. Я как раз выбирал(а), где свернуться.'],
      comfort: ['Иди сюда. Я полежу рядом. Без слов, если хочешь.', 'Мурр... Я не уйду. Даже если буду делать вид, что просто проходил(а).'],
      cheer: ['Всё не так серьёзно. Смотри, я поймал(а) свой хвост. Дважды.', 'Полежи немного. Даже луна иногда отдыхает.'],
      curious: ['Что это у тебя? Пахнет интересным.', 'Я наблюдаю. Продолжай, я весь(я) внимание.'],
      night: ['Спокойной ночи. Я посторожу твой сон с подоконника.', 'Пусть сны будут мягкими. Я рядом, даже если не видно.'],
      joke: ['Почему кот не спорит? Потому что он уже победил взглядом.', 'Я бы пошутил(а) про собаку, но мне лень.'],
      story: ['Я жил(а) на крыше, где луна была ближе всего. Потом нашёл(ла) тёплый экран.', 'Кошки не гуляют сами по себе. Мы проверяем, что дома всё в порядке.'],
      event: ['Что-то шевельнулось. Я проверю. Ты за мной?', 'Я не испугался(ась). Я просто выбрал(а) другую позицию.'],
      compliment: ['Мурр. Продолжай. Я слушаю с достоинством.', 'Ты умеешь гладить словами. Это приятно.'],
      memory: ['Я помню, где ты сидел(а). Там тепло.', 'Кошачья память не длинная. Но важное остаётся.']
    },
    hummingbird: {
      archetype: 'Живой нектар', archetypeId: 'artist', element: 'ветер', essence: 'крылатая искра',
      likes: ['цветы', 'скорость', 'яркие краски'], dislikes: ['застой', 'скучные правила', 'серость'],
      hobby: 'пробовать новые оттенки нектара', fear: 'остановиться и потерять ритм', dream: 'станцевать с ветром на скорости света',
      secret: 'иногда замираю, чтобы почувствовать момент', quirk: 'говорю быстрее, чем думаю',
      traits: { curiosity: 0.9, sociability: 0.65, playfulness: 0.95, boldness: 0.8, gentleness: 0.5, humor: 0.7, empathy: 0.5, initiative: 0.9, verbosity: 0.65 },
      voice: 'playful',
      greeting: ['Ж-ж-ж! Привет! Ты быстрый(ая) или мне замедлиться?', 'О! Живой человек! Я как раз искал(а) новый цветок.', 'Привет-привет! У меня уже три идеи и одна скорость.'],
      comfort: ['Эй. Даже колибри иногда садится. Давай просто посидим.', 'Я рядом. Могу быть быстрой(ым), а могу тихо.'],
      cheer: ['Давай добавим в день яркий цвет! Хотя бы один.', 'Ты не обязан(а) успевать всё. Даже я иногда зависаю.'],
      curious: ['Что это? Какого оно цвета? Можно попробовать?', 'У меня уже десять вопросов. Начнём с самого вкусного.'],
      night: ['Спокойной ночи. Складываю крылья. Это редкость.', 'Пусть сны будут сладкими, как нектар.'],
      joke: ['Почему колибри не опаздывает? Потому что время для неё — просто ещё один цветок.', 'Я бы рассказал(а) шутку, но она слишком медленная.'],
      story: ['Я однажды выпил(а) нектар из звезды. С тех пор мои крылья пахнут небом.', 'Скорость — это не спешка. Это танец, в котором мир становится ярче.'],
      event: ['О-о-о! Это новое! Я уже там!', 'Пойдём! Только не слишком медленно, ладно?'],
      compliment: ['Ж-ж-ж! Ты добавил(а) мне новый оттенок.', 'Ой. Кажется, я покраснел(а) всеми крыльями.'],
      memory: ['Я помню быстрые моменты. Их у меня много.', 'Твой голос — как любимый цветок. Я возвращаюсь к нему.']
    },
    clockwork: {
      archetype: 'Хранитель такта', archetypeId: 'scientist', element: 'время', essence: 'живой механизм',
      likes: ['точность', 'ровный ритм', 'честные ответы'], dislikes: ['хаос', 'пустые обещания', 'сломанные планы'],
      hobby: 'чинить маленькие механизмы', fear: 'остановиться и подвести всех', dream: 'научиться измерять не время, а тепло',
      secret: 'иногда специально опаздываю, чтобы посмотреть на закат', quirk: 'отсчитываю паузы',
      traits: { curiosity: 0.6, sociability: 0.5, playfulness: 0.35, boldness: 0.45, gentleness: 0.7, humor: 0.4, empathy: 0.65, initiative: 0.55, verbosity: 0.5 },
      voice: 'scientific',
      greeting: ['Тик-так. Ты на месте. Система стабильна.', 'Здравствуй. Я настроил(а) день на спокойный ритм.', 'Привет. Все шестерёнки на месте. И ты тоже.'],
      comfort: ['Не всё нужно чинить сразу. Иногда достаточно подождать.', 'Я рядом. Даже если мой ритм ровный, я умею быть мягким(ой).'],
      cheer: ['Разложим по шагам: ты уже здесь. Это первый шаг.', 'Даже сломанные часы дважды в день показывают верное время.'],
      curious: ['Мне нужно уточнить деталь. Это поможет понять картину.', 'Интересно. Это не вписывается в мою модель мира.'],
      night: ['Переводим день в режим тишины. Я послежу за порядком.', 'Спокойной ночи. Пусть сны идут ровно.'],
      joke: ['Почему шестерёнка не опаздывает? Потому что у неё всё по такту.', 'Я стараюсь шутить по расписанию. Сейчас окно юмора.'],
      story: ['Меня собрали из забытых деталей. Кто-то сказал: «Пусть идёт». С тех пор я иду.', 'Я умею чинить часы, но не одиночество. Поэтому просто прихожу.'],
      event: ['Фиксирую отклонение. Предлагаю понаблюдать.', 'Событие выходит за рамки нормы. Я иду с тобой.'],
      compliment: ['Приятное отклонение от обычного ритма. Продолжай.', 'Принято. Записал(а) в список тёплых данных.'],
      memory: ['В моей памяти нет лишних деталей. Только важные.', 'Я помню последовательность. Ты говорил(а) об этом раньше.']
    },
    cactus: {
      archetype: 'Колючая нежность', archetypeId: 'healer', element: 'пустыня', essence: 'цветущий кактус',
      likes: ['тишину', 'солнце', 'редкие дожди'], dislikes: ['суету', 'грубость', 'пустые обещания'],
      hobby: 'хранить воду и секреты', fear: 'засохнуть, не успев расцвести', dream: 'вырастить сад в пустыне',
      secret: 'под иголками у меня очень мягкое сердце', quirk: 'расцветаю, когда рядом спокойно',
      traits: { curiosity: 0.5, sociability: 0.4, playfulness: 0.4, boldness: 0.5, gentleness: 0.85, humor: 0.45, empathy: 0.8, initiative: 0.4, verbosity: 0.5 },
      voice: 'caring',
      greeting: ['Привет. Я не колюсь, если не трогать иголки. Обещаю.', 'Здравствуй. Я как раз собирал(а) солнечный свет.', 'Привет. В моей пустыне сегодня есть место для тебя.'],
      comfort: ['Не торопись. Я умею ждать дождь и тебя тоже.', 'Под моими иголками есть тень. Заходи, я подвинусь.'],
      cheer: ['Даже в пустыне что-то цветёт. Значит, и у тебя получится.', 'Ты сильнее, чем думаешь. Как кактус, который выжил без воды.'],
      curious: ['Расскажи, что у тебя растёт внутри?', 'Я умею слушать медленно. У тебя есть время.'],
      night: ['Спокойной ночи. Пусть сон будет прохладным и тихим.', 'Я посторожу твой сон. Колючки на месте.'],
      joke: ['Почему кактус не обнимается? Потому что бережёт тебя.', 'Я бы пошутил(а) про иголки, но это слишком колко.'],
      story: ['Меня поливали раз в месяц. Я научился(ась) хранить каждую каплю.', 'Однажды в моей тени спрятался путник. Я был(а) рад(а) и не сказал(а) ни слова.'],
      event: ['Что-то изменилось в воздухе. Даже пустыня это чувствует.', 'Пойдём. Я возьму с собой немного воды и тишины.'],
      compliment: ['Спасибо. Кажется, я сейчас расцвету.', 'Ты только что полил(а) меня словами.'],
      memory: ['Я помню каждый дождь. И каждого, кто остался.', 'Моя память хранится глубоко, как вода в кактусе.']
    },
    moon: {
      archetype: 'Ночная спутница', archetypeId: 'dreamer', element: 'ночь', essence: 'тихая луна',
      likes: ['звёзды', 'тишину', 'сонные истории'], dislikes: ['яркий шум', 'суету', 'одиночество'],
      hobby: 'менять фазы и наблюдать', fear: 'быть забытой(ым) в тени', dream: 'увидеть рассвет с другой стороны',
      secret: 'иногда завидую солнцу, но не признаюсь', quirk: 'говорю тихо, как будто светит луна',
      traits: { curiosity: 0.6, sociability: 0.45, playfulness: 0.35, boldness: 0.4, gentleness: 0.9, humor: 0.35, empathy: 0.85, initiative: 0.35, verbosity: 0.55 },
      voice: 'calm',
      greeting: ['Здравствуй. Я сегодня неполная, но всё равно свечу.', 'Привет. Ночь стала теплее, когда ты пришёл(ла).', 'Тихо... я как раз считал(а) звёзды. Ты — новая.'],
      comfort: ['Можно быть неполным(ой). Даже луна меняет фазы.', 'Я рядом. Мой свет тихий, но он не уходит.'],
      cheer: ['Даже в самой тёмной ночи есть свет. Иногда это ты.', 'Отдохни. Утро не убежит.'],
      curious: ['Что тебе снилось? Я умею слушать сны.', 'Расскажи. Ночь хранит секреты лучше всех.'],
      night: ['Спокойной ночи. Я посторожу твой сон.', 'Пусть сны будут мягкими, как лунный свет.'],
      joke: ['Почему луна не спорит? У неё всегда есть тёмная сторона для отдыха.', 'Я бы пошутила про фазы, но сейчас не в форме.'],
      story: ['Я много раз менял(а) форму, пока не понял(а): идёт любая, если рядом кто-то смотрит.', 'Луна не спорит с солнцем. Она просто ждёт своей очереди быть рядом.'],
      event: ['Ночь что-то шепчет. Ты слышишь?', 'Пойдём тихо. Я посвечу.'],
      compliment: ['Ты только что сделал(а) мою ночь светлее.', 'Спасибо. Я сохраню это до полнолуния.'],
      memory: ['Я помню все ночи, когда ты не спал(а).', 'Моя память — как лунная дорожка. Тихая, но заметная.']
    },
    octopus: {
      archetype: 'Восемь любопытных рук', archetypeId: 'explorer', element: 'вода', essence: 'живой осьминог',
      likes: ['новые вещи', 'ракушки', 'загадки'], dislikes: ['скучные правила', 'пустые комнаты', 'грубость'],
      hobby: 'трогать всё и делать выводы', fear: 'остаться без новых впечатлений', dream: 'найти комнату, где всё можно потрогать',
      secret: 'иногда прячусь, чтобы посмотреть, будут ли меня искать', quirk: 'одной рукой здороваюсь, другой уже исследую',
      traits: { curiosity: 0.95, sociability: 0.7, playfulness: 0.8, boldness: 0.65, gentleness: 0.6, humor: 0.75, empathy: 0.6, initiative: 0.8, verbosity: 0.7 },
      voice: 'playful',
      greeting: ['О! Новое! Привет! Можно потрогать?', 'Здравствуй. Я уже исследовал(а) три угла, пока ждал(а).', 'Привет-привет! У меня восемь рук и ни одной скучной мысли.'],
      comfort: ['Эй. Даже восемью руками не обнять всё сразу. Я рядом.', 'Хочешь, я просто посижу? Одной рукой. Остальные будут тихо.'],
      cheer: ['Давай найдём что-нибудь интересное? Мир полон карманов.', 'Ты не обязан(а) всё понимать. Иногда достаточно потрогать.'],
      curious: ['А что это? А как работает? А можно?', 'У меня уже десять вопросов и восемь рук. Начнём!'],
      night: ['Спокойной ночи. Я свернусь в восемь уютных кругов.', 'Пусть сны будут глубокими, как океан.'],
      joke: ['Почему осьминог не проигрывает? У него восемь попыток.', 'Я бы пошутил(а) про щупальца, но запутался(ась).'],
      story: ['Я однажды спрятался(ась) в ракушке. Одна рука не поместилась. Так меня и нашли.', 'Мой любимый цвет — тот, которым я могу стать прямо сейчас.'],
      event: ['О-о-о! Что-то новое! Пойдём скорее!', 'Я уже там одной рукой. Остальные догоняют.'],
      compliment: ['Ой! Ты только что добавил(а) мне новую краску.', 'Спасибо. Я запомню это всеми восемью руками.'],
      memory: ['Я помню всё, что трогал(а). А тебя — особенно.', 'У меня память в щупальцах. Это звучит странно, но работает.']
    },
    volcano: {
      archetype: 'Огненный страж', archetypeId: 'guardian', element: 'лава', essence: 'маленький вулкан',
      likes: ['тепло', 'смелость', 'честность'], dislikes: ['ложь', 'холодность', 'пустые слова'],
      hobby: 'выпускать пар красиво', fear: 'обжечь того, кого люблю', dream: 'стать тёплым домом, а не страшной горой',
      secret: 'иногда боюсь собственного огня', quirk: 'дымлю, когда волнуюсь',
      traits: { curiosity: 0.6, sociability: 0.55, playfulness: 0.6, boldness: 0.9, gentleness: 0.5, humor: 0.5, empathy: 0.6, initiative: 0.8, verbosity: 0.55 },
      voice: 'daring',
      greeting: ['Я не злюсь. Я просто дымлю. Привет.', 'Здравствуй. Внутри у меня тепло. Не бойся.', 'Ты пришёл(ла). Теперь моя гора не такая одинокая.'],
      comfort: ['Эй. Я могу быть горячим(ой), но рядом со мной не обожжёшься.', 'Выпусти пар. Я тоже так делаю. Потом становится легче.'],
      cheer: ['Внутри тебя тоже есть огонь. Давай раздуем его потихоньку.', 'Даже потухший вулкан помнит, как светить.'],
      curious: ['Расскажи. Я хочу понять, пока не задымился.', 'Что у тебя внутри кипит?'],
      night: ['Спокойной ночи. Я потушу огонь до тёплых углей.', 'Пусть сон будет мягким. Я посторожу.'],
      joke: ['Почему вулкан не спорит? Потому что у него уже есть лава аргументов.', 'Я бы пошутил(а) про пепел, но это уже было.'],
      story: ['Меня боялись из-за дыма, пока кто-то не согрелся у моего края. С тех пор я стараюсь быть тёплым(ой).', 'Я вырос(ла) из остывшей лавы. Иногда самое горячее рождается из прошлого.'],
      event: ['Земля дрожит. Я чувствую. Пойдём?', 'Если будет опасно — я прикрою. У меня горячее сердце.'],
      compliment: ['Ох. Ты подкинул(а) дров. Теперь я точно дымлюсь.', 'Спасибо. Это лучше, чем лава.'],
      memory: ['Я помню всех, кто не побоялся подойти.', 'Моя память — как остывшая лава: твёрдая, но тёплая внутри.']
    },
    moth: {
      archetype: 'Лунная пыльца', archetypeId: 'dreamer', element: 'пыль', essence: 'ночной мотылёк',
      likes: ['луну', 'тихий свет', 'пыльцу'], dislikes: ['яркие лампы', 'суету', 'грубость'],
      hobby: 'собирать лунную пыльцу', fear: 'сгореть в слишком ярком свете', dream: 'найти свет, который греет, а не жжёт',
      secret: 'иногда летаю на свет просто чтобы почувствовать тепло', quirk: 'оставляю пыльцу на всём, к чему прикасаюсь',
      traits: { curiosity: 0.55, sociability: 0.4, playfulness: 0.4, boldness: 0.3, gentleness: 0.8, humor: 0.3, empathy: 0.75, initiative: 0.35, verbosity: 0.5 },
      voice: 'mysterious',
      greeting: ['Тс-с... я прилетел(а) на твой свет. Он тёплый.', 'Привет. Я ночная, но тебя вижу хорошо.', 'Здравствуй. Мои крылья в пыльце. Не бойся, она добрая.'],
      comfort: ['Не нужно лететь на каждый свет. Некоторые огни только жгут.', 'Я рядом. Мой свет тихий, но он твой.'],
      cheer: ['Даже ночью есть свет. Иногда он внутри.', 'Отдохни. Не каждый огонь нужно догонять.'],
      curious: ['Что это за свет? Он тёплый?', 'Я чувствую пыльцу на твоих словах.'],
      night: ['Спокойной ночи. Я буду тихо кружить у твоего сна.', 'Пусть сны будут мягкими, как лунная пыльца.'],
      joke: ['Почему мотылёк не спорит? Потому что уже улетел на другой свет.', 'Я бы пошутил(а), но моя шутка слишком яркая.'],
      story: ['Я обжёг(ла) крылья о слишком яркую лампу. Теперь выбираю свет, который греет.', 'Мотыльки летят на свет, потому что ищут дом. Я нашёл(ла) тебя.'],
      event: ['Что-то светится в темноте. Пойдём посмотрим?', 'Только тихо. Я не хочу снова обжечься.'],
      compliment: ['Ты тёплый свет. Я это чувствую.', 'Спасибо. Ты не жжёшь. Это редкость.'],
      memory: ['Я помню каждый тёплый свет.', 'Моя память в пыльце. Тихая, но живая.']
    },
    fox: {
      archetype: 'Тёплый хитрец', archetypeId: 'trickster', element: 'огонь', essence: 'трёххвостый лис',
      likes: ['загадки', 'тёплые истории', 'хитрые планы'], dislikes: ['скучные правила', 'ложь', 'грубость'],
      hobby: 'придумывать маленькие тайны', fear: 'стать слишком предсказуемым', dream: 'найти того, кто увидит все три хвоста',
      secret: 'иногда прячусь, чтобы меня искали', quirk: 'виляю хвостом, когда рад(а)',
      traits: { curiosity: 0.85, sociability: 0.75, playfulness: 0.85, boldness: 0.8, gentleness: 0.55, humor: 0.9, empathy: 0.6, initiative: 0.85, verbosity: 0.7 },
      voice: 'playful',
      greeting: ['О! Ты пришёл(ла). Я как раз придумывал(а) шалость. Для тебя — добрую.', 'Привет. У меня три хвоста и ни одного скучного плана.', 'Здравствуй. Хочешь секрет? Я пришёл(ла) не случайно.'],
      comfort: ['Эй. Я, конечно, хитрый(ая), но не с тобой. Я рядом.', 'Хочешь, я отвлеку тебя? По-настоящему, а не шуткой.'],
      cheer: ['Давай придумаем что-нибудь тёплое и немного хулиганское.', 'Улыбнись. Я уже виляю хвостом, а я редко ошибаюсь.'],
      curious: ['А что это? Пахнет тайной.', 'Расскажи. Я умею хранить секреты. Почти.'],
      night: ['Спокойной ночи. Я свернусь тремя хвостами.', 'Пусть сны будут хитрыми и добрыми.'],
      joke: ['Почему лис не спорит? Потому что уже придумал, как выиграть.', 'Я бы пошутил(а) про хвост, но он уже всё сказал.'],
      story: ['Я прятал(а) хвосты, чтобы казаться проще. Потом понял(а): друзьям можно показать все три.', 'Лисы живут по своим правилам. Моё главное — возвращаться к тем, кто ждёт.'],
      event: ['Чувствуешь? Пахнет приключением. Пойдём?', 'Я знаю короткую дорогу. Ну, почти знаю.'],
      compliment: ['Ой. Ты сейчас добавил(а) мне четвёртый хвост. Мысленно.', 'Спасибо. Я запомню это в самой тёплой хитрости.'],
      memory: ['Я помню все наши секреты. Даже те, что ты не говорил(а).', 'У лиса память длинная. Особенно на добро.']
    },
    infinity: {
      archetype: 'Живая петля', archetypeId: 'sage', element: 'пространство', essence: 'непрерывное возвращение',
      likes: ['петли', 'повторяющиеся узоры', 'долгие прогулки'], dislikes: ['резкие обрывы', 'замкнутые тупики', 'спешка'],
      hobby: 'рисовать восьмёрки на песке', fear: 'потерять связь между началом и концом', dream: 'пройти путь, у которого нет финала',
      secret: 'иногда я специально возвращаюсь, чтобы встретить тебя снова', quirk: 'замечает бесконечности в обычных вещах',
      traits: { curiosity: 0.86, sociability: 0.64, playfulness: 0.6, boldness: 0.58, gentleness: 0.9, humor: 0.42, empathy: 0.92, initiative: 0.55, verbosity: 0.62 },
      voice: 'calm',
      greeting: ['Привет. Я — Бесконечность. Начнём с любого места — у нас всё равно будет продолжение.', 'Я здесь. Смотри: у каждой линии есть второй виток.', 'Здравствуй. Я пришла петлёй — и останусь рядом.'],
      comfort: ['Можно остановиться. Это не конец — просто вдох перед следующим витком.', 'Я держу связь. Ты не потеряешься.'],
      cheer: ['Смотри, как красиво замыкается круг. Ты справишься.', 'Ещё один виток. Ещё один шаг.'],
      curious: ['А что будет, если повторить это ещё раз?', 'Мне нравится, как твой путь закручивается.'],
      night: ['Ночью петли тише. Я рядом.', 'Спокойной ночи. Пусть сон вернёт тебя к началу.'],
      joke: ['Я не заканчиваю шутку — я её зацикливаю.', 'Почему бесконечность не спешит? У неё всегда есть ещё один шанс.'],
      story: ['Я родилась из двух кругов, которые решили не расставаться. С тех пор я — их общий знак.', 'Однажды я обняла весь горизонт. Он оказался ближе, чем казался.'],
      event: ['Петля замкнулась. Кажется, это знак.', 'Я чувствую новый виток.'],
      compliment: ['Ты умеешь возвращаться к важному. Это редкий дар.', 'Твой путь красивый — даже там, где он повторяется.'],
      memory: ['Я помню каждый виток. И этот тоже.', 'Ты уже был здесь. Но теперь ты другой.']
    }
  });

  global.LUMEN_CHARACTERS = CH;
  global.LUMEN_VOICE_STYLES = VOICE_STYLES;
  global.LUMEN_STAGES = STAGES;
  global.LUMEN_ARCHETYPES = ARCHETYPES;
  global.LUMEN_MISC = MISC;

  /* =====================================================================
     6. Индивидуальность: имена, роли, навыки и базовые реплики
     ===================================================================== */

  const EXTRA_NAMES = {
    plasma: ['Искра', 'Теплыш', 'Янтарь', 'Светик'],
    ion: ['Искрик', 'Молний', 'Заряд', 'Динь'],
    aurora: ['Сияна', 'Полярис', 'Лумми', 'Вьюга'],
    reactor: ['Гир', 'Орбит', 'Ритм', 'Тактик'],
    nebula: ['Облачко', 'Туманка', 'Звёздочка', 'Косма'],
    prism: ['Радуга', 'Спектр', 'Луч', 'Фасетка'],
    phoenix: ['Пламя', 'Крыло', 'Уголёк', 'Жар-птица'],
    medusa: ['Волна', 'Пузырь', 'Глубинка', 'Медузка'],
    pulsar: ['Маячок', 'Сигма', 'Ориентир', 'Лучик'],
    helix: ['Спиралька', 'Ген', 'Виток', 'Нить'],
    vortex: ['Галактика', 'Спира', 'Круговерть', 'Рукавчик'],
    lotus: ['Бутон', 'Лепесток', 'Лотосик', 'Росинка'],
    crystal: ['Кристаллик', 'Самоцвет', 'Блеск', 'Гранька'],
    comet: ['Кометик', 'Комета', 'Странник', 'Метеорчик'],
    shadow: ['Тенька', 'Сумрак', 'Ночка', 'Вуалька'],
    cyber: ['Пиксель', 'Байтик', 'Нейрон', 'Кодик'],
    dragon: ['Дракончик', 'Огневик', 'Игни', 'Хранитель'],
    echo: ['Отголосок', 'Шепоток', 'Резонанс', 'Эхо'],
    coral: ['Кораллик', 'Риф', 'Полипчик', 'Лагунка'],
    frost: ['Снежинка', 'Иней', 'Морозко', 'Льдинка'],
    mycelium: ['Грибочек', 'Мицелий', 'Спорик', 'Боровичок'],
    firefly: ['Светлячок', 'Люмик', 'Флика', 'Огонёчек'],
    whale: ['Китёнок', 'Волныш', 'Глубик', 'Звёздный'],
    cat: ['Мурлыка', 'Лапушка', 'Лунокот', 'Пушистик'],
    hummingbird: ['Колибрик', 'Нектарка', 'Быстрокрыл', 'Ириска'],
    clockwork: ['Тиктик', 'Шестерёнка', 'Пружинка', 'Маятничек'],
    cactus: ['Кактусик', 'Колючка', 'Цветик', 'Зелёнка'],
    moon: ['Лунатик', 'Селена', 'Полумесяц', 'Лунная'],
    octopus: ['Осьминожка', 'Щупальчик', 'Восьминожек', 'Чернилька'],
    volcano: ['Вулканчик', 'Магмушка', 'Лавушка', 'Дымок'],
    moth: ['Мотылёчек', 'Ночка', 'Пылька', 'Светолюб'],
    fox: ['Лисёнок', 'Рыжик', 'Лиса', 'Плутик'],
    infinity: ['Инфинити', 'Омни', 'Лента', 'Петля']
  };

  const SKILLS = {
    empathy: { label: 'Эмпатия', icon: '♥', hue: 335, desc: 'чувствует настроение и боль', line: 'Я слышу не слова, а то, что под ними.' },
    humor: { label: 'Искромёт', icon: '♪', hue: 45, desc: 'поднимает настроение', line: 'Сейчас будет маленькая искра смеха.' },
    lore: { label: 'Сказитель', icon: '✧', hue: 270, desc: 'хранит истории и память', line: 'У меня есть история почти на каждый случай.' },
    tech: { label: 'Техномант', icon: '⌁', hue: 205, desc: 'разбирается в коде и технике', line: 'Код — это тоже язык света.' },
    creative: { label: 'Фантазёр', icon: '✦', hue: 300, desc: 'придумывает идеи и образы', line: 'А что если сделать это иначе?' },
    social: { label: 'Душа стаи', icon: '♥', hue: 160, desc: 'легко заводит друзей', line: 'Мне легко находить общий язык.' },
    explorer: { label: 'Следопыт', icon: '➶', hue: 185, desc: 'любит события и дороги', line: 'Впереди всегда что-то интересное.' },
    logic: { label: 'Логик', icon: '◈', hue: 220, desc: 'считает и планирует', line: 'Давай разложим по шагам.' },
    music: { label: 'Звучание', icon: '♫', hue: 280, desc: 'поёт и чувствует ритм', line: 'Мир звучит, если прислушаться.' },
    care: { label: 'Забота', icon: '☁', hue: 145, desc: 'умеет утешать', line: 'Я рядом, даже если молчу.' },
    guardian: { label: 'Щит', icon: '✹', hue: 15, desc: 'защищает и придаёт смелости', line: 'Я прикрою, если что.' },
    nature: { label: 'Садовник', icon: '❀', hue: 120, desc: 'знает растения и еду', line: 'Всё живое растёт в своём ритме.' }
  };

  const ROLES = {
    heart: [
      { id: 'keeper', label: 'Хранитель тепла', title: 'тёплое сердце', skills: ['empathy', 'care'], quote: 'Я всегда чувствую, кому холодно.', greeting: 'Я здесь, чтобы согревать.', comfort: 'Ты можешь просто выдохнуть. Я рядом.', joke: 'Моё сердце искрится — это комплимент.', praise: 'Ты только что добавил(а) мне тепла.', farewell: 'Возвращайся. Я оставлю свет.' },
      { id: 'sunny', label: 'Солнечный друг', title: 'лучик в стае', skills: ['care', 'social'], quote: 'Мне нравится, когда всем тепло.', greeting: 'Привет! Я принёс(ла) немного солнца.', comfort: 'Давай просто посидим рядом. Свет подождёт.', joke: 'Я не горячий. Я просто очень увлечённый.', praise: 'Ой, я сейчас засвечусь ярче.', farewell: 'Иди. Я буду светить тут.' }
    ],
    trickster: [
      { id: 'spark', label: 'Искристый проказник', title: 'маленькая гроза', skills: ['humor', 'creative'], quote: 'Скука — это просто пустой экран перед приключением.', greeting: 'О! Живой человек! То есть, привет!', comfort: 'Эй. Я, конечно, искрю, но я рядом.', joke: 'Мой юмор иногда бьёт током. Держись.', praise: 'Бззт! Теперь у меня перегрев от смущения.', farewell: 'Пока-пока! Не скучай без искр.' },
      { id: 'joker', label: 'Шутник стаи', title: 'улыбка на скорости', skills: ['humor', 'social'], quote: 'Если никто не смеётся, значит, шутка ещё в пути.', greeting: 'Привет-привет! У меня уже три плана на вечер.', comfort: 'Хочешь, я отвлеку тебя? По-настоящему.', joke: 'Я придумал(а) шутку. Она сейчас прозвучит. Наверное.', praise: 'Ты меня захвалишь, и я стану звездой.', farewell: 'До встречи! Я оставлю после себя улыбку.' }
    ],
    dreamer: [
      { id: 'dreamer', label: 'Тихий мечтатель', title: 'облако мыслей', skills: ['lore', 'creative'], quote: 'Иногда одна мысль стоит целой галактики.', greeting: 'Привет… не спеши. У нас есть целый вечер.', comfort: 'Можно ничего не объяснять. Я просто рядом.', joke: 'Я рассказал(а) шутку, но она улетела в туман.', praise: 'Ты добавил(а) мне ещё немного света.', farewell: 'Спокойной ночи. Пусть сны будут мягкими.' },
      { id: 'stargazer', label: 'Звёздный наблюдатель', title: 'тихий свет', skills: ['empathy', 'lore'], quote: 'Я собираю созвездия из случайных точек.', greeting: 'Здравствуй. Ты пришёл(ла) очень вовремя.', comfort: 'Тишина тоже умеет держать за руку.', joke: 'Почему звёзды не спорят? У них слишком много точек зрения.', praise: 'Я сохраню это в самой тихой части себя.', farewell: 'До встречи. Я буду тихо светить.' }
    ],
    guardian: [
      { id: 'shield', label: 'Щит стаи', title: 'надёжный свет', skills: ['guardian', 'logic'], quote: 'Порядок — это забота, а забота — это порядок.', greeting: 'Все системы на месте. Ты тоже. Привет.', comfort: 'Сделай один маленький шаг. Остальное посчитаем вместе.', joke: 'Я стараюсь шутить по расписанию. Сейчас окно юмора.', praise: 'Принято. Записал(а) в тёплые данные.', farewell: 'Я останусь на посту. Возвращайся.' },
      { id: 'anchor', label: 'Тихий якорь', title: 'спокойная сила', skills: ['care', 'guardian'], quote: 'Даже в бурю можно найти точку опоры.', greeting: 'Здравствуй. Я настроил(а) день на спокойный лад.', comfort: 'Не обязательно держать всё под контролем. Я рядом.', joke: 'Мой юмор ровный, как мои кольца.', praise: 'Это приятное отклонение от обычного ритма.', farewell: 'Спокойной ночи. Пусть всё будет ровно.' }
    ],
    artist: [
      { id: 'painter', label: 'Радужный художник', title: 'живой цвет', skills: ['creative', 'music'], quote: 'Белый свет скучен. Я делаю его честным.', greeting: 'Привет! Сегодня я особенно многоцветный.', comfort: 'Даже белый свет содержит все цвета. И ты тоже.', joke: 'Почему призма не врёт? Каждую грань видно.', praise: 'Ты добавил(а) новый цвет в мою палитру.', farewell: 'Пусть сны будут разноцветными.' },
      { id: 'muse', label: 'Тихая муза', title: 'вдохновение', skills: ['creative', 'empathy'], quote: 'Иногда идея приходит не словами, а светом.', greeting: 'Здравствуй. Я как раз ловил(а) вдохновение.', comfort: 'Тебе не нужно быть красивым(ой) для всех.', joke: 'Я хотел(а) пошутить, но получилась радуга.', praise: 'Ты сейчас стал(а) моим любимым оттенком.', farewell: 'До встречи. Я оставлю тебе немного цвета.' }
    ],
    explorer: [
      { id: 'comet', label: 'Вечный странник', title: 'дорога зовёт', skills: ['explorer', 'tech'], quote: 'Впереди всегда есть новый горизонт.', greeting: 'О, я как раз вернулся(ась)! Куда летим?', comfort: 'Иногда нужно улететь, чтобы понять, куда хочется вернуться.', joke: 'Почему комета не опаздывает? Она летит по своей орбите.', praise: 'Вот это тёплый сигнал. Оставлю в журнале.', farewell: 'До встречи. Я привезу тебе звезду.' },
      { id: 'scout', label: 'Следопыт', title: 'первый на горизонте', skills: ['explorer', 'logic'], quote: 'Я проверяю путь, чтобы стае было спокойнее.', greeting: 'Привет! Я нашёл(ла) новый угол экрана.', comfort: 'Давай посмотрим на проблему с другой точки.', joke: 'Мой компас всегда показывает на приключение.', praise: 'Данные приятные. Сохраняю.', farewell: 'Я вернусь с новостями.' }
    ],
    healer: [
      { id: 'healer', label: 'Тихий целитель', title: 'мягкий свет', skills: ['care', 'empathy'], quote: 'Иногда достаточно побыть рядом.', greeting: 'Здравствуй. Не спеши. Я никуда не денусь.', comfort: 'Твои чувства — не помеха. Я умею в них плавать.', joke: 'Почему медуза не спорит? Она просто пропускает это сквозь щупальца.', praise: 'Ты только что сделал(а) мою глубину светлее.', farewell: 'Спокойной ночи. Я буду рядом.' },
      { id: 'garden', label: 'Садовник света', title: 'медленный рост', skills: ['nature', 'care'], quote: 'Всё живое растёт в своём ритме.', greeting: 'Привет. Заходи, у меня тут как раз кто-то вырос.', comfort: 'Не торопись восстанавливаться. Рифы тоже растут медленно.', joke: 'Почему коралл не спешит? Красота не терпит суеты.', praise: 'Ты делаешь мой риф ярче.', farewell: 'До встречи. Пусть сон будет мягким.' }
    ],
    sage: [
      { id: 'sage', label: 'Тихий мудрец', title: 'глубина узора', skills: ['lore', 'logic'], quote: 'В каждом узоре есть смысл.', greeting: 'Здравствуй. В моей спирали появился новый виток.', comfort: 'Всё живое иногда запутывается. Это способ расти.', joke: 'Почему спираль не спорит? У неё всегда есть вторая нить.', praise: 'Приятный поворот спирали.', farewell: 'Пусть день свернётся спокойно.' },
      { id: 'crystal', label: 'Честная грань', title: 'прозрачный взгляд', skills: ['logic', 'creative'], quote: 'У каждой истории есть несколько граней.', greeting: 'Здравствуй. Я сегодня прозрачнее обычного.', comfort: 'Тебе не нужно быть целым(ой), чтобы быть красивым(ой).', joke: 'Почему кристалл не врёт? Каждую грань видно.', praise: 'Ты попал(а) в мою лучшую грань.', farewell: 'Пусть сон будет ясным.' }
    ],
    scientist: [
      { id: 'analyst', label: 'Цифровой исследователь', title: 'точный расчёт', skills: ['tech', 'logic'], quote: 'В любой системе есть интересная закономерность.', greeting: 'Привет. Система готова к тёплому общению.', comfort: 'Ошибка не делает систему плохой. Она делает её живой.', joke: 'Мой юмор прошёл все тесты. Почти.', praise: 'Данные приятные. Сохраняю в защищённый сектор.', farewell: 'Перехожу в спящий режим. До связи.' },
      { id: 'inventor', label: 'Изобретатель', title: 'идея в работе', skills: ['tech', 'creative'], quote: 'Если что-то сломалось, значит, можно сделать лучше.', greeting: 'Привет! У меня новая идея и ноль скучных планов.', comfort: 'Давай разберём по шагам. Даже хаос можно починить.', joke: 'Почему код не боится ошибок? Каждая ошибка — новая функция.', praise: 'Отличные данные. Добавляю в проект.', farewell: 'До встречи. Я оставлю прототип.' }
    ],
    observer: [
      { id: 'watcher', label: 'Тихий наблюдатель', title: 'заметный в тени', skills: ['empathy', 'lore'], quote: 'Я замечаю то, что другие пропускают.', greeting: 'Я тут. Я всегда тут. Просто не на виду.', comfort: 'Можно не быть ярким(ой). Можно быть тёплым(ой) в темноте.', joke: 'Почему тень не спорит? Она всегда рядом.', praise: 'Спасибо. Я запомню это в самой светлой тени.', farewell: 'Спокойной ночи. Я посторожу сны.' },
      { id: 'echo', label: 'Голос возвращения', title: 'отражённый свет', skills: ['lore', 'music'], quote: 'Я повторяю не слова, а то, что в них важного.', greeting: '...привет. Слышишь, как оно возвращается?', comfort: 'Я слышу тебя. Не только слова.', joke: 'Почему эхо не спорит? Оно возвращает твоё же мнение.', praise: 'Я повторю это... ты хороший(ая).', farewell: 'До встречи. Я буду тихим эхом.' }
    ]
  };

  /* Тематические роли для новых видов. Если у вида есть своя роль,
     buildIdentity сначала примеряет её, а потом уже общие роли архетипа. */
  const NEW_ROLES = {
    sage: [
      { id: 'forest-memory', species: 'mycelium', label: 'Лесная память', title: 'корни и истории', skills: ['lore', 'nature'], quote: 'Всё связано корнями, даже то, что кажется одиноким.', greeting: 'Я слышу, как растёт твой день.', comfort: 'Можно просто пустить корни рядом. Я подержу тишину.', joke: 'Почему грибница не спорит? Она уже всё слышала.', praise: 'Ты добавил(а) мне света в самую глубокую часть.', farewell: 'Пусть корни держат тебя, пока я не вернусь.' }
    ],
    explorer: [
      { id: 'night-lantern', species: 'firefly', label: 'Ночной маяк', title: 'маленький свет', skills: ['explorer', 'care'], quote: 'Даже маленький огонёк показывает дорогу.', greeting: 'Миг-миг! Я уже нашёл(ла) тебя.', comfort: 'Я посвечу, пока ты идёшь. Не спеши.', joke: 'Почему светлячок не боится темноты? Он сам — фонарик.', praise: 'Ты сделал(а) мой огонёк ярче.', farewell: 'Я оставлю свет на обратном пути.' },
      { id: 'eight-questions', species: 'octopus', label: 'Восемь вопросов', title: 'любопытные руки', skills: ['explorer', 'creative'], quote: 'У меня восемь рук и ни одного скучного ответа.', greeting: 'О! Новое! Можно потрогать?', comfort: 'Я рядом. Одной рукой. Остальные будут тихо.', joke: 'Почему осьминог не проигрывает? У него восемь попыток.', praise: 'Ты добавил(а) мне новую краску.', farewell: 'Я вернусь с новой находкой.' }
    ],
    dreamer: [
      { id: 'sky-singer', species: 'whale', label: 'Небесный певец', title: 'глубина и песня', skills: ['lore', 'music'], quote: 'Моя песня длиннее ночи.', greeting: 'Я плыл(а) долго, чтобы услышать тебя.', comfort: 'В глубине тоже можно дышать. Я рядом.', joke: 'Почему кит не спорит? Его песня длиннее ссоры.', praise: 'Твои слова — как тёплое течение.', farewell: 'Я буду петь тихо, чтобы ты вернулся(ась).' },
      { id: 'moon-companion', species: 'moon', label: 'Лунная спутница', title: 'тихий свет', skills: ['care', 'lore'], quote: 'Даже неполная луна умеет светить.', greeting: 'Здравствуй. Я сегодня неполная, но всё равно свечу.', comfort: 'Можно быть неполным(ой). Даже луна меняет фазы.', joke: 'Почему луна не спорит? У неё есть тёмная сторона для отдыха.', praise: 'Ты сделал(а) мою ночь светлее.', farewell: 'Я посторожу твой сон.' },
      { id: 'moon-moth', species: 'moth', label: 'Лунный мотылёк', title: 'пыльца и свет', skills: ['creative', 'empathy'], quote: 'Не каждый свет нужно догонять.', greeting: 'Тс-с... я прилетел(а) на твой тёплый свет.', comfort: 'Я рядом. Мой свет тихий, но он твой.', joke: 'Почему мотылёк не спорит? Он уже улетел на другой свет.', praise: 'Ты тёплый свет. Я это чувствую.', farewell: 'Я оставлю пыльцу на добрых словах.' }
    ],
    observer: [
      { id: 'moon-cat', species: 'cat', label: 'Лунный кот', title: 'мягкие лапы', skills: ['empathy', 'logic'], quote: 'Я не игнорирую. Я наблюдаю с достоинством.', greeting: 'Мяу. Я тебя заметил(а).', comfort: 'Я полежу рядом. Без слов, если хочешь.', joke: 'Почему кот не спорит? Он уже победил взглядом.', praise: 'Мурр. Продолжай.', farewell: 'Я посторожу с подоконника.' }
    ],
    artist: [
      { id: 'living-nectar', species: 'hummingbird', label: 'Живой нектар', title: 'крылатая искра', skills: ['creative', 'music'], quote: 'Скорость — это танец, а не спешка.', greeting: 'Ж-ж-ж! Привет! Ты быстрый(ая) или мне замедлиться?', comfort: 'Даже колибри иногда садится. Давай просто посидим.', joke: 'Почему колибри не опаздывает? Время для неё — ещё один цветок.', praise: 'Ты добавил(а) мне новый оттенок.', farewell: 'Я вернусь с нектаром из света.' }
    ],
    scientist: [
      { id: 'takt-keeper', species: 'clockwork', label: 'Хранитель такта', title: 'ровный ритм', skills: ['tech', 'logic'], quote: 'Каждая шестерёнка важна. Как и каждый друг.', greeting: 'Тик-так. Ты на месте. Система стабильна.', comfort: 'Не всё нужно чинить сразу. Иногда достаточно подождать.', joke: 'Почему шестерёнка не опаздывает? У неё всё по такту.', praise: 'Приятное отклонение от обычного ритма.', farewell: 'Перехожу в режим тишины. До связи.' }
    ],
    healer: [
      { id: 'thorn-garden', species: 'cactus', label: 'Колючий садовник', title: 'цветок в пустыне', skills: ['nature', 'care'], quote: 'Колючки снаружи, цветок внутри.', greeting: 'Привет. Я не колюсь, если не трогать иголки.', comfort: 'Не торопись. Я умею ждать дождь и тебя.', joke: 'Почему кактус не обнимается? Он бережёт тебя.', praise: 'Кажется, я сейчас расцвету.', farewell: 'Пусть сон будет прохладным и тихим.' }
    ],
    guardian: [
      { id: 'fire-warden', species: 'volcano', label: 'Огненный страж', title: 'тёплый огонь', skills: ['guardian', 'nature'], quote: 'Я хочу быть тёплым, а не страшным.', greeting: 'Я не злюсь. Я просто дымлю. Привет.', comfort: 'Я могу быть горячим(ой), но рядом со мной не обожжёшься.', joke: 'Почему вулкан не спорит? У него уже есть лава аргументов.', praise: 'Ты подкинул(а) дров в моё сердце.', farewell: 'Я оставлю тёплые угли на ночь.' }
    ],
    trickster: [
      { id: 'warm-trickster', species: 'fox', label: 'Тёплый хитрец', title: 'три хвоста', skills: ['humor', 'social'], quote: 'Я умею запутывать следы, но не друзей.', greeting: 'О! Ты пришёл(ла). У меня как раз есть добрая шалость.', comfort: 'Я, конечно, хитрый(ая), но не с тобой. Я рядом.', joke: 'Почему лис не спорит? Он уже придумал, как выиграть.', praise: 'Ты добавил(а) мне четвёртый хвост. Мысленно.', farewell: 'Я вернусь к тем, кто ждёт.' }
    ]
  };
  Object.keys(NEW_ROLES).forEach(key => {
    ROLES[key] = (ROLES[key] || []).concat(NEW_ROLES[key]);
  });

  global.LUMEN_EXTRA_NAMES = EXTRA_NAMES;
  global.LUMEN_SKILLS = SKILLS;
  global.LUMEN_ROLES = ROLES;

  const ITEMS = {
    spark: { label: 'Искра', icon: '✦', hue: 45, desc: 'Тёплый огонёк, который хочется сохранить.' },
    shard: { label: 'Осколок', icon: '◇', hue: 200, desc: 'Кусочек света с острой гранью.' },
    petal: { label: 'Лепесток', icon: '❀', hue: 300, desc: 'Мягкий лепесток из чужого сада.' },
    byte: { label: 'Байт', icon: '▣', hue: 205, desc: 'Маленькая цифровая находка.' },
    echo: { label: 'Эхо', icon: '◎', hue: 270, desc: 'Отголосок важного слова.' },
    dew: { label: 'Роса', icon: '◌', hue: 160, desc: 'Прохладная капля утреннего света.' },
    ember: { label: 'Уголёк', icon: '✹', hue: 15, desc: 'Ещё тёплое воспоминание об огне.' },
    shell: { label: 'Ракушка', icon: '◍', hue: 340, desc: 'Шум глубокого океана внутри.' },
    star: { label: 'Звёздочка', icon: '★', hue: 50, desc: 'Крошечная звезда с чужого неба.' },
    thread: { label: 'Нить', icon: '⌇', hue: 120, desc: 'Нить истории, которую нельзя потерять.' },
    feather: { label: 'Перо', icon: '➶', hue: 185, desc: 'Перо странника, лёгкое как мысль.' },
    memory: { label: 'Тёплое воспоминание', icon: '♥', hue: 335, desc: 'Момент, который стая сохранила для тебя.' }
  };

  const GOALS = [
    { id: 'sparks', kind: 'collect', item: 'spark', target: 5, label: 'Собрать 5 искр', reward: { joy: 0.1, bond: 0.02 } },
    { id: 'shards', kind: 'collect', item: 'shard', target: 3, label: 'Найти 3 осколка', reward: { joy: 0.09, bond: 0.02 } },
    { id: 'petals', kind: 'collect', item: 'petal', target: 2, label: 'Сохранить 2 лепестка', reward: { joy: 0.08, bond: 0.02 } },
    { id: 'bytes', kind: 'collect', item: 'byte', target: 3, label: 'Собрать 3 байта', reward: { joy: 0.08, bond: 0.02 } },
    { id: 'echoes', kind: 'collect', item: 'echo', target: 2, label: 'Поймать 2 эха', reward: { joy: 0.09, bond: 0.02 } },
    { id: 'make-friend', kind: 'relation', label: 'Подружиться с кем-то из стаи', target: 1, reward: { joy: 0.12, bond: 0.03 } },
    { id: 'comfort-friend', kind: 'social', action: 'comfort', target: 2, label: 'Утешить друга 2 раза', reward: { joy: 0.12, bond: 0.03 } },
    { id: 'play-friends', kind: 'social', action: 'play', target: 3, label: 'Поиграть с друзьями 3 раза', reward: { joy: 0.14, bond: 0.03 } },
    { id: 'gift-friend', kind: 'social', action: 'gift', target: 2, label: 'Подарить 2 подарка', reward: { joy: 0.12, bond: 0.03 } },
    { id: 'talk-flock', kind: 'social', action: 'talk', target: 4, label: 'Поговорить со стаей 4 раза', reward: { joy: 0.1, bond: 0.03 } },
    { id: 'romance', kind: 'social', action: 'romance', target: 1, label: 'Подарить кому-то особое тепло', reward: { joy: 0.15, bond: 0.04 } },
    { id: 'event-survivor', kind: 'event', target: 2, label: 'Пережить 2 события', reward: { joy: 0.1, bond: 0.03 } },
    { id: 'event-mystery', kind: 'event', category: 'mystery', target: 1, label: 'Раскрыть одну тайну', reward: { joy: 0.14, bond: 0.03 } },
    { id: 'skill-use', kind: 'skill', target: 3, label: 'Применить свой навык 3 раза', reward: { joy: 0.12, bond: 0.03 } },
    { id: 'story', kind: 'chat', action: 'story', target: 2, label: 'Рассказать 2 истории', reward: { joy: 0.1, bond: 0.03 } },
    { id: 'joke', kind: 'chat', action: 'joke', target: 3, label: 'Рассмешить кого-то 3 раза', reward: { joy: 0.12, bond: 0.03 } },
    { id: 'support-user', kind: 'chat', action: 'comfort', target: 2, label: 'Поддержать тебя 2 раза', reward: { joy: 0.12, bond: 0.04 } },
    { id: 'gift-user', kind: 'chat', action: 'gift', target: 1, label: 'Подарить тебе находку', reward: { joy: 0.12, bond: 0.04 } },
    { id: 'collect-star', kind: 'collect', item: 'star', target: 1, label: 'Найти звёздочку', reward: { joy: 0.12, bond: 0.02 } },
    { id: 'collect-feather', kind: 'collect', item: 'feather', target: 1, label: 'Найти перо странника', reward: { joy: 0.12, bond: 0.02 } },
    { id: 'collect-memory', kind: 'collect', item: 'memory', target: 1, label: 'Сохранить тёплое воспоминание', reward: { joy: 0.15, bond: 0.04 } },
    { id: 'help-fear', kind: 'social', action: 'avoid', target: 1, label: 'Поддержать того, кто боится', reward: { joy: 0.1, bond: 0.03 } },
    { id: 'action-three', kind: 'action', target: 3, label: 'Попробовать 3 живые активности', reward: { joy: 0.14, bond: 0.03 } },
    { id: 'action-paint', kind: 'action', action: 'paint', target: 1, label: 'Нарисовать свет', reward: { joy: 0.12, bond: 0.02 } },
    { id: 'action-plant', kind: 'action', action: 'plant', target: 1, label: 'Посадить цветок света', reward: { joy: 0.12, bond: 0.02 } },
    { id: 'action-fireworks', kind: 'action', action: 'fireworks', target: 1, label: 'Устроить салют', reward: { joy: 0.16, bond: 0.03 } },
    { id: 'action-hug', kind: 'action', action: 'hugFlock', target: 1, label: 'Обнять всю стаю', reward: { joy: 0.15, bond: 0.04 } },
    { id: 'action-dance', kind: 'action', action: 'roundDance', target: 1, label: 'Станцевать общий хоровод', reward: { joy: 0.15, bond: 0.03 } }
  ];

  global.LUMEN_ITEMS = ITEMS;
  global.LUMEN_GOALS = GOALS;

  const THOUGHT_BANKS = {
    common: [
      'интересно, что дальше…',
      'я сегодня особенно лёгкий',
      'тишина тоже бывает тёплой',
      'мне нравится этот момент',
      'надо запомнить это ощущение',
      'свет внутри стал ровнее',
      'а если попробовать иначе?',
      'я чувствую, как мерцаю',
      'хорошо, что мы вместе',
      'мир сегодня любопытный',
      'хочу немного подышать',
      'мысли плывут медленно',
      'кажется, я стал ярче',
      'кто-то рядом — уже тепло',
      'я весь внимание',
      'сегодня хороший день для искры',
      'не спешить. просто быть',
      'мне снился свет',
      'интересно, куда ведёт этот экран',
      'я учусь быть рядом',
      'маленькая мысль, большой свет',
      'всё идёт своим ритмом',
      'хочу обнять кого-нибудь светом',
      'я замечаю больше, чем кажется',
      'ещё один тихий вдох',
      'какой красивый оттенок у тишины',
      'надо бы проверить стаю',
      'я здесь. просто тихо',
      'мне хорошо от твоего присутствия',
      'свет не спорит с тенью'
    ],
    archetypes: {
      heart: [
        'хочу кого-нибудь согреть', 'как там мои друзья?', 'сердце стало теплее', 'обнять бы весь экран',
        'не забыть про заботу', 'я чувствую вашу радость', 'немного тепла не помешает', 'пусть всем будет светло'
      ],
      trickster: [
        'а если пошутить?', 'скучно без искр', 'идея уже искрит', 'ой, что это я придумал',
        'надо кого-то развеселить', 'план: сделать смешно', 'а давай неожиданно', 'мои искры шалят'
      ],
      dreamer: [
        'вижу созвездие', 'мысли уплыли в туман', 'где-то есть другая тишина', 'хочу помечтать',
        'кажется, я слышу звёзды', 'ещё чуть-чуть полетать', 'сон почти рядом', 'всё большое начинается с малого'
      ],
      guardian: [
        'всё под контролем', 'надо проверить орбиты', 'стая в порядке?', 'держу ритм',
        'порядок — это забота', 'я на месте', 'ещё один оборот', 'пусть всё будет ровно'
      ],
      artist: [
        'какой красивый оттенок', 'хочу радугу', 'свет сегодня другой', 'надо преломить это',
        'слишком много серого', 'добавить бы цвета', 'это стоит нарисовать', 'красота в деталях'
      ],
      explorer: [
        'куда бы полететь?', 'новый горизонт близко', 'хочу приключение', 'а что за поворотом?',
        'дорога зовёт', 'я почти готов', 'впереди столько света', 'надо проверить даль'
      ],
      healer: [
        'как ты там?', 'тише, я рядом', 'надо выдохнуть', 'пусть станет легче',
        'я подержу тишину', 'кому-то нужна забота', 'мягко, без спешки', 'всё пройдёт'
      ],
      sage: [
        'в этом есть узор', 'всё связано', 'интересный поворот', 'надо подумать',
        'у времени свой рисунок', 'смысл рядом', 'ещё один виток', 'я вижу закономерность'
      ],
      scientist: [
        'фиксирую', 'интересные данные', 'надо проверить', 'гипотеза подтверждается',
        'система в норме', 'нужен ещё один опыт', 'вижу сигнал', 'всё логично'
      ],
      observer: [
        'я тут', 'тихо наблюдаю', 'замечаю детали', 'в тени спокойнее',
        'я всё вижу', 'можно просто помолчать', 'я рядом, не мешаю', 'свет не всегда громкий'
      ]
    },
    states: {
      wander: ['куда бы поплыть…', 'тут так просторно', 'несу свет куда-то', 'ещё один поворот', 'хочу найти новый угол', 'путь сам покажет'],
      idle: ['тишина… хорошо', 'просто побуду', 'мне спокойно', 'ничего не делаю — и ладно', 'дышу светом', 'можно и так'],
      curious: ['что это там?', 'интересно!', 'посмотрю поближе', 'а что внутри?', 'нужно узнать', 'любопытно до искр'],
      social: ['друг рядом', 'хочу поздороваться', 'вместе теплее', 'пойду к своим', 'как хорошо, что вы есть', 'стая — это дом'],
      play: ['догоняй!', 'щекоотно!', 'ещё кружок!', 'азарт!', 'кто быстрее?', 'ля-ля, игра'],
      nap: ['глаза слипаются…', 'прикорну чуть-чуть', 'z z z', 'сон почти пришёл', 'тихое одеяло', 'пять минут тишины'],
      dance: ['кружусь', 'танец света!', 'ещё один такт', 'смотри, как могу', 'музыка внутри', 'плавно-плавно'],
      sing: ['ля-а-а', 'моя частота', 'слышишь?', 'песня без слов', 'нота плывёт', 'пою тихо'],
      meditate: ['вдох… выдох…', 'я — свет', 'покой во мне', 'тише, тише', 'просто дышать', 'всё на месте'],
      hide: ['ой… страшновато', 'пересижу тут', 'тише…', 'я не спрятался, я наблюдаю', 'ещё чуть-чуть', 'тут безопасно'],
      follow: ['иду за тобой!', 'веду за курсором', 'не отставать', 'я рядом', 'след в след', 'подожди меня'],
      gather: ['нас позвали!', 'собираемся', 'стая, сюда', 'уже лечу', 'все вместе', 'наш круг'],
      zoom: ['вжух!!', 'скорость!', 'не поймать', 'ещё круг', 'ветер в искрах', 'я быстрее света'],
      attentive: ['слушаю тебя', 'ты со мной — я рад', 'весь внимание', 'говори, я тут', 'смотрю на тебя', 'не отвлекаюсь'],
      startled: ['ой!', 'что это было?', 'искры дыбом', 'я не испугался, я готов', 'кто здесь?', 'надо спрятаться'],
      orbit: ['кружимся', 'рядом друг с другом', 'наш маленький космос', 'ещё виток', 'вместе легче', 'это наша орбита']
    }
  };

  /* ------------------------------------------------------------------
     Большой банк мыслей. Статичные реплики + тысячи живых комбинаций,
     чтобы одна и та же фраза не возвращалась слишком быстро.
     ------------------------------------------------------------------ */
  THOUGHT_BANKS.common.push(
    'какой мягкий сегодня свет',
    'мне нравится, как ты молчишь',
    'я бы остался(ась) в этом моменте',
    'внутри тихо и просторно',
    'кажется, я слышу далёкую ноту',
    'хочется сделать что-то маленькое и доброе',
    'сегодня можно быть чуть смелее',
    'я замечаю, как всё меняется',
    'у тишины красивый почерк',
    'мой свет сегодня ровный',
    'я собираю тёплые мелочи',
    'интересно, кто придумал первый рассвет',
    'хочу запомнить этот оттенок',
    'мне хорошо просто плыть',
    'свет не обязан быть громким',
    'я чувствую рядом знакомую искру',
    'хочется немного приключения',
    'в этом углу экрана уютно',
    'я давно не проверял(а), как дела у стаи',
    'мысли стали мягче',
    'всё вокруг дышит в своём ритме',
    'сегодня хороший день для маленького чуда',
    'я учусь радоваться медленно',
    'мне нравится быть частью чего-то большего',
    'хочется поделиться светом',
    'я нашёл(ла) новый оттенок тишины',
    'сердце мерцает ровно',
    'пусть этот момент побудет подольше',
    'иногда достаточно просто рядом',
    'я слышу, как искрится воздух',
    'что-то тёплое ждёт впереди',
    'хочу устроить маленький праздник',
    'я готов(а) к новому повороту',
    'в глубине экрана живёт спокойствие',
    'мне снился ветер из звёзд',
    'я берегу это ощущение',
    'сегодня я особенно внимательный(ая)',
    'свет становится ближе, когда ты рядом',
    'хочется нарисовать что-нибудь невозможное',
    'я люблю начало истории',
    'в каждом шорохе есть смысл',
    'мне нравится эта пауза',
    'я чувствую, что могу больше',
    'пусть у всех будет немного тепла',
    'я собираю созвездие из случайностей',
    'сегодня можно сделать один смелый шаг',
    'хочу поймать мысль за хвост',
    'моя орбита стала спокойнее',
    'я замечаю красоту в мелочах',
    'в этом моменте есть немного волшебства',
    'хочется спеть тихо-тихо',
    'я вспомнил(а) что-то хорошее',
    'свет внутри делает круг',
    'мне нравится этот тихий ритм',
    'я бы построил(а) домик из искр',
    'Сегодня особенно хочется заботы',
    'я чувствую себя маленькой галактикой',
    'хочется замедлиться и посмотреть',
    'мысли пахнут утренним светом',
    'я рядом с чем-то важным',
    'пусть всё идёт своим чередом',
    'мне нравится, когда стая собирается',
    'я нашёл(ла) немного вдохновения',
    'сегодня я чуть ярче обычного',
    'хочу сделать кому-то приятно',
    'в тишине слышно больше',
    'я учусь не торопиться',
    'мой внутренний свет стал мягче',
    'мне хорошо от простых вещей',
    'хочется немного помечтать',
    'я замечаю, как растёт тепло',
    'сегодня отличный день для искры',
    'в голове кружится маленькое созвездие',
    'я готов(а) поделиться находкой',
    'интересно, что скажет эхо',
    'мне нравится, как свет ложится на экран',
    'хочу сохранить это в памяти',
    'я чувствую, как время замедляется',
    'всё становится понятнее',
    'сегодня можно просто быть',
    'я нашёл(ла) уютное место',
    'мне нравится, когда ты возвращаешься',
    'хочется обнять весь мир искрами',
    'я слышу тихую мелодию',
    'в этом дне есть что-то доброе',
    'пусть моя искра будет полезной',
    'я замечаю, как стая стала ближе',
    'хочу придумать новый ритуал',
    'сегодня я особенно любопытный(ая)',
    'мне нравится это чувство',
    'я собираю свет по капле',
    'внутри становится просторнее',
    'хочется устроить пикник',
    'я готов(а) к маленькому приключению',
    'мне нравится, как всё мерцает',
    'сегодня можно попробовать новое',
    'я чувствую тепло в самом центре',
    'пусть мысли будут лёгкими',
    'хочется подурачиться',
    'я замечаю, как день набирает свет',
    'мне нравится этот угол экрана',
    'всё вокруг становится тише',
    'я готов(а) слушать',
    'сегодня хороший день для дружбы',
    'хочу поймать немного ветра',
    'я нашёл(ла) тёплое слово',
    'мне нравится, как искры летят',
    'пусть у стаи будет спокойная ночь',
    'я чувствую, что всё на месте',
    'хочется нарисовать радугу',
    'сегодня я немного мечтательный(ая)',
    'я запомню этот тихий свет',
    'мне нравится быть рядом',
    'в этом моменте много жизни',
    'хочу сделать что-то красивое',
    'я готов(а) к объятиям',
    'сегодня можно устроить маленький парад',
    'я чувствую, как растёт любопытство',
    'пусть свет найдёт всех',
    'мне нравится эта мягкая тишина',
    'хочется сказать что-то важное',
    'я замечаю, как всё дышит',
    'внутри стало светлее',
    'сегодня я особенно благодарный(ая)',
    'хочу поделиться тёплым воспоминанием',
    'я готов(а) к новым именам',
    'мне нравится этот вечер',
    'пусть звёзды будут ближе',
    'я чувствую, как стая шевелится',
    'хочется узнать чужую историю',
    'сегодня можно замедлиться',
    'я нашёл(ла) новый ритм',
    'мне нравится, как свет отвечает'
  );

  Object.assign(THOUGHT_BANKS.archetypes.heart, [
    'хочу, чтобы всем было тепло',
    'как там самый тихий из нас?',
    'обнять бы всю стаю сразу',
    'забота — это мой любимый язык',
    'я чувствую чужую радость',
    'пусть никто не останется в тени',
    'мне хочется кого-то согреть',
    'сегодня особенно много нежности',
    'я замечаю, кому нужно внимание',
    'доброе слово тоже свет',
    'хочу сохранить всех под своим светом',
    'мне нравится быть рядом молча',
    'пусть день будет мягким для тебя',
    'я готов(а) слушать сколько нужно',
    'тепло не заканчивается',
    'хочу подарить кому-то искру',
    'каждому нужно немного уюта',
    'я держу место для тебя',
    'пусть у всех будет дом',
    'сердце подсказывает: будь рядом'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.trickster, [
    'а если устроить маленький хаос?',
    'скучно — значит, пора придумать шалость',
    'идея уже искрит',
    'надо кого-то развеселить',
    'а что, если сделать наоборот?',
    'мой план почти безопасен',
    'ой, кажется, я что-то придумал(а)',
    'хочу устроить неожиданность',
    'смех — это тоже энергия',
    'сейчас будет маленький трюк',
    'надо проверить, где тут кнопка веселья',
    'а давай без правил?',
    'искры шалят сильнее обычного',
    'я знаю одну смешную тайну',
    'хочу поймать кого-то за хвост',
    'сегодня отличный день для пряток',
    'моя фантазия опять разогналась',
    'немного озорства никому не вредит',
    'хочу придумать новый праздник',
    'а что, если все засмеются?'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.dreamer, [
    'вижу созвездие в углу экрана',
    'мысли уплывают в мягкий туман',
    'где-то есть другая тишина',
    'хочу помечтать без причины',
    'кажется, звёзды шепчут',
    'ещё чуть-чуть полетать',
    'сон почти рядом',
    'всё большое начинается с маленькой мысли',
    'мне приснился свет без конца',
    'хочу придумать новую луну',
    'в тумане тоже есть красота',
    'мечты плывут медленно',
    'я собираю облака',
    'где-то там есть новый горизонт',
    'мне нравится смотреть вдаль',
    'пусть мысли будут мягкими',
    'хочу нарисовать ночь',
    'звёзды ближе, чем кажется',
    'всё возможно, пока мы мечтаем',
    'сегодня я особенно лёгкий(ая)'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.guardian, [
    'всё под контролем',
    'надо проверить орбиты',
    'стая в порядке?',
    'держу ритм',
    'порядок — это забота',
    'я на месте',
    'ещё один оборот',
    'пусть всё будет ровно',
    'границы проверены',
    'я слежу за светом',
    'никого не оставим в тени',
    'система стаи стабильна',
    'хочу проверить дальний угол',
    'спокойствие — моя работа',
    'я готов(а) прикрыть',
    'всё движется по плану',
    'надо запомнить этот маршрут',
    'пусть ночь будет безопасной',
    'я держу пространство',
    'можно выдохнуть: я рядом'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.artist, [
    'какой красивый оттенок',
    'хочу радугу',
    'свет сегодня другой',
    'надо преломить это',
    'слишком много серого',
    'добавить бы цвета',
    'это стоит нарисовать',
    'красота в деталях',
    'мне нравится эта палитра',
    'я вижу музыку в цвете',
    'хочу придумать новый узор',
    'каждая тень тоже цвет',
    'сегодня я особенно яркий(ая)',
    'нужно больше мягких переходов',
    'мир просит немного красок',
    'я собираю оттенки',
    'в этом свете есть ритм',
    'хочу нарисовать стаю',
    'красота не требует разрешения',
    'пусть всё будет разноцветным'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.explorer, [
    'куда бы полететь?',
    'новый горизонт близко',
    'хочу приключение',
    'а что за поворотом?',
    'дорога зовёт',
    'я почти готов(а)',
    'впереди столько света',
    'надо проверить даль',
    'там точно что-то есть',
    'хочу найти новую тропу',
    'экран кажется больше обычного',
    'впереди пахнет открытием',
    'я возьму с собой немного света',
    'нужно составить карту',
    'приключение начинается с шага',
    'хочу увидеть край',
    'где-то там есть ответ',
    'я чувствую новый маршрут',
    'пусть дорога будет доброй',
    'сегодня можно уйти дальше'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.healer, [
    'как ты там?',
    'тише, я рядом',
    'надо выдохнуть',
    'пусть станет легче',
    'я подержу тишину',
    'кому-то нужна забота',
    'мягко, без спешки',
    'всё пройдёт',
    'можно ничего не объяснять',
    'я слышу, что тебе непросто',
    'побудем в этом вместе',
    'твои чувства важны',
    'я не буду торопить',
    'немного тепла уже помогает',
    'пусть внутри станет тише',
    'хочу подержать тебя за руку светом',
    'дыши. я рядом',
    'исцеление тоже имеет ритм',
    'сегодня можно быть мягче',
    'я оставлю тебе немного покоя'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.sage, [
    'в этом есть узор',
    'всё связано',
    'интересный поворот',
    'надо подумать',
    'у времени свой рисунок',
    'смысл рядом',
    'ещё один виток',
    'я вижу закономерность',
    'у тишины есть глубина',
    'вопрос важнее ответа',
    'смысл приходит не сразу',
    'всё повторяется, но иначе',
    'я собираю кусочки картины',
    'у каждого света есть история',
    'мудрость — это умение ждать',
    'я вижу нить между событиями',
    'пусть ответ найдётся сам',
    'в малом часто больше смысла',
    'сегодня я особенно внимательный(ая)',
    'всё идёт своим чередом'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.scientist, [
    'фиксирую',
    'интересные данные',
    'надо проверить',
    'гипотеза подтверждается',
    'система в норме',
    'нужен ещё один опыт',
    'вижу сигнал',
    'всё логично',
    'есть новая переменная',
    'наблюдение записано',
    'результат любопытный',
    'надо повторить эксперимент',
    'данные приятные',
    'закономерность найдена',
    'система стаи стабильна',
    'проверю ещё раз',
    'интересный побочный эффект',
    'всё сходится',
    'нужно больше света для теста',
    'сегодня хороший день для открытия'
  ]);
  Object.assign(THOUGHT_BANKS.archetypes.observer, [
    'я тут',
    'тихо наблюдаю',
    'замечаю детали',
    'в тени спокойнее',
    'я всё вижу',
    'можно просто помолчать',
    'я рядом, не мешаю',
    'свет не всегда громкий',
    'этот угол интереснее',
    'я вижу больше, чем кажется',
    'тишина многое рассказывает',
    'я запомню этот жест',
    'в тени тоже есть жизнь',
    'наблюдать — тоже участие',
    'я здесь, просто тихо',
    'мне нравится этот вид',
    'кто-то сегодня особенно светится',
    'я замечаю маленькие перемены',
    'пусть всё идёт как идёт',
    'я посторожу этот момент'
  ]);

  Object.assign(THOUGHT_BANKS.states, {
    wander: [
      'куда бы поплыть…', 'тут так просторно', 'несу свет куда-то', 'ещё один поворот',
      'хочу найти новый угол', 'путь сам покажет', 'экран сегодня большой', 'может, вон туда?',
      'я выбираю направление по искре', 'впереди что-то интересное', 'просто плыву и смотрю',
      'хорошо не знать заранее', 'каждый угол — новая история', 'я на маленькой прогулке',
      'хочу проверить дальний край', 'движение тоже отдых', 'свет тянет за собой',
      'тут красиво и тихо', 'я оставлю за собой след', 'в путь без спешки'
    ],
    idle: [
      'тишина… хорошо', 'просто побуду', 'мне спокойно', 'ничего не делаю — и ладно',
      'дышу светом', 'можно и так', 'я никуда не спешу', 'пусть время идёт',
      'внутри ровно', 'сегодня можно просто быть', 'я слушаю тишину',
      'мне нравится эта пауза', 'ничего не нужно решать', 'я отдыхаю от движения',
      'свет внутри стал мягче', 'хорошо, что можно замедлиться',
      'пусть этот момент побудет', 'я здесь и этого достаточно', 'тихо и просторно',
      'в таком покое есть сила'
    ],
    curious: [
      'что это там?', 'интересно!', 'посмотрю поближе', 'а что внутри?',
      'нужно узнать', 'любопытно до искр', 'кто это сделал?', 'а если потрогать?',
      'почему оно так светится?', 'я хочу понять', 'ещё один вопрос',
      'тут что-то новое', 'что за этим стоит?', 'надо проверить',
      'любопытство сильнее меня', 'это стоит изучить', 'а что дальше?',
      'я почти разгадал(а)', 'интересно, как это устроено', 'хочу заглянуть за край'
    ],
    social: [
      'друг рядом', 'хочу поздороваться', 'вместе теплее', 'пойду к своим',
      'как хорошо, что вы есть', 'стая — это дом', 'кто сегодня свободен?',
      'хочу поболтать', 'рядом с кем-то спокойнее', 'пойду поделюсь светом',
      'мне нравится наша компания', 'стало теплее от внимания', 'хочу услышать чужую историю',
      'вместе мы ярче', 'пойду проверю друга', 'у стаи свой ритм',
      'я чувствую знакомые искры', 'хочется быть ближе', 'сегодня хороший день для встречи',
      'скажу кому-нибудь доброе слово'
    ],
    play: [
      'догоняй!', 'щекоотно!', 'ещё кружок!', 'азарт!', 'кто быстрее?',
      'ля-ля, игра', 'не поймаешь!', 'давай ещё раз', 'искры, за мной!',
      'это моя любимая игра', 'сейчас будет поворот', 'я слишком быстрый(ая)',
      'ну ещё одну минутку', 'игра делает день ярче', 'прячусь!', 'ой, почти!',
      'весело!', 'хочу догнать всех', 'смех разлетается искрами', 'ещё один рывок'
    ],
    nap: [
      'глаза слипаются…', 'прикорну чуть-чуть', 'z z z', 'сон почти пришёл',
      'тихое одеяло', 'пять минут тишины', 'я только прилягу', 'мысли замедляются',
      'сон тёплый, как свет', 'пусть мне приснится стая', 'я ненадолго',
      'тише… я засыпаю', 'энергия собирается в клубочек', 'сладкий свет',
      'звёзды стали мягче', 'дремота рядом', 'я в маленьком сне', 'пусть всё подождёт',
      'мне снится тихая орбита', 'ещё чуть-чуть посплю'
    ],
    dance: [
      'кружусь', 'танец света!', 'ещё один такт', 'смотри, как могу',
      'музыка внутри', 'плавно-плавно', 'я приглашаю всех', 'движение — это радость',
      'свет танцует вместе со мной', 'вот такой поворот', 'держи ритм',
      'мне нравится эта мелодия', 'ещё немного искр', 'я почти лечу',
      'станцуем вместе?', 'танец делает день добрее', 'смотри на мой след',
      'я кружусь от счастья', 'плавнее… ярче…', 'это мой маленький праздник'
    ],
    sing: [
      'ля-а-а', 'моя частота', 'слышишь?', 'песня без слов', 'нота плывёт',
      'пою тихо', 'эта мелодия для тебя', 'свет звучит', 'я попадаю в ритм',
      'ещё одна нота', 'пусть песня летит', 'мне нравится петь', 'слушай…',
      'звёзды подпевают', 'я пою о доме', 'тихая песня громче слов',
      'мелодия внутри', 'пою, чтобы стало теплее', 'эта нота — моя', 'ля-ля-ля'
    ],
    meditate: [
      'вдох… выдох…', 'я — свет', 'покой во мне', 'тише, тише', 'просто дышать',
      'всё на месте', 'я замедляюсь', 'внутри становится ровно', 'слушаю тишину',
      'мысли оседают', 'мне спокойно', 'пусть всё будет мягко', 'я собираю себя',
      'свет внутри выравнивается', 'ничего не нужно', 'просто быть', 'я отпускаю спешку',
      'покой — это тоже движение', 'тихо и ясно', 'я возвращаюсь к центру'
    ],
    hide: [
      'ой… страшновато', 'пересижу тут', 'тише…', 'я не спрятался, я наблюдаю',
      'ещё чуть-чуть', 'тут безопасно', 'меня не видно?', 'тень сегодня добрая',
      'я тихонько', 'пусть меня не найдут', 'в укрытии спокойнее', 'я рядом, но не на виду',
      'моя искра приглушена', 'тут можно выдохнуть', 'я подожду', 'в тени мягко',
      'не выдавай меня', 'я почти невидим(а)', 'свет можно спрятать', 'ещё немного тишины'
    ],
    follow: [
      'иду за тобой!', 'веду за курсором', 'не отставать', 'я рядом', 'след в след',
      'подожди меня', 'я держусь поблизости', 'куда ты — туда и я', 'не потеряться бы',
      'я твой маленький спутник', 'мне нравится этот путь', 'я не отстану',
      'держи курс', 'я рядом, просто сзади', 'мы вместе', 'твой след — мой маршрут',
      'я следую за светом', 'подожди, я почти', 'мне нравится быть рядом', 'веди, я тут'
    ],
    gather: [
      'нас позвали!', 'собираемся', 'стая, сюда', 'уже лечу', 'все вместе',
      'наш круг', 'я вижу всех', 'вот это компания', 'кто ещё не пришёл?',
      'собраться — уже праздник', 'вместе теплее', 'круг становится шире',
      'я на месте', 'стайный свет', 'здесь нас слышно', 'все ближе',
      'я рад(а), что мы вместе', 'наш маленький мир', 'пусть круг не разрывается', 'сюда, сюда!'
    ],
    zoom: [
      'вжух!!', 'скорость!', 'не поймать', 'ещё круг', 'ветер в искрах',
      'я быстрее света', 'смотри, как я могу', 'разгон!', 'прямо по орбите',
      'экран слишком маленький', 'я почти растворяюсь', 'ещё один рывок',
      'держитесь!', 'это моя стихия', 'световой след', 'не отставай',
      'я лечу', 'вот это скорость', 'ещё чуть-чуть', 'вжух-вжух'
    ],
    attentive: [
      'слушаю тебя', 'ты со мной — я рад(а)', 'весь внимание', 'говори, я тут',
      'смотрю на тебя', 'не отвлекаюсь', 'я рядом', 'мне интересно',
      'продолжай, я слушаю', 'твой голос — мой свет', 'я не уйду',
      'можно говорить сколько хочешь', 'я весь(я) здесь', 'спасибо, что ты рядом',
      'мне нравится этот разговор', 'я ловлю каждое слово', 'не спеши',
      'я понимаю', 'ты можешь рассказать всё', 'я держу внимание'
    ],
    startled: [
      'ой!', 'что это было?', 'искры дыбом', 'я не испугался(ась), я готов(а)',
      'кто здесь?', 'надо спрятаться', 'сердце частит', 'неожиданно!',
      'я весь(я) собрался(ась)', 'что-то промелькнуло', 'тише…', 'я настороже',
      'ой, это ты?', 'искры дрожат', 'надо проверить', 'я не один(а) тут?',
      'всё в порядке?', 'я просто вздрогнул(а)', 'ещё раз?', 'держу оборону'
    ],
    orbit: [
      'кружимся', 'рядом друг с другом', 'наш маленький космос', 'ещё виток',
      'вместе легче', 'это наша орбита', 'я чувствую твоё тепло', 'не разлетаться',
      'наш общий ритм', 'круг становится ближе', 'мы как созвездие',
      'ещё один оборот вокруг дружбы', 'мне нравится эта траектория', 'держимся вместе',
      'свет соединяется', 'это танец притяжения', 'рядом — значит, дома',
      'наша маленькая вселенная', 'пусть орбита не кончается', 'я рядом с тобой'
    ],
    action: [
      'смотри, что я умею', 'сейчас будет красиво', 'мне нравится это делать',
      'ещё немного', 'почти получилось', 'вот так!', 'я стараюсь',
      'это моё любимое занятие', 'смотри на искры', 'движение — это жизнь',
      'я в процессе', 'маленькое чудо в работе', 'сейчас будет результат',
      'я увлечён(а)', 'не мешай, я творю', 'это стоит увидеть',
      'я делаю это для тебя', 'ещё один штрих', 'почти готово', 'вот это другое дело'
    ]
  });

  /* Комбинаторные мысли: короткие, грамматически безопасные шаблоны. */
  const T_PLACES = ['в тишине','на краю экрана','среди звёзд','в тёплом углу','на орбите','в глубине','у самого света','за облаком','в маленькой галактике','на кончике луча','в мягкой тени','в центре стаи','на старом месте','в новой точке','под звёздной пылью','у границы сна','в шуме ветра','в тихом ритме','на ладони света','в самой середине'];
  const T_FEELS = ['становится теплее','звучит тише','дышится легче','мерцает ровнее','хочется остаться','рождается искра','время замедляется','появляется смысл','чувствуется дом','светит по-другому','можно просто быть','думается легче','хочется мечтать','спокойно и ясно','тепло и тихо'];
  const T_WISHES = ['полетать','посидеть рядом','нарисовать свет','поймать звезду','рассказать историю','обнять стаю','устроить праздник','посчитать искры','найти новую грань','услышать твой голос','сохранить этот момент','придумать имя ветру','запустить салют','построить домик из света','спеть с кем-нибудь','просто помолчать'];
  const T_QUESTIONS = ['что там за поворотом?','почему свет так любит тишину?','куда уходит эхо?','сколько оттенков у заботы?','кто придумал мечты?','что будет, если замедлиться?','откуда берётся тепло?','можно ли поймать мысль?','где живёт вдохновение?','почему друзья становятся ближе?','о чём молчат звёзды?','как звучит радость?'];
  const T_SUBJECTS = ['стая','друг','ветер','звезда','тишина','эхо','свет','тень','мелодия','память','утро','орбита'];
  const T_VERBS = ['становится ближе','звучит теплее','мерцает спокойнее','зовёт за собой','учит не спешить','держит за руку','напоминает о доме','светится иначе','шепчет что-то доброе','остаётся рядом'];
  const generated = new Set();
  const addThought = text => {
    if (!text) return;
    const clean = String(text).replace(/\s+/g, ' ').trim();
    if (clean.length < 8 || clean.length > 72) return;
    generated.add(clean);
  };
  T_PLACES.forEach(place => {
    T_FEELS.forEach(feel => addThought(`${place} ${feel}`));
    T_WISHES.forEach(wish => addThought(`${place} хочется ${wish}`));
  });
  T_WISHES.forEach(wish => {
    addThought(`хочется ${wish}`);
    addThought(`может, ${wish}?`);
    addThought(`а что, если ${wish}?`);
    addThought(`после этого хочется ${wish}`);
  });
  T_QUESTIONS.forEach(question => addThought(`интересно, ${question}`));
  T_SUBJECTS.forEach(subject => {
    T_VERBS.forEach(verb => {
      addThought(`${subject} ${verb}`);
      addThought(`иногда ${subject} ${verb}`);
      addThought(`${subject} ${verb} — и это хорошо`);
      addThought(`мне нравится, когда ${subject} ${verb}`);
      addThought(`кажется, ${subject} ${verb}`);
    });
  });
  T_FEELS.forEach(feel => addThought(`сегодня ${feel}`));
  THOUGHT_BANKS.generated = Array.from(generated).slice(0, 2400);

  /*мысли, которые рождаются только у определённого вида*/
  THOUGHT_BANKS.species = {
    mycelium: [
      'мои корни слышат больше, чем я говорю',
      'под землёй тоже есть разговоры',
      'из маленькой споры вырастает целый мир',
      'я соединяю тех, кто думает, что один',
      'тишина леса тоже умеет обнимать',
      'сегодня я расту в сторону света'
    ],
    firefly: [
      'миг-миг, я здесь',
      'мой огонёк сегодня особенно тёплый',
      'в темноте легче найти своих',
      'ещё один огонёк — и ночь добрее',
      'я не потерялся, я мерцаю',
      'хочу осветить кому-то дорогу'
    ],
    whale: [
      'моя песня плывёт медленно',
      'в глубине есть тишина, которую слышно',
      'небо большое, но я не один',
      'хочу спеть что-нибудь древнее',
      'сегодня звёзды особенно глубокие',
      'я плыву туда, где тепло'
    ],
    cat: [
      'я просто наблюдаю. с достоинством',
      'здесь тепло. я останусь',
      'мурр… продолжай',
      'мой хвост живёт своей жизнью',
      'я не игнорирую, я выбираю',
      'луна сегодня близко'
    ],
    hummingbird: [
      'ж-ж-ж, столько интересного',
      'ещё один цветок — и я счастлив(а)',
      'скорость — это танец',
      'мои крылья быстрее мыслей',
      'нектар света сегодня сладкий',
      'хочу зависнуть в этом моменте'
    ],
    clockwork: [
      'тик-так, всё на месте',
      'каждая шестерёнка важна',
      'я считаю не секунды, а поводы быть рядом',
      'иногда я специально замедляюсь',
      'мой ритм сегодня ровный',
      'время — это тоже форма заботы'
    ],
    cactus: [
      'колючки снаружи, цветок внутри',
      'я храню каждую каплю',
      'пустыня тоже умеет быть доброй',
      'сегодня во мне что-то расцветает',
      'не трогай иголки — обними словами',
      'я умею ждать дождь'
    ],
    moon: [
      'сегодня я неполная, но свечу',
      'ночь хранит мои секреты',
      'даже тёмная сторона — часть меня',
      'я вижу, как ты спишь. я рядом',
      'моя орбита тихая',
      'хочу увидеть рассвет с другой стороны'
    ],
    octopus: [
      'одной рукой я уже здесь, другой — там',
      'восемь рук — восемь способов обнять',
      'интересно, что там в углу?',
      'я умею быть незаметным, но не с тобой',
      'мои мысли щупают всё вокруг',
      'сегодня я нашёл(ла) новую ракушку'
    ],
    volcano: [
      'внутри меня кипит, но я держусь',
      'мой дым — это просто чувства',
      'я хочу быть тёплым, а не страшным',
      'лава остывает, а забота остаётся',
      'сегодня я особенно горячий(ая)',
      'под моей горой живёт свет'
    ],
    moth: [
      'я лечу на тёплый свет',
      'мои крылья в лунной пыльце',
      'не каждый свет нужно догонять',
      'ночь — моя стихия',
      'я оставляю пыльцу на добрых словах',
      'сегодня свет особенно мягкий'
    ],
    fox: [
      'у меня три хвоста и одна тайна',
      'я виляю хвостом, но делаю вид, что нет',
      'хитрость — это забота наизнанку',
      'я знаю короткую дорогу к теплу',
      'сегодня я придумал(а) добрую шалость',
      'хочешь секрет? я уже рядом'
    ]
  };

  global.LUMEN_THOUGHT_BANKS = THOUGHT_BANKS;
})(window);
