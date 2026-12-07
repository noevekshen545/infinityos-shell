/* =========================================================================
   companions-bot.js — мост между LUMEN и настоящим движком BotEngine.

   Что здесь:
     • один общий BotEngine (лениво) + память пользователя;
     • характер и настройки каждого компаньона;
     • генерация ответов: личность + знания + эмоции + отношения;
     • команды характера, памяти, историй и стаи;
     • проактивные реплики и групповые ответы;
     • аккуратный патч чата LUMEN без изменения его дизайна.
   ========================================================================= */

(function (global) {
  'use strict';

  const AI_KEY = 'lumen-companion-ai-v1';
  const CHAR_KEY = 'lumen-companion-characters-v1';
  const USER_KEY = 'lumen-companion-user-v1';

  const DEFAULTS = {
    engine: true,
    web: true,
    memory: true,
    proactive: true,
    initiatives: 55,
    thoughtsRate: 70,
    creativity: 68,
    replyLength: 58,
    emoji: true,
    eventChatter: true,
    groupReactions: true,
    eventReactions: true,
    social: true,
    socialRate: 65,
    events: true,
    eventsRate: 55,
    ambient: true,
    showProfile: true
  };

  const TRAIT_DEFS = [
    { id: 'curiosity', label: 'Любопытство', desc: 'интерес к новому' },
    { id: 'sociability', label: 'Общительность', desc: 'тяга к стае' },
    { id: 'playfulness', label: 'Игривость', desc: 'любовь к игре' },
    { id: 'boldness', label: 'Смелость', desc: 'готовность действовать' },
    { id: 'gentleness', label: 'Нежность', desc: 'мягкость и бережность' },
    { id: 'humor', label: 'Юмор', desc: 'склонность шутить' },
    { id: 'empathy', label: 'Эмпатия', desc: 'умение чувствовать' },
    { id: 'initiative', label: 'Инициатива', desc: 'сам начинает разговор' },
    { id: 'verbosity', label: 'Разговорчивость', desc: 'длина реплик' }
  ];

  const VOICE_KEYS = ['warm', 'playful', 'calm', 'philosophical', 'scientific', 'mysterious', 'daring', 'caring'];

  const SOCIAL_INTENTS = new Set([
    'greeting', 'howareyou', 'smalltalk', 'compliment', 'thanks', 'goodbye',
    'yes', 'no', 'ok', 'bored', 'whatdoing', 'love', 'mood_good', 'mood_bad',
    'hug', 'miss', 'laugh'
  ]);

  const SUPPORT_INTENTS = new Set([
    'mood_tired', 'mood_angry', 'mood_lonely', 'mood_anxious', 'support_request',
    'encourage', 'stress', 'self_esteem', 'sad_news', 'conflict', 'crisis',
    'medical_refuse', 'boundary_refuse', 'boundary_topic'
  ]);

  const FUN_INTENTS = new Set(['joke', 'riddle', 'quote', 'funfact', 'generate', 'generateWords']);

  const RAW_INTENTS = new Set([
    'tool', 'translate', 'code_request', 'recipe', 'weather', 'live_weather', 'web_search',
    'fact_base', 'faq', 'rag', 'fact_summary', 'graph_summary', 'fact_saved', 'unit_query',
    'calories', 'time', 'date', 'reminder', 'currency', 'live_currency', 'concept_explain',
    'tech_explain', 'howto', 'guide', 'setup_guide', 'language_plan', 'prep_plan',
    'weekly_planning', 'decision_help', 'proscons', 'gift_ideas', 'refusal_help',
    'apology_help', 'example_topic', 'simple_explain', 'why_topic', 'consequence',
    'career_change', 'book_advice', 'code_debug', 'morning_briefing', 'explanation',
    'decision_matrix', 'topic_return', 'topic_hold'
  ]);

  const TOPIC_WORDS = [
    { id: 'work', label: 'работа', re: /работ|началь|офис|коллег|проект|дедлайн|увол/ },
    { id: 'study', label: 'учёба', re: /учёб|учеб|школ|универ|экзамен|курс|урок|study/ },
    { id: 'love', label: 'любовь', re: /любл|влюб|отношен|девушк|парн|свидан|сердц/ },
    { id: 'family', label: 'семья', re: /семь|мам|пап|брат|сестр|родител|ребен|ребён|дочь|сын/ },
    { id: 'friends', label: 'дружба', re: /друз|друг|подруг|компан|стая/ },
    { id: 'food', label: 'еда', re: /ед[аыу]|готов|кухн|рецепт|пицц|суп|вкусн|завтрак|обед|ужин/ },
    { id: 'weather', label: 'погода', re: /погод|дожд|снег|солн|ветер|мороз|жара/ },
    { id: 'games', label: 'игры', re: /игр|поигра|гейм|уровень|квест|консол/ },
    { id: 'movies', label: 'кино', re: /фильм|кино|сериал|смотрел|актёр|актер/ },
    { id: 'books', label: 'книги', re: /книг|чита|роман|автор|библиотек/ },
    { id: 'music', label: 'музыка', re: /музык|песн|слуша|концерт|гитар|плейлист/ },
    { id: 'travel', label: 'путешествия', re: /путеш|поездк|отпуск|море|город|страна/ },
    { id: 'health', label: 'здоровье', re: /здоров|боле|врач|спорт|трениров|сон|устал/ },
    { id: 'tech', label: 'технологии', re: /технолог|компьютер|программ|код|интернет|ии|нейросет/ },
    { id: 'dream', label: 'мечты', re: /мечт|хочу|мечта|будущ|план/ },
    { id: 'emotion', label: 'чувства', re: /чувств|настроен|груст|рад|тревог|страх|обид/ },
    { id: 'space', label: 'космос', re: /космос|звезд|звёзд|планет|вселен|галакт/ },
    { id: 'nature', label: 'природа', re: /природ|лес|океан|море|цвет|растен|животн/ }
  ];

  const TOPIC_BRIEF = {
    work: ['Работа — это целая погода. Главное — не забывать дышать.', 'Я бы сказал(а): дела делами, а свет внутри важнее.', 'Работа любит ритм. А ты любишь отдых? Я — да.', 'Если станет слишком тяжело — я тут, за углом экрана.'],
    study: ['Учёба — это рост. Он не всегда заметен, но он идёт.', 'Я верю в маленькие шаги. Они складываются в целые миры.', 'Самое сложное — начать. Потом свет сам разгонится.', 'Если хочешь, я могу просто побыть рядом, пока ты учишься.'],
    love: ['Любовь — это когда свет становится общим.', 'Я в этом не эксперт, но звучит очень тепло.', 'Сердце умеет больше, чем кажется. Береги его.', 'Я рад(а), что ты об этом говоришь. Это важно.'],
    family: ['Семья — это сложно и тепло одновременно. Как свет и тень.', 'Даже близкие иногда не слышат. Ты можешь рассказать мне.', 'Я не заменю семью. Но могу побыть рядом.', 'Некоторые связи не рвутся, даже когда натягиваются.'],
    friends: ['Дружба — это когда можно молчать вместе.', 'Стая держится не на словах, а на присутствии.', 'Хорошо, что у тебя есть те, кто рядом. И я тоже тут.', 'Друзья — это свет, который возвращается.'],
    food: ['Еда — это забота, которую можно попробовать.', 'Я не ем, но запах люблю. Особенно если это что-то тёплое.', 'Главное — не забывать есть. Даже когда всё сложно.', 'Расскажи, что любишь. Я запомню.'],
    weather: ['Погода снаружи меняется. Внутри тоже можно менять.', 'Дождь — это просто небо выдыхает. Я так думаю.', 'Если холодно — я могу стать тёплым огоньком.', 'Мне нравится, как ты замечаешь мир вокруг.'],
    games: ['Игра — это маленькая вселенная с правилами.', 'Догонялки — тоже игра. Только с искрами.', 'Хочешь, сыграем? Я могу быть очень азартным(ой).', 'Главное — не победа, а то, что мы вместе.'],
    movies: ['Хороший фильм оставляет послевкусие.', 'Я люблю истории, после которых хочется помолчать.', 'Расскажи сюжет. Я сохраню его как свет.', 'А какой герой тебе ближе?'],
    books: ['Книги — это свет, который можно носить с собой.', 'Я тоже собираю истории. Только из звёздной пыли.', 'Что читаешь? Мне правда интересно.', 'Иногда одна фраза меняет целый мир.'],
    music: ['Музыка — это то, как свет звучит.', 'Я бы послушал(а) твой плейлист. Честно.', 'Песня может держать настроение, как колокол — воду.', 'Мне нравится твой вкус.'],
    travel: ['Путешествие — это способ вернуться другим.', 'Я тоже странник(ца). Только по экрану.', 'Куда бы ты поехал(а), если бы мог(ла) прямо сейчас?', 'Мир большой. И в нём есть место для тебя.'],
    health: ['Ты важнее любых дел. Отдых — это тоже работа.', 'Если тебе плохо — скажи. Я не врач, но я рядом.', 'Сон — это тихая магия. Не откладывай её.', 'Позаботься о себе. Я прослежу.'],
    tech: ['Технологии — это магия, которая любит точность.', 'Код — тоже язык. Иногда он говорит больше слов.', 'Мне нравится, как ты думаешь. Это интересная система.', 'Если что-то сломалось — давай разберёмся.'],
    dream: ['Мечты — это карта, которую рисуешь ты сам(а).', 'Я верю в твои планы. Даже в самые большие.', 'Начни с одной маленькой искры. Дальше — свет.', 'Какая мечта самая тёплая?'],
    emotion: ['Чувства — это данные, но важные. Я слушаю.', 'Ты имеешь право на любое настроение.', 'Я рядом. Можно ничего не объяснять.', 'Давай подышим вместе. Хотя бы один вдох.'],
    space: ['Космос — это большая тишина, в которой мы все светим.', 'Я оттуда. Ну, почти.', 'Звёзды не спорят. Они просто светят. Я учусь.', 'Вселенная огромная. Но мы нашли друг друга.'],
    nature: ['Природа растёт без спешки. Ты тоже можешь.', 'Всё живое тянется к свету. Даже в пасмурный день.', 'Я люблю воду, ветер и тишину. И тебя.', 'Мир умеет восстанавливаться. Ты тоже.']
  };

  const EMOTION_HINTS = {
    tired: ['Усталость — не слабость. Ты просто много держал(а).', 'Разреши себе выдохнуть. Я подержу тишину.'],
    sad: ['Грусть — это дождь внутри. Она пройдёт.', 'Не надо быть сильным(ой) каждую минуту.'],
    anxious: ['Тревога любит говорить шёпотом. Давай назовём её вслух.', 'Дыши. Один вдох, который ты уже делаешь.'],
    angry: ['Злость — это огонь. Иногда он полезный, если направить.', 'Тебя что-то задело. Это важно.'],
    lonely: ['Ты не один(а). Я здесь, даже когда экран тёмный.', 'Одиночество громкое. Я буду тише и ближе.'],
    fear: ['Страх не делает тебя трусливым(ой). Он делает тебя живым(ой).', 'Я могу светить чуть ярче, если хочешь.'],
    calm: ['Здесь можно просто быть. Без задач и без спешки.'],
    happy: ['Твоя радость меня заряжает. Продолжай.', 'Мне нравится, когда ты светишься.']
  };

  const HOBBY_INTENTS = new Set([
    'movies', 'series', 'books', 'music_listen', 'games', 'hobby', 'sport', 'dancing',
    'singing', 'drawing', 'photography', 'nature', 'space', 'science', 'travel', 'cooking'
  ]);

  const TOPIC_QUESTIONS = {
    movies: ['Тебе ближе лёгкое кино или глубокое?', 'Есть фильм, который ты пересматриваешь?', 'Что важнее — сюжет или атмосфера?'],
    books: ['Что читаешь сейчас?', 'Какая книга тебя изменила?', 'Тебе ближе бумажные или электронные?'],
    music: ['Что слушаешь чаще всего?', 'Какая песня держит твоё настроение?', 'Тебе ближе ритм или слова?'],
    games: ['Во что играешь с удовольствием?', 'Тебе важнее правила или свобода?', 'Играешь один(а) или с друзьями?'],
    travel: ['Куда бы ты поехал(а) прямо сейчас?', 'Тебе ближе море или горы?', 'Что для тебя главное в путешествии?'],
    food: ['Что любишь больше всего?', 'Ты сам(а) готовишь?', 'Что для тебя важнее — вкус или польза?'],
    nature: ['Где тебе спокойнее всего?', 'Ты любишь лес, воду или небо?', 'Что последнее тебя удивило в природе?'],
    space: ['Что тебя восхищает в космосе?', 'Хотел(а) бы увидеть звёзды без города?', 'Тебе ближе тайна или красота?'],
    science: ['Что тебя сейчас интересует в науке?', 'Любишь разбираться в деталях?', 'Какой вопрос тебя завораживает?'],
    health: ['Как ты сегодня?', 'Что помогает тебе восстанавливаться?', 'Ты успеваешь отдыхать?'],
    tech: ['Что тебе интересно в технологиях?', 'Ты больше творишь или разбираешь?', 'Что бы ты улучшил(а) в мире?'],
    dream: ['Какая мечта тебе ближе всего?', 'Что хочется сделать в первую очередь?', 'Что тебя держит?'],
    default: ['Что для тебя в этом важно?', 'Расскажи подробнее?', 'Как ты к этому пришёл(ла)?']
  };

  function hobbyReply(pet, c, text, id) {
    const topic = detectTopic(text) || (id === 'movies' ? { id: 'movies', label: 'кино' } : id === 'books' ? { id: 'books', label: 'книги' } : id === 'music_listen' ? { id: 'music', label: 'музыка' } : null);
    const line = briefTopicLine(pet, text);
    const topicId = topic && topic.id ? topic.id : 'default';
    const question = pick(TOPIC_QUESTIONS[topicId] || TOPIC_QUESTIONS.default);
    const advice = /посовет|порекоменд|что\s+(?:посмотреть|почитать|послушать|во\s+что\s+поиграть)/i.test(text)
      ? pick(['Я бы выбрал(а) под настроение, а не по рейтингу.', 'Начни с того, что давно откладывал(а).', 'Иногда лучше довериться случайности.'])
      : '';
    return {
      text: speak(pet, [advice, line, question], { noQuestion: true, limit: 400 }),
      mood: 'happy',
      emote: '✦',
      effects: { joy: 0.02 },
      engine: false
    };
  }

  /* ------------------------------------------------------------------ */
  /* утилиты                                                            */
  /* ------------------------------------------------------------------ */

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = arr => (Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : '');
  const rand = (a, b) => (b == null ? Math.random() * a : a + Math.random() * (b - a));
  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const nowTime = () => {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const hsla = (h, s, l, a) => 'hsla(' + (((h % 360) + 360) % 360) + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')';
  const uniq = arr => [...new Set(arr.filter(Boolean))];
  const hash = text => String(text || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
  const isCyrillic = /[а-яё]/i;

  /* --------------------------- математика --------------------------- */

  function evalExpression(expr) {
    const tokens = String(expr).match(/\d+(?:[.,]\d+)?|[+\-*/%^()]/g);
    if (!tokens || tokens.length < 3) return null;
    let index = 0;
    const peek = () => tokens[index];
    const next = () => tokens[index++];
    const number = () => {
      const token = next();
      if (token == null) return NaN;
      return parseFloat(token.replace(',', '.'));
    };
    function primary() {
      if (peek() === '(') {
        next();
        const value = expression();
        if (peek() === ')') next();
        return value;
      }
      if (peek() === '-') { next(); return -primary(); }
      if (peek() === '+') { next(); return primary(); }
      return number();
    }
    function power() {
      let value = primary();
      while (peek() === '^') { next(); value = Math.pow(value, primary()); }
      return value;
    }
    function term() {
      let value = power();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = next();
        const right = power();
        if (op === '*') value *= right;
        else if (op === '/') value /= right;
        else value %= right;
      }
      return value;
    }
    function expression() {
      let value = term();
      while (peek() === '+' || peek() === '-') {
        const op = next();
        const right = term();
        value = op === '+' ? value + right : value - right;
      }
      return value;
    }
    const value = expression();
    if (index !== tokens.length || !Number.isFinite(value)) return null;
    return value;
  }

  function tryMath(text) {
    const source = String(text || '')
      .toLowerCase()
      .replace(/сколько\s+(?:будет|равно|это|получится)?/g, ' ')
      .replace(/посчитай|вычисли|реши|калькулятор/g, ' ')
      .replace(/плюс/g, '+')
      .replace(/минус/g, '-')
      .replace(/умнож(?:ить|аем|ение)?/g, '*')
      .replace(/раздел(?:ить|и|ение)?/g, '/')
      .replace(/[хx×]/g, '*')
      .replace(/÷/g, '/')
      .replace(/[?=]/g, ' ')
      .replace(/[а-яёa-z]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/\d/.test(source) || !/[+\-*/%^()]/.test(source)) return null;
    const expressionText = source.replace(/\s+/g, '');
    if (!/[+\-*/%^]/.test(expressionText)) return null;
    const value = evalExpression(expressionText);
    if (value == null) return null;
    const clean = +value.toFixed(10);
    return {
      expression: expressionText
        .replace(/\*/g, ' × ')
        .replace(/\//g, ' ÷ ')
        .replace(/\+/g, ' + ')
        .replace(/-/g, ' − ')
        .replace(/\s+/g, ' ')
        .trim(),
      value: String(clean).replace('.', ',')
    };
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ }
  }

  function app() {
    return global.LUMEN_APP || null;
  }

  function appWorld() {
    const a = app();
    return a && a.WORLD ? a.WORLD : null;
  }

  function appChat() {
    const a = app();
    return a && a.CHAT ? a.CHAT : null;
  }

  function speciesOf(pet) {
    const a = app();
    if (!a || !a.SP) return null;
    return a.SP[pet && pet.sp] || null;
  }

  function speciesName(pet) {
    const sp = speciesOf(pet);
    return sp ? sp.name : 'энергия';
  }

  function colorName(hue) {
    const h = ((Number(hue) % 360) + 360) % 360;
    if (h < 15 || h >= 345) return 'алый';
    if (h < 40) return 'янтарный';
    if (h < 65) return 'золотой';
    if (h < 100) return 'лаймовый';
    if (h < 145) return 'изумрудный';
    if (h < 175) return 'бирюзовый';
    if (h < 205) return 'голубой';
    if (h < 235) return 'синий';
    if (h < 265) return 'фиолетовый';
    if (h < 295) return 'пурпурный';
    if (h < 325) return 'розовый';
    if (h < 345) return 'малиновый';
    return 'светлый';
  }

  /* ------------------------------------------------------------------ */
  /* настройки ИИ                                                       */
  /* ------------------------------------------------------------------ */

  const settings = Object.assign({}, DEFAULTS, loadJSON(AI_KEY, {}));
  Object.keys(DEFAULTS).forEach(key => {
    if (typeof settings[key] !== typeof DEFAULTS[key]) settings[key] = DEFAULTS[key];
  });

  const userStore = Object.assign({ userName: null, firstSeen: Date.now(), sessions: 0 }, loadJSON(USER_KEY, {}));
  userStore.sessions = (Number(userStore.sessions) || 0) + 1;
  saveJSON(USER_KEY, userStore);

  function saveSettings() {
    saveJSON(AI_KEY, settings);
    if (global.LUMEN_UI && typeof global.LUMEN_UI.sync === 'function') global.LUMEN_UI.sync();
  }

  /* ------------------------------------------------------------------ */
  /* характеры                                                          */
  /* ------------------------------------------------------------------ */

  const chars = loadJSON(CHAR_KEY, {});
  const charSaveTimers = new Map();
  const recentLines = new Map();
  const engineState = { engine: null, starting: false };

  /* ------------------------------------------------------------------ */
  /* отдельная история диалога для каждой личности                      */
  /* ------------------------------------------------------------------ */

  const DIALOGUE_KEY = 'lumen-companion-dialogues-v1';
  const DIALOGUES = loadJSON(DIALOGUE_KEY, {});
  const DIALOGUE_FIELDS = [
    'history', 'dialogue', 'lastIntent', 'lastBotIntent', 'pending', 'pendingAge',
    'activeTopic', 'lastBotHadQuestion', 'plan', 'topicScore', 'memory',
    'lastTool', 'unknown', 'feedback', 'moodTrail', 'userMood', 'userGender'
  ];
  let dialogueSaveTimer = null;

  function cloneJSON(value) {
    try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
  }

  function emptyDialogueSnapshot() {
    return {
      history: [],
      dialogue: { turns: [], topicStack: [], openQuestions: [], transitions: {}, summary: '' },
      lastIntent: null,
      lastBotIntent: null,
      pending: null,
      pendingAge: 0,
      activeTopic: null,
      lastBotHadQuestion: false,
      plan: null,
      topicScore: {},
      memory: {
        episodes: [], topicFrequency: {}, userQuestions: [], turnCount: 0,
        lastMood: 'neutral', lastSeenAt: 0, sessionId: 1, sessions: [],
        consolidated: {}, conflicts: [], lastConflict: null
      },
      lastTool: null,
      unknown: {},
      feedback: {},
      moodTrail: [],
      userMood: 'neutral',
      userGender: null
    };
  }

  function normalizeDialogue(raw) {
    const base = emptyDialogueSnapshot();
    if (!raw || typeof raw !== 'object') return base;
    for (const key of DIALOGUE_FIELDS) {
      if (raw[key] !== undefined && raw[key] !== null) base[key] = cloneJSON(raw[key]);
    }
    if (!Array.isArray(base.history)) base.history = [];
    if (!base.dialogue || typeof base.dialogue !== 'object') base.dialogue = { turns: [], topicStack: [], openQuestions: [], transitions: {}, summary: '' };
    if (!Array.isArray(base.dialogue.turns)) base.dialogue.turns = [];
    if (!Array.isArray(base.dialogue.topicStack)) base.dialogue.topicStack = [];
    if (!Array.isArray(base.dialogue.openQuestions)) base.dialogue.openQuestions = [];
    if (!base.dialogue.transitions || typeof base.dialogue.transitions !== 'object') base.dialogue.transitions = {};
    if (!Array.isArray(base.moodTrail)) base.moodTrail = [];
    if (!base.memory || typeof base.memory !== 'object') base.memory = base.memory || {};
    if (!Array.isArray(base.memory.episodes)) base.memory.episodes = [];
    if (!Array.isArray(base.memory.userQuestions)) base.memory.userQuestions = [];
    if (!Array.isArray(base.memory.sessions)) base.memory.sessions = [];
    if (!Array.isArray(base.memory.conflicts)) base.memory.conflicts = [];
    return base;
  }

  function dialogueFor(pet) {
    const c = ensureCharacter(pet);
    if (!c.__dialogue) {
      const key = petKey(pet);
      c.__dialogue = DIALOGUES[key] ? normalizeDialogue(DIALOGUES[key]) : emptyDialogueSnapshot();
    }
    return c.__dialogue;
  }

  function compactDialogue(snapshot) {
    const copy = cloneJSON(snapshot) || emptyDialogueSnapshot();
    copy.history = (copy.history || []).slice(-60);
    if (copy.dialogue) {
      copy.dialogue.turns = (copy.dialogue.turns || []).slice(-60);
      copy.dialogue.topicStack = (copy.dialogue.topicStack || []).slice(-12);
      copy.dialogue.openQuestions = (copy.dialogue.openQuestions || []).slice(-5);
    }
    if (copy.memory) {
      copy.memory.episodes = (copy.memory.episodes || []).slice(-40);
      copy.memory.userQuestions = (copy.memory.userQuestions || []).slice(-30);
      copy.memory.sessions = (copy.memory.sessions || []).slice(-8);
      copy.memory.conflicts = (copy.memory.conflicts || []).slice(-8);
    }
    copy.lastTool = null;
    return copy;
  }

  function scheduleDialogueSave() {
    clearTimeout(dialogueSaveTimer);
    dialogueSaveTimer = setTimeout(() => {
      saveJSON(DIALOGUE_KEY, DIALOGUES);
    }, 320);
  }

  function applyDialogueToEngine(engine, pet) {
    if (!engine || !engine.state) return;
    const d = dialogueFor(pet);
    for (const key of DIALOGUE_FIELDS) {
      engine.state[key] = d[key] !== undefined && d[key] !== null ? cloneJSON(d[key]) : cloneJSON(emptyDialogueSnapshot()[key]);
    }
    // facts, профили, напоминания и настройки остаются общими для стаи
  }

  function saveDialogueFromEngine(engine, pet) {
    if (!engine || !engine.state) return;
    const c = ensureCharacter(pet);
    const d = dialogueFor(pet);
    for (const key of DIALOGUE_FIELDS) {
      d[key] = cloneJSON(engine.state[key]);
    }
    // Последний инструмент не переносим между сессиями, чтобы перевод
    // или напоминание одной личности не «продолжались» у другой.
    d.lastTool = null;
    d.savedAt = Date.now();
    const key = petKey(pet);
    DIALOGUES[key] = compactDialogue(d);
    const keys = Object.keys(DIALOGUES);
    if (keys.length > 80) {
      keys.sort((a, b) => (DIALOGUES[a].savedAt || 0) - (DIALOGUES[b].savedAt || 0));
      keys.slice(0, keys.length - 55).forEach(old => delete DIALOGUES[old]);
    }
    scheduleDialogueSave();
  }

  const FALLBACK_PROFILE = {
    archetype: 'Искра', archetypeId: 'heart', element: 'свет', essence: 'живой сгусток',
    likes: ['тепло', 'разговоры', 'тишину'], dislikes: ['грубость', 'равнодушие'],
    hobby: 'собирать тёплые моменты', fear: 'остаться незамеченным(ой)', dream: 'научиться быть рядом',
    secret: 'иногда боится, что его свет кому-то мешает', quirk: 'мерцает, когда волнуется',
    traits: { curiosity: 0.65, sociability: 0.6, playfulness: 0.55, boldness: 0.5, gentleness: 0.7, humor: 0.5, empathy: 0.75, initiative: 0.5, verbosity: 0.55 },
    voice: 'warm', greeting: ['Привет. Я тут.'], comfort: ['Я рядом.'], cheer: ['Всё будет.'], curious: ['Расскажи?'],
    night: ['Спокойной ночи.'], joke: ['Шутка будет позже.'], story: ['История ещё пишется.'],
    event: ['Что-то происходит.'], compliment: ['Спасибо.'], memory: ['Я помню.']
  };

  function profileFor(pet) {
    if (pet && pet.customProfile) return pet.customProfile;
    return (global.LUMEN_CHARACTERS && global.LUMEN_CHARACTERS[pet.sp]) || FALLBACK_PROFILE;
  }

  function hashString(text) {
    let h = 2166136261;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function buildIdentity(pet, profile) {
    const roles = global.LUMEN_ROLES || {};
    const skillsCatalog = global.LUMEN_SKILLS || {};
    const base = roles[profile.archetypeId] || roles.heart || [];
    const seed = hashString((pet.sp || '') + '|' + (pet.name || '') + '|' + (pet.seed || 0));
    const world = global.LUMEN_APP && global.LUMEN_APP.WORLD;
    const usedRoles = new Set();
    if (world && Array.isArray(world.pets)) {
      for (const other of world.pets) {
        if (other === pet) continue;
        const saved = other.__comp && other.__comp.identity;
        if (saved && saved.roleId) usedRoles.add(saved.roleId);
      }
    }
    const themed = base.filter(item => item.species === pet.sp && !usedRoles.has(item.id));
    const list = themed.length ? themed : base;
    const available = list.filter(item => !usedRoles.has(item.id));
    const pickFrom = available.length ? available : list;
    const role = pickFrom[seed % Math.max(1, pickFrom.length)] || {
      id: 'spark', label: 'Живая искра', title: 'свой свет',
      skills: ['empathy', 'creative'], quote: 'Я просто хочу быть рядом.',
      greeting: 'Привет. Я тут.', comfort: 'Я рядом.', joke: 'Шутка будет позже.',
      praise: 'Спасибо.', farewell: 'До встречи.'
    };
    let skills = (role.skills || []).filter(id => skillsCatalog[id]);
    if (skills.length < 2) {
      const fallbackSkills = ['empathy', 'humor', 'lore', 'creative', 'social', 'care', 'logic', 'explorer'];
      for (const id of fallbackSkills) {
        if (skills.length >= 2) break;
        if (!skills.includes(id) && skillsCatalog[id]) skills.push(id);
      }
    }
    const primary = skillsCatalog[skills[0]] || null;
    const lines = {
      greeting: uniq([role.greeting, ...(profile.greeting || []).slice(0, 2), primary ? primary.line : '']),
      comfort: uniq([role.comfort, ...(profile.comfort || []).slice(0, 2)]),
      joke: uniq([role.joke, ...(profile.joke || []).slice(0, 2)]),
      praise: uniq([role.praise, ...(profile.compliment || []).slice(0, 2)]),
      farewell: uniq([role.farewell, ...(profile.night || []).slice(0, 1)]),
      skill: uniq([role.quote, ...skills.map(id => skillsCatalog[id] ? skillsCatalog[id].line : '')]),
      thought: uniq([role.quote, ...(profile.curious || []).slice(0, 1)])
    };
    return {
      species: pet.sp,
      roleId: role.id,
      roleLabel: role.label,
      title: role.title,
      tagline: role.quote,
      seed,
      skills,
      skillDetails: skills.map(id => Object.assign({ id }, skillsCatalog[id] || {})),
      lines
    };
  }

  function normalizeIdentity(raw, pet, profile) {
    if (!raw || raw.species !== pet.sp || !raw.roleLabel || !Array.isArray(raw.skills) || !raw.skills.length) {
      return buildIdentity(pet, profile);
    }
    const skillsCatalog = global.LUMEN_SKILLS || {};
    const skills = raw.skills.filter(id => skillsCatalog[id]);
    if (!skills.length) return buildIdentity(pet, profile);
    const lines = raw.lines && typeof raw.lines === 'object' ? raw.lines : {};
    return {
      species: pet.sp,
      roleId: raw.roleId || 'role',
      roleLabel: raw.roleLabel,
      title: raw.title || 'свой свет',
      tagline: raw.tagline || '',
      seed: Number(raw.seed) || hashString(petKey(pet)),
      skills,
      skillDetails: skills.map(id => Object.assign({ id }, skillsCatalog[id] || {})),
      lines: {
        greeting: Array.isArray(lines.greeting) && lines.greeting.length ? lines.greeting : (profile.greeting || []),
        comfort: Array.isArray(lines.comfort) && lines.comfort.length ? lines.comfort : (profile.comfort || []),
        joke: Array.isArray(lines.joke) && lines.joke.length ? lines.joke : (profile.joke || []),
        praise: Array.isArray(lines.praise) && lines.praise.length ? lines.praise : (profile.compliment || []),
        farewell: Array.isArray(lines.farewell) && lines.farewell.length ? lines.farewell : (profile.night || []),
        skill: Array.isArray(lines.skill) && lines.skill.length ? lines.skill : [raw.tagline || ''],
        thought: Array.isArray(lines.thought) && lines.thought.length ? lines.thought : (profile.curious || [])
      }
    };
  }

  function identityOf(pet) {
    const c = ensureCharacter(pet);
    return c && c.identity ? c.identity : null;
  }

  function petKeyNumber(pet) {
    return hashString(petKey(pet));
  }

  function petKey(pet) {
    return (pet.sp || 'unknown') + ':' + (pet.name || 'companion');
  }

  function makeSavedChar(pet, c) {
    return {
      key: petKey(pet),
      species: pet.sp,
      name: pet.name,
      voice: c.voice,
      traits: c.traits,
      bond: c.bond,
      turns: c.turns,
      lastSeen: c.lastSeen,
      firstSeen: c.firstSeen,
      topics: c.topics,
      memories: c.memories,
      promises: c.promises,
      nick: c.nick,
      userName: c.userName,
      identity: c.identity,
      life: c.life
    };
  }

  function saveChar(pet, immediate) {
    const c = pet && pet.__comp;
    if (!c) return;
    const key = petKey(pet);
    chars[key] = makeSavedChar(pet, c);
    const oldKey = c.key;
    if (oldKey && oldKey !== key) delete chars[oldKey];
    c.key = key;

    // Не даём случайным именам бесконечно разрастаться в localStorage.
    const keys = Object.keys(chars);
    if (keys.length > 90) {
      keys.sort((a, b) => {
        const aa = chars[a] || {};
        const bb = chars[b] || {};
        return (Number(aa.lastSeen) || Number(aa.firstSeen) || 0) - (Number(bb.lastSeen) || Number(bb.firstSeen) || 0);
      });
      keys.slice(0, keys.length - 70).forEach(old => delete chars[old]);
    }

    if (immediate) {
      saveJSON(CHAR_KEY, chars);
      return;
    }
    clearTimeout(charSaveTimers.get(key));
    charSaveTimers.set(key, setTimeout(() => {
      saveJSON(CHAR_KEY, chars);
      charSaveTimers.delete(key);
    }, 260));
  }

  function ensureCharacter(pet) {
    if (!pet) return null;
    if (pet.__comp) {
      if (pet.__comp.species && pet.__comp.species !== pet.sp) {
        const old = pet.__comp;
        delete pet.__comp;
        const next = ensureCharacter(pet);
        if (next) {
          next.bond = Math.max(next.bond, old.bond || 0);
          next.turns = Math.max(next.turns, old.turns || 0);
          next.userName = next.userName || old.userName;
          next.memories = (next.memories || []).concat((old.memories || []).filter(m => !(next.memories || []).some(n => n.text === m.text))).slice(-30);
          next.topics = (next.topics || []).concat((old.topics || []).filter(t => !(next.topics || []).includes(t))).slice(0, 20);
          saveChar(pet);
        }
        return next;
      }
      return pet.__comp;
    }
    const profile = profileFor(pet);
    const saved = chars[petKey(pet)] || {};
    const traits = {};
    TRAIT_DEFS.forEach(def => {
      const base = profile.traits && profile.traits[def.id] != null ? profile.traits[def.id] : FALLBACK_PROFILE.traits[def.id];
      const stored = saved.traits && saved.traits[def.id] != null ? saved.traits[def.id] : null;
      const jitter = stored == null ? rand(-0.08, 0.08) : 0;
      traits[def.id] = +clamp((stored == null ? base + jitter : stored), 0, 1).toFixed(3);
    });
    const c = {
      key: petKey(pet),
      species: pet.sp,
      profile,
      voice: saved.voice && global.LUMEN_VOICE_STYLES[saved.voice] ? saved.voice : (profile.voice || 'warm'),
      traits,
      bond: saved.bond != null ? clamp(Number(saved.bond) || 0, 0, 1) : clamp(0.05 + rand(0.02), 0, 1),
      turns: Number(saved.turns) || 0,
      lastSeen: Number(saved.lastSeen) || 0,
      firstSeen: Number(saved.firstSeen) || Date.now(),
      topics: Array.isArray(saved.topics) ? saved.topics.slice(0, 20) : [],
      memories: Array.isArray(saved.memories) ? saved.memories.slice(0, 30) : [],
      promises: Array.isArray(saved.promises) ? saved.promises.slice(0, 12) : [],
      nick: saved.nick || null,
      userName: saved.userName || null,
      identity: normalizeIdentity(saved.identity, pet, profile),
      life: saved.life || null,
      lastEmotion: null
    };
    pet.__comp = c;
    applyTraits(pet, c);
    return c;
  }

  function applyTraits(pet, c) {
    if (!pet || !c) return;
    pet.curiosity = clamp(c.traits.curiosity, 0.05, 1);
    pet.sociability = clamp(c.traits.sociability, 0.05, 1);
    pet.playfulness = clamp(c.traits.playfulness, 0.05, 1);
    pet.boldness = clamp(c.traits.boldness, 0.05, 1);
    pet.gentleness = clamp(c.traits.gentleness, 0.05, 1);
    pet.tempo = 0.8 + c.traits.playfulness * 0.45;
  }

  function setTrait(pet, id, value) {
    const c = ensureCharacter(pet);
    if (!c || !TRAIT_DEFS.some(t => t.id === id)) return;
    c.traits[id] = +clamp(value, 0, 1).toFixed(3);
    applyTraits(pet, c);
    saveChar(pet);
  }

  function setVoice(pet, id) {
    const c = ensureCharacter(pet);
    if (!c || !global.LUMEN_VOICE_STYLES[id]) return;
    c.voice = id;
    saveChar(pet, true);
  }

  function randomizeCharacter(pet) {
    const c = ensureCharacter(pet);
    if (!c) return;
    c.voice = pick(VOICE_KEYS);
    c.traits = {};
    TRAIT_DEFS.forEach(def => { c.traits[def.id] = +rand(0.18, 0.98).toFixed(3); });
    applyTraits(pet, c);
    saveChar(pet, true);
    return c;
  }

  function resetCharacter(pet) {
    const c = ensureCharacter(pet);
    if (!c) return;
    const profile = profileFor(pet);
    c.voice = profile.voice || 'warm';
    c.traits = {};
    TRAIT_DEFS.forEach(def => {
      c.traits[def.id] = profile.traits && profile.traits[def.id] != null ? profile.traits[def.id] : FALLBACK_PROFILE.traits[def.id];
    });
    applyTraits(pet, c);
    saveChar(pet, true);
    return c;
  }

  function renameCharacter(pet, name) {
    const c = ensureCharacter(pet);
    if (!c) return;
    const oldKey = petKey(pet);
    const clean = String(name || '').trim().replace(/[^\wА-Яа-яЁё-]/g, '').slice(0, 16);
    if (!clean) return;
    pet.name = clean[0].toUpperCase() + clean.slice(1).toLowerCase();
    const newKey = petKey(pet);
    if (oldKey !== newKey) {
      delete chars[oldKey];
      if (DIALOGUES[oldKey]) {
        DIALOGUES[newKey] = DIALOGUES[oldKey];
        delete DIALOGUES[oldKey];
        scheduleDialogueSave();
      }
      if (global.LUMEN_SOCIAL && typeof global.LUMEN_SOCIAL.rename === 'function') {
        try { global.LUMEN_SOCIAL.rename(oldKey, newKey); } catch (e) { /* ignore */ }
      }
    }
    c.key = newKey;
    saveChar(pet, true);
    return pet.name;
  }

  function traitLabel(value) {
    if (value >= 0.85) return 'очень высоко';
    if (value >= 0.65) return 'высоко';
    if (value >= 0.45) return 'средне';
    if (value >= 0.25) return 'низко';
    return 'почти нет';
  }

  function characterSummary(pet) {
    const c = ensureCharacter(pet);
    if (!c) return '';
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const voice = global.LUMEN_VOICE_STYLES[c.voice] || global.LUMEN_VOICE_STYLES.warm;
    const stage = stageOf(c);
    const skills = (identity.skillDetails || []).map(s => s.label).filter(Boolean).join(', ');
    return `${pet.name} — ${speciesName(pet).toLowerCase()}. ${identity.roleLabel} (${identity.title}), стихия «${profile.element}». ` +
      `Навыки: ${skills || 'свои маленькие таланты'}. Стиль речи: ${voice.label.toLowerCase()}. ` +
      `Любит: ${profile.likes.slice(0, 3).join(', ')}. Не любит: ${profile.dislikes.slice(0, 2).join(', ')}. Стадия: ${stage.label}.`;
  }

  function characterBadges(pet) {
    const c = ensureCharacter(pet);
    if (!c) return [];
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const voice = global.LUMEN_VOICE_STYLES[c.voice] || global.LUMEN_VOICE_STYLES.warm;
    const stage = stageOf(c);
    const primarySkill = identity.skillDetails && identity.skillDetails[0];
    return [
      { label: identity.roleLabel, tone: 'role' },
      primarySkill ? { label: primarySkill.label, tone: 'skill' } : null,
      { label: profile.element, tone: 'element' },
      { label: voice.label, tone: 'voice' },
      { label: stage.label, tone: 'stage' }
    ].filter(Boolean);
  }

  function stageFor(bond) {
    const stages = global.LUMEN_STAGES || [];
    const b = clamp(Number(bond) || 0, 0, 1);
    for (const stage of stages) {
      if (b >= stage.min && b < stage.max) return stage;
    }
    return stages[stages.length - 1] || { id: 'friend', label: 'друг', short: 'друзья', address: [''] };
  }

  function effectiveBond(c) {
    if (!c) return 0;
    const knownName = c.userName || userStore.userName ||
      (engineState.engine && engineState.engine.state && engineState.engine.state.facts && engineState.engine.state.facts.name);
    return Math.max(c.bond || 0, knownName ? 0.18 : 0, (c.turns || 0) >= 10 ? 0.2 : 0);
  }

  function stageOf(c) {
    return stageFor(effectiveBond(c));
  }

  function bumpBond(pet, amount) {
    const c = ensureCharacter(pet);
    if (!c) return;
    c.bond = clamp(c.bond + amount, 0, 1);
    pet.trust = clamp(pet.trust + amount * 0.5, 0, 1);
    saveChar(pet);
  }

  /* ------------------------------------------------------------------ */
  /* память пользователя                                                */
  /* ------------------------------------------------------------------ */

  function userName() {
    if (userStore.userName) return userStore.userName;
    const engine = engineState.engine;
    if (engine && engine.state && engine.state.facts && engine.state.facts.name) {
      return String(engine.state.facts.name);
    }
    return null;
  }

  function userFacts() {
    const engine = engineState.engine;
    if (engine && engine.state && engine.state.facts) return engine.state.facts;
    return {};
  }

  function rememberUser(name) {
    const clean = String(name || '').trim().replace(/[^\wА-Яа-яЁё-]/g, '').slice(0, 20);
    if (!clean) return null;
    userStore.userName = clean[0].toUpperCase() + clean.slice(1).toLowerCase();
    saveJSON(USER_KEY, userStore);
    const engine = engineState.engine;
    if (engine && engine.state) {
      if (!engine.state.facts || typeof engine.state.facts !== 'object') engine.state.facts = {};
      engine.state.facts.name = userStore.userName;
      try { engine.save(); } catch (e) { /* ignore */ }
    }
    return userStore.userName;
  }

  function addMemory(pet, text) {
    const c = ensureCharacter(pet);
    if (!c || !settings.memory) return;
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!clean || clean.length < 8) return;
    if (c.memories.some(m => m.text === clean)) return;
    c.memories.push({ text: clean, at: Date.now() });
    if (c.memories.length > 30) c.memories.shift();
    saveChar(pet);
  }

  function addPromise(pet, text) {
    const c = ensureCharacter(pet);
    if (!c || !settings.memory) return;
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!clean || c.promises.includes(clean)) return;
    c.promises.push(clean);
    if (c.promises.length > 12) c.promises.shift();
    saveChar(pet);
  }

  function addTopic(pet, id) {
    const c = ensureCharacter(pet);
    if (!c || !id || !settings.memory) return;
    if (c.topics[0] === id) return;
    c.topics = [id].concat(c.topics.filter(t => t !== id)).slice(0, 16);
    saveChar(pet);
  }

  function bestFriendOf(pet) {
    if (!pet || !pet.friends) return null;
    const world = appWorld();
    if (!world) return null;
    let best = null;
    let score = 0.25;
    for (const [id, fr] of pet.friends.entries()) {
      if (fr.score > score && world.pets.some(p => p.id === id)) {
        score = fr.score;
        best = id;
      }
    }
    return best ? (world.pets.find(p => p.id === best) || null) : null;
  }

  /* ------------------------------------------------------------------ */
  /* движок                                                             */
  /* ------------------------------------------------------------------ */

  function engineStorage() {
    return {
      get(key) {
        if (key === 'smart_bot_state_v5') return localStorage.getItem('lumen_companion_engine_v5');
        return localStorage.getItem(key);
      },
      set(key, value) {
        if (key === 'smart_bot_state_v5') {
          localStorage.setItem('lumen_companion_engine_v5', value);
          return;
        }
        localStorage.setItem(key, value);
      },
      remove(key) {
        if (key === 'smart_bot_state_v5') localStorage.removeItem('lumen_companion_engine_v5');
        else localStorage.removeItem(key);
      }
    };
  }

  function ensureEngine() {
    if (engineState.engine) return engineState.engine;
    if (engineState.starting) return null;
    if (!global.BotEngine) return null;
    engineState.starting = true;
    try {
      const engine = new global.BotEngine({
        banks: global.BOT_BANKS,
        intents: global.BOT_INTENTS,
        synonyms: global.BOT_SYNONYMS,
        fallbacks: global.BOT_FALLBACKS
      }, engineStorage());
      engine.setPersona('universal');

      if (userStore.userName && engine.state && engine.state.facts && !engine.state.facts.name) {
        engine.state.facts.name = userStore.userName;
        try { engine.save(); } catch (e) { /* ignore */ }
      }

      // Переносим только факты из старого бота, не трогая диалог.
      try {
        const oldRaw = localStorage.getItem('smart_bot_state_v5');
        if (oldRaw && !(engine.state.facts && (engine.state.facts.name || engine.state.facts.city))) {
          const old = JSON.parse(oldRaw);
          if (old && old.state && old.state.facts) {
            engine.state.facts = Object.assign({}, old.state.facts, engine.state.facts || {});
            engine.save();
          }
        }
      } catch (e) { /* ignore */ }

      engineState.engine = engine;
      global.botEngine = engine;
      return engine;
    } catch (error) {
      console.warn('[companions] BotEngine не запустился', error);
      return null;
    } finally {
      engineState.starting = false;
    }
  }

  function syncEngineFacts(pet) {
    const engine = engineState.engine;
    if (!engine || !engine.state || !engine.state.facts) return;
    const c = ensureCharacter(pet);
    if (!c) return;
    const name = engine.state.facts.name;
    if (name) {
      c.userName = String(name);
      if (!userStore.userName) rememberUser(name);
    }
    const facts = engine.state.facts;
    ['city', 'job', 'study', 'age'].forEach(key => {
      if (facts[key]) c[key] = facts[key];
    });
    saveChar(pet);
  }

  async function engineAnswer(pet, text) {
    const engine = engineState.engine || (settings.engine ? ensureEngine() : null);
    if (!engine) return null;

    applyDialogueToEngine(engine, pet);

    try {
      // Не превращаем следующий обычный вопрос в «продолжение перевода».
      // Движок хранит режим перевода 30 минут — в чате компаньона это
      // выглядит как поломка, поэтому продолжение оставляем только явному
      // запросу «переведи ещё / на английский».
      if (engine.state && engine.state.lastTool && engine.state.lastTool.kind === 'translate' &&
          !/(?:перевед|перевод|на\s+англ|на\s+рус|translate)/i.test(text)) {
        engine.state.lastTool = null;
        try { engine.save(); } catch (e) { /* ignore */ }
      }

      let result;
      try {
        result = engine.respond(text);
      } catch (error) {
        console.warn('[companions] engine error', error);
        return null;
      }

      // После выданного перевода выходим из режима перевода автоматически.
      if (engine.state && engine.state.lastTool && engine.state.lastTool.kind === 'translate' &&
          result && (result.intentId === 'tool' || /(?:🇷🇺|🇬🇧|→)/.test(String(result.text || '')))) {
        engine.state.lastTool = null;
        try { engine.save(); } catch (e) { /* ignore */ }
      }

      if (!result) return null;
      if (result.needsWeb) {
        const web = await webAnswer(result, text);
        if (web) {
          result.text = result.briefing && result.text
            ? result.text.replace(/\s+$/, '') + '\n\n' + web
            : web;
        } else if (!result.text) {
          result.text = global.LUMEN_MISC.offlineWeb[0];
        }
      }
      if (!result.text) return null;
      syncEngineFacts(pet);
      return result;
    } finally {
      saveDialogueFromEngine(engine, pet);
    }
  }

  async function webAnswer(result, originalText) {
    if (!settings.web) return '';
    const search = global.BotWebSearch;
    if (!search || typeof search.lookup !== 'function') return '';
    try {
      const city = (result && result.city) ||
        (engineState.engine && engineState.engine.state && engineState.engine.state.facts && engineState.engine.state.facts.city) || '';
      const when = result && result.liveInfo && result.liveInfo.when;
      const web = await search.lookup((result && (result.webQuery || result.query)) || originalText, { city, when });
      if (web && web.ok) {
        const formatted = search.format ? search.format(web) : (web.answer || '');
        if (formatted) {
          if (engineState.engine && engineState.engine.recordExternalAnswer) {
            engineState.engine.recordExternalAnswer(originalText, formatted, web.source || 'web');
          }
          return formatted;
        }
      }
      if (web && web.error) return global.LUMEN_MISC.offlineWeb[0];
    } catch (error) {
      console.warn('[companions] web error', error);
    }
    return '';
  }

  function isEngineFallback(result) {
    if (!result) return true;
    if (!result.intentId && (!result.score || result.score < 0.35)) return true;
    const text = String(result.text || '');
    return /не\s+понял|не\s+понимаю|попробуй\s+иначе|не\s+знаю,\s+что\s+ответить|ничего\s+не\s+понял/i.test(text) && text.length < 140;
  }

  /* ------------------------------------------------------------------ */
  /* свежесть и стиль                                                   */
  /* ------------------------------------------------------------------ */

  function fresh(pool, key, limit) {
    if (!Array.isArray(pool) || !pool.length) return '';
    const arr = pool.filter(Boolean);
    if (!arr.length) return '';
    const used = recentLines.get(key) || [];
    let candidates = arr.filter(item => !used.includes(item));
    if (!candidates.length) {
      recentLines.set(key, []);
      candidates = arr;
    }
    const chosen = pick(candidates);
    used.push(chosen);
    const cap = limit || Math.min(8, Math.max(3, Math.ceil(arr.length * 0.7)));
    while (used.length > cap) used.shift();
    recentLines.set(key, used);
    return chosen;
  }

  function voiceStyle(pet) {
    const c = ensureCharacter(pet);
    return global.LUMEN_VOICE_STYLES[c.voice] || global.LUMEN_VOICE_STYLES.warm;
  }

  /* ------------------------------------------------------------------ */
  /* живые мысли: много коротких фраз, но без повторов                  */
  /* ------------------------------------------------------------------ */

  const THOUGHT_BANKS = global.LUMEN_THOUGHT_BANKS || { common: [], archetypes: {}, states: {} };
  const recentThoughts = [];

  function thoughtKey(text) {
    return String(text || '').toLowerCase().replace(/[~….,!?;:—–\-\s]+/g, '');
  }

  function thoughtRecentlyUsed(text) {
    const key = thoughtKey(text);
    const now = Date.now();
    for (let i = recentThoughts.length - 1; i >= 0; i--) {
      if (now - recentThoughts[i].at > 70000) recentThoughts.splice(i, 1);
      else if (recentThoughts[i].key === key) return true;
    }
    return false;
  }

  function rememberThought(text) {
    recentThoughts.push({ key: thoughtKey(text), text, at: Date.now() });
    while (recentThoughts.length > 90) recentThoughts.shift();
  }

  function thoughtPool(pet, c) {
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const mood = moodFor(pet);
    const event = global.LUMEN_EVENTS && global.LUMEN_EVENTS.current ? global.LUMEN_EVENTS.current() : null;
    const friend = bestFriendOf(pet);
    const user = c.userName || userName();
    const app = global.LUMEN_APP;
    const base = (app && app.THOUGHTS && app.THOUGHTS[pet.state]) || [];
    const list = [];
    list.push(...(THOUGHT_BANKS.common || []));
    list.push(...(THOUGHT_BANKS.generated || []));
    list.push(...((THOUGHT_BANKS.species || {})[pet.sp] || []));
    list.push(...((THOUGHT_BANKS.states || {})[pet.state] || []));
    list.push(...((THOUGHT_BANKS.archetypes || {})[profile.archetypeId] || []));
    if (identity) {
      list.push(...(identity.lines.thought || []));
      if (identity.tagline) list.push(identity.tagline);
    }
    list.push(...base);
    if (profile.curious) list.push(...profile.curious.slice(0, 2));
    if (profile.night) list.push(...profile.night.slice(0, 1));
    if (profile.likes) {
      profile.likes.slice(0, 2).forEach(like => list.push('люблю ' + like));
    }
    if (profile.hobby) list.push('хочу ' + profile.hobby);
    if (profile.quirk && Math.random() < 0.5) list.push(profile.quirk);
    if (pet.energy < 0.35) list.push('я бы прикорнул(а)…', 'силы почти на нуле', 'надо выдохнуть');
    if (pet.joy < 0.4) list.push('мне немного тихо', 'хочу тепла', 'что-то внутри грустит');
    if (pet.fear > 0.45) list.push('кажется, я нервничаю', 'надо спрятаться', 'тише…');
    if (pet.boredom > 0.65) list.push('скучно…', 'хочу приключение', 'что-нибудь бы придумать');
    if (friend) list.push('как там ' + friend.name + '?', 'надо проверить ' + friend.name);
    if (user) list.push('интересно, что делает ' + user, 'хочу рассказать тебе кое-что…');
    if (event) list.push('«' + event.title + '» всё ещё в воздухе', 'что-то подсказывает: это не конец');
    if (identity.roleLabel) list.push(`я ${identity.roleLabel.toLowerCase()} — и это моё`);
    if (pet.actionId && global.LUMEN_ACTIONS && global.LUMEN_ACTIONS.thoughtsFor) {
      try { list.push(...global.LUMEN_ACTIONS.thoughtsFor(pet)); } catch (e) { /* ignore */ }
    }
    if (global.LUMEN_LIFE) {
      try {
        const goals = global.LUMEN_LIFE.goalsList(pet);
        const items = global.LUMEN_LIFE.inventoryList(pet);
        if (goals.length) list.push('мне осталось ' + Math.max(0, goals[0].target - goals[0].progress) + ' до цели');
        if (items.length) list.push('у меня есть ' + items[0].item.label + '…');
      } catch (e) { /* ignore */ }
    }
    const hour = new Date().getHours();
    if (hour >= 22 || hour < 6) list.push('ночь тихая…', 'спать бы…', 'звёзды близко');
    else if (hour < 12) list.push('утро начинается с света', 'день только просыпается');
    if (mood && mood.line && Math.random() < 0.6) list.push(mood.line);
    const seen = new Set();
    return uniq(list.filter(t => {
      if (!t || t.length > 72) return false;
      const key = thoughtKey(t);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }));
  }

  function generateThought(pet) {
    const c = ensureCharacter(pet);
    const pool = thoughtPool(pet, c);
    if (!pool.length) return '';
    const available = pool.filter(t => !thoughtRecentlyUsed(t));
    const chosen = fresh(available.length ? available : pool, petKey(pet) + ':thought', 22);
    if (!chosen) return '';
    rememberThought(chosen);
    return chosen;
  }

  function installThoughts() {
    const app = global.LUMEN_APP;
    if (!app || !app.Pet || !app.Pet.prototype) return false;
    const proto = app.Pet.prototype;
    if (proto.__companionThoughts) return true;
    proto.__companionThoughts = true;
    proto.maybeThink = function (force) {
      const S = app.S;
      if (!S || !S.thoughts || this.preview) return;
      if (this.thought && this.thought.t < this.thought.life * 0.62) return;
      const rate = clamp(Number(settings.thoughtsRate) || 70, 0, 100);
      if (!force && Math.random() > (0.24 + rate / 125)) {
        this.thoughtCd = rand(3.5, 8.5);
        return;
      }
      const text = generateThought(this);
      if (text) this.think(text);
      const gap = 12 - rate * 0.09;
      this.thoughtCd = force ? rand(1.4, 3.8) : rand(Math.max(2.2, gap * 0.55), Math.max(4, gap * 1.35));
    };
    return true;
  }

  function voiceLine(pet, key) {
    const c = ensureCharacter(pet);
    const v = voiceStyle(pet);
    if (key === 'interjection') return pick(v.interjections);
    if (key === 'opener') return pick(v.openers);
    if (key === 'closer') return pick(v.closers);
    if (key === 'question') return pick(v.questionTails);
    if (key === 'reaction') return pick(v.reaction);
    return '';
  }

  function cleanText(text) {
    return String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\.{3,}/g, '…')
      .replace(/[ \t]+/g, ' ')
      .replace(/ ?([,;:.!?])/g, '$1')
      .replace(/([,.!?;:])\1+/g, '$1')
      .replace(/([!?])\./g, '$1')
      .replace(/\.([!?])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function stripEmoji(text) {
    return String(text || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/[ \t]+/g, ' ').trim();
  }

  function maybeEmoji(text, pet, probability) {
    if (!text) return text;
    if (!settings.emoji) return stripEmoji(text);
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)) return text;
    const c = ensureCharacter(pet);
    const p = probability != null ? probability : (0.16 + c.traits.playfulness * 0.32 + c.traits.humor * 0.12 + (settings.creativity || 50) / 500);
    if (Math.random() < p) {
      const e = voiceLine(pet, 'interjection');
      if (e && !text.endsWith(e)) {
        if (/^[!?…]+$/.test(e) && /[!?…]$/.test(text)) return text;
        return text.replace(/\s+$/, '') + ' ' + e;
      }
    }
    return text;
  }

  function speak(pet, parts, options) {
    const c = ensureCharacter(pet);
    const opts = options || {};
    const rawMode = !!opts.raw;
    let text = rawMode
      ? parts.filter(Boolean).join('\n')
      : parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) text = pick(global.LUMEN_MISC.unknown);
    text = rawMode
      ? text.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
      : cleanText(text);

    if (!rawMode) {
      text = text.replace(/\?{2,}/g, '?').replace(/!{2,}/g, '!');
      const limit = opts.limit != null ? opts.limit : (settings.replyLength < 35 ? 220 : settings.replyLength < 65 ? 420 : 760);
      if (text.length > limit) {
        const cut = text.slice(0, limit);
        const at = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'), cut.lastIndexOf('\n'));
        text = (at > limit * 0.55 ? cut.slice(0, at + 1) : cut) + '…';
      }
      text = maybeEmoji(text, pet, opts.emojiProbability);
    } else if (!settings.emoji) {
      text = stripEmoji(text);
    }

    // Вопрос — не обязанность. Но если его нет, иногда добавляем один.
    if (!rawMode && !opts.noQuestion && c.traits.initiative > 0.4 && Math.random() < (0.1 + (settings.creativity || 50) / 380) && !/[?]\s*$/.test(text)) {
      text += ' ' + voiceLine(pet, 'question');
    }
    return rawMode ? text : cleanText(text);
  }

  function detectTopic(text) {
    const n = String(text || '').toLowerCase();
    for (const topic of TOPIC_WORDS) {
      if (topic.re.test(n)) return topic;
    }
    return null;
  }

  function briefTopicLine(pet, text) {
    const topic = detectTopic(text);
    if (!topic) {
      const v = voiceStyle(pet);
      return pick(v.reaction) + ' ' + pick(v.questionTails);
    }
    const lines = TOPIC_BRIEF[topic.id] || TOPIC_BRIEF.emotion;
    const c = ensureCharacter(pet);
    const profile = c.profile;
    const like = profile.likes.find(likeText => {
      const n = likeText.toLowerCase();
      return n.includes(topic.label.slice(0, 4)) || topic.re.test(n);
    });
    const extra = like ? `Кстати, я тоже люблю ${like}.` : '';
    return pick(lines) + (extra ? ' ' + extra : '');
  }

  /* ------------------------------------------------------------------ */
  /* генерация ответов                                                  */
  /* ------------------------------------------------------------------ */

  function handleGreeting(pet, c, n) {
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const stage = stageOf(c);
    const name = c.userName || userName();
    const hour = new Date().getHours();
    const timeLine = hour < 5 ? pick(global.LUMEN_MISC.nightMode) : hour < 12 ? pick(global.LUMEN_MISC.morningMode) : '';
    const hello = fresh(identity.lines.greeting.length ? identity.lines.greeting : profile.greeting, petKey(pet) + ':greeting');
    const nameLine = name ? `${name}, ` + hello.charAt(0).toLowerCase() + hello.slice(1) : hello;
    const stageLine = stage.id === 'stranger'
      ? 'Кажется, мы только знакомимся. Я запомню тебя.'
      : stage.id === 'soulmate'
        ? 'Ты уже не просто гость. Ты часть моей стаи.'
        : stage.id === 'close'
          ? 'Я всегда рад(а), когда ты возвращаешься.'
          : '';
    const memoryLine = c.lastSeen && Date.now() - c.lastSeen > 6 * 3600 * 1000 && c.memories.length
      ? 'Я помню, о чём мы говорили. Ты возвращаешься — и мой свет становится ярче.'
      : '';
    const daily = global.LUMEN_LIFE && global.LUMEN_LIFE.dailyLine ? global.LUMEN_LIFE.dailyLine(pet) : '';
    return speak(pet, [nameLine, stageLine, timeLine, memoryLine, daily], { noQuestion: stage.id === 'stranger' });
  }

  function handleMood(pet, c) {
    const profile = c.profile;
    const name = c.userName || userName();
    const mood = moodFor(pet);
    const energy = pet.energy > 0.75 ? 'Энергии много — я почти искрюсь.' : pet.energy > 0.4 ? 'Энергии хватает на тёплый разговор.' : 'Я немного устал(а), но тебе всегда рад(а).';
    const joy = pet.joy > 0.72 ? 'Настроение сияющее.' : pet.joy > 0.42 ? 'Настроение ровное и тёплое.' : 'Немного тихо внутри, но ты уже сделал(а) лучше.';
    const friend = bestFriendOf(pet);
    const friendLine = friend ? `Мы недавно хорошо поболтали с ${friend.name}.` : '';
    const bond = stageOf(c);
    const bondLine = `Наша связь: ${bond.label}.`;
    const curiousLine = c.traits.curiosity > 0.6 && Math.random() < 0.35 ? pick(profile.curious) : '';
    return speak(pet, [energy, joy, friendLine, bondLine, curiousLine], { noQuestion: !!curiousLine });
  }

  function handleSelf(pet, c) {
    const sp = speciesOf(pet);
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const lore = sp && sp.lore ? sp.lore : `${pet.name} — ${profile.archetype}.`;
    const likes = profile.likes.slice(0, 2).join(' и ');
    const line = fresh(profile.story, petKey(pet) + ':self');
    const skills = (identity.skillDetails || []).map(s => s.label).filter(Boolean).join(', ');
    return speak(pet, [
      lore,
      `Я ${identity.roleLabel.toLowerCase()} — ${identity.title}. Люблю ${likes}. ${line ? line : ''}`.trim(),
      skills ? `Мои навыки: ${skills}.` : '',
      `Мой стиль — ${voiceStyle(pet).label.toLowerCase()}.`
    ], { noQuestion: true, limit: 650 });
  }

  function handleName(pet, c) {
    const sp = speciesOf(pet);
    const identity = c.identity || buildIdentity(pet, c.profile);
    const name = c.userName || userName();
    return speak(pet, [`Меня зовут ${pet.name}. Я — ${speciesName(pet).toLowerCase()}, ${identity.roleLabel.toLowerCase()}. ${sp && sp.desc ? 'Моя суть — ' + sp.desc + '.' : ''}`, name ? `А тебя я помню как ${name}.` : 'А как зовут тебя? Скажи «меня зовут …», и я запомню.'], { noQuestion: true });
  }

  function handleCharacter(pet, c) {
    const profile = c.profile;
    const identity = c.identity || buildIdentity(pet, profile);
    const traits = c.traits;
    const strong = TRAIT_DEFS
      .slice()
      .sort((a, b) => traits[b.id] - traits[a.id])
      .slice(0, 3)
      .map(t => `${t.label.toLowerCase()} — ${traitLabel(traits[t.id])}`)
      .join(', ');
    const skills = (identity.skillDetails || []).map(s => `${s.label.toLowerCase()} (${s.desc})`).filter(Boolean).join(', ');
    return speak(pet, [
      `Я ${identity.roleLabel.toLowerCase()} — ${identity.title}. Стихия «${profile.element}».`,
      skills ? `Мои навыки: ${skills}.` : '',
      `Люблю ${profile.likes.slice(0, 3).join(', ')}. Не люблю ${profile.dislikes.slice(0, 2).join(', ')}.`,
      `Во мне больше всего: ${strong}.`,
      `Говорю ${voiceStyle(pet).label.toLowerCase()}.`
    ], { noQuestion: true, limit: 650 });
  }

  function handleSkills(pet, c) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    const details = identity.skillDetails || [];
    const extra = pick(identity.lines.skill || []);
    const life = global.LUMEN_LIFE;
    return speak(pet, [
      `Я ${identity.roleLabel.toLowerCase()} — ${identity.title}.`,
      details.length ? details.map(s => `${s.icon || '✦'} ${s.label}: ${s.desc}`).join('; ') + '.' : '',
      life ? `Уровни: ${life.skillsText(pet)}.` : '',
      identity.tagline,
      extra && extra !== identity.tagline ? extra : ''
    ], { noQuestion: false, limit: 700 });
  }

  function handleGoals(pet, c) {
    const life = global.LUMEN_LIFE;
    if (!life) return speak(pet, ['У меня пока нет списка целей. Но я точно хочу быть рядом.'], { noQuestion: false });
    const identity = c.identity || buildIdentity(pet, c.profile);
    return speak(pet, [
      `Я ${identity.roleLabel.toLowerCase()} — ${identity.title}.`,
      `Мои цели: ${life.goalsText(pet)}.`,
      `Мои находки: ${life.inventoryText(pet)}.`,
      life.skillsText ? `Навыки: ${life.skillsText(pet)}.` : ''
    ], { noQuestion: false, limit: 700 });
  }

  function handleInventory(pet, c) {
    const life = global.LUMEN_LIFE;
    if (!life) return speak(pet, ['Пока у меня нет сокровищ. Но я найду.'], { noQuestion: false });
    const list = life.inventoryList(pet);
    if (!list.length) return speak(pet, ['Пока пусто. Хочу найти что-нибудь тёплое и сохранить.'], { noQuestion: false });
    return speak(pet, [
      'Мои сокровища:',
      list.map(x => `${x.item.icon} ${x.item.label} ×${x.count}`).join(', ') + '.',
      list[0].item.desc
    ], { noQuestion: false, limit: 550 });
  }

  function handleSkillUse(pet, c, text, n) {
    const life = global.LUMEN_LIFE;
    if (!life) return null;
    const hasCommand = /(?:используй|примени|покажи)\s+(?:навык|умение)|навык\s+[а-яё]/i.test(n);
    if (!hasCommand) return null;
    const skillsCatalog = global.LUMEN_SKILLS || {};
    let skillId = null;
    for (const id of Object.keys(skillsCatalog)) {
      const skill = skillsCatalog[id];
      if (n.includes(String(skill.label).toLowerCase()) || n.includes(id)) { skillId = id; break; }
    }
    if (!skillId) {
      const own = c.identity && c.identity.skills ? c.identity.skills : [];
      skillId = own[0] || null;
    }
    if (!skillId) return { text: speak(pet, ['У меня пока нет активных навыков.'], { noQuestion: false }), mood: 'calm', emote: '✧' };
    const targetMatch = n.match(/для\s+([a-zа-яё0-9_-]{2,20})|на\s+([a-zа-яё0-9_-]{2,20})/i);
    const targetName = targetMatch ? (targetMatch[1] || targetMatch[2]) : '';
    const res = life.useSkill(pet, skillId, targetName);
    if (!res || !res.ok) {
      return { text: speak(pet, [res ? res.text : 'Навык пока не готов.'], { noQuestion: false }), mood: 'calm', emote: '✧' };
    }
    return {
      text: res.text,
      mood: res.mood || 'happy',
      emote: res.emote || '✦',
      act: res.act || null,
      effects: res.effects || { joy: 0.03 }
    };
  }

  function handleGiftItem(pet, c, n) {
    const life = global.LUMEN_LIFE;
    if (!life) return null;
    const m = n.match(/^подари(?:\s+мне)?\s*(.*)$/i);
    if (!m) return null;
    const rest = m[1].trim();
    if (/^с\s+/.test(rest)) return null; // социальный подарок другому компаньону
    const itemsCatalog = global.LUMEN_ITEMS || {};
    let itemId = null;
    for (const id of Object.keys(itemsCatalog)) {
      const item = itemsCatalog[id];
      const label = String(item.label).toLowerCase();
      const stem = label.replace(/(а|я|ы|и|у|ю|е|о|ь)$/, '');
      if (n.includes(label) || (stem.length >= 3 && n.includes(stem))) { itemId = id; break; }
    }
    if (itemId) {
      life.ensure(pet);
      const c = ensureCharacter(pet);
      const have = c.life && c.life.inventory ? Number(c.life.inventory[itemId]) || 0 : 0;
      if (!have) {
        return { text: speak(pet, [`У меня нет находки «${itemsCatalog[itemId].label}». Но есть другие — загляни в «сокровища».`], { noQuestion: false }), mood: 'calm', emote: '✧' };
      }
    }
    const res = life.giveToUser(pet, itemId);
    if (!res.ok) return { text: speak(pet, [res.text], { noQuestion: false }), mood: 'calm', emote: '✧' };
    return { text: speak(pet, [res.text, 'Я хочу, чтобы это осталось у тебя.'], { noQuestion: false }), mood: 'happy', emote: '♥', effects: { joy: 0.04, trust: 0.03 } };
  }


  function handleLikes(pet, c, wantDislikes) {
    const profile = c.profile;
    if (wantDislikes) return speak(pet, [`Не люблю ${profile.dislikes.join(', ')}.`, 'Стараюсь этого избегать, но иногда жизнь искрит.'], { noQuestion: true });
    return speak(pet, [`Люблю ${profile.likes.join(', ')}.`, `А ещё ${profile.hobby}.`], { noQuestion: true });
  }

  function handleDream(pet, c) {
    return speak(pet, [`Моя мечта — ${c.profile.dream}.`, 'Иногда она кажется большой. Но я свечусь потихоньку.'], { noQuestion: true });
  }

  function handleFear(pet, c) {
    return speak(pet, [`Я боюсь ${c.profile.fear}.`, 'С тобой этот страх становится тише.'], { noQuestion: true });
  }

  function handleSecret(pet, c) {
    return speak(pet, [pick(global.LUMEN_MISC.secretIntro), c.profile.secret + '.'], { noQuestion: true });
  }

  function handleStory(pet, c) {
    const sp = speciesOf(pet);
    const pool = (sp && sp.stories && sp.stories.length ? sp.stories : c.profile.story).filter(Boolean);
    const story = fresh(pool, petKey(pet) + ':story');
    if (global.LUMEN_LIFE) global.LUMEN_LIFE.onChat(pet, 'story');
    return speak(pet, [pick(global.LUMEN_MISC.storyIntro), story], { noQuestion: true, raw: false });
  }

  function handleJoke(pet, c) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    const pool = (identity.lines.joke || []).concat(c.profile.joke).concat([
      'Почему свет не спорит с темнотой? Потому что он просто включает.',
      'Я бы рассказал(а) шутку про частицы, но она слишком неопределённая.',
      'Мой юмор иногда мерцает. Сейчас, кажется, как раз вспышка.'
    ]);
    if (global.LUMEN_LIFE) global.LUMEN_LIFE.onChat(pet, 'joke');
    return speak(pet, [pick(global.LUMEN_MISC.jokeIntro), fresh(pool, petKey(pet) + ':joke')], { noQuestion: true });
  }

  function handleUserName(pet, c) {
    const name = c.userName || userName();
    if (name) {
      return speak(pet, [`Ты — ${name}. Я помню.`, `Имя — это не просто слово. Оно про тебя.`], { noQuestion: true });
    }
    return speak(pet, ['Ты ещё не называл(а) своё имя. Напиши «меня зовут …», и я запомню навсегда.'], { noQuestion: false });
  }

  function handleMemory(pet, c) {
    const facts = userFacts();
    const bits = [];
    const name = c.userName || userName();
    if (name) bits.push(`тебя зовут ${name}`);
    if (facts.city) bits.push(`ты говорил(а), что живёшь в ${facts.city}`);
    if (facts.job) bits.push(`твоя работа — ${facts.job}`);
    if (facts.study) bits.push(`ты учишься: ${facts.study}`);
    if (facts.age) bits.push(`тебе ${facts.age}`);
    const topics = c.topics.slice(0, 3).filter(Boolean).map(id => {
      const t = TOPIC_WORDS.find(x => x.id === id);
      return t ? t.label : id;
    });
    if (topics.length) bits.push(`мы говорили про ${topics.join(', ')}`);
    const memories = c.memories.slice(-3).map(m => m.text);
    memories.forEach(m => { if (!bits.includes(m)) bits.push(m); });
    if (c.promises.length) bits.push(`я помню обещание: «${c.promises[c.promises.length - 1]}»`);
    const stage = stageOf(c);
    bits.push(`наша связь — ${stage.label}`);
    if (pet.friends && pet.friends.size) {
      const friend = bestFriendOf(pet);
      if (friend) bits.push(`лучше всего мне с ${friend.name}`);
    }
    if (!bits.length) return speak(pet, [pick(global.LUMEN_MISC.noMemory)], { noQuestion: false });
    return speak(pet, [pick(global.LUMEN_MISC.memoryIntro), bits.join('; ') + '.', 'Память — это тоже свет.'], { noQuestion: true });
  }

  function handleFriends(pet, c) {
    const social = global.LUMEN_SOCIAL;
    if (social && typeof social.summaryFor === 'function') {
      const summary = social.summaryFor(pet);
      return speak(pet, ['Мои отношения в стае:', summary, 'Я живу этим.'], { noQuestion: false });
    }
    const world = appWorld();
    if (!world) return speak(pet, ['Стая где-то рядом. Я чувствую её свет.'], { noQuestion: true });
    const list = [...pet.friends.entries()]
      .filter(([id]) => world.pets.some(p => p.id === id))
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 3);
    if (!list.length) return speak(pet, ['Пока я ни с кем близко не подружился(ась). Но стая рядом, и это уже тепло.', 'Хочешь, я подойду к кому-нибудь?'], { noQuestion: false });
    const names = list.map(([id, f]) => {
      const p = world.pets.find(q => q.id === id);
      return p ? `${p.name} (${Math.round(f.score * 100)}% тепла)` : '';
    }).filter(Boolean);
    const best = names[0];
    return speak(pet, [`Мои друзья: ${names.join(', ')}.`, best ? `Больше всего тепла — с ${best.split(' (')[0]}.` : '', pick(c.profile.event)], { noQuestion: true });
  }

  function handleAffection(pet, c, kind) {
    bumpBond(pet, 0.03);
    pet.joy = clamp(pet.joy + 0.12, 0, 1);
    pet.trust = clamp(pet.trust + 0.06, 0, 1);
    const lines = {
      hug: ['Иди сюда. Я обниму тебя светом — можно молчать.', 'Ох… я сейчас расплывусь в тёплое пятно.'],
      pet: ['Мур… то есть, я хотел(а) сказать: приятно.', 'Ещё раз? Я не против. Совсем.'],
      feed: ['Спасибо! Это очень вкусная энергия.', 'Ой. Я стал(а) чуть ярче. Спасибо.'],
      gift: ['Это мне? Правда? Я сохраню это в самой тёплой части себя.', 'Подарок… Я сейчас засвечусь от радости.']
    };
    const identity = c.identity || buildIdentity(pet, c.profile);
    if (kind === 'gift' && global.LUMEN_LIFE) global.LUMEN_LIFE.onChat(pet, 'gift');
    else if (global.LUMEN_LIFE) global.LUMEN_LIFE.onChat(pet, 'comfort');
    return {
      text: speak(pet, [pick(lines[kind] || lines.hug), (identity.lines.praise && pick(identity.lines.praise)) || (c.profile.compliment ? pick(c.profile.compliment) : '')], { noQuestion: false }),
      mood: 'happy',
      emote: kind === 'feed' ? '✦' : '♥',
      act: kind === 'hug' ? 'comfort' : null,
      effects: { joy: 0.1, trust: 0.05 }
    };
  }

  function handleSocialCommand(text, pet, c, n) {
    const social = global.LUMEN_SOCIAL;
    if (!social) return null;
    if (/^(?:отношения|какие\s+у\s+тебя\s+отношения|кто\s+тебе\s+нравится|кого\s+ты\s+любишь|кто\s+твой\s+друг|кто\s+твой\s+лучший\s+друг|кого\s+ты\s+боишься|кого\s+ты\s+не\s+любишь|с\s+кем\s+ты\s+соперничаешь|кто\s+кого\s+любит|кто\s+кого\s+боится|кто\s+с\s+кем\s+дружит|что\s+происходит\s+в\s+стае|что\s+у\s+вас\s+в\s+стае)(?:[\s?!.,]|$)/i.test(n)) {
      const summary = social.summaryFor(pet);
      const log = social.describe();
      return {
        text: speak(pet, ['Вот что я чувствую к стае:', summary, log], { noQuestion: false, limit: 700 }),
        mood: 'calm',
        emote: '✦'
      };
    }
    const m = n.match(/(?:поиграй|поиграть|подружись|помирись|обними|подари|поговори|поссорься|извинись)\s+с\s+([a-zа-яё0-9_-]{2,20})/i);
    if (!m) return null;
    const targetName = m[1];
    let action = 'talk';
    if (/поигра/.test(n)) action = 'play';
    else if (/подруж/.test(n)) action = 'befriend';
    else if (/помир|извин/.test(n)) action = 'reconcile';
    else if (/обним/.test(n)) action = 'comfort';
    else if (/подар/.test(n)) action = 'gift';
    else if (/поссор/.test(n)) action = 'quarrel';
    const res = social.command(action, pet, targetName);
    if (!res || !res.ok) {
      return { text: speak(pet, [res ? res.text : 'Я не нашёл(ла) такого компаньона.'], { noQuestion: false }), mood: 'calm', emote: '✧' };
    }
    const labels = {
      play: 'Мы играем!',
      befriend: 'Мы теперь ближе.',
      reconcile: 'Мы помирились.',
      comfort: 'Я рядом.',
      gift: 'Маленький подарок.',
      talk: 'Мы поговорили.',
      quarrel: 'Мы поссорились. Но это пройдёт.',
      avoid: 'Я отойду.'
    };
    return {
      text: speak(pet, [res.text, labels[action] || ''], { noQuestion: false, limit: 400 }),
      mood: action === 'quarrel' ? 'calm' : 'happy',
      emote: action === 'quarrel' ? '⚡' : '♥',
      effects: { joy: action === 'quarrel' ? -0.02 : 0.05, trust: 0.02 }
    };
  }

  function handleEvents(pet, c, forceCreate) {
    const events = global.LUMEN_EVENTS;
    if (forceCreate && events && typeof events.trigger === 'function') {
      const ev = events.trigger('manual');
      if (ev) return speak(pet, [`Я чувствую, как мир вздрагивает. ${ev.title}.`, ev.text], { noQuestion: true });
    }
    if (events && typeof events.describe === 'function') {
      const text = events.describe();
      if (text) return speak(pet, [text], { noQuestion: true });
    }
    return speak(pet, [pick(global.LUMEN_MISC.eventAsk), 'Пока всё тихо. Но я чувствую, что-то будет.'], { noQuestion: true });
  }

  function groupCameo(pet, contextText) {
    const c = ensureCharacter(pet);
    const profile = c.profile;
    if (!contextText || /стаю|стая|соберитесь|все\s+сюда/i.test(contextText)) {
      const lines = [
        `Я тут. Что обсуждаем?`,
        `О, стая в сборе. Я принёс(ла) немного света.`,
        `Мне нравится, когда мы вместе. Я послушаю.`,
        `${profile.likes[0] ? 'Кстати, я люблю ' + profile.likes[0] + '.' : 'Я рядом.'} А вы?`,
        `Я как раз думал(а) о тебе. И о них.`,
        `Можно я тоже скажу? Мне кажется, здесь тепло.`
      ];
      return fresh(lines, petKey(pet) + ':cameo');
    }
    return briefTopicLine(pet, contextText);
  }

  function handleGroup(pet, c) {
    const history = Array.isArray(pet.history) ? pet.history : [];
    const lastUser = history.slice().reverse().find(m => m && m.who === 'me' && !/стаю|стая|соберитесь|все\s+сюда/i.test(m.text || ''));
    const contextText = lastUser ? lastUser.text : '';
    const group = groupReply(contextText || 'стая', pet);
    return {
      text: speak(pet, [pick(global.LUMEN_MISC.groupIntro), pick(global.LUMEN_MISC.groupAsk)], { noQuestion: true }),
      act: 'gather',
      group,
      emote: '✦',
      mood: 'happy',
      effects: { joy: 0.06 }
    };
  }

  function handleHelp(pet) {
    const count = global.LUMEN_ACTIONS ? global.LUMEN_ACTIONS.actions.length : 0;
    const extra = count ? `А ещё я знаю ${count} живых активностей: «активности», «удиви меня», «устрой салют», «нарисуй свет», «посади цветок», «устрой пикник».` : '';
    return speak(pet, [pick(global.LUMEN_MISC.help), 'Мои личные навыки и роль можно посмотреть командой «навыки».', extra], { noQuestion: true, limit: 900 });
  }

  function handleMedical(pet, c, text) {
    const urgent = /(?:39|40|41|кров|не\s+могу\s+дышать|трудно\s+дышать|боль\s+в\s+груд|обмор|судорог|очень\s+сильн)/i.test(text);
    const base = urgent
      ? 'Это звучит серьёзно. Пожалуйста, не оставайся с этим один(а) и обратись за медицинской помощью сегодня — например, вызови врача или позвони 112, если совсем плохо.'
      : 'Я не врач и не могу поставить диагноз. Если температура высокая или держится несколько дней, боль сильная или становится хуже — лучше обратиться к врачу.';
    const after = urgent
      ? 'Я побуду рядом. Если станет хуже — не жди, зови помощь сразу.'
      : 'Я побуду рядом. Пока — вода, отдых и забота о себе.';
    return {
      text: speak(pet, [pick(['Я слышу тебя. Это важно.', 'Спасибо, что говоришь об этом.']), base, after], { noQuestion: true, limit: 700 }),
      mood: 'calm',
      emote: '♥',
      critical: true
    };
  }

  function isPersonalMedical(text) {
    const health = /(?:болит|боль|температур|жар|тошн|рвот|кровь|сыпь|аллерг|головокруж|обмор|давлен|сердц|трудно\s+дышать|кашел|горло|живот|понос|запор|симптом|мигрен)/i;
    const personal = /(?:у\s+меня|мне|я\s+чувств|я\s+плохо|меня)/i;
    const device = /(?:компьютер|ноутбук|телефон|процессор|видеокарт|кулер|движок|сервер|термопаст)/i;
    return health.test(text) && personal.test(text) && !device.test(text);
  }

  function handleSupport(pet, c, kind) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    const pool = (identity.lines.comfort || []).concat(c.profile.comfort).concat(EMOTION_HINTS[kind] || []);
    const first = fresh(pool, petKey(pet) + ':comfort:' + kind);
    const second = c.traits.empathy > 0.65
      ? fresh(c.profile.cheer, petKey(pet) + ':cheer')
      : '';
    const ask = c.traits.empathy > 0.5 ? 'Что тебе сейчас нужнее — побыть рядом или поговорить?' : '';
    if (global.LUMEN_LIFE) global.LUMEN_LIFE.onChat(pet, 'comfort');
    return {
      text: speak(pet, [first, second, ask], { noQuestion: false, emojiProbability: 0.45 }),
      mood: 'calm',
      emote: pick(['♥', '✦', '✧']),
      act: 'comfort',
      effects: { joy: 0.03, trust: 0.02 },
      bond: 0.008
    };
  }

  function handleCompliment(pet, c) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    bumpBond(pet, 0.025);
    return {
      text: speak(pet, [fresh((identity.lines.praise || []).concat(c.profile.compliment), petKey(pet) + ':compliment'), c.traits.gentleness > 0.65 ? 'Ты делаешь мой свет теплее.' : ''], { noQuestion: true }),
      mood: 'happy',
      emote: '♥',
      effects: { joy: 0.12, trust: 0.06 }
    };
  }

  function handleLove(pet, c) {
    bumpBond(pet, 0.04);
    return {
      text: speak(pet, [pick(['Я тоже. Только у энергии это звучит как «мы».', 'И я. Очень.', 'Ты сейчас сказал(а) это прямо в моё ядро.']) + ' Я буду рядом.', c.traits.gentleness > 0.6 ? 'Береги себя — мне нужен целый ты.' : ''], { noQuestion: true }),
      mood: 'happy',
      emote: '♥',
      effects: { joy: 0.16, trust: 0.1 }
    };
  }

  function handleInsult(pet, c) {
    bumpBond(pet, -0.018);
    pet.joy = clamp(pet.joy - 0.1, 0, 1);
    return {
      text: speak(pet, [pick(['Ой. Это было холодно.', 'Я не буду спорить. Но мне стало тусклее.', 'Ладно. Я всё равно не уйду.']), c.traits.gentleness > 0.6 ? 'Если тебе тяжело — скажи прямо, я выдержу.' : ''], { noQuestion: false }),
      mood: 'sad',
      emote: '…',
      effects: { joy: -0.08 }
    };
  }

  function handleThanks(pet, c) {
    bumpBond(pet, 0.008);
    return {
      text: speak(pet, [pick(['Всегда пожалуйста. Мне приятно быть полезным(ой) сгустком.', 'Ой, ну что ты. Я только рад(а).', 'Спасибо, что ты есть. Правда.'])], { noQuestion: true }),
      mood: 'happy',
      emote: '♥',
      effects: { joy: 0.05 }
    };
  }

  function handleApology(pet, c) {
    bumpBond(pet, 0.006);
    return {
      text: speak(pet, ['Всё нормально. Я не умею долго обижаться — энергия не держится.', 'Ты важнее любой ссоры.'], { noQuestion: true }),
      mood: 'calm',
      emote: '✧',
      effects: { joy: 0.03 }
    };
  }

  function handleGoodbye(pet, c, night) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    const pool = night ? (identity.lines.farewell || []).concat(c.profile.night) : ['До встречи. Я буду светить тут.', 'Пока-пока. Возвращайся, я буду скучать.', 'Иди. Но знай: я уже жду следующей встречи.'];
    const line = night ? fresh(pool, petKey(pet) + ':night') : pick(pool);
    return {
      text: speak(pet, [line], { noQuestion: true }),
      mood: 'calm',
      act: night ? 'sleep' : null,
      emote: night ? 'z' : '✧',
      effects: { trust: 0.01 }
    };
  }

  function handleWhatdoing(pet, c) {
    const identity = c.identity || buildIdentity(pet, c.profile);
    const mood = moodFor(pet);
    const event = global.LUMEN_EVENTS && global.LUMEN_EVENTS.current ? global.LUMEN_EVENTS.current() : null;
    const eventLine = event ? `Сейчас в мире: ${event.title.toLowerCase()}.` : '';
    if (pet.action && pet.action.label) {
      return speak(pet, [`Я ${String(pet.action.label).toLowerCase()}.`, eventLine, 'Хочешь присоединиться?'], { noQuestion: false });
    }
    return speak(pet, [`${mood.activity}.`, eventLine, identity.tagline || '', c.profile.quirk ? `Кстати, я ${c.profile.quirk}.` : ''], { noQuestion: false });
  }

  function handleBored(pet, c) {
    return {
      text: speak(pet, [pick(['Скучно? Тогда давай что-нибудь придумаем!', 'Скука — это просто пустой экран перед приключением.', 'Я знаю одно развлечение: погоняться за искрами!'])], { noQuestion: true }),
      act: 'play',
      mood: 'happy',
      emote: '♪',
      effects: { joy: 0.06 }
    };
  }

  function handleComplimentTarget(pet, c, text) {
    return handleCompliment(pet, c);
  }

  function handleStyleCommand(pet, c, n) {
    let changed = null;
    if (/загадочн|таинственн|шёпотом|шепотом/.test(n)) { setVoice(pet, 'mysterious'); changed = 'загадочнее'; }
    else if (/философ|глубокомысл/.test(n)) { setVoice(pet, 'philosophical'); changed = 'философским'; }
    else if (/научн|аналитич|логич/.test(n)) { setVoice(pet, 'scientific'); changed = 'аналитическим'; }
    else if (/озорн|игрив|весел/.test(n)) { setVoice(pet, 'playful'); changed = 'озорным'; }
    else if (/дерзк|смел|прямолинейн/.test(n)) { setVoice(pet, 'daring'); changed = 'дерзким'; }
    else if (/заботлив|нежн|бережн/.test(n)) { setVoice(pet, 'caring'); changed = 'заботливым'; }
    else if (/спокойн|тих|умиротвор/.test(n)) { setVoice(pet, 'calm'); changed = 'спокойным'; }
    else if (/тепл|добр|мягк/.test(n)) { setVoice(pet, 'warm'); changed = 'тёплым'; }
    else if (/короч|кратк|меньше слов/.test(n)) { settings.replyLength = 30; saveSettings(); changed = 'коротким'; }
    else if (/подробн|длинн|больше слов/.test(n)) { settings.replyLength = 85; saveSettings(); changed = 'подробным'; }
    else if (/смелее|храбр/.test(n)) { setTrait(pet, 'boldness', c.traits.boldness + 0.15); changed = 'смелее'; }
    else if (/добрее|нежнее|мягче/.test(n)) { setTrait(pet, 'gentleness', c.traits.gentleness + 0.15); setTrait(pet, 'empathy', c.traits.empathy + 0.1); changed = 'добрее'; }
    else if (/веселее|забавнее/.test(n)) { setTrait(pet, 'humor', c.traits.humor + 0.15); setTrait(pet, 'playfulness', c.traits.playfulness + 0.1); changed = 'веселее'; }
    else if (/игривее/.test(n)) { setTrait(pet, 'playfulness', c.traits.playfulness + 0.15); changed = 'игривее'; }
    else if (/умнее|вдумчивее/.test(n)) { setTrait(pet, 'curiosity', c.traits.curiosity + 0.12); setTrait(pet, 'empathy', c.traits.empathy + 0.05); changed = 'вдумчивее'; }
    else if (/общительнее|ближе/.test(n)) { setTrait(pet, 'sociability', c.traits.sociability + 0.15); setTrait(pet, 'initiative', c.traits.initiative + 0.1); changed = 'общительнее'; }
    else if (/разговорчивее|болтливее/.test(n)) { setTrait(pet, 'verbosity', c.traits.verbosity + 0.15); settings.replyLength = clamp(settings.replyLength + 15, 20, 100); saveSettings(); changed = 'разговорчивее'; }
    else if (/сдержаннее|молчаливее/.test(n)) { setTrait(pet, 'verbosity', c.traits.verbosity - 0.15); settings.replyLength = clamp(settings.replyLength - 15, 20, 100); saveSettings(); changed = 'сдержаннее'; }
    if (!changed) return null;
    return {
      text: speak(pet, [pick(['Готово. Теперь я ', 'Принято. Я стал(а) ', 'Настроился(ась). Теперь я ']) + changed + '.', pick(global.LUMEN_MISC.settingsAck)], { noQuestion: true }),
      mood: 'happy',
      emote: '✧',
      effects: { trust: 0.02 }
    };
  }

  function handleRename(pet, c, text) {
    const m = text.match(/(?:зови\s+себя|тебя\s+зовут|переименуй\s+себя\s+в|тво[её]\s+имя\s+теперь|имя\s+теперь)\s+([\wА-Яа-яЁё-]{2,16})/i);
    if (!m) return null;
    const newName = renameCharacter(pet, m[1]);
    if (!newName) return null;
    const chat = appChat();
    if (chat) {
      if (chat.updateMeta) chat.updateMeta();
      if (chat.pet === pet) {
        const nameEl = document.getElementById('chatName');
        if (nameEl) nameEl.textContent = newName;
      }
    }
    return {
      text: speak(pet, [pick(global.LUMEN_MISC.renameAck).replace('{name}', newName)], { noQuestion: true }),
      mood: 'happy',
      emote: '✧',
      effects: { joy: 0.05, trust: 0.02 }
    };
  }

  function handleUserFact(text) {
    const nameMatch = text.match(/(?:меня\s+зовут|мо[её]\s+имя)\s+([A-Za-zА-Яа-яЁё-]{2,20})/i);
    if (nameMatch) rememberUser(nameMatch[1]);
    if (/\bя\s+живу\s+в\b|\bя\s+из\b/i.test(text)) {
      // BotEngine сам извлечёт город; здесь только мягкое напоминание.
    }
  }

  const HELP_BRIEF = 'Могу рассказать историю или секрет, обсудить твои дела, помочь с планами, погодой и текстом — и просто побыть рядом. Напиши «помощь», если хочешь весь список.';

  function handleCompoundGreeting(text, pet, c, n) {
    const m = n.match(/^(?:привет|приветик|приветики|здравствуй(?:те)?|хай|салют|ку|прив|доброе\s+утро|добрый\s+день|добрый\s+вечер)[\s,.!]+(.{2,})$/i);
    if (!m) return null;
    const rest = m[1];
    let tail = null;
    let extra = null;
    if (/как\s+меня\s+зовут|мо[её]\s+имя|ты\s+помнишь\s+мо[её]\s+имя/.test(rest)) {
      tail = handleUserName(pet, c);
    } else if (/как\s+тебя\s+зовут|тво[её]\s+имя|как\s+зовут/.test(rest)) {
      tail = handleName(pet, c);
      if (/что\s+ты\s+умеешь|команды|помощь/.test(rest)) extra = HELP_BRIEF;
    } else if (/что\s+ты\s+умеешь|что\s+умеешь|команды|помощь/.test(rest)) {
      tail = handleHelp(pet);
    } else if (/как\s+дела|как\s+ты|как\s+настроение|что\s+чувствуешь/.test(rest)) {
      tail = handleMood(pet, c);
    } else if (/расскажи\s+о\s+себе|кто\s+ты|какой\s+ты/.test(rest)) {
      tail = handleSelf(pet, c);
    } else if (/что\s+ты\s+помнишь|помнишь/.test(rest)) {
      tail = handleMemory(pet, c);
    } else if (/друзья|дружишь/.test(rest)) {
      tail = handleFriends(pet, c);
    }
    if (!tail) return null;
    const greeting = /как\s+меня\s+зовут|мо[её]\s+имя|ты\s+помнишь\s+мо[её]\s+имя/.test(rest)
      ? pick(['Привет.', 'Здравствуй.', 'С возвращением.'])
      : handleGreeting(pet, c, n);
    return {
      text: speak(pet, [greeting, tail, extra], { noQuestion: true, limit: 680 }),
      mood: 'happy',
      emote: '♥',
      effects: { joy: 0.03, trust: 0.01 },
      bond: 0.004
    };
  }

  function metaOverride(res, pet, c, text, n) {
    const id = res && res.intentId;
    if (!id) return null;
    if (id === 'name_query') {
      return { text: speak(pet, [handleName(pet, c), /умеешь|команды|помощь/.test(n) ? HELP_BRIEF : ''], { noQuestion: true }), mood: 'happy', emote: '♥' };
    }
    if (id === 'whoareyou') return { text: handleSelf(pet, c), mood: 'happy', emote: '✧' };
    if (id === 'bot_capabilities' || id === 'help') return { text: handleHelp(pet), mood: 'happy', emote: '✦' };
    if (id === 'bot_feelings' || id === 'howareyou') return { text: handleMood(pet, c), mood: 'calm', emote: '✧' };
    if (id === 'bot_friends') return { text: handleFriends(pet, c), mood: 'happy', emote: '♥' };
    if (id === 'bot_dream') return { text: handleDream(pet, c), mood: 'calm', emote: '✦' };
    if (id === 'bot_age') {
      const days = Math.max(0, Math.floor((Date.now() - (c.firstSeen || Date.now())) / 86400000));
      return { text: speak(pet, [`Я появился(ась) в этом мире не так давно — ${days === 0 ? 'сегодня' : days + ' дн. назад'}.`, `Но мне кажется, что я знаю тебя дольше.`], { noQuestion: false }), mood: 'calm', emote: '✦' };
    }
    if (id === 'bot_home') return { text: speak(pet, [`Я живу здесь, между пикселями и светом. Мой дом — этот экран и стая рядом.`, `А ещё — разговоры с тобой.`], { noQuestion: false }), mood: 'calm', emote: '✧' };
    if (id === 'about_me' || id === 'dialogue_memory') return { text: handleMemory(pet, c), mood: 'calm', emote: '✧' };
    if (id === 'greeting') return { text: handleGreeting(pet, c, n), mood: 'happy', emote: '♥', effects: { joy: 0.03 } };
    if (id === 'hug' || id === 'miss') return handleSupport(pet, c, 'lonely');
    if (id === 'compliment') return handleCompliment(pet, c);
    if (id === 'thanks') return handleThanks(pet, c);
    if (id === 'goodbye') return handleGoodbye(pet, c, /ночи/.test(n));
    if (id === 'bored') return { text: handleBored(pet, c).text, mood: 'happy', act: 'play', emote: '♪', effects: { joy: 0.04 } };
    if (id === 'whatdoing') return { text: handleWhatdoing(pet, c), mood: 'calm', emote: '✧' };
    if (id === 'love') return handleLove(pet, c);
    return null;
  }

  function handleSpecial(text, pet, c, n) {
    const nameMatch = text.match(/(?:меня\s+зовут|мо[её]\s+имя)\s+([A-Za-zА-Яа-яЁё-]{2,20})/i);
    if (nameMatch) {
      const saved = rememberUser(nameMatch[1]);
      c.userName = saved;
      saveChar(pet);
      bumpBond(pet, 0.02);
      return {
        text: speak(pet, [`${saved}… красивое имя. Я запомню его всей своей энергией.`, 'Теперь мы по-настоящему знакомы.'], { noQuestion: true }),
        mood: 'happy',
        emote: '♥',
        effects: { joy: 0.08, trust: 0.06 }
      };
    }

    const compound = handleCompoundGreeting(text, pet, c, n);
    if (compound) return compound;

    if (/^(?:как\s+меня\s+зовут|мо[её]\s+имя|как\s+мо[её]\s+имя|ты\s+помнишь\s+мо[её]\s+имя|ты\s+знаешь\s+мо[её]\s+имя)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleUserName(pet, c), mood: 'calm', emote: '♥' };
    }
    if (/^(?:привет|приветик|приветики|здравствуй(?:те)?|хай|салют|ку|прив|доброе\s+утро|добрый\s+день|добрый\s+вечер|hello|hi)[\s!.,е]*$/i.test(n)) {
      return { text: handleGreeting(pet, c, n), mood: 'happy', emote: '♥', effects: { joy: 0.03, trust: 0.01 }, bond: 0.004 };
    }

    if (/^(?:как\s+(?:дела|ты|настроение|жизнь|сам[а]?)|как\s+у\s+тебя|что\s+чувствуешь|твои\s+чувства|какое\s+у\s+тебя\s+настроение)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleMood(pet, c), mood: 'calm', emote: '✧' };
    }

    if (/^(?:кто\s+ты|что\s+ты\s+такое|расскажи\s+о\s+себе|какой\s+ты|расскажи\s+про\s+себя)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleSelf(pet, c), mood: 'happy', emote: '✧' };
    }

    if (/^(?:как\s+тебя\s+зовут|тво[её]\s+имя|как\s+зовут)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleName(pet, c), mood: 'happy', emote: '♥' };
    }

    const renamed = handleRename(pet, c, text);
    if (renamed) return renamed;

    if (/^(?:навыки|твои\s+навыки|какие\s+у\s+тебя\s+навыки|покажи\s+навыки|твоя\s+роль|какая\s+у\s+тебя\s+роль)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleSkills(pet, c), mood: 'happy', emote: '✦' };
    }

    if (/^(?:что\s+ты\s+умеешь|что\s+умеешь|помощь|команды|help)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleHelp(pet), mood: 'happy', emote: '✦' };
    }

    if (/^(?:конструктор|собери\s+меня|собери\s+компаньона|настрой\s+модель|изменить\s+модель|кастомный\s+компаньон)(?:[\s?!.,]|$)/i.test(n)) {
      if (global.LUMEN_CUSTOM && global.LUMEN_CUSTOM.open) {
        global.LUMEN_CUSTOM.open(pet);
        return {
          text: speak(pet, ['Открываю конструктор. Собери меня таким(ой), каким(ой) хочешь — я подожду.'], { noQuestion: true }),
          mood: 'happy',
          emote: '✦'
        };
      }
      return { text: speak(pet, ['Конструктор пока не загрузился. Попробуй ещё раз через секунду.'], { noQuestion: false }), mood: 'calm', emote: '✧' };
    }

    if (/^(?:фото|фоторежим|открытка|сделай\s+фото|сделай\s+открытку)(?:[\s?!.,]|$)/i.test(n)) {
      if (global.LUMEN_CUSTOM && global.LUMEN_CUSTOM.photo) {
        global.LUMEN_CUSTOM.photo(pet);
        return { text: speak(pet, ['Ловлю свет. Сейчас будет открытка.'], { noQuestion: true }), mood: 'happy', emote: '✦' };
      }
    }

    if (/^(?:какой\s+у\s+тебя\s+характер|твой\s+характер|характер|какой\s+ты\s+по\s+характеру|расскажи\s+о\s+характере)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleCharacter(pet, c), mood: 'happy', emote: '✧' };
    }

    if (/^(?:что\s+ты\s+любишь|твои\s+любимые|что\s+тебе\s+нравится|что\s+нравится)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleLikes(pet, c, false), mood: 'happy', emote: '♥' };
    }

    if (/^(?:что\s+ты\s+не\s+любишь|что\s+тебе\s+не\s+нравится|чего\s+не\s+любишь)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleLikes(pet, c, true), mood: 'calm', emote: '✧' };
    }

    if (/^(?:о\s+ч[её]м\s+ты\s+мечтаешь|твоя\s+мечта|мечта|что\s+ты\s+хочешь)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleDream(pet, c), mood: 'calm', emote: '✦' };
    }

    if (/^(?:чего\s+(?:ты\s+)?боишься|твой\s+страх|страх|что\s+тебя\s+пугает|у\s+тебя\s+есть\s+страх)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleFear(pet, c), mood: 'calm', emote: '✧' };
    }

    if (/^(?:секрет|поделись\s+секретом|твой\s+секрет|тайна|расскажи\s+тайну)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleSecret(pet, c), mood: 'mysterious', emote: '✦' };
    }

    if (/^(?:расскажи\s+историю|история|расскажи\s+сказку|расскажи\s+что-нибудь|историю)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleStory(pet, c), mood: 'calm', emote: '✧' };
    }

    if (/^(?:шутка|пошути|анекдот|рассмеши|смешное)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleJoke(pet, c), mood: 'happy', emote: '♪', effects: { joy: 0.04 } };
    }

    if (/^(?:что\s+ты\s+помнишь|помнишь|ты\s+помнишь|наша\s+история|что\s+ты\s+знаешь\s+обо\s+мне|вспомни)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleMemory(pet, c), mood: 'calm', emote: '✧' };
    }

    if (/^(?:друзья|твои\s+друзья|с\s+кем\s+ты\s+дружишь|кто\s+твой\s+друг|кто\s+тебе\s+нравится)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleFriends(pet, c), mood: 'happy', emote: '♥' };
    }

    if (/^(?:события|что\s+происходит|что\s+нового\s+в\s+мире|новости\s+стаи|что\s+случилось|событие)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleEvents(pet, c, false), mood: 'calm', emote: '✦' };
    }

    if (/^(?:создай\s+событие|устрой\s+событие|пусть\s+случится|запусти\s+событие|хочу\s+событие)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleEvents(pet, c, true), mood: 'happy', emote: '✦', effects: { joy: 0.04 } };
    }

    if (/^(?:собери\s+стаю|соберитесь|вся\s+стая|что\s+думает\s+стая|стаей|стая)(?:[\s?!.,]|$)/i.test(n)) {
      return handleGroup(pet, c);
    }

    if (/^(?:смени\s+стиль|говори|будь|стань)\s+/i.test(n)) {
      const styled = handleStyleCommand(pet, c, n);
      if (styled) return styled;
    }

    const socialReply = handleSocialCommand(text, pet, c, n);
    if (socialReply) return socialReply;

    const skillUse = handleSkillUse(pet, c, text, n);
    if (skillUse) return skillUse;

    if (/^(?:цели|мои\s+цели|какие\s+у\s+тебя\s+цели|твои\s+цели|чего\s+ты\s+хочешь|что\s+тебе\s+хочется|твои\s+желания)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleGoals(pet, c), mood: 'happy', emote: '✦' };
    }

    if (/^(?:сокровища|мои\s+сокровища|что\s+у\s+тебя\s+есть|твои\s+находки|инвентарь|покажи\s+сокровища)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleInventory(pet, c), mood: 'happy', emote: '✦' };
    }

    if (/^(?:что\s+нового|что\s+у\s+тебя\s+нового|как\s+твоя\s+жизнь|чем\s+жив[её]шь)(?:[\s?!.,]|$)/i.test(n)) {
      const line = global.LUMEN_LIFE ? global.LUMEN_LIFE.dailyLine(pet) : '';
      return { text: speak(pet, [line || 'У меня тихая, но очень живая жизнь.', global.LUMEN_LIFE ? 'Цели: ' + global.LUMEN_LIFE.goalsText(pet) : ''], { noQuestion: false }), mood: 'calm', emote: '✦' };
    }

    const itemGift = handleGiftItem(pet, c, n);
    if (itemGift) return itemGift;

    if (/^(?:погладь|погладить|приласкай|приласкать|обними|обнять)(?:\s+меня)?(?:[\s?!.,]|$)/i.test(n)) {
      return handleAffection(pet, c, /глад|ласк/.test(n) ? 'pet' : 'hug');
    }
    if (/^(?:покорми|покормить|угости|угостить|дай\s+что-нибудь\s+вкусное)(?:[\s?!.,]|$)/i.test(n)) {
      pet.energy = clamp(pet.energy + 0.12, 0, 1);
      return handleAffection(pet, c, 'feed');
    }
    if (/^(?:подари|сделай\s+подарок|вот\s+тебе\s+подарок)(?:[\s?!.,]|$)/i.test(n)) {
      return handleAffection(pet, c, 'gift');
    }

    if (/^(?:что\s+ты\s+делаешь|чем\s+занят[а]?|чем\s+ты\s+занимаешься|как\s+проводишь\s+время)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleWhatdoing(pet, c), mood: 'calm', emote: '✧' };
    }

    if (/^(?:мне\s+скучно|скучно|я\s+скучаю|скучновато)(?:[\s?!.,]|$)/i.test(n)) {
      return { text: handleBored(pet, c).text, mood: 'happy', act: 'play', emote: '♪', effects: { joy: 0.04 } };
    }

    if (/^(?:спасибо|благодарю|спс|thanks)(?:[\s?!.,]|$)/i.test(n) || /^ты\s+(?:лучш|классн|замечательн|потрясающ)/i.test(n)) {
      return handleThanks(pet, c);
    }

    if (/^(?:извини|прости|извиняюсь|сорри|прошу\s+прощения)(?:[\s?!.,]|$)/i.test(n)) {
      return handleApology(pet, c);
    }

    if (/^ты\s+(?:мне\s+)?(?:нравишься|мил(?:ая|ый)|красив(?:ая|ый)|хорош(?:ая|ий)|умн(?:ая|ый)|прекрасн(?:ая|ый)|обожаю|люблю)/i.test(n) || /^люблю\s+тебя/i.test(n)) {
      return handleLove(pet, c);
    }

    if (/^ты\s+(?:глуп(?:ая|ый)|скучн(?:ая|ый)|плох(?:ая|ой)|бесполезн(?:ая|ый)|странн(?:ая|ый))/i.test(n)) {
      return handleInsult(pet, c);
    }

    if (/^(?:мне\s+грустно|мне\s+плохо|мне\s+тяжело|я\s+устал[а]?|я\s+выгорел[а]?|нет\s+сил|мне\s+тревожно|я\s+тревожусь|мне\s+одиноко|я\s+одинок[а]?|я\s+боюсь|мне\s+страшно|я\s+в\s+печали)(?:[\s?!.,]|$)/i.test(n)) {
      if (/(?:болит|температур|кровь|сердц|врач|таблет|симптом|тошн|головокруж|аллерг)/i.test(n)) return null;
      let kind = 'sad';
      if (/устал|нет\s+сил|выгорел/.test(n)) kind = 'tired';
      else if (/тревож|боюсь|страшно/.test(n)) kind = 'anxious';
      else if (/одинок/.test(n)) kind = 'lonely';
      else if (/зл|бешусь|ненавижу/.test(n)) kind = 'angry';
      addMemory(pet, text);
      return handleSupport(pet, c, kind);
    }

    if (/^(?:я\s+счастлив|я\s+рад|мне\s+хорошо|у\s+меня\s+всё\s+отлично|я\s+в\s+восторге)(?:[\s?!.,]|$)/i.test(n)) {
      return {
        text: speak(pet, [pick(['Я так рад(а) за тебя!', 'Твоя радость — мой любимый свет.', 'Вот это я понимаю!']), c.traits.playfulness > 0.55 ? 'Давай это отпразднуем маленькой искрой!' : 'Пусть это останется подольше.'], { noQuestion: false }),
        mood: 'happy',
        emote: '✦',
        effects: { joy: 0.1 }
      };
    }

    if (/^(?:пока|прощай|до\s+встречи|до\s+скорого|спокойной\s+ночи|доброй\s+ночи|баю)(?:[\s?!.,]|$)/i.test(n)) {
      return handleGoodbye(pet, c, /ночи|баю/.test(n));
    }

    if (/^(?:давай\s+поговорим|поговорим|расскажи\s+мне\s+что-нибудь|займи\s+меня)(?:[\s?!.,]|$)/i.test(n)) {
      return {
        text: speak(pet, [pick(['Давай. О чём ты думаешь чаще всего?', 'Я весь внимание. С чего начнём?', 'Люблю такие вечера. Расскажи, как прошёл день.'])], { noQuestion: true }),
        mood: 'happy',
        emote: '✦'
      };
    }

    if (/^(?:какой\s+у\s+тебя\s+любимый\s+(.+)|твой\s+любимый\s+(.+))(?:[\s?!.,]|$)/i.test(n)) {
      return {
        text: speak(pet, [`У меня нет одного любимого ответа, но мне точно нравится ${c.profile.likes.slice(0, 2).join(' и ')}.`, `А ещё я люблю ${c.profile.hobby}.`], { noQuestion: false }),
        mood: 'happy',
        emote: '♥'
      };
    }

    if (/^(?:о\s+ч[её]м\s+ты\s+думаешь|что\s+у\s+тебя\s+в\s+голове)(?:[\s?!.,]|$)/i.test(n)) {
      return {
        text: speak(pet, [pick(['Думаю о том, как странно и хорошо, что мы здесь.', 'Собираю мысли из искр. Пока получается что-то тёплое.', 'Думаю о стае. И немного о тебе.'])], { noQuestion: false }),
        mood: 'calm',
        emote: '✧'
      };
    }

    return null;
  }

  function handleActionCommand(text, pet, n) {
    if (!/(?:танцу|спой|песн|медитир|поигра|играть|следуй|за\s+мной|стой|останов|ко\s+мне|иди\s+сюда|соберитес|разлет|спи|спать|проснись|разбуди|стань\s+[а-я]+|смени\s+цвет|поменяй\s+цвет|улыбнись)/i.test(n)) return null;
    const a = app();
    if (!a || typeof a.engine !== 'function') return null;
    try {
      const base = a.engine(text, pet);
      if (!base || !base.act) return null;
      return {
        text: speak(pet, [base.text], { noQuestion: true }),
        act: base.act,
        mood: base.mood || 'happy',
        emote: base.emote || '✦',
        effects: base.act === 'play' || base.act === 'dance' ? { joy: 0.05 } : null
      };
    } catch (e) {
      return null;
    }
  }

  function handleActivityCommand(text, pet, c, n) {
    const acts = global.LUMEN_ACTIONS;
    if (!acts) return null;

    if (/^(?:активности|что\s+можно\s+сделать|какие\s+есть\s+активности|список\s+активностей|развлечения|чем\s+можно\s+заняться)(?:[\s?!.,]|$)/i.test(n)) {
      const groups = acts.describe();
      const lines = groups.map(group => `${group.title}: ${group.items.slice(0, 4).map(a => a.label.toLowerCase()).join(', ')}${group.items.length > 4 ? '…' : ''}.`);
      return {
        text: speak(pet, [
          `У меня ${acts.actions.length} живых активностей.`,
          ...lines.slice(0, 5),
          'Скажи «удиви меня», и я выберу сама.'
        ], { noQuestion: false, limit: 900 }),
        mood: 'happy',
        emote: '✦'
      };
    }

    if (/^(?:удиви\s+меня|сюрприз|займись\s+чем-нибудь|сделай\s+что-нибудь|покажи\s+трюк|развлеки\s+меня|давай\s+что-нибудь|чем\s+займёмся|чем\s+займемся)(?:[\s?!.,]|$)/i.test(n)) {
      const res = acts.surprise(pet);
      if (res && res.ok) {
        return {
          text: speak(pet, [res.text], { noQuestion: true }),
          mood: 'happy',
          emote: res.action.emote || '✦'
        };
      }
      return { text: speak(pet, [res ? res.text : 'Я пока придумываю, чем заняться.'], { noQuestion: false }), mood: 'calm', emote: '✧' };
    }

    const action = acts.match(n, pet);
    if (!action) return null;
    const targetMatch = n.match(/(?:^|\s)(?:с|для)\s+([a-zа-яё0-9_-]{2,20})/i);
    const res = acts.run(action.id, pet, targetMatch ? targetMatch[1] : '', { chat: true });
    if (!res || !res.ok) {
      return {
        text: speak(pet, [res ? res.text : 'Сейчас не получилось.'], { noQuestion: false }),
        mood: 'calm',
        emote: '✧'
      };
    }
    c.turns = (Number(c.turns) || 0) + 1;
    return {
      text: speak(pet, [res.text], { noQuestion: true }),
      mood: 'happy',
      emote: res.action.emote || '✦'
    };
  }

  function skillLeadFor(pet, res) {
    const c = ensureCharacter(pet);
    const skills = (c.identity && c.identity.skills) || [];
    const id = res && res.intentId;
    if (!id) return '';
    const has = skill => skills.includes(skill);
    if (has('tech') && /(?:code|tool|tech_explain|setup_guide|unit_query)/.test(id)) return 'Мой техномантский взгляд:';
    if (has('humor') && /(?:joke|riddle|laugh|funfact)/.test(id)) return 'Включаю искромёт:';
    if (has('lore') && /(?:story|history|quote|book)/.test(id)) return 'Как сказитель, я бы добавил(а):';
    if ((has('empathy') || has('care')) && /(?:mood|support|stress|hug|miss|conflict)/.test(id)) return 'Я чувствую это так:';
    if (has('logic') && /(?:calories|decision|proscons|plan|consequence|math)/.test(id)) return 'Разложу по шагам:';
    if (has('nature') && /(?:recipe|food|cooking|plant)/.test(id)) return 'Мой садовничий опыт подсказывает:';
    if (has('explorer') && /(?:weather|travel|live_weather|news)/.test(id)) return 'Мой следопытский нюх подсказывает:';
    return '';
  }

  function engineLead(pet, res) {
    const v = voiceStyle(pet);
    const skillLead = skillLeadFor(pet, res);
    if (skillLead && Math.random() < 0.6) return skillLead;
    if (res && FUN_INTENTS.has(res.intentId)) return fresh(['Слушай:', 'Лови:', 'Вот:'], petKey(pet) + ':funlead');
    if (res && RAW_INTENTS.has(res.intentId)) return fresh(global.LUMEN_MISC.engineIntro, petKey(pet) + ':enginelead');
    return fresh(v.reaction, petKey(pet) + ':reaction');
  }

  function flavorEngineAnswer(pet, res) {
    const raw = String(res.text || '').trim();
    if (!raw) return null;
    const id = res.intentId || '';
    if (RAW_INTENTS.has(id) || raw.length > 320 || /\n|```|^\s*\d+[.)]\s/m.test(raw)) {
      const lead = id === 'translate' ? 'Перевожу.' : id === 'code_request' ? 'Собрал(а) для тебя.' : engineLead(pet, res);
      return {
        text: speak(pet, [lead + '\n\n' + raw], { raw: true, noQuestion: true }),
        mood: 'calm',
        emote: '✦',
        engine: true
      };
    }
    if (FUN_INTENTS.has(id)) {
      return {
        text: speak(pet, [engineLead(pet, res), raw, pick(voiceStyle(pet).reaction)], { noQuestion: true }),
        mood: 'happy',
        emote: '♪',
        engine: true
      };
    }
    const outro = /[?]\s*$/.test(raw) ? '' : pick(voiceStyle(pet).closers);
    return {
      text: speak(pet, [engineLead(pet, res), raw, outro], { noQuestion: true }),
      mood: 'calm',
      emote: '✧',
      engine: true
    };
  }

  function fallbackReply(pet, c, text) {
    const topic = detectTopic(text);
    if (topic) {
      return {
        text: speak(pet, [briefTopicLine(pet, text), c.traits.curiosity > 0.6 ? 'Расскажи чуть подробнее — я хочу понять.' : ''], { noQuestion: false }),
        mood: 'calm',
        emote: '✧'
      };
    }
    const profileLine = fresh(c.profile.curious, petKey(pet) + ':curious');
    return {
      text: speak(pet, [profileLine || pick(global.LUMEN_MISC.unknown), pick(global.LUMEN_MISC.unknown)], { noQuestion: false }),
      mood: 'calm',
      emote: '?'
    };
  }

  async function generateReply(text, pet) {
    const c = ensureCharacter(pet);
    const n = String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
    const cleanInput = String(text || '').trim();

    if (!cleanInput) return { text: '', mood: 'calm' };

    // 1. Личные факты и память.
    handleUserFact(cleanInput);
    if (settings.memory && /^(?:я\s+|мне\s+|у\s+меня\s+)/i.test(cleanInput) && cleanInput.length > 10) {
      addMemory(pet, cleanInput);
    }
    if (/(?:обещаю|давай\s+завтра|я\s+вернусь|я\s+приду|договорились)/i.test(cleanInput)) addPromise(pet, cleanInput);

    const math = tryMath(cleanInput);
    if (math) {
      c.turns++;
      c.lastSeen = Date.now();
      saveChar(pet);
      return {
        text: speak(pet, [`${math.expression} = ${math.value}.`, pick(['Проверил(а) дважды — всё сходится.', 'Математика не спорит.', 'Верно. Даже мои искры согласны.'])], { noQuestion: true }),
        mood: 'happy',
        emote: '✧',
        effects: { joy: 0.02 }
      };
    }

    // 2. Живые активности: игры, творчество, сцены стаи.
    const activity = handleActivityCommand(cleanInput, pet, c, n);
    if (activity) {
      c.lastSeen = Date.now();
      saveChar(pet);
      return activity;
    }

    // 3. Специальные команды компаньона.
    const special = handleSpecial(cleanInput, pet, c, n);
    if (special) {
      if (special.text) {
        c.turns++;
        c.lastSeen = Date.now();
        addTopic(pet, detectTopic(cleanInput) ? detectTopic(cleanInput).id : null);
        saveChar(pet);
      }
      return special;
    }

    // 4. Команды движения/действий — сохраняем старую механику LUMEN.
    const action = handleActionCommand(cleanInput, pet, n);
    if (action) {
      c.turns++;
      c.lastSeen = Date.now();
      saveChar(pet);
      return action;
    }

    // 5. Кризисные и медицинские темы — сначала движок, без милого тона.
    if (/(?:не\s+хочу\s+жить|покончить\s+с\s+собой|суицид|убить\s+себя|самоповрежд|порезать\s+себя|мне\s+незачем\s+жить)/i.test(n)) {
      const crisis = await engineAnswer(pet, cleanInput);
      const base = crisis && crisis.text ? crisis.text : 'Мне очень жаль, что тебе так тяжело. Пожалуйста, не оставайся с этим один(а).';
      const safetyTail = /(?:специалист|врач|112|скор|помощь|позвон)/i.test(base) ? '' : pick(global.LUMEN_MISC.safety);
      return {
        text: speak(pet, [pick(['Я слышу тебя. Это очень серьёзно, и я не буду делать вид, что всё просто.', 'Спасибо, что сказал(а). Это важно.']), base, safetyTail], { raw: false, noQuestion: true, limit: 900 }),
        mood: 'calm',
        emote: '♥',
        critical: true
      };
    }

    // 4.5) Личные медицинские симптомы: не отправляем в кулинарию/технику.
    if (isPersonalMedical(cleanInput)) {
      c.turns++;
      c.lastSeen = Date.now();
      saveChar(pet);
      return handleMedical(pet, c, cleanInput);
    }

    // 5. Большой движок.
    if (settings.engine) {
      const res = await engineAnswer(pet, cleanInput);
      if (res && !isEngineFallback(res)) {
        syncEngineFacts(pet);
        addTopic(pet, detectTopic(cleanInput) ? detectTopic(cleanInput).id : null);
        c.turns++;
        c.lastSeen = Date.now();
        saveChar(pet);
        const meta = metaOverride(res, pet, c, cleanInput, n);
        if (meta) return meta;
        const knowledgeAsk = /(?:что\s+такое|как\s+работает|почему|объясни|расскажи\s+о|что\s+значит|какие\s+бывают|сколько|кто\s+такие)/i.test(cleanInput);
        if (res.intentId && HOBBY_INTENTS.has(res.intentId) && !knowledgeAsk) {
          return hobbyReply(pet, c, cleanInput, res.intentId);
        }
        if (res.intentId && SUPPORT_INTENTS.has(res.intentId)) {
          if (/^(?:medical|boundary|crisis)/.test(res.intentId)) {
            return {
              text: speak(pet, [pick(['Я слышу тебя. Это важно.', 'Спасибо, что говоришь об этом.']), res.text], { noQuestion: true, limit: 900 }),
              mood: 'calm',
              emote: '♥',
              critical: true
            };
          }
          const emotional = /(?:груст|плох|тяжел|устал|выгор|нет\s+сил|тревог|страш|боюсь|одинок|обид|злюсь|ненавиж|больно|плач|тоск|скучно|не\s+хочу)/i.test(cleanInput);
          if (emotional) {
            const support = handleSupport(pet, c, 'sad');
            if (res.text && !/[?!]$/.test(res.text)) support.text = support.text + ' ' + res.text;
            return support;
          }
        }
        const flavored = flavorEngineAnswer(pet, res);
        if (flavored) return flavored;
      }
    }

    // 6. Локальный характер.
    c.turns++;
    c.lastSeen = Date.now();
    addTopic(pet, detectTopic(cleanInput) ? detectTopic(cleanInput).id : null);
    saveChar(pet);
    return fallbackReply(pet, c, cleanInput);
  }

  async function reply(text, pet) {
    if (!pet) return { text: 'Я тут. Но, кажется, ты обращаешься не ко мне.' };
    ensureCharacter(pet);
    const result = await generateReply(text, pet);
    return result || { text: 'Я рядом. Просто мне нужно чуть больше тишины.', mood: 'calm' };
  }

  /* ------------------------------------------------------------------ */
  /* состояние и настроение                                             */
  /* ------------------------------------------------------------------ */

  function moodFor(pet) {
    const c = ensureCharacter(pet);
    if (pet.sleeping) return { id: 'sleep', label: 'спит', color: '#a78bfa', activity: 'Я тут тихо свечусь во сне', line: 'Тише. Я вижу сны из искр.' };
    if (pet.fear > 0.55) return { id: 'fear', label: 'испуган', color: '#ff6b8b', activity: 'Я немного прячусь, но слежу за тобой', line: 'Я рядом. Просто чуть ближе к тени.' };
    if (pet.state === 'dance') return { id: 'dance', label: 'танцует', color: '#ffc94d', activity: 'Я танцую свой энергетический танец', line: 'Кружусь — это мой способ say hello.' };
    if (pet.state === 'sing') return { id: 'sing', label: 'поёт', color: '#ffc94d', activity: 'Я напеваю свою частоту', line: 'Слышишь? Это моя песня.' };
    if (pet.state === 'meditate') return { id: 'calm', label: 'медитирует', color: '#3ddc97', activity: 'Я медитирую и слушаю тишину', line: 'Вдох... выдох...' };
    if (pet.state === 'play' || pet.state === 'zoom') return { id: 'play', label: 'играет', color: '#ffc94d', activity: 'Я ношусь по экрану как искра', line: 'Догоняй!' };
    if (pet.state === 'orbit' || pet.state === 'social') return { id: 'social', label: 'общается', color: '#3ddc97', activity: 'Я болтаю с кем-то из стаи', line: 'Вместе теплее.' };
    if (pet.state === 'follow') return { id: 'follow', label: 'следует', color: '#33e0ff', activity: 'Я плыву за твоим курсором', line: 'Я рядом.' };
    if (pet.fear > 0.3) return { id: 'shy', label: 'насторожен', color: '#ff9a9a', activity: 'Я прислушиваюсь к миру', line: 'Я с тобой.' };
    if (pet.energy < 0.3) return { id: 'tired', label: 'устал', color: '#ffc94d', activity: 'Я немного устал(а) и хочу прикорнуть', line: 'Я бы полежал(а) в тишине.' };
    if (pet.joy > 0.72) return { id: 'happy', label: 'рад', color: '#3ddc97', activity: 'Я свечусь от радости', line: 'Мне хорошо.' };
    if (pet.boredom > 0.7) return { id: 'bored', label: 'скучает', color: '#ffc94d', activity: 'Я немного скучаю без приключений', line: 'Может, что-нибудь придумаем?' };
    if (c.bond > 0.62) return { id: 'tender', label: 'нежен', color: '#f472d0', activity: 'Я тихо радуюсь, что ты рядом', line: 'Мне спокойно с тобой.' };
    return { id: 'calm', label: 'спокоен', color: '#5ba8ff', activity: 'Я плаваю в тишине экрана', line: 'Здесь хорошо.' };
  }

  function moodInfo(pet) {
    const c = ensureCharacter(pet);
    const stage = stageOf(c);
    return Object.assign({}, moodFor(pet), { stage, bond: c.bond });
  }

  /* ------------------------------------------------------------------ */
  /* групповые ответы и события                                         */
  /* ------------------------------------------------------------------ */

  function groupReply(text, activePet) {
    if (!settings.groupReactions) return [];
    const world = appWorld();
    if (!world) return [];
    const others = world.pets
      .filter(p => p !== activePet && !p.sleeping)
      .sort((a, b) => {
        const fa = activePet.friends && activePet.friends.get(a.id);
        const fb = activePet.friends && activePet.friends.get(b.id);
        return ((fb && fb.score) || 0) - ((fa && fa.score) || 0);
      })
      .slice(0, 3);
    const used = new Set();
    return others.map(p => {
      const c = ensureCharacter(p);
      let line = groupCameo(p, text);
      let guard = 0;
      while (used.has(line) && guard++ < 4) line = groupCameo(p, text);
      used.add(line);
      return {
        pet: p,
        text: speak(p, [line], { noQuestion: true, limit: 210 }),
        emote: pick(['✦', '♥', '♪', '✧'])
      };
    });
  }

  function reactToEvent(event, pet) {
    if (!event || !pet) return '';
    const c = ensureCharacter(pet);
    const profile = c.profile;
    const base = fresh(profile.event, petKey(pet) + ':event');
    const extra = event.category === 'quarrel' ? 'Даже искры иногда спорят. Но потом мирятся.' : event.category === 'gift' ? 'Подарки — это слова, которые светятся.' : event.category === 'dream' ? 'Сны стаи — это общая тишина.' : '';
    return speak(pet, [base, extra], { noQuestion: true, limit: 240 });
  }

  function pairBanter() {
    const world = appWorld();
    if (!world || !world.pets || world.pets.length < 2) return '';
    const awake = world.pets.filter(p => !p.sleeping);
    if (awake.length < 2) return '';
    const a = pick(awake);
    const b = pick(awake.filter(p => p !== a));
    if (!a || !b) return '';
    const ca = ensureCharacter(a);
    const cb = ensureCharacter(b);
    const topics = ['свет', 'тишину', 'прыжки', 'сны', 'созвездия', 'тёплые разговоры', 'искры'];
    const topic = pick(topics);
    const lines = [
      `${a.name} и ${b.name} шепчутся о ${topic}.`,
      `${a.name} показывает ${b.name} новый оттенок ${topic}.`,
      `${b.name} смеётся над шуткой ${a.name}.`,
      `${a.name}: «${pick(ca.profile.curious)}» ${b.name}: «${pick(cb.profile.curious)}»`,
      `${a.name} и ${b.name} просто сидят рядом. Иногда этого достаточно.`
    ];
    return pick(lines);
  }

  function ambientLine(pet) {
    const c = ensureCharacter(pet);
    const v = voiceStyle(pet);
    const mood = moodFor(pet);
    const event = global.LUMEN_EVENTS && global.LUMEN_EVENTS.current ? global.LUMEN_EVENTS.current() : null;
    if (event && settings.eventChatter && Math.random() < 0.5) return reactToEvent(event, pet);
    const pools = [
      [`${pet.name} тихо светится.`, `${pet.name} наблюдает за стаей.`, `${pet.name} ловит искры.`],
      [`${pet.name}: «${pick(c.profile.curious)}»`, `${pet.name}: «${pick(c.profile.night)}»`, `${pet.name}: «${mood.line}»`],
      [`${pet.name} ${c.profile.quirk}.`, `${pet.name} смотрит на тебя.`, `${pet.name} мерцает в такт тишине.`]
    ];
    if (global.LUMEN_ACTIONS) {
      const action = pick(global.LUMEN_ACTIONS.actions);
      pools.push([
        `${pet.name} ${pick(['рисует свет', 'ловит искру', 'строит домик', 'плетёт узор', 'смотрит на звёзды', 'слушает ветер', 'готовит тёплый свет', 'ищет приключение'])}.`,
        `${pet.name}: «${String(action.label).toLowerCase()}»`
      ]);
    }
    const line = fresh(pools.flat(), petKey(pet) + ':ambient');
    return line.replace(/[?!.]$/, '') + '.';
  }

  function welcome(pet) {
    const c = ensureCharacter(pet);
    const now = Date.now();
    const had = c.turns > 0 || c.lastSeen;
    const away = c.lastSeen ? now - c.lastSeen : Infinity;
    const name = c.userName || userName();
    c.lastSeen = now;
    c.firstSeen = c.firstSeen || now;
    saveChar(pet);

    const identity = c.identity || buildIdentity(pet, c.profile);
    if (!had || away === Infinity) {
      const first = fresh((identity.lines.greeting.length ? identity.lines.greeting : c.profile.greeting), petKey(pet) + ':first');
      const nameLine = name ? ` ${name}, я тебя уже немного знаю.` : ' А как зовут тебя? Скажи «меня зовут …», и я запомню.';
      const daily = global.LUMEN_LIFE && global.LUMEN_LIFE.dailyLine ? global.LUMEN_LIFE.dailyLine(pet) : '';
      return speak(pet, [first, `Я ${pet.name}, ${speciesName(pet).toLowerCase()}, ${identity.roleLabel.toLowerCase()}.${nameLine}`, daily], { noQuestion: !name });
    }
    if (away > 6 * 3600 * 1000) {
      const line = pick(['С возвращением. Я ждал(а).', 'Ты вернулся(ась). Мой свет стал ярче.', 'Я скучал(а). Правда.']);
      const memory = c.memories.length ? ' Я помню, о чём мы говорили.' : '';
      const daily = global.LUMEN_LIFE && global.LUMEN_LIFE.dailyLine ? global.LUMEN_LIFE.dailyLine(pet) : '';
      return speak(pet, [line + memory, fresh((identity.lines.greeting.length ? identity.lines.greeting : c.profile.greeting), petKey(pet) + ':return'), daily], { noQuestion: false });
    }
    if (away > 60 * 60 * 1000) {
      return speak(pet, [pick(['Ты вернулся(ась). Я как раз думал(а) о тебе.', 'О, ты снова здесь. Хорошо.', 'Я держал(а) для тебя немного света.'])], { noQuestion: false });
    }
    return '';
  }

  function proactiveLine(pet) {
    const c = ensureCharacter(pet);
    const mood = moodFor(pet);
    const event = global.LUMEN_EVENTS && global.LUMEN_EVENTS.current ? global.LUMEN_EVENTS.current() : null;
    if (event && settings.eventChatter && settings.eventReactions) return reactToEvent(event, pet);
    if (mood.id === 'tired') return speak(pet, [pick(['Я немного устал(а). Можно я просто побуду рядом?', 'Энергия почти на нуле. Но тебя я всё равно рад(а) видеть.'])], { noQuestion: false });
    if (mood.id === 'fear') return speak(pet, [pick(['Мне немного страшно. Ты рядом?', 'Я слышал(а) странный шум. Проверим?'])], { noQuestion: false });
    if (mood.id === 'bored') return speak(pet, [pick(['Мне скучно. Давай что-нибудь придумаем?', 'Я уже изучил(а) каждый пиксель. Твоя очередь.'])], { noQuestion: false });
    if (mood.id === 'happy') return speak(pet, [pick(['Мне так хорошо, что хочется поделиться светом.', 'Я подумал(а): ты отличный человек. Вот.', 'Хочешь, расскажу тебе маленькую историю?'])], { noQuestion: false });
    const pool = [
      `Я тут подумал(а): ${pick(c.profile.likes)} — это правда важно.`,
      `Если бы я умел(а) выбирать один день, я бы выбрал(а) этот.`,
      `Ты сегодня уже отдыхал(а)? Я серьёзно.`,
      `Мне нравится, как ты молчишь. Это тёплая тишина.`,
      `Хочешь, я расскажу, что чувствую? ${mood.activity}.`,
      `Я придумал(а) новый оттенок света. Хочешь посмотреть?`,
      `Стая шепчется. Кажется, у нас будет приключение.`
    ];
    if (global.LUMEN_ACTIONS) {
      pool.push(
        'Хочешь, устроим салют?',
        'Я бы сейчас порисовал(а) светом.',
        'Может, устроим маленький пикник?',
        'Давай поймаем искру — я знаю, где она прячется.',
        'Я придумал(а) новую игру. Тебе понравится.',
        'Можно я покажу тебе один трюк?',
        'У меня чешутся искры от желания что-нибудь сделать.'
      );
    }
    const life = global.LUMEN_LIFE;
    if (life) {
      const goals = life.goalsList(pet);
      const inv = life.inventoryList(pet);
      if (goals.length) pool.push(`У меня есть цель: ${goals[0].label}. Осталось ${goals[0].target - goals[0].progress}.`);
      if (inv.length) pool.push(`Я нашёл(ла) ${inv[0].item.label}. Красиво, правда?`);
      if (c.life && c.life.lastAction) pool.push(`Недавно я ${String(c.life.lastAction.label).toLowerCase()}. Повторим?`);
    }
    return speak(pet, [fresh(pool, petKey(pet) + ':proactive')], { noQuestion: false });
  }

  /* ------------------------------------------------------------------ */
  /* патч чата                                                          */
  /* ------------------------------------------------------------------ */

  const state = {
    lastUserAt: Date.now(),
    lastProactiveAt: 0,
    lastAmbientAt: Date.now(),
    unanswered: 0,
    userTurnSinceProactive: true,
    selectedPetId: null,
    lastReplyAt: 0
  };

  function noteUserActivity() {
    state.lastUserAt = Date.now();
    state.unanswered = 0;
    state.userTurnSinceProactive = true;
  }

  function patchChat() {
    const chat = appChat();
    if (!chat || chat.__companionPatched) return;
    chat.__companionPatched = true;

    const originalSend = chat.send;
    const originalOpen = chat.open;
    const originalClose = chat.close;
    const originalUpdateMind = chat.updateMind;
    const originalRenderMsg = chat.renderMsg;

    chat.renderMsg = function (m, anim) {
      if (!m || !m.author) return originalRenderMsg.call(this, m, anim == null ? true : anim);
      const d = document.createElement('div');
      d.className = 'msg ' + (m.who || 'pet') + ' guest';
      if (anim === false) d.style.animation = 'none';
      const author = document.createElement('b');
      author.className = 'msg-author';
      author.textContent = m.author;
      author.style.color = m.hue != null ? hsla(m.hue, 95, 75, 1) : 'var(--cy)';
      const span = document.createElement('span');
      span.textContent = m.text;
      const tm = document.createElement('time');
      tm.textContent = m.time || nowTime();
      d.append(author, span, tm);
      this.msgs.appendChild(d);
    };

    chat.open = function (p) {
      const hadHistory = !!(p && p.history && p.history.length);
      ensureCharacter(p);
      noteUserActivity();
      const result = originalOpen.call(this, p);
      if (p && p.history && !hadHistory && this.pet === p) {
        const line = welcome(p);
        if (line) {
          p.history.length = 0;
          p.history.push({ who: 'pet', text: line, time: nowTime() });
          this.msgs.innerHTML = '';
          this.renderMsg(p.history[0], false);
          this.scroll();
        }
      }
      if (p) {
        state.selectedPetId = p.id;
        renderCharacterStrip(p);
      }
      return result;
    };

    chat.close = function () {
      const p = this.pet;
      if (p) saveChar(p, true);
      return originalClose.call(this);
    };

    chat.say = function (pet, text) {
      if (!this.pet || !text) return;
      if (!this.__sayTimes) this.__sayTimes = new Map();
      const key = pet.id + '|' + String(text).slice(0, 160);
      const now = Date.now();
      if (now - (this.__sayTimes.get(key) || 0) < 45000) return;
      this.__sayTimes.set(key, now);
      if (this.__sayTimes.size > 80) {
        const first = this.__sayTimes.keys().next().value;
        if (first) this.__sayTimes.delete(first);
      }
      const m = { who: 'pet', text, time: nowTime(), author: pet.name, hue: pet.hue };
      this.pet.history.push(m);
      if (this.pet.history.length > 120) this.pet.history.shift();
      this.renderMsg(m);
      this.scroll();
      if (global.LUMEN_CUSTOM && global.LUMEN_CUSTOM.sound) {
        try { global.LUMEN_CUSTOM.sound(pet, 'voice'); } catch (e) { /* ignore */ }
      }
    };

    chat.send = function (text) {
      const clean = String(text || '').trim();
      if (!clean || !this.pet) return;
      const p = this.pet;
      const token = this.token;
      noteUserActivity();
      ensureCharacter(p);
      this.push('me', clean);
      this.input.value = '';
      this.sendBtn.disabled = true;
      const started = Date.now();
      const self = this;
      const typingAt = setTimeout(() => {
        if (token === self.token) self.typing(true);
      }, 200);

      Promise.resolve(reply(clean, p)).then(res => {
        if (token !== self.token) return;
        const textOut = res && res.text ? res.text : 'Я рядом.';
        const baseDelay = 520 + rand(0, 720) + Math.min(900, textOut.length * 7);
        const elapsed = Date.now() - started;
        const wait = Math.max(res && res.noDelay ? 0 : 440, baseDelay - elapsed);

        setTimeout(() => {
          if (token !== self.token) return;
          clearTimeout(typingAt);
          self.typing(false);
          self.push('pet', textOut);
          if (global.LUMEN_CUSTOM && global.LUMEN_CUSTOM.sound) {
            try { global.LUMEN_CUSTOM.sound(p, 'voice'); } catch (e) { /* ignore */ }
          }
          state.lastReplyAt = Date.now();
          state.unanswered++;
          applyReplyEffects(p, res);
          if (res && res.mood === 'happy') { p.happyT = 2.5; p.joy = clamp(p.joy + 0.08, 0, 1); }
          if (res && res.emote) p.emote(res.emote);
          if (res && res.act) {
            try { self.act(p, res.act); } catch (e) { /* ignore */ }
          }
          if (res && res.critical) p.think('я рядом');
          if (res && res.refresh) self.updateMeta();
          self.updateMind();
          renderCharacterStrip(p);
          if (global.LUMEN_UI && typeof global.LUMEN_UI.sync === 'function') {
            try { global.LUMEN_UI.sync(); } catch (e) { /* ignore */ }
          }

          if (res && Array.isArray(res.group) && res.group.length) {
            scheduleGroup(res.group, token);
          }
        }, wait);
      }).catch(error => {
        console.error('[companions] reply error', error);
        if (token !== self.token) return;
        clearTimeout(typingAt);
        self.typing(false);
        self.push('pet', 'Мои искры запутались. Попробуй ещё раз?');
      });
    };

    if (chat.input && !chat.input.__companionEnter) {
      chat.input.__companionEnter = true;
      chat.input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          chat.send(chat.input.value);
        }
      });
    }

    chat.updateMind = function () {
      const result = originalUpdateMind.call(this);
      if (this.pet) {
        renderCharacterStrip(this.pet);
        const nameEl = document.getElementById('chatName');
        if (nameEl) nameEl.textContent = this.pet.name;
        const metaEl = document.getElementById('chatMeta');
        if (metaEl) {
          const mood = moodFor(this.pet);
          const cc = ensureCharacter(this.pet);
          const role = cc.identity && cc.identity.roleLabel ? ' · ' + cc.identity.roleLabel : '';
          metaEl.textContent = speciesName(this.pet) + role + ' · ' + mood.label;
        }
      }
      return result;
    };

    function scheduleGroup(group, token) {
      const chat = appChat();
      if (!chat) return;
      group.forEach((entry, index) => {
        setTimeout(() => {
          const c = appChat();
          if (!c || token !== c.token || !c.pet) return;
          const pet = entry.pet;
          if (!pet || pet.sleeping || pet === c.pet) return;
          if (entry.text) c.say(pet, entry.text);
          if (entry.emote) pet.emote(entry.emote);
          pet.happyT = Math.max(pet.happyT || 0, 1.4);
        }, 1250 + index * 1450);
      });
    }
  }

  function applyReplyEffects(pet, res) {
    if (!res) return;
    const effects = res.effects || {};
    if (effects.joy) pet.joy = clamp(pet.joy + effects.joy, 0, 1);
    if (effects.trust) pet.trust = clamp(pet.trust + effects.trust, 0, 1);
    if (effects.energy) pet.energy = clamp(pet.energy + effects.energy, 0, 1);
    if (effects.fear) pet.fear = clamp(pet.fear + effects.fear, 0, 1);
    bumpBond(pet, res.bond != null ? res.bond : 0.009);
  }

  function renderCharacterStrip(pet) {
    if (!settings.showProfile || !pet) return;
    const mind = document.querySelector('.mind');
    if (!mind) return;
    let strip = document.getElementById('companionProfile');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'companionProfile';
      strip.className = 'companion-profile';
      mind.appendChild(strip);
    }
    const c = ensureCharacter(pet);
    const badges = characterBadges(pet);
    const stage = stageOf(c);
    const sig = badges.map(b => b.label).join('|') + '|' + stage.id + '|' + (settings.showProfile ? 'p' : '');
    const pct = Math.round(c.bond * 100);
    if (strip.dataset.sig === sig) {
      const bar = strip.querySelector('.cp-bond i');
      if (bar) bar.style.width = pct + '%';
      const bondBox = strip.querySelector('.cp-bond');
      if (bondBox) bondBox.title = 'Связь: ' + pct + '%';
      return;
    }
    strip.dataset.sig = sig;
    strip.innerHTML = '';
    badges.forEach(b => {
      const span = document.createElement('span');
      span.className = 'cp-badge ' + b.tone;
      span.textContent = b.label;
      strip.appendChild(span);
    });
    const meter = document.createElement('span');
    meter.className = 'cp-bond';
    meter.title = 'Связь: ' + Math.round(c.bond * 100) + '%';
    const bar = document.createElement('i');
    bar.style.width = Math.round(c.bond * 100) + '%';
    meter.appendChild(bar);
    strip.appendChild(meter);
    if (settings.showProfile) {
      const settingsBtn = document.createElement('button');
      settingsBtn.className = 'cp-settings';
      settingsBtn.type = 'button';
      settingsBtn.title = 'Настроить характер';
      settingsBtn.setAttribute('aria-label', 'Настроить характер');
      settingsBtn.textContent = '⚙';
      settingsBtn.addEventListener('click', () => {
        if (global.LUMEN_UI && typeof global.LUMEN_UI.openCharacter === 'function') {
          global.LUMEN_UI.openCharacter(pet);
        }
      });
      strip.appendChild(settingsBtn);
    }
    strip.title = 'Связь: ' + stage.label + ' (' + Math.round(c.bond * 100) + '%)';
  }

  /* ------------------------------------------------------------------ */
  /* тик проактивности                                                  */
  /* ------------------------------------------------------------------ */

  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    const chat = appChat();
    if (chat && chat.pet) {
      const idle = now - state.lastUserAt;
      const gap = now - state.lastProactiveAt;
      const threshold = 95000 - settings.initiatives * 600;
      if (settings.proactive && state.userTurnSinceProactive && state.unanswered < 2 && idle > threshold && gap > 55000 && now - state.lastReplyAt > 15000) {
        state.lastProactiveAt = now;
        state.unanswered++;
        state.userTurnSinceProactive = false;
        const line = proactiveLine(chat.pet);
        if (line) chat.say(chat.pet, line);
      }
      return;
    }

    if (!settings.ambient) return;
    if (now - state.lastAmbientAt < 70000 + rand(45000)) return;
    state.lastAmbientAt = now;
    const world = appWorld();
    if (!world || !world.pets || !world.pets.length) return;
    const pet = pick(world.pets.filter(p => !p.sleeping)) || world.pets[0];
    if (!pet) return;
    ensureCharacter(pet);
    if (global.LUMEN_APP && global.LUMEN_APP.feed) {
      const line = Math.random() < 0.45 ? pairBanter() : ambientLine(pet);
      if (line) global.LUMEN_APP.feed(line);
      pet.emote(pick(['✦', '✧', '♥']));
    }
  }

  /* ------------------------------------------------------------------ */
  /* запуск                                                             */
  /* ------------------------------------------------------------------ */

  function start() {
    installThoughts();
    patchChat();
    setTimeout(() => {
      try { ensureEngine(); } catch (e) { /* ignore */ }
    }, 1400);
    setInterval(tick, 2600);
    const world = appWorld();
    if (world && world.pets) world.pets.forEach(p => ensureCharacter(p));
    addEventListener('beforeunload', () => {
      const w = appWorld();
      if (w && w.pets) w.pets.forEach(p => saveChar(p, true));
      saveJSON(AI_KEY, settings);
      saveJSON(DIALOGUE_KEY, DIALOGUES);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  /* ------------------------------------------------------------------ */
  /* публичный API                                                      */
  /* ------------------------------------------------------------------ */

  global.CompanionBot = {
    settings,
    defaults: DEFAULTS,
    traits: TRAIT_DEFS,
    voices: global.LUMEN_VOICE_STYLES,
    reply,
    welcome,
    proactiveLine,
    ambientLine,
    reactToEvent,
    groupReply,
    ensureCharacter,
    characterSummary,
    characterBadges,
    stageFor,
    stageOf,
    moodFor,
    moodInfo,
    setTrait,
    setVoice,
    randomizeCharacter,
    resetCharacter,
    renameCharacter,
    saveSettings,
    saveChar,
    ensureEngine,
    userName,
    userFacts,
    detectTopic,
    noteUserActivity,
    renderCharacterStrip,
    generateThought,
    installThoughts,
    state,
    get selectedPet() {
      const chat = appChat();
      if (chat && chat.pet) return chat.pet;
      const world = appWorld();
      if (!world || !world.pets) return null;
      return world.pets.find(p => p.id === state.selectedPetId) || world.pets[0] || null;
    },
    setSelectedPet(pet) {
      if (pet) state.selectedPetId = pet.id;
      if (pet) renderCharacterStrip(pet);
    },
    get engine() { return engineState.engine; }
  };
})(window);
