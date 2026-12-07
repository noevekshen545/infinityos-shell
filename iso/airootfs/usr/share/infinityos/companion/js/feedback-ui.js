/* =========================================================================
   feedback-ui.js — кнопки обратной связи без правок ui.js/engine.js.

   Наблюдает за #chat, добавляет 👍/👎 к ответам бота, пишет событие в
   BotFeedback и (если доступно) в CaseStore. Дополнительно добавляет
   экспорт отзывов в раздел «Данные».
   ========================================================================= */

(function (global) {
  'use strict';

  if (!global.BotFeedback || !global.document) return;

  const storage = {
    get(key) {
      try { return localStorage.getItem(key); } catch (error) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (error) { /* ignore */ }
    }
  };

  const feedback = new global.BotFeedback.FeedbackLog(storage, { limit: 5000 });
  const cases = global.BotCases ? new global.BotCases.CaseStore(storage, { limit: 9000 }) : null;

  global.botFeedbackLog = feedback;
  global.botCaseStore = cases;

  const chat = document.getElementById('chat');
  if (!chat) return;

  let lastRole = '';
  let lastUser = '';
  let observer = null;

  const style = document.createElement('style');
  style.textContent = `
    .msg-feedback { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
    .msg-feedback button {
      border: 1px solid #d5dce8; background: #fff; color: #3a4658;
      border-radius: 9px; padding: 3px 8px; font-size: 12px; line-height: 1.2;
      cursor: pointer; font-family: inherit;
    }
    .msg-feedback button:hover { background: #f2f5fa; }
    .msg-feedback button.active { border-color: #9db7ff; background: #eef3ff; }
    .msg-feedback span { font-size: 11.5px; color: #6b7688; }
    .feedback-stats { font-size: 12.5px; color: #6b7688; margin-top: 10px; line-height: 1.5; }
  `;
  document.head.appendChild(style);

  function textOf(node) {
    return String(node && node.textContent || '').trim();
  }

  function currentIntent() {
    const engine = global.botEngine;
    return engine && engine.state ? engine.state.lastBotIntent || engine.state.lastIntent || null : null;
  }

  function attach(node) {
    if (!node || node.classList.contains('typing')) return;
    if (node.querySelector('.msg-feedback')) return;

    const botText = textOf(node);
    if (!botText) return;

    const row = document.createElement('div');
    row.className = 'msg-feedback';

    const good = document.createElement('button');
    good.type = 'button';
    good.title = 'Хороший ответ';
    good.textContent = '👍';

    const bad = document.createElement('button');
    bad.type = 'button';
    bad.title = 'Плохой ответ';
    bad.textContent = '👎';

    const note = document.createElement('span');

    function record(positive) {
      const intentId = currentIntent();
      const event = feedback.log({
        user: lastUser,
        bot: botText,
        intentId,
        positive,
        source: 'explicit'
      });

      // Сначала даём шанс слою сравнения ответов: он продвигает
      // показанный кандидат в проверенные кейсы с провенансом.
      let handledBySelector = false;

      try {
        const selector = global.botAnswerSelector;
        if (selector && typeof selector.feedback === 'function') {
          handledBySelector = selector.feedback(botText, positive, {
            user: lastUser,
            intentId
          }) === true;
        }
      } catch (error) {
        console.error(error);
      }

      if (!handledBySelector && cases) {
        cases.add({
          user: lastUser,
          action: botText,
          intentId,
          reward: positive ? 1 : -1,
          verified: positive,
          source: 'feedback'
        });
      }

      // Обновляем существующий бандит движка, не меняя engine.js.
      try {
        const engine = global.botEngine;
        if (engine && typeof engine.feedbackAnswer === 'function') {
          engine.feedbackAnswer(positive ? 'хороший ответ' : 'плохой ответ');
        }
      } catch (error) { /* ignore */ }

      good.disabled = true;
      bad.disabled = true;
      good.classList.toggle('active', positive);
      bad.classList.toggle('active', !positive);
      note.textContent = positive ? 'спасибо, учту' : 'понял, попробую иначе';

      if (!event) note.textContent = 'обратная связь отключена';
    }

    good.addEventListener('click', () => record(true));
    bad.addEventListener('click', () => record(false));

    row.appendChild(good);
    row.appendChild(bad);
    row.appendChild(note);
    node.appendChild(row);
  }

  function handle(node) {
    if (!node || node.nodeType !== 1 || !node.classList.contains('msg')) return;

    if (node.classList.contains('user')) {
      lastRole = 'user';
      lastUser = textOf(node);
      return;
    }

    if (node.classList.contains('bot') && !node.classList.contains('typing')) {
      if (lastRole === 'user') attach(node);
      lastRole = 'bot';
    }
  }

  observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) handle(node);
    }
  });

  observer.observe(chat, { childList: true });

  // Если страница уже содержит сообщения — обработать их.
  for (const node of chat.children) handle(node);

  /* ---------------------- экспорт в разделе «Данные» ------------------ */

  function download(text, filename, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const dataTab = document.getElementById('dataTab');

  if (dataTab) {
    const row = document.createElement('div');
    row.className = 'row';

    const jsonBtn = document.createElement('button');
    jsonBtn.className = 'secondary';
    jsonBtn.type = 'button';
    jsonBtn.textContent = 'Экспорт отзывов JSON';

    const csvBtn = document.createElement('button');
    csvBtn.className = 'secondary';
    csvBtn.type = 'button';
    csvBtn.textContent = 'Экспорт отзывов CSV';

    const clearBtn = document.createElement('button');
    clearBtn.className = 'danger';
    clearBtn.type = 'button';
    clearBtn.textContent = 'Очистить отзывы';

    const casesBtn = document.createElement('button');
    casesBtn.className = 'secondary';
    casesBtn.type = 'button';
    casesBtn.textContent = 'Экспорт кейсов JSON';

    const importBtn = document.createElement('button');
    importBtn.className = 'secondary';
    importBtn.type = 'button';
    importBtn.textContent = 'Импорт кейсов';

    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json,.json';
    importInput.style.display = 'none';

    const stats = document.createElement('div');
    stats.className = 'feedback-stats';

    function refreshStats() {
      const value = feedback.stats();
      stats.textContent = `Отзывы: ${value.total} (👍 ${value.positive}, 👎 ${value.negative}); ` +
        `кейсы: ${cases ? cases.stats().total : 0}`;
    }

    jsonBtn.addEventListener('click', () => {
      download(JSON.stringify(feedback.export(), null, 2), `feedback-${Date.now()}.json`);
    });

    csvBtn.addEventListener('click', () => {
      download(feedback.toCSV(), `feedback-${Date.now()}.csv`, 'text/csv');
    });

    clearBtn.addEventListener('click', () => {
      if (!confirm('Удалить все отзывы? Кейсы останутся.')) return;
      feedback.clear();
      refreshStats();
    });

    casesBtn.addEventListener('click', () => {
      if (!cases) return;
      download(JSON.stringify(cases.export(), null, 2), `cases-${Date.now()}.json`);
    });

    importBtn.addEventListener('click', () => importInput.click());

    importInput.addEventListener('change', () => {
      const file = importInput.files && importInput.files[0];
      if (!file || !cases) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const count = cases.import(parsed);
          stats.textContent = `Импортировано кейсов: ${count}`;
          refreshStats();
        } catch (error) {
          stats.textContent = 'Не удалось прочитать JSON с кейсами.';
        }
        importInput.value = '';
      };
      reader.readAsText(file);
    });

    row.appendChild(jsonBtn);
    row.appendChild(csvBtn);
    row.appendChild(casesBtn);
    row.appendChild(importBtn);
    row.appendChild(clearBtn);
    row.appendChild(importInput);
    dataTab.appendChild(row);
    dataTab.appendChild(stats);

    refreshStats();
  }

  /* --------------------- согласие в настройках ------------------------ */

  const settingsTab = document.getElementById('settingsTab');

  if (settingsTab) {
    const label = document.createElement('label');
    label.style.display = 'flex';
    label.style.alignItems = 'center';
    label.style.gap = '8px';
    label.style.marginTop = '14px';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = feedback.consent;
    checkbox.style.width = 'auto';
    checkbox.style.flex = 'none';

    checkbox.addEventListener('change', () => {
      feedback.setConsent(checkbox.checked);
    });

    label.appendChild(checkbox);
    label.appendChild(document.createTextNode('Собирать обратную связь локально'));

    settingsTab.appendChild(label);
  }
})(typeof window !== 'undefined' ? window : globalThis);
