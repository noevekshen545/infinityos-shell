/* =========================================================================
   tools.js — 25 встроенных инструментов бота (без интернета и LLM)
   Каждый инструмент распознаётся регуляркой по сырому сообщению.
   tryRun(raw) возвращает {text, effect?} или null.
   ========================================================================= */

(function (global) {
  'use strict';

  function clean(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function num(value) {
    if (!Number.isFinite(value)) return 'не число';
    const rounded = Math.round(value * 1e10) / 1e10;
    return String(rounded).replace('.', ',');
  }

  /* ---------------------- числа прописью ---------------------- */

  function pluralRu(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  const WORDS_ONES_MALE = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const WORDS_ONES_FEMALE = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
  const WORDS_TEENS = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
  const WORDS_TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
  const WORDS_HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];
  const WORDS_SCALES = [
    ['тысяча', 'тысячи', 'тысяч', true],
    ['миллион', 'миллиона', 'миллионов', false],
    ['миллиард', 'миллиарда', 'миллиардов', false]
  ];

  function triadToWords(value, female) {
    const words = [];
    const hundreds = Math.floor(value / 100);
    const tens = Math.floor(value / 10) % 10;
    const ones = value % 10;

    if (hundreds) words.push(WORDS_HUNDREDS[hundreds]);
    if (tens === 1) {
      words.push(WORDS_TEENS[ones]);
    } else {
      if (tens) words.push(WORDS_TENS[tens]);
      if (ones) words.push((female ? WORDS_ONES_FEMALE : WORDS_ONES_MALE)[ones]);
    }
    return words.join(' ');
  }

  function numberToWordsRu(value) {
    let n = Math.floor(Math.abs(Number(value)));
    if (!Number.isFinite(n)) return '';
    if (n === 0) return 'ноль';

    const parts = [];
    let group = 0;

    while (n > 0 && group < 4) {
      const part = n % 1000;
      if (part) {
        const scale = group > 0 ? WORDS_SCALES[group - 1] : null;
        let words = triadToWords(part, scale ? scale[3] : false);
        if (scale) words += ` ${pluralRu(part, scale[0], scale[1], scale[2])}`;
        parts.unshift(words.trim());
      }
      n = Math.floor(n / 1000);
      group++;
    }

    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function randomInt(min, max) {
    min = Math.ceil(min);
    max = Math.floor(max);
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function numbersOf(text) {
    return (String(text).replace(/,/g, '.').match(/-?\d+(?:\.\d+)?/g) || [])
      .map(Number)
      .filter(Number.isFinite);
  }

  function gcd2(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = b; b = a % b; a = t; }
    return a;
  }

  function median(list) {
    const sorted = list.slice().sort((a, b) => a - b);
    if (!sorted.length) return NaN;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function mode(list) {
    const counts = new Map();
    for (const value of list) counts.set(value, (counts.get(value) || 0) + 1);
    let best = null;
    let bestCount = 0;
    for (const [value, count] of counts) {
      if (count > bestCount) { best = value; bestCount = count; }
    }
    return best;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function formatDate(date) {
    return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`;
  }

  function formatTime(date) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function parseDateToken(token) {
    const text = String(token || '').trim();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(text)) {
      const [y, m, d] = text.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    if (/^\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}$/.test(text)) {
      let [d, m, y] = text.split(/[.\-/]/).map(Number);
      if (y < 100) y += 2000;
      return new Date(y, m - 1, d);
    }
    return null;
  }

  /* ------------------------- безопасный калькулятор ------------------ */

  function evalExpression(input) {
    const source = String(input)
      .replace(/,/g, '.')
      .replace(/[×х]/gi, '*')
      .replace(/÷/g, '/')
      .replace(/\s+/g, '');

    if (!source) throw new Error('empty');
    if (!/^[0-9+\-*/^().]+$/.test(source)) throw new Error('bad chars');

    let pos = 0;

    function peek() { return source[pos]; }
    function eat(ch) { if (source[pos] === ch) { pos++; return true; } return false; }

    function parseNumber() {
      const start = pos;
      while (pos < source.length && /[0-9.]/.test(source[pos])) pos++;
      if (start === pos) throw new Error('number expected');
      const value = Number(source.slice(start, pos));
      if (!Number.isFinite(value)) throw new Error('bad number');
      return value;
    }

    function parsePrimary() {
      if (eat('(')) {
        const value = parseSum();
        if (!eat(')')) throw new Error(') expected');
        return value;
      }
      return parseNumber();
    }

    function parseUnary() {
      if (eat('-')) return -parseUnary();
      if (eat('+')) return parseUnary();
      return parsePrimary();
    }

    function parsePower() {
      const base = parseUnary();
      if (eat('^')) return Math.pow(base, parsePower());
      return base;
    }

    function parseProduct() {
      let value = parsePower();
      while (true) {
        if (eat('*')) value *= parsePower();
        else if (eat('/')) value /= parsePower();
        else break;
      }
      return value;
    }

    function parseSum() {
      let value = parseProduct();
      while (true) {
        if (eat('+')) value += parseProduct();
        else if (eat('-')) value -= parseProduct();
        else break;
      }
      return value;
    }

    const result = parseSum();
    if (pos !== source.length) throw new Error('trailing');
    if (!Number.isFinite(result)) throw new Error('not finite');
    return result;
  }

  /* ------------------------------ единицы ---------------------------- */

  const UNIT_ALIASES = {
    'мм': { dim: 'length', factor: 0.001 },
    'миллиметр': { dim: 'length', factor: 0.001 },
    'см': { dim: 'length', factor: 0.01 },
    'сантиметр': { dim: 'length', factor: 0.01 },
    'м': { dim: 'length', factor: 1 },
    'метр': { dim: 'length', factor: 1 },
    'км': { dim: 'length', factor: 1000 },
    'километр': { dim: 'length', factor: 1000 },
    'дюйм': { dim: 'length', factor: 0.0254 },
    'фут': { dim: 'length', factor: 0.3048 },
    'ярд': { dim: 'length', factor: 0.9144 },
    'миля': { dim: 'length', factor: 1609.344 },

    'г': { dim: 'mass', factor: 1 },
    'грамм': { dim: 'mass', factor: 1 },
    'кг': { dim: 'mass', factor: 1000 },
    'килограмм': { dim: 'mass', factor: 1000 },
    'т': { dim: 'mass', factor: 1000000 },
    'тонна': { dim: 'mass', factor: 1000000 },
    'фунт': { dim: 'mass', factor: 453.59237 },
    'унция': { dim: 'mass', factor: 28.349523125 },

    'с': { dim: 'time', factor: 1 },
    'сек': { dim: 'time', factor: 1 },
    'секунда': { dim: 'time', factor: 1 },
    'мин': { dim: 'time', factor: 60 },
    'минута': { dim: 'time', factor: 60 },
    'ч': { dim: 'time', factor: 3600 },
    'час': { dim: 'time', factor: 3600 },
    'день': { dim: 'time', factor: 86400 },
    'сутки': { dim: 'time', factor: 86400 },

    'б': { dim: 'data', factor: 1 },
    'байт': { dim: 'data', factor: 1 },
    'кб': { dim: 'data', factor: 1024 },
    'мб': { dim: 'data', factor: 1024 * 1024 },
    'гб': { dim: 'data', factor: 1024 * 1024 * 1024 },
    'тб': { dim: 'data', factor: 1024 * 1024 * 1024 * 1024 }
  };

  function normalizeUnit(raw) {
    const key = String(raw || '').toLowerCase().replace(/[.,]/g, '');

    if (UNIT_ALIASES[key]) return UNIT_ALIASES[key];

    const found = Object.keys(UNIT_ALIASES)
      .filter(unit => unit.length > 1 && key.startsWith(unit))
      .sort((a, b) => b.length - a.length)[0];

    return found ? UNIT_ALIASES[found] : null;
  }

  const UNIT_PLURAL = {
    'миллиметр': 'миллиметров', 'сантиметр': 'сантиметров', 'метр': 'метров',
    'километр': 'километров', 'дюйм': 'дюймов', 'фут': 'футов', 'ярд': 'ярдов',
    'миля': 'миль', 'грамм': 'грамм', 'килограмм': 'килограммов', 'тонна': 'тонн',
    'фунт': 'фунтов', 'унция': 'унций', 'секунда': 'секунд', 'минута': 'минут',
    'час': 'часов', 'день': 'дней', 'сутки': 'суток', 'байт': 'байт',
    'мм': 'мм', 'см': 'см', 'м': 'м', 'км': 'км', 'г': 'г', 'кг': 'кг',
    'т': 'т', 'с': 'с', 'сек': 'сек', 'мин': 'мин', 'ч': 'ч', 'б': 'Б',
    'кб': 'КБ', 'мб': 'МБ', 'гб': 'ГБ', 'тб': 'ТБ'
  };

  function unitLabel(raw) {
    const key = String(raw || '').toLowerCase().replace(/[.,]/g, '');
    if (UNIT_PLURAL[key]) return UNIT_PLURAL[key];

    const found = Object.keys(UNIT_PLURAL)
      .filter(unit => unit.length > 1 && key.startsWith(unit))
      .sort((a, b) => b.length - a.length)[0];

    return found ? UNIT_PLURAL[found] : raw;
  }

  const TEMPERATURE_UNITS = {
    'c': 'C', 'ц': 'C', 'цельсий': 'C', 'цельсия': 'C',
    'f': 'F', 'ф': 'F', 'фаренгейт': 'F', 'фаренгейта': 'F',
    'k': 'K', 'к': 'K', 'кельвин': 'K', 'кельвина': 'K'
  };

  /* ------------------------------- Морзе ----------------------------- */

  const MORSE = {
    'а': '.-', 'б': '-...', 'в': '.--', 'г': '--.', 'д': '-..', 'е': '.',
    'ж': '...-', 'з': '--..', 'и': '..', 'й': '.---', 'к': '-.-', 'л': '.-..',
    'м': '--', 'н': '-.', 'о': '---', 'п': '.--.', 'р': '.-.', 'с': '...',
    'т': '-', 'у': '..-', 'ф': '..-.', 'х': '....', 'ц': '-.-.', 'ч': '---.',
    'ш': '----', 'щ': '--.-', 'ъ': '--.--', 'ы': '-.--', 'ь': '-..-',
    'э': '..-..', 'ю': '..--', 'я': '.-.-',
    '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
    '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.'
  };

  /* --------------------------- инструменты --------------------------- */

  class BotTools {
    constructor(engine) {
      this.engine = engine;
      // Таймеры напоминаний храним отдельно от состояния: они не
      // сериализуются и не должны мешать сохранению/завершению процесса.
      this.timers = new Map();
    }

    get state() {
      return this.engine.state;
    }

    rememberTodo(text) {
      if (!Array.isArray(this.state.todo)) this.state.todo = [];
      this.state.todo.push({ text: clean(text).slice(0, 160), done: false, time: Date.now() });
      this.engine.save();
    }

    rememberNote(text) {
      if (!Array.isArray(this.state.notes)) this.state.notes = [];
      this.state.notes.push({ text: clean(text).slice(0, 240), time: Date.now() });
      if (this.state.notes.length > 100) this.state.notes.shift();
      this.engine.save();
    }

    /* ----------------------- напоминания ----------------------------- */

    reminderList() {
      if (!Array.isArray(this.state.reminders)) this.state.reminders = [];
      return this.state.reminders;
    }

    saveReminders() {
      this.engine.save();
    }

    scheduleReminder(reminder) {
      if (typeof setTimeout !== 'function') return;
      if (!reminder || reminder.done) return;
      if (this.timers.has(reminder.id)) return;

      const delay = Math.max(0, reminder.at - Date.now());

      const fire = () => {
        this.timers.delete(reminder.id);
        if (reminder.done) return;
        reminder.done = true;
        reminder.firedAt = Date.now();
        this.saveReminders();

        const text = `⏰ Напоминание: ${reminder.text}`;
        if (typeof this.engine.onMessage === 'function') this.engine.onMessage(text);
        else if (typeof console !== 'undefined') console.log(text);
      };

      const remember = timer => {
        // В Node таймер не должен удерживать процесс (тесты, CLI).
        if (timer && typeof timer.unref === 'function') timer.unref();
        this.timers.set(reminder.id, timer);
      };

      // setTimeout не умеет задержки больше ~24,8 дней — разбиваем.
      if (delay > 2147483000) {
        remember(setTimeout(() => {
          this.timers.delete(reminder.id);
          this.scheduleReminder(reminder);
        }, 2147483000));
        return;
      }

      remember(setTimeout(fire, delay));
    }

    cancelReminderTimer(id) {
      if (!this.timers.has(id)) return;
      const timer = this.timers.get(id);
      if (timer && typeof clearTimeout === 'function') clearTimeout(timer);
      this.timers.delete(id);
    }

    addReminder(at, text) {
      const reminders = this.reminderList();
      const reminder = {
        id: 'rem_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        text: clean(text).slice(0, 240) || 'напоминание',
        at,
        createdAt: Date.now(),
        done: false
      };

      reminders.push(reminder);
      if (reminders.length > 100) reminders.shift();
      this.scheduleReminder(reminder);
      this.saveReminders();
      return reminder;
    }

    restoreReminders() {
      if (typeof setTimeout !== 'function') return;

      for (const reminder of this.reminderList()) {
        if (!reminder || reminder.done || !Number.isFinite(reminder.at)) continue;
        if (reminder.at <= Date.now()) {
          reminder.done = true;
          reminder.missed = true;
          continue;
        }
        this.scheduleReminder(reminder);
      }

      this.saveReminders();
      this.restoreSchedules();
    }

    /* ------------------- ежедневные расписания ----------------------- */

    scheduleList() {
      if (!Array.isArray(this.state.schedules)) this.state.schedules = [];
      return this.state.schedules;
    }

    addDailySchedule(hour, minute, text) {
      const schedules = this.scheduleList();
      const item = {
        id: 'sch_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        hour,
        minute,
        text: clean(text).slice(0, 200) || 'утренний брифинг',
        kind: 'daily',
        createdAt: Date.now()
      };

      schedules.push(item);
      if (schedules.length > 50) schedules.shift();
      this.scheduleDailyItem(item);
      this.saveReminders();
      return item;
    }

    scheduleDailyItem(item) {
      if (typeof setTimeout !== 'function' || !item) return;

      const timerId = 'daily_' + item.id;
      if (this.timers.has(timerId)) return;

      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), item.hour, item.minute, 0, 0);
      if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);

      const delay = Math.max(0, next.getTime() - now.getTime());

      const fire = () => {
        this.timers.delete(timerId);
        const message = /брифинг/i.test(item.text) && typeof this.engine.morningBriefingText === 'function'
          ? this.engine.morningBriefingText()
          : item.text;

        if (typeof this.engine.onMessage === 'function') this.engine.onMessage(message);
        else if (typeof console !== 'undefined') console.log(message);

        this.scheduleDailyItem(item);
      };

      const timer = setTimeout(fire, Math.min(delay, 2147483000));
      if (timer && typeof timer.unref === 'function') timer.unref();
      this.timers.set(timerId, timer);
    }

    restoreSchedules() {
      if (typeof setTimeout !== 'function') return;
      for (const item of this.scheduleList()) {
        if (!item || item.kind !== 'daily') continue;
        this.scheduleDailyItem(item);
      }
    }

    /* ----------------------- привычки -------------------------------- */

    habitList() {
      if (!Array.isArray(this.state.habits)) this.state.habits = [];
      return this.state.habits;
    }

    habitKey(date) {
      const value = date || new Date();
      const year = value.getFullYear();
      const month = String(value.getMonth() + 1).padStart(2, '0');
      const day = String(value.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    habitStreak(habit) {
      const done = new Set(Array.isArray(habit.done) ? habit.done : []);
      let cursor = new Date();
      if (!done.has(this.habitKey(cursor))) cursor.setDate(cursor.getDate() - 1);
      let streak = 0;
      while (done.has(this.habitKey(cursor))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
      return streak;
    }

    habitWeek(habit) {
      const done = new Set(Array.isArray(habit.done) ? habit.done : []);
      let count = 0;
      for (let i = 0; i < 7; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        if (done.has(this.habitKey(date))) count++;
      }
      return count;
    }

    /* ------------------------- бюджет -------------------------------- */

    expenseList() {
      if (!Array.isArray(this.state.expenses)) this.state.expenses = [];
      return this.state.expenses;
    }

    budgetAnswer(text) {
      const norm = text.toLowerCase().replace(/ё/g, 'е');
      const expenses = this.expenseList();

      if (/^(?:мои расходы|бюджет за месяц|сколько я потратил|расходы за месяц|сколько осталось от бюджета)$/.test(norm)) {
        const now = new Date();
        const month = expenses.filter(item => {
          const date = new Date(item.at);
          return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
        });
        const total = month.reduce((sum, item) => sum + item.amount, 0);
        const byCategory = new Map();

        for (const item of month) {
          byCategory.set(item.category, (byCategory.get(item.category) || 0) + item.amount);
        }

        const lines = [`Расходы за этот месяц: ${Math.round(total)} ₽.`];
        if (byCategory.size) {
          const top = Array.from(byCategory.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
          lines.push('По категориям: ' + top.map(([name, sum]) => `${name} — ${Math.round(sum)} ₽`).join(', ') + '.');
        }

        const limit = Number(this.state.budgetLimit) || 0;
        if (limit > 0) {
          const left = limit - total;
          lines.push(left >= 0
            ? `Лимит ${Math.round(limit)} ₽, осталось ${Math.round(left)} ₽.`
            : `Лимит ${Math.round(limit)} ₽, перерасход ${Math.round(Math.abs(left))} ₽.`);
          if (left < 0) lines.push('Сократи одну категорию на 10% — это обычно безболезненнее, чем отказываться от всего.');
        }

        return { text: lines.join('\n') };
      }

      const limit = norm.match(/^(?:лимит|бюджет)(?:\s+на\s+месяц)?\s*[:\-—]?\s*([\d.,]+)/);
      if (limit) {
        const value = Number(limit[1].replace(/\s/g, '').replace(',', '.'));
        if (!Number.isFinite(value) || value <= 0) return { text: 'Назови сумму: «лимит на месяц 30000».' };
        this.state.budgetLimit = value;
        this.engine.save();
        return { text: `Лимит на месяц: ${Math.round(value)} ₽. Скажи «мои расходы», чтобы увидеть остаток.` };
      }

      const expense = norm.match(/^(?:потратил[а]?|расход|заплатил[а]?|оплатил[а]?)\s+([\d.,]+)\s*(?:₽|руб[а-яё]*)?\s*(?:на|за)?\s*(.*)$/);
      if (expense) {
        const amount = Number(expense[1].replace(/\s/g, '').replace(',', '.'));
        if (!Number.isFinite(amount) || amount <= 0) return { text: 'Назови сумму: «потратил 500 на еду».' };
        const category = clean(expense[2] || 'прочее').trim() || 'прочее';

        expenses.push({ amount, category, at: Date.now() });
        if (expenses.length > 1000) expenses.shift();
        this.engine.save();

        const now = new Date();
        const monthTotal = expenses
          .filter(item => {
            const date = new Date(item.at);
            return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
          })
          .reduce((sum, item) => sum + item.amount, 0);

        return {
          text: `Записал расход: ${Math.round(amount)} ₽ на «${category}». За месяц — ${Math.round(monthTotal)} ₽. ` +
            'Скажи «мои расходы», чтобы увидеть категории и остаток лимита.'
        };
      }

      return null;
    }

    habitAnswer(text) {
      const norm = text.toLowerCase().replace(/ё/g, 'е');
      const habits = this.habitList();

      if (/^(?:мои привычки|статистика привычек|трекер привычек)$/.test(norm)) {
        if (!habits.length) return { text: 'Привычек пока нет. Пример: «добавь привычку читать 20 минут».' };
        const lines = habits.map((habit, index) => {
          const streak = this.habitStreak(habit);
          const week = this.habitWeek(habit);
          const today = Array.isArray(habit.done) && habit.done.includes(this.habitKey()) ? 'сегодня отмечено' : 'сегодня не отмечено';
          return `${index + 1}. ${habit.name} — серия ${streak} дн., за 7 дней ${week}/7, ${today}.`;
        });
        return { text: `Мои привычки:\n${lines.join('\n')}` };
      }

      const add = norm.match(/^(?:добавь|новая|заведи)\s+привычку\s*[:\-—]?\s*(.+)$/);
      if (add) {
        const name = clean(add[1]).slice(0, 80);
        if (!name) return { text: 'Напиши название привычки: «добавь привычку читать 20 минут».' };
        if (habits.some(item => item.name.toLowerCase() === name.toLowerCase())) {
          return { text: `Привычка «${name}» уже есть.` };
        }
        habits.push({ id: 'habit_' + Date.now(), name, done: [], createdAt: Date.now() });
        this.engine.save();
        return { text: `Добавил привычку «${name}». Отмечай: «отметь привычку ${name}».` };
      }

      const strictMark = norm.match(/^(?:отметь|выполнил[а]?|сделал[а]?)\s+привычку\s+(.+)$/);
      const looseMark = norm.match(/^(?:отметь|выполнил[а]?|сделал[а]?)\s+(.+)$/);
      let mark = strictMark;

      if (!mark && looseMark) {
        const candidate = clean(looseMark[1]).replace(/\s+сегодня$/i, '').trim().toLowerCase();
        if (habits.some(item => item.name.toLowerCase() === candidate || item.name.toLowerCase().includes(candidate))) {
          mark = looseMark;
        }
      }

      if (mark) {
        const rawName = clean(mark[1]).replace(/\s+сегодня$/i, '').trim();
        const habit = habits.find(item => item.name.toLowerCase() === rawName.toLowerCase()) ||
          habits.find(item => item.name.toLowerCase().includes(rawName.toLowerCase()));

        if (!habit) {
          return { text: `Не нашёл привычку «${rawName}». Добавь её: «добавь привычку ${rawName}».` };
        }

        if (!Array.isArray(habit.done)) habit.done = [];
        const today = this.habitKey();
        if (!habit.done.includes(today)) habit.done.push(today);
        this.engine.save();

        return {
          text: `Отметил «${habit.name}» на сегодня. Серия: ${this.habitStreak(habit)} дн., за 7 дней ${this.habitWeek(habit)}/7.`
        };
      }

      const remove = norm.match(/^(?:удали|убери)\s+привычку\s+(.+)$/);
      if (remove) {
        const name = clean(remove[1]).trim();
        const index = habits.findIndex(item => item.name.toLowerCase() === name.toLowerCase());
        if (index < 0) return { text: `Привычка «${name}» не найдена.` };
        habits.splice(index, 1);
        this.engine.save();
        return { text: `Привычка «${name}» удалена.` };
      }

      return null;
    }

    dailyScheduleAnswer(text) {
      const norm = text.toLowerCase().replace(/ё/g, 'е');

      if (/^(?:мои\s+расписания|покажи\s+расписания|какие\s+ежедневные\s+напоминания)$/.test(norm)) {
        const schedules = this.scheduleList();
        if (!schedules.length) return { text: 'Ежедневных расписаний нет. Пример: «каждый день в 8 утра утренний брифинг».' };
        const lines = schedules.map((item, index) =>
          `${index + 1}. ${String(item.hour).padStart(2, '0')}:${String(item.minute).padStart(2, '0')} — ${item.text}`
        );
        return { text: `Ежедневные расписания:\n${lines.join('\n')}` };
      }

      const remove = norm.match(/^(?:удали|отмени)\s+расписание\s+(\d+)/);
      if (remove) {
        const index = Number(remove[1]) - 1;
        const schedules = this.scheduleList();
        const item = schedules[index];
        if (!item) return { text: 'Такого расписания нет.' };
        this.cancelReminderTimer('daily_' + item.id);
        schedules.splice(index, 1);
        this.saveReminders();
        return { text: `Расписание «${item.text}» удалено.` };
      }

      const match = norm.match(/^(?:каждый\s+день|каждое\s+утро|каждый\s+вечер)\s+в\s+(\d{1,2})(?:[:.](\d{2}))?\s*(утра|вечера|дня|ночи)?\s*(?:—|-|:)?\s*(.+)$/);
      if (!match) return null;

      let hour = Number(match[1]);
      const minute = Number(match[2] || 0);
      const suffix = match[3] || '';
      const body = clean(match[4] || '').trim();

      if (hour > 23 || minute > 59) return { text: 'Проверь время: часы 0–23, минуты 0–59.' };
      if ((suffix === 'вечера' || suffix === 'ночи') && hour < 12) hour += 12;
      if (!body) return { text: 'Что делать каждый день? Пример: «каждый день в 8 утра утренний брифинг».' };

      const item = this.addDailySchedule(hour, minute, body);
      return {
        text: `Хорошо, каждый день в ${String(item.hour).padStart(2, '0')}:${String(item.minute).padStart(2, '0')} — ${item.text}. ` +
          'Расписание сохранено и будет повторяться, пока страница открыта.'
      };
    }

    parseReminderTime(norm) {
      const now = new Date();

      // «через 10 минут», «через полчаса», «через 2 часа 30 минут»
      const relative = norm.match(/через\s+(.+?)(?:\s+(?:что|чтобы|сказать|напомнить)\b|$)/);
      if (relative) {
        let totalMs = 0;
        const partRe = /(\d+)\s*(секунд[а-яё]*|сек|минут[а-яё]*|мин|час[а-яё]*|ч|день|дня|дней|сут[а-яё]*)/g;
        let match;
        let found = false;

        while ((match = partRe.exec(relative[1]))) {
          found = true;
          const amount = Number(match[1]);
          const unit = match[2];
          if (/сек/.test(unit)) totalMs += amount * 1000;
          else if (/мин/.test(unit)) totalMs += amount * 60000;
          else if (/час|^ч$/.test(unit)) totalMs += amount * 3600000;
          else totalMs += amount * 86400000;
        }

        if (!found && /полчас/.test(relative[1])) { totalMs = 30 * 60000; found = true; }
        if (!found && /полтора\s+час/.test(relative[1])) { totalMs = 90 * 60000; found = true; }
        // «через час», «через минуту», «через сутки» — без цифры.
        if (!found && /(?:^|\s)час(?:\s|$)/.test(relative[1])) { totalMs = 3600000; found = true; }
        if (!found && /(?:^|\s)минут[уы]?(?:\s|$)/.test(relative[1])) { totalMs = 60000; found = true; }
        if (!found && /(?:^|\s)сутки(?:\s|$)/.test(relative[1])) { totalMs = 86400000; found = true; }

        if (found && totalMs > 0) return new Date(now.getTime() + totalMs);
      }

      // «в 9:00», «в 9.30», «в 18 30», «в 9 часов»
      const absolute = norm.match(/(?:^|\s)в\s+(\d{1,2})(?:\s*[:.\s]\s*(\d{2}))?\s*(?:час\w*|утра|вечера|дня|ночи)?/);
      if (absolute) {
        let hour = Number(absolute[1]);
        const minute = Number(absolute[2] || 0);

        if (hour > 23 || minute > 59) return null;

        const isEvening = /вечера|ночи/.test(norm);
        if (isEvening && hour < 12) hour += 12;
        if (/дня/.test(norm) && hour < 12 && hour < 6) hour += 12;

        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
        if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
        return target;
      }

      // «завтра в ...»
      const tomorrow = norm.match(/завтра(?:\s+в\s+(\d{1,2})(?:\s*[:.\s]\s*(\d{2}))?)?/);
      if (tomorrow) {
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1,
          Number(tomorrow[1] || 9), Number(tomorrow[2] || 0), 0, 0);
        return target;
      }

      return null;
    }

    parseReminderText(text) {
      return clean(
        text
          .replace(/^(?:напомни(?:\s+мне)?|запомни(?:\s+что)?|не забудь)\s*/i, '')
          .replace(/^через\s+(?:\d+\s*(?:секунд[а-яё]*|сек|минут[а-яё]*|мин|час[а-яё]*|ч|день|дня|дней|сут[а-яё]*)\s*)+/i, '')
          .replace(/^через\s+[^,]{1,40}?(?:\s+(?:что|чтобы)\b|\s*[,;—-]\s*)/i, '')
          .replace(/\s*через\s+(?:\d+\s*)?(?:секунд[а-яё]*|сек|минут[а-яё]*|мин|час[а-яё]*|ч|день|дня|дней|сут[а-яё]*|полчас[а-яё]*|полтора\s+час[а-яё]*)\s*$/i, '')
          .replace(/^в\s+\d{1,2}(?:\s*[:.\s]\s*\d{2})?\s*(?:час\w*|утра|вечера|дня|ночи)?\s*(?:что|чтобы)?\s*/i, '')
          .replace(/^завтра\s*(?:в\s+\d{1,2}(?:\s*[:.\s]\s*\d{2})?)?\s*(?:что|чтобы)?\s*/i, '')
          .replace(/^(?:что|чтобы)\s+/i, '')
          .replace(/^мне\s+надо\s+/i, '')
          .trim()
      );
    }

    reminderAnswer(text) {
      const norm = text.toLowerCase().replace(/ё/g, 'е');

      const listMatch = /^(?:мои\s+)?напоминания$|^(?:список|покажи)\s+напоминани[а-яё]*$|^что\s+напомнить/.test(norm);
      if (listMatch) {
        const active = this.reminderList().filter(item => !item.done && item.at > Date.now());
        if (!active.length) return { text: 'Активных напоминаний нет. Пример: «напомни через 10 минут проверить чайник».' };
        const lines = active
          .sort((a, b) => a.at - b.at)
          .map((item, index) => `${index + 1}. ${formatDate(new Date(item.at))} ${formatTime(new Date(item.at))} — ${item.text}`);
        return { text: `Напоминания:\n${lines.join('\n')}` };
      }

      const cancelMatch = norm.match(/^(?:отмени|удали)\s+напоминание\s+(\d+)/);
      if (cancelMatch) {
        const active = this.reminderList().filter(item => !item.done && item.at > Date.now())
          .sort((a, b) => a.at - b.at);
        const index = Number(cancelMatch[1]) - 1;
        if (!active[index]) return { text: 'Такого напоминания нет.' };
        const target = active[index];
        this.cancelReminderTimer(target.id);
        target.done = true;
        target.cancelled = true;
        this.saveReminders();
        return { text: `Напоминание «${target.text}» отменено.` };
      }

      const clearMatch = /^(?:очисти|удали|отмени)\s+(?:все\s+)?напоминания(?:\s|$)/.test(norm);
      if (clearMatch) {
        for (const item of this.reminderList()) this.cancelReminderTimer(item.id);
        this.state.reminders = [];
        this.saveReminders();
        return { text: 'Все напоминания удалены.' };
      }

      const wantsReminder = /(?:^|\s)(напомни|напоминание|не забудь)(?:\s|$)/.test(norm) ||
        (/^запомни\s+что\s+/.test(norm) && /(?:^|\s)в\s+\d{1,2}(?:\s*[:.\s]\s*\d{2})?/.test(norm));

      if (!wantsReminder) return null;

      const at = this.parseReminderTime(norm);

      if (!at) {
        return {
          text: 'Не понял время. Скажи так: «напомни через 10 минут позвонить» или «напомни в 18:30 про встречу».'
        };
      }

      const body = this.parseReminderText(text);
      if (!body) {
        return { text: 'Что именно напомнить? Пример: «напомни через 10 минут выключить чайник».' };
      }

      const reminder = this.addReminder(at.getTime(), body);
      return {
        text: `Запомнил: ${formatDate(new Date(reminder.at))} в ${formatTime(new Date(reminder.at))} — ${reminder.text}.`
      };
    }

    help() {
      return [
        'Инструменты (≈70, всё локально):',
        '',
        'МАТЕМАТИКА',
        '• «2+2», «посчитай 2*(3+4)^2» — калькулятор',
        '• «20% от 250», «на сколько процентов 120 больше 100»',
        '• «корень из 16», «2 в степени 10»',
        '• «sin 30», «косинус 60», «тангенс 45»',
        '• «логарифм 100», «ln 10», «log по основанию 2 из 8»',
        '• «180 градусов в радианы»',
        '• «реши x^2-5x+6=0» — квадратное уравнение',
        '• «пропорция 2/3 = x/9»',
        '• «среднее 1 2 3 4», «медиана ...», «мода ...», «сумма ...»',
        '• «нод 12 18», «нок 12 18», «факториал 6»',
        '• «простое ли 17», «фибоначчи 10»',
        '',
        'ГЕОМЕТРИЯ',
        '• «площадь прямоугольника 3 на 4», «периметр прямоугольника 3 4»',
        '• «площадь круга 5», «длина окружности 5»',
        '• «площадь треугольника 6 4» или «площадь треугольника 3 4 5»',
        '• «площадь трапеции 5 7 3», «площадь ромба 6 4»',
        '• «площадь квадрата 5», «периметр квадрата 5»',
        '• «объём куба 3», «объём шара 5», «объём цилиндра 3 5»',
        '• «объём конуса 3 5», «объём параллелепипеда 2 3 4»',
        '',
        'ФИНАНСЫ И БЫТ',
        '• «скидка 20% на 1500», «наценка 30% на 1000»',
        '• «ндс 20% от 1000», «выдели ндс 20% из 1200»',
        '• «чаевые 15% от 2000»',
        '• «простой процент 100000 под 10% на 2 года»',
        '• «сложный процент 100000 под 10% на 2 года»',
        '• «кредит 1000000 под 12% на 5 лет»',
        '• «скорость 120 км за 2 часа», «расход 8 л на 100 км, путь 250 км»',
        '• «имт 70 180»',
        '',
        'ДАТЫ',
        '• «сколько дней до 2027-01-01», «сколько дней между 2026-01-01 и 2026-12-31»',
        '• «сколько дней до моего дня рождения»',
        '• «мои важные даты» — день рождения, семья и напоминания',
        '• «возраст 10.05.1990», «какой день недели 2027-01-01»',
        '• «какая неделя года», «unix время»',
        '',
        'ТЕКСТ И ДАННЫЕ',
        '• «переверни привет», «сколько слов в ...», «палиндром ли ...»',
        '• «42 в двоичное», «255 в шестнадцатеричную»',
        '• «2026 в римское», «цезарь 3 привет», «морзе привет»',
        '• «base64 привет», «расшифруй base64 ...»',
        '• «хэш привет», «транслит привет»',
        '• «верхний регистр текст», «нижний регистр текст»',
        '• «отсортируй 3, 1, 2», «убери дубликаты кот, кот, пёс»',
        '• «замени в тексте "кот сидел" кот на пёс»',
        '',
        'ПЕРЕВОД RU ⇄ EN',
        '• «переведи на английский: привет, как дела?»',
        '• «переведи на русский: good morning»',
        '• «как будет по-английски: спасибо»',
        '',
        'ДЛИННЫЕ ТЕКСТЫ',
        '• «напиши статью про сон»',
        '• «составь план по теме работа»',
        '• «напиши письмо про путешествие»',
        '• «объясни подробно, что такое фотосинтез»',
        '• «сочинение про Марс»',
        '',
        'СЛУЧАЙНОСТЬ И КОДЫ',
        '• «монетка», «кубик d20», «случайное число от 1 до 100»',
        '• «пароль 16», «uuid», «выбери из чай, кофе, сок»',
        '',
        'БЫТОВЫЕ СЦЕНАРИИ',
        '• «план на день: позвонить маме, доделать отчёт»',
        '• «план на неделю: дочитать книгу, сходить в зал, доделать отчёт»',
        '• «список покупок: молоко, хлеб, яблоки»',
        '• «матрица решений: офис, удалёнка | деньги, время, стресс»',
        '• «добавь привычку читать 20 минут», «мои привычки»',
        '• «потратил 500 на еду», «мои расходы», «лимит на месяц 30000»',
        '• «1000 метров сколько км», «площадь прямоугольника 5 на 3»',
        '• «утренний брифинг», «каждый день в 8 утра утренний брифинг»',
        '• «сгенерируй пароль 16», «отформатируй json: {"a":1}»',
        '• «кредит 500000 на 5 лет под 12%»',
        '• «во сколько лечь, чтобы встать в 7:00», «который час в Токио»',
        '• «как ускорить компьютер», «как перенести данные на новый ноутбук»',
        '• «что приготовить из курицы и риса», «рецепт борща»',
        '• «помоги выбрать между новой работой и текущей»',
        '• «плюсы и минусы переезда»',
        '• «что подарить маме»',
        '• «как отказать коллеге»',
        '• «как извиниться перед другом»',
        '• «раздели счёт 2400 на 4», «чаевые 15% от 2000»',
        '• «что выгоднее 300 г за 120 или 500 г за 180»',
        '• «переведи 20 градусов в фаренгейты»',
        '• «прописью 1250», «сколько слов в тексте ...»',
        '• «через сколько дней лето», «сколько дней до нового года»',
        '',
        'ЗАМЕТКИ И НАПОМИНАНИЯ',
        '• «мой день» — напоминания и дела на сегодня',
        '• «мой прогресс» — что сделано и что осталось',
        '• «заметка идея проекта», «мои заметки»',
        '• «добавь задачу купить хлеб», «список дел»',
        '• «напомни через 10 минут выключить чайник»',
        '• «напомни в 18:30 позвонить маме», «мои напоминания»',
        '',
        'Справка: «инструменты».'
      ].join('\n');
    }

    run(action, raw) {
      const text = String(raw || '');
      const norm = text.toLowerCase().replace(/ё/g, 'е');

      try {
        switch (action) {
          case 'tool_translate': {
            if (!global.BotTranslate) return { text: 'Переводчик недоступен.' };
            return { text: global.BotTranslate.translate(text).text };
          }

          case 'tool_calc': {
            const expr = text
              .replace(/^(посчитай|вычисли|рассчитай|сколько будет|реши)\s*/i, '')
              .replace(/\s*(равно|ответ)\s*$/i, '');
            const result = evalExpression(expr);
            let advice = '';

            if (/%/.test(expr)) {
              advice = ' Это доля от целого; для скидки вычти результат из исходной суммы.';
            } else if (Math.abs(result) >= 1000) {
              advice = ' Если это деньги, проверь округление и валюту.';
            } else {
              advice = ' Проверил по шагам; если нужно, могу разобрать вычисление.';
            }

            return { text: `${clean(expr)} = ${num(result)}.${advice}` };
          }

          case 'tool_percent': {
            const match = norm.match(/([\d.,]+)\s*%?\s*(?:процент[а-яё]*\s*)?(?:от|из)\s*([\d.,]+)/);
            if (!match) return { text: 'Формат: «20% от 250».' };
            const part = Number(match[1].replace(',', '.'));
            const whole = Number(match[2].replace(',', '.'));
            return { text: `${num(part)}% от ${num(whole)} = ${num(part / 100 * whole)}` };
          }

          case 'tool_temperature': {
            const nums = numbersOf(norm);
            if (!nums.length) return { text: 'Формат: «переведи 20 градусов в фаренгейты».' };
            const value = nums[0];
            const parts = norm.split(/\s*(?:->|→)\s*|\s+в\s+/);
            const left = parts[0] || '';
            const right = parts[1] || '';

            const scaleOf = part => {
              if (/фаренгейт|°\s*f|\bf\b/.test(part)) return 'F';
              if (/кельвин|°\s*k|\bk\b/.test(part)) return 'K';
              if (/цельс|°\s*c|\bc\b|градус|°/.test(part)) return 'C';
              return '';
            };

            const from = scaleOf(left) || 'C';
            const to = scaleOf(right);
            if (!to) return { text: 'Уточни, во что перевести: цельсий, фаренгейт или кельвин.' };

            let celsius = value;
            if (from === 'F') celsius = (value - 32) * 5 / 9;
            if (from === 'K') celsius = value - 273.15;

            let result = celsius;
            if (to === 'F') result = celsius * 9 / 5 + 32;
            if (to === 'K') result = celsius + 273.15;

            return { text: `${num(value)}°${from} = ${num(result)}°${to}` };
          }

          case 'tool_unit': {
            const source = String(text || '').toLowerCase().replace(/ё/g, 'е');
            let value = null;
            let fromRaw = '';
            let toRaw = '';
            let match = null;

            // «сколько км в 1000 метров?»
            match = norm.match(/сколько\s+([a-zа-я]+)\s+в\s+([\d.,-]+)\s*([a-zа-я]+)/);
            if (match) {
              toRaw = match[1];
              value = Number(match[2].replace(',', '.'));
              fromRaw = match[3];
            }

            // «1000 метров сколько км?»
            if (!match) {
              match = norm.match(/([\d.,-]+)\s*([a-zа-я]+)\s*(?:это\s*)?сколько\s*([a-zа-я]+)?/);
              if (match) {
                value = Number(match[1].replace(',', '.'));
                fromRaw = match[2];
                toRaw = match[3] || '';
              }
            }

            // «5 км в метры», «5 км -> м»
            if (!match) {
              match = norm.match(/([\d.,-]+)\s*(?:градус[а-яё]*\s*)?([a-zа-я]+)\s*(?:в|->|→)\s*(?:градус[а-яё]*\s*)?([a-zа-я]+)/);
              if (match) {
                value = Number(match[1].replace(',', '.'));
                fromRaw = match[2];
                toRaw = match[3];
              }
            }

            // «1 км = ?»
            if (!match) {
              match = source.match(/([\d.,-]+)\s*([a-zа-я]+)\s*=\s*\?/);
              if (match) {
                value = Number(match[1].replace(',', '.'));
                fromRaw = match[2];
                toRaw = '';
              }
            }

            if (!match) return { text: 'Формат: «5 км в метры» или «1000 метров сколько км».' };

            const hasTemp = (raw) => Object.prototype.hasOwnProperty.call(TEMPERATURE_UNITS, raw) ||
              (raw.length === 1 && TEMPERATURE_UNITS[raw]);

            if (hasTemp(fromRaw) && hasTemp(toRaw)) {
              const fromTemp = TEMPERATURE_UNITS[fromRaw] || TEMPERATURE_UNITS[fromRaw[0]];
              const toTemp = TEMPERATURE_UNITS[toRaw] || TEMPERATURE_UNITS[toRaw[0]];

              if (!fromTemp || !toTemp) return { text: 'Не понял единицы температуры. Пример: «100 f в c».' };

              let celsius = value;
              if (fromTemp === 'F') celsius = (value - 32) * 5 / 9;
              if (fromTemp === 'K') celsius = value - 273.15;

              let result = celsius;
              if (toTemp === 'F') result = celsius * 9 / 5 + 32;
              if (toTemp === 'K') result = celsius + 273.15;

              return { text: `${num(value)}°${fromTemp} = ${num(result)}°${toTemp}` };
            }

            const from = normalizeUnit(fromRaw);
            if (!from) return { text: 'Не знаю такую единицу. Попробуй: мм, см, м, км, кг, г, л, мин, час, мб, гб.' };

            // Без целевой единицы показываем основные эквиваленты.
            if (!toRaw) {
              const GROUPS = {
                length: ['м', 'см', 'мм', 'км'],
                mass: ['г', 'кг', 'т'],
                time: ['с', 'мин', 'ч'],
                data: ['кб', 'мб', 'гб', 'тб']
              };
              const units = GROUPS[from.dim] || [];
              const parts = units
                .map(unit => ({ unit, info: normalizeUnit(unit) }))
                .filter(item => item.info && Math.abs(item.info.factor - from.factor) > 1e-9)
                .map(item => `${num(value * from.factor / item.info.factor)} ${unitLabel(item.unit)}`);

              return {
                text: parts.length
                  ? `${num(value)} ${fromRaw} = ${parts.join(' = ')}`
                  : 'Уточни, во что перевести: например, «1 км в метры».'
              };
            }

            const to = normalizeUnit(toRaw);
            if (!to) return { text: 'Не знаю такие единицы. Попробуй: мм, см, м, км, кг, г, л, мин, час, мб, гб.' };
            if (from.dim !== to.dim) return { text: 'Это разные величины — так перевести нельзя.' };

            return { text: `${num(value)} ${fromRaw} = ${num(value * from.factor / to.factor)} ${unitLabel(toRaw)}` };
          }

          case 'tool_gcd': {
            const numbers = (norm.match(/\d+/g) || []).map(Number);
            if (numbers.length < 2) return { text: 'Формат: «нод 12 18» или «нок 12 18».' };

            const gcd = (a, b) => {
              a = Math.abs(a); b = Math.abs(b);
              while (b) { [a, b] = [b, a % b]; }
              return a;
            };

            const gcdAll = numbers.reduce((a, b) => gcd(a, b));
            const lcmAll = numbers.reduce((a, b) => Math.abs(a * b) / gcd(a, b));
            const isLcm = /нок|наименьшее общее/.test(norm);

            return { text: `${isLcm ? 'НОК' : 'НОД'}(${numbers.join(', ')}) = ${isLcm ? lcmAll : gcdAll}` };
          }

          case 'tool_factorial': {
            const n = Number((norm.match(/\d+/) || [])[0] || 0);
            if (n < 0 || n > 170) return { text: 'Нужно число от 0 до 170.' };
            let result = 1;
            for (let i = 2; i <= n; i++) result *= i;
            return { text: `${n}! = ${num(result)}` };
          }

          case 'tool_prime': {
            const n = Number((norm.match(/\d+/) || [])[0] || 0);
            if (n < 2) return { text: `${n} — не простое число.` };
            let prime = true;
            for (let i = 2; i * i <= n; i++) {
              if (n % i === 0) { prime = false; break; }
            }
            return { text: `${n} — ${prime ? 'простое число' : 'составное число'}.` };
          }

          case 'tool_random': {
            const range = norm.match(/от\s*(\d+)\s*до\s*(\d+)/);
            const min = range ? Number(range[1]) : 1;
            const max = range ? Number(range[2]) : 100;
            return { text: `Случайное число: ${randomInt(min, max)}` };
          }

          case 'tool_coin':
            return { text: `Монетка: ${pick(['орёл', 'решка'])}.` };

          case 'tool_dice': {
            const d = norm.match(/d\s*(\d+)/);
            const sides = d ? Number(d[1]) : 6;
            const count = (norm.match(/(\d+)\s*(?:кубик|d\d+)/) || [])[1];
            const total = count ? Math.min(Number(count), 10) : 1;
            const rolls = Array.from({ length: total }, () => randomInt(1, sides));
            return { text: `Кубик d${sides}: ${rolls.join(', ')} (сумма ${rolls.reduce((a, b) => a + b, 0)})` };
          }

          case 'tool_password': {
            const length = Math.min(64, Math.max(6, Number((norm.match(/\d+/) || [])[0] || 16)));
            const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*';
            let password = '';
            for (let i = 0; i < length; i++) password += chars[randomInt(0, chars.length - 1)];
            return { text: `Пароль (${length} символов):\n${password}` };
          }

          case 'tool_uuid': {
            const uuid = (global.crypto && global.crypto.randomUUID)
              ? global.crypto.randomUUID()
              : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
                  const r = Math.random() * 16 | 0;
                  return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
                });
            return { text: `UUID: ${uuid}` };
          }

          case 'tool_pick': {
            const rawList = text.replace(/^(выбери|выберите)(\s+из)?\s*/i, '');
            const options = rawList.split(/\s*(?:,|\sили\s)\s*/).map(clean).filter(Boolean);
            if (options.length < 2) return { text: 'Формат: «выбери из чай, кофе, сок».' };
            return { text: `Я выбираю: ${pick(options)}.` };
          }

          case 'tool_reverse': {
            const body = text.replace(/^переверни\s*/i, '');
            return { text: `Перевёрнуто: ${Array.from(body).reverse().join('')}` };
          }

          case 'tool_wordcount': {
            const body = text
              .replace(/^(?:сколько\s+(?:слов|символов|знаков)(?:\s+(?:в|во)\s+(?:тексте|фразе|строке|предложении))?|слов\s+в\s+тексте|длина\s+текста|статистика\s+текста)\s*/i, '')
              .trim();
            const content = body.replace(/^[«"']|[»"']$/g, '').trim();
            if (!content) return { text: 'Формат: «сколько слов в тексте привет мир».' };
            const words = (content.match(/[А-Яа-яЁёA-Za-z0-9-]+/g) || []).length;
            const charsAll = content.length;
            const chars = content.replace(/\s/g, '').length;
            return { text: `Слов: ${words}\nСимволов: ${charsAll} (без пробелов ${chars}).` };
          }

          case 'tool_binary': {
            const n = Number((norm.match(/\d+/) || [])[0] || 0);
            return { text: `${n} в двоичной системе: ${n.toString(2)}` };
          }

          case 'tool_roman': {
            const n = Number((norm.match(/\d+/) || [])[0] || 0);
            if (n < 1 || n > 3999) return { text: 'Римские цифры поддерживают числа от 1 до 3999.' };
            const table = [
              [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'],
              [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'],
              [5, 'V'], [4, 'IV'], [1, 'I']
            ];
            let rest = n;
            let roman = '';
            for (const [value, symbol] of table) {
              while (rest >= value) { roman += symbol; rest -= value; }
            }
            return { text: `${n} римскими цифрами: ${roman}` };
          }

          case 'tool_caesar': {
            const match = text.match(/цезар[а-я]*\s*(-?\d+)?\s+(.+)/i);
            if (!match) return { text: 'Формат: «цезарь 3 привет».' };
            const shift = Number(match[1] || 3);
            const body = match[2];
            const encoded = Array.from(body).map(char => {
              const code = char.charCodeAt(0);
              if (code >= 1040 && code <= 1103) {
                const base = code <= 1071 ? 1040 : 1072;
                return String.fromCharCode(base + ((code - base + shift + 32) % 32));
              }
              if (code >= 65 && code <= 90) return String.fromCharCode(65 + ((code - 65 + shift + 26) % 26));
              if (code >= 97 && code <= 122) return String.fromCharCode(97 + ((code - 97 + shift + 26) % 26));
              return char;
            }).join('');
            return { text: `Шифр Цезаря (сдвиг ${shift}): ${encoded}` };
          }

          case 'tool_morse': {
            const body = text.replace(/^морзе\s+/i, '').toLowerCase();
            const encoded = Array.from(body).map(char => {
              if (char === ' ') return '/';
              return MORSE[char] || char;
            }).join(' ');
            return { text: `Морзе: ${encoded}` };
          }

          case 'tool_timer': {
            const match = norm.match(/(?:таймер|напомни(?:\s+через)?)\s*(?:на\s+)?(\d+)\s*(сек|секунд|мин|минут|час|часов|ч)?/);
            if (!match) return { text: 'Формат: «таймер 30 секунд» или «напомни через 5 минут».' };
            const amount = Number(match[1]);
            const unit = match[2] || 'сек';
            const multiplier = /мин/.test(unit) ? 60 : /час|ч/.test(unit) ? 3600 : 1;
            const ms = amount * multiplier * 1000;

            if (ms > 24 * 3600 * 1000) return { text: 'Максимальный таймер — 24 часа.' };

            this.engine.schedule(ms, `⏰ Таймер на ${amount} ${unit} сработал!`);
            return { text: `Таймер на ${amount} ${unit} запущен. Я сообщу, когда время выйдет.` };
          }

          case 'tool_days_until': {
            const match = norm.match(/до\s+(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/);
            if (!match) return { text: 'Формат: «сколько дней до 2027-01-01».' };

            let target;
            const rawDate = match[1];

            if (rawDate.includes('-')) {
              target = new Date(rawDate + 'T00:00:00');
            } else {
              const [d, m, y] = rawDate.split(/[.\-/]/).map(Number);
              target = new Date((y < 100 ? 2000 + y : y), m - 1, d);
            }

            if (isNaN(target.getTime())) return { text: 'Не понял дату. Пример: 2027-01-01.' };

            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const days = Math.round((target - today) / 86400000);
            return {
              text: days >= 0
                ? `До ${target.toLocaleDateString('ru-RU')} осталось ${days} дн.`
                : `С ${target.toLocaleDateString('ru-RU')} прошло ${Math.abs(days)} дн.`
            };
          }

          case 'tool_bmi': {
            const numbers = (norm.match(/\d+(?:[.,]\d+)?/g) || []).map(v => Number(v.replace(',', '.')));
            const weight = numbers[0];
            let height = numbers[1];
            if (!weight || !height) return { text: 'Формат: «имт 70 180» (вес кг, рост см).' };
            if (height > 3) height = height / 100;
            const bmi = weight / (height * height);
            let verdict = 'норма';
            if (bmi < 18.5) verdict = 'недостаточный вес';
            else if (bmi >= 25 && bmi < 30) verdict = 'избыточный вес';
            else if (bmi >= 30) verdict = 'ожирение';
            return { text: `ИМТ: ${num(bmi)} — ${verdict}. Это не медицинская диагностика.` };
          }

          case 'tool_todo': {
            if (!Array.isArray(this.state.todo)) this.state.todo = [];

            if (/^(список дел|мои дела|что по делам|покажи дела)/.test(norm)) {
              if (!this.state.todo.length) return { text: 'Список дел пуст. Добавь: «добавь задачу купить хлеб».' };
              const lines = this.state.todo.map((item, index) =>
                `${index + 1}. [${item.done ? 'x' : ' '}] ${item.text}`
              );
              return { text: `Список дел:\n${lines.join('\n')}` };
            }

            if (/^(очисти|удали)\s+(список дел|дела)/.test(norm)) {
              this.state.todo = [];
              this.engine.save();
              return { text: 'Список дел очищен.' };
            }

            const done = norm.match(/(?:сделал|выполнил|готово)\s*(?:задачу\s*)?(\d+)/);
            if (done) {
              const index = Number(done[1]) - 1;
              if (!this.state.todo[index]) return { text: 'Такой задачи нет.' };
              this.state.todo[index].done = true;
              this.engine.save();
              return { text: `Отметил задачу ${index + 1} как выполненную.` };
            }

            const add = text.match(/(?:добавь|запиши)\s+(?:в\s+)?(?:список\s+дел|задачу|дело|дела)\s+(.+)/i);
            if (add) {
              this.rememberTodo(add[1]);
              return { text: `Добавил в список дел: «${clean(add[1])}».` };
            }

            return { text: 'Команды: «добавь задачу ...», «список дел», «сделал 1», «очисти дела».' };
          }

          case 'tool_note': {
            if (!Array.isArray(this.state.notes)) this.state.notes = [];

            if (/^(мои заметки|покажи заметки|заметки)/.test(norm) && !/заметк[ауи]\s*[:—-]/.test(norm)) {
              if (!this.state.notes.length) return { text: 'Заметок пока нет. Напиши: «заметка идея проекта».' };
              const lines = this.state.notes.slice(-20).map((item, index) =>
                `${index + 1}. ${item.text}`
              );
              return { text: `Заметки:\n${lines.join('\n')}` };
            }

            if (/^(очисти|удали)\s+заметки/.test(norm)) {
              this.state.notes = [];
              this.engine.save();
              return { text: 'Заметки очищены.' };
            }

            const add = text.match(/(?:запомни\s+)?заметк[ауи]\s*[:—-]?\s*(.+)/i);
            if (add) {
              this.rememberNote(add[1]);
              return { text: `Заметка сохранена: «${clean(add[1])}».` };
            }

            return { text: 'Команды: «заметка ...», «мои заметки», «очисти заметки».' };
          }

          /* ----------------------- математика ----------------------- */

          case 'tool_sqrt': {
            const numbers = numbersOf(norm);
            if (!numbers.length) return { text: 'Формат: «корень из 16».' };
            const value = numbers[0];
            if (value < 0) return { text: 'Корень из отрицательного числа в действительных числах не существует.' };
            return { text: `√${num(value)} = ${num(Math.sqrt(value))}` };
          }

          case 'tool_power': {
            const match = norm.match(/(?:возведи\s+)?(-?[\d.,]+)\s*(?:\^|в\s+степен[ьи]\s*)\s*(-?[\d.,]+)/);
            const numbers = match ? [Number(match[1].replace(',', '.')), Number(match[2].replace(',', '.'))] : numbersOf(norm);
            if (numbers.length < 2) return { text: 'Формат: «2 в степени 10» или «2^10».' };
            return { text: `${num(numbers[0])}^${num(numbers[1])} = ${num(Math.pow(numbers[0], numbers[1]))}` };
          }

          case 'tool_trig': {
            const match = norm.match(/(sin|cos|tg|tan|ctg|cot|синус|косинус|тангенс|котангенс)\s*(-?[\d.,]+)\s*(градус\w*|рад\w*)?/);
            if (!match) return { text: 'Формат: «sin 30», «косинус 60», «тангенс 45».' };
            const fn = match[1];
            const raw = Number(match[2].replace(',', '.'));
            const radians = match[3] && /рад/.test(match[3]) ? raw : raw * Math.PI / 180;
            let value;
            if (/sin|синус/.test(fn)) value = Math.sin(radians);
            else if (/cos|косинус/.test(fn)) value = Math.cos(radians);
            else if (/ctg|cot|котангенс/.test(fn)) value = 1 / Math.tan(radians);
            else value = Math.tan(radians);

            if (!Number.isFinite(value)) return { text: 'Значение не определено.' };
            return { text: `${fn} ${num(raw)}${match[3] && /рад/.test(match[3]) ? ' рад' : '°'} = ${num(value)}` };
          }

          case 'tool_log': {
            const match = norm.match(/(ln|lg|log2|log|логарифм)\s*(?:по\s+основанию\s+([\d.,]+)\s*)?(?:из\s+)?(-?[\d.,]+)/);
            if (!match) return { text: 'Формат: «логарифм 100», «ln 10», «log по основанию 2 из 8».' };
            const value = Number(match[3].replace(',', '.'));
            if (value <= 0) return { text: 'Логарифм определён только для положительных чисел.' };
            let base = 10;
            if (match[1] === 'ln') base = Math.E;
            else if (match[1] === 'log2') base = 2;
            else if (match[2]) base = Number(match[2].replace(',', '.'));
            const result = base === Math.E ? Math.log(value) : Math.log(value) / Math.log(base);
            return { text: `${match[1]} ${num(value)} = ${num(result)}` };
          }

          case 'tool_radians': {
            const match = norm.match(/(-?[\d.,]+)\s*(градус\w*|рад\w*)\s*(?:в|->|→)\s*(градус\w*|рад\w*)/);
            const numbers = numbersOf(norm);
            if (!numbers.length) return { text: 'Формат: «180 градусов в радианы».' };
            const value = numbers[0];
            const toRad = /рад/.test(match ? match[2] : '') || /в\s+рад/.test(norm);
            const result = toRad ? value * Math.PI / 180 : value * 180 / Math.PI;
            return { text: `${num(value)} ${toRad ? '° = ' + num(result) + ' рад' : 'рад = ' + num(result) + '°'}` };
          }

          case 'tool_quadratic': {
            const expr = norm.replace(/\s+/g, '').replace('=0', '');
            const match = expr.match(/([+-]?\d*)x\^2([+-]\d*)x([+-]\d+)/) ||
              expr.match(/([+-]?\d*)x2([+-]\d*)x([+-]\d+)/);
            const nums = numbersOf(norm);
            let a, b, c;

            if (match) {
              a = match[1] === '' || match[1] === '+' ? 1 : match[1] === '-' ? -1 : Number(match[1]);
              b = match[2] === '' || match[2] === '+' ? 1 : match[2] === '-' ? -1 : Number(match[2]);
              c = Number(match[3]);
            } else if (nums.length >= 3) {
              [a, b, c] = nums;
            } else {
              return { text: 'Формат: «реши x^2-5x+6=0» или «квадратное уравнение 1 -5 6».' };
            }

            if (!a) return { text: 'Это не квадратное уравнение: коэффициент при x² равен нулю.' };
            const d = b * b - 4 * a * c;
            if (d < 0) return { text: `D = ${num(d)} < 0 — действительных корней нет.` };
            if (d === 0) return { text: `D = 0, корень один: x = ${num(-b / (2 * a))}.` };
            const x1 = (-b - Math.sqrt(d)) / (2 * a);
            const x2 = (-b + Math.sqrt(d)) / (2 * a);
            return { text: `D = ${num(d)}\nx₁ = ${num(x1)}\nx₂ = ${num(x2)}` };
          }

          case 'tool_proportion': {
            const match = norm.match(/([\d.,]+)\s*[/:]\s*([\d.,]+)\s*=?\s*(?:x\s*[/:]\s*([\d.,]+)|([\d.,]+)\s*[/:]\s*x)/);
            if (!match) return { text: 'Формат: «пропорция 2/3 = x/9».' };
            const a = Number(match[1].replace(',', '.'));
            const b = Number(match[2].replace(',', '.'));
            const c = Number((match[3] || match[4]).replace(',', '.'));
            if (!b) return { text: 'Деление на ноль невозможно.' };
            // a/b = x/c  →  x = a*c/b
            return { text: `x = ${num(a * c / b)}` };
          }

          case 'tool_stats': {
            const values = numbersOf(norm.replace(/(?:среднее|медиана|мода|сумма|минимум|максимум|размах|статистика)/g, ''));
            if (!values.length) return { text: 'Формат: «среднее 1 2 3 4 5».' };
            const sum = values.reduce((a, b) => a + b, 0);
            const mean = sum / values.length;
            const min = Math.min(...values);
            const max = Math.max(...values);
            const isMedian = /медиан/.test(norm);
            const isMode = /мод[аеу]/.test(norm);
            const isSum = /сумм/.test(norm);
            const isRange = /размах/.test(norm);
            const isMin = /минимум|наименьшее/.test(norm);
            const isMax = /максимум|наибольшее/.test(norm);

            if (isMedian) return { text: `Медиана: ${num(median(values))}` };
            if (isMode) return { text: `Мода: ${num(mode(values))}` };
            if (isSum) return { text: `Сумма: ${num(sum)}` };
            if (isRange) return { text: `Размах: ${num(max - min)}` };
            if (isMin) return { text: `Минимум: ${num(min)}` };
            if (isMax) return { text: `Максимум: ${num(max)}` };
            return { text: `Среднее: ${num(mean)}\nМедиана: ${num(median(values))}\nМин/макс: ${num(min)} / ${num(max)}\nСумма: ${num(sum)}` };
          }

          case 'tool_fibonacci': {
            const n = Number((norm.match(/\d+/) || [])[0] || 0);
            if (!n || n > 90) return { text: 'Формат: «фибоначчи 10» (до 90).' };
            let a = 0, b = 1;
            for (let i = 2; i <= n; i++) { [a, b] = [b, a + b]; }
            return { text: `F(${n}) = ${n === 0 ? 0 : b}` };
          }

          /* ----------------------- геометрия ------------------------ */

          case 'tool_password': {
            const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*';
            const requested = Number((norm.match(/(\d+)/) || [])[1] || 16);
            const length = Math.min(64, Math.max(8, requested));
            let password = '';

            if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
              const values = new Uint32Array(length);
              globalThis.crypto.getRandomValues(values);
              password = Array.from(values, value => chars[value % chars.length]).join('');
            } else {
              for (let i = 0; i < length; i++) password += chars[Math.floor(Math.random() * chars.length)];
            }

            return {
              text: `Пароль (${length} символов): ${password}\n` +
                'Не повторяй его на разных сайтах и храни в менеджере паролей; для важных аккаунтов включи двухфакторную аутентификацию.'
            };
          }

          case 'tool_json': {
            const match = String(text || '').match(/json\s*[:\-—]?\s*([\s\S]+)$/i);
            if (!match) return { text: 'Формат: «отформатируй json: {"a":1}».' };

            try {
              const value = JSON.parse(match[1].trim());
              return { text: `JSON в порядке:\n${JSON.stringify(value, null, 2)}` };
            } catch (error) {
              return { text: `JSON с ошибкой: ${error.message}. Проверь кавычки, запятые и закрывающие скобки.` };
            }
          }

          case 'tool_loan': {
            const nums = numbersOf(norm).filter(value => value > 0);
            if (nums.length < 3) return { text: 'Формат: «кредит 500000 на 5 лет под 12%».' };

            const amount = nums[0];
            const term = nums[1];
            const annual = nums[2];
            const months = /месяц/.test(norm) ? term : term * 12;
            const monthlyRate = annual / 100 / 12;
            const payment = monthlyRate
              ? amount * monthlyRate / (1 - Math.pow(1 + monthlyRate, -months))
              : amount / months;
            const total = payment * months;
            const interest = total - amount;

            return {
              text: `Кредит ${num(amount)} ₽ на ${num(term)} ${/месяц/.test(norm) ? 'мес.' : 'лет'} под ${num(annual)}%.\n` +
                `Платёж: около ${num(payment)} ₽ в месяц.\nПереплата: около ${num(interest)} ₽ за весь срок.\n` +
                'Комфортно, если платёж не больше 30–40% дохода. Сравни досрочное погашение и страховку — они меняют итог.'
            };
          }

          case 'tool_sleep': {
            const match = norm.match(/(?:встать|подъ[её]м|проснуться)\s+в\s+(\d{1,2})(?:[:.](\d{2}))?/) ||
              norm.match(/в\s+(\d{1,2})(?:[:.](\d{2}))?/);
            if (!match) return { text: 'Формат: «во сколько лечь, чтобы встать в 7:00».' };

            const wakeHour = Number(match[1]);
            const wakeMinute = Number(match[2] || 0);
            if (wakeHour > 23 || wakeMinute > 59) return { text: 'Проверь время подъёма: часы 0–23, минуты 0–59.' };

            const wake = wakeHour * 60 + wakeMinute;
            const lines = [4, 5, 6].map(cycles => {
              const bed = ((wake - 15 - cycles * 90) % 1440 + 1440) % 1440;
              const h = String(Math.floor(bed / 60)).padStart(2, '0');
              const m = String(bed % 60).padStart(2, '0');
              return `${h}:${m} — ${cycles} циклов (${cycles * 1.5} ч сна)`;
            });

            return {
              text: `Чтобы встать в ${String(wakeHour).padStart(2, '0')}:${String(wakeMinute).padStart(2, '0')}, ложись около:\n` +
                `${lines.join('\n')}\nУчтено 15 минут на засыпание; лучше не смотреть в экран за час до сна.`
            };
          }

          case 'tool_timezone': {
            const match = norm.match(/(?:который\s+час|сколько\s+времени)\s+в\s+([a-zа-яё-]+(?:\s+[a-zа-яё-]+)?)/);
            if (!match) return { text: 'Формат: «который час в Токио».' };

            const city = clean(match[1]).trim().toLowerCase();
            const ZONES = {
              'токио': 'Asia/Tokyo', 'москва': 'Europe/Moscow', 'москве': 'Europe/Moscow',
              'лондон': 'Europe/London', 'берлин': 'Europe/Berlin', 'париж': 'Europe/Paris',
              'нью-йорк': 'America/New_York', 'дубай': 'Asia/Dubai', 'пекин': 'Asia/Shanghai',
              'владивосток': 'Asia/Vladivostok', 'екатеринбург': 'Asia/Yekaterinburg',
              'новосибирск': 'Asia/Novosibirsk', 'санкт-петербург': 'Europe/Moscow',
              'калининград': 'Europe/Kaliningrad'
            };

            const zone = ZONES[city];
            if (!zone) return { text: `Не знаю часовой пояс «${city}». Попробуй: Токио, Лондон, Москва, Нью-Йорк, Дубай.` };

            const time = new Intl.DateTimeFormat('ru-RU', {
              timeZone: zone, hour: '2-digit', minute: '2-digit'
            }).format(new Date());

            return { text: `Сейчас в ${city}: ${time} (${zone}).` };
          }

          case 'tool_decisionmatrix': {
            const source = String(text || '')
              .replace(/^(?:составь\s+)?матрица\s+решений\s*[:\-—]?\s*/i, '')
              .replace(/^сравни\s+/i, '')
              .trim();

            let options = [];
            let criteria = [];
            const bar = source.split('|');

            if (bar.length >= 2) {
              options = bar[0].split(/\s*[,;]\s*|\s+и\s+/).map(clean).filter(Boolean);
              criteria = bar[1].split(/\s*[,;]\s*|\s+и\s+/).map(clean).filter(Boolean);
            } else {
              const match = norm.match(/сравни\s+(.+?)\s+по\s+критериям\s+(.+)$/);
              if (match) {
                options = match[1].split(/\s*[,;]\s*|\s+и\s+/).map(clean).filter(Boolean);
                criteria = match[2].split(/\s*[,;]\s*|\s+и\s+/).map(clean).filter(Boolean);
              }
            }

            if (options.length < 2 || criteria.length < 1) {
              return { text: 'Формат: «матрица решений: работа в офисе, удалёнка | деньги, время, стресс».' };
            }

            const header = `| Критерий | ${options.join(' | ')} |\n| --- | ${options.map(() => '---').join(' | ')} |`;
            const rows = criteria.map(item => `| ${item} | ${options.map(() => ' ').join(' | ')} |`);
            return {
              text: `Матрица решений:\n\n${header}\n${rows.join('\n')}\n\n` +
                'Поставь каждому варианту оценку 1–5 по каждому критерию и сложи. ' +
                'Если разница меньше двух баллов, выбирай то, что проще попробовать первым.'
            };
          }

          case 'tool_geometry': {
            const values = numbersOf(norm);
            const has = (re) => re.test(norm);
            const need = (count) => values.length >= count;

            if (has(/обои|обоев/)) {
              if (!need(2)) return { text: 'Формат: «сколько обоев на комнату 4 на 5 высота 2.7».' };
              const a = values[0];
              const b = values[1];
              const height = values[2] || 2.7;
              const perimeter = 2 * (a + b);
              const wallArea = perimeter * height * 0.9;
              const rollArea = 10 * 0.53;
              const rolls = Math.ceil(wallArea / rollArea);
              return {
                text: `Периметр комнаты ${num(perimeter)} м, площадь стен с вычетом 10% — около ${num(wallArea)} м². ` +
                  `Один рулон 10 × 0,53 м ≈ 5,3 м², нужно около ${rolls} рулонов. ` +
                  'Бери 9–10 с запасом на подгонку рисунка и неровности стен.'
              };
            }

            if (has(/краск/)) {
              if (!need(2)) return { text: 'Формат: «сколько краски на стену 4 на 5» или «краска 4 на 5 высота 2.7».' };
              const a = values[0];
              const b = values[1];
              const height = values[2];
              const area = height ? 2 * (a + b) * height : a * b;
              const liters = Math.ceil((area * 2) / 10);
              return {
                text: `Площадь окраски ≈ ${num(area)} м². При расходе 1 л на 10 м² в два слоя нужно около ${liters} л. ` +
                  'Бери на 10–15% больше на впитывание и подкраску; тёмный цвет поверх светлого расходует больше.'
              };
            }

            if (has(/плитк/)) {
              if (!need(1)) return { text: 'Формат: «сколько плитки на пол 3 на 4».' };
              const area = values.length >= 2 ? values[0] * values[1] : values[0] * values[0];
              return {
                text: `Площадь поверхности ${num(area)} м². С запасом 10% на подрезку нужно около ${num(area * 1.1)} м² плитки. ` +
                  'Для плитки с рисунком запас лучше увеличить до 15%.'
              };
            }

            if (has(/объ[её]м|объем/) && has(/комнат|помещен/) && need(3)) {
              const [a, b, c] = values;
              return {
                text: `Объём комнаты: ${num(a)} × ${num(b)} × ${num(c)} = ${num(a * b * c)} м³.\n` +
                  'По объёму подбирают кондиционер и вентиляцию; для покраски используй площадь стен, а не объём.'
              };
            }

            if (has(/куб/) && has(/объ[её]м|объем/)) {
              if (!need(1)) return { text: 'Формат: «объём куба 3».' };
              const a = values[0];
              return { text: `Объём куба: ${num(a ** 3)}\nПлощадь поверхности: ${num(6 * a * a)}` };
            }

            if (has(/параллелепипед|коробк|брус/)) {
              if (!need(3)) return { text: 'Формат: «объём параллелепипеда 2 3 4».' };
              const [a, b, c] = values;
              return { text: `Объём: ${num(a * b * c)}\nПлощадь поверхности: ${num(2 * (a * b + b * c + a * c))}` };
            }

            if (has(/шар|сфер/)) {
              if (!need(1)) return { text: 'Формат: «объём шара 5» или «площадь сферы 5».' };
              const r = values[0];
              if (has(/площад|поверхност/)) return { text: `Площадь сферы: ${num(4 * Math.PI * r * r)}` };
              return { text: `Объём шара: ${num(4 / 3 * Math.PI * r ** 3)}` };
            }

            if (has(/цилиндр/)) {
              if (!need(2)) return { text: 'Формат: «объём цилиндра радиус 3 высота 5».' };
              const [r, h] = values;
              return { text: `Объём цилиндра: ${num(Math.PI * r * r * h)}\nПлощадь боковой поверхности: ${num(2 * Math.PI * r * h)}` };
            }

            if (has(/конус/)) {
              if (!need(2)) return { text: 'Формат: «объём конуса радиус 3 высота 5».' };
              const [r, h] = values;
              return { text: `Объём конуса: ${num(Math.PI * r * r * h / 3)}` };
            }

            if (has(/круг|окружност/)) {
              if (!need(1)) return { text: 'Формат: «площадь круга 5» (радиус).' };
              const r = values[0];
              if (has(/длин|окружност|периметр/)) return { text: `Длина окружности: ${num(2 * Math.PI * r)}\nДля бордюра округляй вверх до целого метра.` };
              return { text: `Площадь круга: ${num(Math.PI * r * r)}\nДля газона или заливки добавь 5–10% запаса на края.` };
            }

            if (has(/трапец/)) {
              if (!need(3)) return { text: 'Формат: «площадь трапеции 5 7 3» (основания и высота).' };
              const [a, b, h] = values;
              return { text: `Площадь трапеции: ${num((a + b) / 2 * h)}` };
            }

            if (has(/ромб/)) {
              if (!need(2)) return { text: 'Формат: «площадь ромба 6 4» (диагонали).' };
              return { text: `Площадь ромба: ${num(values[0] * values[1] / 2)}` };
            }

            if (has(/треугольник/)) {
              if (has(/площад/) && values.length >= 3) {
                const [a, b, c] = values;
                const p = (a + b + c) / 2;
                const area = Math.sqrt(p * (p - a) * (p - b) * (p - c));
                return { text: `Площадь треугольника: ${num(area)}` };
              }
              if (values.length >= 2) {
                const [base, height] = values;
                return { text: `Площадь треугольника: ${num(base * height / 2)}` };
              }
              return { text: 'Формат: «площадь треугольника 6 4» (основание и высота) или «3 4 5» (стороны).' };
            }

            if (has(/прямоугольник/)) {
              if (!need(2)) return { text: 'Формат: «площадь прямоугольника 3 на 4».' };
              const [a, b] = values;
              if (has(/периметр/)) return { text: `Периметр прямоугольника: ${num(2 * (a + b))}\nДля плинтуса или забора добавь 5–10% на углы и подрезку.` };
              return { text: `Площадь прямоугольника: ${num(a * b)}\nПериметр: ${num(2 * (a + b))}\nДля материалов добавь 5–10% запаса.` };
            }

            if (has(/квадрат/)) {
              if (!need(1)) return { text: 'Формат: «площадь квадрата 5».' };
              const a = values[0];
              if (has(/периметр/)) return { text: `Периметр квадрата: ${num(4 * a)}` };
              return { text: `Площадь квадрата: ${num(a * a)}\nПериметр: ${num(4 * a)}` };
            }

            return { text: 'Примеры: «площадь круга 5», «периметр прямоугольника 3 4», «объём куба 3», «площадь треугольника 6 4».' };
          }

          /* ----------------------- финансы -------------------------- */

          case 'tool_discount': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «скидка 20% на 1500».' };
            const percent = nums[0];
            const price = nums[1];
            const discount = price * percent / 100;
            return { text: `Скидка ${num(percent)}%: −${num(discount)}\nЦена: ${num(price - discount)}` };
          }

          case 'tool_vat': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «ндс 20% от 1000» или «добавь ндс 20% к 1000».' };
            const rate = nums[0];
            const amount = nums[1];
            if (/выдел|включ|из\s+сумм/.test(norm)) {
              const vat = amount * rate / (100 + rate);
              return { text: `НДС ${num(rate)}% в сумме ${num(amount)}: ${num(vat)}\nБез НДС: ${num(amount - vat)}` };
            }
            const vat = amount * rate / 100;
            return { text: `НДС ${num(rate)}%: ${num(vat)}\nСумма с НДС: ${num(amount + vat)}` };
          }

          case 'tool_tip': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «чаевые 15% от 2000».' };
            const percent = nums[0];
            const bill = nums[1];
            const tip = bill * percent / 100;
            return { text: `Чаевые ${num(percent)}%: ${num(tip)}\nИтого: ${num(bill + tip)}` };
          }

          case 'tool_split': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «раздели счёт 2400 на 4».' };
            const total = nums[0];
            const people = Math.max(1, Math.round(nums[1]));
            const each = total / people;
            const roundedUp = Math.ceil(each);
            const overpay = roundedUp * people - total;
            const line = Number.isInteger(each)
              ? `Счёт ${num(total)} на ${people} чел.: по ${num(each)}.`
              : `Счёт ${num(total)} на ${people} чел.: по ${num(each)}.`;
            return {
              text: overpay > 0
                ? `${line}\nЕсли сдачу не делить: по ${num(roundedUp)} (лишние ${num(overpay)}).`
                : line
            };
          }

          case 'tool_shopping': {
            const body = text
              .replace(/^(?:составь|сделай|напиши|помоги\s+составить)?\s*список\s+покупок(?:\s+на\s+(?:неделю|день|выходные))?\s*[:\-—]?\s*/i, '')
              .trim();

            if (!body) {
              return {
                text: 'Базовый список на неделю:\n' +
                  '— молоко, яйца, хлеб\n' +
                  '— крупа, макароны, картофель\n' +
                  '— овощи и фрукты\n' +
                  '— мясо или рыба\n' +
                  '— бытовое: мыло, бумага, пакеты\n\n' +
                  'Добавь свои позиции: «список покупок: молоко, хлеб, яблоки».'
              };
            }

            const items = body
              .split(/\s*[,;]\s*|\s+и\s+/)
              .map(clean)
              .filter(Boolean)
              .slice(0, 15);

            if (!items.length) {
              return { text: 'Напиши покупки через запятую: «список покупок: молоко, хлеб, яблоки».' };
            }

            return {
              text: `Список покупок:\n${items.map((item, index) => `${index + 1}. ${item}`).join('\n')}\n\n` +
                'Отмечай купленное — так меньше лишних покупок.'
            };
          }

          case 'tool_dayplan': {
            const body = text
              .replace(/^(?:составь|сделай|напиши|помоги\s+составить)?\s*план\s+на\s+(?:день|сегодня)\s*[:\-—]?\s*/i, '')
              .trim();
            if (!body) return { text: 'Формат: «план на день: позвонить маме, доделать отчёт, купить продукты».' };

            const items = body
              .split(/\s*[,;]\s*|\s+и\s+/)
              .map(clean)
              .filter(Boolean)
              .slice(0, 6);

            if (items.length < 2) return { text: 'Добавь хотя бы два дела через запятую.' };

            const lines = items.map((item, index) =>
              `${index + 1}) ${item}${index === 0 ? ' — главное, сделай первым' : ''}`
            );

            return {
              text: `План на день:\n${lines.join('\n')}\nОставь 15 минут запаса и одно пустое окно.`
            };
          }

          case 'tool_weekplan': {
            const body = text
              .replace(/^(?:составь|сделай|напиши|помоги\s+составить)?\s*план\s+на\s+неделю\s*[:\-—]?\s*/i, '')
              .trim();
            if (!body) return { text: 'Формат: «план на неделю: дочитать книгу, сходить в зал, доделать отчёт».' };

            const items = body
              .split(/\s*[,;]\s*|\s+и\s+/)
              .map(clean)
              .filter(Boolean)
              .slice(0, 6);

            if (items.length < 2) return { text: 'Добавь хотя бы два дела через запятую.' };

            const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
            const lines = days.map((day, index) => {
              const task = items[index];
              return `${day}: ${task || 'запас / отдых'}`;
            });
            lines.push('Вс: отдых и запас.');

            return { text: `План на неделю:\n${lines.join('\n')}` };
          }

          case 'tool_today': {
            const now = Date.now();
            const reminders = this.reminderList()
              .filter(item => !item.done && item.at > now)
              .sort((a, b) => a.at - b.at)
              .slice(0, 5);
            const todo = (Array.isArray(this.state.todo) ? this.state.todo : [])
              .filter(item => !item.done)
              .slice(0, 5);

            const lines = [];
            if (reminders.length) {
              lines.push('Напоминания:');
              reminders.forEach((item, index) => {
                lines.push(`${index + 1}. ${formatTime(new Date(item.at))} — ${item.text}`);
              });
            }
            if (todo.length) {
              lines.push('Дела:');
              todo.forEach((item, index) => lines.push(`${index + 1}. ${item.text}`));
            }

            if (!lines.length) {
              return {
                text: 'На сегодня пусто. Добавь дело («добавь задачу купить хлеб») или напоминание («напомни в 18:30 позвонить маме»).'
              };
            }

            return { text: `Твой день:\n${lines.join('\n')}` };
          }

          case 'tool_progress': {
            const todo = Array.isArray(this.state.todo) ? this.state.todo : [];
            const done = todo.filter(item => item.done);
            const open = todo.filter(item => !item.done);
            const fired = this.reminderList().filter(item => item.done && item.firedAt);

            const lines = [];
            if (done.length) {
              lines.push(`Сделано: ${done.length}`);
              done.slice(-5).forEach((item, index) => lines.push(`${index + 1}. ${item.text}`));
            }
            if (fired.length) lines.push(`Сработавших напоминаний: ${fired.length}`);
            if (open.length) lines.push(`Осталось дел: ${open.length}`);

            const goal = (Array.isArray(this.state.facts && this.state.facts.have)
              ? this.state.facts.have
              : []).find(item => /^цель\s/i.test(item));
            if (goal) lines.push(`Цель: ${goal.replace(/^цель\s*/i, '')}`);

            if (!lines.length) {
              return {
                text: 'Пока нет отметок. Добавь дело («добавь задачу ...») и отметь его командой «сделал 1».'
              };
            }

            const tail = done.length
              ? 'Хороший темп. Остальное можно делать по одному.'
              : 'Главное — начать с одного дела.';
            return { text: `Твой прогресс:\n${lines.join('\n')}\n${tail}` };
          }

          case 'tool_dates': {
            const have = Array.isArray(this.state.facts && this.state.facts.have)
              ? this.state.facts.have
              : [];
            const birthday = have.find(item => /день\s+рождения/i.test(item));
            const family = have.filter(item => item !== birthday);
            const reminders = this.reminderList()
              .filter(item => !item.done && item.at > Date.now())
              .sort((a, b) => a.at - b.at)
              .slice(0, 5);

            const lines = [];
            if (birthday) {
              lines.push(`День рождения: ${birthday.replace(/^день\s+рождения\s*/i, '')}`);
            }
            if (family.length) lines.push(`Важное: ${family.join(', ')}`);
            if (reminders.length) {
              lines.push('Ближайшие напоминания:');
              reminders.forEach((item, index) => {
                lines.push(`${index + 1}. ${formatTime(new Date(item.at))} — ${item.text}`);
              });
            }

            if (!lines.length) {
              return {
                text: 'Пока нет важных дат. Напиши: «у меня день рождения 5 мая» или «напомни в 18:30 …».'
              };
            }

            return { text: `Твои важные даты:\n${lines.join('\n')}` };
          }

          case 'tool_unitprice': {
            const re = /(\d+(?:[.,]\d+)?)\s*(г|гр|кг|мл|л|шт|штук)[а-яё]*\s*(?:за|по|—|-|:)?\s*(\d+(?:[.,]\d+)?)/gi;
            const pairs = [];
            let match;
            while ((match = re.exec(norm))) {
              pairs.push({
                amount: Number(match[1].replace(',', '.')),
                unit: match[2].toLowerCase(),
                price: Number(match[3].replace(',', '.'))
              });
            }
            if (!pairs.length) return { text: 'Формат: «что выгоднее 300 г за 120 или 500 г за 180».' };

            const baseOf = unit => {
              if (/^(кг|килограмм)/.test(unit)) return { base: 'кг', per: amount => amount };
              if (/^(г|гр|грамм)/.test(unit)) return { base: 'кг', per: amount => amount / 1000 };
              if (/^(л|литр)/.test(unit)) return { base: 'л', per: amount => amount };
              if (/^(мл)/.test(unit)) return { base: 'л', per: amount => amount / 1000 };
              return { base: 'шт', per: amount => amount };
            };

            const rows = pairs.map(item => {
              const info = baseOf(item.unit);
              const amount = info.per(item.amount) || item.amount;
              return { ...item, base: info.base, unitPrice: item.price / amount };
            });

            const lines = rows.map(row =>
              `${num(row.amount)} ${row.unit} за ${num(row.price)} → ${num(row.unitPrice)} за ${row.base}`
            );

            const bases = new Set(rows.map(row => row.base));
            if (bases.size === 1 && rows.length > 1) {
              const best = rows.reduce((a, b) => (a.unitPrice <= b.unitPrice ? a : b));
              const worst = rows.reduce((a, b) => (a.unitPrice >= b.unitPrice ? a : b));
              const save = worst.unitPrice - best.unitPrice;
              return {
                text: `${lines.join('\n')}\nВыгоднее: ${num(best.amount)} ${best.unit} за ${num(best.price)} ` +
                  `(экономия ${num(save)} за ${best.base}).`
              };
            }

            return { text: lines.join('\n') };
          }

          case 'tool_interest': {
            const nums = numbersOf(norm);
            if (nums.length < 3) return { text: 'Формат: «простой процент 100000 под 10% на 2 года».' };
            const principal = nums[0];
            const rate = nums[1];
            const years = nums[2];
            const interest = principal * rate * years / 100;
            return { text: `Простой процент: ${num(interest)}\nИтого: ${num(principal + interest)}` };
          }

          case 'tool_compound': {
            const nums = numbersOf(norm);
            if (nums.length < 3) return { text: 'Формат: «сложный процент 100000 под 10% на 2 года».' };
            const principal = nums[0];
            const rate = nums[1];
            const years = nums[2];
            const total = principal * Math.pow(1 + rate / 100, years);
            return { text: `Сложный процент: ${num(total - principal)}\nИтого: ${num(total)}` };
          }

          case 'tool_loan': {
            const nums = numbersOf(norm);
            if (nums.length < 3) return { text: 'Формат: «кредит 1000000 под 12% на 5 лет».' };
            const principal = nums[0];
            const annual = nums[1];
            const years = nums[2];
            const months = Math.round(years * 12);
            const rate = annual / 100 / 12;
            const payment = rate === 0
              ? principal / months
              : principal * rate * Math.pow(1 + rate, months) / (Math.pow(1 + rate, months) - 1);
            return { text: `Платёж в месяц: ${num(payment)}\nВсего выплат: ${num(payment * months)}\nПереплата: ${num(payment * months - principal)}` };
          }

          case 'tool_percent_change': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «на сколько процентов 120 больше 100».' };
            const [a, b] = nums;
            const less = /меньше|снизил|упал|подешевел/.test(norm);
            const diff = Math.abs(a - b) / b * 100;
            return { text: `${num(a)} ${a >= b ? 'больше' : 'меньше'} ${num(b)} на ${num(diff)}%.` };
          }

          case 'tool_markup': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «наценка 30% на 1000».' };
            const percent = nums[0];
            const cost = nums[1];
            const markup = cost * percent / 100;
            return { text: `Наценка: ${num(markup)}\nЦена продажи: ${num(cost + markup)}` };
          }

          /* ----------------------- практика ------------------------- */

          case 'tool_speed': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «скорость 120 км за 2 часа».' };
            const [distance, time] = nums;
            if (/время/.test(norm)) return { text: `Время: ${num(distance / time)} ч` };
            if (/путь|расстояние/.test(norm)) return { text: `Расстояние: ${num(distance * time)} км` };
            return { text: `Скорость: ${num(distance / time)} км/ч` };
          }

          case 'tool_fuel': {
            const nums = numbersOf(norm);
            if (nums.length < 2) return { text: 'Формат: «расход 8 л на 100 км, путь 250 км».' };
            const [consumption, distance] = nums;
            return { text: `Топливо: ${num(consumption * distance / 100)} л` };
          }

          case 'tool_age': {
            const match = norm.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/);
            if (!match) return { text: 'Формат: «возраст 10.05.1990».' };
            const birth = parseDateToken(match[1]);
            if (!birth) return { text: 'Не понял дату.' };
            const now = new Date();
            let years = now.getFullYear() - birth.getFullYear();
            let months = now.getMonth() - birth.getMonth();
            let days = now.getDate() - birth.getDate();
            if (days < 0) { months--; days += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
            if (months < 0) { years--; months += 12; }
            return { text: `Возраст: ${years} г. ${months} мес. ${days} дн.` };
          }

          case 'tool_datediff': {
            const dates = norm.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/g) || [];
            if (dates.length < 2) return { text: 'Формат: «сколько дней между 2026-01-01 и 2026-12-31».' };
            const first = parseDateToken(dates[0]);
            const second = parseDateToken(dates[1]);
            if (!first || !second) return { text: 'Не понял даты.' };
            const diff = Math.round(Math.abs(second - first) / 86400000);
            return { text: `Дней между датами: ${diff}` };
          }

          case 'tool_birthday': {
            const facts = this.state.facts && Array.isArray(this.state.facts.have) ? this.state.facts.have : [];
            const stored = facts.find(item => /день\s+рождения/i.test(item));
            if (!stored) return { text: 'Пока не знаю дату. Напиши: «у меня день рождения 5 мая».' };

            const raw = stored.replace(/^день\s+рождения\s*/i, '').trim();
            const months = {
              январь: 0, января: 0, февраль: 1, февраля: 1, март: 2, марта: 2,
              апрель: 3, апреля: 3, май: 4, мая: 4, июнь: 5, июня: 5,
              июль: 6, июля: 6, август: 7, августа: 7, сентябрь: 8, сентября: 8,
              октябрь: 9, октября: 9, ноябрь: 10, ноября: 10, декабрь: 11, декабря: 11
            };

            let day = null;
            let month = null;
            const named = raw.match(/(\d{1,2})\s+([а-яё]+)/i);
            if (named) {
              day = Number(named[1]);
              month = months[named[2].toLowerCase().replace(/ё/g, 'е')];
            }
            if (day == null || month == null) {
              const parsed = parseDateToken(raw);
              if (parsed) {
                day = parsed.getDate();
                month = parsed.getMonth();
              }
            }
            if (day == null || month == null || day < 1 || day > 31) {
              return { text: `Запомнил дату «${raw}», но не могу посчитать дни. Напиши в формате «5 мая» или «05.05».` };
            }

            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            let target = new Date(today.getFullYear(), month, day);
            if (target < today) target = new Date(today.getFullYear() + 1, month, day);
            const diff = Math.round((target - today) / 86400000);

            if (diff === 0) return { text: 'Сегодня твой день рождения! 🎉' };
            const plural = (n, one, few, many) => {
              const a = n % 100;
              const b = n % 10;
              if (a > 10 && a < 20) return many;
              if (b > 1 && b < 5) return few;
              if (b === 1) return one;
              return many;
            };

            return { text: `До твоего дня рождения: ${diff} ${plural(diff, 'день', 'дня', 'дней')} (${raw}).` };
          }

          case 'tool_countdown': {
            const match = norm.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/);
            const now = new Date();
            let date = match ? parseDateToken(match[1]) : null;

            if (!date && /нов(?:ый|ого)\s+год/.test(norm)) {
              date = new Date(now.getFullYear(), 0, 1);
              if (date <= now) date = new Date(now.getFullYear() + 1, 0, 1);
            }

            if (!date && /лет[оа]/.test(norm)) {
              date = new Date(now.getFullYear(), 5, 1);
              if (date <= now) date = new Date(now.getFullYear() + 1, 5, 1);
            }

            if (!date && /зим[аыу]/.test(norm)) {
              date = new Date(now.getFullYear(), 11, 1);
              if (date <= now) date = new Date(now.getFullYear() + 1, 11, 1);
            }

            if (!date && /весн[аыу]/.test(norm)) {
              date = new Date(now.getFullYear(), 2, 1);
              if (date <= now) date = new Date(now.getFullYear() + 1, 2, 1);
            }

            if (!date && /осен[ьию]/.test(norm)) {
              date = new Date(now.getFullYear(), 8, 1);
              if (date <= now) date = new Date(now.getFullYear() + 1, 8, 1);
            }

            if (!date) return { text: 'Формат: «сколько дней до 2026-12-31».' };

            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            const diff = Math.round((target - today) / 86400000);
            const plural = (n, one, few, many) => {
              const mod10 = n % 10;
              const mod100 = n % 100;
              if (mod10 === 1 && mod100 !== 11) return one;
              if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
              return many;
            };

            if (diff === 0) return { text: `${formatDate(target)} — это сегодня.` };
            if (diff > 0) return { text: `До ${formatDate(target)}: ${diff} ${plural(diff, 'день', 'дня', 'дней')}.` };
            const past = Math.abs(diff);
            return { text: `${formatDate(target)} был ${past} ${plural(past, 'день', 'дня', 'дней')} назад.` };
          }

          case 'tool_weekday': {
            const match = norm.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/);
            if (!match) return { text: 'Формат: «какой день недели 2027-01-01».' };
            const date = parseDateToken(match[1]);
            if (!date) return { text: 'Не понял дату.' };
            return { text: `${formatDate(date)} — ${date.toLocaleDateString('ru-RU', { weekday: 'long' })}.` };
          }

          case 'tool_weeknumber': {
            const match = norm.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4})/);
            const date = match ? parseDateToken(match[1]) : new Date();
            if (!date) return { text: 'Не понял дату.' };
            const start = new Date(date.getFullYear(), 0, 1);
            const week = Math.ceil(((date - start) / 86400000 + start.getDay() + 1) / 7);
            return { text: `Неделя года: ${week}` };
          }

          case 'tool_timestamp':
            return { text: `Unix-время: ${Math.floor(Date.now() / 1000)}` };

          case 'tool_base': {
            const match = norm.match(/(?:переведи\s+)?(-?[\d.,]+)\s*(?:из\s+(\d+)\s*)?(?:в|->|→)\s*(двоичн\w*|бинарн\w*|восьмеричн\w*|шестнадцатеричн\w*|16|2|8|10)/);
            const nums = numbersOf(norm);
            if (!nums.length) return { text: 'Формат: «255 в шестнадцатеричную» или «255 из 10 в 16».' };
            const value = nums[0];
            const from = match && match[2] ? Number(match[2]) : 10;
            const targetRaw = match ? match[3] : '2';
            const to = /двоичн|бинарн|^2$/.test(targetRaw) ? 2
              : /восьмеричн|^8$/.test(targetRaw) ? 8
              : /шестнадцат|^16$/.test(targetRaw) ? 16 : 10;
            const asNumber = parseInt(String(value), from);
            if (!Number.isFinite(asNumber)) return { text: 'Не число для указанного основания.' };
            return { text: `${num(value)} (осн. ${from}) = ${asNumber.toString(to).toUpperCase()} (осн. ${to})` };
          }

          case 'tool_base64': {
            const body = text.replace(/^(?:base64|бейс64|закодируй\s+base64|decode\s+base64|расшифруй\s+base64|раскодируй\s+base64)\s*/i, '');
            const decode = /расшифруй|раскодируй|decode/i.test(text);
            try {
              let result;
              if (decode) result = typeof global.atob === 'function' ? global.atob(body) : Buffer.from(body, 'base64').toString('utf8');
              else result = typeof global.btoa === 'function' ? global.btoa(unescape(encodeURIComponent(body))) : Buffer.from(body, 'utf8').toString('base64');
              return { text: decode ? `Декодировано: ${result}` : `Base64: ${result}` };
            } catch (error) {
              return { text: 'Не удалось обработать Base64. Проверь строку.' };
            }
          }

          case 'tool_hash': {
            const body = text.replace(/^(?:хэш|хеш|hash|crc32|контрольная сумма)\s*/i, '');
            let hash = 5381;
            for (let i = 0; i < body.length; i++) hash = ((hash << 5) + hash + body.charCodeAt(i)) >>> 0;
            let crc = 0xFFFFFFFF;
            for (let i = 0; i < body.length; i++) {
              crc ^= body.charCodeAt(i);
              for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
            }
            return { text: `Хэш (djb2): ${hash.toString(16)}\nCRC32: ${((crc ^ 0xFFFFFFFF) >>> 0).toString(16)}` };
          }

          case 'tool_translit': {
            const map = { а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'e', ж:'zh', з:'z', и:'i', й:'y', к:'k', л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f', х:'kh', ц:'ts', ч:'ch', ш:'sh', щ:'shch', ъ:'', ы:'y', ь:'', э:'e', ю:'yu', я:'ya' };
            const body = text.replace(/^транслит\s*/i, '');
            const result = Array.from(body).map(char => {
              const lower = char.toLowerCase();
              if (!map.hasOwnProperty(lower)) return char;
              const mapped = map[lower];
              return char === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
            }).join('');
            return { text: `Транслит: ${result}` };
          }

          case 'tool_case': {
            const body = text.replace(/^(?:верхний|нижний|заглавные|строчные)\s*(?:регистр)?\s*/i, '');
            if (/нижн|строчн/.test(norm)) return { text: body.toLowerCase() };
            if (/заглавн|title/.test(norm)) {
              return { text: body.replace(/\p{L}[\p{L}-]*/gu, w => w[0].toUpperCase() + w.slice(1).toLowerCase()) };
            }
            return { text: body.toUpperCase() };
          }

          case 'tool_words': {
            const nums = numbersOf(norm);
            if (!nums.length) return { text: 'Формат: «прописью 1250».' };
            const value = Math.floor(nums[0]);
            if (!Number.isFinite(value)) return { text: 'Формат: «прописью 1250».' };
            return { text: `${num(value)} — ${numberToWordsRu(value)}` };
          }

          case 'tool_palindrome': {
            const body = text.replace(/^(?:палиндром\s*(?:ли)?|проверь палиндром)\s*/i, '');
            const cleanBody = body.toLowerCase().replace(/[^a-zа-я0-9]/g, '');
            if (!cleanBody) return { text: 'Напиши текст для проверки.' };
            const isPal = cleanBody === Array.from(cleanBody).reverse().join('');
            return { text: isPal ? 'Да, это палиндром.' : 'Нет, это не палиндром.' };
          }

          case 'tool_replace': {
            const match = text.match(/замени\s+(?:в\s+тексте\s+)?(.+?)\s+на\s+(.+)/i);
            if (!match) return { text: 'Формат: «замени в тексте кот на пёс».' };
            const parts = match[1].split(/\s+/);
            const from = parts[parts.length - 1];
            const body = parts.slice(0, -1).join(' ');
            const to = match[2];
            if (!body) return { text: 'Формат: «замени в тексте кот на пёс».' };
            return { text: body.split(from).join(to) };
          }

          case 'tool_sort': {
            const body = text.replace(/^(?:отсортируй|сортировка|сортировать)\s*/i, '');
            const items = (body.includes(',') || body.includes(';'))
              ? body.split(/\s*[,;]\s*/).map(clean).filter(Boolean)
              : body.split(/\s+/).map(clean).filter(Boolean);
            if (items.length < 2) return { text: 'Формат: «отсортируй 3, 1, 2».' };

            const allNumeric = items.every(item => /^-?\d+(?:[.,]\d+)?$/.test(item));
            if (allNumeric) {
              items.sort((a, b) => Number(a.replace(',', '.')) - Number(b.replace(',', '.')));
            } else {
              items.sort((a, b) => a.localeCompare(b, 'ru'));
            }
            return { text: items.join(', ') };
          }

          case 'tool_unique': {
            const body = text.replace(/^(?:убери дубликаты|удали повторы|уникальные)\s*/i, '');
            const items = (body.includes(',') || body.includes(';'))
              ? body.split(/\s*[,;]\s*/).map(clean).filter(Boolean)
              : body.split(/\s+/).map(clean).filter(Boolean);
            if (items.length < 2) return { text: 'Формат: «убери дубликаты кот, кот, пёс».' };
            return { text: Array.from(new Set(items)).join(', ') };
          }

          default:
            return null;
        }
      } catch (error) {
        return { text: 'Не получилось вычислить. Проверь формат команды.' };
      }
    }

    /* ------------------- распознавание инструмента ------------------ */

    tryRun(raw) {
      const text = String(raw || '').trim();
      const norm = text.toLowerCase().replace(/ё/g, 'е');
      if (!norm) return null;

      // Сначала точные шаблоны
      if (/^(инструменты|какие инструменты|список инструментов|что за инструменты)/.test(norm)) {
        return { text: this.help(), effect: null };
      }

      // «Мой день» — напоминания и дела одним списком.
      if (/^(?:мой день|что у меня (?:на сегодня|сегодня)|мой план на сегодня|дела на сегодня)(?=\s|$|\?)/.test(norm)) {
        return this.run('tool_today', text);
      }

      // «Мой прогресс» — что уже сделано и что осталось.
      if (/^(?:мой прогресс|мои успехи|что я сделал(?: сегодня)?|итоги дня)(?=\s|$|\?)/.test(norm)) {
        return this.run('tool_progress', text);
      }

      // «Мои важные даты» — день рождения, семья и напоминания.
      if (/^(?:мои важные даты|важные даты|что у меня по датам|какие у меня даты)(?=\s|$|\?)/.test(norm)) {
        return this.run('tool_dates', text);
      }

      // Расходы и лимит бюджета.
      const budget = this.budgetAnswer(text);
      if (budget) return budget;

      // Привычки: добавить, отметить, статистика.
      const habits = this.habitAnswer(text);
      if (habits) return habits;

      // Ежедневные расписания: «каждый день в 8 утра утренний брифинг».
      const dailySchedule = this.dailyScheduleAnswer(text);
      if (dailySchedule) return dailySchedule;

      // Напоминания: «напомни через 10 минут ...», «напомни в 9 ...»
      const reminder = this.reminderAnswer(text);
      if (reminder) return reminder;

      // Список покупок: «список покупок на неделю», «составь список покупок: ...».
      if (/^(?:составь|сделай|напиши|помоги\s+составить)?\s*список\s+покупок(?:\s+на\s+(?:неделю|день|выходные))?(?=\s|$|[:.,!?—-])/.test(norm)) {
        return this.run('tool_shopping', text);
      }

      // План на день: «план на день: позвонить маме, доделать отчёт».
      if (/^(?:составь|сделай|напиши|помоги\s+составить)?\s*план\s+на\s+(?:день|сегодня)(?=\s|$|[:.,!?—-])/.test(norm)) {
        return this.run('tool_dayplan', text);
      }

      // План на неделю.
      if (/^(?:составь|сделай|напиши|помоги\s+составить)?\s*план\s+на\s+неделю(?=\s|$|[:.,!?—-])/.test(norm)) {
        return this.run('tool_weekplan', text);
      }

      // Длинные тексты: статья, письмо, сочинение, план, инструкция.
      if (global.BotLongform && global.BotLongform.isRequest(text)) {
        return { text: global.BotLongform.compose(text, this.engine), effect: null };
      }

      // Перевод RU ⇄ EN: проверяем раньше единиц и калькулятора,
      // потому что «переведи ...» может содержать числа и «в».
      if (global.BotTranslate && global.BotTranslate.isRequest(text)) {
        return this.run('tool_translate', text);
      }

      // Быстрые инструменты: пароль, JSON, кредит, сон, часовой пояс.
      if (/^(?:сгенерируй|создай|придумай)\s+(?:пароль|парольную фразу)/.test(norm)) return this.run('tool_password', text);
      if (/^(?:отформатируй|форматируй|проверь)\s+json/.test(norm)) return this.run('tool_json', text);
      if (/(?:кредит|ипотек)/.test(norm) && /\d/.test(norm)) return this.run('tool_loan', text);
      if (/(?:во\s+сколько\s+лечь|когда\s+лечь)/.test(norm)) return this.run('tool_sleep', text);
      if (/(?:который\s+час|сколько\s+времени)\s+в\s+/.test(norm)) return this.run('tool_timezone', text);

      /* ----------------------- математика ----------------------- */

      if (/^(?:квадратный\s+)?корень\s+(?:из\s+)?|^sqrt\s+/.test(norm)) return this.run('tool_sqrt', text);
      if (/^(?:возведи|возвести)\s+/.test(norm) || /\s+в\s+степен[ьи]\s*/.test(norm)) return this.run('tool_power', text);
      if (/^(sin|cos|tg|tan|ctg|cot|синус|косинус|тангенс|котангенс)\s*[-+]?\d/.test(norm)) return this.run('tool_trig', text);
      if (/^(log|ln|lg|логарифм)\s/.test(norm)) return this.run('tool_log', text);
      if (/градус\w*\s+(?:в|->|→)\s+рад|рад\w*\s+(?:в|->|→)\s+градус/.test(norm)) return this.run('tool_radians', text);
      if (/(?:x\^?2|квадратн\w*\s+уравнени)/.test(norm) && /уравнени|=/.test(norm)) return this.run('tool_quadratic', text);
      if (/^пропорци|(?:^|\s)x\s*[/:]/.test(norm)) return this.run('tool_proportion', text);
      if (/^(среднее|медиана|мода|сумма|минимум|максимум|размах|статистика)\s/.test(norm)) return this.run('tool_stats', text);
      if (/^фибоначчи\s+\d+/.test(norm)) return this.run('tool_fibonacci', text);

      /* ----------------------- геометрия ------------------------ */

      if (/(площад|периметр|объ[её]м|объем|длина окружности)/.test(norm) &&
          /(круг|окружност|прямоугольник|квадрат|треугольник|трапец|ромб|куб|шар|сфер|цилиндр|конус|параллелепипед|коробк|брус)/.test(norm)) {
        return this.run('tool_geometry', text);
      }

      /* ----------------------- финансы -------------------------- */

      if (/^скидка\s/.test(norm)) return this.run('tool_discount', text);
      if (/^(ндс|выдели ндс|добавь ндс)(?:\s|$)/.test(norm)) return this.run('tool_vat', text);
      if (/^чаевые\s/.test(norm)) return this.run('tool_tip', text);
      if (/^(раздели|разделить|подели|поделить)\s+(?:сч[её]т|счет)\s/.test(norm) && /на\s+\d/.test(norm)) {
        return this.run('tool_split', text);
      }
      if (/^(что выгоднее|цена за (?:кг|килограмм|литр|единицу)|сколько стоит (?:кг|килограмм)|сравни цену)/.test(norm)) {
        return this.run('tool_unitprice', text);
      }
      if (/^простой процент/.test(norm)) return this.run('tool_interest', text);
      if (/^(сложный процент|капитализац)/.test(norm)) return this.run('tool_compound', text);
      if (/^(кредит|ипотека|займ)\s/.test(norm)) return this.run('tool_loan', text);
      if (/на сколько процентов/.test(norm)) return this.run('tool_percent_change', text);
      if (/^(наценка|маржа)\s/.test(norm)) return this.run('tool_markup', text);

      /* ----------------------- практика ------------------------- */

      if (/^(скорость|путь|расстояние|время)\s+[\d.,]/.test(norm) && /(за|при|со скоростью)/.test(norm)) return this.run('tool_speed', text);
      if (/^(расход|топливо)\s+[\d.,]/.test(norm)) return this.run('tool_fuel', text);
      if (/^(возраст|сколько лет)\s+/.test(norm)) return this.run('tool_age', text);
      if (/сколько дней между/.test(norm)) return this.run('tool_datediff', text);
      if (/сколько\s+(?:дней\s+)?(?:осталось\s+)?до\s+(?:моего\s+)?дня\s+рождения/.test(norm)) return this.run('tool_birthday', text);
      if (/^через\s+сколько\s+(?:дней|времени)(?=\s|$)/.test(norm)) return this.run('tool_countdown', text);
      if (/сколько\s+(?:дней\s+)?(?:осталось\s+)?до\s+\S+/.test(norm)) return this.run('tool_countdown', text);
      if (/(день недели|какой день)/.test(norm)) return this.run('tool_weekday', text);
      if (/(неделя года|какая неделя|номер недели)/.test(norm)) return this.run('tool_weeknumber', text);
      if (/^(unix|таймстамп|timestamp|unix время)/.test(norm)) return this.run('tool_timestamp', text);

      /* ----------------------- текст и данные ------------------- */

      if (/^(base64|бейс64|закодируй base64|decode base64|расшифруй base64|раскодируй base64)\s*/.test(norm)) return this.run('tool_base64', text);
      if (/^(хэш|хеш|hash|crc32|контрольная сумма)\s+/.test(norm)) return this.run('tool_hash', text);
      if (/^(прописью|число прописью|напиши прописью|сумма прописью)\s+/.test(norm)) return this.run('tool_words', text);
      if (/^(сколько\s+(?:слов|символов|знаков)|слов\s+в\s+тексте|длина\s+текста|статистика\s+текста)\b/.test(norm)) return this.run('tool_wordcount', text);
      if (/^транслит\s+/.test(norm)) return this.run('tool_translit', text);
      if (/^(верхний регистр|нижний регистр|заглавные буквы|строчные буквы)\s*/.test(norm)) return this.run('tool_case', text);
      if (/^(палиндром ли|проверь палиндром|палиндром)\s+/.test(norm)) return this.run('tool_palindrome', text);
      if (/^замени\s+/.test(norm)) return this.run('tool_replace', text);
      if (/^(отсортируй|сортировка|сортировать)\s+/.test(norm)) return this.run('tool_sort', text);
      if (/^(убери дубликаты|удали повторы|уникальные)\s+/.test(norm)) return this.run('tool_unique', text);
      if (/(?:в|переведи.*в)\s*(?:шестнадцатеричн|восьмеричн)/.test(norm) || /(?:из\s+\d+\s+в\s+\d+)/.test(norm)) return this.run('tool_base', text);

      if (/^(монетка|подбрось монетку|орел или решка)/.test(norm)) return this.run('tool_coin', text);
      if (/(^|\s)(кубик|кости|d\d+)(\s|$)/.test(norm)) return this.run('tool_dice', text);
      if (/(^|\s)(uuid|гуид|guid)(\s|$)/.test(norm)) return this.run('tool_uuid', text);
      if (/^(пароль|сгенерируй пароль|придумай пароль)/.test(norm)) return this.run('tool_password', text);

      if (/^(список дел|мои дела|что по делам|покажи дела)/.test(norm)) return this.run('tool_todo', text);
      if (/^(добавь|запиши)\s+(?:в\s+)?(?:список\s+дел|задачу|дело|дела)\s+/.test(norm)) return this.run('tool_todo', text);
      if (/^(сделал|выполнил|готово)\s/.test(norm)) return this.run('tool_todo', text);
      if (/^(очисти|удали)\s+(список дел|дела)$/.test(norm)) return this.run('tool_todo', text);

      if (/^(мои заметки|покажи заметки|заметки)$/.test(norm)) return this.run('tool_note', text);
      if (/^(очисти|удали)\s+заметки$/.test(norm)) return this.run('tool_note', text);
      if (/^(запомни\s+)?заметк[ауи]\s*[:—-]?\s*/.test(norm)) return this.run('tool_note', text);

      if (/^(таймер|напомни(?:\s+через)?)\s/.test(norm)) return this.run('tool_timer', text);
      if (/сколько\s+дней\s+до\s+/.test(norm)) return this.run('tool_days_until', text);

      if (/^(имт|bmi)\s+/.test(norm)) return this.run('tool_bmi', text);
      if (/^(нод|нок|наибольший общий|наименьшее общее)/.test(norm)) return this.run('tool_gcd', text);
      if (/^факториал\s+\d+/.test(norm)) return this.run('tool_factorial', text);
      if (/^(простое ли|проверь простоту)\s+\d+/.test(norm)) return this.run('tool_prime', text);
      if (/^случайное число/.test(norm)) return this.run('tool_random', text);
      if (/^(выбери|выберите)(\s+из)?\s+/.test(norm) && /[,]|\bили\b/.test(norm)) return this.run('tool_pick', text);
      if (/^переверни\s+/.test(norm)) return this.run('tool_reverse', text);
      if (/^сколько\s+слов\s+в\s+/.test(norm)) return this.run('tool_wordcount', text);
      if (/(\d+)\s*(?:в|переведи.*в)\s*(?:двоичн|бинарн)/.test(norm) || /^(двоичн|бинарн)\w*\s*(?:код\s*)?\d+/.test(norm)) {
        return this.run('tool_binary', text);
      }
      if (/(\d+)\s*(?:в|переведи.*в)\s*римск/.test(norm) || /^римск[а-яё]*\s*(?:число\s*)?\d+/.test(norm)) {
        return this.run('tool_roman', text);
      }
      if (/^цезар[а-я]*\s+-?\d*\s+/.test(norm)) return this.run('tool_caesar', text);
      if (/^морзе\s+/.test(norm)) return this.run('tool_morse', text);

      // Проценты: 20% от 250, «сколько будет 15% от 2000»
      if (/[\d.,]+\s*%?\s*(?:процент[а-яё]*\s*)?(?:от|из)\s*[\d.,]+/.test(norm) && !/переведи|римск|дроб/.test(norm)) {
        return this.run('tool_percent', text);
      }

      // Температура: «20 градусов в фаренгейты», «100 f в c».
      if (/(?:градус|°|фаренгейт|цельс|кельвин)/.test(norm) && /(?:в|->|→)/.test(norm) && /[\d.,-]/.test(norm)) {
        return this.run('tool_temperature', text);
      }

      // Матрица решений: варианты и критерии в одной строке.
      if (/(матрица\s+решений|сравни\s+.+\s+по\s+критериям)/.test(norm)) {
        const candidate = this.run('tool_decisionmatrix', text);
        if (candidate && candidate.text) return candidate;
      }

      // Геометрия и бытовые расчёты: площадь, периметр, объём, обои, краска, плитка.
      if (/(площад|периметр|объ[её]м|обои|обоев|краск|плитк)/.test(norm) && /\d/.test(norm)) {
        const candidate = this.run('tool_geometry', text);
        if (candidate && candidate.text) return candidate;
      }

      // Единицы: 5 км в метры, 100 f в c
      if (/(?:^|\s)[\d.,-]+\s*[a-zа-я]{1,12}\s+(?:в|->|→)\s+[a-zа-я]{1,12}(?:\s|$)/.test(norm)) {
        const candidate = this.run('tool_unit', text);
        if (candidate && !/Не знаю такие|разные величины|Не понял единицы/.test(candidate.text)) return candidate;
      }

      // Калькулятор: только если есть выражение с цифрами и операцией
      const exprMatch = text.match(/(?:посчитай|вычисли|рассчитай|сколько будет|реши)\s+(.+)/i);
      const bareExpr = /^[\d\s().,+\-*/^×х÷]+$/.test(text) && /[+\-*/^×÷]/.test(text);

      if (exprMatch) {
        const candidate = this.run('tool_calc', exprMatch[1]);
        if (candidate && !/Не получилось/.test(candidate.text)) return candidate;
      }

      if (bareExpr) {
        const candidate = this.run('tool_calc', text);
        if (candidate && !/Не получилось/.test(candidate.text)) return candidate;
      }

      return null;
    }
  }

  global.BotTools = BotTools;
})(typeof window !== 'undefined' ? window : globalThis);
