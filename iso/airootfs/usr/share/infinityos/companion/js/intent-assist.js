/* =========================================================================
   intent-assist.js — запасное распознавание чувствительных тем.

   Штатный detect() остаётся главным. Слой включается в двух случаях:
     1) движок вернул ответ без интента, то есть не понял фразу;
     2) сработало точное ручное правило, а движок выдал постороннюю тему
        («меня травят» → природа, «я уволился» → работа).
   Модель интентов используется только в первом случае. Ручные правила
   заменяют только неслужебные интенты и только при явном совпадении.

   Почему так осторожно: модель на 144 интентах ошибается примерно в
   половине случаев. Для погоды или шутки это недопустимо, а для «мне
   тревожно» лучше поддержка, чем «я не понял».
   ========================================================================= */

(function (global) {
  'use strict';

  const engine = global.botEngine;
  if (!engine || typeof engine.respond !== 'function') return;
  if (engine.respond.__intentAssist) return;
  if (!global.BotIntentModel) return;

  const SETTINGS_KEY = 'bot_intent_assist_v1';

  const DEFAULTS = {
    mode: 'assist',
    minScore: 0.42,
    minMargin: 0.12
  };

  const WHITELIST = new Set([
    'conflict', 'sad_news', 'mood_bad', 'mood_anxious', 'mood_lonely',
    'mood_tired', 'mood_angry', 'headache', 'sleep', 'diet', 'sick', 'health',
    'bored', 'encourage', 'insult', 'stress'
  ]);

  // Явные действия и служебные ходы, которые нельзя перебивать даже
  // точным ручным правилом: пользователь явно попросил инструмент.
  const PROTECTED = new Set([
    'tool', 'web_search', 'live_weather', 'live_currency', 'fact_base',
    'fact_saved', 'fact_query', 'clear', 'stats', 'generate', 'generateWords',
    'time', 'date', 'help', 'about_me', 'remember_fact', 'forget', 'profile',
    'joke', 'riddle', 'quote', 'funfact', 'anecdote', 'meta_repeat',
    'dialogue_memory', 'mirror'
  ]);

  // Явные фразы, на которых модель слаба, но ошибка дорога. Они проверяются
  // раньше модели и не зависят от порогов.
  const MANUAL = [
    { test: /паническ\w*\s+атак|паническая\s+атака/, intentId: 'mood_anxious' },
    { test: /(?:у меня|я в)\s+депресси|^депрессия$/, intentId: 'mood_bad' },
    { test: /меня\s+отчислил|отчислили\s+(?:из|с)/, intentId: 'sad_news' },
    { test: /меня\s+уволил|я\s+уволил(?:ся|ась)|я\s+потерял(?:а)?\s+работу/, intentId: 'sad_news' },
    { test: /со\s+мной\s+не\s+хотят\s+общаться|меня\s+игнорируют|я\s+никому\s+не\s+нуж(?:ен|на)/, intentId: 'sad_news' },
    { test: /меня\s+бросили|я\s+расстал(?:ся|ась)|мы\s+расстались/, intentId: 'sad_news' },
    { test: /меня\s+травят|меня\s+буллят|надо\s+мной\s+издеваются|надо\s+мной\s+смеются/, intentId: 'conflict' },
    { test: /меня\s+предал|меня\s+предали/, intentId: 'conflict' },
    { test: /болит\s+(?:сердце|спина|живот|горло|зуб)/, intentId: 'sick' },
    { test: /бессонница|не\s+могу\s+уснуть|не\s+спится/, intentId: 'sleep' }
  ];

  const recent = [];

  function readSettings() {
    const settings = { ...DEFAULTS };

    try {
      const saved = JSON.parse(global.localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (['off', 'shadow', 'assist'].includes(saved.mode)) settings.mode = saved.mode;
        if (Number.isFinite(saved.minScore)) settings.minScore = saved.minScore;
        if (Number.isFinite(saved.minMargin)) settings.minMargin = saved.minMargin;
      }
    } catch (error) {
      /* localStorage может быть недоступен */
    }

    return settings;
  }

  let settings = readSettings();

  function saveSettings(patch) {
    settings = { ...settings, ...patch };

    try {
      global.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      /* без сохранения */
    }

    return settings;
  }

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function manualIntent(text) {
    const value = normalize(text);

    for (const rule of MANUAL) {
      if (rule.test.test(value)) {
        return { intentId: rule.intentId, score: 1, margin: 1, source: 'manual' };
      }
    }

    return null;
  }

  function classify(raw) {
    const manual = manualIntent(raw);
    if (manual) return manual;

    const guess = global.BotIntentModel.predict(raw);
    if (!guess || !guess.intentId) return null;

    return guess;
  }

  function confident(guess) {
    if (!guess) return false;
    if (guess.source === 'manual') return true;

    return WHITELIST.has(guess.intentId) &&
      guess.score >= settings.minScore &&
      guess.margin >= settings.minMargin;
  }

  function shouldAssist(result, options) {
    if (settings.mode !== 'assist') return false;
    if (options && (options.bot || options.compare === false)) return false;
    if (!result || !result.text || result.needsWeb || result.effect) return false;
    if (result.intentId) return false;
    if (result.contextual || result.botMode) return false;
    return true;
  }

  // Ручное правило — это точная фраза, а не догадка модели. Если движок
  // ошибся и выдал постороннюю тему («меня травят» → природа), правило
  // имеет право её заменить. Служебные и явные действия не трогаем.
  function shouldOverride(result, manual, options) {
    if (settings.mode !== 'assist') return false;
    if (options && (options.bot || options.compare === false)) return false;
    if (!result || !result.text || result.needsWeb || result.effect) return false;
    if (result.contextual || result.botMode) return false;
    if (!result.intentId) return false;
    if (manual && result.intentId === manual.intentId) return false;
    return !PROTECTED.has(result.intentId);
  }

  function remember(entry) {
    recent.push(entry);
    if (recent.length > 40) recent.shift();
  }

  function patchState(engineInstance, intent, raw, guess, text) {
    const state = engineInstance.state || {};

    if (Array.isArray(state.history)) {
      for (let i = state.history.length - 1; i >= 0; i--) {
        if (state.history[i] && state.history[i].role === 'bot') {
          state.history[i].text = text;
          break;
        }
      }
    }

    const dialogue = state.dialogue;
    if (dialogue && Array.isArray(dialogue.turns) && dialogue.turns.length) {
      const last = dialogue.turns[dialogue.turns.length - 1];
      if (last && last.user) {
        last.bot = text.slice(0, 240);
        last.intentId = intent.id;
      }
    }

    if (state.memory && state.memory.topicFrequency) {
      state.memory.topicFrequency[intent.id] = (state.memory.topicFrequency[intent.id] || 0) + 1;
    }

    state.topicScore = state.topicScore || {};
    state.topicScore[intent.id] = (state.topicScore[intent.id] || 0) + 1;
    state.lastIntent = intent.id;
    state.lastBotIntent = intent.id;

    if (typeof engineInstance.save === 'function') engineInstance.save();
  }

  const originalRespond = engine.respond;

  engine.respond = function (raw, options) {
    const result = originalRespond.call(this, raw, options);

    try {
      const manual = manualIntent(raw);
      const override = manual && shouldOverride(result, manual, options);
      const previousIntent = result && result.intentId ? result.intentId : null;

      if (!override && !shouldAssist(result, options)) return result;

      const guess = override ? manual : classify(raw);
      if (!confident(guess)) return result;

      const intent = (this.intents || []).find(item => item && item.id === guess.intentId);
      if (!intent || !Array.isArray(intent.variants) || !intent.variants.length) return result;

      let text = this.pickResponse(intent, false, 24);

      // Повторяем обычный путь движка: планировщик темы или ожидание ответа.
      if (typeof this.frameFor === 'function' && this.frameFor(intent) && typeof this.applyPlanner === 'function') {
        text = this.applyPlanner(intent, text);
      } else if (typeof this.setPending === 'function') {
        this.setPending(intent);
      }

      text = this.applyPersona(text, intent);
      text = this.postFilterText(text, intent.id, this.state.userMood);

      result.text = text;
      result.intentId = intent.id;
      result.intentLabel = intent.label;
      result.intentAssist = {
        source: guess.source,
        score: Math.round((guess.score || 0) * 1000) / 1000,
        margin: Math.round((guess.margin || 0) * 1000) / 1000,
        previousIntent,
        override: !!override
      };

      this.state.lastBotHadQuestion = /\?/.test(text);
      if (typeof this.rememberSurface === 'function') this.rememberSurface(text);
      if (typeof this.updateActiveTopic === 'function') {
        this.updateActiveTopic({
          text,
          intentId: intent.id,
          intentLabel: intent.label,
          contextual: false,
          score: guess.score || 1
        }, raw);
      }

      patchState(this, intent, raw, guess, text);
      remember({
        user: String(raw || '').slice(0, 160),
        intentId: intent.id,
        source: guess.source,
        score: result.intentAssist.score,
        margin: result.intentAssist.margin,
        time: Date.now()
      });

      return result;
    } catch (error) {
      if (typeof console !== 'undefined') console.error('intent-assist:', error);
      return result;
    }
  };

  engine.respond.__intentAssist = true;

  function evaluate(raw) {
    const guess = classify(raw);
    return {
      ...guess,
      confident: confident(guess)
    };
  }

  global.BotIntentAssist = {
    evaluate,
    classify,
    settings: () => ({ ...settings }),
    configure: patch => saveSettings(patch),
    whitelist: () => Array.from(WHITELIST),
    recent: count => (count ? recent.slice(-count) : recent.slice()),
    stats: () => ({
      mode: settings.mode,
      total: recent.length,
      bySource: recent.reduce((acc, item) => {
        acc[item.source] = (acc[item.source] || 0) + 1;
        return acc;
      }, {})
    }),
    help: [
      'Запасное распознавание чувствительных тем:',
      '• срабатывает, когда основной движок не понял фразу;',
      '• точные ручные правила могут исправить явно постороннюю тему;',
      '• не трогает погоду, шутки, инструменты и служебные команды;',
      '• темы: конфликт, плохие новости, настроение, здоровье, сон, питание.',
      '',
      'Настройка: BotIntentAssist.configure({ mode: "off" | "shadow" | "assist" }).'
    ].join('\n')
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotIntentAssist;
  }
})(typeof window !== 'undefined' ? window : globalThis);
