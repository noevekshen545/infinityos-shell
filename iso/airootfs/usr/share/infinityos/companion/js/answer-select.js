/* =========================================================================
   answer-select.js — сравнение шаблонного ответа и кандидатов генератора.

   Работает поверх engine.respond, не меняя engine.js и ui.js:
   - снимает состояние диалога ДО ответа, чтобы текущий ответ не считался
     повтором самого себя;
   - получает обычный ответ движка;
   - строит кандидатов генератором и оценивает всех критиком;
   - в режиме assist подменяет ответ только при явном выигрыше;
   - пишет решение и кандидатов в локальные журналы;
   - по 👍 продвигает показанный кандидат в проверенные кейсы.

   Режимы:
     off    — ничего не делает;
     shadow — только считает и логирует, ответ не меняет;
     assist — может заменить ответ по строгим правилам.
   ========================================================================= */

(function (global) {
  'use strict';

  if (!global.botEngine || !global.BotGenerator || !global.BotCritic) return;
  if (!global.BotCandidates || !global.BotCases) return;

  const engine = global.botEngine;
  if (typeof engine.respond !== 'function' || engine.respond.__answerSelect) return;

  const SETTINGS_KEY = 'bot_answer_select_v1';

  const DEFAULTS = {
    mode: 'assist',
    margin: 8,
    independentMargin: 6,
    templateMargin: 10,
    minScore: 55,
    excellentScore: 82,
    excellentMargin: 14,
    allowTemplates: true,
    allowRecombination: false,
    promotionScore: 65,
    promotionDedupe: 0.8,
    rerankerMode: 'shadow',
    rerankerDelta: 0.8,
    rerankerMaxGap: 3
  };

  const NO_REPLACE = new Set([
    'clear', 'stats', 'generate', 'generateWords', 'time', 'date', 'help',
    'about_me', 'forget', 'remember_fact', 'web_search', 'live_weather',
    'live_currency', 'tool', 'profile', 'joke', 'riddle', 'quote', 'funfact',
    'anecdote', 'fact_base', 'meta_repeat'
  ]);

  const SENSITIVE = new Set([
    'grief', 'crisis', 'sad_news', 'insult', 'conflict', 'health', 'sick',
    'headache', 'doctor', 'mood_bad', 'mood_tired', 'mood_angry', 'mood_lonely',
    'mood_anxious', 'support_request', 'stress'
  ]);

  const storage = {
    get(key) {
      try { return localStorage.getItem(key); } catch (error) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (error) { /* ignore */ }
    }
  };

  function loadSettings() {
    let saved = {};

    try {
      const raw = storage.get(SETTINGS_KEY);
      if (raw) saved = JSON.parse(raw) || {};
    } catch (error) {
      saved = {};
    }

    return Object.assign({}, DEFAULTS, saved);
  }

  const settings = loadSettings();

  function saveSettings() {
    try {
      storage.set(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) { /* ignore */ }
  }

  const cases = global.botCaseStore || new global.BotCases.CaseStore(storage, {
    limit: 9000,
    perIntentLimit: 150
  });

  const candidates = new global.BotCandidates.CandidateStore(storage, {
    limit: 2500,
    perIntentLimit: 180
  });

  const decisions = new global.BotCandidates.DecisionLog(storage, { limit: 1500 });

  global.botCaseStore = cases;
  global.botCandidateStore = candidates;
  global.botDecisionLog = decisions;

  const generator = new global.BotGenerator.Generator({
    cases,
    critic: global.BotCritic,
    minScore: 0,
    realize: (template, frame) => {
      if (typeof engine.fillTemplate === 'function') return engine.fillTemplate(template);
      return global.BotGenerator.defaultRealize(template, frame, Math.random);
    }
  });

  /* --------------------------- вспомогательное ---------------------- */

  function normalize(text) {
    return global.BotCandidates.normalize(text);
  }

  function jaccard(left, right) {
    return global.BotCandidates.jaccard(left, right);
  }

  function recentBotTexts(state) {
    const history = state && Array.isArray(state.history) ? state.history : [];
    const dialogue = state && state.dialogue && Array.isArray(state.dialogue.turns)
      ? state.dialogue.turns
      : [];

    const values = [];

    for (const line of history.slice(-20)) {
      if (line && line.role === 'bot' && line.text) values.push(line.text);
    }

    for (const turn of dialogue.slice(-10)) {
      if (turn && turn.bot) values.push(turn.bot);
    }

    return Array.from(new Set(values)).slice(-10);
  }

  function buildFrame(text, intent, recent) {
    const state = engine.state || {};
    const facts = Object.assign({}, state.facts, {
      mood: state.userMood || 'neutral'
    });

    return {
      text,
      intent: intent || null,
      facts,
      slots: engine.lastSlots || {},
      recent,
      mood: facts.mood || 'neutral',
      maxLength: 260
    };
  }

  function prepareCandidate(candidate, intentId, mood) {
    let text = String(candidate && candidate.text || '').trim();
    if (!text) return null;

    if (typeof engine.postFilterText === 'function') {
      text = engine.postFilterText(text, intentId, mood);
    }

    text = text.replace(/\s+/g, ' ').trim();

    if (!text || text.length < 4 || text.length > 320) return null;
    if (/[{}\[\]]/.test(text)) return null;

    return Object.assign({}, candidate, { text });
  }

  function skipIntent(result) {
    if (!result || !result.text) return true;
    if (result.needsWeb || result.effect) return true;
    if (result.contextual || result.botMode) return true;
    if (!result.intentId) return true;
    if (NO_REPLACE.has(result.intentId)) return true;
    return false;
  }

  function isSensitive(result) {
    if (SENSITIVE.has(result.intentId)) return true;
    return typeof engine.isNegativeMood === 'function' && engine.isNegativeMood();
  }

  // Ранжировщик не выбирает ответ сам: он лишь разрешает спор двух
  // кандидатов, которых критик оценил почти одинаково. На чувствительных
  // темах и при заметной разнице критика он молчит.
  function rerank(raw, prepared, best, sensitive) {
    const mode = settings.rerankerMode;
    const reranker = global.BotReranker;
    const info = {
      mode,
      applied: false,
      reason: '',
      delta: 0,
      from: best ? best.strategy : null,
      to: null
    };

    if (mode === 'off') {
      info.reason = 'выключен';
      return { best, info };
    }

    if (!reranker || typeof reranker.prefer !== 'function' ||
        !reranker.isReady || !reranker.isReady()) {
      info.reason = 'нет модели';
      return { best, info };
    }

    if (sensitive) {
      info.reason = 'чувствительная тема';
      return { best, info };
    }

    if (!best || prepared.length < 2) {
      info.reason = 'мало кандидатов';
      return { best, info };
    }

    const second = prepared[1];
    const gap = best.score - second.score;

    if (gap > settings.rerankerMaxGap) {
      info.reason = `критик уверен: разрыв ${gap.toFixed(1)}`;
      return { best, info };
    }

    // Словарные определения и seed-факты не должны выигрывать спор
    // только за счёт совпадения слов с запросом.
    if (second.caseStrategy === 'definition' || second.caseSource === 'seed-fact') {
      info.reason = 'второй кандидат — словарное определение';
      return { best, info };
    }

    const verdict = reranker.prefer(raw, best.text, second.text);
    if (verdict.delta == null) {
      info.reason = 'нет оценки';
      return { best, info };
    }

    info.delta = Math.round(verdict.delta * 1000) / 1000;
    info.from = best.strategy || null;
    info.to = second.strategy || null;

    if (verdict.preferLeft) {
      info.reason = `ранжировщик оставил лучшего (+${info.delta})`;
      return { best, info };
    }

    if (Math.abs(verdict.delta) < settings.rerankerDelta) {
      info.reason = `разница ниже порога (${info.delta})`;
      return { best, info };
    }

    if (mode !== 'assist') {
      info.reason = `тень: второй лучше (${info.delta})`;
      return { best, info };
    }

    info.applied = true;
    info.reason = `тай-брейк ранжировщика (${info.delta})`;
    return { best: second, info };
  }

  function decide(best, templateCritique, result, sensitive) {
    const reasons = [];
    const templateScore = templateCritique.score;
    const candidateScore = best ? best.score : 0;
    const margin = best ? candidateScore - templateScore : 0;

    if (settings.mode !== 'assist') {
      reasons.push(settings.mode === 'shadow' ? 'теневой режим' : 'сравнение выключено');
      return { replace: false, margin, reasons };
    }

    if (!best) {
      reasons.push('нет кандидатов');
      return { replace: false, margin: 0, reasons };
    }

    if (best.critique && best.critique.checks && best.critique.checks.safety.score < 0) {
      reasons.push('кандидат небезопасен');
      return { replace: false, margin, reasons };
    }

    if (normalize(best.text) === normalize(result.text)) {
      reasons.push('кандидат совпал с шаблоном');
      return { replace: false, margin, reasons };
    }

    if (jaccard(best.text, result.text) >= 0.9) {
      reasons.push('кандидат почти совпал с шаблоном');
      return { replace: false, margin, reasons };
    }

    if (candidateScore < settings.minScore) {
      reasons.push(`низкая оценка кандидата: ${candidateScore}`);
      return { replace: false, margin, reasons };
    }

    if (margin <= 0) {
      reasons.push(`шаблон не хуже: ${templateScore} ≥ ${candidateScore}`);
      return { replace: false, margin, reasons };
    }

    const strategy = best.strategy || 'unknown';
    const independent = strategy === 'retrieval' || strategy === 'definition' || strategy === 'analogy';

    // Словарное определение, подтянутое retrieval'ом из seed-фактов, —
    // не поддержка: «грустно — это чувство...» неуместно в ответ на
    // «мне грустно». На чувствительных темах такое не заменяет шаблон.
    if (sensitive && (best.caseStrategy === 'definition' || best.caseSource === 'seed-fact')) {
      reasons.push('чувствительная тема: словарное определение не заменяет поддержку');
      return { replace: false, margin, reasons };
    }

    if (sensitive && !independent) {
      reasons.push('чувствительная тема: только проверенный кейс');
      return { replace: false, margin, reasons };
    }

    if (strategy === 'recombination' && !settings.allowRecombination) {
      reasons.push('перекомбинация отключена');
      return { replace: false, margin, reasons };
    }

    if (strategy === 'template' && !settings.allowTemplates) {
      reasons.push('шаблонные варианты отключены');
      return { replace: false, margin, reasons };
    }

    let required = settings.margin;

    if (strategy === 'recombination') required = Math.max(required, 14);
    else if (strategy === 'template') required = Math.max(required, settings.templateMargin);
    else if (independent) required = Math.max(required, settings.independentMargin);

    if (templateScore >= settings.excellentScore) {
      required = Math.max(required, settings.excellentMargin);
    }

    if (margin < required) {
      reasons.push(`выигрыш ${margin.toFixed(1)} < порога ${required}`);
      return { replace: false, margin, reasons };
    }

    // Слишком длинная замена ухудшает разговорный ритм.
    const templateLength = String(result.text || '').length;
    if (best.text.length > Math.max(90, templateLength * 1.8)) {
      reasons.push('кандидат заметно длиннее шаблона');
      return { replace: false, margin, reasons };
    }

    reasons.push(`выигрыш ${margin.toFixed(1)} при пороге ${required}`);
    return { replace: true, margin, reasons, required };
  }

  /* ---------------------- синхронизация состояния ------------------- */

  function reconcileState(original, chosen) {
    const state = engine.state;
    if (!state) return;

    if (state.dialogue && Array.isArray(state.dialogue.turns)) {
      const last = state.dialogue.turns[state.dialogue.turns.length - 1];
      if (last && last.bot === original) last.bot = chosen;
    }

    if (Array.isArray(state.history)) {
      for (let i = state.history.length - 1; i >= 0; i--) {
        const item = state.history[i];
        if (item && item.role === 'bot' && item.text === original) {
          item.text = chosen;
          break;
        }
      }
    }

    if (state.memory && Array.isArray(state.memory.episodes)) {
      const last = state.memory.episodes[state.memory.episodes.length - 1];
      if (last && last.bot === original) last.bot = chosen.slice(0, 160);
    }

    const originalQuestion = typeof engine.questionKey === 'function'
      ? engine.questionKey(original)
      : '';
    const chosenQuestion = typeof engine.questionKey === 'function'
      ? engine.questionKey(chosen)
      : '';

    const dialogue = state.dialogue;
    if (dialogue && Array.isArray(dialogue.openQuestions)) {
      const isOriginalQuestion = /\?\s*$/.test(original);
      const isChosenQuestion = /\?\s*$/.test(chosen);

      if (dialogue.openQuestions[dialogue.openQuestions.length - 1] === original) {
        if (isChosenQuestion) dialogue.openQuestions[dialogue.openQuestions.length - 1] = chosen;
        else if (isOriginalQuestion) dialogue.openQuestions.pop();
      } else if (isChosenQuestion && dialogue.openQuestions[dialogue.openQuestions.length - 1] !== chosen) {
        dialogue.openQuestions.push(chosen);
        if (dialogue.openQuestions.length > 5) dialogue.openQuestions.shift();
      }
    }

    const runtime = engine.runtime;
    if (runtime && Array.isArray(runtime.recentResponses)) {
      const normOriginal = normalize(original);
      for (let i = runtime.recentResponses.length - 1; i >= 0; i--) {
        if (runtime.recentResponses[i] === normOriginal) {
          runtime.recentResponses[i] = normalize(chosen);
          break;
        }
      }
    }

    if (runtime && Array.isArray(runtime.recentQuestionKeys)) {
      if (originalQuestion) {
        const index = runtime.recentQuestionKeys.lastIndexOf(originalQuestion);
        if (index !== -1) runtime.recentQuestionKeys.splice(index, 1);
      }
      if (chosenQuestion && runtime.recentQuestionKeys[runtime.recentQuestionKeys.length - 1] !== chosenQuestion) {
        runtime.recentQuestionKeys.push(chosenQuestion);
        if (runtime.recentQuestionKeys.length > 10) runtime.recentQuestionKeys.shift();
      }
    }

    state.lastBotHadQuestion = /\?/.test(chosen);

    if (typeof engine.save === 'function') engine.save();
  }

  /* --------------------------- основной ход ------------------------- */

  function runComparison(raw, result, recent) {
    const intent = result.intentId
      ? (engine.intents || []).find(item => item && item.id === result.intentId)
      : null;

    if (!intent) return null;

    const frame = buildFrame(raw, intent, recent);
    const context = generator.critiqueContext(frame);
    const templateCritique = global.BotCritic.critique(result.text, context);
    const generated = generator.generate(frame);
    const prepared = [];
    const seen = new Set();

    for (const candidate of generated) {
      const item = prepareCandidate(candidate, result.intentId, frame.mood);
      if (!item) continue;

      const key = normalize(item.text);
      if (!key || seen.has(key)) continue;
      seen.add(key);

      const critique = global.BotCritic.critique(item.text, context);
      prepared.push(Object.assign({}, item, {
        score: critique.score,
        critique
      }));
    }

    prepared.sort((a, b) => b.score - a.score);

    const top = prepared[0] || null;
    const sensitive = isSensitive(result);
    const ranked = rerank(raw, prepared, top, sensitive);
    const best = ranked.best;
    const decision = decide(best, templateCritique, result, sensitive);
    const effective = decision.replace ? best : null;

    return {
      frame,
      templateCritique,
      prepared,
      best,
      rerank: ranked.info,
      decision,
      sensitive,
      chosen: effective
    };
  }

  // Кандидат экспериментального слоя должен проходить ту же постобработку,
  // что и обычный ответ: шаг, вопрос, фильтры и ограничение вопросов.
  function finalizeText(engine, text, intentId, raw) {
    let value = String(text || '').trim();
    if (!value) return value;

    if (typeof engine.postFilterText === 'function') {
      value = engine.postFilterText(value, intentId, engine.state && engine.state.userMood);
    }

    if (engine.state && engine.state.answerStyle === 'long' && typeof engine.ensureLong === 'function') {
      value = engine.ensureLong(value, intentId);
    } else {
      if (typeof engine.enrichShortAnswer === 'function') value = engine.enrichShortAnswer(value, intentId);
      if (typeof engine.ensureAction === 'function') value = engine.ensureAction(value, intentId);
      if (typeof engine.ensureQuestion === 'function') value = engine.ensureQuestion(value, intentId, raw);
    }

    if (typeof engine.limitQuestions === 'function') value = engine.limitQuestions(value, intentId);
    return value;
  }

  const originalRespond = engine.respond;

  engine.respond = function (raw, options) {
    if (options && (options.bot || options.compare === false)) {
      return originalRespond.call(this, raw, options);
    }

    if (settings.mode === 'off') {
      return originalRespond.call(this, raw, options);
    }

    const state = this.state || {};
    const recent = recentBotTexts(state);
    const result = originalRespond.call(this, raw, options);

    if (skipIntent(result)) {
      return result;
    }

    let comparison = null;

    try {
      comparison = runComparison(raw, result, recent);
    } catch (error) {
      console.error('answer-select:', error);
    }

    if (!comparison) return result;

    const { templateCritique, best, decision, chosen, rerank: rerankInfo } = comparison;
    const templateText = result.text;
    let candidateItem = null;

    // Кандидат проходит ту же постобработку, что и обычный ответ:
    // иначе он может оказаться коротким и без шага.
    const replacedText = decision.replace && chosen
      ? finalizeText(this, chosen.text, result.intentId, raw)
      : null;

    if (best && (decision.replace || best.score > templateCritique.score + 2)) {
      candidateItem = candidates.add({
        user: raw,
        action: replacedText || (chosen || best).text,
        intentId: result.intentId,
        strategy: (chosen || best).strategy,
        source: 'answer-select',
        score: (chosen || best).score,
        templateScore: templateCritique.score,
        margin: decision.margin,
        safe: !((chosen || best).critique &&
          (chosen || best).critique.checks &&
          (chosen || best).critique.checks.safety.score < 0),
        reasons: (chosen || best).critique ? (chosen || best).critique.reasons : [],
        status: decision.replace ? 'shown' : 'candidate'
      });
    }

    if (decision.replace && chosen) {
      result.text = replacedText || chosen.text;
      result.answerSelection = {
        replaced: true,
        strategy: chosen.strategy,
        score: chosen.score,
        templateScore: templateCritique.score,
        margin: decision.margin
      };

      if (candidateItem) candidates.markShown(candidateItem.id);
      reconcileState(templateText, result.text);
    }

    decisions.log({
      mode: settings.mode,
      user: raw,
      intentId: result.intentId,
      templateText,
      templateScore: templateCritique.score,
      chosenText: result.text,
      chosenScore: chosen ? chosen.score : templateCritique.score,
      strategy: chosen ? chosen.strategy : 'template',
      margin: decision.margin,
      replaced: !!decision.replace,
      reason: decision.reasons.join('; '),
      rerank: rerankInfo || null,
      candidateId: candidateItem ? candidateItem.id : null
    });

    if (typeof refreshUi === 'function') refreshUi();

    return result;
  };

  engine.respond.__answerSelect = true;

  /* ---------------------------- обратная связь ---------------------- */

  function feedback(botText, positive, meta) {
    const item = candidates.findByText(botText);

    if (!item) return false;

    if (positive) {
      const promoted = candidates.promote(item.id, cases, {
        minScore: settings.promotionScore,
        dedupeThreshold: settings.promotionDedupe
      });

      if (!promoted.ok) {
        item.reasons = [].concat(item.reasons || [], `👍 без продвижения: ${promoted.reason}`).slice(-8);
        candidates.save();
      }

      return true;
    }

    candidates.markRejected(item.id, '👎 пользователя');
    return true;
  }

  /* ------------------------------ метрики --------------------------- */

  function stats() {
    return global.BotCandidates.summary(decisions, candidates, global.botFeedbackLog, cases);
  }

  function maintenance() {
    candidates.prune();
    const result = cases.maintenance({
      removeNegative: true,
      perIntentLimit: 150,
      limit: 9000
    });
    candidates.save();
    return result;
  }

  // Стартовый набор проверенных Q→A: импортируется один раз на версию.
  // Повторный импорт не плодит дубликаты благодаря подписям и dedupe().
  function importSeed() {
    const seed = global.BOT_CASE_SEED;

    if (!seed || !Array.isArray(seed.cases) || !seed.cases.length) return 0;

    const key = 'bot_case_seed_v' + String(seed.version || 1);
    const version = String(seed.version || 1);

    try {
      if (storage.get(key) === version) return 0;

      const count = cases.import(seed.cases, { bulk: true });
      storage.set(key, version);
      return count;
    } catch (error) {
      console.error('answer-select seed:', error);
      return 0;
    }
  }

  /* ------------------------------- UI ------------------------------- */

  const ui = {
    host: null,
    line: null,
    mode: null,
    reranker: null,
    margin: null,
    allowTemplates: null,
    allowRecombination: null,
    last: null
  };

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function download(text, filename) {
    if (!global.document) return;

    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function refreshUi() {
    if (!ui.line) return;

    const value = stats();
    const candidateStats = value.candidates || {};
    const decisionStats = value.decisions || {};
    const caseStats = value.cases || {};

    ui.line.textContent =
      `Ходов: ${decisionStats.total || 0} · замен: ${decisionStats.replaced || 0} ` +
      `(${Math.round((decisionStats.replacedRate || 0) * 100)}%) · ` +
      `средний выигрыш: ${(decisionStats.avgMargin || 0).toFixed(1)} · ` +
      `кандидатов: ${candidateStats.total || 0} · ` +
      `кейсов: ${caseStats.verified || 0}/${caseStats.total || 0}`;

    if (ui.last) {
      const recent = decisions.recent(1)[0];
      ui.last.textContent = recent
        ? `Последнее: шаблон ${recent.templateScore} → ${recent.chosenScore} ` +
          `(${recent.strategy}, ${recent.replaced ? 'замена' : 'без замены'})`
        : 'Решений пока нет.';
    }
  }

  function buildUi() {
    if (!global.document) return;

    const host = document.getElementById('settingsTab');
    if (!host) return;

    ui.host = host;

    const block = document.createElement('div');
    block.style.marginTop = '18px';
    block.style.paddingTop = '14px';
    block.style.borderTop = '1px solid #e1e6ef';

    const title = document.createElement('div');
    title.style.fontWeight = '600';
    title.style.marginBottom = '8px';
    title.textContent = 'Сравнение ответов';
    block.appendChild(title);

    const hint = document.createElement('div');
    hint.className = 'muted';
    hint.style.fontSize = '12.5px';
    hint.style.lineHeight = '1.45';
    hint.style.marginBottom = '8px';
    hint.textContent = 'Шаблонный ответ и кандидаты генератора оцениваются критиком. ' +
      'Замена происходит только при явном выигрыше. Ранжировщик решает спор ' +
      'двух почти равных кандидатов и не трогает чувствительные темы.';
    block.appendChild(hint);

    const modeRow = document.createElement('label');
    modeRow.style.display = 'flex';
    modeRow.style.alignItems = 'center';
    modeRow.style.gap = '8px';
    modeRow.style.marginBottom = '8px';

    const modeLabel = document.createElement('span');
    modeLabel.textContent = 'Режим';
    modeLabel.style.minWidth = '56px';

    const mode = document.createElement('select');
    mode.style.flex = '1';
    for (const [value, label] of [
      ['off', 'Выключено'],
      ['shadow', 'Только сравнение'],
      ['assist', 'Выбирать лучший']
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      if (settings.mode === value) option.selected = true;
      mode.appendChild(option);
    }

    mode.addEventListener('change', () => {
      settings.mode = mode.value;
      saveSettings();
      refreshUi();
    });

    modeRow.appendChild(modeLabel);
    modeRow.appendChild(mode);
    block.appendChild(modeRow);
    ui.mode = mode;

    const rerankRow = document.createElement('label');
    rerankRow.style.display = 'flex';
    rerankRow.style.alignItems = 'center';
    rerankRow.style.gap = '8px';
    rerankRow.style.marginBottom = '8px';

    const rerankLabel = document.createElement('span');
    rerankLabel.textContent = 'Ранжировщик';
    rerankLabel.style.minWidth = '96px';

    const reranker = document.createElement('select');
    reranker.style.flex = '1';
    for (const [value, label] of [
      ['off', 'Выключен'],
      ['shadow', 'Только советует'],
      ['assist', 'Решает спор']
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      if (settings.rerankerMode === value) option.selected = true;
      reranker.appendChild(option);
    }

    reranker.addEventListener('change', () => {
      settings.rerankerMode = reranker.value;
      saveSettings();
      refreshUi();
    });

    rerankRow.appendChild(rerankLabel);
    rerankRow.appendChild(reranker);
    block.appendChild(rerankRow);
    ui.reranker = reranker;

    const marginRow = document.createElement('label');
    marginRow.style.display = 'flex';
    marginRow.style.alignItems = 'center';
    marginRow.style.gap = '8px';
    marginRow.style.marginBottom = '8px';

    const marginLabel = document.createElement('span');
    marginLabel.textContent = 'Порог';
    marginLabel.style.minWidth = '56px';

    const margin = document.createElement('input');
    margin.type = 'number';
    margin.min = '0';
    margin.max = '30';
    margin.step = '1';
    margin.value = String(settings.margin);
    margin.style.width = '72px';

    margin.addEventListener('change', () => {
      settings.margin = Math.max(0, Math.min(30, Number(margin.value) || 0));
      saveSettings();
    });

    marginRow.appendChild(marginLabel);
    marginRow.appendChild(margin);
    block.appendChild(marginRow);
    ui.margin = margin;

    function checkbox(labelText, key) {
      const label = document.createElement('label');
      label.style.display = 'flex';
      label.style.alignItems = 'center';
      label.style.gap = '8px';
      label.style.marginBottom = '6px';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!settings[key];
      input.style.width = 'auto';
      input.style.flex = 'none';
      input.addEventListener('change', () => {
        settings[key] = input.checked;
        saveSettings();
      });

      label.appendChild(input);
      label.appendChild(document.createTextNode(labelText));
      block.appendChild(label);
      return input;
    }

    ui.allowTemplates = checkbox('Разрешать шаблонные варианты', 'allowTemplates');
    ui.allowRecombination = checkbox('Разрешать перекомбинацию', 'allowRecombination');

    ui.line = document.createElement('div');
    ui.line.className = 'muted';
    ui.line.style.fontSize = '12.5px';
    ui.line.style.lineHeight = '1.5';
    ui.line.style.marginTop = '8px';
    block.appendChild(ui.line);

    ui.last = document.createElement('div');
    ui.last.className = 'muted';
    ui.last.style.fontSize = '12.5px';
    ui.last.style.lineHeight = '1.5';
    ui.last.style.marginTop = '4px';
    block.appendChild(ui.last);

    const row = document.createElement('div');
    row.className = 'row';
    row.style.marginTop = '8px';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'secondary';
    exportBtn.textContent = 'Экспорт решений';
    exportBtn.addEventListener('click', () => {
      download(JSON.stringify(decisions.export(), null, 2), `decisions-${Date.now()}.json`);
    });

    const exportCandidates = document.createElement('button');
    exportCandidates.type = 'button';
    exportCandidates.className = 'secondary';
    exportCandidates.textContent = 'Экспорт кандидатов';
    exportCandidates.addEventListener('click', () => {
      download(JSON.stringify(candidates.export(), null, 2), `candidates-${Date.now()}.json`);
    });

    const cleanBtn = document.createElement('button');
    cleanBtn.type = 'button';
    cleanBtn.className = 'secondary';
    cleanBtn.textContent = 'Обслужить базу';
    cleanBtn.addEventListener('click', () => {
      maintenance();
      refreshUi();
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'danger';
    clearBtn.textContent = 'Очистить журнал';
    clearBtn.addEventListener('click', () => {
      if (!confirm('Очистить журнал решений? Кейсы и кандидаты останутся.')) return;
      decisions.clear();
      refreshUi();
    });

    row.appendChild(exportBtn);
    row.appendChild(exportCandidates);
    row.appendChild(cleanBtn);
    row.appendChild(clearBtn);
    block.appendChild(row);

    host.appendChild(block);
    refreshUi();
  }

  /* ------------------------------ публично -------------------------- */

  global.botAnswerSelector = {
    getSettings: () => Object.assign({}, settings),
    setMode(value) {
      if (!['off', 'shadow', 'assist'].includes(value)) return false;
      settings.mode = value;
      saveSettings();
      if (ui.mode) ui.mode.value = value;
      refreshUi();
      return true;
    },
    setMargin(value) {
      settings.margin = Math.max(0, Math.min(30, Number(value) || 0));
      saveSettings();
      if (ui.margin) ui.margin.value = String(settings.margin);
      return settings.margin;
    },
    setRerankerMode(value) {
      if (!['off', 'shadow', 'assist'].includes(value)) return false;
      settings.rerankerMode = value;
      saveSettings();
      if (ui.reranker) ui.reranker.value = value;
      refreshUi();
      return true;
    },
    feedback,
    promote: (text) => candidates.promoteByText(text, cases, {
      minScore: settings.promotionScore,
      dedupeThreshold: settings.promotionDedupe
    }),
    importSeed,
    maintenance,
    stats,
    compareLast: () => decisions.recent(1)[0] || null,
    recent: (count) => decisions.recent(count),
    candidates,
    decisions,
    cases,
    generator
  };

  buildUi();

  // Один раз при старте: импорт seed, затем чистка базы.
  try {
    importSeed();
    maintenance();
  } catch (error) {
    console.error('answer-select maintenance:', error);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.botAnswerSelector;
  }
})(typeof window !== 'undefined' ? window : globalThis);
