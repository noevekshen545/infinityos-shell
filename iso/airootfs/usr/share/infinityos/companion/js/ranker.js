/* =========================================================================
   ranker.js — линейный ранкер тем без LLM.

   Модуль самодостаточен: сам нормализует текст, считает признаки пары
   «запрос — тема» и умножает их на веса, выученные train_ranker.js.
   Движок использует его как дополнительный сигнал к правилам, а не как
   замену: если весов нет, всё работает по-старому.
   ========================================================================= */

(function (global) {
  'use strict';

  const SUFFIXES = [
    'иями', 'ями', 'ами', 'ией', 'иях', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими',
    'ешь', 'ишь', 'ете', 'ите', 'ует', 'уют', 'ает', 'ают', 'ить', 'ать', 'ять',
    'ться', 'тся', 'ешься', 'ишься', 'ов', 'ев', 'ах', 'ях', 'ой', 'ый', 'ий',
    'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ем', 'ом', 'ам', 'ям',
    'ли', 'ла', 'ло', 'ют', 'ут', 'ат', 'ят', 'ть', 'ся', 'сь',
    'а', 'я', 'ы', 'и', 'у', 'ю', 'е', 'о'
  ];

  const FEATURE_NAMES = [
    'bias',
    'maxExampleSim',
    'top3ExampleSim',
    'tokenCoverage',
    'idfCoverage',
    'synonymCoverage',
    'exactExample',
    'lengthRatio',
    'intentPrior',
    'queryLength',
    'intentTokens',
    'bigramSim',
    'orderedCoverage'
  ];

  // Служебные слова не должны перетягивать тему: «расскажи про...»,
  // «посоветуй...», «хочу...» есть почти в каждой теме.
  const STOP_WORDS = new Set([
    'расскажи', 'расскажите', 'посоветуй', 'посоветуйте', 'подскажи',
    'хочу', 'хотел', 'хотела', 'хотелось', 'мне', 'меня', 'пожалуйста',
    'можно', 'лучше', 'стоит', 'надо', 'нужно', 'давай', 'слушай', 'ну',
    'короче', 'просто', 'очень', 'что', 'чтобы', 'как', 'какой', 'какая',
    'какие', 'куда', 'где', 'когда', 'почему', 'зачем', 'чего', 'чем',
    'про', 'об', 'обо', 'о', 'на', 'в', 'во', 'с', 'со', 'по', 'для',
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'этот', 'эта', 'эти',
    'такое', 'такой', 'есть', 'бы', 'ли', 'же', 'у', 'к', 'ко', 'из',
    'от', 'до', 'при', 'за', 'над', 'под', 'без', 'могу', 'можешь'
  ]);

  // Веса по умолчанию — разумная стартовая точка, пока нет обученного файла.
  // Они не обязаны быть идеальными: ranker-weights.js перекрывает их.
  const DEFAULT_WEIGHTS = [
    -2.2,
    3.6,
    1.4,
    2.2,
    1.8,
    1.2,
    2.6,
    0.6,
    0.5,
    0.2,
    -0.3,
    1.1,
    0.9
  ];

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/([a-zа-я])\1{2,}/gi, '$1')
      .replace(/[^a-zа-я0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stem(token) {
    if (!token || token.length < 4) return token;

    for (const suffix of SUFFIXES) {
      if (token.length - suffix.length >= 3 && token.endsWith(suffix)) {
        return token.slice(0, -suffix.length);
      }
    }

    return token;
  }

  function levenshtein(a, b, limit) {
    if (a === b) return 0;
    if (!a || !b) return Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > limit) return limit + 1;

    const previous = new Array(b.length + 1);
    const current = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) previous[j] = j;

    for (let i = 1; i <= a.length; i++) {
      current[0] = i;
      let rowMin = current[0];

      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
        if (current[j] < rowMin) rowMin = current[j];
      }

      if (rowMin > limit) return limit + 1;
      for (let j = 0; j <= b.length; j++) previous[j] = current[j];
    }

    return previous[b.length];
  }

  function wordSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length > 4 && b.length > 4 && (a.includes(b) || b.includes(a))) return 0.82;

    const maxLen = Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > 3) return 0;

    const dist = levenshtein(a, b, 3);
    return dist > 3 ? 0 : 1 - dist / maxLen;
  }

  function textSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;

    const spacedA = ' ' + a + ' ';
    const spacedB = ' ' + b + ' ';
    if (spacedA.includes(spacedB) || spacedB.includes(spacedA)) return 0.94;

    const tokensA = a.split(' ').filter(Boolean);
    const tokensB = b.split(' ').filter(Boolean);
    if (!tokensA.length || !tokensB.length) return 0;

    let coveredA = 0;
    for (const tokenA of tokensA) {
      let best = 0;
      for (const tokenB of tokensB) {
        const sim = wordSimilarity(tokenA, tokenB);
        if (sim > best) best = sim;
        if (best === 1) break;
      }
      if (best >= 0.7) coveredA += best;
    }

    let coveredB = 0;
    for (const tokenB of tokensB) {
      let best = 0;
      for (const tokenA of tokensA) {
        const sim = wordSimilarity(tokenA, tokenB);
        if (sim > best) best = sim;
        if (best === 1) break;
      }
      if (best >= 0.7) coveredB += best;
    }

    const precision = coveredA / tokensA.length;
    const recall = coveredB / tokensB.length;
    const f1 = precision + recall
      ? (2 * precision * recall) / (precision + recall)
      : 0;
    const lengthScore = Math.min(tokensA.length, tokensB.length) /
      Math.max(tokensA.length, tokensB.length);

    return Math.max(0, Math.min(1, f1 * 0.85 + lengthScore * 0.15));
  }

  function charBigrams(text) {
    const clean = ' ' + normalize(text).replace(/\s+/g, ' ') + ' ';
    const result = new Set();
    for (let i = 0; i < clean.length - 1; i++) {
      if (clean[i] === ' ' && clean[i + 1] === ' ') continue;
      result.add(clean.slice(i, i + 2));
    }
    return result;
  }

  function bigramSimilarity(a, b) {
    const A = a instanceof Set ? a : charBigrams(a);
    const B = b instanceof Set ? b : charBigrams(b);
    if (!A.size || !B.size) return 0;

    let intersection = 0;
    for (const item of A) {
      if (B.has(item)) intersection++;
    }

    return intersection / (A.size + B.size - intersection);
  }

  function sigmoid(z) {
    if (z > 30) return 1;
    if (z < -30) return 0;
    return 1 / (1 + Math.exp(-z));
  }

  function buildSynonyms(synonyms) {
    const map = new Map();

    for (const [key, values] of Object.entries(synonyms || {})) {
      const group = new Set();
      for (const word of [key, ...(Array.isArray(values) ? values : [])]) {
        for (const token of normalize(word).split(' ').filter(Boolean)) {
          const s = stem(token);
          if (s.length >= 2) group.add(s);
        }
      }
      for (const s of group) {
        if (!map.has(s)) map.set(s, new Set());
        for (const other of group) map.get(s).add(other);
      }
    }

    return map;
  }

  function contentTokens(norm) {
    return norm.split(' ').filter(token => token && !STOP_WORDS.has(token));
  }

  function contentNorm(norm) {
    const tokens = contentTokens(norm);
    return tokens.length ? tokens.join(' ') : norm;
  }

  class Ranker {
    constructor(intents, options) {
      const config = options || {};
      this.weights = Array.isArray(config.weights) && config.weights.length === FEATURE_NAMES.length
        ? config.weights.slice()
        : DEFAULT_WEIGHTS.slice();
      this.synonyms = buildSynonyms(config.synonyms);

      this.profiles = [];
      this.byId = new Map();

      for (const intent of Array.isArray(intents) ? intents : []) {
        if (!intent || !intent.id) continue;

        const examples = Array.isArray(intent.examples)
          ? intent.examples.filter(Boolean)
          : [];
        const norms = examples.map(normalize).filter(Boolean);
        const contentNorms = norms.map(norm => contentNorm(norm));
        const tokens = new Set();
        const contentTokensSet = new Set();

        for (const norm of norms) {
          for (const token of norm.split(' ').filter(Boolean)) {
            tokens.add(stem(token));
          }
        }

        for (const norm of contentNorms) {
          for (const token of norm.split(' ').filter(Boolean)) {
            contentTokensSet.add(stem(token));
          }
        }

        const profile = {
          id: intent.id,
          label: intent.label || intent.id,
          norms,
          contentNorms,
          normSet: new Set(norms),
          tokens,
          contentTokens: contentTokensSet,
          bigrams: contentNorms.map(charBigrams),
          exampleCount: norms.length,
          avgLength: contentNorms.length
            ? contentNorms.reduce((sum, norm) => sum + norm.split(' ').length, 0) / contentNorms.length
            : 0
        };

        this.profiles.push(profile);
        this.byId.set(profile.id, profile);
      }

      // IDF по темам: редкие слова важнее частых.
      const df = new Map();
      for (const profile of this.profiles) {
        for (const token of profile.tokens) {
          df.set(token, (df.get(token) || 0) + 1);
        }
      }

      const total = Math.max(1, this.profiles.length);
      this.idf = new Map();
      for (const [token, count] of df) {
        this.idf.set(token, Math.log((total + 1) / (count + 1)) + 1);
      }
    }

    features(query, profile, prepared) {
      const norm = prepared && prepared.norm !== undefined
        ? prepared.norm
        : normalize(query);
      const content = prepared && prepared.contentNorm !== undefined
        ? prepared.contentNorm
        : contentNorm(norm);
      const stems = prepared && prepared.contentStems
        ? prepared.contentStems
        : content.split(' ').filter(Boolean).map(stem);

      let maxExampleSim = 0;
      let top3 = 0;
      let bigramSim = 0;
      const sims = [];

      for (let i = 0; i < profile.contentNorms.length; i++) {
        const sim = textSimilarity(content, profile.contentNorms[i]);
        sims.push(sim);
        if (sim > maxExampleSim) maxExampleSim = sim;

        const bg = bigramSimilarity(prepared && prepared.contentBigrams, profile.bigrams[i]);
        if (bg > bigramSim) bigramSim = bg;
      }

      sims.sort((a, b) => b - a);
      top3 = sims.slice(0, 3).reduce((sum, value) => sum + value, 0) / Math.max(1, Math.min(3, sims.length));

      let matched = 0;
      let weighted = 0;
      let weight = 0;
      let matchedCount = 0;
      let ordered = 0;
      const profileTokens = Array.from(profile.contentTokens);

      for (const s of stems) {
        if (!s || s.length < 2) continue;
        const w = this.idf.get(s) || 1;
        weight += w;

        if (profile.contentTokens.has(s)) {
          matched++;
          matchedCount += 1;
          weighted += w;
          ordered += 1;
          continue;
        }

        const group = this.synonyms.get(s);
        if (group && profileTokens.some(token => group.has(token))) {
          matched += 0.65;
          matchedCount += 0.65;
          weighted += w * 0.65;
        }
      }

      const tokenCoverage = stems.length ? matched / stems.length : 0;
      const idfCoverage = weight ? weighted / weight : 0;
      const synonymCoverage = stems.length ? matchedCount / stems.length : 0;
      const exactExample = profile.normSet.has(norm) ? 1 : 0;
      const queryLength = Math.min(stems.length, 10) / 10;
      const intentTokens = Math.min(profile.contentTokens.size, 80) / 80;
      const intentPrior = Math.min(1, Math.log(1 + profile.exampleCount) / 3);
      const lengthRatio = profile.avgLength
        ? Math.min(stems.length, profile.avgLength) / Math.max(stems.length, profile.avgLength)
        : 0;

      return [
        1,
        maxExampleSim,
        top3,
        tokenCoverage,
        idfCoverage,
        synonymCoverage,
        exactExample,
        lengthRatio,
        intentPrior,
        queryLength,
        intentTokens,
        bigramSim,
        ordered / Math.max(1, stems.length)
      ];
    }

    scorePrepared(prepared, profileId) {
      const profile = this.byId.get(profileId);
      if (!profile) return 0;

      const features = this.features('', profile, prepared);
      let z = 0;
      for (let i = 0; i < features.length; i++) {
        z += features[i] * (this.weights[i] || 0);
      }

      return sigmoid(z);
    }

    rankPrepared(prepared, limit) {
      const results = [];

      for (const profile of this.profiles) {
        const features = this.features('', profile, prepared);
        let z = 0;
        for (let i = 0; i < features.length; i++) {
          z += features[i] * (this.weights[i] || 0);
        }
        results.push({ id: profile.id, score: sigmoid(z), features });
      }

      results.sort((a, b) => b.score - a.score);
      return limit ? results.slice(0, limit) : results;
    }

    prepare(query) {
      const norm = normalize(query);
      const content = contentNorm(norm);
      const contentStems = content.split(' ').filter(Boolean).map(stem);
      return {
        norm,
        stems: norm.split(' ').filter(Boolean).map(stem),
        contentNorm: content,
        contentStems,
        contentBigrams: charBigrams(content)
      };
    }

    score(query, profileId) {
      return this.scorePrepared(this.prepare(query), profileId);
    }

    rank(query, limit) {
      return this.rankPrepared(this.prepare(query), limit);
    }
  }

  global.BotRanker = {
    Ranker,
    FEATURE_NAMES,
    DEFAULT_WEIGHTS,
    normalize,
    stem,
    textSimilarity,
    charBigrams,
    bigramSimilarity,
    sigmoid
  };
})(typeof window !== 'undefined' ? window : globalThis);
