/* =========================================================================
   translate.js — офлайн-переводчик RU ⇄ EN без сети и LLM.

   Основа — параллельные пары Tatoeba: сначала точная фраза, затем
   пословный словарь. Это черновой перевод, а не полноценная модель:
   сложная грамматика и редкие слова могут переводиться неточно.
   ========================================================================= */

(function (global) {
  'use strict';

  const DATA = global.BOT_TRANSLATE_DATA || null;

  const RU_WORD = /[а-яё]+(?:-[а-яё]+)*/i;
  const EN_WORD = /[a-z]+(?:['’-][a-z]+)*/i;

  const RU_ENDINGS = [
    'ами', 'ями', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ешь', 'ете',
    'ишь', 'ите', 'ать', 'ять', 'ить', 'еть', 'уть', 'ая', 'яя', 'ое',
    'ее', 'ые', 'ие', 'ых', 'их', 'ом', 'ем', 'ой', 'ей', 'ую', 'юю',
    'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ы', 'и', 'а', 'я', 'у', 'ю',
    'е', 'о', 'ь'
  ];
  const EN_ENDINGS = ['ingly', 'edly', 'tion', 'sion', 'ness', 'ment', 'ing', 'est', 'ies', 'ied', 'ed', 'es', 'er', 'ly', 's'];

  const PHRASE_VARIANTS = [
    ['i do not understand', 'я не понимаю'],
    ['i dont understand', 'я не понимаю'],
    ['im fine', 'у меня все хорошо'],
    ['i am fine', 'у меня все хорошо'],
    ['what is your name', 'как тебя зовут'],
    ['my name is', 'меня зовут']
  ];

  // Только для EN→RU: убирают кальку «я есть», «это том» и помогают
  // простым предложениям, которых нет в таблице целиком.
  const EN_SENTENCE_PATTERNS = [
    ['i am', 'я'],
    ['im', 'я'],
    ['you are', 'ты'],
    ['he is', 'он'],
    ['she is', 'она'],
    ['it is', 'это'],
    ['we are', 'мы'],
    ['they are', 'они'],
    ['i do not', 'я не'],
    ['i dont', 'я не'],
    ['do not', 'не'],
    ['dont', 'не'],
    ['does not', 'не'],
    ['did not', 'не'],
    ['i will', 'я буду'],
    ['will be', 'будет'],
    ['there is', 'есть'],
    ['there are', 'есть'],
    ['i have', 'у меня есть'],
    ['i want to', 'я хочу'],
    ['i need to', 'мне нужно'],
    ['as a', 'как'],
    ['at the', 'в'],
    ['in the', 'в'],
    ['for ten minutes', 'на десять минут'],
    ['how much does it cost', 'сколько это стоит'],
    ['how old are you', 'сколько тебе лет'],
    ['what is your name', 'как тебя зовут'],
    ['where are you from', 'откуда ты'],
    ['i am from', 'я из'],
    ['i live in', 'я живу в'],
    ['i work as', 'я работаю'],
    ['i study at', 'я учусь в']
  ];
  // Частые разговорные фразы: словарь Tatoeba иногда даёт странные
  // пословные варианты, поэтому для них есть ручной приоритет.
  const PHRASE_OVERRIDE = [
    ['привет', 'hello'],
    ['здравствуйте', 'hello'],
    ['доброе утро', 'good morning'],
    ['добрый день', 'good afternoon'],
    ['добрый вечер', 'good evening'],
    ['спокойной ночи', 'good night'],
    ['как дела', 'how are you'],
    ['как ты', 'how are you'],
    ['у меня все хорошо', "i'm fine"],
    ['спасибо', 'thank you'],
    ['большое спасибо', 'thank you very much'],
    ['пожалуйста', 'please'],
    ['извините', 'sorry'],
    ['простите', 'sorry'],
    ['до свидания', 'goodbye'],
    ['пока', 'bye'],
    ['увидимся', 'see you'],
    ['как тебя зовут', 'what is your name'],
    ['меня зовут', 'my name is'],
    ['сколько это стоит', 'how much does it cost'],
    ['где находится вокзал', 'where is the train station'],
    ['где туалет', 'where is the toilet'],
    ['я не понимаю', "i don't understand"],
    ['я не говорю по-английски', "i don't speak english"],
    ['вы говорите по-русски', 'do you speak russian'],
    ['помогите', 'help'],
    ['я голоден', "i'm hungry"],
    ['я хочу пить', "i'm thirsty"],
    ['я устал', "i'm tired"],
    ['я тебя люблю', 'i love you'],
    ['я люблю тебя', 'i love you'],
    ['что это', 'what is this'],
    ['почему', 'why'],
    ['когда', 'when'],
    ['где', 'where'],
    ['кто', 'who'],
    ['как', 'how'],
    ['да', 'yes'],
    ['нет', 'no'],
    ['может быть', 'maybe'],
    ['конечно', 'of course'],
    ['хорошо', 'okay'],
    ['плохо', 'bad'],
    ['сегодня', 'today'],
    ['завтра', 'tomorrow'],
    ['вчера', 'yesterday'],
    ['сейчас', 'now'],
    ['всегда', 'always'],
    ['никогда', 'never'],
    ['друг', 'friend'],
    ['любовь', 'love'],
    ['мир', 'world'],
    ['работа', 'work'],
    ['дом', 'home'],
    ['кофе', 'coffee'],
    ['чай', 'tea'],
    ['вода', 'water'],
    ['хлеб', 'bread'],
    ['яблоко', 'apple'],
    ['кошка', 'cat'],
    ['собака', 'dog'],
    ['книга', 'book'],
    ['фильм', 'movie'],
    ['музыка', 'music'],
    ['город', 'city'],
    ['страна', 'country'],
    ['россия', 'russia'],
    ['англия', 'england'],
    ['лондон', 'london'],
    ['москва', 'moscow'],
    ['я хочу учиться', 'i want to study'],
    ['я хочу работать', 'i want to work'],
    ['я хочу спать', 'i want to sleep'],
    ['я учу английский', 'i am learning english'],
    ['мне нужно', 'i need'],
    ['мне нравится', 'i like'],
    ['я думаю', 'i think'],
    ['я знаю', 'i know'],
    ['я', 'i'],
    ['ты', 'you'],
    ['он', 'he'],
    ['она', 'she'],
    ['мы', 'we'],
    ['они', 'they'],
    ['хочу', 'want'],
    ['хочешь', 'want'],
    ['может', 'can'],
    ['могу', 'can'],
    ['надо', 'need'],
    ['учиться', 'to study'],
    ['учить', 'to learn'],
    ['работать', 'to work'],
    ['жить', 'to live'],
    ['говорить', 'to speak'],
    ['читать', 'to read'],
    ['писать', 'to write'],
    ['думать', 'to think'],
    ['знать', 'to know'],
    ['понимать', 'to understand'],
    ['любить', 'to love'],
    ['делать', 'to do'],
    ['идти', 'to go'],
    ['ехать', 'to go'],
    ['есть', 'to eat'],
    ['пить', 'to drink'],
    ['спать', 'to sleep'],
    ['время', 'time'],
    ['деньги', 'money'],
    ['семья', 'family'],
    ['дети', 'children'],
    ['учёба', 'study'],
    ['учеба', 'study'],
    ['английский', 'english'],
    ['учусь', 'study'],
    ['сохраняет', 'saves'],
    ['сохранить', 'save'],
    ['сохранил', 'saved'],
    ['приложение', 'application'],
    ['сотрудничество', 'collaboration'],
    ['синхронизация', 'synchronization'],
    ['распределённые', 'distributed'],
    ['распределенные', 'distributed'],
    ['команды', 'teams'],
    ['в реальном времени', 'real-time'],
    ['поддерживает', 'supports'],
    ['я не знаю', "i don't know"],
    ['я не уверен', "i'm not sure"],
    ['мне нужна помощь', 'i need help'],
    ['я хочу есть', 'i want to eat'],
    ['я плохо себя чувствую', 'i feel bad'],
    ['это слишком дорого', 'it is too expensive'],
    ['сколько времени', 'what time is it'],
    ['давай встретимся', "let's meet"],
    ['я опоздаю', 'i will be late'],
    ['можно счёт', 'the bill please'],
    ['повторите пожалуйста', 'please repeat'],
    ['как добраться до центра', 'how to get to the center'],
    ['где ближайшее кафе', 'where is the nearest cafe'],
    ['мне нужно в аэропорт', 'i need to go to the airport'],
    ['я учусь программировать', 'i am learning programming'],
    ['я не понимаю по-английски', "i don't understand english"],
    ['извините за опоздание', 'sorry for being late'],
    ['увидимся завтра', 'see you tomorrow'],
    ['откуда ты', 'where are you from'],
    ['я из россии', 'i am from russia'],
    ['сколько тебе лет', 'how old are you'],
    ['где ты живёшь', 'where do you live'],
    ['где ты живешь', 'where do you live'],
    ['я работаю программистом', 'i work as a programmer'],
    ['я учусь в университете', 'i study at the university'],
    ['что ты делаешь', 'what are you doing'],
    ['я читаю книгу', 'i am reading a book'],
    ['я хочу пить', 'i am thirsty'],
    ['я плохо говорю по-английски', "i don't speak english well"],
    ['я не уверен', 'i am not sure'],
    ['у меня болит голова', 'i have a headache'],
    ['я не люблю чай', "i don't like tea"],
    ['какая сегодня погода', 'what is the weather today'],
    ['сегодня холодно', 'it is cold today'],
    ['завтра будет дождь', 'it will rain tomorrow'],
    ['сейчас три часа', "it is three o'clock"],
    ['я устал', 'i am tired'],
    ['мне грустно', 'i am sad'],
    ['здравствуйте как дела', 'hello how are you'],
    ['извините я опоздал', 'sorry i am late'],
    ['до завтра', 'see you tomorrow'],
    ['откуда вы', 'where are you from'],
    ['сколько вам лет', 'how old are you'],
    ['где вы живёте', 'where do you live'],
    ['я живу в москве', 'i live in moscow'],
    ['счёт пожалуйста', 'the bill please'],
    ['говорите медленнее', 'speak slower'],
    ['давай встретимся завтра', 'let us meet tomorrow'],
    ['я опоздаю на десять минут', 'i will be late for ten minutes'],
    ['у меня болит голова', 'i have a headache'],
    ['я люблю кофе', 'i love coffee'],
    ['какая сегодня погода', 'what is the weather today'],
    ['сегодня холодно', 'it is cold today'],
    ['завтра будет дождь', 'it will rain tomorrow'],
    ['сейчас три часа', "it is three o'clock"],
    ['сейчас три часа', 'it is three o clock'],
    ['я плохо говорю по-английски', "i don't speak english well"],
    ['я плохо говорю по-английски', 'i do not speak english well'],
    ['я не люблю чай', "i don't like tea"],
    ['я не люблю чай', 'i do not like tea'],
    ['у меня', 'i have'],
    ['я не люблю', "i don't like"],
    ['я люблю', 'i love'],
    ['я хочу', 'i want'],
    ['я работаю', 'i work'],
    ['я учусь', 'i study'],
    ['мне холодно', 'i am cold'],
    ['мне жарко', 'i am hot'],
    ['мне страшно', 'i am scared'],
    ['сколько стоит', 'how much does it cost'],
    ['как добраться', 'how to get'],
    ['где находится', 'where is']
  ];

  // Технический текст: фразы длиннее словарных, чтобы не получать
  // «лук ободрал» вместо onion skinning и «Окна» вместо Windows.
  const TECH_PHRASES = [
    ['artcraft is the ide for interactive ai image and video creation', 'ArtCraft — это IDE для интерактивного создания изображений и видео с помощью ИИ'],
    ['compose in 2d, stage scenes in 3d, and choose the models that fit your work', 'Компонуйте в 2D, выстраивайте сцены в 3D и выбирайте модели, подходящие для вашей работы'],
    ['turn prompting into crafting with visual tools for precise, repeatable results', 'Превратите промптинг в ремесло с визуальными инструментами для точных и воспроизводимых результатов'],
    ['interactive ai image and video creation', 'интерактивное создание изображений и видео с помощью ИИ'],
    ['image and video creation', 'создание изображений и видео'],
    ['stage scenes in 3d', 'выстраивайте сцены в 3D'],
    ['choose the models that fit your work', 'выбирайте модели, подходящие для вашей работы'],
    ['turn prompting into crafting', 'превратите промптинг в ремесло'],
    ['precise, repeatable results', 'точные и воспроизводимые результаты'],
    ['repeatable results', 'воспроизводимые результаты'],
    ['visual tools', 'визуальные инструменты'],
    ['compose in 2d', 'компонуйте в 2D'],
    ['interactive ai', 'интерактивный ИИ'],
    ['video creation', 'создание видео'],
    ['image creation', 'создание изображений'],
    ['ai image', 'изображение с ИИ'],
    ['prompting', 'промптинг'],
    ['crafting', 'ремесло'],
    ['models', 'модели'],
    ['scenes', 'сцены'],
    ['a native 2d vector animation editor', 'нативный 2D-редактор векторной анимации'],
    ['with timeline, layers, keyframes, classic and shape tweens, onion skinning, and an egui stage', 'с таймлайном, слоями, ключевыми кадрами, классической анимацией и анимацией формы, калькированием и сценой на egui'],
    ['it runs natively on macos, windows, linux and freebsd', 'работает нативно на macOS, Windows, Linux и FreeBSD'],
    ['and in the browser via webassembly', 'и в браузере через WebAssembly'],
    ['built by the artcraft team', 'создано командой ArtCraft'],
    ['2d vector animation editor', '2D-редактор векторной анимации'],
    ['classic and shape tweens', 'классическая анимация и анимация формы'],
    ['onion skinning', 'калькирование'],
    ['runs natively on', 'работает нативно на'],
    ['in the browser', 'в браузере'],
    ['via webassembly', 'через WebAssembly'],
    ['the artcraft team', 'команда ArtCraft'],
    ['vector animation', 'векторная анимация'],
    ['animation editor', 'редактор анимации'],
    ['egui stage', 'сцена egui'],
    ['keyframes', 'ключевые кадры'],
    ['timeline', 'таймлайн'],
    ['browser', 'браузер'],
    ['native', 'нативный'],
    ['editor', 'редактор'],
    ['animation', 'анимация'],
    ['layers', 'слои'],
    ['team', 'команда'],
    ['with', 'с'],
    ['and', 'и']
  ];

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function translateRemainingEnglish(text) {
    const PROTECTED = /^(macos|windows|linux|freebsd|webassembly|artcraft|egui|api|ide|http|https|sql|json|html|css|js|python)$/i;
    const ARTICLES = /^(a|an|the)$/i;
    const tokens = String(text || '').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*|[^A-Za-z0-9]+/g) || [];
    const unknown = [];

    const translated = tokens.map(token => {
      if (!/^[A-Za-z0-9]/.test(token)) return token;
      if (/^[0-9]+[A-Za-z]+$/.test(token)) return token;
      if (ARTICLES.test(token)) return ' ';
      if (PROTECTED.test(token)) return token;

      const value = lookupWord(token, 'en-ru');
      if (!value) {
        unknown.push(token);
        return token;
      }

      return capitalize(token, value);
    });

    return {
      text: translated.join('').replace(/\s+/g, ' ').trim(),
      unknown: Array.from(new Set(unknown))
    };
  }

  function translateTechnicalText(source) {
    let text = String(source || '');
    let changed = false;

    for (const [en, ru] of TECH_PHRASES) {
      const pattern = new RegExp(escapeRegExp(en).replace(/\s+/g, '\\s+'), 'gi');
      if (!pattern.test(text)) continue;
      text = text.replace(pattern, ru);
      changed = true;
    }

    if (!changed) return null;

    // Всё, что не покрыто техническими фразами, переводим обычным словарём.
    const remainder = translateRemainingEnglish(text);
    return {
      text: remainder.text,
      unknown: remainder.unknown
    };
  }

  let ready = false;
  let ruToEn = null;
  let enToRu = null;
  let ruDict = null;
  let enDict = null;
  let ruStem = null;
  let enStem = null;

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/['’]/g, '')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stemRu(word) {
    for (const ending of RU_ENDINGS) {
      if (word.length > ending.length + 2 && word.endsWith(ending)) {
        return word.slice(0, -ending.length);
      }
    }
    return word;
  }

  function stemEn(word) {
    for (const ending of EN_ENDINGS) {
      if (word.length > ending.length + 2 && word.endsWith(ending)) {
        return word.slice(0, -ending.length);
      }
    }
    return word;
  }

  function addStem(map, key, value) {
    const stem = key.includes(' ') ? key : (RU_WORD.test(key) ? stemRu(key) : stemEn(key));
    if (!stem || stem === key) return;
    if (!map.has(stem)) map.set(stem, value);
  }

  function build() {
    if (ready) return;
    ready = true;

    if (!DATA) return;

    ruToEn = new Map();
    enToRu = new Map();
    ruDict = new Map();
    enDict = new Map();
    ruStem = new Map();
    enStem = new Map();

    for (const pair of DATA.pairs || []) {
      const ru = normalize(pair[0]);
      const en = normalize(pair[1]);
      if (!ru || !en) continue;
      if (!ruToEn.has(ru)) ruToEn.set(ru, en);
      if (!enToRu.has(en)) enToRu.set(en, ru);
    }

    for (const row of DATA.ruEn || []) {
      const key = normalize(row[0]);
      const value = String(row[1] || '').replace(/\|/g, '|').trim();
      if (!key || !value) continue;
      ruDict.set(key, value.split('|')[0]);
      addStem(ruStem, key, value.split('|')[0]);
    }

    for (const row of DATA.enRu || []) {
      const key = normalize(row[0]);
      const value = String(row[1] || '').replace(/\|/g, '|').trim();
      if (!key || !value) continue;
      enDict.set(key, value.split('|')[0]);
      addStem(enStem, key, value.split('|')[0]);
    }

    for (const row of PHRASE_OVERRIDE) {
      const ruKey = normalize(row[0]);
      const enKey = normalize(row[1]);
      if (!ruKey || !enKey) continue;
      const ruText = String(row[0]);
      const enText = String(row[1]);
      ruToEn.set(ruKey, enText);
      enToRu.set(enKey, ruText);
      if (!ruKey.includes(' ') && !enKey.includes(' ')) {
        ruDict.set(ruKey, enText);
        enDict.set(enKey, ruText);
        addStem(ruStem, ruKey, enText);
        addStem(enStem, enKey, ruText);
      }
    }

    for (const row of PHRASE_VARIANTS) {
      const key = normalize(row[0]);
      if (key) enToRu.set(key, row[1]);
    }

    for (const row of EN_SENTENCE_PATTERNS) {
      const key = normalize(row[0]);
      if (key) enToRu.set(key, row[1]);
    }
  }

  function sentenceCase(text, direction) {
    let result = String(text || '').trim();
    if (!result) return result;
    result = result[0].toUpperCase() + result.slice(1);
    if (direction === 'ru-en') result = result.replace(/\bi\b/g, 'I');
    return result;
  }

  function capitalize(source, translated) {
    if (!source || !translated) return translated;
    if (source[0] !== source[0].toUpperCase()) return translated;
    return translated[0].toUpperCase() + translated.slice(1);
  }

  function lookupWord(word, direction) {
    const lower = word.toLowerCase().replace(/ё/g, 'е');
    const dict = direction === 'ru-en' ? ruDict : enDict;
    const stems = direction === 'ru-en' ? ruStem : enStem;

    if (!dict) return null;
    if (dict.has(lower)) return dict.get(lower);

    const stem = direction === 'ru-en' ? stemRu(lower) : stemEn(lower);
    if (stems.has(stem)) return stems.get(stem);

    // Английские фразовые глаголы и сокращения: «don't» → «do not».
    if (lower.includes("'")) {
      const parts = lower.split("'");
      if (parts.length === 2 && parts[1] === 't' && dict.has(parts[0])) {
        return 'не ' + dict.get(parts[0]);
      }
    }

    return null;
  }

  function translateToken(token, direction, unknown) {
    if (!RU_WORD.test(token) && !EN_WORD.test(token)) return { text: token, word: false };

    // Английские артикли в русском не нужны.
    if (direction === 'en-ru' && /^(a|an|the)$/i.test(token)) return { text: '', word: false };

    const value = lookupWord(token, direction);
    if (!value) {
      unknown.push(token);
      return { text: token, word: true };
    }

    return { text: capitalize(token, value), word: true };
  }

  function translateRun(words, direction) {
    const map = direction === 'ru-en' ? ruToEn : enToRu;
    const result = [];
    const unknown = [];
    let index = 0;

    while (index < words.length) {
      let matched = false;

      // Ищем самую длинную фразу в параллельном словаре: «how are you»
      // должно переводиться целиком, а не пословно.
      for (let size = Math.min(6, words.length - index); size >= 2; size--) {
        const key = normalize(words.slice(index, index + size).join(' '));
        if (key && map && map.has(key)) {
          result.push(capitalize(words[index], map.get(key)));
          index += size;
          matched = true;
          break;
        }
      }

      if (matched) continue;

      const translated = translateToken(words[index], direction, unknown);
      result.push(translated.text);
      index++;
    }

    return { text: result.join(' '), unknown };
  }

  function translateWords(text, direction) {
    const tokens = String(text || '').match(/[A-Za-zА-Яа-яЁё]+(?:['’-][A-Za-zА-Яа-яЁё]+)*|[^\s]+/g) || [];
    const unknown = [];
    let result = '';
    let buffer = [];

    const append = (value, attach) => {
      if (!value) return;
      if (!result) result = value;
      else if (attach || /^[.,!?;:…»)\]]/.test(value)) result += value;
      else if (result.endsWith('«') || result.endsWith('(') || result.endsWith('[')) result += value;
      else result += ' ' + value;
    };

    const flush = () => {
      if (!buffer.length) return;
      const run = translateRun(buffer, direction);
      unknown.push(...run.unknown);
      append(run.text, false);
      buffer = [];
    };

    for (const token of tokens) {
      if (RU_WORD.test(token) || EN_WORD.test(token)) {
        buffer.push(token);
        continue;
      }

      if (/^[«"'(\[]+$/.test(token)) {
        flush();
        append(token, false);
        continue;
      }

      flush();
      append(token, true);
    }

    flush();

    return { text: result.replace(/\s+/g, ' ').trim(), unknown };
  }

  function splitClauses(text) {
    return String(text || '')
      .split(/(?<=[.!?…;:])\s+/)
      .map(part => part.trim())
      .filter(Boolean);
  }

  function translateText(text, direction) {
    build();

    const source = String(text || '').trim().replace(/^["«']+|["»']+$/g, '').trim();
    if (!source) return { text: '', unknown: [], exact: false, direction };

    const map = direction === 'ru-en' ? ruToEn : enToRu;
    const normalized = normalize(source);

    if (map && normalized && map.has(normalized)) {
      return {
        text: sentenceCase(capitalize(source, map.get(normalized)), direction),
        unknown: [],
        exact: true,
        direction
      };
    }

    // Длинный технический текст: сначала фразовый технический слой,
    // иначе пословный словарь даёт «лук ободрал» и «Окна».
    if (direction === 'en-ru' &&
        /(webassembly|keyframes|timeline|animation|editor|macos|linux|freebsd|vector|browser|egui|artcraft|tweens|application|software|platform|service|system|supports|collaboration|synchronization|distributed|teams|cloud|server|database|interface|api)/i.test(source)) {
      const technical = translateTechnicalText(source);
      if (technical && technical.text) {
        const normalizedText = technical.text
          .replace(/\s+/g, ' ')
          .replace(/(^|[.!?]\s+)([а-яё])/g, (match, prefix, letter) => prefix + letter.toUpperCase())
          .trim();

        return {
          text: normalizedText,
          unknown: technical.unknown,
          exact: false,
          direction,
          technical: true
        };
      }
    }

    // Пунктуация и несколько предложений: пробуем перевести каждое.
    const clauses = splitClauses(source);
    if (clauses.length > 1) {
      const translated = clauses.map(clause => {
        const key = normalize(clause);
        if (map && key && map.has(key)) {
          return capitalize(clause, map.get(key));
        }
        return translateWords(clause, direction).text;
      });

      return {
        text: sentenceCase(translated.join(' ').replace(/\s+([.,!?;:…])/g, '$1'), direction),
        unknown: [],
        exact: false,
        direction
      };
    }

    const result = translateWords(source, direction);
    return {
      text: sentenceCase(result.text, direction),
      unknown: Array.from(new Set(result.unknown)),
      exact: false,
      direction
    };
  }

  function detectDirection(text, hint) {
    const lower = String(hint || text || '').toLowerCase();

    if (/на\s+англ|по-англ|to\s+english|английск/.test(lower)) return 'ru-en';
    if (/на\s+русск|по-русск|to\s+russian|русск/.test(lower)) return 'en-ru';

    const cyrillic = (String(text).match(/[а-яё]/gi) || []).length;
    const latin = (String(text).match(/[a-z]/gi) || []).length;
    return cyrillic >= latin ? 'ru-en' : 'en-ru';
  }

  const PATTERNS = [
    /^(?:переведи(?:те)?|перевод|translate)\s+(?:на\s+|to\s+)?(английск[а-яё]*|русск[а-яё]*|english|russian)\s*(?:язык[а-яё]*)?\s*[:\-—]?\s*([\s\S]*)$/i,
    /^(?:переведи(?:те)?|перевод|translate)\s*[:\-—]\s*([\s\S]*)$/i,
    /^(?:как\s+(?:будет|сказать|перевести))\s*(?:на\s+|по-)?(английск[а-яё]*|русск[а-яё]*|english|russian)\s*[:\-—]?\s*([\s\S]+)$/i,
    /^(?:на\s+|по-)(английск[а-яё]*|русск[а-яё]*|english|russian)\s*[:\-—]\s*([\s\S]+)$/i
  ];

  function parse(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    // «переведи hello на русский» — язык стоит после текста.
    const tail = text.match(/^(?:переведи(?:те)?|translate)\s+(.+?)\s+(?:на|to)\s+(английск[а-яё]*|русск[а-яё]*|english|russian)\s*$/i);
    if (tail) {
      const body = tail[1].trim().replace(/^["«']+|["»']+$/g, '').trim();
      return body
        ? { direction: detectDirection(body, tail[2]), text: body }
        : { direction: detectDirection('', tail[2]), text: '', help: true };
    }

    // «переведи: hello» — без языка, направление по алфавиту.
    const colon = text.match(/^(?:переведи(?:те)?|перевод|translate)\s*[:\-—]\s*([\s\S]*)$/i);
    if (colon) {
      const body = colon[1].trim().replace(/^["«']+|["»']+$/g, '').trim();
      return body
        ? { direction: detectDirection(body, ''), text: body }
        : { direction: detectDirection('', ''), text: '', help: true };
    }

    for (const pattern of PATTERNS) {
      const match = text.match(pattern);
      if (!match) continue;

      const hint = match[1] || '';
      const body = (match[2] || '').trim().replace(/^["«']+|["»']+$/g, '').trim();
      if (!body) return { direction: detectDirection('', hint), text: '', help: true };
      return { direction: detectDirection(body, hint), text: body };
    }

    // «переведи Hello» без языка и двоеточия: направление по алфавиту.
    const bare = text.match(/^(?:переведи(?:те)?|translate)\s+(?!на\s|to\s)([\s\S]+)$/i);
    if (bare) {
      const body = bare[1].trim().replace(/^["«']+|["»']+$/g, '').trim();

      // «переведи 20 градусов в фаренгейты» — это конвертер единиц,
      // а не перевод. Не перехватываем такие запросы.
      if (/^[\d.,-]+\s*(?:градус[а-яё]*\s*)?[a-zа-я]+\s*(?:в|->|→)\s*(?:градус[а-яё]*\s*)?[a-zа-я]+$/i.test(body)) {
        return null;
      }

      if (body) return { direction: detectDirection(body, ''), text: body };
    }

    return null;
  }

  function isRequest(raw) {
    const text = String(raw || '').trim();
    if (!text) return false;
    return !!parse(text);
  }

  function translate(raw) {
    const parsed = parse(raw);

    if (!parsed) {
      return {
        text: 'Формат: «переведи на английский: привет» или «переведи на русский: hello».',
        direction: null,
        exact: false,
        unknown: []
      };
    }

    if (parsed.help || !parsed.text) {
      return {
        text: 'Что перевести? Пример: «переведи на английский: я люблю кофе».',
        direction: parsed.direction,
        exact: false,
        unknown: []
      };
    }

    const result = translateText(parsed.text, parsed.direction);
    const sourceLabel = parsed.direction === 'ru-en' ? '🇷🇺 → 🇬🇧' : '🇬🇧 → 🇷🇺';
    const lines = [`${sourceLabel} ${result.text}`];

    if (!result.exact) {
      lines.push('');
      lines.push(result.unknown.length
        ? `Черновой перевод по словарю. Не найдено: ${result.unknown.slice(0, 8).join(', ')}.`
        : 'Черновой перевод по фразе/словарю.');
    }

    return {
      text: lines.join('\n'),
      direction: parsed.direction,
      exact: result.exact,
      unknown: result.unknown
    };
  }

  function help() {
    return [
      'Переводчик RU ⇄ EN (офлайн, без сети):',
      '• «переведи на английский: привет, как дела?»',
      '• «переведи на русский: I love coffee»',
      '• «как будет по-английски: спасибо»',
      '• «translate to Russian: good morning»',
      '',
      'Это словарно-фразовый перевод: короткие фразы берутся из Tatoeba,',
      'сложные предложения переводятся пословно и могут быть неточными.'
    ].join('\n');
  }

  global.BotTranslate = {
    translate,
    translateText,
    parse,
    isRequest,
    detectDirection,
    help,
    isReady: () => !!(DATA && DATA.pairs && DATA.pairs.length)
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotTranslate;
  }
})(typeof window !== 'undefined' ? window : globalThis);
