/* =========================================================================
   websearch.js — поиск фактов в интернете без LLM.

   Работает только по двум сценариям:
   1) явная просьба: «найди в интернете…», «погугли…», «поищи в сети…»;
   2) явный фактический вопрос: «кто такой…», «что такое…», «расскажи о…».

   Приветствия, бытовые фразы и болтовня поиск не запускают.
   Основной источник — Wikipedia API (CORS: origin=*), для криптовалют —
   CoinGecko. Ответ всегда короткий и с указанием источника.
   ========================================================================= */

(function (global) {
  'use strict';

  const WIKI_API = 'https://ru.wikipedia.org/w/api.php';
  const WIKI_SUMMARY = 'https://ru.wikipedia.org/api/rest_v1/page/summary/';
  const WIKI_API_EN = 'https://en.wikipedia.org/w/api.php';
  const WIKI_SUMMARY_EN = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
  const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price';
  const WTTR = 'https://wttr.in/';
  const EXCHANGE = 'https://open.er-api.com/v6/latest/';
  const TIMEOUT_MS = 9000;
  const MAX_ANSWER = 720;

  // Валюты для «курса доллара», «евро к рублю» и сводки «курс валют».
  const CURRENCIES = {
    USD: { code: 'USD', label: 'доллар США', short: 'доллар', names: ['доллар', 'доллары', 'долларов', 'usd', 'бакс', 'баксов'] },
    EUR: { code: 'EUR', label: 'евро', short: 'евро', names: ['евро', 'eur'] },
    RUB: { code: 'RUB', label: 'российский рубль', short: 'рубль', names: ['рубль', 'рубля', 'рублей', 'руб', 'rub', '₽'] },
    CNY: { code: 'CNY', label: 'китайский юань', short: 'юань', names: ['юань', 'юаня', 'юаней', 'cny', 'женьминьби'] },
    GBP: { code: 'GBP', label: 'британский фунт', short: 'фунт', names: ['фунт', 'фунта', 'фунтов', 'gbp', 'стерлинг'] },
    JPY: { code: 'JPY', label: 'японская йена', short: 'йена', names: ['йена', 'йены', 'иена', 'иены', 'jpy'] },
    KZT: { code: 'KZT', label: 'казахстанский тенге', short: 'тенге', names: ['тенге', 'kzt'] },
    UAH: { code: 'UAH', label: 'украинская гривна', short: 'гривна', names: ['гривна', 'гривны', 'гривен', 'uah'] },
    TRY: { code: 'TRY', label: 'турецкая лира', short: 'лира', names: ['лира', 'лиры', 'лир', 'try'] },
    CHF: { code: 'CHF', label: 'швейцарский франк', short: 'франк', names: ['франк', 'франка', 'франков', 'chf'] },
    PLN: { code: 'PLN', label: 'польский злотый', short: 'злотый', names: ['злотый', 'злотых', 'pln'] }
  };

  const WEATHER_WORDS = {
    'sunny': 'солнечно',
    'clear': 'ясно',
    'partly cloudy': 'переменная облачность',
    'cloudy': 'облачно',
    'overcast': 'пасмурно',
    'mist': 'туман',
    'fog': 'туман',
    'freezing fog': 'ледяной туман',
    'patchy rain possible': 'местами возможен дождь',
    'patchy rain nearby': 'местами дождь',
    'light drizzle': 'лёгкая морось',
    'drizzle': 'морось',
    'light rain': 'небольшой дождь',
    'moderate rain': 'умеренный дождь',
    'heavy rain': 'сильный дождь',
    'patchy snow possible': 'местами возможен снег',
    'light snow': 'небольшой снег',
    'moderate snow': 'умеренный снег',
    'heavy snow': 'сильный снег',
    'blizzard': 'метель',
    'sleet': 'мокрый снег',
    'freezing drizzle': 'ледяная морось',
    'freezing rain': 'ледяной дождь',
    'thundery outbreaks possible': 'возможны грозы',
    'thunderstorm': 'гроза',
    'patchy light rain': 'местами небольшой дождь',
    'patchy light snow': 'местами небольшой снег',
    'light rain shower': 'небольшой ливень',
    'moderate or heavy rain shower': 'умеренный или сильный ливень',
    'torrential rain shower': 'сильный ливень'
  };

  const CRYPTO = {
    bitcoin: { id: 'bitcoin', label: 'Биткоин', names: ['биткоин', 'биткойн', 'bitcoin', 'btc'] },
    ethereum: { id: 'ethereum', label: 'Эфириум', names: ['эфириум', 'эфир', 'ethereum', 'eth'] },
    solana: { id: 'solana', label: 'Solana', names: ['solana', 'солана'] },
    dogecoin: { id: 'dogecoin', label: 'Dogecoin', names: ['dogecoin', 'доджкоин', 'догикоин'] }
  };

  const GREETINGS = /^(привет|здравств|доброе утро|добрый день|добрый вечер|хай|салют|ку|йо|пока|до свидания|спасибо|как дела|как ты|что нового)(?:\s|$)/i;

  const NON_TARGETS = new Set([
    'себе', 'себя', 'меня', 'тебя', 'нас', 'вас', 'этом', 'это', 'том', 'нём', 'нем',
    'ней', 'них', 'всё', 'все', 'что-то', 'что-нибудь', 'нибудь', 'подробнее', 'дальше'
  ]);

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[«»"“”„]/g, '')
      .replace(/[^a-zа-я0-9\s\-]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanQuery(text) {
    let query = String(text || '').trim();

    query = query
      .replace(/^(пожалуйста|будь добр|будь любезна|можешь|не мог бы|не могла бы)\s+/i, '')
      .replace(/^(найди(?:те)?|поищи(?:те)?|поискать|загугли(?:те)?|погугли(?:те)?|поиск|узнай(?:те)?|ищи(?:те)?)\s+/i, '')
      .replace(/(?:^|\s)(в интернете|в сети|в вебе|онлайн|в гугле|в википедии|в энциклопедии|из интернета)(?=\s|$)/gi, ' ')
      .replace(/^(информацию|информация|данные|сведения)\s+(о|об|про)\s+/i, '')
      .replace(/^(о|об|обо|про)\s+/i, '')
      .replace(/^сколько\s+(?:стоит|стоят)\s+/i, '')
      .replace(/^(?:в\s+каком\s+году|какого\s+года|каким\s+годом)\s+/i, '')
      .replace(/^чем\s+отлича(?:ется|ются)\s+/i, '')
      .replace(/^кто\s+(?:написал|написала|написали|создал|создала|создали|изобр[её]л|изобрела|изобрели|придумал|придумала|придумали|основал|основала|основали|построил|построила|построили)\s+/i, '')
      .replace(/^(?:какая|какой|каково)\s+(?=столица)/i, '')
      .replace(/^(что такое|что значит|что означает|кто такой|кто такая|кто такие|кто таков|что известно о|что известно про|что ты знаешь о|что ты знаешь про|расскажи(?:те)?(?: мне)?(?: о| об| про)?|биография|чем известен|чем знаменит|где находится|сколько лет)\s+/i, '')
      .replace(/[?!.,;:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return query;
  }

  /* --------------------------- детекция ------------------------------ */

  function detectExplicit(raw) {
    const norm = normalize(raw);
    if (!norm || norm.length < 3) return null;
    if (GREETINGS.test(norm)) return null;

    const verb = /(найди|найдите|поищи|поищите|поискать|загугли|загуглите|погугли|погуглите|ищи|ищите|узнай|узнайте)/;
    const net = /(в интернете|в сети|в вебе|онлайн|в гугле|в википедии|в энциклопедии|из интернета)/;
    const noun = /(информаци|данн|сведени|факт)/;

    const explicit = net.test(norm) && (verb.test(norm) || noun.test(norm));
    const bareVerb = /^(найди|найдите|поищи|поищите|загугли|загуглите|погугли|погуглите|узнай|узнайте)(?:\s|$)/.test(norm);

    if (!explicit && !bareVerb) return null;

    const query = cleanQuery(raw) || cleanQuery(norm);
    if (!query || query.length < 2) return null;

    return { type: 'explicit', query, raw: String(raw || '') };
  }

  function detectFactual(raw) {
    const norm = normalize(raw);
    if (!norm || norm.length < 5) return null;
    if (GREETINGS.test(norm)) return null;

    // «Как это связано с…» — это продолжение разговора, а не запрос
    // энциклопедической статьи.
    if (/^как\s+(?:это\s+)?(?:связан|относится|касается|влияет|сказывается|соотносится|сочетается)(?:\s|$)/.test(norm)) {
      return null;
    }

    const patterns = [
      /^расскажи(?:те)?(?:\s+мне)?\s+(?:о|об|обо|про)\s+(.+)$/,
      /^расскажи(?:те)?(?:\s+мне)?\s+(.+)$/,
      /^что\s+(?:такое|таков[аоы]?|значит|означает)\s+(.+)$/,
      /^кто\s+(?:такой|такая|такие|таков)\s+(.+)$/,
      /^что\s+(?:ты\s+знаешь|известно)\s+(?:о|об|про)\s+(.+)$/,
      /^(?:биография|чем\s+известен|чем\s+знаменит|где\s+находится)\s+(.+)$/,
      /^(?:какая|какой|каково)\s+столица\s+(.+)$/,
      /^столица\s+(.+)$/,
      /^кто\s+(?:написал|написала|создал|создала|изобр[её]л|изобрела|придумал|придумала|основал|основала|построил|построила)\s+(.+)$/,
      /^(?:сколько\s+стоит|сколько\s+стоят)\s+(.+)$/,
      /^(?:в\s+каком\s+году|какого\s+года)\s+(.+)$/,
      /^чем\s+отлича(?:ется|ются)\s+(.+)$/,
      /^(?:почему|отчего)\s+(.+)$/,
      /^зачем\s+(?:нужен|нужна|нужно|нужны)?\s*(.+)$/,
      /^как\s+(?:работает|работают|устроен[аоы]?|устроено|действует|действуют|происходит|происходят|образуется|получается|появляется|сделать|сделали|выбрать|понять|рассчитать)\s+(.+)$/,
      /^(.+?)\s*[-—:]\s*(?:это\s+)?кто\s+(?:такой|такая)$/
    ];

    let target = '';

    for (const pattern of patterns) {
      const match = norm.match(pattern);
      if (match && match[1]) {
        target = match[1].trim();
        break;
      }
    }

    if (!target) return null;

    // «расскажи о себе», «что ты знаешь обо мне» — не повод искать в сети.
    if (NON_TARGETS.has(target)) return null;
    if (/^(себе|себя|меня|тебя|тебе|нас|вас|ты|твой|твоя|твоё|твое|твои|этом|том|нём|нем|ней|них|сегодня|завтра)\b/.test(target)) return null;

    // Болтовня и развлекательные темы не должны уходить в энциклопедию.
    if (/^(что-нибудь|что-то|что нового|интересное|интересненькое|ничего|шутк|анекдот|загадк|цитат|афоризм|стих|песн|новост|факт|факты)/.test(target)) {
      return null;
    }

    // Для вопросов «почему / зачем / как работает» естественная фраза
    // целиком даёт лучший результат в Википедии, чем обрубок из названия:
    // «почему небо голубое» → «Диффузное излучение неба», а не фильм
    // «Голубое небо».
    const isWhyHow = /^(?:почему|отчего|зачем|как\s+(?:работает|работают|устроен|устроена|устроено|действует|действуют|происходит|происходят|образуется|получается|появляется|сделать|сделали|выбрать|понять|рассчитать))(?:\s|$)/.test(norm);

    // Цена криптовалюты — это live-данные, а не статья. Фразу «сколько
    // стоит» сохраняем, иначе `lookup()` не поймёт, что нужен курс.
    const isCryptoPrice = /^(?:сколько\s+стоит|сколько\s+стоят|курс|цена)\s+/.test(norm) &&
      Object.values(CRYPTO).some(entry =>
        entry.names.some(name => new RegExp(`(?:^|\\s)${name}(?:\\s|$)`, 'i').test(norm))
      );

    const query = (isWhyHow || isCryptoPrice)
      ? norm
      : (cleanQuery(raw) || cleanQuery(target));
    if (!query || query.length < 2) return null;
    if (NON_TARGETS.has(query)) return null;

    return { type: 'factual', query, raw: String(raw || '') };
  }

  function detect(raw) {
    return detectExplicit(raw) || detectFactual(raw);
  }

  /* --------------------- живые данные: погода и курсы ---------------- */

  function detectWeather(raw) {
    const norm = normalize(raw);
    if (!norm) return null;

    const mentionsWeather = /(погод|прогноз|температур|градус|дожд|снег|ветер|мороз|жара|солнечн|облачн|зонт|слякот|гололёд|гололед)/.test(norm);
    if (!mentionsWeather) return null;

    // «Поговорим о погоде», «люблю дождь» — это болтовня, а не запрос данных.
    if (/(поговорим|поговорить|обсудим|обсудить|расскажи о погоде|люблю|нравится|не люблю|мечтаю|скучаю)/.test(norm)) {
      return null;
    }

    // «Что я говорил про погоду» — вопрос к памяти, а не новый прогноз.
    if (/^(?:что|о\s+ч[её]м)\s+я\s+(?:говорил|рассказывал|спрашивал|упоминал|болтал)/.test(norm)) {
      return null;
    }

    const looksInformational =
      /(?:как(?:ая|ой|ое|ие)?|что|сколько|будет(?:\s+ли)?|прогноз|температура|градус|узнай|скажи|покажи)[^,.!?]*?(?:погод|прогноз|температур|градус|дожд|снег|ветер|мороз|жара|тепло|холодно)/.test(norm) ||
      /(?:погод|прогноз|дожд|снег|температур|градус|ветер)[^,.!?]*?(?:сегодня|завтра|сейчас|днем|днём|утром|вечером|ночью|на\s+неделе)/.test(norm) ||
      /(?:погод|прогноз)[^,.!?]*?(?:^|\s)(?:в|во|для|по)\s+[a-zа-яё-]+/.test(norm) ||
      /^(?:погода|прогноз|погода\s+на\s+завтра|погода\s+сегодня)$/.test(norm);
    if (!looksInformational) return null;

    // «На улице дождь», «за окном холодно» — это реплика о своём состоянии,
    // а не запрос прогноза. Такие фразы оставляем обычному диалогу.
    if (/(?:на улице|за окном)\s+(?:сейчас\s+)?(?:дождь|снег|солнце|тепло|холодно|жара|мороз|облачно|пасмурно)/.test(norm) &&
        !/(как|что|сколько|будет|прогноз|температура|градус|погода)/.test(norm)) {
      return null;
    }

    let city = '';
    const cityPatterns = [
      /(?:погод[а-яё]*|прогноз(?:\s+погоды)?|температура|дождь|снег|ветер)[^,.!?]*?(?:^|\s)(?:в|во|для|по)\s+([a-zа-яё-]+(?:\s+[a-zа-яё-]+)?)/i,
      /(?:^|\s)в\s+([a-zа-яё-]+(?:\s+[a-zа-яё-]+)?)\s+(?:погод|прогноз|дожд|снег|температур|градус)/i,
      /(?:погода|прогноз)\s+([a-zа-яё-]+(?:\s+[a-zа-яё-]+)?)/i
    ];

    const cityStopWords = new Set([
      'сегодня', 'завтра', 'сейчас', 'на', 'улице', 'за', 'окном', 'днем', 'днём',
      'утром', 'вечером', 'ночью', 'погода', 'погоды', 'прогноз', 'будет', 'ли', 'в', 'во'
    ]);

    for (const pattern of cityPatterns) {
      const match = norm.match(pattern);
      if (!match || !match[1]) continue;
      city = match[1]
        .split(/\s+/)
        .filter(word => word && !cityStopWords.has(word))
        .join(' ')
        .trim();
      if (city) break;
    }

    return {
      type: 'weather',
      query: raw,
      city,
      raw: String(raw || '')
    };
  }

  function findCurrencies(norm) {
    const found = [];

    for (const entry of Object.values(CURRENCIES)) {
      let index = -1;
      for (const name of entry.names) {
        const at = norm.indexOf(name);
        if (at >= 0 && (index < 0 || at < index)) index = at;
      }
      if (index >= 0) found.push({ entry, index });
    }

    return found.sort((a, b) => a.index - b.index).map(item => item.entry);
  }

  function detectCurrency(raw) {
    const norm = normalize(raw);
    if (!norm) return null;

    // Вопрос к памяти не должен запускать живой курс.
    if (/^(?:что|о\s+ч[её]м)\s+я\s+(?:говорил|рассказывал|спрашивал|упоминал|болтал)/.test(norm)) {
      return null;
    }

    const asked = /(курс|валют|сколько\s+(?:стоит|будет|дают)|стоимость|переведи|перевести|конверт|обмен|в\s+рубл|к\s+рубл|рубл(?:ях|ей)?)/.test(norm);
    if (!asked) return null;

    const found = findCurrencies(norm);
    const summary = !found.length && /(курс\s+валют|валютн)/.test(norm);

    if (!found.length && !summary) return null;

    const base = found[0] || null;
    let target = found[1] || null;

    if (base && !target) {
      target = base.code === 'RUB' ? CURRENCIES.USD : CURRENCIES.RUB;
    }

    let amount = 1;
    const amountMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:тыс(?:яч)?\s*)?(?:доллар|долларов|евро|рубл|юан|фунт|йен|иен|тенге|гривн|лир|франк|злот|usd|eur|rub|cny|gbp|jpy|kzt|uah|try|chf|pln)/i);
    if (amountMatch) {
      amount = parseFloat(amountMatch[1].replace(',', '.'));
      if (!isFinite(amount) || amount <= 0) amount = 1;
    }

    return {
      type: 'currency',
      query: raw,
      base,
      target,
      amount,
      summary,
      raw: String(raw || '')
    };
  }

  function detectLive(raw) {
    return detectWeather(raw) || detectCurrency(raw);
  }

  /* --------------------------- сеть ---------------------------------- */

  async function fetchJSON(url, options, attempt) {
    if (typeof fetch !== 'function') return null;

    const tries = attempt || 0;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller && typeof setTimeout === 'function'
      ? setTimeout(() => controller.abort(), TIMEOUT_MS)
      : null;

    try {
      const response = await fetch(url, {
        ...(options || {}),
        signal: controller ? controller.signal : undefined,
        headers: { Accept: 'application/json', ...((options && options.headers) || {}) }
      });

      if (!response) return null;

      // Википедия ограничивает частоту запросов. Один повтор с учётом
      // Retry-After заметно снижает долю ложных «ничего не нашлось».
      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && tries < 1 && typeof setTimeout === 'function') {
          const header = Number(response.headers && response.headers.get
            ? response.headers.get('retry-after')
            : 0);
          const wait = Number.isFinite(header) && header > 0
            ? Math.min(header * 1000, 5000)
            : 1200;
          await new Promise(resolve => setTimeout(resolve, wait));
          return fetchJSON(url, options, tries + 1);
        }
        return null;
      }

      return await response.json();
    } catch (error) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function trimAnswer(text, limit) {
    let value = String(text || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\([^()]*слушать[^()]*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!value) return '';

    const max = limit || MAX_ANSWER;
    if (value.length <= max) return value;

    const cut = value.slice(0, max);
    const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (lastStop > max * 0.55) return cut.slice(0, lastStop + 1).trim();

    const lastSpace = cut.lastIndexOf(' ');
    return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim() + '…';
  }

  function normalizeTitle(title) {
    return String(title || '').replace(/\s+/g, ' ').trim();
  }

  /* ------------------------ криптовалюты ----------------------------- */

  function cryptoLookup(query) {
    const norm = normalize(query);
    if (!/(курс|цена|стоимость|сколько стоит|price)/.test(norm)) return null;

    const entry = Object.values(CRYPTO).find(item =>
      item.names.some(name => norm.includes(name))
    );

    if (!entry) return null;
    return entry;
  }

  async function lookupCrypto(entry) {
    const url = `${COINGECKO}?ids=${encodeURIComponent(entry.id)}&vs_currencies=usd,rub&include_last_updated_at=true`;
    const data = await fetchJSON(url);
    const row = data && data[entry.id];

    if (!row || typeof row.usd !== 'number') return null;

    const usd = row.usd.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const rub = typeof row.rub === 'number'
      ? row.rub.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
      : null;

    const updated = row.last_updated_at
      ? new Date(row.last_updated_at * 1000).toLocaleString('ru-RU')
      : '';

    return {
      ok: true,
      title: entry.label,
      text: `${entry.label}: $${usd}${rub ? ` (≈ ${rub} ₽)` : ''}.${updated ? ` Данные обновлены: ${updated}.` : ''} Курс меняется постоянно, так что это ориентир, а не гарантия.`,
      source: 'CoinGecko',
      url: 'https://www.coingecko.com/',
      kind: 'crypto'
    };
  }

  /* --------------------------- погода -------------------------------- */

  function translateWeather(description) {
    const key = String(description || '').toLowerCase().trim();
    if (WEATHER_WORDS[key]) return WEATHER_WORDS[key];
    if (/(thunder|storm)/.test(key)) return 'гроза';
    if (/(snow|blizzard|sleet)/.test(key)) return 'снег';
    if (/(rain|drizzle|shower)/.test(key)) return 'дождь';
    if (/(fog|mist)/.test(key)) return 'туман';
    if (/(cloud|overcast)/.test(key)) return 'облачно';
    if (/(sun|clear)/.test(key)) return 'ясно';
    return description || 'без уточнения';
  }

  function numberOrNull(value) {
    const number = Number(value);
    return isFinite(number) ? number : null;
  }

  function capitalize(text) {
    const value = String(text || '').trim();
    if (!value) return '';
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  async function lookupWeather(request) {
    const city = String(request && request.city || '').trim();
    const url = city
      ? `${WTTR}${encodeURIComponent(city)}?format=j1`
      : `${WTTR}?format=j1`;

    const data = await fetchJSON(url);
    const current = data && Array.isArray(data.current_condition) ? data.current_condition[0] : null;
    if (!current) {
      return {
        ok: false,
        error: city
          ? `Не удалось получить погоду для «${city}». Проверь название города.`
          : 'Не удалось определить город. Напиши, например: «погода в Москве».',
        query: request && request.raw
      };
    }

    const area = data.nearest_area && data.nearest_area[0];
    const areaName = area && area.areaName && area.areaName[0] ? area.areaName[0].value : city;
    const country = area && area.country && area.country[0] ? area.country[0].value : '';
    const place = [areaName, country].filter(Boolean).join(', ');
    const prefix = city ? `в ${capitalize(city)}` : `(${areaName || 'твой город'})`;
    const when = String(request && request.when || 'now');
    const days = Array.isArray(data.weather) ? data.weather : [];

    const dayLabel = day => {
      const date = day && day.date ? new Date(`${day.date}T12:00:00`) : null;
      return date && !Number.isNaN(date.getTime())
        ? date.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })
        : '';
    };

    const dayDescription = day => {
      const hourly = day && Array.isArray(day.hourly) ? day.hourly : [];
      const hour = hourly[4] || hourly[0];
      const raw = hour && hour.weatherDesc && hour.weatherDesc[0] && hour.weatherDesc[0].value;
      return translateWeather(raw);
    };

    const dayRain = day => {
      const hourly = day && Array.isArray(day.hourly) ? day.hourly : [];
      return hourly.reduce((max, hour) => Math.max(max, numberOrNull(hour.chanceofrain) || 0), 0);
    };

    if (when === 'week') {
      const parts = [`Прогноз для ${place}:`];
      for (const [index, day] of days.slice(0, 7).entries()) {
        const high = numberOrNull(day.maxtempC);
        const low = numberOrNull(day.mintempC);
        const label = index === 0 ? 'сегодня' : index === 1 ? 'завтра' : dayLabel(day);
        const range = high !== null && low !== null ? `от ${Math.round(low)} до ${Math.round(high)} °C` : '';
        const rain = dayRain(day);
        parts.push(`${label}: ${dayDescription(day)}, ${range}${rain >= 40 ? `, дождь до ${rain}%` : ''}.`);
      }
      if (days.length < 7) {
        parts.push('Сервис отдаёт прогноз только на ближайшие дни; на более длинный срок проверь позже.');
      }
      return {
        ok: true,
        title: `Погода на неделю: ${place}`,
        text: parts.join(' '),
        source: 'wttr.in',
        url: `https://wttr.in/${encodeURIComponent(city || '')}`,
        kind: 'weather'
      };
    }

    if (when === 'tomorrow' || when === 'dayafter') {
      const index = when === 'tomorrow' ? 1 : 2;
      const day = days[index];
      if (!day) {
        return { ok: false, error: 'Прогноз на этот день пока недоступен.', query: request && request.raw };
      }
      const high = numberOrNull(day.maxtempC);
      const low = numberOrNull(day.mintempC);
      const rain = dayRain(day);
      const label = when === 'tomorrow' ? 'Завтра' : 'Послезавтра';
      return {
        ok: true,
        title: `${label}: ${place}`,
        text: `${label} ${prefix}: ${dayDescription(day)}, от ${Math.round(low)} до ${Math.round(high)} °C.` +
          (rain >= 40 ? ` Вероятность дождя до ${rain}%.` : '') +
          ' Прогноз обновляется автоматически, перед выходом лучше проверить ещё раз.',
        source: 'wttr.in',
        url: `https://wttr.in/${encodeURIComponent(city || '')}`,
        kind: 'weather'
      };
    }

    const temp = numberOrNull(current.temp_C);
    const feels = numberOrNull(current.FeelsLikeC);
    const humidity = numberOrNull(current.humidity);
    const wind = numberOrNull(current.windspeedKmph);
    const description = translateWeather(current.weatherDesc && current.weatherDesc[0] && current.weatherDesc[0].value);

    const parts = [];
    parts.push(`Сейчас ${prefix}: ${description}, ${temp !== null ? Math.round(temp) + ' °C' : 'температура неизвестна'}.`);
    if (feels !== null && temp !== null && Math.abs(feels - temp) >= 2) {
      parts.push(`Ощущается как ${Math.round(feels)} °C.`);
    }
    if (humidity !== null) parts.push(`Влажность ${Math.round(humidity)}%.`);
    if (wind !== null) parts.push(`Ветер около ${Math.round(wind)} км/ч.`);

    if (days[0]) {
      const today = days[0];
      const high = numberOrNull(today.maxtempC);
      const low = numberOrNull(today.mintempC);
      if (high !== null && low !== null) {
        parts.push(`Сегодня от ${Math.round(low)} до ${Math.round(high)} °C.`);
      }

      const hourly = Array.isArray(today.hourly) ? today.hourly : [];
      let rainChance = 0;
      let snowChance = 0;
      for (const hour of hourly) {
        rainChance = Math.max(rainChance, numberOrNull(hour.chanceofrain) || 0);
        snowChance = Math.max(snowChance, numberOrNull(hour.chanceofsnow) || 0);
      }
      if (rainChance >= 40) parts.push(`Вероятность дождя до ${rainChance}%.`);
      if (snowChance >= 40) parts.push(`Вероятность снега до ${snowChance}%.`);
    }

    if (days[1]) {
      const tomorrow = days[1];
      const high = numberOrNull(tomorrow.maxtempC);
      const low = numberOrNull(tomorrow.mintempC);
      if (high !== null && low !== null) {
        parts.push(`Завтра ожидается от ${Math.round(low)} до ${Math.round(high)} °C.`);
      }
    }

    parts.push('Прогноз обновляется автоматически, поэтому перед выходом лучше проверить ещё раз.');

    return {
      ok: true,
      title: `Погода: ${place}`,
      text: parts.join(' '),
      source: 'wttr.in',
      url: `https://wttr.in/${encodeURIComponent(city || '')}`,
      kind: 'weather'
    };
  }

  /* --------------------------- курсы валют --------------------------- */

  const CURRENCY_SIGNS = {
    RUB: '₽', USD: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: '¥',
    KZT: '₸', UAH: '₴', TRY: '₺', CHF: '₣', PLN: 'zł'
  };

  function formatMoney(value) {
    if (!isFinite(value)) return '—';
    return Number(value).toLocaleString('ru-RU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: value >= 100 ? 2 : 4
    });
  }

  const CURRENCY_FORMS = {
    USD: ['доллар', 'доллара', 'долларов'],
    EUR: ['евро', 'евро', 'евро'],
    RUB: ['рубль', 'рубля', 'рублей'],
    CNY: ['юань', 'юаня', 'юаней'],
    GBP: ['фунт', 'фунта', 'фунтов'],
    JPY: ['йена', 'йены', 'йен'],
    KZT: ['тенге', 'тенге', 'тенге'],
    UAH: ['гривна', 'гривны', 'гривен'],
    TRY: ['лира', 'лиры', 'лир'],
    CHF: ['франк', 'франка', 'франков'],
    PLN: ['злотый', 'злотых', 'злотых']
  };

  function pluralForm(number, forms) {
    const value = Math.abs(Math.round(Number(number) || 0)) % 100;
    const last = value % 10;

    if (value >= 11 && value <= 14) return forms[2];
    if (last === 1) return forms[0];
    if (last >= 2 && last <= 4) return forms[1];
    return forms[2];
  }

  function amountLabel(base, amount) {
    const forms = CURRENCY_FORMS[base.code] || [base.short, base.short, base.short];
    return `${Number(amount).toLocaleString('ru-RU')} ${pluralForm(amount, forms)}`;
  }

  function currencyLine(base, target, rate, amount) {
    const sign = CURRENCY_SIGNS[target.code] || target.code;
    const sum = rate * amount;
    const left = amount === 1
      ? `1 ${base.short}`
      : amountLabel(base, amount);

    return `${left} ≈ ${formatMoney(sum)} ${sign} (${target.code})`;
  }

  async function lookupCurrency(request) {
    const data = await fetchJSON(`${EXCHANGE}USD`);
    const rates = data && data.rates;

    if (!rates || data.result !== 'success') {
      return {
        ok: false,
        error: 'Сервис курсов валют сейчас недоступен. Попробуй чуть позже.',
        query: request && request.raw
      };
    }

    const updated = data.time_last_update_utc
      ? new Date(data.time_last_update_utc).toLocaleString('ru-RU')
      : '';

    if (request.summary) {
      const codes = ['USD', 'EUR', 'CNY', 'GBP'];
      const lines = [];

      for (const code of codes) {
        if (!rates[code]) continue;
        const rub = rates.RUB / rates[code];
        lines.push(`${code}: ${formatMoney(rub)} ₽`);
      }

      return {
        ok: true,
        title: 'Курс валют к рублю',
        text: `Курсы к рублю: ${lines.join('; ')}.${updated ? ` Данные на ${updated}.` : ''} Курс меняется постоянно, это ориентир, а не гарантия.`,
        source: 'open.er-api.com',
        url: 'https://open.er-api.com/',
        kind: 'currency'
      };
    }

    const base = request.base;
    const target = request.target;

    if (!base || !target || !rates[base.code] || !rates[target.code]) {
      return {
        ok: false,
        error: 'Не удалось распознать валютную пару. Напиши, например: «курс доллара» или «евро к рублю».',
        query: request && request.raw
      };
    }

    const rate = rates[target.code] / rates[base.code];
    if (!isFinite(rate) || rate <= 0) {
      return { ok: false, error: 'Не удалось посчитать курс.', query: request && request.raw };
    }

    const amount = request.amount && request.amount > 0 ? request.amount : 1;
    const line = currencyLine(base, target, rate, amount);
    const unit = amount === 1 ? `1 ${base.short}` : amountLabel(base, amount);

    return {
      ok: true,
      title: `Курс: ${base.label} → ${target.label}`,
      text: `${line}.${updated ? ` Данные на ${updated}.` : ''} Курс меняется постоянно, так что это ориентир, а не гарантия.`,
      source: 'open.er-api.com',
      url: 'https://open.er-api.com/',
      kind: 'currency',
      rate,
      pair: `${base.code}/${target.code}`,
      amount: unit
    };
  }

  /* --------------------------- Wikipedia ----------------------------- */

  function wikiTokens(text) {
    return normalize(text).split(' ').filter(token => token.length >= 2);
  }

  // Служебные слова вопросов: они не помогают найти статью и только
  // размывают совпадение («кто написал войну и мир» → «война», «мир»).
  const WIKI_STOPWORDS = new Set([
    'кто', 'что', 'такое', 'такой', 'такая', 'такие', 'таков', 'это', 'чем', 'чём',
    'как', 'какой', 'какая', 'какое', 'какие', 'где', 'когда', 'почему', 'зачем',
    'сколько', 'откуда', 'чей', 'чья', 'чьё', 'чьи',
    'написал', 'написала', 'написали', 'создал', 'создала', 'создали',
    'изобрёл', 'изобрел', 'изобрела', 'изобрели', 'придумал', 'придумала', 'придумали',
    'основал', 'основала', 'основали', 'построил', 'построила', 'построили',
    'является', 'являются', 'был', 'была', 'было', 'были', 'есть',
    'этот', 'эта', 'эти', 'про', 'об', 'обо', 'о', 'и', 'в', 'во', 'на', 'с', 'со',
    'от', 'до', 'по', 'из', 'за', 'для', 'к', 'ко', 'у', 'же', 'ли', 'не', 'а', 'но', 'или',
    'мне', 'тебе', 'тебя', 'меня', 'нам', 'вам', 'его', 'её', 'ее', 'их',
    'ты', 'вы', 'я', 'мы', 'они', 'он', 'она', 'оно',
    'расскажи', 'расскажите', 'скажи', 'скажите', 'покажи', 'покажите',
    'знаешь', 'знаете', 'известно', 'информация', 'данные'
  ]);

  // Грубая, но устойчивая нормализация русских окончаний. Нужна, чтобы
  // «войну» и «война», «франции» и «Франция» считались одним словом.
  const WIKI_ENDINGS = [
    'иями', 'ями', 'ами', 'ов', 'ев', 'ий', 'ый', 'ой', 'ей', 'ая', 'ое', 'ые', 'ие',
    'ую', 'юю', 'ым', 'им', 'ом', 'ем', 'ах', 'ях', 'ам', 'ям', 'ии', 'ия', 'ию',
    'ье', 'ья', 'ьи', 'а', 'я', 'о', 'е', 'у', 'ю', 'ы', 'и', 'ь'
  ];

  function wikiStem(token) {
    let word = String(token || '').toLowerCase().replace(/ё/g, 'е');
    if (word.length <= 3) return word;

    for (const ending of WIKI_ENDINGS) {
      if (word.length - ending.length >= 3 && word.endsWith(ending)) {
        word = word.slice(0, word.length - ending.length);
        break;
      }
    }

    // «рассеивание» и «рассеяние» — одно и то же слово по смыслу.
    word = word.replace(/иван$/, 'ян');

    return word;
  }

  function wikiContentTokens(text) {
    const result = [];

    for (const token of wikiTokens(text)) {
      if (WIKI_STOPWORDS.has(token)) continue;
      const stem = wikiStem(token);
      if (stem.length < 2 || WIKI_STOPWORDS.has(stem)) continue;
      result.push(stem);
    }

    return result;
  }

  // Проверяет, встречаются ли все слова запроса рядом друг с другом
  // («столица … Франции»), а не просто в разных абзацах.
  function wikiPhraseNear(text, tokens, windowSize) {
    if (!tokens.length) return false;

    const stems = String(text || '').split(/\s+/).map(wikiStem);

    for (let index = 0; index < stems.length; index += 1) {
      if (stems[index] !== tokens[0]) continue;

      const window = new Set(stems.slice(index, index + windowSize));
      if (tokens.every(token => window.has(token))) return true;
    }

    return false;
  }

  function wikiRelevance(query, title, snippet) {
    const queryTokens = wikiContentTokens(query);
    const titleTokens = wikiContentTokens(title);
    if (!queryTokens.length) return 0;

    const uniqueQuery = Array.from(new Set(queryTokens));
    const titleSet = new Set(titleTokens);

    let titleHits = 0;
    for (const token of uniqueQuery) {
      if (titleSet.has(token)) {
        titleHits += 1;
      } else if (token.length >= 3 && titleTokens.some(item => item.length >= 3 && (item.startsWith(token) || token.startsWith(item)))) {
        titleHits += 0.6;
      }
    }

    const snippetNorm = normalize(snippet);
    const snippetSet = new Set(wikiContentTokens(snippet));

    let snippetHits = 0;
    for (const token of uniqueQuery) {
      if (snippetSet.has(token)) {
        snippetHits += 1;
      } else if (token.length >= 3 && snippetNorm.includes(token)) {
        snippetHits += 0.6;
      }
    }

    let score = (titleHits / uniqueQuery.length) * 16 +
      (snippetHits / uniqueQuery.length) * 14;

    // Фразовое совпадение в сниппете — самый сильный сигнал для вопросов
    // вида «столица Франции»: в заголовке «Париж» слов запроса нет.
    if (uniqueQuery.length >= 2) {
      if (snippetNorm.includes(uniqueQuery.join(' '))) score += 10;
      else if (wikiPhraseNear(snippetNorm, uniqueQuery, 7)) score += 7;
    }

    const exactQuery = normalize(query);
    const exactTitle = normalize(title);
    const sortedQuery = [...uniqueQuery].sort().join(' ');
    const sortedTitle = [...new Set(titleTokens)].sort().join(' ');

    if (exactTitle === exactQuery) score += 30;
    else if (sortedTitle && sortedTitle === sortedQuery) score += 18;
    else if (exactTitle.startsWith(exactQuery + ' ') || exactTitle.startsWith(exactQuery + '(')) score += 10;
    else if (exactQuery.startsWith(exactTitle + ' ') && exactTitle.length >= 4) score += 5;

    if (/значени|список|термин|неоднознач/.test(exactTitle)) score -= 10;
    // Уточнения в скобках («Война и мир (телесериал, 2016)») обычно не
    // та статья, которую ищут.
    if (/\(/.test(exactTitle)) score -= 3;

    // Фильмы, песни и книги не должны отвечать на вопросы о явлениях:
    // «почему небо голубое» — не фильм «Голубое небо».
    const asksMedia = /(фильм|кино|сериал|альбом|песн|книг|роман|игр|актер|актёр)/.test(normalize(query));
    if (!asksMedia) {
      if (/(фильм|кинофильм|телесериал|сериал|альбом|песня|сингл|роман|повесть|видеоигр)/.test(snippetNorm)) {
        score -= 14;
      }
      if (/\((?:фильм|альбом|песня|сериал|книга|роман|игра|телесериал)/.test(exactTitle)) {
        score -= 10;
      }
    }

    score -= Math.abs(titleTokens.length - uniqueQuery.length) * 0.3;

    return score;
  }

  // Неоднозначные аббревиатуры: поиск по ним выдаёт десяток разных статей,
  // поэтому для самых частых случаев фиксируем основной смысл.
  const ACRONYMS = {
    'ооп': 'Объектно-ориентированное программирование',
    'ии': 'Искусственный интеллект',
    'бд': 'База данных',
    'ос': 'Операционная система',
    'api': 'API'
  };

  async function wikiPrefixTitle(query, lang) {
    const api = lang === 'en' ? WIKI_API_EN : WIKI_API;
    const params = new URLSearchParams({
      action: 'query',
      list: 'prefixsearch',
      pssearch: query,
      pslimit: '8',
      psnamespace: '0',
      format: 'json',
      origin: '*'
    });

    const data = await fetchJSON(`${api}?${params.toString()}`);
    const list = data && data.query && data.query.prefixsearch;
    if (!Array.isArray(list) || !list.length) return null;

    const exact = normalize(query);
    let best = null;
    let bestScore = -Infinity;

    for (const item of list) {
      const title = normalizeTitle(item.title);
      const titleNorm = normalize(title);

      let score = 0;
      if (titleNorm === exact) score += 50;
      else if (titleNorm.startsWith(exact)) score += 20;
      else if (exact.startsWith(titleNorm)) score += 8;
      if (/\(/.test(title)) score -= 5;
      score -= Math.abs(title.length - exact.length) * 0.1;

      if (score > bestScore) {
        bestScore = score;
        best = title;
      }
    }

    return bestScore >= 8 ? best : null;
  }

  async function wikiSearch(query, lang) {
    const api = lang === 'en' ? WIKI_API_EN : WIKI_API;
    const params = new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: '8',
      srnamespace: '0',
      format: 'json',
      origin: '*'
    });

    const data = await fetchJSON(`${api}?${params.toString()}`);
    const list = data && data.query && data.query.search;

    if (!Array.isArray(list) || !list.length) return [];

    return list
      .map(item => ({
        title: normalizeTitle(item.title),
        snippet: item.snippet || '',
        score: wikiRelevance(query, item.title, item.snippet)
      }))
      .filter(item => item.title && item.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  async function wikiSummary(title, lang) {
    const base = lang === 'en' ? WIKI_SUMMARY_EN : WIKI_SUMMARY;
    const url = `${base}${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`;
    const data = await fetchJSON(url);

    if (!data) return null;
    if (data.type && data.type.toLowerCase().includes('disambiguation')) return null;

    const extract = trimAnswer(data.extract || data.description || '');
    if (!extract || extract.length < 30) return null;

    return {
      ok: true,
      title: normalizeTitle(data.title || title),
      text: extract,
      source: lang === 'en' ? 'Википедия (EN)' : 'Википедия',
      url: data.content_urls && data.content_urls.desktop
        ? data.content_urls.desktop.page
        : `${lang === 'en' ? 'https://en.wikipedia.org' : 'https://ru.wikipedia.org'}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      kind: 'wikipedia'
    };
  }

  async function wikiExtract(title, lang) {
    const api = lang === 'en' ? WIKI_API_EN : WIKI_API;
    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      titles: title,
      format: 'json',
      origin: '*'
    });

    const data = await fetchJSON(`${api}?${params.toString()}`);
    const pages = data && data.query && data.query.pages;
    if (!pages) return null;

    for (const page of Object.values(pages)) {
      const extract = trimAnswer(page && page.extract);
      if (!extract || extract.length < 30) continue;

      return {
        ok: true,
        title: normalizeTitle(page.title || title),
        text: extract,
        source: lang === 'en' ? 'Википедия (EN)' : 'Википедия',
        url: `${lang === 'en' ? 'https://en.wikipedia.org' : 'https://ru.wikipedia.org'}/wiki/${encodeURIComponent(String(page.title || title).replace(/ /g, '_'))}`,
        kind: 'wikipedia'
      };
    }

    return null;
  }

  // Несколько вводных абзацев одним запросом: так мы не упираемся
  // в лимит запросов при переранжировании кандидатов.
  async function wikiExtracts(titles, lang) {
    if (!Array.isArray(titles) || !titles.length) return [];

    const api = lang === 'en' ? WIKI_API_EN : WIKI_API;
    const params = new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      titles: titles.join('|'),
      format: 'json',
      origin: '*'
    });

    const data = await fetchJSON(`${api}?${params.toString()}`);
    const pages = data && data.query && data.query.pages;
    if (!pages) return [];

    const domain = lang === 'en' ? 'https://en.wikipedia.org' : 'https://ru.wikipedia.org';
    const result = [];

    for (const page of Object.values(pages)) {
      const text = trimAnswer(page && page.extract);
      if (!text || text.length < 30) continue;

      const title = normalizeTitle(page.title || '');
      if (!title) continue;

      result.push({
        ok: true,
        title,
        text,
        source: lang === 'en' ? 'Википедия (EN)' : 'Википедия',
        url: `${domain}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
        kind: 'wikipedia'
      });
    }

    return result;
  }

  // Поиск и вводные абзацы одним запросом: MediaWiki отдаёт и кандидатов,
  // и их тексты. Это и точнее, и в разы меньше запросов к API.
  async function wikiSearchArticles(query, lang, limit) {
    const api = lang === 'en' ? WIKI_API_EN : WIKI_API;
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: String(limit || 5),
      gsrnamespace: '0',
      prop: 'extracts',
      exintro: '1',
      explaintext: '1',
      redirects: '1',
      format: 'json',
      origin: '*'
    });

    const data = await fetchJSON(`${api}?${params.toString()}`);
    const pages = data && data.query && data.query.pages;
    if (!pages) return [];

    const domain = lang === 'en' ? 'https://en.wikipedia.org' : 'https://ru.wikipedia.org';
    const result = [];

    for (const page of Object.values(pages)) {
      const text = trimAnswer(page && page.extract);
      if (!text || text.length < 30) continue;

      const title = normalizeTitle(page.title || '');
      if (!title) continue;

      result.push({
        ok: true,
        title,
        text,
        source: lang === 'en' ? 'Википедия (EN)' : 'Википедия',
        url: `${domain}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
        kind: 'wikipedia',
        relevance: wikiRelevance(query, title, text),
        order: Number.isFinite(page.index) ? page.index : 99
      });
    }

    // Порядок поиска Википедии — основной сигнал: он учитывает ссылки,
    // авторитетность и точную фразу. Наши правила лишь опускают вниз
    // статьи без смыслового совпадения (фильмы, песни, случайные люди).
    result.sort((a, b) => {
      const aWeak = a.relevance <= 3 ? 1 : 0;
      const bWeak = b.relevance <= 3 ? 1 : 0;
      if (aWeak !== bWeak) return aWeak - bWeak;
      if (a.order !== b.order) return a.order - b.order;
      return b.relevance - a.relevance;
    });

    return result;
  }

  async function wikipediaLookup(query) {
    // 1) Неоднозначные аббревиатуры — сразу к нужной статье.
    const acronym = ACRONYMS[normalize(query)];
    if (acronym) {
      const summary = await wikiSummary(acronym, 'ru');
      if (summary) return summary;
      const extract = await wikiExtract(acronym, 'ru');
      if (extract) return extract;
    }

    // 2) Основной путь: один запрос отдаёт кандидатов и их первые абзацы.
    //    Ранжируем по смыслу абзаца, а не по короткому сниппету.
    const articles = await wikiSearchArticles(query, 'ru', 5);

    if (articles.length) {
      const top = articles[0];
      if (top.relevance >= 8) return top;

      // Слабый результат — пробуем точное название статьи.
      const prefixed = await wikiPrefixTitle(query, 'ru');
      if (prefixed) {
        const exact = await wikiExtracts([prefixed], 'ru');
        if (exact.length) return exact[0];
      }

      return top;
    }

    // 3) Прямой заход по названию, если поиск ничего не дал.
    const direct = await wikiExtracts([query], 'ru');
    if (direct.length) return direct[0];

    // 4) Для тем, которых нет в русской Википедии, — английский вариант.
    const english = await wikiSearchArticles(query, 'en', 4);
    if (english.length) return english[0];

    return null;
  }

  /* --------------------------- публичный API ------------------------- */

  async function lookup(query, options) {
    const clean = cleanQuery(query);
    const live = detectLive(query) || detectLive(clean);

    if (live && live.type === 'weather') {
      const city = String((options && options.city) || live.city || '').trim();
      const when = (options && options.when) || live.when || 'now';
      return lookupWeather({ ...live, city, when });
    }

    if (live && live.type === 'currency') {
      return lookupCurrency(live);
    }

    if (!clean || clean.length < 2) {
      return { ok: false, error: 'Пустой поисковый запрос.', query: clean };
    }

    // Курс криптовалюты проверяем и по исходной фразе: «сколько стоит
    // биткоин» после cleanQuery теряет ценовой маркер.
    const crypto = cryptoLookup(query) || cryptoLookup(clean);
    if (crypto) {
      const price = await lookupCrypto(crypto);
      if (price) return price;
    }

    const wiki = await wikipediaLookup(clean);

    if (wiki) {
      return { ...wiki, query: clean };
    }

    return {
      ok: false,
      error: 'Ничего надёжного найти не удалось.',
      query: clean
    };
  }

  function format(result) {
    if (!result || !result.ok) {
      return `Не смог найти чистый ответ${result && result.query ? ` по запросу «${result.query}»` : ''}. Попробуй переформулировать или уточнить название.`;
    }

    const source = result.source ? `\n\nИсточник: ${result.source}` : '';
    const url = result.url ? ` — ${result.url}` : '';
    return `${result.text}${source}${url}`;
  }

  global.BotWebSearch = {
    detect,
    detectExplicit,
    detectFactual,
    detectLive,
    detectWeather,
    detectCurrency,
    lookup,
    format,
    cleanQuery,
    normalize
  };
})(typeof window !== 'undefined' ? window : globalThis);
