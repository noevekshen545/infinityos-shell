/*
 * InfinityOS default mini-app catalog.
 * Classic UMD/IIFE: exposes window.InfinityDefaultCatalog and module.exports.
 * Every html string is a self-contained sandboxed iframe document.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InfinityDefaultCatalog = factory();
})(typeof window !== "undefined" ? window : (typeof self !== "undefined" ? self : this), function () {
  "use strict";

  var BASE_CSS = `
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#0b1020;color:#e9eefb;padding:12px;min-height:100vh}.wrap{max-width:780px;margin:auto}.card{background:#131b2f;border:1px solid #ffffff17;border-radius:14px;padding:12px;margin-bottom:10px}h1{font-size:19px;margin:0 0 4px}h2{font-size:15px;margin:0 0 8px}p{margin:0}.hint{color:#93a2c4;font-size:12px}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.grid{display:grid;gap:8px}button{font:inherit;border:0;border-radius:9px;padding:9px 12px;background:#2b3d63;color:#eef3ff;cursor:pointer}button.primary{background:linear-gradient(135deg,#4f7cff,#8a5cff)}button.ghost{background:#ffffff12}button.danger{background:#632b3d}button:disabled{opacity:.45}input,textarea,select{font:inherit;color:#eef3ff;background:#0d1528;border:1px solid #ffffff24;border-radius:9px;padding:9px;outline:0;max-width:100%}textarea{resize:vertical;min-height:80px;width:100%}.item{display:flex;gap:9px;align-items:center;padding:8px 9px;background:#ffffff0a;border-radius:9px;margin-bottom:5px}.item .grow{flex:1;min-width:0;overflow-wrap:anywhere}.item.done .grow{text-decoration:line-through;opacity:.5}.badge{display:inline-block;padding:2px 7px;border-radius:99px;background:#6e8cff29;color:#b9c9ff;font-size:11px}.empty{color:#7f8dad;text-align:center;padding:14px}.big{font-size:32px;font-weight:700}canvas{width:100%;touch-action:none;border-radius:12px;background:#0b1222;border:1px solid #ffffff1a}.bar{height:9px;border-radius:99px;background:#ffffff14;overflow:hidden}.bar>i{display:block;height:100%;border-radius:99px;background:#5b7cff}
`;

  var BRIDGE_JS = `
const send=(t,p)=>parent.postMessage(Object.assign({type:t},p||{}),"*");
const BUS={app:null,role:"local",isHost:true,users:[],state:null,me:"P-"+Math.random().toString(36).slice(2,5).toUpperCase()};
const H={init:[],state:[],users:[],action:[]};let READY=false;
const emit=(k,p)=>{(H[k]||[]).forEach(f=>{try{f(p)}catch(e){console.error(e)}});};
const on=(k,f)=>{(H[k]=H[k]||[]).push(f);if(k==="init"&&READY)try{f(BUS)}catch(e){}};
addEventListener("message",e=>{const d=e.data;if(!d||typeof d!=="object")return;
if(d.type==="infinity-app-init"){BUS.app=d.app||BUS.app;BUS.role=d.role||"guest";BUS.isHost=d.isHost!==false;BUS.users=Array.isArray(d.users)?d.users:[];BUS.state=d.state;READY=true;emit("init",BUS);}
else if(d.type==="infinity-app-state"){BUS.state=d.state;emit("state",d.state);}
else if(d.type==="infinity-app-users"){BUS.users=Array.isArray(d.users)?d.users:[];emit("users",BUS.users);}
else if(d.type==="infinity-app-action"){emit("action",d.action);}});
const notify=t=>send("infinity-app-notify",{text:String(t)});
function mp(def,red,render){let s=def();const pub=()=>{send("infinity-app-state",{state:s});render(s)};const commit=n=>{if(!n||typeof n!=="object")return;s=n;if(READY&&BUS.isHost)send("infinity-app-state",{state:s});render(s)};on("init",i=>{s=i.state&&typeof i.state==="object"?i.state:def();if(i.isHost&&!i.state)send("infinity-app-state",{state:s});render(s)});on("state",x=>{if(x&&typeof x==="object"){s=x;render(s)}});on("action",a=>{if(!BUS.isHost)return;const n=red(s,a||{});if(n&&typeof n==="object"){s=n;pub()}});return{get:()=>s,set:commit,action:a=>{if(BUS.isHost){const n=red(s,a||{});if(n&&typeof n==="object"){s=n;pub()}}else send("infinity-app-action",{action:a})},render:()=>render(s),me:()=>BUS.me,host:()=>BUS.isHost};}
const $=s=>document.querySelector(s),$$=s=>Array.prototype.slice.call(document.querySelectorAll(s));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
`;

  const doc = (title, body, extraCss, script) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${BASE_CSS}${extraCss || ""}</style></head><body>${body}<script>${BRIDGE_JS}
${script}
</script></body></html>`;

  var QUIZ_MAIN = [
    { q: "Какая планета ближе всего к Солнцу?", options: ["Венера", "Меркурий", "Марс", "Земля"], correct: 1 },
    { q: "Сколько костяшек в классическом домино?", options: ["24", "28", "32", "36"], correct: 1 },
    { q: "Что означает HTML?", options: ["Язык разметки", "База данных", "Протокол", "Графический формат"], correct: 0 },
    { q: "Сколько цветов в радуге по традиции?", options: ["5", "6", "7", "8"], correct: 2 },
    { q: "Кто написал «Лунную сонату»?", options: ["Моцарт", "Бетховен", "Бах", "Шопен"], correct: 1 }
  ];

  var QUIZ_DUEL = [
    { q: "Столица Японии?", options: ["Киото", "Токио", "Осака", "Сеул"], correct: 1 },
    { q: "Сколько минут в сутках?", options: ["1200", "1440", "1800", "2400"], correct: 1 },
    { q: "Кто написал «Евгения Онегина»?", options: ["Лермонтов", "Гоголь", "Пушкин", "Толстой"], correct: 2 },
    { q: "Самая большая планета Солнечной системы?", options: ["Сатурн", "Юпитер", "Нептун", "Земля"], correct: 1 },
    { q: "Сколько будет 7 × 8?", options: ["48", "54", "56", "64"], correct: 2 },
    { q: "Химический символ золота?", options: ["Ag", "Au", "Fe", "Cu"], correct: 1 }
  ];

  var apps = [];

  apps.push({
    id: "notes",
    title: "Заметки",
    icon: "fa-note-sticky",
    emoji: "📝",
    color: "#7aa2ff",
    description: "Быстрые личные заметки с сохранением на устройстве.",
    kind: "app",
    multiplayer: false,
    html: doc("Заметки", `
<div class="wrap">
  <div class="card">
    <h1>📝 Заметки</h1>
    <p class="hint">Короткие мысли сохраняются прямо на этом устройстве.</p>
    <div class="row" style="margin-top:10px"><input id="nt" placeholder="Заголовок" style="flex:1;min-width:140px"><input id="nb" placeholder="Текст заметки" style="flex:2;min-width:180px"><button class="primary" id="add">Добавить</button></div>
  </div>
  <div class="card"><div id="list"></div></div>
</div>`, "", `(function () {
  const KEY = "inf-notes-v1";
  let notes = load(KEY, []);
  const list = $("#list"), nt = $("#nt"), nb = $("#nb");
  function persist() { save(KEY, notes); }
  function render() {
    list.innerHTML = notes.length ? notes.map(function (n, i) {
      return '<div class="item"><div class="grow"><b>' + esc(n.t) + '</b><div class="hint">' + esc(n.b) + '</div><div class="hint">' + new Date(n.at).toLocaleString("ru-RU") + '</div></div><button class="ghost" data-i="' + i + '">×</button></div>';
    }).join("") : '<div class="empty">Пока пусто — добавьте первую заметку.</div>';
  }
  function add() {
    const t = nt.value.trim(), b = nb.value.trim();
    if (!t && !b) return;
    notes.unshift({ t: t || "Без заголовка", b: b, at: Date.now() });
    nt.value = ""; nb.value = ""; persist(); render(); notify("Заметка сохранена");
  }
  $("#add").onclick = add;
  nt.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
  nb.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
  list.addEventListener("click", function (e) {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    notes.splice(Number(b.dataset.i), 1); persist(); render();
  });
  render();
})();`)
  });

  apps.push({
    id: "todo",
    title: "Список дел",
    icon: "fa-list-check",
    emoji: "✅",
    color: "#62d0a0",
    description: "Простой список задач с отметками выполнения.",
    kind: "app",
    multiplayer: false,
    html: doc("Список дел", `
<div class="wrap">
  <div class="card">
    <h1>✅ Список дел</h1>
    <p class="hint" id="stat"></p>
    <div class="row" style="margin-top:10px"><input id="txt" placeholder="Что нужно сделать?" style="flex:1"><button class="primary" id="add">Добавить</button></div>
  </div>
  <div class="card"><div id="list"></div><button class="ghost" id="clear" style="margin-top:6px">Убрать выполненные</button></div>
</div>`, "", `(function () {
  const KEY = "inf-todo-v1";
  let items = load(KEY, []);
  const list = $("#list"), txt = $("#txt"), stat = $("#stat");
  function persist() { save(KEY, items); }
  function render() {
    const left = items.filter(function (i) { return !i.done; }).length;
    stat.textContent = items.length ? ("Осталось: " + left + " из " + items.length) : "Добавьте первую задачу.";
    list.innerHTML = items.length ? items.map(function (it, i) {
      return '<label class="item ' + (it.done ? "done" : "") + '"><input type="checkbox" data-toggle="' + i + '" ' + (it.done ? "checked" : "") + '><span class="grow">' + esc(it.t) + '</span><button class="ghost" data-del="' + i + '" type="button">×</button></label>';
    }).join("") : '<div class="empty">Список пуст.</div>';
  }
  function add() {
    const t = txt.value.trim();
    if (!t) return;
    items.unshift({ t: t, done: false }); txt.value = ""; persist(); render();
  }
  $("#add").onclick = add;
  txt.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
  list.addEventListener("change", function (e) {
    const i = e.target.dataset.toggle;
    if (i == null) return;
    items[i].done = e.target.checked; persist(); render();
  });
  list.addEventListener("click", function (e) {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    items.splice(Number(b.dataset.del), 1); persist(); render();
  });
  $("#clear").onclick = function () {
    items = items.filter(function (i) { return !i.done; }); persist(); render();
  };
  render();
})();`)
  });

  apps.push({
    id: "calculator",
    title: "Калькулятор",
    icon: "fa-calculator",
    emoji: "🧮",
    color: "#f0a85c",
    description: "Быстрый калькулятор с клавиатурой и историей выражения.",
    kind: "app",
    multiplayer: false,
    html: doc("Калькулятор", `
<div class="wrap" style="max-width:420px">
  <div class="card">
    <h1>🧮 Калькулятор</h1>
    <input id="expr" class="mono" placeholder="Например: (12 + 8) * 3" style="width:100%;margin:8px 0;font-size:18px;text-align:right">
    <div id="out" class="big mono" style="text-align:right;min-height:38px;color:#9db6ff">0</div>
    <div class="grid" id="pad" style="grid-template-columns:repeat(4,1fr);margin-top:10px">
      <button data-k="C" class="danger">C</button><button data-k="(" class="ghost">(</button><button data-k=")" class="ghost">)</button><button data-k="÷" class="ghost">÷</button>
      <button data-k="7">7</button><button data-k="8">8</button><button data-k="9">9</button><button data-k="×" class="ghost">×</button>
      <button data-k="4">4</button><button data-k="5">5</button><button data-k="6">6</button><button data-k="−" class="ghost">−</button>
      <button data-k="1">1</button><button data-k="2">2</button><button data-k="3">3</button><button data-k="+" class="ghost">+</button>
      <button data-k="0">0</button><button data-k=".">.</button><button data-k="%" class="ghost">%</button><button data-k="=" class="primary">=</button>
    </div>
    <p class="hint" style="margin-top:8px">Enter — посчитать, Backspace — стереть символ.</p>
  </div>
</div>`, "", `(function () {
  const expr = $("#expr"), out = $("#out");
  function calc() {
    let x = expr.value.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/%/g, "/100");
    x = x.replace(/[^0-9+*/(). -]/g, "");
    if (!x.trim() || !/[0-9]/.test(x)) return;
    try {
      const v = Function('"use strict";return (' + x + ')')();
      if (typeof v !== "number" || !isFinite(v)) throw new Error("bad");
      out.textContent = String(Number(v.toFixed(10)));
    } catch (e) { out.textContent = "Ошибка"; }
  }
  $("#pad").addEventListener("click", function (e) {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    const k = b.dataset.k;
    if (k === "C") { expr.value = ""; out.textContent = "0"; return; }
    if (k === "=") { calc(); return; }
    expr.value += k;
    expr.focus();
  });
  expr.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); calc(); }
    if (e.key === "Escape") { expr.value = ""; out.textContent = "0"; }
  });
  expr.focus();
})();`)
  });

  apps.push({
    id: "pomodoro",
    title: "Помидорный таймер",
    icon: "fa-clock",
    emoji: "🍅",
    color: "#ff7a7a",
    description: "Помодоро-таймер с пресетами фокуса и короткого перерыва.",
    kind: "app",
    multiplayer: false,
    html: doc("Помидорный таймер", `
