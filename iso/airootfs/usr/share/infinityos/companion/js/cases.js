/* =========================================================================
   cases.js — память случаев (case-based reasoning).

   Кейс = ситуация + действие + исход + награда. Хранится локально,
   не требует сервера. Используется генератором как источник готовых
   удачных ответов и как обучающий сигнал для бандита.

   Важно: непроверенные кейсы не должны влиять на ответы по умолчанию.
   ========================================================================= */

(function (global) {
  'use strict';

  const STOP = new Set([
    'и', 'а', 'но', 'или', 'не', 'ни', 'это', 'что', 'как', 'какой',
    'кто', 'где', 'когда', 'почему', 'зачем', 'куда', 'чем', 'про',
    'в', 'во', 'на', 'с', 'со', 'по', 'для', 'из', 'от', 'до', 'при',
    'я', 'ты', 'он', 'она', 'мы', 'вы', 'они', 'мне', 'меня', 'тебя'
  ]);

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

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

  function setJaccard(a, b) {
    if (!a.size || !b.size) return 0;

    let intersection = 0;
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    for (const token of small) if (large.has(token)) intersection++;

    return intersection / (a.size + b.size - intersection);
  }

  function tokensSet(text) {
    return new Set(tokensOf(text));
  }

  function signatureOf(user, action) {
    return normalize(user).slice(0, 120) + '|' + normalize(action).slice(0, 120);
  }

  function newId() {
    return 'case_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  // Компактное хранение: имена полей в localStorage стоили дороже самих
  // данных. Подписи и нормализованная ситуация восстанавливаются при чтении.
  function compactCase(item) {
    return [
      item.id || newId(),
      item.user || '',
      item.action || '',
      item.intentId || '',
      item.reward || 0,
      item.verified ? 1 : 0,
      item.source || '',
      Number.isFinite(item.score) ? item.score : '',
      item.strategy || '',
      item.usedCount || 0,
      item.pulls || 0,
      item.createdAt || 0,
      item.lastUsedAt || 0,
      item.outcome || ''
    ];
  }

  function expandCase(row) {
    const user = String(row[1] || '');
    const action = String(row[2] || '');
    const score = row[7] === '' || row[7] == null ? null : Number(row[7]);

    return {
      id: row[0] || newId(),
      signature: signatureOf(user, action),
      situation: normalize(user),
      user,
      action,
      intentId: row[3] || null,
      reward: Number(row[4]) || 0,
      verified: !!row[5],
      source: row[6] || 'unknown',
      score: Number.isFinite(score) ? score : null,
      strategy: row[8] || null,
      usedCount: Number(row[9]) || 0,
      pulls: Number(row[10]) || 0,
      createdAt: Number(row[11]) || Date.now(),
      lastUsedAt: Number(row[12]) || 0,
      outcome: row[13] || 'unknown'
    };
  }

  // Минимальное пересечение токенов, при котором Jaccard ещё может
  // дотянуть до порога. Считается заранее, чтобы не гонять Jaccard
  // по парам, где совпало одно частое слово вроде «такое».
  function minOverlap(leftSize, rightSize, threshold) {
    if (!leftSize || !rightSize) return Infinity;
    return Math.ceil(threshold * (leftSize + rightSize) / (1 + threshold));
  }

  function CaseStore(storage, options) {
    this.storage = storage || null;
    this.key = (options && options.key) || 'bot_cases_v1';
    this.limit = (options && options.limit) || 9000;
    this.perIntentLimit = (options && options.perIntentLimit) || 150;
    this.dedupeThreshold = (options && options.dedupeThreshold) || 0.85;
    this.cases = [];
    this.tokenCache = new Map();
    this.index = null;
    this.load();
  }

  function caseWeight(item) {
    const verified = item.verified ? 100 : 0;
    return verified + (item.reward || 0) * 10 + Math.min(20, item.usedCount || 0) * 0.1;
  }

  CaseStore.prototype.tokensFor = function (item, field) {
    let entry = this.tokenCache.get(item.id);

    if (!entry) {
      entry = {};
      this.tokenCache.set(item.id, entry);
    }

    if (!entry[field]) {
      const value = item[field] || (field === 'user' ? item.situation : '');
      entry[field] = tokensSet(value || '');
    }

    return entry[field];
  };

  CaseStore.prototype.invalidate = function () {
    this.index = null;
  };

  // Индекс строится один раз и переиспользуется до следующей мутации.
  // Он нужен, чтобы поиск и дедупликация не перебирали всю базу.
  CaseStore.prototype.ensureIndex = function () {
    if (this.index) return this.index;

    const index = {
      action: new Map(),
      user: new Map(),
      normAction: new Map(),
      signature: new Map()
    };

    for (const item of this.cases) {
      for (const token of this.tokensFor(item, 'action')) {
        if (!index.action.has(token)) index.action.set(token, []);
        index.action.get(token).push(item);
      }

      for (const token of this.tokensFor(item, 'user')) {
        if (!index.user.has(token)) index.user.set(token, []);
        index.user.get(token).push(item);
      }

      index.normAction.set(
        (item.intentId || '') + '|' + normalize(item.action),
        item
      );

      if (item.signature) index.signature.set(item.signature, item);
    }

    this.index = index;
    return index;
  };

  CaseStore.prototype.load = function () {
    if (!this.storage || typeof this.storage.get !== 'function') return;

    this.tokenCache.clear();
    this.invalidate();

    try {
      const raw = this.storage.get(this.key);
      if (!raw) return;

      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) {
        // Старый формат — массив объектов; новый — массив массивов.
        this.cases = parsed.length && Array.isArray(parsed[0])
          ? parsed.map(expandCase)
          : parsed;
      } else if (parsed && Array.isArray(parsed.cases)) {
        this.cases = parsed.cases.length && Array.isArray(parsed.cases[0])
          ? parsed.cases.map(expandCase)
          : parsed.cases;
      }
    } catch (error) {
      this.cases = [];
    }
  };

  CaseStore.prototype.save = function () {
    if (!this.storage || typeof this.storage.set !== 'function') return;

    const serialize = () => JSON.stringify({
      version: 2,
      cases: this.cases.map(compactCase)
    });

    try {
      this.storage.set(this.key, serialize());
    } catch (error) {
      // Если место кончилось, режем самые слабые кейсы и пробуем ещё раз.
      this.prune(Math.floor(this.limit / 2));
      try {
        this.storage.set(this.key, serialize());
      } catch (ignored) { /* ignore */ }
    }
  };

  CaseStore.prototype.findSimilar = function (data) {
    const action = String(data && data.action || '').trim();
    const intentId = data && data.intentId || null;
    const threshold = Number(data && data.threshold) || this.dedupeThreshold;
    if (!action) return null;

    const index = this.ensureIndex();
    const norm = normalize(action);
    const exact = index.normAction.get((intentId || '') + '|' + norm);
    if (exact) return exact;

    const tokens = tokensSet(action);
    if (!tokens.size) return null;

    const counts = new Map();

    for (const token of tokens) {
      for (const item of index.action.get(token) || []) {
        counts.set(item, (counts.get(item) || 0) + 1);
      }
    }

    for (const [item, overlap] of counts) {
      if ((item.intentId || null) !== intentId) continue;

      const itemTokens = this.tokensFor(item, 'action');
      if (overlap < minOverlap(tokens.size, itemTokens.size, threshold)) continue;

      if (setJaccard(tokens, itemTokens) >= threshold) return item;
    }

    return null;
  };

  CaseStore.prototype.add = function (data) {
    if (!data || !data.action) return null;

    const user = String(data.user || data.situation || '').slice(0, 300);
    const action = String(data.action || '').slice(0, 400);
    const signature = signatureOf(user, action);

    const index = this.ensureIndex();
    const existing = index.signature.get(signature) ||
      this.findSimilar({ action, intentId: data.intentId || null });

    if (existing) {
      existing.usedCount = (existing.usedCount || 0) + 1;
      existing.lastUsedAt = Date.now();

      // Если пришёл более сильный сигнал — обновляем награду и статус.
      if (Number.isFinite(data.reward) && data.reward > (existing.reward || 0)) {
        existing.reward = Math.max(-1, Math.min(1, data.reward));
      }
      if (data.verified && !existing.verified) existing.verified = true;
      if (data.strategy && !existing.strategy) existing.strategy = data.strategy;
      if (Number.isFinite(data.score)) {
        existing.score = Math.max(existing.score || 0, data.score);
      }

      this.save();
      return existing;
    }

    const item = {
      id: newId(),
      signature,
      situation: normalize(user),
      user,
      action,
      intentId: data.intentId || null,
      outcome: data.outcome || 'unknown',
      reward: Number.isFinite(data.reward) ? data.reward : 0,
      pulls: 0,
      verified: !!data.verified,
      source: data.source || 'unknown',
      strategy: data.strategy || null,
      score: Number.isFinite(data.score) ? data.score : null,
      createdAt: Date.now(),
      lastUsedAt: 0,
      usedCount: 0
    };

    this.cases.push(item);
    this.invalidate();
    this.prune();
    this.save();

    return item;
  };

  CaseStore.prototype.retrieve = function (query, options) {
    const text = typeof query === 'string' ? query : (query && query.text) || '';
    const intentId = query && query.intentId;
    const count = Math.max(1, Math.min(50, (options && options.limit) || 5));
    const includeUnverified = !!(options && options.includeUnverified);

    const tokens = tokensSet(text);
    if (!tokens.size) return [];

    const index = this.ensureIndex();
    const counts = new Map();

    for (const token of tokens) {
      for (const item of index.user.get(token) || []) {
        counts.set(item, (counts.get(item) || 0) + 1);
      }
    }

    const scored = [];

    for (const [item, overlap] of counts) {
      if (!includeUnverified && !item.verified) continue;
      if (item.intentId && intentId && item.intentId !== intentId) continue;

      const itemTokens = this.tokensFor(item, 'user');
      const union = tokens.size + itemTokens.size - overlap;
      const similarity = union > 0 ? overlap / union : 0;
      if (similarity <= 0) continue;

      const reward = Math.max(-1, Math.min(1, item.reward || 0));
      const ageDays = (Date.now() - (item.lastUsedAt || item.createdAt || Date.now())) / 86400000;
      const freshness = Math.max(0, 1 - ageDays / 90);

      scored.push({
        item,
        score: similarity * 0.7 + reward * 0.2 + freshness * 0.1
      });
    }

    scored.sort((a, b) => b.score - a.score);

    for (const entry of scored.slice(0, count)) {
      entry.item.lastUsedAt = Date.now();
      entry.item.usedCount = (entry.item.usedCount || 0) + 1;
    }

    // Не сохраняем на каждый поиск: сериализация всей базы на каждый ход
    // дороже самого поиска. Счётчики использования долетят при следующем
    // изменении (reward/add/maintenance).
    return scored.slice(0, count).map(entry => ({
      case: entry.item,
      similarity: entry.score
    }));
  };

  CaseStore.prototype.reward = function (id, value) {
    const item = this.cases.find(entry => entry.id === id);
    if (!item) return false;

    const reward = Math.max(-1, Math.min(1, Number(value) || 0));
    item.pulls = (item.pulls || 0) + 1;
    item.reward = ((item.reward || 0) * (item.pulls - 1) + reward) / item.pulls;
    item.lastUsedAt = Date.now();

    // Подтверждаем только устойчиво положительный кейс.
    if (item.pulls >= 2 && item.reward > 0.2) item.verified = true;
    if (item.reward < -0.2) item.verified = false;

    this.save();
    return true;
  };

  CaseStore.prototype.verify = function (id, verified) {
    const item = this.cases.find(entry => entry.id === id);
    if (!item) return false;

    item.verified = verified !== false;
    this.save();
    return true;
  };

  CaseStore.prototype.prune = function (limit) {
    const max = Math.max(10, limit || this.limit);
    if (this.cases.length <= max) return;

    this.cases.sort((a, b) => caseWeight(b) - caseWeight(a));
    this.cases = this.cases.slice(0, max);
    this.invalidate();
  };

  // Убирает дубликаты по смыслу ответа. Сохраняет более сильный кейс.
  // Сравниваем только пары с достаточным пересечением токенов: так
  // общие слова вроде «такое» не превращают дедупликацию в O(n²).
  CaseStore.prototype.dedupe = function () {
    const kept = [];
    const index = new Map();

    for (const item of this.cases.slice().sort((a, b) => caseWeight(b) - caseWeight(a))) {
      const tokens = this.tokensFor(item, 'action');
      const counts = new Map();

      for (const token of tokens) {
        for (const entry of index.get(token) || []) {
          counts.set(entry, (counts.get(entry) || 0) + 1);
        }
      }

      let duplicate = null;

      for (const [entry, overlap] of counts) {
        if ((entry.intentId || null) !== (item.intentId || null)) continue;

        const entryTokens = this.tokensFor(entry, 'action');
        if (overlap < minOverlap(tokens.size, entryTokens.size, this.dedupeThreshold)) continue;

        if (setJaccard(tokens, entryTokens) >= this.dedupeThreshold) {
          duplicate = entry;
          break;
        }
      }

      if (duplicate) {
        duplicate.usedCount = (duplicate.usedCount || 0) + (item.usedCount || 0);
        duplicate.reward = Math.max(duplicate.reward || 0, item.reward || 0);
        if (item.verified) duplicate.verified = true;
        continue;
      }

      kept.push(item);

      for (const token of tokens) {
        if (!index.has(token)) index.set(token, []);
        index.get(token).push(item);
      }
    }

    this.cases = kept;
    this.invalidate();
  };

  // Периодическая чистка: удалить кейсы с 👎, схлопнуть дубликаты
  // и ограничить число кейсов на тему.
  CaseStore.prototype.maintenance = function (options) {
    const config = options || {};
    const before = this.cases.length;

    if (config.removeNegative !== false) {
      this.cases = this.cases.filter(item => (item.reward || 0) >= -0.2);
    }

    this.dedupe();

    const perIntentLimit = Math.max(10, config.perIntentLimit || this.perIntentLimit);
    const perIntent = new Map();
    const kept = [];

    for (const item of this.cases.slice().sort((a, b) => caseWeight(b) - caseWeight(a))) {
      // Кейсы без темы — это общая база знаний, её не режем по теме.
      if (!item.intentId) {
        kept.push(item);
        continue;
      }

      const key = item.intentId;
      const count = perIntent.get(key) || 0;
      if (count >= perIntentLimit) continue;

      perIntent.set(key, count + 1);
      kept.push(item);
    }

    this.cases = kept;
    this.invalidate();
    this.prune(config.limit || this.limit);
    this.save();

    return { before, after: this.cases.length, removed: before - this.cases.length };
  };

  CaseStore.prototype.stats = function () {
    const verified = this.cases.filter(item => item.verified).length;
    const positive = this.cases.filter(item => item.reward > 0.2).length;
    const negative = this.cases.filter(item => item.reward < -0.2).length;
    const byIntent = {};
    let reward = 0;

    for (const item of this.cases) {
      reward += item.reward || 0;
      const key = item.intentId || 'unknown';
      if (!byIntent[key]) byIntent[key] = { total: 0, verified: 0 };
      byIntent[key].total++;
      if (item.verified) byIntent[key].verified++;
    }

    return {
      total: this.cases.length,
      verified,
      positive,
      negative,
      avgReward: this.cases.length ? reward / this.cases.length : 0,
      byIntent
    };
  };

  CaseStore.prototype.import = function (data, options) {
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.cases) ? data.cases : []);
    const bulk = !!(options && options.bulk);
    let count = 0;

    if (!bulk) {
      for (const item of list) {
        if (!item || !item.action) continue;
        const created = this.add({
          user: item.user || item.situation || '',
          action: item.action,
          intentId: item.intentId || null,
          reward: Number.isFinite(item.reward) ? item.reward : 1,
          verified: item.verified !== false,
          source: item.source || 'import',
          strategy: item.strategy || null,
          score: Number.isFinite(item.score) ? item.score : null
        });
        if (created) count++;
      }

      return count;
    }

    // Пакетный импорт: без проверки похожести на каждый элемент.
    // Для seed-файла достаточно точной подписи, а near-duplicate
    // схлопывается один раз в dedupe().
    const signatures = new Set(this.cases.map(item => item.signature));
    const actions = new Set(this.cases.map(item =>
      (item.intentId || '') + '|' + normalize(item.action)
    ));

    for (const item of list) {
      if (!item || !item.action) continue;

      const user = String(item.user || item.situation || '').slice(0, 300);
      const action = String(item.action || '').slice(0, 400);
      const signature = signatureOf(user, action);
      const actionKey = (item.intentId || '') + '|' + normalize(action);

      if (signatures.has(signature) || actions.has(actionKey)) continue;

      this.cases.push({
        id: newId(),
        signature,
        situation: normalize(user),
        user,
        action,
        intentId: item.intentId || null,
        outcome: item.outcome || 'unknown',
        reward: Number.isFinite(item.reward) ? item.reward : 1,
        pulls: 0,
        verified: item.verified !== false,
        source: item.source || 'import',
        strategy: item.strategy || null,
        score: Number.isFinite(item.score) ? item.score : null,
        createdAt: Date.now(),
        lastUsedAt: 0,
        usedCount: 0
      });

      signatures.add(signature);
      actions.add(actionKey);
      count++;

      if (this.cases.length >= this.limit * 2) break;
    }

    this.dedupe();
    this.prune();
    this.save();
    return count;
  };

  CaseStore.prototype.export = function () {
    return {
      type: 'bot-cases',
      version: 1,
      exportedAt: new Date().toISOString(),
      cases: this.cases
    };
  };

  CaseStore.prototype.clear = function () {
    this.cases = [];
    this.tokenCache.clear();
    this.invalidate();
    this.save();
  };

  global.BotCases = {
    CaseStore,
    jaccard,
    tokensOf,
    normalize
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotCases;
  }
})(typeof window !== 'undefined' ? window : globalThis);
