/* =========================================================================
   companions-ui.js — настройки компаньона, ИИ и журнал событий.

   Ничего не перерисовывает в дизайне LUMEN: только добавляет новые
   секции в существующую панель, сохраняя стекло, градиенты и типографику.
   ========================================================================= */

(function (global) {
  'use strict';

  let built = false;
  let panelScroll = null;
  let traitsBox = null;
  let picker = null;
  let summaryEl = null;
  let voiceSelect = null;
  let aiStatus = null;
  let eventLog = null;

  const $ = selector => document.querySelector(selector);

  function bot() { return global.CompanionBot || null; }

  function hsla(h, s, l, a) {
    return 'hsla(' + (((h % 360) + 360) % 360) + ',' + s + '%,' + l + '%,' + (a == null ? 1 : a) + ')';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function sec(title, small) {
    const box = el('div', 'sec ai-section');
    const head = el('div', 'sec-t', title);
    if (small) {
      const s = el('small', null, small);
      head.appendChild(s);
    }
    box.appendChild(head);
    return box;
  }

  function divider() {
    return el('div', 'divider');
  }

  function makeSwitch(label, description, getter, setter) {
    const row = el('div', 'opt');
    const text = el('div', 'opt-txt');
    text.append(el('b', null, label), el('span', null, description));
    const btn = el('button', 'switch');
    btn.type = 'button';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-label', label);
    btn.innerHTML = '<span class="knob"></span>';
    const sync = () => btn.setAttribute('aria-checked', String(!!getter()));
    btn.addEventListener('click', () => {
      setter(!getter());
      sync();
      if (global.CompanionBot && global.CompanionBot.saveSettings) global.CompanionBot.saveSettings();
      if (global.LUMEN_APP && global.LUMEN_APP.audio) {
        try { global.LUMEN_APP.audio.ensure(); global.LUMEN_APP.audio.pop(); } catch (e) { /* ignore */ }
      }
    });
    row.append(text, btn);
    row.__sync = sync;
    sync();
    return row;
  }

  function makeRange(label, min, max, step, format, getter, setter) {
    const wrap = el('div', 'ctl');
    const head = el('div', 'ctl-head');
    const id = 'comp-range-' + Math.random().toString(36).slice(2, 9);
    const lab = el('label', null, label);
    lab.htmlFor = id;
    const out = el('output');
    head.append(lab, out);
    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.setAttribute('aria-label', label);
    input.min = min;
    input.max = max;
    input.step = step;
    const sync = () => {
      if (document.activeElement !== input) input.value = getter();
      const pct = ((input.value - min) / (max - min)) * 100;
      input.style.setProperty('--val', pct + '%');
      out.textContent = format(getter());
    };
    input.addEventListener('input', () => {
      const value = +input.value;
      setter(value);
      if (global.CompanionBot && global.CompanionBot.saveSettings) global.CompanionBot.saveSettings();
      sync();
    });
    wrap.append(head, input);
    wrap.__sync = sync;
    sync();
    return wrap;
  }

  function makeButton(label, tone, onClick) {
    const b = el('button', 'abtn ' + (tone || ''));
    b.type = 'button';
    const icon = el('span', 'abtn-ico', tone === 'reset' ? '↺' : tone === 'rand' ? '✦' : '◈');
    const text = el('span', null, label);
    b.append(icon, text);
    b.addEventListener('click', onClick);
    return b;
  }

  function traitRow(def) {
    const wrap = el('div', 'trait-row');
    wrap.dataset.trait = def.id;
    const head = el('div', 'ctl-head');
    const id = 'trait-' + def.id;
    const lab = el('label', null, def.label);
    lab.htmlFor = id;
    const out = el('output');
    head.append(lab, out);
    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.setAttribute('aria-label', def.label);
    input.min = 0;
    input.max = 100;
    input.step = 1;
    input.title = def.desc;
    const sync = () => {
      const pet = currentPet();
      if (!pet) return;
      const c = global.CompanionBot.ensureCharacter(pet);
      const value = Math.round(c.traits[def.id] * 100);
      if (document.activeElement !== input) input.value = value;
      input.style.setProperty('--val', value + '%');
      out.textContent = value;
    };
    input.addEventListener('input', () => {
      const pet = currentPet();
      if (!pet) return;
      global.CompanionBot.setTrait(pet, def.id, +input.value / 100);
      const value = +input.value;
      input.style.setProperty('--val', value + '%');
      out.textContent = value;
      if (voiceSelect) syncStats();
    });
    wrap.append(head, input);
    wrap.__sync = sync;
    return wrap;
  }

  function currentPet() {
    const b = bot();
    return b ? b.selectedPet : null;
  }

  function syncPicker() {
    if (!picker) return;
    const world = global.LUMEN_APP && global.LUMEN_APP.WORLD;
    if (!world || !world.pets) return;
    const pets = world.pets;
    const active = currentPet();
    const signature = pets.map(p => p.id + ':' + p.name + ':' + p.sp).join('|');
    if (picker.dataset.signature !== signature) {
      picker.dataset.signature = signature;
      picker.innerHTML = '';
      pets.forEach(pet => {
        const chip = el('button', 'cp-pick');
        chip.type = 'button';
        chip.title = 'Открыть чат с ' + pet.name;
        const dot = el('i');
        dot.style.background = hsla(pet.hue, 95, 70, 1);
        const name = el('span', null, pet.name);
        chip.append(dot, name);
        chip.addEventListener('click', () => {
          if (bot()) bot().setSelectedPet(pet);
          const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
          if (chat) {
            try { chat.open(pet); } catch (e) { /* ignore */ }
          }
          sync();
          if (global.LUMEN_APP && global.LUMEN_APP.audio) {
            try { global.LUMEN_APP.audio.ensure(); global.LUMEN_APP.audio.pluck(pet.hue); } catch (e) { /* ignore */ }
          }
        });
        chip.addEventListener('mouseenter', () => {
          if (global.LUMEN_APP && global.LUMEN_APP.audio) {
            try { global.LUMEN_APP.audio.ensure(); global.LUMEN_APP.audio.pluck(pet.hue); } catch (e) { /* ignore */ }
          }
        });
        picker.appendChild(chip);
      });
    }
    picker.querySelectorAll('.cp-pick').forEach(chip => {
      const index = [...picker.children].indexOf(chip);
      const pet = pets[index];
      chip.classList.toggle('active', !!pet && !!active && pet.id === active.id);
    });
  }

  function syncStats() {
    const pet = currentPet();
    if (!pet || !summaryEl) return;
    const b = bot();
    if (!b) return;
    const c = b.ensureCharacter(pet);
    const stage = b.stageOf(c);
    const voice = b.voices[c.voice] || b.voices.warm;
    const identity = c.identity || {};
    const skill = identity.skillDetails && identity.skillDetails[0] ? identity.skillDetails[0].label : '';
    summaryEl.innerHTML = '';
    const title = el('b', null, pet.name);
    const line = el('span', null, (identity.roleLabel || c.profile.archetype) + ' · ' + (skill ? skill + ' · ' : '') + c.profile.element + ' · ' + voice.label + ' · ' + stage.label + ' (' + Math.round(c.bond * 100) + '% связи)');
    summaryEl.append(title, line);
    if (identity.title) summaryEl.title = identity.roleLabel + ' · ' + identity.title;
    if (voiceSelect) voiceSelect.value = c.voice;
    const nameInput = document.getElementById('companionNameInput');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = pet.name;
  }

  function syncSpecies() {
    const box = document.getElementById('companionSpecies');
    if (!box) return;
    const pet = currentPet();
    if (!pet) { box.innerHTML = ''; return; }
    const app = global.LUMEN_APP;
    const sp = app && app.SP && app.SP[pet.sp];
    if (!sp) { box.innerHTML = ''; return; }
    const profile = global.LUMEN_CHARACTERS && global.LUMEN_CHARACTERS[pet.sp];
    const stage = pet.sp === 'custom' && global.LUMEN_CUSTOM ? global.LUMEN_CUSTOM.stageOf(pet) : null;
    const sig = pet.sp + '|' + (profile ? profile.archetype : '') + '|' + pet.name + '|' + (stage == null ? '' : stage);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = '';
    box.title = sp.lore || '';
    const head = el('div', 'cp-sp-head');
    const dot = el('i', 'cp-sp-dot');
    const hue = ((Number(app.S && app.S.hue) || 190) + Number(sp.off || 0) + 360) % 360;
    dot.style.background = 'hsl(' + hue + ',95%,68%)';
    dot.style.color = 'hsl(' + hue + ',95%,68%)';
    head.append(dot, el('b', null, sp.name), el('small', null, sp.desc || ''));
    box.appendChild(head);
    if (sp.lore) box.appendChild(el('p', 'cp-sp-lore', sp.lore));
    const meta = el('div', 'cp-sp-meta');
    if (profile && profile.element) meta.appendChild(el('span', 'cp-sp-meta-chip', profile.element));
    if (profile && profile.essence) meta.appendChild(el('span', 'cp-sp-meta-chip', profile.essence));
    if (profile && profile.archetype) meta.appendChild(el('span', 'cp-sp-meta-chip', profile.archetype));
    if (stage != null && global.LUMEN_CUSTOM) meta.appendChild(el('span', 'cp-sp-meta-chip', 'Стадия: ' + global.LUMEN_CUSTOM.stageName(stage)));
    if (meta.children.length) box.appendChild(meta);
    if (global.LUMEN_ACTIONS) {
      const bias = (global.LUMEN_ACTIONS.speciesBias || {})[pet.sp] || [];
      const picks = global.LUMEN_ACTIONS.actions.filter(action => bias.includes(action.category)).slice(0, 4);
      if (picks.length) {
        const row = el('div', 'cp-sp-actions');
        picks.forEach(action => {
          const chip = el('button', 'cp-sp-chip');
          chip.type = 'button';
          chip.title = action.desc;
          const icon = el('i', null, action.icon || '✦');
          icon.style.color = 'hsl(' + (action.hue || 190) + ',95%,70%)';
          chip.append(icon, el('span', null, action.label));
          chip.addEventListener('click', () => {
            const res = global.LUMEN_ACTIONS.run(action.id, pet, null, { chat: true });
            if (!res.ok) {
              if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text, 'warn');
              return;
            }
            const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
            if (chat && chat.pet === pet && chat.say) chat.say(pet, res.text);
            else if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text);
            sync();
          });
          row.appendChild(chip);
        });
        box.appendChild(row);
      }
    }
  }

  function syncSkills() {
    const box = document.getElementById('companionSkills');
    if (!box) return;
    const pet = currentPet();
    const b = bot();
    if (!pet || !b) { box.innerHTML = ''; return; }
    const c = b.ensureCharacter(pet);
    const identity = c.identity || {};
    const skills = identity.skillDetails || [];
    const sig = skills.map(s => s.id).join('|');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = '';
    skills.forEach(skill => {
      const chip = el('button', 'rel-chip skill');
      chip.type = 'button';
      chip.title = skill.label + ' — ' + skill.desc + '. Нажми, чтобы применить.';
      const icon = el('i', null, skill.icon || '✦');
      icon.style.color = 'hsl(' + (skill.hue || 190) + ',95%,70%)';
      const level = global.LUMEN_LIFE ? global.LUMEN_LIFE.skillLevel(pet, skill.id) : 1;
      const label = el('span', null, skill.label + ' · ' + level);
      chip.append(icon, label);
      chip.addEventListener('click', () => {
        const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
        if (chat && chat.pet === pet) chat.send('используй навык ' + skill.label);
        else if (chat) { chat.open(pet); setTimeout(() => chat.send('используй навык ' + skill.label), 300); }
      });
      box.appendChild(chip);
    });
  }

  function syncLife() {
    const box = document.getElementById('companionLife');
    if (!box || !global.LUMEN_LIFE) return;
    const pet = currentPet();
    if (!pet) { box.innerHTML = ''; return; }
    let goals = [], items = [], completed = 0, actionCount = 0, lastAction = null;
    try {
      goals = global.LUMEN_LIFE.goalsList(pet);
      items = global.LUMEN_LIFE.inventoryList(pet);
      const c = bot() && bot().ensureCharacter(pet);
      completed = c && c.life ? Number(c.life.completed) || 0 : 0;
      actionCount = c && c.life ? Number(c.life.actionCount) || 0 : 0;
      lastAction = c && c.life ? c.life.lastAction : null;
    } catch (e) { /* ignore */ }
    const sig = goals.map(g => g.id + ':' + g.progress).join('|') + '|' + items.map(i => i.id + ':' + i.count).join('|') + '|' + completed + '|' + actionCount + '|' + (lastAction ? lastAction.id + ':' + lastAction.at : '');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = '';
    if (!goals.length && !items.length) {
      box.appendChild(el('span', 'rel-empty', 'Пока собирается с силами.'));
      return;
    }
    goals.slice(0, 2).forEach(goal => {
      const row = el('div', 'goal-row');
      const head = el('div', 'goal-head');
      head.append(el('span', 'goal-label', goal.label), el('span', 'goal-num', goal.progress + '/' + goal.target));
      const track = el('div', 'goal-track');
      const fill = el('i');
      fill.style.width = Math.max(0, Math.min(100, goal.progress / Math.max(1, goal.target) * 100)) + '%';
      track.appendChild(fill);
      row.append(head, track);
      box.appendChild(row);
    });
    if (items.length) {
      const inv = el('div', 'inventory-row');
      items.slice(0, 6).forEach(item => {
        const chip = el('span', 'inv-chip');
        chip.title = item.item.label + ' — ' + item.item.desc;
        const icon = el('i', null, item.item.icon || '✦');
        icon.style.color = 'hsl(' + (item.item.hue || 190) + ',95%,70%)';
        const count = el('em', null, '×' + item.count);
        chip.append(icon, count);
        inv.appendChild(chip);
      });
      box.appendChild(inv);
    }
    if (lastAction) {
      const last = el('span', 'life-done', 'Недавно: ' + (lastAction.icon || '✦') + ' ' + lastAction.label);
      box.appendChild(last);
    }
    if (actionCount) {
      box.appendChild(el('span', 'life-done', 'Активностей попробовано: ' + actionCount));
    }
    if (completed) {
      const done = el('span', 'life-done', 'Выполнено целей: ' + completed);
      box.appendChild(done);
    }
  }

  function syncRelations() {    const box = document.getElementById('companionRelations');
    if (!box || !global.LUMEN_SOCIAL) return;
    const pet = currentPet();
    if (!pet) { box.innerHTML = ''; return; }
    let list = [];
    try { list = global.LUMEN_SOCIAL.relationsFor(pet).slice(0, 5); } catch (e) { list = []; }
    const sig = list.map(item => item.pet.name + ':' + item.label).join('|');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = '';
    if (!list.length) {
      const empty = el('span', 'rel-empty', 'Пока присматривается к стае.');
      box.appendChild(empty);
      return;
    }
    list.forEach(item => {
      const chip = el('button', 'rel-chip');
      chip.type = 'button';
      chip.title = item.label + ' «' + item.pet.name + '»';
      const dot = el('i');
      dot.style.background = item.tone;
      dot.style.color = item.tone;
      const label = el('span', null, item.label);
      const name = el('em', null, item.pet.name);
      chip.append(dot, label, name);
      chip.addEventListener('click', () => {
        const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
        if (chat && item.pet) {
          try { chat.open(item.pet); } catch (e) { /* ignore */ }
        }
      });
      box.appendChild(chip);
    });
  }

  function syncTraits() {
    if (!traitsBox) return;
    traitsBox.querySelectorAll('.trait-row').forEach(row => {
      if (row.__sync) row.__sync();
    });
  }

  function syncSwitchesAndRanges() {
    if (!panelScroll) return;
    panelScroll.querySelectorAll('.ctl, .opt, .trait-row').forEach(node => {
      if (node.__sync) node.__sync();
    });
  }

  function build() {
    if (built) return;
    const panel = $('#panel');
    panelScroll = panel && panel.querySelector('.panel-scroll');
    if (!panelScroll) return;
    built = true;

    const actions = panelScroll.querySelector('.actions');

    /* --- Компаньон --- */
    const companion = sec('Компаньон', 'характер и связь');
    const pickerLabel = el('div', 'mini-label', 'Кто сейчас с тобой');
    picker = el('div', 'companion-picker');
    picker.id = 'companionPicker';
    const summary = el('div', 'cp-summary');
    summary.id = 'companionSummary';
    summaryEl = summary;
    const speciesBox = el('div', 'cp-species');
    speciesBox.id = 'companionSpecies';
    const skillsLabel = el('div', 'mini-label', 'Навыки');
    const skillsBox = el('div', 'relation-list');
    skillsBox.id = 'companionSkills';
    const lifeLabel = el('div', 'mini-label', 'Цели и находки');
    const lifeBox = el('div', 'life-box');
    lifeBox.id = 'companionLife';
    const relationsLabel = el('div', 'mini-label', 'Отношения в стае');
    const relationsBox = el('div', 'relation-list');
    relationsBox.id = 'companionRelations';
    const nameRow = el('div', 'cp-name-row');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 16;
    nameInput.className = 'cp-name-input';
    nameInput.id = 'companionNameInput';
    nameInput.placeholder = 'Имя компаньона';
    nameInput.setAttribute('aria-label', 'Имя компаньона');
    const nameBtn = el('button', 'cp-name-btn', 'Переименовать');
    nameBtn.type = 'button';
    nameBtn.addEventListener('click', () => {
      const pet = currentPet();
      if (!pet || !bot()) return;
      const renamed = bot().renameCharacter(pet, nameInput.value);
      if (renamed) {
        const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
        if (chat) {
          if (chat.updateMeta) chat.updateMeta();
          if (chat.updateMind) chat.updateMind();
        }
        sync();
      }
    });
    nameRow.append(nameInput, nameBtn);
    const character = el('div', 'cp-character');
    const voiceRow = el('div', 'ctl');
    const voiceHead = el('div', 'ctl-head');
    const voiceLabel = el('label', null, 'Стиль речи');
    voiceLabel.htmlFor = 'companionVoice';
    const voiceOut = el('output', null, '');
    voiceHead.append(voiceLabel, voiceOut);
    voiceSelect = document.createElement('select');
    voiceSelect.className = 'select';
    voiceSelect.id = 'companionVoice';
    voiceSelect.setAttribute('aria-label', 'Стиль речи компаньона');
    const voices = (bot() && bot().voices) || {};
    Object.keys(voices).forEach(key => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = voices[key].label + ' — ' + voices[key].description;
      voiceSelect.appendChild(opt);
    });
    voiceSelect.addEventListener('change', () => {
      const pet = currentPet();
      if (!pet || !bot()) return;
      bot().setVoice(pet, voiceSelect.value);
      syncStats();
    });
    voiceRow.append(voiceHead, voiceSelect);
    character.appendChild(voiceRow);
    traitsBox = el('div', 'traits');
    traitsBox.id = 'companionTraits';
    const defs = (bot() && bot().traits) || [];
    defs.forEach(def => traitsBox.appendChild(traitRow(def)));
    character.appendChild(traitsBox);
    const charActions = el('div', 'actions compact');
    charActions.appendChild(makeButton('Конструктор', 'shot', () => {
      const pet = currentPet();
      if (pet && global.LUMEN_CUSTOM) global.LUMEN_CUSTOM.open(pet);
    }));
    charActions.appendChild(makeButton('Открытка', 'shot', () => {
      const pet = currentPet();
      if (pet && global.LUMEN_CUSTOM) global.LUMEN_CUSTOM.photo(pet);
    }));
    charActions.appendChild(makeButton('Случайно', 'rand', () => {
      const pet = currentPet();
      if (!pet || !bot()) return;
      bot().randomizeCharacter(pet);
      sync();
    }));
    charActions.appendChild(makeButton('Сбросить', 'reset', () => {
      const pet = currentPet();
      if (!pet || !bot()) return;
      bot().resetCharacter(pet);
      sync();
    }));
    character.appendChild(charActions);
    companion.append(pickerLabel, picker, summary, speciesBox, skillsLabel, skillsBox, lifeLabel, lifeBox, relationsLabel, relationsBox, nameRow, character);
    panelScroll.insertBefore(companion, actions || panelScroll.querySelector('.panel-tip'));

    panelScroll.insertBefore(divider(), actions || panelScroll.querySelector('.panel-tip'));

    /* --- Разум ИИ --- */
    const ai = sec('Разум ИИ', 'движок и память');
    ai.appendChild(makeSwitch('Большой движок', 'знания, инструменты, факты', () => bot().settings.engine, v => { bot().settings.engine = v; }));
    ai.appendChild(makeSwitch('Помнить детали', 'имя, город, темы, обещания', () => bot().settings.memory, v => { bot().settings.memory = v; }));
    ai.appendChild(makeSwitch('Сам начинает разговор', 'инициатива и проактивные реплики', () => bot().settings.proactive, v => { bot().settings.proactive = v; }));
    ai.appendChild(makeSwitch('Реакция стаи', 'другие компаньоны отвечают в чате', () => bot().settings.groupReactions, v => { bot().settings.groupReactions = v; }));
    ai.appendChild(makeSwitch('Социальная жизнь', 'дружба, ссоры, влюблённость и игры', () => bot().settings.social !== false, v => { bot().settings.social = v; }));
    ai.appendChild(makeSwitch('Фоновая жизнь', 'шёпот стаи в углу экрана', () => bot().settings.ambient, v => { bot().settings.ambient = v; }));
    ai.appendChild(makeSwitch('Автосон', 'компаньоны могут засыпать сами', () => !global.LUMEN_APP || global.LUMEN_APP.S.autoNap !== false, v => { if (global.LUMEN_APP) { global.LUMEN_APP.S.autoNap = v; global.LUMEN_APP.save(); } }));
    ai.appendChild(makeSwitch('Эмодзи', 'эмоции в ответах', () => bot().settings.emoji, v => { bot().settings.emoji = v; }));
    ai.appendChild(makeRange('Громкость', 0, 100, 1, v => v === 0 ? 'выкл' : v + '%', () => (global.LUMEN_APP && global.LUMEN_APP.S.volume != null) ? global.LUMEN_APP.S.volume : 70, v => {
      if (!global.LUMEN_APP) return;
      global.LUMEN_APP.S.volume = v;
      global.LUMEN_APP.save();
      const audio = global.LUMEN_APP.AUDIO;
      if (audio && audio.master && audio.ctx) {
        const target = global.LUMEN_APP.S.sound ? 0.9 * v / 100 : 0;
        try { audio.master.gain.linearRampToValueAtTime(target, audio.ctx.currentTime + 0.1); } catch (e) { /* ignore */ }
      }
    }));
    ai.appendChild(makeRange('Разнообразие', 0, 100, 1, v => v + '%', () => bot().settings.creativity, v => { bot().settings.creativity = v; }));
    ai.appendChild(makeRange('Длина ответа', 0, 100, 1, v => v < 35 ? 'коротко' : v < 65 ? 'средне' : 'подробно', () => bot().settings.replyLength, v => { bot().settings.replyLength = v; }));
    ai.appendChild(makeRange('Инициатива', 0, 100, 1, v => v + '%', () => bot().settings.initiatives, v => { bot().settings.initiatives = v; }));
    ai.appendChild(makeRange('Частота мыслей', 0, 100, 1, v => v < 25 ? 'редко' : v < 60 ? 'обычно' : v < 85 ? 'часто' : 'очень часто', () => bot().settings.thoughtsRate, v => { bot().settings.thoughtsRate = v; }));
    ai.appendChild(makeRange('Частота общения', 0, 100, 1, v => v < 25 ? 'редко' : v < 60 ? 'обычно' : v < 85 ? 'часто' : 'очень часто', () => bot().settings.socialRate, v => { bot().settings.socialRate = v; }));
    aiStatus = el('div', 'ai-status', 'Движок загружается…');
    ai.appendChild(aiStatus);
    panelScroll.insertBefore(ai, actions || panelScroll.querySelector('.panel-tip'));

    panelScroll.insertBefore(divider(), actions || panelScroll.querySelector('.panel-tip'));

    /* --- События --- */
    const events = sec('События мира', 'режиссёр историй');
    events.appendChild(makeSwitch('Живые события', 'в мире регулярно что-то происходит', () => bot().settings.events, v => { bot().settings.events = v; }));
    events.appendChild(makeSwitch('События в чате', 'компаньон комментирует происходящее', () => bot().settings.eventChatter, v => { bot().settings.eventChatter = v; }));
    events.appendChild(makeSwitch('Реакция на события', 'эмоции и последствия для стаи', () => bot().settings.eventReactions, v => { bot().settings.eventReactions = v; }));
    events.appendChild(makeRange('Частота событий', 0, 100, 1, v => v < 25 ? 'редко' : v < 60 ? 'обычно' : v < 85 ? 'часто' : 'очень часто', () => bot().settings.eventsRate, v => { bot().settings.eventsRate = v; if (global.LUMEN_EVENTS) global.LUMEN_EVENTS.scheduleNext(12000); }));
    const eventActions = el('div', 'actions compact');
    eventActions.appendChild(makeButton('Создать событие', 'rand', () => {
      if (!global.LUMEN_EVENTS) return;
      const ev = global.LUMEN_EVENTS.trigger('manual');
      if (ev) {
        const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
        if (chat && chat.pet && chat.say) {
          setTimeout(() => {
            if (chat.pet) chat.say(chat.pet, bot().reactToEvent(ev, chat.pet));
          }, 1000);
        }
      } else if (global.LUMEN_APP && global.LUMEN_APP.toast) {
        global.LUMEN_APP.toast('Событие уже идёт — сначала заверши текущее', 'warn');
      }
    }));
    eventActions.appendChild(makeButton('Журнал', 'shot', () => {
      if (global.LUMEN_EVENTS) global.LUMEN_EVENTS.openLog();
    }));
    events.appendChild(eventActions);
    eventLog = el('div', 'event-log');
    eventLog.id = 'eventLog';
    events.appendChild(eventLog);
    panelScroll.insertBefore(events, actions || panelScroll.querySelector('.panel-tip'));

    panelScroll.insertBefore(divider(), actions || panelScroll.querySelector('.panel-tip'));

    /* --- Активности --- */
    const activities = sec('Активности', 'игры, творчество и маленькие сцены');
    activities.appendChild(makeSwitch('Живые активности', 'компаньоны сами находят занятия', () => !global.LUMEN_APP || global.LUMEN_APP.S.actions !== false, v => {
      if (!global.LUMEN_APP) return;
      global.LUMEN_APP.S.actions = v;
      global.LUMEN_APP.save();
    }));
    activities.appendChild(makeRange('Частота активностей', 0, 100, 1, v => v < 25 ? 'редко' : v < 60 ? 'обычно' : v < 85 ? 'часто' : 'очень часто', () => (global.LUMEN_APP && global.LUMEN_APP.S.actionRate != null) ? global.LUMEN_APP.S.actionRate : 55, v => {
      if (!global.LUMEN_APP) return;
      global.LUMEN_APP.S.actionRate = v;
      global.LUMEN_APP.save();
    }));
    const activityActions = el('div', 'actions compact');
    activityActions.appendChild(makeButton('Сюрприз', 'rand', () => {
      const pet = currentPet();
      if (!pet || !global.LUMEN_ACTIONS) return;
      const res = global.LUMEN_ACTIONS.surprise(pet);
      if (!res.ok) {
        if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text, 'warn');
        return;
      }
      const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
      if (chat && chat.pet === pet && chat.say) chat.say(pet, res.text);
      else if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text);
      sync();
    }));
    activityActions.appendChild(makeButton('Сцена для стаи', 'shot', () => {
      const pet = currentPet();
      if (!pet || !global.LUMEN_ACTIONS) return;
      const pool = ['roundDance', 'picnic', 'storytime', 'hugFlock', 'huddle', 'singAlong', 'bless'];
      const res = global.LUMEN_ACTIONS.run(pool[Math.floor(Math.random() * pool.length)], pet, null, { force: true, chat: true });
      if (!res.ok) {
        if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text, 'warn');
        return;
      }
      const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
      if (chat && chat.pet === pet && chat.say) chat.say(pet, res.text);
      else if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text);
      sync();
    }));
    activities.appendChild(activityActions);

    if (global.LUMEN_ACTIONS) {
      global.LUMEN_ACTIONS.describe().forEach(group => {
        const details = document.createElement('details');
        details.className = 'act-group';
        details.open = group.id === 'play' || group.id === 'create';
        const summary = document.createElement('summary');
        const title = el('span', null, group.title);
        const count = el('small', null, String(group.items.length));
        summary.append(title, count);
        const grid = el('div', 'act-grid');
        group.items.forEach(action => {
          const btn = el('button', 'act-btn');
          btn.type = 'button';
          btn.dataset.actionId = action.id;
          btn.title = action.desc + ' · ' + global.LUMEN_ACTIONS.statusText(action.id, currentPet());
          const icon = el('i', null, action.icon || '✦');
          icon.style.color = 'hsl(' + (action.hue || 190) + ',95%,70%)';
          const label = el('span', null, action.label);
          btn.append(icon, label);
          btn.addEventListener('click', () => {
            const pet = currentPet();
            if (!pet || !global.LUMEN_ACTIONS) return;
            const res = global.LUMEN_ACTIONS.run(action.id, pet, null, { chat: true });
            if (!res.ok) {
              if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text, 'warn');
              return;
            }
            const chat = global.LUMEN_APP && global.LUMEN_APP.CHAT;
            if (chat && chat.pet === pet && chat.say) chat.say(pet, res.text);
            else if (global.LUMEN_APP && global.LUMEN_APP.toast) global.LUMEN_APP.toast(res.text);
            sync();
          });
          grid.appendChild(btn);
        });
        details.append(summary, grid);
        activities.appendChild(details);
      });
    }

    panelScroll.insertBefore(activities, actions || panelScroll.querySelector('.panel-tip'));

    /* --- чат-чипы и кнопка событий --- */
    buildChatChips();
    buildTopbarButton();

    // Первичная синхронизация.
    sync();
  }

  function buildChatChips() {
    const chips = document.getElementById('chips');
    if (!chips) return;
    const extra = [
      { label: 'Характер', action: () => openCharacter(currentPet()) },
      { label: 'Навыки', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('навыки'); } },
      { label: 'Цели', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('цели'); } },
      { label: 'Сокровища', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('сокровища'); } },
      { label: 'Память', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('что ты помнишь?'); } },
      { label: 'Отношения', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('отношения'); } },
      { label: 'Событие', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('создай событие'); } },
      { label: 'Секрет', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('поделись секретом'); } },
      { label: 'Стая', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('собери стаю'); } },
      { label: 'Сюрприз', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('удиви меня'); } },
      { label: 'Салют', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('устрой салют'); } },
      { label: 'Пикник', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('устрой пикник'); } },
      { label: 'Прятки', action: () => { const c = global.LUMEN_APP && global.LUMEN_APP.CHAT; if (c) c.send('поиграй в прятки'); } }
    ];
    extra.forEach(item => {
      if (chips.querySelector('[data-extra="' + item.label + '"]')) return;
      const chip = el('button', 'chip');
      chip.type = 'button';
      chip.dataset.extra = item.label;
      chip.textContent = item.label;
      chip.addEventListener('click', () => {
        if (global.LUMEN_APP && global.LUMEN_APP.audio) {
          try { global.LUMEN_APP.audio.ensure(); } catch (e) { /* ignore */ }
        }
        item.action();
      });
      chips.appendChild(chip);
    });
  }

  function buildTopbarButton() {
    const topbar = document.querySelector('.topbar');
    if (!topbar || document.getElementById('eventsBtn')) return;
    const btn = el('button', 'tbtn on');
    btn.id = 'eventsBtn';
    btn.type = 'button';
    btn.title = 'Журнал событий';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/><circle cx="12" cy="12" r="3.2"/></svg><span class="tl">События</span>';
    btn.addEventListener('click', () => {
      const panel = document.getElementById('panel');
      if (panel) panel.classList.add('open');
      if (global.LUMEN_EVENTS) {
        global.LUMEN_EVENTS.renderLog();
        global.LUMEN_EVENTS.showCurrent();
        setTimeout(() => global.LUMEN_EVENTS.openLog(), 100);
      }
    });
    const spacer = topbar.querySelector('.top-spacer');
    if (spacer && spacer.nextSibling) topbar.insertBefore(btn, spacer.nextSibling);
    else topbar.appendChild(btn);
  }

  function syncActivities() {
    if (!global.LUMEN_ACTIONS || !panelScroll) return;
    const pet = currentPet();
    const c = pet && bot() ? bot().ensureCharacter(pet) : null;
    const cds = c && c.life ? c.life.actionCd || {} : {};
    const now = Date.now();
    panelScroll.querySelectorAll('.act-btn[data-action-id]').forEach(btn => {
      const id = btn.dataset.actionId;
      const action = global.LUMEN_ACTIONS.get(id);
      if (!action) return;
      const left = Math.max(0, (Number(cds[id]) || 0) - now);
      btn.classList.toggle('cooling', left > 0);
      btn.title = action.desc + ' · ' + (left > 0 ? 'через ' + Math.ceil(left / 1000) + ' сек.' : 'готова');
    });
  }

  function sync() {
    if (!built) return;
    syncPicker();
    syncStats();
    syncSpecies();
    syncSkills();
    syncLife();
    syncActivities();
    syncRelations();
    syncTraits();
    syncSwitchesAndRanges();
    if (aiStatus) {
      const b = bot();
      if (b && b.engine) aiStatus.textContent = 'Движок готов · память подключена';
      else aiStatus.textContent = 'Движок загружается… (первый ответ может занять чуть больше времени)';
    }
    if (eventLog && global.LUMEN_EVENTS) global.LUMEN_EVENTS.renderLog();
  }

  function openCharacter(pet) {
    const panel = document.getElementById('panel');
    if (panel) panel.classList.add('open');
    if (pet && bot()) bot().setSelectedPet(pet);
    sync();
    const section = panel && panel.querySelector('.ai-section');
    if (section) section.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function start() {
    build();
    if (!built) {
      start.tries = (start.tries || 0) + 1;
      if (start.tries > 25) return;
      setTimeout(start, 400);
      return;
    }
    setInterval(() => { if (!document.hidden) sync(); }, 2200);
    setTimeout(sync, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

  global.LUMEN_UI = {
    sync,
    openCharacter,
    build,
    get eventLog() { return eventLog; }
  };
})(window);