<div class="wrap" style="max-width:460px">
  <div class="card" style="text-align:center">
    <h1>🍅 Помидорный таймер</h1>
    <p class="hint" id="mode">Фокус</p>
    <div class="big mono" id="time" style="font-size:64px;letter-spacing:2px;margin:8px 0">25:00</div>
    <div class="bar"><i id="progress" style="width:100%"></i></div>
    <div class="row" style="justify-content:center;margin-top:14px">
      <button class="primary" id="start">Старт</button>
      <button class="ghost" id="reset">Сброс</button>
    </div>
    <div class="row" style="justify-content:center;margin-top:10px">
      <button class="ghost" data-min="25">25 мин</button><button class="ghost" data-min="15">15 мин</button><button class="ghost" data-min="5">5 мин</button>
    </div>
    <p class="hint" id="status" style="margin-top:12px">Соберитесь и начните фокус-сессию.</p>
  </div>
</div>`, "", `(function () {
  let total = 25 * 60, secs = total, timer = null, mode = "Фокус";
  const time = $("#time"), bar = $("#progress"), start = $("#start"), modeEl = $("#mode"), status = $("#status");
  function paint() {
    const m = Math.floor(secs / 60), s = secs % 60;
    time.textContent = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    bar.style.width = (total ? (secs / total) * 100 : 0) + "%";
    modeEl.textContent = mode;
    start.textContent = timer ? "Пауза" : "Старт";
  }
  function stop() { clearInterval(timer); timer = null; paint(); }
  function tick() {
    secs = Math.max(0, secs - 1);
    if (secs <= 0) {
      stop();
      status.textContent = "Время вышло! Сделайте паузу или начните заново.";
      notify(mode + ": время вышло");
      return;
    }
    paint();
  }
  start.onclick = function () {
    if (timer) { stop(); status.textContent = "Пауза."; return; }
    if (secs <= 0) secs = total;
    timer = setInterval(tick, 1000);
    status.textContent = "Таймер идёт…";
    paint();
  };
  $("#reset").onclick = function () { stop(); secs = total; status.textContent = "Таймер сброшен."; paint(); };
  $$("[data-min]").forEach(function (b) {
    b.onclick = function () {
      stop(); total = Number(b.dataset.min) * 60; secs = total;
      mode = Number(b.dataset.min) >= 15 ? "Фокус" : "Перерыв";
      status.textContent = "Выбрано: " + b.dataset.min + " минут.";
      paint();
    };
  });
  paint();
})();`)
  });

  apps.push({
    id: "stopwatch",
    title: "Секундомер",
    icon: "fa-stopwatch",
    emoji: "⏱️",
    color: "#7ad7ff",
    description: "Точный секундомер с кругами и быстрым сбросом.",
    kind: "app",
    multiplayer: false,
    html: doc("Секундомер", `
<div class="wrap" style="max-width:500px">
  <div class="card" style="text-align:center">
    <h1>⏱️ Секундомер</h1>
    <div class="big mono" id="time" style="font-size:54px;margin:10px 0">00:00.0</div>
    <div class="row" style="justify-content:center"><button class="primary" id="start">Старт</button><button class="ghost" id="lap">Круг</button><button class="ghost danger" id="reset">Сброс</button></div>
  </div>
  <div class="card"><h2>Круги</h2><div id="laps"><div class="empty">Кругов пока нет.</div></div></div>
</div>`, "", `(function () {
  let elapsed = 0, started = 0, timer = null, laps = [];
  const time = $("#time"), start = $("#start"), lap = $("#lap"), list = $("#laps");
  function now() { return elapsed + (timer ? Date.now() - started : 0); }
  function fmt(t) {
    const m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, d = Math.floor(t / 100) % 10;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s + "." + d;
  }
  function paint() { time.textContent = fmt(now()); start.textContent = timer ? "Пауза" : "Старт"; }
  function renderLaps() {
    list.innerHTML = laps.length ? laps.map(function (v, i) {
      return '<div class="item"><span class="badge">#' + (laps.length - i) + '</span><span class="grow mono">' + fmt(v) + '</span></div>';
    }).join("") : '<div class="empty">Кругов пока нет.</div>';
  }
  start.onclick = function () {
    if (timer) { elapsed = now(); clearInterval(timer); timer = null; }
    else { started = Date.now(); timer = setInterval(paint, 37); }
    paint();
  };
  lap.onclick = function () {
    if (now() <= 0) return;
    laps.unshift(now()); renderLaps();
  };
  $("#reset").onclick = function () {
    clearInterval(timer); timer = null; elapsed = 0; laps = []; renderLaps(); paint();
  };
  paint();
})();`)
  });

  apps.push({
    id: "mood-diary",
    title: "Дневник настроения",
    icon: "fa-face-smile",
    emoji: "🌤️",
    color: "#f4c96b",
    description: "Отмечайте настроение и короткие заметки по дням.",
    kind: "app",
    multiplayer: false,
    html: doc("Дневник настроения", `
<div class="wrap" style="max-width:560px">
  <div class="card">
    <h1>🌤️ Дневник настроения</h1>
    <p class="hint">Как вы себя чувствуете сегодня?</p>
    <div class="grid moods" id="moods" style="margin:10px 0"></div>
    <input id="note" placeholder="Пара слов о дне (необязательно)" style="width:100%">
    <div class="row" style="margin-top:8px"><button class="primary" id="save">Записать</button><span class="hint" id="count"></span></div>
  </div>
  <div class="card"><h2>История</h2><div id="hist"></div></div>
