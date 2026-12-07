/* =========================================================================
   rag.js — гибридный локальный RAG.

   query planning → несколько подзапросов → BM25 + эмбеддинги по каждому
   → reciprocal rank fusion → reranker → extractive-синтез из пассажей.

   Ответ собирается только из найденных предложений. Низкая уверенность —
   отказ. Веса reranker лежат в js/rag-weights.js и могут переобучаться.
   ========================================================================= */

(function (global) {
  'use strict';

  const STOP = new Set([
    'и', 'в', 'во', 'на', 'с', 'со', 'к', 'ко', 'о', 'об', 'от', 'до', 'по',
    'за', 'из', 'у', 'же', 'ли', 'бы', 'что', 'как', 'это', 'я', 'ты', 'он',
    'она', 'мы', 'вы', 'они', 'мне', 'меня', 'тебя', 'нас', 'вас', 'мой',
    'моя', 'моё', 'мое', 'твой', 'свой', 'а', 'но', 'или', 'не', 'ни', 'нет',
    'да', 'если', 'то', 'так', 'вот', 'для', 'при', 'про', 'через', 'после',
    'перед', 'над', 'под', 'без', 'чем', 'кто', 'где', 'когда', 'почему',
    'зачем', 'сколько', 'какой', 'какая', 'какое', 'какие'
  ]);

  const RU_ENDINGS = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми',
    'ими', 'ешь', 'ете', 'ишь', 'ите', 'ать', 'ять', 'ить', 'еть', 'уть',
    'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ых', 'их', 'ом', 'ем', 'ой', 'ей',
    'ую', 'юю', 'ам', 'ям', 'ах', 'ях', 'ов', 'ев', 'ы', 'и', 'а', 'я', 'у',
    'ю', 'е', 'о', 'ь'];

  const SYNONYMS = [
    [/(?:^|\s)комп(?:ьютер)?(?=\s|$)/g, ' компьютер '],
    [/(?:^|\s)ноут(?:бук)?(?=\s|$)/g, ' ноутбук '],
    [/(?:^|\s)инет(?=\s|$)/g, ' интернет '],
    [/(?:^|\s)зп(?=\s|$)/g, ' зарплата '],
    [/(?:^|\s)вр(?=\s|$)/g, ' врач '],
    [/(?:^|\s)тел(?=\s|$)/g, ' телефон '],
    [/(?:^|\s)ща(?=\s|$)/g, ' сейчас '],
    [/(?:^|\s)норм(?=\s|$)/g, ' нормально ']
  ];

  const FILLERS = [
    'подскажи', 'скажи', 'расскажи', 'объясни', 'пожалуйста', 'можешь',
    'не мог бы', 'хочу узнать', 'интересно', 'слушай', 'кстати'
  ];

  const DEFAULT_WEIGHTS = {
    lexical: 0.45,
    semantic: 0.55,
    overlap: 0.12,
    intent: 0.06,
    length: 0.03,
    question: 0.04,
    step: 0.02,
    priority: 0.08
  };

  const weights = Object.assign({}, DEFAULT_WEIGHTS, global.BOT_RAG_WEIGHTS || {});

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ').trim();
  }

  function stem(token) {
    let value = String(token || '');
    if (value.length <= 3) return value;
    for (const ending of RU_ENDINGS) {
      if (value.length - ending.length >= 3 && value.endsWith(ending)) {
        return value.slice(0, -ending.length);
      }
    }
    return value;
  }

  function tokenize(text) {
    return normalize(text).split(/\s+/)
      .filter(token => token.length >= 3 && !STOP.has(token))
      .map(stem);
  }

  function cosine(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
  }

  function applySynonyms(text) {
    let value = ` ${text} `;
    for (const [pattern, replacement] of SYNONYMS) {
      value = value.replace(pattern, replacement);
    }
    return value.replace(/\s+/g, ' ').trim();
  }

  function stripFillers(text) {
    let value = ` ${text} `;
    for (const filler of FILLERS) {
      const pattern = new RegExp(`(?:^|\\s)${filler.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'gi');
      value = value.replace(pattern, ' ');
    }
    return value.replace(/\s+/g, ' ').trim();
  }

  function plan(query) {
    let base = stripFillers(normalize(query));
    base = applySynonyms(base);
    if (!base) return [];

    const cleaned = base.replace(/[?!.…]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];

    const parts = [];

    // Сложные вопросы: «почему X и что делать», «как A, а также B».
    const compound = cleaned.split(/\s+(?:а\s+также|и\s+ещ[её]|и)\s+/);
    const questionMarkers = /^(?:почему|как|что|где|куда|когда|зачем|можно|стоит|кто|какой|какая|какое|какие|сколько)/;
    const shortContinuation = /^(?:что\s+делать|как\s+быть|что\s+теперь|и\s+что|а\s+что)$/;

    const isSubquestion = part => {
      const content = tokenize(part);
      return questionMarkers.test(part) &&
        content.length >= 2 &&
        !shortContinuation.test(part.trim());
    };

    if (compound.length > 1 && compound.every(isSubquestion)) {
      for (const part of compound) parts.push(part.trim());
    } else {
      parts.push(cleaned);
    }

    // Отдельные предложения тоже считаем подзапросами.
    const expanded = [];
    for (const part of parts) {
      const sentences = part.split(/(?<=[.!?])\s+/).map(item => item.trim()).filter(Boolean);
      if (sentences.length > 1) expanded.push(...sentences);
      else expanded.push(part);
    }

    return Array.from(new Set(expanded))
      .filter(item => tokenize(item).length >= 1)
      .slice(0, 3);
  }

  let built = null;

  function build() {
    if (built) return built;

    const full = global.BOT_RAG_INDEX_FULL;
    const source = Array.isArray(full) && full.length
      ? full
      : (Array.isArray(global.BOT_FAQ_INDEX) ? global.BOT_FAQ_INDEX : []);
    const usingFull = Array.isArray(full) && full.length > 0;
    if (!source.length) {
      built = { docs: [], df: new Map(), avgdl: 0 };
      return built;
    }

    const docs = [];
    const df = new Map();
    let totalLength = 0;

    for (let position = 0; position < source.length; position++) {
      const item = source[position];
      if (!item || !item.a) continue;

      const text = `${item.q || ''} ${item.a}`;
      const tokens = tokenize(text);
      if (!tokens.length) continue;

      const tf = new Map();
      for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
      for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);

      totalLength += tokens.length;
      docs.push({
        position,
        item,
        tf,
        length: tokens.length,
        questionTokens: new Set(tokenize(item.q || '')),
        answer: String(item.a || '').trim(),
        vector: Array.isArray(item.v) ? item.v : null,
        intent: item.intent || '',
        priority: usingFull ? 0 : 0.06
      });
    }

    // Приоритетные проверенные ответы: FAQ-пары и расширенная база.
    const embeddings = global.BotEmbeddings;
    const canVector = embeddings && typeof embeddings.textVector === 'function' &&
      (typeof embeddings.isReady !== 'function' || embeddings.isReady());

    let extraPosition = source.length;

    if (usingFull) {
      const curated = Array.isArray(global.BOT_FAQ_INDEX) ? global.BOT_FAQ_INDEX : [];
      for (const item of curated) {
        if (!item || !item.q || !item.a) continue;

        const text = `${item.q} ${item.a}`;
        const tokens = tokenize(text);
        if (!tokens.length) continue;

        const tf = new Map();
        for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
        for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);

        totalLength += tokens.length;
        docs.push({
          position: extraPosition++,
          item,
          tf,
          length: tokens.length,
          questionTokens: new Set(tokenize(item.q)),
          answer: String(item.a).trim(),
          vector: Array.isArray(item.v) ? item.v : (canVector ? embeddings.textVector(text) : null),
          intent: item.intent || 'curated',
          priority: 0.06
        });
      }
    }

    // Расширенная база Q&A: темы, которых нет в 1800 FAQ-парах.
    const extra = Array.isArray(global.BOT_RAG_EXTRA) ? global.BOT_RAG_EXTRA : [];

    for (const item of extra) {
      if (!item || !item.q || !item.a) continue;

      const text = `${item.q} ${item.a}`;
      const tokens = tokenize(text);
      if (!tokens.length) continue;

      const tf = new Map();
      for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
      for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);

      totalLength += tokens.length;
      docs.push({
        position: extraPosition++,
        item,
        tf,
        length: tokens.length,
        questionTokens: new Set(tokenize(item.q)),
        answer: String(item.a).trim(),
        vector: canVector ? embeddings.textVector(text) : null,
        intent: item.intent || 'extra',
        priority: 0.08
      });
    }

    // Дополняем корпус проверенными советами композера: так RAG видит
    // темы, которых нет в 1800 FAQ-парах, но которые уже проработаны
    // в интентах.
    const intents = Array.isArray(global.BOT_INTENTS) ? global.BOT_INTENTS : [];
    const composer = global.BotComposer;

    for (const intent of intents) {
      if (!intent || !intent.id || !Array.isArray(intent.examples) || !intent.examples.length) continue;
      if (!composer || typeof composer.adviceFor !== 'function') continue;

      const advice = composer.adviceFor(intent.id);
      const plan = typeof composer.planFor === 'function' ? composer.planFor(intent.id) : '';
      const answer = (Array.isArray(advice) && advice.find(item => item && item.length > 30)) || plan || '';
      if (!answer || answer.includes('{')) continue;

      for (const example of intent.examples.slice(0, 2)) {
        const q = String(example || '').trim();
        if (!q) continue;

        const text = `${q} ${answer}`;
        const tokens = tokenize(text);
        if (!tokens.length) continue;

        const tf = new Map();
        for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
        for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);

        totalLength += tokens.length;
        docs.push({
          position: extraPosition++,
          item: { q, a: answer, intent: intent.id },
          tf,
          length: tokens.length,
          questionTokens: new Set(tokenize(q)),
          answer,
          vector: canVector ? embeddings.textVector(text) : null,
          intent: intent.id,
          priority: 0.03
        });
      }
    }

    built = {
      docs,
      df,
      avgdl: docs.length ? totalLength / docs.length : 1
    };
    return built;
  }

  function bm25(queryTokens, doc, model) {
    const k1 = 1.5;
    const b = 0.75;
    const N = model.docs.length;
    let score = 0;

    for (const token of queryTokens) {
      const tf = doc.tf.get(token) || 0;
      if (!tf) continue;
      const df = model.df.get(token) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * doc.length / model.avgdl));
    }

    return score;
  }

  function hasStep(answer) {
    return /\d\)|начни|попробуй|шаг|сначала|затем|после этого/i.test(answer);
  }

  function featuresFor(queryTokens, doc, model, options) {
    const lexical = bm25(queryTokens, doc, model);
    const semantic = doc.vector && options.vector
      ? Math.max(0, cosine(options.vector, doc.vector))
      : 0;
    const overlap = queryTokens.length
      ? queryTokens.filter(token => doc.tf.has(token)).length / queryTokens.length
      : 0;
    const questionOverlap = queryTokens.length
      ? queryTokens.filter(token => doc.questionTokens.has(token)).length / queryTokens.length
      : 0;

    return {
      lexical,
      semantic,
      overlap,
      questionOverlap,
      intentMatch: options.intentId && doc.intent === options.intentId ? 1 : 0,
      lengthOk: doc.answer.length >= 45 && doc.answer.length <= 260 ? 1 : 0,
      step: hasStep(doc.answer) ? 1 : 0,
      priority: doc.priority || 0
    };
  }

  function scoreFeatures(features, maxLexical, activeWeights) {
    const w = activeWeights || weights;
    const lexicalNorm = features.lexical / (maxLexical || 1);
    return w.lexical * lexicalNorm +
      w.semantic * features.semantic +
      w.overlap * features.overlap +
      w.question * features.questionOverlap +
      w.intent * features.intentMatch +
      w.length * features.lengthOk +
      w.step * features.step +
      w.priority * features.priority;
  }

  function retrieveOne(query, options) {
    const embeddings = options.embeddings;
    const queryTokens = tokenize(query);
    if (!queryTokens.length) return [];

    const model = options.model;
    const vector = embeddings.textVector(query);
    if (!vector || !vector.length) return [];

    const known = queryTokens.filter(token => model.df.has(token)).length;
    if (known / queryTokens.length < 0.5) return [];

    const candidates = [];
    for (const doc of model.docs) {
      candidates.push({
        doc,
        features: featuresFor(queryTokens, doc, model, { vector, intentId: options.intentId })
      });
    }

    const maxLexical = candidates.reduce((max, item) => Math.max(max, item.features.lexical), 0) || 1;
    for (const item of candidates) item.score = scoreFeatures(item.features, maxLexical, options.weights);
    candidates.sort((a, b) => b.score - a.score);
    return candidates.slice(0, 10);
  }

  function retrieve(query, options) {
    const embeddings = global.BotEmbeddings;
    if (!embeddings || typeof embeddings.textVector !== 'function') return [];
    if (typeof embeddings.isReady === 'function' && !embeddings.isReady()) return [];

    const model = build();
    if (!model.docs.length) return [];

    const planItems = Array.isArray(options && options.plan) && options.plan.length
      ? options.plan
      : plan(query);

    const merged = new Map();
    const perQuery = [];

    planItems.forEach((subquery, index) => {
      const ranked = retrieveOne(subquery, {
        embeddings,
        model,
        intentId: options && options.intentId,
        weights: options && options.weights
      });
      perQuery.push({ query: subquery, ranked });

      ranked.forEach((item, rank) => {
        const key = item.doc.position;
        if (!merged.has(key)) {
          merged.set(key, {
            doc: item.doc,
            features: item.features,
            bestScore: item.score,
            rrf: 0,
            hits: 0
          });
        }
        const entry = merged.get(key);
        entry.bestScore = Math.max(entry.bestScore, item.score);
        entry.rrf += 1 / (60 + rank + 1);
        entry.hits += 1;
      });
    });

    const candidates = Array.from(merged.values()).map(item => ({
      ...item,
      score: item.bestScore * 0.75 + (item.rrf * 60) * 0.25 + (item.hits - 1) * 0.03
    }));

    candidates.sort((a, b) => b.score - a.score);
    return { candidates, perQuery, plan: planItems };
  }

  function splitSentences(text) {
    return String(text || '')
      .split(/(?<=[.!?…])\s+/)
      .map(item => item.trim())
      .filter(item => item.length >= 20);
  }

  function similarity(a, b) {
    const left = new Set(tokenize(a));
    const right = new Set(tokenize(b));
    if (!left.size || !right.size) return 0;
    let common = 0;
    for (const token of left) if (right.has(token)) common++;
    return common / Math.max(left.size, right.size);
  }

  function pickExtra(core, candidates, queryTokens) {
    const querySet = new Set(queryTokens);

    for (const candidate of candidates) {
      for (const sentence of splitSentences(candidate.doc.answer)) {
        if (core.includes(sentence) || similarity(core, sentence) > 0.55) continue;
        const tokens = tokenize(sentence);
        const overlap = tokens.filter(token => querySet.has(token)).length;
        const useful = overlap >= 1 && candidate.score >= candidates[0].score * 0.92;
        if (useful && core.length + sentence.length <= 420) return sentence;
      }
    }

    return '';
  }

  function answer(query, options) {
    const embeddings = global.BotEmbeddings;
    if (!embeddings || typeof embeddings.textVector !== 'function') return null;
    if (typeof embeddings.isReady === 'function' && !embeddings.isReady()) return null;

    const planItems = options && options.single
      ? [normalize(query)]
      : plan(query);
    if (!planItems.length) return null;

    const result = retrieve(query, { ...options, plan: planItems });
    const top = result.candidates.slice(0, 8);
    const best = top[0];
    const second = top[1];

    if (!best || best.score < 0.62) return null;
    if (best.features.semantic < 0.32 && best.features.overlap < 0.5) return null;
    if (planItems.length < 2 && second && best.score - second.score < 0.005 &&
        similarity(best.doc.answer, second.doc.answer) < 0.1 &&
        best.features.semantic < 0.55) {
      return null;
    }

    const core = String(best.doc.answer).trim();
    if (!core) return null;

    const queryTokens = tokenize(planItems.join(' '));
    const extras = [];
    const covered = [];

    for (const item of result.perQuery) {
      const hit = item.ranked[0];
      if (hit && hit.score >= 0.6) covered.push(item.query);
    }

    if (planItems.length > 1) {
      // Составной вопрос: добавляем ответ по второй части, а не случайное
      // предложение из общего топа.
      for (const item of result.perQuery) {
        const hit = item.ranked[0];
        if (!hit || hit.doc.position === best.doc.position || hit.score < 0.55) continue;
        const part = String(hit.doc.answer).trim();
        if (!part || similarity(core, part) > 0.5) continue;
        if (!extras.includes(part)) extras.push(part);
        if (extras.length >= 2) break;
      }
    } else {
      for (const item of top.slice(1, 5)) {
        if (item.doc.intent !== best.doc.intent) continue;
        const extra = pickExtra(core + ' ' + extras.join(' '), [item], queryTokens);
        if (extra && !extras.includes(extra)) extras.push(extra);
        if (extras.length >= 2) break;
      }
    }

    let text = core;
    if (extras.length) {
      text += extras.length > 1
        ? `\n\nТакже:\n${extras.map(item => `— ${item}`).join('\n')}`
        : `\n\nТакже: ${extras[0]}`;
    }
    if (planItems.length > 1 && covered.length < planItems.length) {
      text += '\n\nПо второй части вопроса пока не нашёл надёжного ответа.';
    }

    return {
      text,
      intentId: best.doc.intent || (options && options.intentId) || 'rag',
      score: best.score,
      confidence: Number(best.score.toFixed(3)),
      rag: true,
      plan: planItems,
      covered,
      sources: top.slice(0, 6).map(item => ({
        q: item.doc.item.q,
        a: item.doc.answer,
        intent: item.doc.intent,
        score: Number(item.score.toFixed(3))
      }))
    };
  }

  global.BotRag = {
    answer,
    retrieve,
    plan,
    build,
    weights,
    debug: {
      tokenize,
      stem,
      normalize,
      cosine,
      similarity,
      bm25,
      featuresFor,
      scoreFeatures,
      weights
    },
    size: () => build().docs.length
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = global.BotRag;
})(typeof window !== 'undefined' ? window : globalThis);
