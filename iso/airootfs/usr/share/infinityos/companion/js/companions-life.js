/* =========================================================================
   companions-life.js — личная жизнь компаньона.

   У каждого есть:
     • личные цели и маленькие квесты;
     • коллекция найденных сокровищ;
     • опыт и уровни личных навыков;
     • активные способности с кулдауном;
     • ежедневные новости о своей жизни.

   Жизнь не заменяет социальную систему — она добавляет личности
   мотивацию, находки и активные действия.
   ========================================================================= */

(function (global) {
  'use strict';

  const ITEMS = global.LUMEN_ITEMS || {};
  const GOALS = global.LUMEN_GOALS || [];
  const SKILLS = global.LUMEN_SKILLS || {};

  const SKILL_ITEM = {
    empathy: 'memory', humor: 'spark', lore: 'thread', tech: 'byte',
    creative: 'shard', social: 'spark', explorer: 'star', logic: 'byte',
    music: 'echo', care: 'dew', guardian: 'ember', nature: 'petal'
  };

  const SKILL_GOALS = {
    empathy: ['comfort-friend', 'support-user'],
    humor: ['joke', 'play-friends', 'action-three'],
    lore: ['story', 'talk-flock'],
    tech: ['bytes', 'skill-use'],
    creative: ['gift-friend', 'shards', 'action-paint'],
    social: ['make-friend', 'talk-flock', 'action-hug'],
    explorer: ['event-survivor', 'collect-star', 'action-fireworks'],
    logic: ['skill-use', 'event-survivor'],
    music: ['story', 'echoes', 'action-dance'],
    care: ['comfort-friend', 'support-user'],
    guardian: ['help-fear', 'event-survivor'],
    nature: ['petals', 'collect-star', 'action-plant']
  };

  const state = { saveTimer: null, log: [] };

  function bot() { return global.CompanionBot || null; }
  function social() { return global.LUMEN_SOCIAL || null; }
  function app() { return global.LUMEN_APP || null; }
  function random(arr) { return Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : ''; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function hashString(text) {
    let h = 2166136261;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function ensure(pet) {
    const b = bot();
    if (!b || !pet) return null;
    const c = b.ensureCharacter(pet);
    if (!c) return null;
    if (!c.life || typeof c.life !== 'object') {
      c.life = {
        goals: [],
        inventory: {},
        skillXp: {},
        cooldowns: {},
        actionCd: {},
        actionCount: 0,
        actionLog: [],
        lastAction: null,
        completed: 0,
        completedIds: [],
        lastDaily: 0,
        log: []
      };
    }
    if (!Array.isArray(c.life.goals)) c.life.goals = [];
    if (!c.life.inventory || typeof c.life.inventory !== 'object') c.life.inventory = {};
    if (!c.life.skillXp || typeof c.life.skillXp !== 'object') c.life.skillXp = {};
    if (!c.life.cooldowns || typeof c.life.cooldowns !== 'object') c.life.cooldowns = {};
    if (!c.life.actionCd || typeof c.life.actionCd !== 'object') c.life.actionCd = {};
    if (!Number.isFinite(Number(c.life.actionCount))) c.life.actionCount = 0;
    if (!Array.isArray(c.life.actionLog)) c.life.actionLog = [];
    if (!Array.isArray(c.life.completedIds)) c.life.completedIds = [];
    if (!Array.isArray(c.life.log)) c.life.log = [];
    if (!c.life.goals.length) ensureGoals(pet, c);
    if (!Object.keys(c.life.inventory).length) {
      grantItem(pet, starterItem(c), 1, 'Первый тёплый свет', false);
    }
    return c.life;
  }

  function starterItem(c) {
    const skill = c.identity && c.identity.skills && c.identity.skills[0];
    return SKILL_ITEM[skill] || 'spark';
  }

  function save(pet) {
    const b = bot();
    if (b && b.saveChar) b.saveChar(pet);
  }

  function ensureGoals(pet, c) {
    const life = c.life;
    let active = life.goals.filter(g => !g.done);
    if (active.length >= 2) return;
    const used = new Set(life.goals.map(g => g.id));
    const completed = new Set(life.completedIds || []);
    let pool = GOALS.filter(g => !used.has(g.id) && !completed.has(g.id));
    if (pool.length < (2 - active.length)) {
      life.completedIds = [];
      pool = GOALS.filter(g => !used.has(g.id));
    }
    const skills = (c.identity && c.identity.skills) || [];
    const hints = [];
    skills.forEach(id => (SKILL_GOALS[id] || []).forEach(goalId => hints.push(goalId)));
    while (active.length < 2 && pool.length) {
      let goal = pool.find(g => hints.includes(g.id)) || pool[0];
      if (!goal) break;
      pool = pool.filter(g => g.id !== goal.id);
      if (active.some(g => g.id === goal.id)) continue;
      active.push({
        id: goal.id,
        kind: goal.kind,
        label: goal.label,
        item: goal.item || null,
        action: goal.action || null,
        category: goal.category || null,
        target: goal.target || 1,
        reward: goal.reward || {},
        progress: 0,
        done: false,
        assignedAt: Date.now()
      });
    }
    life.goals = active;
    save(pet);
  }

  function grantItem(pet, itemId, count, reason, progress = true) {
    const c = bot().ensureCharacter(pet);
    const life = c.life;
    const item = ITEMS[itemId];
    if (!item) return null;
    life.inventory[itemId] = (Number(life.inventory[itemId]) || 0) + (count || 1);
    if (progress) progressGoal(pet, 'collect', 1, { item: itemId });
    life.log.unshift({ type: 'item', item: itemId, count: count || 1, reason, at: Date.now() });
    if (life.log.length > 20) life.log.length = 20;
    save(pet);
    return item;
  }

  function removeItem(pet, itemId, count = 1) {
    const c = bot().ensureCharacter(pet);
    const life = c.life;
    const have = Number(life.inventory[itemId]) || 0;
    if (have < count) return false;
    if (have === count) delete life.inventory[itemId];
    else life.inventory[itemId] = have - count;
    save(pet);
    return true;
  }

  function maybeFindItem(pet, source) {
    const c = bot().ensureCharacter(pet);
    const skills = (c.identity && c.identity.skills) || [];
    const chance = 0.2 + (skills.includes('explorer') ? 0.14 : 0) + (skills.includes('nature') ? 0.08 : 0);
    if (Math.random() > chance) return null;
    const itemId = SKILL_ITEM[skills[0]] || random(Object.keys(ITEMS));
    const item = grantItem(pet, itemId, 1, source || 'прогулка');
    if (item) {
      pet.joy = clamp(pet.joy + 0.04, 0, 1);
      pet.emote('✦');
    }
    return item;
  }

  function goalFor(pet, predicate) {
    const life = ensure(pet);
    if (!life) return [];
    return life.goals.filter(g => !g.done && predicate(g));
  }

  function progressGoal(pet, kind, amount, meta) {
    const life = ensure(pet);
    if (!life) return;
    const changed = [];
    for (const goal of life.goals) {
      if (goal.done || goal.kind !== kind) continue;
      if (kind === 'collect' && goal.item && meta && meta.item && goal.item !== meta.item) continue;
      if (kind === 'social' && goal.action && meta && meta.action && goal.action !== meta.action) continue;
      if (kind === 'chat' && goal.action && meta && meta.action && goal.action !== meta.action) continue;
      if (kind === 'event' && goal.category && meta && meta.category && goal.category !== meta.category) continue;
      if (kind === 'action' && goal.action && meta && meta.action && goal.action !== meta.action) continue;
      goal.progress = Math.min(goal.target, goal.progress + (amount || 1));
      changed.push(goal);
      if (goal.progress >= goal.target) completeGoal(pet, goal);
    }
    if (changed.length) save(pet);
  }

  function completeGoal(pet, goal) {
    const c = bot().ensureCharacter(pet);
    const life = c.life;
    goal.done = true;
    life.completed = (Number(life.completed) || 0) + 1;
    life.completedIds.push(goal.id);
    if (life.completedIds.length > 12) life.completedIds.shift();
    const reward = goal.reward || {};
    c.bond = clamp(c.bond + (reward.bond || 0.02), 0, 1);
    pet.joy = clamp(pet.joy + (reward.joy || 0.08), 0, 1);
    pet.trust = clamp(pet.trust + 0.02, 0, 1);
    pet.emote('✦');
    const rewardItems = ['spark', 'shard', 'memory', 'star'];
    grantItem(pet, random(rewardItems), 1, 'Награда за цель «' + goal.label + '»', false);
    life.log.unshift({ type: 'goal', label: goal.label, at: Date.now() });
    if (life.log.length > 20) life.log.length = 20;
    const w = app();
    if (w && w.feed) w.feed(`${pet.name} выполнил(а) цель: ${goal.label} ✦`);
    life.goals = life.goals.filter(g => g !== goal);
    ensureGoals(pet, c);
    save(pet);
  }

  function inventoryList(pet) {
    const life = ensure(pet);
    if (!life) return [];
    return Object.keys(life.inventory)
      .filter(id => ITEMS[id])
      .map(id => ({ id, item: ITEMS[id], count: Number(life.inventory[id]) || 0 }))
      .filter(x => x.count > 0);
  }

  function goalsList(pet) {
    const life = ensure(pet);
    return life ? life.goals.filter(g => !g.done) : [];
  }

  function skillLevel(pet, skillId) {
    const life = ensure(pet);
    const xp = life ? (Number(life.skillXp[skillId]) || 0) : 0;
    return 1 + Math.floor(xp / 3);
  }

  function gainSkillXp(pet, skillId, amount = 1) {
    const life = ensure(pet);
    if (!life) return 1;
    life.skillXp[skillId] = (Number(life.skillXp[skillId]) || 0) + amount;
    save(pet);
    return skillLevel(pet, skillId);
  }

  function skillText(pet, skillId, target) {
    const c = bot().ensureCharacter(pet);
    const profile = c.profile;
    const identity = c.identity || {};
    const targetName = target ? target.name : 'тебя';
    const texts = {
      empathy: `Я чувствую, что тебе нужно немного тепла. ${profile.comfort[0] || 'Я рядом.'}`,
      humor: `Лови искру смеха: ${profile.joke[0] || 'Почему свет не спорит? Он просто светит.'}`,
      lore: `${profile.story[0] || 'Однажды стая нашла свет там, где его не ждали.'}`,
      tech: 'Мой техномантский взгляд: сначала проверь самое простое, потом самое вероятное. Я бы начал(а) с одного шага и проверил(а) результат.',
      creative: `А что если сделать это иначе? ${profile.likes[0] ? 'Добавим ' + profile.likes[0] + '.' : 'Добавим немного света.'}`,
      social: `Я рядом с ${targetName}. Иногда один тёплый разговор меняет весь день.`,
      explorer: 'Я чувствую новый поворот. Впереди что-то интересное — я почти вижу это.',
      logic: 'Давай по шагам: сначала факт, потом вопрос, потом маленькое действие. Так даже хаос становится понятнее.',
      music: `Слушай мою частоту: ${profile.night[0] || 'тихая нота в тишине'}`,
      care: `Тише. Я рядом. ${profile.comfort[0] || 'Можно просто выдохнуть.'}`,
      guardian: `Я прикрою. ${targetName} под моим светом.`,
      nature: `Всё живое растёт в своём ритме. ${profile.hobby ? 'Мне нравится ' + profile.hobby + '.' : 'Не торопи себя.'}`
    };
    return texts[skillId] || `${identity.roleLabel || 'Я'} рядом.`;
  }

  function useSkill(pet, skillId, targetName) {
    const c = bot().ensureCharacter(pet);
    const life = ensure(pet);
    const identity = c.identity || {};
    const skills = identity.skills || [];
    if (!skills.includes(skillId)) {
      return { ok: false, text: `У меня нет навыка «${(SKILLS[skillId] || {}).label || skillId}». Мои навыки: ${skills.map(id => (SKILLS[id] || {}).label || id).join(', ')}.` };
    }
    const now = Date.now();
    const cd = Number(life.cooldowns[skillId]) || 0;
    if (cd > now) {
      return { ok: false, text: `Этот навык ещё восстанавливается. Осталось ${Math.ceil((cd - now) / 1000)} сек.` };
    }
    const level = skillLevel(pet, skillId);
    life.cooldowns[skillId] = now + Math.max(16000, 42000 - level * 2200);

    let target = null;
    const s = social();
    if (targetName && s && s.findPet) target = s.findPet(targetName);
    if (!target && s && s.relationsFor && Math.random() < 0.55) {
      const list = s.relationsFor(pet).filter(x => x.pet !== pet && !x.pet.sleeping);
      target = list.length ? list[0].pet : null;
    }
    const text = skillText(pet, skillId, target);
    const result = {
      ok: true,
      text,
      mood: 'happy',
      emote: SKILLS[skillId] ? SKILLS[skillId].icon : '✦',
      act: skillId === 'music' ? 'sing' : (skillId === 'care' || skillId === 'empathy' ? 'comfort' : null),
      effects: { joy: 0.03, trust: 0.02 },
      target
    };

    if (s && target && s.adjust) {
      if (skillId === 'social') s.adjust(pet, target, { affinity: 0.08, trust: 0.05 });
      else if (skillId === 'empathy' || skillId === 'care') s.adjust(pet, target, { trust: 0.05, affinity: 0.04, fear: -0.03 });
      else if (skillId === 'guardian') {
        s.adjust(pet, target, { trust: 0.06, fear: -0.05 });
        target.fear = clamp(target.fear - 0.12, 0, 1);
      } else if (skillId === 'humor') {
        s.adjust(pet, target, { affinity: 0.04, trust: 0.02 });
        target.joy = clamp(target.joy + 0.06, 0, 1);
      }
    }
    if (skillId === 'guardian') pet.fear = clamp(pet.fear - 0.1, 0, 1);
    if (skillId === 'music') pet.joy = clamp(pet.joy + 0.05, 0, 1);
    if (skillId === 'nature' || skillId === 'creative' || skillId === 'explorer') {
      grantItem(pet, SKILL_ITEM[skillId] || 'spark', 1, 'Навык «' + (SKILLS[skillId].label) + '»');
    }
    gainSkillXp(pet, skillId, 1);
    progressGoal(pet, 'skill', 1);
    pet.emote(result.emote);
    save(pet);
    return result;
  }

  function onSocial(type, a, b) {
    if (a) progressGoal(a, 'social', 1, { action: type });
    if (b) progressGoal(b, 'social', 1, { action: type });
    if (a && (type === 'gift' || type === 'romance' || type === 'comfort')) maybeFindItem(a, 'Тёплая встреча');
    if (b && type === 'gift') maybeFindItem(b, 'Подарок друга');
    if (a && b && social() && social().relation) {
      const rel = social().relation(a, b);
      if (rel.affinity > 0.45 || rel.love > 0.35) progressGoal(a, 'relation', 1);
      const rel2 = social().relation(b, a);
      if (rel2.affinity > 0.45 || rel2.love > 0.35) progressGoal(b, 'relation', 1);
    }
  }

  function onEvent(event, a, b) {
    const pets = [a, b].filter(Boolean);
    for (const pet of pets) {
      progressGoal(pet, 'event', 1, { category: event.category });
      if (event.category === 'quest' || event.category === 'mystery' || event.category === 'festival') {
        maybeFindItem(pet, 'Событие «' + event.title + '»');
      }
    }
  }

  function onChat(pet, action) {
    if (!pet) return;
    progressGoal(pet, 'chat', 1, { action });
    if (action === 'story') maybeFindItem(pet, 'История для друга');
    if (action === 'joke') maybeFindItem(pet, 'Смешная искра');
    if (action === 'comfort') maybeFindItem(pet, 'Тёплые слова');
    if (action === 'gift') maybeFindItem(pet, 'Подарок для тебя');
  }

  function giveToUser(pet, itemId) {
    const life = ensure(pet);
    if (!life) return { ok: false, text: 'Мне нечего подарить.' };
    const id = itemId && ITEMS[itemId] ? itemId : Object.keys(life.inventory).find(key => ITEMS[key]);
    if (!id || !life.inventory[id]) return { ok: false, text: 'У меня пока нет такой находки.' };
    removeItem(pet, id, 1);
    pet.joy = clamp(pet.joy + 0.08, 0, 1);
    const c = bot().ensureCharacter(pet);
    c.bond = clamp(c.bond + 0.03, 0, 1);
    progressGoal(pet, 'chat', 1, { action: 'gift' });
    save(pet);
    return { ok: true, item: ITEMS[id], text: `Держи. ${ITEMS[id].label} — это для тебя.` };
  }

  function goalsText(pet) {
    const list = goalsList(pet);
    if (!list.length) return 'Все цели выполнены. Хочу придумать новую.';
    return list.map(goal => `${goal.label} — ${goal.progress}/${goal.target}`).join('; ');
  }

  function inventoryText(pet) {
    const list = inventoryList(pet);
    if (!list.length) return 'Пока пусто. Надо найти что-нибудь тёплое.';
    return list.map(x => `${x.item.icon} ${x.item.label} ×${x.count}`).join(', ');
  }

  function skillsText(pet) {
    const c = bot().ensureCharacter(pet);
    return (c.identity && c.identity.skillDetails || [])
      .map(s => `${s.icon || '✦'} ${s.label} · ур. ${skillLevel(pet, s.id)}`)
      .join('; ');
  }

  function summary(pet) {
    return {
      role: (bot().ensureCharacter(pet).identity || {}).roleLabel || '',
      goals: goalsList(pet),
      inventory: inventoryList(pet),
      skills: skillsText(pet),
      level: bot().ensureCharacter(pet).life ? bot().ensureCharacter(pet).life.completed : 0,
      actions: (bot().ensureCharacter(pet).life && Number(bot().ensureCharacter(pet).life.actionCount)) || 0,
      lastAction: (bot().ensureCharacter(pet).life && bot().ensureCharacter(pet).life.lastAction) || null
    };
  }

  function dailyLine(pet) {
    const c = bot().ensureCharacter(pet);
    const life = ensure(pet);
    const now = Date.now();
    if (life.lastDaily && now - life.lastDaily < 6 * 3600 * 1000) return '';
    life.lastDaily = now;
    save(pet);
    const goal = goalsList(pet)[0];
    const item = inventoryList(pet)[0];
    const options = [];
    if (goal) options.push(`Мне осталось совсем немного до цели: ${goal.label}.`);
    if (item) options.push(`У меня теперь есть ${item.item.icon} ${item.item.label}. Я берегу.`);
    if (life.completed) options.push(`Я уже выполнил(а) ${life.completed} своих маленьких целей.`);
    if (life.lastAction) options.push(`Недавно я ${String(life.lastAction.label).toLowerCase()}. Было здорово.`);
    if (life.actionCount) options.push(`Я уже попробовал(а) ${life.actionCount} живых активностей.`);
    options.push('У меня сегодня тихая, но очень живая жизнь.');
    return random(options);
  }

  function tick() {
    // зарезервировано под будущие ежедневные ритуалы
  }

  global.LUMEN_LIFE = {
    ensure,
    ensureGoals,
    useSkill,
    onSocial,
    onEvent,
    onChat,
    grantItem,
    removeItem,
    inventoryList,
    inventoryText,
    goalsList,
    goalsText,
    skillsText,
    summary,
    dailyLine,
    giveToUser,
    maybeFindItem,
    skillLevel,
    gainSkillXp,
    progressGoal,
    items: ITEMS,
    state
  };
})(window);
