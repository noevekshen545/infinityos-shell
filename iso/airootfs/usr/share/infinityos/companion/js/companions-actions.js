/* =========================================================================
   companions-actions.js — большая библиотека живых активностей.

   Компаньон умеет не только гулять и болтать: он рисует свет, сажает
   цветы, строит домики, устраивает пикники, салюты, хороводы, прятки,
   шуточные баттлы и десятки других маленьких сцен.

   Каждая активность — это:
     • собственное движение и анимация;
     • частицы, звук и эмоция;
     • реплики в чате и мысли;
     • влияние на настроение, отношения, цели и навыки;
     • кулдаун, чтобы жизнь не превращалась в бесконечный повтор.
   ========================================================================= */

(function (global) {
  'use strict';

  function app() { return global.LUMEN_APP || null; }
  function world() { const a = app(); return a && a.WORLD ? a.WORLD : null; }
  function chat() { const a = app(); return a && a.CHAT ? a.CHAT : null; }
  function bot() { return global.CompanionBot || null; }
  function life() { return global.LUMEN_LIFE || null; }
  function social() { return global.LUMEN_SOCIAL || null; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : ''; }
  function hyp(x, y) { return Math.hypot(x, y); }

  const CATEGORIES = {
    play: 'Игры',
    create: 'Творчество',
    nature: 'Природа',
    home: 'Уют',
    social: 'Стая',
    magic: 'Волшебство',
    rest: 'Отдых'
  };

  const OBSERVER_LINES = [
    '{a} сегодня в ударе.',
    'смотрите, как красиво получается!',
    'я тоже хочу так попробовать.',
    'кажется, у нас маленький праздник.',
    'вот это свет!',
    'мне нравится, как {a} это делает.',
    'можно я рядом посмотрю?',
    'у {a} сегодня особенно тёплый свет.',
    'а меня научишь?',
    'в стае сегодня очень живо.'
  ];

  const SPECIES_BIAS = {
    mycelium: ['nature', 'rest'],
    firefly: ['nature', 'play'],
    whale: ['rest', 'magic'],
    cat: ['rest', 'home'],
    hummingbird: ['play', 'create'],
    clockwork: ['home', 'create'],
    cactus: ['nature', 'rest'],
    moon: ['rest', 'magic'],
    octopus: ['play', 'create'],
    volcano: ['magic', 'play'],
    moth: ['nature', 'rest'],
    fox: ['social', 'play']
  };

  /* ------------------------------------------------------------------ */
  /* Каталог. motion — режим анимации; fx — частицы; say — реплики.      */
  /* ------------------------------------------------------------------ */

  const ACTIONS = [
    /* --- Игры --- */
    {
      id: 'tag', label: 'Догонялки', icon: '♪', hue: 45, category: 'play',
      desc: 'Побегать с другом наперегонки.', motion: 'chase', duration: 5.2, cd: 42,
      emote: '♪', fx: 'confetti', fxRate: 0.16, social: true, socialType: 'play',
      pairMotion: 'chase', joy: 0.12, energy: -0.05, trust: 0.02,
      keywords: ['догонялки', 'догони', 'салки', 'побегай', 'догоняй', 'поиграй в догонялки'],
      say: ['Догоняй! Я уже лечу!', 'Сейчас будет самая быстрая искра!', 'Только не сбей меня с орбиты!'],
      pairSay: ['{b}, догоняй меня!', 'Мы с {b} устроили гонку света!', '{b}, кто быстрее до края экрана?'],
      thoughts: ['надо ускориться', 'я почти поймал(а)', 'ещё кружок!', 'ветер в искрах'],
      feed: 'устраивает догонялки', pairFeed: 'играет в догонялки с {b}'
    },
    {
      id: 'hideSeek', label: 'Прятки', icon: '◐', hue: 220, category: 'play',
      desc: 'Спрятаться в тени и тихо ждать.', motion: 'hide', duration: 5.5, cd: 50,
      emote: '?', fx: 'dust', fxRate: 0.3, social: false,
      joy: 0.09, energy: -0.02, fear: -0.04,
      keywords: ['прятки', 'спрячься', 'поиграй в прятки', 'я в домике'],
      say: ['Я спрячусь… только не подглядывай!', 'Тс-с… меня тут нет.', 'Я в тени. Совсем-совсем не видно.'],
      thoughts: ['меня не найдут', 'тут тихо', 'надо выбрать тень получше', 'я почти невидим(а)'],
      feed: 'играет в прятки'
    },
    {
      id: 'chaseStar', label: 'Поймай искру', icon: '✦', hue: 50, category: 'play',
      desc: 'Погнаться за весёлой искрой.', motion: 'chase', duration: 4.8, cd: 36,
      emote: '✦', fx: 'star', fxRate: 0.12,
      joy: 0.1, energy: -0.04,
      keywords: ['поймай звезду', 'лови искру', 'догони искру', 'поймай искру', 'погоня за искрой'],
      say: ['Искра! Стой! Я тебя почти поймал(а)!', 'Она уходит… но я быстрее!', 'Смотри, какая шустрая искра!'],
      thoughts: ['куда она?', 'ещё рывок', 'почти поймал(а)', 'какая яркая'],
      feed: 'гоняется за искрой', item: 'spark', itemChance: 0.35
    },
    {
      id: 'juggle', label: 'Жонглирование', icon: '✧', hue: 300, category: 'play',
      desc: 'Подбрасывать искры и ловить их.', motion: 'bounce', duration: 4.4, cd: 40,
      emote: '✦', fx: 'spark', fxRate: 0.1,
      joy: 0.11, energy: -0.03,
      keywords: ['жонглируй', 'жонглирование', 'подбрасывай', 'пожонглируй'],
      say: ['Смотри, сколько искр!', 'Одна… две… три… ой!', 'Я почти профи по жонглированию светом.'],
      thoughts: ['не уронить бы', 'ещё одну искру', 'смотри, как могу', 'почти получилось'],
      feed: 'жонглирует искрами'
    },
    {
      id: 'danceOff', label: 'Танцевальная битва', icon: '♪', hue: 320, category: 'play',
      desc: 'Перетанцевать друга.', motion: 'spin', duration: 5, cd: 55,
      emote: '♪', fx: 'note', fxRate: 0.13, social: true, socialType: 'play',
      pairMotion: 'spin', joy: 0.14, energy: -0.06, trust: 0.02,
      keywords: ['танцевальная битва', 'танцевальный баттл', 'перетанцуй', 'битва танцев'],
      say: ['Сейчас будет танец на выживание!', 'Смотри, какой у меня поворот!', 'Я не танцую — я сияю в движении.'],
      pairSay: ['{b}, попробуй повторить!', 'Мы с {b} устроили танцевальную битву!', '{b}, кто круче кружится?'],
      thoughts: ['ещё один такт', 'смотри на мой поворот', 'я почти лечу', 'не сбиться с ритма'],
      feed: 'танцует что есть искр', pairFeed: 'танцует с {b} на скорость'
    },
    {
      id: 'roundDance', label: 'Хоровод', icon: '☯', hue: 160, category: 'play',
      desc: 'Собрать стаю в общий круг.', motion: 'gather', group: true, groupMotion: 'circle',
      duration: 6, cd: 80, emote: '♪', fx: 'note', fxRate: 0.16, social: true, socialType: 'play',
      joy: 0.15, energy: -0.04, trust: 0.03,
      keywords: ['хоровод', 'станцуй со стаей', 'танец стаи', 'общий танец'],
      say: ['Все в круг! Сегодня танцует стая!', 'Держимся за свет!', 'Наш хоровод больше экрана!'],
      groupSay: ['{names} встают в общий хоровод.', 'Вся стая кружится в тёплом круге.'],
      thoughts: ['наш круг', 'вместе теплее', 'ещё один такт', 'не разрывать круг'],
      feed: 'собирает хоровод'
    },
    {
      id: 'relay', label: 'Эстафета света', icon: '⚡', hue: 45, category: 'play',
      desc: 'Передавать искру по очереди.', motion: 'zigzag', duration: 4.6, cd: 45,
      emote: '⚡', fx: 'spark', fxRate: 0.1,
      joy: 0.1, energy: -0.04,
      keywords: ['эстафета', 'эстафету', 'передай искру', 'гонка света'],
      say: ['Передаю искру! Лови!', 'Я на эстафете!', 'Свет не устаёт бежать.'],
      thoughts: ['лови!', 'не потерять искру', 'ещё один круг', 'быстрее!'],
      feed: 'бежит эстафету света'
    },
    {
      id: 'freezeGame', label: 'Замри-отомри', icon: '◌', hue: 200, category: 'play',
      desc: 'Замереть в красивой позе.', motion: 'freeze', duration: 4.2, cd: 38,
      emote: '✧', fx: 'dust', fxRate: 0.4,
      joy: 0.07, energy: 0.01,
      keywords: ['замри-отомри', 'замри', 'заморозки', 'стоп-игра'],
      say: ['Замри!.. А теперь можно выдохнуть.', 'Я замер(ла). Правда, красиво?', 'Не шевелюсь. Совсем.'],
      thoughts: ['не шевелиться', 'я как статуя', 'а теперь можно?', 'тихо-тихо'],
      feed: 'играет в «замри-отомри»'
    },

    /* --- Творчество --- */
    {
      id: 'paint', label: 'Нарисовать свет', icon: '✦', hue: 300, category: 'create',
      desc: 'Оставить в воздухе цветной след.', motion: 'draw', duration: 5, cd: 48,
      emote: '✦', fx: 'color', fxRate: 0.08,
      joy: 0.12, energy: -0.03, skill: 'creative',
      keywords: ['нарисуй', 'рисуй', 'рисовать', 'порисуй', 'картину', 'нарисуй свет'],
      say: ['Смотри, какой след!', 'Я рисую не красками, а искрами.', 'Ещё один цвет — и будет шедевр.'],
      thoughts: ['какой оттенок', 'ещё линию', 'красиво получается', 'свет ложится ровно'],
      feed: 'рисует светом', item: 'shard', itemChance: 0.3
    },
    {
      id: 'sculpt', label: 'Слепить из света', icon: '◇', hue: 210, category: 'create',
      desc: 'Придать искрам форму.', motion: 'pulse', duration: 4.8, cd: 50,
      emote: '◇', fx: 'spark', fxRate: 0.13,
      joy: 0.1, energy: -0.03, skill: 'creative',
      keywords: ['слепи', 'лепи', 'скульптур', 'слепи из света'],
      say: ['Сейчас будет маленькая скульптура.', 'Свет тоже умеет держать форму.', 'Осторожно, ещё не застыло!'],
      thoughts: ['ровнее', 'ещё немного', 'почти форма', 'красивый край'],
      feed: 'лепит фигурку из света'
    },
    {
      id: 'poem', label: 'Сочинить стих', icon: '✎', hue: 270, category: 'create',
      desc: 'Придумать маленькое стихотворение.', motion: 'float', duration: 5, cd: 55,
      emote: '✧', fx: 'dust', fxRate: 0.22,
      joy: 0.09, energy: -0.01, skill: 'lore',
      keywords: ['сочини стих', 'стих', 'поэм', 'сочини', 'рифму'],
      say: ['Свет в ладони, тихий вечер…', 'Я придумал(а) строчку! Слушай…', 'Рифма почти поймана.'],
      thoughts: ['какое слово лучше?', 'ещё строчка', 'тишина рифмуется со светом', 'красиво звучит'],
      feed: 'сочиняет стих'
    },
    {
      id: 'singAlong', label: 'Спеть хором', icon: '♫', hue: 280, category: 'create',
      desc: 'Собрать голоса стаи в одну песню.', motion: 'pulse', group: true, groupMotion: 'pulse',
      duration: 5.5, cd: 65, emote: '♪', fx: 'note', fxRate: 0.12, social: true, socialType: 'talk',
      joy: 0.14, energy: -0.02, skill: 'music',
      keywords: ['спой хором', 'спой вместе', 'песню стаей', 'хоровое пение', 'спой со стаей'],
      say: ['Ля-а-а! Подпевай, стая!', 'Наша песня слышна даже звёздам.', 'Сейчас будет самый тёплый хор.'],
      groupSay: ['{names} поют вместе.', 'Стая собирается в тихий хор.'],
      thoughts: ['держать ноту', 'слышишь?', 'наша песня', 'ещё куплет'],
      feed: 'запевает песню стаи'
    },
    {
      id: 'instrument', label: 'Сыграть на свете', icon: '♫', hue: 260, category: 'create',
      desc: 'Сыграть мелодию на лучах.', motion: 'swing', duration: 4.8, cd: 50,
      emote: '♫', fx: 'note', fxRate: 0.1,
      joy: 0.1, energy: -0.02, skill: 'music',
      keywords: ['сыграй на', 'сыграй мелодию', 'сыграй музыку', 'музыкальный инструмент'],
      say: ['Слушай, как звучат лучи.', 'Моя мелодия — это просто свет с ритмом.', 'Ещё одна нота… вот так.'],
      thoughts: ['вот эта нота', 'тише… громче', 'мелодия плывёт', 'красивый аккорд'],
      feed: 'играет мелодию света'
    },
    {
      id: 'photo', label: 'Поймать кадр', icon: '◉', hue: 200, category: 'create',
      desc: 'Запечатлеть красивый момент.', motion: 'freeze', duration: 3.8, cd: 45,
      emote: '◉', fx: 'flash', fxRate: 0.9,
      joy: 0.08, energy: 0, skill: 'creative',
      keywords: ['сфотографируй', 'фотографируй', 'кадр', 'снимок', 'поймай кадр'],
      say: ['Смотри в свет — сейчас будет кадр!', 'Я поймал(а) этот момент.', 'Ещё чуть-чуть левее… готово!'],
      thoughts: ['красивый кадр', 'свет попал в фокус', 'надо сохранить', 'вот этот момент'],
      feed: 'ловит красивый кадр', item: 'memory', itemChance: 0.3
    },
    {
      id: 'weave', label: 'Соткать узор', icon: '⌇', hue: 120, category: 'create',
      desc: 'Связать искры в живой узор.', motion: 'circle', duration: 5, cd: 52,
      emote: '⌇', fx: 'thread', fxRate: 0.12,
      joy: 0.1, energy: -0.02, skill: 'creative',
      keywords: ['сотки', 'плети', 'узор', 'сплети', 'сплести'],
      say: ['Я плету узор из света.', 'Смотри, как нити соединяются.', 'Ещё один виток — и готово.'],
      thoughts: ['нить идёт ровно', 'ещё узелок', 'красивый рисунок', 'почти готово'],
      feed: 'плетёт световой узор', item: 'thread', itemChance: 0.35
    },
    {
      id: 'build', label: 'Построить домик', icon: '▣', hue: 205, category: 'create',
      desc: 'Собрать маленький домик из искр.', motion: 'bounce', duration: 5.5, cd: 60,
      emote: '▣', fx: 'spark', fxRate: 0.14,
      joy: 0.12, energy: -0.05, skill: 'tech',
      keywords: ['построй', 'строить', 'домик', 'башню', 'построй домик'],
      say: ['Строю маленький домик для искр.', 'Стена готова! Теперь крыша.', 'Здесь будет жить тёплый свет.'],
      thoughts: ['ровнее стену', 'ещё один кубик', 'крыша почти', 'уютный домик'],
      feed: 'строит домик из искр', item: 'byte', itemChance: 0.3
    },

    /* --- Природа --- */
    {
      id: 'plant', label: 'Посадить цветок', icon: '❀', hue: 120, category: 'nature',
      desc: 'Вырастить цветок из света.', motion: 'dig', duration: 5.2, cd: 55,
      emote: '❀', fx: 'leaf', fxRate: 0.14,
      joy: 0.1, energy: -0.03, skill: 'nature',
      keywords: ['посади', 'сажай', 'вырасти цветок', 'посади цветок', 'посади семечко'],
      say: ['Сажаю маленькое семечко света.', 'Теперь польём и подождём.', 'Смотри, первый лепесток!'],
      thoughts: ['расти, маленький', 'нужно больше света', 'первый росток', 'скоро расцветёт'],
      feed: 'сажает цветок света', item: 'petal', itemChance: 0.4
    },
    {
      id: 'water', label: 'Полить светом', icon: '◌', hue: 190, category: 'nature',
      desc: 'Добавить немного прохладного света.', motion: 'float', duration: 4.4, cd: 42,
      emote: '◌', fx: 'water', fxRate: 0.09,
      joy: 0.06, energy: 0.02, skill: 'nature',
      keywords: ['полей', 'поливай', 'полей светом', 'полей цветок'],
      say: ['Немного света — и всё оживает.', 'Поливаю осторожно.', 'Слышишь, как пьёт цветок?'],
      thoughts: ['не перелить', 'капля-другая', 'свет впитывается', 'расти, родной'],
      feed: 'поливает светом', item: 'dew', itemChance: 0.35
    },
    {
      id: 'stargaze', label: 'Смотреть на звёзды', icon: '★', hue: 50, category: 'nature',
      desc: 'Замереть и посмотреть в звёздную даль.', motion: 'stargaze', duration: 6, cd: 58,
      emote: '★', fx: 'star', fxRate: 0.2,
      joy: 0.08, energy: 0.03, skill: 'explorer',
      keywords: ['посмотри на звезды', 'посмотри на звёзды', 'смотри на звёзды', 'смотри на звезды', 'созерцай звёзды', 'созерцай звезды'],
      say: ['Звёзды сегодня особенно близко.', 'Я нашёл(ла) новое созвездие.', 'Смотри, вон там — тихий свет.'],
      thoughts: ['какая красивая', 'это похоже на нас', 'звёзды тоже стая', 'ещё одна звезда'],
      feed: 'смотрит на звёзды', item: 'star', itemChance: 0.32
    },
    {
      id: 'cloudwatch', label: 'Смотреть на облака', icon: '☁', hue: 200, category: 'nature',
      desc: 'Плыть вместе с облаками.', motion: 'float', duration: 5.5, cd: 50,
      emote: '☁', fx: 'dust', fxRate: 0.28,
      joy: 0.07, energy: 0.03,
      keywords: ['посмотри на облака', 'смотри на облака', 'поваляйся в облаках'],
      say: ['Облака сегодня мягкие.', 'Это облако похоже на друга.', 'Я бы полежал(а) на нём.'],
      thoughts: ['мягко', 'куда плывёт?', 'похоже на стаю', 'тихо и легко'],
      feed: 'смотрит на облака'
    },
    {
      id: 'fireflies', label: 'Ловить светлячков', icon: '✦', hue: 60, category: 'nature',
      desc: 'Покружиться среди маленьких огоньков.', motion: 'circle', duration: 5, cd: 48,
      emote: '✦', fx: 'firefly', fxRate: 0.09,
      joy: 0.11, energy: -0.03, skill: 'explorer',
      keywords: ['светлячк', 'лови светлячков', 'светлячки'],
      say: ['Смотри, сколько светлячков!', 'Один сел(а) мне на луч!', 'Тише, они не любят резкий свет.'],
      thoughts: ['какой маленький', 'не спугнуть', 'ещё один', 'они как звёзды'],
      feed: 'ловит светлячков', item: 'spark', itemChance: 0.4
    },
    {
      id: 'listenWind', label: 'Слушать ветер', icon: '➶', hue: 185, category: 'nature',
      desc: 'Поймать тихий ветер экрана.', motion: 'swing', duration: 5, cd: 45,
      emote: '➶', fx: 'dust', fxRate: 0.3,
      joy: 0.06, energy: 0.02, skill: 'nature',
      keywords: ['послушай ветер', 'слушай ветер', 'поймай ветер'],
      say: ['Ветер сегодня добрый.', 'Слышишь, как он шепчет?', 'Он принёс запах далёких звёзд.'],
      thoughts: ['тихий ветер', 'куда он летит?', 'прохладно и хорошо', 'он знает дорогу'],
      feed: 'слушает ветер'
    },
    {
      id: 'sunbathe', label: 'Погреться', icon: '☀', hue: 45, category: 'nature',
      desc: 'Поймать тёплый луч и понежиться.', motion: 'pulse', duration: 5, cd: 44,
      emote: '☀', fx: 'star', fxRate: 0.25,
      joy: 0.09, energy: 0.05,
      keywords: ['погрейся', 'грейся', 'позагорай', 'поймай тепло'],
      say: ['Так тепло…', 'Солнечный луч нашёл меня.', 'Я немного подзаряжусь.'],
      thoughts: ['тепло', 'ещё чуть-чуть', 'как хорошо', 'свет внутри'],
      feed: 'греется в тёплом луче'
    },
    {
      id: 'gatherDew', label: 'Собрать росу', icon: '◌', hue: 160, category: 'nature',
      desc: 'Собрать прохладные капли света.', motion: 'zigzag', duration: 4.6, cd: 46,
      emote: '◌', fx: 'water', fxRate: 0.12,
      joy: 0.09, energy: 0.02, skill: 'nature',
      keywords: ['собери росу', 'росу', 'капли света', 'собирай росу'],
      say: ['Каждая капля — маленькое утро.', 'Смотри, какая прозрачная.', 'Соберу росу для стаи.'],
      thoughts: ['осторожно', 'ещё капля', 'прохладно', 'красиво блестит'],
      feed: 'собирает росу', item: 'dew', itemChance: 0.45
    },

    /* --- Уют --- */
    {
      id: 'cook', label: 'Приготовить свет', icon: '♨', hue: 25, category: 'home',
      desc: 'Сварить что-то тёплое из искр.', motion: 'cook', duration: 5.2, cd: 55,
      emote: '♨', fx: 'fire', fxRate: 0.13,
      joy: 0.1, energy: 0.03, skill: 'nature',
      keywords: ['приготовь что-нибудь', 'приготовь свет', 'свари', 'испеки', 'кулинар', 'приготовь еду'],
      say: ['Сейчас будет тёплое блюдо из света.', 'Помешиваю осторожно.', 'Пахнет уютом!'],
      thoughts: ['не пересолить', 'ещё немного тепла', 'пахнет домом', 'почти готово'],
      feed: 'готовит тёплый свет', item: 'ember', itemChance: 0.3
    },
    {
      id: 'tea', label: 'Заварить чай', icon: '☕', hue: 30, category: 'home',
      desc: 'Устроить маленькое чаепитие.', motion: 'pulse', duration: 4.6, cd: 48,
      emote: '☕', fx: 'steam', fxRate: 0.16,
      joy: 0.08, energy: 0.04,
      keywords: ['завари чай', 'чаепитие', 'выпей чаю', 'чай для стаи'],
      say: ['Чай почти готов. Кому с искрой?', 'Сейчас будет тихое чаепитие.', 'Тёплый чай — тоже свет.'],
      thoughts: ['горячо', 'ещё ложечку света', 'тихо и уютно', 'кому налить?'],
      feed: 'заваривает чай'
    },
    {
      id: 'picnic', label: 'Устроить пикник', icon: '❀', hue: 140, category: 'home',
      desc: 'Собрать стаю на маленький пикник.', motion: 'gather', group: true, groupMotion: 'gather',
      duration: 6.5, cd: 90, emote: '❀', fx: 'petal', fxRate: 0.18, social: true, socialType: 'talk',
      joy: 0.16, energy: 0.05, bond: 0.02,
      keywords: ['пикник', 'устрой пикник', 'собери на пикник'],
      say: ['Все на пикник! Я нашёл(ла) уютное место.', 'Расстилаем свет!', 'Кто принёс искры?'],
      groupSay: ['{names} собираются на пикник.', 'Стая устраивает маленький пикник.'],
      thoughts: ['кому что достанется', 'как тепло', 'ещё немного света', 'хорошо, что мы вместе'],
      feed: 'собирает стаю на пикник'
    },
    {
      id: 'tidy', label: 'Прибраться', icon: '✧', hue: 210, category: 'home',
      desc: 'Разложить искры по местам.', motion: 'zigzag', duration: 4.4, cd: 42,
      emote: '✧', fx: 'dust', fxRate: 0.28,
      joy: 0.07, energy: -0.02, skill: 'logic',
      keywords: ['приберись', 'наведи порядок', 'убери искры', 'прибраться'],
      say: ['Так, искры — на место.', 'Порядок начинается с одной линии.', 'Стало просторнее!'],
      thoughts: ['вот сюда', 'ровнее', 'ещё одна искра', 'как приятно'],
      feed: 'наводит порядок'
    },
    {
      id: 'exercise', label: 'Сделать зарядку', icon: '⚡', hue: 45, category: 'home',
      desc: 'Размяться и зарядиться энергией.', motion: 'bounce', duration: 4.2, cd: 45,
      emote: '⚡', fx: 'spark', fxRate: 0.14,
      joy: 0.1, energy: 0.07, skill: 'guardian',
      keywords: ['зарядк', 'сделай зарядку', 'разомнись', 'размяться'],
      say: ['Раз-два! Искры, подъём!', 'Немного движения — и я снова яркий(ая).', 'Ещё один подход!'],
      thoughts: ['ещё раз', 'чувствую энергию', 'ритм держать', 'почти'],
      feed: 'делает зарядку'
    },
    {
      id: 'read', label: 'Почитать', icon: '▤', hue: 220, category: 'home',
      desc: 'Найти тихую историю в свете.', motion: 'read', duration: 5.5, cd: 50,
      emote: '▤', fx: 'dust', fxRate: 0.3,
      joy: 0.08, energy: 0.03, skill: 'lore',
      keywords: ['почитай', 'почитаем', 'чтение', 'почитай книгу'],
      say: ['Тут написано что-то важное…', 'Я нашёл(ла) историю о стае.', 'Ещё одна страница света.'],
      thoughts: ['интересная глава', 'надо запомнить', 'тихо и хорошо', 'ещё страницу'],
      feed: 'читает книгу света', item: 'thread', itemChance: 0.3
    },
    {
      id: 'invent', label: 'Изобрести', icon: '⌁', hue: 205, category: 'home',
      desc: 'Придумать маленькое чудо.', motion: 'pulse', duration: 5, cd: 55,
      emote: '⌁', fx: 'spark', fxRate: 0.16,
      joy: 0.11, energy: -0.04, skill: 'tech',
      keywords: ['изобрети', 'придумай устройство', 'изобретение', 'придумай штуку'],
      say: ['Так… если соединить искру и мысль…', 'Почти работает!', 'Я изобрёл(ла) маленькое чудо.'],
      thoughts: ['а если так?', 'не хватает детали', 'почти работает', 'вот это идея'],
      feed: 'изобретает маленькое чудо', item: 'byte', itemChance: 0.35
    },
    {
      id: 'repair', label: 'Починить', icon: '⚙', hue: 210, category: 'home',
      desc: 'Поправить то, что потеряло ритм.', motion: 'shake', duration: 4.4, cd: 50,
      emote: '⚙', fx: 'spark', fxRate: 0.18,
      joy: 0.08, energy: -0.03, skill: 'logic',
      keywords: ['почини', 'ремонт', 'почини механизм'],
      say: ['Сейчас починим.', 'Так, вот тут искра выпала.', 'Ещё немного — и снова работает.'],
      thoughts: ['почти', 'вот здесь', 'не хватает винта', 'теперь ровно'],
      feed: 'чинит маленький механизм'
    },
    {
      id: 'map', label: 'Нарисовать карту', icon: '➶', hue: 170, category: 'home',
      desc: 'Составить карту света и троп.', motion: 'draw', duration: 5.2, cd: 55,
      emote: '➶', fx: 'thread', fxRate: 0.12,
      joy: 0.09, energy: -0.02, skill: 'explorer',
      keywords: ['нарисуй карту', 'составь карту', 'карту света'],
      say: ['Здесь будет тропа, а здесь — дом.', 'Карта почти готова.', 'Я добавил(а) тайное место.'],
      thoughts: ['вот этот путь', 'не забыть про угол', 'карта растёт', 'куда ведёт?'],
      feed: 'рисует карту света', item: 'feather', itemChance: 0.3
    },

    /* --- Стая --- */
    {
      id: 'hugFlock', label: 'Обнять стаю', icon: '♥', hue: 335, category: 'social',
      desc: 'Собрать всех в тёплый круг.', motion: 'gather', group: true, groupMotion: 'gather',
      duration: 5.5, cd: 75, emote: '♥', fx: 'heart', fxRate: 0.15, social: true, socialType: 'comfort',
      joy: 0.18, energy: 0.02, bond: 0.02, trust: 0.03,
      keywords: ['обними стаю', 'обнять стаю', 'обними всех', 'обнимашки', 'обнять всех'],
      say: ['Идите сюда, я обниму всех светом.', 'Стая, вы лучшие.', 'Вот так. Всем тепло.'],
      groupSay: ['{names} собираются в тёплый круг.', 'Стая обнимается светом.'],
      thoughts: ['все рядом', 'как тепло', 'не отпускать', 'мы дома'],
      feed: 'обнимает всю стаю'
    },
    {
      id: 'compliment', label: 'Сказать комплимент', icon: '♥', hue: 335, category: 'social',
      desc: 'Подарить другу тёплые слова.', motion: 'pulse', duration: 3.8, cd: 38,
      emote: '♥', fx: 'heart', fxRate: 0.18, social: true, socialType: 'talk',
      pairMotion: 'pulse', joy: 0.08, trust: 0.04, bond: 0.01,
      keywords: ['комплимент', 'скажи комплимент', 'похвали', 'доброе слово'],
      say: ['Ты сегодня особенно яркий(ая) свет.', 'Мне нравится, как ты светишь.', 'Ты умеешь делать день теплее.'],
      pairSay: ['{b}, ты сегодня сияешь особенно ярко.', 'У {b} самый тёплый свет.', '{b}, ты — моя любимая искра.'],
      thoughts: ['пусть ему(ей) станет теплее', 'сказать бы красиво', 'ты хороший(ая)', 'улыбка почти видна'],
      feed: 'говорит кому-то тёплые слова', item: 'spark', itemChance: 0.25
    },
    {
      id: 'storytime', label: 'Рассказать стае историю', icon: '✧', hue: 270, category: 'social',
      desc: 'Собрать всех вокруг истории.', motion: 'gather', group: true, groupMotion: 'gather',
      duration: 6.5, cd: 80, emote: '✧', fx: 'dust', fxRate: 0.24, social: true, socialType: 'talk',
      joy: 0.12, energy: 0.01, trust: 0.03,
      keywords: ['расскажи стае историю', 'история для стаи', 'расскажи сказку стае', 'storytime'],
      say: ['Собирайтесь, будет история.', 'Однажды стая нашла свет…', 'Слушайте, это важно.'],
      groupSay: ['{names} слушают историю.', 'Стая собралась вокруг рассказчика.'],
      thoughts: ['как начать?', 'вот это поворот', 'пусть слушают', 'у истории тёплый конец'],
      feed: 'рассказывает стае историю', item: 'memory', itemChance: 0.3
    },
    {
      id: 'jokeBattle', label: 'Шуточный баттл', icon: '♪', hue: 45, category: 'social',
      desc: 'Перешутить друга.', motion: 'bounce', duration: 4.8, cd: 55,
      emote: '♪', fx: 'note', fxRate: 0.14, social: true, socialType: 'play',
      pairMotion: 'bounce', joy: 0.14, trust: 0.02,
      keywords: ['шуточный баттл', 'шутка-баттл', 'перешути', 'конкурс шуток', 'баттл шуток'],
      say: ['Сейчас будет шутка на скорость!', 'Мой юмор искрит!', 'Держись, сейчас будет смешно.'],
      pairSay: ['{b}, готов(а) к шуточной дуэли?', 'Мы с {b} устроили баттл шуток!', '{b}, чья шутка ярче?'],
      thoughts: ['вот это панчлайн', 'надо рассмешить', 'ещё одну шутку', 'слышишь смех?'],
      feed: 'устраивает шуточный баттл', pairFeed: 'смешит {b}'
    },
    {
      id: 'shareSpark', label: 'Поделиться искрой', icon: '✦', hue: 45, category: 'social',
      desc: 'Отдать другу частичку света.', motion: 'pulse', duration: 4.2, cd: 50,
      emote: '✦', fx: 'spark', fxRate: 0.16, social: true, socialType: 'gift',
      pairMotion: 'pulse', joy: 0.1, trust: 0.04, bond: 0.015,
      keywords: ['поделись искрой', 'подари искру', 'делись светом', 'отдай искру'],
      say: ['Держи искру. Она тёплая.', 'У меня есть лишний свет для тебя.', 'Пусть немного моего тепла будет у тебя.'],
      pairSay: ['{b}, это тебе. Маленькая искра.', 'Я делюсь светом с {b}.', '{b}, пусть у тебя станет чуть теплее.'],
      thoughts: ['хочу отдать', 'пусть будет тепло', 'искра не убудет', 'мне приятно делиться'],
      feed: 'делится искрой', item: 'spark', itemChance: 0.3
    },
    {
      id: 'duet', label: 'Танец вдвоём', icon: '♪', hue: 300, category: 'social',
      desc: 'Станцевать с другом в паре.', motion: 'swing', duration: 5.4, cd: 65,
      emote: '♪', fx: 'note', fxRate: 0.12, social: true, socialType: 'romance',
      pairMotion: 'swing', joy: 0.14, trust: 0.04, love: 0.02,
      keywords: ['танец вдвоём', 'танец вдвоем', 'потанцуй с', 'станцуй с', 'парой'],
      say: ['Потанцуем? Только не наступи мне на луч.', 'Я приглашаю тебя на танец.', 'Два света — один ритм.'],
      pairSay: ['{b}, ты не против танца?', 'Мы с {b} танцуем в паре.', '{b}, держи мой свет.'],
      thoughts: ['не наступить', 'какой красивый поворот', 'вместе легче', 'ещё один такт'],
      feed: 'танцует в паре', pairFeed: 'танцует с {b}'
    },
    {
      id: 'parade', label: 'Парад стаи', icon: '✦', hue: 45, category: 'social',
      desc: 'Провести маленький парад по экрану.', motion: 'parade', group: true, groupMotion: 'parade',
      duration: 7, cd: 110, emote: '✦', fx: 'confetti', fxRate: 0.11, auto: false,
      joy: 0.2, energy: -0.03, bond: 0.02, social: true, socialType: 'play',
      keywords: ['парад', 'устрой парад', 'шествие', 'парад стаи'],
      say: ['Парад начинается! Все за мной!', 'Свет, музыка, стая — всё на месте!', 'Сегодня наш маленький праздник!'],
      groupSay: ['{names} идут в параде света.', 'Стая устраивает парад.'],
      thoughts: ['выше искры', 'держим строй', 'смотрите, как мы умеем', 'праздник!'],
      feed: 'ведёт парад стаи'
    },
    {
      id: 'huddle', label: 'Собраться в круг', icon: '♥', hue: 160, category: 'social',
      desc: 'Просто побыть стаей рядом.', motion: 'gather', group: true, groupMotion: 'gather',
      duration: 5, cd: 60, emote: '♥', fx: 'heart', fxRate: 0.2, social: true, socialType: 'comfort',
      joy: 0.12, energy: 0.03, trust: 0.04,
      keywords: ['соберись в круг', 'круг стаи', 'общий круг', 'будем вместе'],
      say: ['Давайте просто побудем рядом.', 'Круг стаи — лучшее место.', 'Можно молчать вместе.'],
      groupSay: ['{names} собираются в тихий круг.', 'Стая садится поближе друг к другу.'],
      thoughts: ['все рядом', 'можно молчать', 'так спокойно', 'я чувствую тепло'],
      feed: 'собирает стаю в круг'
    },

    /* --- Волшебство --- */
    {
      id: 'wish', label: 'Загадать желание', icon: '★', hue: 50, category: 'magic',
      desc: 'Поймать звезду и загадать желание.', motion: 'stargaze', duration: 5.2, cd: 60,
      emote: '★', fx: 'star', fxRate: 0.2,
      joy: 0.1, energy: 0.01, skill: 'explorer',
      keywords: ['загадай желание', 'загадай', 'загадать желание'],
      say: ['Загадываю… пусть всем будет светло.', 'Одна звезда — одно желание.', 'Я знаю, что попросить.'],
      thoughts: ['пусть сбудется', 'пусть стая будет рядом', 'хочу тихого света', 'звезда, услышь'],
      feed: 'загадывает желание', item: 'star', itemChance: 0.45
    },
    {
      id: 'summonStar', label: 'Призвать звезду', icon: '★', hue: 50, category: 'magic',
      desc: 'Позвать маленькую звезду с неба.', motion: 'pulse', duration: 4.8, cd: 100,
      emote: '★', fx: 'burst', fxRate: 0.55, auto: false,
      joy: 0.13, energy: -0.03, skill: 'explorer',
      keywords: ['призови звезду', 'вызови звезду', 'зажги звезду', 'позови звезду'],
      say: ['Звезда, спустись на минутку.', 'Я знаю, ты слышишь.', 'Смотри, она отвечает!'],
      thoughts: ['услышь меня', 'ещё чуть-чуть', 'вот она', 'какая яркая'],
      feed: 'призывает звезду', item: 'star', itemChance: 0.6
    },
    {
      id: 'blinkStep', label: 'Мерцающий шаг', icon: '✧', hue: 270, category: 'magic',
      desc: 'Исчезнуть и появиться в другом месте.', motion: 'teleport', duration: 3.2, cd: 90,
      emote: '✧', fx: 'flash', fxRate: 0.7, auto: false,
      joy: 0.1, energy: -0.04,
      keywords: ['телепорт', 'перенесись', 'мерцающий шаг', 'исчезни'],
      say: ['Смотри внимательно… я исчезаю!', 'Мерцание — и я уже там.', 'Никто не заметил, да?'],
      thoughts: ['куда бы перенестись', 'главное — не в тень', 'вот так', 'я быстрее света'],
      feed: 'мерцает и переносится'
    },
    {
      id: 'echoCall', label: 'Позвать эхо', icon: '◎', hue: 270, category: 'magic',
      desc: 'Отправить голос вдаль и услышать ответ.', motion: 'pulse', duration: 4.6, cd: 55,
      emote: '◎', fx: 'ring', fxRate: 0.3,
      joy: 0.08, energy: 0, skill: 'lore',
      keywords: ['позови эхо', 'покричи', 'позови вдаль'],
      say: ['Эхо! Ты тут?', 'Слышишь, как возвращается?', 'Мир отвечает, если позвать.'],
      thoughts: ['кто ответит?', 'тише…', 'вот оно', 'эхо тоже друг'],
      feed: 'зовёт эхо', item: 'echo', itemChance: 0.45
    },
    {
      id: 'sparkWave', label: 'Искристая волна', icon: '✦', hue: 300, category: 'magic',
      desc: 'Прокатить по стае волну искр.', motion: 'pulse', group: true, groupMotion: 'pulse',
      duration: 5, cd: 90, emote: '✦', fx: 'burst', fxRate: 0.4, auto: false, social: true, socialType: 'play',
      joy: 0.16, energy: -0.02, bond: 0.01,
      keywords: ['искристая волна', 'волна света', 'запусти волну', 'волна искр'],
      say: ['Волна идёт! Держитесь!', 'Свет пошёл по кругу!', 'Ловите искру!'],
      groupSay: ['{names} ловят искристую волну.', 'По стае прокатывается волна света.'],
      thoughts: ['волна идёт', 'держитесь', 'как ярко', 'ещё круг'],
      feed: 'запускает искристую волну'
    },
    {
      id: 'slowTime', label: 'Замедлить время', icon: '◌', hue: 200, category: 'magic',
      desc: 'На минутку остановить суету.', motion: 'float', duration: 5.4, cd: 70,
      emote: '◌', fx: 'ring', fxRate: 0.4,
      joy: 0.07, energy: 0.03, skill: 'logic',
      keywords: ['замедли время', 'останови время', 'пауза света', 'замедлись'],
      say: ['Пусть всё подождёт.', 'Время стало мягче.', 'Можно просто выдохнуть.'],
      thoughts: ['тише', 'время плывёт', 'никуда не спешим', 'вот так'],
      feed: 'замедляет время'
    },
    {
      id: 'bless', label: 'Благословить стаю', icon: '✹', hue: 15, category: 'magic',
      desc: 'Пожелать стае света и защиты.', motion: 'gather', group: true, groupMotion: 'gather',
      duration: 5.8, cd: 100, emote: '✹', fx: 'star', fxRate: 0.2, social: true, socialType: 'comfort',
      joy: 0.12, energy: 0.02, trust: 0.04, bond: 0.01,
      keywords: ['благослови', 'благословение', 'освети стаю', 'защити стаю'],
      say: ['Пусть свет будет с каждым из вас.', 'Я зажигаю для стаи маленькую звезду.', 'Будьте теплы и целы.'],
      groupSay: ['{names} собираются под общим светом.', 'Стая получает тихое благословение.'],
      thoughts: ['пусть все будут в порядке', 'свет вам', 'я рядом', 'тихая защита'],
      feed: 'благословляет стаю'
    },
    {
      id: 'fireworks', label: 'Устроить салют', icon: '✹', hue: 330, category: 'magic',
      desc: 'Запустить в небо целый салют.', motion: 'fireworks', group: true, groupMotion: 'fireworks',
      duration: 6.5, cd: 120, emote: '✹', fx: 'burst', fxRate: 0.32, auto: false, social: true, socialType: 'play',
      joy: 0.22, energy: -0.05, bond: 0.02,
      keywords: ['фейерверк', 'запусти салют', 'устрой салют', 'праздничный салют', 'салют для стаи'],
      say: ['Смотри вверх! Сейчас будет салют!', 'Раз… два… три… свет!', 'Этот салют — для тебя!'],
      groupSay: ['{names} запускают салют.', 'Стая устраивает праздничный салют.'],
      thoughts: ['как красиво', 'ещё залп', 'смотрите!', 'праздник'],
      feed: 'устраивает салют'
    },

    /* --- Отдых --- */
    {
      id: 'stretch', label: 'Потянуться', icon: '✧', hue: 190, category: 'rest',
      desc: 'Медленно потянуться всеми лучами.', motion: 'stretch', duration: 3.8, cd: 35,
      emote: '✧', fx: 'dust', fxRate: 0.35,
      joy: 0.07, energy: 0.05,
      keywords: ['потянись', 'потягивайся', 'потянуться', 'разомни лучи'],
      say: ['Потягиваюсь… вот так.', 'Все искры проснулись.', 'Хорошо-о-о.'],
      thoughts: ['как хорошо', 'ещё чуть-чуть', 'размяться', 'свет проснулся'],
      feed: 'потягивается'
    },
    {
      id: 'groom', label: 'Привести себя в порядок', icon: '✦', hue: 300, category: 'rest',
      desc: 'Почистить искры и поправить свет.', motion: 'shake', duration: 4, cd: 40,
      emote: '✦', fx: 'spark', fxRate: 0.2,
      joy: 0.08, energy: 0.02,
      keywords: ['прихорашивайся', 'почистись', 'приведи себя в порядок', 'поправь свет'],
      say: ['Так, искры на место…', 'Сегодня я особенно аккуратный(ая).', 'Ну вот, другое дело.'],
      thoughts: ['вот здесь блестит', 'ещё чуть-чуть', 'я готов(а)', 'красиво'],
      feed: 'приводит себя в порядок'
    },
    {
      id: 'swim', label: 'Поплавать', icon: '◍', hue: 190, category: 'rest',
      desc: 'Поплавать в прохладном свете.', motion: 'float', duration: 5.2, cd: 45,
      emote: '◍', fx: 'water', fxRate: 0.11,
      joy: 0.1, energy: 0.03, skill: 'nature',
      keywords: ['поплавай', 'плавать', 'поплавать'],
      say: ['Вода из света — лучшая.', 'Плыву медленно и красиво.', 'Тут глубоко и тихо.'],
      thoughts: ['плыть', 'прохладно', 'ещё круг', 'как хорошо'],
      feed: 'плавает в свете', item: 'shell', itemChance: 0.3
    },
    {
      id: 'swing', label: 'Покачаться', icon: '♪', hue: 300, category: 'rest',
      desc: 'Покачаться на качелях из лучей.', motion: 'swing', duration: 4.8, cd: 42,
      emote: '♪', fx: 'note', fxRate: 0.2,
      joy: 0.1, energy: 0.02,
      keywords: ['покачайся', 'качайся', 'качели', 'покачаться'],
      say: ['Качели из света — лучшие.', 'Выше! Ещё выше!', 'Туда-сюда, туда-сюда…'],
      thoughts: ['выше', 'ветер в искрах', 'ещё раз', 'как легко'],
      feed: 'качается на качелях'
    },
    {
      id: 'float', label: 'Попарить', icon: '✧', hue: 210, category: 'rest',
      desc: 'Просто полежать в воздухе.', motion: 'float', duration: 5.6, cd: 40,
      emote: '✧', fx: 'dust', fxRate: 0.3,
      joy: 0.06, energy: 0.04,
      keywords: ['попари', 'пари', 'парить', 'полежи в воздухе'],
      say: ['Я просто парю.', 'Воздух сегодня мягкий.', 'Можно никуда не спешить.'],
      thoughts: ['тихо', 'плыву', 'не спешить', 'хорошо'],
      feed: 'парит в воздухе'
    },
    {
      id: 'dream', label: 'Помечтать', icon: '☁', hue: 270, category: 'rest',
      desc: 'Улететь мыслями далеко-далеко.', motion: 'float', duration: 5.6, cd: 44,
      emote: '☁', fx: 'dust', fxRate: 0.28,
      joy: 0.07, energy: 0.03, skill: 'creative',
      keywords: ['помечтай', 'мечтай', 'помечтать', 'помечтай о'],
      say: ['Я бы построил(а) дом из облаков.', 'Мечты сегодня особенно мягкие.', 'Где-то там есть новый мир.'],
      thoughts: ['мечта', 'облака', 'где-то там', 'хорошо'],
      feed: 'мечтает'
    },
    {
      id: 'countStars', label: 'Посчитать звёзды', icon: '★', hue: 50, category: 'rest',
      desc: 'Медленно посчитать звёзды на экране.', motion: 'stargaze', duration: 6, cd: 50,
      emote: '★', fx: 'star', fxRate: 0.24,
      joy: 0.06, energy: 0.03, skill: 'logic',
      keywords: ['посчитай звезды', 'посчитай звёзды', 'считай звезды', 'считай звёзды'],
      say: ['Одна… две… три…', 'Я сбился(ась). Начну снова.', 'Звёзд больше, чем кажется.'],
      thoughts: ['одна', 'две', 'сбился(ась)', 'ещё одна'],
      feed: 'считает звёзды'
    },
    {
      id: 'shadowRest', label: 'Отдохнуть в тени', icon: '◐', hue: 230, category: 'rest',
      desc: 'Найти тихое место и выдохнуть.', motion: 'hide', duration: 4.6, cd: 38,
      emote: '◐', fx: 'dust', fxRate: 0.4,
      joy: 0.05, energy: 0.06, fear: -0.03,
      keywords: ['отдохни в тени', 'спрячься в тень', 'тихое место'],
      say: ['Тут тихо. Можно выдохнуть.', 'Я побуду в тени.', 'Тень тоже умеет обнимать.'],
      thoughts: ['тихо', 'никого', 'спокойно', 'можно отдохнуть'],
      feed: 'отдыхает в тени'
    }
  ];

  const BY_ID = {};
  ACTIONS.forEach(action => {
    action.keywords = Array.isArray(action.keywords) ? action.keywords : [];
    action.say = Array.isArray(action.say) ? action.say : ['Смотри, что я умею!'];
    action.thoughts = Array.isArray(action.thoughts) ? action.thoughts : [];
    action.duration = Number(action.duration) || 4;
    action.cd = Number(action.cd) || 40;
    action.fxRate = Number(action.fxRate) || 0.18;
    action.auto = action.auto !== false;
    action.group = !!action.group;
    action.social = !!action.social;
    BY_ID[action.id] = action;
  });

  /* ------------------------------------------------------------------ */
  /* утилиты                                                             */
  /* ------------------------------------------------------------------ */

  function worldPets() {
    const w = world();
    return w && Array.isArray(w.pets) ? w.pets : [];
  }

  function chatPet() {
    const c = chat();
    return c && c.pet ? c.pet : null;
  }

  function targetPets(pet, includeChat) {
    const cp = includeChat ? null : chatPet();
    return worldPets().filter(p => p !== pet && !p.sleeping && !p.dragging && (!cp || p !== cp));
  }

  function findPet(name) {
    const s = social();
    if (s && s.findPet) {
      const found = s.findPet(name);
      if (found) return found;
    }
    const key = String(name || '').toLowerCase();
    return worldPets().find(p => String(p.name || '').toLowerCase() === key) || null;
  }

  function nearestPet(pet) {
    const list = targetPets(pet);
    if (!list.length) return null;
    list.sort((a, b) => hyp(a.pos.x - pet.pos.x, a.pos.y - pet.pos.y) - hyp(b.pos.x - pet.pos.x, b.pos.y - pet.pos.y));
    return list[Math.floor(Math.random() * Math.min(3, list.length))];
  }

  function centerOf(pets) {
    const list = pets.filter(Boolean);
    if (!list.length) return { x: 0, y: 0 };
    return {
      x: list.reduce((sum, p) => sum + p.pos.x, 0) / list.length,
      y: list.reduce((sum, p) => sum + p.pos.y, 0) / list.length
    };
  }

  function ensureLife(pet) {
    const l = life();
    if (!l || !pet) return null;
    const state = l.ensure(pet);
    if (state) {
      if (!state.actionCd || typeof state.actionCd !== 'object') state.actionCd = {};
      if (!Number.isFinite(Number(state.actionCount))) state.actionCount = 0;
      if (!Array.isArray(state.actionLog)) state.actionLog = [];
    }
    return state;
  }

  function favorite(id, pet) {
    const state = ensureLife(pet);
    return state ? Number(state.actionCd[id]) || 0 : 0;
  }

  function cooldownLeft(id, pet) {
    const state = ensureLife(pet);
    if (!state) return 0;
    return Math.max(0, (Number(state.actionCd[id]) || 0) - Date.now());
  }

  function statusText(id, pet) {
    const left = cooldownLeft(id, pet);
    return left > 0 ? 'через ' + Math.ceil(left / 1000) + ' сек.' : 'готова';
  }

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function match(text, pet) {
    const n = normalize(text);
    if (!n) return null;
    const sorted = ACTIONS.slice().sort((a, b) => {
      const la = Math.max(...a.keywords.map(k => k.length), 0);
      const lb = Math.max(...b.keywords.map(k => k.length), 0);
      return lb - la;
    });
    for (const action of sorted) {
      if (n.includes(normalize(action.label))) return action;
      if (action.keywords.some(keyword => keyword && n.includes(normalize(keyword)))) return action;
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* выполнение                                                          */
  /* ------------------------------------------------------------------ */

  function fail(text, action, target) {
    return { ok: false, text, action: action || null, target: target || null };
  }

  function applyEffects(pet, action, target) {
    const c = bot() && bot().ensureCharacter ? bot().ensureCharacter(pet) : null;
    if (action.joy) pet.joy = clamp(pet.joy + action.joy, 0, 1);
    if (action.energy) pet.energy = clamp(pet.energy + action.energy, 0, 1);
    if (action.fear) pet.fear = clamp(pet.fear + action.fear, 0, 1);
    if (action.trust) pet.trust = clamp(pet.trust + action.trust, 0, 1);
    if (action.bond && c) c.bond = clamp(c.bond + action.bond, 0, 1);
    if (action.calm) pet.fear = clamp(pet.fear - action.calm, 0, 1);
    if (target && action.trust) target.trust = clamp(target.trust + action.trust * 0.7, 0, 1);
    if (target && action.joy) target.joy = clamp(target.joy + action.joy * 0.45, 0, 1);
    if (target && action.bond) {
      const tc = bot() && bot().ensureCharacter ? bot().ensureCharacter(target) : null;
      if (tc) tc.bond = clamp(tc.bond + action.bond * 0.5, 0, 1);
    }
  }

  function applySocial(pet, action, target) {
    const s = social();
    if (!s || !target || !action.social) return;
    const type = action.socialType || 'talk';
    if (s.adjust) {
      if (type === 'romance') s.adjust(pet, target, { love: 0.04, affinity: 0.06, trust: 0.02 });
      else if (type === 'comfort') s.adjust(pet, target, { trust: 0.05, affinity: 0.04, fear: -0.03 });
      else if (type === 'gift') s.adjust(pet, target, { affinity: 0.06, trust: 0.03, love: 0.01 });
      else if (type === 'play') s.adjust(pet, target, { affinity: 0.05, trust: 0.02, rivalry: 0.01 });
      else s.adjust(pet, target, { affinity: 0.03, trust: 0.02 });
      s.adjust(target, pet, { affinity: 0.035, trust: 0.02 });
    }
    const l = life();
    if (l && l.onSocial) {
      try { l.onSocial(type, pet, target); } catch (e) { /* ignore */ }
    }
  }

  function applyProgress(pet, action) {
    const l = life();
    if (!l) return;
    try {
      if (l.progressGoal) l.progressGoal(pet, 'action', 1, { action: action.id });
      if (l.gainSkillXp && action.skill) l.gainSkillXp(pet, action.skill, 1);
    } catch (e) { /* ignore */ }
  }

  function reactNearby(pet, action, opts) {
    if (action.group) return;
    const chance = opts.auto ? 0.16 : 0.42;
    if (Math.random() > chance) return;
    const near = nearestPet(pet);
    if (!near || near.state === 'action') return;
    const line = pick(OBSERVER_LINES).replace(/\{a\}/g, pet.name);
    if (near.think) near.think(line);
    if (near.emote) near.emote('✦');
  }

  function lineFor(action, pet, target, group) {
    let template = '';
    if (group && action.groupSay && action.groupSay.length) template = pick(action.groupSay);
    else if (target && action.pairSay && action.pairSay.length) template = pick(action.pairSay);
    else template = pick(action.say);
    if (!template) template = 'Смотри, что я умею!';
    const names = group && group.length ? group.map(p => p.name).join(', ') : '';
    return String(template)
      .replace(/\{b\}/g, target ? target.name : 'друг')
      .replace(/\{names\}/g, names || 'стая')
      .replace(/\{a\}/g, pet ? pet.name : 'я');
  }

  function run(id, pet, targetName, options) {
    const opts = options || {};
    const action = BY_ID[id];
    if (!action) return fail('Я пока не знаю такую активность.');
    if (!pet) return fail('Сначала выбери компаньона.', action);
    if (pet.dragging) return fail('Отпусти меня сначала — и я всё сделаю.', action);

    const state = ensureLife(pet);
    const now = Date.now();
    if (state && !opts.force) {
      const left = (Number(state.actionCd[action.id]) || 0) - now;
      if (left > 0) return fail(`Я смогу это повторить через ${Math.ceil(left / 1000)} сек.`, action);
    }
    if (action.energyMin && pet.energy < action.energyMin) {
      return fail('Мне нужно немного отдохнуть перед этим.', action);
    }

    if (pet.sleeping && pet.wake) pet.wake();

    let target = null;
    if (targetName) {
      target = findPet(targetName);
      if (!target) {
        return fail(`Я не нашёл(ла) компаньона «${targetName}». Сейчас в стае: ${worldPets().map(p => p.name).join(', ')}.`, action);
      }
    }
    if (action.social && !target) target = nearestPet(pet);
    if (action.social && !target && !action.group && action.pairMotion) {
      return fail('Для этого нужен кто-то из стаи. Позови друга!', action);
    }
    if (pet.state === 'action' && pet.action && !opts.force) {
      if (opts.chat || opts.user) {
        pet.stopAction();
        pet.state = 'idle';
        pet.stateT = 0;
      } else {
        return fail('Я уже занят(а) другим делом. Подожди чуть-чуть.', action);
      }
    }
    if (state) state.actionCd[action.id] = now + action.cd * 1000;

    const origin = { x: pet.pos.x, y: pet.pos.y };
    const groupMembers = [];
    if (action.group) {
      const peers = targetPets(pet).slice(0, 5);
      groupMembers.push(pet, ...peers);
    }
    const center = centerOf(groupMembers.length ? groupMembers : [pet, target].filter(Boolean));

    const data = Object.assign({}, action, {
      origin,
      target,
      center,
      phase: 0,
      slot: 0,
      startedAt: now
    });
    if (pet.startAction) pet.startAction(data);
    else if (pet.setState) pet.setState('dance', Math.min(4, action.duration));

    if (target && action.pairMotion && target.startAction) {
      target.startAction(Object.assign({}, action, {
        id: action.id + ':pair',
        motion: action.pairMotion,
        origin: { x: target.pos.x, y: target.pos.y },
        target: pet,
        center,
        phase: Math.PI,
        slot: 1,
        pair: true,
        startedAt: now
      }));
    }

    if (action.group && groupMembers.length > 1) {
      groupMembers.forEach((member, index) => {
        if (member === pet) {
          if (pet.action) {
            pet.action.center = center;
            pet.action.slot = 0;
            if (action.groupMotion) pet.action.motion = action.groupMotion;
          }
          return;
        }
        if (!member.startAction) return;
        member.startAction(Object.assign({}, action, {
          id: action.id + ':group',
          motion: action.groupMotion || action.motion,
          origin: { x: member.pos.x, y: member.pos.y },
          target: null,
          center,
          phase: index * 0.8,
          slot: index,
          group: true,
          startedAt: now
        }));
      });
    }

    applyEffects(pet, action, target);
    applySocial(pet, action, target);
    applyProgress(pet, action);
    if (target) applyProgress(target, action);
    reactNearby(pet, action, opts);
    if (action.group) {
      groupMembers.slice(1).forEach(member => {
        member.joy = clamp(member.joy + (action.joy || 0.05) * 0.55, 0, 1);
        if (action.energy) member.energy = clamp(member.energy + action.energy * 0.5, 0, 1);
        if (action.trust) member.trust = clamp(member.trust + action.trust * 0.5, 0, 1);
        applyProgress(member, action);
        if (action.social) applySocial(pet, action, member);
      });
    }

    if (state) {
      state.actionCount = (Number(state.actionCount) || 0) + 1;
      state.lastAction = { id: action.id, label: action.label, icon: action.icon, at: now };
      state.actionLog.unshift({ id: action.id, label: action.label, at: now });
      if (state.actionLog.length > 16) state.actionLog.length = 16;
    }

    if (action.item && life() && Math.random() < (action.itemChance || 0.25)) {
      try { life().grantItem(pet, action.item, 1, 'Активность «' + action.label + '»'); } catch (e) { /* ignore */ }
    }

    if (action.thoughts && action.thoughts.length && pet.think) pet.think(pick(action.thoughts));

    const text = lineFor(action, pet, target, groupMembers);
    const w = world();
    if (!opts.auto && !opts.chat && w && w.feed) {
      const feedText = target && action.pairFeed
        ? action.pairFeed.replace(/\{b\}/g, target.name)
        : (action.group && action.groupSay && action.groupSay.length
          ? action.groupSay[0].replace(/\{names\}/g, groupMembers.map(p => p.name).join(', '))
          : action.feed || action.label.toLowerCase());
      w.feed(`${pet.name} ${feedText}`);
    }
    if (target && w && w.burst && !opts.auto) w.burst(target.pos.x, target.pos.y, target.hue, 8, 70);

    const bc = bot();
    if (bc && bc.saveChar) {
      try { bc.saveChar(pet); if (target) bc.saveChar(target); } catch (e) { /* ignore */ }
    }
    return { ok: true, text, action, target, members: groupMembers, effects: { joy: action.joy || 0 } };
  }

  function runGroup(id, pet, options) {
    return run(id, pet, null, Object.assign({}, options || {}, { force: true }));
  }

  function surprise(pet) {
    if (!pet) return fail('Сначала выбери компаньона.');
    const available = ACTIONS.filter(a => cooldownLeft(a.id, pet) <= 0);
    const pool = available.length ? available : ACTIONS;
    const action = pick(pool.filter(a => !a.group) ) || pick(pool);
    return run(action.id, pet, null, { force: true });
  }

  function pickFor(pet) {
    if (!pet || pet.dragging || pet.sleeping) return null;
    if (pet.state === 'nap' || pet.state === 'attentive' || pet.state === 'action') return null;
    const c = bot() && bot().ensureCharacter ? bot().ensureCharacter(pet) : null;
    const traits = (c && c.traits) || {};
    const skills = (c && c.identity && c.identity.skills) || [];
    const now = Date.now();
    const state = ensureLife(pet);
    if (!state) return null;
    const pool = ACTIONS.filter(action => {
      if (!action.auto) return false;
      if ((Number(state.actionCd[action.id]) || 0) > now) return false;
      if (action.energyMin && pet.energy < action.energyMin) return false;
      if (action.group && worldPets().filter(p => !p.sleeping && !p.dragging && p !== pet).length < 2) return false;
      if (action.social && !nearestPet(pet) && !action.group) return false;
      return true;
    });
    if (!pool.length) return null;
    const bias = SPECIES_BIAS[pet.sp] || [];
    const weights = pool.map(action => {
      let weight = 1;
      if (action.skill && skills.includes(action.skill)) weight *= 1.9;
      if (bias.includes(action.category)) weight *= 1.35;
      if (action.category === 'play') weight *= 0.8 + (Number(traits.playfulness) || 0.5);
      if (action.category === 'create') weight *= 0.8 + (Number(traits.creativity) || 0.5);
      if (action.category === 'social') weight *= 0.8 + (Number(traits.sociability) || 0.5);
      if (action.category === 'rest') weight *= 1.25 - (Number(traits.playfulness) || 0.5) * 0.5;
      if (action.category === 'nature') weight *= 0.8 + (Number(traits.gentleness) || 0.5);
      if (action.category === 'magic') weight *= 0.7;
      if (pet.energy < 0.35 && action.category === 'rest') weight *= 1.8;
      if (pet.joy < 0.4 && (action.category === 'social' || action.category === 'play')) weight *= 1.3;
      if (pet.fear > 0.45 && action.category === 'rest') weight *= 1.6;
      if (action.group) weight *= 0.6;
      return Math.max(0.05, weight);
    });
    let total = 0;
    weights.forEach(w => { total += w; });
    let roll = Math.random() * total;
    let chosen = pool[0];
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) { chosen = pool[i]; break; }
    }
    const target = chosen.social ? nearestPet(pet) : null;
    return { id: chosen.id, target: target ? target.name : null };
  }

  function thoughtsFor(pet) {
    if (!pet || !pet.actionId) return [];
    const id = String(pet.actionId).replace(/:.*$/, '');
    const action = BY_ID[id];
    if (!action) return [];
    return (action.thoughts || []).slice();
  }

  function describe() {
    return Object.keys(CATEGORIES).map(key => ({
      id: key,
      title: CATEGORIES[key],
      items: ACTIONS.filter(a => a.category === key)
    })).filter(group => group.items.length);
  }

  function list(category) {
    return ACTIONS.filter(a => !category || a.category === category);
  }

  function get(id) {
    return BY_ID[id] || null;
  }

  global.LUMEN_ACTIONS = {
    actions: ACTIONS,
    categories: CATEGORIES,
    speciesBias: SPECIES_BIAS,
    get,
    list,
    describe,
    match,
    run,
    runGroup,
    surprise,
    pickFor,
    thoughtsFor,
    cooldownLeft,
    statusText,
    ensureLife,
    nearest: nearestPet
  };
})(window);
