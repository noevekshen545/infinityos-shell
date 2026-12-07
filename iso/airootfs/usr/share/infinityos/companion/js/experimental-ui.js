/* =========================================================================
   experimental-ui.js — панель экспериментального генератора.

   Не заменяет основной ответ. Показывает, что сгенерировал бы слой
   generator.js, какие кандидаты рассматривались и как их оценил критик.
   Это A/B-инструмент: сначала смотрим, потом решаем, подключать ли.
   ========================================================================= */

(function (global) {
  'use strict';

  if (!global.BotGenerator || !global.document) return;

  const engine = global.botEngine;
  if (!engine) return;

  const actions = document.querySelector('.actions');
  const panelHost = document.querySelector('.panel');
  if (!actions || !panelHost) return;

  const cases = global.botCaseStore || (global.BotCases
    ? new global.BotCases.CaseStore({
      get(key) {
        try { return localStorage.getItem(key); } catch (error) { return null; }
      },
      set(key, value) {
        try { localStorage.setItem(key, value); } catch (error) { /* ignore */ }
      }
    }, { limit: 2000 })
    : null);

  const generator = new global.BotGenerator.Generator({
    cases,
    critic: global.BotCritic,
    minScore: 45,
    realize: (template, frame) => {
      if (typeof engine.fillTemplate === 'function') return engine.fillTemplate(template);
      return global.BotGenerator.defaultRealize(template, frame, Math.random);
    }
  });

  function lastUserText() {
    const dialogue = engine.state && engine.state.dialogue;
    const turns = dialogue && Array.isArray(dialogue.turns) ? dialogue.turns : [];

    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i] && turns[i].user) return turns[i].user;
    }

    return '';
  }

  function recentBotTexts() {
    const history = engine.state && Array.isArray(engine.state.history) ? engine.state.history : [];
    return history
      .filter(line => line && line.role === 'bot' && line.text)
      .slice(-10)
      .map(line => line.text);
  }

  function buildFrame(text) {
    const detected = typeof engine.detect === 'function' ? engine.detect(text) : { intent: null };
    const facts = Object.assign({}, engine.state && engine.state.facts, {
      mood: engine.state && engine.state.userMood
    });

    return {
      text,
      intent: detected && detected.intent ? detected.intent : null,
      facts,
      slots: engine.lastSlots || {},
      recent: recentBotTexts(),
      mood: facts.mood || 'neutral'
    };
  }

  function think(text) {
    const value = String(text || '').trim();
    if (!value) return null;

    const frame = buildFrame(value);
    const result = generator.think(frame);

    return Object.assign({}, result, {
      frame,
      intentId: frame.intent ? frame.intent.id : null
    });
  }

  global.experimentalReply = think;

  /* ------------------------------ панель ------------------------------ */

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'secondary';
  toggle.textContent = 'Экспериментальный ответ';
  actions.appendChild(toggle);

  const panel = document.createElement('div');
  panel.style.display = 'none';
  panel.style.marginTop = '12px';
  panel.style.padding = '14px';
  panel.style.border = '1px solid #d5dce8';
  panel.style.borderRadius = '14px';
  panel.style.background = '#fbfcfe';

  panel.innerHTML = `
    <div style="font-weight:600;margin-bottom:8px;">Экспериментальный генератор</div>
    <div style="font-size:12.5px;color:#6b7688;line-height:1.45;margin-bottom:8px;">
      Собирает кандидатов из кейсов и шаблонов, оценивает критиком. Ничего не отправляет в диалог.
    </div>
    <textarea data-role="input" style="width:100%;min-height:56px;border:1px solid #d5dce8;border-radius:10px;padding:9px 11px;font-family:inherit;font-size:13.5px;resize:vertical;"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
      <button type="button" class="ok" data-role="run">Сгенерировать</button>
      <button type="button" class="secondary" data-role="learn">Записать как кейс</button>
      <button type="button" class="secondary" data-role="close">Закрыть</button>
    </div>
    <div data-role="output" style="margin-top:10px;font-size:13.5px;line-height:1.5;"></div>
  `;

  panelHost.appendChild(panel);

  const input = panel.querySelector('[data-role="input"]');
  const output = panel.querySelector('[data-role="output"]');
  let current = null;

  function render(result) {
    if (!result) {
      output.textContent = 'Введите фразу.';
      return;
    }

    const lines = [];

    if (result.text) {
      lines.push(`<div style="padding:10px 12px;border:1px solid #c9e9d8;background:#f1fbf5;border-radius:10px;margin-bottom:8px;">${escapeHtml(result.text)}</div>`);
    } else {
      lines.push('<div style="padding:10px 12px;border:1px solid #f3d2d9;background:#fdf3f5;border-radius:10px;margin-bottom:8px;">Порог не пройден: лучше уточнить у пользователя.</div>');
    }

    lines.push(`<div style="color:#6b7688;font-size:12.5px;">Оценка: ${result.score}/100 · стратегия: ${result.best ? escapeHtml(result.best.strategy) : '—'} · тема: ${escapeHtml(result.intentId || 'нет')}</div>`);

    if (Array.isArray(result.trace)) {
      lines.push('<ul style="margin:8px 0 0 18px;padding:0;color:#43506a;font-size:12.5px;">' +
        result.trace.map(item => `<li>${escapeHtml(item)}</li>`).join('') +
        '</ul>');
    }

    if (Array.isArray(result.candidates) && result.candidates.length > 1) {
      lines.push('<div style="margin-top:10px;color:#6b7688;font-size:12px;">Кандидаты:</div>');
      lines.push('<ol style="margin:4px 0 0 18px;padding:0;color:#43506a;font-size:12.5px;">' +
        result.candidates.slice(0, 6).map(candidate =>
          `<li>${candidate.score} · ${escapeHtml(candidate.strategy)}: ${escapeHtml(candidate.text)}</li>`
        ).join('') +
        '</ol>');
    }

    output.innerHTML = lines.join('');
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  toggle.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block' && !input.value) {
      input.value = lastUserText();
    }
  });

  panel.querySelector('[data-role="run"]').addEventListener('click', () => {
    current = think(input.value);
    render(current);
  });

  panel.querySelector('[data-role="learn"]').addEventListener('click', () => {
    if (!current || !current.text || !cases) {
      output.textContent = 'Сначала сгенерируйте ответ.';
      return;
    }

    cases.add({
      user: input.value,
      action: current.text,
      intentId: current.intentId,
      reward: 1,
      verified: true,
      source: 'experimental-ui'
    });

    output.insertAdjacentHTML('beforeend',
      '<div style="margin-top:8px;color:#17924f;font-size:12.5px;">Кейс записан.</div>');
  });

  panel.querySelector('[data-role="close"]').addEventListener('click', () => {
    panel.style.display = 'none';
  });
})(typeof window !== 'undefined' ? window : globalThis);
