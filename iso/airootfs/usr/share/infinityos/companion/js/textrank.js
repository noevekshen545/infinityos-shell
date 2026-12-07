/* =========================================================================
   textrank.js — TextRank-сводка и граф фактов без внешних библиотек.

   TextRank:
   - текст режется на предложения;
   - предложения сравниваются по пересечению значимых основ слов;
   - итеративно считается «важность» предложения в графе (PageRank);
   - в сводку попадают самые важные предложения в исходном порядке.

   Граф фактов:
   - узлы — статьи базы знаний, рёбра — общие редкие термины;
   - вес ребра растёт с редкостью термина (IDF);
   - граф строится лениво и только по фактам, прошедшим гейт качества.
   ========================================================================= */

(function (global) {
  'use strict';

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'этот', 'эта', 'эти', 'тот',
    'что', 'чтобы', 'как', 'какой', 'какая', 'какое', 'какие', 'кто', 'где',
    'когда', 'почему', 'зачем', 'куда', 'чем', 'чего', 'про', 'об', 'обо',
    'о', 'на', 'в', 'во', 'с', 'со', 'по', 'для', 'из', 'от', 'до', 'при',
    'за', 'над', 'под', 'без', 'к', 'ко', 'у', 'же', 'ли', 'бы', 'есть',
    'был', 'была', 'было', 'быть', 'бывают', 'является', 'являются', 'также',
    'я', 'ты', 'он', 'она', 'оно', 'мы', 'вы', 'они', 'мне', 'меня', 'тебя',
    'нас', 'вас', 'мой', 'моя', 'твой', 'свой', 'весь', 'всё', 'все', 'так',
    'там', 'тут', 'здесь', 'очень', 'просто', 'можно', 'надо', 'нужно', 'их',
    'его', 'её', 'ее', 'им', 'ими', 'них', 'нее', 'нему', 'этом', 'этого'
  ]);

  const SUFFIXES = [
    'иями', 'ями', 'ами', 'ией', 'иях', 'ого', 'его', 'ому', 'ему', 'ыми',
    'ими', 'ешь', 'ишь', 'ете', 'ите', 'ует', 'уют', 'ает', 'ают', 'ить',
    'ать', 'ять', 'ться', 'тся', 'ов', 'ев', 'ах', 'ях', 'ой', 'ый', 'ий',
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
      .filter(token => token.length >= 3 && !STOP.has(token))
      .map(stem);
  }

  function splitSentences(text) {
    const source = String(text || '').replace(/\s+/g, ' ').trim();
    if (!source) return [];

    const parts = source.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [];
    return parts
      .map(part => part.trim())
      .filter(part => part.length >= 18);
  }

  function sentenceSimilarity(a, b) {
    if (!a.size || !b.size) return 0;

    let common = 0;
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    for (const token of small) if (large.has(token)) common++;

    if (!common) return 0;

    const logA = Math.log(1 + a.size);
    const logB = Math.log(1 + b.size);
    return common / (logA + logB);
  }

  function summarize(text, options) {
    const config = options || {};
    const maxSentences = Math.max(1, config.sentences || 2);
    const sentences = splitSentences(text);

    if (sentences.length <= maxSentences) return String(text || '').trim();

    const limit = Math.min(sentences.length, config.maxInput || 60);
    const source = sentences.slice(0, limit);
    const tokenSets = source.map(sentence => new Set(tokensOf(sentence)));

    const size = source.length;
    const weights = new Array(size).fill(1);
    const similarity = Array.from({ length: size }, () => new Array(size).fill(0));
    const rowSum = new Array(size).fill(0);

    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) {
        const value = sentenceSimilarity(tokenSets[i], tokenSets[j]);
        if (!value) continue;
        similarity[i][j] = value;
        similarity[j][i] = value;
        rowSum[i] += value;
        rowSum[j] += value;
      }
    }

    const damping = 0.85;
    for (let iteration = 0; iteration < 30; iteration++) {
      const next = new Array(size).fill(0);

      for (let i = 0; i < size; i++) {
        let sum = 0;
        for (let j = 0; j < size; j++) {
          if (i === j || !similarity[j][i] || !rowSum[j]) continue;
          sum += similarity[j][i] / rowSum[j] * weights[j];
        }
        next[i] = (1 - damping) + damping * sum;
      }

      let delta = 0;
      for (let i = 0; i < size; i++) delta += Math.abs(next[i] - weights[i]);
      for (let i = 0; i < size; i++) weights[i] = next[i];

      if (delta < 0.001) break;
    }

    const ranked = weights
      .map((weight, index) => ({ weight, index }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, maxSentences)
      .map(item => item.index)
      .sort((a, b) => a - b);

    return ranked.map(index => source[index]).join(' ');
  }

  class FactGraph {
    constructor(facts, options) {
      const config = options || {};
      this.nodes = new Map();
      this.index = new Map();
      this.totalNodes = 0;
      this.build(facts, config);
    }

    build(facts, config) {
      if (!Array.isArray(facts)) return;

      const isGood = typeof config.isGood === 'function' ? config.isGood : null;
      const maxBucket = config.maxBucket || 24;
      const maxNeighbors = config.maxNeighbors || 12;

      // 1) Узлы и обратный индекс терминов.
      for (let position = 0; position < facts.length; position++) {
        const row = facts[position];
        if (!Array.isArray(row) || !row[0] || !row[1]) continue;
        if (isGood && !isGood(row)) continue;

        const terms = Array.from(new Set(
          tokensOf(row[0] + ' ' + (row[2] || '') + ' ' + String(row[1]).slice(0, 180))
        )).filter(token => token.length >= 3);

        if (!terms.length) continue;

        this.nodes.set(position, {
          position,
          question: row[0],
          answer: row[1],
          tag: row[2] || '',
          terms: new Set(terms)
        });

        for (const term of terms) {
          if (!this.index.has(term)) this.index.set(term, []);
          const bucket = this.index.get(term);
          if (bucket.length < 500) bucket.push(position);
        }
      }

      this.totalNodes = this.nodes.size;
      if (!this.totalNodes) return;

      // 2) IDF термина по базе.
      this.idf = new Map();
      for (const [term, bucket] of this.index) {
        this.idf.set(term, Math.log((this.totalNodes + 1) / (bucket.length + 1)) + 1);
      }

      // 3) Рёбра: только по терминам средней редкости. Очень частые слова
      //    дают клики на тысячи статей и только шумят.
      const edges = new Map();
      const pairsPerTerm = maxBucket * (maxBucket - 1) / 2;

      for (const [term, bucket] of this.index) {
        if (bucket.length < 2 || bucket.length > maxBucket) continue;

        const weight = this.idf.get(term) || 1;
        if (weight < 2.2) continue;

        const used = bucket.slice(0, maxBucket);
        for (let i = 0; i < used.length; i++) {
          for (let j = i + 1; j < used.length; j++) {
            const a = used[i];
            const b = used[j];
            const key = a < b ? a + '|' + b : b + '|' + a;
            edges.set(key, (edges.get(key) || 0) + weight);
          }
        }

        // Страховка от патологического случая: не больше N пар на термин.
        if (used.length * (used.length - 1) / 2 > pairsPerTerm) break;
      }

      // 4) Разреженный список соседей.
      this.neighbors = new Map();

      for (const [key, weight] of edges) {
        const [a, b] = key.split('|').map(Number);
        if (!this.neighbors.has(a)) this.neighbors.set(a, []);
        if (!this.neighbors.has(b)) this.neighbors.set(b, []);
        this.neighbors.get(a).push({ position: b, weight });
        this.neighbors.get(b).push({ position: a, weight });
      }

      for (const [position, list] of this.neighbors) {
        list.sort((left, right) => right.weight - left.weight);
        if (list.length > maxNeighbors) list.length = maxNeighbors;
        this.neighbors.set(position, list);
      }

      this.edgeCount = edges.size;
    }

    has(position) {
      return this.nodes.has(position);
    }

    relatedPositions(text, limit) {
      const terms = Array.from(new Set(tokensOf(text))).filter(term => term.length >= 3);
      if (!terms.length) return [];

      const scores = new Map();

      for (const term of terms) {
        const bucket = this.index.get(term);
        if (!bucket) continue;
        const weight = this.idf.get(term) || 1;
        // Слишком частые слова («тема», «слово») дают случайные связи.
        if (weight < 2.2) continue;
        for (const position of bucket) {
          scores.set(position, (scores.get(position) || 0) + weight);
        }
      }

      return Array.from(scores.entries())
        .map(([position, score]) => ({ position, score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit || 5);
    }

    neighborsOf(position, limit) {
      const list = this.neighbors ? (this.neighbors.get(position) || []) : [];
      return list.slice(0, limit || 5).map(item => ({
        position: item.position,
        weight: Math.round(item.weight * 100) / 100,
        node: this.nodes.get(item.position)
      })).filter(item => item.node);
    }

    // Кратчайший путь между двумя статьями по рёбрам графа.
    // Ограничение глубины не даёт уходить в случайные связи через
    // пол-базы: для ответа достаточно 2–3 шагов.
    pathBetween(start, goal, maxDepth) {
      const depth = Math.max(1, Math.min(5, maxDepth || 3));

      if (!this.nodes.has(start) || !this.nodes.has(goal)) return null;
      if (start === goal) return [start];

      const queue = [[start]];
      const seen = new Set([start]);

      while (queue.length) {
        const path = queue.shift();
        if (path.length > depth) continue;

        const last = path[path.length - 1];
        const list = this.neighbors ? (this.neighbors.get(last) || []) : [];

        for (const edge of list) {
          const next = edge.position;
          if (seen.has(next)) continue;

          const extended = path.concat(next);
          if (next === goal) return extended;

          seen.add(next);
          queue.push(extended);
        }
      }

      return null;
    }

    summaryOf(positions, options) {
      const parts = [];

      for (const position of positions) {
        const node = this.nodes.get(position);
        if (!node) continue;
        parts.push(node.answer);
      }

      return summarize(parts.join(' '), options);
    }
  }

  global.BotTextRank = {
    summarize,
    splitSentences,
    sentenceSimilarity,
    tokensOf,
    stem,
    normalize,
    FactGraph
  };
})(typeof window !== 'undefined' ? window : globalThis);
