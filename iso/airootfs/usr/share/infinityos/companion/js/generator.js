/* =========================================================================
   generator.js — экспериментальный слой генерации без LLM.

   Не «пишет текст нейросетью», а собирает кандидатов из проверяемых
   источников: случаев, шаблонов темы, определений и перекомбинации.
   Затем критик выбирает лучший. Всё объяснимо: видно стратегию и причины.

   Работает поверх текущего движка. По умолчанию ничего не заменяет:
   вызывающий код сам решает, использовать ли результат.
   ========================================================================= */

(function (global) {
  'use strict';

  const DEFAULT_MIN_SCORE = 45;

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function pick(list, random) {
    if (!Array.isArray(list) || !list.length) return '';
    return list[Math.floor((random || Math.random)() * list.length)];
  }

  function fillAlternatives(template, random) {
    return String(template || '').replace(/\[([^\]]+)\]/g, (match, group) => {
      const options = group.split('|');
      return pick(options, random);
    });
  }

  function fillSlots(template, frame, random) {
    const slots = (frame && frame.slots) || {};
    const facts = (frame && frame.facts) || {};
    const mood = facts.mood || slots.mood || 'нормально';

    const values = {
      name: facts.name || '',
      nameComma: facts.name ? ', ' + facts.name : '',
      city: facts.city || 'городе',
      age: facts.age || '',
      mood,
      punct: random() > 0.75 ? '!' : '.',
      emoji: '',
      word: slots.word || '',
      topic: slots.topic || (frame && frame.topicLabel) || ''
    };

    return String(template || '').replace(/\{([a-zA-Zа-яА-Я_]+)\}/g, (match, key) => {
      if (Object.prototype.hasOwnProperty.call(slots, key)) return slots[key];
      if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
      return '';
    });
  }

  function defaultRealize(template, frame, random) {
    return fillSlots(fillAlternatives(template, random), frame, random)
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?;:])/g, '$1')
      .trim();
  }

  function splitClauses(text) {
    return String(text || '')
      .split(/(?<=[.!?…])\s+/)
      .map(part => part.trim())
      .filter(part => part.length >= 12);
  }

  function Generator(options) {
    const config = options || {};

    this.cases = config.cases || null;
    this.critic = config.critic || global.BotCritic || null;
    this.random = config.random || Math.random;
    this.realize = typeof config.realize === 'function'
      ? config.realize
      : (template, frame) => defaultRealize(template, frame, this.random);
    this.minScore = Number.isFinite(config.minScore) ? config.minScore : DEFAULT_MIN_SCORE;
    this.maxCandidates = config.maxCandidates || 30;
  }

  Generator.prototype.templatesOf = function (intent) {
    if (!intent) return [];

    const pool = [];
    const variants = Array.isArray(intent.variants) ? intent.variants : [];
    const templates = Array.isArray(intent.templates) ? intent.templates : [];

    for (const item of variants) if (item) pool.push(item);
    for (const item of templates) if (item) pool.push(item);

    return pool;
  };

  Generator.prototype.fromCases = function (frame) {
    if (!this.cases || typeof this.cases.retrieve !== 'function') return [];

    const retrieved = this.cases.retrieve({
      text: frame.text,
      intentId: frame.intent && frame.intent.id
    }, { limit: 5, includeUnverified: false });

    return retrieved.map(entry => ({
      text: String(entry.case.action || '').trim(),
      strategy: 'retrieval',
      source: entry.case.id,
      similarity: entry.similarity,
      // Провенанс кейса нужен слою выбора: seed-факт — это словарное
      // определение, и на чувствительных темах его нельзя выдавать
      // за поддержку.
      caseStrategy: entry.case.strategy || null,
      caseSource: entry.case.source || null
    }));
  };

  Generator.prototype.fromTemplates = function (frame) {
    const pool = this.templatesOf(frame.intent);
    if (!pool.length) return [];

    const picked = [];
    const seen = new Set();
    const attempts = Math.min(pool.length * 2, 24);

    for (let i = 0; i < attempts && picked.length < 8; i++) {
      const template = pick(pool, this.random);
      const key = normalize(template);
      if (seen.has(key)) continue;
      seen.add(key);

      const text = this.realize(template, frame);
      if (text) picked.push({ text, strategy: 'template', source: template });
    }

    return picked;
  };

  Generator.prototype.fromRecombination = function (frame) {
    const pool = this.templatesOf(frame.intent);
    if (pool.length < 2) return [];

    const result = [];

    for (let i = 0; i < 4; i++) {
      const left = splitClauses(this.realize(pick(pool, this.random), frame));
      const right = splitClauses(this.realize(pick(pool, this.random), frame));

      if (!left.length || !right.length) continue;

      const text = `${left[0]} ${right[0]}`.replace(/\s+/g, ' ').trim();
      if (text) result.push({ text, strategy: 'recombination', source: 'templates' });
    }

    return result;
  };

  Generator.prototype.fromDefinition = function (frame) {
    const definition = frame.definition;
    if (!definition || !definition.text) return [];

    const term = definition.term || frame.topicLabel || '';
    const text = term
      ? `${term} — это ${String(definition.text).replace(/^это\s+/i, '').trim()}`
      : String(definition.text).trim();

    return [{ text, strategy: 'definition', source: definition.source || 'knowledge' }];
  };

  Generator.prototype.fromAnalogy = function (frame) {
    if (!frame.analogy) return [];

    return [{
      text: String(frame.analogy).trim(),
      strategy: 'analogy',
      source: 'analogy'
    }];
  };

  Generator.prototype.generate = function (frame) {
    const context = frame || {};
    const candidates = [].concat(
      this.fromCases(context),
      this.fromTemplates(context),
      this.fromDefinition(context),
      this.fromAnalogy(context),
      this.fromRecombination(context)
    );

    const seen = new Set();
    const unique = [];

    for (const candidate of candidates) {
      if (!candidate || !candidate.text) continue;

      const key = normalize(candidate.text);
      if (!key || seen.has(key)) continue;

      seen.add(key);
      unique.push(candidate);

      if (unique.length >= this.maxCandidates) break;
    }

    return unique;
  };

  Generator.prototype.critiqueContext = function (frame) {
    const facts = (frame && frame.facts) || {};

    return {
      query: frame && frame.text,
      intent: frame && frame.intent,
      recent: (frame && frame.recent) || [],
      mood: facts.mood || (frame && frame.mood) || 'neutral',
      facts,
      maxLength: (frame && frame.maxLength) || 260
    };
  };

  Generator.prototype.think = function (frame) {
    const candidates = this.generate(frame);
    const context = this.critiqueContext(frame);
    const critic = this.critic;

    if (!candidates.length) {
      return {
        text: null,
        score: 0,
        ask: true,
        trace: ['нет кандидатов: тема, случай и определение не дали текста'],
        candidates: []
      };
    }

    const scored = candidates.map(candidate => {
      const critique = critic
        ? critic.critique(candidate.text, context)
        : { score: 50, checks: {}, reasons: [] };

      return Object.assign({}, candidate, {
        score: critique.score,
        critique
      });
    });

    scored.sort((a, b) => b.score - a.score);

    const best = scored[0];
    const threshold = this.minScore;
    const ask = best.score < threshold;

    const trace = [
      `стратегия: ${best.strategy}`,
      `оценка: ${best.score}/100`,
      `кандидатов: ${scored.length}`
    ];

    if (best.critique && best.critique.reasons) {
      for (const reason of best.critique.reasons.slice(0, 4)) trace.push(reason);
    }

    if (ask) trace.push(`ниже порога ${threshold}: лучше уточнить`);

    return {
      text: ask ? null : best.text,
      score: best.score,
      ask,
      trace,
      best,
      candidates: scored.slice(0, 8)
    };
  };

  // Обучение только на явно проверенном случае.
  Generator.prototype.learn = function (frame, result, feedback) {
    if (!this.cases || !result || !result.text) return null;
    if (!Number.isFinite(feedback) || feedback === 0) return null;

    return this.cases.add({
      user: frame && frame.text,
      action: result.text,
      intentId: frame && frame.intent && frame.intent.id,
      reward: Math.max(-1, Math.min(1, feedback)),
      verified: feedback > 0,
      source: 'generator'
    });
  };

  global.BotGenerator = {
    Generator,
    defaultRealize,
    fillAlternatives,
    splitClauses,
    normalize
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotGenerator;
  }
})(typeof window !== 'undefined' ? window : globalThis);
