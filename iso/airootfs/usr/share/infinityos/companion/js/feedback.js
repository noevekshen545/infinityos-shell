/* =========================================================================
   feedback.js — журнал явной и неявной обратной связи.

   Зачем: без сигнала «этот ответ хороший / плохой» невозможно ни обучать
   реранкер, ни пополнять CBR, ни честно измерять улучшения.

   Принципы:
   - хранится только локально, без сервера;
   - текст по умолчанию анонимизируется;
   - согласие можно отключить;
   - журнал ограничен по размеру и экспортируется в JSON/CSV.
   ========================================================================= */

(function (global) {
  'use strict';

  const MAX_EVENTS = 5000;

  function nowId() {
    return 'fb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function anonymize(text) {
    return String(text || '')
      .replace(/https?:\/\/\S+/gi, '[url]')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/gi, '[email]')
      .replace(/@[a-z0-9_]{3,}/gi, '[ник]')
      .replace(/(?:\+7|8)[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/g, '[телефон]')
      .replace(/\b\d{6,}\b/g, '[число]')
      .slice(0, 400);
  }

  function inferFromNextTurn(previousBot, nextUser) {
    const next = String(nextUser || '').toLowerCase().trim();
    if (!next) return 0;

    if (/^(не\s+понял|не\s+понятно|что|в\s+смысле|это\s+не\s+то|не\s+в\s+тему|ты\s+не\s+понял)/.test(next)) {
      return -0.4;
    }

    if (/^(спасибо|благодарю|помогло|то\s+что\s+нужно|класс|супер)/.test(next)) {
      return 0.4;
    }

    if (/^(ага|ясно|понятно|ок|хорошо|угу)[.!]?$/.test(next)) {
      return 0.1;
    }

    return 0;
  }

  function FeedbackLog(storage, options) {
    const config = options || {};

    this.storage = storage || null;
    this.key = config.key || 'bot_feedback_v1';
    this.limit = config.limit || MAX_EVENTS;
    this.consent = config.consent !== false;
    this.anonymize = config.anonymize !== false;
    this.events = [];
    this.load();
  }

  FeedbackLog.prototype.load = function () {
    if (!this.storage || typeof this.storage.get !== 'function') return;

    try {
      const raw = this.storage.get(this.key);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.events = parsed;
      else if (parsed && Array.isArray(parsed.events)) {
        this.events = parsed.events;
        if (typeof parsed.consent === 'boolean') this.consent = parsed.consent;
      }
    } catch (error) {
      this.events = [];
    }
  };

  FeedbackLog.prototype.save = function () {
    if (!this.storage || typeof this.storage.set !== 'function') return;

    try {
      this.storage.set(this.key, JSON.stringify({
        version: 1,
        consent: this.consent,
        events: this.events
      }));
    } catch (error) {
      this.events = this.events.slice(-Math.floor(this.limit / 2));
      try {
        this.storage.set(this.key, JSON.stringify({
          version: 1,
          consent: this.consent,
          events: this.events
        }));
      } catch (ignored) { /* ignore */ }
    }
  };

  FeedbackLog.prototype.setConsent = function (consent) {
    this.consent = !!consent;
    this.save();
  };

  FeedbackLog.prototype.log = function (data) {
    if (!this.consent) return null;
    if (!data || !data.bot) return null;

    const positive = data.positive === true;
    const negative = data.positive === false || data.negative === true;

    let reward = 0;
    if (positive) reward = 1;
    else if (negative) reward = -1;
    else if (Number.isFinite(data.reward)) reward = Math.max(-1, Math.min(1, data.reward));

    const event = {
      id: nowId(),
      time: Date.now(),
      user: this.anonymize ? anonymize(data.user) : String(data.user || '').slice(0, 400),
      bot: this.anonymize ? anonymize(data.bot) : String(data.bot || '').slice(0, 400),
      intentId: data.intentId || null,
      positive: reward > 0,
      negative: reward < 0,
      reward,
      reason: data.reason ? String(data.reason).slice(0, 120) : '',
      source: data.source || 'explicit',
      consent: this.consent,
      meta: data.meta || null
    };

    this.events.push(event);
    if (this.events.length > this.limit) {
      this.events = this.events.slice(-this.limit);
    }

    this.save();
    return event;
  };

  FeedbackLog.prototype.infer = function (previous, nextUser, meta) {
    const reward = inferFromNextTurn(previous, nextUser);
    if (!reward) return null;

    return this.log({
      user: nextUser,
      bot: previous,
      intentId: meta && meta.intentId,
      reward,
      source: 'implicit',
      reason: 'реакция на предыдущий ответ'
    });
  };

  FeedbackLog.prototype.stats = function () {
    let positive = 0;
    let negative = 0;
    let explicit = 0;
    const byIntent = {};

    for (const event of this.events) {
      if (event.reward > 0) positive++;
      else if (event.reward < 0) negative++;

      if (event.source === 'explicit') explicit++;

      const key = event.intentId || 'unknown';
      if (!byIntent[key]) byIntent[key] = { total: 0, reward: 0 };
      byIntent[key].total++;
      byIntent[key].reward += event.reward || 0;
    }

    return {
      total: this.events.length,
      positive,
      negative,
      explicit,
      consent: this.consent,
      byIntent
    };
  };

  FeedbackLog.prototype.export = function () {
    return {
      type: 'bot-feedback',
      version: 1,
      exportedAt: new Date().toISOString(),
      consent: this.consent,
      stats: this.stats(),
      events: this.events
    };
  };

  FeedbackLog.prototype.toCSV = function () {
    const rows = [['time', 'intentId', 'reward', 'source', 'user', 'bot', 'reason']];

    for (const event of this.events) {
      rows.push([
        new Date(event.time).toISOString(),
        event.intentId || '',
        event.reward,
        event.source,
        event.user,
        event.bot,
        event.reason
      ]);
    }

    return rows.map(row => row.map(value =>
      '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'
    ).join(',')).join('\n');
  };

  FeedbackLog.prototype.clear = function () {
    this.events = [];
    this.save();
  };

  global.BotFeedback = {
    FeedbackLog,
    anonymize,
    inferFromNextTurn
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotFeedback;
  }
})(typeof window !== 'undefined' ? window : globalThis);
