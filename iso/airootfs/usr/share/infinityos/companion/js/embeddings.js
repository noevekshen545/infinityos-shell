/* =========================================================================
   embeddings.js — статические subword-эмбеддинги для браузера.

   Никаких нейросетей во время работы: только таблица int8-векторов,
   косинус и хеширование символьных n-грамм, как в fastText.

   Модель не обязательна. Если данных нет, модуль честно отвечает
   isReady() === false, а движок продолжает работать на PPMI.

   Формат данных (window.BOT_EMBEDDINGS):
   {
     dim, words: [...],
     wordVectors: Int8Array | base64,
     bucketVectors: Int8Array | base64 | null,
     scales: number[] | Float32Array,
     minn, maxn, bucketCount,
     subwordMode: 'fasttext' | 'none',
     preprocess: { lower: true, foldYo: false }
   }
   ========================================================================= */

(function (global) {
  'use strict';

  const FNV_OFFSET = 2166136261;
  const FNV_PRIME = 16777619;

  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  let state = null;

  /* ----------------------------- утилиты ----------------------------- */

  function toInt8(value) {
    if (!value) return null;
    if (value instanceof Int8Array) return value;
    if (value instanceof Uint8Array) {
      return new Int8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    if (Array.isArray(value)) return Int8Array.from(value);
    if (typeof value === 'string') return base64ToInt8(value);
    return null;
  }

  function base64ToInt8(text) {
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(text, 'base64');
      return new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }

    const binary = global.atob(text);
    const out = new Int8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = (binary.charCodeAt(i) << 24) >> 24;
    }
    return out;
  }

  function normalizeWord(word, options) {
    let value = String(word || '');
    const pre = options || (state && state.preprocess) || {};

    if (pre.lower !== false) value = value.toLowerCase();
    if (pre.foldYo) value = value.replace(/ё/g, 'е');

    return value.replace(/^[^a-zа-я0-9]+|[^a-zа-я0-9]+$/gi, '');
  }

  function utf8Length(byte) {
    if (byte < 0x80) return 1;
    if (byte < 0xe0) return 2;
    if (byte < 0xf0) return 3;
    return 4;
  }

  // fastText хеширует байты как int8_t: для кириллицы (байты >= 0x80)
  // это даёт отрицательное значение, которое расширяется до uint32.
  // Беззнаковый вариант даёт совсем другие бакеты и мусорные векторы.
  function hashBytes(bytes) {
    let hash = FNV_OFFSET;
    for (let i = 0; i < bytes.length; i++) {
      const value = bytes[i] < 0x80 ? bytes[i] : bytes[i] - 0x100;
      hash ^= value;
      hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
  }

  // Повторяет Dictionary::computeSubwords из fastText:
  // слово оборачивается в <...>, n-граммы считаются по кодпоинтам,
  // но хешируются по UTF-8 байтам.
  function subwordBuckets(word, options) {
    if (!encoder) return [];

    const bytes = encoder.encode('<' + word + '>');
    const bounds = [];

    for (let i = 0; i < bytes.length;) {
      bounds.push(i);
      i += utf8Length(bytes[i]);
    }
    bounds.push(bytes.length);

    const minn = options.minn;
    const maxn = options.maxn;
    const bucketCount = options.bucketCount;
    const codePoints = bounds.length - 1;
    const result = [];

    for (let start = 0; start < codePoints; start++) {
      for (let n = 1; n <= maxn && start + n <= codePoints; n++) {
        if (n < minn) continue;
        if (n === 1 && (start === 0 || start + n === codePoints)) continue;

        const from = bounds[start];
        const to = bounds[start + n];
        const bucket = hashBytes(bytes.subarray(from, to)) % bucketCount;
        result.push(bucket);
      }
    }

    return result;
  }

  /* --------------------------- конфигурация -------------------------- */

  function configure(raw) {
    if (!raw || !raw.dim || !Array.isArray(raw.words)) return false;

    const dim = Number(raw.dim);
    const words = raw.words.map(word => String(word));
    const wordVectors = toInt8(raw.wordVectors);
    const bucketVectors = toInt8(raw.bucketVectors);
    const scales = raw.scales instanceof Float32Array
      ? raw.scales
      : Float32Array.from(raw.scales || []);

    if (!dim || !wordVectors || wordVectors.length !== words.length * dim) return false;
    if (scales.length !== dim) return false;

    const bucketCount = bucketVectors ? Number(raw.bucketCount || 0) : 0;
    if (bucketVectors && (!bucketCount || bucketVectors.length !== bucketCount * dim)) {
      return false;
    }

    const wordIndex = new Map();
    for (let i = 0; i < words.length; i++) wordIndex.set(words[i], i);

    // Индекс для OOV-фолбэка по морфологии: первые и последние 4 символа.
    const prefixIndex = new Map();
    const suffixIndex = new Map();

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (word.length < 4) continue;

      const prefix = word.slice(0, 4);
      const suffix = word.slice(-4);

      if (!prefixIndex.has(prefix)) prefixIndex.set(prefix, []);
      if (!suffixIndex.has(suffix)) suffixIndex.set(suffix, []);

      if (prefixIndex.get(prefix).length < 64) prefixIndex.get(prefix).push(i);
      if (suffixIndex.get(suffix).length < 64) suffixIndex.get(suffix).push(i);
    }

    state = {
      dim,
      words,
      wordIndex,
      wordVectors,
      bucketVectors,
      bucketCount,
      scales,
      minn: Number(raw.minn || 0),
      maxn: Number(raw.maxn || 0),
      subwordMode: raw.subwordMode || (bucketVectors ? 'fasttext' : 'none'),
      preprocess: Object.assign({ lower: true, foldYo: false }, raw.preprocess || {}),
      prefixIndex,
      suffixIndex
    };

    return true;
  }

  function configureFromBinary(buffer) {
    if (!buffer || buffer.byteLength < 19) return false;

    const view = new DataView(buffer);
    const magic = String.fromCharCode(
      view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
    );

    if (magic !== 'BEMB' || view.getUint8(4) !== 1) return false;

    const dim = view.getUint16(5, true);
    const minn = view.getUint8(7);
    const maxn = view.getUint8(8);
    const subwordMode = view.getUint8(9) ? 'fasttext' : 'none';
    const bucketCount = view.getUint32(11, true);
    const wordCount = view.getUint32(15, true);

    let offset = 19;
    const scales = new Float32Array(dim);

    for (let i = 0; i < dim; i++) {
      scales[i] = view.getFloat32(offset + i * 4, true);
    }
    offset += dim * 4;

    const wordVectors = new Int8Array(buffer, offset, wordCount * dim);
    offset += wordCount * dim;

    let bucketVectors = null;
    if (bucketCount) {
      bucketVectors = new Int8Array(buffer, offset, bucketCount * dim);
      offset += bucketCount * dim;
    }

    const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
    const words = [];

    for (let i = 0; i < wordCount; i++) {
      const length = view.getUint16(offset, true);
      offset += 2;

      const bytes = new Uint8Array(buffer, offset, length);
      offset += length;

      if (decoder) {
        words.push(decoder.decode(bytes));
      } else {
        let word = '';
        for (let j = 0; j < bytes.length; j++) word += String.fromCharCode(bytes[j]);
        words.push(word);
      }
    }

    return configure({
      dim,
      words,
      wordVectors,
      bucketVectors,
      scales,
      minn,
      maxn,
      bucketCount,
      subwordMode,
      preprocess: { lower: true, foldYo: false }
    });
  }

  function init() {
    if (state) return true;
    if (global.BOT_EMBEDDINGS) return configure(global.BOT_EMBEDDINGS);
    return false;
  }

  function isReady() {
    return !!state;
  }

  function stats() {
    if (!state) {
      return { ready: false, words: 0, dim: 0, buckets: 0, mode: 'none' };
    }

    return {
      ready: true,
      words: state.words.length,
      dim: state.dim,
      buckets: state.bucketCount,
      mode: state.subwordMode
    };
  }

  /* ----------------------------- векторы ----------------------------- */

  function dequantRow(matrix, index, dim, scales) {
    const out = new Float32Array(dim);
    const offset = index * dim;

    for (let d = 0; d < dim; d++) {
      out[d] = matrix[offset + d] * scales[d];
    }

    return out;
  }

  function average(vectors, dim) {
    if (!vectors.length) return null;

    const out = new Float32Array(dim);
    for (const vector of vectors) {
      for (let d = 0; d < dim; d++) out[d] += vector[d];
    }

    for (let d = 0; d < dim; d++) out[d] /= vectors.length;
    return out;
  }

  function morphologicalFallback(word) {
    if (!state || word.length < 4) return null;

    const candidates = new Set();
    const prefix = state.prefixIndex.get(word.slice(0, 4)) || [];
    const suffix = state.suffixIndex.get(word.slice(-4)) || [];

    for (const index of prefix) candidates.add(index);
    for (const index of suffix) candidates.add(index);

    if (!candidates.size) {
      // Совсем незнакомое слово: берём первые буквы как самый слабый сигнал.
      const first = word.slice(0, 3);
      for (let i = 0; i < state.words.length && candidates.size < 8; i++) {
        if (state.words[i].startsWith(first)) candidates.add(i);
      }
    }

    if (!candidates.size) return null;

    const scored = [];

    for (const index of candidates) {
      const candidate = state.words[index];
      let score = 0;

      const maxPrefix = Math.min(candidate.length, word.length, 8);
      while (score < maxPrefix && candidate[score] === word[score]) score++;

      let tail = 0;
      const maxSuffix = Math.min(candidate.length, word.length, 8);
      while (
        tail < maxSuffix &&
        candidate[candidate.length - 1 - tail] === word[word.length - 1 - tail]
      ) tail++;

      scored.push({ index, score: score + tail * 1.2 });
    }

    scored.sort((a, b) => b.score - a.score);

    const vectors = scored.slice(0, 8).map(item =>
      dequantRow(state.wordVectors, item.index, state.dim, state.scales)
    );

    return average(vectors, state.dim);
  }

  function subwordFallback(word) {
    if (!state || !state.bucketVectors || state.subwordMode !== 'fasttext') return null;

    const buckets = subwordBuckets(word, state);
    if (!buckets.length) return null;

    const vectors = buckets.map(bucket =>
      dequantRow(state.bucketVectors, bucket, state.dim, state.scales)
    );

    return average(vectors, state.dim);
  }

  function wordVector(word) {
    if (!init()) return null;

    const key = normalizeWord(word);
    if (!key) return null;

    const index = state.wordIndex.get(key);

    if (index !== undefined) {
      const row = dequantRow(state.wordVectors, index, state.dim, state.scales);

      if (state.subwordMode !== 'fasttext') return row;

      // fastText: вектор слова = среднее вектора слова и его n-грамм.
      const buckets = subwordBuckets(key, state);
      if (!buckets.length) return row;

      const vectors = [row].concat(buckets.map(bucket =>
        dequantRow(state.bucketVectors, bucket, state.dim, state.scales)
      ));

      return average(vectors, state.dim);
    }

    return subwordFallback(key) || morphologicalFallback(key);
  }

  function tokensOf(text) {
    return String(text || '')
      .toLowerCase()
      .split(/[^a-zа-я0-9]+/i)
      .filter(token => token.length >= 2);
  }

  function textVector(text) {
    if (!init()) return null;

    const vectors = tokensOf(text)
      .map(wordVector)
      .filter(Boolean);

    if (!vectors.length) return null;
    return average(vectors, state.dim);
  }

  function dot(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
  }

  function norm(vector) {
    return Math.sqrt(dot(vector, vector));
  }

  function cosine(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    const denominator = norm(a) * norm(b);
    return denominator ? dot(a, b) / denominator : 0;
  }

  function similarity(a, b) {
    const left = textVector(a);
    const right = textVector(b);
    return cosine(left, right);
  }

  function nearest(word, limit) {
    if (!init()) return [];

    const query = wordVector(word);
    if (!query) return [];

    const queryNorm = norm(query);
    if (!queryNorm) return [];

    const top = [];
    const count = Math.max(1, Math.min(50, Number(limit) || 10));

    // Сравниваем полные векторы (слово + субворды) с обеих сторон:
    // у fastText строка слова сама по себе не равна смыслу слова.
    for (let i = 0; i < state.words.length; i++) {
      const vector = wordVector(state.words[i]);
      if (!vector) continue;

      const denominator = queryNorm * norm(vector);
      const score = denominator ? dot(query, vector) / denominator : 0;

      if (top.length < count) {
        top.push({ word: state.words[i], score });
        top.sort((a, b) => b.score - a.score);
      } else if (score > top[top.length - 1].score) {
        top[top.length - 1] = { word: state.words[i], score };
        top.sort((a, b) => b.score - a.score);
      }
    }

    return top;
  }

  // Асинхронная загрузка нужна только если бот запущен с локального сервера.
  // При открытии index.html напрямую (file://) используйте embeddings-data.js.
  async function load(url) {
    if (!global.fetch) return false;

    try {
      const response = await global.fetch(url);
      if (!response.ok) return false;

      const data = await response.json();
      return configure(data.meta ? Object.assign({}, data.meta, data) : data);
    } catch (error) {
      return false;
    }
  }

  async function loadBinary(url) {
    if (!global.fetch) return false;

    try {
      const response = await global.fetch(url);
      if (!response.ok) return false;

      return configureFromBinary(await response.arrayBuffer());
    } catch (error) {
      return false;
    }
  }

  global.BotEmbeddings = {
    configure,
    configureFromBinary,
    loadBinary,
    init,
    load,
    isReady,
    stats,
    wordVector,
    textVector,
    similarity,
    cosine,
    nearest,
    hashBytes: text => hashBytes(encoder.encode(text)),
    subwordBuckets: word => (init() ? subwordBuckets(normalizeWord(word), state) : [])
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BotEmbeddings;
  }
})(typeof window !== 'undefined' ? window : globalThis);
