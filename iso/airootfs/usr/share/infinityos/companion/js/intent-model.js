/* =========================================================================
   intent-model.js — компактный классификатор интентов без LLM.

   Модель обучена офлайн (tools/train_intent_model.js): TF-IDF по словам и
   char n-граммам + центроиды классов. В браузере считается косинус по
   разреженным весам, поэтому инференс занимает миллисекунды.

   Модель НЕ заменяет штатный detect(). Она используется только как
   запасной сигнал, когда движок не смог понять фразу.
   ========================================================================= */

(function (global) {
  'use strict';

  const DATA = global.BOT_INTENT_MODEL || null;

  let featureIndex = null;
  let classes = [];
  let centroids = [];
  let idf = null;

  function build() {
    if (featureIndex) return;
    if (!DATA) {
      featureIndex = new Map();
      return;
    }

    classes = Array.isArray(DATA.intents) ? DATA.intents : [];
    centroids = Array.isArray(DATA.centroids) ? DATA.centroids : [];
    idf = Array.isArray(DATA.idf) ? DATA.idf : [];
    featureIndex = new Map((DATA.features || []).map((feature, index) => [feature, index]));
  }

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function features(text) {
    const value = normalize(text);
    if (!value) return [];

    const out = [];
    const words = value.split(' ');

    for (const word of words) {
      out.push('w:' + word);
      const padded = '^' + word + '$';
      for (let n = 3; n <= 5; n++) {
        for (let i = 0; i + n <= padded.length; i++) {
          out.push('c:' + padded.slice(i, i + n));
        }
      }
    }

    for (let i = 0; i + 1 < words.length; i++) {
      out.push('b:' + words[i] + '_' + words[i + 1]);
    }

    return out;
  }

  function predict(text) {
    build();

    if (!DATA || !classes.length) {
      return { intentId: null, score: 0, margin: 0, source: 'none' };
    }

    const counts = new Map();
    for (const feature of features(text)) {
      const index = featureIndex.get(feature);
      if (index == null) continue;
      counts.set(index, (counts.get(index) || 0) + 1);
    }

    if (!counts.size) {
      return { intentId: null, score: 0, margin: 0, source: 'none' };
    }

    const vector = new Map();
    let norm = 0;

    for (const [index, count] of counts) {
      const value = (1 + Math.log(count)) * (idf[index] || 1);
      vector.set(index, value);
      norm += value * value;
    }

    norm = Math.sqrt(norm) || 1;

    let best = -1;
    let bestScore = -Infinity;
    let second = -Infinity;

    for (let ci = 0; ci < centroids.length; ci++) {
      let score = 0;
      for (const [index, weight] of centroids[ci]) {
        const value = vector.get(index);
        if (!value) continue;
        score += value * (weight / 1000);
      }
      score /= norm;

      if (score > bestScore) {
        second = bestScore;
        bestScore = score;
        best = ci;
      } else if (score > second) {
        second = score;
      }
    }

    if (best < 0) {
      return { intentId: null, score: 0, margin: 0, source: 'none' };
    }

    return {
      intentId: classes[best],
      score: bestScore,
      margin: bestScore - Math.max(0, second),
      source: 'centroid'
    };
  }

  function info() {
    build();

    return {
      ready: !!(DATA && classes.length),
      intents: classes.length,
      features: featureIndex ? featureIndex.size : 0,
      bytes: DATA && DATA.features ? undefined : 0
    };
  }

  global.BotIntentModel = {
    predict,
    normalize,
    features,
    info,
    isReady: () => !!(DATA && DATA.intents && DATA.intents.length)
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotIntentModel;
  }
})(typeof window !== 'undefined' ? window : globalThis);