</div>`, `
.moods{grid-template-columns:repeat(auto-fit,minmax(62px,1fr))}.mood{padding:9px 4px;display:flex;flex-direction:column;gap:2px;align-items:center;font-size:22px}.mood small{font-size:10px;color:#b8c5e2}.mood.sel{outline:2px solid #7aa2ff;background:#2b3d63}
`, `(function () {
  const MOODS = [["😄", "Отлично"], ["🙂", "Хорошо"], ["😐", "Нормально"], ["😔", "Грустно"], ["😡", "Злюсь"]];
  const KEY = "inf-mood-v1";
  let records = load(KEY, []), selected = "🙂";
  const moods = $("#moods"), hist = $("#hist"), note = $("#note"), count = $("#count");
  function persist() { save(KEY, records); }
  function paintMoods() {
    moods.innerHTML = MOODS.map(function (m) {
      return '<button class="mood ' + (m[0] === selected ? "sel" : "") + '" data-m="' + m[0] + '">' + m[0] + '<small>' + m[1] + '</small></button>';
    }).join("");
  }
  function paintHistory() {
    count.textContent = "Записей: " + records.length;
    hist.innerHTML = records.length ? records.map(function (r, i) {
      return '<div class="item"><span style="font-size:22px">' + r.m + '</span><div class="grow"><div class="hint">' + new Date(r.at).toLocaleString("ru-RU") + '</div>' + (r.n ? '<div>' + esc(r.n) + '</div>' : "") + '</div><button class="ghost" data-i="' + i + '">×</button></div>';
    }).join("") : '<div class="empty">Пока нет записей.</div>';
  }
  moods.addEventListener("click", function (e) {
    const b = e.target.closest("[data-m]");
    if (!b) return;
    selected = b.dataset.m; paintMoods();
  });
  $("#save").onclick = function () {
    records.unshift({ m: selected, n: note.value.trim(), at: Date.now() });
    note.value = ""; persist(); paintHistory(); notify("Настроение записано");
  };
  hist.addEventListener("click", function (e) {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    records.splice(Number(b.dataset.i), 1); persist(); paintHistory();
  });
  paintMoods(); paintHistory();
})();`)
  });

  apps.push({
    id: "unit-converter",
    title: "Конвертер величин",
    icon: "fa-ruler-combined",
    emoji: "📐",
    color: "#9d8cff",
    description: "Перевод длины, массы и температуры в один клик.",
    kind: "app",
    multiplayer: false,
    html: doc("Конвертер величин", `
<div class="wrap" style="max-width:520px">
  <div class="card">
    <h1>📐 Конвертер величин</h1>
    <p class="hint">Выберите категорию, введите значение и получите результат.</p>
    <select id="cat" style="width:100%;margin:10px 0"></select>
    <input id="val" type="number" value="1" step="any" style="width:100%;font-size:22px">
    <div class="row" style="margin-top:8px"><select id="from" style="flex:1"></select><button class="ghost" id="swap" title="Поменять">⇄</button><select id="to" style="flex:1"></select></div>
    <div class="card" style="margin:10px 0 0;background:rgba(255,255,255,.04)"><div class="hint">Результат</div><div class="big mono" id="out" style="color:#9db6ff">—</div></div>
  </div>
</div>`, "", `(function () {
  const DATA = {
    length: { name: "Длина", units: { mm: "миллиметры", cm: "сантиметры", m: "метры", km: "километры", in: "дюймы", ft: "футы" } },
    mass: { name: "Масса", units: { g: "граммы", kg: "килограммы", t: "тонны", lb: "фунты", oz: "унции" } },
    temp: { name: "Температура", units: { C: "°C", F: "°F", K: "Кельвины" } }
  };
  const FACTOR = { length: { mm: .001, cm: .01, m: 1, km: 1000, in: .0254, ft: .3048 }, mass: { g: .001, kg: 1, t: 1000, lb: .453592, oz: .0283495 } };
  const cat = $("#cat"), from = $("#from"), to = $("#to"), val = $("#val"), out = $("#out");
  function fillSelect(sel, keys) {
    sel.innerHTML = keys.map(function (k) { return '<option value="' + k + '">' + DATA[cat.value].units[k] + '</option>'; }).join("");
  }
  function setup() {
    cat.innerHTML = Object.keys(DATA).map(function (k) { return '<option value="' + k + '">' + DATA[k].name + '</option>'; }).join("");
    from.innerHTML = ""; to.innerHTML = "";
    const keys = Object.keys(DATA[cat.value].units);
    fillSelect(from, keys); fillSelect(to, keys);
    from.value = keys[0]; to.value = keys[1] || keys[0];
    if (cat.value === "temp") { from.value = "C"; to.value = "F"; }
    calc();
  }
  function calc() {
    const v = Number(val.value);
    if (!isFinite(v)) { out.textContent = "—"; return; }
    let r;
    if (cat.value === "temp") {
      const C = from.value === "C" ? v : from.value === "F" ? (v - 32) * 5 / 9 : v - 273.15;
      r = to.value === "C" ? C : to.value === "F" ? C * 9 / 5 + 32 : C + 273.15;
    } else {
      r = v * FACTOR[cat.value][from.value] / FACTOR[cat.value][to.value];
    }
    out.textContent = (Math.round(r * 100000) / 100000).toLocaleString("ru-RU") + " " + DATA[cat.value].units[to.value];
  }
  cat.onchange = setup;
  from.onchange = calc; to.onchange = calc; val.oninput = calc;
  $("#swap").onclick = function () { const t = from.value; from.value = to.value; to.value = t; calc(); };
  setup();
})();`)
  });

  apps.push({
    id: "password-generator",
    title: "Генератор паролей",
    icon: "fa-key",
    emoji: "🔐",
    color: "#6ee7c8",
    description: "Случайные пароли с настройкой длины и символов.",
    kind: "app",
    multiplayer: false,
    html: doc("Генератор паролей", `
<div class="wrap" style="max-width:500px">
  <div class="card">
    <h1>🔐 Генератор паролей</h1>
    <div class="row" style="margin:10px 0"><input id="out" class="mono" readonly style="flex:1;font-size:16px"><button class="primary" id="copy">Копировать</button></div>
    <div class="row"><button class="primary" id="gen" style="flex:1">Сгенерировать новый</button></div>
    <label class="hint" style="display:block;margin-top:14px">Длина: <b id="lenv">16</b></label>
    <input id="len" type="range" min="8" max="32" value="16" style="width:100%">
    <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:8px">
      <label class="item"><input type="checkbox" id="low" checked> Строчные</label>
      <label class="item"><input type="checkbox" id="up" checked> Заглавные</label>
      <label class="item"><input type="checkbox" id="num" checked> Цифры</label>
      <label class="item"><input type="checkbox" id="sym" checked> Символы</label>
    </div>
  </div>
</div>`, "", `(function () {
  const SETS = { low: "abcdefghijkmnopqrstuvwxyz", up: "ABCDEFGHJKLMNPQRSTUVWXYZ", num: "23456789", sym: "!@#$%^&*()-_=+?" };
  const out = $("#out"), len = $("#len"), lenv = $("#lenv");
  function rnd(n) {
    if (window.crypto && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
    return Math.floor(Math.random() * n);
  }
  function pick(s) { return s.charAt(rnd(s.length)); }
  function generate() {
    const size = Number(len.value);
    const chosen = ["low", "up", "num", "sym"].filter(function (k) { return $("#" + k).checked; });
    if (!chosen.length) { $("#low").checked = true; chosen.push("low"); }
    const chars = [];
    chosen.forEach(function (k) { chars.push(pick(SETS[k])); });
    const all = chosen.map(function (k) { return SETS[k]; }).join("");
    while (chars.length < size) chars.push(pick(all));
    for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = chars[i]; chars[i] = chars[j]; chars[j] = t; }
    out.value = chars.join("");
    lenv.textContent = size;
  }
  $("#gen").onclick = generate;
  len.oninput = generate;
  ["low", "up", "num", "sym"].forEach(function (k) { $("#" + k).onchange = generate; });
  $("#copy").onclick = function () {
    const text = out.value;
    function done() { notify("Пароль скопирован"); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { out.select(); document.execCommand("copy"); done(); });
    else { out.select(); document.execCommand("copy"); done(); }
  };
  generate();
})();`)
  });

  apps.push({
    id: "shopping-list",
    title: "Список покупок",
    icon: "fa-cart-shopping",
    emoji: "🛒",
    color: "#7be0a3",
    description: "Список покупок с количеством и отметками в корзине.",
    kind: "app",
    multiplayer: false,
    html: doc("Список покупок", `
<div class="wrap" style="max-width:580px">
  <div class="card">
    <h1>🛒 Список покупок</h1>
    <p class="hint" id="stat"></p>
    <div class="row" style="margin-top:10px"><input id="name" placeholder="Что купить?" style="flex:2;min-width:150px"><input id="qty" type="number" value="1" min="1" style="width:80px"><button class="primary" id="add">Добавить</button></div>
  </div>
  <div class="card"><div id="list"></div><button class="ghost" id="clear" style="margin-top:6px">Убрать купленное</button></div>
</div>`, "", `(function () {
  const KEY = "inf-shopping-v1";
  let items = load(KEY, []);
  const list = $("#list"), name = $("#name"), qty = $("#qty"), stat = $("#stat");
  function persist() { save(KEY, items); }
  function render() {
    const bought = items.filter(function (i) { return i.done; }).length;
    stat.textContent = items.length ? ("Купить: " + (items.length - bought) + " · В корзине: " + bought) : "Добавьте первый пункт.";
    list.innerHTML = items.length ? items.map(function (it, i) {
      return '<label class="item ' + (it.done ? "done" : "") + '"><input type="checkbox" data-t="' + i + '" ' + (it.done ? "checked" : "") + '><span class="grow">' + esc(it.t) + '</span><span class="badge">× ' + (it.q || 1) + '</span><button class="ghost" data-d="' + i + '" type="button">×</button></label>';
    }).join("") : '<div class="empty">Пока ничего не куплено — добавьте пункт.</div>';
  }
  function add() {
    const t = name.value.trim();
    if (!t) return;
    items.unshift({ t: t, q: Math.max(1, Number(qty.value) || 1), done: false });
    name.value = ""; qty.value = "1"; persist(); render();
  }
  $("#add").onclick = add;
  name.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
  list.addEventListener("change", function (e) {
    const i = e.target.dataset.t;
    if (i == null) return;
    items[i].done = e.target.checked; persist(); render();
  });
  list.addEventListener("click", function (e) {
    const b = e.target.closest("[data-d]");
    if (!b) return;
    items.splice(Number(b.dataset.d), 1); persist(); render();
  });
  $("#clear").onclick = function () { items = items.filter(function (i) { return !i.done; }); persist(); render(); };
  render();
})();`)
  });

  apps.push({
    id: "text-editor",
    title: "Текстовый редактор",
    icon: "fa-pen-nib",
    emoji: "📄",
    color: "#a8b9ff",
    description: "Чистый текстовый редактор с автосохранением и счётчиком.",
    kind: "app",
    multiplayer: false,
    html: doc("Текстовый редактор", `
<div class="wrap">
  <div class="card">
    <h1>📄 Текстовый редактор</h1>
    <input id="title" placeholder="Заголовок документа" style="width:100%;margin:8px 0;font-weight:600">
    <textarea id="text" class="editor" placeholder="Начните печатать…"></textarea>
    <div class="row" style="margin-top:8px"><button class="primary" id="save">Сохранить</button><button class="ghost" id="clear">Очистить</button><span class="hint" id="stat"></span></div>
  </div>
</div>`, `.editor{min-height:260px;line-height:1.65;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}`, `(function () {
  const KEY = "inf-editor-v1";
  const doc = load(KEY, { title: "", text: "" });
  const title = $("#title"), ta = $("#text"), stat = $("#stat");
  let timer = null;
  title.value = doc.title || ""; ta.value = doc.text || "";
  function count() {
    let words = 0, inWord = false;
    for (let i = 0; i < ta.value.length; i++) {
      const ch = ta.value.charAt(i);
      const space = ch === " " || ch === "\\n" || ch === "\\t";
      if (!space && !inWord) { words++; inWord = true; }
      if (space) inWord = false;
    }
    stat.textContent = words + " слов · " + ta.value.length + " символов";
  }
  function persist() {
    save(KEY, { title: title.value, text: ta.value });
    stat.textContent += " · сохранено";
  }
  function schedule() { count(); clearTimeout(timer); timer = setTimeout(persist, 500); }
  title.addEventListener("input", schedule);
  ta.addEventListener("input", schedule);
  $("#save").onclick = function () { clearTimeout(timer); persist(); notify("Документ сохранён"); };
  $("#clear").onclick = function () {
    title.value = ""; ta.value = ""; save(KEY, { title: "", text: "" }); count();
  };
  count();
})();`)
  });

  apps.push({
    id: "drawing-board",
    title: "Доска рисования",
    icon: "fa-paintbrush",
    emoji: "🎨",
    color: "#ff8ecb",
    description: "Рисуйте пальцем или мышью и сохраняйте картинку.",
    kind: "app",
    multiplayer: false,
    html: doc("Доска рисования", `
<div class="wrap">
  <div class="card">
    <h1>🎨 Доска рисования</h1>
    <div class="row" style="margin:8px 0"><input id="color" type="color" value="#7aa2ff" style="width:46px;height:38px;padding:3px"><input id="width" type="range" min="1" max="24" value="5" style="flex:1;min-width:100px"><button class="ghost" id="clear">Очистить</button><button class="primary" id="save">Скачать</button></div>
    <canvas id="c" class="board"></canvas>
    <p class="hint" style="margin-top:6px">Поддерживаются мышь, палец и стилус.</p>
  </div>
</div>`, `.board{display:block;height:320px}`, `(function () {
  const canvas = $("#c"), ctx = canvas.getContext("2d"), color = $("#color"), width = $("#width");
  let strokes = [], drawing = false, last = null;
  function paint() {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    strokes.forEach(function (s) {
      ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(s.x0 * r.width, s.y0 * r.height); ctx.lineTo(s.x1 * r.width, s.y1 * r.height); ctx.stroke();
    });
  }
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function segment(s) {
    const r = canvas.getBoundingClientRect();
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(s.x0 * r.width, s.y0 * r.height); ctx.lineTo(s.x1 * r.width, s.y1 * r.height); ctx.stroke();
  }
  canvas.addEventListener("pointerdown", function (e) {
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e);
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!drawing) return;
    const p = pos(e);
    const s = { x0: last.x, y0: last.y, x1: p.x, y1: p.y, c: color.value, w: Number(width.value) };
    strokes.push(s); segment(s); last = p;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    canvas.addEventListener(ev, function () { drawing = false; });
  });
  window.addEventListener("resize", paint);
  $("#clear").onclick = function () { strokes = []; paint(); };
  $("#save").onclick = function () {
    const tmp = document.createElement("canvas"); tmp.width = canvas.width; tmp.height = canvas.height;
    const t = tmp.getContext("2d"); t.fillStyle = "#0b1222"; t.fillRect(0, 0, tmp.width, tmp.height); t.drawImage(canvas, 0, 0);
    const a = document.createElement("a"); a.download = "drawing.png"; a.href = tmp.toDataURL("image/png"); a.click();
    notify("Картинка сохранена");
  };
  paint();
})();`)
  });

  apps.push({
    id: "counter",
    title: "Общий счётчик",
    icon: "fa-plus",
    emoji: "🔢",
    color: "#ffb86b",
    description: "Мультиплеерный счётчик: считайте вместе в реальном времени.",
    kind: "app",
    multiplayer: true,
    html: doc("Общий счётчик", `
<div class="wrap" style="max-width:480px">
  <div class="card" style="text-align:center">
    <h1>🔢 Общий счётчик</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div class="big mono" id="value" style="font-size:74px;line-height:1.1;margin:8px 0">0</div>
    <div class="grid" style="grid-template-columns:repeat(3,1fr)">
      <button data-d="-1" class="ghost">−1</button><button data-d="1" class="primary">+1</button><button data-d="5" class="primary">+5</button>
    </div>
    <div class="row" style="justify-content:center;margin-top:10px"><button class="danger" id="reset">Сбросить в 0</button></div>
    <div id="log" style="margin-top:12px;text-align:left"></div>
  </div>
