/* =========================================================================
   fact-quality.js — грамматический гейт для базы фактов.

   База фактов собрана из разных источников, поэтому в ней встречаются
   обрубки, повторы заголовков, битые скобки и предложения без конца.
   Модуль не переписывает данные, а отбраковывает их на лету — и в поиске
   по энциклопедии, и в слоте {funFact}.
   ========================================================================= */

(function (global) {
  'use strict';

  const BAD_ENDINGS = new Set([
    'и', 'а', 'но', 'или', 'что', 'как', 'в', 'во', 'на', 'с', 'со', 'по',
    'для', 'из', 'от', 'до', 'при', 'о', 'об', 'за', 'над', 'под', 'без',
    'к', 'ко', 'у', 'же', 'ли', 'то', 'не', 'ни', 'это', 'этот', 'эта',
    'эти', 'который', 'которая', 'которые', 'чем', 'где', 'когда'
  ]);

  const BROKEN_PATTERNS = [
    /\?\s*:/,
    /:\s*:/,
    /,\s*\./,
    /\s—\s*$/,
    /\[\s*\]/
  ];

  function stripDiacritics(text) {
    return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function normalize(text) {
    return stripDiacritics(text)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function firstWord(text) {
    const match = String(text || '').trim().match(/^[A-Za-zА-Яа-яЁё0-9«"'(]+/);
    return match ? match[0] : '';
  }

  function hasBadEnding(text) {
    const raw = String(text || '').trim().replace(/[.!?…]+$/g, '').trim();
    if (!raw) return false;

    // «кто?» или «что?» — это вопрос в кавычках, а не обрубок.
    if (/[»"']\s*$/.test(raw)) return false;

    // Аббревиатуры и единицы измерения (м/с², км/ч, °C) не считаем словами.
    const tail = raw.match(/([A-Za-zА-Яа-яЁё0-9²³/]+)$/);
    if (!tail) return false;
    if (/[0-9²³/]/.test(tail[1])) return false;

    return BAD_ENDINGS.has(normalize(tail[1]));
  }

  function hasRepeatedWord(text) {
    // Повтор через точку («Летом. Летом») — нормальная речь,
    // а «что что» или «это это» — ошибка.
    return /([А-Яа-яЁёA-Za-z]{4,})[,\s]+\1\b/.test(String(text || ''));
  }

  function hasBalancedPairs(text) {
    const pairs = [['(', ')'], ['[', ']'], ['«', '»'], ['"', '"']];

    for (const [open, close] of pairs) {
      let depth = 0;
      for (const char of String(text)) {
        if (char === open) depth++;
        else if (char === close) depth--;
        if (depth < 0) return false;
      }
      if (depth !== 0) return false;
    }

    return true;
  }

  function repeatsQuestionTitle(text, question) {
    // Тире ищем в исходной строке: normalize() заменяет пунктуацию пробелами,
    // и «Заголовок — Заголовок — ...» иначе не увидеть.
    const raw = stripDiacritics(String(text || '')).toLowerCase();
    const dash = raw.indexOf(' — ');
    if (dash < 0) return false;

    const head = normalize(raw.slice(0, dash));
    const title = normalize(stripDiacritics(question));

    if (!head || !title || title.length < 3) return false;

    return head === title || head.startsWith(title + ' ') || title.startsWith(head + ' ');
  }

  function isGoodFact(text, question, options) {
    if (typeof text !== 'string') return false;

    const config = options || {};
    const value = text.trim();
    if (value.length < 30 || value.length > 430) return false;

    // Предложение должно быть законченным.
    if (!/[.!?…]$/.test(value)) return false;

    const first = firstWord(value);
    if (!first) return false;

    // Заглавная буква или латиница/цифра — нормально. Строчная кириллица
    // в начале факта почти всегда означает обрубок.
    if (/^[а-яё]/.test(first)) return false;

    if (!hasBalancedPairs(value)) return false;

    if (BROKEN_PATTERNS.some(pattern => pattern.test(value))) return false;

    const words = normalize(value).split(' ').filter(Boolean);
    if (words.length < 5) return false;

    if (hasBadEnding(value)) return false;
    if (hasRepeatedWord(value)) return false;

    // «связано с ним гравитацией» — творительный падеж без предлога.
    if (/(?:^|\s)связан[а-яё]*\s+(с|со)\s+(ним|ней|ними)\s+[а-яё]{4,}/i.test(value)) return false;

    // Дублирование заголовка в ответе («Путин, Владимир Владимирович —
    // Влади́мир Влади́мирович Пу́тин...») нормально для энциклопедии, но
    // плохо звучит как «интересный факт». Поэтому правило включается только
    // по запросу — для слота {funFact}.
    if (config.strictTitle && question && repeatsQuestionTitle(value, question)) return false;

    // Слишком много заглавных подряд — обычно это обрывок названия.
    const upper = (value.match(/[А-ЯЁ]/g) || []).length;
    if (upper > value.length * 0.65) return false;

    return true;
  }

  function filterFacts(list, questionOf, options) {
    if (!Array.isArray(list)) return [];

    const getQuestion = typeof questionOf === 'function'
      ? questionOf
      : row => (Array.isArray(row) ? row[0] : '');

    return list.filter(row => {
      const text = Array.isArray(row) ? row[1] : row;
      return isGoodFact(text, getQuestion(row), options);
    });
  }

  function report(list, options) {
    const rows = Array.isArray(list) ? list : [];
    let good = 0;

    for (const row of rows) {
      const text = Array.isArray(row) ? row[1] : row;
      if (isGoodFact(text, Array.isArray(row) ? row[0] : '', options)) good++;
    }

    return {
      total: rows.length,
      good,
      bad: rows.length - good,
      badShare: rows.length ? (rows.length - good) / rows.length : 0
    };
  }

  global.BotFactQuality = {
    isGoodFact,
    filterFacts,
    report
  };
})(typeof window !== 'undefined' ? window : globalThis);
