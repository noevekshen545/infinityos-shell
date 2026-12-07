/* =========================================================================
   reranker.js — обучаемый ранжировщик пар «запрос → ответ».

   Это не генератор и не LLM: линейная модель на 13 признаках, которая
   говорит, какой из двух ответов лучше подходит к запросу. Веса обучены
   офлайн на синтетических парах из seed-кейсов (tools/train_reranker.js).

   Используется как советующий слой: answer-select оставляет за собой
   право не заменять ответ, даже если ранжировщик за замену.
   ========================================================================= */

(function (global) {
  'use strict';

  const DATA = global.BOT_RERANKER || null;

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'этот', 'эта', 'эти', 'что',
    'чтобы', 'как', 'какой', 'какая', 'какое', 'какие', 'кто', 'где', 'когда',
    'почему', 'зачем', 'куда', 'чем', 'чего', 'про', 'об', 'обо', 'о', 'на',
    'в', 'во', 'с', 'со', 'по', 'для', 'из', 'от', 'до', 'при', 'за', 'над',
    'под', 'без', 'к', 'ко', 'у', 'же', 'ли', 'то', 'бы', 'есть', 'был',
    'была', 'было', 'быть', 'я', 'ты', 'он', 'она', 'оно', 'мы', 'вы', 'они',
    'мне', 'меня', 'тебя', 'нас', 'вас', 'мой', 'моя', 'твой', 'свой', 'весь',
    'все', 'так', 'там', 'тут', 'здесь', 'очень', 'просто', 'можно', 'надо',
    'нужно', 'хочу', 'хочешь', 'можешь', 'давай', 'давайте'
  ]);

  const ENDINGS = [
    'ами', 'ями', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ая', 'яя', 'ое',
    'ее', 'ые', 'ие', 'ых', 'их', 'ом', 'ем', 'ой', 'ей', 'ую', 'юю', 'ам',
    'ям', 'ах', 'ях', 'ов', 'ев', 'ы', 'и', 'а', 'я', 'у', 'ю', 'е', 'о', 'ь'
  ];

  const FEATURES = [
    'wordJaccard',
    'stemCosine',
    'charTrigramCosine',
    'queryCoverage',
    'answerLengthNorm',
    'startsQuestion',
    'endsQuestion',
    'hasEmoji',
    'hasExclamation',
    'isDefinition',
    'isSupportive',
    'firstTokensMatch',
    'genericness'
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

  function tokensOf(text) {
    return normalize(text).split(' ').filter(Boolean);
  }

  function contentTokens(text) {
    return tokensOf(text).filter(token => token.length >= 3 && !STOP.has(token));
  }

  function setOf(list) {
    return new Set(list);
  }

  function jaccard(a, b) {
    if (!a.size || !b.size) return 0;
    let common = 0;
    for (const item of a) if (b.has(item)) common++;
    return common / (a.size + b.size - common);
  }

  function cosineMap(a, b) {
    let dot = 0;
    let na = 0;
    let nb = 0;

    for (const value of a.values()) na += value * value;
    for (const value of b.values()) nb += value * value;
    if (!na || !nb) return 0;

    const [small, big] = a.size <= b.size ? [a, b] : [b, a];
    for (const [key, value] of small) {
      const other = big.get(key);
      if (other) dot += value * other;
    }

    return dot / Math.sqrt(na * nb);
  }

  function charTrigrams(text) {
    const value = ' ' + normalize(text).replace(/ /g, ' ') + ' ';
    const result = new Map();

    for (let i = 0; i + 3 <= value.length; i++) {
      const gram = value.slice(i, i + 3);
      result.set(gram, (result.get(gram) || 0) + 1);
    }

    return result;
  }

  function stemCounts(text) {
    const result = new Map();
    for (const token of contentTokens(text)) {
      const key = stem(token);
      result.set(key, (result.get(key) || 0) + 1);
    }
    return result;
  }

  function extract(query, answer) {
    const qWords = setOf(contentTokens(query));
    const aWords = setOf(contentTokens(answer));
    const qAll = setOf(tokensOf(query));
    const aAll = setOf(tokensOf(answer));

    const wordJaccard = jaccard(qWords, aWords);
    const stemCosine = cosineMap(stemCounts(query), stemCounts(answer));
    const charTrigramCosine = cosineMap(charTrigrams(query), charTrigrams(answer));

    let covered = 0;
    for (const token of qWords) if (aAll.has(token)) covered++;
    const queryCoverage = qWords.size ? covered / qWords.size : 0;

    const answerText = String(answer || '').trim();
    const answerTokens = tokensOf(answerText);
    const lengthNorm = Math.min(1, Math.log1p(answerTokens.length) / Math.log1p(45));

    const firstTokens = tokensOf(query).slice(0, 3).filter(token => token.length >= 3);
    const answerStart = answerTokens.slice(0, 6);
    const firstTokensMatch = firstTokens.length
      ? firstTokens.filter(token => answerStart.includes(token)).length / firstTokens.length
      : 0;

    const stopCount = answerTokens.filter(token => STOP.has(token)).length;
    const genericness = answerTokens.length ? stopCount / answerTokens.length : 0;

    return [
      wordJaccard,
      stemCosine,
      charTrigramCosine,
      queryCoverage,
      lengthNorm,
      /^\s*[—–-]?\s*(?:что|кто|как|почему|зачем|где|когда|сколько)\b/i.test(answerText) ? 1 : 0,
      /\?\s*$/.test(answerText) ? 1 : 0,
      /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(answerText) ? 1 : 0,
      /!/.test(answerText) ? 1 : 0,
      /(?:—|–|\s-\s|\bэто\b|\bназывается\b|\bозначает\b)/i.test(answerText) ? 1 : 0,
      /(?:понимаю|жаль|сочувствую|держись|поддерж|обнимаю|рядом)/i.test(answerText) ? 1 : 0,
      firstTokensMatch,
      genericness
    ];
  }

  function isReady() {
    return !!(DATA && Array.isArray(DATA.weights) && DATA.weights.length === FEATURES.length);
  }

  function score(query, answer) {
    if (!isReady()) return null;

    const features = extract(query, answer);
    let total = 0;
    for (let i = 0; i < features.length; i++) total += features[i] * DATA.weights[i];
    return total;
  }

  function prefer(query, left, right) {
    const a = score(query, left);
    const b = score(query, right);

    if (a == null || b == null) return { delta: 0, preferLeft: null, left: a, right: b };
    return { delta: a - b, preferLeft: a > b, left: a, right: b };
  }

  function explain(query, answer) {
    if (!isReady()) return null;

    const features = extract(query, answer);
    return FEATURES.map((name, index) => ({
      name,
      value: Math.round(features[index] * 1000) / 1000,
      weight: DATA.weights[index],
      contribution: Math.round(features[index] * DATA.weights[index] * 1000) / 1000
    })).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }

  global.BotReranker = {
    extract,
    score,
    prefer,
    explain,
    features: FEATURES.slice(),
    isReady,
    metrics: () => (DATA && DATA.metrics ? { ...DATA.metrics } : null)
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotReranker;
  }
})(typeof window !== 'undefined' ? window : globalThis);
