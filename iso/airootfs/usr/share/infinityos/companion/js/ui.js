/* =========================================================================
   ui.js — связка BotEngine с интерфейсом
   ========================================================================= */

(function () {
  'use strict';

  const storage = {
    get(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    }
  };

  const engine = new BotEngine({
    banks: window.BOT_BANKS,
    intents: window.BOT_INTENTS,
    synonyms: window.BOT_SYNONYMS,
    fallbacks: window.BOT_FALLBACKS
  }, storage);

  window.botEngine = engine;

  /* ------------------------------- DOM ------------------------------- */

  const chat = document.getElementById('chat');
  const form = document.getElementById('form');
  const input = document.getElementById('input');
  const historyList = document.getElementById('historyList');

  const factList = document.getElementById('factList');
  const suggestionList = document.getElementById('suggestionList');

  const editorIntentSelect = document.getElementById('editorIntentSelect');
  const editorExamples = document.getElementById('editorExamples');
  const editorTemplates = document.getElementById('editorTemplates');
  const saveEditorBtn = document.getElementById('saveEditorBtn');
  const editorMessage = document.getElementById('editorMessage');

  const learnQuestion = document.getElementById('learnQuestion');
  const learnAnswer = document.getElementById('learnAnswer');
  const learnBtn = document.getElementById('learnBtn');
  const learnMessage = document.getElementById('learnMessage');

  const exportBtn = document.getElementById('exportBtn');
  const exportDialogueBtn = document.getElementById('exportDialogueBtn');
  const importFile = document.getElementById('importFile');
  const dataMessage = document.getElementById('dataMessage');

  const bannedWordsInput = document.getElementById('bannedWordsInput');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const settingsMessage = document.getElementById('settingsMessage');

  const autoGenerateBtn = document.getElementById('autoGenerateBtn');
  const autoClearBtn = document.getElementById('autoClearBtn');
  const autoEnableCheckbox = document.getElementById('autoEnableCheckbox');
  const autoStats = document.getElementById('autoStats');
  const autoList = document.getElementById('autoList');

  const personaSelect = document.getElementById('personaSelect');
  const personaA = document.getElementById('personaA');
  const personaB = document.getElementById('personaB');
  const startBotChatBtn = document.getElementById('startBotChatBtn');
  const stopBotChatBtn = document.getElementById('stopBotChatBtn');
  const clearBotChatBtn = document.getElementById('clearBotChatBtn');
  const exportBotChatBtn = document.getElementById('exportBotChatBtn');
  const botChatStatus = document.getElementById('botChatStatus');
  const botChatLog = document.getElementById('botChatLog');

  const menuToggleBtn = document.getElementById('menuToggleBtn');
  const sidebarDrawer = document.getElementById('sidebarDrawer');
  const drawerOverlay = document.getElementById('drawerOverlay');
  const drawerCloseBtn = document.getElementById('drawerCloseBtn');

  let typingEl = null;
  let bannedWords = [];

  /* --------------------------- боковое меню -------------------------- */

  function openDrawer() {
    if (!sidebarDrawer) return;
    sidebarDrawer.classList.add('open');
    sidebarDrawer.setAttribute('aria-hidden', 'false');
    if (drawerOverlay) drawerOverlay.classList.add('open');
  }

  function closeDrawer() {
    if (!sidebarDrawer) return;
    sidebarDrawer.classList.remove('open');
    sidebarDrawer.setAttribute('aria-hidden', 'true');
    if (drawerOverlay) drawerOverlay.classList.remove('open');
  }

  if (menuToggleBtn) menuToggleBtn.addEventListener('click', () => {
    if (sidebarDrawer.classList.contains('open')) closeDrawer();
    else openDrawer();
  });

  if (drawerCloseBtn) drawerCloseBtn.addEventListener('click', closeDrawer);
  if (drawerOverlay) drawerOverlay.addEventListener('click', closeDrawer);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeDrawer();
  });

  /* ---------------------------- настройки ---------------------------- */

  const SETTINGS_KEY = 'smart_bot_settings_v5';

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.bannedWords)) {
        bannedWords = parsed.bannedWords.map(w => String(w).toLowerCase().trim()).filter(Boolean);
      }
    } catch (e) { /* ignore */ }
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ bannedWords }));
    } catch (e) { /* ignore */ }
  }

  function parseBannedWords(text) {
    return String(text || '')
      .split(/[\n,]+/)
      .map(w => w.trim().toLowerCase())
      .filter(Boolean);
  }

  function isSafe(text) {
    const lower = String(text || '').toLowerCase();
    if (!bannedWords.length) return true;
    return !bannedWords.some(word => lower.includes(word));
  }

  function safeText(text) {
    return isSafe(text) ? text : 'Давай выберем другую тему — эта фраза не прошла фильтр.';
  }

  /* ------------------------------ чат -------------------------------- */

  function addMessage(role, text) {
    const div = document.createElement('div');
    div.className = 'msg ' + role;
    div.textContent = text;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
    addHistory(role, text);
  }

  function addHistory(role, text) {
    const time = new Date().toLocaleTimeString('ru-RU', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });

    const item = document.createElement('div');
    item.className = 'history-item ' + role;
    item.textContent = `${time} · ${role === 'user' ? 'Вы' : 'Бот'}: ${text}`;
    historyList.appendChild(item);
    historyList.scrollTop = historyList.scrollHeight;
  }

  function showTyping(label) {
    hideTyping();
    typingEl = document.createElement('div');
    typingEl.className = 'msg bot typing';
    typingEl.textContent = label || 'Бот печатает...';
    chat.appendChild(typingEl);
    chat.scrollTop = chat.scrollHeight;
  }

  function hideTyping() {
    if (typingEl) {
      typingEl.remove();
      typingEl = null;
    }
  }

  function clearChatView() {
    chat.innerHTML = '';
    historyList.innerHTML = '';
  }

  /* --------------------- проактивные сообщения ----------------------- */

  // Бот может сам начать разговор, но не спамит: не больше двух реплик
  // подряд без ответа и с паузой между попытками.
  let userActivityAt = Date.now();
  let lastProactiveAt = 0;
  let proactiveUnanswered = 0;

  const PROACTIVE_IDLE_MS = 90000;   // сколько ждать тишины перед репликой
  const PROACTIVE_GAP_MS = 150000;   // минимальный интервал между репликами
  const PROACTIVE_MAX_UNANSWERED = 2;

  function noteUserActivity() {
    userActivityAt = Date.now();
    proactiveUnanswered = 0;
  }

  function proactiveTick() {
    if (document.visibilityState !== 'visible') return;
    if (botChatRunning) return;
    if (proactiveUnanswered >= PROACTIVE_MAX_UNANSWERED) return;

    const now = Date.now();
    if (now - userActivityAt < PROACTIVE_IDLE_MS) return;
    if (now - lastProactiveAt < PROACTIVE_GAP_MS) return;

    let text = '';
    try {
      text = engine.proactiveMessage();
    } catch (error) {
      console.error(error);
      return;
    }

    if (!text) return;

    lastProactiveAt = now;
    proactiveUnanswered++;
    addMessage('bot', safeText(text));
  }

  function sendMessage(text) {
    const clean = String(text || '').trim();
    if (!clean) return;

    noteUserActivity();
    addMessage('user', clean);
    input.value = '';

    showTyping();

    const delay = 260 + Math.random() * 460;

    setTimeout(async () => {
      hideTyping();

      let result;

      try {
        result = engine.respond(clean);
      } catch (error) {
        console.error(error);
        result = { text: 'Внутренняя ошибка движка. Проверь консоль.', effect: null };
      }

      // Явная просьба или фактический вопрос без ответа в локальной базе:
      // ищем в интернете и показываем чистый ответ с источником.
      if (result && result.needsWeb) {
        showTyping('Ищу в интернете...');

        let web = null;

        try {
          const search = window.BotWebSearch;
          const city = (result && result.city) ||
            (engine.state && engine.state.facts && engine.state.facts.city) || '';
          const when = result && result.liveInfo && result.liveInfo.when;
          web = search ? await search.lookup(result.webQuery || clean, { city, when }) : null;

          if (web && web.ok) {
            const weatherText = safeText(search.format(web));
            const finalText = result.briefing && result.text
              ? `${safeText(result.text)}\n\n${weatherText}`
              : weatherText;
            addMessage('bot', finalText);
            engine.recordExternalAnswer(clean, finalText, web.source);
          } else {
            const message = result.briefing && result.text
              ? `${safeText(result.text)}\n\nПогода сейчас недоступна — скажи город или проверь позже.`
              : (web && web.error
                ? `Не нашёл надёжного ответа: ${web.error}`
                : 'Поиск в интернете сейчас недоступен.');
            addMessage('bot', safeText(message));
          }
        } catch (error) {
          console.error(error);
          addMessage('bot', 'Поиск в интернете не удался. Попробуй ещё раз чуть позже.');
        } finally {
          hideTyping();
        }

        refreshMemory();
        return;
      }

      const finalText = safeText(result.text);

      if (result.effect === 'clear') {
        clearChatView();
        addMessage('bot', finalText);
      } else {
        addMessage('bot', finalText);
      }

      refreshMemory();
    }, delay);
  }

  /* --------------------------- память -------------------------------- */

  function factRows() {
    const f = engine.state.facts;
    const rows = [];

    if (f.name) rows.push(['Имя', f.name]);
    if (f.age) rows.push(['Возраст', f.age]);
    if (f.city) rows.push(['Город', f.city]);
    if (f.job) rows.push(['Работа', f.job]);
    if (f.study) rows.push(['Учёба', f.study]);
    if (Array.isArray(f.love) && f.love.length) rows.push(['Любит', f.love.join(', ')]);
    if (Array.isArray(f.dislike) && f.dislike.length) rows.push(['Не любит', f.dislike.join(', ')]);
    if (Array.isArray(f.pet) && f.pet.length) rows.push(['Питомцы', f.pet.join(', ')]);
    if (Array.isArray(f.have) && f.have.length) rows.push(['Есть', f.have.join(', ')]);
    if (f.plan) rows.push(['Планы', f.plan]);

    for (const [key, value] of Object.entries(f)) {
      if (key.startsWith('favorite_')) {
        rows.push(['Любимое (' + key.slice(9) + ')', value]);
      }
    }

    return rows;
  }

  function refreshMemory() {
    factList.innerHTML = '';

    const rows = factRows();

    if (!rows.length) {
      factList.innerHTML = '<div class="muted">Пока фактов нет. Напиши: «меня зовут Алекс», «мне 25 лет», «я живу в Москве».</div>';
    } else {
      rows.forEach(([label, value]) => {
        const div = document.createElement('div');
        div.className = 'fact';
        div.innerHTML = '<b></b>';
        div.querySelector('b').textContent = label + ': ';
        div.appendChild(document.createTextNode(value));
        factList.appendChild(div);
      });
    }

    if (engine.state.pending) {
      const div = document.createElement('div');
      div.className = 'fact';
      div.textContent = `Контекст: бот ждёт ответ типа «${engine.state.pending.kind}» (тема: ${engine.state.pending.intentId}).`;
      factList.appendChild(div);
    }

    suggestionList.innerHTML = '';
    const suggestions = engine.getSuggestions();

    if (!suggestions.length) {
      suggestionList.innerHTML = '<div class="muted">Неизвестных фраз пока нет.</div>';
      return;
    }

    suggestions.forEach(item => {
      const box = document.createElement('div');
      box.className = 'suggestion';

      const title = document.createElement('div');
      title.textContent = `«${item.phrase}» — ${item.count} раз` +
        (item.clusterSize > 1 ? ` · похожих фраз: ${item.clusterSize}` : '');
      box.appendChild(title);

      const row = document.createElement('div');
      row.className = 'row';

      if (item.nearestIntentId) {
        const addBtn = document.createElement('button');
        addBtn.className = 'secondary';
        addBtn.type = 'button';
        addBtn.textContent = `В тему «${item.nearestIntentId}»`;
        addBtn.addEventListener('click', () => {
          const ok = engine.addExample(item.nearestIntentId, item.phrase);
          delete engine.state.unknown[item.phrase];
          engine.save();
          refreshMemory();
          addMessage('bot', ok
            ? `Добавил фразу «${item.phrase}» в тему «${item.nearestIntentId}».`
            : 'Такая фраза уже есть в этой теме.');
        });
        row.appendChild(addBtn);
      }

      const newBtn = document.createElement('button');
      newBtn.className = 'ok';
      newBtn.type = 'button';
      newBtn.textContent = 'Создать тему';
      newBtn.addEventListener('click', () => {
        engine.learnPair(item.phrase, 'Интересно! Расскажи об этом подробнее.');
        delete engine.state.unknown[item.phrase];
        engine.save();
        refreshMemory();
        renderEditorIntents();
        addMessage('bot', `Создал новую тему для фразы «${item.phrase}». Можешь отредактировать ответ в «Редакторе».`);
      });
      row.appendChild(newBtn);

      box.appendChild(row);
      suggestionList.appendChild(box);
    });
  }

  /* --------------------------- редактор ------------------------------ */

  function renderEditorIntents() {
    const current = editorIntentSelect.value;
    editorIntentSelect.innerHTML = '';

    engine.intents.forEach(intent => {
      const option = document.createElement('option');
      option.value = intent.id;
      option.textContent = `${intent.label} (${intent.id})`;
      editorIntentSelect.appendChild(option);
    });

    if (current && engine.intents.find(i => i.id === current)) {
      editorIntentSelect.value = current;
    } else if (engine.intents.length) {
      editorIntentSelect.value = engine.intents[0].id;
    }

    loadEditorIntent();
  }

  function loadEditorIntent() {
    const intent = engine.intents.find(i => i.id === editorIntentSelect.value);

    if (!intent) {
      editorExamples.value = '';
      editorTemplates.value = '';
      return;
    }

    editorExamples.value = intent.examples.join('\n');
    editorTemplates.value = intent.templates.join('\n');
    editorMessage.textContent = '';
  }

  function saveEditorIntent() {
    const intent = engine.intents.find(i => i.id === editorIntentSelect.value);

    if (!intent) {
      editorMessage.textContent = 'Тема не найдена.';
      return;
    }

    intent.examples = editorExamples.value.split('\n').map(l => l.trim()).filter(Boolean);
    intent.templates = editorTemplates.value.split('\n').map(l => l.trim()).filter(Boolean);

    engine.rebuild();
    engine.save();

    editorMessage.textContent = `Тема «${intent.label}» сохранена. Индекс и варианты шаблонов пересобраны.`;
  }

  /* ----------------------- автобаза шаблонов ------------------------- */

  function renderAutoBase() {
    const items = engine.getAutoBase();

    autoEnableCheckbox.checked = !!engine.state.autoBaseEnabled;
    autoStats.textContent =
      `В автобазе: ${items.length} шаблонов. Статус: ` +
      (engine.state.autoBaseEnabled ? 'включена в ответы.' : 'выключена.');

    autoList.innerHTML = '';

    if (!items.length) {
      autoList.innerHTML = '<div class="muted">База пуста. Нажми «Сгенерировать ещё».</div>';
      return;
    }

    items.slice(-80).reverse().forEach(item => {
      const div = document.createElement('div');
      div.className = 'history-item bot';

      const title = document.createElement('div');
      title.textContent = item.text;
      div.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = item.intentLabel || item.intentId || 'тема';
      div.appendChild(meta);

      autoList.appendChild(div);
    });
  }

  function autoGenerateBatch(count) {
    const added = engine.generateAutoTemplates(count);
    renderAutoBase();
    return added.length;
  }

  function updateAutoStatsOnly() {
    const items = engine.getAutoBase();
    autoStats.textContent =
      `В автобазе: ${items.length} шаблонов. Статус: ` +
      (engine.state.autoBaseEnabled ? 'включена в ответы.' : 'выключена.');

    const autoTab = document.getElementById('autoTab');
    if (autoTab && autoTab.classList.contains('active')) {
      renderAutoBase();
    }
  }

  /* --------------------- личности и два бота ------------------------- */

  const botChatData = () => ({
    banks: window.BOT_BANKS,
    intents: window.BOT_INTENTS,
    synonyms: window.BOT_SYNONYMS,
    fallbacks: window.BOT_FALLBACKS
  });

  let botA = null;
  let botB = null;
  let botChatTimer = null;
  let botChatTurn = 0;
  let botChatRunning = false;
  let botChatDataLog = [];
  let botChatStartedAt = null;
  let botChatStoppedAt = null;
  let botChatPersonas = { a: 'universal', b: 'friendly' };

  function fillPersonaSelect(select, selected) {
    select.innerHTML = '';
    engine.getPersonas().forEach(persona => {
      const option = document.createElement('option');
      option.value = persona.id;
      option.textContent = persona.label;
      option.title = persona.description;
      select.appendChild(option);
    });
    if (selected) select.value = selected;
  }

  function appendBotChat(side, personaLabel, text, meta) {
    const div = document.createElement('div');
    div.className = 'bot-chat-line ' + side.toLowerCase();
    const b = document.createElement('b');
    b.textContent = `${side} · ${personaLabel}: `;
    div.appendChild(b);
    div.appendChild(document.createTextNode(text));
    botChatLog.appendChild(div);
    botChatLog.scrollTop = botChatLog.scrollHeight;

    botChatDataLog.push({
      turn: botChatDataLog.length + 1,
      at: new Date().toISOString(),
      side,
      persona: personaLabel,
      personaId: side === 'A' ? botChatPersonas.a : botChatPersonas.b,
      text,
      intentId: meta && meta.intentId ? meta.intentId : null,
      intentLabel: meta && meta.intentLabel ? meta.intentLabel : null,
      score: meta && typeof meta.score === 'number' ? Math.round(meta.score * 1000) / 1000 : null,
      botMode: !!(meta && meta.botMode),
      continued: !!(meta && meta.continued)
    });
  }

  function stopBotChat(reason) {
    botChatRunning = false;

    if (botChatTimer) {
      clearTimeout(botChatTimer);
      botChatTimer = null;
    }

    if (botChatDataLog.length && !botChatStoppedAt) botChatStoppedAt = new Date().toISOString();
    botChatStatus.textContent = reason || 'Диалог остановлен.';
  }

  function startBotChat() {
    stopBotChat('');

    if (!botA) botA = new BotEngine(botChatData(), null);
    if (!botB) botB = new BotEngine(botChatData(), null);

    const personaAId = personaA.value || 'universal';
    let personaBId = personaB.value || 'friendly';

    // Одинаковые личности дают одинаковые ответы — для диалога это скучно.
    if (personaBId === personaAId) {
      personaBId = personaAId === 'friendly' ? 'universal' : 'friendly';
    }

    botA.setPersona(personaAId);
    botB.setPersona(personaBId);

    botA.state.dialogue = { turns: [], topicStack: [], openQuestions: [], summary: '' };
    botB.state.dialogue = { turns: [], topicStack: [], openQuestions: [], summary: '' };
    botA.state.pending = null;
    botB.state.pending = null;
    botA.state.botTrail = [];
    botB.state.botTrail = [];

    botChatLog.innerHTML = '';
    botChatTurn = 0;
    botChatRunning = true;
    botChatDataLog = [];
    botChatStartedAt = new Date().toISOString();
    botChatStoppedAt = null;
    botChatPersonas = { a: personaAId, b: personaBId };
    botChatStatus.textContent = 'Диалог идёт… Остановить можно кнопкой «Стоп».';

    const labelA = botA.getPersona().label;
    const labelB = botB.getPersona().label;

    const first = botA.respond('привет! давай поговорим о чём-нибудь интересном', { bot: true });
    appendBotChat('A', labelA, first.text, first);

    let message = first.text;
    let lastIntentId = first.intentId;
    const recentIntents = first.intentId ? [first.intentId] : [];
    const recentTexts = [first.text];

    const step = () => {
      if (!botChatRunning) return;

      const side = botChatTurn % 2 === 0 ? 'B' : 'A';
      const speaker = side === 'B' ? botB : botA;
      const label = side === 'B' ? labelB : labelA;

      let reply;
      try {
        reply = speaker.respond(message, {
          bot: true,
          fromIntent: lastIntentId,
          recentIntents,
          recentTexts
        });
      } catch (error) {
        console.error(error);
        stopBotChat('Ошибка в диалоге ботов. Смотри консоль.');
        return;
      }

      appendBotChat(side, label, reply.text, reply);

      message = reply.text;
      lastIntentId = reply.intentId;
      recentIntents.push(reply.intentId);
      if (recentIntents.length > 16) recentIntents.shift();
      recentTexts.push(reply.text);
      if (recentTexts.length > 16) recentTexts.shift();
      botChatTurn++;
      botChatTimer = setTimeout(step, 1100);
    };

    botChatTimer = setTimeout(step, 700);
  }

  function exportBotChat() {
    if (!botChatDataLog.length) {
      botChatStatus.textContent = 'Пока нечего экспортировать: сначала запусти диалог.';
      return;
    }

    const payload = {
      type: 'bot-dialogue',
      version: 1,
      exportedAt: new Date().toISOString(),
      startedAt: botChatStartedAt,
      stoppedAt: botChatStoppedAt,
      running: botChatRunning,
      totalTurns: botChatDataLog.length,
      personas: {
        a: { id: botChatPersonas.a, label: botA ? botA.getPersona().label : null },
        b: { id: botChatPersonas.b, label: botB ? botB.getPersona().label : null }
      },
      lexicon: engine.lexiconStats(),
      dialogueMemory: {
        a: botA && botA.state.dialogue ? botA.state.dialogue.summary : null,
        b: botB && botB.state.dialogue ? botB.state.dialogue.summary : null
      },
      turns: botChatDataLog
    };

    downloadJSON(payload, `bot-dialogue-${Date.now()}.json`);
    botChatStatus.textContent = `Экспортировано реплик: ${botChatDataLog.length}.`;
  }

  /* --------------------------- экспорт ------------------------------- */

  function downloadJSON(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = filename;
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportDialogue() {
    const dialogue = engine.state.dialogue || {};
    const turns = Array.isArray(dialogue.turns) ? dialogue.turns : [];

    if (!turns.length) {
      dataMessage.textContent = 'Пока нет реплик для экспорта.';
      return;
    }

    const payload = {
      type: 'main-dialogue',
      version: 1,
      exportedAt: new Date().toISOString(),
      persona: engine.getPersona().label,
      lexicon: engine.lexiconStats(),
      facts: engine.state.facts,
      topicStack: dialogue.topicStack || [],
      openQuestions: dialogue.openQuestions || [],
      summary: dialogue.summary || '',
      totalTurns: turns.length,
      turns
    };

    downloadJSON(payload, `bot-dialogue-main-${Date.now()}.json`);
    dataMessage.textContent = `Диалог экспортирован: ${turns.length} реплик.`;
  }

  function exportData() {
    const data = {
      version: 5,
      exportedAt: new Date().toISOString(),
      settings: { bannedWords },
      state: engine.state,
      intents: engine.intents.map(intent => ({
        id: intent.id,
        label: intent.label,
        action: intent.action || null,
        expect: intent.expect || null,
        examples: intent.examples,
        templates: intent.templates
      }))
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = 'bot-v6.json';
    a.click();

    URL.revokeObjectURL(url);
    dataMessage.textContent = 'Экспорт завершён.';
  }

  async function importData(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (!parsed || !Array.isArray(parsed.intents)) {
        dataMessage.textContent = 'Ошибка: в файле нет массива intents.';
        return;
      }

      engine.intents = parsed.intents.map((item, index) => engine.prepareIntent({
        id: item.id || `intent_${index}`,
        label: item.label || item.id || `Тема ${index}`,
        action: item.action || null,
        expect: item.expect || null,
        examples: Array.isArray(item.examples) ? item.examples : [],
        templates: Array.isArray(item.templates) ? item.templates : [],
        learned: !!item.learned
      }));

      if (parsed.state && parsed.state.facts) {
        engine.state.facts = parsed.state.facts;
      }

      if (parsed.state) {
        engine.state.autoBase = Array.isArray(parsed.state.autoBase) ? parsed.state.autoBase : [];
        engine.state.autoBaseEnabled = !!parsed.state.autoBaseEnabled;
        engine.state.todo = Array.isArray(parsed.state.todo) ? parsed.state.todo : [];
        engine.state.notes = Array.isArray(parsed.state.notes) ? parsed.state.notes : [];
        engine.state.persona = parsed.state.persona || 'universal';
        if (parsed.state.dialogue) engine.state.dialogue = parsed.state.dialogue;
      }

      if (parsed.settings && Array.isArray(parsed.settings.bannedWords)) {
        bannedWords = parsed.settings.bannedWords.map(w => String(w).toLowerCase().trim()).filter(Boolean);
        bannedWordsInput.value = bannedWords.join(', ');
        saveSettings();
      }

      engine.rebuild();
      engine.save();
      renderEditorIntents();
      refreshMemory();
      renderAutoBase();

      dataMessage.textContent = 'Импорт завершён. База тем и память обновлены.';
      addMessage('bot', 'Импорт базы завершён.');
    } catch (error) {
      console.error(error);
      dataMessage.textContent = 'Ошибка импорта: файл должен быть корректным JSON.';
    }
  }

  /* --------------------------- вкладки ------------------------------- */

  document.querySelectorAll('.tab-btn').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
      button.classList.add('active');

      document.querySelectorAll('.tab-section').forEach(section => section.classList.remove('active'));

      const target = document.getElementById(button.dataset.tab);
      if (target) target.classList.add('active');

      if (button.dataset.tab === 'memoryTab') refreshMemory();
      if (button.dataset.tab === 'autoTab') renderAutoBase();
    });
  });

  /* --------------------------- события ------------------------------- */

  form.addEventListener('submit', event => {
    event.preventDefault();
    sendMessage(input.value);
  });

  document.querySelectorAll('.chip').forEach(button => {
    button.addEventListener('click', () => sendMessage(button.dataset.text));
  });

  document.getElementById('newPhraseBtn').addEventListener('click', () => {
    addMessage('bot', safeText(engine.generatePhrase()));
  });
  document.getElementById('newWordsBtn').addEventListener('click', () => {
    addMessage('bot', engine.generateWordsMessage());
  });
  document.getElementById('clearBtn').addEventListener('click', () => sendMessage('очистить чат'));

  editorIntentSelect.addEventListener('change', loadEditorIntent);
  saveEditorBtn.addEventListener('click', saveEditorIntent);

  learnBtn.addEventListener('click', () => {
    const result = engine.learnPair(learnQuestion.value, learnAnswer.value);
    learnMessage.textContent = result.reason;

    if (result.ok) {
      learnQuestion.value = '';
      learnAnswer.value = '';
      renderEditorIntents();
      refreshMemory();
    }
  });

  exportBtn.addEventListener('click', exportData);
  if (exportDialogueBtn) exportDialogueBtn.addEventListener('click', exportDialogue);

  importFile.addEventListener('change', async event => {
    const file = event.target.files && event.target.files[0];
    if (file) await importData(file);
    event.target.value = '';
  });

  saveSettingsBtn.addEventListener('click', () => {
    bannedWords = parseBannedWords(bannedWordsInput.value);
    saveSettings();
    settingsMessage.textContent = 'Настройки сохранены. Фильтр слов обновлён.';
  });

  document.getElementById('refreshMemoryBtn').addEventListener('click', refreshMemory);
  document.getElementById('forgetBtn').addEventListener('click', () => {
    engine.clearFacts();
    refreshMemory();
    addMessage('bot', 'Память фактов очищена.');
  });

  autoGenerateBtn.addEventListener('click', () => {
    const added = autoGenerateBatch(40);
    addMessage('bot', added
      ? `Автобаза пополнена: +${added} шаблонов. Всего: ${engine.getAutoBase().length}.`
      : 'Новых уникальных шаблонов не появилось.');
  });

  autoClearBtn.addEventListener('click', () => {
    engine.clearAutoBase();
    renderAutoBase();
    addMessage('bot', 'Автобаза очищена. Базовые шаблоны не затронуты.');
  });

  autoEnableCheckbox.addEventListener('change', () => {
    engine.setAutoBaseEnabled(autoEnableCheckbox.checked);
    renderAutoBase();
    addMessage('bot', autoEnableCheckbox.checked
      ? 'Автобаза подключена к ответам.'
      : 'Автобаза отключена. Бот использует только базовые шаблоны.');
  });

  // Автогенерация по набору текста: пополняет автобазу молча, без сообщений в чате.
  let autoKeyTimer = null;

  input.addEventListener('input', () => {
    const value = input.value.trim();
    if (value.length < 4) return;

    if (autoKeyTimer) clearTimeout(autoKeyTimer);

    autoKeyTimer = setTimeout(() => {
      autoKeyTimer = null;
      const added = engine.generateAutoTemplates(1);
      if (added.length) updateAutoStatsOnly();
    }, 900);
  });

  personaSelect.addEventListener('change', () => {
    engine.setPersona(personaSelect.value);
    addMessage('bot', `Личность бота: ${engine.getPersona().label}.`);
  });

  startBotChatBtn.addEventListener('click', startBotChat);
  stopBotChatBtn.addEventListener('click', () => stopBotChat('Диалог остановлен вручную.'));
  if (exportBotChatBtn) exportBotChatBtn.addEventListener('click', exportBotChat);
  clearBotChatBtn.addEventListener('click', () => {
    stopBotChat('Лог очищен.');
    botChatLog.innerHTML = '';
    botChatDataLog = [];
    botChatStartedAt = null;
    botChatStoppedAt = null;
  });

  // Таймеры и напоминания из инструментов приходят сюда.
  engine.onMessage = text => {
    addMessage('bot', safeText(text));
  };

  /* ----------------------------- старт ------------------------------- */

  loadSettings();
  bannedWordsInput.value = bannedWords.join(', ');

  renderEditorIntents();
  refreshMemory();
  renderAutoBase();

  fillPersonaSelect(personaSelect, engine.state.persona || 'universal');
  fillPersonaSelect(personaA, 'universal');
  fillPersonaSelect(personaB, 'friendly');
  personaSelect.value = engine.state.persona || 'universal';
  botChatStatus.textContent = 'Выбери личности и нажми «Начать диалог».';

  if (!engine.getAutoBase().length) {
    autoGenerateBatch(40);
  }

  // Автогенерация идёт, пока открыта вкладка «Автоген» или база включена.
  setInterval(() => {
    const autoTab = document.getElementById('autoTab');
    const active = autoTab && autoTab.classList.contains('active');

    if (!active && !engine.state.autoBaseEnabled) return;
    if (engine.getAutoBase().length >= 2000) return;

    autoGenerateBatch(2);
  }, 7000);

  // Бот сам напомнит о себе, если в чате надолго тихо.
  setInterval(proactiveTick, 15000);
  noteUserActivity();

  addMessage(
    'bot',
    'Привет! Я локальный ассистент.\n\n' +
    'Помогу с планом, сном, работой, памятью и бытовыми задачами. ' +
    'Спроси что угодно или выбери подсказку ниже.\n\n' +
    'Например: «не могу уснуть уже неделю», «план на день: позвонить маме, доделать отчёт», ' +
    '«что ты обо мне знаешь?». Всё работает локально, без интернета.'
  );
})();
