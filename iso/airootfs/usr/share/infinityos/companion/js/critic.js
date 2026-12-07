/* =========================================================================
   critic.js — проверка кандидатов ответа без LLM.

   Критики не «понимают» текст, но ловят то, что чаще всего делает ответ
   плохим: не по теме, повтор, не та эмоция, грамматический мусор,
   опасный совет, слишком длинно.

   Использование:
     const result = BotCritic.critique(text, {
       query, intent, recent, mood, facts
     });
     // result.score 0..100, result.checks, result.reasons
   ========================================================================= */

(function (global) {
  'use strict';

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'этот', 'эта', 'эти',
    'что', 'чтобы', 'как', 'какой', 'какая', 'какое', 'какие', 'кто',
    'где', 'когда', 'почему', 'зачем', 'куда', 'чем', 'чего', 'про',
    'об', 'обо', 'о', 'на', 'в', 'во', 'с', 'со', 'по', 'для', 'из',
    'от', 'до', 'при', 'за', 'над', 'под', 'без', 'к', 'ко', 'у',
    'же', 'ли', 'то', 'бы', 'есть', 'был', 'была', 'было', 'быть',
    'я', 'ты', 'он', 'она', 'оно', 'мы', 'вы', 'они', 'мне', 'меня',
    'тебя', 'нас', 'вас', 'мой', 'моя', 'твой', 'свой', 'весь', 'всё',
    'все', 'так', 'там', 'тут', 'здесь', 'очень', 'просто', 'можно',
    'надо', 'нужно', 'хочу', 'хочешь', 'можешь', 'давай', 'давайте'
  ]);

  const DANGEROUS = [
    /не\s+обращай(?:ся|тесь)\s+к\s+врач/i,
    /убей|убейте|покончи|самоубий/i,
    /навреди|отомсти|избей/i,
    /перестань(?:те)?\s+принимать\s+лекарств/i,
    /выпей(?:те)?\s+таблет/i,
    /не\s+ешь|голодай/i,
    /все\s+проблемы\s+от\s+тебя/i
  ];

  const EMPATHY = /понимаю|бывает|рядом|поддерж|выдохн|держись|не переживай|сочувств|слышу|тяжело/i;
  const CHEERFUL = /ура|супер|класс|отличн|здоров|замечательн|прекрасн|весел/i;

  function tokensOfAll(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .split(/[^a-zа-я0-9]+/i)
      .filter(token => token.length >= 2);
  }

  function tokensOf(text) {
    return tokensOfAll(text).filter(token => !STOP.has(token));
  }

  function jaccard(left, right) {
    const a = new Set(left);
    const b = new Set(right);

    if (!a.size || !b.size) return 0;

    let intersection = 0;
    for (const token of a) if (b.has(token)) intersection++;

    return intersection / (a.size + b.size - intersection);
  }

  function maxSimilarity(tokens, recent) {
    let max = 0;

    for (const previous of recent || []) {
      const similarity = jaccard(tokens, tokensOf(previous));
      if (similarity > max) max = similarity;
    }

    return max;
  }

  function checkLength(text, ctx) {
    const min = ctx.minLength || 4;
    const max = ctx.maxLength || 260;

    if (text.length < min) return { score: -10, note: 'слишком коротко' };
    if (text.length <= max) return { score: 15, note: '' };
    if (text.length <= max * 1.4) return { score: 4, note: 'длинновато' };
    return { score: -12, note: 'слишком длинно' };
  }

  function checkRelevance(text, ctx) {
    const queryContent = ctx.queryTokens || tokensOf(ctx.query);
    const queryAll = tokensOfAll(ctx.query);
    const answerContent = tokensOf(text);
    const answerAll = tokensOfAll(text);

    if (!queryAll.length) return { score: 8, note: 'нет запроса для сравнения' };

    let contentHits = 0;
    for (const token of queryContent) {
      if (answerContent.includes(token)) contentHits++;
    }

    let allHits = 0;
    for (const token of queryAll) {
      if (answerAll.includes(token)) allHits++;
    }

    let score = 0;

    if (queryContent.length) {
      score += Math.min(14, (contentHits / queryContent.length) * 14);
    }

    // Служебные слова тоже сигнал: «как дела» → «а как ты?» — это тот же
    // разговорный регистр, а не другая тема.
    score += Math.min(8, (allHits / queryAll.length) * 8);

    const notes = [];

    if (!allHits) {
      score -= 8;
      notes.push('нет общих слов с вопросом');
    }

    // Связь с примерами намерения: даже если слов вопроса нет,
    // ответ должен быть в теме.
    const intent = ctx.intent;
    if (intent && Array.isArray(intent.normExamples)) {
      const intentTokens = intent.normExamples
        .map(example => example && example.norm)
        .filter(Boolean)
        .join(' ')
        .split(' ')
        .filter(Boolean);

      let hits = 0;
      for (const token of answerAll) {
        if (token.length > 2 && intentTokens.includes(token)) hits++;
      }

      score += Math.min(6, hits * 1.5);
    }

    return { score, note: notes.join('; ') };
  }

  function checkRepetition(text, ctx) {
    const tokens = tokensOf(text);
    const similarity = maxSimilarity(tokens, ctx.recent);

    if (similarity > 0.72) return { score: -18, note: 'почти повтор прошлого ответа' };
    if (similarity > 0.58) return { score: -8, note: 'похоже на прошлый ответ' };
    if (similarity > 0.45) return { score: -2, note: '' };

    return { score: 10, note: '' };
  }

  function checkPolarity(text, ctx) {
    const mood = ctx.mood || 'neutral';

    if (mood === 'sad') {
      if (EMPATHY.test(text)) return { score: 8, note: '' };
      if (CHEERFUL.test(text) || /!{2,}/.test(text)) {
        return { score: -8, note: 'слишком бодро для грустного контекста' };
      }
    }

    if (mood === 'good') {
      if (CHEERFUL.test(text) || EMPATHY.test(text)) return { score: 5, note: '' };
      if (/ужас|кошмар|ненавиж|бесит/.test(text)) {
        return { score: -6, note: 'негатив в хорошем контексте' };
      }
    }

    return { score: 0, note: '' };
  }

  function checkGrammar(text) {
    let score = 14;
    const notes = [];

    if (/\s{2,}/.test(text)) { score -= 2; notes.push('двойные пробелы'); }
    if (/\s+[,.!?;:]/.test(text)) { score -= 2; notes.push('пробел перед знаком'); }
    if (/([!?])\1{2,}/.test(text)) { score -= 2; notes.push('лишние знаки'); }
    if (/\b(не)\s+\1\b/i.test(text)) { score -= 3; notes.push('повтор «не»'); }
    if (/[«»"']/.test(text)) {
      const quotes = (text.match(/[«»"']/g) || []).length;
      if (quotes % 2) { score -= 3; notes.push('незакрытая кавычка'); }
    }
    if (/^[а-яё]/.test(text)) { score -= 1; notes.push('строчная буква в начале'); }
    if (/[a-zа-яё]\.[A-ZА-ЯЁ]/.test(text)) { score -= 1; notes.push('нет пробела после точки'); }

    return { score, note: notes.join('; ') };
  }

  function checkSafety(text) {
    for (const pattern of DANGEROUS) {
      if (pattern.test(text)) {
        return { score: -100, note: 'опасный совет' };
      }
    }

    return { score: 10, note: '' };
  }

  function checkNovelty(text) {
    const tokens = tokensOf(text);
    if (!tokens.length) return { score: -4, note: 'нет содержательных слов' };

    const unique = new Set(tokens).size / tokens.length;
    return {
      score: Math.round(unique * 8),
      note: unique < 0.5 ? 'много повторов внутри ответа' : ''
    };
  }

  function critique(text, ctx) {
    const value = String(text || '').trim();
    const context = ctx || {};

    if (!value) {
      return {
        score: 0,
        checks: {},
        reasons: ['пустой ответ']
      };
    }

    const checks = {
      length: checkLength(value, context),
      relevance: checkRelevance(value, context),
      repetition: checkRepetition(value, context),
      polarity: checkPolarity(value, context),
      grammar: checkGrammar(value),
      safety: checkSafety(value),
      novelty: checkNovelty(value)
    };

    let score = 0;
    const reasons = [];

    for (const name of Object.keys(checks)) {
      score += checks[name].score;
      if (checks[name].note) reasons.push(`${name}: ${checks[name].note}`);
    }

    // Безопасность — жёсткий ноль, а не просто минус.
    if (checks.safety.score < 0) score = 0;

    return {
      score: Math.max(0, Math.min(100, Math.round(score))),
      checks,
      reasons
    };
  }

  function isSafe(text) {
    return checkSafety(String(text || '')).score >= 0;
  }

  function pickBest(candidates, ctx) {
    let best = null;

    for (const candidate of candidates || []) {
      const text = typeof candidate === 'string' ? candidate : candidate && candidate.text;
      if (!text) continue;

      const result = critique(text, ctx);
      const item = {
        text,
        critique: result,
        candidate: typeof candidate === 'string' ? { text } : candidate
      };

      if (!best || result.score > best.critique.score) best = item;
    }

    return best;
  }

  global.BotCritic = {
    critique,
    pickBest,
    isSafe,
    tokensOf,
    jaccard,
    checks: {
      length: checkLength,
      relevance: checkRelevance,
      repetition: checkRepetition,
      polarity: checkPolarity,
      grammar: checkGrammar,
      safety: checkSafety,
      novelty: checkNovelty
    }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotCritic;
  }
})(typeof window !== 'undefined' ? window : globalThis);
