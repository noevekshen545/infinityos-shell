/* =========================================================================
   longform.js — слой длинных ответов без LLM.

   Бот обычно отвечает одной репликой. Этот слой собирает статью, письмо,
   сочинение, план или инструкцию из уже проверенных фактов бота.
   Он не выдумывает новые факты: если материала мало, честно говорит об этом.
   ========================================================================= */

(function (global) {
  'use strict';

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'этот', 'эта', 'эти', 'что',
    'чтобы', 'как', 'какой', 'какая', 'какое', 'какие', 'кто', 'где', 'когда',
    'почему', 'зачем', 'куда', 'чем', 'чего', 'про', 'об', 'обо', 'о', 'на',
    'в', 'во', 'с', 'со', 'по', 'для', 'из', 'от', 'до', 'при', 'за', 'над',
    'под', 'без', 'к', 'ко', 'у', 'же', 'ли', 'то', 'бы', 'есть', 'был',
    'была', 'было', 'быть', 'я', 'ты', 'он', 'она', 'оно', 'мы', 'вы', 'они',
    'мне', 'меня', 'тебя', 'нас', 'вас', 'мой', 'моя', 'твой', 'свой', 'весь',
    'все', 'так', 'там', 'тут', 'здесь', 'очень', 'просто', 'можно', 'надо',
    'нужно', 'хочу', 'хочешь', 'можешь', 'давай', 'давайте', 'напиши', 'составь',
    'сделай', 'подготовь', 'расскажи', 'объясни', 'опиши', 'подробно', 'кратко',
    'текст', 'статья', 'статью', 'сочинение', 'письмо', 'рассказ', 'доклад',
    'эссе', 'инструкция', 'инструкцию', 'план', 'конспект', 'реферат', 'тема',
    'тему', 'теме'
  ]);

  const ENDINGS = [
    'ами', 'ями', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ая', 'яя', 'ое',
    'ее', 'ые', 'ие', 'ых', 'их', 'ом', 'ем', 'ой', 'ей', 'ую', 'юю', 'ам',
    'ям', 'ах', 'ях', 'ов', 'ев', 'ы', 'и', 'а', 'я', 'у', 'ю', 'е', 'о', 'ь'
  ];

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stem(word) {
    for (const ending of ENDINGS) {
      if (word.length > ending.length + 2 && word.endsWith(ending)) {
        return word.slice(0, -ending.length);
      }
    }
    return word;
  }

  function rawTokensOf(text) {
    return normalize(text)
      .split(' ')
      .filter(token => token.length >= 3 && !STOP.has(token));
  }

  function tokensOf(text) {
    return rawTokensOf(text).map(stem);
  }

  function sentenceCase(text) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value) return '';
    return value[0].toUpperCase() + value.slice(1);
  }

  function cleanFact(text) {
    let value = String(text || '')
      .replace(/^[\s—–-]+/, '')
      .replace(/\s+/g, ' ')
      .trim();

    // Словарные хвосты вроде «(')» и пустые скобки.
    value = value.replace(/\s*\(\s*['"`]?\s*\)/g, '');
    value = value.replace(/\s*\[\s*\]/g, '');
    value = value.replace(/\s+([.,!?;:])/g, '$1');
    value = sentenceCase(value);

    if (!value || value.length < 24) return '';
    return value;
  }

  function allFacts() {
    const data = global.BOT_FACTS;
    if (!data || !Array.isArray(data.facts)) return [];
    return data.facts;
  }

  function factScore(fact, topicTokens, topicStems) {
    const qRaw = rawTokensOf(fact[0]);
    const qStem = qRaw.map(stem);
    const aRaw = rawTokensOf(fact[1]);
    const aStem = aRaw.map(stem);
    const tagRaw = rawTokensOf(fact[2] || '');
    let score = 0;

    topicTokens.forEach((token, index) => {
      const s = topicStems[index];

      if (qRaw.includes(token)) score += 6;
      else if (qStem.includes(s)) score += 4;

      if (tagRaw.includes(token)) score += 4;
      else if (tagRaw.includes(s)) score += 3;

      if (aRaw.includes(token)) score += 1.5;
      else if (aStem.includes(s)) score += 0.75;

      // Если тема стоит в начале ответа, это обычно главный предмет,
      // а не случайное упоминание в конце.
      if (aRaw.slice(0, 3).includes(token)) score += 3;
      else if (aStem.slice(0, 3).includes(s)) score += 1.5;
    });

    // Словарь объясняет слово, а не тему. Для длинного текста это плохой
    // источник: он почти всегда уводит в сторону.
    if (normalize(fact[2] || '') === 'словарь') score -= 8;

    if (/^(?:что такое|зачем|как|почему|сколько|что известно)/i.test(String(fact[0] || ''))) {
      score += 1;
    }

    return score;
  }

  function pickFacts(topic, limit) {
    const topicTokens = Array.from(new Set(rawTokensOf(topic)));
    const topicStems = topicTokens.map(stem);
    if (!topicTokens.length) return [];

    const facts = allFacts();
    const scored = [];

    for (const fact of facts) {
      const score = factScore(fact, topicTokens, topicStems);
      if (score < 3) continue;
      const text = cleanFact(fact[1]);
      if (!text) continue;
      scored.push({ score, text, tag: fact[2] || '', question: fact[0] || '' });
    }

    scored.sort((a, b) => b.score - a.score);

    const result = [];
    const seen = new Set();

    for (const item of scored) {
      const key = normalize(item.text).slice(0, 140);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push(item);
      if (result.length >= limit) break;
    }

    return result;
  }

  function joinFacts(facts, startIndex, count) {
    const slice = facts.slice(startIndex, startIndex + count);
    if (!slice.length) return '';

    const transitions = ['', 'Кроме того, ', 'Важно и то, что ', 'Ещё один аспект: '];
    return slice.map((item, index) => {
      const prefix = index === 0 ? '' : transitions[index] || '';
      const body = item.text;
      return prefix ? prefix + body[0].toLowerCase() + body.slice(1) : body;
    }).join(' ');
  }

  function topicLabel(topic) {
    const value = String(topic || '').trim();
    if (!value) return 'эта тема';
    return value;
  }

  function composeArticle(topic, facts) {
    const title = topicLabel(topic);
    const lines = [`${sentenceCase(title)}: что важно знать`, ''];

    if (!facts.length) {
      lines.push(`По теме «${title}» в базе пока мало проверенных фактов.`);
      lines.push('Могу собрать план или задать уточняющий вопрос — так ответ будет точнее.');
      return lines.join('\n');
    }

    lines.push(`Коротко: ${facts[0].text}`);
    lines.push('');

    const rest = facts.slice(1);
    let cursor = 0;

    if (rest.length) {
      lines.push('Главное');
      lines.push(joinFacts(rest, 0, Math.min(2, rest.length)));
      lines.push('');
      cursor = Math.min(2, rest.length);
    }

    if (rest.length > cursor) {
      lines.push('Как это работает');
      lines.push(joinFacts(rest, cursor, Math.min(2, rest.length - cursor)));
      lines.push('');
      cursor += Math.min(2, rest.length - cursor);
    }

    if (rest.length > cursor) {
      lines.push('Что важно на практике');
      lines.push(joinFacts(rest, cursor, Math.min(2, rest.length - cursor)));
      lines.push('');
    }

    lines.push('Итог');
    lines.push(`Если смотреть на «${title}» в целом, полезно держать в голове главное и не терять контекст. ` +
      'В базе бота есть факты по теме — из них и собран этот текст.');
    lines.push('');
    lines.push('— Текст собран из проверенных фактов базы, без языковой модели.');

    return lines.join('\n');
  }

  function composeEssay(topic, facts) {
    const title = topicLabel(topic);
    const lines = [`${sentenceCase(title)}`, ''];

    lines.push(`Введение. Тема «${title}» важна потому, что она помогает лучше понять окружающий мир и принять более осознанные решения.`);
    lines.push('');

    if (!facts.length) {
      lines.push('К сожалению, в базе пока недостаточно фактов, чтобы написать полноценное сочинение. Вот возможный план:');
      lines.push('1. Что означает эта тема.');
      lines.push('2. Почему она важна.');
      lines.push('3. Какие есть примеры и ограничения.');
      lines.push('4. Какой вывод можно сделать.');
      return lines.join('\n');
    }

    lines.push('Основная часть.');
    facts.slice(0, 4).forEach((item, index) => {
      const lead = ['Во-первых, ', 'Во-вторых, ', 'В-третьих, ', 'Кроме того, '][index] || '';
      const body = item.text;
      lines.push(lead + body[0].toLowerCase() + body.slice(1));
    });
    lines.push('');

    lines.push('Заключение.');
    lines.push(`Таким образом, «${title}» — тема, которая требует внимания к деталям и контексту. ` +
      'Факты из базы помогают увидеть общую картину, но не заменяют самостоятельного анализа.');
    lines.push('');
    lines.push('— Сочинение собрано из проверенных фактов базы, без языковой модели.');

    return lines.join('\n');
  }

  function composeLetter(topic, facts, engine) {
    const factsState = engine && engine.state && engine.state.facts ? engine.state.facts : {};
    const name = factsState.name || 'друг';
    const title = topicLabel(topic);
    const lines = [`Здравствуй, ${name}!`, ''];

    lines.push(`Пишу тебе про «${title}». Хочу поделиться тем, что знаю, и не растягивать мысль на сто страниц.`);
    lines.push('');

    if (facts.length) {
      facts.slice(0, 3).forEach(item => lines.push(item.text));
    } else {
      lines.push(`По этой теме у меня пока мало проверенных фактов, поэтому лучше задать вопрос точнее.`);
    }

    lines.push('');
    lines.push('Если тебе это близко — расскажи, что думаешь. Мне правда интересно.');
    lines.push('');
    lines.push('Обнимаю,');
    lines.push('твой бот');

    return lines.join('\n');
  }

  function composePlan(topic, facts) {
    const title = topicLabel(topic);
    const lines = [`План по теме «${title}»`, ''];

    if (facts.length) {
      facts.slice(0, 6).forEach((item, index) => {
        lines.push(`${index + 1}. ${item.text}`);
      });
    } else {
      lines.push('1. Уточнить, что именно понимается под темой.');
      lines.push('2. Найти два-три проверенных источника.');
      lines.push('3. Выделить главное и примеры.');
      lines.push('4. Сформулировать вывод.');
    }

    lines.push('');
    lines.push('— План собран из фактов базы; шаги можно уточнить под задачу.');
    return lines.join('\n');
  }

  function composeInstruction(topic, facts) {
    const title = topicLabel(topic);
    const lines = [`${sentenceCase(title)}: пошагово`, ''];

    if (facts.length) {
      facts.slice(0, 5).forEach((item, index) => {
        lines.push(`${index + 1}. ${item.text}`);
      });
    } else {
      lines.push('1. Сформулируй цель.');
      lines.push('2. Собери исходные данные.');
      lines.push('3. Сделай первый небольшой шаг.');
      lines.push('4. Проверь результат и скорректируй план.');
    }

    lines.push('');
    lines.push('— Инструкция собрана из фактов базы; конкретные детали зависят от ситуации.');
    return lines.join('\n');
  }

  function composeStory(topic, facts) {
    const title = topicLabel(topic);
    const lines = [sentenceCase(title), ''];

    lines.push(`Представь, что однажды ты решил разобраться в теме «${title}». Сначала всё казалось простым, но деталей оказалось больше, чем ожидалось.`);
    lines.push('');

    if (facts.length) {
      lines.push(facts[0].text);
      if (facts[1]) lines.push(facts[1].text);
    }

    lines.push('');
    lines.push('Постепенно картина стала яснее. Главное — не спешить и проверять то, что кажется очевидным.');
    lines.push('');
    lines.push('— Это короткий набросок, собранный из фактов базы, а не художественный рассказ с выдуманными деталями.');
    return lines.join('\n');
  }

  const GENRES = [
    { id: 'letter', test: /письм/i },
    { id: 'essay', test: /сочинен|эссе/i },
    { id: 'story', test: /рассказ|сказк/i },
    { id: 'plan', test: /план|конспект/i },
    { id: 'instruction', test: /инструкц|пошагов/i },
    { id: 'article', test: /стать|доклад|реферат|текст|лонгрид/i }
  ];

  function detectGenre(text) {
    for (const genre of GENRES) {
      if (genre.test.test(text)) return genre.id;
    }
    if (/объясни|подробно|развернут|развёрнут|длинно/i.test(text)) return 'article';
    return null;
  }

  function extractTopic(text) {
    let value = String(text || '').trim();

    value = value.replace(/^(?:пожалуйста|ну|ладно|давай|давайте)[,\s]+/i, '');
    value = value.replace(/^(?:напиши|составь|сделай|подготовь|расскажи|объясни|опиши)(?:\s+мне)?\s+/i, '');
    value = value.replace(/^(?:подробно|развёрнуто|развернуто|длинно|кратко)[,\s]+/i, '');
    value = value.replace(/^(?:текст|статью|статья|сочинение|письмо|рассказ|доклад|эссе|инструкцию|инструкция|план|конспект|реферат)\s*/i, '');
    value = value.replace(/^(?:что такое|что значит|кто такой|кто такая|как|зачем|почему|сколько)\s+/i, '');
    value = value.replace(/^(?:на\s+тему|по\s+теме|про|об|о|для)\s+/i, '');
    value = value.replace(/^[«"']+|[»"']+$/g, '').trim();
    value = value.replace(/[,.!?]+$/g, '').trim();

    return value;
  }

  function isRequest(text) {
    const value = String(text || '').trim();
    if (!value) return false;

    // «План на день/неделю» и «список покупок» — это бытовые инструменты,
    // а не лонгрид. Иначе план дня получает энциклопедические факты.
    if (/^(?:напиши|составь|сделай|подготовь|помоги\s+составить)\s+(?:мне\s+)?(?:план\s+на\s+(?:день|сегодня|неделю)|список\s+покупок)/i.test(value)) {
      return false;
    }

    if (/^(?:напиши|составь|сделай|подготовь)\s+(?:мне\s+)?(?:текст|статью|статья|сочинение|письмо|рассказ|доклад|эссе|инструкцию|план|конспект|реферат|лонгрид)/i.test(value)) {
      return true;
    }

    if (/^(?:расскажи|объясни|опиши)\s+(?:подробно|развёрнуто|развернуто|длинно)/i.test(value)) {
      return true;
    }

    if (/^(?:подробно|развёрнуто|развернуто)\s+(?:расскажи|объясни|опиши)/i.test(value)) {
      return true;
    }

    if (/^(?:напиши|составь)\s+(?:письмо|план|инструкцию|сочинение|эссе|доклад)/i.test(value)) {
      return true;
    }

    // «Сочинение про Марс», «письмо о поездке», «статья на тему сна» —
    // команда и без глагола «напиши».
    if (/^(?:сочинение|письмо|статья|рассказ|доклад|эссе|реферат|лонгрид|конспект|план)\s+(?:про|о|об|по\s+теме|на\s+тему)\s+/i.test(value)) {
      return true;
    }

    return false;
  }

  function compose(raw, engine) {
    const text = String(raw || '').trim();
    const genre = detectGenre(text) || 'article';
    let topic = extractTopic(text);

    if (!topic && engine && engine.state && engine.state.dialogue) {
      const stack = engine.state.dialogue.topicStack;
      if (Array.isArray(stack) && stack.length) topic = stack[stack.length - 1];
    }

    if (!topic) {
      return 'Уточни тему: «напиши статью про сон» или «составь план по теме работа».';
    }

    const facts = pickFacts(topic, 7);

    switch (genre) {
      case 'letter': return composeLetter(topic, facts, engine);
      case 'essay': return composeEssay(topic, facts);
      case 'story': return composeStory(topic, facts);
      case 'plan': return composePlan(topic, facts);
      case 'instruction': return composeInstruction(topic, facts);
      default: return composeArticle(topic, facts);
    }
  }

  global.BotLongform = {
    compose,
    isRequest,
    detectGenre,
    extractTopic,
    pickFacts,
    help: [
      'Длинные тексты (без LLM, из фактов базы):',
      '• «напиши статью про сон»',
      '• «составь план по теме работа»',
      '• «напиши письмо про путешествие»',
      '• «объясни подробно, что такое фотосинтез»',
      '• «сочинение про Марс»'
    ].join('\n')
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotLongform;
  }
})(typeof window !== 'undefined' ? window : globalThis);
