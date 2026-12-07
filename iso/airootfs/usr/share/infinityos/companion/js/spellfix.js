/* =========================================================================
   spellfix.js — исправление опечаток и раскладки без внешних библиотек.

   Три механизма:
   - SymSpell: индекс удалений на edit distance 1;
   - раскладка: «ghbdtn» → «привет» и обратно;
   - char n-grams: запасное сравнение для кандидатов.

   Модуль консервативный: трогает только слова, которых нет в словаре,
   длиной от 4 символов, и только если нашёлся один явно лучший вариант.
   ========================================================================= */

(function (global) {
  'use strict';

  const RU_LAYOUT = 'йцукенгшщзхъфывапролджэячсмитьбю.ё';
  const EN_LAYOUT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";

  // Запасное усечение окончаний, если lexicon.js ещё не загружен.
  // Основной вариант — BotLexicon.stemLite, чтобы правила совпадали.
  const STEM_SUFFIX = /(иями|ями|ами|ией|иях|ого|его|ому|ему|ыми|ими|ешь|ишь|ете|ите|ует|уют|ает|ают|ить|ать|ять|ться|тся|ов|ев|ах|ях|ой|ый|ий|ая|яя|ое|ее|ые|ие|ую|юю|ем|ом|ам|ям|ли|ла|ло|ют|ут|ат|ят|ть|ся|сь|а|я|ы|и|у|ю|е|о)$/;

  const LAYOUT_RU_TO_EN = new Map();
  const LAYOUT_EN_TO_RU = new Map();

  for (let i = 0; i < RU_LAYOUT.length; i++) {
    LAYOUT_RU_TO_EN.set(RU_LAYOUT[i], EN_LAYOUT[i]);
    LAYOUT_EN_TO_RU.set(EN_LAYOUT[i], RU_LAYOUT[i]);
  }

  function normalizeToken(token) {
    return String(token || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]/gi, '');
  }

  function mapLayout(token, map) {
    let result = '';

    for (const char of token) {
      if (!map.has(char)) return '';
      result += map.get(char);
    }

    return result;
  }

  function levenshtein(a, b, limit) {
    if (a === b) return 0;
    if (!a || !b) return Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > limit) return limit + 1;

    const previous = new Array(b.length + 1);
    const current = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) previous[j] = j;

    for (let i = 1; i <= a.length; i++) {
      current[0] = i;
      let rowMin = current[0];

      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        current[j] = Math.min(
          previous[j] + 1,
          current[j - 1] + 1,
          previous[j - 1] + cost
        );
        if (current[j] < rowMin) rowMin = current[j];
      }

      if (rowMin > limit) return limit + 1;
      for (let j = 0; j <= b.length; j++) previous[j] = current[j];
    }

    return previous[b.length];
  }

  function bigrams(text) {
    const clean = ' ' + text + ' ';
    const result = new Set();
    for (let i = 0; i < clean.length - 1; i++) result.add(clean.slice(i, i + 2));
    return result;
  }

  function bigramSimilarity(a, b) {
    const A = bigrams(a);
    const B = bigrams(b);
    if (!A.size || !B.size) return 0;

    let intersection = 0;
    for (const item of A) if (B.has(item)) intersection++;
    return intersection / (A.size + B.size - intersection);
  }

  function generateDeletes(word, depth) {
    const result = new Set();
    result.add(word);

    let current = [word];
    for (let d = 0; d < depth; d++) {
      const next = [];
      for (const item of current) {
        if (item.length <= 2) continue;
        for (let i = 0; i < item.length; i++) {
          const variant = item.slice(0, i) + item.slice(i + 1);
          if (!result.has(variant)) {
            result.add(variant);
            next.push(variant);
          }
        }
      }
      current = next;
    }

    return result;
  }

  class SpellFix {
    constructor(options) {
      const config = options || {};
      this.maxEdit = config.maxEdit === 2 ? 2 : 1;
      this.minLength = config.minLength || 4;

      this.words = new Map();
      this.deletes = new Map();
      this.stems = new Set();
      this.stemsReady = false;

      this.addPayload(config.extra);
      this.addIntents(config.intents);
      if (Array.isArray(config.words)) {
        for (const word of config.words) this.addWord(word, 1);
      }
    }

    addPayload(payload) {
      // lexicon-extra.js: строка вида «слово:категория\nслово:категория».
      const data = payload && typeof payload.data === 'string' ? payload.data : '';
      if (!data) return;

      for (const line of data.split('\n')) {
        const colon = line.indexOf(':');
        if (colon <= 0) continue;
        this.addWord(line.slice(0, colon), 1);
      }
    }

    addIntents(intents) {
      if (!Array.isArray(intents)) return;

      for (const intent of intents) {
        const phrases = []
          .concat(Array.isArray(intent.examples) ? intent.examples : [])
          .concat(Array.isArray(intent.templates) ? intent.templates : []);

        for (const phrase of phrases) {
          for (const token of String(phrase || '').toLowerCase().split(/[^a-zа-яё0-9]+/)) {
            this.addWord(token, 5);
          }
        }
      }
    }

    addWord(rawWord, weight) {
      const word = normalizeToken(rawWord);
      if (!word || word.length < 2) return;

      this.words.set(word, Math.max(this.words.get(word) || 0, weight || 1));

      // Индекс удалений строим не для всех 18 тысяч слов сразу,
      // а лениво — при первом обращении к незнакомому слову.
      this.deletesReady = false;
      this.stemsReady = false;
    }

    stemOf(word) {
      const lexicon = global.BotLexicon;
      if (lexicon && typeof lexicon.stemLite === 'function') {
        return lexicon.stemLite(word);
      }

      return String(word || '').toLowerCase().replace(STEM_SUFFIX, '');
    }

    // Словоформа известного слова — это не опечатка. Без этой проверки
    // «мамой» (родительный падеж от «мама») заменялось на «самой».
    isKnownForm(token) {
      if (!token || token.length < 4) return false;

      if (!this.stemsReady) {
        for (const word of this.words.keys()) {
          const stem = this.stemOf(word);
          if (stem) this.stems.add(stem);
        }
        this.stemsReady = true;
      }

      const stem = this.stemOf(token);
      return !!stem && this.stems.has(stem);
    }

    ensureDeletes() {
      if (this.deletesReady) return;

      this.deletes.clear();
      for (const word of this.words.keys()) {
        if (word.length < this.minLength - 1) continue;
        for (const variant of generateDeletes(word, this.maxEdit)) {
          if (!this.deletes.has(variant)) this.deletes.set(variant, []);
          const list = this.deletes.get(variant);
          if (list.length < 24) list.push(word);
        }
      }

      this.deletesReady = true;
    }

    isKnown(word) {
      return this.words.has(normalizeToken(word));
    }

    candidatesFor(word) {
      this.ensureDeletes();

      const result = new Set();
      for (const variant of generateDeletes(word, this.maxEdit)) {
        const list = this.deletes.get(variant);
        if (!list) continue;
        for (const candidate of list) result.add(candidate);
      }

      return result;
    }

    correctToken(rawToken) {
      const token = normalizeToken(rawToken);
      if (!token || token.length < 2) return null;
      if (/\d/.test(token)) return null;
      if (this.isKnown(token)) return null;

      // Раскладку проверяем и для коротких слов: «rfr» → «как».
      const toRu = mapLayout(token, LAYOUT_EN_TO_RU);
      if (toRu && this.isKnown(toRu)) return toRu;

      const toEn = mapLayout(token, LAYOUT_RU_TO_EN);
      if (toEn && this.isKnown(toEn)) return toEn;

      // «Мама → мамой», «работа → работой»: словоформа известного слова
      // не требует исправления, даже если её нет в словаре дословно.
      if (this.isKnownForm(token)) return null;

      if (token.length < this.minLength) return null;

      let best = null;

      const consider = (candidate, distance, bonus) => {
        if (!candidate || candidate === token) return;
        if (distance > this.maxEdit) return;

        const weight = this.words.get(candidate) || 1;
        const score = distance * 10 - Math.min(weight, 20) * 0.1 - bonus;
        const similarity = bigramSimilarity(token, candidate);
        const finalScore = score - similarity;

        if (!best || finalScore < best.score) {
          best = { word: candidate, score: finalScore, distance, similarity };
        }
      };

      // 2) SymSpell по исходному слову и по его раскладочному варианту.
      const variants = new Set(this.candidatesFor(token));
      if (toRu) for (const item of this.candidatesFor(toRu)) variants.add(item);
      if (toEn) for (const item of this.candidatesFor(toEn)) variants.add(item);

      for (const candidate of variants) {
        const distance = Math.min(
          levenshtein(token, candidate, this.maxEdit),
          toRu ? levenshtein(toRu, candidate, this.maxEdit) : this.maxEdit + 1,
          toEn ? levenshtein(toEn, candidate, this.maxEdit) : this.maxEdit + 1
        );
        consider(candidate, distance, 0);
      }

      if (!best) return null;

      // Слишком далёкий по биграммам вариант не применяем: лучше оставить
      // слово как есть, чем заменить его случайным.
      if (best.distance > 0 && best.similarity < 0.35) return null;

      return best.word;
    }

    correct(text) {
      const source = String(text || '');
      const parts = source.split(/([a-zа-яё0-9]+)/i);
      const corrections = [];
      let changed = false;

      const fixed = parts.map(part => {
        if (!part || !/^[a-zа-яё0-9]+$/i.test(part)) return part;

        const replacement = this.correctToken(part);
        if (!replacement) return part;

        corrections.push({ from: part, to: replacement });
        changed = true;
        return replacement;
      }).join('');

      return {
        text: changed ? fixed : source,
        changed,
        corrections
      };
    }
  }

  global.BotSpellFix = {
    SpellFix,
    levenshtein,
    bigramSimilarity,
    mapLayout,
    RU_LAYOUT,
    EN_LAYOUT,
    LAYOUT_RU_TO_EN,
    LAYOUT_EN_TO_RU
  };
})(typeof window !== 'undefined' ? window : globalThis);
