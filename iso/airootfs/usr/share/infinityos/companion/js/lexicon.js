/* =========================================================================
   lexicon.js — категоризированный лексикон русского языка
   Идея: бот не «знает» словарь целиком, но знает смысловые группы.
   Каждое слово раскладывается по категориям, а из базовых слов
   алгоритмически образуются падежи, числа, времена и роды (morph.js).
   Это даёт десятки тысяч словоформ и понимание темы без LLM.
   ========================================================================= */

(function (global) {
  'use strict';

  const morph = global.BotMorph;

  const CATEGORIES = {
    greeting: ['привет', 'здравствуй', 'здравствуйте', 'здорово', 'салют', 'приветик', 'добрый', 'доброе', 'утро', 'день', 'вечер', 'встреча', 'рад', 'рада', 'знакомство'],
    farewell: ['пока', 'прощай', 'прощайте', 'до', 'свидания', 'встречи', 'увидимся', 'бывай', 'ночь', 'спокойной', 'отбой'],
    politeness: ['спасибо', 'благодарю', 'пожалуйста', 'извини', 'извините', 'прости', 'простите', 'извинение', 'благодарность', 'вежливость'],
    emotion_positive: ['радость', 'счастье', 'восторг', 'удовольствие', 'веселье', 'улыбка', 'смех', 'воодушевление', 'гордость', 'надежда', 'вдохновение', 'любовь', 'нежность', 'благодать', 'кайф'],
    emotion_negative: ['грусть', 'печаль', 'тоска', 'скука', 'обида', 'разочарование', 'горе', 'боль', 'страдание', 'вина', 'стыд', 'зависть', 'ревность', 'одиночество', 'пустота'],
    emotion_anxious: ['тревога', 'страх', 'паника', 'волнение', 'стресс', 'нервы', 'беспокойство', 'сомнение', 'неуверенность', 'опасение', 'напряжение'],
    emotion_tired: ['усталость', 'устал', 'устала', 'выгорание', 'сонливость', 'лень', 'апатия', 'истощение', 'перегрузка', 'отдых', 'перерыв'],
    emotion_angry: ['злость', 'гнев', 'ярость', 'раздражение', 'бешенство', 'негодование', 'возмущение', 'агрессия', 'ненависть', 'досада'],
    thinking: ['думать', 'мысль', 'идея', 'размышлять', 'понимать', 'знать', 'помнить', 'забывать', 'решать', 'анализировать', 'сравнивать', 'логика', 'разум', 'мозг', 'внимание', 'память'],
    communication: ['говорить', 'сказать', 'рассказывать', 'спрашивать', 'отвечать', 'общаться', 'болтать', 'слушать', 'слышать', 'писать', 'читать', 'обсуждать', 'спор', 'диалог', 'разговор', 'слово', 'фраза', 'вопрос', 'ответ'],
    action: ['делать', 'работать', 'создавать', 'строить', 'менять', 'искать', 'находить', 'пробовать', 'начинать', 'заканчивать', 'помогать', 'учиться', 'играть', 'гулять', 'отдыхать', 'готовить', 'убирать', 'покупать'],
    movement: ['идти', 'ехать', 'бежать', 'лететь', 'плыть', 'ходить', 'двигаться', 'возвращаться', 'приходить', 'уходить', 'путь', 'дорога', 'шаг', 'скорость'],
    food: ['еда', 'завтрак', 'обед', 'ужин', 'хлеб', 'сыр', 'мясо', 'рыба', 'суп', 'салат', 'каша', 'яйцо', 'картофель', 'овощ', 'фрукт', 'яблоко', 'банан', 'апельсин', 'пицца', 'паста', 'рис', 'борщ', 'блин', 'пирог', 'шоколад', 'мороженое', 'конфета', 'десерт', 'вкус', 'голод', 'аппетит'],
    drink: ['вода', 'чай', 'кофе', 'сок', 'молоко', 'кефир', 'лимонад', 'напиток', 'кружка', 'чашка', 'стакан', 'жажда'],
    cooking: ['готовить', 'варить', 'жарить', 'печь', 'рецепт', 'кухня', 'плита', 'духовка', 'кастрюля', 'сковорода', 'специя', 'соль', 'сахар', 'масло', 'соус'],
    animals: ['кот', 'кошка', 'собака', 'пёс', 'попугай', 'хомяк', 'рыба', 'черепаха', 'кролик', 'птица', 'животное', 'питомец', 'зверь', 'лошадь', 'корова', 'мышь', 'ёж', 'лиса', 'волк', 'медведь'],
    nature: ['природа', 'лес', 'река', 'море', 'океан', 'гора', 'поле', 'луг', 'озеро', 'небо', 'солнце', 'луна', 'звезда', 'облако', 'ветер', 'дождь', 'снег', 'гроза', 'радуга', 'трава', 'дерево', 'цветок', 'лист', 'земля'],
    weather: ['погода', 'дождь', 'снег', 'ветер', 'солнце', 'жара', 'холод', 'мороз', 'облако', 'туман', 'гроза', 'ливень', 'слякоть', 'температура', 'прогноз', 'климат'],
    seasons: ['весна', 'лето', 'осень', 'зима', 'сезон', 'январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
    time: ['время', 'час', 'минута', 'секунда', 'день', 'неделя', 'месяц', 'год', 'сегодня', 'вчера', 'завтра', 'утро', 'вечер', 'ночь', 'полдень', 'прошлое', 'будущее', 'сейчас', 'потом', 'рано', 'поздно'],
    family: ['семья', 'мама', 'папа', 'мать', 'отец', 'брат', 'сестра', 'бабушка', 'дедушка', 'сын', 'дочь', 'ребёнок', 'родитель', 'родственник', 'домочадец'],
    relationships: ['друг', 'подруга', 'дружба', 'любовь', 'отношения', 'пара', 'партнёр', 'знакомый', 'коллега', 'сосед', 'свидание', 'разлука', 'доверие', 'уважение', 'забота'],
    people: ['человек', 'люди', 'мужчина', 'женщина', 'девушка', 'парень', 'ребёнок', 'взрослый', 'подросток', 'старик', 'незнакомец', 'гость', 'герой', 'личность'],
    home: ['дом', 'квартира', 'комната', 'кухня', 'ванная', 'спальня', 'окно', 'дверь', 'стол', 'стул', 'диван', 'кровать', 'шкаф', 'уют', 'ремонт', 'мебель'],
    clothes: ['одежда', 'рубашка', 'футболка', 'куртка', 'пальто', 'брюки', 'джинсы', 'платье', 'юбка', 'обувь', 'кроссовки', 'шапка', 'шарф', 'перчатки', 'стиль', 'мода'],
    shopping: ['покупка', 'магазин', 'рынок', 'цена', 'скидка', 'деньги', 'кошелёк', 'карта', 'касса', 'чек', 'товар', 'одежда', 'продукт', 'заказ', 'доставка'],
    money: ['деньги', 'зарплата', 'доход', 'расход', 'бюджет', 'экономия', 'налог', 'кредит', 'долг', 'банк', 'счёт', 'копейка', 'рубль', 'валюта', 'стоимость'],
    work: ['работа', 'профессия', 'карьера', 'начальник', 'коллега', 'офис', 'задача', 'проект', 'встреча', 'собеседование', 'отпуск', 'зарплата', 'увольнение', 'бизнес', 'клиент', 'команда'],
    study: ['учёба', 'школа', 'университет', 'урок', 'лекция', 'экзамен', 'оценка', 'знание', 'предмет', 'домашнее', 'студент', 'учитель', 'преподаватель', 'курс', 'диплом'],
    tech: ['технология', 'компьютер', 'ноутбук', 'телефон', 'интернет', 'программа', 'код', 'алгоритм', 'робот', 'искусственный', 'интеллект', 'данные', 'сайт', 'приложение', 'система', 'память'],
    transport: ['транспорт', 'машина', 'автобус', 'поезд', 'метро', 'самолёт', 'велосипед', 'такси', 'дорога', 'пробка', 'остановка', 'билет', 'поездка', 'водитель', 'маршрут'],
    city: ['город', 'улица', 'площадь', 'парк', 'магазин', 'школа', 'больница', 'кафе', 'театр', 'музей', 'вокзал', 'центр', 'район', 'двор', 'набережная'],
    travel: ['путешествие', 'поездка', 'отпуск', 'тур', 'билет', 'чемодан', 'паспорт', 'отель', 'экскурсия', 'страна', 'столица', 'море', 'горы', 'приключение', 'впечатление'],
    health: ['здоровье', 'болезнь', 'врач', 'больница', 'лекарство', 'температура', 'боль', 'лечение', 'аптека', 'симптом', 'иммунитет', 'сон', 'питание', 'спорт', 'профилактика'],
    body: ['тело', 'голова', 'рука', 'нога', 'спина', 'живот', 'сердце', 'глаз', 'ухо', 'нос', 'рот', 'кожа', 'мышца', 'кость', 'дыхание'],
    sport: ['спорт', 'тренировка', 'зал', 'бег', 'плавание', 'футбол', 'баскетбол', 'йога', 'растяжка', 'мышца', 'форма', 'победа', 'соревнование', 'команда', 'мяч', 'велосипед'],
    art: ['искусство', 'картина', 'рисунок', 'живопись', 'скульптура', 'красота', 'творчество', 'выставка', 'музей', 'театр', 'спектакль', 'актёр', 'сцена', 'танец', 'фотография'],
    music: ['музыка', 'песня', 'мелодия', 'ритм', 'гитара', 'пианино', 'барабан', 'концерт', 'альбом', 'группа', 'исполнитель', 'жанр', 'рок', 'поп', 'джаз', 'классика', 'наушники'],
    film: ['фильм', 'кино', 'сериал', 'актёр', 'режиссёр', 'сюжет', 'герой', 'сцена', 'жанр', 'комедия', 'драма', 'боевик', 'фантастика', 'мультфильм', 'премьера'],
    books: ['книга', 'роман', 'рассказ', 'стих', 'поэзия', 'автор', 'писатель', 'герой', 'сюжет', 'страница', 'чтение', 'библиотека', 'жанр', 'фантастика', 'детектив'],
    games: ['игра', 'игрушка', 'настольная', 'шахматы', 'шашки', 'карты', 'пазл', 'уровень', 'правило', 'победа', 'соперник', 'геймер', 'консоль', 'компьютер', 'стратегия'],
    science: ['наука', 'физика', 'химия', 'биология', 'эксперимент', 'теория', 'гипотеза', 'исследование', 'открытие', 'учёный', 'закон', 'формула', 'атом', 'энергия', 'материя'],
    space: ['космос', 'планета', 'звезда', 'луна', 'солнце', 'галактика', 'вселенная', 'ракета', 'спутник', 'орбита', 'астрономия', 'телескоп', 'марс', 'сатурн', 'комета'],
    math: ['математика', 'число', 'цифра', 'счёт', 'формула', 'уравнение', 'задача', 'ответ', 'сумма', 'процент', 'дробь', 'геометрия', 'логика', 'график', 'функция'],
    language: ['язык', 'слово', 'буква', 'грамматика', 'перевод', 'предложение', 'текст', 'значение', 'речь', 'произношение', 'русский', 'английский', 'словарь', 'фраза', 'общение'],
    holiday: ['праздник', 'день', 'рождение', 'подарок', 'торт', 'гость', 'поздравление', 'новый', 'год', 'рождество', 'юбилей', 'вечеринка', 'веселье', 'шампанское', 'фейерверк'],
    weather_fake: ['погода', 'прогноз', 'облачно', 'ясно', 'тепло', 'прохладно', 'ветрено', 'дождливо', 'сухо', 'влажно'],
    qualities: ['хороший', 'плохой', 'добрый', 'злой', 'умный', 'глупый', 'красивый', 'сильный', 'слабый', 'быстрый', 'медленный', 'новый', 'старый', 'интересный', 'скучный', 'важный', 'простой', 'сложный', 'честный', 'смелый'],
    colors: ['цвет', 'красный', 'синий', 'зелёный', 'жёлтый', 'белый', 'чёрный', 'серый', 'розовый', 'фиолетовый', 'оранжевый', 'коричневый', 'голубой', 'бирюзовый', 'золотой'],
    numbers: ['число', 'ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'сто', 'тысяча', 'миллион', 'половина', 'пара'],
    question: ['что', 'кто', 'как', 'какой', 'какая', 'какие', 'где', 'когда', 'почему', 'зачем', 'чем', 'сколько', 'куда', 'откуда', 'чей'],
    particles: ['да', 'нет', 'не', 'ни', 'и', 'а', 'но', 'или', 'же', 'ли', 'бы', 'вот', 'ну', 'просто', 'очень', 'тоже', 'уже', 'ещё', 'всё', 'так']
  };

  // Подсказки: категория → темы, к которым она ближе всего.
  const INTENT_HINTS = {
    greeting: ['greeting', 'howareyou'],
    farewell: ['goodbye'],
    politeness: ['thanks', 'apology'],
    emotion_positive: ['mood_good', 'happy_news', 'laugh'],
    emotion_negative: ['mood_bad', 'sad_news', 'support_request'],
    emotion_anxious: ['mood_anxious', 'stress', 'support_request'],
    emotion_tired: ['mood_tired', 'sleep', 'stress'],
    emotion_angry: ['mood_angry', 'conflict'],
    thinking: ['self_esteem', 'goals', 'habit'],
    communication: ['bot_capabilities', 'language', 'about_me'],
    action: ['plans', 'bored', 'goals'],
    movement: ['transport', 'travel', 'sport'],
    food: ['food', 'breakfast', 'cooking', 'diet'],
    drink: ['coffee', 'tea', 'water'],
    cooking: ['cooking', 'breakfast', 'food'],
    animals: ['pet', 'cat', 'dog'],
    nature: ['nature', 'weather', 'seasons'],
    weather: ['weather', 'rain', 'heat'],
    seasons: ['seasons', 'winter', 'summer'],
    time: ['time', 'date', 'morning', 'evening'],
    family: ['family', 'parents', 'children'],
    relationships: ['friends', 'love', 'wedding'],
    people: ['friends', 'family', 'conflict'],
    home: ['home', 'evening', 'weekend'],
    clothes: ['shopping', 'style'],
    shopping: ['shopping', 'money', 'transport'],
    money: ['salary', 'work', 'shopping'],
    work: ['work', 'boss', 'colleagues', 'salary'],
    study: ['study', 'exam', 'language'],
    tech: ['programming', 'ai_topic', 'bot_capabilities'],
    transport: ['transport', 'traffic', 'travel'],
    city: ['transport', 'travel', 'weather'],
    travel: ['travel', 'vacation', 'transport'],
    health: ['health', 'sick', 'doctor'],
    body: ['health', 'headache', 'sport'],
    sport: ['sport', 'gym', 'running', 'football', 'basketball', 'swimming', 'cycling'],
    art: ['art', 'drawing', 'photography', 'theatre', 'museum'],
    music: ['music', 'music_listen', 'concert', 'singing'],
    film: ['movies', 'series'],
    books: ['books'],
    games: ['games', 'board_games', 'chess'],
    science: ['science', 'space', 'math'],
    space: ['space', 'science', 'funfact'],
    math: ['math', 'programming', 'science'],
    language: ['language', 'english', 'books'],
    holiday: ['holiday', 'birthday', 'new_year', 'gift'],
    qualities: ['self_esteem', 'compliment', 'opinion_ai'],
    colors: ['color', 'art'],
    numbers: ['math'],
    question: ['bot_capabilities'],
    particles: []
  };

  const NOUN_CATEGORIES = new Set([
    'greeting', 'farewell', 'politeness', 'emotion_positive', 'emotion_negative',
    'emotion_anxious', 'emotion_tired', 'emotion_angry', 'thinking', 'communication',
    'food', 'drink', 'cooking', 'animals', 'nature', 'weather', 'seasons', 'time',
    'family', 'relationships', 'people', 'home', 'clothes', 'shopping', 'money',
    'work', 'study', 'tech', 'transport', 'city', 'travel', 'health', 'body', 'sport',
    'art', 'music', 'film', 'books', 'games', 'science', 'space', 'math', 'language',
    'holiday', 'weather_fake', 'colors', 'numbers'
  ]);

  const VERB_CATEGORIES = new Set(['thinking', 'communication', 'action', 'movement', 'cooking']);

  const MOOD_GROUPS = {
    positive: ['emotion_positive', 'greeting', 'holiday', 'music', 'art'],
    negative: ['emotion_negative', 'emotion_angry', 'conflict'],
    anxious: ['emotion_anxious', 'stress'],
    tired: ['emotion_tired', 'sleep'],
    angry: ['emotion_angry', 'conflict']
  };

  const EXTRA_WORDS = {
    // Частые служебные и дискурсивные слова — помогают понимать интонацию.
    positive_markers: ['класс', 'супер', 'отлично', 'здорово', 'прекрасно', 'замечательно', 'круто', 'кайф', 'ура', 'нравится', 'люблю', 'рад', 'рада', 'счастлив', 'счастлива'],
    negative_markers: ['плохо', 'ужасно', 'грустно', 'тяжело', 'больно', 'обидно', 'скучно', 'противно', 'надоело', 'невыносимо', 'бесит', 'злит', 'страшно', 'тревожно'],
    tired_markers: ['устал', 'устала', 'вымотался', 'вымоталась', 'нет сил', 'выгорел', 'выгорела', 'хочу спать', 'сонный', 'сонная'],
    anxious_markers: ['тревога', 'тревожно', 'волнуюсь', 'боюсь', 'страшно', 'паника', 'нервничаю', 'переживаю', 'не могу успокоиться']
  };

  function clean(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9\s-]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stemLite(word) {
    return String(word || '')
      .toLowerCase()
      .replace(/(иями|ями|ами|ией|иях|ого|его|ому|ему|ыми|ими|ешь|ишь|ете|ите|ует|уют|ает|ают|ить|ать|ять|ться|тся|ов|ев|ах|ях|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ем|ом|ам|ям|ли|ла|ло|ют|ут|ат|ят|ть|ся|сь|а|я|ы|и|у|ю|е|о)$/, '');
  }

  const wordToCategories = new Map();
  const allForms = new Set();
  const categoryForms = new Map();

  function addForm(form, category) {
    const key = clean(form);
    if (!key || key.length < 2) return;
    allForms.add(key);
    if (!wordToCategories.has(key)) wordToCategories.set(key, new Set());
    wordToCategories.get(key).add(category);
    if (!categoryForms.has(category)) categoryForms.set(category, new Set());
    categoryForms.get(category).add(key);
  }

  function expand() {
    if (!morph) return;

    for (const [category, words] of Object.entries(CATEGORIES)) {
      for (const word of words) {
        addForm(word, category);

        if (word.includes(' ')) continue;

        if (NOUN_CATEGORIES.has(category)) {
          addForm(morph.pluralize(word), category);
          for (const c of morph.CASES) {
            addForm(morph.declineNoun(word, c), category);
            addForm(morph.pluralCase(word, c), category);
          }
        }

        if (VERB_CATEGORIES.has(category)) {
          for (const tense of ['наст', 'прош']) {
            for (let person = 1; person <= 3; person++) {
              addForm(morph.conjugate(word, { tense, person }), category);
            }
            addForm(morph.conjugate(word, { tense, person: 3, plural: true }), category);
          }
        }

        if (category === 'qualities' || category === 'colors') {
          for (const c of morph.CASES) {
            addForm(morph.agreeAdjective(word, 'человек', c), category);
            addForm(morph.agreeAdjective(word, 'история', c), category);
            addForm(morph.agreeAdjective(word, 'настроение', c), category);
          }
        }
      }
    }

    for (const [group, words] of Object.entries(EXTRA_WORDS)) {
      const category = group.replace('_markers', '');
      for (const word of words) {
        for (const part of word.split(' ')) addForm(part, category);
      }
    }
  }

  expand();

  /* ------------------------------------------------------------------
     Автоматически сгенерированный запас слов (lexicon-extra.js).
     Это готовые словоформы частотного списка: 18 000 слов. Они не
     склоняются повторно, но получают смысловые категории по корням.
     ------------------------------------------------------------------ */

  const EXTRA_CATEGORY_NAMES = new Set([
    'common_noun', 'common_verb', 'common_adj', 'common_adverb'
  ]);

  let extraWordCount = 0;

  function loadExtraWords() {
    const pack = global.BOT_LEXICON_EXTRA;
    if (!pack || typeof pack.data !== 'string') return;

    for (const line of pack.data.split('\n')) {
      if (!line) continue;
      const sep = line.indexOf(':');
      if (sep <= 0) continue;

      const word = line.slice(0, sep);
      const categories = line.slice(sep + 1).split('|').filter(Boolean);
      if (!word || !categories.length) continue;

      for (const category of categories) addForm(word, category);
      extraWordCount++;
    }
  }

  loadExtraWords();

  // Индекс стемов: поиск категорий за O(1), а не перебор всех словоформ.
  const stemIndex = new Map();

  function buildStemIndex() {
    stemIndex.clear();
    for (const [form, categories] of wordToCategories) {
      const stem = stemLite(form);
      if (!stem) continue;
      if (!stemIndex.has(stem)) stemIndex.set(stem, new Set());
      const bucket = stemIndex.get(stem);
      for (const category of categories) bucket.add(category);
    }
  }

  buildStemIndex();

  function categoriesOfWord(word) {
    const key = clean(word);
    if (!key) return [];

    const direct = wordToCategories.get(key);
    if (direct) return Array.from(direct);

    const stem = stemLite(key);
    if (!stem) return [];

    const bucket = stemIndex.get(stem);
    return bucket ? Array.from(bucket) : [];
  }

  const NEGATION_WORDS = new Set(['не', 'ни', 'нет', 'никогда', 'вовсе', 'совсем']);
  const INTENSIFIERS = new Set(['очень', 'слишком', 'крайне', 'ужасно', 'немного', 'слегка']);

  function analyze(text) {
    const tokens = clean(text).split(' ').filter(Boolean);
    const scores = new Map();
    const matched = [];

    let contentCount = 0;
    let knownCount = 0;

    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.length >= 3) contentCount++;

      const categories = categoriesOfWord(token);
      if (!categories.length) continue;

      if (token.length >= 3) knownCount++;
      matched.push({ token, index, categories });

      for (const category of categories) {
        scores.set(category, (scores.get(category) || 0) + 1);
      }
    }

    const ranked = Array.from(scores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([category, hits]) => ({ category, hits }));

    return {
      ranked,
      matched,
      tokenCount: tokens.length,
      contentCount,
      knownCount,
      knownRatio: contentCount ? knownCount / contentCount : 0
    };
  }

  function isNegated(tokens, index) {
    for (let back = 1; back <= 2; back++) {
      const previous = tokens[index - back];
      if (!previous) break;
      if (NEGATION_WORDS.has(previous)) return true;
    }
    return false;
  }

  function intensityAt(tokens, index) {
    let factor = 1;
    for (let back = 1; back <= 2; back++) {
      const previous = tokens[index - back];
      if (!previous) break;
      if (INTENSIFIERS.has(previous)) factor *= 1.5;
    }
    return factor;
  }

  function moodGroup(text) {
    const tokens = clean(text).split(' ').filter(Boolean);
    const analysis = analyze(text);

    const positive = new Set(['positive', 'emotion_positive']);
    const negative = new Set(['negative', 'emotion_negative']);
    const anxious = new Set(['anxious', 'emotion_anxious']);
    const tired = new Set(['tired', 'emotion_tired']);
    const angry = new Set(['angry', 'emotion_angry']);

    let scorePositive = 0;
    let scoreNegative = 0;
    let scoreAnxious = 0;
    let scoreTired = 0;
    let scoreAngry = 0;

    for (const item of analysis.matched) {
      const negated = isNegated(tokens, item.index);
      const factor = intensityAt(tokens, item.index);
      const sign = negated ? -1 : 1;

      for (const category of item.categories) {
        if (positive.has(category)) scorePositive += sign * factor;
        else if (negative.has(category)) scoreNegative += sign * factor;
        else if (anxious.has(category)) scoreAnxious += sign * factor;
        else if (tired.has(category)) scoreTired += sign * factor;
        else if (angry.has(category)) scoreAngry += sign * factor;
      }
    }

    if (scoreTired > 0 && scoreTired >= scoreAnxious && scoreTired >= scoreAngry) return 'tired';
    if (scoreAnxious > 0 && scoreAnxious >= scoreAngry) return 'anxious';
    if (scoreAngry > 0) return 'angry';
    if (scorePositive > 0 && scorePositive >= scoreNegative) return 'positive';
    if (scoreNegative > 0) return 'negative';
    return 'neutral';
  }

  function suggestIntents(category, availableIds) {
    const hints = INTENT_HINTS[category] || [];
    if (!availableIds) return hints;
    return hints.filter(id => availableIds.has(id));
  }

  function pickWord(category) {
    const words = CATEGORIES[category];
    if (!words || !words.length) return '';
    return words[Math.floor(Math.random() * words.length)];
  }

  function stats() {
    return {
      categories: Object.keys(CATEGORIES).length,
      baseWords: Object.values(CATEGORIES).reduce((sum, words) => sum + words.length, 0),
      extraWords: extraWordCount,
      totalWords: Object.values(CATEGORIES).reduce((sum, words) => sum + words.length, 0) + extraWordCount,
      forms: allForms.size,
      mappedForms: wordToCategories.size,
      stems: stemIndex.size
    };
  }

  const api = {
    CATEGORIES,
    INTENT_HINTS,
    MOOD_GROUPS,
    EXTRA_WORDS,
    EXTRA_CATEGORY_NAMES,
    allForms,
    wordToCategories,
    categoryForms,
    analyze,
    categoriesOfWord,
    moodGroup,
    suggestIntents,
    pickWord,
    stats,
    clean,
    stemLite,
    isKnownWord: (word) => categoriesOfWord(word).length > 0
  };

  global.BotLexicon = api;
})(typeof window !== 'undefined' ? window : globalThis);
