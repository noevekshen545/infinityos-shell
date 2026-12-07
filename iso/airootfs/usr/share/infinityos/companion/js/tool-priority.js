/* =========================================================================
   tool-priority.js — ранний запуск переводчика и длинных текстов.

   engine.js запускает tools.tryRun() уже после базы фактов. Из-за этого
   «напиши статью про сон» перехватывалось темой «сон», а «переведи на
   английский: привет» — темой «языки». Этот слой проверяет две явные
   команды до обычного разбора и не трогает остальные инструменты.
   ========================================================================= */

(function (global) {
  'use strict';

  const engine = global.botEngine;
  if (!engine || typeof engine.respond !== 'function') return;
  if (engine.respond.__toolPriority) return;

  function commit(engineInstance, raw, text, label, options) {
    const state = engineInstance.state || {};
    const opts = options || {};

    state.messageCount = (Number(state.messageCount) || 0) + 1;
    if (!Array.isArray(state.history)) state.history = [];
    state.history.push({ role: 'user', text: String(raw || '').slice(0, 240), time: Date.now() });
    if (state.history.length > 120) state.history.shift();

    let finalText = text;
    if (!opts.skipPersona && typeof engineInstance.applyPersona === 'function') {
      finalText = engineInstance.applyPersona(finalText, null);
    }
    if (!opts.preserveFormat && typeof engineInstance.postFilterText === 'function') {
      finalText = engineInstance.postFilterText(finalText, 'tool', state.userMood);
    }

    const result = {
      text: finalText,
      intentId: 'tool',
      intentLabel: label,
      score: 1,
      tool: label
    };

    if (opts.tool) {
      state.lastTool = Object.assign({ at: Date.now() }, opts.tool);
    }

    state.lastIntent = 'tool';
    state.pending = null;
    state.lastBotHadQuestion = /\?/.test(finalText);

    if (typeof engineInstance.rememberSurface === 'function') engineInstance.rememberSurface(finalText);
    if (typeof engineInstance.rememberDialogue === 'function') engineInstance.rememberDialogue(raw, result);
    if (typeof engineInstance.save === 'function') engineInstance.save();

    return result;
  }

  function classify(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;

    if (global.BotTranslate && global.BotTranslate.isRequest && global.BotTranslate.isRequest(text)) {
      return { kind: 'translate', label: 'Перевод' };
    }

    if (global.BotLongform && global.BotLongform.isRequest && global.BotLongform.isRequest(text)) {
      return { kind: 'longform', label: 'Длинный текст' };
    }

    return null;
  }

  const originalRespond = engine.respond;

  engine.respond = function (raw, options) {
    if (options && options.bot) return originalRespond.call(this, raw, options);

    const request = classify(raw);
    if (!request) return originalRespond.call(this, raw, options);

    try {
      if (request.kind === 'translate') {
        const translated = global.BotTranslate.translate(raw);
        return commit(this, raw, translated.text, request.label, {
          skipPersona: true,
          tool: { kind: 'translate', direction: translated.direction }
        });
      }

      const text = global.BotLongform.compose(raw, this);
      return commit(this, raw, text, request.label, { preserveFormat: true });
    } catch (error) {
      if (typeof console !== 'undefined') console.error('tool-priority:', error);
      return originalRespond.call(this, raw, options);
    }
  };

  engine.respond.__toolPriority = true;

  global.BotToolPriority = {
    classify,
    help: [
      'Ранний запуск команд:',
      '• перевод RU ⇄ EN;',
      '• статьи, письма, сочинения, планы и инструкции.',
      'Срабатывает до базы фактов и тем, чтобы команда не терялась.'
    ].join('\n')
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotToolPriority;
  }
})(typeof window !== 'undefined' ? window : globalThis);
