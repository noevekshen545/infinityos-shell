/* =========================================================================
   induce.js — индукция шаблонов из логов диалога.

   Что делает:
   1) выравнивает реплики «пользователь → бот» в пары;
   2) относит вопрос к существующей теме (классификатор передаёт движок);
   3) находит в вопросах переменные части: числа, цитаты, имена;
   4) строит обобщённый шаблон вопроса (регулярное выражение) и шаблон
      ответа с подстановками {num} / {quoted};
   5) одинаковые по скелету вопросы объединяет и считает частоту.

   Модуль не меняет базу сам: он возвращает кандидатов, которые движок
   может принять, показать в подсказках или использовать при распознавании.
   ========================================================================= */

(function (global) {
  'use strict';

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function clean(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function extractSlots(text) {
    const source = String(text || '');

    const numbers = source.match(/\d+(?:[.,]\d+)?/g) || [];
    const quoted = [];

    const quoteRe = /[«"“]([^»"”]{1,60})[»"”]/g;
    let match;
    while ((match = quoteRe.exec(source)) !== null) {
      if (match[1] && match[1].trim()) quoted.push(match[1].trim());
    }

    // Имена: слова с заглавной буквы не в начале строки.
    const names = [];
    const nameRe = /(^|[\s,;:—-])([А-ЯЁ][а-яё]{2,})/g;
    while ((match = nameRe.exec(source)) !== null) {
      if (match[2]) names.push(match[2]);
    }

    return {
      numbers,
      quoted,
      names,
      number: numbers[0] || '',
      quoted0: quoted[0] || '',
      name: names[0] || ''
    };
  }

  // Обобщённый вопрос: числа и цитаты превращаются в группы регулярки.
  function generalizeQuestion(text, slots) {
    const source = clean(text);
    if (!source) return null;

    const found = slots || extractSlots(source);
    let pattern = escapeRegExp(source);
    let display = source;
    let groups = 0;

    pattern = pattern.replace(/\d+(?:[.,]\d+)?/g, () => {
      groups++;
      return '(\\d+(?:[.,]\\d+)?)';
    });
    display = display.replace(/\d+(?:[.,]\d+)?/g, '{num}');

    pattern = pattern.replace(/[«"“][^»"”]{1,60}[»"”]/g, () => {
      groups++;
      return '[«"“]([^»"”]{1,60})[»"”]';
    });
    display = display.replace(/[«"“]([^»"”]{1,60})[»"”]/g, '«{quoted}»');

    if (!pattern || pattern.length < 4) return null;

    return {
      pattern,
      display,
      groups,
      hasVariable: found.numbers.length > 0 || found.quoted.length > 0
    };
  }

  // Шаблон ответа: переменные заменяются на подстановки движка.
  function generalizeAnswer(text, options) {
    const config = options || {};
    let template = clean(text);

    if (!template) return '';
    if (template.length > 280) template = template.slice(0, 277).trim() + '…';

    template = template.replace(/\d+(?:[.,]\d+)?/g, '{num}');
    template = template.replace(/[«"“]([^»"”]{1,60})[»"”]/g, '«{quoted}»');

    if (config.userName) {
      const name = String(config.userName).trim();
      if (name.length >= 2) {
        template = template.replace(new RegExp(escapeRegExp(name), 'gi'), '{name}');
      }
    }

    return template;
  }

  // Скелет нужен только для группировки похожих вопросов.
  function skeleton(text) {
    return normalize(text)
      .replace(/\d+(?:[.,]\d+)?/g, '#')
      .split(' ')
      .filter(Boolean)
      .map(token => token.slice(0, 6))
      .join(' ');
  }

  function hash(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) {
      value ^= text.charCodeAt(i);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(36);
  }

  function toPairs(turns) {
    const pairs = [];
    const list = Array.isArray(turns) ? turns : [];

    if (list.some(item => item && item.user !== undefined)) {
      for (const item of list) {
        if (!item || item.bot === undefined) continue;
        pairs.push({ question: item.user, answer: item.bot });
      }
      return pairs;
    }

    let pending = null;
    for (const item of list) {
      if (!item || !item.text) continue;
      if (item.role === 'user') {
        pending = item.text;
      } else if (item.role === 'bot' && pending) {
        pairs.push({ question: pending, answer: item.text });
        pending = null;
      }
    }

    return pairs;
  }

  function induce(turns, options) {
    const config = options || {};
    const classify = typeof config.classify === 'function' ? config.classify : null;
    const minScore = config.minScore !== undefined ? config.minScore : 0.55;
    const minCount = Math.max(1, config.minCount || 1);
    const userName = config.userName || '';

    if (!classify) return [];

    const groups = new Map();

    for (const pair of toPairs(turns)) {
      const question = clean(pair.question);
      const answer = clean(pair.answer);

      if (!question || question.length < 3 || question.length > 180) continue;
      if (!answer || answer.length < 8 || answer.length > 300) continue;
      if (/^(https?:\/\/|www\.)/i.test(answer)) continue;
      if (/не до конца понял|уточни|переформулируй/i.test(answer)) continue;

      let detected = null;
      try {
        detected = classify(question);
      } catch (error) {
        detected = null;
      }

      if (!detected || !detected.intentId) continue;
      if ((detected.score || 0) < minScore) continue;

      const slots = extractSlots(question);
      const key = detected.intentId + '|' + skeleton(question);

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          intentId: detected.intentId,
          score: detected.score || minScore,
          count: 0,
          questions: [],
          answers: [],
          slots
        });
      }

      const group = groups.get(key);
      group.count++;
      if (group.questions.length < 5) group.questions.push(question);
      if (group.answers.length < 5) group.answers.push(answer);
      group.score = Math.max(group.score, detected.score || 0);
    }

    const candidates = [];

    for (const group of groups.values()) {
      if (group.count < minCount) continue;

      // Берём вопрос с переменной частью, если она есть: он даёт паттерн.
      const withVariable = group.questions.find(item => {
        const slots = extractSlots(item);
        return slots.numbers.length || slots.quoted.length;
      });
      const basis = withVariable || group.questions[0];
      const generalized = generalizeQuestion(basis, extractSlots(basis));

      if (!generalized) continue;

      // Одиночный вопрос без переменных — это просто пример, а не шаблон.
      if (!generalized.hasVariable && group.count < 2) continue;

      // Ответ выбираем самый частый по нормализованному виду.
      const answerCounts = new Map();
      for (const answer of group.answers) {
        const key = normalize(answer);
        if (!answerCounts.has(key)) answerCounts.set(key, { answer, count: 0 });
        answerCounts.get(key).count++;
      }

      const bestAnswer = Array.from(answerCounts.values())
        .sort((a, b) => b.count - a.count)[0];

      const template = generalizeAnswer(bestAnswer ? bestAnswer.answer : group.answers[0], { userName });
      if (!template) continue;

      const confidence = Math.min(
        0.96,
        0.5 +
        (generalized.hasVariable ? 0.12 : 0.04) +
        Math.min(0.18, group.count * 0.05) +
        Math.max(0, group.score - 0.5) * 0.25
      );

      candidates.push({
        id: 'ind_' + hash(group.key),
        intentId: group.intentId,
        pattern: generalized.pattern,
        display: generalized.display,
        example: basis,
        template,
        slots: group.slots,
        count: group.count,
        confidence: Math.round(confidence * 100) / 100,
        createdAt: Date.now(),
        accepted: false
      });
    }

    return candidates.sort((a, b) => b.confidence - a.confidence);
  }

  global.BotInduce = {
    induce,
    toPairs,
    extractSlots,
    generalizeQuestion,
    generalizeAnswer,
    skeleton,
    normalize,
    clean,
    escapeRegExp
  };
})(typeof window !== 'undefined' ? window : globalThis);
