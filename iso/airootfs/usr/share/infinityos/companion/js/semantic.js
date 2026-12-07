/* =========================================================================
   semantic.js — семантическая память на PPMI + random projection.

   Без нейросетей и внешних сервисов:
   1) строим матрицу совместной встречаемости слов по примерам тем;
   2) считаем PPMI — насколько слова связаны сильнее случайного;
   3) проецируем разреженные векторы в 64 измерения детерминированной
      случайной матрицей (Rademacher projection);
   4) сравниваем тексты косинусом.

   Векторы не сохраняются на диск: они детерминированно пересобираются
   из статического корпуса при загрузке.
   ========================================================================= */

(function (global) {
  'use strict';

  const DIM = 128;
  const WINDOW = 5;
  const MIN_COUNT = 2;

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
    'надо', 'нужно', 'хочу', 'хочешь', 'можешь', 'давай', 'давайте',
    'расскажи', 'посоветуй', 'подскажи', 'пожалуйста', 'немного'
  ]);

  const SUFFIXES = [
    'иями', 'ями', 'ами', 'ией', 'иях', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими',
    'ешь', 'ишь', 'ете', 'ите', 'ует', 'уют', 'ает', 'ают', 'ить', 'ать', 'ять',
    'ться', 'тся', 'ешься', 'ишься', 'ов', 'ев', 'ах', 'ях', 'ой', 'ый', 'ий',
    'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ем', 'ом', 'ам', 'ям',
    'ли', 'ла', 'ло', 'ют', 'ут', 'ат', 'ят', 'ть', 'ся', 'сь',
    'а', 'я', 'ы', 'и', 'у', 'ю', 'е', 'о'
  ];

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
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

  function tokensOf(text) {
    return normalize(text)
      .split(' ')
      .filter(token => token.length >= 2 && !STOP.has(token))
      .map(stem);
  }

  // Для fastText «ё» — отдельная буква: не складываем её с «е», иначе
  // часть слов уйдёт в OOV. Стемминг тоже не нужен — субворды справятся.
  function embeddingWords(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-zа-яё0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(word => word.length >= 2 && !STOP.has(word));
  }

  // Детерминированный знак случайной проекции: зависит только от индексов,
  // поэтому матрица не хранится в памяти и одинакова между запусками.
  function projectionSign(row, column) {
    let hash = (row * 73856093) ^ (column * 19349663) ^ 0x9e3779b9;
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    hash ^= hash >>> 16;
    return (hash & 1) ? 1 : -1;
  }

  function cosine(a, b) {
    if (!a || !b) return 0;

    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    if (!normA || !normB) return 0;
    return dot / Math.sqrt(normA * normB);
  }

  class SemanticMemory {
    constructor(intents, options) {
      const config = options || {};
      this.dim = config.dim || DIM;
      this.window = config.window || WINDOW;
      this.minCount = config.minCount || MIN_COUNT;
      this.vectors = new Map();
      this.intentVectors = new Map();
      this.exampleVectors = new Map();
      this.exampleTokens = new Map();
      this.corpusSize = 0;

      // Обучаемые fastText-векторы подключаются отдельно и асинхронно.
      // Пока их нет, работает прежний PPMI-режим.
      this.intents = [];
      this.embeddingExamples = new Map();
      this.embeddingReady = false;

      this.build(intents);
    }

    build(intents) {
      if (Array.isArray(intents)) this.intents = intents;
      const documents = [];

      for (const intent of Array.isArray(intents) ? intents : []) {
        const phrases = Array.isArray(intent.examples) ? intent.examples : [];
        for (const phrase of phrases) {
          const tokens = tokensOf(phrase);
          if (tokens.length) documents.push(tokens);
        }
      }

      if (!documents.length) return;

      this.corpusSize = documents.length;

      // Частота токена по темам: нужна, чтобы отличать редкие
      // содержательные слова («готов») от общих («научи», «хочу»).
      // Считаем именно темы, а не примеры, иначе редкое слово получает
      // большой вес только потому, что у темы много формулировок.
      const tokenIntents = new Map();
      let intentCount = 0;

      for (const intent of Array.isArray(intents) ? intents : []) {
        const phrases = Array.isArray(intent.examples) ? intent.examples : [];
        const seen = new Set();
        for (const phrase of phrases) {
          for (const token of tokensOf(phrase)) seen.add(token);
        }
        if (seen.size) intentCount++;
        for (const token of seen) {
          if (!tokenIntents.has(token)) tokenIntents.set(token, new Set());
          tokenIntents.get(token).add(intent.id);
        }
      }

      this.totalIntents = intentCount;
      this.tokenIdf = new Map();
      for (const [token, ids] of tokenIntents) {
        this.tokenIdf.set(
          token,
          Math.log((intentCount + 1) / (ids.size + 1)) + 1
        );
      }

      const counts = new Map();
      for (const document of documents) {
        for (const token of document) {
          counts.set(token, (counts.get(token) || 0) + 1);
        }
      }

      const vocabulary = Array.from(counts.entries())
        .filter(([, count]) => count >= this.minCount)
        .map(([token]) => token);

      const index = new Map(vocabulary.map((token, i) => [token, i]));
      const size = vocabulary.length;

      if (!size) return;

      const cooc = new Map();
      let totalPairs = 0;

      for (const document of documents) {
        const known = document.filter(token => index.has(token));
        for (let i = 0; i < known.length; i++) {
          for (let j = i + 1; j < Math.min(known.length, i + this.window); j++) {
            const a = index.get(known[i]);
            const b = index.get(known[j]);
            if (a === b) continue;
            const key = a < b ? a + '|' + b : b + '|' + a;
            cooc.set(key, (cooc.get(key) || 0) + 1);
            totalPairs++;
          }
        }
      }

      if (!totalPairs) return;

      const rowSums = new Float64Array(size);
      for (const [key, value] of cooc) {
        const [a, b] = key.split('|').map(Number);
        rowSums[a] += value;
        rowSums[b] += value;
      }

      // Разреженные PPMI-векторы по строкам.
      const ppmiRows = Array.from({ length: size }, () => new Map());

      for (const [key, value] of cooc) {
        const [a, b] = key.split('|').map(Number);
        const pmi = Math.log((value * totalPairs) / (rowSums[a] * rowSums[b]));
        if (pmi <= 0) continue;

        ppmiRows[a].set(b, pmi);
        ppmiRows[b].set(a, pmi);
      }

      const scale = 1 / Math.sqrt(this.dim);

      for (let row = 0; row < size; row++) {
        const vector = new Float32Array(this.dim);
        let empty = true;

        for (const [column, weight] of ppmiRows[row]) {
          empty = false;
          for (let k = 0; k < this.dim; k++) {
            vector[k] += weight * projectionSign(column, k) * scale;
          }
        }

        if (!empty) this.vectors.set(vocabulary[row], vector);
      }

      // Векторы отдельных примеров вместе с их содержательными токенами.
      // Токены нужны как страховка: косинус по проекции иногда равен 1 из-за
      // одного общего слова («научиться»), такое совпадение нельзя принимать.
      for (const intent of Array.isArray(intents) ? intents : []) {
        const phrases = Array.isArray(intent.examples) ? intent.examples : [];
        const items = [];

        for (const phrase of phrases) {
          const vector = this.vector(phrase);
          if (!vector) continue;
          items.push({ vector, tokens: tokensOf(phrase) });
        }

        if (!items.length) continue;

        this.exampleVectors.set(intent.id, items);

        const centroid = new Float32Array(this.dim);
        for (const item of items) {
          for (let k = 0; k < this.dim; k++) centroid[k] += item.vector[k];
        }

        this.intentVectors.set(intent.id, centroid);
      }
    }

    /* ------------------- обучаемые fastText-векторы ------------------- */

    hasEmbeddingModel() {
      return !!(
        global.BotEmbeddings &&
        typeof global.BotEmbeddings.isReady === 'function' &&
        global.BotEmbeddings.isReady()
      );
    }

    embeddingsReady() {
      if (!this.hasEmbeddingModel()) return false;

      // Модель могла загрузиться раньше, чем движок создал SemanticMemory.
      // Тогда лениво пересобираем векторы примеров при первом обращении.
      if (!this.embeddingReady && this.intents && this.intents.length) {
        this.refreshEmbeddings();
      }

      return !!this.embeddingReady;
    }

    // Вызывается после асинхронной загрузки модели. Векторы примеров
    // считаются один раз, чтобы поиск темы не зависел от порядка загрузки.
    refreshEmbeddings() {
      if (!global.BotEmbeddings || typeof global.BotEmbeddings.wordVector !== 'function') {
        return false;
      }
      if (typeof global.BotEmbeddings.isReady === 'function' && !global.BotEmbeddings.isReady()) {
        return false;
      }

      const examples = new Map();

      for (const intent of this.intents) {
        if (!intent || !intent.id) continue;
        const vectors = [];
        const phrases = Array.isArray(intent.examples) ? intent.examples : [];

        for (const phrase of phrases) {
          const vector = this.embeddingVector(phrase);
          if (vector) vectors.push(vector);
        }

        if (vectors.length) examples.set(intent.id, vectors);
      }

      this.embeddingExamples = examples;
      this.embeddingReady = examples.size > 0;
      return this.embeddingReady;
    }

    // Вектор текста по содержательным словам: служебные слова не должны
    // размывать среднее («как», «что», «расскажи»).
    embeddingVector(text) {
      if (!this.hasEmbeddingModel()) return null;

      const words = embeddingWords(text);
      if (!words.length) return null;

      const vectors = [];

      for (const word of words) {
        const vector = global.BotEmbeddings.wordVector(word);
        if (vector) vectors.push(vector);
      }

      if (!vectors.length) return null;

      const size = vectors[0].length;
      const result = new Float32Array(size);

      for (const vector of vectors) {
        for (let i = 0; i < size; i++) result[i] += vector[i];
      }

      for (let i = 0; i < size; i++) result[i] /= vectors.length;
      return result;
    }

    // Полный скор каждого примера темы. Возвращает Map, чтобы вызывающий
    // код мог сравнить первую и вторую тему и гибридировать сигналы.
    embeddingIntentScores(text) {
      if (!this.embeddingsReady()) return null;

      const query = this.embeddingVector(text);
      if (!query) return null;

      const scores = new Map();

      for (const [id, vectors] of this.embeddingExamples) {
        let best = -1;

        for (const vector of vectors) {
          const score = global.BotEmbeddings.cosine(query, vector);
          if (score > best) best = score;
        }

        if (best >= 0) scores.set(id, best);
      }

      return scores;
    }

    embeddingNearestIntent(text) {
      if (!this.embeddingsReady()) return null;

      const scoreMap = this.embeddingIntentScores(text);
      if (!scoreMap || !scoreMap.size) return null;

      const scores = Array.from(scoreMap.entries()).sort((a, b) => b[1] - a[1]);
      const first = scores[0];
      const second = scores[1] || [null, 0];

      return {
        id: first[0],
        score: first[1],
        secondId: second[0],
        secondScore: second[1],
        margin: first[1] - second[1],
        source: 'embeddings'
      };
    }

    // Лексический скор по каждой теме, а не только лучший. Это нужно,
    // чтобы гибрид понимал и перефразы (fastText), и редкие точные слова.
    lexicalIntentScores(text) {
      const query = this.vector(text);
      if (!query) return null;

      const queryTokens = Array.from(new Set(tokensOf(text)));
      if (!queryTokens.length) return null;

      let queryMass = 0;
      for (const token of queryTokens) queryMass += this.idf(token);
      if (!queryMass) return null;

      const scores = new Map();

      for (const [id, items] of this.exampleVectors) {
        for (const item of items) {
          let sharedMass = 0;
          let overlap = 0;

          for (const token of new Set(item.tokens)) {
            if (queryTokens.indexOf(token) === -1) continue;
            sharedMass += this.idf(token);
            overlap++;
          }

          if (!overlap) continue;

          const coverage = sharedMass / queryMass;
          if (coverage < 0.45) continue;

          const score = cosine(query, item.vector);
          const current = scores.get(id);

          if (!current || coverage > current.coverage + 0.02 ||
              (Math.abs(coverage - current.coverage) <= 0.02 && score > current.score)) {
            scores.set(id, { score, coverage, overlap });
          }
        }
      }

      return scores;
    }

    // Основной ранкер для semantic fallback: эмбеддинги дают обобщение,
    // PPMI — точное совпадение редких слов. Одиночный сигнал занижается,
    // совпадение двух сигналов получает небольшую прибавку.
    combinedNearestIntent(text) {
      const embeddingScores = this.embeddingIntentScores(text);
      const lexicalScores = this.lexicalIntentScores(text);

      if (!embeddingScores && !lexicalScores) return null;

      const ids = new Set();
      if (embeddingScores) for (const id of embeddingScores.keys()) ids.add(id);
      if (lexicalScores) for (const id of lexicalScores.keys()) ids.add(id);

      const ranked = [];

      for (const id of ids) {
        const emb = embeddingScores ? (embeddingScores.get(id) || 0) : 0;
        const lex = lexicalScores ? lexicalScores.get(id) : null;
        const lexicalScore = lex ? Math.max(0, Math.min(1, lex.score)) : 0;
        const coverage = lex ? Math.min(1, Math.max(0, lex.coverage)) : 0;
        const lexical = 0.65 * lexicalScore + 0.35 * coverage;

        let score;
        let source;

        if (emb > 0 && lexical > 0) {
          score = 0.72 * emb + 0.28 * lexical;
          if (lexical >= 0.55) score += 0.05;
          source = 'hybrid';
        } else if (emb > 0) {
          score = emb * 0.94;
          source = 'embeddings';
        } else {
          score = lexical * 0.82;
          source = 'lexical';
        }

        ranked.push({
          id,
          score: Math.max(0, Math.min(1, score)),
          embeddingScore: emb,
          lexicalScore,
          coverage,
          source
        });
      }

      if (!ranked.length) return null;

      ranked.sort((a, b) => b.score - a.score);

      const first = ranked[0];
      const second = ranked[1] || { id: null, score: 0 };

      return Object.assign({}, first, {
        secondId: second.id,
        secondScore: second.score,
        margin: first.score - second.score
      });
    }

    embeddingScoreForIntent(intentId, text) {
      if (!this.embeddingsReady() || !intentId) return 0;

      const vectors = this.embeddingExamples.get(intentId);
      if (!vectors || !vectors.length) return 0;

      const query = typeof text === 'string' ? this.embeddingVector(text) : text;
      if (!query) return 0;

      let best = 0;

      for (const vector of vectors) {
        const score = global.BotEmbeddings.cosine(query, vector);
        if (score > best) best = score;
      }

      return best;
    }

    vector(text) {
      const tokens = tokensOf(text);
      if (!tokens.length) return null;

      const result = new Float32Array(this.dim);
      let used = 0;

      for (const token of tokens) {
        const vector = this.vectors.get(token);
        if (!vector) continue;
        used++;
        for (let k = 0; k < this.dim; k++) result[k] += vector[k];
      }

      if (!used) return null;

      for (let k = 0; k < this.dim; k++) result[k] /= used;
      return result;
    }

    similarity(a, b) {
      const lexical = cosine(this.vector(a), this.vector(b));

      if (this.embeddingsReady()) {
        const left = this.embeddingVector(a);
        const right = this.embeddingVector(b);

        if (left && right) {
          return lexical * 0.45 + global.BotEmbeddings.cosine(left, right) * 0.55;
        }
      }

      return lexical;
    }

    idf(token) {
      return this.tokenIdf ? (this.tokenIdf.get(token) || 1) : 1;
    }

    // Гибрид: если обученные векторы уже загружены, они дают обобщение
    // на перефразы, а PPMI остаётся точным сигналом на редких словах.
    nearestIntent(text) {
      if (this.embeddingsReady()) return this.combinedNearestIntent(text);
      return this.lexicalNearestIntent(text);
    }

    // Лексический ближайший пример. Реализация вынесена в
    // lexicalIntentScores, где считаются все кандидаты сразу.
    lexicalNearestIntent(text) {
      const scores = this.lexicalIntentScores(text);
      if (!scores || !scores.size) return null;

      const ranked = Array.from(scores.entries())
        .map(([id, value]) => Object.assign({ id }, value))
        .sort((a, b) => b.coverage - a.coverage || b.score - a.score);

      return ranked[0];
    }

    nearestText(text, items, textOf, limit) {
      const query = this.vector(text);
      if (!query) return [];

      const getText = typeof textOf === 'function'
        ? textOf
        : item => (typeof item === 'string' ? item : item.text);

      const scored = [];

      for (const item of Array.isArray(items) ? items : []) {
        const value = String(getText(item) || '');
        if (!value) continue;
        const vector = this.vector(value);
        if (!vector) continue;
        scored.push({ item, score: cosine(query, vector) });
      }

      scored.sort((a, b) => b.score - a.score);
      return limit ? scored.slice(0, limit) : scored;
    }
  }

  global.BotSemantic = {
    SemanticMemory,
    normalize,
    stem,
    tokensOf,
    cosine,
    projectionSign
  };
})(typeof window !== 'undefined' ? window : globalThis);