</div>`, "", `(function () {
  const sync = mp(function () { return { value: 0, log: [] }; }, function (s, a) {
    if (a.type === "add") {
      const d = Number(a.delta) || 0;
      const value = Math.max(-9999, Math.min(99999, (s.value || 0) + d));
      return Object.assign({}, s, { value: value, log: [{ who: a.who || "?", d: d, v: value }].concat(s.log || []).slice(0, 8) });
    }
    if (a.type === "reset") return Object.assign({}, s, { value: 0, log: [{ who: a.who || "?", d: 0, v: 0, reset: true }].concat(s.log || []).slice(0, 8) });
    return s;
  }, render);
  const me = sync.me();
  function render(s) {
    $("#value").textContent = s.value || 0;
    $("#me").textContent = me;
    $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#log").innerHTML = (s.log || []).length ? s.log.map(function (l) {
      return '<div class="item"><span class="grow">' + (l.reset ? "Сброс" : (l.d > 0 ? "+" : "") + l.d + " → " + l.v) + '</span><span class="hint">' + esc(l.who) + '</span></div>';
    }).join("") : '<div class="empty">История пуста.</div>';
  }
  $$("[data-d]").forEach(function (b) {
    b.onclick = function () { sync.action({ type: "add", delta: Number(b.dataset.d), who: me }); };
  });
  $("#reset").onclick = function () { sync.action({ type: "reset", who: me }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "poll",
    title: "Голосование",
    icon: "fa-square-poll-vertical",
    emoji: "🗳️",
    color: "#7cc4ff",
    description: "Общий опрос: выберите вариант и следите за результатами.",
    kind: "app",
    multiplayer: true,
    html: doc("Голосование", `
<div class="wrap" style="max-width:600px">
  <div class="card">
    <h1>🗳️ Что смотрим вечером?</h1>
    <p class="hint">Один голос с каждого устройства. Вы: <b id="me"></b></p>
    <div id="opts" style="margin-top:12px"></div>
    <div class="row" style="justify-content:space-between;margin-top:10px"><span class="hint" id="total"></span><button class="ghost danger" id="reset">Сбросить</button></div>
    <p class="hint" id="status" style="margin-top:8px"></p>
  </div>
</div>`, "", `(function () {
  const sync = mp(function () {
    return { options: [
      { id: "movie", label: "Кино", votes: 0 },
      { id: "series", label: "Сериал", votes: 0 },
      { id: "games", label: "Игры", votes: 0 },
      { id: "walk", label: "Прогулка", votes: 0 }
    ], voters: {} };
  }, function (s, a) {
    if (a.type === "vote" && a.id) {
      const who = a.who || "?";
      if (s.voters && s.voters[who] != null) return s;
      const options = (s.options || []).map(function (o) { return o.id === a.id ? Object.assign({}, o, { votes: (o.votes || 0) + 1 }) : o; });
      const voters = Object.assign({}, s.voters || {}); voters[who] = a.id;
      return Object.assign({}, s, { options: options, voters: voters });
    }
    if (a.type === "reset") return Object.assign({}, s, { voters: {}, options: (s.options || []).map(function (o) { return Object.assign({}, o, { votes: 0 }); }) });
    return s;
  }, render);
  const me = sync.me();
  function render(s) {
    const total = (s.options || []).reduce(function (n, o) { return n + (o.votes || 0); }, 0);
    const mine = (s.voters || {})[me];
    $("#me").textContent = me;
    $("#total").textContent = "Всего голосов: " + total;
    $("#status").textContent = mine ? "Ваш голос принят." : "Нажмите на вариант, чтобы проголосовать.";
    $("#opts").innerHTML = (s.options || []).map(function (o) {
      const pct = total ? Math.round((o.votes || 0) / total * 100) : 0;
      return '<button class="' + (mine === o.id ? "primary" : "ghost") + '" data-opt="' + o.id + '" style="width:100%;text-align:left;margin-bottom:10px;padding:12px"><div class="row" style="justify-content:space-between;margin-bottom:6px"><b>' + esc(o.label) + '</b><span class="score">' + (o.votes || 0) + ' · ' + pct + '%</span></div><div class="bar"><i style="width:' + pct + '%"></i></div></button>';
    }).join("");
  }
  $("#opts").addEventListener("click", function (e) {
    const b = e.target.closest("[data-opt]");
    if (!b) return;
    sync.action({ type: "vote", id: b.dataset.opt, who: me });
  });
  $("#reset").onclick = function () { sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "shared-todo",
    title: "Общий список дел",
    icon: "fa-people-group",
    emoji: "🤝",
    color: "#80e0b0",
    description: "Совместный список задач для команды или семьи.",
    kind: "app",
    multiplayer: true,
    html: doc("Общий список дел", `
<div class="wrap" style="max-width:620px">
  <div class="card">
    <h1>🤝 Общий список дел</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · <span id="stat"></span></p>
    <div class="row" style="margin-top:10px"><input id="txt" placeholder="Новая задача для всех" style="flex:1;min-width:150px"><button class="primary" id="add">Добавить</button></div>
  </div>
  <div class="card"><div id="list"></div></div>
</div>`, "", `(function () {
  const sync = mp(function () { return { items: [] }; }, function (s, a) {
    const items = (s.items || []).slice();
    if (a.type === "add" && a.text) {
      items.unshift({ id: a.id, t: String(a.text).slice(0, 160), done: false, by: a.who || "?" });
      return Object.assign({}, s, { items: items });
    }
    if (a.type === "toggle") {
      return Object.assign({}, s, { items: items.map(function (i) { return i.id === a.id ? Object.assign({}, i, { done: !i.done }) : i; }) });
    }
    if (a.type === "remove") return Object.assign({}, s, { items: items.filter(function (i) { return i.id !== a.id; }) });
    if (a.type === "clear") return Object.assign({}, s, { items: items.filter(function (i) { return !i.done; }) });
    return s;
  }, render);
  const me = sync.me(), list = $("#list"), txt = $("#txt");
  function render(s) {
    const items = s.items || [], left = items.filter(function (i) { return !i.done; }).length;
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#stat").textContent = "Осталось " + left + " из " + items.length;
    list.innerHTML = items.length ? items.map(function (i) {
      return '<div class="item ' + (i.done ? "done" : "") + '"><input type="checkbox" data-t="' + esc(i.id) + '" ' + (i.done ? "checked" : "") + '><div class="grow"><span>' + esc(i.t) + '</span><div class="hint">добавил ' + esc(i.by) + '</div></div><button class="ghost" data-r="' + esc(i.id) + '">×</button></div>';
    }).join("") : '<div class="empty">Пока задач нет. Добавьте первую!</div>';
  }
  function add() {
    const t = txt.value.trim();
    if (!t) return;
    txt.value = "";
    sync.action({ type: "add", text: t, who: me, id: Date.now() + "-" + Math.random().toString(36).slice(2, 6) });
  }
  $("#add").onclick = add;
  txt.addEventListener("keydown", function (e) { if (e.key === "Enter") add(); });
  list.addEventListener("change", function (e) {
    const id = e.target.dataset.t; if (id) sync.action({ type: "toggle", id: id });
  });
  list.addEventListener("click", function (e) {
    const b = e.target.closest("[data-r]"); if (b) sync.action({ type: "remove", id: b.dataset.r });
  });
  sync.render();
})();`)
  });

  apps.push({
    id: "shared-notes",
    title: "Общие заметки",
    icon: "fa-file-pen",
    emoji: "🧠",
    color: "#b18cff",
    description: "Один текст на всех: пишите и редактируйте вместе.",
    kind: "app",
    multiplayer: true,
    html: doc("Общие заметки", `
<div class="wrap">
  <div class="card">
    <h1>🧠 Общие заметки</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · <span id="count"></span> · <span id="by"></span></p>
    <textarea id="note" placeholder="Начните общий текст…" style="min-height:260px;margin-top:10px"></textarea>
    <div class="row" style="margin-top:8px"><button class="ghost" id="copy">Копировать</button><button class="danger" id="clear">Очистить</button></div>
  </div>
</div>`, "", `(function () {
  const sync = mp(function () { return { text: "", by: "" }; }, function (s, a) {
    if (a.type === "set") return Object.assign({}, s, { text: String(a.text || "").slice(0, 12000), by: a.who || "?" });
    if (a.type === "clear") return Object.assign({}, s, { text: "", by: a.who || "?" });
    return s;
  }, render);
  const me = sync.me(), ta = $("#note");
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#count").textContent = (s.text || "").length + " символов";
    $("#by").textContent = s.by ? "последний: " + s.by : "";
    if (document.activeElement !== ta) ta.value = s.text || "";
  }
  ta.addEventListener("input", function () { sync.action({ type: "set", text: ta.value, who: me }); });
  ta.addEventListener("blur", function () { if (ta.value !== (sync.get().text || "")) ta.value = sync.get().text || ""; });
  $("#copy").onclick = function () {
    function done() { notify("Текст скопирован"); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, function () { ta.select(); document.execCommand("copy"); done(); });
    else { ta.select(); document.execCommand("copy"); done(); }
  };
  $("#clear").onclick = function () { sync.action({ type: "clear", who: me }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "quiz",
    title: "Викторина",
    icon: "fa-circle-question",
    emoji: "❓",
    color: "#ffd166",
    description: "Общая викторина: успейте ответить правильно первым.",
    kind: "app",
    multiplayer: true,
    html: doc("Викторина", `
<div class="wrap" style="max-width:620px">
  <div class="card">
    <h1>❓ Викторина</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Вопрос <b id="num"></b></p>
    <h2 id="q" style="margin-top:12px;font-size:18px"></h2>
    <div id="opts" class="grid" style="margin-top:8px"></div>
    <p class="hint" id="status" style="margin-top:10px"></p>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div><button class="ghost" id="reset" style="margin-top:6px">Начать заново</button></div>
</div>`, "", `(function () {
  const Q = ${JSON.stringify(QUIZ_MAIN)};
  const sync = mp(function () { return { q: 0, winner: null, scores: {}, done: false, lastWrong: "" }; }, function (s, a) {
    if (a.type === "reset") return { q: 0, winner: null, scores: {}, done: false, lastWrong: "" };
    if (a.type !== "answer" || s.done || s.winner) return s;
    const q = Q[s.q]; if (!q) return s;
    const i = Number(a.answer);
    if (!Number.isInteger(i) || i < 0 || i >= q.options.length) return s;
    if (i !== q.correct) return Object.assign({}, s, { lastWrong: (a.who || "?") + " ответил неверно" });
    const scores = Object.assign({}, s.scores || {});
    scores[a.who || "?"] = (scores[a.who || "?"] || 0) + 1;
    return Object.assign({}, s, { winner: a.who || "?", scores: scores, lastWrong: "" });
  }, render);
  const me = sync.me();
  let adv = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {});
    if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#scores").innerHTML = scoreboard(s);
    if (s.done) {
      const keys = Object.keys(s.scores || {});
      const best = keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); })[0];
      $("#num").textContent = Q.length + "/" + Q.length;
      $("#q").textContent = "Игра окончена!";
      $("#opts").innerHTML = "";
      $("#status").textContent = "Победитель: " + (best || "никто") + " · " + (s.scores[best] || 0) + " очк.";
      return;
    }
    const q = Q[Math.min(s.q, Q.length - 1)];
    $("#num").textContent = (s.q + 1) + "/" + Q.length;
    $("#q").textContent = q.q;
    $("#opts").innerHTML = q.options.map(function (o, i) {
      return '<button class="' + (s.winner ? "ghost" : "primary") + '" data-a="' + i + '" ' + (s.winner ? "disabled" : "") + '>' + o + '</button>';
    }).join("");
    $("#status").textContent = s.winner ? "Первым ответил " + s.winner + "! Следующий вопрос…" : (s.lastWrong || "Первый правильный ответ приносит очко.");
    if (sync.host() && s.winner && !adv) {
      const at = s.q;
      adv = setTimeout(function () {
        adv = null;
        const st = sync.get();
        if (!st.winner || st.q !== at) return;
        if (at + 1 >= Q.length) sync.set(Object.assign({}, st, { done: true, winner: null }));
        else sync.set(Object.assign({}, st, { q: at + 1, winner: null, lastWrong: "" }));
      }, 1600);
    }
  }
  $("#opts").addEventListener("click", function (e) {
    const b = e.target.closest("[data-a]"); if (b) sync.action({ type: "answer", answer: Number(b.dataset.a), who: me });
  });
  $("#reset").onclick = function () { clearTimeout(adv); adv = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "shared-drawing",
    title: "Совместное рисование",
    icon: "fa-paintbrush",
    emoji: "🖌️",
    color: "#ff7ad9",
    description: "Общий холст: каждый штрих видят все участники.",
    kind: "app",
    multiplayer: true,
    html: doc("Совместное рисование", `
<div class="wrap">
  <div class="card">
    <h1>🖌️ Совместное рисование</h1>
    <div class="row" style="margin:8px 0"><input id="color" type="color" value="#7aa2ff" style="width:46px;height:38px;padding:3px"><input id="width" type="range" min="1" max="20" value="4" style="flex:1;min-width:90px"><button class="ghost" id="clear">Очистить</button><button class="primary" id="save">Скачать</button></div>
    <canvas id="c" class="board"></canvas>
    <p class="hint" style="margin-top:6px"><span class="badge" id="role"></span> Штрихов: <b id="n">0</b> · рисуйте вместе</p>
  </div>
</div>`, `.board{display:block;height:340px}`, `(function () {
  const canvas = $("#c"), ctx = canvas.getContext("2d"), color = $("#color"), width = $("#width");
  const sync = mp(function () { return { strokes: [] }; }, function (s, a) {
    if (a.type === "draw" && a.s) return Object.assign({}, s, { strokes: (s.strokes || []).concat([a.s]).slice(-1500) });
    if (a.type === "clear") return Object.assign({}, s, { strokes: [] });
    return s;
  }, paint);
  let drawing = false, last = null;
  function fit() {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function paint(s) {
    fit();
    const r = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    (s.strokes || []).forEach(function (x) {
      ctx.strokeStyle = x.c; ctx.lineWidth = x.w; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x.x0 * r.width, x.y0 * r.height); ctx.lineTo(x.x1 * r.width, x.y1 * r.height); ctx.stroke();
    });
    $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#n").textContent = (s.strokes || []).length;
  }
  function pos(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
  function draw(s) {
    const r = canvas.getBoundingClientRect();
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(s.x0 * r.width, s.y0 * r.height); ctx.lineTo(s.x1 * r.width, s.y1 * r.height); ctx.stroke();
  }
  canvas.addEventListener("pointerdown", function (e) { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); });
  canvas.addEventListener("pointermove", function (e) {
    if (!drawing) return;
    const p = pos(e);
    const s = { x0: last.x, y0: last.y, x1: p.x, y1: p.y, c: color.value, w: Number(width.value) };
    last = p; draw(s); sync.action({ type: "draw", s: s });
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { canvas.addEventListener(ev, function () { drawing = false; }); });
  window.addEventListener("resize", function () { paint(sync.get()); });
  $("#clear").onclick = function () { sync.action({ type: "clear" }); };
  $("#save").onclick = function () {
    const tmp = document.createElement("canvas"); tmp.width = canvas.width; tmp.height = canvas.height;
    const t = tmp.getContext("2d"); t.fillStyle = "#0b1222"; t.fillRect(0, 0, tmp.width, tmp.height); t.drawImage(canvas, 0, 0);
    const a = document.createElement("a"); a.download = "shared-drawing.png"; a.href = tmp.toDataURL("image/png"); a.click();
  };
  paint(sync.get());
})();`)
  });

  apps.push({
    id: "dice-roller",
    title: "Бросок костей",
    icon: "fa-dice",
    emoji: "🎲",
    color: "#8fd3ff",
    description: "Общие броски кубиков с историей результатов.",
    kind: "app",
    multiplayer: true,
    html: doc("Бросок костей", `
<div class="wrap" style="max-width:540px">
  <div class="card" style="text-align:center">
    <h1>🎲 Бросок костей</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div class="big" id="dice" style="font-size:42px;letter-spacing:6px;min-height:60px;margin:12px 0">—</div>
    <div class="row" style="justify-content:center"><select id="count"><option value="1">1 кубик</option><option value="2">2 кубика</option><option value="3">3 кубика</option></select><select id="sides"><option>6</option><option>4</option><option>8</option><option>10</option><option>12</option><option>20</option></select><button class="primary" id="roll">Бросить</button></div>
    <p class="hint" id="status" style="margin-top:8px"></p>
  </div>
  <div class="card"><h2>История</h2><div id="hist"></div></div>
</div>`, "", `(function () {
  const sync = mp(function () { return { latest: null, history: [] }; }, function (s, a) {
    if (a.type !== "roll") return s;
    const count = Math.max(1, Math.min(6, Number(a.count) || 1));
    const sides = [4, 6, 8, 10, 12, 20].indexOf(Number(a.sides)) >= 0 ? Number(a.sides) : 6;
    const dice = []; for (let i = 0; i < count; i++) dice.push(1 + Math.floor(Math.random() * sides));
    const total = dice.reduce(function (n, v) { return n + v; }, 0);
    const latest = { dice: dice, total: total, sides: sides, who: a.who || "?" };
    return Object.assign({}, s, { latest: latest, history: [latest].concat(s.history || []).slice(0, 12) });
  }, render);
  const me = sync.me();
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    const l = s.latest;
    $("#dice").textContent = l ? l.dice.join(" ") : "—";
    $("#status").textContent = l ? (l.who + " · сумма " + l.total + " (d" + l.sides + ")") : "Бросьте первым!";
    $("#hist").innerHTML = (s.history || []).length ? s.history.map(function (h) {
      return '<div class="item"><span class="grow mono">' + h.dice.join(" + ") + ' = ' + h.total + '</span><span class="badge">' + esc(h.who) + '</span></div>';
    }).join("") : '<div class="empty">Пока нет бросков.</div>';
  }
  $("#roll").onclick = function () { sync.action({ type: "roll", count: $("#count").value, sides: $("#sides").value, who: me }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "coin-toss",
    title: "Монетка",
    icon: "fa-coins",
    emoji: "🪙",
    color: "#ffd76a",
    description: "Общий бросок монеты с историей и статистикой.",
    kind: "app",
    multiplayer: true,
    html: doc("Монетка", `
<div class="wrap" style="max-width:500px">
  <div class="card" style="text-align:center">
    <h1>🪙 Монетка</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div class="big" id="coin" style="font-size:88px;line-height:1.2;margin:8px 0">🪙</div>
    <div class="big" id="res" style="font-size:24px;color:#ffd76a">Орёл или решка?</div>
    <button class="primary" id="flip" style="margin-top:12px">Подбросить</button>
    <p class="hint" id="stats" style="margin-top:10px"></p>
  </div>
  <div class="card"><h2>История</h2><div id="hist"></div></div>
</div>`, "", `(function () {
  const sync = mp(function () { return { result: null, heads: 0, tails: 0, history: [] }; }, function (s, a) {
    if (a.type !== "flip") return s;
    const heads = Math.random() < .5;
    const result = { side: heads ? "heads" : "tails", who: a.who || "?", at: Date.now() };
    return Object.assign({}, s, { result: result, heads: (s.heads || 0) + (heads ? 1 : 0), tails: (s.tails || 0) + (heads ? 0 : 1), history: [result].concat(s.history || []).slice(0, 12) });
  }, render);
  const me = sync.me();
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    const r = s.result;
    $("#coin").textContent = r ? (r.side === "heads" ? "🦅" : "🌿") : "🪙";
    $("#res").textContent = r ? (r.side === "heads" ? "Орёл" : "Решка") : "Орёл или решка?";
    $("#stats").textContent = "Орёл: " + (s.heads || 0) + " · Решка: " + (s.tails || 0) + (r ? " · последний: " + r.who : "");
    $("#hist").innerHTML = (s.history || []).length ? s.history.map(function (h) {
      return '<div class="item"><span class="grow">' + (h.side === "heads" ? "🦅 Орёл" : "🌿 Решка") + '</span><span class="badge">' + esc(h.who) + '</span></div>';
    }).join("") : '<div class="empty">Пока нет бросков.</div>';
  }
  $("#flip").onclick = function () { sync.action({ type: "flip", who: me }); };
  sync.render();
})();`)
  });

  apps.push({
    id: "world-clock",
    title: "Мировые часы",
    icon: "fa-earth-americas",
    emoji: "🌍",
    color: "#79e0d0",
    description: "Время в разных городах и планировщик дат.",
    kind: "app",
    multiplayer: false,
    html: doc("Мировые часы", `
<div class="wrap">
  <div class="card">
    <h1>🌍 Мировые часы</h1>
    <p class="hint">Время обновляется каждую секунду.</p>
    <div class="grid clocks" id="clocks" style="margin-top:10px"></div>
  </div>
  <div class="card">
    <h2>Планировщик</h2>
    <div class="row"><input id="when" type="datetime-local" style="flex:1;min-width:170px"><input id="what" placeholder="Что запланировано?" style="flex:1;min-width:150px"><button class="primary" id="add">Добавить</button></div>
    <div id="plans" style="margin-top:10px"></div>
  </div>
</div>`, `.clocks{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}.clock{background:rgba(255,255,255,.04);border-radius:12px;padding:10px}.clock b{font-size:24px;display:block}`, `(function () {
  const ZONES = [["Москва", "Europe/Moscow"], ["Лондон", "Europe/London"], ["Берлин", "Europe/Berlin"], ["Нью-Йорк", "America/New_York"], ["Токио", "Asia/Tokyo"], ["Сидней", "Australia/Sydney"]];
  const KEY = "inf-plans-v1";
  let plans = load(KEY, []);
  const clocks = $("#clocks"), list = $("#plans"), when = $("#when"), what = $("#what");
  function tick() {
    const now = new Date();
    clocks.innerHTML = ZONES.map(function (z) {
      const time = new Intl.DateTimeFormat("ru-RU", { timeZone: z[1], hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(now);
      const date = new Intl.DateTimeFormat("ru-RU", { timeZone: z[1], weekday: "short", day: "numeric", month: "short" }).format(now);
      return '<div class="clock"><span class="hint">' + z[0] + '</span><b class="mono">' + time + '</b><span class="hint">' + date + '</span></div>';
    }).join("");
  }
  function paintPlans() {
    plans.sort(function (a, b) { return new Date(a.when) - new Date(b.when); });
    list.innerHTML = plans.length ? plans.map(function (p, i) {
      return '<div class="item"><div class="grow"><b>' + esc(p.what) + '</b><div class="hint">' + new Date(p.when).toLocaleString("ru-RU") + '</div></div><button class="ghost" data-i="' + i + '">×</button></div>';
    }).join("") : '<div class="empty">Планов пока нет.</div>';
  }
  function add() {
    if (!when.value || !what.value.trim()) return;
    plans.push({ when: when.value, what: what.value.trim() }); save(KEY, plans);
    what.value = ""; paintPlans(); notify("План добавлен");
  }
  $("#add").onclick = add;
  list.addEventListener("click", function (e) {
    const b = e.target.closest("[data-i]"); if (!b) return;
    plans.splice(Number(b.dataset.i), 1); save(KEY, plans); paintPlans();
  });
  tick(); paintPlans(); setInterval(tick, 1000);
})();`)
  });

  // __APPS_MORE__

  var games = [];

  games.push({
    id: "reaction-duel",
    title: "Дуэль реакции",
    icon: "fa-bolt",
    emoji: "⚡",
    color: "#ffe066",
    description: "Ждите зелёного сигнала и жмите быстрее соперника.",
    kind: "game",
    multiplayer: true,
    html: doc("Дуэль реакции", `
<div class="wrap" style="max-width:540px">
  <div class="card" style="text-align:center">
    <h1>⚡ Дуэль реакции</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Раунд <b id="round">0</b></p>
    <div class="big" id="status" style="margin:14px 0;min-height:48px">Нажмите «Старт»</div>
    <button id="go" style="width:100%;padding:22px;font-size:22px" class="primary">СТАРТ</button>
    <div class="row" style="justify-content:center;margin-top:10px"><button class="ghost" id="start">Новый раунд</button></div>
    <div id="times" style="margin-top:12px;text-align:left"></div>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, "", `(function () {
  const sync = mp(function () { return { phase: "idle", startAt: 0, scores: {}, times: {}, winner: null, round: 0 }; }, function (s, a) {
    if (a.type === "start") {
      return Object.assign({}, s, { phase: "wait", startAt: Date.now() + 1800 + Math.floor(Math.random() * 2600), times: {}, winner: null, round: (s.round || 0) + 1 });
    }
    if (a.type === "go" && s.phase === "wait") return Object.assign({}, s, { phase: "go", startAt: Date.now(), times: {}, winner: null });
    if (a.type === "click" && s.phase === "go" && !s.winner) {
      const who = a.who || "?";
      if ((s.times || {})[who] != null) return s;
      const times = Object.assign({}, s.times || {});
      times[who] = Math.max(0, Math.round(Number(a.ms) || 0));
      const scores = Object.assign({}, s.scores || {});
      scores[who] = (scores[who] || 0) + 1;
      return Object.assign({}, s, { phase: "result", times: times, winner: who, scores: scores });
    }
    if (a.type === "reset") return { phase: "idle", startAt: 0, scores: {}, times: {}, winner: null, round: 0 };
    return s;
  }, render);
  const me = sync.me();
  let goTimer = null, goTarget = 0;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость"; $("#round").textContent = s.round || 0;
    $("#scores").innerHTML = scoreboard(s);
    const go = $("#go");
    if (s.phase === "wait") { $("#status").textContent = "Приготовьтесь…"; go.textContent = "ЖДИТЕ"; go.disabled = true; }
    else if (s.phase === "go") { $("#status").textContent = "ЖМИ!"; go.textContent = "ЖМИ!"; go.disabled = false; }
    else if (s.phase === "result") { $("#status").textContent = "Победил " + s.winner + " — " + ((s.times || {})[s.winner] || 0) + " мс"; go.textContent = "ЕЩЁ РАЗ"; go.disabled = true; }
    else { $("#status").textContent = "Нажмите «Старт» и ждите зелёного"; go.textContent = "СТАРТ"; go.disabled = false; }
    $("#times").innerHTML = Object.keys(s.times || {}).length ? Object.keys(s.times).map(function (k) {
      return '<div class="item"><span class="grow">' + esc(k) + '</span><span class="mono">' + s.times[k] + ' мс</span></div>';
    }).join("") : '<div class="empty">Результатов пока нет.</div>';
    if (sync.host() && s.phase === "wait" && s.startAt !== goTarget) {
      goTarget = s.startAt; clearTimeout(goTimer);
      goTimer = setTimeout(function () { const st = sync.get(); if (st.phase === "wait") sync.action({ type: "go" }); }, Math.max(0, s.startAt - Date.now()));
    }
  }
  $("#go").onclick = function () {
    const s = sync.get();
    if (s.phase === "go") sync.action({ type: "click", who: me, ms: Date.now() - s.startAt });
    else if (s.phase === "idle" || s.phase === "result") sync.action({ type: "start" });
  };
  $("#start").onclick = function () { sync.action({ type: "start" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "math-duel",
    title: "Математическая дуэль",
    icon: "fa-square-root-variable",
    emoji: "➗",
    color: "#ff9f6e",
    description: "Решайте примеры наперегонки: первый правильный ответ — очко.",
    kind: "game",
    multiplayer: true,
    html: doc("Математическая дуэль", `
<div class="wrap" style="max-width:560px">
  <div class="card" style="text-align:center">
    <h1>➗ Математическая дуэль</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div class="big mono" id="problem" style="font-size:44px;margin:14px 0">—</div>
    <div class="row" style="justify-content:center"><input id="answer" type="number" placeholder="Ответ" style="width:130px;font-size:20px"><button class="primary" id="send">Ответить</button></div>
    <p class="hint" id="status" style="margin-top:10px">Первый правильный ответ забирает очко.</p>
    <button class="ghost" id="restart" style="margin-top:8px">Сбросить счёт</button>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, "", `(function () {
  function gen() {
    const ops = ["+", "−", "×"];
    const op = ops[Math.floor(Math.random() * ops.length)];
    let a, b, answer;
    if (op === "×") { a = 2 + Math.floor(Math.random() * 11); b = 2 + Math.floor(Math.random() * 9); answer = a * b; }
    else { a = 10 + Math.floor(Math.random() * 70); b = 2 + Math.floor(Math.random() * 28); answer = op === "+" ? a + b : a - b; }
    return { a: a, b: b, op: op, answer: answer, qid: Date.now() + "-" + Math.random().toString(36).slice(2, 6) };
  }
  const first = gen();
  const sync = mp(function () { return Object.assign({ scores: {}, winner: null, lastWrong: "" }, first); }, function (s, a) {
    if (a.type === "restart") return Object.assign({ scores: {}, winner: null, lastWrong: "" }, gen());
    if (a.type !== "answer" || s.winner) return s;
    if (Number(a.value) !== s.answer) return Object.assign({}, s, { lastWrong: (a.who || "?") + " — неверно" });
    const scores = Object.assign({}, s.scores || {});
    scores[a.who || "?"] = (scores[a.who || "?"] || 0) + 1;
    return Object.assign({}, s, { winner: a.who || "?", scores: scores, lastWrong: "" });
  }, render);
  const me = sync.me();
  let nextTimer = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#problem").textContent = s.a + " " + s.op + " " + s.b + " = ?";
    $("#scores").innerHTML = scoreboard(s);
    $("#status").textContent = s.winner ? "Точка! " + s.winner + " ответил первым." : (s.lastWrong || "Первый правильный ответ забирает очко.");
    $("#send").disabled = !!s.winner;
    if (sync.host() && s.winner && !nextTimer) {
      const qid = s.qid;
      nextTimer = setTimeout(function () {
        nextTimer = null;
        const st = sync.get();
        if (!st.winner || st.qid !== qid) return;
        sync.set(Object.assign({}, st, gen(), { winner: null, lastWrong: "" }));
      }, 1600);
    }
  }
  function send() {
    const v = $("#answer").value;
    if (v === "") return;
    $("#answer").value = "";
    sync.action({ type: "answer", value: Number(v), who: me });
  }
  $("#send").onclick = send;
  $("#answer").addEventListener("keydown", function (e) { if (e.key === "Enter") send(); });
  $("#restart").onclick = function () { clearTimeout(nextTimer); nextTimer = null; sync.action({ type: "restart" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "word-scramble",
    title: "Словесная путаница",
    icon: "fa-shuffle",
    emoji: "🔤",
    color: "#7cc4ff",
    description: "Разгадайте перемешанное слово быстрее соперников.",
    kind: "game",
    multiplayer: true,
    html: doc("Словесная путаница", `
<div class="wrap" style="max-width:560px">
  <div class="card" style="text-align:center">
    <h1>🔤 Словесная путаница</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Подсказка: <b id="hint"></b></p>
    <div class="big" id="word" style="font-size:38px;letter-spacing:8px;margin:16px 0;color:#9db6ff">—</div>
    <div class="row" style="justify-content:center"><input id="guess" placeholder="Ваш ответ" style="flex:1;max-width:240px"><button class="primary" id="send">Проверить</button></div>
    <p class="hint" id="status" style="margin-top:10px"></p>
    <button class="ghost" id="reset" style="margin-top:8px">Сбросить счёт</button>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, "", `(function () {
  const WORDS = [
    ["Космос", "Там звёзды"], ["Планета", "Вращается вокруг звезды"], ["Радуга", "Семь цветов"],
    ["Библиотека", "Там книги"], ["Клавиатура", "Устройство ввода"], ["Апельсин", "Цитрус"],
    ["Вулкан", "Гора с лавой"], ["Телескоп", "Смотрит на звёзды"], ["Шоколад", "Сладкая плитка"],
    ["Парусник", "Корабль с ветром"], ["Лабиринт", "Там легко заблудиться"], ["Фонтан", "Вода вверх"]
  ];
  function gen() {
    const w = WORDS[Math.floor(Math.random() * WORDS.length)];
    let letters = w[0].split("");
    for (let i = letters.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = letters[i]; letters[i] = letters[j]; letters[j] = t; }
    return { word: w[0], hint: w[1], shuffled: letters.join("").toUpperCase(), qid: Date.now() + "-" + Math.random().toString(36).slice(2, 5) };
  }
  const sync = mp(function () { return Object.assign({ scores: {}, winner: null, lastGuess: "" }, gen()); }, function (s, a) {
    if (a.type === "reset") return Object.assign({ scores: {}, winner: null, lastGuess: "" }, gen());
    if (a.type !== "guess" || s.winner) return s;
    const g = String(a.guess || "").trim().toLowerCase();
    if (g === String(s.word).toLowerCase()) {
      const scores = Object.assign({}, s.scores || {});
      scores[a.who || "?"] = (scores[a.who || "?"] || 0) + 1;
      return Object.assign({}, s, { winner: a.who || "?", scores: scores, lastGuess: "" });
    }
    return Object.assign({}, s, { lastGuess: (a.who || "?") + ": " + g });
  }, render);
  const me = sync.me();
  let nextTimer = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость"; $("#hint").textContent = s.hint;
    $("#word").textContent = s.winner ? s.word.toUpperCase() : s.shuffled;
    $("#scores").innerHTML = scoreboard(s);
    $("#status").textContent = s.winner ? "Верно! " + s.winner + " разгадал слово." : (s.lastGuess || "Введите слово целиком.");
    $("#send").disabled = !!s.winner;
    if (sync.host() && s.winner && !nextTimer) {
      const qid = s.qid;
      nextTimer = setTimeout(function () {
        nextTimer = null;
        const st = sync.get();
        if (!st.winner || st.qid !== qid) return;
        sync.set(Object.assign({}, st, gen(), { winner: null, lastGuess: "" }));
      }, 1900);
    }
  }
  function send() {
    const g = $("#guess").value.trim(); if (!g) return;
    $("#guess").value = ""; sync.action({ type: "guess", guess: g, who: me });
  }
  $("#send").onclick = send;
  $("#guess").addEventListener("keydown", function (e) { if (e.key === "Enter") send(); });
  $("#reset").onclick = function () { clearTimeout(nextTimer); nextTimer = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "quiz-duel",
    title: "Дуэль викторин",
    icon: "fa-trophy",
    emoji: "🏆",
    color: "#ffd166",
    description: "Два игрока, вопросы на скорость и борьба за очки.",
    kind: "game",
    multiplayer: true,
    html: doc("Дуэль викторин", `
<div class="wrap" style="max-width:620px">
  <div class="card">
    <h1>🏆 Дуэль викторин</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Вопрос <b id="num"></b></p>
    <h2 id="q" style="margin-top:12px;font-size:18px"></h2>
    <div id="opts" class="grid" style="margin-top:8px"></div>
    <p class="hint" id="status" style="margin-top:10px"></p>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div><button class="ghost" id="reset" style="margin-top:6px">Заново</button></div>
</div>`, "", `(function () {
  const Q = ${JSON.stringify(QUIZ_DUEL)};
  const sync = mp(function () { return { q: 0, winner: null, scores: {}, done: false }; }, function (s, a) {
    if (a.type === "reset") return { q: 0, winner: null, scores: {}, done: false };
    if (a.type !== "answer" || s.done || s.winner) return s;
    const q = Q[s.q]; if (!q) return s;
    const i = Number(a.answer);
    if (!Number.isInteger(i) || i !== q.correct) return s;
    const scores = Object.assign({}, s.scores || {});
    scores[a.who || "?"] = (scores[a.who || "?"] || 0) + 1;
    return Object.assign({}, s, { winner: a.who || "?", scores: scores });
  }, render);
  const me = sync.me();
  let adv = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#scores").innerHTML = scoreboard(s);
    if (s.done) {
      const keys = Object.keys(s.scores || {});
      const best = keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); })[0];
      $("#num").textContent = Q.length + "/" + Q.length;
      $("#q").textContent = "Финиш!";
      $("#opts").innerHTML = "";
      $("#status").textContent = "Победитель: " + (best || "никто") + " · " + (s.scores[best] || 0) + " очк.";
      return;
    }
    const q = Q[s.q];
    $("#num").textContent = (s.q + 1) + "/" + Q.length; $("#q").textContent = q.q;
    $("#opts").innerHTML = q.options.map(function (o, i) {
      return '<button class="' + (s.winner ? "ghost" : "primary") + '" data-a="' + i + '" ' + (s.winner ? "disabled" : "") + '>' + o + '</button>';
    }).join("");
    $("#status").textContent = s.winner ? "Очко забирает " + s.winner + "!" : "Первый правильный ответ побеждает в раунде.";
    if (sync.host() && s.winner && !adv) {
      const at = s.q;
      adv = setTimeout(function () {
        adv = null;
        const st = sync.get();
        if (!st.winner || st.q !== at) return;
        if (at + 1 >= Q.length) sync.set(Object.assign({}, st, { done: true, winner: null }));
        else sync.set(Object.assign({}, st, { q: at + 1, winner: null }));
      }, 1600);
    }
  }
  $("#opts").addEventListener("click", function (e) {
    const b = e.target.closest("[data-a]"); if (b) sync.action({ type: "answer", answer: Number(b.dataset.a), who: me });
  });
  $("#reset").onclick = function () { clearTimeout(adv); adv = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "memory-match",
    title: "Мемори",
    icon: "fa-clone",
    emoji: "🧠",
    color: "#c08cff",
    description: "Открывайте пары и зарабатывайте очки на общем поле.",
    kind: "game",
    multiplayer: true,
    html: doc("Мемори", `
<div class="wrap" style="max-width:520px">
  <div class="card" style="text-align:center">
    <h1>🧠 Мемори</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Пар осталось: <b id="left"></b></p>
    <div class="grid mem" id="board" style="margin:12px 0"></div>
    <p class="hint" id="status">Найдите все пары. Очко получает тот, кто нашёл вторую карту.</p>
    <div class="row" style="justify-content:center"><button class="ghost" id="reset">Новое поле</button></div>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, `.mem{grid-template-columns:repeat(4,1fr)}.mem button{aspect-ratio:1;font-size:28px;padding:4px;background:#1b2947;border:1px solid rgba(255,255,255,.12)}.mem button.open{background:#2b3d63}.mem button.matched{opacity:.3}`, `(function () {
  const EMOJI = ["🚀", "🍕", "🎧", "🐱", "💎", "🌙"];
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function fresh(scores) {
    const cards = shuffle(EMOJI.concat(EMOJI));
    return { cards: cards, open: [], matched: [], scores: scores || {}, lock: false };
  }
  const sync = mp(function () { return fresh({}); }, function (s, a) {
    if (a.type === "reset") return fresh({});
    if (a.type !== "flip") return s;
    const i = Number(a.i);
    if (s.lock || i < 0 || i > 11 || (s.matched || []).indexOf(i) >= 0 || (s.open || []).indexOf(i) >= 0) return s;
    const open = (s.open || []).concat(i);
    if (open.length < 2) return Object.assign({}, s, { open: open });
    const a1 = open[0], b1 = open[1];
    if (s.cards[a1] === s.cards[b1]) {
      const scores = Object.assign({}, s.scores || {});
      scores[a.who || "?"] = (scores[a.who || "?"] || 0) + 1;
      return Object.assign({}, s, { open: [], matched: (s.matched || []).concat([a1, b1]), scores: scores });
    }
    return Object.assign({}, s, { open: open, lock: true });
  }, render);
  const me = sync.me();
  let unlockTimer = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#left").textContent = 6 - (s.matched || []).length / 2;
    $("#board").innerHTML = (s.cards || []).map(function (c, i) {
      const open = (s.open || []).indexOf(i) >= 0, matched = (s.matched || []).indexOf(i) >= 0;
      return '<button class="' + (open ? "open" : "") + ' ' + (matched ? "matched" : "") + '" data-i="' + i + '" ' + (matched ? "disabled" : "") + '>' + (open || matched ? c : "❔") + '</button>';
    }).join("");
    $("#scores").innerHTML = scoreboard(s);
    if ((s.matched || []).length === 12) {
      const keys = Object.keys(s.scores || {});
      const best = keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); })[0];
      $("#status").textContent = "Все пары найдены! Лучший: " + (best || "—") + " · " + (s.scores[best] || 0) + " пар.";
    } else $("#status").textContent = s.lock ? "Не совпало — карты переворачиваются…" : "Найдите все пары. Очко получает тот, кто нашёл вторую карту.";
    if (sync.host() && s.lock && !unlockTimer) {
      unlockTimer = setTimeout(function () {
        unlockTimer = null;
        const st = sync.get();
        if (st.lock) sync.set(Object.assign({}, st, { open: [], lock: false }));
      }, 950);
    }
  }
  $("#board").addEventListener("click", function (e) {
    const b = e.target.closest("[data-i]"); if (b) sync.action({ type: "flip", i: Number(b.dataset.i), who: me });
  });
  $("#reset").onclick = function () { clearTimeout(unlockTimer); unlockTimer = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "dice-duel",
    title: "Дуэль кубиков",
    icon: "fa-dice-d6",
    emoji: "🎲",
    color: "#7be0a3",
    description: "Бросайте кубик против соперника: больше — очко.",
    kind: "game",
    multiplayer: true,
    html: doc("Дуэль кубиков", `
<div class="wrap" style="max-width:540px">
  <div class="card" style="text-align:center">
    <h1>🎲 Дуэль кубиков</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Раунд <b id="round">1</b></p>
    <div class="row" id="dice" style="justify-content:center;margin:14px 0;gap:14px"></div>
    <p class="big" id="msg" style="font-size:18px;min-height:30px">Бросайте кубик!</p>
    <button class="primary" id="roll" style="margin-top:10px">Бросить кубик</button>
    <div class="row" style="justify-content:center;margin-top:10px"><button class="ghost danger" id="reset">Сброс счёта</button></div>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, "", `(function () {
  const sync = mp(function () { return { rolls: {}, scores: {}, message: "", round: 1 }; }, function (s, a) {
    if (a.type === "reset") return { rolls: {}, scores: {}, message: "", round: 1 };
    if (a.type !== "roll") return s;
    const who = a.who || "?";
    if ((s.rolls || {})[who] != null || s.message) return s;
    const rolls = Object.assign({}, s.rolls || {});
    rolls[who] = 1 + Math.floor(Math.random() * 6);
    return Object.assign({}, s, { rolls: rolls });
  }, render);
  const me = sync.me();
  let nextTimer = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость"; $("#round").textContent = s.round || 1;
    const keys = Object.keys(s.rolls || {}); if (keys.indexOf(me) < 0) keys.push(me);
    $("#dice").innerHTML = keys.map(function (k) {
      return '<div style="display:flex;flex-direction:column;align-items:center;min-width:86px;padding:10px;border-radius:12px;background:#ffffff0f"><span class="hint">' + (k === me ? "Вы" : esc(k)) + '</span><span class="big">' + ((s.rolls || {})[k] || "—") + '</span></div>';
    }).join("");
    $("#msg").textContent = s.message || "Бросайте кубик!";
    $("#scores").innerHTML = scoreboard(s);
    $("#roll").disabled = !!s.message || (s.rolls || {})[me] != null;
    if (sync.host() && !s.message && Object.keys(s.rolls || {}).length >= 2) {
      const names = Object.keys(s.rolls), max = Math.max.apply(null, names.map(function (k) { return s.rolls[k]; }));
      const winners = names.filter(function (k) { return s.rolls[k] === max; });
      const scores = Object.assign({}, s.scores || {});
      winners.forEach(function (w) { scores[w] = (scores[w] || 0) + 1; });
      sync.set(Object.assign({}, s, { scores: scores, message: winners.length > 1 ? "Ничья: " + winners.join(", ") : "Победил " + winners[0] + "!" }));
    }
    if (sync.host() && s.message && !nextTimer) {
      const round = s.round || 1;
      nextTimer = setTimeout(function () {
        nextTimer = null;
        const st = sync.get();
        if (st.message && st.round === round) sync.set(Object.assign({}, st, { rolls: {}, message: "", round: round + 1 }));
      }, 1800);
    }
  }
  $("#roll").onclick = function () { sync.action({ type: "roll", who: me }); };
  $("#reset").onclick = function () { clearTimeout(nextTimer); nextTimer = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "higher-lower",
    title: "Выше или ниже",
    icon: "fa-arrows-up-down",
    emoji: "📈",
    color: "#6ee7c8",
    description: "Угадайте число от 1 до 100 по подсказкам «выше/ниже».",
    kind: "game",
    multiplayer: true,
    html: doc("Выше или ниже", `
<div class="wrap" style="max-width:560px">
  <div class="card" style="text-align:center">
    <h1>📈 Выше или ниже</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b> · Раунд <b id="round">1</b></p>
    <div class="big mono" id="range" style="margin:14px 0;font-size:26px">1 … 100</div>
    <div class="row" style="justify-content:center"><input id="guess" type="number" min="1" max="100" placeholder="Число" style="width:130px;font-size:20px"><button class="primary" id="send">Угадать</button></div>
    <p class="hint" id="status" style="margin-top:10px">Подсказки помогут сузить диапазон.</p>
    <button class="ghost" id="reset" style="margin-top:8px">Сброс счёта</button>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
  <div class="card"><h2>Попытки</h2><div id="history"></div></div>
</div>`, "", `(function () {
  function gen() { return { secret: 1 + Math.floor(Math.random() * 100), low: 1, high: 100, guesses: [], scores: {}, winner: null, round: 1 }; }
  const sync = mp(function () { return gen(); }, function (s, a) {
    if (a.type === "reset") return Object.assign(gen(), { round: s.round || 1 });
    if (a.type !== "guess" || s.winner) return s;
    const v = Math.floor(Number(a.value));
    if (!isFinite(v) || v < 1 || v > 100) return s;
    const who = a.who || "?";
    const guesses = [{ who: who, v: v }].concat(s.guesses || []).slice(0, 8);
    if (v === s.secret) {
      const scores = Object.assign({}, s.scores || {});
      scores[who] = (scores[who] || 0) + 1;
      return Object.assign({}, s, { guesses: guesses, winner: who, scores: scores });
    }
    return Object.assign({}, s, { guesses: guesses, low: v < s.secret ? Math.max(s.low, v + 1) : s.low, high: v > s.secret ? Math.min(s.high, v - 1) : s.high });
  }, render);
  const me = sync.me();
  let nextTimer = null;
  function scoreboard(s) {
    const keys = Object.keys(s.scores || {}); if (keys.indexOf(me) < 0) keys.push(me);
    return keys.sort(function (a, b) { return (s.scores[b] || 0) - (s.scores[a] || 0); }).map(function (k) {
      return '<div class="item"><span class="grow">' + (k === me ? "Вы (" + esc(k) + ")" : esc(k)) + '</span><span class="badge score">' + (s.scores[k] || 0) + '</span></div>';
    }).join("");
  }
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость"; $("#round").textContent = s.round || 1;
    $("#range").textContent = s.low + " … " + s.high;
    $("#scores").innerHTML = scoreboard(s);
    $("#status").textContent = s.winner ? "Точно! " + s.winner + " угадал число " + s.secret + "." : "Загадано число в диапазоне. Ваш ход!";
    $("#send").disabled = !!s.winner;
    $("#history").innerHTML = (s.guesses || []).length ? s.guesses.map(function (g) {
      return '<div class="item"><span class="grow">' + esc(g.who) + '</span><span class="badge">' + g.v + '</span></div>';
    }).join("") : '<div class="empty">Попыток пока нет.</div>';
    if (sync.host() && s.winner && !nextTimer) {
      const round = s.round || 1;
      nextTimer = setTimeout(function () {
        nextTimer = null;
        const st = sync.get();
        if (!st.winner || st.round !== round) return;
        sync.set(Object.assign(gen(), { round: round + 1, scores: st.scores || {} }));
      }, 2000);
    }
  }
  function send() {
    const v = $("#guess").value; if (v === "") return;
    $("#guess").value = ""; sync.action({ type: "guess", value: Number(v), who: me });
  }
  $("#send").onclick = send;
  $("#guess").addEventListener("keydown", function (e) { if (e.key === "Enter") send(); });
  $("#reset").onclick = function () { clearTimeout(nextTimer); nextTimer = null; sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "color-vote",
    title: "Цветное голосование",
    icon: "fa-palette",
    emoji: "🎨",
    color: "#ff7ad9",
    description: "Выберите любимый цвет и узнайте мнение компании.",
    kind: "game",
    multiplayer: true,
    html: doc("Цветное голосование", `
<div class="wrap" style="max-width:580px">
  <div class="card">
    <h1>🎨 Цветное голосование</h1>
    <p class="hint">Какой цвет вам ближе? Вы: <b id="me"></b> · Голосов: <b id="total">0</b></p>
    <div id="colors" class="grid" style="margin-top:12px"></div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="ghost danger" id="reset">Сбросить</button></div>
    <p class="hint" id="status" style="margin-top:8px"></p>
  </div>
</div>`, "", `(function () {
  const sync = mp(function () {
    return { colors: [
      { id: "blue", name: "Синий", hex: "#4f7cff", votes: 0 },
      { id: "pink", name: "Розовый", hex: "#ff5c9a", votes: 0 },
      { id: "green", name: "Зелёный", hex: "#35c98f", votes: 0 },
      { id: "orange", name: "Оранжевый", hex: "#ff9f43", votes: 0 },
      { id: "purple", name: "Фиолетовый", hex: "#a06bff", votes: 0 }
    ], voters: {} };
  }, function (s, a) {
    if (a.type === "reset") return Object.assign({}, s, { voters: {}, colors: (s.colors || []).map(function (c) { return Object.assign({}, c, { votes: 0 }); }) });
    if (a.type !== "vote") return s;
    const who = a.who || "?";
    if ((s.voters || {})[who] != null) return s;
    const colors = (s.colors || []).map(function (c) { return c.id === a.id ? Object.assign({}, c, { votes: (c.votes || 0) + 1 }) : c; });
    return Object.assign({}, s, { colors: colors, voters: Object.assign({}, s.voters || {}, { [who]: a.id }) });
  }, render);
  const me = sync.me();
  function render(s) {
    const total = (s.colors || []).reduce(function (n, c) { return n + (c.votes || 0); }, 0);
    const mine = (s.voters || {})[me];
    $("#me").textContent = me; $("#total").textContent = total;
    $("#status").textContent = mine ? "Ваш голос принят. Можно наблюдать за результатами." : "Нажмите на цвет — голос засчитается один раз.";
    $("#colors").innerHTML = (s.colors || []).map(function (c) {
      const pct = total ? Math.round((c.votes || 0) / total * 100) : 0;
      return '<button data-c="' + c.id + '" style="text-align:left;background:' + c.hex + ';color:#fff;opacity:' + (mine && mine !== c.id ? ".55" : "1") + ';padding:12px"><div class="row" style="justify-content:space-between"><b>' + c.name + (mine === c.id ? " · ваш голос" : "") + '</b><span class="score">' + (c.votes || 0) + ' · ' + pct + '%</span></div><div class="bar" style="background:rgba(0,0,0,.25);margin-top:8px"><i style="width:' + pct + '%;background:rgba(255,255,255,.9)"></i></div></button>';
    }).join("");
  }
  $("#colors").addEventListener("click", function (e) {
    const b = e.target.closest("[data-c]"); if (b) sync.action({ type: "vote", id: b.dataset.c, who: me });
  });
  $("#reset").onclick = function () { sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "emoji-race",
    title: "Эмодзи-гонка",
    icon: "fa-flag-checkered",
    emoji: "🏁",
    color: "#ffb86b",
    description: "Тапайте изо всех сил: чей эмодзи первым доберётся до финиша?",
    kind: "game",
    multiplayer: true,
    html: doc("Эмодзи-гонка", `
<div class="wrap" style="max-width:580px">
  <div class="card" style="text-align:center">
    <h1>🏁 Эмодзи-гонка</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div id="tracks" style="margin:14px 0;text-align:left"></div>
    <button id="tap" class="primary" style="width:100%;padding:20px;font-size:20px">СТАРТ</button>
    <div class="row" style="justify-content:center;margin-top:10px"><button class="ghost danger" id="reset">Сброс счёта</button></div>
    <p class="hint" id="status" style="margin-top:8px"></p>
  </div>
</div>`, "", `(function () {
  const sync = mp(function () { return { running: false, finished: null, progress: {}, scores: {}, race: 0 }; }, function (s, a) {
    if (a.type === "start") return Object.assign({}, s, { running: true, finished: null, progress: {}, race: (s.race || 0) + 1 });
    if (a.type === "reset") return Object.assign({}, s, { running: false, finished: null, progress: {}, scores: {}, race: 0 });
    if (a.type !== "tap" || !s.running || s.finished) return s;
    const who = a.who || "?";
    const progress = Object.assign({}, s.progress || {});
    progress[who] = Math.min(100, (progress[who] || 0) + 2 + Math.floor(Math.random() * 4));
    if (progress[who] >= 100) {
      const scores = Object.assign({}, s.scores || {});
      scores[who] = (scores[who] || 0) + 1;
      return Object.assign({}, s, { progress: progress, running: false, finished: who, scores: scores });
    }
    return Object.assign({}, s, { progress: progress });
  }, render);
  const me = sync.me();
  function render(s) {
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    const keys = Object.keys(Object.assign({}, s.scores || {}, s.progress || {}));
    if (keys.indexOf(me) < 0) keys.push(me);
    keys.sort(function (a, b) { return (s.progress[b] || 0) - (s.progress[a] || 0); });
    $("#tracks").innerHTML = keys.map(function (k) {
      const p = (s.progress || {})[k] || 0;
      return '<div style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><span>' + (k === me ? "🚀 Вы" : "🏃 " + esc(k)) + (s.finished === k ? " 🏆" : "") + '</span><span class="hint score">' + p + '%</span></div><div class="bar"><i style="width:' + p + '%"></i></div></div>';
    }).join("");
    const btn = $("#tap");
    if (s.running) { btn.textContent = "ЖМИ! +"; btn.disabled = false; }
    else if (s.finished) { btn.textContent = "ЕЩЁ ЗАЕЗД"; btn.disabled = false; }
    else { btn.textContent = "СТАРТ"; btn.disabled = false; }
    $("#status").textContent = s.finished ? "Победил " + s.finished + "! Нажмите «Ещё заезд»." : (s.running ? "Тапайте кнопку — каждый тап двигает вас вперёд." : "Запустите заезд и обгоните всех!");
    $("#reset").onclick = function () { sync.action({ type: "reset" }); };
  }
  $("#tap").onclick = function () { const s = sync.get(); sync.action({ type: s.running ? "tap" : "start", who: me }); };
  $("#reset").onclick = function () { sync.action({ type: "reset" }); };
  sync.render();
})();`)
  });

  games.push({
    id: "tic-tac-toe",
    title: "Крестики-нолики",
    icon: "fa-hashtag",
    emoji: "❌",
    color: "#8fb3ff",
    description: "Мини-крестики-нолики на двоих с общим полем.",
    kind: "game",
    multiplayer: true,
    html: doc("Крестики-нолики", `
<div class="wrap" style="max-width:460px">
  <div class="card" style="text-align:center">
    <h1>❌ Крестики-нолики</h1>
    <p class="hint"><span class="badge" id="role"></span> Вы: <b id="me"></b></p>
    <div class="grid ttt" id="board"></div>
    <button class="primary" id="join" style="margin-top:4px">Занять место O</button>
    <p class="hint" id="status" style="margin-top:10px"></p>
    <div class="row" style="justify-content:center;margin-top:8px"><button class="ghost" id="again">Новая партия</button></div>
  </div>
  <div class="card"><h2>Счёт</h2><div id="scores"></div></div>
</div>`, `.ttt{grid-template-columns:repeat(3,1fr);max-width:300px;margin:12px auto;gap:7px}.ttt button{aspect-ratio:1;font-size:40px;font-weight:700;background:#1b2947;border:1px solid rgba(255,255,255,.12);padding:0}`, `(function () {
  const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  function empty() { return { board: ["","","","","","","","",""], turn: "X", winner: null, scores: { X: 0, O: 0 }, players: { X: BUS.me, O: null } }; }
  const sync = mp(empty, function (s, a) {
    if (a.type === "join") {
      const players = Object.assign({}, s.players || {});
      if (a.who === players.X || a.who === players.O) return s;
      if (!players.X) players.X = a.who;
      else if (!players.O) players.O = a.who;
      else return s;
      return Object.assign({}, s, { players: players });
    }
    if (a.type === "again") return Object.assign({}, s, { board: ["","","","","","","","",""], turn: "X", winner: null });
    if (a.type !== "move" || s.winner) return s;
    const who = a.who || "", i = Number(a.i);
    const sym = (s.players || {}).X === who ? "X" : (s.players || {}).O === who ? "O" : null;
    if (!sym || sym !== s.turn || i < 0 || i > 8 || s.board[i]) return s;
    const board = s.board.slice(); board[i] = sym;
    const win = LINES.some(function (l) { return board[l[0]] === sym && board[l[1]] === sym && board[l[2]] === sym; });
    if (win) {
      const scores = Object.assign({}, s.scores || {});
      scores[sym] = (scores[sym] || 0) + 1;
      return Object.assign({}, s, { board: board, winner: sym, scores: scores });
    }
    if (board.every(Boolean)) return Object.assign({}, s, { board: board, winner: "draw" });
    return Object.assign({}, s, { board: board, turn: sym === "X" ? "O" : "X" });
  }, render);
  const me = sync.me();
  function scoreboard(s) {
    const p = s.players || {};
    return '<div class="item"><span class="grow">X · ' + (p.X === me ? "Вы" : esc(p.X || "—")) + '</span><span class="badge score">' + ((s.scores || {}).X || 0) + '</span></div><div class="item"><span class="grow">O · ' + (p.O === me ? "Вы" : esc(p.O || "—")) + '</span><span class="badge score">' + ((s.scores || {}).O || 0) + '</span></div>';
  }
  function render(s) {
    const p = s.players || {};
    const mine = p.X === me ? "X" : p.O === me ? "O" : null;
    $("#me").textContent = me; $("#role").textContent = sync.host() ? "хост" : "гость";
    $("#join").style.display = mine ? "none" : "inline-block";
    $("#scores").innerHTML = scoreboard(s);
    $("#board").innerHTML = (s.board || []).map(function (v, i) {
      return '<button data-i="' + i + '" ' + (v || s.winner ? "disabled" : "") + '>' + v + '</button>';
    }).join("");
    let msg;
    if (s.winner === "draw") msg = "Ничья! Начните новую партию.";
    else if (s.winner) msg = "Победили " + s.winner + " — " + (s.players[s.winner] || "?") + "!";
    else if (!mine) msg = "Нажмите «Занять место O», чтобы играть.";
    else msg = (s.turn === mine ? "Ваш ход (" + mine + ")." : "Ход " + s.turn + ": " + (s.players[s.turn] || "?") + ".");
    $("#status").textContent = msg;
  }
  $("#board").addEventListener("click", function (e) {
    const b = e.target.closest("[data-i]"); if (b) sync.action({ type: "move", i: Number(b.dataset.i), who: me });
  });
  $("#join").onclick = function () { sync.action({ type: "join", who: me }); };
  $("#again").onclick = function () { sync.action({ type: "again" }); };
  sync.render();
})();`)
  });

  // __GAMES_MORE__

  return { apps: apps, games: games };
});
