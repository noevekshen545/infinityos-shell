/* =========================================================================
   faq-retrieval.js — поиск проверенного ответа по эмбеддингам.

   Используется только как страховка при низкой уверенности движка:
   если тема не распознана, но фраза близка к проверенной реплике из
   золотого датасета, отвечаем её ответом. Всё локально, без сетей.
   ========================================================================= */

(function (global) {
  'use strict';

  function cosine(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    if (!na || !nb) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }

  const HINTS = [
    [/засн|усн|спать|сон|бессон|смен/, 'sleep'],
    [/начальник|шеф|руководител|босс/, 'boss'],
    [/зарплат|деньг|преми|долг|оплат/, 'salary'],
    [/поссор|ссор|конфликт|обид|жена|муж|парн|девушк|расстал/, 'conflict'],
    [/тревог|паник|страшн|боюсь/, 'mood_anxious'],
    [/устал|нет сил|выгор|вымотал/, 'mood_tired'],
    [/одинок|никому|не с кем/, 'mood_lonely'],
    [/работ|собеседован|уволен/, 'work'],
    [/уч[её]б|экзамен|зачёт|сесси|диплом/, 'study'],
    [/ребен|ребён|сын|доч/, 'children'],
    [/родител|мама|мать|отец|папа/, 'parents']
  ];

  const RELATED = {
    sleep: ['sleep', 'health', 'mood_tired', 'evening'],
    boss: ['boss', 'work', 'colleagues', 'conflict'],
    salary: ['salary', 'work', 'boss', 'money'],
    conflict: ['conflict', 'love', 'family', 'friends'],
    mood_anxious: ['mood_anxious', 'stress', 'self_esteem'],
    mood_tired: ['mood_tired', 'sleep', 'health', 'stress'],
    mood_lonely: ['mood_lonely', 'friends', 'miss'],
    work: ['work', 'boss', 'colleagues', 'salary'],
    study: ['study', 'exam', 'programming'],
    children: ['children', 'parents', 'family'],
    parents: ['parents', 'family', 'conflict']
  };

  function topicHint(query) {
    const norm = String(query || '').toLowerCase().replace(/ё/g, 'е');
    const hit = HINTS.find(([re]) => re.test(norm));
    return hit ? hit[1] : null;
  }

  function retrieve(query, threshold) {
    const index = global.BOT_FAQ_INDEX;
    const embeddings = global.BotEmbeddings;
    if (!Array.isArray(index) || !index.length) return null;
    if (!embeddings || !embeddings.isReady || !embeddings.isReady()) return null;

    const vector = embeddings.textVector(query);
    if (!vector || !vector.length) return null;

    const hint = topicHint(query);
    const allowed = hint ? new Set(RELATED[hint] || [hint]) : null;

    const ranked = [];
    for (const item of index) {
      if (!item || !item.v) continue;
      ranked.push({ item, score: cosine(vector, item.v) });
    }
    ranked.sort((a, b) => b.score - a.score);

    const min = Number.isFinite(threshold) ? threshold : 0.76;
    for (const row of ranked.slice(0, 5)) {
      if (row.score < min) break;
      if (allowed && !allowed.has(row.item.intent)) continue;
      return { text: row.item.a, intent: row.item.intent, score: row.score };
    }

    return null;
  }

  global.BotFaq = { retrieve, size: () => (global.BOT_FAQ_INDEX || []).length };
})(typeof window !== 'undefined' ? window : globalThis);
