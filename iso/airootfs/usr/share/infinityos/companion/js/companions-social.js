/* =========================================================================
   companions-social.js — живая социальная жизнь стаи.

   У каждого компаньона есть личное отношение к каждому другому:
   дружба, доверие, влюблённость, страх, обида и соперничество.
   Они сами знакомятся, играют, разговаривают, утешают, ссорятся,
   мирятся и устраивают маленькие праздники.
   ========================================================================= */

(function (global) {
  'use strict';

  const KEY = 'lumen-companion-social-v1';
  const STORE = loadJSON(KEY, {});
  const SAVE_DELAY = 420;
  const SOCIAL_VERSION = 2;

  const CHEM = {
    heart:    { heart: 1.2, healer: 1.3, guardian: 1.1, dreamer: 1.0, artist: 1.0, explorer: .85, trickster: .7, scientist: .9, sage: 1.0, observer: .9 },
    trickster:{ heart: .75, healer: .55, guardian: .35, dreamer: .65, artist: .9, explorer: .85, trickster: 1.05, scientist: .55, sage: .45, observer: .4 },
    dreamer:  { heart: 1.0, healer: 1.0, guardian: .8, dreamer: 1.1, artist: 1.15, explorer: .85, trickster: .6, scientist: .7, sage: .95, observer: .9 },
    guardian: { heart: 1.05, healer: 1.0, guardian: 1.1, dreamer: .8, artist: .7, explorer: .7, trickster: .35, scientist: .9, sage: .85, observer: .75 },
    artist:   { heart: .95, healer: .9, guardian: .7, dreamer: 1.1, artist: 1.15, explorer: .9, trickster: .8, scientist: .65, sage: .75, observer: .8 },
    explorer: { heart: .8, healer: .7, guardian: .7, dreamer: .9, artist: .9, explorer: 1.15, trickster: .85, scientist: .8, sage: .7, observer: .65 },
    healer:   { heart: 1.3, healer: 1.2, guardian: 1.0, dreamer: 1.0, artist: .85, explorer: .7, trickster: .55, scientist: .75, sage: .9, observer: .95 },
    sage:     { heart: 1.0, healer: .9, guardian: .85, dreamer: .95, artist: .75, explorer: .7, trickster: .5, scientist: .95, sage: 1.1, observer: .85 },
    scientist:{ heart: .9, healer: .75, guardian: .9, dreamer: .7, artist: .65, explorer: .8, trickster: .55, scientist: 1.1, sage: .95, observer: .9 },
    observer: { heart: .9, healer: .95, guardian: .75, dreamer: .9, artist: .8, explorer: .65, trickster: .4, scientist: .9, sage: .85, observer: 1.05 }
  };

  const state = {
    nextAt: 0,
    nextGroupAt: 0,
    lastFeedAt: 0,
    interactions: 0,
    log: [],
    saveTimer: null,
    lastProximity: 0,
    extremesSeeded: false
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : fallback;
    } catch (e) { return fallback; }
  }

  function app() { return global.LUMEN_APP || null; }
  function bot() { return global.CompanionBot || null; }
  function world() { const a = app(); return a && a.WORLD ? a.WORLD : null; }
  function chat() { const a = app(); return a && a.CHAT ? a.CHAT : null; }
  function settings() {
    const b = bot();
    return b ? b.settings : { social: true, socialRate: 65 };
  }

  const pick = arr => Array.isArray(arr) && arr.length ? arr[Math.floor(Math.random() * arr.length)] : '';
  const rand = (a, b) => b == null ? Math.random() * a : a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hyp = (x, y) => Math.sqrt(x * x + y * y);

  function petKey(pet) {
    return (pet && pet.sp ? pet.sp : 'unknown') + ':' + (pet && pet.name ? pet.name : 'companion');
  }

  function profile(pet) {
    const b = bot();
    if (!b || !b.ensureCharacter) return null;
    return b.ensureCharacter(pet).profile;
  }

  function trait(pet, key) {
    const b = bot();
    if (!b || !b.ensureCharacter) return 0.5;
    const c = b.ensureCharacter(pet);
    return c.traits[key] != null ? c.traits[key] : 0.5;
  }

  function skillsOf(pet) {
    const b = bot();
    if (!b || !b.ensureCharacter) return [];
    const c = b.ensureCharacter(pet);
    return c.identity && Array.isArray(c.identity.skills) ? c.identity.skills : [];
  }

  function chem(a, b) {
    const pa = profile(a);
    const pb = profile(b);
    if (!pa || !pb) return 0.5;
    const row = CHEM[pa.archetypeId] || CHEM.observer;
    return row[pb.archetypeId] != null ? row[pb.archetypeId] : 0.6;
  }

  function targetPets() {
    const w = world();
    return w && Array.isArray(w.pets) ? w.pets.filter(Boolean) : [];
  }

  function ensure(pet) {
    if (!pet) return null;
    if (pet.__social) return pet.__social;
    const b = bot();
    if (b) b.ensureCharacter(pet);
    pet.__social = {
      relations: new Map(),
      cooldowns: new Map(),
      style: pick(['friendly', 'shy', 'romantic', 'proud', 'clingy', 'independent']),
      lastTag: '',
      lastInteract: 0
    };
    return pet.__social;
  }

  function relationKey(a, b) {
    return petKey(a) + '|' + petKey(b);
  }

  function saveRelation(a, b, rel) {
    STORE[relationKey(a, b)] = {
      affinity: +rel.affinity.toFixed(3),
      trust: +rel.trust.toFixed(3),
      fear: +rel.fear.toFixed(3),
      love: +rel.love.toFixed(3),
      hate: +rel.hate.toFixed(3),
      rivalry: +rel.rivalry.toFixed(3),
      interactions: rel.interactions,
      last: rel.last
    };
    const keys = Object.keys(STORE);
    if (keys.length > 500) {
      keys.sort((x, y) => (STORE[x].last || 0) - (STORE[y].last || 0));
      keys.slice(0, keys.length - 360).forEach(k => delete STORE[k]);
    }
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => saveStore(), SAVE_DELAY);
  }

  function saveStore() {
    try { localStorage.setItem(KEY, JSON.stringify(STORE)); } catch (e) { /* ignore */ }
  }

  function makeRelation(a, b) {
    const compatibility = chem(a, b);
    const shy = 1 - trait(a, 'boldness');
    const affinity = clamp(rand(-0.24, 0.26) + compatibility * 0.3, -1, 1);
    const trust = clamp(rand(0.05, 0.28) + Math.max(0, compatibility) * 0.22, 0, 1);
    const fear = clamp((trait(b, 'boldness') - trait(a, 'boldness')) * 0.34 + shy * 0.08 + rand(-0.04, 0.08), 0, 1);
    const love = clamp((compatibility > 0.78 ? rand(0.12, 0.36) : rand(0, 0.08)) + trait(a, 'gentleness') * 0.12 + trait(a, 'playfulness') * 0.05, 0, 1);
    const hate = clamp((compatibility < -0.22 ? rand(0.08, 0.3) : rand(0, 0.05)) + trait(a, 'boldness') * trait(b, 'boldness') * 0.1, 0, 1);
    const rivalry = clamp(trait(a, 'boldness') * trait(b, 'boldness') * 0.34 + (compatibility < 0 ? 0.14 : 0), 0, 1);
    return { affinity, trust, fear, love, hate, rivalry, interactions: 0, last: 0 };
  }

  function relation(a, b) {
    ensure(a);
    ensure(b);
    if (!a.__social.relations.has(b.id)) {
      const saved = STORE[relationKey(a, b)];
      let rel;
      if (saved) {
        rel = {
          affinity: clamp(Number(saved.affinity) || 0, -1, 1),
          trust: clamp(Number(saved.trust) || 0, 0, 1),
          fear: clamp(Number(saved.fear) || 0, 0, 1),
          love: clamp(Number(saved.love) || 0, 0, 1),
          hate: clamp(Number(saved.hate) || 0, 0, 1),
          rivalry: clamp(Number(saved.rivalry) || 0, 0, 1),
          interactions: Number(saved.interactions) || 0,
          last: Number(saved.last) || 0
        };
      } else {
        rel = makeRelation(a, b);
      }
      a.__social.relations.set(b.id, rel);
      saveRelation(a, b, rel);
      syncFriends(a, b, rel);
    }
    return a.__social.relations.get(b.id);
  }

  function syncFriends(a, b, rel) {
    const w = world();
    if (!w || !a.friends) return;
    const score = clamp((rel.affinity + 1) / 2 * 0.75 + rel.trust * 0.25, 0, 1);
    if (rel.affinity > 0.18 || rel.love > 0.3) {
      const f = a.friends.get(b.id) || { score: 0, plays: 0, last: 0 };
      f.score = Math.max(f.score, score);
      f.last = w.simT || 0;
      a.friends.set(b.id, f);
    } else if (rel.affinity < -0.18 || rel.hate > 0.3) {
      a.friends.delete(b.id);
    }
  }

  function adjust(a, b, delta) {
    const rel = relation(a, b);
    if (delta.affinity) rel.affinity = clamp(rel.affinity + delta.affinity, -1, 1);
    if (delta.trust) rel.trust = clamp(rel.trust + delta.trust, 0, 1);
    if (delta.fear) rel.fear = clamp(rel.fear + delta.fear, 0, 1);
    if (delta.love) rel.love = clamp(rel.love + delta.love, 0, 1);
    if (delta.hate) rel.hate = clamp(rel.hate + delta.hate, 0, 1);
    if (delta.rivalry) rel.rivalry = clamp(rel.rivalry + delta.rivalry, 0, 1);
    rel.interactions++;
    rel.last = Date.now();
    saveRelation(a, b, rel);
    syncFriends(a, b, rel);
    return rel;
  }

  function labelFor(rel) {
    if (!rel) return 'привыкает';
    if (rel.love > 0.56 && rel.affinity > 0.2) return 'влюблён(а)';
    if (rel.hate > 0.48) return 'обижен(а)';
    if (rel.fear > 0.5) return 'боится';
    if (rel.rivalry > 0.55 && rel.affinity < 0.3) return 'соперничает';
    if (rel.affinity > 0.5) return 'дружит';
    if (rel.affinity > 0.18) return 'тепло относится';
    if (rel.affinity < -0.25) return 'дуется';
    return 'привыкает';
  }

  function relationTone(rel) {
    if (rel.love > 0.56) return '#f472d0';
    if (rel.hate > 0.48) return '#ff5e6c';
    if (rel.fear > 0.5) return '#5b8cff';
    if (rel.rivalry > 0.55) return '#ffc94d';
    if (rel.affinity > 0.4) return '#3ddc97';
    if (rel.affinity < -0.2) return '#ff9a6b';
    return '#8b93b8';
  }

  function relationsFor(pet) {
    ensure(pet);
    const list = [];
    for (const other of targetPets()) {
      if (other === pet) continue;
      const rel = relation(pet, other);
      list.push({
        pet: other,
        relation: rel,
        label: labelFor(rel),
        tone: relationTone(rel),
        strength: Math.abs(rel.affinity) + rel.love * 0.8 + rel.hate * 0.7 + rel.fear * 0.5 + rel.rivalry * 0.4 + rel.trust * 0.3
      });
    }
    list.sort((a, b) => b.strength - a.strength);
    return list;
  }

  function summaryFor(pet) {
    const list = relationsFor(pet).filter(item => item.relation.interactions > 0 || item.strength > 0.35).slice(0, 4);
    if (!list.length) return 'Пока присматривается к стае.';
    return list.map(item => `${item.label} «${item.pet.name}»`).join(', ') + '.';
  }

  function tagFor(pet) {
    const list = relationsFor(pet);
    if (!list.length) return '';
    const best = list[0];
    if (!best || (best.relation.interactions === 0 && best.strength < 0.45)) return '';
    if (best.relation.love > 0.56) return '♥ ' + best.pet.name;
    if (best.relation.hate > 0.48) return '⚡ ' + best.pet.name;
    if (best.relation.fear > 0.5) return '… ' + best.pet.name;
    if (best.relation.rivalry > 0.55 && best.relation.affinity < 0.3) return '✹ ' + best.pet.name;
    if (best.relation.affinity > 0.5) return '♥ ' + best.pet.name;
    if (best.relation.affinity < -0.25) return '· ' + best.pet.name;
    return '';
  }

  function linkStyle(a, b) {
    const rel = relation(a, b);
    if (!rel || rel.interactions === 0) return null;
    if (rel.love > 0.56 && rel.affinity > 0.15) {
      return { h1: a.hue, h2: b.hue, alpha: 0.42, width: 1.8, glow: true, tone: 'love' };
    }
    if (rel.hate > 0.48) {
      return { h1: 4, h2: 20, alpha: 0.25, width: 1.2, glow: false, tone: 'hate' };
    }
    if (rel.fear > 0.5) {
      return { h1: 220, h2: 260, alpha: 0.2, width: 1, glow: false, tone: 'fear' };
    }
    if (rel.rivalry > 0.55 && rel.affinity < 0.3) {
      return { h1: 42, h2: 28, alpha: 0.25, width: 1.2, glow: false, tone: 'rivalry' };
    }
    if (rel.affinity > 0.35) {
      return { h1: a.hue, h2: b.hue, alpha: 0.3, width: 1.4, glow: true, tone: 'friend' };
    }
    return null;
  }

  function ensureAll() {
    const pets = targetPets();
    pets.forEach(ensure);
    for (let i = 0; i < pets.length; i++) {
      for (let j = i + 1; j < pets.length; j++) {
        const a = pets[i], b = pets[j];
        if (!a.__social.relations.has(b.id)) relation(a, b);
        if (!b.__social.relations.has(a.id)) relation(b, a);
      }
    }
    // Личный социальный старт: у каждого есть друг, а у некоторых —
    // влюблённость, страх или соперник. Так стая не выглядит одинаковой.
    for (const pet of pets) {
      const seedKey = '__seed' + SOCIAL_VERSION + '|' + petKey(pet);
      if (pet.__socialSeeded || (STORE[seedKey] && STORE[seedKey].v === SOCIAL_VERSION)) { pet.__socialSeeded = true; continue; }
      pet.__socialSeeded = true;
      STORE[seedKey] = { last: Date.now(), v: SOCIAL_VERSION, seeded: true };
      saveStore();
      const list = relationsFor(pet);
      if (!list.length) continue;
      const byCompat = list.slice().sort((x, y) => chem(pet, y.pet) - chem(pet, x.pet));
      const byBold = list.slice().sort((x, y) => trait(y.pet, 'boldness') - trait(x.pet, 'boldness'));
      const friend = byCompat[0] ? byCompat[0].pet : null;
      if (friend) {
        const rel = relation(pet, friend);
        rel.affinity = Math.max(rel.affinity, rand(0.48, 0.7));
        rel.trust = Math.max(rel.trust, rand(0.35, 0.62));
        rel.fear = Math.max(0, rel.fear - 0.05);
        saveRelation(pet, friend, rel);
        syncFriends(pet, friend, rel);
      }
      const style = pet.__social.style;
      const romantic = style === 'romantic' || trait(pet, 'gentleness') > 0.68;
      if (romantic && Math.random() < 0.58) {
        const lover = byCompat.find(item => item.pet !== friend) || byCompat[0];
        if (lover) {
          const rel = relation(pet, lover.pet);
          rel.love = Math.max(rel.love, rand(0.38, 0.58));
          rel.affinity = Math.max(rel.affinity, rand(0.3, 0.55));
          rel.trust = Math.max(rel.trust, rand(0.25, 0.48));
          saveRelation(pet, lover.pet, rel);
          syncFriends(pet, lover.pet, rel);
        }
      }
      const shy = style === 'shy' || trait(pet, 'boldness') < 0.42;
      if (shy && byBold.length && Math.random() < 0.68) {
        const scary = byBold[0].pet;
        if (scary && scary !== friend) {
          const rel = relation(pet, scary);
          rel.fear = Math.max(rel.fear, rand(0.35, 0.58));
          rel.affinity = Math.min(rel.affinity, rand(-0.25, 0.05));
          saveRelation(pet, scary, rel);
        }
      }
      const proud = style === 'proud' || trait(pet, 'boldness') > 0.68;
      if (proud && Math.random() < 0.45) {
        const rival = byCompat[byCompat.length - 1] ? byCompat[byCompat.length - 1].pet : null;
        if (rival && rival !== friend) {
          const rel = relation(pet, rival);
          rel.rivalry = Math.max(rel.rivalry, rand(0.35, 0.6));
          rel.hate = Math.max(rel.hate, rand(0.16, 0.34));
          rel.affinity = Math.min(rel.affinity, rand(-0.2, 0.08));
          saveRelation(pet, rival, rel);
        }
      }
      if (chem(pet, friend || pet) < 0.55 && Math.random() < 0.5) {
        const enemy = byCompat[byCompat.length - 1] ? byCompat[byCompat.length - 1].pet : null;
        if (enemy && enemy !== friend) {
          const rel = relation(pet, enemy);
          rel.hate = Math.max(rel.hate, rand(0.3, 0.55));
          rel.affinity = Math.min(rel.affinity, rand(-0.6, -0.22));
          saveRelation(pet, enemy, rel);
        }
      }
    }

    // Гарантируем, что в стае есть хотя бы по одной яркой истории
    // каждого типа — иначе все отношения выглядят одинаково тёплыми.
    if (!state.extremesSeeded) {
      state.extremesSeeded = true;
      const all = [];
      for (const pet of pets) {
        for (const item of relationsFor(pet)) all.push({ owner: pet, other: item.pet, rel: item.relation });
      }
      if (all.length) {
      const ensureOne = (field, threshold, maker) => {
        if (all.some(item => field === 'rivalry'
          ? item.rel.rivalry > threshold && item.rel.affinity < 0.3
          : item.rel[field] > threshold)) return;
        const pair = maker();
        if (!pair) return;
        const rel = relation(pair.owner, pair.other);
        const target = field === 'affinity' ? 0.55 : field === 'love' ? 0.62 : field === 'hate' ? 0.57 : field === 'fear' ? 0.57 : field === 'rivalry' ? 0.62 : 0.45;
        rel[field] = Math.max(rel[field], target);
        if (field === 'love') { rel.affinity = Math.max(rel.affinity, 0.3); rel.trust = Math.max(rel.trust, 0.3); }
        if (field === 'hate') rel.affinity = Math.min(rel.affinity, -0.3);
        if (field === 'fear') rel.affinity = Math.min(rel.affinity, 0.05);
        if (field === 'rivalry') { rel.affinity = Math.min(rel.affinity, 0.12); rel.hate = Math.max(rel.hate, 0.2); }
        saveRelation(pair.owner, pair.other, rel);
      };
      ensureOne('love', 0.56, () => {
        const candidates = all.slice().sort((x, y) => chem(x.owner, x.other) - chem(y.owner, y.other));
        return candidates[candidates.length - 1] || null;
      });
      ensureOne('fear', 0.5, () => {
        const candidates = all.slice().sort((x, y) => trait(y.other, 'boldness') - trait(x.other, 'boldness'));
        return candidates[0] || null;
      });
      ensureOne('hate', 0.48, () => {
        const candidates = all.slice().sort((x, y) => chem(x.owner, x.other) - chem(y.owner, y.other));
        return candidates[0] || null;
      });
      ensureOne('rivalry', 0.55, () => {
        const candidates = all.slice().sort((x, y) => trait(x.owner, 'boldness') + trait(x.other, 'boldness') - trait(y.owner, 'boldness') - trait(y.other, 'boldness'));
        return candidates[0] || null;
      });
      }
    }
  }

  function findPet(name) {
    const clean = String(name || '').toLowerCase().replace(/[«»"'.,!?]/g, '').trim();
    if (!clean) return null;
    const pets = targetPets();
    return pets.find(p => String(p.name).toLowerCase() === clean) ||
      pets.find(p => String(p.name).toLowerCase().includes(clean)) ||
      pets.find(p => String(p.name).toLowerCase().replace(/[^a-zа-яё0-9]/gi, '') === clean) || null;
  }

  function feed(text) {
    if (!text) return;
    const now = Date.now();
    if (now - state.lastFeedAt < 12000) return;
    state.lastFeedAt = now;
    const a = app();
    if (a && a.feed) a.feed(text);
  }

  function burst(a, b, hueA, hueB) {
    const w = world();
    if (!w) return;
    const x = (a.pos.x + b.pos.x) / 2;
    const y = (a.pos.y + b.pos.y) / 2;
    if (w.burst) w.burst(x, y, hueA, 14, 100);
    if (w.ripple) w.ripple(x, y, hueB, 70, 0.8);
  }

  function setNear(a, b, spread) {
    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const len = Math.max(1, hyp(dx, dy));
    const s = spread || 54;
    const ax = b.pos.x - dx / len * s;
    const ay = b.pos.y - dy / len * s;
    if (a.setState) a.setState('social', 4, { x: ax, y: ay });
    if (b.setState) b.setState('social', 4, { x: b.pos.x, y: b.pos.y });
    a.socId = b.id;
    b.socId = a.id;
  }

  function conversationLine(pet, other) {
    const p = profile(pet);
    if (!p) return 'Я рядом.';
    const topic = pick([
      ...(p.curious || []),
      ...(p.likes ? p.likes.map(x => 'Люблю ' + x + '.') : []),
      'Мне нравится, когда стая рядом.',
      'Ты сегодня особенно светишься.',
      'Давай просто побудем вместе.'
    ]);
    return topic.length > 64 ? topic.slice(0, 62) + '…' : topic;
  }

  function runInteraction(type, a, b) {
    const w = world();
    if (!w || a === b) return '';
    const ca = petKey(a), cb = petKey(b);
    ensure(a); ensure(b);
    const rel = relation(a, b);
    a.__social.cooldowns.set(b.id, Date.now() + 14000);
    b.__social.cooldowns.set(a.id, Date.now() + 14000);
    let line = '';

    if (type === 'play') {
      a.chaseId = b.id; b.chaseId = a.id;
      if (a.setState) a.setState('play', rand(3.6, 5));
      if (b.setState) b.setState('play', rand(3.6, 5));
      a.joy = clamp(a.joy + 0.08, 0, 1); b.joy = clamp(b.joy + 0.08, 0, 1);
      a.boredom = clamp(a.boredom - 0.18, 0, 1); b.boredom = clamp(b.boredom - 0.18, 0, 1);
      adjust(a, b, { affinity: 0.07, trust: 0.035, fear: -0.02 });
      adjust(b, a, { affinity: 0.06, trust: 0.03, fear: -0.02 });
      a.emote('♪'); b.emote('♪');
      burst(a, b, a.hue, b.hue);
      line = `${a.name} и ${b.name} играют в догонялки.`;
    } else if (type === 'talk') {
      setNear(a, b, 48);
      a.think(conversationLine(a, b)); b.think(conversationLine(b, a));
      a.emote('✧'); b.emote('✧');
      adjust(a, b, { affinity: 0.035, trust: 0.02 });
      adjust(b, a, { affinity: 0.03, trust: 0.02 });
      line = `${a.name} и ${b.name} тихо переговариваются.`;
    } else if (type === 'comfort') {
      const sad = a.joy <= b.joy ? a : b;
      const helper = sad === a ? b : a;
      setNear(helper, sad, 36);
      if (sad.setState) sad.setState('meditate', 3.8, { x: sad.pos.x, y: sad.pos.y });
      if (helper.setState) helper.setState('social', 4, { x: sad.pos.x + 38, y: sad.pos.y });
      sad.joy = clamp(sad.joy + 0.1, 0, 1);
      sad.trust = clamp(sad.trust + 0.03, 0, 1);
      helper.joy = clamp(helper.joy + 0.04, 0, 1);
      adjust(sad, helper, { affinity: 0.09, trust: 0.06, fear: -0.03 });
      adjust(helper, sad, { affinity: 0.06, trust: 0.04 });
      sad.emote('♥'); helper.emote('♥');
      burst(helper, sad, helper.hue, sad.hue);
      line = `${helper.name} тихо утешает ${sad.name}.`;
    } else if (type === 'romance') {
      if (w.startOrbit) w.startOrbit(a, b);
      else setNear(a, b, 40);
      a.joy = clamp(a.joy + 0.1, 0, 1); b.joy = clamp(b.joy + 0.1, 0, 1);
      adjust(a, b, { love: 0.06, affinity: 0.08, trust: 0.03, fear: -0.02 });
      adjust(b, a, { love: 0.055, affinity: 0.07, trust: 0.03 });
      a.emote('♥'); b.emote('♥');
      burst(a, b, 335, 300);
      line = `${a.name} и ${b.name} кружат в тёплом свете.`;
    } else if (type === 'quarrel') {
      if (a.setState) a.setState('startled', 1.4, { x: a.pos.x - 30, y: a.pos.y });
      if (b.setState) b.setState('startled', 1.4, { x: b.pos.x + 30, y: b.pos.y });
      a.joy = clamp(a.joy - 0.05, 0, 1); b.joy = clamp(b.joy - 0.05, 0, 1);
      a.fear = clamp(a.fear + 0.06, 0, 1); b.fear = clamp(b.fear + 0.06, 0, 1);
      adjust(a, b, { affinity: -0.09, hate: 0.06, trust: -0.04 });
      adjust(b, a, { affinity: -0.08, hate: 0.05, trust: -0.04 });
      a.emote('⚡'); b.emote('⚡');
      burst(a, b, 5, 18);
      line = `${a.name} и ${b.name} не поделили искру.`;
    } else if (type === 'reconcile') {
      if (w.startOrbit) w.startOrbit(a, b);
      else setNear(a, b, 40);
      a.joy = clamp(a.joy + 0.04, 0, 1); b.joy = clamp(b.joy + 0.04, 0, 1);
      adjust(a, b, { hate: -0.12, affinity: 0.09, trust: 0.04, fear: -0.04 });
      adjust(b, a, { hate: -0.11, affinity: 0.08, trust: 0.04, fear: -0.04 });
      a.emote('♥'); b.emote('✦');
      line = `${a.name} и ${b.name} мирятся.`;
    } else if (type === 'avoid') {
      const scared = a.__social && relation(a, b).fear > relation(b, a).fear ? a : b;
      const other = scared === a ? b : a;
      if (scared.setState) scared.setState('hide', 2.4, { x: scared.pos.x + rand(-180, 180), y: scared.pos.y + rand(-120, 120) });
      scared.fear = clamp(scared.fear + 0.08, 0, 1);
      adjust(scared, other, { fear: 0.05, affinity: -0.02 });
      scared.emote('…');
      line = `${scared.name} осторожно отплывает от ${other.name}.`;
    } else if (type === 'gift') {
      setNear(a, b, 46);
      if (a.setState) a.setState('social', 2.5, { x: b.pos.x + 36, y: b.pos.y });
      b.joy = clamp(b.joy + 0.08, 0, 1);
      a.joy = clamp(a.joy + 0.05, 0, 1);
      adjust(a, b, { affinity: 0.08, trust: 0.04, love: 0.02 });
      adjust(b, a, { affinity: 0.1, trust: 0.05 });
      a.emote('✦'); b.emote('♥');
      burst(a, b, a.hue, b.hue);
      line = `${a.name} дарит ${b.name} маленькую искру.`;
    } else if (type === 'rivalry') {
      a.chaseId = b.id; b.chaseId = a.id;
      if (a.setState) a.setState('zoom', 2.2);
      if (b.setState) b.setState('zoom', 2.2);
      adjust(a, b, { rivalry: 0.07, affinity: -0.03 });
      adjust(b, a, { rivalry: 0.06, affinity: -0.02 });
      a.emote('✹'); b.emote('✹');
      line = `${a.name} и ${b.name} меряются светом.`;
    } else if (type === 'groupDance') {
      // групповой танец обрабатывается отдельно
    } else {
      setNear(a, b, 70);
      a.think('Новый знакомый…'); b.think('Интересно, кто это?');
      adjust(a, b, { affinity: 0.04, trust: 0.02 });
      adjust(b, a, { affinity: 0.035, trust: 0.02 });
      a.emote('✧'); b.emote('✧');
      line = `${a.name} и ${b.name} знакомятся ближе.`;
    }

    const sa = skillsOf(a);
    const sb = skillsOf(b);
    if (type === 'play' && (sa.includes('humor') || sb.includes('humor') || sa.includes('creative') || sb.includes('creative'))) {
      a.joy = clamp(a.joy + 0.04, 0, 1); b.joy = clamp(b.joy + 0.04, 0, 1);
      adjust(a, b, { affinity: 0.02, trust: 0.01 });
      adjust(b, a, { affinity: 0.02, trust: 0.01 });
    }
    if (type === 'comfort' && (sa.includes('empathy') || sb.includes('empathy') || sa.includes('care') || sb.includes('care'))) {
      const sad = a.joy <= b.joy ? a : b;
      sad.joy = clamp(sad.joy + 0.05, 0, 1);
      adjust(sad, sad === a ? b : a, { trust: 0.03, affinity: 0.03 });
    }
    if (type === 'talk' && (sa.includes('lore') || sb.includes('lore') || sa.includes('social') || sb.includes('social'))) {
      adjust(a, b, { trust: 0.015, affinity: 0.015 });
      adjust(b, a, { trust: 0.015, affinity: 0.015 });
    }
    if (type === 'romance' && (sa.includes('creative') || sb.includes('creative') || sa.includes('empathy') || sb.includes('empathy'))) {
      adjust(a, b, { love: 0.02 });
      adjust(b, a, { love: 0.02 });
    }

    state.interactions++;
    state.log.unshift({ type, a: a.name, b: b.name, line, at: Date.now() });
    if (state.log.length > 30) state.log.length = 30;
    if (global.LUMEN_LIFE && global.LUMEN_LIFE.onSocial) {
      try { global.LUMEN_LIFE.onSocial(type, a, b); } catch (e) { /* ignore */ }
    }
    feed(line);
    return line;
  }

  function choosePair(now) {
    const c = chat();
    const pets = targetPets().filter(p => !p.sleeping && !p.dragging && p.state !== 'action' && (!c || c.pet !== p));
    if (pets.length < 2) return null;
    const candidates = [];
    for (let i = 0; i < pets.length; i++) {
      for (let j = i + 1; j < pets.length; j++) {
        const a = pets[i], b = pets[j];
        ensure(a); ensure(b);
        if ((a.__social.cooldowns.get(b.id) || 0) > now) continue;
        const rel = relation(a, b);
        const rel2 = relation(b, a);
        const d = hyp(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
        const intensity = Math.abs(rel.affinity) + rel.love + rel.hate + rel.fear + rel.rivalry + rel2.affinity * 0.3;
        let score = (intensity + 0.18) * (d < 330 ? 1.35 : 0.8) + rand(0, 0.35);
        if (d > 620) score *= 0.55;
        if (a.state === 'hide' || b.state === 'hide') score *= 0.7;
        if (a.state === 'sing' || b.state === 'sing') score *= 0.8;
        candidates.push({ a, b, score });
      }
    }
    if (!candidates.length) return null;
    candidates.sort((x, y) => y.score - x.score);
    return candidates[Math.floor(Math.random() * Math.min(5, candidates.length))];
  }

  function chooseType(a, b) {
    const r = relation(a, b);
    const r2 = relation(b, a);
    const rel = {
      affinity: (r.affinity + r2.affinity) / 2,
      trust: (r.trust + r2.trust) / 2,
      love: (r.love + r2.love) / 2,
      hate: (r.hate + r2.hate) / 2,
      fear: Math.max(r.fear, r2.fear),
      rivalry: (r.rivalry + r2.rivalry) / 2
    };
    const gentleness = (trait(a, 'gentleness') + trait(b, 'gentleness')) / 2;
    if (rel.hate > 0.3 && rel.hate > rel.love && gentleness > 0.6 && Math.random() < 0.45) return 'reconcile';
    if (rel.fear > 0.55 && Math.random() < 0.55) return 'avoid';
    if (rel.hate > 0.45 && Math.random() < 0.65) return 'quarrel';
    if (rel.love > 0.56 && Math.random() < 0.65) return 'romance';
    if (a.joy < 0.35 || b.joy < 0.35) return 'comfort';
    if (a.energy < 0.28 || b.energy < 0.28) return 'comfort';
    if (rel.affinity > 0.24 && (trait(a, 'playfulness') + trait(b, 'playfulness')) / 2 > 0.45) {
      return Math.random() < 0.7 ? 'play' : 'gift';
    }
    if (rel.affinity > 0.1) return Math.random() < 0.7 ? 'talk' : 'gift';
    if (rel.rivalry > 0.5) return 'rivalry';
    return Math.random() < 0.6 ? 'meet' : 'talk';
  }

  function groupDance(now) {
    const c = chat();
    const pets = targetPets().filter(p => !p.sleeping && !p.dragging && p.state !== 'action' && (!c || c.pet !== p));
    if (pets.length < 3) return null;
    const trio = pets.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(4, pets.length));
    const center = {
      x: trio.reduce((s, p) => s + p.pos.x, 0) / trio.length,
      y: trio.reduce((s, p) => s + p.pos.y, 0) / trio.length
    };
    trio.forEach((p, i) => {
      const a = (i / trio.length) * Math.PI * 2;
      p.setState('dance', rand(3, 4.5), { x: center.x + Math.cos(a) * 55, y: center.y + Math.sin(a) * 45 });
      p.joy = clamp(p.joy + 0.08, 0, 1);
      p.emote('♪');
    });
    const w = world();
    if (w && w.burst) w.burst(center.x, center.y, 160, 22, 110);
    trio.forEach((p, i) => trio.slice(i + 1).forEach(q => {
      adjust(p, q, { affinity: 0.04, trust: 0.02 });
      adjust(q, p, { affinity: 0.035, trust: 0.02 });
    }));
    const line = `${trio.map(p => p.name).join(', ')} танцуют вместе.`;
    state.log.unshift({ type: 'groupDance', a: trio.map(p => p.name).join(', '), b: '', line, at: now });
    if (state.log.length > 30) state.log.length = 30;
    feed(line);
    return line;
  }

  function tick() {
    if (document.hidden) return;
    const a = app();
    if (!a || a.paused) return;
    ensureAll();
    const s = settings();
    if (s.social === false) return;
    const now = Date.now();
    const pets = targetPets();

    if (now - state.lastProximity > 3200 && pets.length) {
      state.lastProximity = now;
      const c = chat();
      for (let i = 0; i < pets.length; i++) {
        for (let j = i + 1; j < pets.length; j++) {
          const p = pets[i], q = pets[j];
          if (p.sleeping || q.sleeping || p.dragging || q.dragging) continue;
          if (c && (c.pet === p || c.pet === q)) continue;
          const d = hyp(p.pos.x - q.pos.x, p.pos.y - q.pos.y);
          if (d > 240) continue;
          const rel = relation(p, q);
          const rel2 = relation(q, p);
          if (rel.interactions < 1) continue;
          const joy = (p.joy + q.joy) / 2;
          const delta = (joy - 0.5) * 0.005 + (p.joy > 0.65 && q.joy > 0.65 ? 0.004 : 0);
          if (delta) {
            rel.affinity = clamp(rel.affinity + delta, -1, 1);
            rel2.affinity = clamp(rel2.affinity + delta, -1, 1);
            saveRelation(p, q, rel);
            saveRelation(q, p, rel2);
            syncFriends(p, q, rel);
            syncFriends(q, p, rel2);
          }
        }
      }
    }

    if (now >= state.nextAt) {
      const rate = clamp(Number(s.socialRate) || 65, 0, 100);
      state.nextAt = now + rand(7500, 14500) * (1.35 - rate / 100 * 0.7);
      const pair = choosePair(now);
      if (pair) {
        const type = chooseType(pair.a, pair.b);
        runInteraction(type, pair.a, pair.b);
      }
    }

    if (now >= state.nextGroupAt) {
      state.nextGroupAt = now + rand(26000, 52000) * (1.2 - (Number(settings().socialRate) || 65) / 100 * 0.5);
      if (pets.length >= 3 && Math.random() < 0.55) groupDance(now);
    }
  }

  function rename(oldKey, newKey) {
    if (!oldKey || !newKey || oldKey === newKey) return;
    const changed = {};
    for (const key of Object.keys(STORE)) {
      let next = key;
      if (key.startsWith('__seed')) {
        const parts = key.split('|');
        if (parts[1] === oldKey) next = parts[0] + '|' + newKey;
      } else {
        const parts = key.split('|');
        if (parts[0] === oldKey) parts[0] = newKey;
        if (parts[1] === oldKey) parts[1] = newKey;
        next = parts.join('|');
      }
      if (next !== key) {
        changed[next] = STORE[key];
        delete STORE[key];
      }
    }
    if (Object.keys(changed).length) {
      Object.assign(STORE, changed);
      saveStore();
    }
  }

  function command(action, actor, targetName) {    ensureAll();
    const target = findPet(targetName);
    if (!target || target === actor) {
      return { ok: false, text: `Я не нашёл такого компаньона. Сейчас в стае: ${targetPets().map(p => p.name).join(', ')}.` };
    }
    const map = {
      play: 'play', befriend: 'talk', comfort: 'comfort', reconcile: 'reconcile',
      gift: 'gift', quarrel: 'quarrel', talk: 'talk', avoid: 'avoid'
    };
    const type = map[action] || 'talk';
    const line = runInteraction(type, actor, target);
    if (!line) return { ok: false, text: 'Не получилось.' };
    action === 'befriend' ? adjust(actor, target, { affinity: 0.12, trust: 0.08, hate: -0.08 }) : null;
    action === 'reconcile' ? adjust(actor, target, { hate: -0.12, affinity: 0.1, fear: -0.04 }) : null;
    return { ok: true, text: line, target, type, relation: relation(actor, target) };
  }

  function describe() {
    if (!state.log.length) return 'В стае пока тихо. Все присматриваются друг к другу.';
    return state.log.slice(0, 4).map(item => item.line).join(' ');
  }

  function start() {
    ensureAll();
    const now = Date.now();
    state.nextAt = now + rand(8000, 14000);
    state.nextGroupAt = now + rand(30000, 55000);
    setInterval(tick, 3200);
    addEventListener('beforeunload', saveStore);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  global.LUMEN_SOCIAL = {
    ensure,
    ensureAll,
    relation,
    adjust,
    relationsFor,
    summaryFor,
    tagFor,
    linkStyle,
    findPet,
    rename,
    runInteraction,
    command,
    describe,
    tick,
    state,
    log: () => state.log.slice(),
    chemistry: (a, b) => chem(a, b)
  };
})(window);
