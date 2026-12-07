/* =========================================================================
   candidates.js — хранилище кандидатов, журнал решений и метрики.

   Зачем:
   - генератор каждый ход предлагает варианты, но не все из них должны
     попадать в долгую память;
   - кандидат хранится с провенансом: стратегия, оценка критика, тема,
     исходная шаблонная оценка и причина решения;
   - в `cases` попадает только кандидат, который был показан, прошёл
     проверки и получил 👍.

   Всё локально, без сервера. Формат терпим к старым данным.
   ========================================================================= */

(function (global) {
  'use strict';

  const CANDIDATES_KEY = 'bot_candidates_v1';
  const DECISIONS_KEY = 'bot_decisions_v1';

  const PROMOTED = 'promoted';
  const SHOWN = 'shown';
  const CANDIDATE = 'candidate';
  const REJECTED = 'rejected';

  const STATUS_WEIGHT = {
    promoted: 4,
    shown: 3,
    candidate: 2,
    rejected: 1
  };

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'что', 'как', 'какой',
    'кто', 'где', 'когда', 'почему', 'зачем', 'куда', 'чем', 'про',
    'в', 'во', 'на', 'с', 'со', 'по', 'для', 'из', 'от', 'до', 'при',
    'я', 'ты', 'он', 'она', 'мы', 'вы', 'они', 'мне', 'меня', 'тебя'
  ]);

  function tokensOf(text) {
    return normalize(text)
      .split(' ')
      .filter(token => token.length >= 2 && !STOP.has(token));
  }

  function jaccard(left, right) {
    const a = new Set(tokensOf(left));
    const b = new Set(tokensOf(right));

    if (!a.size || !b.size) return 0;

    let intersection = 0;
    for (const token of a) if (b.has(token)) intersection++;

    return intersection / (a.size + b.size - intersection);
  }

  function signatureOf(user, action) {
    return normalize(user).slice(0, 120) + '|' + normalize(action).slice(0, 160);
  }

  function nowId(prefix) {
    return (prefix || 'cand') + '_' + Date.now().toString(36) + '_' +
      Math.random().toString(36).slice(2, 8);
  }

  function numeric(value, fallback) {
    return Number.isFinite(value) ? value : fallback;
  }

  function itemWeight(item) {
    const status = STATUS_WEIGHT[item.status] || 1;
    return status * 1000 + numeric(item.score, 0) + numeric(item.reward, 0) * 20 +
      Math.min(20, numeric(item.usedCount, 0));
  }

  /* --------------------------- кандидаты ---------------------------- */

  function CandidateStore(storage, options) {
    const config = options || {};

    this.storage = storage || null;
    this.key = config.key || CANDIDATES_KEY;
    this.limit = config.limit || 2500;
    this.perIntentLimit = config.perIntentLimit || 180;
    this.dedupeThreshold = config.dedupeThreshold || 0.86;
    this.candidates = [];
    this.load();
  }

  CandidateStore.prototype.load = function () {
    if (!this.storage || typeof this.storage.get !== 'function') return;

    try {
      const raw = this.storage.get(this.key);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.candidates = parsed;
      else if (parsed && Array.isArray(parsed.candidates)) this.candidates = parsed.candidates;
    } catch (error) {
      this.candidates = [];
    }
  };

  CandidateStore.prototype.save = function () {
    if (!this.storage || typeof this.storage.set !== 'function') return;

    const payload = JSON.stringify({ version: 1, candidates: this.candidates });

    try {
      this.storage.set(this.key, payload);
    } catch (error) {
      this.prune(Math.floor(this.limit / 2));
      try {
        this.storage.set(this.key, JSON.stringify({ version: 1, candidates: this.candidates }));
      } catch (ignored) { /* ignore */ }
    }
  };

  CandidateStore.prototype.findSimilar = function (data) {
    const action = normalize(data.action);
    const intentId = data.intentId || null;

    for (const item of this.candidates) {
      if ((item.intentId || null) !== intentId) continue;
      if (normalize(item.action) === action) return item;
      if (jaccard(item.action, data.action) >= this.dedupeThreshold) return item;
    }

    return null;
  };

  CandidateStore.prototype.add = function (data) {
    if (!data || !data.action) return null;

    const action = String(data.action || '').slice(0, 400).trim();
    if (!action) return null;

    const existing = this.findSimilar({
      action,
      intentId: data.intentId || null
    });

    if (existing) {
      existing.seenCount = numeric(existing.seenCount, 0) + 1;
      existing.lastSeenAt = Date.now();
      existing.score = Math.max(numeric(existing.score, 0), numeric(data.score, 0));
      existing.templateScore = Math.max(
        numeric(existing.templateScore, 0),
        numeric(data.templateScore, 0)
      );
      existing.margin = Math.max(numeric(existing.margin, 0), numeric(data.margin, 0));
      if (data.safe === false) existing.safe = false;
      if (data.strategy && !existing.strategy) existing.strategy = data.strategy;
      this.save();
      return existing;
    }

    const item = {
      id: nowId('cand'),
      signature: signatureOf(data.user, action),
      user: String(data.user || '').slice(0, 300),
      action,
      intentId: data.intentId || null,
      strategy: data.strategy || 'unknown',
      source: data.source || 'generator',
      score: numeric(data.score, 0),
      templateScore: numeric(data.templateScore, 0),
      margin: numeric(data.margin, 0),
      safe: data.safe !== false,
      reasons: Array.isArray(data.reasons) ? data.reasons.slice(0, 8) : [],
      status: data.status || CANDIDATE,
      reward: numeric(data.reward, 0),
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      lastUsedAt: 0,
      usedCount: 0,
      seenCount: 1
    };

    this.candidates.push(item);
    this.prune();
    this.save();

    return item;
  };

  CandidateStore.prototype.findByText = function (text) {
    const norm = normalize(text);
    if (!norm) return null;

    let best = null;

    for (const item of this.candidates) {
      if (normalize(item.action) !== norm) continue;
      if (!best || itemWeight(item) > itemWeight(best)) best = item;
    }

    return best;
  };

  CandidateStore.prototype.markShown = function (id) {
    const item = this.candidates.find(entry => entry.id === id);
    if (!item) return null;

    if (item.status !== PROMOTED) item.status = SHOWN;
    item.lastUsedAt = Date.now();
    item.usedCount = numeric(item.usedCount, 0) + 1;
    this.save();
    return item;
  };

  CandidateStore.prototype.markRejected = function (id, reason) {
    const item = this.candidates.find(entry => entry.id === id);
    if (!item) return null;

    item.status = REJECTED;
    item.reward = Math.min(numeric(item.reward, 0), -0.2);
    if (reason) {
      item.reasons = [].concat(item.reasons || [], String(reason)).slice(-8);
    }
    item.lastSeenAt = Date.now();
    this.save();
    return item;
  };

  CandidateStore.prototype.markPromoted = function (id) {
    const item = this.candidates.find(entry => entry.id === id);
    if (!item) return null;

    item.status = PROMOTED;
    item.reward = 1;
    item.lastUsedAt = Date.now();
    this.save();
    return item;
  };

  // Продвижение в cases: безопасно + высокий score + нет дубликата + 👍.
  CandidateStore.prototype.promote = function (id, caseStore, options) {
    const config = options || {};
    const item = this.candidates.find(entry => entry.id === id);

    if (!item) return { ok: false, reason: 'candidate-not-found' };
    if (item.status === PROMOTED) return { ok: false, reason: 'already-promoted' };
    if (!caseStore || typeof caseStore.add !== 'function') {
      return { ok: false, reason: 'cases-unavailable' };
    }

    const minScore = numeric(config.minScore, 65);
    const dedupeThreshold = numeric(config.dedupeThreshold, 0.8);

    if (item.safe === false) return { ok: false, reason: 'unsafe' };
    if (numeric(item.score, 0) < minScore) return { ok: false, reason: 'low-score' };

    const duplicate = typeof caseStore.findSimilar === 'function'
      ? caseStore.findSimilar({
        action: item.action,
        intentId: item.intentId || null,
        threshold: dedupeThreshold
      })
      : null;

    if (duplicate) {
      item.status = REJECTED;
      item.reasons = [].concat(item.reasons || [], 'дубликат кейса').slice(-8);
      this.save();
      return { ok: false, reason: 'duplicate', case: duplicate };
    }

    const created = caseStore.add({
      user: item.user,
      action: item.action,
      intentId: item.intentId,
      reward: 1,
      verified: true,
      source: 'promoted',
      strategy: item.strategy,
      score: item.score
    });

    if (!created) return { ok: false, reason: 'save-failed' };

    this.markPromoted(item.id);
    return { ok: true, case: created };
  };

  CandidateStore.prototype.promoteByText = function (text, caseStore, options) {
    const item = this.findByText(text);
    if (!item) return { ok: false, reason: 'candidate-not-found' };
    return this.promote(item.id, caseStore, options);
  };

  CandidateStore.prototype.dedupe = function () {
    const kept = [];
    const index = new Map();

    for (const item of this.candidates.slice().sort((a, b) => itemWeight(b) - itemWeight(a))) {
      const tokens = tokensOf(item.action);
      const candidates = new Set();

      for (const token of tokens) {
        for (const entry of index.get(token) || []) candidates.add(entry);
      }

      let duplicate = null;

      for (const entry of candidates) {
        if ((entry.intentId || null) !== (item.intentId || null)) continue;
        if (jaccard(entry.action, item.action) >= this.dedupeThreshold) {
          duplicate = entry;
          break;
        }
      }

      if (duplicate) {
        duplicate.seenCount = numeric(duplicate.seenCount, 0) + numeric(item.seenCount, 0);
        continue;
      }

      kept.push(item);

      for (const token of tokens) {
        if (!index.has(token)) index.set(token, []);
        index.get(token).push(item);
      }
    }

    this.candidates = kept;
  };

  CandidateStore.prototype.prune = function (limit) {
    const max = Math.max(20, limit || this.limit);
    const now = Date.now();
    const week = 7 * 86400000;

    // Старые отклонённые кандидаты не нужны: они не учатся и только шумят.
    this.candidates = this.candidates.filter(item => {
      if (item.status !== REJECTED) return true;
      return now - numeric(item.lastSeenAt, now) < week;
    });

    this.dedupe();

    const perIntent = new Map();
    const kept = [];

    for (const item of this.candidates.slice().sort((a, b) => itemWeight(b) - itemWeight(a))) {
      const key = item.intentId || 'unknown';
      const count = perIntent.get(key) || 0;

      if (count >= this.perIntentLimit) continue;

      perIntent.set(key, count + 1);
      kept.push(item);
    }

    this.candidates = kept.slice(0, max);
  };

  CandidateStore.prototype.stats = function () {
    let shown = 0;
    let promoted = 0;
    let rejected = 0;
    const byStrategy = {};

    for (const item of this.candidates) {
      if (item.status === SHOWN) shown++;
      else if (item.status === PROMOTED) promoted++;
      else if (item.status === REJECTED) rejected++;

      const key = item.strategy || 'unknown';
      if (!byStrategy[key]) byStrategy[key] = { total: 0, promoted: 0, shown: 0 };
      byStrategy[key].total++;
      if (item.status === PROMOTED) byStrategy[key].promoted++;
      if (item.status === SHOWN) byStrategy[key].shown++;
    }

    return {
      total: this.candidates.length,
      shown,
      promoted,
      rejected,
      byStrategy
    };
  };

  CandidateStore.prototype.export = function () {
    return {
      type: 'bot-candidates',
      version: 1,
      exportedAt: new Date().toISOString(),
      stats: this.stats(),
      candidates: this.candidates
    };
  };

  CandidateStore.prototype.clear = function () {
    this.candidates = [];
    this.save();
  };

  /* -------------------------- журнал решений ------------------------- */

  function DecisionLog(storage, options) {
    const config = options || {};

    this.storage = storage || null;
    this.key = config.key || DECISIONS_KEY;
    this.limit = config.limit || 1500;
    this.entries = [];
    this.load();
  }

  DecisionLog.prototype.load = function () {
    if (!this.storage || typeof this.storage.get !== 'function') return;

    try {
      const raw = this.storage.get(this.key);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.entries = parsed;
      else if (parsed && Array.isArray(parsed.entries)) this.entries = parsed.entries;
    } catch (error) {
      this.entries = [];
    }
  };

  DecisionLog.prototype.save = function () {
    if (!this.storage || typeof this.storage.set !== 'function') return;

    try {
      this.storage.set(this.key, JSON.stringify({ version: 1, entries: this.entries }));
    } catch (error) {
      this.entries = this.entries.slice(-Math.floor(this.limit / 2));
      try {
        this.storage.set(this.key, JSON.stringify({ version: 1, entries: this.entries }));
      } catch (ignored) { /* ignore */ }
    }
  };

  DecisionLog.prototype.log = function (data) {
    const entry = {
      id: nowId('dec'),
      time: Date.now(),
      mode: data.mode || 'assist',
      user: String(data.user || '').slice(0, 300),
      intentId: data.intentId || null,
      templateText: String(data.templateText || '').slice(0, 400),
      templateScore: numeric(data.templateScore, 0),
      chosenText: String(data.chosenText || '').slice(0, 400),
      chosenScore: numeric(data.chosenScore, 0),
      strategy: data.strategy || 'template',
      margin: numeric(data.margin, 0),
      replaced: !!data.replaced,
      reason: data.reason ? String(data.reason).slice(0, 160) : '',
      rerank: data.rerank && typeof data.rerank === 'object'
        ? {
          mode: String(data.rerank.mode || 'off'),
          applied: !!data.rerank.applied,
          reason: data.rerank.reason ? String(data.rerank.reason).slice(0, 120) : '',
          delta: numeric(data.rerank.delta, 0),
          from: data.rerank.from || null,
          to: data.rerank.to || null
        }
        : null,
      candidateId: data.candidateId || null
    };

    this.entries.push(entry);

    if (this.entries.length > this.limit) {
      this.entries = this.entries.slice(-this.limit);
    }

    this.save();
    return entry;
  };

  DecisionLog.prototype.recent = function (count) {
    const size = Math.max(1, Math.min(100, count || 10));
    return this.entries.slice(-size).reverse();
  };

  DecisionLog.prototype.stats = function () {
    let replaced = 0;
    let templateScore = 0;
    let chosenScore = 0;
    let margin = 0;
    const byStrategy = {};
    const byIntent = {};
    const byMode = {};

    for (const entry of this.entries) {
      if (entry.replaced) replaced++;
      templateScore += numeric(entry.templateScore, 0);
      chosenScore += numeric(entry.chosenScore, 0);
      margin += numeric(entry.margin, 0);

      const strategy = entry.strategy || 'unknown';
      if (!byStrategy[strategy]) {
        byStrategy[strategy] = { total: 0, replaced: 0, margin: 0 };
      }
      byStrategy[strategy].total++;
      if (entry.replaced) byStrategy[strategy].replaced++;
      byStrategy[strategy].margin += numeric(entry.margin, 0);

      const intent = entry.intentId || 'unknown';
      if (!byIntent[intent]) byIntent[intent] = { total: 0, replaced: 0, margin: 0 };
      byIntent[intent].total++;
      if (entry.replaced) byIntent[intent].replaced++;
      byIntent[intent].margin += numeric(entry.margin, 0);

      const mode = entry.mode || 'assist';
      byMode[mode] = (byMode[mode] || 0) + 1;
    }

    const total = this.entries.length;

    return {
      total,
      replaced,
      replacedRate: total ? replaced / total : 0,
      avgTemplateScore: total ? templateScore / total : 0,
      avgChosenScore: total ? chosenScore / total : 0,
      avgMargin: total ? margin / total : 0,
      byStrategy,
      byIntent,
      byMode
    };
  };

  DecisionLog.prototype.export = function () {
    return {
      type: 'bot-decisions',
      version: 1,
      exportedAt: new Date().toISOString(),
      stats: this.stats(),
      entries: this.entries
    };
  };

  DecisionLog.prototype.clear = function () {
    this.entries = [];
    this.save();
  };

  /* --------------------- сравнение до / после ----------------------- */

  function feedbackComparison(decisions, feedback) {
    const entries = (decisions && decisions.entries) || [];
    const events = (feedback && feedback.events) || [];
    const byText = new Map();

    for (const entry of entries) {
      if (entry.chosenText) byText.set(normalize(entry.chosenText), entry);
      if (entry.templateText) byText.set(normalize(entry.templateText), entry);
    }

    const result = {
      replaced: { total: 0, positive: 0, negative: 0, rate: 0 },
      template: { total: 0, positive: 0, negative: 0, rate: 0 },
      delta: 0,
      matched: 0,
      unmatched: 0
    };

    for (const event of events) {
      const entry = byText.get(normalize(event.bot));

      if (!entry) {
        result.unmatched++;
        continue;
      }

      result.matched++;
      const bucket = entry.replaced ? result.replaced : result.template;
      bucket.total++;
      if (event.reward > 0) bucket.positive++;
      if (event.reward < 0) bucket.negative++;
    }

    if (result.replaced.total) {
      result.replaced.rate = result.replaced.positive / result.replaced.total;
    }

    if (result.template.total) {
      result.template.rate = result.template.positive / result.template.total;
    }

    result.delta = result.replaced.rate - result.template.rate;
    return result;
  }

  function summary(decisions, candidates, feedback, cases) {
    const decisionStats = decisions && typeof decisions.stats === 'function'
      ? decisions.stats()
      : {};
    const candidateStats = candidates && typeof candidates.stats === 'function'
      ? candidates.stats()
      : {};
    const feedbackStats = feedback && typeof feedback.stats === 'function'
      ? feedback.stats()
      : {};
    const caseStats = cases && typeof cases.stats === 'function'
      ? cases.stats()
      : {};

    return {
      decisions: decisionStats,
      candidates: candidateStats,
      feedback: feedbackStats,
      cases: caseStats,
      comparison: feedbackComparison(decisions, feedback)
    };
  }

  global.BotCandidates = {
    CandidateStore,
    DecisionLog,
    feedbackComparison,
    summary,
    normalize,
    tokensOf,
    jaccard,
    signatureOf
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotCandidates;
  }
})(typeof window !== 'undefined' ? window : globalThis);
