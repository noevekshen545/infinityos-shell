/* Infinity Social — децентрализованный P2P-модуль InfinityOS.
 *
 * Приглашения — обычные JSON-файлы (offer/answer SDP), передаются вручную.
 * После установки WebRTC DataChannel узлы обмениваются присутствием, чатом,
 * лентой и играми. Цепочка работает как gossip/relay между прямыми связями:
 * профиль передаётся дальше только с согласия владельца (chainVisible).
 */
(() => {
  "use strict";

  const VERSION = "1.1.0";
  const EMOJI_SET = ["😀", "😂", "🥰", "😎", "🤔", "😭", "😡", "👍", "👎", "❤️", "🔥", "🎉", "💯", "✨", "🌙", "🌌", "🚀", "🎮", "🎧", "💬", "👀", "🤝", "🙏", "💪", "🍕", "☕", "⚡", "💎", "🛸", "🦊", "🐱", "🐉", "🌸", "🍀", "☀️", "⭐", "🎯", "🏆", "🎲", "🃏", "😅", "🥳", "😴", "🤯", "👋", "🫡", "🤖", "🧠", "💡", "📌"];
  const GAME_CATALOG = [
    { id: "tic", title: "Крестики-нолики", icon: "fa-hashtag", tag: "3×3", desc: "Классика на троих в ряд." },
    { id: "tic4", title: "Крестики 4×4", icon: "fa-table-cells-large", tag: "4×4", desc: "Соберите четыре в ряд на большом поле." },
    { id: "rps", title: "Камень-ножницы-бумага", icon: "fa-hand-scissors", tag: "раунд", desc: "Одновременный выбор и мгновенный результат." },
    { id: "c4", title: "Четыре в ряд", icon: "fa-circle-notch", tag: "7×6", desc: "Бросайте шашки в колонны и собирайте линию." },
    { id: "reversi", title: "Реверси", icon: "fa-circle-half-stroke", tag: "8×8", desc: "Переворачивайте диски соперника." },
    { id: "gomoku", title: "Гомоку", icon: "fa-border-all", tag: "15×15", desc: "Пять камней в ряд на большом поле." },
    { id: "checkers", title: "Шашки", icon: "fa-chess", tag: "8×8", desc: "Простые шашки с взятием и дамками." },
    { id: "dots", title: "Точки и квадраты", icon: "fa-braille", tag: "5×5", desc: "Соединяйте точки и забирайте квадраты." },
    { id: "nim", title: "Ним", icon: "fa-layer-group", tag: "кучки", desc: "Берите 1–3 предмета; кто взял последний — победил." },
    { id: "guess", title: "Угадай число", icon: "fa-bullseye", tag: "1–100", desc: "По очереди угадывайте число с подсказками." },
    { id: "bulls", title: "Быки и коровы", icon: "fa-key", tag: "код", desc: "Разгадайте четырёхзначный код по подсказкам." },
    { id: "hangman", title: "Виселица", icon: "fa-spell-check", tag: "слова", desc: "Открывайте буквы, пока не кончились попытки." },
    { id: "wordchain", title: "Словесная цепочка", icon: "fa-link", tag: "слова", desc: "Каждое слово начинается с последней буквы предыдущего." },
    { id: "trivia", title: "Викторина", icon: "fa-circle-question", tag: "5 вопросов", desc: "Пять вопросов на эрудицию и скорость." },
    { id: "coin", title: "Монетка", icon: "fa-coins", tag: "раунд", desc: "Угадайте сторону монеты одновременно с другом." },
    { id: "dice", title: "Кубики", icon: "fa-dice", tag: "раунд", desc: "Бросьте кубик — у кого больше, тот победил." },
    { id: "penalty", title: "Пенальти", icon: "fa-futbol", tag: "5 ударов", desc: "Пять ударов по воротам с вратарём." },
  ];
  const HANGMAN_WORDS = [
    "программирование", "инфинити", "космос", "компьютер", "интернет", "клавиатура",
    "телефон", "вселенная", "путешествие", "библиотека", "архитектура", "децентрализация",
    "сообщество", "мессенджер", "искусство", "технология", "лаборатория", "безопасность",
    "виртуальный", "нейросеть",
  ];
  const TRIVIA_QUESTIONS = [
    { question: "Столица Франции?", options: ["Париж", "Лондон", "Берлин", "Мадрид"], answer: 0 },
    { question: "Сколько планет в Солнечной системе?", options: ["8", "7", "9", "10"], answer: 0 },
    { question: "Кто написал «Евгения Онегина»?", options: ["Пушкин", "Лермонтов", "Толстой", "Гоголь"], answer: 0 },
    { question: "Какой газ преобладает в атмосфере Земли?", options: ["Азот", "Кислород", "Углекислый газ", "Аргон"], answer: 0 },
    { question: "Сколько сторон у шестиугольника?", options: ["6", "5", "7", "8"], answer: 0 },
    { question: "Самый большой океан?", options: ["Тихий", "Атлантический", "Индийский", "Северный Ледовитый"], answer: 0 },
    { question: "В каком году человек впервые вышел в космос?", options: ["1961", "1957", "1969", "1975"], answer: 0 },
    { question: "Что означает CPU?", options: ["Процессор", "Видеокарта", "Память", "Диск"], answer: 0 },
    { question: "Сколько бит в байте?", options: ["8", "4", "16", "32"], answer: 0 },
    { question: "Кто написал «Войну и мир»?", options: ["Толстой", "Достоевский", "Тургенев", "Чехов"], answer: 0 },
  ];
  const STICKER_PACKS = [
    { id: "mood", name: "Настроение", icon: "😀", stickers: ["😀", "😂", "🥰", "😎", "🤔", "😭", "😡", "🥳", "😴", "🤯", "😅", "🫡"] },
    { id: "reactions", name: "Реакции", icon: "🔥", stickers: ["👍", "👎", "❤️", "🔥", "🎉", "💯", "✨", "👏", "🤝", "🙏", "💪", "🫶"] },
    { id: "space", name: "Космос", icon: "🚀", stickers: ["🚀", "🛸", "🌌", "🌙", "⭐", "🪐", "👽", "🤖", "💎", "⚡", "🌠", "🧑‍🚀"] },
    { id: "animals", name: "Животные", icon: "🦊", stickers: ["🦊", "🐱", "🐉", "🐶", "🐼", "🦁", "🐸", "🐧", "🦄", "🐙", "🦋", "🐝"] },
  ];
  const BASE_STORAGE_KEY = "infinityos.decentralization.v1";
  const MAX_MESSAGE = 4000;
  const MAX_POST = 4000;
  const MAX_CONTACTS = 500;
  const MAX_APP_HTML = 48 * 1024;
  const MAX_CONVERSATION = 1200;
  const MAX_FEED = 300;
  const DEFAULT_DEPTH = 12;
  const MAX_DEPTH = 32;
  const PRESENCE_INTERVAL = 15000;
  const CHAIN_STALE_MS = 10 * 60 * 1000;
  const CHAIN_DELETE_MS = 30 * 60 * 1000;
  const LINK_PING_INTERVAL = 10000;
  const LINK_PING_TIMEOUT = 30000;
  const LINK_RECONNECT_GRACE = 20000;
  const AUTO_RECONNECT_INTERVAL = 25000;
  const AUTO_RECONNECT_WAIT = 60000;
  const AUTO_RECONNECT_POLL = 26000;
  const AUTO_RECONNECT_MIN_GAP = 15000;
  const RING_TIMEOUT = 45000;
  const CALL_CONNECT_TIMEOUT = 25000;
  const INVITE_TTL = 30 * 60 * 1000;
  const LAN_INVITE_TTL = 30 * 60 * 1000;
  // Our shell backend serves the relay at the same origin.  A host that runs
  // a separate relay (Unkernel's localos server does) can set the override.
  const SIGNAL_ORIGIN = (() => {
    const override = window.__INFINITY_SOCIAL_SIGNAL_ORIGIN__;
    return typeof override === "string" ? override : "";
  })();
  const SIGNAL_BASE = `${SIGNAL_ORIGIN}/api/social/signal`;
  const PAIR_BASE = `${SIGNAL_ORIGIN}/api/social/pair`;
  const DEFAULT_ICE = [
    "stun:stun.l.google.com:19302",
    "stun:stun.cloudflare.com:3478",
  ].join("\n");
  const FORMAT_INVITE = "infinityos-decentralization-invite";
  const FORMAT_ANSWER = "infinityos-decentralization-answer";
  const FORMAT_BACKUP = "infinityos-decentralization-backup";
  const params = new URLSearchParams(location.search);
  const profileKey = String(params.get("profile") || "").trim();
  const STORAGE_KEY = BASE_STORAGE_KEY + (profileKey ? `.${slug(profileKey)}` : "");

  const DEFAULT_SETTINGS = {
    chainVisible: true,
    chainDiscovery: true,
    chainChat: true,
    relayChain: true,
    chainDepth: DEFAULT_DEPTH,
    iceServers: DEFAULT_ICE,
    screenFallback: true,
    mediaGlobalSearch: false,
    uiDesign: "iplay",
    uiDesignVersion: 2,
    uiTheme: "dark",
    uiAccent: "coral",
    uiSounds: true,
    uiDockAutoHide: false,
    uiDockOverlay: false,
  };

  /* The optional New theme keeps its own appearance so switching back to
     Infinity never changes the main shell. */
  const NEW_ACCENTS = {
    coral: { name: "Коралл", dark: ["#FF7A66", "#9ED6FF"], light: ["#D95742", "#2F6F9E"] },
    sky: { name: "Небо", dark: ["#6FB8FF", "#FFC08A"], light: ["#236FA8", "#A9512A"] },
    mint: { name: "Мята", dark: ["#7FE0B4", "#A9CBFF"], light: ["#18794E", "#2F5F9E"] },
    amber: { name: "Янтарь", dark: ["#F4C26B", "#9ED6FF"], light: ["#8F5C00", "#2F6F9E"] },
    violet: { name: "Лаванда", dark: ["#B9A2FF", "#8FE3FF"], light: ["#5B45B8", "#176B8A"] },
    rose: { name: "Роза", dark: ["#FF8FA3", "#FFD48A"], light: ["#B03A55", "#8F5C00"] },
  };
  const NEW_THEMES = new Set(["dark", "light", "system"]);
  const NEW_THEME_LABELS = { dark: "Тёмная", light: "Светлая", system: "Системная" };
  const NEW_SYSTEM_LIGHT = typeof matchMedia === "function"
    ? matchMedia("(prefers-color-scheme: light)")
    : null;
  let menuAudioContext = null;
  let lastMenuSoundAt = 0;

  const PROFILE_TEXT_FIELDS = {
    firstName: 48,
    lastName: 48,
    nickname: 48,
    gender: 24,
    country: 60,
    languages: 120,
    education: 160,
    company: 120,
    relationship: 64,
    music: 200,
    movies: 200,
    books: 200,
    games: 200,
    skills: 240,
    telegram: 100,
    github: 120,
    matrix: 120,
  };

  const PROFILE_INPUT_MAP = {
    setFirstName: "firstName",
    setLastName: "lastName",
    setNickname: "nickname",
    setGender: "gender",
    setCountry: "country",
    setLanguages: "languages",
    setEducation: "education",
    setCompany: "company",
    setRelationship: "relationship",
    setMusic: "music",
    setMovies: "movies",
    setBooks: "books",
    setGames: "games",
    setSkills: "skills",
    setTelegram: "telegram",
    setGithub: "github",
    setMatrix: "matrix",
  };

  const state = loadState();
  const runtime = {
    sessionId: uid("session-"),
    inviteBusy: false,
    idJoinBusy: false,
    idRun: 0,
    idRoom: null,
    idJoinRoom: null,
    callLog: [],
    callTest: params.get("calltest") === "1",
    lastTypingSent: 0,
    lastFlushAt: 0,
    lanHelper: null,
    lanBusy: false,
    lanInviteOutbox: [],
    lanStatusAt: 0,
    lanInviteModal: "",
    activeGroup: "",
    activeRoom: "",
    activeRoomChannel: "",
    groupReturnPage: "groups",
    groupTab: "posts",
    groupSettingsId: "",
    groupPostsSignature: "",
    groupChatSignature: "",
    groupMembersSignature: "",
    groupBusy: false,
    activeForumThread: "",
    activeAlbum: "",
    albumRequests: new Set(),
    albumFailed: new Set(),
    albumTransfers: new Map(),
    groupMediaWaiters: new Map(),
    groupDraftAttachments: [],
    replyTarget: null,
    groupReply: null,
    editingMessageId: "",
    fileTransfers: new Map(),
    feedDraft: [],
    feedSticker: "",
    feedMediaTransfers: new Map(),
    feedMediaRequests: new Set(),
    feedMediaFailed: new Set(),
    feedMediaWaiters: new Map(),
    profileMediaTransfers: new Map(),
    profileMediaRequests: new Set(),
    profileMediaExpected: new Map(),
    profileMediaFailed: new Set(),
    profilePeerId: "",
    profileTab: "posts",
    profileReturnPage: "friends",
    avatarGallery: null,
    profileViewerToken: 0,
    e2eeIdentity: null,
    e2eeReady: false,
    searchTimer: 0,
    searchQuery: "",
    appFilter: "all",
    appSearch: "",
    appSession: null,
    appInvite: null,
    appShareOutbox: [],
    appInviteOutbox: [],
    defaultAppsCache: null,
    searchKind: "all",
    localBlobs: new Map(),
    attachmentUrls: new Map(),
    mediaRecorder: null,
    recordingChunks: [],
    recordingStream: null,
    recordingPeerId: "",
    ttlSeconds: 0,
    autoReplyAt: new Map(),
    roomBotAt: new Map(),
    roomBotTokens: new Map(),
    roomPresenceAt: 0,
    roomReply: null,
    roomEditId: "",
    roomTyping: new Map(),
    roomTypingAt: 0,
    profileSync: null,
    profileSyncLoaded: false,
    agentStatus: null,
    agentStatusLoaded: false,
    agentCalls: new Map(),
    botTokens: new Map(),
    call: null,
    incomingCall: null,
    incomingCallModal: "",
    callTimer: 0,
    gcall: null,
    gcallIncoming: null,
    gcallTimer: 0,
    page: validPage(state.ui.activePage) && state.ui.activePage !== "profile" ? state.ui.activePage : "feed",
    activeChat: typeof state.ui.activeChat === "string" ? state.ui.activeChat : "",
    activeGroupChat: "",
    activeGame: typeof state.ui.activeGame === "string" ? state.ui.activeGame : "",
    selectedGamePeer: "",
    selectedGameType: "tic",
    gameSelection: null,
    gameChatOpen: true,
    gameChatPeer: "",
    lastGameTypingSent: 0,
    friendSearch: "",
    feedFilter: "all",
    feedAuthor: "",
    contactModalPeer: "",
    chainSearch: "",
    conversationSearch: "",
    convFilter: "all",
    gameSearch: "",
    gameInviteOutbox: [],
    links: new Map(),
    autoReconnectTimer: 0,
    autoReconnectBusy: false,
    autoReconnectPeers: new Set(),
    autoReconnectLastAttempt: new Map(),
    autoReconnectFailures: new Map(),
    autoReconnectNextAt: new Map(),
    autoReconnectCurrent: null,
    autoReconnectDisabledUntil: 0,
    pendingOut: null,
    pendingIn: null,
    seenEnvelopes: new Map(),
    typing: new Map(),
    presenceTimer: 0,
    saveTimer: 0,
    gameInvitePeer: "",
    chatNearBottom: true,
  };

  const webRtcSupported = typeof window.RTCPeerConnection === "function";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ------------------------------------------------------------------ */
  /* Utilities                                                           */
  /* ------------------------------------------------------------------ */

  function now() {
    return Date.now();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function uid(prefix = "") {
    let body = "";
    try {
      body = crypto.randomUUID().replace(/-/g, "");
    } catch {
      const bytes = new Uint8Array(16);
      try {
        crypto.getRandomValues(bytes);
      } catch {
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
      }
      body = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return prefix + body;
  }

  function cleanText(value, max, fallback = "") {
    const text = typeof value === "string" ? value.replace(/\u0000/g, "").trim() : "";
    return (text || fallback).slice(0, max);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  const escapeAttr = escapeHtml;

  function isHexColor(value) {
    return /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(String(value || ""));
  }

  function safeColor(value, fallback) {
    if (isHexColor(value)) {
      const hex = String(value).toLowerCase();
      return hex.length === 4
        ? "#" + hex.slice(1).split("").map((part) => part + part).join("")
        : hex;
    }
    return fallback;
  }

  function colorFor(seed) {
    let hash = 0;
    const text = String(seed || "infinity");
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    return `hsl(${hash % 360} 68% 57%)`;
  }

  function initials(name) {
    const text = String(name || "?").trim();
    if (text === "") return "?";
    const first = [...text][0] || "?";
    return first.toUpperCase();
  }

  function shade(hex, amount) {
    if (!isHexColor(hex)) return hex;
    const value = hex.slice(1);
    const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
    const number = parseInt(full, 16);
    const red = clamp(((number >> 16) & 255) + amount, 0, 255);
    const green = clamp(((number >> 8) & 255) + amount, 0, 255);
    const blue = clamp((number & 255) + amount, 0, 255);
    return `#${((red << 16) | (green << 8) | blue).toString(16).padStart(6, "0")}`;
  }

  function rgba(hex, alpha) {
    if (!isHexColor(hex)) return `rgba(99,102,241,${alpha})`;
    const value = hex.slice(1);
    const full = value.length === 3 ? value.split("").map((part) => part + part).join("") : value;
    const number = parseInt(full, 16);
    return `rgba(${(number >> 16) & 255},${(number >> 8) & 255},${number & 255},${alpha})`;
  }

  function fingerprint(id) {
    let hash = 2166136261;
    for (const character of String(id || "")) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(16).padStart(8, "0").toUpperCase().match(/.{1,4}/g).join(" ");
  }

  function formatTime(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function formatDate(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    if (sameDay) return "Сегодня";
    return date.toLocaleDateString([], { day: "numeric", month: "short" });
  }

  function formatDay(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return "Сегодня";
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return "Вчера";
    return date.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
  }

  function relative(timestamp) {
    const delta = Math.max(0, now() - (Number(timestamp) || now()));
    if (delta < 45000) return "только что";
    if (delta < 3600000) return `${Math.floor(delta / 60000)} мин назад`;
    if (delta < 86400000) return `${Math.floor(delta / 3600000)} ч назад`;
    if (delta < 7 * 86400000) return `${Math.floor(delta / 86400000)} дн назад`;
    return formatDate(timestamp);
  }

  let filesDbPromise = null;

  function openFilesDb() {
    if (filesDbPromise !== null) return filesDbPromise;
    filesDbPromise = new Promise((resolve) => {
      try {
        if (typeof indexedDB === "undefined") {
          resolve(null);
          return;
        }
        const request = indexedDB.open("infinityos-social-files", 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return filesDbPromise;
  }

  async function putFileBlob(id, blob) {
    runtime.localBlobs.set(id, blob);
    const db = await openFilesDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").put(blob, id);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
        tx.onabort = resolve;
      } catch {
        resolve();
      }
    });
  }

  async function clearFileStore() {
    runtime.localBlobs.clear();
    for (const url of runtime.attachmentUrls.values()) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
    runtime.attachmentUrls.clear();
    runtime.fileTransfers.clear();
    const db = await openFilesDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").clear();
        tx.oncomplete = resolve;
        tx.onerror = resolve;
        tx.onabort = resolve;
      } catch {
        resolve();
      }
    });
  }

  async function getFileBlob(id) {
    if (runtime.localBlobs.has(id)) return runtime.localBlobs.get(id);
    const db = await openFilesDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction("files", "readonly");
        const request = tx.objectStore("files").get(id);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function deleteFileBlob(id) {
    runtime.localBlobs.delete(id);
    const url = runtime.attachmentUrls.get(id);
    if (url) {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      runtime.attachmentUrls.delete(id);
    }
    const db = await openFilesDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction("files", "readwrite");
        tx.objectStore("files").delete(id);
        tx.oncomplete = resolve;
        tx.onerror = resolve;
        tx.onabort = resolve;
      } catch {
        resolve();
      }
    });
  }

  function attachmentUrl(id, blob) {
    if (runtime.attachmentUrls.has(id)) return runtime.attachmentUrls.get(id);
    try {
      const url = URL.createObjectURL(blob);
      runtime.attachmentUrls.set(id, url);
      return url;
    } catch {
      return "";
    }
  }

  function fileKind(mime, name) {
    const type = String(mime || "").toLowerCase();
    if (type.startsWith("image/")) return "image";
    if (type.startsWith("video/")) return "video";
    if (type.startsWith("audio/")) return "audio";
    if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(name || "")) return "image";
    if (/\.(mp4|webm|mov|mkv|avi)$/i.test(name || "")) return "video";
    if (/\.(mp3|ogg|wav|opus|m4a|flac|webm)$/i.test(name || "")) return "audio";
    return "file";
  }

  function formatBytes(value) {
    const size = Number(value) || 0;
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  function attachmentMarkup(attachment) {
    const id = escapeAttr(attachment.id || "");
    const name = escapeHtml(attachment.name || "файл");
    const kind = attachment.kind || "file";
    if (kind === "image") {
      return `<img class="dc-attachment-image" data-attach-id="${id}" alt="${name}" loading="lazy" />`;
    }
    if (kind === "video") {
      return `<video class="dc-attachment-video" data-attach-id="${id}" controls preload="metadata"></video>`;
    }
    if (kind === "audio") {
      return `<audio class="dc-attachment-audio" data-attach-id="${id}" controls preload="metadata"></audio>`;
    }
    return `<a class="dc-attachment-file" data-attach-id="${id}" href="#" download="${name}"><i class="fas fa-file"></i><span><b>${name}</b><small>${escapeHtml(formatBytes(attachment.size))}</small></span></a>`;
  }

  async function hydrateAttachments(root) {
    if (!root) return;
    const nodes = [...root.querySelectorAll("[data-attach-id]")];
    for (const node of nodes) {
      const id = node.dataset.attachId;
      if (!id || node.dataset.attachReady === "1") continue;
      const blob = await getFileBlob(id);
      if (!blob) {
        node.dataset.attachReady = "1";
        if (node.tagName === "A") {
          node.removeAttribute("href");
          node.classList.add("missing");
        }
        continue;
      }
      const url = attachmentUrl(id, blob);
      if (!url) continue;
      node.dataset.attachReady = "1";
      if (node.tagName === "IMG" || node.tagName === "VIDEO" || node.tagName === "AUDIO") node.src = url;
      else if (node.tagName === "A") node.href = url;
    }
  }

  async function showAttachmentViewer(attachmentId, fallbackName = "Изображение") {
    if (!attachmentId) return;
    const blob = await getFileBlob(attachmentId);
    if (!blob) {
      toast("Файл ещё не получен или удалён", "error");
      return;
    }
    const url = attachmentUrl(attachmentId, blob);
    if (!url) {
      toast("Не удалось открыть изображение", "error");
      return;
    }
    const name = blob.name || fallbackName || "Изображение";
    openModal({
      title: name,
      subtitle: "Нажмите «Скачать», чтобы сохранить оригинал.",
      icon: "fa-image",
      wide: true,
      body: `<div class="dc-attachment-viewer"><img src="${escapeAttr(url)}" alt="${escapeAttr(name)}" /></div>`,
      actions: [
        {
          label: "Скачать",
          icon: "fa-download",
          primary: true,
          onClick: () => {
            const link = document.createElement("a");
            link.href = url;
            link.download = name;
            link.rel = "noopener";
            document.body.append(link);
            link.click();
            link.remove();
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
  }

  function validPage(page) {
    return ["feed", "friends", "messages", "groups", "games", "lan", "settings", "profile", "search"].includes(page);
  }

  function slug(value) {
    return String(value || "infinity")
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "infinity";
  }

  function saveStateSoon() {
    if (runtime.saveTimer) clearTimeout(runtime.saveTimer);
    runtime.saveTimer = setTimeout(() => {
      runtime.saveTimer = 0;
      saveState();
    }, 120);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        identity: state.identity,
        settings: state.settings,
        contacts: state.contacts,
        conversations: state.conversations,
        chatFolders: state.chatFolders,
        bots: state.bots,
        feed: state.feed,
        games: state.games,
        groups: state.groups,
        groupDirectory: state.groupDirectory,
        groupInvites: state.groupInvites,
        apps: state.apps,
        lan: state.lan,
        ui: {
          activePage: runtime.page === "profile" ? (runtime.profileReturnPage || "friends") : runtime.page,
          activeChat: runtime.activeChat,
          activeGame: runtime.activeGame,
        },
      }));
    } catch (error) {
      console.warn("infinity-social: could not save state", error);
      toast("Не удалось сохранить данные на устройстве", "error");
    }
  }

  function defaultLan() {
    return {
      active: false,
      running: false,
      role: "",
      networkId: "",
      name: "",
      community: "",
      key: "",
      supernode: "supernode.ntop.org:7777",
      subnet: "10.77.0.0/24",
      hostIp: "10.77.0.1",
      myIp: "",
      hostId: "",
      hostName: "",
      token: "",
      mtu: 1400,
      createdAt: 0,
      members: {},
      pendingInvites: {},
    };
  }

  function normalizeLan(raw) {
    if (!raw || typeof raw !== "object") return defaultLan();
    const members = {};
    if (raw.members && typeof raw.members === "object") {
      for (const [id, member] of Object.entries(raw.members)) {
        if (!member || typeof member !== "object" || cleanText(id, 100, "") === "") continue;
        const ip = String(member.ip || "").trim();
        members[id] = {
          id,
          name: cleanText(member.name, 48, "Друг"),
          ip: /^10\.77\.0\.\d{1,3}$/.test(ip) ? ip : "",
          token: cleanText(member.token, 100, ""),
          status: ["invited", "joined", "offline", "error"].includes(member.status) ? member.status : "invited",
          invitedAt: Number(member.invitedAt) || now(),
          joinedAt: Number(member.joinedAt) || 0,
        };
      }
    }
    const pendingInvites = {};
    if (raw.pendingInvites && typeof raw.pendingInvites === "object") {
      for (const [id, invite] of Object.entries(raw.pendingInvites)) {
        if (!invite || typeof invite !== "object" || !invite.network) continue;
        const network = invite.network;
        if (!network.community || !network.key) continue;
        pendingInvites[id] = {
          fromId: id,
          fromName: cleanText(invite.fromName, 48, "Друг"),
          assignedIp: /^10\.77\.0\.\d{1,3}$/.test(String(invite.assignedIp || "")) ? String(invite.assignedIp) : "",
          token: cleanText(invite.token, 100, ""),
          at: Number(invite.at) || now(),
          network: {
            networkId: cleanText(network.networkId, 100, ""),
            name: cleanText(network.name, 48, "Infinity LAN"),
            community: cleanText(network.community, 19, ""),
            key: cleanText(network.key, 64, ""),
            supernode: cleanText(network.supernode, 120, "supernode.ntop.org:7777"),
            subnet: cleanText(network.subnet, 32, "10.77.0.0/24"),
            hostIp: cleanText(network.hostIp, 32, "10.77.0.1"),
            hostId: cleanText(network.hostId, 100, ""),
            hostName: cleanText(network.hostName, 48, "Хост"),
            mtu: clamp(Math.round(Number(network.mtu) || 1400), 1150, 1500),
            createdAt: Number(network.createdAt) || now(),
          },
        };
      }
    }
    return {
      active: raw.active === true,
      running: raw.running === true,
      role: raw.role === "host" || raw.role === "guest" ? raw.role : "",
      networkId: cleanText(raw.networkId, 100, ""),
      name: cleanText(raw.name, 48, ""),
      community: cleanText(raw.community, 19, ""),
      key: cleanText(raw.key, 64, ""),
      supernode: cleanText(raw.supernode, 120, "supernode.ntop.org:7777"),
      subnet: cleanText(raw.subnet, 32, "10.77.0.0/24"),
      hostIp: cleanText(raw.hostIp, 32, "10.77.0.1"),
      myIp: cleanText(raw.myIp, 32, ""),
      hostId: cleanText(raw.hostId, 100, ""),
      hostName: cleanText(raw.hostName, 48, ""),
      token: cleanText(raw.token, 100, ""),
      mtu: clamp(Math.round(Number(raw.mtu) || 1400), 1150, 1500),
      createdAt: Number(raw.createdAt) || 0,
      members,
      pendingInvites,
    };
  }

  function normalizeFeedAttachment(raw) {
    if (!raw || typeof raw !== "object" || !raw.id) return null;
    return {
      id: cleanText(raw.id, 100, ""),
      name: cleanText(raw.name, 160, "Файл"),
      mime: cleanText(raw.mime, 120, "application/octet-stream"),
      size: Math.max(0, Number(raw.size) || 0),
      kind: ["image", "video", "audio", "file"].includes(raw.kind) ? raw.kind : "file",
      at: Number(raw.at) || now(),
    };
  }

  function normalizeGroups(raw) {
    const groups = {};
    if (!raw || typeof raw !== "object") return groups;
    for (const [id, value] of Object.entries(raw)) {
      const group = normalizeGroup({ ...value, id });
      if (group) groups[id] = group;
    }
    return groups;
  }

  function normalizeGroupInvites(raw) {
    const result = {};
    if (!raw || typeof raw !== "object") return result;
    for (const [groupId, entries] of Object.entries(raw)) {
      if (!entries || typeof entries !== "object") continue;
      const safeGroup = cleanText(groupId, 100, "");
      if (!safeGroup) continue;
      const row = {};
      for (const [friendId, at] of Object.entries(entries)) {
        const safeFriend = cleanText(friendId, 100, "");
        if (safeFriend) row[safeFriend] = Number(at) || now();
      }
      if (Object.keys(row).length) result[safeGroup] = row;
    }
    return result;
  }

  function normalizeGroupMedia(raw) {
    if (!raw || typeof raw !== "object" || !raw.id) return null;
    return {
      id: cleanText(raw.id, 100, ""),
      name: cleanText(raw.name, 160, "Изображение"),
      mime: cleanText(raw.mime, 120, "image/jpeg"),
      size: Math.max(0, Number(raw.size) || 0),
      kind: raw.kind === "video" ? "video" : "image",
      authorId: cleanText(raw.authorId, 100, ""),
      authorName: cleanText(raw.authorName, 48, "Участник"),
      at: Number(raw.at) || now(),
    };
  }

  function groupDirectoryCard(group) {
    return {
      id: group.id,
      ownerId: group.ownerId,
      ownerName: group.ownerName,
      name: group.name,
      description: group.description,
      color: group.color,
      type: group.type,
      public: group.public === true,
      avatar: group.avatar || null,
      cover: group.cover || null,
      memberCount: Object.keys(group.members || {}).length,
      updatedAt: Number(group.updatedAt) || now(),
    };
  }

  function normalizeGroupCard(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    const ownerId = cleanText(raw.ownerId, 100, "");
    if (!id || !ownerId || raw.public !== true) return null;
    return {
      id,
      ownerId,
      ownerName: cleanText(raw.ownerName, 48, "Владелец"),
      name: cleanText(raw.name, 64, "Сообщество"),
      description: cleanText(raw.description, 400, ""),
      color: safeColor(raw.color, colorFor(id)),
      type: raw.type === "channel" ? "channel" : raw.type === "room" ? "room" : "group",
      public: true,
      avatar: normalizeGroupMedia(raw.avatar),
      cover: normalizeGroupMedia(raw.cover),
      memberCount: clamp(Math.round(Number(raw.memberCount) || 0), 0, 1000000),
      updatedAt: Number(raw.updatedAt) || now(),
      receivedAt: Number(raw.receivedAt) || now(),
    };
  }

  function normalizeGroupDirectory(raw) {
    const directory = {};
    if (!raw || typeof raw !== "object") return directory;
    for (const [id, value] of Object.entries(raw)) {
      const card = normalizeGroupCard({ ...value, id });
      if (card) directory[id] = card;
    }
    return directory;
  }

  function defaultRoomChannels() {
    return [
      { id: uid("channel-"), name: "general", type: "text", topic: "Основной текстовый канал", slowmode: 0, createdAt: now() },
      { id: uid("channel-"), name: "Голосовая", type: "voice", topic: "Голосовой канал", slowmode: 0, createdAt: now() },
    ];
  }

  function normalizeRoomChannels(raw) {
    const channels = Array.isArray(raw)
      ? raw
          .filter((channel) => channel && typeof channel === "object")
          .slice(0, 40)
          .map((channel) => ({
            id: cleanText(channel.id, 100, uid("channel-")),
            name: cleanText(channel.name, 40, "канал").toLowerCase().replace(/\s+/g, "-"),
            type: channel.type === "voice" ? "voice" : "text",
            topic: cleanText(channel.topic, 200, ""),
            slowmode: clamp(Math.round(Number(channel.slowmode) || 0), 0, 300),
            createdAt: Number(channel.createdAt) || now(),
          }))
      : [];
    if (!channels.length) return defaultRoomChannels();
    if (!channels.some((channel) => channel.type === "text")) {
      channels.unshift({ id: uid("channel-"), name: "general", type: "text", topic: "Основной текстовый канал", createdAt: now() });
    }
    return channels;
  }

  function normalizeRoomMessages(raw, channels, legacyMessages = []) {
    const result = {};
    const source = raw && typeof raw === "object" ? raw : {};
    for (const channel of channels) {
      const list = Array.isArray(source[channel.id]) ? source[channel.id] : [];
      result[channel.id] = list
        .filter((message) => message && typeof message.text === "string")
        .slice(-200)
        .map((message) => ({
          id: cleanText(message.id, 100, uid("rmsg-")),
          from: cleanText(message.from, 100, ""),
          fromName: cleanText(message.fromName, 48, "Участник"),
          text: message.text.slice(0, 4000),
          sticker: stickerById(message.sticker)?.id || "",
          attachments: Array.isArray(message.attachments)
            ? message.attachments.map(normalizeGroupMedia).filter(Boolean).slice(0, 10)
            : [],
          reactions: normalizeReactionMap(message.reactions),
          replyTo: message.replyTo && typeof message.replyTo === "object"
            ? {
                id: cleanText(message.replyTo.id, 100, ""),
                authorName: cleanText(message.replyTo.authorName, 48, ""),
                text: cleanText(message.replyTo.text, 300, ""),
              }
            : null,
          bot: message.bot === true,
          auto: message.auto === true,
          editedAt: Number(message.editedAt) || 0,
          deleted: message.deleted === true,
          pinned: message.pinned === true,
          pinnedAt: Number(message.pinnedAt) || 0,
          e2ee: message.e2ee && typeof message.e2ee === "object" ? message.e2ee : null,
          encrypted: message.encrypted === true,
          at: Number(message.at) || now(),
        }));
    }
    const textChannel = channels.find((channel) => channel.type === "text");
    if (textChannel && !result[textChannel.id].length && legacyMessages.length) {
      result[textChannel.id] = legacyMessages;
    }
    return result;
  }

  function normalizeGroup(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    const ownerId = cleanText(raw.ownerId, 100, "");
    if (!id || !ownerId) return null;
    const type = raw.type === "channel"
      ? "channel"
      : raw.type === "room"
        ? "room"
        : raw.type === "chat"
          ? "chat"
          : "group";
    const members = {};
    if (raw.members && typeof raw.members === "object") {
      for (const [memberId, member] of Object.entries(raw.members)) {
        if (!member || typeof member !== "object" || !memberId) continue;
        const role = ["owner", "admin", "member", "subscriber"].includes(member.role) ? member.role : "member";
        members[memberId] = {
          id: memberId,
          name: cleanText(member.name, 48, "Участник"),
          role: memberId === ownerId ? "owner" : role,
          e2eePublic: member.e2eePublic && typeof member.e2eePublic === "object" ? member.e2eePublic : null,
          joinedAt: Number(member.joinedAt) || now(),
        };
      }
    }
    if (!members[ownerId]) {
      members[ownerId] = {
        id: ownerId,
        name: cleanText(raw.ownerName, 48, "Владелец"),
        role: "owner",
        joinedAt: Number(raw.createdAt) || now(),
      };
    }
    const posts = Array.isArray(raw.posts)
      ? raw.posts
          .filter((post) => post && typeof post.text === "string")
          .slice(-250)
          .map((post) => ({
            id: cleanText(post.id, 100, uid("gpost-")),
            authorId: cleanText(post.authorId, 100, ownerId),
            authorName: cleanText(post.authorName, 48, "Участник"),
            text: post.text.slice(0, 4000),
            at: Number(post.at) || now(),
            pinned: post.pinned === true,
            pinnedAt: Number(post.pinnedAt) || 0,
            likes: Array.isArray(post.likes) ? [...new Set(post.likes.map(String))].slice(0, 500) : [],
            attachments: Array.isArray(post.attachments)
              ? post.attachments.filter((photo) => photo && photo.id).slice(0, 12).map((photo) => ({
                  id: cleanText(photo.id, 100, ""),
                  name: cleanText(photo.name, 160, "Фото"),
                  mime: cleanText(photo.mime, 120, "image/jpeg"),
                  size: Math.max(0, Number(photo.size) || 0),
                  kind: ["image", "video", "audio", "file"].includes(photo.kind) ? photo.kind : "image",
                  authorId: cleanText(photo.authorId, 100, ""),
                  authorName: cleanText(photo.authorName, 48, "Участник"),
                  at: Number(photo.at) || now(),
                }))
              : [],
            poll: post.poll && typeof post.poll === "object" && Array.isArray(post.poll.options)
              ? {
                  question: cleanText(post.poll.question, 400, ""),
                  multiple: post.poll.multiple === true,
                  options: post.poll.options.slice(0, 12).map((option) => ({
                    id: cleanText(option.id, 100, uid("pollopt-")),
                    text: cleanText(option.text, 200, "Вариант"),
                    votes: Array.isArray(option.votes) ? [...new Set(option.votes.map(String))].slice(0, 1000) : [],
                  })),
                }
              : null,
            comments: Array.isArray(post.comments)
              ? post.comments
                  .filter((comment) => comment && typeof comment.text === "string")
                  .slice(-100)
                  .map((comment) => ({
                    id: cleanText(comment.id, 100, uid("gcomment-")),
                    authorId: cleanText(comment.authorId, 100, ""),
                    authorName: cleanText(comment.authorName, 48, "Участник"),
                    text: comment.text.slice(0, 2000),
                    at: Number(comment.at) || now(),
                  }))
              : [],
          }))
      : [];
    const messages = Array.isArray(raw.messages)
      ? raw.messages
          .filter((message) => message && typeof message.text === "string")
          .slice(-600)
          .map((message) => ({
            id: cleanText(message.id, 100, uid("gmsg-")),
            from: cleanText(message.from, 100, ""),
            fromName: cleanText(message.fromName, 48, "Участник"),
            text: message.text.slice(0, 4000),
            sticker: stickerById(message.sticker)?.id || "",
            attachments: Array.isArray(message.attachments)
              ? message.attachments.map(normalizeGroupMedia).filter(Boolean).slice(0, 10)
              : [],
            reactions: normalizeReactionMap(message.reactions),
            replyTo: message.replyTo && typeof message.replyTo === "object"
              ? {
                  id: cleanText(message.replyTo.id, 100, ""),
                  authorName: cleanText(message.replyTo.authorName, 48, ""),
                  text: cleanText(message.replyTo.text, 300, ""),
                }
              : null,
            at: Number(message.at) || now(),
          }))
      : [];
    const channels = type === "room" ? normalizeRoomChannels(raw.channels) : [];
    const channelMessages = type === "room" ? normalizeRoomMessages(raw.channelMessages, channels, messages) : {};
    const channelBots = type === "room" && raw.channelBots && typeof raw.channelBots === "object"
      ? Object.fromEntries(Object.entries(raw.channelBots)
          .filter(([channelId, botId]) => channels.some((channel) => channel.id === channelId && channel.type === "text") && typeof botId === "string")
          .slice(0, 40))
      : {};
    const channelUnread = type === "room" && raw.channelUnread && typeof raw.channelUnread === "object"
      ? Object.fromEntries(Object.entries(raw.channelUnread)
          .filter(([channelId, count]) => channels.some((channel) => channel.id === channelId && channel.type === "text") && Number(count) > 0)
          .slice(0, 40)
          .map(([channelId, count]) => [channelId, clamp(Math.round(Number(count) || 0), 0, 9999)]))
      : {};
    const e2eeEnabled = type === "room" ? raw.e2eeEnabled !== false : false;
    const e2eeKey = type === "room" && raw.e2eeKey && typeof raw.e2eeKey === "object" ? raw.e2eeKey : null;
    const e2eeWraps = type === "room" && raw.e2eeWraps && typeof raw.e2eeWraps === "object"
      ? Object.fromEntries(Object.entries(raw.e2eeWraps).filter(([, wrap]) => wrap && typeof wrap === "object").slice(0, 200))
      : {};
    const albums = Array.isArray(raw.albums)
      ? raw.albums
          .filter((album) => album && typeof album === "object" && album.id)
          .slice(-50)
          .map((album) => ({
            id: cleanText(album.id, 100, uid("galbum-")),
            name: cleanText(album.name, 80, "Альбом"),
            createdAt: Number(album.createdAt) || now(),
            photos: Array.isArray(album.photos)
              ? album.photos
                  .filter((photo) => photo && photo.id)
                  .slice(-120)
                  .map((photo) => ({
                    id: cleanText(photo.id, 100, uid("gphoto-")),
                    name: cleanText(photo.name, 160, "Фото"),
                    mime: cleanText(photo.mime, 120, "image/jpeg"),
                    size: Math.max(0, Number(photo.size) || 0),
                    kind: ["image", "video", "audio", "file"].includes(photo.kind) ? photo.kind : "image",
                    authorId: cleanText(photo.authorId, 100, ""),
                    authorName: cleanText(photo.authorName, 48, "Участник"),
                    at: Number(photo.at) || now(),
                  }))
              : [],
          }))
      : [];
    const requests = {};
    if (raw.requests && typeof raw.requests === "object") {
      for (const [id, request] of Object.entries(raw.requests)) {
        if (!request || typeof request !== "object" || !id) continue;
        requests[id] = {
          id,
          name: cleanText(request.name, 48, "Друг"),
          at: Number(request.at) || now(),
        };
      }
    }
    const articles = Array.isArray(raw.articles)
      ? raw.articles
          .filter((article) => article && typeof article.text === "string")
          .slice(-80)
          .map((article) => ({
            id: cleanText(article.id, 100, uid("garticle-")),
            title: cleanText(article.title, 160, "Без названия"),
            text: article.text.slice(0, 12000),
            authorId: cleanText(article.authorId, 100, ""),
            authorName: cleanText(article.authorName, 48, "Участник"),
            at: Number(article.at) || now(),
          }))
      : [];
    const forum = Array.isArray(raw.forum)
      ? raw.forum
          .filter((thread) => thread && typeof thread.title === "string")
          .slice(-80)
          .map((thread) => ({
            id: cleanText(thread.id, 100, uid("gthread-")),
            title: cleanText(thread.title, 160, "Тема"),
            text: cleanText(thread.text, 4000, ""),
            authorId: cleanText(thread.authorId, 100, ""),
            authorName: cleanText(thread.authorName, 48, "Участник"),
            at: Number(thread.at) || now(),
            replies: Array.isArray(thread.replies)
              ? thread.replies.filter((reply) => reply && typeof reply.text === "string").slice(-100).map((reply) => ({
                  id: cleanText(reply.id, 100, uid("greply-")),
                  authorId: cleanText(reply.authorId, 100, ""),
                  authorName: cleanText(reply.authorName, 48, "Участник"),
                  text: reply.text.slice(0, 2000),
                  at: Number(reply.at) || now(),
                }))
              : [],
          }))
      : [];
    const lastPost = posts.length ? posts[posts.length - 1].at : 0;
    const lastMessage = messages.length ? messages[messages.length - 1].at : 0;
    if (type === "room" && !Object.values(channelUnread).some((count) => count > 0)) {
      const legacyUnread = clamp(Math.round(Number(raw.unread) || 0), 0, 9999);
      const firstText = channels.find((channel) => channel.type === "text");
      if (legacyUnread && firstText) channelUnread[firstText.id] = legacyUnread;
    }
    const roomUnread = Object.values(channelUnread).reduce((total, count) => total + (Number(count) || 0), 0);
    return {
      id,
      type,
      name: cleanText(raw.name, 64, type === "channel" ? "Канал" : type === "room" ? "Комната" : "Группа"),
      description: cleanText(raw.description, 400, ""),
      color: safeColor(raw.color, colorFor(id)),
      ownerId,
      ownerName: cleanText(raw.ownerName, 48, "Владелец"),
      inviteCode: cleanText(raw.inviteCode, 64, ""),
      createdAt: Number(raw.createdAt) || now(),
      updatedAt: Number(raw.updatedAt) || now(),
      members,
      banned: Array.isArray(raw.banned) ? [...new Set(raw.banned.map(String))].slice(0, 500) : [],
      avatar: normalizeGroupMedia(raw.avatar),
      cover: normalizeGroupMedia(raw.cover),
      public: raw.public === true,
      posts,
      messages,
      channels,
      channelMessages,
      channelBots,
      channelUnread,
      e2eeEnabled,
      e2eeKey,
      e2eeWraps,
      voicePresence: {},
      albums,
      requests,
      articles,
      forum,
      unread: type === "room" ? clamp(roomUnread, 0, 9999) : clamp(Math.round(Number(raw.unread) || 0), 0, 9999),
      lastAt: Math.max(lastPost, lastMessage, Number(raw.lastAt) || 0),
      pendingInvite: raw.pendingInvite && typeof raw.pendingInvite === "object"
        ? {
            fromId: cleanText(raw.pendingInvite.fromId, 100, ""),
            fromName: cleanText(raw.pendingInvite.fromName, 48, "Друг"),
            at: Number(raw.pendingInvite.at) || now(),
          }
        : null,
    };
  }

  function normalizeBot(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    if (!id) return null;
    const kind = ["echo", "rules", "dice", "assistant"].includes(raw.kind) ? raw.kind : "rules";
    const rules = Array.isArray(raw.rules)
      ? raw.rules
          .filter((rule) => rule && typeof rule === "object")
          .slice(0, 50)
          .map((rule) => ({
            trigger: cleanText(rule.trigger, 80, "").toLowerCase(),
            reply: cleanText(rule.reply, 600, ""),
          }))
          .filter((rule) => rule.trigger && rule.reply)
      : [];
    return {
      id,
      name: cleanText(raw.name, 40, "Бот"),
      emoji: cleanText(raw.emoji, 4, "🤖"),
      color: safeColor(raw.color, colorFor(id)),
      description: cleanText(raw.description, 160, ""),
      kind,
      rules,
      fallback: cleanText(raw.fallback, 600, "Не понял сообщение. Напишите «помощь»."),
      enabled: raw.enabled !== false,
      createdAt: Number(raw.createdAt) || now(),
    };
  }

  function defaultBots() {
    return [
      normalizeBot({
        id: uid("bot-"),
        name: "Эхо",
        emoji: "🦊",
        color: "#7aa2ff",
        description: "Повторяет ваши сообщения.",
        kind: "echo",
        fallback: "Напишите что-нибудь.",
      }),
      normalizeBot({
        id: uid("bot-"),
        name: "Помощник",
        emoji: "🤖",
        color: "#22c55e",
        description: "Основной AI-агент: ответы, профиль, чаты и комнаты.",
        kind: "assistant",
        fallback: "Напишите вопрос — отвечу через основной агент. «Помощь» покажет команды.",
      }),
      normalizeBot({
        id: uid("bot-"),
        name: "Кубик",
        emoji: "🎲",
        color: "#f59e0b",
        description: "Бросает кубик d6.",
        kind: "dice",
        fallback: "Напишите что угодно — брошу кубик.",
      }),
    ].filter(Boolean);
  }

  function botPeerId(botOrId) {
    const id = typeof botOrId === "string" ? botOrId : botOrId?.id;
    return id ? `bot:${id}` : "";
  }

  function botById(id) {
    const clean = String(id || "").replace(/^bot:/, "");
    return state.bots.find((bot) => bot.id === clean) || null;
  }

  function botFromPeerId(peerId) {
    return String(peerId || "").startsWith("bot:") ? botById(peerId) : null;
  }

  function normalizeAvatar(raw) {
    if (!raw || typeof raw !== "object" || typeof raw.data !== "string") return null;
    if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(raw.data)) return null;
    if (raw.data.length > 90000) return null;
    return {
      data: raw.data,
      mime: cleanText(raw.mime, 80, "image/jpeg"),
      size: Math.max(0, Number(raw.size) || 0),
      at: Number(raw.at) || now(),
    };
  }

  function normalizeMediaAttachment(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    if (!id) return null;
    const mime = cleanText(raw.mime, 120, "application/octet-stream");
    const name = cleanText(raw.name, 160, "Медиа");
    return {
      id,
      name,
      mime,
      size: Math.max(0, Number(raw.size) || 0),
      kind: ["image", "video", "audio", "file"].includes(raw.kind) ? raw.kind : fileKind(mime, name),
      at: Number(raw.at) || now(),
    };
  }

  function normalizeMediaAlbum(raw, kind) {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    if (!id) return null;
    const items = Array.isArray(raw.items)
      ? raw.items.map(normalizeMediaAttachment).filter(Boolean).slice(0, 40)
      : [];
    return {
      id,
      kind,
      title: cleanText(raw.title, 80, kind === "music" ? "Мой плейлист" : "Альбом"),
      description: cleanText(raw.description, 300, ""),
      coverId: cleanText(raw.coverId, 100, ""),
      shared: raw.shared === true,
      items,
      createdAt: Number(raw.createdAt) || now(),
      updatedAt: Number(raw.updatedAt) || now(),
    };
  }

  function emptyProfileMedia() {
    return { avatars: [], cover: null, photoAlbums: [], videoAlbums: [], musicAlbums: [], fileAlbums: [] };
  }

  function normalizeProfileMedia(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const avatars = Array.isArray(source.avatars)
      ? source.avatars.map(normalizeMediaAttachment).filter(Boolean).slice(0, 8)
      : [];
    return {
      avatars,
      cover: normalizeMediaAttachment(source.cover),
      photoAlbums: Array.isArray(source.photoAlbums)
        ? source.photoAlbums.map((album) => normalizeMediaAlbum(album, "photo")).filter(Boolean).slice(0, 12)
        : [],
      videoAlbums: Array.isArray(source.videoAlbums)
        ? source.videoAlbums.map((album) => normalizeMediaAlbum(album, "video")).filter(Boolean).slice(0, 12)
        : [],
      musicAlbums: Array.isArray(source.musicAlbums)
        ? source.musicAlbums.map((album) => normalizeMediaAlbum(album, "music")).filter(Boolean).slice(0, 12)
        : [],
      fileAlbums: Array.isArray(source.fileAlbums)
        ? source.fileAlbums.map((album) => normalizeMediaAlbum(album, "file")).filter(Boolean).slice(0, 12)
        : [],
    };
  }

  function profileMediaCounts(media, hasAvatar = false, activeAvatarId = "") {
    const source = normalizeProfileMedia(media);
    const count = (albums) => albums.reduce((total, album) => total + album.items.length, 0);
    const activeInGallery = Boolean(activeAvatarId && source.avatars.some((item) => item.id === activeAvatarId));
    return {
      avatars: source.avatars.length + (hasAvatar && !activeInGallery ? 1 : 0),
      photos: count(source.photoAlbums),
      videos: count(source.videoAlbums),
      tracks: count(source.musicAlbums),
      files: count(source.fileAlbums),
    };
  }

  function searchableProfileMedia(media) {
    const source = normalizeProfileMedia(media);
    const shared = (albums) => albums.filter((album) => album.shared === true);
    return {
      avatars: [],
      cover: null,
      photoAlbums: shared(source.photoAlbums),
      videoAlbums: shared(source.videoAlbums),
      musicAlbums: shared(source.musicAlbums),
      fileAlbums: shared(source.fileAlbums),
    };
  }

  function defaultCatalogItems() {
    if (runtime.defaultAppsCache) return runtime.defaultAppsCache;
    const catalog = window.InfinityDefaultCatalog;
    if (!catalog || typeof catalog !== "object") return [];
    const list = [];
    for (const kind of ["apps", "games"]) {
      if (!Array.isArray(catalog[kind])) continue;
      for (const raw of catalog[kind]) {
        const item = normalizeApp(raw, "builtin");
        if (item) list.push(item);
      }
    }
    runtime.defaultAppsCache = list;
    return list;
  }

  function normalizeApp(raw, source = "") {
    if (!raw || typeof raw !== "object") return null;
    const id = cleanText(raw.id, 100, "");
    const title = cleanText(raw.title, 80, "");
    if (!id || !title) return null;
    const html = typeof raw.html === "string" ? raw.html.slice(0, MAX_APP_HTML) : "";
    const kind = raw.kind === "game" ? "game" : "app";
    return {
      id,
      title,
      icon: cleanText(raw.icon, 60, kind === "game" ? "fa-gamepad" : "fa-window-maximize"),
      emoji: cleanText(raw.emoji, 8, ""),
      color: safeColor(raw.color, kind === "game" ? "#f0a33a" : "#7aa2ff"),
      description: cleanText(raw.description, 240, ""),
      kind,
      multiplayer: raw.multiplayer !== false,
      html,
      ownerId: cleanText(raw.ownerId, 100, ""),
      ownerName: cleanText(raw.ownerName, 48, ""),
      source: source || (raw.source === "shared" ? "shared" : raw.source === "custom" ? "custom" : "builtin"),
      createdAt: Number(raw.createdAt) || now(),
      updatedAt: Number(raw.updatedAt) || now(),
    };
  }

  function normalizeApps(raw) {
    const result = {};
    if (!raw || typeof raw !== "object") return result;
    for (const [id, item] of Object.entries(raw)) {
      const app = normalizeApp({ ...item, id }, item?.source === "shared" ? "shared" : "custom");
      if (app && app.html) result[app.id] = app;
      if (Object.keys(result).length >= 16) break;
    }
    return result;
  }

  function hubItems() {
    const items = defaultCatalogItems();
    for (const app of Object.values(state.apps || {})) items.push(app);
    const seen = new Set();
    return items.filter((item) => {
      if (!item || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  function profileMediaFor(peerId) {
    if (peerId === state.identity.id) return normalizeProfileMedia(state.identity.media);
    return normalizeProfileMedia(contactById(peerId)?.profileMedia);
  }

  function findOwnMediaAttachment(attachmentId) {
    return findProfileMediaAttachment(state.identity.id, attachmentId);
  }

  function findProfileMediaAttachment(peerId, attachmentId) {
    if (!attachmentId) return null;
    const media = profileMediaFor(peerId);
    if (media.cover?.id === attachmentId) return media.cover;
    const avatar = media.avatars.find((item) => item.id === attachmentId);
    if (avatar) return avatar;
    for (const albums of [media.photoAlbums, media.videoAlbums, media.musicAlbums, media.fileAlbums]) {
      for (const album of albums) {
        const item = album.items.find((entry) => entry.id === attachmentId);
        if (item) return item;
      }
    }
    return null;
  }

  function findProfileMediaAlbum(peerId, attachmentId) {
    if (!attachmentId) return null;
    const media = profileMediaFor(peerId);
    for (const albums of [media.photoAlbums, media.videoAlbums, media.musicAlbums, media.fileAlbums]) {
      for (const album of albums) {
        if (album.items.some((entry) => entry.id === attachmentId)) return album;
      }
    }
    return null;
  }

  function findMediaAlbum(media, albumId) {
    const source = normalizeProfileMedia(media);
    for (const albums of [source.photoAlbums, source.videoAlbums, source.musicAlbums, source.fileAlbums]) {
      const album = albums.find((entry) => entry.id === albumId);
      if (album) return album;
    }
    return null;
  }

  function normalizeBirthday(value) {
    const text = cleanText(value, 10, "");
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
  }

  function normalizeProfileFields(raw, fallback = {}) {
    const source = raw && typeof raw === "object" ? raw : {};
    const base = fallback && typeof fallback === "object" ? fallback : {};
    const fields = {};
    for (const [key, limit] of Object.entries(PROFILE_TEXT_FIELDS)) {
      fields[key] = cleanText(source[key], limit, base[key] || "");
    }
    return fields;
  }

  function defaultIdentity() {
    const id = uid("peer-");
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return {
      id,
      name: `Пользователь-${suffix}`,
      status: "на связи",
      bio: "",
      color: "#7aa2ff",
      emoji: "",
      avatar: null,
      activeAvatarId: "",
      city: "",
      birthday: "",
      occupation: "",
      interests: "",
      website: "",
      ...normalizeProfileFields({}),
      media: emptyProfileMedia(),
      createdAt: now(),
    };
  }

  function loadState() {
    const identity = defaultIdentity();
    const base = {
      version: 1,
      identity,
      settings: { ...DEFAULT_SETTINGS },
      contacts: {},
      conversations: {},
      chatFolders: [],
      bots: defaultBots(),
      feed: [],
      games: {},
      groups: {},
      groupDirectory: {},
      groupInvites: {},
      apps: {},
      lan: defaultLan(),
      ui: { activePage: "feed", activeChat: "", activeGame: "" },
    };
    let raw = null;
    try {
      const text = localStorage.getItem(STORAGE_KEY);
      if (text) raw = JSON.parse(text);
    } catch (error) {
      console.warn("infinity-social: could not read state", error);
    }
    if (!raw || typeof raw !== "object") return base;
    const loadedIdentity = raw.identity && typeof raw.identity === "object"
      ? {
          id: cleanText(raw.identity.id, 100, identity.id),
          name: cleanText(raw.identity.name, 48, identity.name),
          status: cleanText(raw.identity.status, 80, identity.status),
          bio: cleanText(raw.identity.bio, 600, ""),
          color: safeColor(raw.identity.color, identity.color),
          emoji: cleanText(raw.identity.emoji, 4, ""),
          avatar: normalizeAvatar(raw.identity.avatar),
          e2eePublic: raw.identity.e2eePublic && typeof raw.identity.e2eePublic === "object" ? raw.identity.e2eePublic : null,
          activeAvatarId: cleanText(raw.identity.activeAvatarId, 100, ""),
          city: cleanText(raw.identity.city, 60, ""),
          birthday: normalizeBirthday(raw.identity.birthday),
          occupation: cleanText(raw.identity.occupation, 80, ""),
          interests: cleanText(raw.identity.interests, 200, ""),
          website: cleanText(raw.identity.website, 160, ""),
          ...normalizeProfileFields(raw.identity),
          media: normalizeProfileMedia(raw.identity.media),
          createdAt: Number(raw.identity.createdAt) || now(),
        }
      : identity;
    const loadedSettings = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
    const settings = {
      chainVisible: loadedSettings.chainVisible !== false,
      chainDiscovery: loadedSettings.chainDiscovery !== false,
      chainChat: loadedSettings.chainChat !== false,
      relayChain: loadedSettings.relayChain !== false,
      chainDepth: clamp(Math.round(Number(loadedSettings.chainDepth) || DEFAULT_DEPTH), 1, MAX_DEPTH),
      iceServers: typeof loadedSettings.iceServers === "string" && loadedSettings.iceServers.trim()
        ? loadedSettings.iceServers.slice(0, 2000)
        : DEFAULT_ICE,
      screenFallback: loadedSettings.screenFallback !== false,
      mediaGlobalSearch: loadedSettings.mediaGlobalSearch === true,
      uiDesign: (Number(loadedSettings.uiDesignVersion) || 0) >= 2
        ? (loadedSettings.uiDesign === "iplay" ? "iplay" : "infinity")
        : "iplay",
      uiDesignVersion: 2,
      uiTheme: NEW_THEMES.has(loadedSettings.uiTheme) ? loadedSettings.uiTheme : "dark",
      uiAccent: Object.prototype.hasOwnProperty.call(NEW_ACCENTS, loadedSettings.uiAccent)
        ? loadedSettings.uiAccent
        : "coral",
      uiSounds: loadedSettings.uiSounds !== false,
      uiDockAutoHide: loadedSettings.uiDockAutoHide === true,
      uiDockOverlay: loadedSettings.uiDockAutoHide === true && loadedSettings.uiDockOverlay === true,
    };
    const contacts = {};
    if (raw.contacts && typeof raw.contacts === "object") {
      for (const [id, contact] of Object.entries(raw.contacts)) {
        if (!contact || typeof contact !== "object" || id === loadedIdentity.id) continue;
        if (contact.direct !== true && contact.chainVisible === false) continue;
        contacts[id] = {
          id,
          name: cleanText(contact.name, 48, "Друг"),
          status: cleanText(contact.status, 80, ""),
          bio: cleanText(contact.bio, 600, ""),
          color: safeColor(contact.color, colorFor(id)),
          emoji: cleanText(contact.emoji, 4, ""),
          avatar: normalizeAvatar(contact.avatar),
          e2eePublic: contact.e2eePublic && typeof contact.e2eePublic === "object" ? contact.e2eePublic : null,
          pendingE2eePublic: contact.pendingE2eePublic && typeof contact.pendingE2eePublic === "object" ? contact.pendingE2eePublic : null,
          keyWarning: contact.keyWarning === true,
          activeAvatarId: cleanText(contact.activeAvatarId, 100, ""),
          city: cleanText(contact.city, 60, ""),
          birthday: normalizeBirthday(contact.birthday),
          occupation: cleanText(contact.occupation, 80, ""),
          interests: cleanText(contact.interests, 200, ""),
          website: cleanText(contact.website, 160, ""),
          ...normalizeProfileFields(contact),
          profileMedia: normalizeProfileMedia(contact.profileMedia),
          direct: contact.direct === true,
          online: false,
          chainVisible: contact.chainVisible !== false,
          allowChainChat: contact.allowChainChat !== false,
          mediaSearch: contact.mediaSearch === true,
          hops: contact.direct === true ? 1 : clamp(Math.round(Number(contact.hops) || 2), 2, MAX_DEPTH),
          via: cleanText(contact.via, 100, ""),
          lastSeen: Number(contact.lastSeen) || 0,
          presenceSeenAt: Number(contact.presenceSeenAt) || 0,
          missedPresence: Math.max(0, Math.round(Number(contact.missedPresence) || 0)),
          addedAt: Number(contact.addedAt) || now(),
        };
      }
    }
    const bots = Array.isArray(raw.bots)
      ? raw.bots.map(normalizeBot).filter(Boolean).slice(0, 50)
      : defaultBots();
    const chatFolders = Array.isArray(raw.chatFolders)
      ? raw.chatFolders
          .filter((folder) => folder && typeof folder === "object" && folder.id)
          .slice(0, 40)
          .map((folder) => ({
            id: cleanText(folder.id, 100, uid("folder-")),
            name: cleanText(folder.name, 40, "Папка"),
          }))
      : [];
    const conversations = {};
    if (raw.conversations && typeof raw.conversations === "object") {
      for (const [id, conversation] of Object.entries(raw.conversations)) {
        if (!conversation || typeof conversation !== "object") continue;
        const messages = Array.isArray(conversation.messages)
          ? conversation.messages
              .filter((message) => message && typeof message.text === "string")
              .slice(-MAX_CONVERSATION)
              .map((message) => ({
                id: cleanText(message.id, 100, uid("msg-")),
                from: cleanText(message.from, 100, id),
                text: message.text.slice(0, MAX_MESSAGE),
                at: Number(message.at) || now(),
                mine: message.mine === true,
                delivered: message.delivered === true,
                kind: message.kind === "system" ? "system" : message.kind === "sticker" ? "sticker" : "chat",
                sticker: stickerById(message.sticker)?.id || "",
                replyTo: message.replyTo && typeof message.replyTo === "object"
                  ? {
                      id: cleanText(message.replyTo.id, 100, ""),
                      authorName: cleanText(message.replyTo.authorName, 48, ""),
                      text: cleanText(message.replyTo.text, 400, ""),
                    }
                  : null,
                // Keep the encryption flag across reloads. The envelope itself
                // is intentionally not restored: retrying a lost encrypted
                // message as plaintext would leak it to relay peers, so
                // flushUndelivered must skip it instead.
                encrypted: message.encrypted === true,
                e2ee: null,
                reactions: message.reactions && typeof message.reactions === "object"
                  ? Object.fromEntries(Object.entries(message.reactions)
                      .filter(([emoji, users]) => emoji.length <= 8 && Array.isArray(users))
                      .map(([emoji, users]) => [emoji, users.map(String).slice(0, 500)]))
                  : {},
                attachments: Array.isArray(message.attachments)
                  ? message.attachments
                      .filter((attachment) => attachment && typeof attachment === "object" && attachment.id)
                      .slice(0, 10)
                      .map((attachment) => ({
                        id: cleanText(attachment.id, 100, ""),
                        name: cleanText(attachment.name, 160, "файл"),
                        mime: cleanText(attachment.mime, 120, "application/octet-stream"),
                        size: Math.max(0, Number(attachment.size) || 0),
                        kind: ["image", "video", "audio", "file"].includes(attachment.kind) ? attachment.kind : "file",
                      }))
                  : [],
                editedAt: Number(message.editedAt) || 0,
                expiresAt: Number(message.expiresAt) || 0,
                forwardedFrom: cleanText(message.forwardedFrom, 48, ""),
                deleted: message.deleted === true,
                pinned: message.pinned === true,
              }))
          : [];
        conversations[id] = {
          messages,
          meta: {
            pinned: conversation.meta?.pinned === true,
            muted: conversation.meta?.muted === true,
            archived: conversation.meta?.archived === true,
            folder: cleanText(conversation.meta?.folder, 100, ""),
            autoBotId: cleanText(conversation.meta?.autoBotId, 100, ""),
            autoReply: conversation.meta?.autoReply === true,
          },
          unread: clamp(Math.round(Number(conversation.unread) || 0), 0, 9999),
          lastAt: Number(conversation.lastAt) || (messages.length ? messages[messages.length - 1].at : 0),
          peer: conversation.peer && typeof conversation.peer === "object"
            ? {
                id: cleanText(conversation.peer.id, 100, id),
                name: cleanText(conversation.peer.name, 48, "Друг"),
                status: cleanText(conversation.peer.status, 80, ""),
                color: safeColor(conversation.peer.color, colorFor(id)),
                emoji: cleanText(conversation.peer.emoji, 4, ""),
                avatar: normalizeAvatar(conversation.peer.avatar),
                city: cleanText(conversation.peer.city, 60, ""),
                birthday: normalizeBirthday(conversation.peer.birthday),
                occupation: cleanText(conversation.peer.occupation, 80, ""),
                interests: cleanText(conversation.peer.interests, 200, ""),
                website: cleanText(conversation.peer.website, 160, ""),
                ...normalizeProfileFields(conversation.peer),
                direct: conversation.peer.direct === true,
                hops: clamp(Math.round(Number(conversation.peer.hops) || 2), 2, MAX_DEPTH),
                chainVisible: conversation.peer.chainVisible !== false,
                allowChainChat: conversation.peer.allowChainChat !== false,
                online: false,
                bot: conversation.peer.bot === true,
              }
            : null,
        };
      }
    }
    const feed = Array.isArray(raw.feed)
      ? raw.feed
          .filter((post) => post && typeof post.text === "string" && typeof post.id === "string")
          .slice(0, MAX_FEED)
          .map((post) => ({
            id: cleanText(post.id, 100, uid("post-")),
            authorId: cleanText(post.authorId, 100, ""),
            authorName: cleanText(post.authorName, 48, "Друг"),
            authorColor: safeColor(post.authorColor, colorFor(post.authorId || post.id)),
            authorEmoji: cleanText(post.authorEmoji, 4, ""),
            text: post.text.slice(0, MAX_POST),
            sticker: stickerById(post.sticker)?.id || "",
            at: Number(post.at) || now(),
            chainVisible: post.chainVisible !== false,
            viaChain: post.viaChain === true,
            relayedBy: cleanText(post.relayedBy, 100, ""),
            liked: post.liked === true,
            attachments: Array.isArray(post.attachments)
              ? post.attachments.map(normalizeFeedAttachment).filter(Boolean).slice(0, 6)
              : [],
          }))
      : [];
    const games = {};
    if (raw.games && typeof raw.games === "object") {
      for (const [id, game] of Object.entries(raw.games)) {
        if (!game || typeof game !== "object") continue;
        const safeGame = normalizeGame({ ...game, id });
        if (safeGame) games[id] = safeGame;
      }
    }
    return {
      version: 1,
      identity: loadedIdentity,
      settings,
      contacts,
      conversations,
      chatFolders,
      bots,
      feed,
      games,
      apps: normalizeApps(raw.apps),
      groups: normalizeGroups(raw.groups),
      groupDirectory: normalizeGroupDirectory(raw.groupDirectory),
      groupInvites: normalizeGroupInvites(raw.groupInvites),
      lan: normalizeLan(raw.lan),
      ui: raw.ui && typeof raw.ui === "object"
        ? {
            activePage: validPage(raw.ui.activePage) ? raw.ui.activePage : "feed",
            activeChat: cleanText(raw.ui.activeChat, 100, ""),
            activeGame: cleanText(raw.ui.activeGame, 100, ""),
          }
        : base.ui,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                               */
  /* ------------------------------------------------------------------ */

  function applyAppearance(themeValue, accentValue, fontValue) {
    const requested = String(themeValue || "").toLowerCase();
    document.body.classList.toggle("light", requested === "light");
    document.documentElement.style.colorScheme = requested === "light" ? "light" : "dark";
    if (isHexColor(accentValue)) {
      const color = safeColor(accentValue, "#7aa2ff");
      for (const target of [document.documentElement, document.body]) {
        target.style.setProperty("--accent", color);
        target.style.setProperty("--accent2", shade(color, -24));
        target.style.setProperty("--accent-glow", rgba(color, 0.25));
        target.style.setProperty("--accent-light", rgba(color, 0.14));
        target.style.setProperty("--link", shade(color, 20));
      }
    }
    const font = typeof fontValue === "string" ? fontValue : "";
    if (font.trim()) {
      const safeFont = font.replace(/[;{}<>]/g, "").slice(0, 160);
      document.documentElement.style.setProperty("--dc-font", safeFont);
      document.body.style.fontFamily = safeFont;
    }
  }

  function applyUiDesign(value) {
    const design = value === "iplay" || value === "stellar" || value === "new" ? "iplay" : "infinity";
    document.body.classList.toggle("ui-iplay", design === "iplay");
    document.body.dataset.uiDesign = design;
    $$('input[name="ui-design"]').forEach((input) => {
      input.checked = input.value === design;
    });
  }

  function resolveNewTheme(value) {
    const theme = NEW_THEMES.has(value) ? value : "dark";
    if (theme === "system") return NEW_SYSTEM_LIGHT?.matches ? "light" : "dark";
    return theme;
  }

  function newAccentColors(accentValue, resolvedTheme) {
    if (isHexColor(accentValue)) {
      const custom = safeColor(accentValue, "#FF7A66");
      return [custom, resolvedTheme === "light" ? shade(custom, -28) : shade(custom, 34)];
    }
    const preset = NEW_ACCENTS[accentValue] || NEW_ACCENTS.coral;
    return resolvedTheme === "light" ? preset.light : preset.dark;
  }

  function renderNewAccentOptions() {
    const container = $("#new-accent-options");
    if (!container || container.dataset.ready === "1") return;
    container.innerHTML = Object.entries(NEW_ACCENTS).map(([id, preset]) => {
      const [primary, secondary] = preset.dark;
      return `<button type="button" class="dc-new-accent-option" data-new-accent="${id}" title="${preset.name}" aria-label="${preset.name}" style="--sw1:${primary};--sw2:${secondary}"><i class="fas fa-check" aria-hidden="true"></i></button>`;
    }).join("");
    container.dataset.ready = "1";
  }

  function syncNewAppearanceControls(themeValue, accentValue) {
    renderNewAccentOptions();
    const panel = $("#new-appearance");
    if (panel) panel.hidden = !document.body.classList.contains("ui-iplay");
    const theme = NEW_THEMES.has(themeValue) ? themeValue : state.settings.uiTheme;
    const accent = typeof accentValue === "string" ? accentValue : state.settings.uiAccent;
    $$(".dc-new-theme-option[data-new-theme]").forEach((button) => {
      const active = button.dataset.newTheme === theme;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    $$(".dc-new-accent-option[data-new-accent]").forEach((button) => {
      const active = button.dataset.newAccent === accent;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function applyNewAppearance(themeValue, accentValue) {
    const theme = NEW_THEMES.has(themeValue) ? themeValue : "dark";
    const resolved = resolveNewTheme(theme);
    const [accent, accent2] = newAccentColors(accentValue, resolved);
    document.body.classList.toggle("light", resolved === "light");
    document.documentElement.style.colorScheme = resolved;
    for (const target of [document.documentElement, document.body]) {
      target.style.setProperty("--new-accent", accent);
      target.style.setProperty("--new-accent-2", accent2);
      target.style.setProperty("--accent", accent);
      target.style.setProperty("--accent2", accent2);
      target.style.setProperty("--accent-glow", rgba(accent, resolved === "light" ? 0.16 : 0.25));
      target.style.setProperty("--accent-light", rgba(accent, resolved === "light" ? 0.09 : 0.14));
      target.style.setProperty("--link", accent2);
    }
    document.body.dataset.newTheme = theme;
    document.body.dataset.newAccent = isHexColor(accentValue) ? "" : (NEW_ACCENTS[accentValue] ? accentValue : "coral");
    syncNewAppearanceControls(theme, isHexColor(accentValue) ? "" : (NEW_ACCENTS[accentValue] ? accentValue : "coral"));
    applyDockAutoHide();
  }

  function clearNewAppearance() {
    for (const target of [document.documentElement, document.body]) {
      for (const prop of ["--new-accent", "--new-accent-2", "--accent", "--accent2", "--accent-glow", "--accent-light", "--link"]) {
        target.style.removeProperty(prop);
      }
    }
    document.body.classList.remove("light");
    document.documentElement.style.colorScheme = "dark";
    document.body.removeAttribute("data-new-theme");
    document.body.removeAttribute("data-new-accent");
    syncNewAppearanceControls();
    applyDockAutoHide();
  }

  let dockHideTimer = null;

  function applyDockAutoHide(reveal = false) {
    const enabled = document.body.classList.contains("ui-iplay") && state.settings.uiDockAutoHide === true;
    const overlay = enabled && state.settings.uiDockOverlay === true;
    document.body.classList.toggle("dock-autohide", enabled);
    document.body.classList.toggle("dock-overlay", overlay);
    const dock = $("#new-dock");
    if (!dock) return;
    if (!enabled) {
      dock.classList.add("is-visible");
      return;
    }
    if (reveal) {
      dock.classList.add("is-visible");
      clearTimeout(dockHideTimer);
      dockHideTimer = setTimeout(() => {
        if (!dock.matches(":hover") && !dock.contains(document.activeElement)) dock.classList.remove("is-visible");
      }, 1800);
      return;
    }
    if (!dock.matches(":hover") && !dock.contains(document.activeElement)) {
      dock.classList.remove("is-visible");
    }
  }

  function syncDockSettingsControls() {
    const autoHide = $("#new-dock-autohide");
    const overlay = $("#new-dock-overlay");
    if (autoHide) autoHide.checked = state.settings.uiDockAutoHide === true;
    if (overlay) {
      const enabled = state.settings.uiDockAutoHide === true;
      overlay.disabled = !enabled;
      overlay.checked = enabled && state.settings.uiDockOverlay === true;
      overlay.closest(".dc-new-sound-row")?.classList.toggle("is-disabled", !enabled);
    }
  }

  function revealDock() {
    if (!document.body.classList.contains("dock-autohide")) return;
    const dock = $("#new-dock");
    if (!dock) return;
    clearTimeout(dockHideTimer);
    dock.classList.add("is-visible");
  }

  function scheduleDockHide() {
    if (!document.body.classList.contains("dock-autohide")) return;
    const dock = $("#new-dock");
    if (!dock || dock.matches(":hover") || dock.contains(document.activeElement)) return;
    clearTimeout(dockHideTimer);
    dockHideTimer = setTimeout(() => {
      if (!dock.matches(":hover") && !dock.contains(document.activeElement)) dock.classList.remove("is-visible");
    }, 700);
  }

  function playMenuSound() {
    if (!document.body.classList.contains("ui-iplay") || state.settings.uiSounds === false) return;
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowMs - lastMenuSoundAt < 45) return;
    lastMenuSoundAt = nowMs;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      if (!menuAudioContext || menuAudioContext.state === "closed") menuAudioContext = new AudioCtor();
      const ctx = menuAudioContext;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, now);
      oscillator.frequency.exponentialRampToValueAtTime(540, now + 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.03, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.08);
      oscillator.addEventListener("ended", () => {
        try {
          oscillator.disconnect();
          gain.disconnect();
        } catch { /* ignore */ }
      });
    } catch { /* sound is optional */ }
  }

  function applyQueryTheme() {
    const designParam = params.get("design");
    const design = designParam === "iplay" || designParam === "stellar" || designParam === "new" || designParam === "infinity"
      ? designParam
      : state.settings.uiDesign;
    applyUiDesign(design);
    if (document.body.classList.contains("ui-iplay")) {
      const themeParam = params.get("theme");
      const accentParam = params.get("accent");
      const theme = NEW_THEMES.has(themeParam) ? themeParam : state.settings.uiTheme;
      const accent = isHexColor(accentParam) || Object.prototype.hasOwnProperty.call(NEW_ACCENTS, accentParam)
        ? accentParam
        : state.settings.uiAccent;
      applyNewAppearance(theme, accent);
    } else {
      clearNewAppearance();
      applyAppearance(params.get("theme"), params.get("accent"), params.get("font"));
      syncNewAppearanceControls();
    }
  }

  /* ------------------------------------------------------------------ */
  /* DOM references                                                      */
  /* ------------------------------------------------------------------ */

  const dom = {
    main: $("#dc-main"),
    toolbar: $("#dc-toolbar"),
    nav: $("#dc-nav"),
    netStatus: $("#net-status"),
    netStatusText: $("#net-status-text"),
    profileChip: $("#profile-quick"),
    profilePage: $("#profile-page"),
    globalSearchInput: $("#global-search-input"),
    globalSearchTabs: $("#global-search-tabs"),
    globalSearchResults: $("#global-search-results"),
    appHubGrid: $("#app-hub-grid"),
    appHubSearch: $("#app-hub-search"),
    appHubTabs: $("#app-hub-tabs"),
    appCreateBtn: $("#app-create-btn"),
    appCreateGameBtn: $("#app-create-game-btn"),
    profileChipAvatar: $("#profile-chip-avatar"),
    profileChipName: $("#profile-chip-name"),
    profileChipStatus: $("#profile-chip-status"),
    feedList: $("#feed-list"),
    feedFilters: $("#feed-filters"),
    feedAuthorChip: $("#feed-author-chip"),
    composerAvatar: $("#composer-avatar"),
    feedInput: $("#feed-input"),
    feedCount: $("#feed-count"),
    feedSend: $("#feed-send"),
    feedFile: $("#feed-file"),
    feedAttach: $("#feed-attach"),
    feedAttachCount: $("#feed-attach-count"),
    feedPreview: $("#feed-preview"),
    feedEmoji: $("#feed-emoji"),
    feedEmojiPanel: $("#feed-emoji-panel"),
    feedSticker: $("#feed-sticker"),
    feedStickerPanel: $("#feed-sticker-panel"),
    feedSideNetwork: $("#side-network-state"),
    sideAvatar: $("#side-avatar"),
    sideName: $("#side-name"),
    sideStatus: $("#side-status"),
    sideBio: $("#side-bio"),
    sideMeta: $("#side-meta"),
    sideFriends: $("#side-friends"),
    sideChain: $("#side-chain"),
    sideOnline: $("#side-online"),
    sidePrivacy: $("#side-privacy-summary"),
    friendsList: $("#friends-direct-list"),
    friendsCount: $("#friends-direct-count"),
    chainList: $("#friends-chain-list"),
    chainCount: $("#friends-chain-count"),
    chainSection: $("#friends-chain-section"),
    friendsSearch: $("#friends-search"),
    friendsEmpty: $("#friends-empty"),
    pending: $("#friends-pending"),
    dropzone: $("#friends-dropzone"),
    signalFile: $("#signal-file"),
    convList: $("#conv-list"),
    convFilters: $("#conv-filters"),
    convFolders: $("#conv-folders"),
    convNewFolder: $("#conv-new-folder"),
    convNewRoom: $("#conv-new-room"),
    convNewChat: $("#conv-new-chat"),
    messagesBots: $("#messages-bots"),
    convSearch: $("#conv-search"),
    messenger: $("#dc-messenger"),
    chatArea: $("#chat-area"),
    chatBack: $("#chat-back"),
    chatEmpty: $("#chat-empty"),
    chatActive: $("#chat-active"),
    chatAvatar: $("#chat-avatar"),
    chatName: $("#chat-name"),
    chatStatus: $("#chat-status"),
    chatMessages: $("#chat-messages"),
    chatInput: $("#chat-input"),
    chatSend: $("#chat-send"),
    chatAttach: $("#chat-attach"),
    chatFile: $("#chat-file"),
    chatVoice: $("#chat-voice"),
    chatTtl: $("#chat-ttl"),
    chatTtlLabel: $("#chat-ttl-label"),
    chatEmoji: $("#chat-emoji"),
    chatEmojiPanel: $("#chat-emoji-panel"),
    chatSticker: $("#chat-sticker"),
    chatStickerPanel: $("#chat-sticker-panel"),
    chatCallAudio: $("#chat-call-audio"),
    chatCallVideo: $("#chat-call-video"),
    chatCallScreen: $("#chat-call-screen"),
    chatAutoBot: $("#chat-auto-bot"),
    chatGame: $("#chat-game"),
    callOverlay: $("#call-overlay"),
    callRemoteVideo: $("#call-remote-video"),
    callRemoteAudio: $("#call-remote-audio"),
    callPlaceholder: $("#call-placeholder"),
    callPeerAvatar: $("#call-peer-avatar"),
    callPeerName: $("#call-peer-name"),
    callMediaLabel: $("#call-media-label"),
    callLocalVideo: $("#call-local-video"),
    callStatus: $("#call-status"),
    callDuration: $("#call-duration"),
    callMic: $("#call-mic"),
    callCam: $("#call-cam"),
    callUnmute: $("#call-unmute"),
    callEnd: $("#call-end"),
    groupCallBtn: $("#group-call-btn"),
    groupVideoCallBtn: $("#group-video-call-btn"),
    gcallOverlay: $("#gcall-overlay"),
    gcallTitle: $("#gcall-title"),
    gcallStatus: $("#gcall-status"),
    gcallParticipants: $("#gcall-participants"),
    gcallAudio: $("#gcall-audio"),
    gcallMic: $("#gcall-mic"),
    gcallCam: $("#gcall-cam"),
    gcallEnd: $("#gcall-end"),
    chatTyping: $("#chat-typing"),
    chatRoute: $("#chat-route"),
    roomView: $("#room-view"),
    roomBack: $("#room-back"),
    roomAvatar: $("#room-avatar"),
    roomName: $("#room-name"),
    roomSubtitle: $("#room-subtitle"),
    roomChannelList: $("#room-channel-list"),
    roomUserAvatar: $("#room-user-avatar"),
    roomUserName: $("#room-user-name"),
    roomSettings: $("#room-settings"),
    roomAddText: $("#room-add-text"),
    roomAddVoice: $("#room-add-voice"),
    roomBots: $("#room-bots"),
    roomInvite: $("#room-invite"),
    roomMembersToggle: $("#room-members-toggle"),
    roomMemberPanel: $("#room-member-panel"),
    roomMemberList: $("#room-member-list"),
    roomMemberCount: $("#room-member-count"),
    roomChannelSymbol: $("#room-channel-symbol"),
    roomChannelTitle: $("#room-channel-title"),
    roomChannelTopic: $("#room-channel-topic"),
    roomSearch: $("#room-search"),
    roomChannelSettings: $("#room-channel-settings"),
    roomTextPanel: $("#room-text-panel"),
    roomPinned: $("#room-pinned"),
    roomTyping: $("#room-typing"),
    roomReply: $("#room-reply"),
    roomReplyAuthor: $("#room-reply-author"),
    roomReplyText: $("#room-reply-text"),
    roomReplyClose: $("#room-reply-close"),
    roomMessages: $("#room-messages"),
    roomInput: $("#room-input"),
    roomSend: $("#room-send"),
    roomAttach: $("#room-attach"),
    roomFile: $("#room-file"),
    roomEmoji: $("#room-emoji"),
    roomEmojiPanel: $("#room-emoji-panel"),
    roomSticker: $("#room-sticker"),
    roomStickerPanel: $("#room-sticker-panel"),
    roomVoicePanel: $("#room-voice-panel"),
    chatReplyBar: $("#chat-reply-bar"),
    chatReplyAuthor: $("#chat-reply-author"),
    chatReplyText: $("#chat-reply-text"),
    chatReplyClose: $("#chat-reply-close"),
    gameFriends: $("#game-friend-list"),
    gameSearch: $("#game-friend-search"),
    gameBoard: $("#tic-board"),
    gameStatus: $("#game-status"),
    gameTitle: $("#game-title"),
    gameTypeLabel: $("#game-type-label"),
    gameOpponentAvatar: $("#game-opponent-avatar"),
    gameOpponentName: $("#game-opponent-name"),
    gameOpponentRoute: $("#game-opponent-route"),
    gameScores: $("#game-scores"),
    gameHistory: $("#game-history-list"),
    gameReset: $("#game-reset"),
    gameLeave: $("#game-leave"),
    gameTypeList: $("#game-type-list"),
    gameStage: $("#game-stage"),
    gameChatShortcut: $("#game-chat-shortcut"),
    gameChat: $("#game-chat"),
    gameChatName: $("#game-chat-name"),
    gameChatPreview: $("#game-chat-preview"),
    gameChatMessages: $("#game-chat-messages"),
    gameChatInput: $("#game-chat-input"),
    gameChatForm: $("#game-chat-form"),
    gameChatToggle: $("#game-chat-toggle"),
    gameChatOpen: $("#game-chat-open"),
    gameChatUnread: $("#game-chat-unread"),
    ticWrap: $("#tic-wrap"),
    rpsWrap: $("#rps-wrap"),
    rpsResult: $("#rps-result"),
    lanUnavailable: $("#lan-unavailable"),
    lanUnavailableText: $("#lan-unavailable-text"),
    lanCreate: $("#lan-create"),
    lanCreateName: $("#lan-create-name"),
    lanCreateSupernode: $("#lan-create-supernode"),
    lanCreateMtu: $("#lan-create-mtu"),
    lanCreateBtn: $("#lan-create-btn"),
    lanForceStop: $("#lan-force-stop"),
    lanActive: $("#lan-active"),
    lanNetworkName: $("#lan-network-name"),
    lanRole: $("#lan-role-label"),
    lanStatusText: $("#lan-status-text"),
    lanIp: $("#lan-ip"),
    lanInterface: $("#lan-interface"),
    lanSupernode: $("#lan-supernode"),
    lanHost: $("#lan-host"),
    lanMemberCount: $("#lan-member-count"),
    lanMode: $("#lan-mode"),
    lanCopyIp: $("#lan-copy-ip"),
    lanStop: $("#lan-stop"),
    lanRestart: $("#lan-restart"),
    lanHostArea: $("#lan-host-area"),
    lanGuestArea: $("#lan-guest-area"),
    lanFriends: $("#lan-friends"),
    lanMembers: $("#lan-members"),
    lanPending: $("#lan-pending"),
    lanPendingInvites: $("#lan-pending-invites"),
    navFriendsBadge: $("#nav-friends-badge"),
    navMessagesBadge: $("#nav-messages-badge"),
    navGroupsBadge: $("#nav-groups-badge"),
    groupsListView: $("#groups-list-view"),
    groupDetailView: $("#group-detail-view"),
    groupPublicSection: $("#group-public-section"),
    groupPublicList: $("#group-public-list"),
    groupList: $("#group-list"),
    groupCreateBtn: $("#group-create-btn"),
    groupJoinCodeBtn: $("#group-join-code-btn"),
    groupBack: $("#group-back"),
    groupCover: $("#group-cover"),
    groupAvatar: $("#group-avatar"),
    groupTypeBadge: $("#group-type-badge"),
    groupRoleBadge: $("#group-role-badge"),
    groupName: $("#group-name"),
    groupDescription: $("#group-description"),
    groupOwnerName: $("#group-owner-name"),
    groupMemberCount: $("#group-member-count"),
    groupInviteBtn: $("#group-invite-btn"),
    groupLeaveBtn: $("#group-leave-btn"),
    groupPending: $("#group-pending"),
    groupPendingText: $("#group-pending-text"),
    groupPendingAccept: $("#group-pending-accept"),
    groupPendingDecline: $("#group-pending-decline"),
    groupNormal: $("#group-normal"),
    groupTabs: $("#group-tabs"),
    groupPostComposer: $("#group-post-composer"),
    groupPostInput: $("#group-post-input"),
    groupPostSend: $("#group-post-send"),
    groupPostHint: $("#group-post-hint"),
    groupPostCount: $("#group-post-count"),
    groupPostAttachCount: $("#group-post-attach-count"),
    groupPostsList: $("#group-posts-list"),
    groupChatMessages: $("#group-chat-messages"),
    groupChatInput: $("#group-chat-input"),
    groupChatSend: $("#group-chat-send"),
    groupChatReply: $("#group-chat-reply"),
    groupChatReplyAuthor: $("#group-chat-reply-author"),
    groupChatReplyText: $("#group-chat-reply-text"),
    groupChatReplyClose: $("#group-chat-reply-close"),
    groupRequestsTab: $("#group-requests-tab"),
    groupRequestsList: $("#group-requests-list"),
    groupMembersList: $("#group-members-list"),
    groupActivityList: $("#group-activity-list"),
    groupArticleTitle: $("#group-article-title"),
    groupArticleText: $("#group-article-text"),
    groupArticleSend: $("#group-article-send"),
    groupArticlesList: $("#group-articles-list"),
    groupThreadTitle: $("#group-thread-title"),
    groupThreadText: $("#group-thread-text"),
    groupThreadCreate: $("#group-thread-create"),
    groupForumList: $("#group-forum-list"),
    groupForumThread: $("#group-forum-thread"),
    groupForumBack: $("#group-forum-back"),
    groupForumTitle: $("#group-forum-title"),
    groupForumReplies: $("#group-forum-replies"),
    groupForumReplyInput: $("#group-forum-reply-input"),
    groupForumReplySend: $("#group-forum-reply-send"),
    groupInviteCode: $("#group-invite-code"),
    groupCopyCode: $("#group-copy-code"),
    groupPollBtn: $("#group-poll-btn"),
    groupPostAttach: $("#group-post-attach"),
    groupPostAttachBtn: $("#group-post-attach-btn"),
    groupPostPreview: $("#group-post-preview"),
    groupPostEmoji: $("#group-post-emoji"),
    groupPostEmojiPanel: $("#group-post-emoji-panel"),
    groupPostSticker: $("#group-post-sticker"),
    groupPostStickerPanel: $("#group-post-sticker-panel"),
    groupChatAttach: $("#group-chat-attach"),
    groupChatFile: $("#group-chat-file"),
    groupChatEmoji: $("#group-chat-emoji"),
    groupChatEmojiPanel: $("#group-chat-emoji-panel"),
    groupChatSticker: $("#group-chat-sticker"),
    groupChatStickerPanel: $("#group-chat-sticker-panel"),
    groupAlbumName: $("#group-album-name"),
    groupAlbumCreate: $("#group-album-create"),
    groupAlbumsList: $("#group-albums-list"),
    groupAlbumView: $("#group-album-view"),
    groupAlbumBack: $("#group-album-back"),
    groupAlbumTitle: $("#group-album-title"),
    groupAlbumUpload: $("#group-album-upload"),
    groupAlbumFile: $("#group-album-file"),
    groupAlbumPhotos: $("#group-album-photos"),
    groupSettingsOwner: $("#group-settings-owner"),
    groupSettingsName: $("#group-settings-name"),
    groupSettingsDescription: $("#group-settings-description"),
    groupSettingsColor: $("#group-settings-color"),
    groupSettingsPublic: $("#group-settings-public"),
    groupSettingsSave: $("#group-settings-save"),
    groupMediaSettings: $("#group-media-settings"),
    groupAvatarPreview: $("#group-avatar-preview"),
    groupAvatarUpload: $("#group-avatar-upload"),
    groupAvatarFile: $("#group-avatar-file"),
    groupCoverPreview: $("#group-cover-preview"),
    groupCoverUpload: $("#group-cover-upload"),
    groupCoverFile: $("#group-cover-file"),
    groupBanCard: $("#group-ban-card"),
    groupBanList: $("#group-ban-list"),
    groupInviteList: $("#group-invite-list"),
    groupDangerText: $("#group-danger-text"),
    groupDangerBtn: $("#group-danger-btn"),
    settingsAvatar: $("#settings-avatar"),
    profileCoverUpload: $("#profile-cover-upload"),
    profileCoverRemove: $("#profile-cover-remove"),
    profileCoverFile: $("#profile-cover-file"),
    profileCoverPreview: $("#profile-cover-preview"),
    profileAvatarsAdd: $("#profile-avatars-add"),
    profileAvatarsFile: $("#profile-avatars-file"),
    profileAvatarsList: $("#profile-avatars-list"),
    profilePhotoAlbums: $("#profile-photo-albums"),
    profileVideoAlbums: $("#profile-video-albums"),
    profileMusicAlbums: $("#profile-music-albums"),
    profileFileAlbums: $("#profile-file-albums"),
    profileMediaCard: $("#profile-media-card"),
    profileGlobalSearch: $("#profile-global-search"),
    settingsAvatarUpload: $("#settings-avatar-upload"),
    settingsAvatarRemove: $("#settings-avatar-remove"),
    setAvatarFile: $("#set-avatar-file"),
    profileCompleteness: $("#profile-completeness"),
    setName: $("#set-name"),
    setStatus: $("#set-status"),
    setBio: $("#set-bio"),
    setCity: $("#set-city"),
    setBirthday: $("#set-birthday"),
    setOccupation: $("#set-occupation"),
    setInterests: $("#set-interests"),
    setWebsite: $("#set-website"),
    setColor: $("#set-color"),
    setEmoji: $("#set-emoji"),
    setFirstName: $("#set-first-name"),
    setLastName: $("#set-last-name"),
    setNickname: $("#set-nickname"),
    setGender: $("#set-gender"),
    setCountry: $("#set-country"),
    setLanguages: $("#set-languages"),
    setEducation: $("#set-education"),
    setCompany: $("#set-company"),
    setRelationship: $("#set-relationship"),
    setMusic: $("#set-music"),
    setMovies: $("#set-movies"),
    setBooks: $("#set-books"),
    setGames: $("#set-games"),
    setSkills: $("#set-skills"),
    setTelegram: $("#set-telegram"),
    setGithub: $("#set-github"),
    setMatrix: $("#set-matrix"),
    profileAgentStatus: $("#profile-agent-status"),
    profileAgentSync: $("#profile-agent-sync"),
    chainVisible: $("#set-chain-visible"),
    chainDiscovery: $("#set-chain-discovery"),
    chainChat: $("#set-chain-chat"),
    relayChain: $("#set-relay-chain"),
    chainDepth: $("#set-chain-depth"),
    iceServers: $("#set-ice"),
    screenFallback: $("#set-screen-fallback"),
    iceTest: $("#ice-test"),
    iceTestResult: $("#ice-test-result"),
    mediaTest: $("#media-test"),
    mediaTestResult: $("#media-test-result"),
    callLogOpen: $("#call-log-open"),
    nodeId: $("#node-id"),
    nodeFingerprint: $("#node-fingerprint"),
    nodeFriends: $("#node-friends"),
    nodeChain: $("#node-chain"),
    nodeLinks: $("#node-links"),
    backupFile: $("#backup-file"),
    modalRoot: $("#modal-root"),
    toastRoot: $("#toast-root"),
  };

  /* ------------------------------------------------------------------ */
  /* Contacts and conversations                                          */
  /* ------------------------------------------------------------------ */

  function e2eeApi() {
    return window.InfinitySocialE2EE || null;
  }

  async function ensureLocalE2EE() {
    const api = e2eeApi();
    if (!api) return null;
    try {
      const identity = await api.ensureIdentity(`infinity-social-e2ee-${state.identity.id}`, window.crypto);
      const previousPublic = state.identity.e2eePublic;
      runtime.e2eeIdentity = identity;
      runtime.e2eeReady = true;
      state.identity.e2eePublic = api.publicBundle(identity);
      if (JSON.stringify(previousPublic || null) !== JSON.stringify(state.identity.e2eePublic)) {
        saveStateSoon();
        schedulePresence(180);
      }
      return identity;
    } catch (error) {
      console.warn("infinity-social: E2EE identity unavailable", error?.code || error?.message || error);
      runtime.e2eeIdentity = null;
      runtime.e2eeReady = false;
      return null;
    }
  }

  function e2eePublicFor(peerId) {
    if (peerId === state.identity.id) return state.identity.e2eePublic || null;
    return contactById(peerId)?.e2eePublic || null;
  }

  async function encryptDirectForPeer(peerId, text) {
    const api = e2eeApi();
    if (api && !runtime.e2eeIdentity) await ensureLocalE2EE();
    const publicBundle = e2eePublicFor(peerId);
    if (!api || !runtime.e2eeIdentity || !publicBundle) return null;
    try {
      return await api.encryptDirectText({
        identity: runtime.e2eeIdentity,
        recipientPublic: publicBundle,
        from: state.identity.id,
        to: peerId,
        text,
      });
    } catch (error) {
      console.warn("infinity-social: direct E2EE failed", error?.code || error?.message || error);
      return null;
    }
  }

  async function decryptDirectFromPeer(peerId, envelope) {
    const api = e2eeApi();
    const publicBundle = e2eePublicFor(peerId);
    if (!api || !runtime.e2eeIdentity || !envelope) return null;
    try {
      const result = await api.decryptDirectText({
        identity: runtime.e2eeIdentity,
        envelope,
        senderPublic: publicBundle || undefined,
        expectedFrom: peerId,
        expectedTo: state.identity.id,
      });
      return result?.text || null;
    } catch (error) {
      console.warn("infinity-social: direct E2EE decrypt failed", error?.code || error?.message || error);
      return null;
    }
  }

  function publicProfile(extra = {}) {
    return {
      id: state.identity.id,
      name: state.identity.name,
      status: state.identity.status,
      bio: state.identity.bio,
      color: state.identity.color,
      emoji: state.identity.emoji,
      avatar: state.identity.avatar,
      e2eePublic: state.identity.e2eePublic || null,
      city: state.identity.city,
      birthday: state.identity.birthday,
      occupation: state.identity.occupation,
      interests: state.identity.interests,
      website: state.identity.website,
      ...normalizeProfileFields(state.identity),
      activeAvatarId: state.identity.activeAvatarId || "",
      hasAvatar: Boolean(state.identity.avatar),
      chainVisible: state.settings.chainVisible,
      chainChat: state.settings.chainChat,
      chainDiscovery: state.settings.chainDiscovery,
      mediaSearch: state.settings.mediaGlobalSearch === true,
      ...extra,
    };
  }

  function contactById(id) {
    return state.contacts[id] || null;
  }

  function contactList() {
    return Object.values(state.contacts).filter(Boolean);
  }

  function visibleChainContacts() {
    if (!state.settings.chainDiscovery) return [];
    return contactList()
      .filter((contact) => !contact.direct && contact.chainVisible && contact.hops <= state.settings.chainDepth)
      .sort((first, second) => {
        const onlineDelta = Number(isOnline(second)) - Number(isOnline(first));
        if (onlineDelta !== 0) return onlineDelta;
        return first.hops - second.hops || first.name.localeCompare(second.name);
      });
  }

  function directContacts() {
    return contactList()
      .filter((contact) => contact.direct)
      .sort((first, second) => {
        const onlineDelta = Number(isOnline(second)) - Number(isOnline(first));
        if (onlineDelta !== 0) return onlineDelta;
        return first.name.localeCompare(second.name);
      });
  }

  function isOnline(contact) {
    if (!contact) return false;
    if (contact.direct) {
      const link = runtime.links.get(contact.id);
      return Boolean(link && link.channel?.readyState === "open");
    }
    if (!contact.online) return false;
    return now() - (contact.presenceSeenAt || contact.lastSeen || 0) < CHAIN_STALE_MS;
  }

  function isReconnecting(contact) {
    if (!contact || !contact.direct) return false;
    if (runtime.autoReconnectPeers.has(contact.id)) return true;
    const link = runtime.links.get(contact.id);
    return Boolean(link && link.reconnecting && !link.closed);
  }

  function presenceLabel(contact) {
    if (!contact) return "не в сети";
    if (isReconnecting(contact)) return "переподключение…";
    if (isOnline(contact)) return "в сети";
    if (contact.lastSeen) return `был(а) ${relative(contact.lastSeen)}`;
    return "не в сети";
  }

  function e2eeKeySignature(bundle) {
    if (!bundle || typeof bundle !== "object") return "";
    return [
      bundle.fingerprint || "",
      bundle.ecdh?.x || "",
      bundle.ecdh?.y || "",
      bundle.ecdsa?.x || "",
      bundle.ecdsa?.y || "",
    ].join("|");
  }

  function upsertContact(profile, meta = {}) {
    if (!profile || typeof profile !== "object") return null;
    const id = cleanText(profile.id, 100, "");
    if (id === "" || id === state.identity.id) return null;
    const existing = state.contacts[id] || null;
    const direct = meta.direct === true || existing?.direct === true;
    const chainVisible = profile.chainVisible !== false;
    if (!direct && !chainVisible) {
      if (existing && !existing.direct) delete state.contacts[id];
      return null;
    }
    const hops = direct
      ? 1
      : clamp(Math.round(Number(meta.hops ?? profile.hops ?? existing?.hops ?? 2) || 2), 2, MAX_DEPTH);
    const directLink = runtime.links.get(id);
    const online = direct
      ? (meta.online === false ? false : Boolean(directLink && directLink.channel?.readyState === "open"))
      : (typeof meta.online === "boolean" ? meta.online : existing?.online === true);
    const profileMedia = profile.profileMedia
      ? normalizeProfileMedia(profile.profileMedia)
      : (!direct && profile.mediaSearch === false ? emptyProfileMedia() : (existing?.profileMedia || emptyProfileMedia()));
    const incomingKey = profile.e2eePublic && typeof profile.e2eePublic === "object" ? profile.e2eePublic : null;
    const existingKey = existing?.e2eePublic && typeof existing.e2eePublic === "object" ? existing.e2eePublic : null;
    const keyChanged = Boolean(
      existingKey && incomingKey &&
      e2eeKeySignature(existingKey) !== e2eeKeySignature(incomingKey)
    );
    const contact = {
      id,
      name: cleanText(profile.name, 48, existing?.name || "Друг"),
      status: cleanText(profile.status, 80, existing?.status || ""),
      bio: cleanText(profile.bio, 600, existing?.bio || ""),
      color: safeColor(profile.color, existing?.color || colorFor(id)),
      emoji: cleanText(profile.emoji, 4, existing?.emoji || ""),
      avatar: normalizeAvatar(profile.avatar) || existing?.avatar || null,
      city: cleanText(profile.city, 60, existing?.city || ""),
      birthday: normalizeBirthday(profile.birthday) || existing?.birthday || "",
      occupation: cleanText(profile.occupation, 80, existing?.occupation || ""),
      interests: cleanText(profile.interests, 200, existing?.interests || ""),
      website: cleanText(profile.website, 160, existing?.website || ""),
      ...normalizeProfileFields(profile, existing),
      profileMedia,
      // Trust on first use: never silently replace an established E2EE key.
      // A changed key is surfaced to the user instead of enabling a MITM.
      e2eePublic: keyChanged ? existingKey : (incomingKey || existingKey || null),
      pendingE2eePublic: keyChanged ? incomingKey : null,
      keyWarning: keyChanged || existing?.keyWarning === true,
      activeAvatarId: cleanText(profile.activeAvatarId, 100, existing?.activeAvatarId || ""),
      direct,
      online,
      chainVisible,
      allowChainChat: profile.chainChat !== false,
      mediaSearch: typeof profile.mediaSearch === "boolean" ? profile.mediaSearch : existing?.mediaSearch === true,
      hops,
      via: direct ? "" : cleanText(meta.via ?? existing?.via ?? "", 100, ""),
      lastSeen: online ? now() : (existing?.lastSeen || 0),
      presenceSeenAt: meta.presence === true ? now() : (existing?.presenceSeenAt || 0),
      missedPresence: existing?.missedPresence || 0,
      addedAt: existing?.addedAt || now(),
    };
    state.contacts[id] = contact;
    trimContacts();
    saveStateSoon();
    return contact;
  }

  function acceptContactKey(peerId) {
    const contact = contactById(peerId);
    if (!contact?.pendingE2eePublic) return;
    contact.e2eePublic = contact.pendingE2eePublic;
    contact.pendingE2eePublic = null;
    contact.keyWarning = false;
    saveStateSoon();
    renderFriends();
    renderConversations();
    if (runtime.activeChat === peerId) renderChat();
    toast("Новый ключ E2EE принят", "success");
  }

  function trimContacts() {
    const contacts = contactList();
    if (contacts.length <= MAX_CONTACTS) return;
    const extra = contacts
      .filter((contact) => !contact.direct)
      .sort((first, second) => (first.presenceSeenAt || 0) - (second.presenceSeenAt || 0));
    for (const contact of extra) {
      if (contactList().length <= MAX_CONTACTS) break;
      delete state.contacts[contact.id];
    }
  }

  function mergeProfiles(profiles, metaBase = {}) {
    if (!Array.isArray(profiles)) return;
    let changed = false;
    const included = new Set();
    for (const profile of profiles.slice(0, 200)) {
      if (!profile || typeof profile !== "object") continue;
      const isSender = profile.id === metaBase.senderId;
      const before = state.contacts[profile.id];
      const result = upsertContact(profile, {
        direct: isSender ? metaBase.direct === true : false,
        hops: isSender ? 1 : clamp((Number(profile.hops) || 1) + 1, 2, MAX_DEPTH),
        via: metaBase.via || "",
        online: isSender ? metaBase.online === true : profile.online === true,
        presence: true,
      });
      if (profile.id) included.add(profile.id);
      if (result) {
        result.missedPresence = 0;
        if (
          !before ||
          before.name !== result.name ||
          before.online !== result.online ||
          before.status !== result.status ||
          before.chainVisible !== result.chainVisible ||
          before.allowChainChat !== result.allowChainChat
        ) {
          changed = true;
        }
      }
    }
    if (metaBase.direct === true && metaBase.via) {
      for (const contact of contactList()) {
        if (contact.direct || contact.via !== metaBase.via) continue;
        if (included.has(contact.id)) {
          contact.missedPresence = 0;
          continue;
        }
        // Do not delete on a missed presence list: the payload is capped at
        // 160 contacts, so a truncated list is not proof that the tail went
        // away. pruneChainContacts() removes contacts after the real TTL.
        contact.missedPresence = (Number(contact.missedPresence) || 0) + 1;
      }
    }
    if (changed) {
      saveStateSoon();
      renderFriends();
      renderConversations();
      renderGames();
      if (runtime.page === "search") renderGlobalSearch();
      if (runtime.page === "profile" && Array.isArray(profiles) && profiles.some((profile) => profile.id === runtime.profilePeerId)) {
        renderProfilePage();
      }
      if (metaBase.direct === true) {
        schedulePresence(900);
        setTimeout(flushUndelivered, 1400);
      }
    }
    pruneChainContacts();
  }

  function pruneChainContacts() {
    let changed = false;
    for (const contact of contactList()) {
      if (contact.direct) continue;
      const last = contact.presenceSeenAt || contact.lastSeen || 0;
      if (last > 0 && now() - last > CHAIN_DELETE_MS) {
        delete state.contacts[contact.id];
        changed = true;
      } else if (contact.online && now() - last > CHAIN_STALE_MS) {
        contact.online = false;
        changed = true;
      }
    }
    if (changed) {
      saveStateSoon();
      renderFriends();
      renderConversations();
      renderGames();
    }
  }

  function ensureConversation(peerId) {
    if (!state.conversations[peerId]) {
      const contact = contactById(peerId);
      state.conversations[peerId] = {
        messages: [],
        meta: { pinned: false, muted: false, archived: false, folder: "", autoBotId: "", autoReply: false },
        unread: 0,
        lastAt: 0,
        peer: contact
          ? {
              id: contact.id,
              name: contact.name,
              status: contact.status,
              color: contact.color,
              emoji: contact.emoji,
              avatar: contact.avatar,
              city: contact.city,
              birthday: contact.birthday,
              occupation: contact.occupation,
              interests: contact.interests,
              website: contact.website,
              direct: contact.direct,
              hops: contact.hops,
              chainVisible: contact.chainVisible,
              allowChainChat: contact.allowChainChat,
              online: contact.online,
            }
          : null,
      };
    }
    const conversation = state.conversations[peerId];
    const contact = contactById(peerId);
    if (contact) {
      conversation.peer = {
        id: contact.id,
        name: contact.name,
        status: contact.status,
        color: contact.color,
        emoji: contact.emoji,
        avatar: contact.avatar,
        city: contact.city,
        birthday: contact.birthday,
        occupation: contact.occupation,
        interests: contact.interests,
        website: contact.website,
        direct: contact.direct,
        hops: contact.hops,
        chainVisible: contact.chainVisible,
        allowChainChat: contact.allowChainChat,
        online: contact.online,
      };
    }
    return conversation;
  }

  function addMessage(peerId, message) {
    const conversation = ensureConversation(peerId);
    conversation.messages.push(message);
    if (conversation.messages.length > MAX_CONVERSATION) {
      conversation.messages = conversation.messages.slice(-MAX_CONVERSATION);
    }
    conversation.lastAt = Math.max(conversation.lastAt || 0, message.at || now());
    if (message.mine !== true) {
      const typingTimer = runtime.typing.get(peerId);
      if (typingTimer) {
        clearTimeout(typingTimer);
        runtime.typing.delete(peerId);
      }
    }
    const viewingDirectChat = runtime.activeChat === peerId && runtime.page === "messages" && !runtime.activeRoom && !runtime.activeGroupChat;
    const viewingGameChat = runtime.page === "games" && runtime.gameChatOpen && !runtime.appSession && gameChatPeer()?.id === peerId;
    if (message.mine !== true && message.kind !== "system" && !viewingDirectChat && !viewingGameChat) {
      conversation.unread = clamp((conversation.unread || 0) + 1, 0, 9999);
    }
    saveStateSoon();
    if (runtime.page === "games") renderGameMiniChat();
  }

  function replyToForWire(replyTo) {
    if (!replyTo || typeof replyTo !== "object") return null;
    const id = cleanText(replyTo.id, 100, "");
    const authorName = cleanText(replyTo.authorName, 48, "");
    if (!id && !authorName) return null;
    // Quoted text is intentionally omitted from the wire payload. The receiver
    // resolves it from its local conversation by message id, so relay peers do
    // not see the quoted message in plaintext.
    return { id, authorName };
  }

  function markConversationRead(peerId) {
    const conversation = state.conversations[peerId];
    if (conversation) {
      conversation.unread = 0;
      saveStateSoon();
    }
  }

  function conversationPeer(peerId) {
    return contactById(peerId) || state.conversations[peerId]?.peer || null;
  }

  function ensureBotConversation(bot) {
    const peerId = botPeerId(bot);
    if (!peerId) return null;
    const profile = {
      id: peerId,
      name: bot.name,
      status: "бот · локальные ответы",
      color: bot.color,
      emoji: bot.emoji,
      direct: false,
      hops: 0,
      chainVisible: false,
      allowChainChat: false,
      online: true,
      bot: true,
    };
    let conversation = state.conversations[peerId];
    if (!conversation) {
      conversation = {
        messages: [],
        meta: { pinned: false, muted: false, archived: false, folder: "", autoBotId: "", autoReply: false },
        unread: 0,
        lastAt: 0,
        peer: profile,
      };
      state.conversations[peerId] = conversation;
    } else {
      conversation.peer = { ...(conversation.peer || {}), ...profile };
    }
    saveStateSoon();
    return conversation;
  }

  function botTemplate(text, extra = {}) {
    return String(text || "")
      .replace(/\{user\}/gi, state.identity.name)
      .replace(/\{time\}/gi, new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }))
      .replace(/\{date\}/gi, new Date().toLocaleDateString("ru-RU"))
      .replace(/\{name\}/gi, extra.name || "")
      .slice(0, 1200);
  }

  function botReplyText(bot, text, extra = {}) {
    const lower = String(text || "").toLowerCase().trim();
    if (!bot) return "";
    if (bot.kind === "echo") return text;
    if (bot.kind === "dice") return `🎲 Выпало ${1 + Math.floor(Math.random() * 6)}`;
    if (bot.kind === "assistant") {
      if (/(помощь|help|команды)/i.test(lower)) {
        return "Команды: «время», «дата», «друзья», «комнаты», «группы», «кто я». Можно писать обычные сообщения — я подскажу.";
      }
      if (/(время|сколько времени)/i.test(lower)) return `🕒 Сейчас ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`;
      if (/(дата|какой день)/i.test(lower)) return `📅 ${new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`;
      if (/(друзья|друзей|контакты)/i.test(lower)) {
        const friends = directContacts();
        return friends.length
          ? `👥 Прямых друзей: ${friends.length}. ${friends.slice(0, 8).map((friend) => friend.name).join(", ")}${friends.length > 8 ? "…" : ""}`
          : "👥 Прямых друзей пока нет. Создайте приглашение в разделе «Друзья».";
      }
      if (/(комнат|room)/i.test(lower)) {
        const rooms = Object.values(state.groups).filter((group) => group.type === "room" && !group.pendingInvite);
        return rooms.length ? `🚪 Комнат: ${rooms.length}. ${rooms.slice(0, 6).map((room) => room.name).join(", ")}` : "🚪 Комнат пока нет. Создайте комнату в мессенджере.";
      }
      if (/(групп|канал|сообществ)/i.test(lower)) {
        return `🗂 Групп: ${Object.values(state.groups).filter((group) => group.type === "group").length}, каналов: ${Object.values(state.groups).filter((group) => group.type === "channel").length}.`;
      }
      if (/(кто я|профиль|анкета|имя)/i.test(lower)) {
        const summary = profileSummaryText(state.identity).slice(0, 600);
        const status = `Статус: ${state.identity.status || "не указан"}.`;
        return summary
          ? `Вы — ${state.identity.name}. ${status} ${summary}`
          : `Вы — ${state.identity.name}. ${status}`;
      }
      return bot.fallback;
    }
    const rule = bot.rules.find((item) => item.trigger && lower.includes(item.trigger));
    return rule ? botTemplate(rule.reply, extra) : botTemplate(bot.fallback, extra);
  }

  function queueBotReply(peerId, bot, text) {
    if (!bot || !peerId) return;
    const previous = runtime.typing.get(peerId);
    if (previous) clearTimeout(previous);
    const token = uid("bot-token-");
    runtime.botTokens.set(peerId, token);
    const finish = () => {
      if (runtime.botTokens.get(peerId) !== token) return false;
      runtime.botTokens.delete(peerId);
      runtime.typing.delete(peerId);
      if (runtime.activeChat === peerId) renderChat();
      return true;
    };
    runtime.typing.set(peerId, setTimeout(() => {
      void (async () => {
        const conversation = state.conversations[peerId];
        if (!conversation) {
          finish();
          return;
        }
        let reply = "";
        if (bot.kind === "assistant") {
          try {
            reply = await requestSocialAgent({
              scope: `dm:${bot.id}:${peerId}`,
              message: text,
              context: `Личный чат с помощником. Собеседник: ${contactById(peerId)?.name || "бот"}.`,
              history: conversationAgentHistory(peerId, text),
            });
            renderProfileAgentStatus();
          } catch {
            reply = "";
          }
        }
        if (!reply) reply = botReplyText(bot, text, { name: state.identity.name });
        if (runtime.botTokens.get(peerId) !== token) return;
        if (!reply) {
          finish();
          return;
        }
        addMessage(peerId, {
          id: uid("msg-"),
          from: peerId,
          text: reply,
          at: now(),
          mine: false,
          delivered: true,
          kind: "chat",
          replyTo: null,
          reactions: {},
          attachments: [],
          editedAt: 0,
          deleted: false,
          pinned: false,
          forwardedFrom: "",
          bot: true,
        });
        saveStateSoon();
        finish();
        if (runtime.activeChat === peerId) renderChat();
        else renderConversations();
        updateBadges();
      })();
    }, 450));
  }

  function handleBotUserMessage(peerId, text) {
    const bot = botFromPeerId(peerId);
    if (!bot) return false;
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text,
      at: now(),
      mine: true,
      delivered: true,
      kind: "chat",
      replyTo: null,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, message);
    queueBotReply(peerId, bot, text);
    return true;
  }

  async function maybeAutoRespond(peerId, payload, text) {
    if (!peerId || payload?.auto === true) return;
    const conversation = state.conversations[peerId];
    const meta = conversation?.meta;
    if (!meta?.autoReply || !meta.autoBotId) return;
    const bot = botById(meta.autoBotId);
    if (!bot || !bot.enabled) return;
    const last = runtime.autoReplyAt.get(peerId) || 0;
    if (now() - last < 3000) return;
    runtime.autoReplyAt.set(peerId, now());
    const reply = botReplyText(bot, text, { name: contactById(peerId)?.name || "" });
    if (!reply) return;
    const envelope = await encryptDirectForPeer(peerId, reply);
    if (!envelope) return;
    const replyTo = {
      id: cleanText(payload?.id, 100, ""),
      authorName: contactById(peerId)?.name || "Друг",
      text: cleanText(text, 300, ""),
    };
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text: reply,
      at: now(),
      mine: true,
      delivered: false,
      kind: "chat",
      auto: true,
      botName: bot.name,
      replyTo,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      encrypted: true,
      e2ee: envelope,
      expiresAt: 0,
    };
    addMessage(peerId, message);
    try {
      sendToPeer(peerId, {
        kind: "chat",
        id: message.id,
        text: "",
        e2ee: envelope,
        at: message.at,
        auto: true,
        replyTo: replyToForWire(replyTo),
      });
    } catch { /* peer offline */ }
    saveStateSoon();
    if (runtime.activeChat === peerId) renderChat();
    renderConversations();
    toast(`Автоответчик «${bot.name}» ответил`, "info");
  }

  function openBotChat(botId) {
    const bot = botById(botId);
    if (!bot) return;
    ensureBotConversation(bot);
    openChat(botPeerId(bot));
  }

  function botKindLabel(kind) {
    return kind === "echo" ? "эхо" : kind === "dice" ? "кубик" : kind === "assistant" ? "помощник" : "правила";
  }

  function openBotsDialog() {
    const bots = state.bots;
    openModal({
      title: "Боты",
      subtitle: "Помощник работает через основной AI-движок и знает анкету. Эхо, кубик и автоответчики — локально.",
      icon: "fa-robot",
      wide: true,
      body: `<div class="dc-bot-list">
        ${bots.length ? bots.map((bot) => `
          <div class="dc-bot-card">
            ${avatarMarkup({ id: bot.id, name: bot.name, color: bot.color, emoji: bot.emoji })}
            <div class="dc-bot-main">
              <b>${escapeHtml(bot.name)} <span class="dc-room-badge">${escapeHtml(botKindLabel(bot.kind))}</span></b>
              <small>${escapeHtml(bot.description || bot.fallback)}</small>
            </div>
            <div class="dc-bot-actions">
              <button type="button" class="dc-icon-button" data-bot-chat="${escapeAttr(bot.id)}" title="Открыть чат"><i class="fas fa-comment"></i></button>
              <button type="button" class="dc-icon-button" data-bot-edit="${escapeAttr(bot.id)}" title="Изменить"><i class="fas fa-pen"></i></button>
              <button type="button" class="dc-icon-button danger" data-bot-delete="${escapeAttr(bot.id)}" title="Удалить"><i class="fas fa-trash"></i></button>
            </div>
          </div>`).join("") : `<div class="dc-empty"><i class="fas fa-robot"></i><h3>Ботов нет</h3><p>Создайте первого бота.</p></div>`}
      </div>
      <p class="dc-muted dc-bot-hint">Помощник отвечает через основной агент и получает анкету из настроек. Автоответчик выбирается в меню диалога: правый клик по переписке → «Автоответчик».</p>`,
      actions: [
        {
          label: "Проверить агента",
          icon: "fa-heart-pulse",
          onClick: async () => {
            await refreshAgentStatus();
            const status = runtime.agentStatus;
            const online = status?.running || status?.hermes?.gateway;
            toast(
              online
                ? `Агент на связи${status?.model ? ` · ${status.model}` : ""}`
                : "Агент не запущен. Откройте AI/Модели и запустите движок.",
              online ? "success" : "error",
            );
          },
        },
        { label: "Закрыть", onClick: () => closeModal() },
        { label: "Новый бот", icon: "fa-plus", primary: true, onClick: () => editBotDialog(null) },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const chat = event.target.closest("[data-bot-chat]");
      const edit = event.target.closest("[data-bot-edit]");
      const remove = event.target.closest("[data-bot-delete]");
      if (chat) {
        closeModal();
        openBotChat(chat.dataset.botChat);
      } else if (edit) {
        editBotDialog(botById(edit.dataset.botEdit));
      } else if (remove) {
        deleteBot(remove.dataset.botDelete);
      }
    });
  }

  function editBotDialog(bot) {
    const editing = Boolean(bot);
    const rules = (bot?.rules || []).map((rule) => `${rule.trigger} => ${rule.reply}`).join("\n");
    openModal({
      title: editing ? "Изменить бота" : "Новый бот",
      subtitle: "Правила срабатывают по вхождению текста без учёта регистра.",
      icon: "fa-robot",
      wide: true,
      body: `<div class="dc-group-create-form">
        <label>Имя<input id="bot-name" type="text" maxlength="40" value="${escapeAttr(bot?.name || "")}" placeholder="Например, Помощник" /></label>
        <label>Эмодзи<input id="bot-emoji" type="text" maxlength="4" value="${escapeAttr(bot?.emoji || "🤖")}" /></label>
        <label>Описание<input id="bot-description" type="text" maxlength="160" value="${escapeAttr(bot?.description || "")}" placeholder="Что делает бот" /></label>
        <label>Тип
          <select id="bot-kind">
            <option value="rules" ${bot?.kind === "rules" || !bot ? "selected" : ""}>Правила: триггер → ответ</option>
            <option value="assistant" ${bot?.kind === "assistant" ? "selected" : ""}>Помощник: команды узла</option>
            <option value="echo" ${bot?.kind === "echo" ? "selected" : ""}>Эхо</option>
            <option value="dice" ${bot?.kind === "dice" ? "selected" : ""}>Кубик d6</option>
          </select>
        </label>
        <label>Правила (одна строка — одно правило: триггер → ответ)
          <textarea id="bot-rules" rows="6" spellcheck="false" placeholder="привет => Привет! Чем помочь?&#10;цена => Стоимость уточняйте у владельца.">${escapeHtml(rules)}</textarea>
        </label>
        <label>Ответ по умолчанию<textarea id="bot-fallback" rows="2" maxlength="600">${escapeHtml(bot?.fallback || "Не понял сообщение. Напишите «помощь».")}</textarea></label>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => openBotsDialog() },
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            const name = cleanText($("#bot-name")?.value || "", 40, "");
            if (!name) {
              toast("Введите имя бота", "error");
              return;
            }
            const parsedRules = String($("#bot-rules")?.value || "")
              .split(/\r?\n/)
              .map((line) => {
                const match = line.match(/^\s*(.+?)\s*(?:=>|->)\s*(.+)\s*$/);
                return match ? { trigger: match[1].toLowerCase(), reply: match[2] } : null;
              })
              .filter(Boolean)
              .slice(0, 50);
            const normalized = normalizeBot({
              id: bot?.id || uid("bot-"),
              name,
              emoji: $("#bot-emoji")?.value || "🤖",
              color: bot?.color || colorFor(name),
              description: $("#bot-description")?.value || "",
              kind: $("#bot-kind")?.value || "rules",
              rules: parsedRules,
              fallback: $("#bot-fallback")?.value || "Не понял сообщение.",
              enabled: true,
              createdAt: bot?.createdAt || now(),
            });
            if (!normalized) return;
            const index = state.bots.findIndex((item) => item.id === normalized.id);
            if (index >= 0) state.bots[index] = normalized;
            else state.bots.push(normalized);
            const conversation = state.conversations[botPeerId(normalized)];
            if (conversation?.peer) {
              Object.assign(conversation.peer, {
                name: normalized.name,
                color: normalized.color,
                emoji: normalized.emoji,
              });
            }
            saveStateSoon();
            renderConversations();
            openBotsDialog();
          },
        },
      ],
    });
  }

  function deleteBot(botId) {
    const bot = botById(botId);
    if (!bot) return;
    confirmDialog({
      title: `Удалить бота «${bot.name}»?`,
      message: "Чат бота и его правила будут удалены. Автоответчики, использовавшие бота, отключатся.",
      confirmText: "Удалить",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      state.bots = state.bots.filter((item) => item.id !== bot.id);
      delete state.conversations[botPeerId(bot)];
      for (const conversation of Object.values(state.conversations)) {
        if (conversation.meta?.autoBotId === bot.id) {
          conversation.meta.autoBotId = "";
          conversation.meta.autoReply = false;
        }
      }
      saveStateSoon();
      renderConversations();
      openBotsDialog();
    });
  }

  function openAutoResponderModal(peerId) {
    const meta = conversationMeta(peerId);
    openModal({
      title: "Автоответчик",
      subtitle: "Бот ответит на входящие сообщения от этого собеседника.",
      icon: "fa-robot",
      body: `<div class="dc-folder-picker">
        <button type="button" class="btn btn-secondary ${!meta.autoReply ? "active" : ""}" data-auto-bot=""><i class="fas fa-ban"></i> Выключить</button>
        ${state.bots.map((bot) => `<button type="button" class="btn btn-secondary ${meta.autoReply && meta.autoBotId === bot.id ? "active" : ""}" data-auto-bot="${escapeAttr(bot.id)}"><span>${escapeHtml(bot.emoji)}</span> ${escapeHtml(bot.name)} <small class="dc-muted">${escapeHtml(botKindLabel(bot.kind))}</small></button>`).join("")}
      </div>`,
      actions: [
        { label: "Боты", icon: "fa-robot", onClick: () => openBotsDialog() },
        { label: "Закрыть", onClick: () => closeModal() },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-auto-bot]");
      if (!button) return;
      const botId = button.dataset.autoBot;
      meta.autoReply = Boolean(botId);
      meta.autoBotId = botId || "";
      saveStateSoon();
      closeModal();
      if (runtime.activeChat === peerId) renderChat();
      renderConversations();
      toast(botId ? `Автоответчик включён: ${botById(botId)?.name || "бот"}` : "Автоответчик выключен", "success");
    });
  }

  function unreadTotal() {
    return Object.values(state.conversations).reduce((total, conversation) => total + (Number(conversation.unread) || 0), 0);
  }

  function roomUnreadTotal() {
    return Object.values(state.groups)
      .filter((group) => group.type === "room")
      .reduce((total, room) => total + (Number(room.unread) || 0) + (room.pendingInvite ? 1 : 0), 0);
  }

  /* ------------------------------------------------------------------ */
  /* P2P networking                                                      */
  /* ------------------------------------------------------------------ */

  function parseIceServers(value) {
    const lines = String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const servers = [];
    for (const line of lines) {
      const [url, username, credential] = line.split("|").map((part) => part.trim());
      if (!/^(stun|turn|turns):/i.test(url)) continue;
      const server = { urls: url };
      if (username) server.username = username;
      if (credential) server.credential = credential;
      servers.push(server);
    }
    return servers;
  }

  function createPeerConnection() {
    if (!webRtcSupported) throw new Error("WebRTC недоступен в этой среде");
    const iceServers = parseIceServers(state.settings.iceServers);
    return new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 4,
    });
  }

  function showCallLogModal() {
    const rows = (runtime.callLog || []).slice(-60).reverse();
    const body = rows.length
      ? `<div class="dc-call-log">${rows.map((row) => `<div><time>${escapeHtml(formatTime(row.at))}</time> <b>${escapeHtml(row.event)}</b> ${escapeHtml(row.detail || "")}</div>`).join("")}</div>`
      : `<div class="dc-empty"><i class="fas fa-list-check"></i><h3>Журнал пуст</h3><p>Совершите звонок — здесь появятся этапы сигнализации и ICE.</p></div>`;
    openModal({
      title: "Журнал звонка",
      subtitle: "Этапы offer/answer, ICE-кандидаты и состояния соединения.",
      icon: "fa-list-check",
      wide: true,
      body,
      actions: [
        {
          label: "Скопировать",
          icon: "fa-copy",
          onClick: async () => {
            const text = rows.map((row) => `${new Date(row.at).toISOString()} ${row.event} ${row.detail || ""}`).join("\n");
            const copied = await copyText(text);
            toast(copied ? "Журнал скопирован" : "Не удалось скопировать", copied ? "success" : "error");
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
  }

  async function testMediaDevices() {
    const box = dom.mediaTestResult;
    if (!box) return;
    box.hidden = false;
    box.textContent = "Проверяем камеру и микрофон… Разрешите доступ в запросе браузера.";
    const lines = [];
    const describe = (error) => {
      const name = error?.name || "";
      if (name === "NotAllowedError" || name === "SecurityError") return "доступ запрещён (разрешите в настройках сайта)";
      if (name === "NotFoundError" || name === "DevicesNotFoundError") return "устройство не найдено";
      if (name === "NotReadableError") return "устройство занято другим приложением";
      if (name === "OverconstrainedError") return "неподдерживаемые параметры";
      return error?.message || String(error);
    };
    try {
      const stream = await withMediaTimeout(
        navigator.mediaDevices.getUserMedia({ audio: true, video: false }),
        10000,
        "нет ответа на запрос разрешения",
      );
      const label = stream.getAudioTracks()[0]?.label || "микрофон";
      lines.push(`Микрофон: OK — ${label}`);
      stream.getTracks().forEach((track) => track.stop());
    } catch (error) {
      lines.push(`Микрофон: ${describe(error)}`);
    }
    try {
      const stream = await withMediaTimeout(
        navigator.mediaDevices.getUserMedia({ audio: false, video: true }),
        10000,
        "нет ответа на запрос разрешения",
      );
      const label = stream.getVideoTracks()[0]?.label || "камера";
      lines.push(`Камера: OK — ${label}`);
      stream.getTracks().forEach((track) => track.stop());
    } catch (error) {
      lines.push(`Камера: ${describe(error)}`);
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((device) => device.kind === "audioinput").length;
      const cameras = devices.filter((device) => device.kind === "videoinput").length;
      lines.push(`Найдено устройств: микрофонов ${inputs}, камер ${cameras}.`);
    } catch { /* ignore */ }
    box.textContent = lines.join("\n");
  }

  async function testIceConnectivity() {
    const box = dom.iceTestResult;
    if (!box) return;
    box.hidden = false;
    box.textContent = "Проверяем ICE-кандидаты… Это может занять до 10 секунд.";
    const counts = { host: 0, srflx: 0, prflx: 0, relay: 0 };
    let candidateError = "";
    let pc = null;
    try {
      pc = createPeerConnection();
      pc.createDataChannel("ice-test");
      pc.addEventListener("icecandidate", (event) => {
        if (!event.candidate) return;
        const type = event.candidate.type || "unknown";
        counts[type] = (counts[type] || 0) + 1;
      });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIce(pc, 9000);
    } catch (error) {
      candidateError = error?.message || String(error);
    } finally {
      try { pc?.close(); } catch { /* ignore */ }
    }
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const lines = [
      `Кандидаты: host ${counts.host}, srflx ${counts.srflx}, relay ${counts.relay}, всего ${total}.`,
    ];
    if (candidateError) lines.push(`Ошибка: ${candidateError}`);
    if (!total) lines.push("ICE не собрал кандидатов. Проверьте сеть и STUN/TURN.");
    else if (!counts.srflx && !counts.relay) lines.push("Нет внешнего (srflx/relay) кандидата: соединение через интернет может не установиться. Добавьте TURN.");
    else if (!counts.relay) lines.push("TURN не настроен: при строгом NAT звонок может не пройти.");
    else lines.push("TURN доступен — соединение должно проходить через строгий NAT.");
    box.textContent = lines.join("\n");
  }

  function makeLink(pc, direction, expectedPeerId = "", remoteProfile = null) {
    const link = {
      pc,
      direction,
      expectedPeerId,
      remoteProfile,
      channel: null,
      peerId: "",
      openedAt: 0,
      closed: false,
      disconnectTimer: 0,
      heartbeatTimer: 0,
      reconnectTimer: 0,
      recoveryTimer: 0,
      lastMessageAt: 0,
      lastPongAt: 0,
      reconnecting: false,
      renegotiating: false,
    };
    pc.addEventListener("connectionstatechange", () => {
      const connectionState = pc.connectionState;
      if (connectionState === "failed" || connectionState === "closed") {
        closeLink(link, true);
      } else if (connectionState === "disconnected") {
        link.reconnecting = true;
        renderFriends();
        renderConversations();
        if (link.disconnectTimer) clearTimeout(link.disconnectTimer);
        if (link.reconnectTimer) clearTimeout(link.reconnectTimer);
        link.reconnectTimer = setTimeout(() => {
          if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
            void attemptLinkRecovery(link);
          }
        }, 2000);
        link.disconnectTimer = setTimeout(() => {
          if (link.closed) return;
          if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
            closeLink(link, true);
          }
        }, LINK_RECONNECT_GRACE);
      } else if (connectionState === "connected") {
        link.reconnecting = false;
        link.renegotiating = false;
        link.lastPongAt = now();
        if (link.disconnectTimer) {
          clearTimeout(link.disconnectTimer);
          link.disconnectTimer = 0;
        }
        if (link.reconnectTimer) {
          clearTimeout(link.reconnectTimer);
          link.reconnectTimer = 0;
        }
        renderFriends();
        renderConversations();
      }
    });
    pc.addEventListener("iceconnectionstatechange", () => {
      if (pc.iceConnectionState === "failed") closeLink(link, true);
    });
    return link;
  }

  function startLinkHeartbeat(link) {
    if (!link || link.heartbeatTimer) return;
    link.lastPongAt = now();
    link.heartbeatTimer = setInterval(() => {
      if (!link || link.closed) return;
      if (link.channel?.readyState !== "open") return;
      const lastSeen = Math.max(link.lastPongAt || 0, link.lastMessageAt || 0);
      if (lastSeen && now() - lastSeen > LINK_PING_TIMEOUT) {
        link.reconnecting = true;
        renderFriends();
        renderConversations();
        if (now() - lastSeen > LINK_PING_TIMEOUT * 2) {
          closeLink(link, true);
          return;
        }
        const peerId = link.peerId || link.expectedPeerId;
        if (peerId && state.identity.id < peerId) void attemptLinkRecovery(link);
        return;
      }
      sendDirect(link, { type: "ping", at: now() });
    }, LINK_PING_INTERVAL);
  }

  function stopLinkHeartbeat(link) {
    if (!link) return;
    if (link.heartbeatTimer) clearInterval(link.heartbeatTimer);
    link.heartbeatTimer = 0;
    if (link.disconnectTimer) clearTimeout(link.disconnectTimer);
    link.disconnectTimer = 0;
    if (link.reconnectTimer) clearTimeout(link.reconnectTimer);
    link.reconnectTimer = 0;
    if (link.recoveryTimer) clearTimeout(link.recoveryTimer);
    link.recoveryTimer = 0;
  }

  async function attemptLinkRecovery(link) {
    if (!link || link.closed || link.renegotiating) return;
    if (link.channel?.readyState !== "open") return;
    const peerId = link.peerId || link.expectedPeerId;
    // One deterministic initiator avoids offer glare when both sides detect
    // packet loss at the same time.
    if (peerId && state.identity.id > peerId) return;
    link.reconnecting = true;
    link.renegotiating = true;
    if (link.recoveryTimer) clearTimeout(link.recoveryTimer);
    link.recoveryTimer = setTimeout(() => {
      link.recoveryTimer = 0;
      if (!link.closed) link.renegotiating = false;
    }, 10000);
    renderFriends();
    renderConversations();
    try {
      if (typeof link.pc.restartIce === "function") link.pc.restartIce();
      const offer = await link.pc.createOffer({ iceRestart: true });
      await link.pc.setLocalDescription(offer);
      sendDirect(link, {
        type: "renegotiate",
        sdp: link.pc.localDescription,
        at: now(),
      });
    } catch (error) {
      console.warn("infinity-social: link recovery failed", error);
      link.renegotiating = false;
    }
  }

  async function handleRenegotiate(link, sdp) {
    if (!link || link.closed || !sdp) return;
    try {
      await link.pc.setRemoteDescription(sdp);
      const answer = await link.pc.createAnswer();
      await link.pc.setLocalDescription(answer);
      sendDirect(link, {
        type: "renegotiate-answer",
        sdp: link.pc.localDescription,
        at: now(),
      });
    } catch (error) {
      console.warn("infinity-social: renegotiate answer failed", error);
      // Do not destroy a link on one glare/failed renegotiation. The heartbeat
      // or the fresh pair-reconnect path will recover it.
      link.renegotiating = false;
    }
  }

  async function handleRenegotiateAnswer(link, sdp) {
    if (!link || link.closed || !sdp) return;
    try {
      await link.pc.setRemoteDescription(sdp);
      link.renegotiating = false;
      link.reconnecting = false;
      if (link.recoveryTimer) {
        clearTimeout(link.recoveryTimer);
        link.recoveryTimer = 0;
      }
      renderFriends();
      renderConversations();
    } catch (error) {
      console.warn("infinity-social: renegotiate answer failed", error);
      link.renegotiating = false;
    }
  }

  function bindDataChannel(link, channel) {
    link.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.addEventListener("open", () => onLinkOpen(link));
    channel.addEventListener("close", () => closeLink(link, true));
    channel.addEventListener("error", (event) => {
      console.warn("infinity-social: data channel error", event);
    });
    channel.addEventListener("message", (event) => {
      handleDirectMessage(link, event.data);
    });
  }

  function onLinkOpen(link) {
    const peerId = link.expectedPeerId;
    if (!peerId) {
      closeLink(link, true);
      return;
    }
    link.peerId = peerId;
    link.openedAt = now();
    link.lastMessageAt = now();
    link.lastPongAt = now();
    link.reconnecting = false;
    const previous = runtime.links.get(peerId);
    runtime.links.set(peerId, link);
    cancelAutoReconnectFor(peerId, link);
    runtime.autoReconnectLastAttempt.delete(peerId);
    runtime.autoReconnectFailures.delete(peerId);
    runtime.autoReconnectNextAt.delete(peerId);
    if (previous && previous !== link) closeLink(previous, false);
    runtime.profileMediaFailed.clear();
    if (runtime.page === "profile" && runtime.profilePeerId === peerId) {
      void hydrateProfileMedia(dom.profilePage);
    }
    startLinkHeartbeat(link);
    renderFriends();
    renderConversations();
    const profile = link.remoteProfile || {
      id: peerId,
      name: "Друг",
      color: colorFor(peerId),
    };
    upsertContact(profile, { direct: true, online: true, hops: 1 });
    setTimeout(() => {
      try {
        sendToPeer(peerId, {
          kind: "profile-media-index",
          profileMedia: normalizeProfileMedia(state.identity.media),
          activeAvatarId: state.identity.activeAvatarId || "",
          mediaSearch: state.settings.mediaGlobalSearch === true,
          at: now(),
        });
      } catch { /* link may not be ready */ }
    }, 650);
    const contact = contactById(peerId);
    if (contact) contact.online = true;
    if (runtime.pendingOut && runtime.pendingOut.link === link) {
      runtime.pendingOut = null;
    }
    if (runtime.pendingIn && runtime.pendingIn.link === link) {
      runtime.pendingIn = null;
    }
    sendDirect(link, {
      type: "hello",
      profile: publicProfile(),
      settings: { ...state.settings },
      at: now(),
    });
    if (runtime.idJoinRoom && (runtime.idJoinRoom.peerId === peerId || !runtime.idJoinRoom.peerId)) {
      const joinRoom = runtime.idJoinRoom;
      runtime.idJoinRoom = null;
      const modalStillWaiting = !dom.modalRoot.hidden && Boolean($("#id-join-input")) && now() <= (joinRoom.expiresAt || now() + 1);
      if (modalStillWaiting) closeModal();
      toast("Подключение установлено", "success");
      void signalRequest("close", { method: "POST", body: JSON.stringify({ room: joinRoom.room }) }).catch(() => {});
    }
    schedulePresence(180);
    syncGroupsWithPeer(peerId);
    setTimeout(() => {
      for (const group of Object.values(state.groups)) {
        if (group.type === "room" && group.ownerId === state.identity.id && group.members[peerId]) {
          void ensureOwnRoomKey(group).then(() => distributeRoomKey(group));
        }
      }
    }, 900);
    setTimeout(() => flushGroupInvites(peerId), 300);
    setTimeout(() => syncFeedWithPeer(peerId), 500);
    setTimeout(() => flushAppShares(peerId), 700);
    setTimeout(() => flushAppInvites(peerId), 900);
    setTimeout(() => flushLanInvites(peerId), 1000);
    setTimeout(() => syncLanWithPeer(peerId), 1100);
    setTimeout(() => syncGamesWithPeer(peerId), 1200);
    setTimeout(flushUndelivered, 420);
    renderPending();
    renderAll();
    updateConnectionUi();
    toast(`${contact?.name || "Друг"} на связи`, "success");
    if (contact) {
      const conversation = state.conversations[peerId];
      if (conversation && conversation.messages.length > 0 && runtime.activeChat === peerId) {
        addSystemMessage(peerId, "P2P-соединение установлено");
      }
    }
    saveStateSoon();
  }

  function closeLink(link, notify = false) {
    if (!link || link.closed) return;
    link.closed = true;
    stopLinkHeartbeat(link);
    const peerId = link.peerId || link.expectedPeerId;
    if (peerId && runtime.links.get(peerId) === link) {
      runtime.links.delete(peerId);
      const contact = contactById(peerId);
      if (contact && contact.direct) {
        contact.online = false;
        contact.lastSeen = now();
      }
      scheduleAutoReconnect(true);
      if (notify && contact) toast(`${contact.name} отключился`, "info");
    }
    try { link.channel?.close(); } catch { /* ignore */ }
    try { link.pc.close(); } catch { /* ignore */ }
    if (runtime.pendingOut?.link === link) runtime.pendingOut = null;
    if (runtime.pendingIn?.link === link) runtime.pendingIn = null;
    renderPending();
    renderAll();
    updateConnectionUi();
  }

  function sendDirect(link, payload) {
    if (!link || !link.channel || link.channel.readyState !== "open") return false;
    try {
      link.channel.send(JSON.stringify(payload));
      return true;
    } catch (error) {
      console.warn("infinity-social: send failed", error);
      return false;
    }
  }

  function makeEnvelope(to, payload, ttl) {
    const sender = publicProfile();
    sender.avatar = null;
    return {
      type: "relay",
      v: 1,
      id: uid("env-"),
      from: state.identity.id,
      to,
      ttl: clamp(Math.round(Number(ttl) || state.settings.chainDepth), 1, MAX_DEPTH + 4),
      originHops: 0,
      sentAt: now(),
      sender,
      payload,
    };
  }

  function sendToPeer(peerId, payload) {
    const contact = peerId === state.identity.id ? null : contactById(peerId);
    if (!contact) throw new Error("Контакт не найден");
    if (!contact.direct && (!state.settings.chainChat || contact.allowChainChat === false)) {
      throw new Error("Этот участник запретил сообщения по цепочке");
    }
    if (!contact.direct && contact.hops > state.settings.chainDepth) {
      throw new Error("Контакт находится слишком далеко в цепочке");
    }
    const envelope = makeEnvelope(peerId, payload, state.settings.chainDepth + 2);
    const direct = runtime.links.get(peerId);
    if (direct) {
      if (sendDirect(direct, envelope)) return true;
    }
    let forwarded = false;
    for (const link of runtime.links.values()) {
      if (link.peerId === peerId) continue;
      if (sendDirect(link, envelope)) forwarded = true;
    }
    if (forwarded) return true;
    throw new Error(contact.direct ? "Друг сейчас не в сети" : "Нет доступного маршрута по цепочке");
  }

  function broadcastEnvelope(payload, ttl = state.settings.chainDepth) {
    const envelope = makeEnvelope("*", payload, state.settings.relayChain ? ttl : 1);
    let sent = false;
    for (const link of runtime.links.values()) {
      if (sendDirect(link, envelope)) sent = true;
    }
    return sent;
  }

  function rememberEnvelope(id) {
    if (!id || runtime.seenEnvelopes.has(id)) return false;
    runtime.seenEnvelopes.set(id, now() + 5 * 60 * 1000);
    if (runtime.seenEnvelopes.size > 600) {
      const cutoff = now();
      for (const [key, expires] of runtime.seenEnvelopes) {
        if (expires < cutoff) runtime.seenEnvelopes.delete(key);
      }
    }
    return true;
  }

  function handleDirectMessage(link, raw) {
    let message;
    try {
      message = typeof raw === "string" ? JSON.parse(raw) : JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    link.lastMessageAt = now();
    if (message.type === "hello") {
      if (message.profile && message.profile.id === link.expectedPeerId) {
        link.remoteProfile = message.profile;
        upsertContact(message.profile, { direct: true, online: true, hops: 1 });
        const contact = contactById(message.profile.id);
        if (contact) {
          contact.online = true;
          contact.lastSeen = now();
        }
        link.reconnecting = false;
        renderAll();
        updateConnectionUi();
        schedulePresence(220);
      }
      return;
    }
    if (message.type === "presence") {
      const profiles = Array.isArray(message.profiles) ? message.profiles : [];
      mergeProfiles(profiles, {
        senderId: link.peerId,
        direct: true,
        via: link.peerId,
        online: true,
      });
      return;
    }
    if (message.type === "renegotiate") {
      void handleRenegotiate(link, message.sdp);
      return;
    }
    if (message.type === "renegotiate-answer") {
      void handleRenegotiateAnswer(link, message.sdp);
      return;
    }
    if (message.type === "relay") {
      handleRelay(message, link);
      return;
    }
    if (message.type === "ping") {
      sendDirect(link, { type: "pong", at: now() });
      return;
    }
    if (message.type === "pong") {
      link.lastPongAt = now();
      if (link.reconnecting) {
        link.reconnecting = false;
        renderFriends();
        renderConversations();
      }
      const contact = contactById(link.peerId);
      if (contact) contact.lastSeen = now();
    }
  }

  function relayPayloadAllowed(envelope) {
    const payload = envelope?.payload;
    if (!payload || typeof payload !== "object") return false;
    // Private feed posts are delivered directly to friends, never relayed to
    // the chain. The same applies to a batch that contains at least one
    // private post.
    if (payload.kind === "feed" && payload.post?.chainVisible === false) return false;
    if (payload.kind === "feed-sync" && Array.isArray(payload.posts) && payload.posts.some((post) => post?.chainVisible === false)) return false;
    return true;
  }

  function handleRelay(envelope, viaLink) {
    if (!envelope || envelope.type !== "relay" || typeof envelope.id !== "string") return;
    if (!rememberEnvelope(envelope.id)) return;
    const senderProfile = envelope.sender;
    if (senderProfile && senderProfile.id && senderProfile.id !== state.identity.id) {
      const direct = viaLink.peerId === senderProfile.id;
      upsertContact(senderProfile, {
        direct,
        hops: direct ? 1 : clamp((Number(envelope.originHops) || 0) + 1, 2, MAX_DEPTH),
        via: viaLink.peerId,
        online: true,
        presence: true,
      });
    }
    const to = envelope.to;
    if (to === state.identity.id || to === "*") {
      const incomingHops = Number(envelope.originHops) || 0;
      if (to === state.identity.id && incomingHops > state.settings.chainDepth) return;
      handlePayload(envelope.payload, envelope.from, viaLink, envelope);
      if (to === "*" && state.settings.relayChain && Number(envelope.ttl) > 1 && relayPayloadAllowed(envelope)) {
        const next = {
          ...envelope,
          ttl: Number(envelope.ttl) - 1,
          originHops: (Number(envelope.originHops) || 0) + 1,
        };
        for (const link of runtime.links.values()) {
          if (link === viaLink) continue;
          sendDirect(link, next);
        }
      }
      return;
    }
    if (state.settings.relayChain && Number(envelope.ttl) > 1 && relayPayloadAllowed(envelope)) {
      const next = {
        ...envelope,
        ttl: Number(envelope.ttl) - 1,
        originHops: (Number(envelope.originHops) || 0) + 1,
      };
      for (const link of runtime.links.values()) {
        if (link === viaLink) continue;
        sendDirect(link, next);
      }
    }
  }

  function handlePayload(payload, fromId, viaLink, envelope) {
    if (!payload || typeof payload !== "object" || !fromId || fromId === state.identity.id) return;
    const kind = payload.kind;
    if (kind === "chat") {
      void receiveChat(payload, fromId, viaLink, envelope);
      return;
    }
    if (kind === "ack") {
      receiveAck(payload, fromId);
      return;
    }
    if (kind === "typing") {
      receiveTyping(payload, fromId);
      return;
    }
    if (kind === "chat-react" || kind === "chat-edit" || kind === "chat-delete" || kind === "chat-pin") {
      void receiveChatAction(payload, fromId);
      return;
    }
    if (kind === "file-start" || kind === "file-chunk" || kind === "file-end") {
      receiveFilePayload(payload, fromId, viaLink);
      return;
    }
    if (kind.startsWith("profile-media-")) {
      receiveProfileMediaPayload(payload, fromId);
      return;
    }
    if (kind.startsWith("feed-media-")) {
      receiveFeedMediaPayload(payload, fromId);
      return;
    }
    if (kind === "feed-sync") {
      const posts = Array.isArray(payload.posts) ? payload.posts.slice(0, 80) : [];
      for (const post of posts) receiveFeedPost(post, fromId, viaLink);
      return;
    }
    if (kind === "feed-sync-request") {
      try {
        sendToPeer(fromId, { kind: "feed-sync", posts: ownFeedPosts(), at: now() });
      } catch { /* peer may be gone */ }
      return;
    }
    if (kind === "feed") {
      receiveFeedPost(payload.post, fromId, viaLink);
      return;
    }
    if (kind === "feed-like") {
      receiveFeedLike(payload, fromId);
      return;
    }
    if (kind === "game-invite" || kind === "game-accept" || kind === "game-state" || kind === "game-move" || kind === "game-action" || kind === "game-leave" || kind === "game-reset" || kind === "game-rps-choice" || kind === "game-rps-reset") {
      receiveGamePayload(payload, fromId, viaLink, envelope);
      return;
    }
    if (kind.startsWith("app-")) {
      receiveAppPayload(payload, fromId);
      return;
    }
    if (kind.startsWith("call-")) {
      handleCallPayload(payload, fromId);
      return;
    }
    if (kind === "lan-invite" || kind === "lan-join" || kind === "lan-leave" || kind === "lan-stop" || kind === "lan-decline" || kind === "lan-members" || kind === "lan-sync") {
      receiveLanPayload(payload, fromId, viaLink);
      return;
    }
    if (kind.startsWith("group-") || kind.startsWith("gcall-") || kind.startsWith("room-")) {
      receiveGroupPayload(payload, fromId, viaLink);
      return;
    }
    if (kind === "profile-media-index") {
      const contact = contactById(fromId);
      if (!contact || contact.direct !== true) return;
      contact.profileMedia = normalizeProfileMedia(payload.profileMedia);
      contact.activeAvatarId = cleanText(payload.activeAvatarId, 100, contact.activeAvatarId || "");
      contact.mediaSearch = payload.mediaSearch === true;
      saveStateSoon();
      if (runtime.page === "profile" && runtime.profilePeerId === fromId) renderProfilePage();
      if (runtime.page === "search") renderGlobalSearch();
      renderFriends();
      return;
    }
    if (kind === "profile") {
      if (payload.profile && payload.profile.id === fromId) {
        upsertContact(payload.profile, {
          direct: viaLink.peerId === payload.profile.id,
          hops: viaLink.peerId === payload.profile.id ? 1 : (Number(envelope?.originHops) || 1) + 1,
          via: viaLink.peerId,
          online: true,
          presence: true,
        });
        renderAll();
      }
    }
  }

  async function receiveChat(payload, fromId, viaLink, envelope) {
    const direct = viaLink.peerId === fromId;
    const contact = contactById(fromId) || upsertContact(envelope?.sender || { id: fromId, name: "Друг" }, {
      direct,
      hops: direct ? 1 : clamp((Number(envelope?.originHops) || 0) + 1, 2, MAX_DEPTH),
      via: viaLink.peerId,
      online: true,
      presence: true,
    });
    if (!direct && (!contact || !state.settings.chainChat || contact.allowChainChat === false)) {
      sendAck(fromId, payload.id, false);
      return;
    }
    let text = cleanText(payload.text, MAX_MESSAGE);
    let encrypted = false;
    if (payload.e2ee) {
      const decrypted = await decryptDirectFromPeer(fromId, payload.e2ee);
      text = decrypted || "Зашифрованное сообщение — не удалось расшифровать";
      encrypted = true;
    }
    if (text === "") return;
    if (contact) {
      contact.online = true;
      contact.lastSeen = now();
      contact.presenceSeenAt = now();
    }
    const messageId = cleanText(payload.id, 100, uid("msg-"));
    const conversation = ensureConversation(fromId);
    if (conversation.messages.some((message) => message.id === messageId)) {
      sendAck(fromId, messageId, true);
      return;
    }
    addMessage(fromId, {
      id: messageId,
      from: fromId,
      text,
      at: Number(payload.at) || now(),
      mine: false,
      delivered: true,
      kind: payload.sticker ? "sticker" : "chat",
      sticker: stickerById(payload.sticker)?.id || "",
      auto: payload.auto === true,
      replyTo: (() => {
        const source = payload.replyTo && typeof payload.replyTo === "object" ? payload.replyTo : null;
        if (!source) return null;
        const id = cleanText(source.id, 100, "");
        const quoted = id ? conversation.messages.find((item) => item.id === id) : null;
        const text = cleanText(source.text, 300, "") || cleanText(quoted?.text, 300, "");
        if (!id && !text) return null;
        return {
          id,
          authorName: cleanText(source.authorName, 48, ""),
          text,
        };
      })(),
      reactions: {},
      attachments: [],
      editedAt: 0,
      encrypted,
      expiresAt: Number(payload.expiresAt) || 0,
      forwardedFrom: cleanText(payload.forwardedFrom, 48, ""),
      deleted: false,
      pinned: false,
    });
    sendAck(fromId, messageId, true);
    const viewingDirectChat = runtime.activeChat === fromId && runtime.page === "messages" && !runtime.activeRoom && !runtime.activeGroupChat;
    const viewingGameChat = runtime.page === "games" && runtime.gameChatOpen && !runtime.appSession && gameChatPeer()?.id === fromId;
    if (viewingDirectChat) {
      markConversationRead(fromId);
      renderChat();
      if (document.visibilityState !== "visible" && !isConversationMuted(fromId)) {
        notifyParent(`${contact?.name || "Друг"}: ${text.slice(0, 140)}`);
      }
    } else if (!viewingGameChat && !isConversationMuted(fromId)) {
      notifyParent(`${contact?.name || "Друг"}: ${text.slice(0, 140)}`);
    }
    renderConversations();
    updateBadges();
    if (runtime.page === "games") renderGameMiniChat();
    saveStateSoon();
    if (payload.auto !== true) {
      void maybeAutoRespond(fromId, payload, text).catch(() => {});
    }
  }

  function sendAck(peerId, messageId, ok) {
    if (!messageId) return;
    try {
      sendToPeer(peerId, { kind: "ack", messageId: String(messageId), ok: ok !== false, at: now() });
    } catch {
      /* an acknowledgement may be lost when the route disappears */
    }
  }

  function receiveAck(payload, fromId) {
    const messageId = cleanText(payload.messageId, 100, "");
    if (!messageId) return;
    const conversation = state.conversations[fromId];
    if (!conversation) return;
    const message = conversation.messages.find((item) => item.id === messageId);
    if (message) {
      message.delivered = payload.ok !== false;
      saveStateSoon();
      if (runtime.activeChat === fromId) renderChat();
      if (runtime.page === "games") renderGameMiniChat();
    }
  }

  function sendTyping() {
    if (!runtime.activeChat) return;
    const contact = contactById(runtime.activeChat);
    if (!contact) return;
    const last = Number(runtime.lastTypingSent) || 0;
    if (now() - last < 1400) return;
    runtime.lastTypingSent = now();
    try {
      sendToPeer(runtime.activeChat, { kind: "typing", at: now() });
    } catch {
      /* typing is best effort */
    }
  }

  async function receiveChatAction(payload, fromId) {
    const conversation = state.conversations[fromId];
    if (!conversation) return;
    const message = conversation.messages.find((item) => item.id === payload.messageId);
    if (!message) return;
    if (payload.kind !== "chat-react" && message.mine) return;
    if (payload.kind === "chat-react") {
      const emoji = cleanText(payload.emoji, 8, "");
      if (!emoji) return;
      message.reactions = message.reactions && typeof message.reactions === "object" ? message.reactions : {};
      const users = new Set(message.reactions[emoji] || []);
      if (users.has(fromId)) users.delete(fromId);
      else users.add(fromId);
      if (users.size) message.reactions[emoji] = [...users];
      else delete message.reactions[emoji];
    } else if (payload.kind === "chat-edit") {
      if (message.deleted) return;
      let text = cleanText(payload.text, MAX_MESSAGE, "");
      if (payload.e2ee) {
        text = await decryptDirectFromPeer(fromId, payload.e2ee) || "Зашифрованное сообщение — не удалось расшифровать";
      }
      message.text = text;
      message.encrypted = Boolean(payload.e2ee);
      message.editedAt = Number(payload.editedAt) || now();
    } else if (payload.kind === "chat-delete") {
      message.deleted = true;
      message.text = "";
      message.attachments = [];
      message.reactions = {};
      message.pinned = false;
    } else if (payload.kind === "chat-pin") {
      message.pinned = payload.pinned === true;
    }
    saveStateSoon();
    if (runtime.activeChat === fromId) renderChat();
    else renderConversations();
    if (runtime.page === "games") renderGameMiniChat();
  }

  function receiveTyping(payload, fromId) {
    const gamePeer = gameChatPeer();
    const inGameChat = runtime.page === "games" && gamePeer?.id === fromId;
    if (runtime.activeChat !== fromId && !inGameChat) return;
    const previous = runtime.typing.get(fromId);
    if (previous) clearTimeout(previous);
    runtime.typing.set(fromId, setTimeout(() => {
      runtime.typing.delete(fromId);
      if (runtime.activeChat === fromId) renderChat();
      if (runtime.page === "games" && gameChatPeer()?.id === fromId) renderGameMiniChat();
    }, 2800));
    if (runtime.activeChat === fromId) renderChat();
    if (inGameChat) renderGameMiniChat();
  }

  function schedulePresence(delay = 900) {
    if (runtime.presenceTimer) clearTimeout(runtime.presenceTimer);
    runtime.presenceTimer = setTimeout(() => {
      runtime.presenceTimer = 0;
      broadcastPresence();
    }, delay);
  }

  function presencePayload() {
    const selfProfile = publicProfile({
      hops: 0,
      online: true,
      profileMedia: searchableProfileMedia(state.identity.media),
    });
    selfProfile.avatar = null;
    const entries = [selfProfile];
    const contacts = state.settings.relayChain
      ? contactList()
          .filter((contact) => contact.chainVisible && contact.hops <= state.settings.chainDepth)
          .sort((first, second) => first.hops - second.hops)
          .slice(0, 160)
      : [];
    for (const contact of contacts) {
      entries.push({
        id: contact.id,
        name: contact.name,
        status: contact.status,
        color: contact.color,
        emoji: contact.emoji,
        chainVisible: true,
        chainChat: contact.allowChainChat !== false,
        e2eePublic: contact.e2eePublic || null,
        mediaSearch: contact.mediaSearch === true,
        // Presence relays only shared albums, never private profile metadata.
        profileMedia: contact.mediaSearch === true ? searchableProfileMedia(contact.profileMedia) : null,
        hops: contact.hops,
        online: isOnline(contact),
      });
    }
    return { type: "presence", msgId: uid("presence-"), at: now(), profiles: entries };
  }

  function broadcastPresence() {
    if (!runtime.links.size) return;
    const payload = presencePayload();
    for (const link of runtime.links.values()) sendDirect(link, payload);
  }

  function flushUndelivered() {
    if (now() - (runtime.lastFlushAt || 0) < 8000) return;
    runtime.lastFlushAt = now();
    const cutoff = now() - 24 * 60 * 60 * 1000;
    let sent = 0;
    for (const [peerId, conversation] of Object.entries(state.conversations)) {
      if (!contactById(peerId)) continue;
      for (const message of conversation.messages) {
        if (!message.mine || message.delivered) continue;
        if (message.kind !== "chat" && message.kind !== "sticker") continue;
        if (message.attachments?.length) continue;
        if (message.at < cutoff) continue;
        if (message.encrypted && !message.e2ee) continue;
        try {
          sendToPeer(peerId, {
            kind: "chat",
            id: message.id,
            text: message.e2ee ? "" : message.text,
            e2ee: message.e2ee || null,
            sticker: message.sticker || undefined,
            at: message.at,
            replyTo: replyToForWire(message.replyTo),
          });
          sent += 1;
        } catch {
          /* route is not available yet */
        }
        if (sent >= 20) return;
      }
    }
  }

  function addSystemMessage(peerId, text) {
    addMessage(peerId, {
      id: uid("sys-"),
      from: state.identity.id,
      text,
      at: now(),
      mine: false,
      delivered: true,
      kind: "system",
    });
    if (runtime.activeChat === peerId) renderChat();
    renderConversations();
  }

  /* ------------------------------------------------------------------ */
  /* Invitations and connection setup                                    */
  /* ------------------------------------------------------------------ */

  function waitForIce(pc, timeout = 9000) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") {
        resolve();
        return;
      }
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", check);
        pc.removeEventListener("icecandidate", candidate);
        resolve();
      };
      const check = () => {
        if (pc.iceGatheringState === "complete") done();
      };
      const candidate = (event) => {
        if (!event.candidate) done();
      };
      const timer = setTimeout(done, timeout);
      pc.addEventListener("icegatheringstatechange", check);
      pc.addEventListener("icecandidate", candidate);
    });
  }

  async function signalRequest(action, options = {}) {
    const init = { cache: "no-store", credentials: "same-origin", ...options };
    if (init.body) {
      init.headers = { "Content-Type": "application/json", ...(init.headers || {}) };
    }
    const response = await fetch(`${SIGNAL_BASE}/${action}`, init);
    let data = null;
    try { data = await response.json(); } catch { /* not JSON */ }
    if (!response.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || `Сигнальный сервер: HTTP ${response.status}`);
    }
    return data;
  }

  async function pairRequest(action, options = {}) {
    const init = { cache: "no-store", credentials: "same-origin", ...options };
    if (init.body) init.headers = { "Content-Type": "application/json", ...(init.headers || {}) };
    if (!init.signal && typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      init.signal = AbortSignal.timeout(8000);
    }
    let response;
    try {
      response = await fetch(`${PAIR_BASE}/${action}`, init);
    } catch {
      runtime.autoReconnectDisabledUntil = now() + 2 * 60 * 1000;
      const error = new Error("pair signaling unavailable");
      error.code = "unavailable";
      throw error;
    }
    const type = String(response.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("json")) {
      runtime.autoReconnectDisabledUntil = now() + 10 * 60 * 1000;
      const error = new Error("pair signaling unavailable");
      error.code = "unavailable";
      throw error;
    }
    let data = null;
    try { data = await response.json(); } catch { /* handled below */ }
    if (response.status === 404) {
      // Our server returns this exact message for an empty mailbox. Any other
      // JSON 404 means the endpoint itself is missing.
      if (/^pair not found$/i.test(String(data?.error || ""))) {
        const error = new Error("pair not found");
        error.notFound = true;
        throw error;
      }
      runtime.autoReconnectDisabledUntil = now() + 10 * 60 * 1000;
      const error = new Error("pair signaling unavailable");
      error.code = "unavailable";
      throw error;
    }
    if (!response.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || `pair HTTP ${response.status}`);
    }
    return data;
  }

  async function autoPairKey(peerId) {
    const source = [state.identity.id, peerId].sort().join("|");
    let hex = "";
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
      hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch {
      let first = 2166136261;
      let second = 2246822519;
      for (let index = 0; index < source.length; index += 1) {
        const code = source.charCodeAt(index);
        first = Math.imul(first ^ code, 16777619) >>> 0;
        second = Math.imul(second ^ code, 2246822519) >>> 0;
      }
      hex = `${first.toString(16).padStart(8, "0")}${second.toString(16).padStart(8, "0")}`;
    }
    return `PAIR-${hex.slice(0, 24).toUpperCase()}`;
  }

  function waitForAutoLink(current, timeout) {
    return new Promise((resolve) => {
      const started = now();
      const timer = setInterval(() => {
        if (
          current.stopped ||
          current.link?.channel?.readyState === "open" ||
          now() - started >= timeout
        ) {
          clearInterval(timer);
          resolve();
        }
      }, 250);
    });
  }

  async function autoOfferPair(current, contact) {
    const pc = createPeerConnection();
    const link = makeLink(pc, "offer", current.peerId, contact);
    const channel = pc.createDataChannel("infinity-social", { ordered: true });
    bindDataChannel(link, channel);
    current.pc = pc;
    current.link = link;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIce(pc, 6000);
    if (current.stopped || isOnline(contact)) return;
    const sdp = pc.localDescription?.sdp || "";
    if (!/a=candidate/i.test(sdp)) return;
    const invite = {
      format: FORMAT_INVITE,
      version: 2,
      kind: "invite",
      inviteId: uid("auto-invite-"),
      sessionId: runtime.sessionId,
      createdAt: now(),
      expiresAt: now() + INVITE_TTL,
      profile: publicProfile({ profileMedia: null, activeAvatarId: "" }),
      settings: {
        chainVisible: state.settings.chainVisible,
        chainChat: state.settings.chainChat,
        chainDepth: state.settings.chainDepth,
      },
      offer: { type: pc.localDescription.type, sdp },
    };
    current.invite = invite;
    await pairRequest("publish", {
      method: "POST",
      body: JSON.stringify({ pair: current.pair, role: "offer", payload: invite }),
    });
    const deadline = now() + AUTO_RECONNECT_WAIT;
    while (!current.stopped && now() < deadline) {
      await sleep(1400);
      if (current.stopped || isOnline(contact) || link.channel?.readyState === "open") return;
      let data = null;
      try {
        data = await pairRequest(`get?pair=${encodeURIComponent(current.pair)}`, { method: "GET" });
      } catch (error) {
        if (error.code === "unavailable") return;
        if (error.notFound) continue;
        throw error;
      }
      const answer = data?.answer;
      if (
        answer &&
        answer.profile?.id === current.peerId &&
        answer.answer?.type === "answer" &&
        (!answer.inviteId || answer.inviteId === invite.inviteId)
      ) {
        await pc.setRemoteDescription(answer.answer);
        await waitForAutoLink(current, 14000);
        return;
      }
    }
  }

  async function autoAnswerPair(current, offer) {
    if (!offer || offer.offer?.type !== "offer" || typeof offer.offer.sdp !== "string") return;
    const contact = contactById(current.peerId) || offer.profile || { id: current.peerId, name: "Друг" };
    const pc = createPeerConnection();
    const link = makeLink(pc, "answer", current.peerId, contact);
    pc.addEventListener("datachannel", (event) => bindDataChannel(link, event.channel));
    current.pc = pc;
    current.link = link;
    await pc.setRemoteDescription(offer.offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIce(pc, 6000);
    if (current.stopped) return;
    const sdp = pc.localDescription?.sdp || "";
    if (!/a=candidate/i.test(sdp)) return;
    const answerFile = {
      format: FORMAT_ANSWER,
      version: 2,
      kind: "answer",
      inviteId: offer.inviteId || uid("auto-invite-"),
      sessionId: runtime.sessionId,
      inReplyToSession: offer.sessionId || "",
      createdAt: now(),
      expiresAt: now() + INVITE_TTL,
      profile: publicProfile({ profileMedia: null, activeAvatarId: "" }),
      answer: { type: pc.localDescription.type, sdp },
    };
    await pairRequest("publish", {
      method: "POST",
      body: JSON.stringify({ pair: current.pair, role: "answer", payload: answerFile }),
    });
    await waitForAutoLink(current, 15000);
  }

  async function autoWaitForOffer(current, contact) {
    const deadline = now() + AUTO_RECONNECT_POLL;
    while (!current.stopped && now() < deadline) {
      await sleep(1500);
      if (current.stopped || isOnline(contact)) return;
      let data = null;
      try {
        data = await pairRequest(`get?pair=${encodeURIComponent(current.pair)}`, { method: "GET" });
      } catch (error) {
        if (error.code === "unavailable") return;
        if (error.notFound) continue;
        throw error;
      }
      const offer = data?.offer;
      if (offer && offer.profile?.id === current.peerId && offer.offer?.type === "offer") {
        await autoAnswerPair(current, offer);
        return;
      }
    }
  }

  async function autoReconnectPeer(peerId) {
    const contact = contactById(peerId);
    if (!contact?.direct || isOnline(contact)) return;
    if (runtime.pendingOut || runtime.pendingIn || runtime.idRoom) return;
    if (now() < (runtime.autoReconnectDisabledUntil || 0)) return;
    if (runtime.autoReconnectBusy || runtime.autoReconnectCurrent) return;
    runtime.autoReconnectBusy = true;
    runtime.autoReconnectPeers.add(peerId);
    renderFriends();
    renderConversations();
    const current = { peerId, stopped: false, pc: null, link: null, invite: null, pair: "", startedAt: now() };
    runtime.autoReconnectCurrent = current;
    try {
      current.pair = await autoPairKey(peerId);
      let existing = null;
      try {
        existing = await pairRequest(`get?pair=${encodeURIComponent(current.pair)}`, { method: "GET" });
      } catch (error) {
        if (error.code === "unavailable") return;
        if (!error.notFound) throw error;
      }
      const offer = existing?.offer;
      if (offer && offer.profile?.id === peerId && offer.offer?.type === "offer") {
        await autoAnswerPair(current, offer);
        return;
      }
      if (state.identity.id > peerId) {
        await autoWaitForOffer(current, contact);
        return;
      }
      await autoOfferPair(current, contact);
    } catch (error) {
      if (error?.code !== "unavailable") {
        console.warn("infinity-social: auto reconnect failed", error?.message || error);
      }
    } finally {
      if (current.link?.channel?.readyState !== "open") {
        try { current.pc?.close(); } catch { /* ignore */ }
      }
      const linked = runtime.links.get(peerId)?.channel?.readyState === "open";
      if (!linked && current.invite && state.identity.id < peerId) {
        void pairRequest("close", {
          method: "POST",
          body: JSON.stringify({ pair: current.pair }),
        }).catch(() => {});
      }
      if (linked) {
        runtime.autoReconnectFailures.delete(peerId);
        runtime.autoReconnectNextAt.delete(peerId);
      } else {
        const failures = (runtime.autoReconnectFailures.get(peerId) || 0) + 1;
        runtime.autoReconnectFailures.set(peerId, failures);
        runtime.autoReconnectNextAt.set(peerId, now() + Math.min(5 * 60 * 1000, 15000 * (2 ** Math.min(failures, 4))));
      }
      if (runtime.autoReconnectCurrent === current) runtime.autoReconnectCurrent = null;
      runtime.autoReconnectPeers.delete(peerId);
      runtime.autoReconnectBusy = false;
      renderFriends();
      renderConversations();
      scheduleAutoReconnect(false);
    }
  }

  async function runAutoReconnect() {
    runtime.autoReconnectTimer = 0;
    if (!webRtcSupported) return;
    if (now() < (runtime.autoReconnectDisabledUntil || 0)) {
      scheduleAutoReconnect(false);
      return;
    }
    if (runtime.autoReconnectBusy || runtime.autoReconnectCurrent || runtime.pendingOut || runtime.pendingIn || runtime.idRoom) {
      scheduleAutoReconnect(false);
      return;
    }
    const current = now();
    const candidates = directContacts().filter((contact) => (
      !isOnline(contact) &&
      current >= (runtime.autoReconnectNextAt.get(contact.id) || 0) &&
      current - (runtime.autoReconnectLastAttempt.get(contact.id) || 0) >= AUTO_RECONNECT_MIN_GAP
    ));
    if (!candidates.length) {
      scheduleAutoReconnect(false);
      return;
    }
    candidates.sort((first, second) => (
      (runtime.autoReconnectLastAttempt.get(first.id) || 0) - (runtime.autoReconnectLastAttempt.get(second.id) || 0)
    ));
    const peer = candidates[0];
    runtime.autoReconnectLastAttempt.set(peer.id, now());
    try {
      await autoReconnectPeer(peer.id);
    } finally {
      scheduleAutoReconnect(false);
    }
  }

  function scheduleAutoReconnect(force = false) {
    if (runtime.autoReconnectTimer) {
      if (!force) return;
      clearTimeout(runtime.autoReconnectTimer);
      runtime.autoReconnectTimer = 0;
    }
    runtime.autoReconnectTimer = setTimeout(() => {
      runtime.autoReconnectTimer = 0;
      void runAutoReconnect();
    }, force ? 120 : AUTO_RECONNECT_INTERVAL);
  }

  function cancelAutoReconnectFor(peerId, link = null) {
    const current = runtime.autoReconnectCurrent;
    if (current && current.peerId === peerId) {
      if (link && current.link === link) {
        runtime.autoReconnectPeers.delete(peerId);
        return;
      }
      current.stopped = true;
      try { current.pc?.close(); } catch { /* ignore */ }
    }
    runtime.autoReconnectPeers.delete(peerId);
  }

  function stopAutoReconnect() {
    const current = runtime.autoReconnectCurrent;
    if (current) {
      current.stopped = true;
      try { current.pc?.close(); } catch { /* ignore */ }
    }
    if (runtime.autoReconnectTimer) {
      clearTimeout(runtime.autoReconnectTimer);
      runtime.autoReconnectTimer = 0;
    }
    runtime.autoReconnectPeers.clear();
  }

  function makeRoomId() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(6);
    try { crypto.getRandomValues(bytes); } catch {
      for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
    }
    const chars = [...bytes].map((value) => alphabet[value % alphabet.length]);
    return `${chars.slice(0, 3).join("")}-${chars.slice(3).join("")}`;
  }

  function stopIdInvite(closeRoom = true) {
    const room = runtime.idRoom;
    if (!room) return;
    if (room.pollTimer) clearInterval(room.pollTimer);
    runtime.idRoom = null;
    if (closeRoom) {
      void signalRequest("close", {
        method: "POST",
        body: JSON.stringify({ room: room.room }),
      }).catch(() => {});
    }
  }

  function abandonIdInvite() {
    runtime.idRun = (runtime.idRun || 0) + 1;
    runtime.inviteBusy = false;
    stopIdInvite(true);
    cancelPending("out");
  }

  function setIdInviteStatus(html) {
    const status = $("#id-invite-status");
    if (status) status.innerHTML = html;
  }

  function showIdInviteModal(room, preparing = false) {
    openModal({
      title: "Пригласить по ID",
      subtitle: "Основной способ: покажите короткий ID другу. Как только он введёт его и подтвердит — соединение установится само.",
      icon: "fa-id-card",
      body: `
        <div class="dc-id-card">
          <span class="dc-id-label">ID приглашения</span>
          <div class="dc-id-code" id="id-invite-code">${escapeHtml(room)}</div>
          <div class="dc-id-status" id="id-invite-status">${preparing
            ? `<i class="fas fa-circle-notch fa-spin"></i> Готовим соединение…`
            : `<i class="fas fa-circle-notch fa-spin"></i> Ожидаем подтверждения…`}</div>
          <div class="dc-id-steps">
            <span><b>1</b> Скопируйте ID</span>
            <span><b>2</b> Отправьте другу</span>
            <span><b>3</b> Друг введёт его в «Друзья → Ввести ID»</span>
          </div>
          <p class="dc-invite-hint"><i class="fas fa-circle-info"></i> ID действует 10 минут. Закрытие окна не отменяет приглашение; для отмены нажмите «Отменить».</p>
        </div>`,
      onClose: () => {
        const active = runtime.idRoom;
        if (!active) {
          runtime.idRun = (runtime.idRun || 0) + 1;
          runtime.inviteBusy = false;
          cancelPending("out");
          return;
        }
        if (active.success) {
          runtime.idRoom = null;
          const pending = runtime.pendingOut;
          if (pending) {
            // Do not kill a slow ICE/TURN connection after a fixed few
            // seconds. Only clean up when the PC has actually failed.
            setTimeout(() => {
              if (runtime.pendingOut !== pending) return;
              const state = pending.pc?.connectionState;
              if (
                pending.link?.channel?.readyState !== "open" &&
                (state === "failed" || state === "closed" || state === "disconnected")
              ) {
                cancelPending("out");
              }
            }, 90000);
          }
          return;
        }
        // An active ID must survive closing the dialog, even while ICE is still
        // being gathered. The pending card in Friends and the “Пригласить по
        // ID” button reopen it. Only “Отменить” explicitly destroys it.
        active.modalClosed = true;
        toast("ID остаётся активным ещё 10 минут — открыть можно в «Друзьях»", "info");
        renderPending();
      },
      actions: [
        {
          label: "Скопировать ID",
          icon: "fa-copy",
          primary: true,
          onClick: async () => {
            const effectiveRoom = runtime.idRoom?.room || room;
            const copied = await copyText(effectiveRoom);
            toast(copied ? "ID скопирован" : "Не удалось скопировать", copied ? "success" : "error");
          },
        },
        {
          label: "Новый ID",
          icon: "fa-rotate",
          onClick: () => {
            abandonIdInvite();
            closeModal();
            void startIdInvite({ force: true });
          },
        },
        {
          label: "Текстовый код",
          icon: "fa-file-lines",
          onClick: () => {
            abandonIdInvite();
            closeModal();
            void createInvite();
          },
        },
        { label: "Отменить", icon: "fa-xmark", onClick: () => { abandonIdInvite(); closeModal(); } },
      ],
    });
  }

  function pollIdInvite(idRoom) {
    if (idRoom.pollTimer) return;
    let failures = 0;
    idRoom.pollTimer = setInterval(async () => {
      if (runtime.idRoom !== idRoom) {
        if (idRoom.pollTimer) clearInterval(idRoom.pollTimer);
        idRoom.pollTimer = 0;
        return;
      }
      if (idRoom.importing) return;
      if (idRoom.expiresAt && now() >= idRoom.expiresAt) {
        if (idRoom.pollTimer) clearInterval(idRoom.pollTimer);
        idRoom.pollTimer = 0;
        runtime.idRoom = null;
        cancelPending("out");
        const status = $("#id-invite-status");
        if (status) status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> ID истёк — создайте новый`;
        toast("ID приглашения истёк — создайте новый", "info");
        renderPending();
        return;
      }
      const status = $("#id-invite-status");
      try {
        const data = await signalRequest(`room?room=${encodeURIComponent(idRoom.room)}`, { method: "GET" });
        failures = 0;
        if (data.answer) {
          const signature = `${data.answer.inviteId || ""}|${data.answer.createdAt || 0}|${String(data.answer.answer?.sdp || "").length}`;
          if (signature !== idRoom.lastAnswerSig) {
            idRoom.lastAnswerSig = signature;
            idRoom.importing = true;
            if (status) status.innerHTML = `<i class="fas fa-circle-check"></i> Друг подтвердил, соединяем…`;
            let result = null;
            try {
              result = await importAnswer(data.answer, { modal: false });
            } finally {
              idRoom.importing = false;
            }
            if (result) {
              idRoom.success = true;
              if (idRoom.pollTimer) clearInterval(idRoom.pollTimer);
              idRoom.pollTimer = 0;
              void signalRequest("close", { method: "POST", body: JSON.stringify({ room: idRoom.room }) }).catch(() => {});
              toast("Друг подтвердил подключение", "success");
              if (!dom.modalRoot.hidden && $("#id-invite-code", dom.modalRoot)) closeModal();
              else runtime.idRoom = null;
              renderPending();
            } else if (status) {
              status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Ответ не подошёл — ждём повторный`;
            }
          }
        }
      } catch (error) {
        failures += 1;
        if (/not found|404|не найден/i.test(String(error?.message || ""))) {
          if (idRoom.pollTimer) clearInterval(idRoom.pollTimer);
          idRoom.pollTimer = 0;
          if (runtime.idRoom === idRoom) runtime.idRoom = null;
          cancelPending("out");
          if (status) status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> ID истёк или закрыт — создайте новый`;
          toast("ID истёк или закрыт — создайте новый", "info");
          renderPending();
          return;
        }
        if (status && failures < 3) {
          status.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> Ожидаем подтверждения…`;
        } else if (status) {
          status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Сигнальный сервер недоступен`;
        }
      }
    }, 1500);
  }

  async function startIdInvite(options = {}) {
    const force = options.force === true;
    if (runtime.inviteBusy && !force) {
      toast("Уже создаём ID — подождите пару секунд", "info");
      return;
    }
    if (runtime.idRoom && runtime.idRoom.expiresAt && now() >= runtime.idRoom.expiresAt) {
      abandonIdInvite();
    }
    if (runtime.idRoom) {
      if (!force) {
        const visible = !dom.modalRoot.hidden && Boolean($("#id-invite-code", dom.modalRoot));
        if (visible) {
          toast("ID уже на экране — отправьте его другу", "info");
        } else {
          showIdInviteModal(runtime.idRoom.room, !runtime.idRoom.invite);
          if (runtime.idRoom.invite && !runtime.idRoom.pollTimer) pollIdInvite(runtime.idRoom);
        }
        return;
      }
      abandonIdInvite();
    }
    const runToken = (runtime.idRun || 0) + 1;
    runtime.idRun = runToken;
    runtime.inviteBusy = true;
    const room = makeRoomId();
    const idRoom = {
      room,
      invite: null,
      pollTimer: 0,
      success: false,
      importing: false,
      lastAnswerSig: "",
      expiresAt: now() + 10 * 60 * 1000,
    };
    runtime.idRoom = idRoom;
    showIdInviteModal(room, true);
    try {
      const invite = await createInvite({ modal: false, download: false, replace: true, mode: "id", quiet: true });
      if (runtime.idRun !== runToken) return;
      if (!invite) {
        if (runtime.idRoom === idRoom) stopIdInvite(false);
        setIdInviteStatus(`<i class="fas fa-triangle-exclamation"></i> Не удалось создать приглашение. Нажмите «Новый ID» или откройте текстовый код.`);
        return;
      }
      idRoom.invite = invite;
      if (runtime.pendingOut) runtime.pendingOut.mode = "id";
      renderPending();
      let published = false;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        if (runtime.idRun !== runToken) return;
        try {
          await signalRequest("publish", {
            method: "POST",
            body: JSON.stringify({ room: idRoom.room, role: "offer", payload: invite }),
          });
          published = true;
          break;
        } catch (error) {
          if (/exists/i.test(String(error?.message || "")) && attempt < 4) {
            idRoom.room = makeRoomId();
            const code = $("#id-invite-code");
            if (code) code.textContent = idRoom.room;
            continue;
          }
          throw error;
        }
      }
      if (runtime.idRun !== runToken) return;
      if (!published) throw new Error("не удалось опубликовать ID");
      setIdInviteStatus(`<i class="fas fa-circle-notch fa-spin"></i> Ожидаем подтверждения…`);
      pollIdInvite(idRoom);
    } catch (error) {
      if (runtime.idRun !== runToken) return;
      if (runtime.idRoom === idRoom) {
        stopIdInvite(false);
        cancelPending("out");
        setIdInviteStatus(`<i class="fas fa-triangle-exclamation"></i> ${escapeHtml(error.message || "ID-сервер недоступен")}. Нажмите «Новый ID» или используйте текстовый код.`);
      }
      toast(`ID-сервер недоступен: ${error.message || error}`, "error");
    } finally {
      if (runtime.idRun === runToken) runtime.inviteBusy = false;
    }
  }

  function showJoinIdModal() {
    openModal({
      title: "Ввести ID",
      subtitle: "Введите короткий ID, который прислал друг, и нажмите «Подключиться».",
      icon: "fa-id-card",
      body: `
        <div class="dc-id-card">
          <label class="dc-id-label" for="id-join-input">ID приглашения</label>
          <input class="dc-id-input" id="id-join-input" type="text" maxlength="19" autocomplete="off" spellcheck="false" placeholder="ABC-123" />
          <div class="dc-id-status" id="id-join-status"></div>
        </div>`,
      onClose: () => {
        runtime.idJoinRoom = null;
      },
      actions: [
        {
          label: "Подключиться",
          icon: "fa-link",
          primary: true,
          onClick: () => { void joinIdRoom(); },
        },
        {
          label: "Текстовый код",
          icon: "fa-file-lines",
          onClick: () => {
            closeModal();
            showJoinInviteDialog();
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    setTimeout(() => $("#id-join-input")?.focus(), 80);
    $("#id-join-input")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void joinIdRoom();
      }
    });
  }

  async function joinIdRoom() {
    if (runtime.idJoinBusy) return;
    const input = $("#id-join-input");
    const status = $("#id-join-status");
    let room = String(input?.value || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (/^[A-Z0-9]{6}$/.test(room)) room = `${room.slice(0, 3)}-${room.slice(3)}`;
    if (!/^[A-Z0-9][A-Z0-9-]{3,18}$/.test(room)) {
      if (status) status.textContent = "Введите ID вида ABC-123";
      return;
    }
    runtime.idJoinBusy = true;
    if (status) status.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> Ищем приглашение…`;
    try {
      let data = null;
      let lastError = null;
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        if (!input?.isConnected) return;
        try {
          data = await signalRequest(`room?room=${encodeURIComponent(room)}`, { method: "GET" });
          if (data.offer) break;
        } catch (error) {
          lastError = error;
          // Keep waiting through 404/5xx/network hiccups until the deadline.
          // The offer may still be gathering ICE or the server may restart.
        }
        if (status) status.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> Ждём готовности приглашения…`;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
      if (!data?.offer) throw lastError || new Error("ID не найден или истёк");
      const answer = await importInvite(data.offer, { modal: false, download: false });
      if (!answer) throw new Error("Не удалось принять приглашение");
      try {
        await signalRequest("publish", {
          method: "POST",
          body: JSON.stringify({ room, role: "answer", payload: answer }),
        });
      } catch (error) {
        if (/exists/i.test(String(error.message || ""))) {
          throw new Error("ID уже использован другим участником — попросите новый ID");
        }
        throw error;
      }
      runtime.idJoinRoom = {
        room,
        peerId: data.offer.profile?.id || "",
        at: now(),
        expiresAt: now() + 2 * 60 * 1000,
      };
      if (status) status.innerHTML = `<i class="fas fa-circle-check"></i> Ответ отправлен. Ожидаем соединение…`;
    } catch (error) {
      if (status) status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> ${escapeHtml(error.message || String(error))}`;
    } finally {
      runtime.idJoinBusy = false;
    }
  }

  function inviteCodecApi() {
    return window.InfinityInviteCodec || null;
  }

  async function encodeSignalCode(kind, data) {
    const codec = inviteCodecApi();
    if (!codec || !data) return "";
    try {
      return await codec.encode(kind, data);
    } catch (error) {
      console.warn("infinity-social: invite codec failed", error);
      return "";
    }
  }

  function signalFriendlyText(code, kind) {
    const codec = inviteCodecApi();
    if (codec && code) return codec.friendlyText(code, kind);
    return code;
  }

  function showInviteModal(kind, data = null, code = "") {
    const isJoin = kind === "join";
    const isAnswer = kind === "answer";
    const title = isJoin ? "Принять приглашение" : isAnswer ? "Ответ для друга" : "Пригласить друга";
    const subtitle = isJoin
      ? "Вставьте текст приглашения или ответа. Файл тоже подойдёт."
      : isAnswer
        ? "Скопируйте ответ и отправьте пригласившему. Соединение установится автоматически."
        : "Скопируйте приглашение и отправьте другу любым способом. Ответ он пришлёт вам.";
    const signalText = code
      ? signalFriendlyText(code, isAnswer ? "answer" : "invite")
      : data
        ? JSON.stringify(data, null, 2)
        : "";
    const activeTab = isJoin ? "join" : "invite";
    const body = `
      <div class="dc-invite-dialog">
        <div class="dc-invite-tabs" role="tablist" aria-label="Приглашение">
          <button type="button" class="dc-invite-tab ${activeTab === "invite" ? "active" : ""}" data-invite-tab="invite" role="tab" aria-selected="${activeTab === "invite"}"><i class="fas fa-user-plus"></i> Пригласить</button>
          <button type="button" class="dc-invite-tab ${activeTab === "join" ? "active" : ""}" data-invite-tab="join" role="tab" aria-selected="${activeTab === "join"}"><i class="fas fa-file-import"></i> Принять</button>
        </div>
        <div class="dc-invite-pane" data-invite-pane="invite" ${activeTab === "invite" ? "" : "hidden"}>
          ${signalText
            ? `<textarea class="dc-invite-textarea dc-invite-code" id="invite-code-text" readonly spellcheck="false">${escapeHtml(signalText)}</textarea>
               <div class="dc-invite-actions">
                 <button type="button" class="btn btn-primary" data-invite-copy><i class="fas fa-copy"></i> Скопировать</button>
                 <button type="button" class="btn btn-secondary" data-invite-download><i class="fas fa-download"></i> Скачать файл</button>
                 ${isAnswer ? "" : `<button type="button" class="btn btn-ghost" data-invite-generate><i class="fas fa-rotate"></i> Новое приглашение</button>`}
               </div>
               <div class="dc-invite-counter">${signalText.length.toLocaleString("ru-RU")} символов</div>
               <p class="dc-invite-hint"><i class="fas fa-circle-info"></i> ${isAnswer ? "Не закрывайте приложение, пока пригласивший не вставит ответ." : "Код действует, пока приложение открыто. В одной сети он соединяется напрямую; через интернет может понадобиться TURN."}</p>`
            : `<div class="dc-invite-empty"><i class="fas fa-user-plus"></i><h3>Создайте приглашение</h3><p>Оно откроет прямой P2P-канал с другом.</p><button type="button" class="btn btn-primary" data-invite-generate><i class="fas fa-plus"></i> Создать приглашение</button></div>`}
        </div>
        <div class="dc-invite-pane" data-invite-pane="join" ${activeTab === "join" ? "" : "hidden"}>
          <p class="dc-invite-hint"><i class="fas fa-paste"></i> Вставьте приглашение или ответ целиком — приложение само найдёт код.</p>
          <textarea class="dc-invite-textarea dc-invite-join" id="invite-join-input" placeholder="INF1... или JSON-файл" spellcheck="false"></textarea>
          <div class="dc-invite-actions">
            <button type="button" class="btn btn-primary" data-invite-import><i class="fas fa-file-import"></i> Импортировать</button>
            <button type="button" class="btn btn-secondary" data-invite-file><i class="fas fa-folder-open"></i> Выбрать файл</button>
          </div>
          <div class="dc-invite-status" id="invite-join-status" role="status"></div>
        </div>
      </div>
    `;
    openModal({
      title,
      subtitle,
      icon: isJoin ? "fa-file-import" : isAnswer ? "fa-file-circle-check" : "fa-user-plus",
      body,
      wide: true,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    const root = dom.modalRoot;
    const panes = $$("[data-invite-pane]", root);
    const tabs = $$("[data-invite-tab]", root);
    const activate = (name) => {
      tabs.forEach((tab) => {
        const active = tab.dataset.inviteTab === name;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      });
      panes.forEach((pane) => { pane.hidden = pane.dataset.invitePane !== name; });
    };
    tabs.forEach((tab) => tab.addEventListener("click", () => activate(tab.dataset.inviteTab)));
    const codeText = () => $("#invite-code-text", root)?.value || "";
    const selectCode = () => {
      const textarea = $("#invite-code-text", root);
      if (!textarea) return;
      textarea.focus();
      textarea.select();
    };
    $("[data-invite-copy]", root)?.addEventListener("click", async () => {
      const text = codeText();
      const copied = await copyText(text);
      toast(copied ? "Приглашение скопировано" : "Не удалось скопировать", copied ? "success" : "error");
    });
    $("[data-invite-download]", root)?.addEventListener("click", () => {
      if (!data) return;
      downloadJson(data, `${isAnswer ? "infinity-answer" : "infinity-invite"}-${slug(state.identity.name)}-${String(data.inviteId || "").slice(-6)}.json`);
    });
    $("[data-invite-generate]", root)?.addEventListener("click", () => {
      closeModal();
      void createInvite();
    });
    $("[data-invite-file]", root)?.addEventListener("click", () => dom.signalFile.click());
    $("[data-invite-import]", root)?.addEventListener("click", async () => {
      const input = $("#invite-join-input", root);
      const status = $("#invite-join-status", root);
      const text = input?.value.trim() || "";
      if (!text) {
        if (status) status.textContent = "Вставьте код приглашения или ответа.";
        return;
      }
      if (status) status.textContent = "Проверяем…";
      const result = await importSignal(text);
      if (status && !result) status.textContent = "Не удалось импортировать.";
    });
    $("[data-invite-copy]", root)?.addEventListener("dblclick", selectCode);
    if (activeTab === "join") setTimeout(() => $("#invite-join-input", root)?.focus(), 80);
  }

  function showJoinInviteDialog() {
    showInviteModal("join");
  }

  async function createInvite(options = {}) {
    if (!webRtcSupported) {
      toast("WebRTC недоступен: приглашения не работают в этой сборке", "error");
      return null;
    }
    stopAutoReconnect();
    if (runtime.pendingOut) {
      if (options.replace === true) {
        cancelPending("out");
      } else {
        const replace = await confirmDialog({
          title: "Создать новое приглашение?",
          message: "Текущее непринятое приглашение будет отменено. Продолжить?",
          confirmText: "Создать",
        });
        if (!replace) return null;
        cancelPending("out");
      }
    }
    const inviteId = uid("invite-");
    const pc = createPeerConnection();
    const link = makeLink(pc, "offer");
    const channel = pc.createDataChannel("infinity-social", { ordered: true });
    bindDataChannel(link, channel);
    const pending = {
      inviteId,
      sessionId: runtime.sessionId,
      pc,
      link,
      file: null,
      code: "",
      mode: options.mode === "id" ? "id" : "",
      answerImported: false,
      expectedPeerId: "",
      createdAt: now(),
      expiresAt: now() + INVITE_TTL,
    };
    runtime.pendingOut = pending;
    renderPending();
    if (options.quiet !== true) toast("Создаём P2P-приглашение и собираем ICE-кандидаты…", "info");
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIce(pc);
      if (runtime.pendingOut !== pending || pending.pc !== pc) {
        try { pc.close(); } catch { /* ignore */ }
        return null;
      }
      if (pc.localDescription === null) throw new Error("Не удалось создать offer");
      if (!/a=candidate/i.test(pc.localDescription.sdp || "")) {
        toast("ICE не собрал кандидатов. Приглашение может не подключиться — проверьте STUN/TURN.", "error");
      }
      const invite = {
        format: FORMAT_INVITE,
        version: 2,
        kind: "invite",
        inviteId,
        sessionId: runtime.sessionId,
        createdAt: pending.createdAt,
        expiresAt: pending.expiresAt,
        profile: publicProfile({ profileMedia: null, activeAvatarId: "" }),
        settings: {
          chainVisible: state.settings.chainVisible,
          chainChat: state.settings.chainChat,
          chainDepth: state.settings.chainDepth,
        },
        offer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      };
      pending.file = invite;
      pending.code = await encodeSignalCode("invite", invite);
      saveStateSoon();
      if (options.download === true) downloadJson(invite, `infinity-invite-${slug(state.identity.name)}-${inviteId.slice(-6)}.json`);
      if (options.modal !== false) showInviteModal("invite", invite, pending.code);
      renderPending();
      if (options.quiet !== true) toast(pending.code ? "Приглашение создано" : "Файл приглашения создан", "success");
      return invite;
    } catch (error) {
      console.error("infinity-social: invite failed", error);
      if (runtime.pendingOut?.link === link) runtime.pendingOut = null;
      try { pc.close(); } catch { /* ignore */ }
      renderPending();
      toast(`Не удалось создать приглашение: ${error.message || error}`, "error");
      return null;
    }
  }

  async function importSignal(data, options = {}) {
    let signal = data;
    if (typeof signal === "string") {
      const text = signal.trim();
      if (!text) {
        toast("Вставьте приглашение или ответ", "error");
        return null;
      }
      try {
        signal = JSON.parse(text);
      } catch {
        const codec = inviteCodecApi();
        if (!codec || !codec.findCode(text)) {
          toast("Это не код Infinity Social и не JSON-файл приглашения", "error");
          return null;
        }
        try {
          const payload = await codec.decode(text);
          signal = codec.toLegacy(payload);
        } catch (error) {
          toast(error.message || "Не удалось прочитать приглашение", "error");
          return null;
        }
      }
    }
    if (!signal || typeof signal !== "object") {
      toast("Некорректный файл", "error");
      return null;
    }
    if (signal.format === FORMAT_INVITE) {
      return importInvite(signal, options);
    }
    if (signal.format === FORMAT_ANSWER) {
      return importAnswer(signal, options);
    }
    if (signal.format === FORMAT_BACKUP) {
      toast("Это резервная копия, а не приглашение. Импортируйте её в настройках.", "error");
      return null;
    }
    toast("Неизвестный формат файла. Ожидается приглашение или ответ Infinity Social.", "error");
    return null;
  }

  async function importInvite(invite, options = {}) {
    if (!webRtcSupported) {
      toast("WebRTC недоступен: импорт приглашения невозможен", "error");
      return null;
    }
    if (!invite.profile || !invite.profile.id || invite.profile.id === state.identity.id) {
      toast("Приглашение создано для того же узла", "error");
      return null;
    }
    cancelAutoReconnectFor(invite.profile.id);
    if (!invite.offer || invite.offer.type !== "offer" || typeof invite.offer.sdp !== "string") {
      toast("В приглашении нет корректного offer", "error");
      return null;
    }
    if (invite.expiresAt && now() > Number(invite.expiresAt)) {
      toast("Срок действия приглашения истёк — попросите новое", "error");
      return null;
    }
    if (!/a=candidate/i.test(invite.offer.sdp)) {
      toast("В приглашении нет ICE-кандидатов. Проверьте сеть, STUN/TURN или создайте файл заново.", "error");
    }
    if (runtime.pendingIn) {
      const replace = await confirmDialog({
        title: "Заменить ожидающее приглашение?",
        message: "Текущий ответ ещё не отправлен. Заменить его новым?",
        confirmText: "Заменить",
      });
      if (!replace) return null;
      cancelPending("in");
    }
    const pc = createPeerConnection();
    const link = makeLink(pc, "answer", invite.profile.id, invite.profile);
    pc.addEventListener("datachannel", (event) => bindDataChannel(link, event.channel));
    const pending = {
      inviteId: invite.inviteId || uid("invite-"),
      sessionId: runtime.sessionId,
      remoteSessionId: invite.sessionId || "",
      pc,
      link,
      file: null,
      code: "",
      expectedPeerId: invite.profile.id,
      remoteProfile: invite.profile,
      createdAt: now(),
      expiresAt: now() + INVITE_TTL,
    };
    runtime.pendingIn = pending;
    upsertContact(invite.profile, { direct: true, online: false, hops: 1 });
    renderPending();
    toast("Создаём ответ на приглашение…", "info");
    try {
      await pc.setRemoteDescription(invite.offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIce(pc);
      if (runtime.pendingIn !== pending || pending.pc !== pc) {
        try { pc.close(); } catch { /* ignore */ }
        return null;
      }
      if (pc.localDescription === null) throw new Error("Не удалось создать answer");
      const answerFile = {
        format: FORMAT_ANSWER,
        version: 2,
        kind: "answer",
        inviteId: pending.inviteId,
        sessionId: runtime.sessionId,
        inReplyToSession: pending.remoteSessionId || "",
        createdAt: pending.createdAt,
        expiresAt: pending.expiresAt,
        profile: publicProfile({ profileMedia: null, activeAvatarId: "" }),
        answer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      };
      pending.file = answerFile;
      pending.code = await encodeSignalCode("answer", answerFile);
      saveStateSoon();
      if (options.download === true) downloadJson(answerFile, `infinity-answer-${slug(state.identity.name)}-${pending.inviteId.slice(-6)}.json`);
      if (options.modal !== false) showInviteModal("answer", answerFile, pending.code);
      renderPending();
      toast(pending.code ? "Ответ создан — скопируйте и отправьте" : "Файл ответа создан", "success");
      return answerFile;
    } catch (error) {
      console.error("infinity-social: invite import failed", error);
      if (runtime.pendingIn?.link === link) runtime.pendingIn = null;
      try { pc.close(); } catch { /* ignore */ }
      renderPending();
      toast(`Не удалось принять приглашение: ${error.message || error}`, "error");
      return null;
    }
  }

  async function importAnswer(answer, options = {}) {
    if (!answer.profile || !answer.profile.id) {
      toast("В ответе нет профиля", "error");
      return null;
    }
    cancelAutoReconnectFor(answer.profile.id);
    if (!answer.answer || answer.answer.type !== "answer" || typeof answer.answer.sdp !== "string") {
      toast("В файле нет корректного answer", "error");
      return null;
    }
    if (!/a=candidate/i.test(answer.answer.sdp)) {
      toast("В ответе нет ICE-кандидатов. Соединение может не установиться.", "error");
    }
    if (!runtime.pendingOut) {
      toast("Сначала создайте приглашение, на которое пришёл этот ответ", "error");
      return null;
    }
    if (answer.expiresAt && now() > Number(answer.expiresAt)) {
      toast("Срок действия ответа истёк — попросите другое приглашение", "error");
      return null;
    }
    const pending = runtime.pendingOut;
    if (pending.expiresAt && now() > pending.expiresAt) {
      cancelPending("out");
      toast("Приглашение истекло — создайте новое", "error");
      return null;
    }
    if (pending.answerImported) {
      toast("Ответ уже принят", "info");
      return { ok: true, peerId: answer.profile.id };
    }
    if (pending.answerImporting) return null;
    if (answer.inviteId && pending.inviteId && answer.inviteId !== pending.inviteId) {
      toast("Ответ относится к другому приглашению", "error");
      return null;
    }
    if (answer.inReplyToSession && pending.sessionId && answer.inReplyToSession !== pending.sessionId) {
      toast("Этот ответ создан для другого сеанса — попросите новое приглашение", "error");
      return null;
    }
    pending.answerImporting = true;
    pending.expectedPeerId = answer.profile.id;
    pending.link.expectedPeerId = answer.profile.id;
    pending.link.remoteProfile = answer.profile;
    upsertContact(answer.profile, { direct: true, online: false, hops: 1 });
    try {
      await pending.pc.setRemoteDescription(answer.answer);
      pending.answerImported = true;
      pending.answerImporting = false;
      saveStateSoon();
      if (options.modal !== false) {
        closeModal();
        toast("Ответ принят. Устанавливаем P2P-соединение...", "success");
      }
      renderPending();
      return { ok: true, peerId: answer.profile.id };
    } catch (error) {
      pending.answerImporting = false;
      console.error("infinity-social: answer import failed", error);
      toast(`Не удалось применить ответ: ${error.message || error}`, "error");
      return null;
    }
  }

  function cancelPending(which) {
    if ((which === "out" || which === "all") && runtime.pendingOut) {
      try { runtime.pendingOut.pc.close(); } catch { /* ignore */ }
      runtime.pendingOut = null;
    }
    if ((which === "in" || which === "all") && runtime.pendingIn) {
      try { runtime.pendingIn.pc.close(); } catch { /* ignore */ }
      runtime.pendingIn = null;
    }
    renderPending();
  }

  function expirePending() {
    const current = now();
    if (runtime.pendingOut?.expiresAt && current > runtime.pendingOut.expiresAt) {
      cancelPending("out");
      toast("Приглашение истекло — создайте новое", "info");
    }
    if (runtime.pendingIn?.expiresAt && current > runtime.pendingIn.expiresAt) {
      cancelPending("in");
      toast("Ответ истёк — попросите новое приглашение", "info");
    }
  }

  function showSignalModal(kind, data) {
    showInviteModal(kind, data, "");
  }

  function downloadJson(data, filename) {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) {
      console.warn("infinity-social: download failed", error);
      toast("Браузер не разрешил скачивание файла", "error");
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through */
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch {
      return false;
    }
  }

  async function readSignalFile(file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast("Файл слишком большой", "error");
      return;
    }
    try {
      const text = await file.text();
      await importSignal(text);
    } catch (error) {
      toast(`Не удалось прочитать файл: ${error.message || error}`, "error");
    }
  }

  function renderFeedDraft() {
    if (!dom.feedPreview) return;
    const sticker = stickerById(runtime.feedSticker);
    const fileCount = runtime.feedDraft.length;
    if (dom.feedAttachCount) {
      dom.feedAttachCount.hidden = fileCount === 0;
      dom.feedAttachCount.textContent = String(fileCount);
    }
    if (dom.feedAttach) {
      dom.feedAttach.classList.toggle("has-files", fileCount > 0);
      dom.feedAttach.title = fileCount
        ? `Прикреплено файлов: ${fileCount}`
        : "Прикрепить фото, видео или файл";
    }
    dom.feedPreview.hidden = runtime.feedDraft.length === 0 && !sticker;
    dom.feedPreview.innerHTML = `${sticker ? `<span class="dc-feed-preview-item"><span>${escapeHtml(sticker.emoji)}</span><button type="button" data-feed-sticker-remove title="Убрать стикер"><i class="fas fa-xmark"></i></button></span>` : ""}${runtime.feedDraft.map((item) => {
      const attachment = item.metadata;
      const blob = runtime.localBlobs.get(attachment.id);
      const url = blob ? attachmentUrl(attachment.id, blob) : "";
      const preview = attachment.kind === "image" && url
        ? `<img src="${escapeAttr(url)}" alt="" />`
        : attachment.kind === "video" && url
          ? `<video src="${escapeAttr(url)}" muted></video>`
          : `<i class="fas ${attachment.kind === "audio" ? "fa-wave-square" : "fa-file"}"></i>`;
      return `<span class="dc-feed-preview-item">${preview}<span>${escapeHtml(attachment.name)}</span><button type="button" data-feed-remove="${escapeAttr(attachment.id)}" title="Убрать"><i class="fas fa-xmark"></i></button></span>`;
    }).join("")}`;
  }

  function updateFeedToolState() {
    if (dom.feedEmoji) {
      const open = Boolean(dom.feedEmojiPanel && !dom.feedEmojiPanel.hidden);
      dom.feedEmoji.classList.toggle("is-active", open);
      dom.feedEmoji.setAttribute("aria-expanded", String(open));
    }
    if (dom.feedSticker) {
      const open = Boolean(dom.feedStickerPanel && !dom.feedStickerPanel.hidden);
      dom.feedSticker.classList.toggle("is-active", open);
      dom.feedSticker.setAttribute("aria-expanded", String(open));
    }
  }

  function clearFeedDraft(deleteBlobs = false) {
    if (deleteBlobs) {
      for (const item of runtime.feedDraft) void deleteFileBlob(item.metadata.id).catch(() => {});
    }
    runtime.feedDraft = [];
    runtime.feedSticker = "";
    renderFeedDraft();
  }

  async function queueFeedFiles(files) {
    for (const file of files) {
      if (!file || !file.size) continue;
      if (file.size > 64 * 1024 * 1024) {
        toast("Файл больше 64 МБ", "error");
        continue;
      }
      if (runtime.feedDraft.length >= 6) {
        toast("Можно прикрепить не больше 6 файлов", "info");
        break;
      }
      const attachment = {
        id: uid("postmedia-"),
        name: cleanText(file.name, 160, "Файл"),
        mime: cleanText(file.type || "application/octet-stream", 120, "application/octet-stream"),
        size: Number(file.size) || 0,
        kind: fileKind(file.type, file.name),
        at: now(),
      };
      try {
        await putFileBlob(attachment.id, file);
        runtime.feedDraft.push({ metadata: attachment });
      } catch (error) {
        toast(`Не удалось прикрепить файл: ${error.message || error}`, "error");
      }
    }
    renderFeedDraft();
  }

  async function publishPost() {
    const text = cleanText(dom.feedInput.value, MAX_POST);
    const attachments = runtime.feedDraft.map((item) => item.metadata);
    const sticker = runtime.feedSticker;
    if (text === "" && attachments.length === 0 && !sticker) {
      toast("Напишите текст или прикрепите медиа/стикер", "info");
      return;
    }
    const post = {
      id: uid("post-"),
      authorId: state.identity.id,
      authorName: state.identity.name,
      authorColor: state.identity.color,
      authorEmoji: state.identity.emoji,
      text,
      sticker,
      at: now(),
      chainVisible: state.settings.chainVisible,
      viaChain: false,
      relayedBy: "",
      liked: false,
      attachments,
    };
    state.feed.unshift(post);
    state.feed = state.feed.slice(0, MAX_FEED);
    dom.feedInput.value = "";
    runtime.feedDraft = [];
    runtime.feedSticker = "";
    if (dom.feedEmojiPanel) dom.feedEmojiPanel.hidden = true;
    if (dom.feedStickerPanel) dom.feedStickerPanel.hidden = true;
    updateFeedToolState();
    renderFeedDraft();
    updateFeedCount();
    saveStateSoon();
    renderFeed();
    if (!broadcastEnvelope({ kind: "feed", post }, state.settings.chainDepth)) {
      toast("Пост сохранён локально. Прямых соединений сейчас нет.", "info");
    } else {
      toast("Пост отправлен в сеть", "success");
    }
  }

  function ownFeedPosts(limit = 50) {
    return state.feed
      .filter((post) => post.authorId === state.identity.id && !post.deleted)
      .slice(0, limit)
      .map((post) => ({
        id: post.id,
        authorId: post.authorId,
        authorName: post.authorName,
        authorColor: post.authorColor,
        authorEmoji: post.authorEmoji,
        text: post.text,
        sticker: post.sticker,
        at: post.at,
        chainVisible: post.chainVisible !== false,
        attachments: post.attachments || [],
      }));
  }

  function syncFeedWithPeer(peerId) {
    if (!peerId || peerId === state.identity.id || !contactById(peerId)) return;
    try {
      sendToPeer(peerId, { kind: "feed-sync", posts: ownFeedPosts(), at: now() });
      sendToPeer(peerId, { kind: "feed-sync-request", at: now() });
    } catch {
      /* the link may not be ready yet */
    }
  }

  function requestFeedFromPeer(peerId) {
    if (!peerId || peerId === state.identity.id) return;
    try {
      sendToPeer(peerId, { kind: "feed-sync-request", at: now() });
      toast("Запрашиваем ленту…", "info");
    } catch {
      toast("Друг сейчас не в сети", "info");
    }
  }

  function receiveFeedPost(post, fromId, viaLink) {
    if (!post || typeof post !== "object") return;
    const postId = cleanText(post.id, 100, "");
    const authorId = cleanText(post.authorId, 100, "");
    const text = cleanText(post.text, MAX_POST);
    const attachments = Array.isArray(post.attachments)
      ? post.attachments.map(normalizeFeedAttachment).filter(Boolean).slice(0, 6)
      : [];
    const sticker = stickerById(post.sticker)?.id || "";
    if (postId === "" || authorId === "" || (text === "" && attachments.length === 0 && !sticker) || authorId === state.identity.id) return;
    if (state.feed.some((item) => item.id === postId)) return;
    const directAuthor = viaLink?.peerId === authorId;
    if (!directAuthor && (!state.settings.chainDiscovery || post.chainVisible === false)) return;
    const contact = contactById(authorId);
    const chainPost = {
      id: postId,
      authorId,
      authorName: cleanText(post.authorName, 48, contact?.name || "Друг"),
      authorColor: safeColor(post.authorColor, contact?.color || colorFor(authorId)),
      authorEmoji: cleanText(post.authorEmoji, 4, contact?.emoji || ""),
      text,
      at: Number(post.at) || now(),
      chainVisible: post.chainVisible !== false,
      viaChain: !directAuthor,
      relayedBy: cleanText(viaLink?.peerId, 100, ""),
      liked: false,
      sticker,
      attachments,
    };
    state.feed.unshift(chainPost);
    state.feed = state.feed.slice(0, MAX_FEED);
    saveStateSoon();
    renderFeed();
    for (const attachment of attachments) requestFeedMedia(chainPost, attachment);
    if (!directAuthor && text) notifyParent(`${chainPost.authorName}: ${text.slice(0, 140)}`);
  }

  function receiveFeedLike(payload, fromId) {
    const post = state.feed.find((item) => item.id === payload.postId);
    if (!post) return;
    saveStateSoon();
    renderFeed();
  }

  function toggleLike(postId) {
    const post = state.feed.find((item) => item.id === postId);
    if (!post) return;
    post.liked = !post.liked;
    saveStateSoon();
    renderFeed();
    if (post.authorId !== state.identity.id) {
      try {
        sendToPeer(post.authorId, { kind: "feed-like", postId, at: now() });
      } catch {
        /* like stays local if the author is offline */
      }
    }
  }

  function feedPostAttachment(postId, attachmentId) {
    const post = state.feed.find((item) => item.id === postId);
    const attachment = post?.attachments?.find((item) => item.id === attachmentId);
    return post && attachment ? { post, attachment } : null;
  }

  function requestFeedMedia(post, attachment) {
    if (!post || !attachment?.id) return;
    const id = attachment.id;
    if (runtime.localBlobs.has(id) || runtime.feedMediaRequests.has(id) || runtime.feedMediaFailed.has(id)) return;
    const target = post.relayedBy || post.authorId;
    if (!target || target === state.identity.id) return;
    runtime.feedMediaRequests.add(id);
    try {
      sendToPeer(target, { kind: "feed-media-get", postId: post.id, attachmentId: id, at: now() });
    } catch {
      runtime.feedMediaRequests.delete(id);
      return;
    }
    setTimeout(() => {
      if (runtime.localBlobs.has(id) || runtime.feedMediaFailed.has(id)) return;
      runtime.feedMediaRequests.delete(id);
      runtime.feedMediaFailed.add(id);
      if (runtime.page === "feed") renderFeed();
    }, 25000);
  }

  async function sendFeedMediaTo(peerId, post, attachment, blob) {
    if (!peerId || !blob || !attachment?.id) return;
    const transferId = uid("feedmedia-");
    try {
      sendToPeer(peerId, {
        kind: "feed-media-start",
        transferId,
        postId: post.id,
        attachmentId: attachment.id,
        attachment,
        at: now(),
      });
      const buffer = await blob.arrayBuffer();
      const chunkSize = 24 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        sendToPeer(peerId, {
          kind: "feed-media-chunk",
          transferId,
          data: arrayBufferToBase64(buffer.slice(offset, offset + chunkSize)),
          at: now(),
        });
        if ((offset / chunkSize) % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      sendToPeer(peerId, { kind: "feed-media-end", transferId, at: now() });
    } catch { /* peer left or link not ready */ }
  }

  async function receiveFeedMediaRequest(payload, fromId) {
    const found = feedPostAttachment(cleanText(payload.postId, 100, ""), cleanText(payload.attachmentId, 100, ""));
    if (!found) return;
    const { post, attachment } = found;
    const requester = contactById(fromId);
    if (!requester) return;
    if (post.authorId === state.identity.id && requester.direct !== true && post.chainVisible === false) {
      // A private post stays available to direct friends only.
      return;
    }
    const blob = await getFileBlob(attachment.id);
    if (blob) {
      void sendFeedMediaTo(fromId, post, attachment, blob);
      return;
    }
    let waiters = runtime.feedMediaWaiters.get(attachment.id);
    if (!waiters) {
      waiters = new Set();
      runtime.feedMediaWaiters.set(attachment.id, waiters);
    }
    waiters.add(fromId);
    if (runtime.feedMediaRequests.has(attachment.id)) return;
    const upstream = post.relayedBy && post.relayedBy !== fromId
      ? post.relayedBy
      : post.authorId !== state.identity.id && post.authorId !== fromId
        ? post.authorId
        : "";
    if (!upstream) {
      try { sendToPeer(fromId, { kind: "feed-media-missing", postId: post.id, attachmentId: attachment.id, at: now() }); } catch { /* ignore */ }
      return;
    }
    runtime.feedMediaRequests.add(attachment.id);
    try {
      sendToPeer(upstream, { kind: "feed-media-get", postId: post.id, attachmentId: attachment.id, at: now() });
    } catch {
      runtime.feedMediaRequests.delete(attachment.id);
    }
    setTimeout(() => {
      if (!runtime.localBlobs.has(attachment.id)) runtime.feedMediaRequests.delete(attachment.id);
    }, 25000);
  }

  function receiveFeedMediaPayload(payload, fromId) {
    const kind = payload.kind;
    if (kind === "feed-media-get") {
      void receiveFeedMediaRequest(payload, fromId);
      return;
    }
    if (kind === "feed-media-missing") {
      const attachmentId = cleanText(payload.attachmentId, 100, "");
      if (!attachmentId) return;
      runtime.feedMediaRequests.delete(attachmentId);
      runtime.feedMediaFailed.add(attachmentId);
      const waiters = runtime.feedMediaWaiters.get(attachmentId);
      runtime.feedMediaWaiters.delete(attachmentId);
      if (waiters) {
        for (const peerId of waiters) {
          if (peerId === fromId) continue;
          try { sendToPeer(peerId, { kind: "feed-media-missing", postId: payload.postId, attachmentId, at: now() }); } catch { /* ignore */ }
        }
      }
      if (runtime.page === "feed") renderFeed();
      return;
    }
    if (kind === "feed-media-start") {
      const found = feedPostAttachment(cleanText(payload.postId, 100, ""), cleanText(payload.attachmentId, 100, ""));
      if (!found) return;
      const attachment = normalizeFeedAttachment(payload.attachment) || found.attachment;
      if (attachment.id !== found.attachment.id || attachment.size > 64 * 1024 * 1024) return;
      runtime.feedMediaTransfers.set(payload.transferId, {
        postId: found.post.id,
        attachment,
        chunks: [],
        received: 0,
        fromId,
      });
      return;
    }
    if (kind === "feed-media-chunk") {
      const transfer = runtime.feedMediaTransfers.get(payload.transferId);
      if (!transfer) return;
      try {
        const bytes = base64ToBytes(payload.data);
        transfer.chunks.push(bytes);
        transfer.received += bytes.length;
        if (transfer.received > 64 * 1024 * 1024) runtime.feedMediaTransfers.delete(payload.transferId);
      } catch { /* ignore */ }
      return;
    }
    if (kind === "feed-media-end") {
      const transfer = runtime.feedMediaTransfers.get(payload.transferId);
      if (!transfer) return;
      runtime.feedMediaTransfers.delete(payload.transferId);
      const blob = new Blob(transfer.chunks, { type: transfer.attachment.mime });
      void putFileBlob(transfer.attachment.id, blob).then(() => {
        runtime.feedMediaRequests.delete(transfer.attachment.id);
        runtime.feedMediaFailed.delete(transfer.attachment.id);
        if (runtime.page === "feed") renderFeed();
        const waiters = runtime.feedMediaWaiters.get(transfer.attachment.id);
        runtime.feedMediaWaiters.delete(transfer.attachment.id);
        if (waiters) {
          const post = state.feed.find((item) => item.id === transfer.postId);
          if (post) {
            for (const peerId of waiters) {
              if (peerId !== transfer.fromId) void sendFeedMediaTo(peerId, post, transfer.attachment, blob);
            }
          }
        }
      });
    }
  }

  function profileMediaDirectPeer(peerId) {
    if (!peerId || peerId === state.identity.id) return "";
    const link = runtime.links.get(peerId);
    return link?.channel?.readyState === "open" ? peerId : "";
  }

  function requestProfileMedia(peerId, attachment) {
    const id = attachment?.id;
    if (!id || runtime.localBlobs.has(id) || runtime.profileMediaRequests.has(id) || runtime.profileMediaFailed.has(id)) return false;
    const target = profileMediaDirectPeer(peerId);
    if (!target) {
      runtime.profileMediaFailed.add(id);
      return false;
    }
    runtime.profileMediaRequests.add(id);
    runtime.profileMediaExpected.set(id, { ownerId: peerId, at: now() });
    try {
      sendToPeer(target, { kind: "profile-media-get", ownerId: peerId, attachmentId: id, at: now() });
    } catch {
      runtime.profileMediaRequests.delete(id);
      runtime.profileMediaExpected.delete(id);
      return false;
    }
    setTimeout(() => {
      if (runtime.localBlobs.has(id)) return;
      runtime.profileMediaRequests.delete(id);
      runtime.profileMediaExpected.delete(id);
      runtime.profileMediaFailed.add(id);
      refreshProfileMediaViews(peerId);
    }, 25000);
    return true;
  }

  async function sendProfileMediaTo(peerId, attachment, blob) {
    if (!peerId || !blob || !attachment?.id) return;
    const transferId = uid("pmedia-");
    try {
      sendToPeer(peerId, {
        kind: "profile-media-start",
        transferId,
        ownerId: state.identity.id,
        attachment,
        at: now(),
      });
      const buffer = await blob.arrayBuffer();
      const chunkSize = 24 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        sendToPeer(peerId, {
          kind: "profile-media-chunk",
          transferId,
          data: arrayBufferToBase64(buffer.slice(offset, offset + chunkSize)),
          at: now(),
        });
        if ((offset / chunkSize) % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      sendToPeer(peerId, { kind: "profile-media-end", transferId, at: now() });
    } catch { /* peer left or link not ready */ }
  }

  async function receiveProfileMediaRequest(payload, fromId) {
    const attachment = findOwnMediaAttachment(cleanText(payload.attachmentId, 100, ""));
    if (!attachment) {
      try { sendToPeer(fromId, { kind: "profile-media-missing", ownerId: state.identity.id, attachmentId: payload.attachmentId, at: now() }); } catch { /* ignore */ }
      return;
    }
    const requester = contactById(fromId);
    if (!requester) return;
    if (requester.direct !== true) {
      // Friends-of-friends only get media explicitly shared for global search.
      const album = findProfileMediaAlbum(state.identity.id, attachment.id);
      if (!album || album.shared !== true || state.settings.mediaGlobalSearch !== true) return;
    }
    const blob = await getFileBlob(attachment.id);
    if (!blob) {
      try { sendToPeer(fromId, { kind: "profile-media-missing", ownerId: state.identity.id, attachmentId: attachment.id, at: now() }); } catch { /* ignore */ }
      return;
    }
    void sendProfileMediaTo(fromId, attachment, blob);
  }

  function refreshProfileMediaViews(ownerId) {
    if (runtime.page === "profile" && runtime.profilePeerId === ownerId) void hydrateProfileMedia(dom.profilePage);
    if (runtime.page === "settings") renderProfileMediaSettings();
    if (!dom.modalRoot.hidden) void hydrateProfileMedia(dom.modalRoot);
  }

  function receiveProfileMediaPayload(payload, fromId) {
    const kind = payload.kind;
    if (kind === "profile-media-get") {
      void receiveProfileMediaRequest(payload, fromId);
      return;
    }
    if (kind === "profile-media-missing") {
      const attachmentId = cleanText(payload.attachmentId, 100, "");
      if (!attachmentId) return;
      runtime.profileMediaRequests.delete(attachmentId);
      runtime.profileMediaExpected.delete(attachmentId);
      runtime.profileMediaFailed.add(attachmentId);
      refreshProfileMediaViews(cleanText(payload.ownerId, 100, fromId));
      return;
    }
    if (kind === "profile-media-start") {
      const ownerId = cleanText(payload.ownerId, 100, fromId);
      if (ownerId !== fromId) return;
      const attachment = normalizeMediaAttachment(payload.attachment);
      if (!attachment || attachment.size > 64 * 1024 * 1024) return;
      const expected = runtime.profileMediaExpected.get(attachment.id);
      if (!expected || expected.ownerId !== ownerId) return;
      if (runtime.profileMediaTransfers.size >= 24) return;
      runtime.profileMediaTransfers.set(payload.transferId, {
        ownerId,
        attachment,
        chunks: [],
        received: 0,
        fromId,
      });
      return;
    }
    if (kind === "profile-media-chunk") {
      const transfer = runtime.profileMediaTransfers.get(payload.transferId);
      if (!transfer) return;
      try {
        const bytes = base64ToBytes(payload.data);
        transfer.chunks.push(bytes);
        transfer.received += bytes.length;
        if (transfer.received > 64 * 1024 * 1024) runtime.profileMediaTransfers.delete(payload.transferId);
      } catch { /* ignore */ }
      return;
    }
    if (kind === "profile-media-end") {
      const transfer = runtime.profileMediaTransfers.get(payload.transferId);
      if (!transfer) return;
      runtime.profileMediaTransfers.delete(payload.transferId);
      const blob = new Blob(transfer.chunks, { type: transfer.attachment.mime });
      void putFileBlob(transfer.attachment.id, blob).then(() => {
        runtime.profileMediaRequests.delete(transfer.attachment.id);
        runtime.profileMediaExpected.delete(transfer.attachment.id);
        runtime.profileMediaFailed.delete(transfer.attachment.id);
        refreshProfileMediaViews(transfer.ownerId);
      });
    }
  }

  async function ensureProfileMediaBlob(peerId, attachment, timeout = 25000) {
    if (!attachment?.id) return null;
    let blob = await getFileBlob(attachment.id);
    if (blob) return blob;
    if (peerId === state.identity.id) return null;
    requestProfileMedia(peerId, attachment);
    const started = Date.now();
    while (Date.now() - started < timeout) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      blob = await getFileBlob(attachment.id);
      if (blob) return blob;
      if (runtime.profileMediaFailed.has(attachment.id)) break;
    }
    return null;
  }

  async function hydrateProfileMedia(root) {
    if (!root) return;
    const nodes = [...root.querySelectorAll("[data-profile-media]")];
    for (const node of nodes) {
      if (node.dataset.profileMediaReady === "1") continue;
      const id = node.dataset.profileMedia;
      const ownerId = node.dataset.profileOwner || runtime.profilePeerId;
      if (!id || !ownerId) continue;
      const blob = await getFileBlob(id);
      if (blob) {
        const url = attachmentUrl(id, blob);
        if (!url) continue;
        if (node.dataset.profileMediaBg === "1") node.style.backgroundImage = `url("${url}")`;
        else node.src = url;
        node.dataset.profileMediaReady = "1";
        node.classList.remove("missing");
        continue;
      }
      if (ownerId === state.identity.id) {
        node.classList.add("missing");
        continue;
      }
      if (runtime.profileMediaFailed.has(id)) {
        node.classList.add("missing");
        continue;
      }
      const attachment = findProfileMediaAttachment(ownerId, id);
      if (attachment) {
        const requested = requestProfileMedia(ownerId, attachment);
        if (!requested && !profileMediaDirectPeer(ownerId)) node.classList.add("missing");
      }
    }
  }

  function deletePost(postId) {
    const post = state.feed.find((item) => item.id === postId);
    if (!post || post.authorId !== state.identity.id) return;
    for (const attachment of post.attachments || []) {
      runtime.feedMediaFailed.delete(attachment.id);
      runtime.feedMediaRequests.delete(attachment.id);
      void deleteFileBlob(attachment.id).catch(() => {});
    }
    state.feed = state.feed.filter((item) => item.id !== postId);
    saveStateSoon();
    renderFeed();
  }

  /* ------------------------------------------------------------------ */
  /* Games                                                               */
  /* ------------------------------------------------------------------ */

  function gameInfo(type) {
    return GAME_CATALOG.find((game) => game.id === type) || GAME_CATALOG[0];
  }

  function gameHash(text) {
    let hash = 2166136261;
    const value = String(text || "");
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function gameSecretNumber(game) {
    return 1 + (gameHash(`${game.id}:guess`) % 100);
  }

  function gameBullsCode(game) {
    let seed = gameHash(`${game.id}:bulls`);
    const digits = [];
    while (digits.length < 4) {
      seed = Math.imul(seed ^ (seed >>> 13), 1274126177) >>> 0;
      const digit = seed % 10;
      if (!digits.includes(digit)) digits.push(digit);
    }
    return digits.join("");
  }

  function gameHangmanWord(game) {
    return HANGMAN_WORDS[gameHash(`${game.id}:hangman`) % HANGMAN_WORDS.length];
  }

  function gameTriviaOrder(game) {
    const order = TRIVIA_QUESTIONS.map((_, index) => index);
    let seed = gameHash(`${game.id}:trivia`);
    for (let index = order.length - 1; index > 0; index -= 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const swap = seed % (index + 1);
      [order[index], order[swap]] = [order[swap], order[index]];
    }
    return order.slice(0, 5);
  }

  function gameTriviaQuestion(game, index) {
    const order = gameTriviaOrder(game);
    const base = TRIVIA_QUESTIONS[order[clamp(index, 0, order.length - 1)]];
    if (!base) return null;
    let seed = gameHash(`${game.id}:trivia:${index}`);
    const options = base.options.map((text, optionIndex) => ({ text, correct: optionIndex === base.answer }));
    for (let optionIndex = options.length - 1; optionIndex > 0; optionIndex -= 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const swap = seed % (optionIndex + 1);
      [options[optionIndex], options[swap]] = [options[swap], options[optionIndex]];
    }
    return {
      question: base.question,
      options: options.map((option) => option.text),
      answer: options.findIndex((option) => option.correct),
    };
  }

  function gameKeeperDive(game, shotIndex) {
    const directions = ["left", "center", "right"];
    return directions[gameHash(`${game.id}:penalty:${shotIndex}`) % directions.length];
  }

  function emptyBoard(length) {
    return Array(length).fill("");
  }

  function initialReversiBoard() {
    const board = emptyBoard(64);
    board[27] = "O";
    board[28] = "X";
    board[35] = "X";
    board[36] = "O";
    return board;
  }

  function initialCheckersBoard() {
    const board = emptyBoard(64);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        if ((row + col) % 2 !== 1) continue;
        if (row < 3) board[row * 8 + col] = "O";
        if (row > 4) board[row * 8 + col] = "X";
      }
    }
    return board;
  }

  function initialGameData(type, gameId) {
    switch (type) {
      case "c4": return { board: emptyBoard(42) };
      case "reversi": return { board: initialReversiBoard() };
      case "gomoku": return { board: emptyBoard(225) };
      case "tic4": return { board: emptyBoard(16) };
      case "checkers": return { board: initialCheckersBoard() };
      case "dots": return {
        h: Array(20).fill(""),
        v: Array(20).fill(""),
        boxes: Array(16).fill(""),
      };
      case "nim": return { piles: [3, 4, 5] };
      case "guess": return { low: 1, high: 100, lastGuess: 0, lastResult: "" };
      case "bulls": return { history: [] };
      case "hangman": return { guessed: [], wrong: 0, lastLetter: "" };
      case "wordchain": return { words: ["старт"], resignedId: "" };
      case "trivia": return { index: 0, hostPoints: 0, guestPoints: 0, answered: false, lastAnswer: -1, correctAnswer: -1 };
      case "coin": return { hostChoice: "", guestChoice: "", revealed: false, result: "" };
      case "dice": return { hostRoll: 0, guestRoll: 0, revealed: false };
      case "penalty": return { shots: [], hostGoals: 0, guestGoals: 0, lastResult: "" };
      default: return {};
    }
  }

  function normalizeGameData(type, raw, gameId) {
    const data = raw && typeof raw === "object" ? raw : {};
    const safeBoard = (length, allowed, fallback) => Array.from({ length }, (_, index) => {
      const value = Array.isArray(data.board) ? data.board[index] : undefined;
      if (allowed.includes(value)) return value;
      return fallback[index] || "";
    });
    switch (type) {
      case "c4": return { board: safeBoard(42, ["X", "O"], emptyBoard(42)) };
      case "reversi": return { board: safeBoard(64, ["X", "O"], initialReversiBoard()) };
      case "gomoku": return { board: safeBoard(225, ["X", "O"], emptyBoard(225)) };
      case "tic4": return { board: safeBoard(16, ["X", "O"], emptyBoard(16)) };
      case "checkers": return { board: safeBoard(64, ["X", "O", "XK", "OK"], initialCheckersBoard()) };
      case "dots": {
        const line = (value) => ["X", "O"].includes(value) ? value : "";
        return {
          h: Array.from({ length: 20 }, (_, index) => line(Array.isArray(data.h) ? data.h[index] : "")),
          v: Array.from({ length: 20 }, (_, index) => line(Array.isArray(data.v) ? data.v[index] : "")),
          boxes: Array.from({ length: 16 }, (_, index) => line(Array.isArray(data.boxes) ? data.boxes[index] : "")),
        };
      }
      case "nim": {
        const piles = Array.isArray(data.piles) ? data.piles : [3, 4, 5];
        return { piles: Array.from({ length: 3 }, (_, index) => clamp(Math.round(Number(piles[index]) || 0), 0, 21)) };
      }
      case "guess": return {
        low: clamp(Math.round(Number(data.low) || 1), 1, 100),
        high: clamp(Math.round(Number(data.high) || 100), 1, 100),
        lastGuess: clamp(Math.round(Number(data.lastGuess) || 0), 0, 100),
        lastResult: cleanText(data.lastResult, 40, ""),
      };
      case "bulls": return {
        history: Array.isArray(data.history)
          ? data.history.filter((item) => item && /^\d{4}$/.test(String(item.guess || ""))).slice(-16).map((item) => ({
              guess: String(item.guess).slice(0, 4),
              exact: clamp(Math.round(Number(item.exact) || 0), 0, 4),
              near: clamp(Math.round(Number(item.near) || 0), 0, 4),
            }))
          : [],
      };
      case "hangman": return {
        guessed: Array.isArray(data.guessed)
          ? [...new Set(data.guessed.map((letter) => String(letter).toLowerCase()).filter((letter) => /^[а-яa-z]$/.test(letter)))].slice(0, 33)
          : [],
        wrong: clamp(Math.round(Number(data.wrong) || 0), 0, 6),
        lastLetter: cleanText(data.lastLetter, 2, ""),
      };
      case "wordchain": {
        const words = Array.isArray(data.words)
          ? data.words.map((word) => cleanText(word, 30, "").toLowerCase()).filter((word) => /^[а-яёa-z-]{2,30}$/i.test(word))
          : [];
        return {
          words: (words.length ? words : ["старт"]).slice(-100),
          resignedId: cleanText(data.resignedId, 100, ""),
        };
      }
      case "trivia": return {
        index: clamp(Math.round(Number(data.index) || 0), 0, 5),
        hostPoints: clamp(Math.round(Number(data.hostPoints) || 0), 0, 5),
        guestPoints: clamp(Math.round(Number(data.guestPoints) || 0), 0, 5),
        answered: data.answered === true,
        lastAnswer: clamp(Math.round(Number(data.lastAnswer) || -1), -1, 3),
        correctAnswer: clamp(Math.round(Number(data.correctAnswer) || -1), -1, 3),
      };
      case "coin": return {
        hostChoice: ["heads", "tails"].includes(data.hostChoice) ? data.hostChoice : "",
        guestChoice: ["heads", "tails"].includes(data.guestChoice) ? data.guestChoice : "",
        revealed: data.revealed === true,
        result: ["heads", "tails"].includes(data.result) ? data.result : "",
      };
      case "dice": return {
        hostRoll: clamp(Math.round(Number(data.hostRoll) || 0), 0, 6),
        guestRoll: clamp(Math.round(Number(data.guestRoll) || 0), 0, 6),
        revealed: data.revealed === true,
      };
      case "penalty": return {
        shots: Array.isArray(data.shots)
          ? data.shots.filter((shot) => shot && ["left", "center", "right"].includes(shot.dir)).slice(-20).map((shot) => ({
              by: cleanText(shot.by, 100, ""),
              dir: shot.dir,
              keeper: ["left", "center", "right"].includes(shot.keeper) ? shot.keeper : "center",
              goal: shot.goal === true,
            }))
          : [],
        hostGoals: clamp(Math.round(Number(data.hostGoals) || 0), 0, 20),
        guestGoals: clamp(Math.round(Number(data.guestGoals) || 0), 0, 20),
        lastResult: cleanText(data.lastResult, 80, ""),
      };
      default: return {};
    }
  }

  function normalizeGame(game) {
    if (!game || typeof game !== "object") return null;
    const type = GAME_CATALOG.some((item) => item.id === game.type) ? game.type : "tic";
    const hostId = cleanText(game.hostId, 100, "");
    const guestId = cleanText(game.guestId, 100, "");
    if (!hostId || !guestId) return null;
    const safeId = cleanText(game.id, 100, uid("game-"));
    const status = ["invited", "playing", "won", "draw", "declined", "left"].includes(game.status)
      ? game.status
      : "invited";
    const board = type === "tic" && Array.isArray(game.board)
      ? game.board.slice(0, 9).map((cell) => (cell === "X" || cell === "O" ? cell : ""))
      : Array(9).fill("");
    const rps = type === "rps" && game.rps && typeof game.rps === "object"
      ? {
          hostChoice: ["rock", "scissors", "paper"].includes(game.rps.hostChoice) ? game.rps.hostChoice : "",
          guestChoice: ["rock", "scissors", "paper"].includes(game.rps.guestChoice) ? game.rps.guestChoice : "",
          hostScore: Math.max(0, Number(game.rps.hostScore) || 0),
          guestScore: Math.max(0, Number(game.rps.guestScore) || 0),
          draws: Math.max(0, Number(game.rps.draws) || 0),
          resolved: game.rps.resolved === true,
          result: cleanText(game.rps.result, 120, ""),
        }
      : type === "rps"
        ? { hostChoice: "", guestChoice: "", hostScore: 0, guestScore: 0, draws: 0, resolved: false, result: "" }
        : null;
    return {
      id: safeId,
      type,
      hostId,
      guestId,
      hostName: cleanText(game.hostName, 48, "Игрок"),
      guestName: cleanText(game.guestName, 48, "Игрок"),
      status,
      turn: game.turn === hostId || game.turn === guestId ? game.turn : hostId,
      board,
      winner: game.winner === "X" || game.winner === "O" ? game.winner : "",
      winnerId: cleanText(game.winnerId, 100, ""),
      resultText: cleanText(game.resultText, 180, ""),
      winLine: Array.isArray(game.winLine) ? game.winLine.slice(0, 3) : [],
      rps,
      data: normalizeGameData(type, game.data, safeId),
      hostScore: Math.max(0, Number(game.hostScore) || 0),
      guestScore: Math.max(0, Number(game.guestScore) || 0),
      draws: Math.max(0, Number(game.draws) || 0),
      createdAt: Number(game.createdAt) || now(),
      updatedAt: Number(game.updatedAt) || now(),
      declined: game.declined === true,
    };
  }

  function gameOpponent(game) {
    const opponentId = game.hostId === state.identity.id ? game.guestId : game.hostId;
    return contactById(opponentId) || {
      id: opponentId,
      name: game.hostId === state.identity.id ? game.guestName : game.hostName,
      color: colorFor(opponentId),
      emoji: "",
    };
  }

  function isMyGameTurn(game) {
    return game.status === "playing" && game.turn === state.identity.id;
  }

  function ticWinner(board) {
    const lines = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6],
    ];
    for (const line of lines) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line };
      }
    }
    return board.every(Boolean) ? { winner: "draw", line: [] } : null;
  }

  function rpsWinner(hostChoice, guestChoice) {
    if (hostChoice === guestChoice) return "draw";
    if (
      (hostChoice === "rock" && guestChoice === "scissors") ||
      (hostChoice === "scissors" && guestChoice === "paper") ||
      (hostChoice === "paper" && guestChoice === "rock")
    ) return "host";
    return "guest";
  }

  function activeGame() {
    return runtime.activeGame ? state.games[runtime.activeGame] || null : null;
  }

  function setActiveGame(gameId) {
    runtime.activeGame = gameId;
    if (gameId && state.games[gameId]) {
      runtime.selectedGamePeer = gameOpponent(state.games[gameId]).id;
      runtime.selectedGameType = state.games[gameId].type;
    }
    saveStateSoon();
    renderGames();
  }

  function createGame(peerId, type = "tic") {
    const contact = contactById(peerId);
    if (!contact) {
      toast("Сначала выберите друга", "info");
      return null;
    }
    if (!contact.direct && (!state.settings.chainChat || !contact.allowChainChat)) {
      toast("Этот участник запретил игры по цепочке", "error");
      return null;
    }
    const safeType = GAME_CATALOG.some((item) => item.id === type) ? type : "tic";
    const gameId = uid("game-");
    const game = normalizeGame({
      id: gameId,
      type: safeType,
      hostId: state.identity.id,
      guestId: peerId,
      hostName: state.identity.name,
      guestName: contact.name,
      status: "invited",
      turn: state.identity.id,
      board: Array(9).fill(""),
      data: initialGameData(safeType, gameId),
      hostScore: 0,
      guestScore: 0,
      draws: 0,
      createdAt: now(),
      updatedAt: now(),
    });
    if (!game) return null;
    state.games[game.id] = game;
    runtime.activeGame = game.id;
    runtime.selectedGamePeer = peerId;
    runtime.selectedGameType = game.type;
    saveStateSoon();
    renderGames();
    const directReady = Boolean(runtime.links.get(peerId)?.channel?.readyState === "open");
    if (contact.direct && !directReady) {
      runtime.gameInviteOutbox.push({ peerId, game, at: now() });
      toast(`${contact.name} офлайн — приглашение в игру уйдёт при подключении`, "info");
      scheduleAutoReconnect(true);
      return game;
    }
    try {
      sendToPeer(peerId, { kind: "game-invite", game, at: now() });
      toast(`Приглашение в игру отправлено: ${contact.name}`, "success");
    } catch (error) {
      if (contact.direct) {
        runtime.gameInviteOutbox.push({ peerId, game, at: now() });
        toast(`${contact.name} офлайн — приглашение в игру уйдёт при подключении`, "info");
        scheduleAutoReconnect(true);
      } else {
        toast(error.message || "Не удалось отправить приглашение", "error");
      }
    }
    return game;
  }

  function acceptGameInvite(game, fromId) {
    if (!game || game.hostId !== fromId || game.guestId !== state.identity.id) return;
    const safeGame = normalizeGame({ ...game, status: "playing", updatedAt: now() });
    if (!safeGame) return;
    state.games[safeGame.id] = safeGame;
    runtime.activeGame = safeGame.id;
    runtime.selectedGameType = safeGame.type;
    saveStateSoon();
    renderGames();
    try {
      sendToPeer(fromId, { kind: "game-accept", gameId: safeGame.id, at: now() });
    } catch {
      /* the host may reconnect later */
    }
    toast(`Игра с ${safeGame.hostName}: приглашение принято`, "success");
  }

  function applyGameState(game) {
    const safeGame = normalizeGame(game);
    if (!safeGame) return null;
    if (safeGame.hostId !== state.identity.id && safeGame.guestId !== state.identity.id) return null;
    const before = state.games[safeGame.id];
    if (before && before.status === safeGame.status && before.updatedAt > safeGame.updatedAt) return before;
    state.games[safeGame.id] = safeGame;
    runtime.activeGame = safeGame.id;
    runtime.selectedGameType = safeGame.type;
    saveStateSoon();
    renderGames();
    return safeGame;
  }

  function receiveGamePayload(payload, fromId, viaLink, envelope) {
    const kind = payload.kind;
    if (kind === "game-invite") {
      const game = normalizeGame(payload.game);
      if (!game || game.hostId !== fromId || game.guestId !== state.identity.id) return;
      const direct = viaLink.peerId === fromId;
      const contact = contactById(fromId);
      if (!direct && (!contact || !state.settings.chainChat || contact.allowChainChat === false)) {
        return;
      }
      if (state.games[game.id] && state.games[game.id].status !== "left" && state.games[game.id].status !== "declined") return;
      acceptGameInvite(game, fromId);
      return;
    }
    if (kind === "game-accept") {
      const game = state.games[payload.gameId];
      if (!game || game.hostId !== state.identity.id || game.guestId !== fromId) return;
      game.status = "playing";
      game.turn = game.hostId;
      game.updatedAt = now();
      state.games[game.id] = game;
      runtime.activeGame = game.id;
      saveStateSoon();
      renderGames();
      try {
        sendToPeer(fromId, { kind: "game-state", game, at: now() });
      } catch {
        /* ignore */
      }
      toast(`${game.guestName} принял игру`, "success");
      return;
    }
    if (kind === "game-state") {
      const game = normalizeGame(payload.game);
      if (!game) return;
      if (game.hostId !== state.identity.id && game.guestId !== state.identity.id) return;
      // Only the host owns the canonical state. This stops a guest (or a
      // relayed spoof) from overwriting the board/scores.
      if (game.hostId !== fromId) return;
      applyGameState(game);
      return;
    }
    if (kind === "game-move") {
      const game = state.games[payload.gameId];
      if (!game || game.type !== "tic") return;
      if (game.hostId !== state.identity.id && game.guestId !== state.identity.id) return;
      const senderMark = game.hostId === fromId ? "X" : game.guestId === fromId ? "O" : "";
      if (senderMark === "") return;
      const cell = clamp(Math.round(Number(payload.cell)), 0, 8);
      if (game.board[cell] !== "") return;
      if (game.status !== "playing") return;
      if (game.turn !== fromId) return;
      game.board[cell] = senderMark;
      finishTicIfNeeded(game);
      game.turn = fromId === game.hostId ? game.guestId : game.hostId;
      game.updatedAt = now();
      state.games[game.id] = game;
      saveStateSoon();
      renderGames();
      return;
    }
    if (kind === "game-action") {
      const game = state.games[payload.gameId];
      if (!game || game.status !== "playing") return;
      if (game.type === "tic" || game.type === "rps") return;
      if (game.hostId !== state.identity.id && game.guestId !== state.identity.id) return;
      if (fromId !== game.hostId && fromId !== game.guestId) return;
      if (!applyGameAction(game, payload.action, fromId)) return;
      game.updatedAt = now();
      state.games[game.id] = game;
      runtime.activeGame = game.id;
      runtime.selectedGameType = game.type;
      saveStateSoon();
      renderGames();
      return;
    }
    if (kind === "game-reset") {
      const game = state.games[payload.gameId];
      if (!game || game.hostId !== fromId || game.guestId !== state.identity.id) return;
      if (game.type === "tic") {
        game.board = Array(9).fill("");
        game.status = "playing";
        game.winner = "";
        game.winLine = [];
        game.turn = game.hostId;
      } else if (game.type === "rps") {
        game.rps = { ...game.rps, hostChoice: "", guestChoice: "", resolved: false, result: "" };
        game.status = "playing";
      } else {
        game.data = initialGameData(game.type, game.id);
        game.status = "playing";
        game.winner = "";
        game.winnerId = "";
        game.winLine = [];
        game.turn = game.hostId;
      }
      game.updatedAt = now();
      state.games[game.id] = game;
      runtime.activeGame = game.id;
      saveStateSoon();
      renderGames();
      return;
    }
    if (kind === "game-rps-choice") {
      const game = state.games[payload.gameId];
      if (!game || game.type !== "rps" || game.status !== "playing") return;
      if (game.hostId !== fromId && game.guestId !== fromId) return;
      const choice = ["rock", "scissors", "paper"].includes(payload.choice) ? payload.choice : "";
      if (!choice) return;
      if (game.hostId === fromId) game.rps.hostChoice = choice;
      else game.rps.guestChoice = choice;
      game.updatedAt = now();
      resolveRpsIfReady(game);
      state.games[game.id] = game;
      saveStateSoon();
      renderGames();
      return;
    }
    if (kind === "game-rps-reset") {
      const game = state.games[payload.gameId];
      if (!game || game.type !== "rps" || game.hostId !== fromId || game.guestId !== state.identity.id) return;
      game.rps = { ...game.rps, hostChoice: "", guestChoice: "", resolved: false, result: "" };
      game.status = "playing";
      game.updatedAt = now();
      state.games[game.id] = game;
      runtime.activeGame = game.id;
      saveStateSoon();
      renderGames();
      return;
    }
    if (kind === "game-leave") {
      const game = state.games[payload.gameId];
      if (!game) return;
      if (game.hostId !== fromId && game.guestId !== fromId) return;
      game.status = "left";
      game.updatedAt = now();
      state.games[game.id] = game;
      if (runtime.activeGame === game.id) runtime.activeGame = "";
      saveStateSoon();
      renderGames();
    }
  }

  function finishTicIfNeeded(game) {
    const result = ticWinner(game.board);
    if (!result) return;
    if (result.winner === "draw") {
      game.status = "draw";
      game.winner = "";
      game.winLine = [];
      game.draws = (Number(game.draws) || 0) + 1;
    } else {
      game.status = "won";
      game.winner = result.winner;
      game.winLine = result.line;
      if (result.winner === "X") game.hostScore = (Number(game.hostScore) || 0) + 1;
      else game.guestScore = (Number(game.guestScore) || 0) + 1;
    }
  }

  function resolveRpsIfReady(game) {
    if (!game.rps || game.rps.resolved || !game.rps.hostChoice || !game.rps.guestChoice) return;
    const result = rpsWinner(game.rps.hostChoice, game.rps.guestChoice);
    game.rps.resolved = true;
    if (result === "draw") {
      game.rps.draws = (Number(game.rps.draws) || 0) + 1;
      game.rps.result = "Ничья";
      game.status = "draw";
    } else if (result === "host") {
      game.rps.hostScore = (Number(game.rps.hostScore) || 0) + 1;
      game.rps.result = "Победил пригласивший";
      game.status = "won";
    } else {
      game.rps.guestScore = (Number(game.rps.guestScore) || 0) + 1;
      game.rps.result = "Победил гость";
      game.status = "won";
    }
  }

  function rpsOutcome(game) {
    const result = game?.rps?.result || "";
    if (result === "Ничья") return "Ничья";
    const iAmHost = game?.hostId === state.identity.id;
    if (result === "Победил пригласивший") return iAmHost ? "Вы победили" : "Соперник победил";
    if (result === "Победил гость") return iAmHost ? "Соперник победил" : "Вы победили";
    return result;
  }

  function playTicCell(index) {
    const game = activeGame();
    if (!game || game.type !== "tic" || game.status !== "playing") return;
    if (!isMyGameTurn(game)) return;
    if (game.board[index] !== "") return;
    const mark = game.hostId === state.identity.id ? "X" : "O";
    game.board[index] = mark;
    finishTicIfNeeded(game);
    game.turn = game.hostId === state.identity.id ? game.guestId : game.hostId;
    game.updatedAt = now();
    state.games[game.id] = game;
    saveStateSoon();
    renderGames();
    const opponent = gameOpponent(game);
    try {
      sendToPeer(opponent.id, {
        kind: "game-move",
        gameId: game.id,
        cell: index,
        at: now(),
      });
    } catch (error) {
      toast(error.message || "Ход не отправлен", "error");
    }
  }

  function playRps(choice) {
    const game = activeGame();
    if (!game || game.type !== "rps" || game.status !== "playing" || game.rps.resolved) return;
    if (!["rock", "scissors", "paper"].includes(choice)) return;
    if (game.hostId === state.identity.id) game.rps.hostChoice = choice;
    else game.rps.guestChoice = choice;
    game.updatedAt = now();
    resolveRpsIfReady(game);
    state.games[game.id] = game;
    saveStateSoon();
    renderGames();
    const opponent = gameOpponent(game);
    try {
      sendToPeer(opponent.id, {
        kind: "game-rps-choice",
        gameId: game.id,
        choice,
        at: now(),
      });
    } catch (error) {
      toast(error.message || "Ход не отправлен", "error");
    }
  }

  function otherGamePlayer(game, playerId) {
    return playerId === game.hostId ? game.guestId : game.hostId;
  }

  function gameMarkFor(game, playerId) {
    return playerId === game.hostId ? "X" : "O";
  }

  function gridWinner(board, cols, rows, need) {
    const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const mark = board[row * cols + col];
        if (!mark) continue;
        for (const [dx, dy] of directions) {
          const line = [];
          for (let step = 0; step < need; step += 1) {
            const r = row + dy * step;
            const c = col + dx * step;
            if (r < 0 || r >= rows || c < 0 || c >= cols) break;
            if (board[r * cols + c] !== mark) break;
            line.push(r * cols + c);
          }
          if (line.length === need) return { winner: mark, line };
        }
      }
    }
    return board.every(Boolean) ? { winner: "draw", line: [] } : null;
  }

  function finishGameRound(game, winnerId, resultText = "") {
    if (winnerId === game.hostId) {
      game.hostScore = (Number(game.hostScore) || 0) + 1;
      game.winner = "X";
    } else if (winnerId === game.guestId) {
      game.guestScore = (Number(game.guestScore) || 0) + 1;
      game.winner = "O";
    } else {
      game.draws = (Number(game.draws) || 0) + 1;
      game.winner = "";
    }
    game.winnerId = winnerId || "";
    game.resultText = resultText;
    game.status = winnerId ? "won" : "draw";
  }

  function reversiFlips(board, index, mark) {
    const opponent = mark === "X" ? "O" : "X";
    const row = Math.floor(index / 8);
    const col = index % 8;
    if (board[index]) return null;
    const flips = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let r = row + dy;
      let c = col + dx;
      const line = [];
      while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opponent) {
        line.push(r * 8 + c);
        r += dy;
        c += dx;
      }
      if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === mark) {
        flips.push(...line);
      }
    }
    return flips.length ? flips : null;
  }

  function reversiHasMoves(board, mark) {
    for (let index = 0; index < 64; index += 1) {
      if (reversiFlips(board, index, mark)) return true;
    }
    return false;
  }

  function checkersHasMoves(board, mark) {
    const king = `${mark}K`;
    for (let index = 0; index < 64; index += 1) {
      if (board[index] !== mark && board[index] !== king) continue;
      const row = Math.floor(index / 8);
      const col = index % 8;
      const directions = board[index] === king ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : mark === "X" ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
      for (const [dy, dx] of directions) {
        let r = row + dy;
        let c = col + dx;
        if (r >= 0 && r < 8 && c >= 0 && c < 8 && !board[r * 8 + c]) return true;
        r += dy;
        c += dx;
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const middle = board[(row + dy) * 8 + (col + dx)];
          if (middle && middle !== mark && middle !== `${mark}K` && !board[r * 8 + c]) return true;
        }
      }
    }
    return false;
  }

  function boardCounts(board) {
    return board.reduce((counts, cell) => {
      if (cell === "X" || cell === "XK") counts.X += 1;
      if (cell === "O" || cell === "OK") counts.O += 1;
      return counts;
    }, { X: 0, O: 0 });
  }

  function claimDotsBoxes(data, mark) {
    let claimed = false;
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const index = row * 4 + col;
        if (data.boxes[index]) continue;
        const top = data.h[row * 4 + col];
        const bottom = data.h[(row + 1) * 4 + col];
        const left = data.v[row * 5 + col];
        const right = data.v[row * 5 + col + 1];
        if (top && bottom && left && right) {
          data.boxes[index] = mark;
          claimed = true;
        }
      }
    }
    return claimed;
  }

  function applyGameAction(game, action, actorId) {
    if (!game || !action || typeof action !== "object") return false;
    if (game.status !== "playing") return false;
    const mark = gameMarkFor(game, actorId);
    const opponentId = otherGamePlayer(game, actorId);
    switch (game.type) {
      case "c4": {
        if (game.turn !== actorId) return false;
        const col = clamp(Math.round(Number(action.col)), 0, 6);
        const board = game.data.board;
        let row = -1;
        for (let r = 5; r >= 0; r -= 1) {
          if (!board[r * 7 + col]) { row = r; break; }
        }
        if (row < 0) return false;
        board[row * 7 + col] = mark;
        const result = gridWinner(board, 7, 6, 4);
        if (result) {
          if (result.winner === "draw") finishGameRound(game, "", "Поле заполнено");
          else {
            game.winLine = result.line;
            finishGameRound(game, result.winner === "X" ? game.hostId : game.guestId, "Четыре в ряд");
          }
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "gomoku": {
        if (game.turn !== actorId) return false;
        const index = clamp(Math.round(Number(action.cell)), 0, 224);
        if (game.data.board[index]) return false;
        game.data.board[index] = mark;
        const result = gridWinner(game.data.board, 15, 15, 5);
        if (result) {
          if (result.winner === "draw") finishGameRound(game, "", "Поле заполнено");
          else {
            game.winLine = result.line.slice(0, 5);
            finishGameRound(game, result.winner === "X" ? game.hostId : game.guestId, "Пять в ряд");
          }
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "tic4": {
        if (game.turn !== actorId) return false;
        const index = clamp(Math.round(Number(action.cell)), 0, 15);
        if (game.data.board[index]) return false;
        game.data.board[index] = mark;
        const result = gridWinner(game.data.board, 4, 4, 4);
        if (result) {
          if (result.winner === "draw") finishGameRound(game, "", "Ничья");
          else {
            game.winLine = result.line;
            finishGameRound(game, result.winner === "X" ? game.hostId : game.guestId, "Четыре в ряд");
          }
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "reversi": {
        if (game.turn !== actorId) return false;
        const index = clamp(Math.round(Number(action.cell)), 0, 63);
        const flips = reversiFlips(game.data.board, index, mark);
        if (!flips) return false;
        game.data.board[index] = mark;
        for (const flip of flips) game.data.board[flip] = mark;
        const nextMark = mark === "X" ? "O" : "X";
        if (!reversiHasMoves(game.data.board, nextMark)) {
          if (!reversiHasMoves(game.data.board, mark)) {
            const counts = boardCounts(game.data.board);
            const winnerId = counts.X === counts.O ? "" : counts.X > counts.O ? game.hostId : game.guestId;
            finishGameRound(game, winnerId, `Диски: ${counts.X}:${counts.O}`);
          }
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "checkers": {
        if (game.turn !== actorId) return false;
        const from = clamp(Math.round(Number(action.from)), 0, 63);
        const to = clamp(Math.round(Number(action.to)), 0, 63);
        const piece = game.data.board[from];
        if (piece !== mark && piece !== `${mark}K`) return false;
        const fromRow = Math.floor(from / 8);
        const fromCol = from % 8;
        const toRow = Math.floor(to / 8);
        const toCol = to % 8;
        if (game.data.board[to]) return false;
        const dy = toRow - fromRow;
        const dx = toCol - fromCol;
        const king = piece === `${mark}K`;
        if (Math.abs(dx) !== Math.abs(dy)) return false;
        if (!king && ((mark === "X" && dy >= 0) || (mark === "O" && dy <= 0))) return false;
        if (Math.abs(dy) === 1) {
          if (Math.abs(dx) !== 1) return false;
        } else if (Math.abs(dy) === 2) {
          const middle = (fromRow + dy / 2) * 8 + (fromCol + dx / 2);
          const captured = game.data.board[middle];
          if (!captured || captured === mark || captured === `${mark}K`) return false;
          game.data.board[middle] = "";
        } else {
          return false;
        }
        game.data.board[from] = "";
        const promoted = (mark === "X" && toRow === 0) || (mark === "O" && toRow === 7);
        game.data.board[to] = promoted ? `${mark}K` : mark;
        const opponentMark = mark === "X" ? "O" : "X";
        if (!checkersHasMoves(game.data.board, opponentMark)) {
          finishGameRound(game, actorId, "У соперника не осталось ходов");
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "dots": {
        if (game.turn !== actorId) return false;
        const edge = action.edge === "v" ? "v" : "h";
        const max = edge === "h" ? 19 : 19;
        const index = clamp(Math.round(Number(action.index)), 0, max);
        if (game.data[edge][index]) return false;
        game.data[edge][index] = mark;
        const claimed = claimDotsBoxes(game.data, mark);
        if (game.data.boxes.every(Boolean)) {
          const x = game.data.boxes.filter((box) => box === "X").length;
          const o = game.data.boxes.filter((box) => box === "O").length;
          finishGameRound(game, x === o ? "" : x > o ? game.hostId : game.guestId, `Квадраты: ${x}:${o}`);
        } else if (!claimed) {
          game.turn = opponentId;
        }
        return true;
      }
      case "nim": {
        if (game.turn !== actorId) return false;
        const pile = clamp(Math.round(Number(action.pile)), 0, 2);
        const count = clamp(Math.round(Number(action.count)), 1, 3);
        if (game.data.piles[pile] < count) return false;
        game.data.piles[pile] -= count;
        if (game.data.piles.every((value) => value === 0)) {
          finishGameRound(game, actorId, "Забрал последний предмет");
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "guess": {
        if (game.turn !== actorId) return false;
        const guess = clamp(Math.round(Number(action.guess)), 1, 100);
        const secret = gameSecretNumber(game);
        game.data.lastGuess = guess;
        if (guess === secret) {
          finishGameRound(game, actorId, `Число ${secret}`);
        } else {
          if (guess < secret) {
            game.data.low = Math.max(game.data.low, guess + 1);
            game.data.lastResult = "больше";
          } else {
            game.data.high = Math.min(game.data.high, guess - 1);
            game.data.lastResult = "меньше";
          }
          game.turn = opponentId;
        }
        return true;
      }
      case "bulls": {
        if (game.turn !== actorId) return false;
        const guess = String(action.guess || "").replace(/\D/g, "").slice(0, 4);
        if (guess.length !== 4) return false;
        const secret = gameBullsCode(game);
        let exact = 0;
        for (let index = 0; index < 4; index += 1) if (guess[index] === secret[index]) exact += 1;
        const secretDigits = secret.split("");
        let near = 0;
        for (const digit of guess) {
          const position = secretDigits.indexOf(digit);
          if (position >= 0) {
            near += 1;
            secretDigits[position] = "x";
          }
        }
        near -= exact;
        game.data.history.push({ guess, exact, near });
        game.data.history = game.data.history.slice(-16);
        if (exact === 4) finishGameRound(game, actorId, `Код ${secret}`);
        else game.turn = opponentId;
        return true;
      }
      case "hangman": {
        if (game.turn !== actorId) return false;
        const letter = String(action.letter || "").toLowerCase().slice(0, 1);
        if (!/^[а-яa-z]$/.test(letter) || game.data.guessed.includes(letter)) return false;
        const word = gameHangmanWord(game);
        game.data.guessed.push(letter);
        game.data.lastLetter = letter;
        const guessedAll = [...new Set(word.split(""))].every((char) => char === "-" || game.data.guessed.includes(char));
        if (guessedAll) {
          finishGameRound(game, actorId, `Слово: ${word}`);
        } else if (!word.includes(letter)) {
          game.data.wrong += 1;
          if (game.data.wrong >= 6) {
            finishGameRound(game, opponentId, `Слово было: ${word}`);
          } else {
            game.turn = opponentId;
          }
        }
        return true;
      }
      case "wordchain": {
        if (action.resign === true) {
          finishGameRound(game, opponentId, "Сдача");
          return true;
        }
        if (game.turn !== actorId) return false;
        const word = cleanText(action.word, 30, "").toLowerCase();
        if (!/^[а-яёa-z-]{2,30}$/i.test(word)) return false;
        const words = game.data.words;
        if (words.includes(word)) return false;
        const last = words[words.length - 1] || "старт";
        if (word[0] !== last[last.length - 1]) return false;
        words.push(word);
        game.data.words = words.slice(-100);
        game.turn = opponentId;
        return true;
      }
      case "trivia": {
        if (game.turn !== actorId) return false;
        const index = clamp(Math.round(Number(action.answer)), 0, 3);
        const question = gameTriviaQuestion(game, game.data.index);
        if (!question) return false;
        const correct = index === question.answer;
        if (correct) {
          if (actorId === game.hostId) game.data.hostPoints += 1;
          else game.data.guestPoints += 1;
        }
        game.data.lastAnswer = index;
        game.data.correctAnswer = question.answer;
        game.data.index += 1;
        if (game.data.index >= 5) {
          const hostPoints = game.data.hostPoints;
          const guestPoints = game.data.guestPoints;
          finishGameRound(
            game,
            hostPoints === guestPoints ? "" : hostPoints > guestPoints ? game.hostId : game.guestId,
            `Счёт викторины: ${hostPoints}:${guestPoints}`,
          );
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      case "coin": {
        const choice = action.choice === "tails" ? "tails" : action.choice === "heads" ? "heads" : "";
        if (!choice) return false;
        if (actorId === game.hostId) {
          if (game.data.hostChoice) return false;
          game.data.hostChoice = choice;
        } else {
          if (game.data.guestChoice) return false;
          game.data.guestChoice = choice;
        }
        if (game.data.hostChoice && game.data.guestChoice) {
          const result = gameHash(`${game.id}:coin-result`) % 2 === 0 ? "heads" : "tails";
          const hostMatch = game.data.hostChoice === result;
          const guestMatch = game.data.guestChoice === result;
          game.data.result = result;
          game.data.revealed = true;
          finishGameRound(
            game,
            hostMatch === guestMatch ? "" : hostMatch ? game.hostId : game.guestId,
            `Монетка: ${result === "heads" ? "орёл" : "решка"}`,
          );
        }
        return true;
      }
      case "dice": {
        const roll = clamp(Math.round(Number(action.roll)), 1, 6);
        if (actorId === game.hostId) {
          if (game.data.hostRoll) return false;
          game.data.hostRoll = roll;
        } else {
          if (game.data.guestRoll) return false;
          game.data.guestRoll = roll;
        }
        if (game.data.hostRoll && game.data.guestRoll) {
          game.data.revealed = true;
          finishGameRound(
            game,
            game.data.hostRoll === game.data.guestRoll ? "" : game.data.hostRoll > game.data.guestRoll ? game.hostId : game.guestId,
            `Кубики: ${game.data.hostRoll}:${game.data.guestRoll}`,
          );
        }
        return true;
      }
      case "penalty": {
        if (game.turn !== actorId || game.data.shots.length >= 10) return false;
        const direction = ["left", "center", "right"].includes(action.dir) ? action.dir : "";
        if (!direction) return false;
        const keeper = gameKeeperDive(game, game.data.shots.length);
        const goal = direction !== keeper;
        game.data.shots.push({ by: actorId, dir: direction, keeper, goal });
        if (actorId === game.hostId && goal) game.data.hostGoals += 1;
        if (actorId === game.guestId && goal) game.data.guestGoals += 1;
        game.data.lastResult = goal ? "Гол!" : "Вратарь поймал";
        if (game.data.shots.length >= 10) {
          finishGameRound(
            game,
            game.data.hostGoals === game.data.guestGoals ? "" : game.data.hostGoals > game.data.guestGoals ? game.hostId : game.guestId,
            `Пенальти: ${game.data.hostGoals}:${game.data.guestGoals}`,
          );
        } else {
          game.turn = opponentId;
        }
        return true;
      }
      default:
        return false;
    }
  }

  function playGameAction(action) {
    const game = activeGame();
    if (!game || game.status !== "playing" || game.type === "tic" || game.type === "rps") return;
    if (!applyGameAction(game, action, state.identity.id)) return;
    game.updatedAt = now();
    state.games[game.id] = game;
    saveStateSoon();
    renderGames();
    const opponent = gameOpponent(game);
    try {
      sendToPeer(opponent.id, { kind: "game-action", gameId: game.id, action, at: now() });
    } catch (error) {
      toast(error.message || "Ход не отправлен", "error");
    }
  }

  function readGameInput(selector) {
    return document.querySelector(selector)?.value || "";
  }

  function handleGameStageClick(event) {
    const game = activeGame();
    if (!game || game.status !== "playing") return;
    const cell = event.target.closest("[data-game-cell]");
    if (cell) {
      const index = clamp(Math.round(Number(cell.dataset.gameCell)), 0, 224);
      if (game.type === "checkers") {
        const value = game.data.board[index];
        const mark = gameMarkFor(game, state.identity.id);
        if (value === mark || value === `${mark}K`) {
          runtime.gameSelection = runtime.gameSelection?.gameId === game.id && runtime.gameSelection.from === index
            ? null
            : { gameId: game.id, from: index };
          renderGames();
          return;
        }
        if (runtime.gameSelection?.gameId === game.id) {
          const from = runtime.gameSelection.from;
          runtime.gameSelection = null;
          playGameAction({ from, to: index });
        }
        return;
      }
      if (game.type === "c4") playGameAction({ col: index % 7 });
      else playGameAction({ cell: index });
      return;
    }
    const dot = event.target.closest("[data-dot-edge]");
    if (dot) {
      const [edge, rawIndex] = dot.dataset.dotEdge.split(":");
      playGameAction({ edge, index: Number(rawIndex) });
      return;
    }
    const nim = event.target.closest("[data-nim-pile]");
    if (nim) {
      playGameAction({ pile: Number(nim.dataset.nimPile), count: Number(nim.dataset.nimCount) });
      return;
    }
    const hangman = event.target.closest("[data-hangman-letter]");
    if (hangman) {
      playGameAction({ letter: hangman.dataset.hangmanLetter });
      return;
    }
    const trivia = event.target.closest("[data-trivia-answer]");
    if (trivia) {
      playGameAction({ answer: Number(trivia.dataset.triviaAnswer) });
      return;
    }
    const coin = event.target.closest("[data-coin-choice]");
    if (coin) {
      playGameAction({ choice: coin.dataset.coinChoice });
      return;
    }
    if (event.target.closest("[data-dice-roll]")) {
      playGameAction({ roll: 1 + Math.floor(Math.random() * 6) });
      return;
    }
    const penalty = event.target.closest("[data-penalty-dir]");
    if (penalty) {
      playGameAction({ dir: penalty.dataset.penaltyDir });
      return;
    }
    if (event.target.closest("[data-word-resign]")) {
      playGameAction({ resign: true });
      return;
    }
    const guess = event.target.closest("[data-guess-submit]");
    if (guess) {
      if (guess.dataset.guessSubmit === "guess") {
        const value = Number(readGameInput("#game-guess-input"));
        if (value >= 1 && value <= 100) playGameAction({ guess: value });
      } else {
        const value = readGameInput("#game-bulls-input").replace(/\D/g, "").slice(0, 4);
        if (value.length === 4) playGameAction({ guess: value });
      }
      return;
    }
    if (event.target.closest("[data-word-submit]")) {
      const value = readGameInput("#game-word-input").trim().toLowerCase();
      if (value) playGameAction({ word: value });
    }
  }

  function resetGame() {
    const game = activeGame();
    if (!game) {
      toast("Сначала пригласите друга в игру", "info");
      return;
    }
    if (game.hostId !== state.identity.id) {
      toast("Новую партию начинает пригласивший", "info");
      return;
    }
    if (game.type === "tic") {
      game.board = Array(9).fill("");
      game.status = "playing";
      game.winner = "";
      game.winnerId = "";
      game.resultText = "";
      game.winLine = [];
      game.turn = game.hostId;
    } else if (game.type === "rps") {
      game.rps = { ...game.rps, hostChoice: "", guestChoice: "", resolved: false, result: "" };
      game.status = "playing";
      game.winnerId = "";
      game.resultText = "";
    } else {
      game.data = initialGameData(game.type, game.id);
      game.status = "playing";
      game.winner = "";
      game.winnerId = "";
      game.resultText = "";
      game.winLine = [];
      game.turn = game.hostId;
    }
    game.updatedAt = now();
    state.games[game.id] = game;
    saveStateSoon();
    renderGames();
    try {
      sendToPeer(game.guestId, { kind: game.type === "rps" ? "game-rps-reset" : "game-reset", gameId: game.id, at: now() });
    } catch {
      /* ignore */
    }
  }

  function leaveGame() {
    const game = activeGame();
    if (!game) return;
    const opponent = gameOpponent(game);
    game.status = "left";
    game.updatedAt = now();
    state.games[game.id] = game;
    runtime.activeGame = "";
    saveStateSoon();
    renderGames();
    try {
      sendToPeer(opponent.id, { kind: "game-leave", gameId: game.id, at: now() });
    } catch {
      /* ignore */
    }
  }

  function flushGameInvites(peerId) {
    if (!runtime.gameInviteOutbox.length) return;
    const link = runtime.links.get(peerId);
    if (!link || link.channel?.readyState !== "open") return;
    const cutoff = now() - 30 * 60 * 1000;
    const remaining = [];
    for (const entry of runtime.gameInviteOutbox) {
      if (entry.at < cutoff) continue;
      if (entry.peerId !== peerId) {
        remaining.push(entry);
        continue;
      }
      const game = state.games[entry.game?.id];
      if (!game || game.status !== "invited" || game.hostId !== state.identity.id) continue;
      try {
        sendToPeer(peerId, { kind: "game-invite", game, at: now() });
      } catch {
        remaining.push(entry);
      }
    }
    runtime.gameInviteOutbox = remaining;
  }

  function syncGamesWithPeer(peerId) {
    if (!peerId) return;
    const link = runtime.links.get(peerId);
    if (!link || link.channel?.readyState !== "open") return;
    flushGameInvites(peerId);
    for (const game of Object.values(state.games)) {
      if (!game || game.hostId !== state.identity.id || game.guestId !== peerId) continue;
      if (game.status === "left" || game.status === "declined") continue;
      try {
        if (game.status === "invited") {
          sendToPeer(peerId, { kind: "game-invite", game, at: now() });
        } else {
          sendToPeer(peerId, { kind: "game-state", game, at: now() });
        }
      } catch {
        /* the link may have closed between the check and the send */
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Virtual LAN (n2n / Hamachi-like)                                    */
  /* ------------------------------------------------------------------ */

  function lanHelperAvailable() {
    return Boolean(runtime.lanHelper && runtime.lanHelper.ok !== false && runtime.lanHelper.available === true);
  }

  function lanRandomKey() {
    const bytes = new Uint8Array(24);
    try {
      crypto.getRandomValues(bytes);
    } catch {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  }

  function lanNetworkPayload() {
    return {
      networkId: state.lan.networkId,
      name: state.lan.name,
      community: state.lan.community,
      key: state.lan.key,
      supernode: state.lan.supernode,
      subnet: state.lan.subnet,
      hostIp: state.lan.hostIp,
      hostId: state.lan.hostId || state.identity.id,
      hostName: state.lan.hostName || state.identity.name,
      mtu: state.lan.mtu,
      createdAt: state.lan.createdAt,
    };
  }

  function nextLanIp() {
    const used = new Set([state.lan.myIp, state.lan.hostIp]);
    for (const member of Object.values(state.lan.members)) {
      if (member.ip) used.add(member.ip);
    }
    for (let octet = 2; octet <= 254; octet += 1) {
      const ip = `10.77.0.${octet}`;
      if (!used.has(ip)) return ip;
    }
    throw new Error("В сети закончились свободные IP-адреса");
  }

  async function lanApi(path, payload) {
    const response = await fetch(path, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    let data = null;
    try { data = await response.json(); } catch { /* not JSON */ }
    if (!response.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || `LAN API: HTTP ${response.status}`);
    }
    return data;
  }

  async function refreshLanStatus() {
    try {
      const response = await fetch("/api/lan/status", { cache: "no-store" });
      if (!response.ok) throw new Error("LAN API недоступен");
      const data = await response.json();
      if (!data || typeof data !== "object") throw new Error("Некорректный ответ LAN API");
      runtime.lanHelper = data;
      runtime.lanStatusAt = now();
      const running = data.running === true;
      state.lan.running = running;
      if (running) {
        const ip = String(data.ip || "").split("/")[0];
        // A helper reports the interface address of this device. Never replace
        // the address that was assigned by the host while a LAN is active.
        if (/^10\.77\.0\.\d{1,3}$/.test(ip) && !state.lan.myIp) state.lan.myIp = ip;
      }
    } catch (error) {
      runtime.lanHelper = {
        ok: false,
        available: false,
        mode: "unavailable",
        running: false,
        error: "LAN API недоступен. Виртуальная LAN работает только внутри InfinityOS.",
      };
      runtime.lanStatusAt = now();
      if (state.lan.active) state.lan.running = false;
    }
    renderLan();
  }

  async function createLan() {
    if (runtime.lanBusy) return;
    if (state.lan.active) {
      toast("Сначала остановите текущую LAN", "info");
      return;
    }
    if (!lanHelperAvailable()) {
      toast("LAN-помощник недоступен в этой среде", "error");
      return;
    }
    const name = cleanText(dom.lanCreateName.value, 48, "Infinity LAN");
    const supernode = cleanText(dom.lanCreateSupernode.value, 120, "supernode.ntop.org:7777");
    const mtu = clamp(Math.round(Number(dom.lanCreateMtu.value) || 1400), 1150, 1500);
    if (!/^[A-Za-z0-9._-]{1,253}:[0-9]{1,5}$/.test(supernode)) {
      toast("Укажите supernode в формате host:port", "error");
      return;
    }
    const networkId = uid("lan-");
    const community = `infinity-${uid().slice(0, 10)}`;
    const key = lanRandomKey().slice(0, 48);
    runtime.lanBusy = true;
    renderLan();
    try {
      const started = await lanApi("/api/lan/start", {
        networkId,
        community,
        key,
        ip: "10.77.0.1",
        supernode,
        name,
        mtu,
      });
      runtime.lanHelper = { ...(runtime.lanHelper || {}), ...started, available: true };
      runtime.lanStatusAt = now();
      state.lan = {
        ...defaultLan(),
        active: true,
        running: true,
        role: "host",
        networkId,
        name,
        community,
        key,
        supernode,
        hostIp: "10.77.0.1",
        myIp: "10.77.0.1",
        hostId: state.identity.id,
        hostName: state.identity.name,
        mtu,
        createdAt: now(),
      };
      saveStateSoon();
      toast("Виртуальная LAN создана. Пригласите друзей.", "success");
    } catch (error) {
      toast(`Не удалось создать LAN: ${error.message || error}`, "error");
    } finally {
      runtime.lanBusy = false;
      renderLan();
    }
  }

  async function restartLan() {
    if (runtime.lanBusy || !state.lan.active) return;
    if (!lanHelperAvailable()) {
      toast("LAN-помощник недоступен", "error");
      return;
    }
    runtime.lanBusy = true;
    renderLan();
    try {
      const started = await lanApi("/api/lan/start", {
        networkId: state.lan.networkId,
        community: state.lan.community,
        key: state.lan.key,
        ip: state.lan.myIp || state.lan.hostIp,
        supernode: state.lan.supernode,
        name: state.lan.name,
        mtu: state.lan.mtu,
      });
      runtime.lanHelper = { ...(runtime.lanHelper || {}), ...started, available: true };
      runtime.lanStatusAt = now();
      state.lan.running = true;
      saveStateSoon();
      if (state.lan.role === "guest" && state.lan.hostId) {
        lanSend(state.lan.hostId, {
          kind: "lan-join",
          networkId: state.lan.networkId,
          ip: state.lan.myIp,
          name: state.identity.name,
          token: state.lan.token,
          at: now(),
        });
      } else if (state.lan.role === "host") {
        broadcastLanMembers();
      }
      toast("LAN снова запущена", "success");
    } catch (error) {
      toast(`Не удалось запустить LAN: ${error.message || error}`, "error");
    } finally {
      runtime.lanBusy = false;
      await refreshLanStatus();
    }
  }

  async function stopLan(notify = true, silent = false) {
    if (runtime.lanBusy) return;
    runtime.lanBusy = true;
    const wasHost = state.lan.role === "host";
    if (notify && state.lan.active) {
      if (wasHost) {
        for (const member of Object.values(state.lan.members)) {
          if (member.status !== "joined") continue;
          lanSend(member.id, {
            kind: "lan-stop",
            networkId: state.lan.networkId,
            token: member.token || "",
            at: now(),
          });
        }
      } else if (state.lan.hostId) {
        lanSend(state.lan.hostId, {
          kind: "lan-leave",
          networkId: state.lan.networkId,
          token: state.lan.token,
          at: now(),
        });
      }
    }
    try {
      await lanApi("/api/lan/stop", { networkId: state.lan.networkId });
    } catch (error) {
      toast(`Остановка LAN: ${error.message || error}`, "error");
    }
    state.lan = defaultLan();
    runtime.lanInviteOutbox = [];
    runtime.lanBusy = false;
    saveStateSoon();
    await refreshLanStatus();
    renderLan();
    if (!silent) toast(wasHost ? "LAN остановлена" : "Вы вышли из LAN", "success");
  }

  function lanSend(peerId, payload) {
    const link = runtime.links.get(peerId);
    if (!link || !link.channel || link.channel.readyState !== "open") return false;
    try {
      return sendDirect(link, makeEnvelope(peerId, payload, 1));
    } catch {
      return false;
    }
  }

  function lanMembersSnapshot() {
    const rows = [{
      id: state.identity.id,
      name: state.identity.name,
      ip: state.lan.myIp,
      status: "joined",
      invitedAt: state.lan.createdAt || now(),
      joinedAt: state.lan.createdAt || now(),
    }];
    for (const member of Object.values(state.lan.members)) {
      if (!member || member.id === state.identity.id || member.status !== "joined") continue;
      rows.push({
        id: member.id,
        name: member.name,
        ip: member.ip,
        status: member.status,
        invitedAt: member.invitedAt,
        joinedAt: member.joinedAt,
      });
    }
    return rows;
  }

  function sendLanMembers(peerId) {
    if (!state.lan.active || state.lan.role !== "host" || !peerId) return;
    lanSend(peerId, {
      kind: "lan-members",
      networkId: state.lan.networkId,
      members: lanMembersSnapshot(),
      at: now(),
    });
  }

  function broadcastLanMembers() {
    if (!state.lan.active || state.lan.role !== "host") return;
    for (const member of Object.values(state.lan.members)) {
      if (member.status !== "joined") continue;
      sendLanMembers(member.id);
    }
  }

  function syncLanWithPeer(peerId) {
    if (!state.lan.active) return;
    if (state.lan.role === "host") {
      const member = state.lan.members[peerId];
      if (member?.status === "invited") {
        lanSend(peerId, {
          kind: "lan-invite",
          network: lanNetworkPayload(),
          assignedIp: member.ip,
          token: member.token,
          at: now(),
        });
      } else if (member?.status === "joined") {
        sendLanMembers(peerId);
      }
      return;
    }
    if (state.lan.role === "guest" && peerId === state.lan.hostId) {
      lanSend(peerId, {
        kind: "lan-sync",
        networkId: state.lan.networkId,
        ip: state.lan.myIp,
        name: state.identity.name,
        token: state.lan.token,
        at: now(),
      });
    }
  }

  function flushLanInvites(peerId) {
    if (!runtime.lanInviteOutbox.length) return;
    const cutoff = now() - LAN_INVITE_TTL;
    const remaining = [];
    for (const entry of runtime.lanInviteOutbox) {
      if (entry.at < cutoff) continue;
      if (entry.peerId !== peerId) {
        remaining.push(entry);
        continue;
      }
      const sent = lanSend(peerId, {
        kind: "lan-invite",
        network: entry.network,
        assignedIp: entry.assignedIp,
        token: entry.token,
        at: now(),
      });
      if (!sent) remaining.push(entry);
    }
    runtime.lanInviteOutbox = remaining;
  }

  function pruneLanInvites() {
    const cutoff = now() - LAN_INVITE_TTL;
    let changed = false;
    for (const [id, invite] of Object.entries(state.lan.pendingInvites)) {
      if (!invite || !invite.at || invite.at < cutoff) {
        delete state.lan.pendingInvites[id];
        changed = true;
      }
    }
    if (state.lan.active && state.lan.role === "host") {
      for (const [id, member] of Object.entries(state.lan.members)) {
        if (member.status === "invited" && member.invitedAt && member.invitedAt < cutoff) {
          delete state.lan.members[id];
          changed = true;
        }
      }
    }
    if (changed) saveStateSoon();
  }

  function inviteToLan(friendId) {
    if (!state.lan.active || state.lan.role !== "host") return;
    const contact = contactById(friendId);
    if (!contact) return;
    if (contact.direct !== true) {
      toast("В виртуальную LAN можно приглашать только прямых друзей", "info");
      return;
    }
    const existing = state.lan.members[friendId];
    if (existing?.status === "joined") {
      toast(`${contact.name} уже в LAN`, "info");
      return;
    }
    let ip = existing?.ip || "";
    if (!ip) {
      try { ip = nextLanIp(); } catch (error) { toast(error.message, "error"); return; }
    }
    const token = existing?.token || uid("lan-token-");
    state.lan.members[friendId] = {
      id: friendId,
      name: contact.name,
      ip,
      token,
      status: "invited",
      invitedAt: now(),
      joinedAt: existing?.joinedAt || 0,
    };
    saveStateSoon();
    renderLan();
    const invite = {
      peerId: friendId,
      network: lanNetworkPayload(),
      assignedIp: ip,
      token,
      at: now(),
    };
    const sent = lanSend(friendId, {
      kind: "lan-invite",
      network: invite.network,
      assignedIp: ip,
      token,
      at: invite.at,
    });
    if (sent) {
      toast(`Приглашение в LAN отправлено: ${contact.name}`, "success");
    } else {
      runtime.lanInviteOutbox.push(invite);
      toast(`${contact.name} офлайн — приглашение уйдёт при подключении`, "info");
    }
    broadcastLanMembers();
  }

  function lanDirectFrom(fromId, viaLink) {
    if (!fromId || fromId === state.identity.id) return false;
    if (viaLink && viaLink.peerId !== fromId) return false;
    const contact = contactById(fromId);
    return Boolean(contact && contact.direct === true);
  }

  function receiveLanPayload(payload, fromId, viaLink) {
    if (!payload || typeof payload !== "object" || !lanDirectFrom(fromId, viaLink)) return;
    const kind = payload.kind;
    if (kind === "lan-invite") {
      receiveLanInvite(payload, fromId, viaLink);
      return;
    }
    const isHostHere = state.lan.active && state.lan.role === "host";
    const isGuestHere = state.lan.active && state.lan.role === "guest";
    if (kind === "lan-join") {
      if (!isHostHere || payload.networkId !== state.lan.networkId) return;
      const contact = contactById(fromId);
      const member = state.lan.members[fromId];
      const token = cleanText(payload.token, 100, "");
      // A peer can only join after an explicit invite. The token prevents a
      // direct friend who has an old networkId from silently re-joining.
      if (!member || (member.token && token !== member.token)) return;
      if (!member.token && token) member.token = token;
      const wasJoined = member.status === "joined";
      const ip = /^10\.77\.0\.\d{1,3}$/.test(String(payload.ip || "")) ? String(payload.ip) : "";
      const ipTaken = ip && Object.values(state.lan.members).some((other) => other.id !== fromId && other.ip === ip);
      member.status = "joined";
      member.name = contact?.name || cleanText(payload.name, 48, member.name);
      if (ip && ip !== state.lan.hostIp && !ipTaken) member.ip = ip;
      member.joinedAt = now();
      state.lan.members[fromId] = member;
      saveStateSoon();
      renderLan();
      broadcastLanMembers();
      if (!wasJoined) toast(`${member.name} подключился к LAN`, "success");
      return;
    }
    if (kind === "lan-leave") {
      if (!isHostHere || payload.networkId !== state.lan.networkId) return;
      const member = state.lan.members[fromId];
      if (!member) return;
      const token = cleanText(payload.token, 100, "");
      if (member.token && token !== member.token) return;
      delete state.lan.members[fromId];
      saveStateSoon();
      renderLan();
      broadcastLanMembers();
      toast(`${member.name} вышел из LAN`, "info");
      return;
    }
    if (kind === "lan-decline") {
      if (!isHostHere) return;
      const member = state.lan.members[fromId];
      if (!member) return;
      const token = cleanText(payload.token, 100, "");
      if (member.token && token !== member.token) return;
      delete state.lan.members[fromId];
      saveStateSoon();
      renderLan();
      broadcastLanMembers();
      return;
    }
    if (kind === "lan-stop") {
      if (isGuestHere && fromId === state.lan.hostId && payload.networkId === state.lan.networkId) {
        toast("Хост остановил LAN", "info");
        void stopLan(false, true);
      }
      return;
    }
    if (kind === "lan-members") {
      if (!isGuestHere || fromId !== state.lan.hostId || payload.networkId !== state.lan.networkId) return;
      if (!Array.isArray(payload.members)) return;
      const members = {};
      let count = 0;
      for (const raw of payload.members.slice(0, 64)) {
        if (!raw || typeof raw !== "object") continue;
        const id = cleanText(raw.id, 100, "");
        if (!id || id === state.identity.id) continue;
        const ip = /^10\.77\.0\.\d{1,3}$/.test(String(raw.ip || "")) ? String(raw.ip) : "";
        members[id] = {
          id,
          name: cleanText(raw.name, 48, id === state.lan.hostId ? state.lan.hostName || "Хост" : "Участник"),
          ip,
          token: "",
          status: raw.status === "joined" ? "joined" : "invited",
          invitedAt: Number(raw.invitedAt) || now(),
          joinedAt: Number(raw.joinedAt) || 0,
        };
        count += 1;
        if (count >= 64) break;
      }
      if (state.lan.hostId && !members[state.lan.hostId]) {
        members[state.lan.hostId] = {
          id: state.lan.hostId,
          name: state.lan.hostName || "Хост",
          ip: state.lan.hostIp,
          token: "",
          status: "joined",
          invitedAt: state.lan.createdAt || now(),
          joinedAt: state.lan.createdAt || now(),
        };
      }
      state.lan.members = members;
      saveStateSoon();
      renderLan();
      return;
    }
    if (kind === "lan-sync") {
      if (!isHostHere || payload.networkId !== state.lan.networkId) return;
      const member = state.lan.members[fromId];
      if (!member) return;
      const token = cleanText(payload.token, 100, "");
      if (member.token && token !== member.token) return;
      if (!member.token && token) member.token = token;
      if (member.status !== "joined") {
        const ip = /^10\.77\.0\.\d{1,3}$/.test(String(payload.ip || "")) ? String(payload.ip) : "";
        const ipTaken = ip && Object.values(state.lan.members).some((other) => other.id !== fromId && other.ip === ip);
        member.status = "joined";
        member.name = contactById(fromId)?.name || cleanText(payload.name, 48, member.name);
        if (ip && ip !== state.lan.hostIp && !ipTaken) member.ip = ip;
        member.joinedAt = now();
        saveStateSoon();
        renderLan();
        broadcastLanMembers();
        toast(`${member.name} подключился к LAN`, "success");
      }
      sendLanMembers(fromId);
    }
  }

  function receiveLanInvite(payload, fromId, viaLink) {
    if (!payload || typeof payload !== "object" || viaLink?.peerId !== fromId) {
      /* LAN invites travel only over a direct friend link. */
      return;
    }
    const contact = contactById(fromId);
    if (!contact || contact.direct !== true) return;
    const network = payload.network;
    if (!network || typeof network !== "object") return;
    if (!/^[A-Za-z0-9_.-]{1,19}$/.test(String(network.community || ""))) return;
    if (!network.key || String(network.key).length < 8) return;
    const assignedIp = String(payload.assignedIp || "");
    if (!/^10\.77\.0\.(?:[2-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-4])$/.test(assignedIp)) return;
    const networkId = cleanText(network.networkId, 100, "");
    if (!networkId) return;
    const safeNetwork = {
      networkId,
      name: cleanText(network.name, 48, "Infinity LAN"),
      community: cleanText(network.community, 19, ""),
      key: cleanText(network.key, 64, ""),
      supernode: cleanText(network.supernode, 120, "supernode.ntop.org:7777"),
      subnet: cleanText(network.subnet, 32, "10.77.0.0/24"),
      hostIp: /^10\.77\.0\.\d{1,3}$/.test(String(network.hostIp || "")) ? String(network.hostIp) : "10.77.0.1",
      // The host identity is the direct link that delivered the invite. Never
      // trust a different hostId from the payload.
      hostId: fromId,
      hostName: contact.name,
      mtu: clamp(Math.round(Number(network.mtu) || 1400), 1150, 1500),
      createdAt: Number(network.createdAt) || now(),
    };
    state.lan.pendingInvites[fromId] = {
      fromId,
      fromName: contact.name,
      assignedIp,
      token: cleanText(payload.token, 100, ""),
      at: Number(payload.at) || now(),
      network: safeNetwork,
    };
    saveStateSoon();
    renderLan();
    notifyParent(`LAN-приглашение от ${contact.name}`);
    toast(`LAN-приглашение от ${contact.name}`, "info");
    showLanInviteModal(fromId);
  }

  function showLanInviteModal(fromId) {
    const invite = state.lan.pendingInvites[fromId];
    if (!invite || runtime.lanInviteModal === fromId) return;
    runtime.lanInviteModal = fromId;
    const busy = state.lan.active;
    openModal({
      title: "Приглашение в виртуальную LAN",
      subtitle: busy ? "Сначала остановите текущую LAN, чтобы принять новую." : "Хост приглашает вас в локальную сеть для игр.",
      icon: "fa-network-wired",
      body: `
        <div class="dc-info-list">
          <div><span>Хост</span><b>${escapeHtml(invite.fromName)}</b></div>
          <div><span>Сеть</span><b>${escapeHtml(invite.network.name)}</b></div>
          <div><span>Ваш IP</span><code>${escapeHtml(invite.assignedIp)}</code></div>
          <div><span>Supernode</span><code>${escapeHtml(invite.network.supernode)}</code></div>
        </div>
        <p class="dc-note"><i class="fas fa-lock"></i> n2n создаст виртуальный Ethernet-интерфейс и подключит его к сети хоста. Игровой трафик будет зашифрован ключом сети.</p>`,
      onClose: () => { runtime.lanInviteModal = ""; },
      actions: [
        { label: "Отклонить", onClick: () => declineLanInvite(fromId) },
        { label: "Принять", icon: "fa-check", primary: true, onClick: () => { closeModal(); acceptLanInvite(fromId); } },
      ],
    });
  }

  async function acceptLanInvite(fromId) {
    if (runtime.lanBusy) return;
    const invite = state.lan.pendingInvites[fromId];
    if (!invite) return;
    if (now() - invite.at > LAN_INVITE_TTL) {
      delete state.lan.pendingInvites[fromId];
      saveStateSoon();
      renderLan();
      toast("LAN-приглашение устарело", "info");
      return;
    }
    if (state.lan.active) {
      toast("Сначала остановите текущую LAN", "info");
      return;
    }
    if (!lanHelperAvailable()) {
      toast("LAN-помощник недоступен", "error");
      return;
    }
    runtime.lanBusy = true;
    renderLan();
    try {
      const started = await lanApi("/api/lan/start", {
        networkId: invite.network.networkId,
        community: invite.network.community,
        key: invite.network.key,
        ip: invite.assignedIp,
        supernode: invite.network.supernode,
        name: invite.network.name,
        mtu: invite.network.mtu,
      });
      runtime.lanHelper = { ...(runtime.lanHelper || {}), ...started, available: true };
      runtime.lanStatusAt = now();
      state.lan = {
        ...defaultLan(),
        active: true,
        running: true,
        role: "guest",
        networkId: invite.network.networkId,
        name: invite.network.name,
        community: invite.network.community,
        key: invite.network.key,
        supernode: invite.network.supernode,
        subnet: invite.network.subnet,
        hostIp: invite.network.hostIp,
        myIp: invite.assignedIp,
        hostId: invite.network.hostId || fromId,
        hostName: invite.network.hostName,
        token: invite.token || "",
        mtu: invite.network.mtu,
        createdAt: invite.network.createdAt,
        members: {
          [invite.network.hostId || fromId]: {
            id: invite.network.hostId || fromId,
            name: invite.network.hostName,
            ip: invite.network.hostIp,
            status: "joined",
            invitedAt: invite.network.createdAt,
            joinedAt: now(),
          },
        },
      };
      saveStateSoon();
      closeModal();
      runtime.page = "lan";
      renderNav();
      renderLan();
      const joined = lanSend(fromId, {
        kind: "lan-join",
        networkId: state.lan.networkId,
        ip: state.lan.myIp,
        name: state.identity.name,
        token: state.lan.token,
        at: now(),
      });
      delete state.lan.pendingInvites[fromId];
      saveStateSoon();
      toast(joined
        ? `Вы в LAN ${state.lan.name}`
        : `Вы в LAN ${state.lan.name}. Хост не в сети — подключение повторится.`,
      joined ? "success" : "info");
    } catch (error) {
      toast(`Не удалось войти в LAN: ${error.message || error}`, "error");
    } finally {
      runtime.lanBusy = false;
      renderLan();
    }
  }

  function declineLanInvite(fromId) {
    const invite = state.lan.pendingInvites[fromId];
    if (!invite) return;
    delete state.lan.pendingInvites[fromId];
    saveStateSoon();
    closeModal();
    renderLan();
    lanSend(fromId, {
      kind: "lan-decline",
      networkId: invite.network.networkId,
      token: invite.token || "",
      at: now(),
    });
  }

  function renderLan() {
    if (!dom.lanUnavailable) return;
    pruneLanInvites();
    const available = lanHelperAvailable();
    const helper = runtime.lanHelper;
    dom.lanUnavailable.hidden = available;
    if (!available) {
      dom.lanUnavailableText.textContent = helper?.error || "Модуль n2n или помощник TAP не установлены.";
    }
    dom.lanCreate.hidden = state.lan.active || !available;
    dom.lanForceStop.hidden = !(helper?.running && !state.lan.active);
    dom.lanActive.hidden = !state.lan.active;
    dom.lanCreateBtn.disabled = runtime.lanBusy;
    dom.lanForceStop.disabled = runtime.lanBusy;
    dom.lanStop.disabled = runtime.lanBusy;
    dom.lanRestart.disabled = runtime.lanBusy;
    const pendingCount = Object.keys(state.lan.pendingInvites).length;
    dom.lanPending.hidden = pendingCount === 0;

    if (state.lan.active) {
      const hostContact = state.lan.hostId ? contactById(state.lan.hostId) : null;
      const hostOnline = state.lan.role === "host" || Boolean(hostContact && isOnline(hostContact));
      dom.lanNetworkName.textContent = state.lan.name || "Infinity LAN";
      dom.lanRole.textContent = state.lan.role === "host" ? "ХОСТ" : "ГОСТЬ";
      if (helper?.mock) {
        dom.lanStatusText.textContent = helper.running
          ? "Демо-режим: интерфейс отмечен запущенным, n2n и TAP не используются."
          : "Демо-режим: нажмите «Запустить снова», чтобы проверить интерфейс.";
      } else if (!helper?.running) {
        dom.lanStatusText.textContent = "Интерфейс не запущен. Запустите его снова.";
      } else if (state.lan.role === "guest" && !hostOnline) {
        dom.lanStatusText.textContent = "Хост не в сети. Сеть может быть недоступна.";
      } else {
        dom.lanStatusText.textContent = "Интерфейс запущен и готов к играм.";
      }
      dom.lanIp.textContent = state.lan.myIp || "—";
      dom.lanInterface.textContent = helper?.interface || (state.lan.active ? "—" : "infinitylan0");
      dom.lanSupernode.textContent = state.lan.supernode || "—";
      dom.lanHost.textContent = state.lan.hostName
        ? `${state.lan.hostName} · ${state.lan.hostIp}`
        : state.lan.hostIp || "—";
      if (dom.lanMode) {
        dom.lanMode.textContent = helper?.mock
          ? "демо (n2n не запущен)"
          : helper?.available
            ? "n2n"
            : helper?.mode || "—";
      }
      const joined = 1 + Object.values(state.lan.members).filter((member) => member.status === "joined").length;
      dom.lanMemberCount.textContent = String(joined);
      dom.lanStop.innerHTML = state.lan.role === "host"
        ? `<i class="fas fa-stop"></i> Остановить LAN`
        : `<i class="fas fa-right-from-bracket"></i> Выйти из LAN`;
      dom.lanRestart.hidden = helper?.running === true;
      dom.lanHostArea.hidden = state.lan.role !== "host";
      dom.lanGuestArea.hidden = state.lan.role !== "guest";
      renderLanFriends();
      renderLanMembers();
    }
    renderLanPendingInvites();
  }

  function renderLanFriends() {
    if (!dom.lanFriends) return;
    const contacts = directContacts();
    if (!contacts.length) {
      dom.lanFriends.innerHTML = `<div class="dc-game-history-empty">Нет прямых друзей для приглашения.</div>`;
      return;
    }
    dom.lanFriends.innerHTML = contacts.map((contact) => {
      const member = state.lan.members[contact.id];
      const status = member?.status === "joined"
        ? `<span class="dc-lan-member-status joined">в сети</span>`
        : member?.status === "invited"
          ? `<span class="dc-lan-member-status invited">ожидает</span>`
          : "";
      const action = member?.status === "joined"
        ? ""
        : `<button type="button" class="btn btn-secondary" data-lan-invite="${escapeAttr(contact.id)}"><i class="fas fa-paper-plane"></i> ${member ? "Повторить" : "Пригласить"}</button>`;
      return `
        <div class="dc-lan-friend">
          ${avatarMarkup(contact)}
          <div class="dc-lan-person">
            <b>${escapeHtml(contact.name)}${isOnline(contact) ? "" : " · офлайн"}</b>
            <small>${escapeHtml(member?.ip || "IP будет назначен при приглашении")}</small>
          </div>
          ${status}
          ${action}
        </div>`;
    }).join("");
  }

  function lanMemberRow(member, label = "") {
    const isSelf = member.id === state.identity.id;
    const color = isSelf ? state.identity.color : colorFor(member.id || member.name);
    const avatar = isSelf
      ? avatarMarkup(state.identity)
      : `<span class="dc-avatar" style="--avatar-color:${safeColor(color, colorFor(member.id))}">${escapeHtml(initials(member.name))}</span>`;
    const contact = isSelf ? state.identity : contactById(member.id);
    const online = isSelf || Boolean(contact && isOnline(contact));
    const statusText = member.status === "joined"
      ? (online ? "в сети" : "офлайн")
      : member.status === "invited" ? "ожидает" : "нет";
    const statusClass = member.status === "joined" && online
      ? "joined"
      : member.status === "invited" ? "invited" : "";
    return `
      <div class="dc-lan-member">
        ${avatar}
        <div class="dc-lan-person"><b>${escapeHtml(member.name || "Друг")}${label ? ` · ${escapeHtml(label)}` : ""}</b><small>${escapeHtml(isSelf ? "это вы" : "участник сети")}</small></div>
        <code class="dc-lan-ip">${escapeHtml(member.ip || "—")}</code>
        <span class="dc-lan-member-status ${statusClass}">${statusText}</span>
      </div>`;
  }

  function renderLanMembers() {
    if (!dom.lanMembers) return;
    const rows = [];
    const seen = new Set();
    if (state.lan.role === "guest") {
      const host = state.lan.members[state.lan.hostId] || {
        id: state.lan.hostId,
        name: state.lan.hostName,
        ip: state.lan.hostIp,
        status: "joined",
      };
      rows.push(lanMemberRow(host, "хост"));
      seen.add(host.id);
    }
    rows.push(lanMemberRow({
      id: state.identity.id,
      name: state.identity.name,
      ip: state.lan.myIp,
      status: "joined",
    }, "вы"));
    seen.add(state.identity.id);
    for (const member of Object.values(state.lan.members)) {
      if (seen.has(member.id)) continue;
      rows.push(lanMemberRow(member));
      seen.add(member.id);
    }
    dom.lanMembers.innerHTML = rows.join("");
  }

  function renderLanPendingInvites() {
    if (!dom.lanPendingInvites) return;
    pruneLanInvites();
    const invites = Object.values(state.lan.pendingInvites).sort((a, b) => b.at - a.at);
    dom.lanPendingInvites.innerHTML = invites.length
      ? invites.map((invite) => `
        <div class="dc-lan-pending-item">
          <b>${escapeHtml(invite.fromName)}</b>
          <small>${escapeHtml(invite.network.name)} · ваш IP ${escapeHtml(invite.assignedIp)}</small>
          <div class="dc-lan-pending-actions">
            <button type="button" class="btn btn-primary" data-lan-accept="${escapeAttr(invite.fromId)}"><i class="fas fa-check"></i> Принять</button>
            <button type="button" class="btn btn-ghost" data-lan-decline="${escapeAttr(invite.fromId)}">Отклонить</button>
          </div>
        </div>`).join("")
      : `<div class="dc-game-history-empty">Нет приглашений</div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Groups and channels (owner-hub P2P model)                           */
  /* ------------------------------------------------------------------ */

  function groupById(groupId) {
    return state.groups[groupId] || null;
  }

  function roomById(roomId) {
    const room = groupById(roomId);
    return room?.type === "room" ? room : null;
  }

  function currentRoom() {
    return runtime.activeRoom ? roomById(runtime.activeRoom) : null;
  }

  function roomChannel(room, channelId) {
    return room?.channels?.find((channel) => channel.id === channelId) || null;
  }

  function roomTextChannel(room) {
    return room?.channels?.find((channel) => channel.type === "text") || null;
  }

  function roomChannelMessages(room, channelId) {
    if (!room) return [];
    room.channelMessages = room.channelMessages && typeof room.channelMessages === "object" ? room.channelMessages : {};
    if (!Array.isArray(room.channelMessages[channelId])) room.channelMessages[channelId] = [];
    return room.channelMessages[channelId];
  }

  function clearRoomChannelUnread(room, channelId) {
    if (!room || room.type !== "room") return;
    if (!room.channelUnread || typeof room.channelUnread !== "object") room.channelUnread = {};
    if (channelId) delete room.channelUnread[channelId];
    room.unread = Object.values(room.channelUnread).reduce((total, count) => total + (Number(count) || 0), 0);
  }

  function roomCryptoReady(room) {
    return Boolean(room?.type === "room" && room.e2eeEnabled !== false && e2eeApi() && runtime.e2eeIdentity);
  }

  async function ensureOwnRoomKey(room) {
    if (!room || room.type !== "room" || room.ownerId !== state.identity.id) return false;
    if (room.e2eeKey) return true;
    if (!runtime.e2eeIdentity) await ensureLocalE2EE();
    const api = e2eeApi();
    if (!api || !runtime.e2eeIdentity) return false;
    try {
      room.e2eeKey = await api.createRoomKey(room.id);
      saveGroup(room);
      return true;
    } catch (error) {
      console.warn("infinity-social: room key creation failed", error?.code || error?.message || error);
      return false;
    }
  }

  async function distributeRoomKey(room) {
    if (!room || room.type !== "room" || room.ownerId !== state.identity.id) return false;
    if (!await ensureOwnRoomKey(room)) return false;
    const api = e2eeApi();
    if (!api || !runtime.e2eeIdentity || !room.e2eeKey) return false;
    const wraps = {};
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      const recipientPublic = member.e2eePublic || contactById(member.id)?.e2eePublic;
      if (!recipientPublic) continue;
      try {
        wraps[member.id] = await api.wrapRoomKeyFor({
          identity: runtime.e2eeIdentity,
          roomKey: room.e2eeKey,
          recipientPublic,
          from: state.identity.id,
          to: member.id,
          roomId: room.id,
        });
      } catch (error) {
        console.warn("infinity-social: room key wrap failed", error?.code || error?.message || error);
      }
    }
    room.e2eeWraps = wraps;
    saveGroup(room);
    broadcastGroupState(room);
    return true;
  }

  async function adoptRoomKey(room) {
    if (!room || room.type !== "room" || room.e2eeKey || room.e2eeEnabled === false) return Boolean(room?.e2eeKey);
    if (!runtime.e2eeIdentity) await ensureLocalE2EE();
    const api = e2eeApi();
    const wrapped = room.e2eeWraps?.[state.identity.id];
    const ownerPublic = contactById(room.ownerId)?.e2eePublic;
    if (!api || !runtime.e2eeIdentity || !wrapped || !ownerPublic) return false;
    try {
      room.e2eeKey = await api.unwrapRoomKey({
        identity: runtime.e2eeIdentity,
        wrapped,
        roomId: room.id,
        senderPublic: ownerPublic,
        expectedFrom: room.ownerId,
        expectedTo: state.identity.id,
      });
      saveGroup(room);
      void decryptRoomHistory(room);
      return true;
    } catch (error) {
      console.warn("infinity-social: room key unwrap failed", error?.code || error?.message || error);
      return false;
    }
  }

  async function decryptRoomHistory(room) {
    if (!room?.e2eeKey || !roomCryptoReady(room)) return;
    const api = e2eeApi();
    if (!api) return;
    let changed = false;
    for (const list of Object.values(room.channelMessages || {})) {
      if (!Array.isArray(list)) continue;
      for (const message of list) {
        if (!message?.e2ee || message.text) continue;
        try {
          const result = await api.decryptRoomText({
            roomKey: room.e2eeKey,
            envelope: message.e2ee,
            roomId: room.id,
            expectedFrom: message.from,
          });
          message.text = result?.text || "";
          message.encrypted = true;
          changed = true;
        } catch { /* leave the placeholder */ }
      }
    }
    if (changed) saveGroup(room);
    if (runtime.page === "messages" && runtime.activeRoom === room.id) renderRoom();
  }

  function roomWireMessage(message) {
    if (!message?.e2ee) return message;
    return { ...message, text: "", sticker: "" };
  }

  function currentGroup() {
    return runtime.activeGroup ? groupById(runtime.activeGroup) : null;
  }

  function groupRole(group) {
    if (!group) return "";
    if (group.ownerId === state.identity.id) return "owner";
    return group.members[state.identity.id]?.role || "";
  }

  function groupCanPost(group) {
    const role = groupRole(group);
    if (!role) return false;
    if (role === "owner" || role === "admin") return true;
    return (group.type === "group" || group.type === "room") && role === "member";
  }

  function groupCanChat(group) {
    return (group?.type === "group" || group?.type === "room" || group?.type === "chat") && Boolean(groupRole(group));
  }

  function groupCanManage(group) {
    const role = groupRole(group);
    return role === "owner" || role === "admin";
  }

  function groupPublic(group) {
    const copy = JSON.parse(JSON.stringify(group));
    copy.pendingInvite = null;
    copy.unread = 0;
    /* Keep state snapshots below the data-channel message limit. Existing
       members merge these snapshots with their local history. */
    copy.posts = copy.posts.slice(-60).map((post) => ({
      ...post,
      text: post.text.slice(0, 1500),
      comments: post.comments.slice(-20).map((comment) => ({
        ...comment,
        text: comment.text.slice(0, 800),
      })),
    }));
    copy.messages = copy.messages.slice(-80).map((message) => ({
      ...message,
      text: message.text.slice(0, 800),
    }));
    if (copy.type === "room") {
      copy.channelMessages = Object.fromEntries(Object.entries(copy.channelMessages || {}).map(([channelId, list]) => [
        channelId,
        (Array.isArray(list) ? list : []).slice(-80).map((message) => ({
          ...message,
          text: message.e2ee ? "" : String(message.text || "").slice(0, 800),
          sticker: message.e2ee ? "" : message.sticker,
        })),
      ]));
      copy.channelUnread = {};
      copy.voicePresence = {};
      delete copy.e2eeKey;
    }
    copy.requests = {};
    copy.albums = (copy.albums || []).slice(-30).map((album) => ({
      ...album,
      photos: album.photos.slice(-60),
    }));
    copy.articles = copy.articles.slice(-30).map((article) => ({
      ...article,
      text: article.text.slice(0, 4000),
    }));
    copy.forum = copy.forum.slice(-30).map((thread) => ({
      ...thread,
      text: thread.text.slice(0, 1500),
      replies: thread.replies.slice(-20).map((reply) => ({
        ...reply,
        text: reply.text.slice(0, 800),
      })),
    }));
    return copy;
  }

  function saveGroup(group) {
    group.updatedAt = now();
    state.groups[group.id] = group;
    saveStateSoon();
  }

  function sendGroupPayload(peerId, payload) {
    try {
      sendToPeer(peerId, payload);
      return true;
    } catch {
      return false;
    }
  }

  function broadcastGroupState(group) {
    const payload = { kind: "group-state", group: groupPublic(group), at: now() };
    for (const member of Object.values(group.members)) {
      if (member.id === state.identity.id) continue;
      sendGroupPayload(member.id, payload);
    }
  }

  function sendToGroupOwner(group, payload) {
    if (!group || group.ownerId === state.identity.id) return false;
    return sendGroupPayload(group.ownerId, { ...payload, groupId: group.id, at: now() });
  }

  function syncGroupsWithPeer(peerId) {
    syncPublicDirectory(peerId);
    for (const group of Object.values(state.groups)) {
      if (group.ownerId === state.identity.id) {
        if (group.members[peerId]) {
          sendGroupPayload(peerId, { kind: "group-state", group: groupPublic(group), at: now() });
        }
      } else if (group.ownerId === peerId && group.members[state.identity.id]) {
        sendGroupPayload(peerId, { kind: "group-join", groupId: group.id, inviteCode: group.inviteCode, at: now() });
      }
    }
  }

  function connectedDirectContacts() {
    return directContacts().filter((contact) => runtime.links.has(contact.id));
  }

  function syncPublicDirectory(peerId) {
    const cards = Object.values(state.groups)
      .filter((group) => group.ownerId === state.identity.id && group.public)
      .map(groupDirectoryCard);
    if (cards.length) sendGroupPayload(peerId, { kind: "group-directory", cards, at: now() });
  }

  function announcePublicGroup(group) {
    if (!group || group.ownerId !== state.identity.id) return;
    for (const contact of connectedDirectContacts()) {
      if (group.public) {
        sendGroupPayload(contact.id, { kind: "group-directory", cards: [groupDirectoryCard(group)], at: now() });
      } else {
        sendGroupPayload(contact.id, { kind: "group-directory-remove", groupId: group.id, at: now() });
      }
    }
  }

  function receiveGroupDirectory(payload, fromId) {
    let changed = false;
    if (payload.kind === "group-directory-remove") {
      const groupId = cleanText(payload.groupId, 100, "");
      const card = state.groupDirectory[groupId];
      if (card && card.ownerId === fromId) {
        delete state.groupDirectory[groupId];
        changed = true;
      }
    } else {
      for (const raw of Array.isArray(payload.cards) ? payload.cards.slice(0, 100) : []) {
        const card = normalizeGroupCard(raw);
        if (!card || card.ownerId !== fromId || state.groups[card.id]) continue;
        const existing = state.groupDirectory[card.id];
        if (existing && existing.updatedAt >= card.updatedAt) continue;
        card.receivedAt = now();
        state.groupDirectory[card.id] = card;
        changed = true;
      }
      const entries = Object.entries(state.groupDirectory);
      if (entries.length > 200) {
        entries.sort((first, second) => (second[1].updatedAt || 0) - (first[1].updatedAt || 0));
        state.groupDirectory = Object.fromEntries(entries.slice(0, 200));
      }
    }
    if (changed) {
      saveStateSoon();
      if (runtime.page === "groups") renderGroupList();
    }
    return changed;
  }

  function joinPublicGroup(groupId) {
    const card = state.groupDirectory[groupId];
    if (!card) return;
    if (state.groups[groupId]) {
      openGroup(groupId);
      return;
    }
    if (!contactById(card.ownerId)) {
      toast("Владелец сообщества должен быть у вас в друзьях", "error");
      return;
    }
    const sent = sendGroupPayload(card.ownerId, {
      kind: "group-request",
      groupId: card.id,
      ownerId: card.ownerId,
      inviteCode: "",
      public: true,
      name: state.identity.name,
      at: now(),
    });
    toast(sent ? "Заявка отправлена владельцу" : "Владелец сейчас не в сети", sent ? "success" : "info");
  }

  function openCreateGroupDialog(preferredType = "group") {
    const originPage = runtime.page;
    let selectedType = ["chat", "channel", "room"].includes(preferredType) ? preferredType : "group";
    const isChat = selectedType === "chat";
    const body = `
      <div class="dc-group-create-form">
        <label>Тип
          <select id="group-create-type">
            <option value="chat">Групповой чат — переписка нескольких друзей</option>
            <option value="group">Группа — посты и общий чат</option>
            <option value="room">Комната — чат, звонки и сообщество</option>
            <option value="channel">Канал — публикации для подписчиков</option>
          </select>
        </label>
        <label>Название<input id="group-create-name" type="text" maxlength="64" placeholder="${isChat ? "Например, Друзья" : "Например, Игровой клуб"}" /></label>
        <label>Описание<textarea id="group-create-description" rows="3" maxlength="400" placeholder="${isChat ? "О чём чат (необязательно)" : "О чём сообщество"}"></textarea></label>
        <label>Цвет<input id="group-create-color" type="color" value="#7aa2ff" /></label>
        <label class="dc-toggle-row"><input id="group-create-public" type="checkbox" /><span>Публичное сообщество — видно в каталоге друзей</span></label>
      </div>`;
    openModal({
      title: isChat ? "Новый групповой чат" : "Новое сообщество",
      subtitle: isChat
        ? "Соберите нескольких друзей в одном диалоге — как в обычном мессенджере."
        : "Комната для чата и звонков, группа для общения или канал для публикаций.",
      icon: isChat ? "fa-user-group" : "fa-users",
      body,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Создать",
          icon: "fa-plus",
          primary: true,
          onClick: () => {
            const typeValue = $("#group-create-type")?.value || "group";
            selectedType = ["chat", "channel", "room"].includes(typeValue) ? typeValue : "group";
            const name = cleanText($("#group-create-name")?.value || "", 64, "");
            const description = cleanText($("#group-create-description")?.value || "", 400, "");
            const color = safeColor($("#group-create-color")?.value || "", "#7aa2ff");
            if (!name) {
              toast(selectedType === "chat" ? "Введите название чата" : "Введите название сообщества", "error");
              return;
            }
            const group = normalizeGroup({
              id: uid(selectedType === "channel" ? "channel-" : selectedType === "room" ? "room-" : "group-"),
              type: selectedType,
              name,
              description,
              color,
              ownerId: state.identity.id,
              ownerName: state.identity.name,
              inviteCode: uid().slice(0, 16),
              public: selectedType === "chat" ? false : $("#group-create-public")?.checked === true,
              createdAt: now(),
              updatedAt: now(),
              members: {
                [state.identity.id]: {
                  id: state.identity.id,
                  name: state.identity.name,
                  role: "owner",
                  joinedAt: now(),
                },
              },
              posts: [],
              messages: [],
              pendingInvite: null,
            });
            if (!group) return;
            state.groups[group.id] = group;
            saveStateSoon();
            closeModal();
            announcePublicGroup(group);
            if (selectedType === "chat") {
              openChatGroup(group.id);
              toast("Групповой чат создан", "success");
              return;
            }
            runtime.activeGroup = group.id;
            runtime.groupTab = selectedType === "room" ? "chat" : "posts";
            runtime.groupReturnPage = originPage === "messages" ? "messages" : "groups";
            switchPage("groups");
            renderGroups();
            toast(selectedType === "channel" ? "Канал создан" : selectedType === "room" ? "Комната создана" : "Группа создана", "success");
          },
        },
      ],
    });
    const typeSelect = $("#group-create-type");
    if (typeSelect) typeSelect.value = selectedType;
  }

  function hasPendingGroupInvite(groupId, friendId) {
    return Boolean(state.groupInvites?.[groupId]?.[friendId]);
  }

  function setPendingGroupInvite(groupId, friendId, pending) {
    const group = groupId ? state.groupInvites?.[groupId] : null;
    if (pending) {
      state.groupInvites[groupId] = state.groupInvites[groupId] || {};
      state.groupInvites[groupId][friendId] = now();
    } else if (group) {
      delete state.groupInvites[groupId][friendId];
      if (!Object.keys(state.groupInvites[groupId]).length) delete state.groupInvites[groupId];
    }
    saveStateSoon();
  }

  function clearGroupInvitesForMembers(group) {
    const pending = state.groupInvites?.[group?.id];
    if (!pending) return;
    let changed = false;
    for (const memberId of Object.keys(group.members || {})) {
      if (!pending[memberId]) continue;
      delete pending[memberId];
      changed = true;
    }
    if (Object.keys(pending).length === 0) delete state.groupInvites[group.id];
    if (changed) saveStateSoon();
  }

  function flushGroupInvites(peerId) {
    const contact = contactById(peerId);
    if (!contact?.direct) return;
    const link = runtime.links.get(peerId);
    if (!link || link.channel?.readyState !== "open") return;
    let changed = false;
    for (const [groupId, entries] of Object.entries(state.groupInvites || {})) {
      if (!entries[peerId]) continue;
      const group = groupById(groupId);
      if (!group) {
        delete state.groupInvites[groupId];
        changed = true;
        continue;
      }
      if (group.members[peerId] || group.banned?.includes(peerId)) {
        delete state.groupInvites[groupId][peerId];
        if (!Object.keys(state.groupInvites[groupId]).length) delete state.groupInvites[groupId];
        changed = true;
        continue;
      }
      if (sendGroupPayload(peerId, { kind: "group-invite", group: groupPublic(group), at: now() })) {
        delete state.groupInvites[groupId][peerId];
        if (!Object.keys(state.groupInvites[groupId]).length) delete state.groupInvites[groupId];
        changed = true;
      }
    }
    if (changed) {
      saveStateSoon();
      if (runtime.activeGroup) renderGroups();
    }
  }

  function showInviteFriendToGroupModal(friendId) {
    const friend = contactById(friendId);
    if (!friend) return;
    const targets = Object.values(state.groups)
      .filter((group) => groupCanManage(group) && !group.members[friendId] && !group.banned?.includes(friendId))
      .sort((first, second) => first.name.localeCompare(second.name));
    openModal({
      title: `Добавить ${friend.name}`,
      subtitle: "Выберите комнату, группу или канал. Приглашение уйдёт по P2P — файлы не нужны.",
      icon: "fa-user-plus",
      body: targets.length
        ? `<div class="dc-group-invite-list">${targets.map((group) => `
            <div class="dc-group-invite-friend">
              ${groupAvatarMarkup(group, "dc-avatar-sm")}
              <div class="dc-group-invite-friend-main"><b>${escapeHtml(group.name)}</b><small>${escapeHtml(groupTypeLabel(group.type))}${hasPendingGroupInvite(group.id, friendId) ? " · ожидает" : ""}</small></div>
              <button type="button" class="btn btn-secondary" data-invite-friend-group="${escapeAttr(group.id)}" ${hasPendingGroupInvite(group.id, friendId) ? "disabled" : ""}><i class="fas ${hasPendingGroupInvite(group.id, friendId) ? "fa-clock" : "fa-paper-plane"}"></i> ${hasPendingGroupInvite(group.id, friendId) ? "Ожидает" : "Пригласить"}</button>
            </div>`).join("")}</div>`
        : `<div class="dc-empty"><i class="fas fa-users"></i><h3>Нет доступных сообществ</h3><p>Вы уже добавили друга везде, где можете приглашать, или у вас нет своих комнат и групп.</p></div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-invite-friend-group]");
      if (!button) return;
      const sent = inviteToGroup(button.dataset.inviteFriendGroup, friendId);
      button.disabled = true;
      button.innerHTML = sent
        ? `<i class="fas fa-check"></i> Отправлено`
        : `<i class="fas fa-clock"></i> Ожидает`;
    });
  }

  function inviteToGroup(groupId, friendId) {
    const group = groupById(groupId);
    if (!group) return;
    const role = groupRole(group);
    if (role !== "owner" && role !== "admin") {
      toast("Приглашать может владелец или администратор сообщества", "info");
      return;
    }
    const contact = contactById(friendId);
    if (!contact || contact.direct !== true) {
      toast("Приглашать можно только прямых друзей", "info");
      return;
    }
    if (group.members[friendId]) {
      toast("Этот друг уже в сообществе", "info");
      return;
    }
    if (group.banned?.includes(friendId)) {
      toast("Этот друг заблокирован в сообществе", "info");
      return;
    }
    if (sendGroupPayload(friendId, {
      kind: "group-invite",
      group: groupPublic(group),
      at: now(),
    })) {
      setPendingGroupInvite(group.id, friendId, false);
      toast(`Приглашение отправлено: ${contact.name}`, "success");
      return true;
    }
    setPendingGroupInvite(group.id, friendId, true);
    toast(`${contact.name} сейчас не в сети — приглашение отправится, когда появится`, "info");
    return false;
  }

  function receiveGroupPayload(payload, fromId, viaLink) {
    const kind = payload.kind;
    const groupId = cleanText(payload.groupId, 100, "");
    const local = groupId ? groupById(groupId) : null;

    if (kind === "group-directory" || kind === "group-directory-remove") {
      receiveGroupDirectory(payload, fromId);
      return;
    }

    if (kind === "room-chat") {
      void receiveRoomChat(payload, fromId);
      return;
    }

    if (kind === "room-chat-update") {
      void receiveRoomChatUpdate(payload, fromId);
      return;
    }

    if (kind === "room-typing") {
      receiveRoomTyping(payload, fromId);
      return;
    }

    if (kind === "room-moderate") {
      receiveRoomModerate(payload, fromId);
      return;
    }

    if (kind.startsWith("gcall-")) {
      handleGroupCallPayload(payload, fromId);
      return;
    }

    if (kind === "group-album" || kind.startsWith("group-media-")) {
      receiveGroupMediaPayload(payload, fromId);
      return;
    }

    if (kind === "group-request") {
      if (!local || local.ownerId !== state.identity.id) return;
      const suppliedCode = cleanText(payload.inviteCode, 64, "");
      const publicJoin = payload.public === true && local.public === true;
      if (!publicJoin && suppliedCode !== local.inviteCode) return;
      if (local.banned?.includes(fromId) || local.members[fromId]) return;
      const contact = contactById(fromId);
      if (!contact) return;
      local.requests = local.requests || {};
      local.requests[fromId] = { id: fromId, name: contact.name, at: now() };
      saveGroup(local);
      renderGroups();
      notifyParent(`${contact.name} просит вступить в «${local.name}»`);
      toast(`Заявка на вступление: ${contact.name}`, "info");
      return;
    }

    if (kind === "group-reject") {
      toast("Заявка на вступление отклонена", "info");
      return;
    }

    if (kind === "group-invite") {
      const group = normalizeGroup(payload.group);
      if (!group) return;
      const sender = contactById(fromId);
      const senderMember = group.members[fromId];
      const trusted = group.ownerId === fromId || senderMember?.role === "admin";
      if (!sender?.direct || !trusted) return;
      const existing = groupById(group.id);
      if (existing) {
        if (existing.ownerId !== group.ownerId) return;
        existing.pendingInvite = {
          fromId,
          fromName: contactById(fromId)?.name || group.ownerName,
          at: now(),
        };
        saveStateSoon();
        renderGroups();
        renderConversations();
        notifyParent(`Приглашение в «${existing.name}»`);
        toast(`Приглашение в «${existing.name}»`, "info");
        showGroupInviteModal(existing.id);
        return;
      }
      group.pendingInvite = {
        fromId,
        fromName: contactById(fromId)?.name || group.ownerName,
        at: now(),
      };
      group.unread = 0;
      state.groups[group.id] = group;
      saveStateSoon();
      renderGroups();
      renderConversations();
      notifyParent(`Приглашение в «${group.name}»`);
      toast(`Приглашение в «${group.name}»`, "info");
      showGroupInviteModal(group.id);
      return;
    }

    if (kind === "group-state") {
      const group = normalizeGroup(payload.group);
      if (!group || group.ownerId !== fromId) return;
      const existing = groupById(group.id);
      if (!existing && !group.members[state.identity.id]) return;
      group.unread = existing?.unread || 0;
      const viewingPosts = runtime.activeGroup === group.id && runtime.page === "groups" && runtime.groupTab === "posts";
      if (existing && group.lastAt > (existing.lastAt || 0) && !viewingPosts) {
        group.unread = clamp(group.unread + 1, 0, 9999);
      }
      group.pendingInvite = null;
      if (existing) {
        const posts = new Map(existing.posts.map((post) => [post.id, post]));
        for (const post of group.posts) {
          const before = posts.get(post.id);
          if (!before) {
            posts.set(post.id, post);
            continue;
          }
          const comments = new Map(before.comments.map((comment) => [comment.id, comment]));
          for (const comment of post.comments) {
            const oldComment = comments.get(comment.id);
            comments.set(comment.id, oldComment && oldComment.text.length > comment.text.length
              ? oldComment
              : comment);
          }
          posts.set(post.id, {
            ...before,
            ...post,
            text: before.text.length > post.text.length ? before.text : post.text,
            comments: [...comments.values()].sort((a, b) => a.at - b.at).slice(-100),
          });
        }
        group.posts = [...posts.values()].sort((a, b) => a.at - b.at).slice(-250);
        const messages = new Map(existing.messages.map((message) => [message.id, message]));
        for (const message of group.messages) {
          const before = messages.get(message.id);
          messages.set(message.id, before && before.text.length > message.text.length ? before : message);
        }
        group.messages = [...messages.values()].sort((a, b) => a.at - b.at).slice(-600);
        const articles = new Map((existing.articles || []).map((article) => [article.id, article]));
        for (const article of group.articles || []) articles.set(article.id, article);
        group.articles = [...articles.values()].sort((a, b) => a.at - b.at).slice(-80);
        const forum = new Map((existing.forum || []).map((thread) => [thread.id, thread]));
        for (const thread of group.forum || []) {
          const before = forum.get(thread.id);
          if (!before) {
            forum.set(thread.id, thread);
            continue;
          }
          const replies = new Map((before.replies || []).map((reply) => [reply.id, reply]));
          for (const reply of thread.replies || []) replies.set(reply.id, reply);
          forum.set(thread.id, {
            ...before,
            ...thread,
            text: (before.text || "").length > (thread.text || "").length ? before.text : thread.text,
            replies: [...replies.values()].sort((a, b) => a.at - b.at).slice(-100),
          });
        }
        group.forum = [...forum.values()].sort((a, b) => a.at - b.at).slice(-80);
        const albums = new Map((existing.albums || []).map((album) => [album.id, album]));
        for (const album of group.albums || []) {
          const before = albums.get(album.id);
          if (!before) {
            albums.set(album.id, album);
            continue;
          }
          const photos = new Map((before.photos || []).map((photo) => [photo.id, photo]));
          for (const photo of album.photos || []) photos.set(photo.id, photo);
          albums.set(album.id, {
            ...before,
            ...album,
            photos: [...photos.values()].sort((a, b) => a.at - b.at).slice(-120),
          });
        }
        group.albums = [...albums.values()].sort((a, b) => a.createdAt - b.createdAt).slice(-50);
        if (group.type === "room") {
          const channelMessages = {};
          for (const channel of group.channels) {
            const previous = new Map((existing.channelMessages?.[channel.id] || []).map((message) => [message.id, message]));
            for (const message of group.channelMessages?.[channel.id] || []) {
              const before = previous.get(message.id);
              if (!before) {
                previous.set(message.id, message);
                continue;
              }
              previous.set(message.id, {
                ...before,
                ...message,
                text: (before.text || "").length > (message.text || "").length ? before.text : message.text,
                reactions: Object.keys(message.reactions || {}).length ? message.reactions : before.reactions,
              });
            }
            channelMessages[channel.id] = [...previous.values()].sort((a, b) => a.at - b.at).slice(-200);
          }
          group.channelMessages = channelMessages;
          group.channelUnread = {};
          for (const channel of group.channels) {
            const count = Number(existing?.channelUnread?.[channel.id]) || 0;
            if (channel.type === "text" && count > 0) group.channelUnread[channel.id] = clamp(count, 0, 9999);
          }
          group.unread = Object.values(group.channelUnread).reduce((total, count) => total + count, 0);
          group.voicePresence = existing.voicePresence || {};
        }
        group.lastAt = Math.max(group.lastAt, existing.lastAt || 0);
      }
      if (group.type === "room" && existing?.e2eeKey) group.e2eeKey = existing.e2eeKey;
      state.groups[group.id] = group;
      clearGroupInvitesForMembers(group);
      if (group.type === "room") {
        void adoptRoomKey(group).then(() => decryptRoomHistory(group));
        if (runtime.activeRoom === group.id) {
          if (!roomChannel(group, runtime.activeRoomChannel)) {
            runtime.activeRoomChannel = roomTextChannel(group)?.id || group.channels[0]?.id || "";
            runtime.roomReply = null;
            runtime.roomEditId = "";
          }
          renderRoom();
        }
      }
      if (runtime.activeGroup === group.id) renderGroups();
      if (runtime.activeGroupChat === group.id) renderChat();
      if (group.type === "chat") renderConversations();
      saveStateSoon();
      return;
    }

    if (kind === "group-join") {
      if (!local || local.ownerId !== state.identity.id) return;
      const contact = contactById(fromId);
      if (!contact) return;
      if (local.banned?.includes(fromId)) return;
      if (!local.members[fromId] && cleanText(payload.inviteCode, 64, "") !== local.inviteCode) return;
      local.members[fromId] = {
        id: fromId,
        name: contact.name,
        role: local.type === "channel" ? "subscriber" : "member",
        e2eePublic: payload.e2eePublic && typeof payload.e2eePublic === "object" ? payload.e2eePublic : contact.e2eePublic || null,
        joinedAt: now(),
      };
      setPendingGroupInvite(local.id, fromId, false);
      saveGroup(local);
      broadcastGroupState(local);
      sendGroupPayload(fromId, { kind: "group-state", group: groupPublic(local), at: now() });
      if (local.type === "room") {
        void ensureOwnRoomKey(local).then(() => distributeRoomKey(local));
      }
      renderGroups();
      toast(`${contact.name} присоединился к «${local.name}»`, "success");
      return;
    }

    if (kind === "group-decline") {
      return;
    }

    if (kind === "group-pin") {
      if (!local || local.ownerId !== state.identity.id || !groupCanManage(local)) return;
      const requester = local.members[fromId];
      if (!requester || (requester.role !== "admin" && requester.id !== local.ownerId)) return;
      const post = local.posts.find((item) => item.id === payload.postId);
      if (!post) return;
      post.pinned = payload.pinned === true;
      post.pinnedAt = post.pinned ? now() : 0;
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-vote") {
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const post = local.posts.find((item) => item.id === payload.postId);
      const poll = post?.poll;
      if (!poll) return;
      for (const option of poll.options) {
        option.votes = (option.votes || []).filter((id) => id !== fromId);
      }
      const option = poll.options.find((item) => item.id === payload.optionId);
      if (option) option.votes.push(fromId);
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-article") {
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const article = payload.article;
      if (!article || typeof article.text !== "string" || local.articles.some((item) => item.id === article.id)) return;
      local.articles.push({
        id: cleanText(article.id, 100, uid("garticle-")),
        title: cleanText(article.title, 160, "Без названия"),
        text: article.text.slice(0, 12000),
        authorId: fromId,
        authorName: cleanText(article.authorName, 48, contactById(fromId)?.name || "Участник"),
        at: Number(article.at) || now(),
      });
      local.articles = local.articles.slice(-80);
      local.lastAt = now();
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-thread") {
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const thread = payload.thread;
      if (!thread || typeof thread.title !== "string" || local.forum.some((item) => item.id === thread.id)) return;
      local.forum.push({
        id: cleanText(thread.id, 100, uid("gthread-")),
        title: cleanText(thread.title, 160, "Тема"),
        text: cleanText(thread.text, 4000, ""),
        authorId: fromId,
        authorName: cleanText(thread.authorName, 48, contactById(fromId)?.name || "Участник"),
        at: Number(thread.at) || now(),
        replies: [],
      });
      local.forum = local.forum.slice(-80);
      local.lastAt = now();
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-reply") {
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const thread = local.forum.find((item) => item.id === payload.threadId);
      if (!thread || !payload.reply || typeof payload.reply.text !== "string") return;
      if (thread.replies.some((item) => item.id === payload.reply.id)) return;
      thread.replies.push({
        id: cleanText(payload.reply.id, 100, uid("greply-")),
        authorId: fromId,
        authorName: cleanText(payload.reply.authorName, 48, contactById(fromId)?.name || "Участник"),
        text: payload.reply.text.slice(0, 2000),
        at: Number(payload.reply.at) || now(),
      });
      thread.replies = thread.replies.slice(-100);
      local.lastAt = now();
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-chat-react") {
      if (!local) return;
      const messageId = cleanText(payload.messageId, 100, "");
      const emoji = cleanText(payload.emoji, 8, "");
      const active = payload.active === true;
      if (!messageId || !emoji) return;
      if (local.ownerId === state.identity.id) {
        if (!local.members[fromId]) return;
        if (!applyGroupReaction(local, messageId, emoji, fromId, active)) return;
        saveGroup(local);
        const event = {
          kind: "group-chat-react",
          groupId: local.id,
          messageId,
          emoji,
          active,
          userId: fromId,
          at: now(),
        };
        for (const member of Object.values(local.members)) {
          if (member.id === state.identity.id || member.id === fromId) continue;
          sendGroupPayload(member.id, event);
        }
        if (runtime.activeGroupChat === local.id) renderChat();
        else if (runtime.activeGroup === local.id) renderGroups();
      } else if (fromId === local.ownerId) {
        const userId = cleanText(payload.userId, 100, fromId);
        if (!local.members[userId]) return;
        if (!applyGroupReaction(local, messageId, emoji, userId, active)) return;
        saveGroup(local);
        if (runtime.activeGroupChat === local.id) {
          renderChat();
        } else if (runtime.activeGroup === local.id && runtime.groupTab === "chat") {
          const group = groupById(local.id);
          if (group) renderGroupChat(group);
        } else {
          renderGroups();
        }
      }
      return;
    }

    if (kind === "group-chat") {
      if (!local) return;
      const message = payload.message;
      if (!message || typeof message.text !== "string") return;
      if (local.messages.some((item) => item.id === message.id)) return;
      if (local.ownerId === state.identity.id) {
        if (!local.members[fromId]) return;
        if (local.type === "channel") return;
        const normalized = {
          id: cleanText(message.id, 100, uid("gmsg-")),
          from: fromId,
          fromName: cleanText(message.fromName, 48, contactById(fromId)?.name || "Участник"),
          text: message.text.slice(0, 4000),
          sticker: stickerById(message.sticker)?.id || "",
          attachments: Array.isArray(message.attachments)
            ? message.attachments.map(normalizeGroupMedia).filter(Boolean).slice(0, 10)
            : [],
          reactions: normalizeReactionMap(message.reactions),
          replyTo: message.replyTo && typeof message.replyTo === "object"
            ? {
                id: cleanText(message.replyTo.id, 100, ""),
                authorName: cleanText(message.replyTo.authorName, 48, ""),
                text: cleanText(message.replyTo.text, 300, ""),
              }
            : null,
          at: Number(message.at) || now(),
        };
        local.messages.push(normalized);
        local.messages = local.messages.slice(-600);
        local.lastAt = Math.max(local.lastAt, normalized.at);
        const viewingChatGroup = runtime.activeGroupChat === local.id;
        if (!viewingChatGroup) local.unread = clamp((local.unread || 0) + 1, 0, 9999);
        saveGroup(local);
        const event = { kind: "group-chat", groupId: local.id, message: normalized, at: now() };
        for (const member of Object.values(local.members)) {
          if (member.id === state.identity.id || member.id === fromId) continue;
          sendGroupPayload(member.id, event);
        }
        if (viewingChatGroup) {
          renderChat();
          renderConversations();
        } else if (runtime.activeGroup === local.id) {
          renderGroups();
        } else {
          renderConversations();
        }
      } else if (fromId === local.ownerId) {
        const normalized = {
          id: cleanText(message.id, 100, uid("gmsg-")),
          from: fromId,
          fromName: cleanText(message.fromName, 48, local.ownerName),
          text: message.text.slice(0, 4000),
          sticker: stickerById(message.sticker)?.id || "",
          attachments: Array.isArray(message.attachments)
            ? message.attachments.map(normalizeGroupMedia).filter(Boolean).slice(0, 10)
            : [],
          reactions: normalizeReactionMap(message.reactions),
          replyTo: message.replyTo && typeof message.replyTo === "object"
            ? {
                id: cleanText(message.replyTo.id, 100, ""),
                authorName: cleanText(message.replyTo.authorName, 48, ""),
                text: cleanText(message.replyTo.text, 300, ""),
              }
            : null,
          at: Number(message.at) || now(),
        };
        local.messages.push(normalized);
        local.messages = local.messages.slice(-600);
        local.lastAt = Math.max(local.lastAt, normalized.at);
        const viewingGroupChat = runtime.activeGroupChat === local.id;
        const viewingChat = viewingGroupChat
          || (runtime.activeGroup === local.id && runtime.page === "groups" && runtime.groupTab === "chat");
        if (!viewingChat) {
          local.unread = clamp((local.unread || 0) + 1, 0, 9999);
        }
        saveGroup(local);
        if (viewingGroupChat) renderChat();
        renderGroups();
        renderConversations();
      }
      return;
    }

    if (kind === "group-post") {
      if (!local || local.ownerId !== state.identity.id) return;
      if (!local.members[fromId] || !["owner", "admin", "member"].includes(local.members[fromId].role)) return;
      if (local.type === "channel" && !["owner", "admin"].includes(local.members[fromId].role)) return;
      const post = payload.post;
      if (!post || typeof post.text !== "string" || local.posts.some((item) => item.id === post.id)) return;
      local.posts.push({
        id: cleanText(post.id, 100, uid("gpost-")),
        authorId: fromId,
        authorName: cleanText(post.authorName, 48, contactById(fromId)?.name || "Участник"),
        text: post.text.slice(0, 4000),
        at: Number(post.at) || now(),
        pinned: false,
        pinnedAt: 0,
        likes: [],
        comments: [],
        attachments: Array.isArray(post.attachments)
          ? post.attachments.filter((photo) => photo && photo.id).slice(0, 12).map((photo) => ({
              id: cleanText(photo.id, 100, ""),
              name: cleanText(photo.name, 160, "Фото"),
              mime: cleanText(photo.mime, 120, "image/jpeg"),
              size: Math.max(0, Number(photo.size) || 0),
              kind: ["image", "video"].includes(photo.kind) ? photo.kind : "image",
              authorId: fromId,
              authorName: contactById(fromId)?.name || cleanText(photo.authorName, 48, "Участник"),
              at: Number(photo.at) || now(),
            }))
          : [],
        poll: post.poll && Array.isArray(post.poll.options)
          ? {
              question: cleanText(post.poll.question, 400, ""),
              multiple: false,
              options: post.poll.options.slice(0, 12).map((option) => ({
                id: cleanText(option.id, 100, uid("pollopt-")),
                text: cleanText(option.text, 200, "Вариант"),
                votes: [],
              })),
            }
          : null,
      });
      local.posts = local.posts.slice(-250);
      local.lastAt = now();
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-like") {
      if (!local || local.ownerId !== state.identity.id) return;
      const post = local.posts.find((item) => item.id === payload.postId);
      if (!post || !local.members[fromId]) return;
      const liked = new Set(post.likes || []);
      if (liked.has(fromId)) liked.delete(fromId);
      else liked.add(fromId);
      post.likes = [...liked];
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-comment") {
      if (!local || local.ownerId !== state.identity.id) return;
      const post = local.posts.find((item) => item.id === payload.postId);
      if (!post || !local.members[fromId]) return;
      const comment = payload.comment;
      if (!comment || typeof comment.text !== "string") return;
      if (post.comments.some((item) => item.id === comment.id)) return;
      post.comments.push({
        id: cleanText(comment.id, 100, uid("gcomment-")),
        authorId: fromId,
        authorName: cleanText(comment.authorName, 48, contactById(fromId)?.name || "Участник"),
        text: comment.text.slice(0, 2000),
        at: Number(comment.at) || now(),
      });
      post.comments = post.comments.slice(-100);
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-leave") {
      if (!local || local.ownerId !== state.identity.id) return;
      delete local.members[fromId];
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }

    if (kind === "group-kick") {
      if (!local || fromId !== local.ownerId) return;
      if (runtime.activeRoom === local.id) closeRoom();
      delete state.groups[local.id];
      if (runtime.activeGroup === local.id) runtime.activeGroup = "";
      saveStateSoon();
      renderGroups();
      renderConversations();
      toast(`Вас исключили из «${local.name}»`, "info");
      return;
    }

    if (kind === "group-delete") {
      if (!local || fromId !== local.ownerId) return;
      if (runtime.activeRoom === local.id) closeRoom();
      delete state.groups[local.id];
      if (runtime.activeGroup === local.id) runtime.activeGroup = "";
      saveStateSoon();
      renderGroups();
      renderConversations();
      toast(`Сообщество «${local.name}» удалено`, "info");
    }
  }

  function groupInviteCode(group) {
    try {
      return btoa(unescape(encodeURIComponent(JSON.stringify({
        v: 1,
        groupId: group.id,
        ownerId: group.ownerId,
        inviteCode: group.inviteCode,
        name: group.name,
        type: group.type,
      }))));
    } catch {
      return "";
    }
  }

  function parseGroupInviteCode(code) {
    try {
      const data = JSON.parse(decodeURIComponent(escape(atob(String(code || "").trim()))));
      if (!data || data.v !== 1 || !data.groupId || !data.ownerId || !data.inviteCode) return null;
      return data;
    } catch {
      return null;
    }
  }

  function openJoinGroupDialog() {
    openModal({
      title: "Войти по коду",
      subtitle: "Вставьте код приглашения из настроек сообщества.",
      icon: "fa-right-to-bracket",
      body: `<label class="dc-field-block"><span>Код приглашения</span><textarea id="group-join-code" rows="5" spellcheck="false" placeholder="Вставьте код"></textarea></label>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Отправить заявку",
          icon: "fa-paper-plane",
          primary: true,
          onClick: () => {
            const data = parseGroupInviteCode($("#group-join-code")?.value || "");
            if (!data) {
              toast("Некорректный код приглашения", "error");
              return;
            }
            if (!contactById(data.ownerId)) {
              toast("Сначала подключитесь к владельцу сообщества по P2P", "error");
              return;
            }
            if (!sendGroupPayload(data.ownerId, { kind: "group-request", ...data, at: now() })) {
              toast("Не удалось отправить заявку", "error");
              return;
            }
            closeModal();
            toast("Заявка отправлена владельцу", "success");
          },
        },
      ],
    });
  }

  function copyGroupInviteCode(group) {
    void copyText(groupInviteCode(group)).then((copied) =>
      toast(copied ? "Код приглашения скопирован" : "Не удалось скопировать код", copied ? "success" : "error"));
  }

  function approveGroupRequest(groupId, requesterId) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id) return;
    const request = group.requests?.[requesterId];
    if (!request) return;
    group.members[requesterId] = {
      id: requesterId,
      name: request.name,
      role: group.type === "channel" ? "subscriber" : "member",
      joinedAt: now(),
    };
    delete group.requests[requesterId];
    saveGroup(group);
    broadcastGroupState(group);
    sendGroupPayload(requesterId, { kind: "group-state", group: groupPublic(group), at: now() });
    renderGroups();
    toast(`${request.name} принят в сообщество`, "success");
  }

  function rejectGroupRequest(groupId, requesterId) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id) return;
    delete group.requests[requesterId];
    saveGroup(group);
    sendGroupPayload(requesterId, { kind: "group-reject", groupId, at: now() });
    renderGroups();
  }

  function showGroupInviteModal(groupId) {
    const group = groupById(groupId);
    if (!group || !group.pendingInvite) return;
    const roomChannels = group.type === "room" ? group.channels || [] : [];
    openModal({
      title: group.type === "channel" ? "Приглашение в канал" : group.type === "room" ? "Приглашение в комнату" : group.type === "chat" ? "Приглашение в групповой чат" : "Приглашение в группу",
      subtitle: `${group.pendingInvite?.fromName || group.ownerName} приглашает вас в «${group.name}».`,
      icon: group.type === "channel" ? "fa-bullhorn" : group.type === "room" ? "fa-door-open" : "fa-users",
      body: `
        <div class="dc-info-list">
          <div><span>Тип</span><b>${groupTypeLabel(group.type)}</b></div>
          <div><span>Владелец</span><b>${escapeHtml(group.ownerName)}</b></div>
          <div><span>Участников</span><b>${Object.keys(group.members).length}</b></div>
          ${roomChannels.length ? `<div><span>Каналы</span><b>${roomChannels.filter((channel) => channel.type === "text").length} текст. · ${roomChannels.filter((channel) => channel.type === "voice").length} голос.</b></div>` : ""}
          <div><span>Описание</span><b>${escapeHtml(group.description || "—")}</b></div>
        </div>
        <p class="dc-note"><i class="fas ${group.type === "room" ? "fa-door-open" : "fa-users"}"></i> ${group.type === "room" ? "В комнате есть текстовые и голосовые каналы. Голос и видео идут напрямую между участниками." : group.type === "chat" ? "Это групповой чат в мессенджере: несколько друзей общаются в одном диалоге." : "В группе есть общий чат и посты. В канале публикует владелец, а подписчики читают и комментируют."}</p>`,
      actions: [
        { label: "Отклонить", onClick: () => declineGroupInvite(group.id) },
        { label: "Присоединиться", icon: "fa-check", primary: true, onClick: () => joinGroupInvite(group.id) },
      ],
    });
  }

  function joinGroupInvite(groupId) {
    const group = groupById(groupId);
    if (!group || !group.pendingInvite) return;
    group.members[state.identity.id] = {
      id: state.identity.id,
      name: state.identity.name,
      role: group.type === "channel" ? "subscriber" : "member",
      joinedAt: now(),
    };
    const inviterId = group.pendingInvite.fromId;
    const ownerId = group.ownerId || inviterId;
    group.pendingInvite = null;
    saveGroup(group);
    closeModal();
    const joinPayload = {
      kind: "group-join",
      groupId: group.id,
      inviteCode: group.inviteCode,
      e2eePublic: state.identity.e2eePublic || null,
      at: now(),
    };
    if (!sendGroupPayload(ownerId, joinPayload) && inviterId && inviterId !== ownerId) {
      sendGroupPayload(inviterId, joinPayload);
    }
    if (group.type === "room") {
      runtime.activeRoom = group.id;
      runtime.activeRoomChannel = roomTextChannel(group)?.id || "";
      switchPage("messages");
      openRoom(group.id);
    } else if (group.type === "chat") {
      openChatGroup(group.id);
    } else {
      runtime.activeGroup = group.id;
      runtime.groupTab = "posts";
      switchPage("groups");
      renderGroups();
    }
    toast(`Вы присоединились к «${group.name}»`, "success");
  }

  function declineGroupInvite(groupId) {
    const group = groupById(groupId);
    if (!group) return;
    const ownerId = group.pendingInvite?.fromId || group.ownerId;
    delete state.groups[groupId];
    if (runtime.activeGroup === groupId) runtime.activeGroup = "";
    if (runtime.activeRoom === groupId) runtime.activeRoom = "";
    saveStateSoon();
    closeModal();
    if (group.type === "room") renderRoomConversations();
    else renderGroups();
    sendGroupPayload(ownerId, { kind: "group-decline", groupId, at: now() });
  }

  function leaveGroup(groupId) {
    const group = groupById(groupId);
    if (!group) return;
    if (runtime.activeRoom === groupId) closeRoom();
    if (group.ownerId === state.identity.id) {
      const chat = group.type === "chat";
      confirmDialog({
        title: chat ? "Удалить групповой чат?" : "Удалить сообщество?",
        message: chat
          ? "Чат исчезнет у всех участников. Это действие необратимо."
          : "Все участники потеряют доступ к постам и чату. Это действие необратимо.",
        confirmText: chat ? "Удалить чат" : "Удалить",
        danger: true,
      }).then((ok) => {
        if (!ok) return;
        for (const member of Object.values(group.members)) {
          if (member.id === state.identity.id) continue;
          sendGroupPayload(member.id, { kind: "group-delete", groupId: group.id, at: now() });
        }
        delete state.groups[group.id];
        runtime.activeGroup = "";
        if (runtime.activeGroupChat === group.id) {
          runtime.activeGroupChat = "";
          renderChat();
        }
        saveStateSoon();
        renderGroups();
        renderConversations();
        toast(group.type === "chat" ? "Групповой чат удалён" : "Сообщество удалено", "success");
      });
      return;
    }
    sendGroupPayload(group.ownerId, { kind: "group-leave", groupId: group.id, at: now() });
    delete state.groups[group.id];
    runtime.activeGroup = "";
    if (runtime.activeGroupChat === group.id) {
      runtime.activeGroupChat = "";
      renderChat();
    }
    saveStateSoon();
    renderGroups();
    renderConversations();
    toast(group.type === "chat" ? "Вы покинули групповой чат" : "Вы покинули сообщество", "success");
  }

  function kickGroupMember(groupId, memberId) {
    const group = groupById(groupId);
    if (!group || memberId === group.ownerId) return;
    const inviterRole = groupRole(group);
    const targetRole = group.members[memberId]?.role || "";
    if (inviterRole !== "owner" && inviterRole !== "admin") return;
    if (inviterRole === "admin" && (targetRole === "admin" || targetRole === "owner")) return;
    delete group.members[memberId];
    group.banned = [...new Set([...(group.banned || []), memberId])].slice(-500);
    saveGroup(group);
    sendGroupPayload(memberId, { kind: "group-kick", groupId: group.id, at: now() });
    broadcastGroupState(group);
    renderGroups();
  }

  function setGroupMemberRole(groupId, memberId, role) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id || memberId === group.ownerId) return;
    if (!group.members[memberId]) return;
    group.members[memberId].role = role === "admin" ? "admin" : group.type === "channel" ? "subscriber" : "member";
    saveGroup(group);
    broadcastGroupState(group);
    renderGroups();
  }

  function updateGroupPostToolState() {
    if (dom.groupPostEmoji) {
      const open = Boolean(dom.groupPostEmojiPanel && !dom.groupPostEmojiPanel.hidden);
      dom.groupPostEmoji.classList.toggle("is-active", open);
      dom.groupPostEmoji.setAttribute("aria-expanded", String(open));
    }
    if (dom.groupPostSticker) {
      const open = Boolean(dom.groupPostStickerPanel && !dom.groupPostStickerPanel.hidden);
      dom.groupPostSticker.classList.toggle("is-active", open);
      dom.groupPostSticker.setAttribute("aria-expanded", String(open));
    }
  }

  function updateGroupPostCount() {
    if (!dom.groupPostCount || !dom.groupPostInput) return;
    const length = [...dom.groupPostInput.value].length;
    dom.groupPostCount.textContent = `${length} / 4000`;
    dom.groupPostCount.classList.toggle("near-limit", length > 3600);
  }

  function renderGroupPostDraft() {
    if (!dom.groupPostPreview) return;
    const items = runtime.groupDraftAttachments;
    if (dom.groupPostAttachCount) {
      dom.groupPostAttachCount.hidden = items.length === 0;
      dom.groupPostAttachCount.textContent = String(items.length);
    }
    if (dom.groupPostAttachBtn) {
      dom.groupPostAttachBtn.classList.toggle("has-files", items.length > 0);
      dom.groupPostAttachBtn.title = items.length
        ? `Прикреплено файлов: ${items.length}`
        : "Прикрепить фото или видео";
    }
    dom.groupPostPreview.hidden = !items.length;
    dom.groupPostPreview.innerHTML = items.map((photo) => `
      <span class="dc-group-post-preview-item">
        <i class="fas ${photo.kind === "video" ? "fa-video" : "fa-image"}"></i>
        ${escapeHtml(photo.name)}
        <button type="button" data-group-post-remove="${escapeAttr(photo.id)}" title="Убрать"><i class="fas fa-xmark"></i></button>
      </span>`).join("");
  }

  function clearGroupPostDraft() {
    runtime.groupDraftAttachments = [];
    renderGroupPostDraft();
  }

  function removeGroupPostDraft(photoId) {
    runtime.groupDraftAttachments = runtime.groupDraftAttachments.filter((photo) => photo.id !== photoId);
    renderGroupPostDraft();
    void deleteFileBlob(photoId).catch(() => {});
  }

  async function queueGroupPostFiles(files) {
    const group = currentGroup();
    if (!group || !groupCanPost(group)) return;
    for (const file of files) {
      if (!file || !file.size) continue;
      if (file.size > 64 * 1024 * 1024) {
        toast("Файл больше 64 МБ", "error");
        continue;
      }
      const kind = fileKind(file.type, file.name);
      if (kind !== "image" && kind !== "video") {
        toast("К посту можно прикрепить фото или видео", "info");
        continue;
      }
      if (runtime.groupDraftAttachments.length >= 12) {
        toast("Можно прикрепить не больше 12 файлов", "info");
        break;
      }
      const photo = {
        id: uid("gphoto-"),
        name: cleanText(file.name, 160, "Фото"),
        mime: cleanText(file.type || "image/jpeg", 120, "image/jpeg"),
        size: Number(file.size) || 0,
        kind,
        authorId: state.identity.id,
        authorName: state.identity.name,
        at: now(),
      };
      try {
        await putFileBlob(photo.id, file);
        runtime.groupDraftAttachments.push(photo);
      } catch (error) {
        toast(`Не удалось подготовить файл: ${error.message || error}`, "error");
      }
    }
    renderGroupPostDraft();
  }

  function addGroupPost(groupId, text, attachments = []) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    const content = cleanText(text, 4000, "");
    const media = Array.isArray(attachments)
      ? attachments.filter((photo) => photo && photo.id).slice(0, 12).map((photo) => ({
          ...photo,
          id: cleanText(photo.id, 100, ""),
          name: cleanText(photo.name, 160, "Фото"),
          mime: cleanText(photo.mime, 120, "image/jpeg"),
          size: Math.max(0, Number(photo.size) || 0),
          kind: ["image", "video"].includes(photo.kind) ? photo.kind : "image",
        }))
      : [];
    if (!content && !media.length) return;
    const post = {
      id: uid("gpost-"),
      authorId: state.identity.id,
      authorName: state.identity.name,
      text: content,
      at: now(),
      likes: [],
      comments: [],
      attachments: media,
      poll: null,
      pinned: false,
      pinnedAt: 0,
    };
    if (group.ownerId === state.identity.id) {
      group.posts.push(post);
      group.posts = group.posts.slice(-250);
      group.lastAt = now();
      saveGroup(group);
      broadcastGroupState(group);
      renderGroups();
      return;
    }
    group.posts.push(post);
    group.posts = group.posts.slice(-250);
    group.lastAt = now();
    saveGroup(group);
    renderGroups();
    sendToGroupOwner(group, { kind: "group-post", post });
    for (const photo of media) {
      void getFileBlob(photo.id).then((blob) => {
        if (blob) return sendGroupMediaUpload(group, "", photo, blob, post.id);
        return null;
      });
    }
  }

  function openGroupPollDialog(groupId) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    openModal({
      title: "Новый опрос",
      subtitle: "Варианты ответа увидят все участники.",
      icon: "fa-poll",
      body: `<div class="dc-group-create-form">
        <label>Вопрос<input id="group-poll-question" type="text" maxlength="400" placeholder="О чём спросить?" /></label>
        <label>Варианты<textarea id="group-poll-options" rows="5" placeholder="Каждый вариант с новой строки"></textarea></label>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Опубликовать",
          icon: "fa-paper-plane",
          primary: true,
          onClick: () => {
            const question = cleanText($("#group-poll-question")?.value || "", 400, "");
            const options = String($("#group-poll-options")?.value || "")
              .split(/\n+/)
              .map((line) => cleanText(line, 200, ""))
              .filter(Boolean)
              .slice(0, 12);
            if (!question || options.length < 2) {
              toast("Нужен вопрос и минимум два варианта", "error");
              return;
            }
            addGroupPoll(group.id, question, options);
            closeModal();
          },
        },
      ],
    });
  }

  function addGroupPoll(groupId, question, options) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    const post = {
      id: uid("gpost-"),
      authorId: state.identity.id,
      authorName: state.identity.name,
      text: question,
      at: now(),
      likes: [],
      comments: [],
      pinned: false,
      pinnedAt: 0,
      poll: {
        question,
        multiple: false,
        options: options.map((text) => ({ id: uid("pollopt-"), text, votes: [] })),
      },
    };
    group.posts.push(post);
    group.posts = group.posts.slice(-250);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) broadcastGroupState(group);
    else sendToGroupOwner(group, { kind: "group-post", post });
    renderGroups();
  }

  function voteGroupPoll(groupId, postId, optionId) {
    const group = groupById(groupId);
    if (!group) return;
    const post = group.posts.find((item) => item.id === postId);
    const poll = post?.poll;
    if (!poll) return;
    for (const option of poll.options) {
      option.votes = (option.votes || []).filter((id) => id !== state.identity.id);
    }
    const option = poll.options.find((item) => item.id === optionId);
    if (option) option.votes.push(state.identity.id);
    if (group.ownerId === state.identity.id) {
      saveGroup(group);
      broadcastGroupState(group);
    } else {
      saveStateSoon();
      sendToGroupOwner(group, { kind: "group-vote", postId, optionId, at: now() });
    }
    renderGroups();
  }

  function addGroupArticle(groupId, title, text) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    const article = {
      id: uid("garticle-"),
      title: cleanText(title, 160, "Без названия"),
      text: cleanText(text, 12000, ""),
      authorId: state.identity.id,
      authorName: state.identity.name,
      at: now(),
    };
    if (!article.text) return;
    group.articles = group.articles || [];
    group.articles.push(article);
    group.articles = group.articles.slice(-80);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) broadcastGroupState(group);
    else sendToGroupOwner(group, { kind: "group-article", article });
    renderGroups();
  }

  function addForumThread(groupId, title, text) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    const thread = {
      id: uid("gthread-"),
      title: cleanText(title, 160, "Тема"),
      text: cleanText(text, 4000, ""),
      authorId: state.identity.id,
      authorName: state.identity.name,
      at: now(),
      replies: [],
    };
    group.forum = group.forum || [];
    group.forum.push(thread);
    group.forum = group.forum.slice(-80);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) broadcastGroupState(group);
    else sendToGroupOwner(group, { kind: "group-thread", thread });
    runtime.activeForumThread = thread.id;
    renderGroups();
  }

  function addForumReply(groupId, threadId, text) {
    const group = groupById(groupId);
    if (!group) return;
    const thread = group.forum?.find((item) => item.id === threadId);
    if (!thread) return;
    const content = cleanText(text, 2000, "");
    if (!content) return;
    const reply = {
      id: uid("greply-"),
      authorId: state.identity.id,
      authorName: state.identity.name,
      text: content,
      at: now(),
    };
    thread.replies.push(reply);
    thread.replies = thread.replies.slice(-100);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) broadcastGroupState(group);
    else sendToGroupOwner(group, { kind: "group-reply", threadId, reply });
    renderGroups();
  }

  function createGroupAlbum(groupId, name) {
    const group = groupById(groupId);
    if (!group || !groupCanPost(group)) return;
    const album = {
      id: uid("galbum-"),
      name: cleanText(name, 80, "Альбом"),
      createdAt: now(),
      photos: [],
    };
    group.albums = group.albums || [];
    group.albums.push(album);
    saveGroup(group);
    if (group.ownerId === state.identity.id) broadcastGroupState(group);
    else sendToGroupOwner(group, { kind: "group-album", album });
    runtime.activeAlbum = album.id;
    renderGroups();
  }

  function groupAlbumById(group, albumId) {
    return group?.albums?.find((album) => album.id === albumId) || null;
  }

  function requestGroupPhoto(group, photo) {
    if (!photo?.id || runtime.localBlobs.has(photo.id) || runtime.albumRequests.has(photo.id) || runtime.albumFailed.has(photo.id)) return;
    if (group.ownerId === state.identity.id) return;
    runtime.albumRequests.add(photo.id);
    try {
      sendToPeer(group.ownerId, { kind: "group-media-get", groupId: group.id, photoId: photo.id, at: now() });
    } catch {
      runtime.albumRequests.delete(photo.id);
      runtime.albumFailed.add(photo.id);
      return;
    }
    setTimeout(() => {
      if (runtime.localBlobs.has(photo.id)) return;
      runtime.albumRequests.delete(photo.id);
      runtime.albumFailed.add(photo.id);
    }, 25000);
  }

  async function uploadGroupAlbumFiles(groupId, files) {
    const group = groupById(groupId);
    const album = groupAlbumById(group, runtime.activeAlbum);
    if (!group || !album || !groupCanPost(group)) return;
    for (const file of files) {
      if (!file || file.size > 64 * 1024 * 1024) {
        toast("Файл больше 64 МБ", "error");
        continue;
      }
      const kind = fileKind(file.type, file.name);
      if (kind !== "image" && kind !== "video") {
        toast("В альбомы можно добавлять фото и видео", "info");
        continue;
      }
      const photo = {
        id: uid("gphoto-"),
        name: cleanText(file.name, 160, "Фото"),
        mime: cleanText(file.type || "image/jpeg", 120, "image/jpeg"),
        size: Number(file.size) || 0,
        kind,
        authorId: state.identity.id,
        authorName: state.identity.name,
        at: now(),
      };
      await putFileBlob(photo.id, file);
      album.photos.push(photo);
      album.photos = album.photos.slice(-120);
      saveGroup(group);
      if (group.ownerId === state.identity.id) {
        broadcastGroupState(group);
      } else {
        void sendGroupMediaUpload(group, album.id, photo, file);
      }
    }
    renderGroups();
  }

  async function sendGroupMediaUpload(group, albumId, photo, file, postId = "", messageId = "", channelId = "") {
    const transferId = uid("gmedia-");
    const payloadBase = { groupId: group.id, albumId, postId, messageId, channelId, photo, transferId, at: now() };
    try {
      sendToPeer(group.ownerId, { kind: "group-media-upload-start", ...payloadBase });
      const buffer = await file.arrayBuffer();
      const chunkSize = 24 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        sendToPeer(group.ownerId, {
          kind: "group-media-upload-chunk",
          transferId,
          data: arrayBufferToBase64(buffer.slice(offset, offset + chunkSize)),
          at: now(),
        });
        if ((offset / chunkSize) % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      sendToPeer(group.ownerId, { kind: "group-media-upload-end", transferId, at: now() });
    } catch (error) {
      toast(`Фото не отправлено: ${error.message || error}`, "error");
    }
  }

  async function sendStoredGroupMedia(peerId, groupId, photoId) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id) return;
    const album = (group.albums || []).find((item) => item.photos?.some((photo) => photo.id === photoId));
    const post = (group.posts || []).find((item) => item.attachments?.some((photo) => photo.id === photoId));
    const message = [...(group.messages || []), ...Object.values(group.channelMessages || {}).flat()]
      .find((item) => item.attachments?.some((photo) => photo.id === photoId));
    const photo = album?.photos.find((item) => item.id === photoId) ||
      post?.attachments.find((item) => item.id === photoId) ||
      message?.attachments.find((item) => item.id === photoId) ||
      [group.avatar, group.cover].find((item) => item?.id === photoId);
    if (!photo) return;
    const blob = await getFileBlob(photoId);
    if (!blob) {
      let waiters = runtime.groupMediaWaiters.get(photoId);
      if (!waiters) {
        waiters = new Set();
        runtime.groupMediaWaiters.set(photoId, waiters);
      }
      waiters.add(peerId);
      return;
    }
    const transferId = uid("gmedia-out-");
    try {
      sendToPeer(peerId, { kind: "group-media-start", transferId, groupId, photo, at: now() });
      const buffer = await blob.arrayBuffer();
      const chunkSize = 24 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        sendToPeer(peerId, {
          kind: "group-media-chunk",
          transferId,
          data: arrayBufferToBase64(buffer.slice(offset, offset + chunkSize)),
          at: now(),
        });
        if ((offset / chunkSize) % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      sendToPeer(peerId, { kind: "group-media-end", transferId, at: now() });
    } catch { /* peer gone */ }
  }

  function receiveGroupMediaPayload(payload, fromId) {
    const kind = payload.kind;
    if (kind === "group-album") {
      const local = groupById(payload.groupId);
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const album = payload.album;
      if (!album || !album.id || local.albums.some((item) => item.id === album.id)) return;
      local.albums.push({
        id: cleanText(album.id, 100, uid("galbum-")),
        name: cleanText(album.name, 80, "Альбом"),
        createdAt: Number(album.createdAt) || now(),
        photos: [],
      });
      saveGroup(local);
      broadcastGroupState(local);
      renderGroups();
      return;
    }
    if (kind === "group-media-upload-start") {
      const local = groupById(payload.groupId);
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      const transferId = cleanText(payload.transferId, 100, "");
      const photo = payload.photo;
      if (!transferId || !photo || !photo.id) return;
      runtime.albumTransfers.set(transferId, {
        groupId: local.id,
        albumId: cleanText(payload.albumId, 100, ""),
        postId: cleanText(payload.postId, 100, ""),
        messageId: cleanText(payload.messageId, 100, ""),
        channelId: cleanText(payload.channelId, 100, ""),
        photo: {
          id: cleanText(photo.id, 100, ""),
          name: cleanText(photo.name, 160, "Фото"),
          mime: cleanText(photo.mime, 120, "image/jpeg"),
          size: Math.max(0, Number(photo.size) || 0),
          kind: ["image", "video", "audio", "file"].includes(photo.kind) ? photo.kind : "image",
          authorId: fromId,
          authorName: contactById(fromId)?.name || cleanText(photo.authorName, 48, "Участник"),
          at: Number(photo.at) || now(),
        },
        chunks: [],
        received: 0,
        target: "upload",
      });
      return;
    }
    if (kind === "group-media-upload-chunk") {
      const transfer = runtime.albumTransfers.get(payload.transferId);
      if (!transfer || transfer.target !== "upload") return;
      try {
        const bytes = base64ToBytes(payload.data);
        transfer.chunks.push(bytes);
        transfer.received += bytes.length;
      } catch { /* ignore */ }
      return;
    }
    if (kind === "group-media-upload-end") {
      const transfer = runtime.albumTransfers.get(payload.transferId);
      if (!transfer || transfer.target !== "upload") return;
      runtime.albumTransfers.delete(payload.transferId);
      const group = groupById(transfer.groupId);
      if (!group) return;
      const album = groupAlbumById(group, transfer.albumId);
      const post = transfer.postId ? group.posts.find((item) => item.id === transfer.postId) : null;
      const message = transfer.messageId
        ? [...(group.messages || []), ...Object.values(group.channelMessages || {}).flat()].find((item) => item.id === transfer.messageId)
        : null;
      if (!album && !post && !message) return;
      void putFileBlob(transfer.photo.id, new Blob(transfer.chunks, { type: transfer.photo.mime })).then(() => {
        runtime.albumRequests.delete(transfer.photo.id);
        runtime.albumFailed.delete(transfer.photo.id);
        if (post) {
          post.attachments = post.attachments || [];
          if (!post.attachments.some((photo) => photo.id === transfer.photo.id)) {
            post.attachments.push(transfer.photo);
            post.attachments = post.attachments.slice(0, 12);
          }
        } else if (message) {
          message.attachments = message.attachments || [];
          if (!message.attachments.some((photo) => photo.id === transfer.photo.id)) {
            message.attachments.push(transfer.photo);
            message.attachments = message.attachments.slice(0, 10);
          }
        } else if (!album.photos.some((photo) => photo.id === transfer.photo.id)) {
          album.photos.push(transfer.photo);
          album.photos = album.photos.slice(-120);
        } else {
          return;
        }
        saveGroup(group);
        broadcastGroupState(group);
        renderGroups();
        const waiters = runtime.groupMediaWaiters.get(transfer.photo.id);
        runtime.groupMediaWaiters.delete(transfer.photo.id);
        if (waiters) {
          for (const peerId of waiters) void sendStoredGroupMedia(peerId, group.id, transfer.photo.id);
        }
      });
      return;
    }
    if (kind === "group-media-get") {
      const local = groupById(payload.groupId);
      if (!local || local.ownerId !== state.identity.id || !local.members[fromId]) return;
      void sendStoredGroupMedia(fromId, local.id, cleanText(payload.photoId, 100, ""));
      return;
    }
    if (kind === "group-media-start") {
      const transferId = cleanText(payload.transferId, 100, "");
      const photo = payload.photo;
      if (!transferId || !photo || !photo.id) return;
      runtime.albumTransfers.set(transferId, {
        groupId: payload.groupId,
        photo: {
          id: cleanText(photo.id, 100, ""),
          name: cleanText(photo.name, 160, "Фото"),
          mime: cleanText(photo.mime, 120, "image/jpeg"),
          size: Math.max(0, Number(photo.size) || 0),
          kind: ["image", "video", "audio", "file"].includes(photo.kind) ? photo.kind : "image",
          authorId: fromId,
          authorName: cleanText(photo.authorName, 48, "Участник"),
          at: Number(photo.at) || now(),
        },
        chunks: [],
        received: 0,
        target: "download",
      });
      return;
    }
    if (kind === "group-media-chunk") {
      const transfer = runtime.albumTransfers.get(payload.transferId);
      if (!transfer || transfer.target !== "download") return;
      try {
        const bytes = base64ToBytes(payload.data);
        transfer.chunks.push(bytes);
        transfer.received += bytes.length;
      } catch { /* ignore */ }
      return;
    }
    if (kind === "group-media-end") {
      const transfer = runtime.albumTransfers.get(payload.transferId);
      if (!transfer || transfer.target !== "download") return;
      runtime.albumTransfers.delete(payload.transferId);
      runtime.albumRequests.delete(transfer.photo.id);
      void putFileBlob(transfer.photo.id, new Blob(transfer.chunks, { type: transfer.photo.mime })).then(() => {
        runtime.albumRequests.delete(transfer.photo.id);
        runtime.albumFailed.delete(transfer.photo.id);
        const active = groupById(transfer.groupId);
        if (!active || runtime.activeGroup !== active.id) return;
        if (runtime.groupTab === "posts") renderGroupPosts(active);
        else if (runtime.groupTab === "albums") renderGroupAlbums(active);
      });
    }
  }

  function toggleGroupLike(groupId, postId) {
    const group = groupById(groupId);
    if (!group) return;
    const post = group.posts.find((item) => item.id === postId);
    if (!post) return;
    const liked = new Set(post.likes || []);
    const adding = !liked.has(state.identity.id);
    if (adding) liked.add(state.identity.id);
    else liked.delete(state.identity.id);
    post.likes = [...liked];
    if (group.ownerId === state.identity.id) {
      saveGroup(group);
      broadcastGroupState(group);
      renderGroups();
    } else {
      saveStateSoon();
      renderGroups();
      sendToGroupOwner(group, {
        kind: "group-like",
        postId,
        at: now(),
      });
      if (!adding) {
        /* The owner toggles based on membership; this is only optimistic UI. */
      }
    }
  }

  function toggleGroupPostPin(groupId, postId) {
    const group = groupById(groupId);
    if (!group || !groupCanManage(group)) return;
    const post = group.posts.find((item) => item.id === postId);
    if (!post) return;
    if (group.ownerId === state.identity.id) {
      post.pinned = !post.pinned;
      post.pinnedAt = post.pinned ? now() : 0;
      saveGroup(group);
      broadcastGroupState(group);
      renderGroups();
      toast(post.pinned ? "Пост закреплён" : "Пост откреплён", "success");
      return;
    }
    sendToGroupOwner(group, { kind: "group-pin", postId, pinned: !post.pinned, at: now() });
    post.pinned = !post.pinned;
    saveGroup(group);
    renderGroups();
  }

  function addGroupComment(groupId, postId, text) {
    const group = groupById(groupId);
    if (!group) return;
    const post = group.posts.find((item) => item.id === postId);
    if (!post) return;
    const content = cleanText(text, 2000, "");
    if (!content) return;
    if (group.ownerId === state.identity.id) {
      post.comments.push({
        id: uid("gcomment-"),
        authorId: state.identity.id,
        authorName: state.identity.name,
        text: content,
        at: now(),
      });
      post.comments = post.comments.slice(-100);
      saveGroup(group);
      broadcastGroupState(group);
      renderGroups();
      return;
    }
    const comment = {
      id: uid("gcomment-"),
      authorId: state.identity.id,
      authorName: state.identity.name,
      text: content,
      at: now(),
    };
    post.comments.push(comment);
    post.comments = post.comments.slice(-100);
    saveStateSoon();
    renderGroups();
    sendToGroupOwner(group, { kind: "group-comment", postId, comment, at: now() });
  }

  function setGroupReply(message) {
    if (!message) return;
    runtime.groupReply = {
      id: message.id,
      authorName: message.fromName || "Участник",
      text: cleanText(message.text || message.sticker || "Вложение", 180, ""),
    };
    renderGroupReply();
    renderChatGroupReplyBar();
    (runtime.activeGroupChat ? dom.chatInput : dom.groupChatInput)?.focus();
  }

  function clearGroupReply() {
    runtime.groupReply = null;
    renderGroupReply();
    renderChatGroupReplyBar();
  }

  function renderGroupReply() {
    if (!dom.groupChatReply) return;
    const reply = runtime.groupReply;
    dom.groupChatReply.hidden = !reply;
    if (!reply) return;
    if (dom.groupChatReplyAuthor) dom.groupChatReplyAuthor.textContent = reply.authorName;
    if (dom.groupChatReplyText) dom.groupChatReplyText.textContent = reply.text;
  }

  function sendGroupChatMessage(groupId, text, stickerId = "") {
    const group = groupById(groupId);
    if (!group || !groupCanChat(group)) return;
    const sticker = stickerId ? stickerById(stickerId) : null;
    const content = cleanText(text, 4000, "");
    if (!content && !sticker) return;
    const message = {
      id: uid("gmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: content || sticker.emoji,
      sticker: sticker?.id || "",
      reactions: {},
      replyTo: runtime.groupReply ? { ...runtime.groupReply } : null,
      at: now(),
    };
    clearGroupReply();
    group.messages.push(message);
    group.messages = group.messages.slice(-600);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) {
      const event = { kind: "group-chat", groupId: group.id, message, at: now() };
      for (const member of Object.values(group.members)) {
        if (member.id === state.identity.id) continue;
        sendGroupPayload(member.id, event);
      }
    } else {
      sendToGroupOwner(group, { kind: "group-chat", message });
    }
    renderGroups();
  }

  function normalizeReactionMap(raw) {
    const result = {};
    if (!raw || typeof raw !== "object") return result;
    for (const [emoji, users] of Object.entries(raw)) {
      if (typeof emoji !== "string" || emoji.length === 0 || emoji.length > 8 || !Array.isArray(users)) continue;
      const list = [...new Set(users.map(String).filter(Boolean))].slice(0, 500);
      if (list.length) result[emoji] = list;
    }
    return result;
  }

  function applyGroupReaction(group, messageId, emoji, userId, active) {
    const message = group?.messages?.find((item) => item.id === messageId);
    if (!message || !emoji || emoji.length > 8 || !userId) return false;
    message.reactions = normalizeReactionMap(message.reactions);
    const users = new Set(Array.isArray(message.reactions[emoji]) ? message.reactions[emoji] : []);
    if (active) users.add(userId);
    else users.delete(userId);
    if (users.size) message.reactions[emoji] = [...users];
    else delete message.reactions[emoji];
    return true;
  }

  function toggleGroupChatReaction(groupId, messageId, emoji) {
    const group = groupById(groupId);
    const message = group?.messages?.find((item) => item.id === messageId);
    if (!group || !message || !emoji) return;
    const active = !(message.reactions?.[emoji] || []).includes(state.identity.id);
    applyGroupReaction(group, messageId, emoji, state.identity.id, active);
    saveGroup(group);
    renderGroupChat(group);
    if (runtime.activeGroupChat === group.id) renderChat();
    const payload = { kind: "group-chat-react", messageId, emoji, active, at: now() };
    if (group.ownerId === state.identity.id) {
      const event = { ...payload, groupId: group.id, userId: state.identity.id };
      for (const member of Object.values(group.members)) {
        if (member.id === state.identity.id) continue;
        sendGroupPayload(member.id, event);
      }
    } else {
      sendToGroupOwner(group, payload);
    }
  }

  function showGroupChatMessageMenu(group, message) {
    if (!group || !message) return;
    const emojis = ["👍", "❤️", "😂", "🔥", "😮", "🙏"];
    openModal({
      title: "Сообщение",
      subtitle: `${message.fromName || "Участник"} · ${formatTime(message.at)}`,
      icon: "fa-comment",
      size: "sm",
      body: `
        <div class="dc-message-preview"><p>${escapeHtml(message.text || "Стикер")}</p></div>
        <div class="dc-reaction-picker">
          <span>Реакция</span>
          <div>${emojis.map((emoji) => `<button type="button" data-group-react-emoji="${escapeAttr(emoji)}">${emoji}</button>`).join("")}</div>
        </div>
        <div class="dc-action-list">
          <button type="button" class="dc-action-item" data-group-chat-reply-action><span class="dc-action-icon"><i class="fas fa-reply"></i></span><span><b>Ответить</b><small>Процитировать сообщение</small></span></button>
        </div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const emoji = event.target.closest("[data-group-react-emoji]")?.dataset.groupReactEmoji;
      if (emoji) {
        closeModal();
        toggleGroupChatReaction(group.id, message.id, emoji);
        return;
      }
      if (event.target.closest("[data-group-chat-reply-action]")) {
        closeModal();
        setGroupReply(message);
      }
    });
  }

  function markGroupRead(groupId) {
    const group = groupById(groupId);
    if (group?.unread) {
      group.unread = 0;
      saveStateSoon();
    }
  }

  function openGroup(groupId, preferredTab = "", returnPage = "groups") {
    const group = groupById(groupId);
    if (!group) return;
    const previousGroup = runtime.activeGroup;
    runtime.activeGroup = groupId;
    runtime.groupTab = preferredTab || (group.type === "room" ? "chat" : "posts");
    runtime.activeForumThread = "";
    runtime.activeAlbum = "";
    runtime.groupReturnPage = returnPage === "messages" ? "messages" : "groups";
    runtime.page = "groups";
    if (previousGroup !== groupId) {
      clearGroupPostDraft();
      clearGroupReply();
    }
    markGroupRead(groupId);
    renderNav();
    renderGroups();
    saveStateSoon();
  }

  function closeGroupDetail() {
    const returnPage = runtime.groupReturnPage;
    runtime.activeGroup = "";
    runtime.groupTab = "posts";
    runtime.activeForumThread = "";
    runtime.activeAlbum = "";
    runtime.groupReturnPage = "groups";
    clearGroupPostDraft();
    clearGroupReply();
    if (returnPage === "messages") {
      switchPage("messages");
      return;
    }
    renderGroups();
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function avatarMarkup(contact, className = "") {
    if (!contact) return `<span class="dc-avatar ${className}" style="--avatar-color:${colorFor("unknown")}">?</span>`;
    const color = safeColor(contact.color, colorFor(contact.id || contact.name));
    const avatar = normalizeAvatar(contact.avatar);
    const content = avatar
      ? `<img class="dc-avatar-photo" src="${escapeAttr(avatar.data)}" alt="" loading="lazy" />`
      : contact.emoji ? escapeHtml(contact.emoji) : escapeHtml(initials(contact.name));
    return `<span class="dc-avatar ${className}" style="--avatar-color:${color}">${content}</span>`;
  }

  function setAvatar(element, contact) {
    if (!element) return;
    const color = safeColor(contact?.color, colorFor(contact?.id || contact?.name || "unknown"));
    element.style.setProperty("--avatar-color", color);
    const avatar = normalizeAvatar(contact?.avatar);
    element.innerHTML = avatar
      ? `<img class="dc-avatar-photo" src="${escapeAttr(avatar.data)}" alt="" />`
      : escapeHtml(contact?.emoji ? contact.emoji : initials(contact?.name || "?"));
  }

  function formatBirthday(value) {
    if (!value) return "";
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
  }

  const PROFILE_DETAIL_LABELS = {
    firstName: "Имя",
    lastName: "Фамилия",
    nickname: "Никнейм",
    gender: "Пол",
    country: "Страна",
    city: "Город",
    birthday: "День рождения",
    languages: "Языки",
    education: "Образование",
    occupation: "Профессия / учёба",
    company: "Компания / место работы",
    relationship: "Семейное положение",
    bio: "О себе",
    interests: "Интересы",
    music: "Музыка",
    movies: "Фильмы",
    books: "Книги",
    games: "Игры",
    skills: "Навыки",
    website: "Сайт",
    telegram: "Telegram",
    github: "GitHub",
    matrix: "Matrix",
  };

  const PROFILE_DETAIL_GROUPS = [
    { title: "Личные данные", icon: "fa-user", fields: ["firstName", "lastName", "nickname", "gender", "country", "city", "birthday", "languages"] },
    { title: "Работа и учёба", icon: "fa-briefcase", fields: ["education", "occupation", "company", "relationship"] },
    { title: "О себе и увлечения", icon: "fa-heart", fields: ["bio", "interests", "music", "movies", "books", "games", "skills"] },
    { title: "Ссылки", icon: "fa-link", fields: ["website", "telegram", "github", "matrix"] },
  ];

  const PROFILE_GENDER_LABELS = { male: "Мужской", female: "Женский", other: "Другой" };
  const PROFILE_RELATIONSHIP_LABELS = {
    single: "Не в отношениях",
    dating: "В отношениях",
    married: "В браке",
    complicated: "Всё сложно",
    friendship: "Ищу друзей",
  };

  function profileFieldValue(profile, key) {
    const raw = profile?.[key];
    if (!raw) return "";
    if (key === "birthday") return formatBirthday(raw);
    if (key === "gender") return PROFILE_GENDER_LABELS[raw] || raw;
    if (key === "relationship") return PROFILE_RELATIONSHIP_LABELS[raw] || raw;
    return String(raw);
  }

  function profileDetailHtml(profile) {
    return PROFILE_DETAIL_GROUPS.map((group) => {
      const rows = group.fields
        .map((key) => [key, profileFieldValue(profile, key)])
        .filter(([, value]) => value);
      if (!rows.length) return "";
      return `<div class="dc-profile-detail-section">
        <div class="dc-profile-detail-title"><i class="fas ${group.icon}"></i>${group.title}</div>
        <div class="dc-info-list">${rows.map(([key, value]) => `<div><span>${escapeHtml(PROFILE_DETAIL_LABELS[key] || key)}</span><b>${escapeHtml(value)}</b></div>`).join("")}</div>
      </div>`;
    }).join("");
  }

  function profileSummaryText(profile) {
    const parts = [];
    for (const group of PROFILE_DETAIL_GROUPS) {
      for (const key of group.fields) {
        const value = profileFieldValue(profile, key);
        if (value) parts.push(`${PROFILE_DETAIL_LABELS[key] || key}: ${value}`);
      }
    }
    return parts.join("; ");
  }

  function broadcastProfileMediaIndex() {
    const payload = {
      kind: "profile-media-index",
      profileMedia: normalizeProfileMedia(state.identity.media),
      activeAvatarId: state.identity.activeAvatarId || "",
      mediaSearch: state.settings.mediaGlobalSearch === true,
      at: now(),
    };
    for (const peerId of runtime.links.keys()) {
      if (contactById(peerId)?.direct !== true) continue;
      try { sendToPeer(peerId, payload); } catch { /* link may be closing */ }
    }
  }

  function broadcastProfileUpdate() {
    const payload = { kind: "profile", profile: publicProfile(), at: now() };
    const sent = broadcastEnvelope(payload, state.settings.chainDepth);
    broadcastProfileMediaIndex();
    return sent;
  }

  function loadImageSource(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Не удалось прочитать изображение"));
      };
      image.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), mime, quality);
      } catch {
        resolve(null);
      }
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Не удалось сжать аватар"));
      reader.readAsDataURL(blob);
    });
  }

  async function compressAvatarFile(file) {
    if (!file || !file.size) throw new Error("Файл пустой");
    if (!/^image\//i.test(file.type || "")) throw new Error("Нужно изображение");
    if (file.size > 12 * 1024 * 1024) throw new Error("Изображение больше 12 МБ");
    const image = await loadImageSource(file);
    const side = Math.min(image.naturalWidth || image.width, image.naturalHeight || image.height);
    if (!side) throw new Error("Не удалось определить размер изображения");
    const sourceX = ((image.naturalWidth || image.width) - side) / 2;
    const sourceY = ((image.naturalHeight || image.height) - side) / 2;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas недоступен");
    for (const dimension of [256, 224, 192, 160, 128]) {
      canvas.width = dimension;
      canvas.height = dimension;
      context.fillStyle = "#0f172a";
      context.fillRect(0, 0, dimension, dimension);
      context.drawImage(image, sourceX, sourceY, side, side, 0, 0, dimension, dimension);
      for (const quality of [0.86, 0.72, 0.6]) {
        const blob = await canvasToBlob(canvas, "image/jpeg", quality);
        if (!blob) continue;
        const data = await blobToDataUrl(blob);
        if (data.length <= 42000) {
          return { data, mime: "image/jpeg", size: blob.size, at: now() };
        }
      }
    }
    throw new Error("Не удалось уменьшить аватар до допустимого размера");
  }

  async function applyAvatarFile(file) {
    try {
      toast("Готовим аватар…", "info");
      const avatar = await compressAvatarFile(file);
      state.identity.avatar = avatar;
      try {
        const media = normalizeProfileMedia(state.identity.media);
        if (media.avatars.length < 8) {
          const blob = await (await fetch(avatar.data)).blob();
          const attachment = await storeProfileMediaBlob(blob, "pavatar-", file.name, blob.type || "image/jpeg", "image");
          media.avatars.push(attachment);
          state.identity.activeAvatarId = attachment.id;
          state.identity.media = media;
        }
      } catch { /* avatar still updates even if the gallery copy fails */ }
      saveStateSoon();
      renderAll();
      renderSettingsForm();
      broadcastProfileUpdate();
      schedulePresence(160);
      toast("Аватар обновлён", "success");
    } catch (error) {
      toast(`Аватар не изменён: ${error.message || error}`, "error");
    }
  }

  function removeAvatar() {
    if (!state.identity.avatar) {
      toast("Аватар не установлен", "info");
      return;
    }
    state.identity.avatar = null;
    state.identity.activeAvatarId = "";
    saveStateSoon();
    renderAll();
    renderSettingsForm();
    broadcastProfileUpdate();
    schedulePresence(160);
    toast("Аватар удалён", "success");
  }

  function renderNav() {
    $$(".dc-nav-button").forEach((button) => {
      button.classList.toggle("active", button.dataset.page === runtime.page);
    });
    $$(".dc-dock-button").forEach((button) => {
      const active = button.dataset.dockPage === runtime.page;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    $$(".dc-page").forEach((page) => {
      page.classList.toggle("active", page.dataset.page === runtime.page);
    });
    updateBadges();
  }

  function updateBadges() {
    const unread = unreadTotal() + roomUnreadTotal();
    if (dom.navMessagesBadge) {
      dom.navMessagesBadge.hidden = unread <= 0;
      dom.navMessagesBadge.textContent = unread > 99 ? "99+" : String(unread);
    }
    if (dom.navFriendsBadge) {
      const pending = (runtime.pendingOut && runtime.pendingOut.mode !== "id" ? 1 : 0) + (runtime.pendingIn ? 1 : 0);
      dom.navFriendsBadge.hidden = pending <= 0;
      dom.navFriendsBadge.textContent = pending > 0 ? "!" : "0";
    }
    const dockMessagesBadge = $("#dock-messages-badge");
    if (dockMessagesBadge) {
      dockMessagesBadge.hidden = unread <= 0;
      dockMessagesBadge.textContent = unread > 99 ? "99+" : String(unread);
    }
    const dockFriendsBadge = $("#dock-friends-badge");
    if (dockFriendsBadge) {
      const pending = (runtime.pendingOut && runtime.pendingOut.mode !== "id" ? 1 : 0) + (runtime.pendingIn ? 1 : 0);
      dockFriendsBadge.hidden = pending <= 0;
    }
    updateGroupBadges();
    document.title = unread > 0 ? `(${unread}) Infinity Social` : "Infinity Social — децентрализация";
  }

  function renderIdentity() {
    const identity = state.identity;
    setAvatar(dom.profileChipAvatar, identity);
    setAvatar(dom.composerAvatar, identity);
    if (dom.profileChipName) dom.profileChipName.textContent = identity.name;
    if (dom.profileChipStatus) dom.profileChipStatus.textContent = identity.status || "на связи";
    setAvatar(dom.sideAvatar, identity);
    if (dom.sideName) dom.sideName.textContent = identity.name;
    if (dom.sideStatus) dom.sideStatus.textContent = identity.status || "на связи";
    if (dom.sideBio) dom.sideBio.textContent = identity.bio || "Расскажите о себе в настройках профиля.";
    if (dom.sideMeta) {
      const place = [identity.city, identity.country].filter(Boolean).join(", ");
      const work = [identity.company, identity.occupation].filter(Boolean).join(" · ");
      const rows = [
        place ? `<span><i class="fas fa-location-dot"></i>${escapeHtml(place)}</span>` : "",
        work ? `<span><i class="fas fa-briefcase"></i>${escapeHtml(work)}</span>` : "",
        identity.skills ? `<span><i class="fas fa-wand-magic-sparkles"></i>${escapeHtml(identity.skills)}</span>` : identity.interests ? `<span><i class="fas fa-heart"></i>${escapeHtml(identity.interests)}</span>` : "",
        identity.website ? `<span><i class="fas fa-globe"></i>${escapeHtml(identity.website)}</span>` : "",
      ].filter(Boolean);
      dom.sideMeta.innerHTML = rows.join("");
      dom.sideMeta.hidden = rows.length === 0;
    }
    setAvatar(dom.settingsAvatar, identity);
    const direct = directContacts().length;
    const chain = visibleChainContacts().length;
    const online = directContacts().filter(isOnline).length + visibleChainContacts().filter(isOnline).length;
    if (dom.sideFriends) dom.sideFriends.textContent = String(direct);
    if (dom.sideChain) dom.sideChain.textContent = String(chain);
    if (dom.sideOnline) dom.sideOnline.textContent = String(online);
    if (dom.nodeFriends) dom.nodeFriends.textContent = String(direct);
    if (dom.nodeChain) dom.nodeChain.textContent = String(chain);
    if (dom.nodeLinks) dom.nodeLinks.textContent = String(runtime.links.size);
    if (dom.nodeId) dom.nodeId.textContent = identity.id;
    if (dom.nodeFingerprint) dom.nodeFingerprint.textContent = fingerprint(identity.id);
    if (dom.sidePrivacy) {
      if (state.settings.chainVisible && state.settings.chainDiscovery && state.settings.chainChat) {
        dom.sidePrivacy.textContent = "Видимость, обнаружение и сообщения по цепочке включены.";
      } else {
        const parts = [];
        parts.push(state.settings.chainVisible ? "видимость вкл." : "видимость выкл.");
        parts.push(state.settings.chainDiscovery ? "обнаружение вкл." : "обнаружение выкл.");
        parts.push(state.settings.chainChat ? "сообщения вкл." : "сообщения выкл.");
        dom.sidePrivacy.textContent = parts.join(" · ");
      }
    }
  }

  function renderFeed() {
    if (!dom.feedList) return;
    const allPosts = state.feed;
    const filter = runtime.feedFilter || "all";
    let posts = allPosts;
    if (runtime.feedAuthor) {
      posts = posts.filter((post) => post.authorId === runtime.feedAuthor);
    } else if (filter === "friends") {
      posts = posts.filter((post) => post.authorId !== state.identity.id);
    } else if (filter === "mine") {
      posts = posts.filter((post) => post.authorId === state.identity.id);
    }
    if (dom.feedFilters) {
      $$("[data-feed-filter]", dom.feedFilters).forEach((button) => {
        button.classList.toggle("active", !runtime.feedAuthor && button.dataset.feedFilter === filter);
      });
    }
    if (dom.feedAuthorChip) {
      const author = runtime.feedAuthor ? contactById(runtime.feedAuthor) : null;
      dom.feedAuthorChip.hidden = !runtime.feedAuthor;
      dom.feedAuthorChip.innerHTML = runtime.feedAuthor
        ? `Лента: ${escapeHtml(author?.name || "друг")} <button type="button" data-feed-author-clear title="Показать всё"><i class="fas fa-xmark"></i></button>`
        : "";
    }
    if (!posts.length) {
      dom.feedList.innerHTML = `
        <div class="dc-empty">
          <i class="fas fa-newspaper"></i>
          <h3>${runtime.feedAuthor ? "У друга пока нет постов" : filter === "friends" ? "Постов друзей пока нет" : filter === "mine" ? "Вы ещё ничего не публиковали" : "Пока тихо"}</h3>
          <p>${runtime.feedAuthor ? "Нажмите «Загрузить ленту» в профиле друга или подождите новую публикацию." : "Опубликуйте первый пост или пригласите друга — и лента начнёт наполняться."}</p>
        </div>`;
      return;
    }
    dom.feedList.innerHTML = posts.map((post) => {
      const isMine = post.authorId === state.identity.id;
      const contact = contactById(post.authorId);
      const chainBadge = !isMine && (post.viaChain || (contact && !contact.direct))
        ? `<span class="dc-post-badge">цепочка</span>`
        : "";
      const media = (post.attachments || []).map((attachment) => runtime.feedMediaFailed.has(attachment.id)
        ? `<div class="dc-post-media-missing"><i class="fas fa-triangle-exclamation"></i> ${escapeHtml(attachment.name)} недоступен <button type="button" data-feed-media-retry="${escapeAttr(attachment.id)}">Повторить</button></div>`
        : attachmentMarkup(attachment)).join("");
      const postSticker = stickerById(post.sticker);
      const author = isMine
        ? state.identity
        : contact || { id: post.authorId, name: post.authorName, color: post.authorColor, emoji: post.authorEmoji, avatar: null };
      return `
        <article class="glass-card dc-post" data-post-id="${escapeAttr(post.id)}">
          <div class="dc-post-head" data-post-author="${escapeAttr(post.authorId)}" title="${isMine ? "" : "Открыть профиль"}">
            ${avatarMarkup(author)}
            <div class="dc-post-author">
              <b>${escapeHtml(post.authorName)}${isMine ? " · вы" : ""}</b>
              <span>${escapeHtml(relative(post.at))}${chainBadge ? " · по цепочке" : ""}</span>
            </div>
            ${chainBadge}
            ${isMine ? `<button type="button" class="dc-post-action danger" data-post-delete="${escapeAttr(post.id)}" title="Удалить"><i class="fas fa-trash"></i></button>` : ""}
          </div>
          ${post.text ? `<div class="dc-post-text">${escapeHtml(post.text)}</div>` : ""}
          ${postSticker ? `<span class="dc-post-sticker">${escapeHtml(postSticker.emoji)}</span>` : ""}
          ${media ? `<div class="dc-post-media">${media}</div>` : ""}
          <div class="dc-post-actions">
            <button type="button" class="dc-post-action ${post.liked ? "liked" : ""}" data-post-like="${escapeAttr(post.id)}">
              <i class="${post.liked ? "fas" : "far"} fa-heart"></i> ${post.liked ? "Нравится" : "Нравится"}
            </button>
            <span class="dc-post-time">${escapeHtml(formatTime(post.at))}</span>
          </div>
        </article>`;
    }).join("");
    for (const post of state.feed) {
      for (const attachment of post.attachments || []) requestFeedMedia(post, attachment);
    }
    void hydrateAttachments(dom.feedList);
  }

  function renderFriends() {
    if (!dom.friendsList) return;
    const query = runtime.friendSearch.trim().toLowerCase();
    const direct = directContacts().filter((contact) =>
      query === "" || contact.name.toLowerCase().includes(query) || contact.status.toLowerCase().includes(query),
    );
    const chain = visibleChainContacts().filter((contact) =>
      query === "" || contact.name.toLowerCase().includes(query) || contact.status.toLowerCase().includes(query),
    );
    if (dom.friendsCount) dom.friendsCount.textContent = String(directContacts().length);
    if (dom.chainCount) dom.chainCount.textContent = String(visibleChainContacts().length);
    if (dom.friendsList) {
      dom.friendsList.innerHTML = direct.length
        ? direct.map((contact) => friendCard(contact)).join("")
        : query
          ? `<div class="dc-empty"><i class="fas fa-search"></i><h3>Ничего не найдено</h3><p>Попробуйте другой запрос.</p></div>`
          : "";
    }
    if (dom.chainList) {
      dom.chainList.innerHTML = chain.length
        ? chain.map((contact) => friendCard(contact, true)).join("")
        : `<div class="dc-empty"><i class="fas fa-link"></i><h3>${state.settings.chainDiscovery ? "Цепочка пока пуста" : "Показ цепочки выключен"}</h3><p>${state.settings.chainDiscovery ? "Друзья друзей появятся здесь, когда оба узла откроют видимость." : "Включите «Показывать мне друзей друзей» в настройках приватности."}</p></div>`;
    }
    if (dom.friendsEmpty) dom.friendsEmpty.hidden = directContacts().length > 0 || query !== "";
  }

  function friendCard(contact, chain = false) {
    const online = isOnline(contact);
    const reconnecting = isReconnecting(contact);
    const status = reconnecting ? "переподключение…" : online ? (contact.status || "в сети") : presenceLabel(contact);
    const hopsLabel = chain ? `${contact.hops} рук.` : "прямой";
    return `
      <article class="dc-friend-card ${chain ? "is-chain" : ""} ${reconnecting ? "is-reconnecting" : ""}" data-peer-id="${escapeAttr(contact.id)}">
        <div class="dc-friend-avatar-wrap" data-friend-info="${escapeAttr(contact.id)}" title="Открыть профиль">
          ${avatarMarkup(contact)}
          <span class="dc-friend-online ${online ? "online" : ""} ${reconnecting ? "reconnecting" : ""}" title="${escapeAttr(presenceLabel(contact))}"></span>
        </div>
        <div class="dc-friend-main" data-friend-info="${escapeAttr(contact.id)}" title="Открыть профиль">
          <b>${escapeHtml(contact.name)}</b>
          <small>${escapeHtml(status)}</small>
          <span class="dc-friend-badge ${chain ? "" : "direct"}">${chain ? `<i class="fas fa-link"></i> ${escapeHtml(hopsLabel)}` : "друг"}</span>
          ${reconnecting ? `<span class="dc-reconnect-badge">связь восстанавливается</span>` : ""}
          ${contact.keyWarning ? `<button type="button" class="dc-key-warning" data-friend-accept-key="${escapeAttr(contact.id)}" title="Публичный ключ E2EE изменился. Проверьте друга, затем примите новый ключ."><i class="fas fa-key"></i> ключ изменился · принять</button>` : ""}
        </div>
        <div class="dc-friend-actions">
          <button type="button" class="dc-icon-button" data-friend-chat="${escapeAttr(contact.id)}" title="Написать"><i class="fas fa-comment"></i></button>
          ${contact.bot ? "" : `<button type="button" class="dc-icon-button dc-friend-call" data-friend-call="audio" data-friend-peer="${escapeAttr(contact.id)}" title="Аудиозвонок"><i class="fas fa-phone"></i></button>
          <button type="button" class="dc-icon-button dc-friend-call" data-friend-call="video" data-friend-peer="${escapeAttr(contact.id)}" title="Видеозвонок"><i class="fas fa-video"></i></button>
          <button type="button" class="dc-icon-button dc-friend-call" data-friend-call="screen" data-friend-peer="${escapeAttr(contact.id)}" title="Показать экран"><i class="fas fa-display"></i></button>`}
          <button type="button" class="dc-icon-button" data-friend-game="${escapeAttr(contact.id)}" title="Играть"><i class="fas fa-gamepad"></i></button>
          <button type="button" class="dc-icon-button" data-friend-info="${escapeAttr(contact.id)}" title="Анкета"><i class="fas fa-id-card"></i></button>
          ${chain
            ? ""
            : `<button type="button" class="dc-icon-button danger" data-friend-remove="${escapeAttr(contact.id)}" title="Удалить из друзей"><i class="fas fa-user-minus"></i></button>`}
        </div>
      </article>`;
  }

  function conversationMeta(peerId) {
    const conversation = ensureConversation(peerId);
    if (!conversation.meta) {
      conversation.meta = { pinned: false, muted: false, archived: false, folder: "", autoBotId: "", autoReply: false };
    }
    if (typeof conversation.meta.autoBotId !== "string") conversation.meta.autoBotId = "";
    if (conversation.meta.autoReply !== true) conversation.meta.autoReply = false;
    return conversation.meta;
  }

  function isConversationMuted(peerId) {
    return conversationMeta(peerId).muted === true;
  }

  function renderConversations() {
    if (!dom.convList) return;
    if (runtime.convFilter === "rooms") {
      renderRoomConversations();
      return;
    }
    const contacts = [...directContacts(), ...visibleChainContacts()];
    const known = new Map(contacts.map((contact) => [contact.id, contact]));
    for (const [peerId, conversation] of Object.entries(state.conversations)) {
      if (!known.has(peerId) && conversation.peer) known.set(peerId, conversation.peer);
    }
    const query = runtime.conversationSearch.trim().toLowerCase();
    const filter = runtime.convFilter;
    const folderId = filter.startsWith("folder:") ? filter.slice(7) : "";
    const directItems = [...known.values()]
      .filter((contact) => {
        const conversation = state.conversations[contact.id];
        const meta = conversation?.meta || {};
        if (filter === "archive") {
          if (!meta.archived) return false;
        } else if (meta.archived) {
          return false;
        }
        if (filter === "chats") return false;
        if (filter === "pinned" && !meta.pinned) return false;
        if (folderId && meta.folder !== folderId) return false;
        if (!query) return true;
        const last = conversation?.messages?.[conversation.messages.length - 1];
        return contact.name.toLowerCase().includes(query) ||
          String(meta.folder || "").toLowerCase().includes(query) ||
          String(last?.text || "").toLowerCase().includes(query);
      })
      .map((contact) => {
        const conversation = state.conversations[contact.id];
        const last = conversation?.messages?.[conversation.messages.length - 1];
        return {
          kind: "peer",
          id: contact.id,
          contact,
          meta: conversation?.meta || {},
          last,
          at: conversation?.lastAt || last?.at || 0,
          pinned: conversation?.meta?.pinned === true,
          unread: Number(conversation?.unread) || 0,
        };
      });
    const groupItems = (filter === "all" || filter === "chats")
      ? Object.values(state.groups)
        .filter((group) => group.type === "chat" && Boolean(groupRole(group)))
        .filter((group) => {
          if (!query) return true;
          const last = group.messages?.[group.messages.length - 1];
          return group.name.toLowerCase().includes(query) ||
            String(last?.text || "").toLowerCase().includes(query) ||
            String(last?.fromName || "").toLowerCase().includes(query);
        })
        .map((group) => {
          const last = group.messages?.[group.messages.length - 1];
          return {
            kind: "group",
            id: group.id,
            group,
            last,
            at: group.lastAt || last?.at || group.updatedAt || 0,
            pinned: false,
            unread: Number(group.unread) || 0,
          };
        })
      : [];
    const items = [...directItems, ...groupItems].sort((first, second) => {
      const pinnedDelta = Number(second.pinned) - Number(first.pinned);
      if (pinnedDelta !== 0) return pinnedDelta;
      if (first.at !== second.at) return second.at - first.at;
      const firstName = first.kind === "group" ? first.group.name : first.contact.name;
      const secondName = second.kind === "group" ? second.group.name : second.contact.name;
      return firstName.localeCompare(secondName);
    });
    if (dom.convFilters) {
      $$("[data-conv-filter]", dom.convFilters).forEach((button) => {
        button.classList.toggle("active", button.dataset.convFilter === filter);
      });
    }
    renderChatFolders();
    if (!items.length) {
      const emptyText = filter === "archive"
        ? "Архив пуст."
        : filter === "pinned"
          ? "Нет закреплённых диалогов."
          : filter === "chats"
            ? "Групповых чатов пока нет. Создайте чат и пригласите в него друзей."
            : folderId
              ? "В этой папке нет диалогов."
              : "Пригласите друга, чтобы начать переписку.";
      dom.convList.innerHTML = `<div class="dc-empty"><i class="fas fa-comments"></i><h3>Нет диалогов</h3><p>${escapeHtml(emptyText)}</p>${filter === "chats" ? `<button type="button" class="btn btn-primary" data-create-chat-group><i class="fas fa-plus"></i> Создать групповой чат</button>` : ""}</div>`;
      return;
    }
    dom.convList.innerHTML = items.map((item) => {
      if (item.kind === "group") {
        const { group, last, unread } = item;
        const lastPreview = last
          ? (last.sticker ? "стикер" : last.attachments?.length ? `медиа: ${last.attachments[0].name}` : last.text)
          : "";
        const lastText = group.pendingInvite
          ? "Вас пригласили в групповой чат"
          : last
            ? `${last.fromName || "Участник"}: ${lastPreview}`
            : "Нет сообщений";
        return `
        <button type="button" class="dc-conv-item ${runtime.activeGroupChat === group.id ? "active" : ""} ${group.pendingInvite ? "pending" : ""}" data-conv-group="${escapeAttr(group.id)}">
          ${groupAvatarMarkup(group)}
          <span class="dc-conv-main">
            <b>${escapeHtml(group.name)} <span class="dc-room-badge">${group.pendingInvite ? "приглашение" : "группа"}</span></b>
            <small>${escapeHtml(lastText)}</small>
          </span>
          <span class="dc-conv-meta">
            <time>${last ? escapeHtml(formatTime(last.at)) : ""}</time>
            ${unread > 0 ? `<span class="dc-unread">${unread > 99 ? "99+" : unread}</span>` : ""}
            ${group.pendingInvite ? `<span class="dc-unread">!</span>` : ""}
          </span>
        </button>`;
      }
      const { contact, meta, last, unread } = item;
      return `
        <button type="button" class="dc-conv-item ${runtime.activeChat === contact.id ? "active" : ""} ${meta.archived ? "archived" : ""}" data-conv-peer="${escapeAttr(contact.id)}">
          ${avatarMarkup(contact)}
          <span class="dc-conv-main">
            <b>${escapeHtml(contact.name)}${contact.bot ? `<span class="dc-room-badge">бот</span>` : ""}<span class="dc-direct-dot ${isOnline(contact) ? "online" : ""}"></span></b>
            <small>${escapeHtml(last ? (last.attachments?.length ? `📎 ${last.attachments[0].name}` : last.text) : "Нет сообщений")}</small>
          </span>
          <span class="dc-conv-meta">
            <span class="dc-conv-icons">${meta.autoReply ? `<i class="fas fa-robot" title="автоответчик"></i>` : ""}${meta.pinned ? `<i class="fas fa-thumbtack pinned"></i>` : ""}${meta.muted ? `<i class="fas fa-bell-slash"></i>` : ""}</span>
            <time>${last ? escapeHtml(formatTime(last.at)) : ""}</time>
            ${unread > 0 ? `<span class="dc-unread">${unread > 99 ? "99+" : unread}</span>` : ""}
          </span>
        </button>`;
    }).join("");
    for (const item of items) {
      if (item.kind === "group" && item.group.avatar) requestGroupPhoto(item.group, item.group.avatar);
    }
    void hydrateAttachments(dom.convList);
  }

  function roomLastMessage(room) {
    let latest = null;
    for (const list of Object.values(room.channelMessages || {})) {
      if (!Array.isArray(list)) continue;
      for (const message of list) {
        if (!latest || message.at > latest.at) latest = message;
      }
    }
    return latest;
  }

  function renderRoomConversations() {
    if (!dom.convList) return;
    if (dom.convFilters) {
      $$("[data-conv-filter]", dom.convFilters).forEach((button) => {
        button.classList.toggle("active", button.dataset.convFilter === "rooms");
      });
    }
    renderChatFolders();
    const query = runtime.conversationSearch.trim().toLowerCase();
    const rooms = Object.values(state.groups)
      .filter((group) => group.type === "room")
      .filter((room) => {
        if (!query) return true;
        const last = roomLastMessage(room);
        return room.name.toLowerCase().includes(query) || String(last?.text || "").toLowerCase().includes(query);
      })
      .sort((first, second) => {
        const pendingDelta = Number(Boolean(second.pendingInvite)) - Number(Boolean(first.pendingInvite));
        if (pendingDelta !== 0) return pendingDelta;
        return (second.lastAt || second.updatedAt) - (first.lastAt || first.updatedAt);
      });
    if (!rooms.length) {
      dom.convList.innerHTML = query
        ? `<div class="dc-empty"><i class="fas fa-magnifying-glass"></i><h3>Комнаты не найдены</h3><p>Попробуйте другой запрос.</p></div>`
        : `<div class="dc-empty"><i class="fas fa-door-open"></i><h3>Комнат пока нет</h3><p>Создайте комнату с текстовыми и голосовыми каналами.</p><button type="button" class="btn btn-primary" data-create-room><i class="fas fa-plus"></i> Создать комнату</button></div>`;
      return;
    }
    dom.convList.innerHTML = rooms.map((room) => {
      const last = roomLastMessage(room);
      const lastPreview = last ? (last.sticker ? "стикер" : last.attachments?.length ? `медиа: ${last.attachments[0].name}` : last.text) : "";
      const channels = room.channels || [];
      const lastText = room.pendingInvite
        ? "Вас пригласили в комнату"
        : last
          ? `${last.fromName || "Участник"}: ${lastPreview}`
          : `${channels.filter((channel) => channel.type === "text").length} текст. · ${channels.filter((channel) => channel.type === "voice").length} голос.`;
      return `<button type="button" class="dc-conv-item ${room.pendingInvite ? "pending" : ""} ${runtime.activeRoom === room.id ? "active" : ""}" data-conv-room="${escapeAttr(room.id)}">
        ${groupAvatarMarkup(room)}
        <span class="dc-conv-main">
          <b>${escapeHtml(room.name)} <span class="dc-room-badge">${room.pendingInvite ? "приглашение" : "комната"}</span></b>
          <small>${escapeHtml(lastText)}</small>
        </span>
        <span class="dc-conv-meta">
          <time>${last ? escapeHtml(formatTime(last.at)) : ""}</time>
          ${room.unread > 0 ? `<span class="dc-unread">${room.unread > 99 ? "99+" : room.unread}</span>` : ""}
          ${room.pendingInvite ? `<span class="dc-unread">!</span>` : ""}
        </span>
      </button>`;
    }).join("");
    for (const room of rooms) {
      if (room.avatar) requestGroupPhoto(room, room.avatar);
    }
    void hydrateAttachments(dom.convList);
  }

  function roomCanManage(room) {
    const role = groupRole(room);
    return role === "owner" || role === "admin";
  }

  function roomMemberProfile(room, memberId) {
    if (memberId === state.identity.id) return state.identity;
    return contactById(memberId) || {
      id: memberId,
      name: room.members[memberId]?.name || "Участник",
      color: colorFor(memberId),
      emoji: "",
      avatar: null,
    };
  }

  function openRoom(roomId, channelId = "") {
    const room = roomById(roomId);
    if (!room) return;
    if (room.ownerId === state.identity.id) void ensureOwnRoomKey(room).then(() => distributeRoomKey(room));
    else void adoptRoomKey(room);
    if (runtime.activeRoom && runtime.activeRoom !== room.id && runtime.gcall?.roomId === runtime.activeRoom) {
      leaveGroupCall(true);
    }
    runtime.activeRoom = room.id;
    runtime.activeRoomChannel = channelId && roomChannel(room, channelId) ? channelId : roomTextChannel(room)?.id || "";
    runtime.roomReply = null;
    runtime.roomEditId = "";
    if (dom.roomInput) {
      dom.roomInput.value = "";
      dom.roomInput.placeholder = "Написать в канал...";
    }
    clearRoomChannelUnread(room, runtime.activeRoomChannel);
    runtime.activeChat = "";
    runtime.page = "messages";
    if (dom.messenger) dom.messenger.hidden = true;
    if (dom.roomView) dom.roomView.hidden = false;
    if (dom.roomMemberPanel) dom.roomMemberPanel.hidden = false;
    renderRoom();
    requestRoomVoicePresence(room);
    renderNav();
    saveStateSoon();
  }

  function closeRoom() {
    const room = currentRoom();
    if (room && runtime.gcall?.roomId === room.id) leaveGroupCall(true);
    runtime.activeRoom = "";
    runtime.activeRoomChannel = "";
    if (dom.roomView) dom.roomView.hidden = true;
    if (dom.messenger) dom.messenger.hidden = false;
    runtime.page = "messages";
    renderConversations();
    renderChat();
    renderNav();
    saveStateSoon();
  }

  function renderRoom() {
    const room = currentRoom();
    if (!room || !dom.roomView) {
      closeRoom();
      return;
    }
    if (dom.messenger) dom.messenger.hidden = true;
    dom.roomView.hidden = false;
    const info = roomTextChannel(room);
    if (!runtime.activeRoomChannel || !roomChannel(room, runtime.activeRoomChannel)) {
      runtime.activeRoomChannel = info?.id || room.channels[0]?.id || "";
    }
    const activeChannel = roomChannel(room, runtime.activeRoomChannel);
    const canManage = roomCanManage(room);
    if (dom.roomAvatar) {
      if (room.avatar?.id) {
        dom.roomAvatar.innerHTML = `<img data-attach-id="${escapeAttr(room.avatar.id)}" alt="" />`;
        requestGroupPhoto(room, room.avatar);
      } else {
        setAvatar(dom.roomAvatar, room);
      }
    }
    if (dom.roomName) dom.roomName.textContent = room.name;
    if (dom.roomSubtitle) {
      const textCount = room.channels.filter((channel) => channel.type === "text").length;
      const voiceCount = room.channels.filter((channel) => channel.type === "voice").length;
      dom.roomSubtitle.textContent = `${textCount} текст. · ${voiceCount} голос. · ${Object.keys(room.members).length} участн.${room.e2eeEnabled !== false ? " · E2EE" : ""}`;
    }
    if (dom.roomUserAvatar) setAvatar(dom.roomUserAvatar, state.identity);
    if (dom.roomUserName) dom.roomUserName.textContent = state.identity.name;
    if (dom.roomAddText) dom.roomAddText.hidden = !canManage;
    if (dom.roomAddVoice) dom.roomAddVoice.hidden = !canManage;
    if (dom.roomBots) dom.roomBots.hidden = room.ownerId !== state.identity.id;
    if (dom.roomSettings) dom.roomSettings.hidden = !canManage;
    if (dom.roomChannelSettings) dom.roomChannelSettings.hidden = !canManage;
    if (dom.roomChannelTitle) dom.roomChannelTitle.textContent = activeChannel?.name || "general";
    if (dom.roomChannelTopic) dom.roomChannelTopic.textContent = activeChannel?.topic || "";
    if (dom.roomChannelSymbol) {
      dom.roomChannelSymbol.textContent = activeChannel?.type === "voice" ? "" : "#";
      dom.roomChannelSymbol.innerHTML = activeChannel?.type === "voice" ? `<i class="fas fa-volume-high"></i>` : "#";
    }
    if (dom.roomTextPanel) dom.roomTextPanel.hidden = activeChannel?.type === "voice";
    if (dom.roomVoicePanel) dom.roomVoicePanel.hidden = activeChannel?.type !== "voice";
    renderRoomChannels(room);
    renderRoomMembers(room);
    if (activeChannel?.type === "voice") {
      renderRoomVoiceChannel(room, activeChannel);
    } else {
      renderRoomMessages(room, activeChannel);
    }
    renderRoomTyping();
    void hydrateAttachments(dom.roomView);
  }

  function renderRoomChannels(room) {
    if (!dom.roomChannelList) return;
    const canManage = roomCanManage(room);
    const channelButton = (channel) => {
      const active = runtime.activeRoomChannel === channel.id;
      const presence = Object.values(room.voicePresence?.[channel.id] || {});
      if (channel.type === "voice") {
        return `<button type="button" class="dc-room-channel ${active ? "active" : ""}" data-room-channel="${escapeAttr(channel.id)}">
          <i class="fas fa-volume-high"></i><span>${escapeHtml(channel.name)}</span>
          ${presence.length ? `<span class="dc-room-voice-count">${presence.length}</span>` : ""}
        </button>
        ${presence.length ? `<div class="dc-room-voice-users">${presence.map((member) => `<button type="button" data-room-voice-member="${escapeAttr(member.id || "")}">${avatarMarkup(roomMemberProfile(room, member.id))}<span>${escapeHtml(member.name || "Участник")}</span></button>`).join("")}</div>` : ""}`;
      }
      const unread = Number(room.channelUnread?.[channel.id]) || 0;
      return `<button type="button" class="dc-room-channel ${active ? "active" : ""} ${unread ? "unread" : ""}" data-room-channel="${escapeAttr(channel.id)}">
        <i class="fas fa-hashtag"></i><span>${escapeHtml(channel.name)}</span>
        ${channel.slowmode ? `<i class="fas fa-hourglass-half" title="Медленный режим: ${channel.slowmode} с"></i>` : ""}
        ${room.channelBots?.[channel.id] ? `<i class="fas fa-robot" title="бот"></i>` : ""}
        ${unread ? `<span class="dc-room-unread">${unread > 99 ? "99+" : unread}</span>` : ""}
      </button>`;
    };
    const textChannels = room.channels.filter((channel) => channel.type === "text");
    const voiceChannels = room.channels.filter((channel) => channel.type === "voice");
    dom.roomChannelList.innerHTML = `
      <div class="dc-room-category"><span>Текстовые</span>${canManage ? `<button type="button" data-room-add-channel="text" title="Добавить"><i class="fas fa-plus"></i></button>` : ""}</div>
      ${textChannels.map(channelButton).join("")}
      <div class="dc-room-category"><span>Голосовые</span>${canManage ? `<button type="button" data-room-add-channel="voice" title="Добавить"><i class="fas fa-plus"></i></button>` : ""}</div>
      ${voiceChannels.map(channelButton).join("")}
    `;
  }

  function renderRoomMembers(room) {
    if (!dom.roomMemberList) return;
    const members = Object.values(room.members).sort((first, second) => {
      const onlineDelta = Number(second.id === state.identity.id || isOnline(contactById(second.id))) - Number(first.id === state.identity.id || isOnline(contactById(first.id)));
      if (onlineDelta !== 0) return onlineDelta;
      return first.name.localeCompare(second.name);
    });
    if (dom.roomMemberCount) dom.roomMemberCount.textContent = String(members.length);
    dom.roomMemberList.innerHTML = members.map((member) => {
      const profile = roomMemberProfile(room, member.id);
      const online = member.id === state.identity.id || isOnline(profile);
      const canMenu = member.id !== state.identity.id && (room.ownerId === state.identity.id || roomCanManage(room));
      return `<div class="dc-room-member ${online ? "" : "offline"}">
        <button type="button" class="dc-room-member-main" data-room-member-info="${escapeAttr(member.id)}">
          ${avatarMarkup(profile)}
          <span class="dc-room-member-copy"><b>${escapeHtml(member.name)}</b><small class="${online ? "online" : ""}"><span class="dc-room-role-badge">${escapeHtml(groupRoleLabel(member.role))}</span>${online ? " · в сети" : ""}</small></span>
        </button>
        ${canMenu ? `<button type="button" class="dc-icon-button dc-room-member-menu" data-room-member-menu="${escapeAttr(member.id)}" title="Действия"><i class="fas fa-ellipsis"></i></button>` : ""}
      </div>`;
    }).join("");
  }

  function roomMessageTextHtml(text) {
    return escapeHtml(text).replace(/(^|[\s(])@([A-Za-zА-Яа-яЁё0-9_-]{2,32})/g, "$1<span class=\"dc-room-mention\">@$2</span>");
  }

  function renderRoomReply() {
    if (!dom.roomReply) return;
    const reply = runtime.roomReply;
    dom.roomReply.hidden = !reply;
    if (!reply) return;
    if (dom.roomReplyAuthor) dom.roomReplyAuthor.textContent = reply.authorName || "Ответ";
    if (dom.roomReplyText) dom.roomReplyText.textContent = reply.text || "Сообщение";
  }

  function renderRoomTyping() {
    if (!dom.roomTyping) return;
    const names = [...runtime.roomTyping.entries()]
      .filter(([, entry]) => entry && entry.active && entry.channelId === runtime.activeRoomChannel)
      .map(([peerId]) => contactById(peerId)?.name || "Участник");
    dom.roomTyping.hidden = names.length === 0;
    if (names.length) {
      dom.roomTyping.innerHTML = `<i class="fas fa-ellipsis"></i> ${escapeHtml(names.slice(0, 3).join(", "))} печатает…`;
    }
  }

  function renderRoomPinned(room, channel) {
    if (!dom.roomPinned || !channel) return;
    const pinned = roomChannelMessages(room, channel.id).filter((message) => message.pinned && !message.deleted);
    const latest = pinned[pinned.length - 1];
    dom.roomPinned.hidden = !latest;
    if (!latest) {
      dom.roomPinned.innerHTML = "";
      return;
    }
    dom.roomPinned.innerHTML = `<span class="dc-room-pinned-label"><i class="fas fa-thumbtack"></i> Закреплено</span>
      <button type="button" class="dc-room-pinned-open" data-room-pin-jump="${escapeAttr(latest.id)}"><b>${escapeHtml(latest.fromName || "Участник")}</b><span>${escapeHtml((latest.text || "Вложение").slice(0, 120))}</span></button>
      ${roomCanManage(room) || latest.from === state.identity.id ? `<button type="button" class="dc-icon-button" data-room-pin-toggle="${escapeAttr(latest.id)}" title="Открепить"><i class="fas fa-xmark"></i></button>` : ""}`;
  }

  function renderRoomMessages(room, channel) {
    if (!dom.roomMessages || !channel) return;
    renderRoomReply();
    renderRoomPinned(room, channel);
    const messages = roomChannelMessages(room, channel.id);
    if (!messages.length) {
      dom.roomMessages.innerHTML = `<div class="dc-room-msg-empty"><i class="fas fa-comments"></i><b>#${escapeHtml(channel.name)}</b><span>Начните разговор в этом канале.</span></div>`;
      return;
    }
    const canManage = roomCanManage(room);
    dom.roomMessages.innerHTML = messages.map((message) => {
      const bot = message.bot ? botById(String(message.from).replace(/^bot:/, "")) : null;
      const profile = bot
        ? { id: message.from, name: bot.name, color: bot.color, emoji: bot.emoji, avatar: null }
        : roomMemberProfile(room, message.from);
      const sticker = message.sticker ? stickerById(message.sticker) : null;
      const attachments = (message.attachments || []).map(attachmentMarkup).join("");
      const mine = message.from === state.identity.id;
      const reactions = Object.entries(message.reactions || {})
        .filter(([, users]) => Array.isArray(users) && users.length > 0)
        .map(([emoji, users]) => `<button type="button" class="dc-room-msg-reaction ${users.includes(state.identity.id) ? "mine" : ""}" data-room-reaction="${escapeAttr(emoji)}" title="${escapeAttr(users.length + " реакций")}">${escapeHtml(emoji)} <b>${users.length}</b></button>`)
        .join("");
      const reply = message.replyTo
        ? `<div class="dc-room-msg-reply"><b>${escapeHtml(message.replyTo.authorName || "Ответ")}</b><span>${escapeHtml(message.replyTo.text || "Сообщение")}</span></div>`
        : "";
      return `<div class="dc-room-msg ${message.bot ? "bot" : ""} ${mine ? "mine" : ""} ${message.deleted ? "deleted" : ""} ${message.pinned ? "pinned" : ""}" data-room-message-id="${escapeAttr(message.id)}">
        ${avatarMarkup(profile)}
        <div class="dc-room-msg-body">
          <div class="dc-room-msg-head">
            <b>${escapeHtml(message.fromName || profile.name)}</b>
            ${message.bot ? `<span class="dc-room-msg-badge"><i class="fas fa-robot"></i> бот</span>` : ""}
            ${message.pinned ? `<span class="dc-room-msg-pin"><i class="fas fa-thumbtack"></i></span>` : ""}
            ${message.encrypted ? `<span class="dc-room-msg-pin" title="E2EE"><i class="fas fa-lock"></i></span>` : ""}
            <time>${escapeHtml(relative(message.at))}</time>
            ${message.editedAt ? `<span class="dc-room-msg-edited">изменено</span>` : ""}
          </div>
          ${reply}
          ${message.deleted ? `<div class="dc-room-msg-text deleted">Сообщение удалено</div>` : `
            ${attachments ? `<div class="dc-room-msg-media">${attachments}</div>` : ""}
            ${sticker ? `<div class="dc-room-msg-sticker">${escapeHtml(sticker.emoji)}</div>` : message.text ? `<div class="dc-room-msg-text">${roomMessageTextHtml(message.text)}</div>` : ""}
          `}
          <div class="dc-room-msg-reactions">
            ${reactions}
            <button type="button" class="dc-room-msg-reaction-add" data-room-react-add title="Добавить реакцию"><i class="fas fa-face-smile"></i></button>
          </div>
          <div class="dc-room-msg-actions">
            <button type="button" data-room-reply-action title="Ответить"><i class="fas fa-reply"></i></button>
            <button type="button" data-room-react-action title="Реакция"><i class="fas fa-face-smile"></i></button>
            ${canManage || mine ? `<button type="button" data-room-pin-action title="${message.pinned ? "Открепить" : "Закрепить"}"><i class="fas fa-thumbtack"></i></button>` : ""}
            ${mine && !message.deleted ? `<button type="button" data-room-edit-action title="Изменить"><i class="fas fa-pen"></i></button>` : ""}
            ${mine || canManage ? `<button type="button" class="danger" data-room-delete-action title="Удалить"><i class="fas fa-trash"></i></button>` : ""}
          </div>
        </div>
      </div>`;
    }).join("");
    for (const message of messages) {
      for (const attachment of message.attachments || []) requestGroupPhoto(room, attachment);
    }
    void hydrateAttachments(dom.roomMessages);
    requestAnimationFrame(() => {
      dom.roomMessages.scrollTop = dom.roomMessages.scrollHeight;
      renderRoomTyping();
    });
  }

  function findRoomMessage(room, messageId) {
    if (!room || !messageId) return null;
    for (const [channelId, list] of Object.entries(room.channelMessages || {})) {
      if (!Array.isArray(list)) continue;
      const message = list.find((item) => item.id === messageId);
      if (message) return { channelId, message };
    }
    return null;
  }

  function setRoomReply(message) {
    if (!message) return;
    runtime.roomReply = {
      id: message.id,
      authorName: message.fromName || "Участник",
      text: cleanText(message.text || message.sticker || "Вложение", 300, "Сообщение"),
    };
    renderRoomReply();
    dom.roomInput?.focus();
  }

  function cancelRoomReply() {
    const wasEditing = Boolean(runtime.roomEditId);
    runtime.roomReply = null;
    runtime.roomEditId = "";
    renderRoomReply();
    if (dom.roomInput && wasEditing) {
      dom.roomInput.value = "";
      dom.roomInput.placeholder = "Написать в канал...";
    }
  }

  function roomMemberCanModerate(room, memberId) {
    const role = room.members[memberId]?.role || "";
    return role === "owner" || role === "admin";
  }

  function broadcastRoomUpdate(room, channelId, messageId, patch, actorId = state.identity.id) {
    const event = { kind: "room-chat-update", roomId: room.id, channelId, messageId, patch, actorId, at: now() };
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      try { sendGroupPayload(member.id, event); } catch { /* offline peers catch up later */ }
    }
  }

  function applyRoomMessagePatch(room, channelId, messageId, patch) {
    const channel = roomChannel(room, channelId);
    if (!channel) return false;
    const message = roomChannelMessages(room, channelId).find((item) => item.id === messageId);
    if (!message || !patch || typeof patch !== "object") return false;
    if (typeof patch.text === "string" && (patch.text !== "" || !patch.e2ee)) message.text = cleanText(patch.text, 4000, "");
    if (patch.e2ee && typeof patch.e2ee === "object") {
      message.e2ee = patch.e2ee;
      message.encrypted = true;
    }
    if (Number(patch.editedAt) > 0) message.editedAt = Number(patch.editedAt);
    if (patch.deleted === true) {
      message.deleted = true;
      message.text = "";
      message.sticker = "";
      message.attachments = [];
      message.reactions = {};
      message.pinned = false;
    }
    if (typeof patch.pinned === "boolean") {
      message.pinned = patch.pinned;
      message.pinnedAt = Number(patch.pinnedAt) || 0;
    }
    if (patch.reactions && typeof patch.reactions === "object") {
      const reactions = normalizeReactionMap(patch.reactions);
      for (const [emoji, users] of Object.entries(reactions)) {
        reactions[emoji] = users.filter((userId) => Boolean(room.members[userId]));
        if (!reactions[emoji].length) delete reactions[emoji];
      }
      message.reactions = reactions;
    }
    if (patch.reactionDelta && typeof patch.reactionDelta === "object") {
      const emoji = cleanText(patch.reactionDelta.emoji, 8, "");
      const userId = cleanText(patch.reactionDelta.userId, 100, "");
      if (emoji && room.members[userId]) {
        const reactions = normalizeReactionMap(message.reactions);
        const users = new Set(Array.isArray(reactions[emoji]) ? reactions[emoji] : []);
        if (patch.reactionDelta.active === true) users.add(userId);
        else users.delete(userId);
        if (users.size) reactions[emoji] = [...users];
        else delete reactions[emoji];
        message.reactions = reactions;
      }
    }
    room.updatedAt = now();
    saveGroup(room);
    return true;
  }

  async function receiveRoomChatUpdate(payload, fromId) {
    const room = roomById(cleanText(payload.roomId, 100, ""));
    const channel = roomChannel(room, cleanText(payload.channelId, 100, ""));
    if (!room || !channel) return;
    const isOwner = room.ownerId === state.identity.id;
    if (!room.members[fromId] || fromId === state.identity.id) return;
    const relayedActor = fromId === room.ownerId && payload.actorId && room.members[payload.actorId] ? payload.actorId : "";
    const actorId = relayedActor || fromId;
    const found = findRoomMessage(room, cleanText(payload.messageId, 100, ""));
    if (!found) return;
    if (found.channelId !== cleanText(payload.channelId, 100, found.channelId)) return;
    const patch = payload.patch && typeof payload.patch === "object" ? payload.patch : {};
    if (patch.reactionDelta && patch.reactionDelta.userId !== actorId) return;
    if (patch.e2ee && typeof patch.e2ee === "object") {
      if (!room.e2eeKey) await adoptRoomKey(room);
      const api = e2eeApi();
      if (!room.e2eeKey || !api) return;
      try {
        const result = await api.decryptRoomText({
          roomKey: room.e2eeKey,
          envelope: patch.e2ee,
          roomId: room.id,
          expectedFrom: actorId,
        });
        patch.text = result?.text || "";
      } catch { return; }
    }
    if (typeof patch.text === "string" && actorId !== found.message.from) return;
    if ((patch.deleted === true || typeof patch.pinned === "boolean") && actorId !== found.message.from && !roomMemberCanModerate(room, actorId)) return;
    if (!applyRoomMessagePatch(room, found.channelId, found.message.id, patch)) return;
    if (isOwner && !relayedActor) {
      const event = { ...payload, actorId };
      for (const member of Object.values(room.members)) {
        if (member.id === state.identity.id || member.id === fromId) continue;
        try { sendGroupPayload(member.id, event); } catch { /* ignore */ }
      }
    }
    if (runtime.page === "messages" && runtime.activeRoom === room.id) renderRoom();
  }

  function toggleRoomReaction(room, channelId, messageId, emoji) {
    const message = roomChannelMessages(room, channelId).find((item) => item.id === messageId);
    if (!message || !emoji) return;
    const active = !(normalizeReactionMap(message.reactions)[emoji] || []).includes(state.identity.id);
    const patch = { reactionDelta: { emoji, userId: state.identity.id, active } };
    applyRoomMessagePatch(room, channelId, messageId, patch);
    broadcastRoomUpdate(room, channelId, messageId, patch);
    renderRoom();
  }

  function toggleRoomPin(room, channelId, messageId) {
    const message = roomChannelMessages(room, channelId).find((item) => item.id === messageId);
    if (!message) return;
    const pinned = !message.pinned;
    const patch = { pinned, pinnedAt: pinned ? now() : 0 };
    applyRoomMessagePatch(room, channelId, messageId, patch);
    broadcastRoomUpdate(room, channelId, messageId, patch);
    renderRoom();
    toast(pinned ? "Сообщение закреплено" : "Сообщение откреплено", "success");
  }

  function startRoomEdit(message) {
    if (!message || message.from !== state.identity.id || message.deleted) return;
    runtime.roomEditId = message.id;
    if (dom.roomInput) {
      dom.roomInput.value = message.text || "";
      dom.roomInput.placeholder = "Редактирование сообщения…";
      dom.roomInput.focus();
      dom.roomInput.setSelectionRange(dom.roomInput.value.length, dom.roomInput.value.length);
    }
  }

  function deleteRoomMessage(room, channelId, messageId) {
    const message = roomChannelMessages(room, channelId).find((item) => item.id === messageId);
    if (!message) return;
    const canDelete = message.from === state.identity.id || roomCanManage(room);
    if (!canDelete) return;
    confirmDialog({
      title: "Удалить сообщение?",
      message: "Сообщение будет помечено удалённым у всех участников.",
      confirmText: "Удалить",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const patch = { deleted: true, editedAt: now() };
      applyRoomMessagePatch(room, channelId, messageId, patch);
      broadcastRoomUpdate(room, channelId, messageId, patch);
      renderRoom();
    });
  }

  function showRoomReactionPicker(room, channelId, messageId) {
    const emojis = ["👍", "❤️", "😂", "🔥", "😮", "🙏", "✅", "👀"];
    openModal({
      title: "Реакция",
      subtitle: "Выберите реакцию для сообщения",
      icon: "fa-face-smile",
      size: "sm",
      body: `<div class="dc-reaction-picker"><div>${emojis.map((emoji) => `<button type="button" data-room-react-emoji="${escapeAttr(emoji)}">${emoji}</button>`).join("")}</div></div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const emoji = event.target.closest("[data-room-react-emoji]")?.dataset.roomReactEmoji;
      if (!emoji) return;
      closeModal();
      toggleRoomReaction(room, channelId, messageId, emoji);
    });
  }

  function broadcastRoomTyping(room, channelId) {
    const at = now();
    if (at - (runtime.roomTypingAt || 0) < 1800) return;
    runtime.roomTypingAt = at;
    const payload = { kind: "room-typing", roomId: room.id, channelId, userId: state.identity.id, at };
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      try { sendGroupPayload(member.id, payload); } catch { /* ignore */ }
    }
  }

  function receiveRoomTyping(payload, fromId) {
    const room = roomById(cleanText(payload.roomId, 100, ""));
    const channelId = cleanText(payload.channelId, 100, "");
    if (!room || !roomChannel(room, channelId)) return;
    const isOwner = room.ownerId === state.identity.id;
    if (!room.members[fromId] || fromId === state.identity.id) return;
    const relayedActor = fromId === room.ownerId && payload.userId && room.members[payload.userId] ? payload.userId : "";
    const actorId = relayedActor || fromId;
    if (!room.members[actorId] || actorId === state.identity.id) return;
    if (isOwner && !relayedActor) {
      for (const member of Object.values(room.members)) {
        if (member.id === state.identity.id || member.id === fromId) continue;
        try { sendGroupPayload(member.id, { ...payload, userId: actorId }); } catch { /* ignore */ }
      }
    }
    if (runtime.page !== "messages" || runtime.activeRoom !== room.id || runtime.activeRoomChannel !== channelId) return;
    const previous = runtime.roomTyping.get(actorId);
    if (previous?.timer) clearTimeout(previous.timer);
    const entry = { active: true, channelId, timer: 0 };
    entry.timer = setTimeout(() => {
      entry.active = false;
      runtime.roomTyping.delete(actorId);
      renderRoomTyping();
    }, 3500);
    runtime.roomTyping.set(actorId, entry);
    renderRoomTyping();
  }

  function receiveRoomModerate(payload, fromId) {
    const room = roomById(cleanText(payload.roomId, 100, ""));
    if (!room || room.ownerId !== state.identity.id) return;
    const actor = room.members[fromId];
    if (!actor || (actor.role !== "admin" && actor.role !== "owner")) return;
    const memberId = cleanText(payload.memberId, 100, "");
    const target = room.members[memberId];
    if (!target || memberId === room.ownerId) return;
    const action = cleanText(payload.action, 20, "");
    if (action === "kick") {
      if (target.role === "admin" && actor.role !== "owner") return;
      delete room.members[memberId];
      room.banned = [...new Set([...(room.banned || []), memberId])].slice(-500);
      saveGroup(room);
      sendGroupPayload(memberId, { kind: "group-kick", groupId: room.id, at: now() });
      broadcastGroupState(room);
      renderRoom();
      toast(`${target.name} исключён`, "success");
      return;
    }
    if (action === "role" && actor.role === "owner") {
      target.role = payload.role === "admin" ? "admin" : "member";
      saveGroup(room);
      broadcastGroupState(room);
      renderRoom();
    }
  }

  function openRoomMemberMenu(roomId, memberId) {
    const room = roomById(roomId);
    const member = room?.members?.[memberId];
    if (!room || !member || memberId === state.identity.id) return;
    const isOwner = room.ownerId === state.identity.id;
    const canKick = isOwner || (roomCanManage(room) && member.role !== "admin" && member.role !== "owner");
    openModal({
      title: member.name,
      subtitle: groupRoleLabel(member.role),
      icon: "fa-user",
      size: "sm",
      body: `<div class="dc-action-list">
        <button type="button" class="dc-action-item" data-room-member-action="profile"><span class="dc-action-icon"><i class="fas fa-id-card"></i></span><span><b>Открыть профиль</b><small>Анкета и медиа</small></span></button>
        <button type="button" class="dc-action-item" data-room-member-action="chat"><span class="dc-action-icon"><i class="fas fa-comment"></i></span><span><b>Написать</b><small>Личный диалог</small></span></button>
        ${isOwner ? `<button type="button" class="dc-action-item" data-room-member-action="role"><span class="dc-action-icon"><i class="fas fa-user-shield"></i></span><span><b>${member.role === "admin" ? "Снять администратора" : "Сделать администратором"}</b><small>Права в комнате</small></span></button>` : ""}
        ${canKick ? `<button type="button" class="dc-action-item danger" data-room-member-action="kick"><span class="dc-action-icon"><i class="fas fa-user-xmark"></i></span><span><b>Исключить</b><small>Заблокировать вход в комнату</small></span></button>` : ""}
      </div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const action = event.target.closest("[data-room-member-action]")?.dataset.roomMemberAction;
      if (!action) return;
      closeModal();
      if (action === "profile") showContactModal(memberId);
      else if (action === "chat") openChat(memberId);
      else if (action === "role") {
        setGroupMemberRole(roomId, memberId, member.role === "admin" ? "member" : "admin");
        renderRoom();
      } else if (action === "kick") {
        confirmDialog({
          title: `Исключить ${member.name}?`,
          message: "Участник потеряет доступ к комнате. Вернуться можно будет только по новому приглашению.",
          confirmText: "Исключить",
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          const freshRoom = roomById(roomId);
          if (!freshRoom) return;
          if (freshRoom.ownerId === state.identity.id) {
            kickGroupMember(roomId, memberId);
            renderRoom();
          } else {
            const sent = sendToGroupOwner(freshRoom, { kind: "room-moderate", action: "kick", memberId, at: now() });
            toast(sent ? "Запрос на исключение отправлен владельцу" : "Владелец сейчас не в сети", sent ? "success" : "info");
          }
        });
      }
    });
  }

  function openRoomSearchDialog(roomId, channelId) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || channel?.type !== "text") return;
    openModal({
      title: "Поиск по каналу",
      subtitle: `#${channel.name}`,
      icon: "fa-magnifying-glass",
      wide: true,
      body: `<div class="dc-room-search">
        <div class="search-bar"><i class="fas fa-magnifying-glass"></i><input type="search" id="room-search-input" placeholder="Найти сообщение..." autocomplete="off" /></div>
        <div class="dc-room-search-results" id="room-search-results"><p class="dc-muted">Введите запрос, чтобы найти сообщения.</p></div>
      </div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    const renderResults = () => {
      const query = String($("#room-search-input", dom.modalRoot)?.value || "").trim().toLowerCase();
      const root = $("#room-search-results", dom.modalRoot);
      if (!root) return;
      if (!query) {
        root.innerHTML = `<p class="dc-muted">Введите запрос, чтобы найти сообщения.</p>`;
        return;
      }
      const results = roomChannelMessages(room, channel.id)
        .filter((message) => !message.deleted && (`${message.fromName} ${message.text}`).toLowerCase().includes(query))
        .slice(-60)
        .reverse();
      root.innerHTML = results.length
        ? results.map((message) => `<button type="button" class="dc-room-search-result" data-room-search-result="${escapeAttr(message.id)}">
            <b>${escapeHtml(message.fromName || "Участник")}</b><span>${escapeHtml((message.text || "Вложение").slice(0, 220))}</span><time>${escapeHtml(relative(message.at))}</time>
          </button>`).join("")
        : `<p class="dc-muted">Ничего не найдено.</p>`;
    };
    $("#room-search-input", dom.modalRoot)?.addEventListener("input", renderResults);
    $("#room-search-results", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-room-search-result]");
      if (!button) return;
      closeModal();
      if (runtime.activeRoomChannel !== channel.id) selectRoomChannel(channel.id);
      setTimeout(() => {
        const target = [...dom.roomMessages.querySelectorAll("[data-room-message-id]")].find((item) => item.dataset.roomMessageId === button.dataset.roomSearchResult);
        target?.scrollIntoView({ behavior: "smooth", block: "center" });
        target?.classList.add("highlight");
        setTimeout(() => target?.classList.remove("highlight"), 1400);
      }, 60);
    });
    setTimeout(() => $("#room-search-input", dom.modalRoot)?.focus(), 80);
  }

  function selectRoomChannel(channelId) {
    const room = currentRoom();
    const channel = roomChannel(room, channelId);
    if (!room || !channel) return;
    if (runtime.activeRoomChannel !== channel.id) {
      runtime.roomReply = null;
      runtime.roomEditId = "";
      if (dom.roomInput) dom.roomInput.value = "";
    }
    runtime.activeRoomChannel = channel.id;
    if (channel.type === "text") {
      clearRoomChannelUnread(room, channel.id);
      updateBadges();
    }
    renderRoom();
    if (channel.type === "voice") requestRoomVoicePresence(room);
    saveStateSoon();
  }

  function broadcastRoomChat(room, channelId, message, exceptPeerId = "") {
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id || member.id === exceptPeerId) continue;
      try {
        sendGroupPayload(member.id, { kind: "room-chat", roomId: room.id, channelId, message, at: now() });
      } catch { /* offline members will catch up from the owner snapshot */ }
    }
  }

  function roomSlowmodeRemaining(room, channel, memberId) {
    if (!room || !channel?.slowmode || roomMemberCanModerate(room, memberId)) return 0;
    const list = roomChannelMessages(room, channel.id);
    const last = [...list].reverse().find((message) => message.from === memberId && !message.bot);
    if (!last) return 0;
    const remaining = channel.slowmode * 1000 - (now() - last.at);
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  }

  async function sendRoomChatMessage(roomId, channelId, text, attachments = []) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || channel?.type !== "text") return;
    if (!runtime.roomEditId) {
      const slow = roomSlowmodeRemaining(room, channel, state.identity.id);
      if (slow) {
        toast(`Медленный режим: подождите ${slow} с`, "info");
        return;
      }
    }
    const content = cleanText(text, 4000, "");
    if (runtime.roomEditId) {
      const found = findRoomMessage(room, runtime.roomEditId);
      if (found && found.channelId === channelId && found.message.from === state.identity.id && content) {
        let editEnvelope = null;
        if (room.e2eeEnabled !== false) {
          if (room.ownerId === state.identity.id) await ensureOwnRoomKey(room);
          else await adoptRoomKey(room);
          const api = e2eeApi();
          if (room.e2eeKey && api && runtime.e2eeIdentity) {
            try {
              editEnvelope = await api.encryptRoomText({ roomKey: room.e2eeKey, roomId: room.id, from: state.identity.id, text: content });
            } catch (error) {
              toast(`Не удалось зашифровать изменение: ${error?.code || error?.message || error}`, "error");
              return;
            }
          }
          if (!editEnvelope) {
            toast("Изменение не отправлено: ключ шифрования комнаты не получен", "error");
            return;
          }
        }
        const patch = { text: content, editedAt: now(), e2ee: editEnvelope, encrypted: Boolean(editEnvelope) };
        applyRoomMessagePatch(room, channelId, found.message.id, patch);
        broadcastRoomUpdate(room, channelId, found.message.id, { ...patch, text: editEnvelope ? "" : content });
        runtime.roomEditId = "";
        if (dom.roomInput) dom.roomInput.placeholder = "Написать в канал...";
        renderRoom();
        return;
      }
      runtime.roomEditId = "";
      if (dom.roomInput) dom.roomInput.placeholder = "Написать в канал...";
      if (!content) {
        renderRoom();
        return;
      }
    }
    if (!content && !attachments.length) return;
    let e2eeEnvelope = null;
    if (room.e2eeEnabled !== false && content) {
      if (room.ownerId === state.identity.id) await ensureOwnRoomKey(room);
      else await adoptRoomKey(room);
      const api = e2eeApi();
      if (room.e2eeKey && api && runtime.e2eeIdentity) {
        try {
          e2eeEnvelope = await api.encryptRoomText({
            roomKey: room.e2eeKey,
            roomId: room.id,
            from: state.identity.id,
            text: content,
          });
        } catch (error) {
          toast(`Не удалось зашифровать сообщение: ${error?.code || error?.message || error}`, "error");
          return;
        }
      }
      if (!e2eeEnvelope) {
        toast("Сообщение не отправлено: ключ шифрования комнаты ещё не получен", "error");
        return;
      }
    }
    const message = {
      id: uid("rmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: content,
      sticker: "",
      attachments,
      bot: false,
      auto: false,
      reactions: {},
      replyTo: runtime.roomReply ? { ...runtime.roomReply } : null,
      editedAt: 0,
      deleted: false,
      pinned: false,
      pinnedAt: 0,
      e2ee: e2eeEnvelope,
      encrypted: Boolean(e2eeEnvelope),
      at: now(),
    };
    runtime.roomReply = null;
    const messages = roomChannelMessages(room, channelId);
    messages.push(message);
    room.channelMessages[channelId] = messages.slice(-200);
    room.lastAt = now();
    saveGroup(room);
    renderRoom();
    broadcastRoomChat(room, channelId, roomWireMessage(message));
    maybeRoomBotReply(room, channelId, message);
  }

  function sendRoomStickerMessage(roomId, channelId, sticker) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || channel?.type !== "text" || !sticker) return;
    const slow = roomSlowmodeRemaining(room, channel, state.identity.id);
    if (slow) {
      toast(`Медленный режим: подождите ${slow} с`, "info");
      return;
    }
    const message = {
      id: uid("rmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: sticker.emoji,
      sticker: sticker.id,
      attachments: [],
      bot: false,
      auto: false,
      reactions: {},
      replyTo: runtime.roomReply ? { ...runtime.roomReply } : null,
      editedAt: 0,
      deleted: false,
      pinned: false,
      pinnedAt: 0,
      at: now(),
    };
    runtime.roomReply = null;
    runtime.roomEditId = "";
    const messages = roomChannelMessages(room, channelId);
    messages.push(message);
    room.channelMessages[channelId] = messages.slice(-200);
    room.lastAt = now();
    saveGroup(room);
    renderRoom();
    broadcastRoomChat(room, channelId, message);
    maybeRoomBotReply(room, channelId, message);
  }

  function maybeRoomBotReply(room, channelId, message) {
    if (!room || room.ownerId !== state.identity.id || !message || message.bot) return;
    const botId = room.channelBots?.[channelId];
    if (!botId) return;
    const key = `${room.id}:${channelId}`;
    if (now() - (runtime.roomBotAt.get(key) || 0) < 2200) return;
    runtime.roomBotAt.set(key, now());
    const bot = botById(botId);
    if (!bot || !bot.enabled) return;
    const token = uid("room-bot-");
    runtime.roomBotTokens.set(key, token);
    setTimeout(() => {
      void (async () => {
        const initialRoom = roomById(room.id);
        if (!initialRoom) {
          if (runtime.roomBotTokens.get(key) === token) runtime.roomBotTokens.delete(key);
          return;
        }
        let reply = "";
        if (bot.kind === "assistant") {
          try {
            const channel = roomChannel(initialRoom, channelId);
            reply = await requestSocialAgent({
              scope: `room:${initialRoom.id}:${channelId}`,
              message: message.text,
              context: `Комната «${initialRoom.name}», канал #${channel?.name || "general"}. Участник: ${message.fromName || "участник"}.`,
              history: roomAgentHistory(initialRoom, channelId, message.text),
            });
            renderProfileAgentStatus();
          } catch {
            reply = "";
          }
        }
        if (!reply) reply = botReplyText(bot, message.text, { name: message.fromName });
        if (runtime.roomBotTokens.get(key) !== token) return;
        runtime.roomBotTokens.delete(key);
        if (!reply) return;
        const freshRoom = roomById(room.id);
        if (!freshRoom) return;
        const botMessage = {
          id: uid("rmsg-"),
          from: botPeerId(bot),
          fromName: bot.name,
          text: reply,
          sticker: "",
          attachments: [],
          bot: true,
          auto: true,
          at: now(),
        };
        const messages = roomChannelMessages(freshRoom, channelId);
        messages.push(botMessage);
        freshRoom.channelMessages[channelId] = messages.slice(-200);
        freshRoom.lastAt = now();
        saveGroup(freshRoom);
        broadcastRoomChat(freshRoom, channelId, botMessage);
        if (runtime.page === "messages" && runtime.activeRoom === freshRoom.id && runtime.activeRoomChannel === channelId) renderRoom();
        else renderRoomConversations();
      })();
    }, 650);
  }

  function openRoomBotsDialog(roomId) {
    const room = roomById(roomId);
    if (!room || room.ownerId !== state.identity.id) return;
    const textChannels = room.channels.filter((channel) => channel.type === "text");
    openModal({
      title: "Боты комнаты",
      subtitle: "Выберите автоответчика для текстовых каналов. Отвечает владелец комнаты.",
      icon: "fa-robot",
      body: `<div class="dc-group-create-form">
        ${textChannels.map((channel) => `<label># ${escapeHtml(channel.name)}
          <select data-room-bot-channel="${escapeAttr(channel.id)}">
            <option value="">Без бота</option>
            ${state.bots.map((bot) => `<option value="${escapeAttr(bot.id)}" ${room.channelBots?.[channel.id] === bot.id ? "selected" : ""}>${escapeHtml(bot.emoji)} ${escapeHtml(bot.name)} · ${escapeHtml(botKindLabel(bot.kind))}</option>`).join("")}
          </select>
        </label>`).join("")}
      </div>
      <p class="dc-muted">Бот отвечает на сообщения в канале и виден всем участникам. Пока владелец офлайн, бот не работает.</p>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            const freshRoom = roomById(roomId);
            if (!freshRoom) return;
            freshRoom.channelBots = {};
            $$("[data-room-bot-channel]", dom.modalRoot).forEach((select) => {
              if (select.value) freshRoom.channelBots[select.dataset.roomBotChannel] = select.value;
            });
            saveGroup(freshRoom);
            broadcastGroupState(freshRoom);
            closeModal();
            renderRoom();
            toast("Боты комнаты обновлены", "success");
          },
        },
      ],
    });
  }

  async function sendRoomChatFiles(roomId, channelId, files) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || channel?.type !== "text") return;
    const slow = roomSlowmodeRemaining(room, channel, state.identity.id);
    if (slow) {
      toast(`Медленный режим: подождите ${slow} с`, "info");
      return;
    }
    const attachments = [];
    const uploads = [];
    for (const file of files) {
      if (!file || !file.size) continue;
      if (file.size > 64 * 1024 * 1024) {
        toast("Файл больше 64 МБ", "error");
        continue;
      }
      if (attachments.length >= 10) {
        toast("Можно прикрепить не больше 10 файлов", "info");
        break;
      }
      const attachment = {
        id: uid("rmedia-"),
        name: cleanText(file.name, 160, "Файл"),
        mime: cleanText(file.type || "application/octet-stream", 120, "application/octet-stream"),
        size: Number(file.size) || 0,
        kind: fileKind(file.type, file.name),
        authorId: state.identity.id,
        authorName: state.identity.name,
        at: now(),
      };
      try {
        await putFileBlob(attachment.id, file);
        attachments.push(attachment);
        uploads.push({ attachment, file });
      } catch (error) {
        toast(`Не удалось прикрепить файл: ${error.message || error}`, "error");
      }
    }
    if (!attachments.length) return;
    const message = {
      id: uid("rmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: "",
      sticker: "",
      attachments,
      bot: false,
      auto: false,
      reactions: {},
      replyTo: runtime.roomReply ? { ...runtime.roomReply } : null,
      editedAt: 0,
      deleted: false,
      pinned: false,
      pinnedAt: 0,
      e2ee: null,
      encrypted: false,
      at: now(),
    };
    runtime.roomReply = null;
    runtime.roomEditId = "";
    const messages = roomChannelMessages(room, channelId);
    messages.push(message);
    room.channelMessages[channelId] = messages.slice(-200);
    room.lastAt = now();
    saveGroup(room);
    renderRoom();
    broadcastRoomChat(room, channelId, message);
    if (room.ownerId !== state.identity.id) {
      for (const upload of uploads) {
        void sendGroupMediaUpload(room, "", upload.attachment, upload.file, "", message.id, channelId);
      }
    }
  }

  async function receiveRoomChat(payload, fromId) {
    const room = roomById(cleanText(payload.roomId, 100, ""));
    const channel = roomChannel(room, cleanText(payload.channelId, 100, ""));
    if (!room || channel?.type !== "text") return;
    const source = payload.message;
    if (!source || typeof source.text !== "string") return;
    if (fromId === state.identity.id) return;
    if (!room.members[fromId]) return;
    const relayedAuthorId = fromId === room.ownerId && source.from && room.members[source.from] ? source.from : "";
    const authorId = relayedAuthorId || fromId;
    const fromBot = fromId === room.ownerId && source.bot === true;
    const botId = fromBot ? cleanText(String(source.from || "").replace(/^bot:/, ""), 100, "") : "";
    const author = authorId ? room.members[authorId] : null;
    if (!fromBot && !author) return;
    const authorBot = fromBot && botId ? botById(botId) : null;
    let text = source.e2ee ? "" : cleanText(source.text, 4000, "");
    if (source.e2ee && room.e2eeEnabled !== false) {
      if (!room.e2eeKey) await adoptRoomKey(room);
      const api = e2eeApi();
      if (room.e2eeKey && api) {
        try {
          const result = await api.decryptRoomText({
            roomKey: room.e2eeKey,
            envelope: source.e2ee,
            roomId: room.id,
            expectedFrom: authorId,
          });
          text = result?.text || "";
        } catch {
          text = "Зашифрованное сообщение — не удалось расшифровать";
        }
      }
    }
    const message = {
      id: cleanText(source.id, 100, uid("rmsg-")),
      from: fromBot ? `bot:${botId || "unknown"}` : authorId,
      fromName: fromBot
        ? (authorBot?.name || cleanText(source.fromName, 48, "Бот"))
        : (contactById(authorId)?.name || author?.name || "Участник"),
      text,
      sticker: stickerById(source.sticker)?.id || "",
      attachments: Array.isArray(source.attachments)
        ? source.attachments.map(normalizeGroupMedia).filter(Boolean).slice(0, 10)
        : [],
      bot: fromBot,
      auto: fromBot && source.auto === true,
      editedAt: 0,
      deleted: false,
      pinned: false,
      pinnedAt: 0,
      reactions: {},
      replyTo: source.replyTo && typeof source.replyTo === "object"
        ? {
            id: cleanText(source.replyTo.id, 100, ""),
            authorName: cleanText(source.replyTo.authorName, 48, ""),
            text: cleanText(source.replyTo.text, 300, ""),
          }
        : null,
      e2ee: source.e2ee && typeof source.e2ee === "object" ? source.e2ee : null,
      encrypted: Boolean(source.e2ee),
      at: Math.min(now() + 60000, Math.max(now() - 7 * 86400000, Number(source.at) || now())),
    };
    const messages = roomChannelMessages(room, channel.id);
    if (messages.some((item) => item.id === message.id)) return;
    messages.push(message);
    room.channelMessages[channel.id] = messages.slice(-200);
    room.lastAt = Math.max(room.lastAt || 0, message.at);
    const viewing = runtime.page === "messages" && runtime.activeRoom === room.id && runtime.activeRoomChannel === channel.id;
    if (!viewing) {
      if (!room.channelUnread || typeof room.channelUnread !== "object") room.channelUnread = {};
      room.channelUnread[channel.id] = clamp((Number(room.channelUnread[channel.id]) || 0) + 1, 0, 9999);
      room.unread = Object.values(room.channelUnread).reduce((total, count) => total + (Number(count) || 0), 0);
    }
    saveGroup(room);
    if (room.ownerId === state.identity.id) {
      broadcastRoomChat(room, channel.id, roomWireMessage(message), fromId);
    }
    if (viewing) renderRoom();
    else {
      renderRoomConversations();
      updateBadges();
    }
    if (!message.bot) maybeRoomBotReply(room, channel.id, message);
  }

  function roomVoicePresence(room, channelId) {
    if (!room.voicePresence || typeof room.voicePresence !== "object") room.voicePresence = {};
    if (!room.voicePresence[channelId] || typeof room.voicePresence[channelId] !== "object") room.voicePresence[channelId] = {};
    return room.voicePresence[channelId];
  }

  function requestRoomVoicePresence(room) {
    if (!room || room.type !== "room") return;
    if (now() - (runtime.roomPresenceAt || 0) < 2500) return;
    runtime.roomPresenceAt = now();
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      sendGroupCallPayload(member.id, {
        kind: "gcall-room-presence-request",
        roomId: room.id,
        groupId: room.id,
        at: now(),
      });
    }
  }

  function receiveRoomVoicePresenceRequest(payload, fromId) {
    const room = roomById(cleanText(payload.roomId || payload.groupId, 100, ""));
    if (!room || !room.members[fromId]) return;
    const presence = {};
    if (room.ownerId === state.identity.id) {
      /* The owner sees every join/leave, so it has the freshest map. */
      for (const [channelId, entries] of Object.entries(room.voicePresence || {})) {
        if (!roomChannel(room, channelId) || !entries || typeof entries !== "object") continue;
        for (const entry of Object.values(entries)) {
          const id = cleanText(entry?.id, 100, "");
          if (!id || !room.members[id]) continue;
          if (!presence[channelId]) presence[channelId] = {};
          presence[channelId][id] = {
            id,
            name: cleanText(entry.name, 48, room.members[id].name || "Участник"),
            joinedAt: Number(entry.joinedAt) || now(),
            muted: entry.muted === true,
            video: entry.video === true,
          };
        }
      }
    } else if (runtime.gcall?.roomId === room.id) {
      presence[runtime.gcall.channelId] = {
        [state.identity.id]: {
          id: state.identity.id,
          name: state.identity.name,
          joinedAt: runtime.gcall.startedAt || now(),
          muted: runtime.gcall.muted === true,
          video: runtime.gcall.video === true && runtime.gcall.camOff !== true,
        },
      };
    }
    if (!Object.keys(presence).length) return;
    sendGroupCallPayload(fromId, {
      kind: "gcall-room-presence",
      roomId: room.id,
      groupId: room.id,
      presence,
      at: now(),
    });
  }

  function broadcastRoomVoicePresence(room, call) {
    if (!room || !call?.roomId || call.roomId !== room.id) return;
    const entry = {
      id: state.identity.id,
      name: state.identity.name,
      joinedAt: call.startedAt || now(),
      muted: call.muted === true,
      video: call.video === true && call.camOff !== true,
    };
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      sendGroupCallPayload(member.id, {
        kind: "gcall-room-presence",
        roomId: room.id,
        groupId: room.id,
        presence: { [call.channelId]: { [state.identity.id]: entry } },
        at: now(),
      });
    }
  }

  function receiveRoomVoicePresence(payload, fromId) {
    const room = roomById(cleanText(payload.roomId || payload.groupId, 100, ""));
    if (!room || !room.members[fromId]) return;
    const source = payload.presence;
    if (!source || typeof source !== "object") return;
    let changed = false;
    for (const [channelId, entries] of Object.entries(source)) {
      const channel = roomChannel(room, channelId);
      if (!channel || channel.type !== "voice" || !entries || typeof entries !== "object") continue;
      const target = roomVoicePresence(room, channel.id);
      for (const entry of Object.values(entries)) {
        const id = cleanText(entry?.id, 100, "");
        if (!id || !room.members[id]) continue;
        if (fromId !== room.ownerId && id !== fromId) continue;
        target[id] = {
          id,
          name: cleanText(entry.name, 48, room.members[id].name || "Участник"),
          joinedAt: Number(entry.joinedAt) || now(),
          muted: entry.muted === true,
          video: entry.video === true,
        };
        changed = true;
      }
    }
    if (!changed) return;
    saveGroup(room);
    if (runtime.activeRoom === room.id) renderRoom();
  }

  function renderRoomVoiceChannel(room, channel) {
    if (!dom.roomVoicePanel) return;
    const call = runtime.gcall;
    if (call?.roomId === room.id && call?.channelId === channel.id) {
      renderRoomVoiceStage(call);
      return;
    }
    const presence = Object.values(roomVoicePresence(room, channel.id));
    const otherCall = runtime.gcall?.roomId === room.id ? runtime.gcall : null;
    dom.roomVoicePanel.innerHTML = `
      <div class="dc-room-voice-hero">
        <i class="fas fa-volume-high"></i>
        <h3>${escapeHtml(channel.name)}</h3>
        <p>${escapeHtml(channel.topic || "Голосовой канал комнаты")}</p>
        <div class="dc-room-voice-join">
          ${otherCall ? `<button type="button" class="btn btn-secondary" data-room-voice-leave>Сначала выйти из «${escapeHtml(roomChannel(room, otherCall.channelId)?.name || "голосового")}»</button>` : `
            <button type="button" class="btn btn-primary" data-room-voice-join="audio"><i class="fas fa-microphone"></i> Войти голосом</button>
            <button type="button" class="btn btn-secondary" data-room-voice-join="video"><i class="fas fa-video"></i> Войти с видео</button>`}
        </div>
        <p class="dc-room-voice-note">Звук и видео идут напрямую между участниками. Сигнализация может проходить через владельца комнаты.</p>
      </div>
      ${presence.length ? `<div class="dc-room-voice-stage">${presence.map((member) => {
        const profile = roomMemberProfile(room, member.id);
        return `<div class="dc-room-voice-tile">
          ${avatarMarkup(profile)}
          <b>${escapeHtml(member.name || profile.name)}</b>
          <small>${member.video ? "видео" : "голос"}${member.muted ? " · микрофон выкл" : ""}</small>
        </div>`;
      }).join("")}</div>` : `<div class="dc-room-msg-empty"><i class="fas fa-headphones"></i><b>В канале пока тихо</b><span>Войдите первым и пригласите друзей.</span></div>`}
    `;
  }

  function renderRoomVoiceStage(call) {
    if (!dom.roomVoicePanel) return;
    const room = roomById(call.roomId);
    if (!room) return;
    const participants = [...call.participants.entries()];
    const tiles = participants.map(([peerId, name]) => {
      const profile = roomMemberProfile(room, peerId);
      const peer = call.peers.get(peerId);
      const isSelf = peerId === state.identity.id;
      const stream = isSelf ? call.localStream : peer?.remoteStream;
      const hasVideo = Boolean(stream?.getVideoTracks?.().length) && (!isSelf || !call.camOff);
      const muted = isSelf ? call.muted : false;
      return `<div class="dc-room-voice-tile ${isSelf ? "local" : ""}">
        ${hasVideo ? `<video data-room-voice-video="${escapeAttr(peerId)}" autoplay playsinline ${isSelf ? "muted" : ""}></video>` : avatarMarkup(profile, "dc-avatar-lg")}
        ${!hasVideo && !isSelf ? `<audio data-room-voice-audio="${escapeAttr(peerId)}" autoplay></audio>` : ""}
        <div class="dc-room-voice-overlay"><b>${escapeHtml(name)}${isSelf ? " (вы)" : ""}</b><i class="fas ${muted ? "fa-microphone-slash" : "fa-microphone"}"></i></div>
      </div>`;
    }).join("");
    dom.roomVoicePanel.innerHTML = `
      <div class="dc-room-voice-hero">
        <i class="fas fa-volume-high"></i>
        <h3>${escapeHtml(roomChannel(room, call.channelId)?.name || "Голосовой канал")}</h3>
        <p>${participants.length} участн. · ${call.video ? "видео включено" : "голосовая комната"}</p>
      </div>
      <div class="dc-room-voice-stage">${tiles}</div>
      <div class="dc-room-voice-controls">
        <button type="button" class="dc-call-control ${call.muted ? "off" : ""}" data-room-voice-action="mic" title="Микрофон"><i class="fas ${call.muted ? "fa-microphone-slash" : "fa-microphone"}"></i></button>
        ${call.video ? `<button type="button" class="dc-call-control ${call.camOff ? "off" : ""}" data-room-voice-action="cam" title="Камера"><i class="fas ${call.camOff ? "fa-video-slash" : "fa-video"}"></i></button>` : ""}
        <button type="button" class="dc-call-control danger" data-room-voice-action="leave" title="Выйти"><i class="fas fa-phone-slash"></i></button>
      </div>
      <p class="dc-room-voice-note">Голосовой канал активен. Можно перейти в текстовый канал — звонок останется.</p>
    `;
    for (const [peerId, peer] of call.peers.entries()) {
      const video = [...dom.roomVoicePanel.querySelectorAll("[data-room-voice-video]")].find((element) => element.dataset.roomVoiceVideo === peerId);
      if (video && peer.remoteStream) video.srcObject = peer.remoteStream;
      const hasVideo = Boolean(peer.remoteStream?.getVideoTracks?.().length);
      const audio = [...dom.roomVoicePanel.querySelectorAll("[data-room-voice-audio]")].find((element) => element.dataset.roomVoiceAudio === peerId);
      if (audio && peer.remoteStream) audio.srcObject = peer.remoteStream;
      if (peer.audio) peer.audio.muted = hasVideo;
    }
    const localVideo = [...dom.roomVoicePanel.querySelectorAll("[data-room-voice-video]")].find((element) => element.dataset.roomVoiceVideo === state.identity.id);
    if (localVideo && call.localStream) localVideo.srcObject = call.localStream;
  }

  async function joinRoomVoice(roomId, channelId, withVideo = false) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || channel?.type !== "voice") return;
    if (runtime.gcall) leaveGroupCall(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Микрофон недоступен", "error");
      return;
    }
    let stream;
    try {
      stream = await getCallMedia(withVideo ? "video" : "audio");
    } catch (error) {
      toast(`Не удалось включить микрофон: ${error.message || error}`, "error");
      return;
    }
    const callId = `roomvoice:${room.id}:${channel.id}`;
    const call = {
      callId,
      groupId: room.id,
      roomId: room.id,
      channelId: channel.id,
      surface: "room",
      media: withVideo ? "video" : "audio",
      video: withVideo,
      role: "member",
      initiatorId: state.identity.id,
      participants: new Map([[state.identity.id, state.identity.name]]),
      peers: new Map(),
      localStream: stream,
      muted: false,
      camOff: !withVideo,
      startedAt: now(),
    };
    runtime.gcall = call;
    const presence = roomVoicePresence(room, channel.id);
    presence[state.identity.id] = { id: state.identity.id, name: state.identity.name, joinedAt: now(), muted: false, video: withVideo };
    saveGroup(room);
    if (runtime.activeRoom === room.id) {
      runtime.activeRoomChannel = channel.id;
      renderRoom();
    }
    for (const member of Object.values(room.members)) {
      if (member.id === state.identity.id) continue;
      sendGroupCallPayload(member.id, {
        kind: "gcall-room-join",
        callId,
        groupId: room.id,
        roomId: room.id,
        channelId: channel.id,
        media: call.media,
        video: withVideo,
        fromName: state.identity.name,
        at: now(),
      });
    }
    toast(`Вы вошли в «${channel.name}»`, "success");
  }

  function leaveRoomVoice(notify = true) {
    const call = runtime.gcall;
    if (!call?.roomId) return;
    const room = roomById(call.roomId);
    if (room) {
      const presence = roomVoicePresence(room, call.channelId);
      delete presence[state.identity.id];
      saveGroup(room);
      if (notify) {
        for (const member of Object.values(room.members)) {
          if (member.id === state.identity.id) continue;
          sendGroupCallPayload(member.id, {
            kind: "gcall-room-leave",
            callId: call.callId,
            groupId: room.id,
            roomId: room.id,
            channelId: call.channelId,
            at: now(),
          });
        }
      }
      if (runtime.activeRoom === room.id) renderRoom();
    }
    for (const peerId of [...call.peers.keys()]) removeGroupCallPeer(call, peerId);
    try {
      for (const audio of document.querySelectorAll("#gcall-audio audio")) audio.remove();
      const audioRoot = document.getElementById("gcall-audio");
      if (audioRoot) audioRoot.replaceChildren();
    } catch { /* ignore */ }
    try { call.localStream?.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
    stopTestMedia();
    runtime.gcall = null;
    if (room && runtime.activeRoom === room.id) renderRoom();
    toast("Вы вышли из голосового канала", "info");
  }

  function receiveRoomVoiceJoin(payload, fromId) {
    const room = roomById(cleanText(payload.roomId || payload.groupId, 100, ""));
    const channel = roomChannel(room, cleanText(payload.channelId, 100, ""));
    if (!room || channel?.type !== "voice" || !room.members[fromId]) return;
    const presence = roomVoicePresence(room, channel.id);
    presence[fromId] = {
      id: fromId,
      name: contactById(fromId)?.name || cleanText(payload.fromName, 48, "Участник"),
      joinedAt: now(),
      muted: false,
      video: payload.video === true,
    };
    saveGroup(room);
    if (runtime.activeRoom === room.id) renderRoom();
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId || call.roomId !== room.id || call.channelId !== channel.id) return;
    const name = presence[fromId].name;
    call.participants.set(fromId, name);
    sendGroupCallPayload(fromId, {
      kind: "gcall-peer",
      callId: call.callId,
      groupId: room.id,
      peerId: state.identity.id,
      peerName: state.identity.name,
      at: now(),
    });
    void connectGroupCallPeer(call, fromId, name, state.identity.id < fromId);
    renderRoomVoiceStage(call);
  }

  function receiveRoomVoiceLeave(payload, fromId) {
    const room = roomById(cleanText(payload.roomId || payload.groupId, 100, ""));
    const channel = roomChannel(room, cleanText(payload.channelId, 100, ""));
    if (!room || !channel) return;
    const presence = roomVoicePresence(room, channel.id);
    delete presence[fromId];
    saveGroup(room);
    const call = runtime.gcall;
    if (call?.roomId === room.id && call.channelId === channel.id) {
      removeGroupCallPeer(call, fromId);
    }
    if (runtime.activeRoom === room.id) renderRoom();
  }

  function createRoom(name, description, color, isPublic) {
    const cleanName = cleanText(name, 64, "");
    if (!cleanName) {
      toast("Введите название комнаты", "error");
      return null;
    }
    const id = uid("room-");
    const room = normalizeGroup({
      id,
      type: "room",
      name: cleanName,
      description: cleanText(description, 400, ""),
      color: safeColor(color, "#7aa2ff"),
      ownerId: state.identity.id,
      ownerName: state.identity.name,
      inviteCode: uid().slice(0, 16),
      public: isPublic === true,
      channels: defaultRoomChannels(),
      channelMessages: {},
      channelBots: {},
      channelUnread: {},
      voicePresence: {},
      members: { [state.identity.id]: { id: state.identity.id, name: state.identity.name, role: "owner", joinedAt: now() } },
      createdAt: now(),
      updatedAt: now(),
      pendingInvite: null,
    });
    if (!room) return null;
    state.groups[room.id] = room;
    void ensureOwnRoomKey(room);
    saveStateSoon();
    switchPage("messages");
    openRoom(room.id);
    announcePublicGroup(room);
    toast("Комната создана", "success");
    return room;
  }

  function openCreateRoomDialog() {
    openModal({
      title: "Новая комната",
      subtitle: "Discord-подобное пространство: текстовые и голосовые каналы.",
      icon: "fa-door-open",
      body: `<div class="dc-group-create-form">
        <label>Название<input id="room-create-name" type="text" maxlength="64" placeholder="Например, Ночной клуб" /></label>
        <label>Описание<textarea id="room-create-description" rows="3" maxlength="400" placeholder="О чём комната"></textarea></label>
        <label>Цвет<input id="room-create-color" type="color" value="#7aa2ff" /></label>
        <label class="dc-toggle-row"><input id="room-create-public" type="checkbox" /><span>Публичная комната — видна в каталоге друзей</span></label>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Создать",
          icon: "fa-plus",
          primary: true,
          onClick: () => {
            const name = $("#room-create-name")?.value || "";
            const description = $("#room-create-description")?.value || "";
            const color = $("#room-create-color")?.value || "#7aa2ff";
            const isPublic = $("#room-create-public")?.checked === true;
            const room = createRoom(name, description, color, isPublic);
            if (room) closeModal();
          },
        },
      ],
    });
  }

  function openCreateRoomChannelDialog(channelType = "text") {
    const room = currentRoom();
    if (!room || !roomCanManage(room)) return;
    const type = channelType === "voice" ? "voice" : "text";
    openModal({
      title: type === "voice" ? "Новый голосовой канал" : "Новый текстовый канал",
      subtitle: "Каналы видны всем участникам комнаты.",
      icon: type === "voice" ? "fa-volume-high" : "fa-hashtag",
      body: `<div class="dc-group-create-form">
        <label>Название<input id="room-channel-name" type="text" maxlength="40" placeholder="${type === "voice" ? "Например, gaming" : "Например, общий"}" /></label>
        <label>Описание<input id="room-channel-create-topic" type="text" maxlength="200" placeholder="Короткое описание" /></label>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Создать",
          icon: "fa-plus",
          primary: true,
          onClick: () => {
            const name = cleanText($("#room-channel-name")?.value || "", 40, "").toLowerCase().replace(/\s+/g, "-");
            if (!name) {
              toast("Введите название канала", "error");
              return;
            }
            if (room.channels.some((channel) => channel.name === name)) {
              toast("Такой канал уже есть", "error");
              return;
            }
            const channel = { id: uid("channel-"), name, type, topic: cleanText($("#room-channel-create-topic")?.value || "", 200, ""), slowmode: 0, createdAt: now() };
            room.channels.push(channel);
            room.channelMessages[channel.id] = [];
            room.updatedAt = now();
            saveGroup(room);
            broadcastGroupState(room);
            runtime.activeRoomChannel = channel.id;
            closeModal();
            renderRoom();
          },
        },
      ],
    });
  }

  function openRoomChannelSettings(roomId, channelId) {
    const room = roomById(roomId);
    const channel = roomChannel(room, channelId);
    if (!room || !channel || !roomCanManage(room)) return;
    const sameType = room.channels.filter((item) => item.type === channel.type);
    openModal({
      title: channel.type === "voice" ? "Голосовой канал" : "Текстовый канал",
      subtitle: `#${channel.name}`,
      icon: channel.type === "voice" ? "fa-volume-high" : "fa-hashtag",
      body: `<div class="dc-group-create-form">
        <label>Название<input id="room-channel-edit-name" type="text" maxlength="40" value="${escapeAttr(channel.name)}" /></label>
        <label>Описание<input id="room-channel-edit-topic" type="text" maxlength="200" value="${escapeAttr(channel.topic)}" /></label>
        <label>Медленный режим, секунд<input id="room-channel-slowmode" type="number" min="0" max="300" value="${Number(channel.slowmode) || 0}" /></label>
        <div class="dc-room-channel-order">
          <button type="button" class="btn btn-secondary btn-sm" data-room-channel-move="-1"><i class="fas fa-arrow-up"></i> Выше</button>
          <button type="button" class="btn btn-secondary btn-sm" data-room-channel-move="1"><i class="fas fa-arrow-down"></i> Ниже</button>
          <span class="dc-muted">Порядок каналов в комнате</span>
        </div>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        ...(sameType.length > 1 ? [{
          label: "Удалить",
          icon: "fa-trash",
          danger: true,
          onClick: () => {
            const freshRoom = roomById(roomId);
            if (!freshRoom) return;
            if (runtime.gcall?.roomId === freshRoom.id && runtime.gcall.channelId === channelId) leaveRoomVoice(true);
            freshRoom.channels = freshRoom.channels.filter((item) => item.id !== channelId);
            delete freshRoom.channelMessages?.[channelId];
            delete freshRoom.channelBots?.[channelId];
            delete freshRoom.channelUnread?.[channelId];
            freshRoom.unread = Object.values(freshRoom.channelUnread || {}).reduce((total, count) => total + (Number(count) || 0), 0);
            if (runtime.activeRoomChannel === channelId) {
              runtime.activeRoomChannel = roomTextChannel(freshRoom)?.id || freshRoom.channels[0]?.id || "";
            }
            saveGroup(freshRoom);
            broadcastGroupState(freshRoom);
            closeModal();
            renderRoom();
            toast("Канал удалён", "success");
          },
        }] : []),
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            const name = cleanText($("#room-channel-edit-name")?.value || "", 40, "").toLowerCase().replace(/\s+/g, "-");
            if (!name) {
              toast("Введите название канала", "error");
              return;
            }
            channel.name = name;
            channel.topic = cleanText($("#room-channel-edit-topic")?.value || "", 200, "");
            channel.slowmode = clamp(Math.round(Number($("#room-channel-slowmode")?.value) || 0), 0, 300);
            saveGroup(room);
            broadcastGroupState(room);
            closeModal();
            renderRoom();
            toast("Канал обновлён", "success");
          },
        },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const move = event.target.closest("[data-room-channel-move]");
      if (!move) return;
      const step = Number(move.dataset.roomChannelMove) || 0;
      const freshRoom = roomById(roomId);
      const target = roomChannel(freshRoom, channelId);
      if (!freshRoom || !target || !step) return;
      const sameType = freshRoom.channels.filter((item) => item.type === target.type);
      const index = sameType.findIndex((item) => item.id === target.id);
      const swap = sameType[index + step];
      if (!swap) {
        toast("Канал уже на краю списка", "info");
        return;
      }
      const first = freshRoom.channels.indexOf(target);
      const second = freshRoom.channels.indexOf(swap);
      [freshRoom.channels[first], freshRoom.channels[second]] = [freshRoom.channels[second], freshRoom.channels[first]];
      saveGroup(freshRoom);
      broadcastGroupState(freshRoom);
      renderRoom();
      closeModal();
      openRoomChannelSettings(roomId, channelId);
    });
  }

  function openRoomInviteDialog(roomId) {
    const room = roomById(roomId);
    if (!room) return;
    const friends = directContacts().filter((contact) => !room.members[contact.id]);
    openModal({
      title: `Пригласить в «${room.name}»`,
      subtitle: "Друзья получат приглашение в комнату с текстовыми и голосовыми каналами.",
      icon: "fa-user-plus",
      body: `<div class="dc-group-invite-list">
        ${friends.length ? friends.map((contact) => {
          const pending = hasPendingGroupInvite(room.id, contact.id);
          return `<div class="dc-group-invite-friend">
          ${avatarMarkup(contact)}
          <div class="dc-group-invite-friend-main"><b>${escapeHtml(contact.name)}</b><small>${pending ? "ожидает подключения" : isOnline(contact) ? "в сети" : "офлайн"}</small></div>
          <button type="button" class="btn btn-secondary" data-room-invite-friend="${escapeAttr(contact.id)}" ${pending ? "disabled" : ""}><i class="fas ${pending ? "fa-clock" : "fa-paper-plane"}"></i> ${pending ? "Ожидает" : "Пригласить"}</button>
        </div>`;
        }).join("") : `<p class="dc-muted">Все прямые друзья уже в комнате.</p>`}
      </div>
      <label class="dc-field-block"><span>Код приглашения</span><textarea id="room-invite-code" class="dc-group-code" rows="3" readonly>${escapeHtml(groupInviteCode(room))}</textarea></label>`,
      actions: [
        { label: "Скопировать код", icon: "fa-copy", onClick: () => { void copyText(groupInviteCode(room)).then((ok) => toast(ok ? "Код скопирован" : "Не удалось скопировать", ok ? "success" : "error")); } },
        { label: "Закрыть", onClick: () => closeModal() },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-room-invite-friend]");
      if (!button) return;
      const sent = inviteToGroup(room.id, button.dataset.roomInviteFriend);
      button.disabled = true;
      button.innerHTML = sent
        ? `<i class="fas fa-check"></i> Отправлено`
        : `<i class="fas fa-clock"></i> Ожидает`;
    });
  }

  function openRoomSettingsDialog(roomId) {
    const room = roomById(roomId);
    if (!room || !roomCanManage(room)) return;
    openModal({
      title: "Настройки комнаты",
      subtitle: "Название, описание и доступ.",
      icon: "fa-gear",
      body: `<div class="dc-room-icon-row">
        ${groupAvatarMarkup(room, "dc-avatar-lg")}
        <div><b>Иконка комнаты</b><small>Квадратное изображение до 8 МБ.</small><button type="button" class="btn btn-secondary" id="room-settings-avatar-btn"><i class="fas fa-upload"></i> Загрузить</button><input type="file" id="room-settings-avatar-file" accept="image/*" hidden /></div>
      </div>
      <div class="dc-group-create-form">
        <label>Название<input id="room-settings-name" type="text" maxlength="64" value="${escapeAttr(room.name)}" /></label>
        <label>Описание<textarea id="room-settings-description" rows="3" maxlength="400">${escapeHtml(room.description)}</textarea></label>
        <label>Цвет<input id="room-settings-color" type="color" value="${escapeAttr(isHexColor(room.color) ? room.color : "#7aa2ff")}" /></label>
        <label class="dc-toggle-row"><input id="room-settings-public" type="checkbox" ${room.public ? "checked" : ""} /><span>Публичная комната — видна в каталоге друзей</span></label>
        <label class="dc-toggle-row"><input id="room-settings-e2ee" type="checkbox" ${room.e2eeEnabled !== false ? "checked" : ""} /><span>Сквозное шифрование сообщений комнаты</span></label>
      </div>`,
      actions: [
        { label: "Пригласить друзей", icon: "fa-user-plus", onClick: () => { closeModal(); openRoomInviteDialog(room.id); } },
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            const name = cleanText($("#room-settings-name")?.value || "", 64, "");
            if (!name) {
              toast("Введите название комнаты", "error");
              return;
            }
            room.name = name;
            room.description = cleanText($("#room-settings-description")?.value || "", 400, "");
            room.color = safeColor($("#room-settings-color")?.value || "", room.color);
            room.public = $("#room-settings-public")?.checked === true;
            room.e2eeEnabled = $("#room-settings-e2ee")?.checked !== false;
            saveGroup(room);
            broadcastGroupState(room);
            if (room.e2eeEnabled) void ensureOwnRoomKey(room).then(() => distributeRoomKey(room));
            announcePublicGroup(room);
            closeModal();
            renderRoom();
            toast("Настройки комнаты сохранены", "success");
          },
        },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      if (event.target.closest("#room-settings-avatar-btn")) $("#room-settings-avatar-file")?.click();
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("change", (event) => {
      if (event.target.id !== "room-settings-avatar-file") return;
      const file = event.target.files?.[0];
      if (file) {
        closeModal();
        void uploadGroupBranding(room.id, "avatar", file);
      }
    });
  }

  function renderChatFolders() {
    if (!dom.convFolders) return;
    dom.convFolders.innerHTML = state.chatFolders.map((folder) => `
      <button type="button" class="${runtime.convFilter === `folder:${folder.id}` ? "active" : ""}" data-conv-folder="${escapeAttr(folder.id)}">
        <i class="fas fa-folder"></i> ${escapeHtml(folder.name)}
        <span class="folder-delete" data-conv-folder-delete="${escapeAttr(folder.id)}" title="Удалить папку"><i class="fas fa-xmark"></i></span>
      </button>`).join("");
  }

  function createChatFolder() {
    openModal({
      title: "Новая папка",
      subtitle: "Сгруппируйте диалоги по темам.",
      icon: "fa-folder-plus",
      body: `<label class="dc-field-block"><span>Название папки</span><input id="chat-folder-name" type="text" maxlength="40" placeholder="Например, Игры" /></label>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Создать",
          icon: "fa-plus",
          primary: true,
          onClick: () => {
            const name = cleanText($("#chat-folder-name")?.value || "", 40, "");
            if (!name) {
              toast("Введите название папки", "info");
              return;
            }
            const folder = { id: uid("folder-"), name };
            state.chatFolders.push(folder);
            saveStateSoon();
            closeModal();
            runtime.convFilter = `folder:${folder.id}`;
            renderConversations();
            toast("Папка создана", "success");
          },
        },
      ],
    });
  }

  function moveConversationToFolder(peerId) {
    const meta = conversationMeta(peerId);
    openModal({
      title: "Переместить диалог",
      subtitle: "Выберите папку или оставьте диалог без папки.",
      icon: "fa-folder-tree",
      body: `<div class="dc-folder-picker">
        <button type="button" class="btn btn-secondary" data-conv-folder-pick=""><i class="fas fa-inbox"></i> Без папки</button>
        ${state.chatFolders.map((folder) => `<button type="button" class="btn btn-secondary ${meta.folder === folder.id ? "active" : ""}" data-conv-folder-pick="${escapeAttr(folder.id)}"><i class="fas fa-folder"></i> ${escapeHtml(folder.name)}</button>`).join("")}
      </div>`,
      actions: [{ label: "Закрыть", onClick: () => closeModal() }],
    });
    $$("[data-conv-folder-pick]", dom.modalRoot).forEach((button) => {
      button.addEventListener("click", () => {
        meta.folder = button.dataset.convFolderPick || "";
        saveStateSoon();
        closeModal();
        renderConversations();
      });
    });
  }

  function showConversationMenu(event, peerId) {
    event.preventDefault();
    closeChatMessageMenu();
    const contact = contactById(peerId) || state.conversations[peerId]?.peer;
    if (!contact) return;
    const meta = conversationMeta(peerId);
    const autoBot = meta.autoReply ? botById(meta.autoBotId) : null;
    openModal({
      title: contact.name,
      subtitle: "Действия с диалогом",
      icon: "fa-sliders",
      size: "sm",
      body: `
        <div class="dc-conversation-preview">
          ${avatarMarkup(contact, "dc-avatar-lg")}
          <div><b>${escapeHtml(contact.name)}</b><small>${escapeHtml(contact.status || (isOnline(contact) ? "в сети" : "не в сети"))}</small></div>
          ${autoBot ? `<span class="dc-pill"><i class="fas fa-robot"></i> ${escapeHtml(autoBot.name)}</span>` : ""}
        </div>
        <div class="dc-action-list">
          <button type="button" class="dc-action-item" data-conv-modal="open">
            <span class="dc-action-icon"><i class="fas fa-comment"></i></span>
            <span><b>Открыть диалог</b><small>Перейти к переписке</small></span>
          </button>
          <button type="button" class="dc-action-item" data-conv-modal="pin">
            <span class="dc-action-icon"><i class="fas fa-thumbtack"></i></span>
            <span><b>${meta.pinned ? "Открепить" : "Закрепить"}</b><small>${meta.pinned ? "Убрать из закреплённых" : "Показывать сверху списка"}</small></span>
          </button>
          <button type="button" class="dc-action-item" data-conv-modal="mute">
            <span class="dc-action-icon"><i class="fas fa-bell-slash"></i></span>
            <span><b>${meta.muted ? "Включить уведомления" : "Без звука"}</b><small>${meta.muted ? "Снова получать уведомления" : "Отключить уведомления"}</small></span>
          </button>
          <button type="button" class="dc-action-item" data-conv-modal="archive">
            <span class="dc-action-icon"><i class="fas fa-box-archive"></i></span>
            <span><b>${meta.archived ? "Вернуть из архива" : "В архив"}</b><small>${meta.archived ? "Показать в общем списке" : "Скрыть в архиве"}</small></span>
          </button>
          <button type="button" class="dc-action-item" data-conv-modal="folder">
            <span class="dc-action-icon"><i class="fas fa-folder-tree"></i></span>
            <span><b>Переместить в папку</b><small>${escapeHtml(state.chatFolders.find((folder) => folder.id === meta.folder)?.name || "Без папки")}</small></span>
          </button>
          <button type="button" class="dc-action-item" data-conv-modal="autobot">
            <span class="dc-action-icon"><i class="fas fa-robot"></i></span>
            <span><b>Автоответчик</b><small>${autoBot ? `Включён: ${escapeHtml(autoBot.name)}` : "Выбрать бота для ответов"}</small></span>
          </button>
          <button type="button" class="dc-action-item danger" data-conv-modal="clear">
            <span class="dc-action-icon"><i class="fas fa-broom"></i></span>
            <span><b>Очистить историю</b><small>Удалить сообщения на этом устройстве</small></span>
          </button>
        </div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (click) => {
      const action = click.target.closest("[data-conv-modal]")?.dataset.convModal;
      if (!action) return;
      if (action === "open") {
        closeModal();
        openChat(peerId);
        return;
      }
      if (action === "folder") {
        closeModal();
        moveConversationToFolder(peerId);
        return;
      }
      if (action === "autobot") {
        closeModal();
        openAutoResponderModal(peerId);
        return;
      }
      if (action === "clear") {
        closeModal();
        confirmDialog({
          title: "Очистить историю?",
          message: "Сообщения этого диалога будут удалены на этом устройстве.",
          confirmText: "Очистить",
          danger: true,
        }).then((ok) => {
          if (!ok) return;
          const conversation = ensureConversation(peerId);
          conversation.messages = [];
          conversation.unread = 0;
          conversation.lastAt = 0;
          saveStateSoon();
          renderConversations();
          if (runtime.activeChat === peerId) renderChat();
          toast("История очищена", "success");
        });
        return;
      }
      if (action === "pin") meta.pinned = !meta.pinned;
      else if (action === "mute") meta.muted = !meta.muted;
      else if (action === "archive") meta.archived = !meta.archived;
      saveStateSoon();
      closeModal();
      renderConversations();
      if (runtime.activeChat === peerId) renderChat();
    });
  }

  function renderChatGroupReplyBar() {
    if (!dom.chatReplyBar) return;
    const reply = runtime.groupReply;
    dom.chatReplyBar.hidden = !reply;
    if (!reply) return;
    dom.chatReplyAuthor.textContent = `Ответ ${reply.authorName}`;
    dom.chatReplyText.textContent = reply.text || "Вложение";
  }

  function renderChatGroup() {
    const group = groupById(runtime.activeGroupChat);
    if (!group || group.type !== "chat" || !groupRole(group)) {
      runtime.activeGroupChat = "";
      renderChat();
      return;
    }
    dom.chatEmpty.hidden = true;
    dom.chatActive.hidden = false;
    dom.chatArea.classList.add("open");
    dom.chatAvatar.style.setProperty("--avatar-color", safeColor(group.color, colorFor(group.id)));
    dom.chatAvatar.innerHTML = group.avatar
      ? `<img data-attach-id="${escapeAttr(group.avatar.id)}" alt="" />`
      : escapeHtml(group.emoji || initials(group.name));
    if (group.avatar) requestGroupPhoto(group, group.avatar);
    void hydrateAttachments(dom.chatAvatar);
    dom.chatName.textContent = group.name;
    const members = Object.values(group.members || {});
    const onlineCount = members.filter((member) =>
      member.id === state.identity.id || isOnline(contactById(member.id))).length;
    dom.chatStatus.textContent = `групповой чат · ${members.length} участн.${onlineCount ? ` · ${onlineCount} в сети` : ""}`;
    dom.chatStatus.classList.add("online");
    dom.chatStatus.classList.remove("reconnecting");
    if (dom.chatCallAudio) dom.chatCallAudio.hidden = true;
    if (dom.chatCallVideo) dom.chatCallVideo.hidden = true;
    if (dom.chatCallScreen) dom.chatCallScreen.hidden = true;
    if (dom.chatAutoBot) dom.chatAutoBot.hidden = true;
    if (dom.chatGame) dom.chatGame.hidden = true;
    dom.chatRoute.textContent = "групповой чат";
    renderChatGroupReplyBar();
    const messages = group.messages || [];
    const nearBottom = dom.chatMessages.scrollHeight - dom.chatMessages.scrollTop - dom.chatMessages.clientHeight < 90;
    let html = "";
    let lastDay = "";
    for (const message of messages) {
      const day = formatDay(message.at);
      if (day !== lastDay) {
        html += `<div class="dc-chat-day">${escapeHtml(day)}</div>`;
        lastDay = day;
      }
      const mine = message.from === state.identity.id;
      const sticker = message.sticker ? stickerById(message.sticker) : null;
      const attachments = (message.attachments || []).map(attachmentMarkup).join("");
      const reactions = Object.entries(message.reactions || {})
        .filter(([, users]) => Array.isArray(users) && users.length > 0)
        .map(([emoji, users]) => `<button type="button" class="dc-reaction ${users.includes(state.identity.id) ? "mine" : ""}" data-chat-reaction="${escapeAttr(emoji)}">${escapeHtml(emoji)} ${users.length}</button>`)
        .join("");
      const reply = message.replyTo
        ? `<span class="dc-msg-reply"><b>${escapeHtml(message.replyTo.authorName || "Ответ")}</b><span>${escapeHtml(message.replyTo.text || "Вложение")}</span></span>`
        : "";
      const bubble = sticker
        ? `<div class="dc-bubble dc-sticker-bubble">${escapeHtml(sticker.emoji)}</div>`
        : message.text
          ? `<div class="dc-bubble">${escapeHtml(message.text)}</div>`
          : "";
      html += `
        <div class="dc-msg ${mine ? "mine" : "theirs"}" data-message-id="${escapeAttr(message.id)}">
          ${!mine ? `<span class="dc-msg-author">${escapeHtml(message.fromName || "Участник")}</span>` : ""}
          ${reply}
          ${attachments ? `<div class="dc-attachments">${attachments}</div>` : ""}
          ${bubble}
          ${reactions ? `<div class="dc-msg-reactions">${reactions}</div>` : ""}
          <div class="dc-msg-meta"><span>${escapeHtml(formatTime(message.at))}</span></div>
        </div>`;
    }
    dom.chatMessages.innerHTML = html || `<div class="dc-empty"><i class="fas fa-comments"></i><h3>Начните групповой чат</h3><p>Пригласите друзей и общайтесь все вместе.</p></div>`;
    for (const message of messages) {
      for (const attachment of message.attachments || []) requestGroupPhoto(group, attachment);
    }
    void hydrateAttachments(dom.chatMessages);
    dom.chatTyping.hidden = true;
    if (nearBottom) {
      requestAnimationFrame(() => {
        dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
      });
    }
    renderConversations();
    updateBadges();
  }

  function renderChat() {
    if (!dom.chatArea) return;
    if (runtime.activeGroupChat) {
      renderChatGroup();
      return;
    }
    const peerId = runtime.activeChat;
    const contact = peerId ? conversationPeer(peerId) : null;
    if (!peerId || !contact) {
      dom.chatEmpty.hidden = false;
      dom.chatActive.hidden = true;
      dom.chatArea.classList.remove("open");
      if (dom.chatReplyBar) dom.chatReplyBar.hidden = true;
      return;
    }
    dom.chatEmpty.hidden = true;
    dom.chatActive.hidden = false;
    dom.chatArea.classList.add("open");
    setAvatar(dom.chatAvatar, contact);
    dom.chatName.textContent = contact.name;
    const online = isOnline(contact);
    const reconnecting = isReconnecting(contact);
    const isBot = contact.bot === true;
    const meta = conversationMeta(peerId);
    const autoBot = meta.autoReply ? botById(meta.autoBotId) : null;
    dom.chatStatus.textContent = isBot
      ? "бот · локальные ответы"
      : `${reconnecting
        ? "переподключение…"
        : online
          ? (contact.direct ? "в сети · прямое соединение" : `в сети · ${contact.hops} рук. по цепочке`)
          : `${presenceLabel(contact)}${contact.status ? ` · ${contact.status}` : ""}`}${contact.keyWarning ? " · ключ E2EE изменился" : ""}${autoBot ? ` · автоответчик: ${autoBot.name}` : ""}`;
    dom.chatStatus.classList.toggle("online", online || isBot);
    dom.chatStatus.classList.toggle("reconnecting", reconnecting);
    if (dom.chatCallAudio) dom.chatCallAudio.hidden = isBot;
    if (dom.chatCallVideo) dom.chatCallVideo.hidden = isBot;
    if (dom.chatCallScreen) dom.chatCallScreen.hidden = isBot;
    if (dom.chatAutoBot) dom.chatAutoBot.hidden = isBot;
    if (dom.chatGame) dom.chatGame.hidden = isBot;
    dom.chatRoute.textContent = isBot
      ? "локальный бот"
      : contact.direct
        ? "прямое соединение"
        : `через цепочку · ${contact.hops} рук.`;
    const conversation = ensureConversation(peerId);
    const messages = conversation.messages;
    const nearBottom = dom.chatMessages.scrollHeight - dom.chatMessages.scrollTop - dom.chatMessages.clientHeight < 90;
    let html = "";
    let lastDay = "";
    for (const message of messages) {
      const day = formatDay(message.at);
      if (day !== lastDay) {
        html += `<div class="dc-chat-day">${escapeHtml(day)}</div>`;
        lastDay = day;
      }
      if (message.kind === "system") {
        html += `<div class="dc-msg-system">${escapeHtml(message.text)}</div>`;
        continue;
      }
      const attachments = (message.attachments || []).map(attachmentMarkup).join("");
      const reactions = Object.entries(message.reactions || {})
        .filter(([, users]) => Array.isArray(users) && users.length > 0)
        .map(([emoji, users]) => `<button type="button" class="dc-reaction ${users.includes(state.identity.id) ? "mine" : ""}" data-chat-reaction="${escapeAttr(emoji)}">${escapeHtml(emoji)} ${users.length}</button>`)
        .join("");
      const reply = message.replyTo
        ? `<span class="dc-msg-reply"><b>${escapeHtml(message.replyTo.authorName || "Ответ")}</b><span>${escapeHtml(message.replyTo.text || "Вложение")}</span></span>`
        : "";
      const forwarded = message.forwardedFrom
        ? `<span class="dc-msg-forwarded"><i class="fas fa-share"></i> Переслано от ${escapeHtml(message.forwardedFrom)}</span>`
        : "";
      const sticker = message.kind === "sticker" ? stickerById(message.sticker) : null;
      const bubble = message.deleted
        ? `<div class="dc-bubble">Сообщение удалено</div>`
        : sticker
          ? `<div class="dc-bubble dc-sticker-bubble">${escapeHtml(sticker.emoji)}</div>`
          : message.text
            ? `<div class="dc-bubble">${escapeHtml(message.text)}</div>`
            : "";
      html += `
        <div class="dc-msg ${message.mine ? "mine" : "theirs"} ${message.deleted ? "deleted" : ""}" data-message-id="${escapeAttr(message.id)}">
          ${!message.mine && !contact.direct ? `<span class="dc-msg-author">${escapeHtml(contact.name)}</span>` : ""}
          ${forwarded}
          ${reply}
          ${attachments ? `<div class="dc-attachments">${attachments}</div>` : ""}
          ${bubble}
          ${reactions ? `<div class="dc-msg-reactions">${reactions}</div>` : ""}
          <div class="dc-msg-meta">
            ${message.pinned ? `<span class="dc-msg-pin"><i class="fas fa-thumbtack"></i></span>` : ""}
            ${message.encrypted ? `<span class="dc-msg-lock" title="Сквозное шифрование"><i class="fas fa-lock"></i></span>` : ""}
            <span>${escapeHtml(formatTime(message.at))}</span>
            ${message.editedAt ? `<span title="Изменено ${escapeHtml(formatTime(message.editedAt))}">изм.</span>` : ""}
            ${message.mine ? `<span class="${message.delivered ? "delivered" : ""}">${message.delivered ? "✓✓" : "✓"}</span>` : ""}
          </div>
        </div>`;
    }
    dom.chatMessages.innerHTML = html || `<div class="dc-empty"><i class="fas fa-comment-dots"></i><h3>Начните диалог</h3><p>Сообщения передаются напрямую или через цепочку друзей.</p></div>`;
    void hydrateAttachments(dom.chatMessages);
    updateChatComposeMode();
    dom.chatTyping.hidden = !runtime.typing.has(peerId);
    if (nearBottom) {
      requestAnimationFrame(() => {
        dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
      });
    }
    renderConversations();
    updateBadges();
  }

  function appFallbackHtml(app) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1020;color:#e8edf8;font-family:system-ui,sans-serif;text-align:center;padding:24px}div{max-width:520px}b{display:block;font-size:22px;margin-bottom:8px}span{color:#9aa8c7}</style></head><body><div><b>${escapeHtml(app.title)}</b><span>${escapeHtml(app.description || "Приложение запущено.")}</span></div></body></html>`;
  }

  function appSandboxDocument(html) {
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'none'">`;
    if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => `${match}${csp}`);
    if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (match) => `${match}<head>${csp}</head>`);
    return `<head>${csp}</head>${html}`;
  }

  function appCardMarkup(app) {
    const own = app.ownerId === state.identity.id;
    const shared = app.source === "shared";
    const builtin = app.source === "builtin";
    const color = safeColor(app.color, "#7aa2ff");
    return `<article class="dc-app-card ${app.kind === "game" ? "is-game" : ""}" style="--app-color:${color}">
      <div class="dc-app-card-cover">
        <span class="dc-app-card-icon">${app.emoji ? escapeHtml(app.emoji) : `<i class="fas ${escapeAttr(app.icon)}"></i>`}</span>
        <span class="dc-app-card-badge">${app.kind === "game" ? "игра" : "приложение"}</span>
        ${app.multiplayer ? `<span class="dc-app-card-shared" title="Онлайн"><i class="fas fa-users"></i></span>` : ""}
      </div>
      <div class="dc-app-card-body">
        <b>${escapeHtml(app.title)}</b>
        <small>${escapeHtml(app.description || (app.multiplayer ? "Онлайн с друзьями" : "Локальное приложение"))}</small>
        <div class="dc-app-card-meta">
          <span>${builtin ? "встроенное" : shared ? `от ${escapeHtml(app.ownerName || "друга")}` : own ? "моё" : "приложение"}</span>
          ${app.multiplayer ? `<span><i class="fas fa-wifi"></i> P2P</span>` : ""}
        </div>
      </div>
      <div class="dc-app-card-actions">
        <button type="button" class="dc-app-card-primary" data-app-launch="${escapeAttr(app.id)}"><i class="fas fa-play"></i> Запустить</button>
        ${app.multiplayer ? `<button type="button" class="dc-icon-button" data-app-invite="${escapeAttr(app.id)}" title="Пригласить друзей"><i class="fas fa-user-plus"></i></button>` : ""}
        <button type="button" class="dc-icon-button" data-app-share="${escapeAttr(app.id)}" title="Поделиться"><i class="fas fa-share-nodes"></i></button>
        ${own && !builtin ? `<button type="button" class="dc-icon-button" data-app-edit="${escapeAttr(app.id)}" title="Изменить"><i class="fas fa-pen"></i></button>` : ""}
        ${own && !builtin ? `<button type="button" class="dc-icon-button danger" data-app-delete="${escapeAttr(app.id)}" title="Удалить"><i class="fas fa-trash"></i></button>` : ""}
      </div>
    </article>`;
  }

  function renderAppHub() {
    if (!dom.appHubGrid) return;
    const query = runtime.appSearch.trim().toLowerCase();
    const filter = runtime.appFilter || "all";
    const items = hubItems()
      .filter((app) => {
        if (filter === "game" || filter === "app") return app.kind === filter;
        if (filter === "mine") return app.ownerId === state.identity.id;
        if (filter === "shared") return app.source === "shared";
        return true;
      })
      .filter((app) => {
        if (!query) return true;
        return `${app.title} ${app.description} ${app.ownerName}`.toLowerCase().includes(query);
      })
      .sort((first, second) => {
        const kindDelta = Number(first.kind === "app") - Number(second.kind === "app");
        if (kindDelta !== 0) return kindDelta;
        return first.title.localeCompare(second.title);
      });
    if (dom.appHubTabs) {
      $$("[data-app-filter]", dom.appHubTabs).forEach((button) => {
        button.classList.toggle("active", button.dataset.appFilter === filter);
      });
    }
    if (!items.length) {
      dom.appHubGrid.innerHTML = `<div class="dc-empty dc-hub-empty"><i class="fas fa-shapes"></i><h3>Пока пусто</h3><p>${query ? "Ничего не найдено." : "Создайте приложение или поделитесь им с другом."}</p></div>`;
      return;
    }
    dom.appHubGrid.innerHTML = items.map(appCardMarkup).join("");
  }

  function appByIdFromHub(appId) {
    return hubItems().find((app) => app.id === appId) || null;
  }

  function appDefaultHtml(kind) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;min-height:100vh;background:#0b1020;color:#e8edf8;font-family:system-ui,sans-serif;display:grid;place-items:center}main{width:min(560px,92vw);padding:22px;border:1px solid #263252;border-radius:18px;background:#11182c}button{border:0;border-radius:10px;padding:10px 14px;background:#6c7cff;color:#fff;font-weight:700;cursor:pointer}input{width:100%;box-sizing:border-box;margin:10px 0;padding:10px;border-radius:10px;border:1px solid #34405f;background:#0b1020;color:#fff}</style></head><body><main><h1>${kind === "game" ? "Моя игра" : "Моё приложение"}</h1><p>Этот шаблон можно изменить в редакторе HTML.</p><input id="name" placeholder="Ваше имя"><button id="send">Отправить привет</button><p id="out"></p></main><script>
const send=(type,payload={})=>parent.postMessage({type,...payload},"*");
let state={hello:"Мир"};
window.addEventListener("message",(event)=>{const msg=event.data||{};if(msg.type==="infinity-app-init"){state=msg.state||state;}if(msg.type==="infinity-app-state"){state=msg.state||state;}});
document.getElementById("send").onclick=()=>{const name=document.getElementById("name").value||"друг";state={...state,hello:name};document.getElementById("out").textContent="Привет, "+name;send("infinity-app-state",{state});};
<\/script></body></html>`;
  }

  function openAppBuilder(kind = "app", appId = "") {
    const existing = appId ? state.apps[appId] : null;
    const isGame = kind === "game" || existing?.kind === "game";
    openModal({
      title: existing ? "Редактировать" : isGame ? "Новая игра" : "Новое приложение",
      subtitle: "HTML-приложение работает в изолированном iframe и общается с друзьями через P2P.",
      icon: isGame ? "fa-gamepad" : "fa-window-maximize",
      wide: true,
      body: `<div class="dc-app-builder">
        <div class="dc-app-builder-row">
          <label>Название<input id="app-builder-title" maxlength="80" value="${escapeAttr(existing?.title || "")}" placeholder="Например, Совместная доска" /></label>
          <label>Иконка<input id="app-builder-emoji" maxlength="8" value="${escapeAttr(existing?.emoji || "")}" placeholder="🎨" /></label>
          <label>Цвет<input id="app-builder-color" type="color" value="${escapeAttr(existing?.color || (isGame ? "#f0a33a" : "#7aa2ff"))}" /></label>
        </div>
        <label>Описание<input id="app-builder-description" maxlength="240" value="${escapeAttr(existing?.description || "")}" placeholder="Что умеет приложение" /></label>
        <label class="dc-toggle-row"><input id="app-builder-multiplayer" type="checkbox" ${existing?.multiplayer !== false ? "checked" : ""} /><span>Онлайн-режим — приложение может работать с друзьями</span></label>
        <label>HTML приложения<textarea id="app-builder-code" rows="14" spellcheck="false" placeholder="<!doctype html>...">${escapeHtml(existing?.html || appDefaultHtml(isGame ? "game" : "app"))}</textarea></label>
        <p class="dc-muted">Можно использовать сообщения <code>infinity-app-state</code>, <code>infinity-app-action</code>, <code>infinity-app-init</code>. iframe изолирован: без доступа к DOM приложения и localStorage.</p>
      </div>`,
      actions: [
        { label: "Отмена", onClick: () => closeModal() },
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            const title = cleanText($("#app-builder-title", dom.modalRoot)?.value || "", 80, "");
            const html = String($("#app-builder-code", dom.modalRoot)?.value || "").slice(0, MAX_APP_HTML);
            if (!title) {
              toast("Введите название", "error");
              return;
            }
            if (!html.trim()) {
              toast("Добавьте HTML приложения", "error");
              return;
            }
            const id = existing?.id || uid(isGame ? "ugame-" : "uapp-");
            state.apps[id] = normalizeApp({
              id,
              title,
              emoji: cleanText($("#app-builder-emoji", dom.modalRoot)?.value || "", 8, ""),
              icon: isGame ? "fa-gamepad" : "fa-window-maximize",
              color: safeColor($("#app-builder-color", dom.modalRoot)?.value || "", isGame ? "#f0a33a" : "#7aa2ff"),
              description: cleanText($("#app-builder-description", dom.modalRoot)?.value || "", 240, ""),
              kind: isGame ? "game" : "app",
              multiplayer: $("#app-builder-multiplayer", dom.modalRoot)?.checked !== false,
              html,
              ownerId: state.identity.id,
              ownerName: state.identity.name,
              source: "custom",
              createdAt: existing?.createdAt || now(),
              updatedAt: now(),
            }, "custom");
            if (!state.apps[id]) return;
            saveStateSoon();
            closeModal();
            renderAppHub();
            toast(existing ? "Приложение обновлено" : "Приложение создано", "success");
          },
        },
      ],
    });
  }

  function appSessionUsers(session) {
    return [...(session?.participants?.values?.() || [])].map((user) => ({ id: user.id, name: user.name }));
  }

  function postToAppFrame(session, payload) {
    try {
      session?.frame?.contentWindow?.postMessage(payload, "*");
    } catch { /* frame may be gone */ }
  }

  function renderAppRunnerStatus(session, text) {
    const status = session?.overlay?.querySelector("#app-runner-status");
    if (status) status.textContent = text || "";
    const users = session?.overlay?.querySelector("#app-runner-users");
    if (users) {
      users.innerHTML = appSessionUsers(session).map((user) => `<span class="dc-app-session-avatar" title="${escapeAttr(user.name)}">${escapeHtml(initials(user.name))}</span>`).join("");
    }
  }

  function closeAppSession(options = {}) {
    const session = runtime.appSession;
    if (!session) return;
    if (options.notify !== false) {
      const payload = session.role === "host"
        ? { kind: "app-session-end", sessionId: session.id, at: now() }
        : { kind: "app-session-leave", sessionId: session.id, at: now() };
      for (const user of session.participants.values()) {
        if (user.id === state.identity.id) continue;
        try { sendToPeer(user.id, payload); } catch { /* ignore */ }
      }
    }
    session.active = false;
    session.overlay?.remove();
    document.body.classList.remove("app-runner-active");
    runtime.appSession = null;
    runtime.appInviteOutbox = runtime.appInviteOutbox.filter((entry) => entry.sessionId !== session.id);
    if (runtime.page === "games") renderAppHub();
  }

  function openAppRunner(app, options = {}) {
    const safeApp = normalizeApp(app, app.source || "builtin");
    if (!safeApp) return null;
    if (runtime.appSession) closeAppSession({ notify: options.role !== "guest" });
    const role = options.role === "guest" ? "guest" : "host";
    const participants = options.participants || [{ id: state.identity.id, name: state.identity.name }];
    const session = {
      id: options.sessionId || uid("app-session-"),
      app: safeApp,
      role,
      hostId: options.hostId || state.identity.id,
      participants: new Map(participants.map((user) => [user.id, user])),
      invited: new Set(),
      state: options.state || null,
      seq: 0,
      actionSeq: 0,
      lastActionSeq: new Map(),
      active: true,
      overlay: null,
      frame: null,
    };
    runtime.appSession = session;
    const overlay = document.createElement("div");
    overlay.className = "dc-app-runner";
    overlay.innerHTML = `<header class="dc-app-runner-head">
      <button type="button" class="dc-icon-button" data-app-runner-close title="Закрыть"><i class="fas fa-xmark"></i></button>
      <span class="dc-app-card-icon" style="--app-color:${safeColor(safeApp.color, "#7aa2ff")}">${safeApp.emoji ? escapeHtml(safeApp.emoji) : `<i class="fas ${escapeAttr(safeApp.icon)}"></i>`}</span>
      <div class="dc-app-runner-title"><h2>${escapeHtml(safeApp.title)}</h2><small>${role === "host" ? "вы хост" : "вы гость"} · <span id="app-runner-users"></span></small></div>
      <div class="dc-app-runner-actions">
        ${safeApp.multiplayer ? `<button type="button" class="btn btn-secondary" data-app-runner-invite><i class="fas fa-user-plus"></i> Пригласить</button>` : ""}
        <button type="button" class="btn btn-secondary" data-app-runner-share><i class="fas fa-share-nodes"></i> Поделиться</button>
      </div>
    </header>
    <div class="dc-app-runner-status" id="app-runner-status">${role === "host" ? "Приложение запущено" : "Подключение к хосту…"}</div>
    <iframe class="dc-app-runner-frame" id="app-runner-frame" sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'; autoplay 'none'; payment 'none'; usb 'none'; serial 'none'; hid 'none'; bluetooth 'none'; midi 'none'; gamepad 'none'; display-capture 'none'; publickey-credentials-get 'none'" referrerpolicy="no-referrer" title="${escapeAttr(safeApp.title)}"></iframe>`;
    document.body.append(overlay);
    document.body.classList.add("app-runner-active");
    session.overlay = overlay;
    session.frame = overlay.querySelector("#app-runner-frame");
    const frame = session.frame;
    frame.srcdoc = appSandboxDocument(safeApp.html || appFallbackHtml(safeApp));
    const sendInit = () => {
      if (!session.active) return;
      postToAppFrame(session, {
        type: "infinity-app-init",
        app: { id: safeApp.id, title: safeApp.title },
        role: session.role,
        isHost: session.role === "host",
        users: appSessionUsers(session),
        state: session.state,
      });
      if (session.state) postToAppFrame(session, { type: "infinity-app-state", state: session.state });
    };
    frame.addEventListener("load", () => setTimeout(sendInit, 60));
    setTimeout(sendInit, 250);
    overlay.addEventListener("click", (event) => {
      if (event.target.closest("[data-app-runner-close]")) {
        closeAppSession();
        return;
      }
      if (event.target.closest("[data-app-runner-invite]")) {
        openAppInviteDialog(safeApp);
        return;
      }
      if (event.target.closest("[data-app-runner-share]")) openAppShareDialog(safeApp);
    });
    renderAppRunnerStatus(session, role === "host" ? "Приложение запущено" : "Подключение к хосту…");
    return session;
  }

  function openAppInviteDialog(app) {
    if (!runtime.appSession || runtime.appSession.app.id !== app.id) openAppRunner(app);
    const session = runtime.appSession;
    if (!session) return;
    const friends = directContacts().filter((contact) => !session.participants.has(contact.id));
    openModal({
      title: `Пригласить в «${app.title}»`,
      subtitle: "Друг получит приглашение и сможет присоединиться к онлайн-сессии.",
      icon: "fa-user-plus",
      body: `<div class="dc-app-share-list">${friends.length ? friends.map((contact) => `<div class="dc-group-invite-friend">
        ${avatarMarkup(contact)}
        <div class="dc-group-invite-friend-main"><b>${escapeHtml(contact.name)}</b><small>${isOnline(contact) ? "в сети" : "офлайн"}</small></div>
        <button type="button" class="btn btn-secondary" data-app-invite-friend="${escapeAttr(contact.id)}"><i class="fas fa-paper-plane"></i> Пригласить</button>
      </div>`).join("") : `<p class="dc-muted">Все прямые друзья уже в сессии или их нет.</p>`}</div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-app-invite-friend]");
      if (!button) return;
      const peerId = button.dataset.appInviteFriend;
      const contact = contactById(peerId);
      if (!contact) return;
      const sent = sendAppInvite(peerId, session);
      button.disabled = true;
      button.innerHTML = sent ? `<i class="fas fa-check"></i> Отправлено` : `<i class="fas fa-clock"></i> Ожидает`;
    });
  }

  function sendAppInvite(peerId, session) {
    try {
      sendToPeer(peerId, {
        kind: "app-invite",
        sessionId: session.id,
        app: session.app,
        hostId: state.identity.id,
        hostName: state.identity.name,
        at: now(),
      });
      session.invited.add(peerId);
      return true;
    } catch {
      runtime.appInviteOutbox.push({
        peerId,
        sessionId: session.id,
        app: session.app,
        hostId: state.identity.id,
        hostName: state.identity.name,
        at: now(),
      });
      session.invited.add(peerId);
      return false;
    }
  }

  function openAppShareDialog(app) {
    const friends = directContacts();
    openModal({
      title: `Поделиться «${app.title}»`,
      subtitle: "Приложение появится в хабе друга и будет доступно для запуска.",
      icon: "fa-share-nodes",
      body: `<div class="dc-app-share-list">${friends.length ? friends.map((contact) => `<div class="dc-group-invite-friend">
        ${avatarMarkup(contact)}
        <div class="dc-group-invite-friend-main"><b>${escapeHtml(contact.name)}</b><small>${isOnline(contact) ? "в сети" : "офлайн"}</small></div>
        <button type="button" class="btn btn-secondary" data-app-share-friend="${escapeAttr(contact.id)}"><i class="fas fa-share-nodes"></i> Поделиться</button>
      </div>`).join("") : `<p class="dc-muted">Добавьте друзей, чтобы делиться приложениями.</p>`}</div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-app-share-friend]");
      if (!button) return;
      const peerId = button.dataset.appShareFriend;
      let sent = false;
      try {
        sendToPeer(peerId, { kind: "app-share", app: normalizeApp(app, app.source || "custom"), at: now() });
        sent = true;
      } catch {
        runtime.appShareOutbox.push({ peerId, app: normalizeApp(app, app.source || "custom"), at: now() });
      }
      button.disabled = true;
      button.innerHTML = sent ? `<i class="fas fa-check"></i> Отправлено` : `<i class="fas fa-clock"></i> В очереди`;
      toast(sent ? "Приложение отправлено" : "Друг офлайн — отправим при подключении", sent ? "success" : "info");
    });
  }

  function receiveAppPayload(payload, fromId) {
    const kind = payload.kind;
    if ((kind === "app-share" || kind === "app-invite") && contactById(fromId)?.direct !== true) return;
    if (kind === "app-share") {
      const app = normalizeApp({ ...payload.app, ownerId: fromId, ownerName: contactById(fromId)?.name || "Друг", source: "shared" }, "shared");
      if (!app || !app.html) return;
      const builtinConflict = defaultCatalogItems().some((item) => item.id === app.id && item.source === "builtin");
      if (builtinConflict || (state.apps[app.id] && state.apps[app.id].ownerId !== fromId)) {
        app.id = `${app.id}-${fromId.slice(-6)}`;
      }
      state.apps[app.id] = app;
      saveStateSoon();
      renderAppHub();
      toast(`Новое приложение от ${app.ownerName}: ${app.title}`, "info");
      notifyParent(`Приложение: ${app.title}`);
      return;
    }
    if (kind === "app-invite") {
      const app = normalizeApp({ ...payload.app, ownerId: fromId, ownerName: contactById(fromId)?.name || "Друг", source: "shared" }, "shared");
      if (!app || !app.html) return;
      if (!state.apps[app.id] || state.apps[app.id].ownerId === fromId) {
        state.apps[app.id] = app;
        saveStateSoon();
        renderAppHub();
      }
      runtime.appInvite = {
        sessionId: cleanText(payload.sessionId, 100, ""),
        app,
        hostId: fromId,
        hostName: contactById(fromId)?.name || cleanText(payload.hostName, 48, "Друг"),
        at: now(),
      };
      openAppInvitePrompt(runtime.appInvite);
      return;
    }
    const session = runtime.appSession;
    if (!session || session.id !== cleanText(payload.sessionId, 100, "")) return;
    if (kind === "app-session-accept") {
      if (session.role !== "host" || fromId === state.identity.id) return;
      if (!session.invited.has(fromId)) return;
      session.invited.delete(fromId);
      const user = { id: fromId, name: contactById(fromId)?.name || "Гость" };
      session.participants.set(user.id, user);
      renderAppRunnerStatus(session, `${user.name} присоединился`);
      for (const participant of session.participants.values()) {
        if (participant.id === state.identity.id) continue;
        try {
          sendToPeer(participant.id, { kind: "app-session-users", sessionId: session.id, users: appSessionUsers(session), at: now() });
        } catch { /* ignore */ }
      }
      if (session.state) {
        try { sendToPeer(fromId, { kind: "app-session-state", sessionId: session.id, state: session.state, seq: session.seq, at: now() }); } catch { /* ignore */ }
      }
      return;
    }
    if (kind === "app-session-users") {
      if (session.role !== "guest" || fromId !== session.hostId || !Array.isArray(payload.users)) return;
      session.participants = new Map(payload.users.map((user) => [cleanText(user.id, 100, ""), { id: cleanText(user.id, 100, ""), name: cleanText(user.name, 48, "Участник") }]).filter(([id]) => id));
      renderAppRunnerStatus(session);
      postToAppFrame(session, { type: "infinity-app-users", users: appSessionUsers(session) });
      return;
    }
    if (kind === "app-session-state") {
      if (session.role !== "guest" || fromId !== session.hostId) return;
      const stateValue = payload.state;
      if (!stateValue || typeof stateValue !== "object") return;
      try {
        if (JSON.stringify(stateValue).length > 128 * 1024) return;
      } catch { return; }
      const seq = Number(payload.seq) || 0;
      if (seq && seq <= session.seq) return;
      if (seq) session.seq = seq;
      session.state = stateValue;
      renderAppRunnerStatus(session, "Синхронизировано с хостом");
      postToAppFrame(session, { type: "infinity-app-state", state: stateValue });
      return;
    }
    if (kind === "app-session-action") {
      if (session.role !== "host" || !session.participants.has(fromId)) return;
      const seq = Number(payload.seq) || 0;
      const lastSeq = Number(session.lastActionSeq.get(fromId)) || 0;
      if (seq && seq <= lastSeq) return;
      try {
        if (!payload.action || JSON.stringify(payload.action).length > 64 * 1024) return;
      } catch { return; }
      if (seq) session.lastActionSeq.set(fromId, seq);
      postToAppFrame(session, { type: "infinity-app-action", action: payload.action, from: fromId });
      return;
    }
    if (kind === "app-session-end") {
      if (session.role !== "guest" || fromId !== session.hostId) return;
      const appName = session.app.title;
      closeAppSession({ notify: false });
      toast(`Сессия «${appName}» завершена`, "info");
      return;
    }
    if (kind === "app-session-decline") {
      if (session.role !== "host") return;
      session.invited.delete(fromId);
      renderAppRunnerStatus(session, `${contactById(fromId)?.name || "Гость"} отклонил приглашение`);
      return;
    }
    if (kind === "app-session-leave") {
      if (session.role !== "host") return;
      session.participants.delete(fromId);
      renderAppRunnerStatus(session, `${contactById(fromId)?.name || "Гость"} вышел`);
    }
  }

  function openAppInvitePrompt(invite) {
    if (!invite) return;
    openModal({
      title: `Приглашение в «${invite.app.title}»`,
      subtitle: `${invite.hostName} приглашает вас в онлайн-${invite.app.kind === "game" ? "игру" : "приложение"}.`,
      icon: invite.app.kind === "game" ? "fa-gamepad" : "fa-window-maximize",
      body: `<div class="dc-app-invite">
        <span class="dc-app-card-icon" style="--app-color:${safeColor(invite.app.color, "#7aa2ff")}">${invite.app.emoji ? escapeHtml(invite.app.emoji) : `<i class="fas ${escapeAttr(invite.app.icon)}"></i>`}</span>
        <b>${escapeHtml(invite.app.title)}</b>
        <p>${escapeHtml(invite.app.description || "Онлайн-сессия")}</p>
        <small>Хост: ${escapeHtml(invite.hostName)}</small>
      </div>`,
      actions: [
        {
          label: "Отклонить",
          onClick: () => {
            try { sendToPeer(invite.hostId, { kind: "app-session-decline", sessionId: invite.sessionId, at: now() }); } catch { /* ignore */ }
            runtime.appInvite = null;
            closeModal();
          },
        },
        {
          label: "Присоединиться",
          primary: true,
          icon: "fa-arrow-right-to-bracket",
          onClick: () => {
            const current = runtime.appInvite;
            runtime.appInvite = null;
            closeModal();
            if (!current) return;
            openAppRunner(current.app, {
              role: "guest",
              sessionId: current.sessionId,
              hostId: current.hostId,
              participants: [
                { id: state.identity.id, name: state.identity.name },
                { id: current.hostId, name: current.hostName },
              ],
            });
            try {
              sendToPeer(current.hostId, { kind: "app-session-accept", sessionId: current.sessionId, at: now() });
            } catch {
              toast("Хост сейчас не в сети", "error");
            }
          },
        },
      ],
    });
  }

  function flushAppShares(peerId) {
    if (!runtime.appShareOutbox.length) return;
    const remaining = [];
    for (const entry of runtime.appShareOutbox) {
      if (entry.peerId !== peerId) {
        remaining.push(entry);
        continue;
      }
      try {
        sendToPeer(peerId, { kind: "app-share", app: entry.app, at: now() });
      } catch {
        remaining.push(entry);
      }
    }
    runtime.appShareOutbox = remaining;
  }

  function flushAppInvites(peerId) {
    if (!runtime.appInviteOutbox.length) return;
    const cutoff = now() - 10 * 60 * 1000;
    const remaining = [];
    for (const entry of runtime.appInviteOutbox) {
      if (entry.at < cutoff) continue;
      if (!runtime.appSession || runtime.appSession.id !== entry.sessionId) continue;
      if (entry.peerId !== peerId) {
        remaining.push(entry);
        continue;
      }
      try {
        sendToPeer(peerId, {
          kind: "app-invite",
          sessionId: entry.sessionId,
          app: entry.app,
          hostId: entry.hostId,
          hostName: entry.hostName,
          at: now(),
        });
      } catch {
        remaining.push(entry);
      }
    }
    runtime.appInviteOutbox = remaining;
  }

  function renderGameTypePicker() {
    if (!dom.gameTypeList) return;
    dom.gameTypeList.innerHTML = GAME_CATALOG.map((game) => `<button type="button" class="${runtime.selectedGameType === game.id ? "active" : ""}" data-game-type="${escapeAttr(game.id)}"><i class="fas ${escapeAttr(game.icon)}"></i> ${escapeHtml(game.title)}</button>`).join("");
  }

  function gameScoresMarkup(game) {
    return `<span><b>${game.hostId === state.identity.id ? game.hostScore : game.guestScore}</b> вы</span>
      <span><b>${game.hostId === state.identity.id ? game.guestScore : game.hostScore}</b> соперник</span>
      <span><b>${game.draws || 0}</b> ничьи</span>`;
  }

  function gameResultTextForMe(game) {
    if (game.status === "draw") return game.resultText || "Ничья";
    if (game.status === "won") {
      const iWon = game.winnerId ? game.winnerId === state.identity.id : game.winner === (game.hostId === state.identity.id ? "X" : "O");
      return `${iWon ? "Вы победили" : "Соперник победил"}${game.resultText ? ` · ${game.resultText}` : ""}`;
    }
    return game.resultText || "";
  }

  function gameStageStatus(game) {
    if (game.status === "invited") return "Ожидаем подтверждения соперника...";
    if (game.status === "left") return "Партия завершена";
    if (game.status === "won" || game.status === "draw") return gameResultTextForMe(game);
    if (game.type === "coin" || game.type === "dice") return "Сделайте выбор — соперник делает свой одновременно";
    return game.turn === state.identity.id ? "Ваш ход" : "Ход соперника";
  }

  function cellSymbol(value) {
    if (value === "X") return "✕";
    if (value === "O") return "◯";
    if (value === "XK") return "♛";
    if (value === "OK") return "♚";
    return "";
  }

  function renderBoardGame(game, cols, rows, className, cellClass = "") {
    const board = game.data.board;
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    const mark = gameMarkFor(game, state.identity.id);
    return `<div class="dc-game-board ${className}">${board.map((value, index) => {
      let disabled = !myTurn;
      if (game.type === "c4") {
        const col = index % cols;
        disabled = disabled || Boolean(board[col]);
        if (game.data.board[index]) disabled = true;
      } else if (game.type === "reversi") {
        disabled = disabled || (!value && !reversiFlips(board, index, mark));
      } else if (game.type === "checkers") {
        const selected = runtime.gameSelection?.gameId === game.id ? runtime.gameSelection.from : -1;
        const isOwn = value === mark || value === `${mark}K`;
        if (selected >= 0) {
          if (isOwn) {
            disabled = disabled || false;
          } else {
            const fromRow = Math.floor(selected / 8);
            const fromCol = selected % 8;
            const row = Math.floor(index / 8);
            const col = index % 8;
            const distance = Math.abs(row - fromRow);
            const king = board[selected] === `${mark}K`;
            disabled = disabled || value !== "" || Math.abs(col - fromCol) !== distance || distance < 1 || distance > 2;
            if (!king && ((mark === "X" && row >= fromRow) || (mark === "O" && row <= fromRow))) disabled = true;
            if (!disabled && distance === 2) {
              const middle = board[((row + fromRow) / 2) * 8 + (col + fromCol) / 2];
              if (!middle || middle === mark || middle === `${mark}K`) disabled = true;
            }
          }
        } else {
          disabled = disabled || !isOwn;
        }
      } else {
        disabled = disabled || Boolean(value);
      }
      const classes = [
        "dc-game-cell",
        value === "X" || value === "XK" ? "x" : value === "O" || value === "OK" ? "o" : "",
        game.winLine?.includes(index) ? "win" : "",
        runtime.gameSelection?.gameId === game.id && runtime.gameSelection.from === index ? "selected" : "",
        game.type === "checkers" && (Math.floor(index / 8) + index % 8) % 2 === 0 ? "dark" : "",
        cellClass,
      ].filter(Boolean).join(" ");
      return `<button type="button" class="${classes}" data-game-cell="${index}" ${disabled ? "disabled" : ""}>${cellSymbol(value)}</button>`;
    }).join("")}</div>`;
  }

  function renderDotsGame(game) {
    const data = game.data;
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    let html = "";
    for (let row = 0; row < 9; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        if (row % 2 === 0 && col % 2 === 0) {
          html += `<span class="dc-dot"></span>`;
        } else if (row % 2 === 0) {
          const index = (row / 2) * 4 + (col - 1) / 2;
          const owner = data.h[index];
          html += `<button type="button" class="dc-dot-edge horizontal ${owner === "X" ? "x" : owner === "O" ? "o" : ""}" data-dot-edge="h:${index}" ${owner || !myTurn ? "disabled" : ""}></button>`;
        } else if (col % 2 === 0) {
          const index = ((row - 1) / 2) * 5 + col / 2;
          const owner = data.v[index];
          html += `<button type="button" class="dc-dot-edge vertical ${owner === "X" ? "x" : owner === "O" ? "o" : ""}" data-dot-edge="v:${index}" ${owner || !myTurn ? "disabled" : ""}></button>`;
        } else {
          const index = ((row - 1) / 2) * 4 + (col - 1) / 2;
          const owner = data.boxes[index];
          html += `<span class="dc-dot-box ${owner === "X" ? "x" : owner === "O" ? "o" : ""}">${owner === "X" ? "✕" : owner === "O" ? "◯" : ""}</span>`;
        }
      }
    }
    const x = data.boxes.filter((box) => box === "X").length;
    const o = data.boxes.filter((box) => box === "O").length;
    return `<div class="dc-game-panel"><p>Квадраты: вы ${game.hostId === state.identity.id ? x : o} · соперник ${game.hostId === state.identity.id ? o : x}</p><div class="dc-dots-board">${html}</div><p class="dc-game-hintline">Замкнутый квадрат даёт очко и сохраняет ход.</p></div>`;
  }

  function renderNimGame(game) {
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    return `<div class="dc-game-panel"><p>Берите от 1 до 3 предметов из одной кучки. Кто заберёт последний — победит.</p><div class="dc-game-nim-piles">${game.data.piles.map((count, pile) => `<div class="dc-game-nim-pile"><b>Кучка ${pile + 1}</b>${Array.from({ length: count }, () => "<span></span>").join("")}${[1, 2, 3].filter((take) => take <= count).map((take) => `<button type="button" data-nim-pile="${pile}" data-nim-count="${take}" ${myTurn ? "" : "disabled"}>−${take}</button>`).join("")}${count === 0 ? `<small class="dc-muted">пусто</small>` : ""}</div>`).join("")}</div></div>`;
  }

  function renderGuessGame(game) {
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    return `<div class="dc-game-panel">
      <p>Диапазон: <b>${game.data.low}–${game.data.high}</b>${game.data.lastGuess ? ` · последняя попытка: <b>${game.data.lastGuess}</b> (${escapeHtml(game.data.lastResult)})` : ""}</p>
      <div class="dc-game-input-row"><input id="game-guess-input" type="number" min="1" max="100" placeholder="Число 1–100" ${myTurn ? "" : "disabled"} /><button type="button" class="btn btn-primary" data-guess-submit="guess" ${myTurn ? "" : "disabled"}>Проверить</button></div>
      <p class="dc-game-hintline">Число загадано детерминированно для этой партии и не пересылается.</p>
    </div>`;
  }

  function renderBullsGame(game) {
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    const history = game.data.history.slice().reverse();
    return `<div class="dc-game-panel">
      <p>Угадайте четырёхзначный код. Быки — цифра на своём месте, коровы — цифра есть, но не там.</p>
      <div class="dc-game-input-row"><input id="game-bulls-input" type="text" inputmode="numeric" maxlength="4" placeholder="4 цифры" ${myTurn ? "" : "disabled"} /><button type="button" class="btn btn-primary" data-guess-submit="bulls" ${myTurn ? "" : "disabled"}>Проверить</button></div>
      <div class="dc-game-word-list">${history.length ? history.map((item) => `<div><b>${escapeHtml(item.guess)}</b> · ${item.exact} бык. · ${item.near} кор.</div>`).join("") : "<span class=\"dc-muted\">Попыток пока не было.</span>"}</div>
    </div>`;
  }

  function renderHangmanGame(game) {
    const word = gameHangmanWord(game);
    const guessed = new Set(game.data.guessed);
    const masked = word.split("").map((letter) => guessed.has(letter) ? letter : "•").join(" ");
    const alphabet = "абвгдежзийклмнопрстуфхцчшщъыьэюя";
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    return `<div class="dc-game-panel">
      <div class="dc-game-hangman-word">${word.split("").map((letter) => `<span>${guessed.has(letter) ? escapeHtml(letter) : ""}</span>`).join("")}</div>
      <p>Ошибки: <b>${game.data.wrong} / 6</b>${game.data.lastLetter ? ` · буква «${escapeHtml(game.data.lastLetter)}»` : ""}</p>
      <div class="dc-game-keypad">${alphabet.split("").map((letter) => {
        const used = guessed.has(letter);
        const hit = used && word.includes(letter);
        return `<button type="button" class="${used ? `used ${hit ? "hit" : "miss"}` : ""}" data-hangman-letter="${letter}" ${used || !myTurn ? "disabled" : ""}>${letter}</button>`;
      }).join("")}</div>
      <p class="dc-game-hintline">Отгаданная буква оставляет ход, ошибка передаёт его сопернику. Слово: ${escapeHtml(masked)}</p>
    </div>`;
  }

  function renderWordchainGame(game) {
    const words = game.data.words;
    const last = words[words.length - 1] || "старт";
    const letter = last[last.length - 1];
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    return `<div class="dc-game-panel">
      <div class="dc-game-word-list">${words.slice(-30).map((word, index, list) => `${index === list.length - 1 ? `<b>${escapeHtml(word)}</b>` : escapeHtml(word)}`).join(" → ")}</div>
      <p>Следующее слово должно начинаться на <b>«${escapeHtml(letter)}»</b>.</p>
      <div class="dc-game-input-row"><input id="game-word-input" type="text" maxlength="30" placeholder="Ваше слово" ${myTurn ? "" : "disabled"} /><button type="button" class="btn btn-primary" data-word-submit ${myTurn ? "" : "disabled"}>Отправить</button><button type="button" class="btn btn-danger" data-word-resign>Сдаться</button></div>
      <p class="dc-game-hintline">Слова не повторяются. Сдаться можно в любой момент.</p>
    </div>`;
  }

  function renderTriviaGame(game) {
    const index = game.data.index;
    const question = index < 5 ? gameTriviaQuestion(game, index) : null;
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    const previous = game.data.lastAnswer >= 0 && question
      ? `<p class="dc-game-hintline">Предыдущий ответ: ${game.data.lastAnswer + 1} · правильный: ${game.data.correctAnswer + 1}</p>`
      : "";
    return `<div class="dc-game-panel">
      <p>Вопрос ${Math.min(index + 1, 5)} / 5 · вы ${game.hostId === state.identity.id ? game.data.hostPoints : game.data.guestPoints} : ${game.hostId === state.identity.id ? game.data.guestPoints : game.data.hostPoints} соперник</p>
      ${question ? `<b style="text-align:center;font-size:13px">${escapeHtml(question.question)}</b>
      <div class="dc-game-trivia-options">${question.options.map((option, optionIndex) => `<button type="button" data-trivia-answer="${optionIndex}" ${myTurn ? "" : "disabled"}>${escapeHtml(option)}</button>`).join("")}</div>` : `<p>Викторина завершена.</p>`}
      ${previous}
    </div>`;
  }

  function renderCoinGame(game) {
    const mine = game.hostId === state.identity.id ? game.data.hostChoice : game.data.guestChoice;
    const theirs = game.hostId === state.identity.id ? game.data.guestChoice : game.data.hostChoice;
    return `<div class="dc-game-panel">
      <p>Угадайте сторону монеты. Результат откроется, когда оба сделают выбор.</p>
      <div class="dc-game-choice-row">
        <button type="button" class="dc-game-choice ${mine === "heads" ? "selected" : ""}" data-coin-choice="heads" ${mine || game.status !== "playing" ? "disabled" : ""}>🪙 Орёл</button>
        <button type="button" class="dc-game-choice ${mine === "tails" ? "selected" : ""}" data-coin-choice="tails" ${mine || game.status !== "playing" ? "disabled" : ""}>🪙 Решка</button>
      </div>
      <p>${game.data.revealed ? `Монетка: ${game.data.result === "heads" ? "орёл" : "решка"} · вы: ${mine === game.data.result ? "угадали" : "не угадали"}` : theirs ? "Соперник уже выбрал. Ваш ход." : "Ожидаем выбор соперника..."}</p>
    </div>`;
  }

  function renderDiceGame(game) {
    const mine = game.hostId === state.identity.id ? game.data.hostRoll : game.data.guestRoll;
    return `<div class="dc-game-panel">
      <p>Бросьте кубик. У кого больше — тот победил.</p>
      <div class="dc-game-choice-row"><button type="button" class="dc-game-choice" data-dice-roll ${mine || game.status !== "playing" ? "disabled" : ""}>🎲 Бросить кубик</button></div>
      <p>${game.data.revealed ? `Ваш бросок: ${mine} · соперник: ${game.hostId === state.identity.id ? game.data.guestRoll : game.data.hostRoll}` : mine ? `Вы выбросили ${mine}. Ждём соперника...` : "Кубик ещё не брошен."}</p>
    </div>`;
  }

  function renderPenaltyGame(game) {
    const myTurn = game.status === "playing" && game.turn === state.identity.id;
    const shots = game.data.shots;
    const myShots = shots.filter((shot) => shot.by === state.identity.id);
    const theirShots = shots.filter((shot) => shot.by !== state.identity.id);
    return `<div class="dc-game-panel">
      <p>Счёт: вы ${game.hostId === state.identity.id ? game.data.hostGoals : game.data.guestGoals} : ${game.hostId === state.identity.id ? game.data.guestGoals : game.data.hostGoals} соперник · ударов ${Math.floor(shots.length / 2)} / 5</p>
      <div class="dc-game-shots">${myShots.map((shot) => `<span class="${shot.goal ? "goal" : "miss"}"></span>`).join("")}${theirShots.map((shot) => `<span class="${shot.goal ? "goal" : "miss"}"></span>`).join("")}</div>
      <p>${myTurn ? "Вы бьёте. Выберите направление." : "Соперник бьёт."}${game.data.lastResult ? ` · ${escapeHtml(game.data.lastResult)}` : ""}</p>
      <div class="dc-game-choice-row">
        <button type="button" class="dc-game-choice" data-penalty-dir="left" ${myTurn ? "" : "disabled"}>Лево</button>
        <button type="button" class="dc-game-choice" data-penalty-dir="center" ${myTurn ? "" : "disabled"}>Центр</button>
        <button type="button" class="dc-game-choice" data-penalty-dir="right" ${myTurn ? "" : "disabled"}>Право</button>
      </div>
    </div>`;
  }

  function renderGameStage(game) {
    if (!dom.gameStage) return;
    const info = gameInfo(game.type);
    let html = "";
    if (game.status === "invited") {
      html = `<div class="dc-game-preview"><i class="fas ${info.icon}"></i><b>${escapeHtml(info.title)}</b><span>Ожидаем подтверждения соперника...</span></div>`;
    } else if (game.type === "c4") html = renderBoardGame(game, 7, 6, "dc-c4-board");
    else if (game.type === "gomoku") html = renderBoardGame(game, 15, 15, "dc-gomoku-board");
    else if (game.type === "tic4") html = renderBoardGame(game, 4, 4, "dc-tic4-board");
    else if (game.type === "reversi") html = renderBoardGame(game, 8, 8, "dc-reversi-board");
    else if (game.type === "checkers") html = renderBoardGame(game, 8, 8, "dc-checkers-board");
    else if (game.type === "dots") html = renderDotsGame(game);
    else if (game.type === "nim") html = renderNimGame(game);
    else if (game.type === "guess") html = renderGuessGame(game);
    else if (game.type === "bulls") html = renderBullsGame(game);
    else if (game.type === "hangman") html = renderHangmanGame(game);
    else if (game.type === "wordchain") html = renderWordchainGame(game);
    else if (game.type === "trivia") html = renderTriviaGame(game);
    else if (game.type === "coin") html = renderCoinGame(game);
    else if (game.type === "dice") html = renderDiceGame(game);
    else if (game.type === "penalty") html = renderPenaltyGame(game);
    else html = `<div class="dc-game-preview"><i class="fas ${info.icon}"></i><b>${escapeHtml(info.title)}</b><span>${escapeHtml(info.desc)}</span></div>`;
    if (game.status === "won" || game.status === "draw" || game.status === "left") {
      html = `<div class="dc-game-panel"><p><b>${escapeHtml(gameResultTextForMe(game))}</b></p>${html}</div>`;
    }
    dom.gameStage.innerHTML = html;
  }

  function renderStagePreview(type) {
    if (!dom.gameStage) return;
    const info = gameInfo(type);
    dom.gameStage.innerHTML = `<div class="dc-game-preview"><i class="fas ${info.icon}"></i><b>${escapeHtml(info.title)}</b><span>${escapeHtml(info.desc)}</span><span>${escapeHtml(info.tag)}</span></div>`;
  }

  function gameChatPeer() {
    const game = activeGame();
    if (!game) return null;
    const opponent = gameOpponent(game);
    if (!opponent?.id || opponent.id === state.identity.id) return null;
    return opponent;
  }

  function gameChatPreviewText(message) {
    if (!message) return "";
    if (message.deleted) return "Сообщение удалено";
    const text = message.kind === "sticker"
      ? (message.text || "Стикер")
      : String(message.text || "").replace(/\s+/g, " ").trim();
    if (text) return text.length > 90 ? `${text.slice(0, 90)}…` : text;
    const count = Array.isArray(message.attachments) ? message.attachments.length : 0;
    return count ? `📎 ${count} ${count === 1 ? "вложение" : "вложений"}` : "";
  }

  function renderGameMiniChat() {
    if (!dom.gameChat || !dom.gameChatShortcut) return;
    const opponent = gameChatPeer();
    if (!opponent) {
      dom.gameChat.hidden = true;
      dom.gameChatShortcut.hidden = true;
      runtime.gameChatPeer = "";
      if (dom.gameChatInput) dom.gameChatInput.value = "";
      return;
    }
    const peerId = opponent.id;
    if (runtime.gameChatPeer !== peerId) {
      runtime.gameChatPeer = peerId;
      if (dom.gameChatInput) dom.gameChatInput.value = "";
    }
    const contact = contactById(peerId) || opponent;
    dom.gameChat.hidden = false;
    dom.gameChatShortcut.hidden = false;
    dom.gameChat.classList.toggle("collapsed", !runtime.gameChatOpen);
    if (dom.gameChatName) dom.gameChatName.textContent = contact.name || "соперником";
    if (dom.gameChatToggle) {
      dom.gameChatToggle.innerHTML = `<i class="fas ${runtime.gameChatOpen ? "fa-chevron-up" : "fa-chevron-down"}"></i>`;
      dom.gameChatToggle.title = runtime.gameChatOpen ? "Свернуть чат" : "Развернуть чат";
    }
    const conversation = ensureConversation(peerId);
    let unread = Math.max(0, Number(conversation.unread) || 0);
    if (runtime.page === "games" && !runtime.appSession && runtime.gameChatOpen && unread > 0) {
      conversation.unread = 0;
      unread = 0;
      saveStateSoon();
      renderConversations();
      updateBadges();
    }
    if (dom.gameChatUnread) {
      dom.gameChatUnread.hidden = unread === 0;
      dom.gameChatUnread.textContent = unread > 99 ? "99+" : String(unread);
    }
    const messages = (conversation.messages || []).filter((message) => message && message.kind !== "system");
    const last = messages[messages.length - 1];
    if (dom.gameChatPreview) {
      const typing = runtime.typing.has(peerId);
      const preview = typing ? "печатает…" : gameChatPreviewText(last);
      dom.gameChatPreview.textContent = preview || (isOnline(contact) ? "в сети" : "нет сообщений");
      dom.gameChatPreview.classList.toggle("typing", typing);
      dom.gameChatPreview.title = typing ? "" : (preview || "");
    }
    if (!runtime.gameChatOpen) return;
    const element = dom.gameChatMessages;
    const nearBottom = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 48;
    const visible = messages.slice(-8);
    element.innerHTML = visible.length
      ? visible.map((message) => {
          const mine = message.mine === true;
          const text = gameChatPreviewText(message) || "Сообщение";
          const time = formatTime(message.at);
          return `<div class="dc-game-chat-msg ${mine ? "mine" : ""} ${message.deleted ? "deleted" : ""}">
            ${escapeHtml(text)}
            <small>${escapeHtml(time)}${mine ? ` · ${message.delivered ? "✓" : "…"}` : ""}</small>
          </div>`;
        }).join("")
      : `<div class="dc-game-chat-empty"><i class="fas fa-comment-dots"></i> Напишите другу — сообщение попадёт в мессенджер.</div>`;
    if (nearBottom) element.scrollTop = element.scrollHeight;
  }

  function toggleGameChat(force) {
    const opponent = gameChatPeer();
    if (!opponent) return;
    runtime.gameChatOpen = typeof force === "boolean" ? force : !runtime.gameChatOpen;
    if (runtime.gameChatOpen) {
      const conversation = ensureConversation(opponent.id);
      if (conversation.unread) {
        conversation.unread = 0;
        saveStateSoon();
      }
    }
    renderGameMiniChat();
    if (runtime.gameChatOpen) {
      setTimeout(() => {
        if (dom.gameChatMessages) dom.gameChatMessages.scrollTop = dom.gameChatMessages.scrollHeight;
        dom.gameChatInput?.focus();
      }, 30);
      renderConversations();
      updateBadges();
    }
  }

  function openGameChatInMessenger() {
    const opponent = gameChatPeer();
    if (!opponent) return;
    openChat(opponent.id);
    switchPage("messages");
  }

  function sendGameChatTyping() {
    const opponent = gameChatPeer();
    if (!opponent) return;
    if (now() - (runtime.lastGameTypingSent || 0) < 1400) return;
    runtime.lastGameTypingSent = now();
    try {
      sendToPeer(opponent.id, { kind: "typing", at: now() });
    } catch {
      /* typing is best effort */
    }
  }

  async function sendGameChatMessage() {
    const opponent = gameChatPeer();
    if (!opponent || !dom.gameChatInput) return;
    const peerId = opponent.id;
    const text = cleanText(dom.gameChatInput.value, MAX_MESSAGE);
    if (!text) return;
    if (botFromPeerId(peerId)) {
      handleBotUserMessage(peerId, text);
      dom.gameChatInput.value = "";
      renderGameMiniChat();
      return;
    }
    const envelope = await encryptDirectForPeer(peerId, text);
    if (!envelope) {
      toast("Сообщение не отправлено: у собеседника пока нет ключа E2EE", "error");
      return;
    }
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text,
      at: now(),
      mine: true,
      delivered: false,
      kind: "chat",
      replyTo: null,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      encrypted: true,
      e2ee: envelope,
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, message);
    dom.gameChatInput.value = "";
    runtime.gameChatOpen = true;
    renderGameMiniChat();
    try {
      sendToPeer(peerId, {
        kind: "chat",
        id: message.id,
        text: "",
        e2ee: envelope,
        at: message.at,
        replyTo: null,
        expiresAt: message.expiresAt,
      });
    } catch (error) {
      toast(error.message || "Сообщение не отправлено", "error");
    }
  }

  function renderGames() {
    if (!dom.gameFriends) return;
    renderGameMiniChat();
    renderGameTypePicker();
    const query = runtime.gameSearch.trim().toLowerCase();
    const contacts = [...directContacts(), ...visibleChainContacts()]
      .filter((contact) => query === "" || contact.name.toLowerCase().includes(query));
    dom.gameFriends.innerHTML = contacts.length
      ? contacts.map((contact) => `
        <button type="button" class="dc-game-friend ${runtime.selectedGamePeer === contact.id ? "selected" : ""}" data-game-peer="${escapeAttr(contact.id)}">
          ${avatarMarkup(contact, "dc-avatar-sm")}
          <span class="dc-game-friend-main"><b>${escapeHtml(contact.name)}</b><small>${escapeHtml(isOnline(contact) ? (contact.direct ? "в сети" : `${contact.hops} рук.`) : "не в сети")}</small></span>
          <span class="dc-icon-button" data-game-invite="${escapeAttr(contact.id)}" title="Пригласить"><i class="fas fa-paper-plane"></i></span>
        </button>`).join("")
      : `<div class="dc-game-history-empty">${query ? "Ничего не найдено" : "Пока нет друзей для игры"}</div>`;

    const game = activeGame();
    if (!game) {
      const info = gameInfo(runtime.selectedGameType);
      dom.gameTitle.textContent = info.title;
      dom.gameTypeLabel.textContent = `P2P · ${info.tag}`;
      dom.gameStatus.textContent = "Выберите друга в списке и отправьте приглашение.";
      dom.gameOpponentName.textContent = "Соперник";
      dom.gameOpponentRoute.textContent = "выберите друга";
      setAvatar(dom.gameOpponentAvatar, { id: "game-placeholder", name: "Соперник", color: "#64748b", emoji: "VS" });
      dom.ticWrap.hidden = runtime.selectedGameType !== "tic";
      dom.rpsWrap.hidden = runtime.selectedGameType !== "rps";
      if (dom.gameStage) {
        dom.gameStage.hidden = runtime.selectedGameType === "tic" || runtime.selectedGameType === "rps";
        if (!dom.gameStage.hidden) renderStagePreview(runtime.selectedGameType);
      }
      if (runtime.selectedGameType === "tic") {
        dom.gameBoard.innerHTML = Array.from({ length: 9 }, (_, index) => `<button type="button" class="dc-tic-cell" data-tic-cell="${index}" disabled></button>`).join("");
      }
      dom.gameScores.innerHTML = `<span><b>0</b> вы</span><span><b>0</b> соперник</span><span><b>0</b> ничьи</span>`;
      dom.gameLeave.hidden = true;
      dom.gameReset.disabled = true;
      dom.rpsResult.textContent = "Выберите ход.";
      renderGameHistory();
      return;
    }
    const opponent = gameOpponent(game);
    const info = gameInfo(game.type);
    dom.gameTitle.textContent = info.title;
    dom.gameTypeLabel.textContent = `P2P · ${info.tag}`;
    dom.gameOpponentName.textContent = opponent.name;
    dom.gameOpponentRoute.textContent = opponent.direct === false || !opponent.direct ? `${opponent.hops || 2} рук. по цепочке` : "прямое соединение";
    setAvatar(dom.gameOpponentAvatar, opponent);
    dom.ticWrap.hidden = game.type !== "tic";
    dom.rpsWrap.hidden = game.type !== "rps";
    if (dom.gameStage) dom.gameStage.hidden = game.type === "tic" || game.type === "rps";
    dom.gameLeave.hidden = false;
    dom.gameReset.disabled = game.hostId !== state.identity.id;
    if (game.type === "tic") {
      dom.gameStatus.textContent = game.status === "invited"
        ? "Ожидаем подтверждения соперника..."
        : game.status === "won"
          ? (game.winner === (game.hostId === state.identity.id ? "X" : "O") ? "Вы победили!" : "Соперник победил")
          : game.status === "draw"
            ? "Ничья"
            : game.status === "left"
              ? "Партия завершена"
              : isMyGameTurn(game)
                ? "Ваш ход"
                : "Ход соперника";
      dom.gameBoard.innerHTML = game.board.map((cell, index) => {
        const myMark = game.hostId === state.identity.id ? "X" : "O";
        const disabled = game.status !== "playing" || !isMyGameTurn(game) || cell !== "";
        const win = game.winLine.includes(index);
        return `<button type="button" class="dc-tic-cell ${cell === "X" ? "x" : cell === "O" ? "o" : ""} ${win ? "win" : ""}" data-tic-cell="${index}" ${disabled ? "disabled" : ""}>${escapeHtml(cell)}</button>`;
      }).join("");
      dom.gameScores.innerHTML = `
        <span><b>${game.hostId === state.identity.id ? game.hostScore : game.guestScore}</b> вы</span>
        <span><b>${game.hostId === state.identity.id ? game.guestScore : game.hostScore}</b> соперник</span>
        <span><b>${game.draws || 0}</b> ничьи</span>`;
    } else if (game.type === "rps") {
      const mine = game.hostId === state.identity.id ? game.rps.hostChoice : game.rps.guestChoice;
      const theirs = game.hostId === state.identity.id ? game.rps.guestChoice : game.rps.hostChoice;
      dom.gameStatus.textContent = game.status === "invited"
        ? "Ожидаем подтверждения соперника..."
        : game.rps.resolved
          ? rpsOutcome(game)
          : mine
            ? "Ждём ход соперника..."
            : "Выберите камень, ножницы или бумагу";
      $$("#rps-wrap [data-rps]").forEach((button) => {
        button.classList.toggle("selected", button.dataset.rps === mine);
        button.disabled = game.status !== "playing" || game.rps.resolved || Boolean(mine);
      });
      dom.rpsResult.textContent = game.rps.resolved
        ? `${rpsLabel(mine)} · ${rpsLabel(theirs)} — ${rpsOutcome(game)}`
        : mine
          ? `Ваш выбор: ${rpsLabel(mine)}`
          : "Выберите ход.";
      dom.gameScores.innerHTML = `
        <span><b>${game.hostId === state.identity.id ? game.rps.hostScore : game.rps.guestScore}</b> вы</span>
        <span><b>${game.hostId === state.identity.id ? game.rps.guestScore : game.rps.hostScore}</b> соперник</span>
        <span><b>${game.rps.draws}</b> ничьи</span>`;
    } else {
      dom.gameStatus.textContent = gameStageStatus(game);
      renderGameStage(game);
      dom.gameScores.innerHTML = gameScoresMarkup(game);
    }
    renderGameHistory();
  }

  function rpsLabel(choice) {
    return choice === "rock" ? "камень" : choice === "scissors" ? "ножницы" : choice === "paper" ? "бумага" : "—";
  }

  function renderGameHistory() {
    if (!dom.gameHistory) return;
    const games = Object.values(state.games)
      .filter((game) => game && (game.hostId === state.identity.id || game.guestId === state.identity.id))
      .sort((first, second) => second.updatedAt - first.updatedAt)
      .slice(0, 30);
    dom.gameHistory.innerHTML = games.length
      ? games.map((game) => {
          const opponent = gameOpponent(game);
          const status = game.status === "invited"
            ? "ожидает"
            : game.status === "playing"
              ? "идёт"
              : game.status === "won"
                ? "завершена"
                : game.status === "draw"
                  ? "ничья"
                  : game.status === "left"
                    ? "закрыта"
                    : game.status;
          return `<button type="button" class="dc-game-history-item" data-game-select="${escapeAttr(game.id)}">
            <b>${escapeHtml(gameInfo(game.type).title)} · ${escapeHtml(opponent.name)}</b>
            <span>${escapeHtml(status)} · ${escapeHtml(relative(game.updatedAt))}</span>
          </button>`;
        }).join("")
      : `<div class="dc-game-history-empty">Пока нет партий</div>`;
  }

  function groupRoleLabel(role) {
    return role === "owner" ? "владелец" : role === "admin" ? "админ" : role === "subscriber" ? "подписчик" : "участник";
  }

  function groupTypeLabel(type) {
    return type === "channel" ? "канал" : type === "room" ? "комната" : type === "chat" ? "групповой чат" : "группа";
  }

  function groupAvatarMarkup(group, className = "") {
    const color = safeColor(group.color, colorFor(group.id));
    return `<span class="dc-avatar ${className}" style="--avatar-color:${color}">${group.avatar
      ? `<img data-attach-id="${escapeAttr(group.avatar.id)}" alt="" />`
      : escapeHtml(initials(group.name))}</span>`;
  }

  function groupCoverMarkup(group) {
    return group.cover
      ? `<img data-attach-id="${escapeAttr(group.cover.id)}" alt="${escapeAttr(group.name)}" />`
      : "";
  }

  function groupUnreadTotal() {
    return Object.values(state.groups)
      .filter((group) => group.type !== "room")
      .reduce((total, group) => total + (Number(group.unread) || 0) + (group.pendingInvite ? 1 : 0), 0);
  }

  function renderGroups() {
    if (!dom.groupList) return;
    const active = runtime.activeGroup ? groupById(runtime.activeGroup) : null;
    if (!active) {
      runtime.activeGroup = "";
      runtime.groupSettingsId = "";
      dom.groupsListView.hidden = false;
      dom.groupDetailView.hidden = true;
      renderGroupList();
      return;
    }
    dom.groupsListView.hidden = true;
    dom.groupDetailView.hidden = false;
    if (active.avatar) {
      dom.groupAvatar.innerHTML = `<img data-attach-id="${escapeAttr(active.avatar.id)}" alt="" />`;
      requestGroupPhoto(active, active.avatar);
    } else {
      setAvatar(dom.groupAvatar, { id: active.id, name: active.name, color: active.color, emoji: "" });
    }
    dom.groupAvatar.style.setProperty("--avatar-color", active.color);
    if (dom.groupCover) {
      dom.groupCover.hidden = !active.cover;
      dom.groupCover.innerHTML = groupCoverMarkup(active);
      if (active.cover) requestGroupPhoto(active, active.cover);
    }
    void hydrateAttachments(dom.groupDetailView);
    dom.groupTypeBadge.textContent = groupTypeLabel(active.type);
    dom.groupTypeBadge.classList.toggle("channel", active.type === "channel");
    const role = groupRole(active);
    dom.groupRoleBadge.textContent = active.pendingInvite ? "приглашение" : groupRoleLabel(role);
    dom.groupName.textContent = active.name;
    dom.groupDescription.textContent = active.description || "Без описания";
    dom.groupOwnerName.textContent = active.ownerName;
    dom.groupMemberCount.textContent = String(Object.keys(active.members).length);
    dom.groupPending.hidden = !active.pendingInvite;
    dom.groupNormal.hidden = Boolean(active.pendingInvite);
    if (active.pendingInvite) {
      dom.groupPendingText.textContent = `${active.pendingInvite.fromName} приглашает вас в «${active.name}».`;
      dom.groupLeaveBtn.hidden = true;
      dom.groupInviteBtn.hidden = true;
    } else {
      dom.groupLeaveBtn.hidden = false;
      dom.groupInviteBtn.hidden = !groupCanManage(active);
      dom.groupLeaveBtn.innerHTML = active.ownerId === state.identity.id
        ? `<i class="fas fa-trash"></i> Удалить`
        : `<i class="fas fa-right-from-bracket"></i> Выйти`;
    }
    const canGroupCall = active.type === "group" && !active.pendingInvite;
    dom.groupCallBtn.hidden = !canGroupCall;
    dom.groupVideoCallBtn.hidden = !canGroupCall;
    dom.groupPostComposer.hidden = !groupCanPost(active);
    dom.groupPostInput.disabled = !groupCanPost(active);
    dom.groupPostHint.textContent = active.type === "channel"
      ? (groupCanPost(active) ? "Публикация появится у всех подписчиков" : "В этом канале публикует только владелец")
      : "Ctrl+Enter — отправить · Shift+Enter — новая строка";
    if (!active.pendingInvite && active.type === "channel" && runtime.groupTab === "chat") {
      runtime.groupTab = "posts";
    }
    if (active.ownerId !== state.identity.id && runtime.groupTab === "requests") {
      runtime.groupTab = "posts";
    }
    $$("#group-tabs [data-group-tab]").forEach((button) => {
      const tab = button.dataset.groupTab;
      button.hidden = (active.type === "channel" && tab === "chat") ||
        (tab === "requests" && active.ownerId !== state.identity.id);
      button.classList.toggle("active", tab === runtime.groupTab);
    });
    $$("#group-detail-view [data-group-panel]").forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.groupPanel === runtime.groupTab);
    });
    if (runtime.groupTab === "posts") {
      const signature = `${active.id}|${active.posts.length}|${active.posts.map((post) => `${post.id}:${post.pinned ? 1 : 0}:${post.likes.length}:${post.comments.length}:${post.poll ? post.poll.options.map((option) => option.votes.length).join("-") : ""}`).join(",")}`;
      if (runtime.groupPostsSignature !== signature) {
        runtime.groupPostsSignature = signature;
        renderGroupPosts(active);
      }
    }
    if (runtime.groupTab === "chat") {
      const signature = `${active.id}|${active.messages.length}|${active.messages[active.messages.length - 1]?.id || ""}`;
      if (runtime.groupChatSignature !== signature) {
        runtime.groupChatSignature = signature;
        renderGroupChat(active);
      }
    }
    if (runtime.groupTab === "requests") renderGroupRequests(active);
    if (runtime.groupTab === "activity") renderGroupActivity(active);
    if (runtime.groupTab === "articles") renderGroupArticles(active);
    if (runtime.groupTab === "forum") renderGroupForum(active);
    if (runtime.groupTab === "albums") renderGroupAlbums(active);
    if (runtime.groupTab === "members") {
      const signature = `${active.id}|${Object.values(active.members).map((member) => `${member.id}:${member.role}:${member.name}`).join(",")}`;
      if (runtime.groupMembersSignature !== signature) {
        runtime.groupMembersSignature = signature;
        renderGroupMembers(active);
      }
    }
    if (runtime.groupTab === "settings") renderGroupSettings(active);
    updateBadges();
  }

  function renderPublicDirectory() {
    if (!dom.groupPublicSection || !dom.groupPublicList) return;
    const cards = Object.values(state.groupDirectory)
      .filter((card) => !state.groups[card.id] && contactById(card.ownerId))
      .sort((first, second) => (second.updatedAt || 0) - (first.updatedAt || 0))
      .slice(0, 24);
    dom.groupPublicSection.hidden = !cards.length;
    dom.groupPublicList.innerHTML = cards.map((card) => `
      <div class="dc-public-card">
        ${groupAvatarMarkup(card)}
        <div class="dc-public-card-main">
          <b>${escapeHtml(card.name)}</b>
          <small>${escapeHtml(card.description || groupTypeLabel(card.type))} · ${card.memberCount} уч. · ${escapeHtml(contactById(card.ownerId)?.name || card.ownerName)}</small>
        </div>
        <button type="button" class="btn btn-secondary" data-join-public="${escapeAttr(card.id)}"><i class="fas fa-right-to-bracket"></i> Вступить</button>
      </div>`).join("");
    for (const card of cards) {
      if (card.avatar) requestGroupPhoto(card, card.avatar);
    }
    void hydrateAttachments(dom.groupPublicList);
  }

  function renderGroupList() {
    renderPublicDirectory();
    const groups = Object.values(state.groups)
      .filter((group) => group.type !== "room" && group.type !== "chat")
      .sort((first, second) => {
        const pendingDelta = Number(Boolean(second.pendingInvite)) - Number(Boolean(first.pendingInvite));
        if (pendingDelta !== 0) return pendingDelta;
        return (second.lastAt || second.updatedAt) - (first.lastAt || first.updatedAt);
      });
    if (!groups.length) {
      dom.groupList.innerHTML = `<div class="dc-empty dc-group-empty"><i class="fas fa-users"></i><h3>Пока нет сообществ</h3><p>Создайте группу для общения и постов или канал для публикаций.</p><button type="button" class="btn btn-primary" id="group-empty-create"><i class="fas fa-plus"></i> Создать сообщество</button></div>`;
      $("#group-empty-create")?.addEventListener("click", openCreateGroupDialog);
      return;
    }
    dom.groupList.innerHTML = groups.map((group) => `
      <button type="button" class="dc-group-card" data-group-open="${escapeAttr(group.id)}">
        ${groupAvatarMarkup(group)}
        <span class="dc-group-card-main">
          <b>${escapeHtml(group.name)}</b>
          <small>${escapeHtml(group.description || groupTypeLabel(group.type))}</small>
          <span class="dc-group-card-meta">
            <span class="dc-group-type ${group.type === "channel" ? "channel" : ""}">${groupTypeLabel(group.type)}</span>
            <span class="dc-group-role">${escapeHtml(group.pendingInvite ? "приглашение" : groupRoleLabel(groupRole(group)))}</span>
            <span class="dc-muted">${Object.keys(group.members).length} уч.</span>
          </span>
        </span>
        ${group.unread > 0 ? `<span class="dc-group-unread">${group.unread > 99 ? "99+" : group.unread}</span>` : ""}
        ${group.pendingInvite ? `<span class="dc-group-unread">!</span>` : ""}
      </button>`).join("");
    $$("[data-group-open]", dom.groupList).forEach((button) => {
      button.addEventListener("click", () => openGroup(button.dataset.groupOpen));
    });
    for (const group of groups) {
      if (group.avatar) requestGroupPhoto(group, group.avatar);
    }
    void hydrateAttachments(dom.groupList);
  }

  function renderGroupPosts(group) {
    if (!dom.groupPostsList) return;
    if (!group.posts.length) {
      dom.groupPostsList.innerHTML = `<div class="dc-empty"><i class="fas fa-newspaper"></i><h3>Пока нет постов</h3><p>${groupCanPost(group) ? "Опубликуйте первый пост." : "Владелец ещё ничего не опубликовал."}</p></div>`;
      return;
    }
    const orderedPosts = [...group.posts].sort((first, second) => {
      const pinDelta = Number(Boolean(second.pinned)) - Number(Boolean(first.pinned));
      if (pinDelta !== 0) return pinDelta;
      if (first.pinned && second.pinned) return (second.pinnedAt || second.at) - (first.pinnedAt || first.at);
      return 0;
    });
    dom.groupPostsList.innerHTML = orderedPosts.map((post) => {
      const authorContact = contactById(post.authorId);
      const author = post.authorId === state.identity.id
        ? state.identity
        : authorContact || {
            id: post.authorId,
            name: post.authorName,
            color: colorFor(post.authorId),
            emoji: "",
            avatar: null,
          };
      const liked = (post.likes || []).includes(state.identity.id);
      const media = (post.attachments || []).map((photo) =>
        `<div class="dc-group-post-media-item">${photo.kind === "video"
          ? `<video data-attach-id="${escapeAttr(photo.id)}" controls preload="metadata"></video>`
          : `<img data-attach-id="${escapeAttr(photo.id)}" alt="${escapeAttr(photo.name)}" loading="lazy" />`}</div>`).join("");
      return `
        <article class="glass-card dc-group-post ${post.pinned ? "pinned" : ""}" data-group-post="${escapeAttr(post.id)}">
          ${post.pinned ? `<span class="dc-group-post-pin"><i class="fas fa-thumbtack"></i> закреплено</span>` : ""}
          <div class="dc-group-post-head">
            ${avatarMarkup(author)}
            <div class="dc-group-post-author"><b>${escapeHtml(post.authorName)}</b><small>${escapeHtml(relative(post.at))}</small></div>
          </div>
          ${post.text ? `<div class="dc-group-post-text">${escapeHtml(post.text)}</div>` : ""}
          ${media ? `<div class="dc-group-post-media">${media}</div>` : ""}
          ${groupPollMarkup(post)}
          <div class="dc-group-post-actions">
            <button type="button" class="dc-group-post-action ${liked ? "liked" : ""}" data-group-like="${escapeAttr(post.id)}"><i class="${liked ? "fas" : "far"} fa-heart"></i> ${post.likes?.length || 0}</button>
            <button type="button" class="dc-group-post-action" data-group-comment-focus="${escapeAttr(post.id)}"><i class="far fa-comment"></i> ${post.comments.length}</button>
            ${groupCanManage(group) ? `<button type="button" class="dc-group-post-action dc-group-post-pin-btn" data-group-pin-post="${escapeAttr(post.id)}"><i class="fas fa-thumbtack"></i> ${post.pinned ? "Открепить" : "Закрепить"}</button>` : ""}
          </div>
          ${post.comments.length ? `<div class="dc-group-comments">${post.comments.map((comment) => `<div class="dc-group-comment"><b>${escapeHtml(comment.authorName)}</b>${escapeHtml(comment.text)}</div>`).join("")}</div>` : ""}
          <div class="dc-group-comment-bar">
            <input type="text" maxlength="2000" placeholder="Комментарий..." data-group-comment-input="${escapeAttr(post.id)}" />
            <button type="button" data-group-comment-send="${escapeAttr(post.id)}" title="Отправить"><i class="fas fa-paper-plane"></i></button>
          </div>
        </article>`;
    }).join("");
    for (const post of group.posts) {
      for (const photo of post.attachments || []) requestGroupPhoto(group, photo);
    }
    void hydrateAttachments(dom.groupPostsList);
  }

  function groupPollMarkup(post) {
    if (!post.poll || !Array.isArray(post.poll.options)) return "";
    const total = post.poll.options.reduce((sum, option) => sum + (option.votes?.length || 0), 0);
    return `<div class="dc-group-poll" data-group-poll="${escapeAttr(post.id)}">
      <b>${escapeHtml(post.poll.question)}</b>
      ${post.poll.options.map((option) => {
        const votes = option.votes?.length || 0;
        const percent = total > 0 ? Math.round((votes / total) * 100) : 0;
        const mine = option.votes?.includes(state.identity.id);
        return `<button type="button" class="dc-poll-option ${mine ? "voted" : ""}" data-group-vote="${escapeAttr(option.id)}">
          <span class="dc-poll-bar"><span style="width:${percent}%"></span></span>
          <span>${escapeHtml(option.text)}</span>
          <small>${votes} · ${percent}%</small>
        </button>`;
      }).join("")}
      <small class="dc-muted">${total} голосов</small>
    </div>`;
  }

  function renderGroupRequests(group) {
    if (!dom.groupRequestsList) return;
    const requests = Object.values(group.requests || {});
    dom.groupRequestsList.innerHTML = requests.length
      ? requests.map((request) => `<div class="dc-group-member">
          ${avatarMarkup(contactById(request.id) || { id: request.id, name: request.name, color: colorFor(request.id), emoji: "" })}
          <div class="dc-group-member-main"><b>${escapeHtml(request.name)}</b><small>просит вступить · ${escapeHtml(relative(request.at))}</small></div>
          <div class="dc-group-member-actions">
            <button type="button" class="dc-icon-button" data-group-approve="${escapeAttr(request.id)}" title="Принять"><i class="fas fa-check"></i></button>
            <button type="button" class="dc-icon-button" data-group-reject="${escapeAttr(request.id)}" title="Отклонить"><i class="fas fa-xmark"></i></button>
          </div>
        </div>`).join("")
      : `<div class="dc-empty"><i class="fas fa-user-clock"></i><h3>Заявок нет</h3><p>Заявки на вступление по коду появятся здесь.</p></div>`;
  }

  function renderGroupActivity(group) {
    if (!dom.groupActivityList) return;
    const events = [];
    for (const member of Object.values(group.members)) {
      events.push({ at: member.joinedAt, icon: "fa-user-plus", text: `${member.name} присоединился` });
    }
    for (const post of group.posts) {
      events.push({ at: post.at, icon: "fa-newspaper", text: `${post.authorName}: ${post.text.slice(0, 120)}` });
    }
    for (const message of group.messages) {
      events.push({ at: message.at, icon: "fa-comment", text: `${message.fromName}: ${message.text.slice(0, 120)}` });
    }
    for (const article of group.articles || []) {
      events.push({ at: article.at, icon: "fa-book-open", text: `${article.authorName} опубликовал статью «${article.title}»` });
    }
    for (const thread of group.forum || []) {
      events.push({ at: thread.at, icon: "fa-comments", text: `${thread.authorName} создал тему «${thread.title}»` });
    }
    events.sort((first, second) => second.at - first.at);
    dom.groupActivityList.innerHTML = events.length
      ? events.slice(0, 80).map((event) => `<div class="dc-group-activity-item"><i class="fas ${event.icon}"></i><span>${escapeHtml(event.text)}</span><time class="dc-muted">${escapeHtml(relative(event.at))}</time></div>`).join("")
      : `<div class="dc-empty"><i class="fas fa-chart-line"></i><h3>Пока тихо</h3><p>Активность появится после первых постов и сообщений.</p></div>`;
  }

  function renderGroupArticles(group) {
    if (!dom.groupArticlesList) return;
    const articles = group.articles || [];
    dom.groupArticlesList.innerHTML = articles.length
      ? articles.slice().reverse().map((article) => `<article class="glass-card dc-group-article">
          <h3>${escapeHtml(article.title)}</h3>
          <small>${escapeHtml(article.authorName)} · ${escapeHtml(relative(article.at))}</small>
          <p>${escapeHtml(article.text.slice(0, 1000))}${article.text.length > 1000 ? "…" : ""}</p>
        </article>`).join("")
      : `<div class="dc-empty"><i class="fas fa-book-open"></i><h3>Нет статей</h3><p>Опубликуйте первую статью сообщества.</p></div>`;
  }

  function renderGroupForum(group) {
    if (!dom.groupForumList) return;
    const thread = runtime.activeForumThread ? group.forum?.find((item) => item.id === runtime.activeForumThread) : null;
    if (thread) {
      dom.groupForumList.hidden = true;
      dom.groupForumThread.hidden = false;
      dom.groupForumTitle.textContent = thread.title;
      dom.groupForumReplies.innerHTML = `
        <div class="dc-group-forum-reply"><b>${escapeHtml(thread.authorName)}</b>${escapeHtml(thread.text)}</div>
        ${thread.replies.map((reply) => `<div class="dc-group-forum-reply"><b>${escapeHtml(reply.authorName)} · ${escapeHtml(relative(reply.at))}</b>${escapeHtml(reply.text)}</div>`).join("")}`;
      return;
    }
    dom.groupForumList.hidden = false;
    dom.groupForumThread.hidden = true;
    const threads = group.forum || [];
    dom.groupForumList.innerHTML = threads.length
      ? threads.slice().reverse().map((item) => `<article class="glass-card dc-group-thread" data-group-thread="${escapeAttr(item.id)}">
          <div class="dc-group-thread-head"><div><h3>${escapeHtml(item.title)}</h3><small>${escapeHtml(item.authorName)} · ${escapeHtml(relative(item.at))}</small></div><span class="dc-group-thread-meta">${item.replies.length} ответов</span></div>
          <p class="dc-muted">${escapeHtml(item.text.slice(0, 220))}</p>
        </article>`).join("")
      : `<div class="dc-empty"><i class="fas fa-comments"></i><h3>Нет тем</h3><p>Создайте первую тему форума.</p></div>`;
  }

  function renderGroupAlbums(group) {
    if (!dom.groupAlbumsList) return;
    const album = groupAlbumById(group, runtime.activeAlbum);
    if (album) {
      dom.groupAlbumsList.hidden = true;
      dom.groupAlbumView.hidden = false;
      dom.groupAlbumTitle.textContent = album.name;
      const photos = album.photos || [];
      dom.groupAlbumPhotos.innerHTML = photos.length
        ? photos.map((photo) => `<div class="dc-group-album-photo" title="${escapeAttr(photo.name)}">
            ${photo.kind === "video"
              ? `<video data-attach-id="${escapeAttr(photo.id)}" controls preload="metadata"></video>`
              : `<img data-attach-id="${escapeAttr(photo.id)}" alt="${escapeAttr(photo.name)}" loading="lazy" />`}
            <div class="loading" data-album-loading="${escapeAttr(photo.id)}">загрузка…</div>
            <small>${escapeHtml(photo.authorName)}</small>
          </div>`).join("")
        : `<div class="dc-empty"><i class="fas fa-images"></i><h3>Альбом пуст</h3><p>Добавьте первые фото или видео.</p></div>`;
      for (const photo of photos) requestGroupPhoto(group, photo);
      void hydrateAttachments(dom.groupAlbumPhotos).then(() => {
        for (const photo of photos) {
          const loading = [...dom.groupAlbumPhotos.querySelectorAll("[data-album-loading]")]
            .find((element) => element.dataset.albumLoading === photo.id);
          if (loading) loading.remove();
        }
      });
      return;
    }
    dom.groupAlbumsList.hidden = false;
    dom.groupAlbumView.hidden = true;
    const albums = group.albums || [];
    dom.groupAlbumsList.innerHTML = albums.length
      ? albums.map((item) => {
          const covers = item.photos.slice(0, 3);
          return `<button type="button" class="dc-group-album-card" data-group-album="${escapeAttr(item.id)}">
            <span class="dc-group-album-cover">
              ${covers.length
                ? covers.map((photo) => photo.kind === "video"
                  ? `<video data-attach-id="${escapeAttr(photo.id)}" muted></video>`
                  : `<img data-attach-id="${escapeAttr(photo.id)}" alt="" />`).join("")
                : `<span class="dc-avatar" style="--avatar-color:${safeColor(group.color, colorFor(item.id))}">${escapeHtml(initials(item.name))}</span>`}
            </span>
            <b>${escapeHtml(item.name)}</b>
            <small>${item.photos.length} файлов</small>
          </button>`;
        }).join("")
      : `<div class="dc-empty dc-group-empty"><i class="fas fa-images"></i><h3>Нет альбомов</h3><p>Создайте первый альбом сообщества.</p></div>`;
    for (const item of albums) {
      for (const photo of item.photos.slice(0, 3)) requestGroupPhoto(group, photo);
    }
    void hydrateAttachments(dom.groupAlbumsList);
  }

  function renderGroupChat(group) {
    if (!dom.groupChatMessages) return;
    renderGroupReply();
    if (group.type === "channel") {
      dom.groupChatMessages.innerHTML = `<div class="dc-empty"><i class="fas fa-bullhorn"></i><h3>В канале нет чата</h3><p>Подписчики читают публикации и оставляют комментарии.</p></div>`;
      return;
    }
    if (!group.messages.length) {
      dom.groupChatMessages.innerHTML = `<div class="dc-empty"><i class="fas fa-comments"></i><h3>Чат пуст</h3><p>Напишите первое сообщение.</p></div>`;
      return;
    }
    dom.groupChatMessages.innerHTML = group.messages.map((message) => {
      const mine = message.from === state.identity.id;
      const sticker = message.sticker ? stickerById(message.sticker) : null;
      const attachments = (message.attachments || []).map(attachmentMarkup).join("");
      const reactions = Object.entries(message.reactions || {}).filter(([, users]) => Array.isArray(users) && users.length > 0);
      return `
        <div class="dc-group-chat-msg ${mine ? "mine" : ""}" data-group-chat-id="${escapeAttr(message.id)}">
          ${mine ? "" : `<span class="dc-group-chat-author">${escapeHtml(message.fromName)}</span>`}
          ${message.replyTo ? `<div class="dc-group-chat-quote"><b>${escapeHtml(message.replyTo.authorName || "Участник")}</b><span>${escapeHtml(message.replyTo.text || "")}</span></div>` : ""}
          ${attachments ? `<div class="dc-group-chat-attachments">${attachments}</div>` : ""}
          ${sticker || message.text ? `<div class="dc-group-chat-bubble ${sticker ? "sticker" : ""}">${escapeHtml(sticker ? sticker.emoji : message.text)}</div>` : ""}
          <div class="dc-group-chat-meta">
            <span class="dc-group-chat-time">${escapeHtml(formatTime(message.at))}</span>
            <button type="button" class="dc-group-chat-more" data-group-chat-menu="${escapeAttr(message.id)}" title="Действия"><i class="fas fa-ellipsis"></i></button>
          </div>
          ${reactions.length ? `<div class="dc-group-chat-reactions">${reactions.map(([emoji, users]) => `<button type="button" class="dc-group-reaction ${users.includes(state.identity.id) ? "mine" : ""}" data-group-reaction="${escapeAttr(emoji)}" title="${escapeAttr(users.length + " реакций")}">${escapeHtml(emoji)} <b>${users.length}</b></button>`).join("")}<button type="button" class="dc-group-reaction-add" data-group-reaction-add title="Добавить реакцию"><i class="fas fa-plus"></i></button></div>` : `<div class="dc-group-chat-reactions dc-group-chat-reactions-empty"><button type="button" class="dc-group-reaction-add" data-group-reaction-add title="Добавить реакцию"><i class="fas fa-face-smile"></i></button></div>`}
        </div>`;
    }).join("");
    for (const message of group.messages) {
      for (const attachment of message.attachments || []) requestGroupPhoto(group, attachment);
    }
    void hydrateAttachments(dom.groupChatMessages);
    requestAnimationFrame(() => {
      dom.groupChatMessages.scrollTop = dom.groupChatMessages.scrollHeight;
    });
  }

  function renderGroupMembers(group) {
    if (!dom.groupMembersList) return;
    const owner = group.ownerId === state.identity.id;
    const order = { owner: 0, admin: 1, member: 2, subscriber: 3 };
    const members = Object.values(group.members).sort((first, second) =>
      (order[first.role] ?? 4) - (order[second.role] ?? 4) || first.name.localeCompare(second.name),
    );
    dom.groupMembersList.innerHTML = members.map((member) => {
      const contact = contactById(member.id);
      const online = member.id === state.identity.id || isOnline(contact);
      const canManage = owner && member.id !== state.identity.id;
      return `
        <div class="dc-group-member">
          ${avatarMarkup(contact || { id: member.id, name: member.name, color: colorFor(member.id), emoji: "" })}
          <div class="dc-group-member-main">
            <b>${escapeHtml(member.name)}${member.id === state.identity.id ? " · вы" : ""}</b>
            <small>${escapeHtml(groupRoleLabel(member.role))}${online ? " · в сети" : ""}</small>
          </div>
          ${canManage ? `<div class="dc-group-member-actions">
            <button type="button" class="dc-icon-button" data-group-role="${escapeAttr(member.id)}" data-group-role-value="${member.role === "admin" ? "member" : "admin"}" title="${member.role === "admin" ? "Снять админа" : "Сделать админом"}"><i class="fas ${member.role === "admin" ? "fa-user-minus" : "fa-user-shield"}"></i></button>
            <button type="button" class="dc-icon-button" data-group-kick="${escapeAttr(member.id)}" title="Исключить"><i class="fas fa-user-xmark"></i></button>
          </div>` : ""}
        </div>`;
    }).join("");
  }

  function renderGroupSettings(group) {
    if (!dom.groupSettingsOwner) return;
    const owner = group.ownerId === state.identity.id;
    dom.groupSettingsOwner.hidden = !owner;
    if (dom.groupMediaSettings) dom.groupMediaSettings.hidden = !owner;
    const inviteCard = dom.groupInviteList?.closest(".dc-group-invite-card");
    if (inviteCard) inviteCard.hidden = !groupCanManage(group);
    if (dom.groupInviteCode) dom.groupInviteCode.value = groupInviteCode(group);
    if (owner) {
      if (runtime.groupSettingsId !== group.id) {
        runtime.groupSettingsId = group.id;
        dom.groupSettingsName.value = group.name;
        dom.groupSettingsDescription.value = group.description;
        dom.groupSettingsColor.value = isHexColor(group.color) ? group.color : "#7aa2ff";
      }
      if (dom.groupSettingsPublic) dom.groupSettingsPublic.checked = group.public === true;
      if (dom.groupAvatarPreview) {
        dom.groupAvatarPreview.innerHTML = group.avatar
          ? `<img data-attach-id="${escapeAttr(group.avatar.id)}" alt="" />`
          : escapeHtml(initials(group.name));
        if (group.avatar) requestGroupPhoto(group, group.avatar);
      }
      if (dom.groupCoverPreview) {
        dom.groupCoverPreview.innerHTML = group.cover
          ? `<img data-attach-id="${escapeAttr(group.cover.id)}" alt="" />`
          : "нет обложки";
        if (group.cover) requestGroupPhoto(group, group.cover);
      }
      void hydrateAttachments(dom.groupMediaSettings);
    }
    renderGroupInviteList(group);
    renderGroupBans(group);
    dom.groupDangerText.textContent = owner
      ? "Удаление сообщества отключит всех участников. Это действие необратимо."
      : "Вы можете выйти из сообщества в любой момент.";
    dom.groupDangerBtn.innerHTML = owner
      ? `<i class="fas fa-trash"></i> Удалить сообщество`
      : `<i class="fas fa-right-from-bracket"></i> Выйти`;
  }

  function renderGroupBans(group) {
    if (!dom.groupBanCard || !dom.groupBanList) return;
    const owner = group.ownerId === state.identity.id;
    dom.groupBanCard.hidden = !owner;
    if (!owner) return;
    const banned = group.banned || [];
    dom.groupBanList.innerHTML = banned.length
      ? banned.map((id) => {
          const name = contactById(id)?.name || `Пользователь ${id.slice(-6)}`;
          return `<div class="dc-group-invite-friend">
            ${avatarMarkup({ id, name, color: colorFor(id), emoji: "" })}
            <div class="dc-group-invite-friend-main"><b>${escapeHtml(name)}</b><small>заблокирован</small></div>
            <button type="button" class="btn btn-secondary" data-group-unban="${escapeAttr(id)}"><i class="fas fa-unlock"></i> Разблокировать</button>
          </div>`;
        }).join("")
      : `<div class="dc-game-history-empty">Заблокированных нет.</div>`;
  }

  async function uploadGroupBranding(groupId, which, file) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id || !file) return;
    const maxSize = which === "avatar" ? 8 * 1024 * 1024 : 16 * 1024 * 1024;
    if (file.size > maxSize) {
      toast(which === "avatar" ? "Аватар больше 8 МБ" : "Обложка больше 16 МБ", "error");
      return;
    }
    if (fileKind(file.type, file.name) !== "image") {
      toast("Нужно изображение", "info");
      return;
    }
    const photo = {
      id: uid("gbrand-"),
      name: cleanText(file.name, 160, which === "avatar" ? "Аватар" : "Обложка"),
      mime: cleanText(file.type || "image/jpeg", 120, "image/jpeg"),
      size: Number(file.size) || 0,
      kind: "image",
      authorId: state.identity.id,
      authorName: state.identity.name,
      at: now(),
    };
    try {
      await putFileBlob(photo.id, file);
      group[which] = photo;
      saveGroup(group);
      broadcastGroupState(group);
      announcePublicGroup(group);
      renderGroups();
      if (runtime.activeRoom === group.id) renderRoom();
      toast(which === "avatar" ? "Аватар обновлён" : "Обложка обновлена", "success");
    } catch (error) {
      toast(`Не удалось загрузить изображение: ${error.message || error}`, "error");
    }
  }

  function unbanGroupMember(groupId, userId) {
    const group = groupById(groupId);
    if (!group || group.ownerId !== state.identity.id) return;
    group.banned = (group.banned || []).filter((id) => id !== userId);
    saveGroup(group);
    broadcastGroupState(group);
    renderGroups();
    toast("Пользователь разблокирован", "success");
  }

  function renderGroupInviteList(group) {
    if (!dom.groupInviteList || !groupCanManage(group)) return;
    const friends = directContacts().filter((contact) => !group.members[contact.id]);
    dom.groupInviteList.innerHTML = friends.length
      ? friends.map((contact) => {
        const pending = hasPendingGroupInvite(group.id, contact.id);
        return `
        <div class="dc-group-invite-friend">
          ${avatarMarkup(contact)}
          <div class="dc-group-invite-friend-main"><b>${escapeHtml(contact.name)}</b><small>${pending ? "ожидает подключения" : isOnline(contact) ? "в сети" : "офлайн"}</small></div>
          <button type="button" class="btn btn-secondary" data-group-invite-friend="${escapeAttr(contact.id)}" ${pending ? "disabled" : ""}><i class="fas ${pending ? "fa-clock" : "fa-user-plus"}"></i> ${pending ? "Ожидает" : "Пригласить"}</button>
        </div>`;
      }).join("")
      : `<div class="dc-game-history-empty">Все прямые друзья уже в сообществе или их нет.</div>`;
  }

  function updateGroupBadges() {
    if (!dom.navGroupsBadge) return;
    const unread = groupUnreadTotal();
    dom.navGroupsBadge.hidden = unread <= 0;
    dom.navGroupsBadge.textContent = unread > 99 ? "99+" : String(unread);
  }

  function renderPending() {
    if (!dom.pending) return;
    const out = runtime.pendingOut;
    const incoming = runtime.pendingIn;
    if (!out && !incoming) {
      dom.pending.hidden = true;
      dom.pending.innerHTML = "";
      updateBadges();
      return;
    }
    dom.pending.hidden = false;
    let html = "";
    if (runtime.idRoom) {
      html += `
        <div class="dc-pending-head"><i class="fas fa-id-card"></i> ID ${escapeHtml(runtime.idRoom.room)} активен</div>
        <p>${runtime.idRoom.invite
          ? "Друг может ввести этот ID в «Друзья → Ввести ID». Окно можно закрыть — приглашение останется активным около 10 минут."
          : "Готовим соединение… ID можно открыть и скопировать в любой момент."}</p>
        <div class="dc-pending-actions">
          <button type="button" class="btn btn-primary" data-pending-id-show><i class="fas fa-eye"></i> Открыть ID</button>
          <button type="button" class="btn btn-ghost" data-pending-id-cancel><i class="fas fa-xmark"></i> Отменить</button>
        </div>`;
    }
    if (out && out.mode !== "id") {
      html += `
        <div class="dc-pending-head"><i class="fas fa-hourglass-half"></i> ${out.answerImported ? "Ответ принят, ждём P2P-соединение" : "Ожидает ответа на приглашение"}</div>
        <p>${out.answerImported ? "Ответ применён. Если соединение не установится, создайте новое приглашение." : "Скопируйте текст приглашения и отправьте другу. Ответ он пришлёт вам — вставьте его сюда. Не закрывайте приложение, пока ответ не будет применён."}</p>
        <div class="dc-pending-actions">
          <button type="button" class="btn btn-primary" data-pending-open="out"><i class="fas fa-copy"></i> Открыть приглашение</button>
          <button type="button" class="btn btn-secondary" data-pending-download="out"><i class="fas fa-download"></i> Скачать файл</button>
          ${out.answerImported ? "" : `<button type="button" class="btn btn-secondary" data-pending-import="out"><i class="fas fa-file-import"></i> Импортировать ответ</button>`}
          <button type="button" class="btn btn-ghost" data-pending-cancel="out"><i class="fas fa-xmark"></i> Отменить</button>
        </div>`;
    }
    if (incoming) {
      html += `
        <div class="dc-pending-head"><i class="fas fa-file-circle-check"></i> Ответ создан, ожидаем пригласившего</div>
        <p>Скопируйте ответ и отправьте тому, кто прислал приглашение. Пока он не вставит ответ, прямой канал не откроется.</p>
        <div class="dc-pending-actions">
          <button type="button" class="btn btn-primary" data-pending-open="in"><i class="fas fa-copy"></i> Открыть ответ</button>
          <button type="button" class="btn btn-secondary" data-pending-download="in"><i class="fas fa-download"></i> Скачать файл</button>
          <button type="button" class="btn btn-ghost" data-pending-cancel="in"><i class="fas fa-xmark"></i> Отменить</button>
        </div>`;
    }
    if (!html) {
      dom.pending.hidden = true;
      dom.pending.innerHTML = "";
      updateBadges();
      return;
    }
    dom.pending.innerHTML = html;
    $("[data-pending-id-show]", dom.pending)?.addEventListener("click", () => {
      const room = runtime.idRoom;
      if (!room) return;
      showIdInviteModal(room.room, !room.invite);
      if (room.invite && !room.pollTimer) pollIdInvite(room);
    });
    $("[data-pending-id-cancel]", dom.pending)?.addEventListener("click", () => {
      abandonIdInvite();
      renderPending();
    });
    $$("[data-pending-download]", dom.pending).forEach((button) => {
      button.addEventListener("click", () => {
        const which = button.dataset.pendingDownload;
        const file = which === "out" ? runtime.pendingOut?.file : runtime.pendingIn?.file;
        if (file) downloadJson(file, `${which === "out" ? "infinity-invite" : "infinity-answer"}-${slug(state.identity.name)}.json`);
        else toast("Файл не найден", "error");
      });
    });
    $$("[data-pending-open]", dom.pending).forEach((button) => {
      button.addEventListener("click", () => {
        const which = button.dataset.pendingOpen;
        if (which === "out" && runtime.pendingOut) showInviteModal("invite", runtime.pendingOut.file, runtime.pendingOut.code || "");
        else if (which === "in" && runtime.pendingIn) showInviteModal("answer", runtime.pendingIn.file, runtime.pendingIn.code || "");
      });
    });
    $$("[data-pending-import]", dom.pending).forEach((button) => {
      button.addEventListener("click", () => showJoinInviteDialog());
    });
    $$("[data-pending-cancel]", dom.pending).forEach((button) => {
      button.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Отменить приглашение?",
          message: "Текущий P2P-сеанс не будет установлен. Продолжить?",
          confirmText: "Отменить приглашение",
          danger: true,
        });
        if (ok) cancelPending(button.dataset.pendingCancel === "out" ? "out" : "in");
      });
    });
    updateBadges();
  }

  function renderSettingsForm() {
    const identity = state.identity;
    dom.setName.value = identity.name;
    dom.setStatus.value = identity.status;
    dom.setBio.value = identity.bio;
    dom.setCity.value = identity.city || "";
    dom.setBirthday.value = identity.birthday || "";
    dom.setOccupation.value = identity.occupation || "";
    dom.setInterests.value = identity.interests || "";
    dom.setWebsite.value = identity.website || "";
    dom.setColor.value = isHexColor(identity.color) ? identity.color : "#7aa2ff";
    dom.setEmoji.value = identity.emoji;
    for (const [inputKey, field] of Object.entries(PROFILE_INPUT_MAP)) {
      if (dom[inputKey]) dom[inputKey].value = identity[field] || "";
    }
    if (dom.profileCompleteness) {
      const fields = [
        identity.name, identity.status, identity.bio, identity.avatar,
        identity.firstName, identity.lastName, identity.nickname, identity.gender,
        identity.country, identity.city, identity.birthday, identity.languages,
        identity.education, identity.occupation, identity.company, identity.relationship,
        identity.interests, identity.music, identity.movies, identity.books, identity.games,
        identity.skills, identity.website, identity.telegram, identity.github, identity.matrix,
      ];
      const filled = fields.filter(Boolean).length;
      dom.profileCompleteness.textContent = `Анкета заполнена: ${filled} / ${fields.length}`;
    }
    renderProfileAgentStatus();
    if (!runtime.agentStatusLoaded) {
      runtime.agentStatusLoaded = true;
      void refreshAgentStatus();
    }
    if (!runtime.profileSyncLoaded) {
      runtime.profileSyncLoaded = true;
      void refreshProfileSyncStatus();
    }
    dom.chainVisible.checked = state.settings.chainVisible;
    dom.chainDiscovery.checked = state.settings.chainDiscovery;
    dom.chainChat.checked = state.settings.chainChat;
    dom.relayChain.checked = state.settings.relayChain;
    dom.chainDepth.value = String(state.settings.chainDepth);
    dom.iceServers.value = state.settings.iceServers;
    if (dom.screenFallback) dom.screenFallback.checked = state.settings.screenFallback !== false;
    const effectiveDesign = document.body.classList.contains("ui-iplay") ? "iplay" : "infinity";
    $$('input[name="ui-design"]').forEach((input) => {
      input.checked = input.value === effectiveDesign;
    });
    syncNewAppearanceControls();
    const menuSounds = $("#new-menu-sounds");
    if (menuSounds) menuSounds.checked = state.settings.uiSounds !== false;
    syncDockSettingsControls();
    renderProfileMediaSettings();
  }

  function renderAll() {
    renderNav();
    renderIdentity();
    renderFeed();
    renderFriends();
    renderConversations();
    renderChat();
    renderGroups();
    renderGames();
    if (runtime.page === "games") renderAppHub();
    renderLan();
    if (runtime.page === "profile") renderProfilePage();
    if (runtime.page === "search") renderGlobalSearch();
    renderPending();
    updateConnectionUi();
  }

  function updateConnectionUi() {
    const count = [...runtime.links.values()].filter((link) => link.channel?.readyState === "open").length;
    if (dom.netStatusText) dom.netStatusText.textContent = `P2P: ${count}`;
    if (dom.netStatus) dom.netStatus.classList.toggle("online", count > 0);
    if (dom.feedSideNetwork) {
      dom.feedSideNetwork.textContent = count > 0
        ? `${count} прямых соединений · ${visibleChainContacts().length} участников цепочки`
        : "Пока ни одного соединения. Создайте приглашение.";
    }
    if (dom.nodeLinks) dom.nodeLinks.textContent = String(count);
    updateBadges();
  }

  /* ------------------------------------------------------------------ */
  /* Modals and toasts                                                   */
  /* ------------------------------------------------------------------ */

  function openModal(options) {
    if (runtime.incomingCallModal && options.keepIncomingCall !== true) {
      declineIncomingCall(true, "replaced");
    }
    const {
      title = "",
      subtitle = "",
      kicker = "",
      icon = "fa-circle-info",
      body = "",
      actions = [],
      wide = false,
      tone = "",
      size = "",
    } = options;
    if (dom.modalRoot._keyHandler) document.removeEventListener("keydown", dom.modalRoot._keyHandler);
    dom.modalRoot._keyHandler = null;
    const alreadyOpen = !dom.modalRoot.hidden;
    const modal = document.createElement("div");
    const sizeClass = wide ? "wide" : size ? `dc-modal-${size}` : "";
    modal.className = `dc-modal ${sizeClass} ${tone ? `dc-modal-${tone}` : ""}`.replace(/\s+/g, " ").trim();
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.tabIndex = -1;
    const titleId = `dc-modal-title-${uid().slice(-8)}`;
    modal.setAttribute("aria-labelledby", titleId);
    modal.innerHTML = `
      <div class="dc-modal-head">
        <span class="dc-modal-icon"><i class="fas ${escapeAttr(icon)}"></i></span>
        <div class="dc-modal-head-copy">
          ${kicker ? `<span class="dc-modal-kicker">${escapeHtml(kicker)}</span>` : ""}
          <h2 id="${titleId}">${escapeHtml(title)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
        <button type="button" class="dc-icon-button dc-modal-close" data-modal-close title="Закрыть"><i class="fas fa-xmark"></i></button>
      </div>
      <div class="dc-modal-body">${body}</div>
      <div class="dc-modal-actions"></div>
    `;
    const actionsRoot = $(".dc-modal-actions", modal);
    for (const action of actions) {
      if (action.spacer) {
        actionsRoot.append(Object.assign(document.createElement("span"), { className: "spacer" }));
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = `btn dc-modal-action ${action.danger ? "btn-danger" : action.primary ? "btn-primary" : "btn-secondary"}`;
      button.innerHTML = `${action.icon ? `<i class="fas ${escapeAttr(action.icon)}"></i>` : ""} ${escapeHtml(action.label || "")}`;
      button.addEventListener("click", () => {
        if (typeof action.onClick === "function") action.onClick();
      });
      actionsRoot.append(button);
    }
    // Never replace a modal without notifying its owner. confirmDialog()
    // resolves only through onClose, so dropping it would deadlock pending
    // invite/import flows when a network invite arrives on top.
    if (!dom.modalRoot.hidden && typeof dom.modalRoot._onClose === "function") {
      const previousOnClose = dom.modalRoot._onClose;
      dom.modalRoot._onClose = null;
      try { previousOnClose(); } catch { /* ignore modal teardown errors */ }
    }
    dom.modalRoot.replaceChildren(modal);
    dom.modalRoot.hidden = false;
    dom.modalRoot._onClose = typeof options.onClose === "function" ? options.onClose : null;
    if (!alreadyOpen) {
      dom.modalRoot._previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    const keyHandler = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...modal.querySelectorAll("button:not([disabled]), [href], input:not([type='hidden']), select, textarea, [tabindex]:not([tabindex='-1'])")]
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keyHandler);
    dom.modalRoot._keyHandler = keyHandler;
    $$("[data-modal-close]", modal).forEach((button) => button.addEventListener("click", closeModal));
    dom.modalRoot.onclick = (event) => {
      if (event.target === dom.modalRoot) closeModal();
    };
    const firstInput = $("input:not([type='hidden']), textarea, select", modal);
    setTimeout(() => (firstInput || modal).focus?.(), 50);
  }

  function closeModal() {
    const onClose = dom.modalRoot._onClose;
    const keyHandler = dom.modalRoot._keyHandler;
    const previousFocus = dom.modalRoot._previousFocus;
    dom.modalRoot._onClose = null;
    dom.modalRoot._keyHandler = null;
    dom.modalRoot._previousFocus = null;
    if (keyHandler) document.removeEventListener("keydown", keyHandler);
    runtime.profileViewerToken = (runtime.profileViewerToken || 0) + 1;
    dom.modalRoot.hidden = true;
    dom.modalRoot.replaceChildren();
    dom.modalRoot.onclick = null;
    if (previousFocus && typeof previousFocus.focus === "function") {
      try { previousFocus.focus(); } catch { /* ignore */ }
    }
    if (typeof onClose === "function") onClose();
  }

  function confirmDialog(options) {
    const {
      title = "Подтверждение",
      message = "",
      confirmText = "Продолжить",
      cancelText = "Отмена",
      danger = false,
    } = options;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(value);
      };
      openModal({
        title,
        subtitle: danger ? "Требуется подтверждение" : "Подтвердите действие",
        kicker: danger ? "Внимание" : "Подтверждение",
        icon: danger ? "fa-triangle-exclamation" : "fa-circle-question",
        tone: danger ? "danger" : "",
        body: `<p>${escapeHtml(message)}</p>${danger ? `<div class="dc-warning"><i class="fas fa-triangle-exclamation"></i><span>Действие изменит локальные данные. Резервная копия не создаётся автоматически.</span></div>` : ""}`,
        onClose: () => finish(false),
        actions: [
          { label: cancelText, onClick: () => finish(false) },
          { label: confirmText, primary: !danger, danger, onClick: () => finish(true) },
        ],
      });
    });
  }

  function toast(text, kind = "info") {
    if (!dom.toastRoot) return;
    const item = document.createElement("div");
    item.className = `dc-toast ${kind}`;
    item.setAttribute("role", "status");
    const iconName = kind === "success" ? "fa-circle-check" : kind === "error" ? "fa-circle-exclamation" : "fa-circle-info";
    item.innerHTML = `
      <span class="dc-toast-icon"><i class="fas ${iconName}"></i></span>
      <span class="dc-toast-copy">${escapeHtml(text)}</span>
      <button type="button" class="dc-toast-close" title="Закрыть"><i class="fas fa-xmark"></i></button>
      <span class="dc-toast-progress"></span>`;
    dom.toastRoot.append(item);
    let removed = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      item.classList.add("leaving");
      setTimeout(() => item.remove(), 220);
    };
    const timer = setTimeout(remove, 3800);
    item.querySelector(".dc-toast-close")?.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
    });
  }

  function notifyParent(text) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: "infinity-decentralization",
          action: "notify",
          text: String(text || "").slice(0, 300),
        }, location.origin);
      }
    } catch {
      /* standalone window */
    }
  }

  function profileDataFor(peerId) {
    if (peerId === state.identity.id) return state.identity;
    return contactById(peerId) || state.conversations[peerId]?.peer || null;
  }

  function globalSearchEntries() {
    const entries = [];
    const addOwner = (peerId, profile, media, allowed) => {
      if (!allowed) return;
      const source = normalizeProfileMedia(media);
      const groups = [
        ["photo", source.photoAlbums],
        ["video", source.videoAlbums],
        ["music", source.musicAlbums],
        ["file", source.fileAlbums],
      ];
      for (const [kind, albums] of groups) {
        for (const album of albums) {
          if (!album.shared) continue;
          entries.push({
            peerId,
            ownerName: profile?.name || "Пользователь",
            ownerAvatar: profile?.avatar || null,
            online: peerId === state.identity.id || isOnline(profile),
            direct: peerId === state.identity.id || profile?.direct === true,
            album,
            kind,
          });
        }
      }
    };
    addOwner(state.identity.id, state.identity, state.identity.media, state.settings.mediaGlobalSearch === true);
    for (const contact of contactList()) {
      addOwner(contact.id, contact, contact.profileMedia, contact.mediaSearch === true);
    }
    return entries;
  }

  function renderGlobalSearch() {
    if (!dom.globalSearchResults) return;
    if (dom.globalSearchInput && dom.globalSearchInput.value !== runtime.searchQuery) {
      dom.globalSearchInput.value = runtime.searchQuery;
    }
    if (dom.globalSearchTabs) {
      $$("[data-search-kind]", dom.globalSearchTabs).forEach((button) => {
        button.classList.toggle("active", button.dataset.searchKind === runtime.searchKind);
      });
    }
    const query = runtime.searchQuery.trim().toLowerCase();
    const kind = runtime.searchKind || "all";
    const kindLabels = { photo: "фото", video: "видео", music: "музыка", file: "файлы" };
    const entries = globalSearchEntries()
      .filter((entry) => kind === "all" || entry.kind === kind)
      .filter((entry) => {
        if (!query) return true;
        const haystack = [
          entry.ownerName,
          entry.album.title,
          entry.album.description,
          ...entry.album.items.map((item) => item.name),
        ].join(" ").toLowerCase();
        return haystack.includes(query);
      })
      .sort((first, second) => {
        const onlineDelta = Number(second.online) - Number(first.online);
        if (onlineDelta !== 0) return onlineDelta;
        return first.ownerName.localeCompare(second.ownerName) || first.album.title.localeCompare(second.album.title);
      });
    if (!entries.length) {
      const hint = query
        ? "По запросу ничего не найдено. Попробуйте другое слово или проверьте, что нужные альбомы отмечены для общего поиска."
        : state.settings.mediaGlobalSearch
          ? "Пока никто не открыл альбомы для глобального поиска."
          : "Пока никто не открыл альбомы. Включите общий доступ к своим медиа в настройках, чтобы делиться альбомами.";
      dom.globalSearchResults.innerHTML = `<div class="dc-empty dc-search-empty"><i class="fas fa-globe"></i><h3>Ничего не найдено</h3><p>${escapeHtml(hint)}</p><button type="button" class="btn btn-secondary" data-search-open-media><i class="fas fa-images"></i> Настроить мои медиа</button></div>`;
      return;
    }
    dom.globalSearchResults.innerHTML = `<div class="dc-search-summary">Найдено: <b>${entries.length}</b> · по прямым друзьям и цепочке</div><div class="dc-search-grid">${entries.map((entry) => {
      const first = entry.album.items.find((item) => item.id === entry.album.coverId) || entry.album.items[0];
      const icon = entry.kind === "music" ? "fa-music" : entry.kind === "video" ? "fa-video" : entry.kind === "file" ? "fa-folder-open" : "fa-images";
      const cover = first?.kind === "image"
        ? `<img data-profile-media="${escapeAttr(first.id)}" data-profile-owner="${escapeAttr(entry.peerId)}" alt="" loading="lazy" />`
        : `<span class="dc-search-result-icon"><i class="fas ${icon}"></i></span>`;
      return `<button type="button" class="dc-search-result" data-global-album="${escapeAttr(entry.album.id)}" data-global-owner="${escapeAttr(entry.peerId)}">
        <span class="dc-search-result-cover">${cover}<span class="dc-search-result-kind">${escapeHtml(kindLabels[entry.kind] || "медиа")}</span></span>
        <span class="dc-search-result-copy">
          <b>${escapeHtml(entry.album.title)}</b>
          <span class="dc-search-result-owner">${avatarMarkup(entry.ownerName && entry.ownerAvatar ? { id: entry.peerId, name: entry.ownerName, avatar: entry.ownerAvatar, color: colorFor(entry.peerId) } : { id: entry.peerId, name: entry.ownerName, color: colorFor(entry.peerId) })} ${escapeHtml(entry.ownerName)}</span>
          <small>${entry.album.items.length} файлов${entry.album.description ? ` · ${escapeHtml(entry.album.description)}` : ""}</small>
          <span class="dc-search-result-badges">
            <i class="fas fa-circle ${entry.online ? "online" : ""}"></i>${entry.online ? "в сети" : "не в сети"}
            ${entry.direct ? "" : `<span><i class="fas fa-link"></i> по цепочке</span>`}
          </span>
        </span>
      </button>`;
    }).join("")}</div>`;
    void hydrateProfileMedia(dom.globalSearchResults);
  }

  function openProfile(peerId, options = {}) {
    if (!peerId) return;
    const profile = profileDataFor(peerId);
    if (!profile) {
      toast("Профиль не найден", "error");
      return;
    }
    if (!dom.modalRoot.hidden) closeModal();
    if (runtime.page !== "profile") runtime.profileReturnPage = runtime.page;
    if (options.tab) runtime.profileTab = options.tab;
    else if (runtime.page !== "profile" || runtime.profilePeerId !== peerId) runtime.profileTab = "posts";
    runtime.profilePeerId = peerId;
    runtime.profileMediaFailed.clear();
    switchPage("profile");
  }

  function closeProfile() {
    const target = runtime.profileReturnPage && runtime.profileReturnPage !== "profile"
      ? runtime.profileReturnPage
      : "friends";
    switchPage(validPage(target) ? target : "friends");
  }

  function profilePostMarkup(peerId) {
    const posts = state.feed
      .filter((post) => post.authorId === peerId && !post.deleted)
      .slice(0, 30);
    if (!posts.length) {
      return `<div class="dc-empty dc-profile-empty"><i class="fas fa-newspaper"></i><h3>Постов пока нет</h3><p>${peerId === state.identity.id ? "Опубликуйте первую запись в ленте." : "Когда друг опубликует запись, она появится здесь."}</p>${peerId === state.identity.id ? "" : `<button type="button" class="btn btn-secondary" data-profile-feed-load><i class="fas fa-rotate"></i> Загрузить ленту</button>`}</div>`;
    }
    return `<div class="dc-profile-posts">${posts.map((post) => {
      const sticker = post.sticker ? stickerById(post.sticker) : null;
      const attachments = Array.isArray(post.attachments) ? post.attachments.length : 0;
      return `<article class="dc-profile-post" data-profile-post-open>
        <p>${escapeHtml(post.text || (sticker ? sticker.emoji : attachments ? "Медиа" : "Без текста"))}</p>
        <div class="dc-profile-post-meta">
          <time>${escapeHtml(relative(post.at))}</time>
          ${attachments ? `<span><i class="fas fa-paperclip"></i> ${attachments}</span>` : ""}
          ${post.liked ? `<span><i class="fas fa-heart"></i> в избранном</span>` : ""}
        </div>
      </article>`;
    }).join("")}</div>`;
  }

  function profileAlbumCard(peerId, album) {
    const first = album.items.find((item) => item.id === album.coverId) || album.items[0];
    const icon = album.kind === "music" ? "fa-music" : album.kind === "video" ? "fa-video" : album.kind === "file" ? "fa-folder-open" : "fa-images";
    const cover = first?.kind === "image"
      ? `<img data-profile-media="${escapeAttr(first.id)}" data-profile-owner="${escapeAttr(peerId)}" alt="" loading="lazy" />`
      : `<span class="dc-profile-album-icon"><i class="fas ${icon}"></i></span>`;
    const subtitle = album.kind === "music"
      ? `${album.items.length} трек${album.items.length === 1 ? "" : album.items.length < 5 ? "а" : "ов"}`
      : `${album.items.length} файл${album.items.length === 1 ? "" : album.items.length < 5 ? "а" : "ов"}`;
    return `<button type="button" class="dc-profile-album" data-profile-album="${escapeAttr(album.id)}" data-profile-album-kind="${escapeAttr(album.kind)}">
      <span class="dc-profile-album-cover">${cover}${album.shared ? `<span class="dc-profile-album-shared" title="В глобальном поиске"><i class="fas fa-globe"></i></span>` : ""}</span>
      <b>${escapeHtml(album.title)}</b>
      <small>${subtitle}${album.description ? ` · ${escapeHtml(album.description)}` : ""}</small>
    </button>`;
  }

  function profileAlbumsMarkup(peerId, media, kind) {
    const albums = kind === "photo"
      ? media.photoAlbums
      : kind === "video"
        ? media.videoAlbums
        : kind === "music"
          ? media.musicAlbums
          : media.fileAlbums;
    const own = peerId === state.identity.id;
    const labels = { photo: "фотоальбомов", video: "видеоальбомов", music: "музыки", file: "файлов" };
    const uploadLabel = kind === "photo" ? "Загрузить фото" : kind === "video" ? "Загрузить видео" : kind === "music" ? "Загрузить музыку" : "Загрузить файлы";
    const createLabel = kind === "music" ? "Новый плейлист" : "Новый альбом";
    const icon = kind === "music" ? "fa-music" : kind === "video" ? "fa-video" : kind === "file" ? "fa-folder-open" : "fa-images";
    const toolbar = own
      ? `<div class="dc-profile-media-toolbar">
          <button type="button" class="dc-profile-btn primary" data-profile-create-album="${escapeAttr(kind)}"><i class="fas fa-plus"></i> ${createLabel}</button>
          <button type="button" class="dc-profile-btn" data-profile-upload-media="${escapeAttr(kind)}"><i class="fas fa-arrow-up-from-bracket"></i> ${uploadLabel}</button>
        </div>`
      : "";
    if (!albums.length) {
      return `${toolbar}<div class="dc-empty dc-profile-empty"><i class="fas ${icon}"></i><h3>Пока нет ${labels[kind]}</h3><p>${own ? "Создайте первый альбом или загрузите файлы — они появятся здесь и в вашем профиле." : "Друг ещё не добавил медиа."}</p></div>`;
    }
    return `${toolbar}<div class="dc-profile-albums">${albums.map((album) => profileAlbumCard(peerId, album)).join("")}</div>`;
  }

  function renderProfilePage() {
    if (!dom.profilePage) return;
    const peerId = runtime.profilePeerId;
    const profile = profileDataFor(peerId);
    if (!profile || !peerId) {
      dom.profilePage.innerHTML = `<div class="dc-empty dc-profile-empty"><i class="fas fa-user"></i><h3>Профиль не выбран</h3><p>Откройте профиль друга из списка контактов.</p><button type="button" class="btn btn-secondary" data-profile-back><i class="fas fa-arrow-left"></i> Назад</button></div>`;
      return;
    }
    const own = peerId === state.identity.id;
    const contact = own ? null : profile;
    const online = own || isOnline(contact);
    const media = profileMediaFor(peerId);
    const counts = profileMediaCounts(media, Boolean(profile.avatar), profile.activeAvatarId || "");
    const cover = media.cover;
    const tab = runtime.profileTab || "posts";
    const tabs = [
      ["posts", "Посты", state.feed.filter((post) => post.authorId === peerId && !post.deleted).length, "fa-newspaper"],
      ["photos", "Фото", counts.photos, "fa-images"],
      ["videos", "Видео", counts.videos, "fa-video"],
      ["music", "Музыка", counts.tracks, "fa-music"],
      ["files", "Файлы", counts.files, "fa-folder-open"],
    ];
    let tabContent = "";
    if (tab === "photos") tabContent = profileAlbumsMarkup(peerId, media, "photo");
    else if (tab === "videos") tabContent = profileAlbumsMarkup(peerId, media, "video");
    else if (tab === "music") tabContent = profileAlbumsMarkup(peerId, media, "music");
    else if (tab === "files") tabContent = profileAlbumsMarkup(peerId, media, "file");
    else tabContent = profilePostMarkup(peerId);
    const actionButtons = own
      ? `<button type="button" class="dc-profile-btn primary" data-profile-edit><i class="fas fa-pen"></i> Редактировать</button>
         <button type="button" class="dc-profile-btn" data-profile-media-settings><i class="fas fa-images"></i> Медиа</button>
         <button type="button" class="dc-profile-btn" data-profile-copy-id><i class="fas fa-copy"></i> Скопировать ID</button>`
      : `<button type="button" class="dc-profile-btn primary" data-profile-action="chat"><i class="fas fa-comment"></i> Написать</button>
         ${profile.bot ? "" : `<button type="button" class="dc-profile-btn" data-profile-action="audio"><i class="fas fa-phone"></i> Аудио</button>
         <button type="button" class="dc-profile-btn" data-profile-action="video"><i class="fas fa-video"></i> Видео</button>
         <button type="button" class="dc-profile-btn" data-profile-action="screen"><i class="fas fa-display"></i> Экран</button>`}
         <button type="button" class="dc-profile-btn" data-profile-action="game"><i class="fas fa-gamepad"></i> Играть</button>
         <button type="button" class="dc-profile-btn" data-profile-action="community"><i class="fas fa-users"></i> В сообщество</button>
         ${contact?.direct === true ? `<button type="button" class="dc-profile-btn danger" data-profile-action="remove"><i class="fas fa-user-minus"></i></button>` : ""}`;
    dom.profilePage.innerHTML = `
      <div class="dc-profile-hero">
        <div class="dc-profile-cover ${cover ? "has-cover" : ""}" ${cover ? `data-profile-cover-open="${escapeAttr(cover.id)}"` : ""}>
          ${cover ? `<img data-profile-media="${escapeAttr(cover.id)}" data-profile-owner="${escapeAttr(peerId)}" alt="" />` : ""}
          <div class="dc-profile-cover-shade"></div>
          <div class="dc-profile-hero-nav">
            <button type="button" class="dc-icon-button dc-profile-back" data-profile-back title="Назад"><i class="fas fa-arrow-left"></i></button>
            ${own ? `<button type="button" class="dc-icon-button dc-profile-edit-cover" data-profile-cover-upload title="Изменить обложку"><i class="fas fa-camera"></i></button>` : ""}
          </div>
        </div>
        <div class="dc-profile-hero-body">
          <button type="button" class="dc-profile-avatar-button" data-profile-avatar-open title="Открыть аватары">
            ${avatarMarkup(profile)}
            ${counts.avatars > 1 ? `<span class="dc-profile-avatar-count"><i class="fas fa-images"></i> ${counts.avatars}</span>` : ""}
          </button>
          <div class="dc-profile-headline">
            <h1>${escapeHtml(profile.name)}${own ? ` <span class="dc-profile-own">это вы</span>` : ""}</h1>
            <p>${escapeHtml(own ? (profile.status || "на связи") : presenceLabel(contact))}${profile.status && !own ? ` · ${escapeHtml(profile.status)}` : ""}</p>
            ${profile.bio ? `<p class="dc-profile-bio">${escapeHtml(profile.bio)}</p>` : ""}
            <div class="dc-profile-badges">
              <span class="${online ? "online" : ""}"><i class="fas fa-circle"></i>${online ? (own ? "ваш узел" : "в сети") : "не в сети"}</span>
              <span><i class="fas ${own || contact?.direct ? "fa-link" : "fa-user-group"}"></i>${own ? "профиль" : contact?.direct ? "прямой друг" : `${contact?.hops || 2} рукопожатия`}</span>
              ${counts.avatars ? `<span><i class="fas fa-images"></i>${counts.avatars} аватар${counts.avatars === 1 ? "" : "а"}</span>` : ""}
            </div>
          </div>
          <div class="dc-profile-actions">${actionButtons}</div>
        </div>
      </div>
      <div class="dc-profile-tabs" role="tablist" aria-label="Разделы профиля">
        ${tabs.map(([id, label, count, icon]) => `<button type="button" class="${tab === id ? "active" : ""}" data-profile-tab="${id}" role="tab" aria-selected="${tab === id}"><i class="fas ${icon}"></i> ${label}${count ? ` <b>${count}</b>` : ""}</button>`).join("")}
      </div>
      <div class="dc-profile-layout">
        <div class="dc-profile-content">${tabContent}</div>
        <aside class="dc-profile-side">
          <div class="glass-card dc-profile-side-card">
            <div class="dc-card-title"><i class="fas fa-address-card"></i> О себе</div>
            ${profileDetailHtml(profile) || `<p class="dc-muted">Пока без подробностей.</p>`}
          </div>
          <div class="glass-card dc-profile-side-card">
            <div class="dc-card-title"><i class="fas fa-fingerprint"></i> Узел</div>
            <div class="dc-info-list">
              <div><span>ID</span><code>${escapeHtml(profile.id)}</code></div>
              <div><span>Отпечаток</span><code>${escapeHtml(fingerprint(profile.id))}</code></div>
              ${own ? "" : `<div><span>Связь</span><b>${contact?.direct ? "прямая" : `через ${escapeHtml(contactById(contact?.via)?.name || contact?.via || "цепочку")}`}</b></div>`}
            </div>
          </div>
          <div class="glass-card dc-profile-side-card">
            <div class="dc-card-title"><i class="fas fa-images"></i> Медиа</div>
            <div class="dc-profile-media-stats">
              <span><b>${counts.avatars}</b><small>аватары</small></span>
              <span><b>${counts.photos}</b><small>фото</small></span>
              <span><b>${counts.videos}</b><small>видео</small></span>
              <span><b>${counts.tracks}</b><small>музыка</small></span>
              <span><b>${counts.files}</b><small>файлы</small></span>
            </div>
          </div>
        </aside>
      </div>`;
    void hydrateProfileMedia(dom.profilePage);
  }

  function avatarGalleryItems(peerId) {
    const profile = profileDataFor(peerId);
    const media = profileMediaFor(peerId);
    const activeId = profile?.activeAvatarId || "";
    const items = [];
    const activeInGallery = Boolean(activeId && media.avatars.some((item) => item.id === activeId));
    if (profile?.avatar?.data && !activeInGallery) items.push({ kind: "active", src: profile.avatar.data, name: "Текущий аватар" });
    for (const attachment of media.avatars) {
      items.push({ kind: "media", attachment, name: attachment.name, active: attachment.id === activeId });
    }
    return items;
  }

  function openAvatarGallery(peerId) {
    const items = avatarGalleryItems(peerId);
    if (!items.length) {
      toast("Аватары не добавлены", "info");
      return;
    }
    runtime.avatarGallery = { peerId, index: 0, items };
    renderAvatarGallery();
  }

  function renderAvatarGallery() {
    const gallery = runtime.avatarGallery;
    if (!gallery) return;
    const profile = profileDataFor(gallery.peerId);
    if (!profile) return;
    const item = gallery.items[gallery.index] || gallery.items[0];
    const own = gallery.peerId === state.identity.id;
    const activeSrc = item.kind === "active" ? item.src : item.active ? profile.avatar?.data : "";
    const image = activeSrc
      ? `<img src="${escapeAttr(activeSrc)}" alt="${escapeAttr(item.name)}" />`
      : `<img data-profile-media="${escapeAttr(item.attachment.id)}" data-profile-owner="${escapeAttr(gallery.peerId)}" alt="${escapeAttr(item.name)}" class="dc-avatar-gallery-image" />`;
    openModal({
      title: profile.name,
      subtitle: `Аватар ${gallery.index + 1} из ${gallery.items.length}`,
      icon: "fa-images",
      wide: true,
      body: `<div class="dc-avatar-gallery">
        ${gallery.items.length > 1 ? `<button type="button" class="dc-avatar-gallery-nav prev" data-avatar-prev title="Предыдущий"><i class="fas fa-chevron-left"></i></button>` : ""}
        <div class="dc-avatar-gallery-stage">
          ${image}
          <span class="dc-avatar-gallery-caption">${escapeHtml(item.name)}</span>
        </div>
        ${gallery.items.length > 1 ? `<button type="button" class="dc-avatar-gallery-nav next" data-avatar-next title="Следующий"><i class="fas fa-chevron-right"></i></button>` : ""}
      </div>`,
      actions: [
        ...(own && item.kind === "media" && !item.active ? [{
          label: "Сделать основным",
          icon: "fa-star",
          primary: true,
          onClick: () => { void setAvatarFromProfileMedia(item.attachment); },
        }] : []),
        ...(own ? [{
          label: "Добавить аватар",
          icon: "fa-plus",
          onClick: () => {
            runtime.avatarGallery = null;
            closeModal();
            dom.profileAvatarsFile?.click();
          },
        }] : []),
        { label: "Закрыть", icon: "fa-xmark", onClick: () => { runtime.avatarGallery = null; closeModal(); } },
      ],
      onClose: () => { runtime.avatarGallery = null; },
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      if (event.target.closest("[data-avatar-prev]")) {
        gallery.index = (gallery.index - 1 + gallery.items.length) % gallery.items.length;
        renderAvatarGallery();
      } else if (event.target.closest("[data-avatar-next]")) {
        gallery.index = (gallery.index + 1) % gallery.items.length;
        renderAvatarGallery();
      }
    });
    if (item.kind === "media") void hydrateProfileMedia(dom.modalRoot);
  }

  async function setAvatarFromProfileMedia(attachment) {
    if (!attachment) return;
    const blob = await ensureProfileMediaBlob(state.identity.id, attachment);
    if (!blob) {
      toast("Не удалось прочитать аватар", "error");
      return;
    }
    try {
      const avatar = await compressAvatarFile(new File([blob], attachment.name || "avatar.jpg", { type: attachment.mime || "image/jpeg" }));
      state.identity.avatar = avatar;
      state.identity.activeAvatarId = attachment.id;
      saveStateSoon();
      renderAll();
      renderProfileMediaSettings();
      renderProfilePage();
      broadcastProfileUpdate();
      schedulePresence(140);
      toast("Основной аватар обновлён", "success");
    } catch (error) {
      toast(error.message || "Не удалось обновить аватар", "error");
    }
  }

  async function compressProfileImage(file, maxSide = 1800, quality = 0.82) {
    const image = await loadImageSource(file);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) return file;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", quality);
    return blob || file;
  }

  async function storeProfileMediaBlob(blob, prefix, name, mime, kind) {
    const attachment = {
      id: uid(prefix),
      name: cleanText(name, 160, "Медиа"),
      mime: cleanText(mime, 120, "application/octet-stream"),
      size: Number(blob.size) || 0,
      kind,
      at: now(),
    };
    await putFileBlob(attachment.id, blob);
    return attachment;
  }

  function persistProfileMedia(message = "") {
    saveStateSoon();
    renderProfileMediaSettings();
    if (runtime.page === "profile") renderProfilePage();
    broadcastProfileUpdate();
    schedulePresence(140);
    if (message) toast(message, "success");
  }

  async function applyProfileCoverFile(file) {
    if (!file || !/^image\//i.test(file.type || "")) {
      toast("Для обложки нужно изображение", "error");
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      toast("Обложка больше 16 МБ", "error");
      return;
    }
    try {
      toast("Готовим обложку…", "info");
      const blob = await compressProfileImage(file, 1800, 0.82);
      const media = normalizeProfileMedia(state.identity.media);
      const previous = media.cover;
      media.cover = await storeProfileMediaBlob(blob, "pcover-", file.name, blob.type || file.type, "image");
      state.identity.media = media;
      if (previous) void deleteFileBlob(previous.id).catch(() => {});
      persistProfileMedia("Обложка обновлена");
    } catch (error) {
      toast(error.message || "Не удалось загрузить обложку", "error");
    }
  }

  async function applyProfileAvatarFiles(files) {
    const list = [...(files || [])].filter((file) => file && file.size && /^image\//i.test(file.type || ""));
    if (!list.length) return;
    const media = normalizeProfileMedia(state.identity.media);
    const remaining = Math.max(0, 8 - media.avatars.length);
    if (!remaining) {
      toast("Можно добавить не больше 8 аватаров", "info");
      return;
    }
    toast("Готовим аватары…", "info");
    let lastAvatar = null;
    let lastAttachment = null;
    for (const file of list.slice(0, remaining)) {
      try {
        const blob = await compressProfileImage(file, 640, 0.85);
        lastAttachment = await storeProfileMediaBlob(blob, "pavatar-", file.name, blob.type || file.type, "image");
        media.avatars.push(lastAttachment);
        try {
          lastAvatar = await compressAvatarFile(file);
        } catch { /* keep the gallery image even if the active avatar failed */ }
      } catch (error) {
        toast(error.message || "Не удалось добавить аватар", "error");
      }
    }
    if (lastAvatar) state.identity.avatar = lastAvatar;
    if (lastAttachment) state.identity.activeAvatarId = lastAttachment.id;
    state.identity.media = media;
    persistProfileMedia("Аватары обновлены");
  }

  function deleteProfileAvatar(attachmentId) {
    const media = normalizeProfileMedia(state.identity.media);
    const attachment = media.avatars.find((item) => item.id === attachmentId);
    if (!attachment) return;
    media.avatars = media.avatars.filter((item) => item.id !== attachmentId);
    state.identity.media = media;
    if (state.identity.activeAvatarId === attachmentId) state.identity.activeAvatarId = "";
    void deleteFileBlob(attachment.id).catch(() => {});
    persistProfileMedia("Аватар удалён");
  }

  function profileAlbumKey(kind) {
    return kind === "video"
      ? "videoAlbums"
      : kind === "music"
        ? "musicAlbums"
        : kind === "file"
          ? "fileAlbums"
          : "photoAlbums";
  }

  function renderProfileAlbumSettingsList(container, albums, kind) {
    if (!container) return;
    container.innerHTML = albums.length
      ? albums.map((album) => `<div class="dc-profile-album-row">
          <span class="dc-profile-album-row-icon"><i class="fas ${kind === "music" ? "fa-music" : kind === "video" ? "fa-video" : kind === "file" ? "fa-folder-open" : "fa-images"}"></i></span>
          <span class="dc-profile-album-row-copy"><b>${escapeHtml(album.title)}</b><small>${album.items.length} файлов${album.shared ? " · в глобальном поиске" : ""}</small></span>
          <button type="button" class="dc-icon-button" data-profile-album-edit="${escapeAttr(album.id)}" data-profile-album-kind="${escapeAttr(kind)}" title="Изменить"><i class="fas fa-pen"></i></button>
          <button type="button" class="dc-icon-button danger" data-profile-album-delete="${escapeAttr(album.id)}" data-profile-album-kind="${escapeAttr(kind)}" title="Удалить"><i class="fas fa-trash"></i></button>
        </div>`).join("")
      : `<p class="dc-muted dc-profile-albums-empty">Пока нет альбомов.</p>`;
  }

  function renderProfileMediaSettings() {
    if (!dom.profileCoverPreview) return;
    if (dom.profileGlobalSearch) dom.profileGlobalSearch.checked = state.settings.mediaGlobalSearch === true;
    const media = normalizeProfileMedia(state.identity.media);
    dom.profileCoverPreview.innerHTML = media.cover
      ? `<img data-profile-media="${escapeAttr(media.cover.id)}" data-profile-owner="${escapeAttr(state.identity.id)}" alt="" />`
      : `<span class="dc-profile-cover-empty"><i class="fas fa-panorama"></i> Обложка не загружена</span>`;
    if (dom.profileAvatarsList) {
      const activeId = state.identity.activeAvatarId || "";
      const activeInGallery = Boolean(activeId && media.avatars.some((item) => item.id === activeId));
      const active = state.identity.avatar?.data && !activeInGallery
        ? `<div class="dc-profile-avatar-tile active"><img src="${escapeAttr(state.identity.avatar.data)}" alt="" /><span>основной</span></div>`
        : "";
      dom.profileAvatarsList.innerHTML = `${active}${media.avatars.map((attachment) => {
        const isActive = attachment.id === activeId;
        return `<div class="dc-profile-avatar-tile ${isActive ? "active" : ""}">
        <img data-profile-media="${escapeAttr(attachment.id)}" data-profile-owner="${escapeAttr(state.identity.id)}" alt="" />
        ${isActive ? `<span>основной</span>` : ""}
        <span class="dc-profile-avatar-tile-actions">
          ${isActive ? "" : `<button type="button" data-profile-avatar-set="${escapeAttr(attachment.id)}" title="Сделать основным"><i class="fas fa-star"></i></button>
          <button type="button" data-profile-avatar-delete="${escapeAttr(attachment.id)}" title="Удалить"><i class="fas fa-xmark"></i></button>`}
        </span>
      </div>`;
      }).join("")}`;
    }
    renderProfileAlbumSettingsList(dom.profilePhotoAlbums, media.photoAlbums, "photo");
    renderProfileAlbumSettingsList(dom.profileVideoAlbums, media.videoAlbums, "video");
    renderProfileAlbumSettingsList(dom.profileMusicAlbums, media.musicAlbums, "music");
    renderProfileAlbumSettingsList(dom.profileFileAlbums, media.fileAlbums, "file");
    void hydrateProfileMedia(dom.profileMediaCard);
  }

  function renderProfileAlbumEditorItems(album) {
    const container = $("#profile-album-items", dom.modalRoot);
    if (!container) return;
    const count = $("#profile-album-count", dom.modalRoot);
    if (count) count.textContent = `${album.items.length} / 40`;
    container.innerHTML = album.items.length
      ? album.items.map((item) => `<div class="dc-profile-album-editor-item">
          ${item.kind === "image"
            ? `<img data-profile-media="${escapeAttr(item.id)}" data-profile-owner="${escapeAttr(state.identity.id)}" alt="" />`
            : `<span class="dc-profile-album-editor-icon"><i class="fas ${item.kind === "video" ? "fa-video" : item.kind === "audio" ? "fa-music" : "fa-file"}"></i></span>`}
          <span class="dc-profile-album-editor-copy"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(formatBytes(item.size))}</small></span>
          <button type="button" class="dc-icon-button danger" data-profile-album-item-remove="${escapeAttr(item.id)}" title="Убрать"><i class="fas fa-xmark"></i></button>
        </div>`).join("")
      : `<p class="dc-muted">Файлы пока не добавлены.</p>`;
    void hydrateProfileMedia(container);
  }

  async function uploadProfileAlbumFiles(album, files) {
    const allowed = album.kind === "photo" ? /^image\//i : album.kind === "video" ? /^video\//i : album.kind === "music" ? /^audio\//i : null;
    const list = [...(files || [])];
    let added = 0;
    for (const file of list) {
      if (!file || !file.size || (allowed && !allowed.test(file.type || ""))) continue;
      if (album.items.length >= 40) {
        toast("В альбоме не больше 40 файлов", "info");
        break;
      }
      if (file.size > 64 * 1024 * 1024) {
        toast(`${file.name}: файл больше 64 МБ`, "error");
        continue;
      }
      try {
        const blob = album.kind === "photo" ? await compressProfileImage(file, 2000, 0.85) : file;
        const kind = album.kind === "photo" ? "image" : album.kind === "video" ? "video" : album.kind === "music" ? "audio" : "file";
        const attachment = await storeProfileMediaBlob(blob, "pmedia-", file.name, blob.type || file.type, kind);
        album.items.push(attachment);
        if (!album.coverId && attachment.kind === "image") album.coverId = attachment.id;
        added += 1;
      } catch (error) {
        toast(error.message || `Не удалось добавить ${file.name}`, "error");
      }
    }
    album.updatedAt = now();
    persistProfileMedia();
    renderProfileAlbumEditorItems(album);
    if (added) toast(`Добавлено файлов: ${added}`, "success");
  }

  function openProfileQuickUpload(kind) {
    const accept = kind === "photo" ? "image/*" : kind === "video" ? "video/*" : kind === "music" ? "audio/*" : "";
    const input = document.createElement("input");
    input.type = "file";
    if (accept) input.accept = accept;
    input.multiple = true;
    input.hidden = true;
    document.body.append(input);
    input.addEventListener("cancel", () => input.remove());
    input.addEventListener("change", () => {
      const files = [...(input.files || [])];
      input.remove();
      if (!files.length) return;
      const media = normalizeProfileMedia(state.identity.media);
      const key = profileAlbumKey(kind);
      const title = kind === "photo" ? "Быстрые фото" : kind === "video" ? "Быстрые видео" : kind === "music" ? "Быстрые треки" : "Быстрые файлы";
      let album = media[key].find((entry) => entry.title === title);
      if (!album) {
        album = {
          id: uid("palbum-"),
          kind,
          title,
          description: "Загружено из профиля",
          coverId: "",
          items: [],
          createdAt: now(),
          updatedAt: now(),
        };
        media[key].unshift(album);
      }
      state.identity.media = media;
      saveStateSoon();
      void uploadProfileAlbumFiles(album, files).then(() => {
        runtime.profileTab = kind === "photo" ? "photos" : kind === "video" ? "videos" : kind === "music" ? "music" : "files";
        if (runtime.page === "profile") renderProfilePage();
      });
    });
    input.click();
  }

  function removeProfileAlbumItem(album, attachmentId) {
    const item = album.items.find((entry) => entry.id === attachmentId);
    if (!item) return;
    album.items = album.items.filter((entry) => entry.id !== attachmentId);
    if (album.coverId === attachmentId) album.coverId = album.items.find((entry) => entry.kind === "image")?.id || "";
    album.updatedAt = now();
    void deleteFileBlob(item.id).catch(() => {});
    persistProfileMedia("Файл удалён");
    renderProfileAlbumEditorItems(album);
  }

  function openProfileAlbumEditor(kind, albumId = "") {
    const media = normalizeProfileMedia(state.identity.media);
    const key = profileAlbumKey(kind);
    let album = albumId ? media[key].find((entry) => entry.id === albumId) : null;
    if (!album && !albumId) {
      if (media[key].length >= 12) {
        toast("Достигнут лимит: не больше 12 альбомов этого типа", "info");
        return;
      }
      album = {
        id: uid("palbum-"),
        kind,
        title: kind === "music" ? "Новый плейлист" : "Новый альбом",
        description: "",
        coverId: "",
        items: [],
        createdAt: now(),
        updatedAt: now(),
      };
      media[key].unshift(album);
      saveStateSoon();
    }
    state.identity.media = media;
    const accept = kind === "photo" ? "image/*" : kind === "video" ? "video/*" : kind === "music" ? "audio/*" : "";
    openModal({
      title: kind === "music" ? "Музыкальный альбом" : kind === "video" ? "Видеоальбом" : kind === "file" ? "Альбом файлов" : "Фотоальбом",
      subtitle: "Друзья увидят альбом в профиле. Файлы передаются только при открытии.",
      icon: kind === "music" ? "fa-music" : kind === "video" ? "fa-video" : kind === "file" ? "fa-folder-open" : "fa-images",
      wide: true,
      body: `<div class="dc-profile-album-editor">
        <label>Название<input id="profile-album-title" type="text" maxlength="80" value="${escapeAttr(album.title)}" /></label>
        <label>Описание<textarea id="profile-album-description" rows="2" maxlength="300" placeholder="Необязательно">${escapeHtml(album.description)}</textarea></label>
        <label class="dc-toggle-row dc-profile-album-shared-row">
          <input id="profile-album-shared" type="checkbox" ${album.shared ? "checked" : ""} />
          <span><b>Показывать в глобальном поиске</b><small>Альбом смогут найти другие пользователи, если глобальный поиск включён в настройках.</small></span>
        </label>
        <div class="dc-profile-album-editor-head">
          <span id="profile-album-count">${album.items.length} / 40</span>
          <button type="button" class="btn btn-secondary btn-sm" id="profile-album-add"><i class="fas fa-plus"></i> Добавить файлы</button>
          <input type="file" id="profile-album-files" accept="${accept}" multiple hidden />
        </div>
        <div class="dc-profile-album-editor-list" id="profile-album-items"></div>
      </div>`,
      actions: [
        {
          label: "Удалить альбом",
          icon: "fa-trash",
          danger: true,
          onClick: () => {
            confirmDialog({
              title: `Удалить «${album.title}»?`,
              message: "Все файлы альбома будут удалены с этого устройства.",
              confirmText: "Удалить",
              danger: true,
            }).then((ok) => {
              if (!ok) return;
              for (const item of album.items) void deleteFileBlob(item.id).catch(() => {});
              media[key] = media[key].filter((entry) => entry.id !== album.id);
              state.identity.media = media;
              persistProfileMedia("Альбом удалён");
              closeModal();
            });
          },
        },
        {
          label: "Сохранить",
          icon: "fa-check",
          primary: true,
          onClick: () => {
            album.title = cleanText($("#profile-album-title", dom.modalRoot)?.value || album.title, 80, album.title);
            album.description = cleanText($("#profile-album-description", dom.modalRoot)?.value || "", 300, "");
            album.shared = $("#profile-album-shared", dom.modalRoot)?.checked === true;
            album.updatedAt = now();
            persistProfileMedia("Альбом сохранён");
            closeModal();
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    renderProfileAlbumEditorItems(album);
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      if (event.target.closest("#profile-album-add")) {
        $("#profile-album-files", dom.modalRoot)?.click();
        return;
      }
      const remove = event.target.closest("[data-profile-album-item-remove]");
      if (remove) removeProfileAlbumItem(album, remove.dataset.profileAlbumItemRemove);
    });
    $("#profile-album-files", dom.modalRoot)?.addEventListener("change", (event) => {
      const files = [...(event.target.files || [])];
      event.target.value = "";
      if (files.length) void uploadProfileAlbumFiles(album, files);
    });
  }

  function openProfileAlbum(peerId, albumId) {
    const media = profileMediaFor(peerId);
    const album = findMediaAlbum(media, albumId);
    if (!album) return;
    if (album.kind === "music") {
      openProfileMusicAlbum(peerId, album, 0);
      return;
    }
    const own = peerId === state.identity.id;
    const body = `<div class="dc-profile-album-head">
        <div><b>${escapeHtml(album.title)}</b><small>${album.items.length} файлов${album.description ? ` · ${escapeHtml(album.description)}` : ""}</small></div>
      </div>
      <div class="dc-profile-media-grid">${album.items.map((item, index) => {
        const ready = runtime.localBlobs.has(item.id);
        const preview = item.kind === "image"
          ? `<img data-profile-media="${escapeAttr(item.id)}" data-profile-owner="${escapeAttr(peerId)}" alt="" loading="lazy" />`
          : `<span class="dc-profile-media-placeholder"><i class="fas ${item.kind === "video" ? "fa-play" : "fa-file"}"></i></span>`;
        return `<button type="button" class="dc-profile-media-tile" data-profile-album-item="${index}" title="${escapeAttr(item.name)}">
          ${preview}
          <span class="dc-profile-media-name">${escapeHtml(item.name)}</span>
        </button>`;
      }).join("")}</div>`;
    openModal({
      title: album.title,
      subtitle: album.description || (album.kind === "video" ? "Видеоальбом" : album.kind === "file" ? "Файлы" : "Фотоальбом"),
      icon: album.kind === "video" ? "fa-video" : album.kind === "file" ? "fa-folder-open" : "fa-images",
      wide: true,
      body,
      actions: [
        ...(own ? [{ label: "Изменить альбом", icon: "fa-pen", onClick: () => { closeModal(); openProfileAlbumEditor(album.kind, album.id); } }] : []),
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-profile-album-item]");
      if (!button) return;
      const index = Number(button.dataset.profileAlbumItem);
      const item = album.items[index];
      if (!item) return;
      if (item.kind === "image") openProfilePhotoViewer(peerId, album, index);
      else if (item.kind === "video") openProfileVideoViewer(peerId, item, album.title);
      else {
        // Never open user-supplied files as a top-level blob: an HTML/SVG file
        // would inherit this origin and could read chats/keys. Download instead.
        const download = (url) => {
          if (!url) return;
          const link = document.createElement("a");
          link.href = url;
          link.download = item.name || "file";
          link.rel = "noopener";
          document.body.append(link);
          link.click();
          link.remove();
        };
        const url = runtime.attachmentUrls.get(item.id);
        if (url) download(url);
        else void ensureProfileMediaBlob(peerId, item).then((blob) => { if (blob) download(attachmentUrl(item.id, blob)); });
      }
    });
    void hydrateProfileMedia(dom.modalRoot);
  }

  function openProfilePhotoViewer(peerId, album, index) {
    const item = album.items[index];
    if (!item) return;
    openModal({
      title: album.title,
      subtitle: `${index + 1} / ${album.items.length} · ${item.name}`,
      icon: "fa-image",
      wide: true,
      body: `<div class="dc-profile-photo-viewer">
        ${album.items.length > 1 ? `<button type="button" class="dc-profile-photo-nav prev" data-profile-photo-prev title="Предыдущее"><i class="fas fa-chevron-left"></i></button>` : ""}
        <div class="dc-profile-photo-stage"><div class="dc-profile-media-loading" id="profile-photo-loading"><i class="fas fa-circle-notch fa-spin"></i> Загружаем фото…</div><img id="profile-photo-image" alt="${escapeAttr(item.name)}" hidden /></div>
        ${album.items.length > 1 ? `<button type="button" class="dc-profile-photo-nav next" data-profile-photo-next title="Следующее"><i class="fas fa-chevron-right"></i></button>` : ""}
      </div>`,
      actions: [
        {
          label: "Скачать",
          icon: "fa-download",
          onClick: async () => {
            const blob = await ensureProfileMediaBlob(peerId, item);
            if (!blob) return;
            const url = attachmentUrl(item.id, blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = item.name || "image";
            document.body.append(link);
            link.click();
            link.remove();
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    const viewerToken = ++runtime.profileViewerToken;
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      if (event.target.closest("[data-profile-photo-prev]")) {
        openProfilePhotoViewer(peerId, album, (index - 1 + album.items.length) % album.items.length);
      } else if (event.target.closest("[data-profile-photo-next]")) {
        openProfilePhotoViewer(peerId, album, (index + 1) % album.items.length);
      }
    });
    void ensureProfileMediaBlob(peerId, item).then((blob) => {
      if (viewerToken !== runtime.profileViewerToken) return;
      const image = $("#profile-photo-image");
      const loading = $("#profile-photo-loading");
      if (!image || !loading) return;
      if (!blob) {
        loading.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Медиа недоступно — друг не в сети`;
        return;
      }
      image.src = attachmentUrl(item.id, blob);
      image.hidden = false;
      loading.hidden = true;
    });
  }

  function openProfileVideoViewer(peerId, item, albumTitle = "Видео") {
    openModal({
      title: albumTitle,
      subtitle: item.name,
      icon: "fa-video",
      wide: true,
      body: `<div class="dc-profile-video-viewer"><div class="dc-profile-media-loading" id="profile-video-loading"><i class="fas fa-circle-notch fa-spin"></i> Загружаем видео…</div><video id="profile-video-player" controls playsinline hidden></video></div>`,
      actions: [
        {
          label: "Скачать",
          icon: "fa-download",
          onClick: async () => {
            const blob = await ensureProfileMediaBlob(peerId, item);
            if (!blob) return;
            const url = attachmentUrl(item.id, blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = item.name || "video";
            document.body.append(link);
            link.click();
            link.remove();
          },
        },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    const viewerToken = ++runtime.profileViewerToken;
    void ensureProfileMediaBlob(peerId, item).then((blob) => {
      if (viewerToken !== runtime.profileViewerToken) return;
      const video = $("#profile-video-player");
      const loading = $("#profile-video-loading");
      if (!video || !loading) return;
      if (!blob) {
        loading.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Видео недоступно — друг не в сети`;
        return;
      }
      video.src = attachmentUrl(item.id, blob);
      video.hidden = false;
      loading.hidden = true;
      void video.play?.().catch(() => {});
    });
  }

  function openProfileMusicAlbum(peerId, album, index = 0) {
    const own = peerId === state.identity.id;
    const playTrack = async (trackIndex) => {
      const track = album.items[trackIndex];
      if (!track) return;
      index = trackIndex;
      $$("[data-profile-track]", dom.modalRoot).forEach((button) => {
        button.classList.toggle("active", Number(button.dataset.profileTrack) === trackIndex);
      });
      const status = $("#profile-music-status");
      const audio = $("#profile-music-audio");
      if (status) status.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> Загружаем трек…`;
      const blob = await ensureProfileMediaBlob(peerId, track);
      if (!blob) {
        if (status) status.innerHTML = `<i class="fas fa-triangle-exclamation"></i> Трек недоступен — друг не в сети`;
        return;
      }
      if (audio) {
        audio.src = attachmentUrl(track.id, blob);
        audio.hidden = false;
        if (status) status.textContent = track.name;
        void audio.play?.().catch(() => {});
      }
    };
    openModal({
      title: album.title,
      subtitle: `Музыка · ${album.items.length} треков${album.description ? ` · ${album.description}` : ""}`,
      icon: "fa-music",
      wide: true,
      body: `<div class="dc-profile-music">
        <div class="dc-profile-music-player">
          <div class="dc-profile-music-art"><i class="fas fa-music"></i></div>
          <div class="dc-profile-music-now"><b>${escapeHtml(album.items[0]?.name || "Трек")}</b><span id="profile-music-status">Выберите трек для прослушивания</span></div>
          <audio id="profile-music-audio" controls preload="none" hidden></audio>
        </div>
        <div class="dc-profile-track-list">${album.items.map((track, trackIndex) => `<button type="button" class="dc-profile-track ${trackIndex === index ? "active" : ""}" data-profile-track="${trackIndex}">
          <span class="dc-profile-track-play"><i class="fas fa-play"></i></span>
          <span class="dc-profile-track-copy"><b>${escapeHtml(track.name)}</b><small>${escapeHtml(formatBytes(track.size))}</small></span>
          <span class="dc-profile-track-ext">${escapeHtml((track.name.split(".").pop() || "audio").toUpperCase())}</span>
        </button>`).join("")}</div>
      </div>`,
      actions: [
        ...(own ? [{ label: "Изменить альбом", icon: "fa-pen", onClick: () => { closeModal(); openProfileAlbumEditor("music", album.id); } }] : []),
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-profile-track]");
      if (button) void playTrack(Number(button.dataset.profileTrack));
    });
  }

  function showOwnProfileModal() {
    openProfile(state.identity.id);
  }

  function showContactModal(peerId) {
    openProfile(peerId);
  }

  function legacyProfileModalHidden() {
    const identity = state.identity;
    openModal({
      title: identity.name,
      subtitle: "так вас видят друзья",
      icon: "fa-id-card",
      body: `
        <div class="dc-contact-hero">
          ${avatarMarkup(identity)}
          <div>
            <b>${escapeHtml(identity.name)}</b>
            <small>${escapeHtml(identity.status || "на связи")}</small>
            <p>${escapeHtml(identity.bio || "Без описания")}</p>
          </div>
        </div>
        ${profileDetailHtml(identity)}
        <div class="dc-profile-detail-section">
          <div class="dc-profile-detail-title"><i class="fas fa-fingerprint"></i>Узел</div>
          <div class="dc-info-list">
            <div><span>ID</span><code>${escapeHtml(identity.id)}</code></div>
            <div><span>Отпечаток</span><code>${escapeHtml(fingerprint(identity.id))}</code></div>
            <div><span>Аватар</span><b>${identity.avatar ? "загружен" : "не загружен"}</b></div>
          </div>
        </div>`,
      actions: [
        {
          label: "Скопировать ID",
          icon: "fa-copy",
          onClick: async () => {
            const copied = await copyText(identity.id);
            toast(copied ? "ID скопирован" : "Не удалось скопировать", copied ? "success" : "error");
          },
        },
        { label: "Редактировать", icon: "fa-pen", primary: true, onClick: () => { closeModal(); switchPage("settings"); } },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
  }

  function legacyShowContactModal(peerId) {
    const contact = contactById(peerId) || state.conversations[peerId]?.peer;
    if (!contact) return;
    const online = isOnline(contact);
    const conversation = state.conversations[peerId];
    const posts = state.feed
      .filter((post) => post.authorId === contact.id)
      .slice(0, 8);
    const postsHtml = posts.length
      ? posts.map((post) => {
          const sticker = post.sticker ? stickerById(post.sticker) : null;
          return `<article class="dc-friend-post">
            <div class="dc-friend-post-text">${escapeHtml(post.text || (sticker ? sticker.emoji : "[медиа]"))}</div>
            <div class="dc-friend-post-meta"><time>${escapeHtml(relative(post.at))}</time>${post.attachments?.length ? `<span><i class="fas fa-paperclip"></i> ${post.attachments.length}</span>` : ""}</div>
          </article>`;
        }).join("")
      : `<div class="dc-friend-feed-empty"><i class="fas fa-newspaper"></i><span>Постов пока нет</span></div>`;
    runtime.contactModalPeer = contact.id;
    openModal({
      title: contact.name,
      subtitle: presenceLabel(contact),
      icon: "fa-user",
      wide: true,
      onClose: () => {
        if (runtime.contactModalPeer === contact.id) runtime.contactModalPeer = "";
      },
      body: `
        <div class="dc-contact-hero">
          ${avatarMarkup(contact)}
          <div>
            <b>${escapeHtml(contact.name)}</b>
            <small>${escapeHtml(presenceLabel(contact))}${contact.status ? ` · ${escapeHtml(contact.status)}` : ""}</small>
            <p>${escapeHtml(contact.bio || "Без описания")}</p>
          </div>
        </div>
        ${profileDetailHtml(contact)}
        <div class="dc-profile-detail-section">
          <div class="dc-profile-detail-title"><i class="fas fa-link"></i>Связь</div>
          <div class="dc-info-list">
            <div><span>Тип связи</span><b>${contact.direct ? "прямой друг" : `${contact.hops || 2} рукопожатия`}</b></div>
            <div><span>Через</span><b>${escapeHtml(contactById(contact.via)?.name || contact.via || "—")}</b></div>
            <div><span>Последняя активность</span><b>${escapeHtml(contact.lastSeen ? relative(contact.lastSeen) : "—")}</b></div>
            <div><span>ID</span><code>${escapeHtml(contact.id)}</code></div>
            <div><span>Отпечаток</span><code>${escapeHtml(fingerprint(contact.id))}</code></div>
            <div><span>Сообщений</span><b>${conversation?.messages?.length || 0}</b></div>
          </div>
        </div>
        <div class="dc-profile-detail-section dc-contact-feed-section">
          <div class="dc-profile-detail-title"><i class="fas fa-newspaper"></i>Лента друга</div>
          <div class="dc-friend-feed">${postsHtml}</div>
          <div class="dc-card-actions">
            <button type="button" class="btn btn-secondary" data-contact-feed-load><i class="fas fa-rotate"></i> Загрузить ленту</button>
            <button type="button" class="btn btn-secondary" data-contact-feed-open><i class="fas fa-arrow-up-right-from-square"></i> Открыть в ленте</button>
          </div>
        </div>`,
      actions: [
        { label: "Написать", icon: "fa-comment", primary: true, onClick: () => { closeModal(); openChat(contact.id); } },
        { label: "Аудио", icon: "fa-phone", onClick: () => { closeModal(); openChat(contact.id); void startCall("audio", contact.id); } },
        { label: "Видео", icon: "fa-video", onClick: () => { closeModal(); openChat(contact.id); void startCall("video", contact.id); } },
        { label: "Экран", icon: "fa-display", onClick: () => { closeModal(); openChat(contact.id); void startCall("screen", contact.id); } },
        { label: "В сообщество", icon: "fa-users", onClick: () => showInviteFriendToGroupModal(contact.id) },
        { label: "Играть", icon: "fa-gamepad", onClick: () => { closeModal(); createGame(contact.id, runtime.selectedGameType); switchPage("games"); } },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    $("[data-contact-feed-load]", dom.modalRoot)?.addEventListener("click", () => {
      requestFeedFromPeer(contact.id);
      setTimeout(() => {
        if (runtime.contactModalPeer === contact.id && dom.modalRoot && !dom.modalRoot.hidden) {
          showContactModal(contact.id);
        }
      }, 1600);
    });
    $("[data-contact-feed-open]", dom.modalRoot)?.addEventListener("click", () => {
      runtime.feedAuthor = contact.id;
      runtime.feedFilter = "all";
      closeModal();
      switchPage("feed");
      renderFeed();
    });
    void hydrateAttachments(dom.modalRoot);
  }

  /* ------------------------------------------------------------------ */
  /* Page actions                                                        */
  /* ------------------------------------------------------------------ */

  function switchPage(page) {
    if (!validPage(page)) return;
    runtime.page = page;
    if (page === "messages") {
      if (runtime.activeRoom && roomById(runtime.activeRoom)) {
        if (dom.messenger) dom.messenger.hidden = true;
        if (dom.roomView) dom.roomView.hidden = false;
        renderRoom();
      } else {
        if (dom.roomView) dom.roomView.hidden = true;
        if (dom.messenger) dom.messenger.hidden = false;
        renderConversations();
        renderChat();
      }
    }
    if (page === "friends") renderFriends();
    if (page === "groups") renderGroups();
    if (page === "profile") renderProfilePage();
    if (page === "search") renderGlobalSearch();
    if (page === "games") {
      renderGames();
      renderAppHub();
    }
    if (page === "lan") {
      renderLan();
      void refreshLanStatus();
    }
    if (page === "settings") {
      renderSettingsForm();
      renderIdentity();
    }
    saveStateSoon();
    renderNav();
  }

  function resetRoomViewToMessenger() {
    if (runtime.gcall?.roomId && runtime.gcall.roomId === runtime.activeRoom) leaveGroupCall(true);
    runtime.activeRoom = "";
    runtime.activeRoomChannel = "";
    if (dom.roomView) dom.roomView.hidden = true;
    if (dom.messenger) dom.messenger.hidden = false;
  }

  function openChat(peerId) {
    if (!peerId) return;
    const contact = contactById(peerId) || state.conversations[peerId]?.peer;
    if (!contact) {
      toast("Контакт не найден", "error");
      return;
    }
    resetRoomViewToMessenger();
    ensureConversation(peerId);
    runtime.activeChat = peerId;
    runtime.activeGroupChat = "";
    runtime.replyTarget = null;
    runtime.editingMessageId = "";
    runtime.groupReply = null;
    if (dom.chatInput) dom.chatInput.value = "";
    closeChatMessageMenu();
    updateChatComposeMode();
    markConversationRead(peerId);
    runtime.page = "messages";
    saveStateSoon();
    renderNav();
    renderConversations();
    renderChat();
    const list = $(".dc-conv-list");
    if (list && window.matchMedia("(max-width: 720px)").matches) list.classList.add("hidden");
    requestAnimationFrame(() => {
      if (dom.chatMessages) dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
    });
    setTimeout(() => dom.chatInput.focus(), 80);
  }

  function showChatGroupInfo(groupId) {
    const group = groupById(groupId);
    if (!group || group.type !== "chat") return;
    const roleOrder = { owner: 0, admin: 1, member: 2 };
    const members = Object.values(group.members || {})
      .sort((first, second) => (roleOrder[first.role] ?? 3) - (roleOrder[second.role] ?? 3) || first.name.localeCompare(second.name));
    const canManage = groupCanManage(group);
    const friends = canManage
      ? directContacts().filter((contact) => !group.members[contact.id] && !group.banned?.includes(contact.id))
      : [];
    openModal({
      title: group.name,
      subtitle: `Групповой чат · ${members.length} участн.`,
      icon: "fa-user-group",
      body: `
        <div class="dc-group-member-list">
          ${members.map((member) => {
            const contact = contactById(member.id);
            const online = member.id === state.identity.id || isOnline(contact);
            return `<div class="dc-group-member">
              ${avatarMarkup(contact || { id: member.id, name: member.name, color: colorFor(member.id), emoji: "" })}
              <div class="dc-group-member-main">
                <b>${escapeHtml(member.name)}${member.id === state.identity.id ? " · вы" : ""}</b>
                <small>${escapeHtml(groupRoleLabel(member.role))}${online ? " · в сети" : ""}</small>
              </div>
            </div>`;
          }).join("")}
        </div>
        ${canManage ? `<div class="dc-profile-detail-section dc-chat-group-invite-section">
          <div class="dc-profile-detail-title"><i class="fas fa-user-plus"></i>Пригласить друзей</div>
          ${friends.length
            ? `<div class="dc-group-invite-list">${friends.map((friend) => {
              const pending = hasPendingGroupInvite(group.id, friend.id);
              return `<div class="dc-group-invite-friend">
                ${avatarMarkup(friend)}
                <div class="dc-group-invite-friend-main"><b>${escapeHtml(friend.name)}</b><small>${pending ? "ожидает подключения" : isOnline(friend) ? "в сети" : "офлайн"}</small></div>
                <button type="button" class="btn btn-secondary" data-chat-invite-friend="${escapeAttr(friend.id)}" ${pending ? "disabled" : ""}><i class="fas ${pending ? "fa-clock" : "fa-paper-plane"}"></i> ${pending ? "Ожидает" : "Пригласить"}</button>
              </div>`;
            }).join("")}</div>`
            : `<p class="dc-muted">Все прямые друзья уже в чате.</p>`}
        </div>` : ""}`,
      actions: [
        { label: "Покинуть чат", icon: "fa-right-from-bracket", onClick: () => { closeModal(); leaveGroup(group.id); } },
        { label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() },
      ],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-chat-invite-friend]");
      if (!button) return;
      const sent = inviteToGroup(group.id, button.dataset.chatInviteFriend);
      button.disabled = true;
      button.innerHTML = sent
        ? `<i class="fas fa-check"></i> Отправлено`
        : `<i class="fas fa-clock"></i> Ожидает`;
    });
  }

  function openChatGroup(groupId) {
    const group = groupById(groupId);
    if (!group || group.type !== "chat") return;
    resetRoomViewToMessenger();
    runtime.activeGroupChat = groupId;
    runtime.activeChat = "";
    runtime.replyTarget = null;
    runtime.editingMessageId = "";
    runtime.groupReply = null;
    if (dom.chatInput) dom.chatInput.value = "";
    closeChatMessageMenu();
    markGroupRead(groupId);
    runtime.page = "messages";
    saveStateSoon();
    renderNav();
    renderConversations();
    renderChat();
    const list = $(".dc-conv-list");
    if (list && window.matchMedia("(max-width: 720px)").matches) list.classList.add("hidden");
    requestAnimationFrame(() => {
      if (dom.chatMessages) dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
    });
    setTimeout(() => dom.chatInput?.focus(), 80);
  }

  function closeChat() {
    runtime.activeChat = "";
    runtime.activeGroupChat = "";
    runtime.replyTarget = null;
    runtime.editingMessageId = "";
    runtime.groupReply = null;
    if (dom.chatInput) dom.chatInput.value = "";
    if (dom.chatReplyBar) dom.chatReplyBar.hidden = true;
    closeChatMessageMenu();
    updateChatComposeMode();
    saveStateSoon();
    renderNav();
    renderConversations();
    renderChat();
    const list = $(".dc-conv-list");
    if (list) list.classList.remove("hidden");
  }

  function updateChatTtl() {
    const options = [
      [0, ""],
      [60, "1м"],
      [300, "5м"],
      [3600, "1ч"],
      [86400, "24ч"],
    ];
    const current = options.find(([seconds]) => seconds === runtime.ttlSeconds) || options[0];
    if (dom.chatTtlLabel) dom.chatTtlLabel.textContent = current[1];
    if (dom.chatTtl) {
      dom.chatTtl.classList.toggle("active", runtime.ttlSeconds > 0);
      dom.chatTtl.title = runtime.ttlSeconds > 0 ? `Время жизни новых сообщений: ${current[1]}` : "Время жизни новых сообщений выключено";
    }
  }

  function fillEmojiPanel(panel, attribute = "data-chat-emoji") {
    if (!panel) return;
    panel.innerHTML = EMOJI_SET.map((emoji) => `<button type="button" ${attribute}="${escapeAttr(emoji)}">${emoji}</button>`).join("");
  }

  function renderEmojiPanel() {
    fillEmojiPanel(dom.chatEmojiPanel);
  }

  function stickerPack(packId) {
    return STICKER_PACKS.find((pack) => pack.id === packId) || null;
  }

  function stickerById(id) {
    const [packId, ...rest] = String(id || "").split(":");
    const pack = stickerPack(packId);
    const emoji = rest.join(":");
    if (!pack || !emoji || !pack.stickers.includes(emoji)) return null;
    return { id: `${pack.id}:${emoji}`, emoji, packId: pack.id, packName: pack.name };
  }

  function fillStickerPanel(panel, attribute) {
    if (!panel) return;
    panel.innerHTML = STICKER_PACKS.map((pack) => `
      <div class="dc-sticker-pack">
        <b>${escapeHtml(pack.name)}</b>
        <div class="dc-sticker-grid">
          ${pack.stickers.map((emoji) => `<button type="button" ${attribute}="${escapeAttr(`${pack.id}:${emoji}`)}" title="${escapeAttr(pack.name)}">${emoji}</button>`).join("")}
        </div>
      </div>`).join("");
  }

  function insertIntoInput(input, text) {
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = input.value.slice(0, start) + text + input.value.slice(end);
    input.selectionStart = input.selectionEnd = start + text.length;
    input.focus();
  }

  function toggleEmojiPanel() {
    if (!dom.chatEmojiPanel) return;
    if (dom.chatStickerPanel) dom.chatStickerPanel.hidden = true;
    if (dom.chatEmojiPanel.hidden) {
      renderEmojiPanel();
      dom.chatEmojiPanel.hidden = false;
    } else {
      dom.chatEmojiPanel.hidden = true;
    }
  }

  function toggleStickerPanel() {
    if (!dom.chatStickerPanel) return;
    if (dom.chatEmojiPanel) dom.chatEmojiPanel.hidden = true;
    if (dom.chatStickerPanel.hidden) {
      fillStickerPanel(dom.chatStickerPanel, "data-chat-sticker");
      dom.chatStickerPanel.hidden = false;
    } else {
      dom.chatStickerPanel.hidden = true;
    }
  }

  function cycleChatTtl() {
    const options = [0, 60, 300, 3600, 86400];
    const index = options.indexOf(runtime.ttlSeconds);
    runtime.ttlSeconds = options[(index + 1) % options.length] ?? 0;
    updateChatTtl();
    toast(runtime.ttlSeconds ? `Новые сообщения исчезнут через ${dom.chatTtlLabel?.textContent}` : "Время жизни сообщений отключено", "info");
  }

  function sweepExpiredMessages() {
    let changed = false;
    for (const [peerId, conversation] of Object.entries(state.conversations)) {
      const before = conversation.messages.length;
      conversation.messages = conversation.messages.filter((message) => !message.expiresAt || message.expiresAt > now());
      if (conversation.messages.length !== before) {
        conversation.lastAt = conversation.messages.length
          ? conversation.messages[conversation.messages.length - 1].at
          : 0;
        changed = true;
        if (runtime.activeChat === peerId) renderChat();
      }
    }
    if (changed) {
      saveStateSoon();
      renderConversations();
    }
  }

  function updateChatComposeMode() {
    const editing = runtime.editingMessageId
      ? state.conversations[runtime.activeChat]?.messages.find((message) => message.id === runtime.editingMessageId)
      : null;
    const reply = runtime.replyTarget;
    if (!editing && !reply) {
      dom.chatReplyBar.hidden = true;
      return;
    }
    dom.chatReplyBar.hidden = false;
    if (editing) {
      dom.chatReplyAuthor.textContent = "Редактирование";
      dom.chatReplyText.textContent = editing.text || "Без текста";
    } else if (reply) {
      dom.chatReplyAuthor.textContent = `Ответ ${reply.authorName}`;
      dom.chatReplyText.textContent = reply.text || "Вложение";
    }
  }

  function cancelChatComposeMode() {
    runtime.replyTarget = null;
    runtime.editingMessageId = "";
    runtime.groupReply = null;
    if (dom.chatInput) dom.chatInput.value = "";
    if (runtime.activeGroupChat) renderChatGroupReplyBar();
    else updateChatComposeMode();
    resizeChatInput();
  }

  function replyToChatMessage(message) {
    if (!message || message.deleted) return;
    runtime.editingMessageId = "";
    runtime.replyTarget = {
      id: message.id,
      authorName: message.mine ? "Вы" : (contactById(runtime.activeChat)?.name || "Друг"),
      text: cleanText(message.text || "Вложение", 300, "Вложение"),
    };
    updateChatComposeMode();
    dom.chatInput?.focus();
  }

  function editChatMessage(message) {
    if (!message || !message.mine || message.deleted) return;
    runtime.replyTarget = null;
    runtime.editingMessageId = message.id;
    if (dom.chatInput) dom.chatInput.value = message.text || "";
    updateChatComposeMode();
    resizeChatInput();
    dom.chatInput?.focus();
  }

  async function sendChatMessage() {
    if (runtime.activeGroupChat) {
      const group = groupById(runtime.activeGroupChat);
      const text = cleanText(dom.chatInput.value, MAX_MESSAGE);
      if (!group || !groupCanChat(group) || !text) return;
      dom.chatInput.value = "";
      sendGroupChatMessage(group.id, text);
      resizeChatInput();
      renderChat();
      return;
    }
    const peerId = runtime.activeChat;
    const contact = peerId ? conversationPeer(peerId) : null;
    if (!peerId || !contact) return;
    const text = cleanText(dom.chatInput.value, MAX_MESSAGE);
    if (runtime.editingMessageId) {
      const conversation = state.conversations[peerId];
      const message = conversation?.messages.find((item) => item.id === runtime.editingMessageId);
      if (!message || !message.mine) {
        cancelChatComposeMode();
        return;
      }
      if (text === "") {
        toast("Текст сообщения не может быть пустым", "info");
        return;
      }
      message.text = text;
      message.editedAt = now();
      runtime.editingMessageId = "";
      dom.chatInput.value = "";
      saveStateSoon();
      resizeChatInput();
      updateChatComposeMode();
      renderChat();
      if (!botFromPeerId(peerId)) {
        const envelope = await encryptDirectForPeer(peerId, text);
        if (!envelope && text) {
          toast("Изменение не отправлено: у собеседника нет ключа E2EE", "error");
          return;
        }
        try {
          sendToPeer(peerId, {
            kind: "chat-edit",
            messageId: message.id,
            text: envelope ? "" : text,
            e2ee: envelope || null,
            editedAt: message.editedAt,
            at: now(),
          });
        } catch (error) {
          toast(error.message || "Изменение не отправлено", "error");
        }
      }
      return;
    }
    if (text === "") return;
    const bot = botFromPeerId(peerId);
    if (bot) {
      handleBotUserMessage(peerId, text);
      dom.chatInput.value = "";
      runtime.replyTarget = null;
      resizeChatInput();
      updateChatComposeMode();
      if (dom.chatEmojiPanel) dom.chatEmojiPanel.hidden = true;
      if (dom.chatStickerPanel) dom.chatStickerPanel.hidden = true;
      renderChat();
      return;
    }
    const replyTo = runtime.replyTarget ? { ...runtime.replyTarget } : null;
    const envelope = await encryptDirectForPeer(peerId, text);
    if (!envelope) {
      toast("Сообщение не отправлено: у собеседника пока нет ключа E2EE", "error");
      return;
    }
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text,
      at: now(),
      mine: true,
      delivered: false,
      kind: "chat",
      replyTo,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      encrypted: Boolean(envelope),
      e2ee: envelope || null,
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, message);
    dom.chatInput.value = "";
    if (dom.chatEmojiPanel) dom.chatEmojiPanel.hidden = true;
    if (dom.chatStickerPanel) dom.chatStickerPanel.hidden = true;
    runtime.replyTarget = null;
    resizeChatInput();
    updateChatComposeMode();
    renderChat();
    try {
      sendToPeer(peerId, {
        kind: "chat",
        id: message.id,
        text: envelope ? "" : text,
        e2ee: envelope || null,
        at: message.at,
        replyTo: replyToForWire(replyTo),
        expiresAt: message.expiresAt,
      });
    } catch (error) {
      toast(error.message || "Сообщение не отправлено", "error");
    }
  }

  async function sendStickerMessage(peerId, sticker) {
    if (!peerId || !sticker) return;
    const contact = conversationPeer(peerId);
    if (!contact) return;
    const bot = botFromPeerId(peerId);
    let envelope = null;
    if (!bot) {
      envelope = await encryptDirectForPeer(peerId, sticker.emoji);
      if (!envelope) {
        toast("Стикер не отправлен: у собеседника пока нет ключа E2EE", "error");
        return;
      }
    }
    const replyTo = runtime.replyTarget ? { ...runtime.replyTarget } : null;
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text: sticker.emoji,
      at: now(),
      mine: true,
      delivered: false,
      kind: "sticker",
      sticker: sticker.id,
      replyTo,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      encrypted: Boolean(envelope),
      e2ee: envelope,
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, message);
    runtime.replyTarget = null;
    if (dom.chatEmojiPanel) dom.chatEmojiPanel.hidden = true;
    if (dom.chatStickerPanel) dom.chatStickerPanel.hidden = true;
    updateChatComposeMode();
    renderChat();
    if (bot) {
      queueBotReply(peerId, bot, sticker.emoji);
      return;
    }
    try {
      sendToPeer(peerId, {
        kind: "chat",
        id: message.id,
        text: "",
        e2ee: envelope,
        sticker: message.sticker,
        at: message.at,
        replyTo: replyToForWire(replyTo),
        expiresAt: message.expiresAt,
      });
    } catch (error) {
      toast(error.message || "Стикер не отправлен", "error");
    }
  }

  async function sendGroupChatFiles(groupId, files) {
    const group = groupById(groupId);
    if (!group || !groupCanChat(group)) return;
    const attachments = [];
    const uploads = [];
    for (const file of files) {
      if (!file || !file.size) continue;
      if (file.size > 64 * 1024 * 1024) {
        toast("Файл больше 64 МБ", "error");
        continue;
      }
      if (attachments.length >= 10) {
        toast("Можно прикрепить не больше 10 файлов", "info");
        break;
      }
      const attachment = {
        id: uid("gchatmedia-"),
        name: cleanText(file.name, 160, "Файл"),
        mime: cleanText(file.type || "application/octet-stream", 120, "application/octet-stream"),
        size: Number(file.size) || 0,
        kind: fileKind(file.type, file.name),
        authorId: state.identity.id,
        authorName: state.identity.name,
        at: now(),
      };
      try {
        await putFileBlob(attachment.id, file);
        attachments.push(attachment);
        uploads.push({ attachment, file });
      } catch (error) {
        toast(`Не удалось прикрепить файл: ${error.message || error}`, "error");
      }
    }
    if (!attachments.length) return;
    const message = {
      id: uid("gmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: "",
      sticker: "",
      attachments,
      at: now(),
    };
    group.messages.push(message);
    group.messages = group.messages.slice(-600);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) {
      const event = { kind: "group-chat", groupId: group.id, message, at: now() };
      for (const member of Object.values(group.members)) {
        if (member.id === state.identity.id) continue;
        sendGroupPayload(member.id, event);
      }
    } else {
      sendToGroupOwner(group, { kind: "group-chat", message });
      for (const upload of uploads) {
        void sendGroupMediaUpload(group, "", upload.attachment, upload.file, "", message.id);
      }
    }
    renderGroups();
  }

  function sendGroupSticker(groupId, sticker) {
    const group = groupById(groupId);
    if (!group || !groupCanChat(group) || !sticker) return;
    const message = {
      id: uid("gmsg-"),
      from: state.identity.id,
      fromName: state.identity.name,
      text: sticker.emoji,
      sticker: sticker.id,
      reactions: {},
      replyTo: runtime.groupReply ? { ...runtime.groupReply } : null,
      at: now(),
    };
    clearGroupReply();
    group.messages.push(message);
    group.messages = group.messages.slice(-600);
    group.lastAt = now();
    saveGroup(group);
    if (group.ownerId === state.identity.id) {
      const event = { kind: "group-chat", groupId: group.id, message, at: now() };
      for (const member of Object.values(group.members)) {
        if (member.id === state.identity.id) continue;
        sendGroupPayload(member.id, event);
      }
    } else {
      sendToGroupOwner(group, { kind: "group-chat", message });
    }
    renderGroups();
  }

  function toggleChatReaction(peerId, messageId, emoji) {
    const message = state.conversations[peerId]?.messages.find((item) => item.id === messageId);
    if (!message) return;
    message.reactions = message.reactions && typeof message.reactions === "object" ? message.reactions : {};
    const users = new Set(message.reactions[emoji] || []);
    if (users.has(state.identity.id)) users.delete(state.identity.id);
    else users.add(state.identity.id);
    if (users.size) message.reactions[emoji] = [...users];
    else delete message.reactions[emoji];
    saveStateSoon();
    renderChat();
    try {
      sendToPeer(peerId, { kind: "chat-react", messageId, emoji, at: now() });
    } catch { /* local reaction remains */ }
  }

  function deleteChatMessage(peerId, messageId) {
    const message = state.conversations[peerId]?.messages.find((item) => item.id === messageId);
    if (!message || !message.mine) return;
    message.deleted = true;
    message.text = "";
    message.attachments = [];
    message.reactions = {};
    message.pinned = false;
    saveStateSoon();
    renderChat();
    try {
      sendToPeer(peerId, { kind: "chat-delete", messageId, at: now() });
    } catch { /* ignore */ }
  }

  function togglePinChatMessage(peerId, messageId) {
    const message = state.conversations[peerId]?.messages.find((item) => item.id === messageId);
    if (!message) return;
    message.pinned = !message.pinned;
    saveStateSoon();
    renderChat();
    try {
      sendToPeer(peerId, { kind: "chat-pin", messageId, pinned: message.pinned, at: now() });
    } catch { /* ignore */ }
  }

  function closeChatMessageMenu() {
    $$(".dc-msg-context").forEach((menu) => menu.remove());
  }

  function showChatMessageMenu(event, message) {
    event.preventDefault();
    closeChatMessageMenu();
    const peerId = runtime.activeChat;
    if (!peerId || !message) return;
    const contact = conversationPeer(peerId);
    const reactions = ["❤️", "👍", "😂", "🔥", "😮", "😢"];
    const previewText = message.sticker
      ? stickerById(message.sticker)?.emoji || "Стикер"
      : message.text || message.attachments?.[0]?.name || "Вложение";
    const canForward = Boolean(message.text) && !message.deleted;
    const canEdit = message.mine && !message.deleted;
    openModal({
      title: "Действия с сообщением",
      subtitle: `${contact?.name || "Диалог"} · ${formatTime(message.at)}`,
      icon: "fa-comment-dots",
      size: "sm",
      body: `
        <div class="dc-message-preview">
          <span class="dc-message-preview-author">${escapeHtml(message.mine ? "Вы" : (contact?.name || "Собеседник"))}</span>
          <p>${escapeHtml(previewText || "Сообщение удалено")}</p>
          ${message.pinned ? `<span class="dc-pill"><i class="fas fa-thumbtack"></i> закреплено</span>` : ""}
        </div>
        <div class="dc-reaction-picker">
          <span>Быстрая реакция</span>
          <div>${reactions.map((emoji) => `<button type="button" data-chat-modal-react="${escapeAttr(emoji)}">${emoji}</button>`).join("")}</div>
        </div>
        <div class="dc-action-list">
          <button type="button" class="dc-action-item" data-chat-modal-action="reply">
            <span class="dc-action-icon"><i class="fas fa-reply"></i></span>
            <span><b>Ответить</b><small>Процитировать это сообщение</small></span>
          </button>
          <button type="button" class="dc-action-item" data-chat-modal-action="pin">
            <span class="dc-action-icon"><i class="fas fa-thumbtack"></i></span>
            <span><b>${message.pinned ? "Открепить" : "Закрепить"}</b><small>${message.pinned ? "Убрать из закреплённых" : "Оставить вверху диалога"}</small></span>
          </button>
          ${canForward ? `<button type="button" class="dc-action-item" data-chat-modal-action="forward">
            <span class="dc-action-icon"><i class="fas fa-share"></i></span>
            <span><b>Переслать</b><small>Отправить другому другу</small></span>
          </button>` : ""}
          ${message.text ? `<button type="button" class="dc-action-item" data-chat-modal-action="copy">
            <span class="dc-action-icon"><i class="fas fa-copy"></i></span>
            <span><b>Скопировать текст</b><small>В буфер обмена</small></span>
          </button>` : ""}
          ${canEdit ? `<button type="button" class="dc-action-item" data-chat-modal-action="edit">
            <span class="dc-action-icon"><i class="fas fa-pen"></i></span>
            <span><b>Изменить</b><small>Отредактировать сообщение</small></span>
          </button>` : ""}
          ${canEdit ? `<button type="button" class="dc-action-item danger" data-chat-modal-action="delete">
            <span class="dc-action-icon"><i class="fas fa-trash"></i></span>
            <span><b>Удалить</b><small>У вас и у собеседника</small></span>
          </button>` : ""}
        </div>`,
      actions: [{ label: "Закрыть", icon: "fa-xmark", onClick: () => closeModal() }],
    });
    $(".dc-modal-body", dom.modalRoot)?.addEventListener("click", (click) => {
      const reaction = click.target.closest("[data-chat-modal-react]");
      if (reaction) {
        toggleChatReaction(peerId, message.id, reaction.dataset.chatModalReact);
        closeModal();
        return;
      }
      const action = click.target.closest("[data-chat-modal-action]")?.dataset.chatModalAction;
      if (!action) return;
      closeModal();
      if (action === "reply") replyToChatMessage(message);
      else if (action === "pin") togglePinChatMessage(peerId, message.id);
      else if (action === "forward") showForwardPicker(message);
      else if (action === "edit") editChatMessage(message);
      else if (action === "delete") {
        confirmDialog({
          title: "Удалить сообщение?",
          message: "Сообщение будет удалено у вас и у собеседника.",
          confirmText: "Удалить",
          danger: true,
        }).then((ok) => { if (ok) deleteChatMessage(peerId, message.id); });
      } else if (action === "copy") {
        void copyText(message.text).then((copied) => toast(copied ? "Скопировано" : "Не удалось скопировать", copied ? "success" : "error"));
      }
    });
  }

  function callMediaLabel(media) {
    return media === "video" ? "видеозвонок" : media === "screen" ? "демонстрация экрана" : "аудиозвонок";
  }

  function logCall(call, event, detail = "") {
    if (!call) return;
    if (!Array.isArray(call.log)) call.log = [];
    call.log.push({ at: now(), event: String(event), detail: String(detail || "").slice(0, 300) });
    if (call.log.length > 120) call.log.splice(0, call.log.length - 120);
    if (!Array.isArray(runtime.callLog)) runtime.callLog = [];
    runtime.callLog.push({ callId: call.id, at: now(), event: String(event), detail: String(detail || "").slice(0, 300) });
    if (runtime.callLog.length > 300) runtime.callLog.splice(0, runtime.callLog.length - 300);
  }

  function callErrorMessage(error, media) {
    const name = error?.name || "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      return media === "screen"
        ? "Браузер отклонил демонстрацию экрана. Разрешите захват экрана в запросе."
        : "Разрешите камеру и микрофон в запросе браузера.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return media === "screen" ? "Источник экрана не найден." : "Камера или микрофон не найдены.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Устройство занято другим приложением.";
    }
    if (name === "OverconstrainedError") {
      return "Устройство не поддерживает запрошенное разрешение.";
    }
    return error?.message || String(error || "Неизвестная ошибка");
  }

  function clearCallTimers(call) {
    if (!call) return;
    if (call.ringTimer) clearTimeout(call.ringTimer);
    if (call.connectTimer) clearTimeout(call.connectTimer);
    if (call.recoverTimer) clearTimeout(call.recoverTimer);
    call.ringTimer = 0;
    call.connectTimer = 0;
    call.recoverTimer = 0;
  }

  function startRingTimer(call, peerName) {
    if (!call) return;
    clearTimeout(call.ringTimer);
    call.ringTimer = setTimeout(() => {
      if (runtime.call !== call || call.status === "active") return;
      logCall(call, "ring-timeout");
      endCall(true, { silent: true });
      toast(`${peerName || "Друг"} не отвечает`, "info");
    }, RING_TIMEOUT);
  }

  function startConnectTimer(call) {
    if (!call) return;
    clearTimeout(call.connectTimer);
    call.connectTimer = setTimeout(() => {
      if (runtime.call !== call || call.status === "active") return;
      logCall(call, "connect-timeout", call.pc?.connectionState || "");
      endCall(true, { silent: true });
      toast("Не удалось соединиться. Проверьте сеть или добавьте TURN в настройках.", "error");
    }, CALL_CONNECT_TIMEOUT);
  }

  function stopTestMedia() {
    if (runtime.testOscillator) {
      try { runtime.testOscillator.stop(); } catch { /* ignore */ }
      runtime.testOscillator = null;
    }
    if (runtime.testAudioContext) {
      try { void runtime.testAudioContext.close(); } catch { /* ignore */ }
      runtime.testAudioContext = null;
    }
    if (runtime.testDrawTimer) {
      clearInterval(runtime.testDrawTimer);
      runtime.testDrawTimer = 0;
    }
    runtime.testCanvas = null;
    runtime.testGain = null;
  }

  async function getTestMedia(media) {
    stopTestMedia();
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext("2d");
    let frame = 0;
    const draw = () => {
      frame += 1;
      const hue = (frame * 2) % 360;
      if (ctx) {
        const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        gradient.addColorStop(0, `hsl(${hue} 75% 42%)`);
        gradient.addColorStop(1, `hsl(${(hue + 90) % 360} 75% 22%)`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.font = "700 28px sans-serif";
        ctx.fillText("Infinity Social · call test", 24, 60);
        ctx.font = "500 16px sans-serif";
        ctx.fillText(new Date().toLocaleTimeString("ru-RU"), 24, 92);
      }
    };
    draw();
    runtime.testCanvas = canvas;
    const stream = media === "audio" ? new MediaStream() : canvas.captureStream(15);
    if (media !== "audio") {
      if (runtime.testDrawTimer) clearInterval(runtime.testDrawTimer);
      runtime.testDrawTimer = setInterval(draw, 120);
    }
    try {
      const audioContext = new AudioContext();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const destination = audioContext.createMediaStreamDestination();
      oscillator.frequency.value = 440;
      gain.gain.value = 0.015;
      oscillator.connect(gain).connect(destination);
      oscillator.start();
      void audioContext.resume?.().catch(() => {});
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
      runtime.testAudioContext = audioContext;
      runtime.testOscillator = oscillator;
      runtime.testGain = gain;
    } catch { /* audio is optional in the test mode */ }
    return { stream, source: "test" };
  }

  async function getScreenFallbackStream(call) {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas недоступен для резервного показа экрана");
    ctx.fillStyle = "#05070d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const stream = canvas.captureStream(3);
    call.screenCanvas = canvas;
    call.screenSource = "frames";
    const grabFrame = async () => {
      const response = await fetch("/api/social/screen/frame", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      const ratio = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
      const width = Math.round(bitmap.width * ratio);
      const height = Math.round(bitmap.height * ratio);
      ctx.drawImage(bitmap, Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2), width, height);
      bitmap.close?.();
      call.screenError = "";
    };
    // Do not start a black call when the host has no screen-frame endpoint.
    await grabFrame();
    call.screenPump = true;
    const pump = async () => {
      while (call.screenPump && runtime.call === call) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        try {
          await grabFrame();
        } catch (error) {
          call.screenError = error.message || String(error);
          logCall(call, "screen-frame-error", call.screenError);
          break;
        }
      }
    };
    void pump();
    return stream;
  }

  function stopScreenPump(call) {
    if (!call) return;
    call.screenPump = false;
    call.screenCanvas = null;
  }

  function showCallOverlay(call) {
    if (!dom.callOverlay || !call) return;
    const contact = contactById(call.peerId);
    dom.callOverlay.hidden = false;
    dom.callPeerName.textContent = contact?.name || "Собеседник";
    setAvatar(dom.callPeerAvatar, contact);
    const source = call.screenSource === "frames"
      ? " · резервный режим"
      : call.screenSource === "test"
        ? " · тест"
        : call.screenSource === "native"
          ? " · системный захват"
          : "";
    dom.callMediaLabel.textContent = `${callMediaLabel(call.media)}${source}`;
    dom.callStatus.textContent = call.status === "ringing" ? "Вызов..." : call.status === "reconnecting" ? "Переподключение…" : "Соединение...";
    dom.callDuration.textContent = "00:00";
    dom.callMic.hidden = call.media === "screen" && !call.localStream?.getAudioTracks?.().length;
    dom.callCam.hidden = call.media !== "video" || !call.localStream?.getVideoTracks?.().length;
    dom.callMic.classList.toggle("off", call.muted === true);
    dom.callCam.classList.toggle("off", call.camOff === true);
    if (dom.callUnmute) dom.callUnmute.hidden = true;
    dom.callRemoteVideo.hidden = true;
    dom.callRemoteVideo.srcObject = null;
    dom.callRemoteAudio.srcObject = null;
    dom.callPlaceholder.hidden = false;
    dom.callLocalVideo.hidden = call.media === "audio" || !call.localStream?.getVideoTracks?.().length;
    if (call.localStream && call.media !== "audio") {
      dom.callLocalVideo.srcObject = call.localStream;
      void dom.callLocalVideo.play?.().catch(() => {});
    }
    if (call.remoteStream) attachCallRemote(call);
  }

  function hideCallOverlay() {
    if (!dom.callOverlay) return;
    dom.callOverlay.hidden = true;
    if (dom.callUnmute) dom.callUnmute.hidden = true;
    try {
      dom.callRemoteVideo.srcObject = null;
      dom.callRemoteAudio.srcObject = null;
      dom.callLocalVideo.srcObject = null;
    } catch { /* ignore */ }
    dom.callRemoteVideo.hidden = true;
    dom.callLocalVideo.hidden = true;
  }

  function attachCallRemote(call) {
    if (!call?.remoteStream) return;
    const hasVideo = call.remoteStream.getVideoTracks().length > 0;
    if (hasVideo) {
      dom.callRemoteVideo.srcObject = call.remoteStream;
      dom.callRemoteVideo.hidden = false;
      dom.callRemoteAudio.srcObject = null;
      dom.callPlaceholder.hidden = true;
      void dom.callRemoteVideo.play?.().catch(() => showCallUnmuteHint());
    } else {
      dom.callRemoteAudio.srcObject = call.remoteStream;
      dom.callRemoteVideo.hidden = true;
      dom.callRemoteVideo.srcObject = null;
      dom.callPlaceholder.hidden = false;
      void dom.callRemoteAudio.play?.().catch(() => showCallUnmuteHint());
    }
    dom.callStatus.textContent = call.status === "reconnecting" ? "Переподключение…" : "В звонке";
  }

  function showCallUnmuteHint() {
    if (dom.callUnmute) dom.callUnmute.hidden = false;
    if (dom.callStatus) dom.callStatus.textContent = "Включите звук";
  }

  function startCallTimer(call) {
    if (!call) return;
    if (!call.startedAt) call.startedAt = now();
    if (runtime.callTimer) clearInterval(runtime.callTimer);
    const tick = () => {
      if (runtime.call !== call) return;
      const seconds = Math.max(0, Math.floor((now() - call.startedAt) / 1000));
      dom.callDuration.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    };
    tick();
    runtime.callTimer = setInterval(tick, 1000);
  }

  function flushCallCandidates(call) {
    if (!call?.pc) return;
    call.signalingReady = true;
    const pending = [];
    for (const candidate of call.pendingCandidates || []) {
      try { void call.pc.addIceCandidate(candidate).catch(() => pending.push(candidate)); } catch { pending.push(candidate); }
    }
    call.pendingCandidates = pending;
  }

  function createCallConnection(call) {
    const pc = createPeerConnection();
    call.pc = pc;
    call.pendingCandidates = [];
    call.log = call.log || [];
    logCall(call, "pc-create", call.media);
    pc.addEventListener("icecandidate", (event) => {
      if (!event.candidate || !call.peerId || !call.id) return;
      const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
      logCall(call, "ice-candidate", `${candidate.candidate?.split(" ")[7] || ""} ${candidate.type || ""}`.trim());
      if (!call.signalingReady) {
        call.pendingCandidates.push(candidate);
        return;
      }
      try {
        sendToPeer(call.peerId, { kind: "call-ice", callId: call.id, candidate, at: now() });
      } catch { /* peer may have gone */ }
    });
    pc.addEventListener("track", (event) => {
      if (!call.remoteStream) call.remoteStream = new MediaStream();
      if (event.track && !call.remoteStream.getTracks().some((track) => track.id === event.track.id)) {
        call.remoteStream.addTrack(event.track);
        logCall(call, "remote-track", event.track.kind);
      }
      attachCallRemote(call);
    });
    pc.addEventListener("connectionstatechange", () => {
      logCall(call, "pc-state", pc.connectionState);
      if (pc.connectionState === "connected") {
        clearCallTimers(call);
        call.status = "active";
        dom.callStatus.textContent = "В звонке";
        startCallTimer(call);
      } else if (pc.connectionState === "disconnected") {
        call.status = "reconnecting";
        dom.callStatus.textContent = "Переподключение…";
        if (call.recoverTimer) clearTimeout(call.recoverTimer);
        call.recoverTimer = setTimeout(() => {
          if (runtime.call === call && call.pc?.connectionState === "disconnected") void attemptCallRecovery(call);
        }, 3000);
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        logCall(call, "pc-failed", pc.connectionState);
        endCall(false, { silent: true });
        toast("Соединение звонка потеряно", "error");
      }
    });
    pc.addEventListener("iceconnectionstatechange", () => {
      logCall(call, "ice-state", pc.iceConnectionState);
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        clearCallTimers(call);
        call.status = "active";
        dom.callStatus.textContent = "В звонке";
        startCallTimer(call);
      }
    });
    return pc;
  }

  async function attemptCallRecovery(call) {
    if (!call || runtime.call !== call || !call.pc) return;
    if (call.recovering) return;
    call.recovering = true;
    logCall(call, "recover-start", call.pc.connectionState);
    try {
      if (typeof call.pc.restartIce === "function") call.pc.restartIce();
      const offer = await call.pc.createOffer({ iceRestart: true });
      await call.pc.setLocalDescription(offer);
      sendToPeer(call.peerId, {
        kind: "call-renegotiate",
        callId: call.id,
        sdp: call.pc.localDescription,
        at: now(),
      });
    } catch (error) {
      call.recovering = false;
      logCall(call, "recover-failed", error.message || String(error));
    }
  }

  async function receiveCallRenegotiate(payload, fromId = "") {
    const call = runtime.call;
    if (!call || call.id !== payload.callId || !payload.sdp) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    try {
      logCall(call, "renegotiate-in");
      await call.pc.setRemoteDescription(payload.sdp);
      const answer = await call.pc.createAnswer();
      await call.pc.setLocalDescription(answer);
      sendToPeer(call.peerId, {
        kind: "call-renegotiate-answer",
        callId: call.id,
        sdp: call.pc.localDescription,
        at: now(),
      });
      call.recovering = false;
    } catch (error) {
      logCall(call, "renegotiate-failed", error.message || String(error));
      call.recovering = false;
    }
  }

  async function receiveCallRenegotiateAnswer(payload, fromId = "") {
    const call = runtime.call;
    if (!call || call.id !== payload.callId || !payload.sdp) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    try {
      await call.pc.setRemoteDescription(payload.sdp);
      call.recovering = false;
      logCall(call, "renegotiate-answer");
    } catch (error) {
      call.recovering = false;
      logCall(call, "renegotiate-answer-failed", error.message || String(error));
    }
  }

  function withMediaTimeout(promise, ms, message) {
    let timer = 0;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(message);
        error.name = "TimeoutError";
        reject(error);
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  async function getCallMedia(media, call = null) {
    if (runtime.callTest) {
      const test = await getTestMedia(media);
      if (call) {
        call.screenSource = test.source;
        call.testTimer = call.testTimer || 0;
      }
      return test.stream;
    }
    if (!navigator.mediaDevices) throw new Error("Медиаустройства недоступны");
    if (media === "screen") {
      if (navigator.mediaDevices.getDisplayMedia) {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 15, max: 30 } },
            audio: true,
          });
          if (call) call.screenSource = "native";
          for (const track of stream.getVideoTracks()) {
            track.addEventListener("ended", () => {
              if (runtime.call === call) {
                toast("Демонстрация экрана остановлена", "info");
                endCall(true, { silent: true });
              }
            });
          }
          return stream;
        } catch (error) {
          logCall(call, "display-media-failed", error?.name || error?.message || String(error));
          try {
            const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            if (call) call.screenSource = "native";
            for (const track of stream.getVideoTracks()) {
              track.addEventListener("ended", () => {
                if (runtime.call === call) endCall(true, { silent: true });
              });
            }
            return stream;
          } catch (retryError) {
            const denied = retryError?.name === "NotAllowedError" || retryError?.name === "SecurityError";
            if (state.settings.screenFallback && call && !denied) {
              logCall(call, "screen-fallback");
              toast("Системный захват недоступен — включён резервный режим (3 кадра/с)", "info");
              return getScreenFallbackStream(call);
            }
            throw retryError;
          }
        }
      }
      if (state.settings.screenFallback && call) {
        logCall(call, "screen-fallback");
        toast("Системный захват не поддерживается — включён резервный режим (3 кадра/с)", "info");
        return getScreenFallbackStream(call);
      }
      throw new Error("Демонстрация экрана не поддерживается");
    }
    if (!navigator.mediaDevices.getUserMedia) throw new Error("Доступ к микрофону/камере не поддерживается");
    const constraints = media === "video"
      ? {
          audio: true,
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: "user" } },
        }
      : { audio: true, video: false };
    try {
      return await withMediaTimeout(
        navigator.mediaDevices.getUserMedia(constraints),
        20000,
        "Нет ответа на запрос камеры/микрофона. Разрешите доступ и попробуйте снова.",
      );
    } catch (error) {
      logCall(call, "getusermedia-failed", `${error?.name || ""} ${error?.message || ""}`.trim());
      if (media !== "video") throw error;
      // A missing/blocked camera must not kill the whole video call. Try the
      // audio and video devices separately and continue with what exists.
      let audioStream = null;
      let videoStream = null;
      let audioError = null;
      let videoError = null;
      try {
        audioStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({ audio: true, video: false }),
          10000,
          "Микрофон не ответил на запрос разрешения",
        );
      } catch (audioFailure) {
        audioError = audioFailure;
      }
      try {
        videoStream = await withMediaTimeout(
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: "user" } },
          }),
          10000,
          "Камера не ответила на запрос разрешения",
        );
      } catch (videoFailure) {
        try {
          videoStream = await withMediaTimeout(
            navigator.mediaDevices.getUserMedia({ audio: false, video: true }),
            10000,
            "Камера не ответила на запрос разрешения",
          );
        } catch (retryFailure) {
          videoError = retryFailure || videoFailure;
        }
      }
      const tracks = [
        ...(audioStream?.getAudioTracks?.() || []),
        ...(videoStream?.getVideoTracks?.() || []),
      ];
      if (!tracks.length) {
        throw audioError || videoError || error;
      }
      const stream = new MediaStream(tracks);
      if (call && !stream.getVideoTracks().length && call.direction === "out") {
        call.media = "audio";
        call.camOff = true;
        toast("Камера недоступна — продолжаем аудиозвонком", "info");
      } else if (call && !stream.getVideoTracks().length) {
        call.camOff = true;
        toast("Камера недоступна — вас не будет видно", "info");
      } else if (call && !stream.getAudioTracks().length) {
        call.muted = true;
        toast("Микрофон недоступен — видео будет без звука", "info");
      }
      return stream;
    }
  }

  async function addCallTransceivers(call) {
    const pc = call.pc;
    const stream = call.localStream;
    if (!pc) return;
    if (call.media === "screen") {
      const videoTrack = stream?.getVideoTracks?.()[0];
      const audioTrack = stream?.getAudioTracks?.()[0];
      const transceiver = pc.addTransceiver("video", { direction: "sendonly" });
      if (videoTrack) await transceiver.sender.replaceTrack(videoTrack);
      if (audioTrack) {
        const audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
        await audioTransceiver.sender.replaceTrack(audioTrack);
      }
      return;
    }
    const audioTrack = stream?.getAudioTracks?.()[0];
    const videoTrack = call.media === "video" ? stream?.getVideoTracks?.()[0] : null;
    const audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    if (audioTrack) await audioTransceiver.sender.replaceTrack(audioTrack);
    if (videoTrack) {
      const videoTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
      await videoTransceiver.sender.replaceTrack(videoTrack);
    }
  }

  async function startCall(media, peerIdOverride = "") {
    const peerId = peerIdOverride || runtime.activeChat;
    if (!peerId) {
      toast("Откройте диалог с другом", "info");
      return;
    }
    const contact = contactById(peerId);
    if (!contact) {
      toast("Контакт не найден", "error");
      return;
    }
    if (runtime.call) {
      toast("Сначала завершите текущий звонок", "info");
      return;
    }
    if (runtime.incomingCall) {
      toast("Сначала примите или отклоните входящий звонок", "info");
      return;
    }
    if (runtime.gcall) {
      toast("Сначала завершите групповой звонок", "info");
      return;
    }
    if (!webRtcSupported) {
      toast("WebRTC недоступен в этой среде", "error");
      return;
    }
    if (!runtime.links.has(peerId) && runtime.links.size === 0) {
      toast(`${contact.name} не в сети — звонок невозможен`, "error");
      return;
    }
    const call = {
      id: uid("call-"),
      peerId,
      media,
      direction: "out",
      pc: null,
      localStream: null,
      remoteStream: null,
      status: "ringing",
      startedAt: 0,
      muted: false,
      camOff: false,
      signalingReady: false,
      pendingCandidates: [],
      ringTimer: 0,
      connectTimer: 0,
      recovering: false,
      log: [],
      screenSource: "",
    };
    runtime.call = call;
    logCall(call, "start", `${media} ${runtime.callTest ? "test" : "real"}`);
    showCallOverlay(call);
    try {
      call.localStream = await getCallMedia(media, call);
      if (runtime.call !== call) {
        call.localStream?.getTracks?.().forEach((track) => track.stop());
        return;
      }
      createCallConnection(call);
      await addCallTransceivers(call);
      const offer = await call.pc.createOffer();
      await call.pc.setLocalDescription(offer);
      sendToPeer(peerId, {
        kind: "call-offer",
        callId: call.id,
        media: call.media,
        sdp: call.pc.localDescription,
        fromName: state.identity.name,
        screenSource: call.screenSource,
        at: now(),
      });
      flushCallCandidates(call);
      startRingTimer(call, contact.name);
      showCallOverlay(call);
      toast(`${callMediaLabel(call.media)}: вызов ${contact.name}`, "info");
    } catch (error) {
      logCall(call, "start-failed", error?.name || error?.message || String(error));
      endCall(false, { silent: true });
      toast(`Не удалось начать звонок: ${callErrorMessage(error, call.media || media)}`, "error");
    }
  }

  function showIncomingCallModal(incoming) {
    const contact = contactById(incoming.fromId);
    openModal({
      title: incoming.media === "video" ? "Входящий видеозвонок" : incoming.media === "screen" ? "Входящая демонстрация экрана" : "Входящий звонок",
      subtitle: `${contact?.name || incoming.fromName} звонит вам.`,
      icon: incoming.media === "video" ? "fa-video" : incoming.media === "screen" ? "fa-display" : "fa-phone",
      body: `<div class="dc-info-list"><div><span>Собеседник</span><b>${escapeHtml(contact?.name || incoming.fromName || "Друг")}</b></div><div><span>Тип</span><b>${escapeHtml(callMediaLabel(incoming.media))}</b></div></div>`,
      onClose: () => {
        if (runtime.incomingCall?.callId === incoming.callId) declineIncomingCall(true);
      },
      keepIncomingCall: true,
      actions: [
        { label: "Отклонить", danger: true, onClick: () => declineIncomingCall(false) },
        { label: "Принять", icon: "fa-phone", primary: true, onClick: () => { void acceptIncomingCall(); } },
      ],
    });
    runtime.incomingCallModal = incoming.callId;
  }

  function receiveCallOffer(payload, fromId) {
    if (!payload || !payload.callId || !payload.sdp || !payload.media) return;
    if (runtime.call || runtime.incomingCall || runtime.gcall) {
      try {
        sendToPeer(fromId, { kind: "call-decline", callId: payload.callId, reason: "busy", at: now() });
      } catch { /* peer may be gone */ }
      return;
    }
    runtime.incomingCall = {
      callId: payload.callId,
      fromId,
      fromName: cleanText(payload.fromName, 48, contactById(fromId)?.name || "Друг"),
      media: ["audio", "video", "screen"].includes(payload.media) ? payload.media : "audio",
      sdp: payload.sdp,
      screenSource: cleanText(payload.screenSource, 24, ""),
      candidates: [],
      at: now(),
      timeout: 0,
    };
    runtime.incomingCall.timeout = setTimeout(() => {
      if (runtime.incomingCall?.callId === payload.callId) declineIncomingCall(false, "timeout");
    }, RING_TIMEOUT);
    try {
      sendToPeer(fromId, { kind: "call-ring", callId: payload.callId, at: now() });
    } catch { /* peer may be gone */ }
    showIncomingCallModal(runtime.incomingCall);
    notifyParent(`${runtime.incomingCall.fromName}: входящий ${callMediaLabel(runtime.incomingCall.media)}`);
  }

  async function acceptIncomingCall() {
    const incoming = runtime.incomingCall;
    if (!incoming) return;
    if (runtime.call || runtime.gcall) {
      declineIncomingCall(false, "busy");
      return;
    }
    if (incoming.timeout) clearTimeout(incoming.timeout);
    runtime.incomingCall = null;
    runtime.incomingCallModal = "";
    closeModal();
    const call = {
      id: incoming.callId,
      peerId: incoming.fromId,
      media: incoming.media,
      direction: "in",
      pc: null,
      localStream: null,
      remoteStream: null,
      status: "connecting",
      startedAt: 0,
      muted: false,
      camOff: false,
      signalingReady: false,
      pendingCandidates: [],
      ringTimer: 0,
      connectTimer: 0,
      recovering: false,
      log: [],
      screenSource: incoming.screenSource || "",
    };
    runtime.call = call;
    logCall(call, "accept", incoming.media);
    showCallOverlay(call);
    try {
      if (incoming.media !== "screen") call.localStream = await getCallMedia(incoming.media, call);
      if (runtime.call !== call) {
        call.localStream?.getTracks?.().forEach((track) => track.stop());
        return;
      }
      createCallConnection(call);
      await call.pc.setRemoteDescription(incoming.sdp);
      if (call.localStream) {
        for (const track of call.localStream.getTracks()) {
          const transceiver = call.pc.getTransceivers().find((item) =>
            item.receiver?.track?.kind === track.kind && (!item.sender || !item.sender.track),
          );
          if (transceiver) await transceiver.sender.replaceTrack(track);
          else call.pc.addTrack(track, call.localStream);
        }
      }
      const answer = await call.pc.createAnswer();
      await call.pc.setLocalDescription(answer);
      sendToPeer(incoming.fromId, {
        kind: "call-answer",
        callId: call.id,
        sdp: call.pc.localDescription,
        at: now(),
      });
      startConnectTimer(call);
      flushCallCandidates(call);
      for (const candidate of incoming.candidates) {
        try { await call.pc.addIceCandidate(candidate); } catch { /* ignore */ }
      }
      showCallOverlay(call);
      toast(`Звонок с ${contactById(incoming.fromId)?.name || incoming.fromName}`, "success");
    } catch (error) {
      logCall(call, "accept-failed", error?.name || error?.message || String(error));
      try { sendToPeer(incoming.fromId, { kind: "call-end", callId: incoming.callId, at: now() }); } catch { /* ignore */ }
      endCall(false, { silent: true });
      toast(`Не удалось принять звонок: ${callErrorMessage(error, incoming.media)}`, "error");
    }
  }

  function declineIncomingCall(quiet = false, reason = "declined") {
    const incoming = runtime.incomingCall;
    if (!incoming) return;
    if (incoming.timeout) clearTimeout(incoming.timeout);
    runtime.incomingCall = null;
    runtime.incomingCallModal = "";
    try {
      sendToPeer(incoming.fromId, { kind: "call-decline", callId: incoming.callId, reason, at: now() });
    } catch { /* ignore */ }
    if (!quiet) closeModal();
  }

  async function receiveCallAnswer(payload, fromId = "") {
    const call = runtime.call;
    if (!call || call.id !== payload.callId) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    try {
      await call.pc.setRemoteDescription(payload.sdp);
      call.status = "connecting";
      flushCallCandidates(call);
      if (call.ringTimer) clearTimeout(call.ringTimer);
      call.ringTimer = 0;
      startConnectTimer(call);
      dom.callStatus.textContent = "Соединение...";
      logCall(call, "answer");
    } catch (error) {
      logCall(call, "answer-failed", error.message || String(error));
      toast(`Ошибка звонка: ${error.message || error}`, "error");
      endCall(false, { silent: true });
    }
  }

  function receiveCallRing(payload, fromId = "") {
    const call = runtime.call;
    if (!call || call.id !== payload.callId) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    if (call.status === "ringing") {
      dom.callStatus.textContent = "Звоним…";
      logCall(call, "ring-ack");
    }
  }

  async function receiveCallIce(payload, fromId) {
    const candidate = payload.candidate;
    if (!candidate) return;
    if (runtime.incomingCall && runtime.incomingCall.callId === payload.callId) {
      if (fromId && runtime.incomingCall.fromId && fromId !== runtime.incomingCall.fromId) return;
      runtime.incomingCall.candidates.push(candidate);
      return;
    }
    const call = runtime.call;
    if (!call || call.id !== payload.callId) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    if (!call.pc) {
      call.pendingCandidates.push(candidate);
      return;
    }
    try {
      await call.pc.addIceCandidate(candidate);
    } catch {
      call.pendingCandidates.push(candidate);
    }
  }

  function receiveCallEnd(payload, fromId) {
    if (runtime.incomingCall && runtime.incomingCall.callId === payload.callId) {
      if (fromId && runtime.incomingCall.fromId && fromId !== runtime.incomingCall.fromId) return;
      if (runtime.incomingCall.timeout) clearTimeout(runtime.incomingCall.timeout);
      runtime.incomingCall = null;
      closeModal();
      toast("Звонок отменён", "info");
      return;
    }
    if (runtime.call?.id === payload.callId) {
      if (fromId && runtime.call.peerId && fromId !== runtime.call.peerId) return;
      const peerName = contactById(runtime.call.peerId)?.name || "Собеседник";
      endCall(false, { silent: true });
      toast(`${peerName} завершил звонок`, "info");
    }
  }

  function receiveCallDecline(payload, fromId = "") {
    const call = runtime.call;
    if (!call || call.id !== payload.callId) return;
    if (fromId && call.peerId && fromId !== call.peerId) return;
    const peerName = contactById(call.peerId)?.name || "Собеседник";
    const reason = payload.reason === "busy" ? "занят" : payload.reason === "timeout" ? "не отвечает" : "отклонил звонок";
    logCall(call, "declined", payload.reason || "declined");
    endCall(false, { silent: true });
    toast(`${peerName} ${reason}`, "info");
  }

  function endCall(notify = true, options = {}) {
    const call = runtime.call;
    if (!call) {
      hideCallOverlay();
      return;
    }
    if (notify) {
      try { sendToPeer(call.peerId, { kind: "call-end", callId: call.id, at: now() }); } catch { /* ignore */ }
    }
    logCall(call, "end", notify ? "notify" : "local");
    clearCallTimers(call);
    stopScreenPump(call);
    stopTestMedia();
    if (runtime.callTimer) {
      clearInterval(runtime.callTimer);
      runtime.callTimer = 0;
    }
    try { call.localStream?.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
    try { call.pc?.close(); } catch { /* ignore */ }
    for (const track of call.remoteStream?.getTracks?.() || []) {
      try { track.stop(); } catch { /* ignore */ }
    }
    runtime.call = null;
    hideCallOverlay();
    if (!options.silent) toast("Звонок завершён", "info");
  }

  function toggleCallMic() {
    const call = runtime.call;
    const track = call?.localStream?.getAudioTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    call.muted = !track.enabled;
    dom.callMic?.classList.toggle("off", call.muted);
    if (call.roomId) {
      const room = roomById(call.roomId);
      if (room) {
        const presence = roomVoicePresence(room, call.channelId);
        if (presence[state.identity.id]) presence[state.identity.id].muted = call.muted;
        saveGroup(room);
      }
      renderGroupCall();
    }
  }

  function toggleCallCam() {
    const call = runtime.call;
    const track = call?.localStream?.getVideoTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    call.camOff = !track.enabled;
    dom.callCam?.classList.toggle("off", call.camOff);
    if (call.roomId) {
      const room = roomById(call.roomId);
      if (room) {
        const presence = roomVoicePresence(room, call.channelId);
        if (presence[state.identity.id]) presence[state.identity.id].video = !call.camOff;
        saveGroup(room);
      }
      renderGroupCall();
    }
  }

  function handleCallPayload(payload, fromId) {
    if (payload.kind === "call-offer") {
      receiveCallOffer(payload, fromId);
      return;
    }
    if (payload.kind === "call-ring") {
      receiveCallRing(payload, fromId);
      return;
    }
    if (payload.kind === "call-answer") {
      void receiveCallAnswer(payload, fromId);
      return;
    }
    if (payload.kind === "call-ice") {
      void receiveCallIce(payload, fromId);
      return;
    }
    if (payload.kind === "call-renegotiate") {
      void receiveCallRenegotiate(payload, fromId);
      return;
    }
    if (payload.kind === "call-renegotiate-answer") {
      void receiveCallRenegotiateAnswer(payload, fromId);
      return;
    }
    if (payload.kind === "call-end") {
      receiveCallEnd(payload, fromId);
      return;
    }
    if (payload.kind === "call-decline") {
      receiveCallDecline(payload, fromId);
    }
  }

  function groupCallPeerName(peerId, fallback = "") {
    const group = runtime.gcall ? groupById(runtime.gcall.groupId) : null;
    return contactById(peerId)?.name || group?.members?.[peerId]?.name || fallback || "Участник";
  }

  function groupCallTargets(group) {
    const ownerLinked = runtime.links.has(group.ownerId);
    return Object.values(group.members)
      .filter((member) => member.id !== state.identity.id && (runtime.links.has(member.id) || ownerLinked));
  }

  function sendGroupCallPayload(targetId, payload) {
    if (!targetId || targetId === state.identity.id) return false;
    const group = groupById(payload.groupId) || (runtime.gcall ? groupById(runtime.gcall.groupId) : null);
    if (!group || !group.members[targetId]) return false;
    try {
      if (runtime.links.has(targetId)) {
        sendToPeer(targetId, payload);
        return true;
      }
    } catch { /* try relay */ }
    const ownerId = group.ownerId;
    if (ownerId && ownerId !== state.identity.id && ownerId !== targetId && runtime.links.has(ownerId)) {
      try {
        sendToPeer(ownerId, {
          kind: "gcall-relay",
          groupId: group.id,
          callId: payload.callId,
          senderId: state.identity.id,
          targetId,
          payload,
          at: now(),
        });
        return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  function groupCallStatusText(call) {
    const count = call.participants.size;
    const word = count % 10 === 1 && count % 100 !== 11 ? "участник" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "участника" : "участников";
    return `${count} ${word} · ${call.role === "host" ? "вы организатор" : "mesh-соединение"}`;
  }

  function renderGroupCall() {
    const call = runtime.gcall;
    if (call?.roomId) {
      renderRoomVoiceStage(call);
      return;
    }
    if (!call || !dom.gcallOverlay) return;
    const group = groupById(call.groupId);
    if (dom.gcallTitle) dom.gcallTitle.textContent = group ? `Голосовая комната · ${group.name}` : "Голосовая комната";
    if (dom.gcallStatus) dom.gcallStatus.textContent = groupCallStatusText(call);
    dom.gcallCam.hidden = !call.video;
    dom.gcallCam.classList.toggle("off", call.camOff === true);
    if (dom.gcallParticipants) {
      dom.gcallParticipants.innerHTML = [...call.participants.entries()].map(([peerId, name]) => {
        const profile = peerId === state.identity.id
          ? state.identity
          : contactById(peerId) || { id: peerId, name, color: colorFor(peerId), emoji: "" };
        const peer = call.peers.get(peerId);
        const stream = peerId === state.identity.id ? call.localStream : peer?.remoteStream;
        const hasVideo = call.video && Boolean(stream?.getVideoTracks?.().length) && (peerId !== state.identity.id || !call.camOff);
        const connected = peerId === state.identity.id || peer?.pc?.connectionState === "connected";
        return `<div class="dc-gcall-tile ${hasVideo ? "has-video" : ""}" data-gcall-tile="${escapeAttr(peerId)}">
          ${hasVideo ? `<video data-gcall-video="${escapeAttr(peerId)}" autoplay playsinline ${peerId === state.identity.id ? "muted" : ""}></video>` : avatarMarkup(profile)}
          <div class="dc-gcall-tile-copy">
            <b>${escapeHtml(name)}${peerId === state.identity.id ? " (вы)" : ""}</b>
            <small>${peerId === state.identity.id ? (call.camOff ? "камера выкл" : "камера") : connected ? "в комнате" : "подключение..."}</small>
          </div>
        </div>`;
      }).join("");
      for (const [peerId, peer] of call.peers.entries()) {
        const video = [...dom.gcallParticipants.querySelectorAll("[data-gcall-video]")]
          .find((element) => element.dataset.gcallVideo === peerId);
        if (video && peer.remoteStream) video.srcObject = peer.remoteStream;
        const hasVideo = Boolean(peer.remoteStream?.getVideoTracks?.().length);
        if (peer.audio) peer.audio.muted = hasVideo;
      }
      const localVideo = [...dom.gcallParticipants.querySelectorAll("[data-gcall-video]")]
        .find((element) => element.dataset.gcallVideo === state.identity.id);
      if (localVideo && call.localStream) localVideo.srcObject = call.localStream;
    }
    dom.gcallMic?.classList.toggle("off", call.muted === true);
  }

  function showGroupCallOverlay(call) {
    if (!call) return;
    if (call.roomId) {
      if (dom.gcallOverlay) dom.gcallOverlay.hidden = true;
      renderRoom();
      return;
    }
    if (!dom.gcallOverlay) return;
    dom.gcallOverlay.hidden = false;
    renderGroupCall();
  }

  function hideGroupCallOverlay() {
    if (!dom.gcallOverlay) return;
    dom.gcallOverlay.hidden = true;
    if (dom.gcallParticipants) dom.gcallParticipants.innerHTML = "";
    if (dom.gcallAudio) dom.gcallAudio.innerHTML = "";
  }

  function ensureGroupCallPeer(call, peerId, name, options = {}) {
    let peer = call.peers.get(peerId);
    if (peer) {
      if (name) call.participants.set(peerId, name);
      return peer;
    }
    const pc = createPeerConnection();
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.setAttribute("playsinline", "");
    try { dom.gcallAudio?.append(audio); } catch { /* ignore */ }
    peer = {
      pc,
      audio,
      remoteStream: new MediaStream(),
      pendingCandidates: [],
      remoteSet: false,
      offerSent: false,
      name: name || groupCallPeerName(peerId),
    };
    call.peers.set(peerId, peer);
    call.participants.set(peerId, peer.name);
    if (options.localTracks !== false) {
      for (const track of call.localStream?.getTracks?.() || []) {
        try { pc.addTrack(track, call.localStream); } catch { /* ignore */ }
      }
    }
    pc.addEventListener("icecandidate", (event) => {
      if (!event.candidate || runtime.gcall !== call) return;
      const candidate = event.candidate.toJSON ? event.candidate.toJSON() : event.candidate;
      try {
        sendGroupCallPayload(peerId, {
          kind: "gcall-ice",
          callId: call.callId,
          groupId: call.groupId,
          candidate,
          at: now(),
        });
      } catch { /* peer may have left */ }
    });
    pc.addEventListener("track", (event) => {
      if (!event.track) return;
      if (!peer.remoteStream.getTracks().some((track) => track.id === event.track.id)) {
        peer.remoteStream.addTrack(event.track);
      }
      peer.audio.srcObject = peer.remoteStream;
      peer.audio.play().catch(() => {});
      renderGroupCall();
    });
    pc.addEventListener("connectionstatechange", () => {
      if (runtime.gcall !== call) return;
      if (pc.connectionState === "connected") {
        renderGroupCall();
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        removeGroupCallPeer(call, peerId);
      }
    });
    renderGroupCall();
    return peer;
  }

  function removeGroupCallPeer(call, peerId) {
    const peer = call?.peers.get(peerId);
    if (!peer) return;
    try { peer.pc.close(); } catch { /* ignore */ }
    try { peer.audio.pause(); peer.audio.srcObject = null; peer.audio.remove(); } catch { /* ignore */ }
    for (const track of peer.remoteStream?.getTracks?.() || []) {
      try { track.stop(); } catch { /* ignore */ }
    }
    call.peers.delete(peerId);
    call.participants.delete(peerId);
    renderGroupCall();
  }

  async function connectGroupCallPeer(call, peerId, name, shouldOffer) {
    if (!call || runtime.gcall !== call || !peerId || peerId === state.identity.id) return null;
    const peer = ensureGroupCallPeer(call, peerId, name);
    if (!shouldOffer || peer.offerSent) return peer;
    peer.offerSent = true;
    try {
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      sendGroupCallPayload(peerId, {
        kind: "gcall-offer",
        callId: call.callId,
        groupId: call.groupId,
        sdp: peer.pc.localDescription,
        fromName: state.identity.name,
        at: now(),
      });
    } catch (error) {
      removeGroupCallPeer(call, peerId);
      console.warn("infinity-social: group call offer failed", error);
    }
    return peer;
  }

  async function startGroupCall(media = "audio") {
    const group = currentGroup();
    if (!group || group.type !== "group" || group.pendingInvite) return;
    if (runtime.call || runtime.incomingCall) {
      toast("Сначала завершите личный звонок", "info");
      return;
    }
    if (runtime.gcall) {
      toast("Вы уже в голосовой комнате", "info");
      return;
    }
    const targets = groupCallTargets(group);
    if (!targets.length) {
      toast("Никто из участников сейчас не в сети", "info");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Микрофон недоступен", "error");
      return;
    }
    let stream;
    try {
      stream = await getCallMedia(media === "video" ? "video" : "audio");
    } catch (error) {
      toast(`Не удалось включить микрофон: ${error.message || error}`, "error");
      return;
    }
    const call = {
      callId: uid("gcall-"),
      groupId: group.id,
      role: "host",
      initiatorId: state.identity.id,
      participants: new Map([[state.identity.id, state.identity.name]]),
      peers: new Map(),
      localStream: stream,
      media: media === "video" ? "video" : "audio",
      video: media === "video",
      muted: false,
      camOff: media !== "video",
      startedAt: now(),
    };
    runtime.gcall = call;
    showGroupCallOverlay(call);
    let invited = 0;
    for (const target of targets) {
      if (sendGroupCallPayload(target.id, {
        kind: "gcall-start",
        callId: call.callId,
        groupId: group.id,
        groupName: group.name,
        media: call.media,
        video: call.video,
        fromName: state.identity.name,
        at: now(),
      })) invited += 1;
    }
    toast(`Голосовая комната: приглашено ${invited}`, "success");
  }

  function showGroupCallIncomingModal(incoming) {
    const group = groupById(incoming.groupId);
    openModal({
      title: "Групповой звонок",
      subtitle: `${incoming.fromName} приглашает в «${group?.name || incoming.groupName || "сообщество"}».`,
      icon: "fa-phone",
      onClose: () => {
        if (runtime.gcallIncoming?.callId === incoming.callId) declineIncomingGroupCall(true);
      },
      actions: [
        { label: "Отклонить", danger: true, onClick: () => declineIncomingGroupCall(false) },
        { label: "Войти", icon: "fa-phone", primary: true, onClick: () => { void acceptGroupCall(); } },
      ],
    });
  }

  function receiveGroupCallStart(payload, fromId) {
    const group = groupById(cleanText(payload.groupId, 100, ""));
    if (!group || (group.type !== "group" && group.type !== "room") || !group.members[state.identity.id] || group.pendingInvite) return;
    if (!group.members[fromId]) return;
    if (runtime.call || runtime.gcall || runtime.gcallIncoming) {
      try {
        sendGroupCallPayload(fromId, { kind: "gcall-decline", callId: payload.callId, groupId: group.id, reason: "busy", at: now() });
      } catch { /* ignore */ }
      return;
    }
    runtime.gcallIncoming = {
      callId: cleanText(payload.callId, 100, ""),
      groupId: group.id,
      groupName: cleanText(payload.groupName, 64, group.name),
      fromId,
      fromName: contactById(fromId)?.name || cleanText(payload.fromName, 48, "Участник"),
      at: now(),
    };
    showGroupCallIncomingModal(runtime.gcallIncoming);
    notifyParent(`${runtime.gcallIncoming.fromName}: групповой звонок`);
  }

  function declineIncomingGroupCall(quiet = false) {
    const incoming = runtime.gcallIncoming;
    if (!incoming) return;
    runtime.gcallIncoming = null;
    try {
      sendGroupCallPayload(incoming.fromId, { kind: "gcall-decline", callId: incoming.callId, groupId: incoming.groupId, reason: "declined", at: now() });
    } catch { /* ignore */ }
    if (!quiet) closeModal();
  }

  async function acceptGroupCall() {
    const incoming = runtime.gcallIncoming;
    if (!incoming) return;
    runtime.gcallIncoming = null;
    closeModal();
    if (runtime.call || runtime.incomingCall) {
      try {
        sendGroupCallPayload(incoming.fromId, { kind: "gcall-decline", callId: incoming.callId, groupId: incoming.groupId, reason: "busy", at: now() });
      } catch { /* ignore */ }
      return;
    }
    if (runtime.gcall) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Микрофон недоступен", "error");
      return;
    }
    const callMedia = incoming.media === "video" ? "video" : "audio";
    let stream;
    try {
      stream = await getCallMedia(callMedia);
    } catch (error) {
      try {
        sendGroupCallPayload(incoming.fromId, { kind: "gcall-decline", callId: incoming.callId, groupId: incoming.groupId, reason: "media", at: now() });
      } catch { /* ignore */ }
      toast(`Не удалось включить микрофон: ${error.message || error}`, "error");
      return;
    }
    const call = {
      callId: incoming.callId,
      groupId: incoming.groupId,
      role: "guest",
      initiatorId: incoming.fromId,
      participants: new Map([[state.identity.id, state.identity.name]]),
      peers: new Map(),
      localStream: stream,
      media: callMedia,
      video: callMedia === "video",
      muted: false,
      camOff: callMedia !== "video",
      startedAt: now(),
    };
    runtime.gcall = call;
    showGroupCallOverlay(call);
    sendGroupCallPayload(incoming.fromId, {
      kind: "gcall-join",
      callId: call.callId,
      groupId: call.groupId,
      fromName: state.identity.name,
      at: now(),
    });
    void connectGroupCallPeer(call, incoming.fromId, incoming.fromName, state.identity.id < incoming.fromId);
    toast("Вы в голосовой комнате", "success");
  }

  function receiveGroupCallJoin(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId) return;
    const group = groupById(call.groupId);
    if (!group || !group.members[fromId]) return;
    const name = contactById(fromId)?.name || group.members[fromId].name || cleanText(payload.fromName, 48, "Участник");
    call.participants.set(fromId, name);
    const others = [...call.participants.keys()].filter((id) => id !== state.identity.id && id !== fromId);
    for (const otherId of others) {
      sendGroupCallPayload(fromId, {
        kind: "gcall-peer",
        callId: call.callId,
        groupId: call.groupId,
        peerId: otherId,
        peerName: call.participants.get(otherId),
        at: now(),
      });
      sendGroupCallPayload(otherId, {
        kind: "gcall-peer",
        callId: call.callId,
        groupId: call.groupId,
        peerId: fromId,
        peerName: name,
        at: now(),
      });
    }
    void connectGroupCallPeer(call, fromId, name, state.identity.id < fromId);
    renderGroupCall();
  }

  function receiveGroupCallPeer(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId) return;
    const group = groupById(call.groupId);
    const peerId = cleanText(payload.peerId, 100, "");
    if (!group || !peerId || peerId === state.identity.id || !group.members[peerId]) return;
    const name = contactById(peerId)?.name || group.members[peerId].name || cleanText(payload.peerName, 48, "Участник");
    call.participants.set(peerId, name);
    if (call.roomId) {
      const presence = roomVoicePresence(group, call.channelId);
      presence[peerId] = { id: peerId, name, joinedAt: now(), muted: false, video: false };
      saveGroup(group);
    }
    void connectGroupCallPeer(call, peerId, name, state.identity.id < peerId);
  }

  async function receiveGroupCallOffer(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId) return;
    const group = groupById(call.groupId);
    if (!group || !group.members[fromId]) return;
    const peer = ensureGroupCallPeer(
      call,
      fromId,
      contactById(fromId)?.name || group.members[fromId].name,
      { localTracks: false },
    );
    try {
      await peer.pc.setRemoteDescription(payload.sdp);
      peer.remoteSet = true;
      for (const candidate of peer.pendingCandidates) {
        try { await peer.pc.addIceCandidate(candidate); } catch { /* ignore */ }
      }
      peer.pendingCandidates = [];
      for (const track of call.localStream?.getTracks?.() || []) {
        const transceiver = peer.pc.getTransceivers().find((item) =>
          item.receiver?.track?.kind === track.kind && (!item.sender || !item.sender.track),
        );
        if (transceiver) await transceiver.sender.replaceTrack(track);
        else try { peer.pc.addTrack(track, call.localStream); } catch { /* ignore */ }
      }
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      sendGroupCallPayload(fromId, {
        kind: "gcall-answer",
        callId: call.callId,
        groupId: call.groupId,
        sdp: peer.pc.localDescription,
        at: now(),
      });
    } catch (error) {
      removeGroupCallPeer(call, fromId);
      console.warn("infinity-social: group call answer failed", error);
    }
  }

  async function receiveGroupCallAnswer(payload, fromId) {
    const call = runtime.gcall;
    const peer = call?.peers.get(fromId);
    if (!call || !peer || call.callId !== payload.callId) return;
    try {
      await peer.pc.setRemoteDescription(payload.sdp);
      peer.remoteSet = true;
      for (const candidate of peer.pendingCandidates) {
        try { await peer.pc.addIceCandidate(candidate); } catch { /* ignore */ }
      }
      peer.pendingCandidates = [];
    } catch (error) {
      removeGroupCallPeer(call, fromId);
    }
  }

  async function receiveGroupCallIce(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId || !payload.candidate) return;
    const group = groupById(call.groupId);
    if (!group || !group.members[fromId]) return;
    const peer = ensureGroupCallPeer(call, fromId, groupCallPeerName(fromId));
    if (peer.remoteSet) {
      try { await peer.pc.addIceCandidate(payload.candidate); } catch { /* ignore */ }
    } else {
      peer.pendingCandidates.push(payload.candidate);
    }
  }

  function receiveGroupCallLeave(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId) return;
    removeGroupCallPeer(call, fromId);
    if (fromId === call.initiatorId && call.role === "guest") {
      toast("Организатор вышел из комнаты", "info");
    }
  }

  function receiveGroupCallEnd(payload) {
    const call = runtime.gcall;
    if (!call || (payload.callId && payload.callId !== call.callId)) return;
    leaveGroupCall(false);
    toast("Групповой звонок завершён", "info");
  }

  function receiveGroupCallDecline(payload, fromId) {
    const call = runtime.gcall;
    if (!call || call.callId !== payload.callId) return;
    call.participants.delete(fromId);
    renderGroupCall();
    toast(`${groupCallPeerName(fromId)} не сможет присоединиться`, "info");
  }

  function leaveGroupCall(notify = true) {
    const call = runtime.gcall;
    if (call?.roomId) {
      leaveRoomVoice(notify);
      return;
    }
    if (!call) {
      hideGroupCallOverlay();
      return;
    }
    if (notify) {
      const kind = call.role === "host" ? "gcall-end" : "gcall-leave";
      for (const peerId of call.peers.keys()) {
        try {
          sendGroupCallPayload(peerId, { kind, callId: call.callId, groupId: call.groupId, at: now() });
        } catch { /* ignore */ }
      }
    }
    for (const peer of call.peers.values()) {
      try { peer.pc.close(); } catch { /* ignore */ }
      try { peer.audio.pause(); peer.audio.srcObject = null; peer.audio.remove(); } catch { /* ignore */ }
    }
    try { call.localStream?.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
    stopTestMedia();
    runtime.gcall = null;
    hideGroupCallOverlay();
    toast("Вы вышли из голосовой комнаты", "info");
  }

  function toggleGroupCallMic() {
    const call = runtime.gcall;
    const track = call?.localStream?.getAudioTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    call.muted = !track.enabled;
    dom.gcallMic?.classList.toggle("off", call.muted);
    if (call.roomId) {
      const room = roomById(call.roomId);
      if (room) {
        const presence = roomVoicePresence(room, call.channelId);
        if (presence[state.identity.id]) presence[state.identity.id].muted = call.muted;
        saveGroup(room);
        broadcastRoomVoicePresence(room, call);
      }
    }
    renderGroupCall();
  }

  function toggleGroupCallCam() {
    const call = runtime.gcall;
    const track = call?.localStream?.getVideoTracks?.()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    call.camOff = !track.enabled;
    dom.gcallCam?.classList.toggle("off", call.camOff);
    if (call.roomId) {
      const room = roomById(call.roomId);
      if (room) {
        const presence = roomVoicePresence(room, call.channelId);
        if (presence[state.identity.id]) presence[state.identity.id].video = !call.camOff;
        saveGroup(room);
        broadcastRoomVoicePresence(room, call);
      }
    }
    renderGroupCall();
  }

  function receiveGroupCallRelay(payload, fromId) {
    const group = groupById(cleanText(payload.groupId, 100, ""));
    if (!group || !group.members[fromId]) return;
    const inner = payload.payload;
    if (!inner || typeof inner.kind !== "string" || !inner.kind.startsWith("gcall-")) return;
    const targetId = cleanText(payload.targetId, 100, "");
    if (!targetId || !group.members[targetId]) return;
    const senderId = fromId === group.ownerId ? cleanText(payload.senderId, 100, "") : fromId;
    if (!group.members[senderId]) return;
    if (targetId === state.identity.id) {
      handleGroupCallPayload(inner, senderId);
      return;
    }
    try {
      if (runtime.links.has(targetId)) {
        sendToPeer(targetId, { ...payload, senderId, at: now() });
      }
    } catch { /* target gone */ }
  }

  function handleGroupCallPayload(payload, fromId) {
    if (payload.kind === "gcall-relay") receiveGroupCallRelay(payload, fromId);
    else if (payload.kind === "gcall-room-join") receiveRoomVoiceJoin(payload, fromId);
    else if (payload.kind === "gcall-room-leave") receiveRoomVoiceLeave(payload, fromId);
    else if (payload.kind === "gcall-room-presence-request") receiveRoomVoicePresenceRequest(payload, fromId);
    else if (payload.kind === "gcall-room-presence") receiveRoomVoicePresence(payload, fromId);
    else if (payload.kind === "gcall-start") receiveGroupCallStart(payload, fromId);
    else if (payload.kind === "gcall-join") receiveGroupCallJoin(payload, fromId);
    else if (payload.kind === "gcall-peer") receiveGroupCallPeer(payload, fromId);
    else if (payload.kind === "gcall-offer") void receiveGroupCallOffer(payload, fromId);
    else if (payload.kind === "gcall-answer") void receiveGroupCallAnswer(payload, fromId);
    else if (payload.kind === "gcall-ice") void receiveGroupCallIce(payload, fromId);
    else if (payload.kind === "gcall-leave") receiveGroupCallLeave(payload, fromId);
    else if (payload.kind === "gcall-end") receiveGroupCallEnd(payload);
    else if (payload.kind === "gcall-decline") receiveGroupCallDecline(payload, fromId);
  }

  function flashChatMessage(messageId) {
    const node = [...dom.chatMessages.querySelectorAll(".dc-msg[data-message-id]")]
      .find((element) => element.dataset.messageId === messageId);
    if (!node) return;
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    node.classList.add("flash");
    setTimeout(() => node.classList.remove("flash"), 1400);
  }

  function showChatSearch() {
    const peerId = runtime.activeChat;
    if (!peerId) return;
    openModal({
      title: "Поиск по переписке",
      subtitle: "Текст, вложения, ответы и пересланные сообщения.",
      icon: "fa-magnifying-glass",
      body: `<label class="dc-field-block"><span>Запрос</span><input id="chat-search-input" type="search" placeholder="Что найти..." /></label><div class="dc-chat-search-results" id="chat-search-results"></div>`,
      actions: [{ label: "Закрыть", onClick: () => closeModal() }],
    });
    const input = $("#chat-search-input");
    const results = $("#chat-search-results");
    const paint = () => {
      const query = String(input?.value || "").trim().toLowerCase();
      const conversation = state.conversations[peerId];
      if (!results) return;
      if (!query) {
        results.innerHTML = `<div class="dc-chat-search-result">Введите запрос.</div>`;
        return;
      }
      const matches = (conversation?.messages || []).filter((message) =>
        [message.text, message.replyTo?.text, message.forwardedFrom, ...(message.attachments || []).map((attachment) => attachment.name)]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query)),
      ).slice(-80).reverse();
      results.innerHTML = matches.length
        ? matches.map((message) => `<button type="button" class="dc-chat-search-result" data-chat-search-id="${escapeAttr(message.id)}"><b>${escapeHtml(formatDate(message.at))} · ${escapeHtml(formatTime(message.at))}${message.mine ? " · вы" : ""}</b><span>${escapeHtml(message.text || message.attachments?.[0]?.name || "Вложение")}</span></button>`).join("")
        : `<div class="dc-chat-search-result">Ничего не найдено.</div>`;
      $$("[data-chat-search-id]", results).forEach((button) => {
        button.addEventListener("click", () => {
          closeModal();
          flashChatMessage(button.dataset.chatSearchId);
        });
      });
    };
    input?.addEventListener("input", paint);
    paint();
  }

  function showForwardPicker(message) {
    if (!message || message.deleted || !message.text) return;
    const contacts = [...directContacts(), ...visibleChainContacts()];
    openModal({
      title: "Переслать сообщение",
      subtitle: "Выберите диалог.",
      icon: "fa-share",
      body: contacts.length
        ? `<div class="dc-forward-list">${contacts.map((contact) => `<button type="button" class="dc-forward-item" data-forward-peer="${escapeAttr(contact.id)}">${avatarMarkup(contact)}<span><b>${escapeHtml(contact.name)}</b><small>${isOnline(contact) ? "в сети" : "офлайн"}</small></span></button>`).join("")}</div>`
        : `<p class="dc-muted">Нет доступных диалогов.</p>`,
      actions: [{ label: "Отмена", onClick: () => closeModal() }],
    });
    $$("[data-forward-peer]", dom.modalRoot).forEach((button) => {
      button.addEventListener("click", () => {
        const target = button.dataset.forwardPeer;
        if (target) forwardMessageTo(target, message);
        closeModal();
      });
    });
  }

  async function forwardMessageTo(peerId, message) {
    const contact = contactById(peerId);
    if (!contact) return;
    const envelope = await encryptDirectForPeer(peerId, message.text || "");
    if (!envelope) {
      toast("Пересылка не отправлена: у собеседника нет ключа E2EE", "error");
      return;
    }
    const authorName = message.mine
      ? state.identity.name
      : (conversationPeer(runtime.activeChat)?.name || contactById(message.from)?.name || "Друг");
    const forwarded = {
      id: uid("msg-"),
      from: state.identity.id,
      text: message.text,
      at: now(),
      mine: true,
      delivered: false,
      kind: "chat",
      replyTo: null,
      reactions: {},
      attachments: [],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: authorName,
      encrypted: true,
      e2ee: envelope,
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, forwarded);
    renderChat();
    try {
      sendToPeer(peerId, {
        kind: "chat",
        id: forwarded.id,
        text: "",
        e2ee: envelope,
        at: forwarded.at,
        forwardedFrom: forwarded.forwardedFrom,
        expiresAt: forwarded.expiresAt,
      });
      toast(`Переслано: ${contact.name}`, "success");
    } catch (error) {
      toast(error.message || "Не удалось переслать", "error");
    }
  }

  function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const step = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += step) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
    }
    return btoa(binary);
  }

  function base64ToBytes(value) {
    const binary = atob(String(value || ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  async function sendFileAttachment(peerId, file) {
    const contact = peerId ? contactById(peerId) : null;
    if (!peerId || !contact || !file) return;
    if (file.size > 64 * 1024 * 1024) {
      toast("Файл больше 64 МБ. Выберите файл меньше.", "error");
      return;
    }
    const attachmentId = uid("file-");
    const kind = fileKind(file.type, file.name);
    const attachment = {
      id: attachmentId,
      name: cleanText(file.name || "файл", 160, "файл"),
      mime: cleanText(file.type || "application/octet-stream", 120, "application/octet-stream"),
      size: Number(file.size) || 0,
      kind,
    };
    await putFileBlob(attachmentId, file);
    const message = {
      id: uid("msg-"),
      from: state.identity.id,
      text: "",
      at: now(),
      mine: true,
      delivered: false,
      kind: "chat",
      replyTo: runtime.replyTarget ? { ...runtime.replyTarget } : null,
      reactions: {},
      attachments: [attachment],
      editedAt: 0,
      deleted: false,
      pinned: false,
      forwardedFrom: "",
      expiresAt: runtime.ttlSeconds > 0 ? now() + runtime.ttlSeconds * 1000 : 0,
    };
    addMessage(peerId, message);
    runtime.replyTarget = null;
    updateChatComposeMode();
    renderChat();
    const transferId = uid("transfer-");
    try {
      sendToPeer(peerId, {
        kind: "file-start",
        transferId,
        messageId: message.id,
        attachment,
        replyTo: message.replyTo,
        expiresAt: message.expiresAt,
        at: now(),
      });
      const buffer = await file.arrayBuffer();
      const chunkSize = 24 * 1024;
      for (let offset = 0; offset < buffer.byteLength; offset += chunkSize) {
        const part = buffer.slice(offset, offset + chunkSize);
        sendToPeer(peerId, {
          kind: "file-chunk",
          transferId,
          index: offset / chunkSize,
          data: arrayBufferToBase64(part),
          at: now(),
        });
        if ((offset / chunkSize) % 4 === 3) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      sendToPeer(peerId, { kind: "file-end", transferId, messageId: message.id, at: now() });
      toast(`Файл отправлен: ${attachment.name}`, "success");
    } catch (error) {
      toast(`Файл не отправлен: ${error.message || error}`, "error");
    }
  }

  async function toggleVoiceRecording() {
    if (botFromPeerId(runtime.activeChat)) {
      toast("Бот не принимает голосовые сообщения", "info");
      return;
    }
    if (runtime.mediaRecorder && runtime.mediaRecorder.state === "recording") {
      try { runtime.mediaRecorder.stop(); } catch { /* ignore */ }
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("Запись звука недоступна в этой среде", "error");
      return;
    }
    const peerId = runtime.activeChat;
    if (!peerId) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      runtime.mediaRecorder = recorder;
      runtime.recordingStream = stream;
      runtime.recordingChunks = [];
      runtime.recordingPeerId = peerId;
      dom.chatVoice?.classList.add("recording");
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data && event.data.size > 0) runtime.recordingChunks.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        const type = recorder.mimeType || "audio/webm";
        const blob = new Blob(runtime.recordingChunks, { type });
        const target = runtime.recordingPeerId || peerId;
        runtime.mediaRecorder = null;
        runtime.recordingChunks = [];
        runtime.recordingPeerId = "";
        dom.chatVoice?.classList.remove("recording");
        try { stream.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
        if (blob.size > 0) {
          const file = new File([blob], `voice-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.webm`, { type });
          void sendFileAttachment(target, file);
        }
      });
      recorder.start();
      toast("Запись голосового. Нажмите микрофон ещё раз, чтобы отправить.", "info");
    } catch (error) {
      toast(`Микрофон недоступен: ${error.message || error}`, "error");
    }
  }

  function receiveFilePayload(payload, fromId, viaLink) {
    const kind = payload.kind;
    if (kind === "file-start") {
      const direct = viaLink?.peerId === fromId;
      const contact = contactById(fromId);
      if (!direct && (!contact || !state.settings.chainChat || contact.allowChainChat === false)) return;
      const transferId = cleanText(payload.transferId, 100, "");
      const messageId = cleanText(payload.messageId, 100, "");
      const attachment = payload.attachment;
      if (!transferId || !messageId || !attachment || !attachment.id) return;
      if (Number(attachment.size) > 64 * 1024 * 1024) return;
      runtime.fileTransfers.set(transferId, {
        fromId,
        messageId,
        attachment: {
          id: cleanText(attachment.id, 100, ""),
          name: cleanText(attachment.name, 160, "файл"),
          mime: cleanText(attachment.mime, 120, "application/octet-stream"),
          size: Math.max(0, Number(attachment.size) || 0),
          kind: ["image", "video", "audio", "file"].includes(attachment.kind) ? attachment.kind : "file",
        },
        replyTo: payload.replyTo && typeof payload.replyTo === "object"
          ? {
              id: cleanText(payload.replyTo.id, 100, ""),
              authorName: cleanText(payload.replyTo.authorName, 48, ""),
              text: cleanText(payload.replyTo.text, 300, ""),
            }
          : null,
        expiresAt: Number(payload.expiresAt) || 0,
        chunks: [],
        received: 0,
        startedAt: now(),
      });
      return;
    }
    if (kind === "file-chunk") {
      const transfer = runtime.fileTransfers.get(payload.transferId);
      if (!transfer || transfer.fromId !== fromId) return;
      try {
        const bytes = base64ToBytes(payload.data);
        if (transfer.received + bytes.length > transfer.attachment.size + 1024) return;
        transfer.chunks.push(bytes);
        transfer.received += bytes.length;
      } catch { /* ignore broken chunk */ }
      return;
    }
    if (kind === "file-end") {
      const transfer = runtime.fileTransfers.get(payload.transferId);
      if (!transfer || transfer.fromId !== fromId) return;
      runtime.fileTransfers.delete(payload.transferId);
      const blob = new Blob(transfer.chunks, { type: transfer.attachment.mime || "application/octet-stream" });
      void putFileBlob(transfer.attachment.id, blob).then(() => {
        const conversation = state.conversations[fromId];
        if (conversation?.messages.some((message) => message.id === transfer.messageId)) {
          sendAck(fromId, transfer.messageId, true);
          return;
        }
        addMessage(fromId, {
          id: transfer.messageId,
          from: fromId,
          text: "",
          at: now(),
          mine: false,
          delivered: true,
          kind: "chat",
          replyTo: transfer.replyTo,
          reactions: {},
          attachments: [transfer.attachment],
          editedAt: 0,
          expiresAt: transfer.expiresAt || 0,
          forwardedFrom: "",
          deleted: false,
          pinned: false,
        });
        sendAck(fromId, transfer.messageId, true);
        if (!isConversationMuted(fromId)) {
          notifyParent(`${contactById(fromId)?.name || "Друг"} отправил файл: ${transfer.attachment.name}`);
        }
        if (runtime.activeChat === fromId) renderChat();
        else renderConversations();
        renderConversations();
        updateBadges();
      });
    }
  }

  function resizeChatInput() {
    if (!dom.chatInput) return;
    dom.chatInput.style.height = "auto";
    dom.chatInput.style.height = `${Math.min(120, Math.max(38, dom.chatInput.scrollHeight))}px`;
  }

  function updateFeedCount() {
    if (!dom.feedInput || !dom.feedCount) return;
    dom.feedCount.textContent = `${dom.feedInput.value.length} / ${MAX_POST}`;
  }

  function saveProfile({ sync = true } = {}) {
    const name = cleanText(dom.setName.value, 48);
    if (name === "") {
      toast("Имя не может быть пустым", "error");
      return false;
    }
    state.identity.name = name;
    state.identity.status = cleanText(dom.setStatus.value, 80);
    state.identity.bio = cleanText(dom.setBio.value, 600);
    state.identity.city = cleanText(dom.setCity.value, 60);
    state.identity.birthday = normalizeBirthday(dom.setBirthday.value);
    state.identity.occupation = cleanText(dom.setOccupation.value, 80);
    state.identity.interests = cleanText(dom.setInterests.value, 200);
    state.identity.website = cleanText(dom.setWebsite.value, 160);
    state.identity.color = safeColor(dom.setColor.value, state.identity.color);
    state.identity.emoji = cleanText(dom.setEmoji.value, 4);
    for (const [inputKey, field] of Object.entries(PROFILE_INPUT_MAP)) {
      if (dom[inputKey]) state.identity[field] = cleanText(dom[inputKey].value, PROFILE_TEXT_FIELDS[field] || 200);
    }
    saveStateSoon();
    renderIdentity();
    renderSettingsForm();
    broadcastProfileUpdate();
    broadcastPresence();
    toast("Профиль и анкета сохранены", "success");
    if (sync) void syncProfileToBackend({ silent: true });
    return true;
  }

  function profilePayload() {
    const { avatar, ...profile } = publicProfile();
    return {
      ...profile,
      hasAvatar: Boolean(state.identity.avatar),
      updatedAt: now(),
      settings: {
        chainVisible: state.settings.chainVisible,
        chainChat: state.settings.chainChat,
        chainDiscovery: state.settings.chainDiscovery,
      },
    };
  }

  function renderProfileAgentStatus() {
    if (!dom.profileAgentStatus) return;
    const sync = runtime.profileSync;
    const agent = runtime.agentStatus;
    let icon = "fa-robot";
    let text = "Агент: профиль ещё не передан";
    let tone = "";
    if (sync?.busy) {
      icon = "fa-circle-notch";
      text = "Передаю анкету основному агенту…";
      tone = "busy";
    } else if (sync?.ok) {
      const engine = agent?.running || agent?.hermes?.gateway;
      text = `Агент: анкета синхронизирована${engine ? " · движок на связи" : " · движок не запущен"}`;
      tone = engine ? "ok" : "";
      if (agent?.model) text += ` · ${agent.model}`;
    } else if (sync) {
      const engine = agent?.running || agent?.hermes?.gateway;
      if (engine) {
        text = `Агент: на связи${agent?.model ? ` · ${agent.model}` : ""} — анкета сохранена локально`;
        tone = "ok";
      } else {
        text = "Агент: бэкенд недоступен — анкета сохранена локально";
        tone = "error";
        icon = "fa-triangle-exclamation";
      }
    } else if (agent) {
      text = `Агент: ${agent.running || agent.hermes?.gateway ? "на связи" : "не запущен"}${agent.model ? ` · ${agent.model}` : ""}`;
      tone = agent.running || agent.hermes?.gateway ? "ok" : "";
    }
    dom.profileAgentStatus.className = `dc-profile-agent-status ${tone}`.trim();
    dom.profileAgentStatus.title = sync?.userMd
      ? `USER.md: ${sync.userMd}${sync.profileMd ? `\nprofile.md: ${sync.profileMd}` : ""}`
      : "Анкета сохраняется локально и передаётся основному агенту.";
    dom.profileAgentStatus.innerHTML = `<i class="fas ${icon}"></i> ${escapeHtml(text)}`;
  }

  async function refreshAgentStatus() {
    try {
      const response = await fetch("/api/social/agent/status", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data?.ok) runtime.agentStatus = data;
    } catch {
      runtime.agentStatus = null;
    }
    renderProfileAgentStatus();
  }

  async function refreshProfileSyncStatus() {
    try {
      const response = await fetch("/api/social/profile", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data?.ok && data.profile) {
        runtime.profileSync = {
          ok: true,
          at: Number(data.updatedAt) || now(),
          userMd: data.user_md || "",
          profileMd: data.profile_md || "",
        };
      }
    } catch {
      if (!runtime.profileSync) {
        runtime.profileSync = { ok: false, at: now(), error: "backend unavailable" };
      }
    }
    renderProfileAgentStatus();
  }

  async function syncProfileToBackend({ silent = false } = {}) {
    if (runtime.profileSync?.busy) return false;
    runtime.profileSync = { busy: true };
    renderProfileAgentStatus();
    try {
      const response = await fetch("/api/social/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: profilePayload() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
      runtime.profileSync = {
        ok: true,
        at: now(),
        profileMd: data.profile_md || "",
        userMd: data.user_md || "",
        entries: Number(data.memory_total) || 0,
      };
      if (data.agent) runtime.agentStatus = data.agent;
      renderProfileAgentStatus();
      if (!silent) toast("Анкета передана основному агенту", "success");
      return true;
    } catch (error) {
      runtime.profileSync = {
        ok: false,
        at: now(),
        error: String(error?.message || error),
      };
      renderProfileAgentStatus();
      if (!silent) toast("Бэкенд агента недоступен — анкета сохранена локально", "error");
      return false;
    }
  }

  async function requestSocialAgent({ scope, message, context = "", history = [] }) {
    const key = String(scope || "social");
    const previous = runtime.agentCalls.get(key);
    if (previous) previous.abort();
    const controller = new AbortController();
    runtime.agentCalls.set(key, controller);
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch("/api/social/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          scope: key,
          message,
          context,
          history,
          profile: profilePayload(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || `HTTP ${response.status}`);
      if (data.agent) runtime.agentStatus = data.agent;
      return String(data.answer || "").trim();
    } finally {
      clearTimeout(timer);
      if (runtime.agentCalls.get(key) === controller) runtime.agentCalls.delete(key);
    }
  }

  function conversationAgentHistory(peerId, excludeText = "") {
    const messages = state.conversations[peerId]?.messages || [];
    const rows = [];
    for (const message of messages.slice(-24)) {
      if (!message || message.deleted) continue;
      const content = String(message.text || "").trim() || (message.sticker ? "Стикер" : "");
      if (!content) continue;
      rows.push({ role: message.mine ? "user" : "assistant", content: content.slice(0, 1200) });
    }
    if (excludeText && rows.length) {
      const last = rows[rows.length - 1];
      if (last.role === "user" && last.content === String(excludeText).slice(0, 1200)) rows.pop();
    }
    return rows.slice(-12);
  }

  function roomAgentHistory(room, channelId, excludeText = "") {
    const messages = room?.channelMessages?.[channelId] || [];
    const rows = [];
    for (const message of messages.slice(-24)) {
      const content = String(message.text || "").trim() || (message.sticker ? "Стикер" : "");
      if (!content) continue;
      rows.push({ role: message.from === state.identity.id ? "user" : "assistant", content: content.slice(0, 1200) });
    }
    if (excludeText && rows.length) {
      const last = rows[rows.length - 1];
      if (last.role === "user" && last.content === String(excludeText).slice(0, 1200)) rows.pop();
    }
    return rows.slice(-12);
  }

  function updatePrivacySetting(key, value) {
    state.settings[key] = value;
    saveStateSoon();
    if (key === "chainVisible" || key === "chainChat" || key === "relayChain" || key === "chainDepth") {
      schedulePresence(250);
    }
    if (key === "chainVisible" && value === false) {
      renderFriends();
    }
    renderIdentity();
    toast("Настройка сохранена", "success");
  }

  function exportBackup() {
    const backup = {
      format: FORMAT_BACKUP,
      version: 1,
      exportedAt: now(),
      identity: state.identity,
      settings: state.settings,
      contacts: state.contacts,
      conversations: state.conversations,
      chatFolders: state.chatFolders,
      bots: state.bots,
      feed: state.feed,
      games: state.games,
      groups: state.groups,
      groupDirectory: state.groupDirectory,
      groupInvites: state.groupInvites,
      lan: state.lan,
    };
    downloadJson(backup, `infinity-social-backup-${slug(state.identity.name)}-${new Date().toISOString().slice(0, 10)}.json`);
    toast("Резервная копия скачана", "success");
  }

  async function importBackupFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      if (!backup || backup.format !== FORMAT_BACKUP || !backup.identity || !backup.settings) {
        toast("Это не резервная копия Infinity Social", "error");
        return;
      }
      const ok = await confirmDialog({
        title: "Импортировать резервную копию?",
        message: "Текущие контакты, сообщения, лента и настройки будут заменены данными из файла. Продолжить?",
        confirmText: "Импортировать",
        danger: true,
      });
      if (!ok) return;
      for (const link of runtime.links.values()) {
        try { link.pc.close(); } catch { /* ignore */ }
      }
      runtime.links.clear();
      try { await lanApi("/api/lan/stop", {}); } catch { /* LAN may not be available */ }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        identity: backup.identity,
        settings: { ...DEFAULT_SETTINGS, ...backup.settings },
        contacts: backup.contacts || {},
        conversations: backup.conversations || {},
        chatFolders: backup.chatFolders || [],
        bots: backup.bots || defaultBots(),
        feed: backup.feed || [],
        games: backup.games || {},
        groups: backup.groups || {},
        groupDirectory: backup.groupDirectory || {},
        lan: backup.lan || defaultLan(),
        ui: { activePage: "feed", activeChat: "", activeGame: "" },
      }));
      location.reload();
    } catch (error) {
      toast(`Не удалось импортировать: ${error.message || error}`, "error");
    }
  }

  async function clearHistory() {
    const ok = await confirmDialog({
      title: "Очистить историю?",
      message: "Будут удалены сообщения, лента и завершённые игры. Друзья и настройки останутся.",
      confirmText: "Очистить",
      danger: true,
    });
    if (!ok) return;
    for (const conversation of Object.values(state.conversations)) {
      conversation.messages = [];
      conversation.unread = 0;
      conversation.lastAt = 0;
    }
    state.feed = [];
    state.games = {};
    runtime.activeGame = "";
    /* Do not wipe the whole file store: it also contains profile covers,
       avatars and album media that are not part of the cleared history. */
    saveStateSoon();
    renderAll();
    toast("История очищена", "success");
  }

  async function resetIdentity() {
    const first = await confirmDialog({
      title: "Сбросить узел?",
      message: "Будет создан новый ID, удалены друзья, сообщения и настройки. Это действие нельзя отменить.",
      confirmText: "Продолжить",
      danger: true,
    });
    if (!first) return;
    const second = await confirmDialog({
      title: "Точно сбросить?",
      message: "Все локальные данные Infinity Social будут удалены, включая историю переписки.",
      confirmText: "Сбросить узел",
      danger: true,
    });
    if (!second) return;
    for (const link of runtime.links.values()) {
      try { link.pc.close(); } catch { /* ignore */ }
    }
    runtime.links.clear();
    try { await lanApi("/api/lan/stop", {}); } catch { /* LAN may not be available */ }
    await clearFileStore();
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  }

  function removeFriend(peerId) {
    const contact = contactById(peerId);
    if (!contact || !contact.direct) return;
    confirmDialog({
      title: `Удалить ${contact.name}?`,
      message: "Контакт и его сообщения останутся в истории, но P2P-соединение будет закрыто. Для нового соединения понадобится новое приглашение.",
      confirmText: "Удалить",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const link = runtime.links.get(peerId);
      if (link) closeLink(link, false);
      delete state.contacts[peerId];
      if (runtime.page === "profile" && runtime.profilePeerId === peerId) {
        runtime.profilePeerId = "";
        switchPage("friends");
      }
      saveStateSoon();
      renderAll();
      toast("Контакт удалён", "success");
    });
  }

  /* ------------------------------------------------------------------ */
  /* Event bindings                                                      */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    $$(".dc-nav-button").forEach((button) => {
      button.addEventListener("click", () => {
        playMenuSound();
        switchPage(button.dataset.page);
      });
    });
    $$(".dc-dock-button").forEach((button) => {
      button.addEventListener("click", () => {
        playMenuSound();
        switchPage(button.dataset.dockPage);
      });
    });
    $("#brand-home")?.addEventListener("click", () => {
      playMenuSound();
      switchPage("feed");
    });
    $("#new-menu-sounds")?.addEventListener("change", (event) => {
      state.settings.uiSounds = event.target.checked;
      saveStateSoon();
      if (event.target.checked) playMenuSound();
      toast(event.target.checked ? "Звуки меню включены" : "Звуки меню выключены", "info");
    });
    $("#new-dock-autohide")?.addEventListener("change", (event) => {
      const enabled = event.target.checked;
      state.settings.uiDockAutoHide = enabled;
      if (!enabled) state.settings.uiDockOverlay = false;
      saveStateSoon();
      syncDockSettingsControls();
      applyDockAutoHide(enabled);
      toast(enabled ? "Автоскрытие нижней панели включено" : "Автоскрытие нижней панели выключено", "info");
    });
    $("#new-dock-overlay")?.addEventListener("change", (event) => {
      if (!state.settings.uiDockAutoHide) {
        event.target.checked = false;
        return;
      }
      state.settings.uiDockOverlay = event.target.checked;
      saveStateSoon();
      applyDockAutoHide(event.target.checked);
      toast(event.target.checked ? "Нижняя панель теперь заходит на интерфейс" : "Нижняя панель снова под интерфейсом", "info");
    });
    document.addEventListener("pointermove", (event) => {
      if (!document.body.classList.contains("dock-autohide")) return;
      const dock = $("#new-dock");
      if (!dock) return;
      const nearBottom = window.innerHeight - event.clientY <= 96;
      const overDock = event.target instanceof Node && dock.contains(event.target);
      if (nearBottom || overDock) revealDock();
      else if (dock.classList.contains("is-visible")) scheduleDockHide();
    }, { passive: true });
    document.addEventListener("pointerleave", () => scheduleDockHide());
    const newDock = $("#new-dock");
    newDock?.addEventListener("pointerenter", () => revealDock());
    newDock?.addEventListener("pointerleave", () => scheduleDockHide());
    newDock?.addEventListener("focusin", () => revealDock());
    newDock?.addEventListener("focusout", () => scheduleDockHide());
    window.addEventListener("message", (event) => {
      const session = runtime.appSession;
      if (!session || !session.active || event.source !== session.frame?.contentWindow) return;
      const message = event.data;
      if (!message || typeof message !== "object" || typeof message.type !== "string") return;
      if (message.type === "infinity-app-notify") {
        toast(cleanText(message.text, 240, ""), "info");
        return;
      }
      if (message.type === "infinity-app-state" && session.role === "host") {
        const stateValue = message.state;
        if (!stateValue || typeof stateValue !== "object") return;
        try {
          if (JSON.stringify(stateValue).length > 128 * 1024) return;
        } catch { return; }
        session.state = stateValue;
        session.seq += 1;
        for (const user of session.participants.values()) {
          if (user.id === state.identity.id) continue;
          try {
            sendToPeer(user.id, { kind: "app-session-state", sessionId: session.id, state: stateValue, seq: session.seq, at: now() });
          } catch { /* ignore */ }
        }
        renderAppRunnerStatus(session, "Состояние синхронизировано");
        return;
      }
      if (message.type === "infinity-app-action" && session.role === "guest") {
        let action = message.action;
        try {
          if (!action || JSON.stringify(action).length > 64 * 1024) return;
        } catch { return; }
        session.actionSeq += 1;
        try {
          sendToPeer(session.hostId, { kind: "app-session-action", sessionId: session.id, action, seq: session.actionSeq, at: now() });
        } catch {
          renderAppRunnerStatus(session, "Хост сейчас не в сети");
        }
      }
    });
    $("#profile-quick")?.addEventListener("click", () => openProfile(state.identity.id));
    $("#side-open-settings")?.addEventListener("click", () => switchPage("settings"));
    $("#side-profile")?.addEventListener("click", () => openProfile(state.identity.id));
    $("#side-global-search")?.addEventListener("click", () => {
      switchPage("search");
      setTimeout(() => dom.globalSearchInput?.focus(), 80);
    });
    $("#side-privacy-settings")?.addEventListener("click", () => switchPage("settings"));

    $("#invite-quick")?.addEventListener("click", () => void startIdInvite());
    $("#side-invite")?.addEventListener("click", () => void startIdInvite());
    $("#side-import")?.addEventListener("click", () => showJoinIdModal());
    $("#friends-invite")?.addEventListener("click", () => void startIdInvite());
    $("#friends-import")?.addEventListener("click", () => showJoinIdModal());
    $("#friends-empty-invite")?.addEventListener("click", () => void startIdInvite());
    $("#friends-empty-join")?.addEventListener("click", () => showJoinIdModal());
    $("#messages-new")?.addEventListener("click", () => void startIdInvite());
    $("#chat-empty-friends")?.addEventListener("click", () => switchPage("friends"));
    dom.signalFile?.addEventListener("change", () => {
      const file = dom.signalFile.files?.[0];
      if (file) readSignalFile(file);
      dom.signalFile.value = "";
    });

    dom.feedInput?.addEventListener("input", updateFeedCount);
    dom.feedInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault();
        publishPost();
      }
    });
    dom.feedSend?.addEventListener("click", publishPost);
    dom.feedAttach?.addEventListener("click", () => dom.feedFile?.click());
    dom.feedFile?.addEventListener("change", () => {
      const files = [...(dom.feedFile.files || [])];
      if (files.length) void queueFeedFiles(files);
      dom.feedFile.value = "";
    });
    dom.feedPreview?.addEventListener("click", (event) => {
      if (event.target.closest("[data-feed-sticker-remove]")) {
        runtime.feedSticker = "";
        renderFeedDraft();
        return;
      }
      const remove = event.target.closest("[data-feed-remove]");
      if (!remove) return;
      runtime.feedDraft = runtime.feedDraft.filter((item) => item.metadata.id !== remove.dataset.feedRemove);
      void deleteFileBlob(remove.dataset.feedRemove).catch(() => {});
      renderFeedDraft();
    });
    dom.feedEmoji?.addEventListener("click", () => {
      if (!dom.feedEmojiPanel) return;
      if (dom.feedStickerPanel) dom.feedStickerPanel.hidden = true;
      if (dom.feedEmojiPanel.hidden) fillEmojiPanel(dom.feedEmojiPanel, "data-feed-emoji");
      dom.feedEmojiPanel.hidden = !dom.feedEmojiPanel.hidden;
      updateFeedToolState();
    });
    dom.feedSticker?.addEventListener("click", () => {
      if (!dom.feedStickerPanel) return;
      if (dom.feedEmojiPanel) dom.feedEmojiPanel.hidden = true;
      if (dom.feedStickerPanel.hidden) fillStickerPanel(dom.feedStickerPanel, "data-feed-sticker");
      dom.feedStickerPanel.hidden = !dom.feedStickerPanel.hidden;
      updateFeedToolState();
    });
    dom.feedStickerPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-feed-sticker]");
      if (!button) return;
      runtime.feedSticker = button.dataset.feedSticker;
      dom.feedStickerPanel.hidden = true;
      updateFeedToolState();
      renderFeedDraft();
    });
    dom.feedEmojiPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-feed-emoji]");
      if (!button) return;
      const emoji = button.dataset.feedEmoji;
      const input = dom.feedInput;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
      input.selectionStart = input.selectionEnd = start + emoji.length;
      input.focus();
      updateFeedCount();
    });
    $("#feed-refresh")?.addEventListener("click", () => {
      renderFeed();
      schedulePresence(200);
      toast("Лента обновлена", "info");
    });
    dom.feedFilters?.addEventListener("click", (event) => {
      const filter = event.target.closest("[data-feed-filter]");
      if (filter) {
        runtime.feedFilter = filter.dataset.feedFilter || "all";
        runtime.feedAuthor = "";
        renderFeed();
        return;
      }
      if (event.target.closest("[data-feed-author-clear]")) {
        runtime.feedAuthor = "";
        runtime.feedFilter = "all";
        renderFeed();
      }
    });
    dom.feedList?.addEventListener("click", (event) => {
      const like = event.target.closest("[data-post-like]");
      const remove = event.target.closest("[data-post-delete]");
      const retry = event.target.closest("[data-feed-media-retry]");
      if (like) toggleLike(like.dataset.postLike);
      if (remove) deletePost(remove.dataset.postDelete);
      if (retry) {
        const attachmentId = retry.dataset.feedMediaRetry;
        runtime.feedMediaFailed.delete(attachmentId);
        runtime.feedMediaRequests.delete(attachmentId);
        const post = state.feed.find((item) => (item.attachments || []).some((attachment) => attachment.id === attachmentId));
        const attachment = post?.attachments.find((item) => item.id === attachmentId);
        if (post && attachment) {
          requestFeedMedia(post, attachment);
          renderFeed();
        }
        return;
      }
      if (like || remove) return;
      const author = event.target.closest("[data-post-author]");
      if (author && author.dataset.postAuthor && author.dataset.postAuthor !== state.identity.id) {
        showContactModal(author.dataset.postAuthor);
      }
    });

    dom.friendsSearch?.addEventListener("input", () => {
      runtime.friendSearch = dom.friendsSearch.value;
      runtime.chainSearch = dom.friendsSearch.value;
      renderFriends();
    });
    dom.friendsList?.addEventListener("click", handleFriendAction);
    dom.chainList?.addEventListener("click", handleFriendAction);

    dom.dropzone?.addEventListener("dragover", (event) => {
      event.preventDefault();
      dom.dropzone.classList.add("dragover");
    });
    dom.dropzone?.addEventListener("dragleave", () => dom.dropzone.classList.remove("dragover"));
    dom.dropzone?.addEventListener("click", () => showJoinIdModal());
    dom.dropzone?.addEventListener("drop", (event) => {
      event.preventDefault();
      dom.dropzone.classList.remove("dragover");
      const file = event.dataTransfer?.files?.[0];
      if (file) readSignalFile(file);
    });

    dom.convSearch?.addEventListener("input", () => {
      runtime.conversationSearch = dom.convSearch.value;
      renderConversations();
    });
    dom.convNewFolder?.addEventListener("click", createChatFolder);
    dom.convNewRoom?.addEventListener("click", openCreateRoomDialog);
    dom.convNewChat?.addEventListener("click", () => openCreateGroupDialog("chat"));
    dom.messagesBots?.addEventListener("click", openBotsDialog);
    dom.roomBack?.addEventListener("click", closeRoom);
    dom.roomChannelList?.addEventListener("click", (event) => {
      const add = event.target.closest("[data-room-add-channel]");
      if (add) {
        openCreateRoomChannelDialog(add.dataset.roomAddChannel);
        return;
      }
      const channel = event.target.closest("[data-room-channel]");
      if (channel) {
        selectRoomChannel(channel.dataset.roomChannel);
        return;
      }
      const voiceMember = event.target.closest("[data-room-voice-member]");
      if (voiceMember?.dataset.roomVoiceMember) showContactModal(voiceMember.dataset.roomVoiceMember);
    });
    dom.roomChannelList?.addEventListener("contextmenu", (event) => {
      const channelButton = event.target.closest("[data-room-channel]");
      const room = currentRoom();
      if (!channelButton || !room || !roomCanManage(room)) return;
      event.preventDefault();
      openRoomChannelSettings(room.id, channelButton.dataset.roomChannel);
    });
    dom.roomAddText?.addEventListener("click", () => openCreateRoomChannelDialog("text"));
    dom.roomAddVoice?.addEventListener("click", () => openCreateRoomChannelDialog("voice"));
    dom.roomSettings?.addEventListener("click", () => {
      const room = currentRoom();
      if (room) openRoomSettingsDialog(room.id);
    });
    dom.roomInvite?.addEventListener("click", () => {
      const room = currentRoom();
      if (room) openRoomInviteDialog(room.id);
    });
    dom.roomBots?.addEventListener("click", () => {
      const room = currentRoom();
      if (room) openRoomBotsDialog(room.id);
    });
    dom.roomMembersToggle?.addEventListener("click", () => {
      if (dom.roomMemberPanel) dom.roomMemberPanel.hidden = !dom.roomMemberPanel.hidden;
    });
    dom.roomMemberList?.addEventListener("click", (event) => {
      const menu = event.target.closest("[data-room-member-menu]");
      if (menu) {
        const room = currentRoom();
        if (room) openRoomMemberMenu(room.id, menu.dataset.roomMemberMenu);
        return;
      }
      const button = event.target.closest("[data-room-member-info]");
      if (button && button.dataset.roomMemberInfo !== state.identity.id) showContactModal(button.dataset.roomMemberInfo);
    });
    dom.roomVoicePanel?.addEventListener("click", (event) => {
      const room = currentRoom();
      const channel = roomChannel(room, runtime.activeRoomChannel);
      if (!room || !channel || channel.type !== "voice") return;
      const join = event.target.closest("[data-room-voice-join]");
      if (join) {
        void joinRoomVoice(room.id, channel.id, join.dataset.roomVoiceJoin === "video");
        return;
      }
      if (event.target.closest("[data-room-voice-leave]")) {
        leaveGroupCall(true);
        return;
      }
      const action = event.target.closest("[data-room-voice-action]")?.dataset.roomVoiceAction;
      if (!action) return;
      if (action === "mic") toggleGroupCallMic();
      else if (action === "cam") toggleGroupCallCam();
      else if (action === "leave") leaveGroupCall(true);
    });
    dom.roomAttach?.addEventListener("click", () => dom.roomFile?.click());
    dom.roomFile?.addEventListener("change", () => {
      const room = currentRoom();
      const channel = roomChannel(room, runtime.activeRoomChannel);
      const files = [...(dom.roomFile.files || [])];
      if (room && channel?.type === "text" && files.length) void sendRoomChatFiles(room.id, channel.id, files);
      dom.roomFile.value = "";
    });
    dom.roomSend?.addEventListener("click", () => {
      const room = currentRoom();
      const channel = roomChannel(room, runtime.activeRoomChannel);
      if (!room || !channel || channel.type !== "text") return;
      sendRoomChatMessage(room.id, channel.id, dom.roomInput.value);
      dom.roomInput.value = "";
      dom.roomInput.style.height = "auto";
    });
    dom.roomInput?.addEventListener("input", () => {
      dom.roomInput.style.height = "auto";
      dom.roomInput.style.height = `${Math.min(110, Math.max(36, dom.roomInput.scrollHeight))}px`;
      const room = currentRoom();
      if (room && runtime.activeRoomChannel) broadcastRoomTyping(room, runtime.activeRoomChannel);
    });
    dom.roomReplyClose?.addEventListener("click", cancelRoomReply);
    dom.roomSearch?.addEventListener("click", () => {
      const room = currentRoom();
      if (room) openRoomSearchDialog(room.id, runtime.activeRoomChannel);
    });
    dom.roomChannelSettings?.addEventListener("click", () => {
      const room = currentRoom();
      if (room && runtime.activeRoomChannel) openRoomChannelSettings(room.id, runtime.activeRoomChannel);
    });
    dom.roomMessages?.addEventListener("click", (event) => {
      const room = currentRoom();
      const channel = roomChannel(room, runtime.activeRoomChannel);
      if (!room || channel?.type !== "text") return;
      const wrapper = event.target.closest("[data-room-message-id]");
      const message = wrapper ? roomChannelMessages(room, channel.id).find((item) => item.id === wrapper.dataset.roomMessageId) : null;
      if (!message) return;
      if (event.target.closest("[data-room-reply-action]")) {
        setRoomReply(message);
        return;
      }
      if (event.target.closest("[data-room-react-action]") || event.target.closest("[data-room-react-add]")) {
        showRoomReactionPicker(room, channel.id, message.id);
        return;
      }
      const reaction = event.target.closest("[data-room-reaction]");
      if (reaction) {
        toggleRoomReaction(room, channel.id, message.id, reaction.dataset.roomReaction);
        return;
      }
      if (event.target.closest("[data-room-pin-action]")) {
        toggleRoomPin(room, channel.id, message.id);
        return;
      }
      if (event.target.closest("[data-room-edit-action]")) {
        startRoomEdit(message);
        return;
      }
      if (event.target.closest("[data-room-delete-action]")) {
        deleteRoomMessage(room, channel.id, message.id);
      }
    });
    dom.roomPinned?.addEventListener("click", (event) => {
      const room = currentRoom();
      const channel = roomChannel(room, runtime.activeRoomChannel);
      if (!room || !channel) return;
      const toggle = event.target.closest("[data-room-pin-toggle]");
      if (toggle) toggleRoomPin(room, channel.id, toggle.dataset.roomPinToggle);
      const jump = event.target.closest("[data-room-pin-jump]");
      if (jump) {
        const target = [...dom.roomMessages.querySelectorAll("[data-room-message-id]")].find((item) => item.dataset.roomMessageId === jump.dataset.roomPinJump);
        target?.scrollIntoView({ behavior: "smooth", block: "center" });
        target?.classList.add("highlight");
        setTimeout(() => target?.classList.remove("highlight"), 1400);
      }
    });
    dom.roomInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        dom.roomSend?.click();
      }
    });
    dom.roomEmoji?.addEventListener("click", () => {
      if (!dom.roomEmojiPanel) return;
      if (dom.roomStickerPanel) dom.roomStickerPanel.hidden = true;
      if (dom.roomEmojiPanel.hidden) fillEmojiPanel(dom.roomEmojiPanel, "data-room-emoji");
      dom.roomEmojiPanel.hidden = !dom.roomEmojiPanel.hidden;
    });
    dom.roomEmojiPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-room-emoji]");
      if (button) insertIntoInput(dom.roomInput, button.dataset.roomEmoji);
    });
    dom.roomSticker?.addEventListener("click", () => {
      if (!dom.roomStickerPanel) return;
      if (dom.roomEmojiPanel) dom.roomEmojiPanel.hidden = true;
      if (dom.roomStickerPanel.hidden) fillStickerPanel(dom.roomStickerPanel, "data-room-sticker");
      dom.roomStickerPanel.hidden = !dom.roomStickerPanel.hidden;
    });
    dom.roomStickerPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-room-sticker]");
      const sticker = button ? stickerById(button.dataset.roomSticker) : null;
      const room = currentRoom();
      if (room && sticker) sendRoomStickerMessage(room.id, runtime.activeRoomChannel, sticker);
    });
    dom.convFilters?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-conv-filter]");
      if (!button) return;
      runtime.convFilter = button.dataset.convFilter;
      renderConversations();
    });
    dom.convFolders?.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-conv-folder-delete]");
      if (remove) {
        event.stopPropagation();
        const folderId = remove.dataset.convFolderDelete;
        state.chatFolders = state.chatFolders.filter((folder) => folder.id !== folderId);
        for (const conversation of Object.values(state.conversations)) {
          if (conversation.meta?.folder === folderId) conversation.meta.folder = "";
        }
        runtime.convFilter = "all";
        saveStateSoon();
        renderConversations();
        return;
      }
      const folder = event.target.closest("[data-conv-folder]");
      if (folder) {
        runtime.convFilter = `folder:${folder.dataset.convFolder}`;
        renderConversations();
      }
    });
    dom.convList?.addEventListener("click", (event) => {
      const createRoom = event.target.closest("[data-create-room]");
      if (createRoom) {
        openCreateRoomDialog();
        return;
      }
      const createChat = event.target.closest("[data-create-chat-group]");
      if (createChat) {
        openCreateGroupDialog("chat");
        return;
      }
      const room = event.target.closest("[data-conv-room]");
      if (room) {
        const targetRoom = roomById(room.dataset.convRoom);
        if (targetRoom?.pendingInvite) showGroupInviteModal(targetRoom.id);
        else openRoom(room.dataset.convRoom);
        return;
      }
      const groupChat = event.target.closest("[data-conv-group]");
      if (groupChat) {
        const targetGroup = groupById(groupChat.dataset.convGroup);
        if (targetGroup?.pendingInvite) showGroupInviteModal(targetGroup.id);
        else openChatGroup(groupChat.dataset.convGroup);
        return;
      }
      const item = event.target.closest("[data-conv-peer]");
      if (item) openChat(item.dataset.convPeer);
    });
    dom.convList?.addEventListener("contextmenu", (event) => {
      const item = event.target.closest("[data-conv-peer]");
      if (item) showConversationMenu(event, item.dataset.convPeer);
    });
    dom.chatSend?.addEventListener("click", sendChatMessage);
    dom.chatAttach?.addEventListener("click", () => dom.chatFile?.click());
    dom.chatFile?.addEventListener("change", () => {
      const files = [...(dom.chatFile.files || [])];
      const group = runtime.activeGroupChat ? groupById(runtime.activeGroupChat) : null;
      if (group) {
        if (files.length) void sendGroupChatFiles(group.id, files);
      } else if (botFromPeerId(runtime.activeChat)) {
        toast("Бот не принимает файлы. Спросите текстом.", "info");
      } else {
        for (const file of files) void sendFileAttachment(runtime.activeChat, file);
      }
      dom.chatFile.value = "";
    });
    dom.chatVoice?.addEventListener("click", () => void toggleVoiceRecording());
    dom.chatTtl?.addEventListener("click", cycleChatTtl);
    dom.chatEmoji?.addEventListener("click", toggleEmojiPanel);
    dom.chatEmojiPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-chat-emoji]");
      if (!button) return;
      insertIntoInput(dom.chatInput, button.dataset.chatEmoji);
      resizeChatInput();
      sendTyping();
    });
    dom.chatSticker?.addEventListener("click", toggleStickerPanel);
    dom.chatStickerPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-chat-sticker]");
      if (!button) return;
      const sticker = stickerById(button.dataset.chatSticker);
      if (!sticker) return;
      if (runtime.activeGroupChat) {
        sendGroupChatMessage(runtime.activeGroupChat, "", sticker.id);
        if (dom.chatStickerPanel) dom.chatStickerPanel.hidden = true;
        renderChat();
        return;
      }
      void sendStickerMessage(runtime.activeChat, sticker);
    });
    dom.chatReplyClose?.addEventListener("click", cancelChatComposeMode);
    dom.chatMessages?.addEventListener("contextmenu", (event) => {
      const element = event.target.closest(".dc-msg[data-message-id]");
      if (!element) return;
      if (runtime.activeGroupChat) {
        const group = groupById(runtime.activeGroupChat);
        const message = group?.messages?.find((item) => item.id === element.dataset.messageId);
        if (message) showGroupChatMessageMenu(group, message);
        return;
      }
      const message = state.conversations[runtime.activeChat]?.messages.find((item) => item.id === element.dataset.messageId);
      if (message) showChatMessageMenu(event, message);
    });
    dom.chatMessages?.addEventListener("click", (event) => {
      const reaction = event.target.closest("[data-chat-reaction]");
      if (!reaction) return;
      const element = reaction.closest(".dc-msg[data-message-id]");
      if (!element) return;
      if (runtime.activeGroupChat) {
        toggleGroupChatReaction(runtime.activeGroupChat, element.dataset.messageId, reaction.dataset.chatReaction);
        return;
      }
      toggleChatReaction(runtime.activeChat, element.dataset.messageId, reaction.dataset.chatReaction);
    });
    dom.chatInput?.addEventListener("input", () => {
      resizeChatInput();
      sendTyping();
    });
    dom.chatInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendChatMessage();
      }
    });
    dom.chatBack?.addEventListener("click", closeChat);
    dom.chatMessages?.addEventListener("scroll", () => {
      runtime.chatNearBottom = dom.chatMessages.scrollHeight - dom.chatMessages.scrollTop - dom.chatMessages.clientHeight < 90;
    });
    $("#chat-search")?.addEventListener("click", showChatSearch);
    $("#chat-auto-bot")?.addEventListener("click", () => {
      if (runtime.activeChat) openAutoResponderModal(runtime.activeChat);
    });
    $("#chat-call-audio")?.addEventListener("click", () => void startCall("audio"));
    $("#chat-call-video")?.addEventListener("click", () => void startCall("video"));
    $("#chat-call-screen")?.addEventListener("click", () => void startCall("screen"));
    dom.callMic?.addEventListener("click", toggleCallMic);
    dom.callCam?.addEventListener("click", toggleCallCam);
    dom.callUnmute?.addEventListener("click", () => {
      const audio = dom.callRemoteAudio;
      const video = dom.callRemoteVideo;
      Promise.all([
        audio?.srcObject ? audio.play().catch(() => {}) : Promise.resolve(),
        video?.srcObject ? video.play().catch(() => {}) : Promise.resolve(),
      ]).finally(() => {
        if (dom.callUnmute) dom.callUnmute.hidden = true;
      });
    });
    dom.callEnd?.addEventListener("click", () => endCall(true));
    dom.callOverlay?.addEventListener("click", () => {
      const audio = dom.callRemoteAudio;
      if (audio?.srcObject && audio.paused) void audio.play().catch(() => {});
      const video = dom.callRemoteVideo;
      if (video?.srcObject && video.paused) void video.play().catch(() => {});
    });
    document.addEventListener("click", (event) => {
      const image = event.target.closest("img.dc-attachment-image, .dc-post-media img, .dc-group-chat-attachments img");
      if (!image || !image.dataset.attachId) return;
      event.preventDefault();
      void showAttachmentViewer(image.dataset.attachId, image.alt || "Изображение");
    });
    $("#chat-friend-info")?.addEventListener("click", () => {
      if (runtime.activeGroupChat) showChatGroupInfo(runtime.activeGroupChat);
      else if (runtime.activeChat) showContactModal(runtime.activeChat);
    });
    $("#chat-game")?.addEventListener("click", () => {
      if (!runtime.activeChat) return;
      createGame(runtime.activeChat, runtime.selectedGameType);
      switchPage("games");
    });

    dom.gameSearch?.addEventListener("input", () => {
      runtime.gameSearch = dom.gameSearch.value;
      renderGames();
    });
    dom.appHubSearch?.addEventListener("input", () => {
      runtime.appSearch = dom.appHubSearch.value;
      renderAppHub();
    });
    dom.appHubTabs?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-app-filter]");
      if (!button) return;
      runtime.appFilter = button.dataset.appFilter || "all";
      renderAppHub();
    });
    dom.appHubGrid?.addEventListener("click", async (event) => {
      const launch = event.target.closest("[data-app-launch]");
      if (launch) {
        const app = appByIdFromHub(launch.dataset.appLaunch);
        if (app) openAppRunner(app);
        return;
      }
      const invite = event.target.closest("[data-app-invite]");
      if (invite) {
        const app = appByIdFromHub(invite.dataset.appInvite);
        if (app) openAppInviteDialog(app);
        return;
      }
      const share = event.target.closest("[data-app-share]");
      if (share) {
        const app = appByIdFromHub(share.dataset.appShare);
        if (app) openAppShareDialog(app);
        return;
      }
      const edit = event.target.closest("[data-app-edit]");
      if (edit) {
        const app = state.apps[edit.dataset.appEdit];
        if (app) openAppBuilder(app.kind, app.id);
        return;
      }
      const remove = event.target.closest("[data-app-delete]");
      if (remove) {
        const app = state.apps[remove.dataset.appDelete];
        if (!app) return;
        const ok = await confirmDialog({
          title: `Удалить «${app.title}»?`,
          message: "Приложение исчезнет из хаба. У друзей его копии останутся.",
          confirmText: "Удалить",
          danger: true,
        });
        if (!ok) return;
        delete state.apps[app.id];
        saveStateSoon();
        renderAppHub();
        toast("Приложение удалено", "success");
      }
    });
    dom.appCreateBtn?.addEventListener("click", () => openAppBuilder("app"));
    dom.appCreateGameBtn?.addEventListener("click", () => openAppBuilder("game"));
    dom.gameFriends?.addEventListener("click", (event) => {
      const invite = event.target.closest("[data-game-invite]");
      if (invite) {
        event.stopPropagation();
        createGame(invite.dataset.gameInvite, runtime.selectedGameType);
        return;
      }
      const peer = event.target.closest("[data-game-peer]");
      if (peer) {
        runtime.selectedGamePeer = peer.dataset.gamePeer;
        renderGames();
      }
    });
    dom.gameTypeList?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-game-type]");
      if (!button) return;
      const type = GAME_CATALOG.some((game) => game.id === button.dataset.gameType) ? button.dataset.gameType : "tic";
      if (runtime.activeGame && state.games[runtime.activeGame]?.type !== type) runtime.activeGame = "";
      runtime.gameSelection = null;
      runtime.selectedGameType = type;
      renderGames();
    });
    dom.gameBoard?.addEventListener("click", (event) => {
      const cell = event.target.closest("[data-tic-cell]");
      if (cell && !cell.disabled) playTicCell(Number(cell.dataset.ticCell));
    });
    dom.gameStage?.addEventListener("click", handleGameStageClick);
    dom.gameStage?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      if (event.target.id === "game-guess-input" || event.target.id === "game-bulls-input" || event.target.id === "game-word-input") {
        event.preventDefault();
        if (event.target.id === "game-word-input") dom.gameStage.querySelector("[data-word-submit]")?.click();
        else dom.gameStage.querySelector("[data-guess-submit]")?.click();
      }
    });
    $$("#rps-wrap [data-rps]").forEach((button) => {
      button.addEventListener("click", () => playRps(button.dataset.rps));
    });
    dom.gameReset?.addEventListener("click", resetGame);
    dom.gameLeave?.addEventListener("click", leaveGame);
    dom.gameChatForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      void sendGameChatMessage();
    });
    dom.gameChatShortcut?.addEventListener("click", () => toggleGameChat(true));
    dom.gameChatToggle?.addEventListener("click", () => toggleGameChat());
    dom.gameChatOpen?.addEventListener("click", openGameChatInMessenger);
    dom.gameChatInput?.addEventListener("input", sendGameChatTyping);
    dom.gameHistory?.addEventListener("click", (event) => {
      const item = event.target.closest("[data-game-select]");
      if (item) setActiveGame(item.dataset.gameSelect);
    });

    $("#profile-save")?.addEventListener("click", () => saveProfile());
    $("#profile-preview")?.addEventListener("click", showOwnProfileModal);
    $("#global-search-open")?.addEventListener("click", () => {
      switchPage("search");
      setTimeout(() => dom.globalSearchInput?.focus(), 80);
    });
    $("#search-my-media")?.addEventListener("click", () => {
      openProfile(state.identity.id, { tab: "photos" });
    });
    dom.globalSearchInput?.addEventListener("input", () => {
      runtime.searchQuery = dom.globalSearchInput.value;
      if (runtime.searchTimer) clearTimeout(runtime.searchTimer);
      runtime.searchTimer = setTimeout(() => {
        runtime.searchTimer = 0;
        renderGlobalSearch();
      }, 180);
    });
    dom.globalSearchTabs?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-search-kind]");
      if (!button) return;
      runtime.searchKind = button.dataset.searchKind || "all";
      renderGlobalSearch();
    });
    dom.globalSearchResults?.addEventListener("click", (event) => {
      if (event.target.closest("[data-search-open-media]")) {
        switchPage("settings");
        requestAnimationFrame(() => document.getElementById("profile-media-card")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      const result = event.target.closest("[data-global-album]");
      if (!result) return;
      openProfileAlbum(result.dataset.globalOwner, result.dataset.globalAlbum);
    });
    dom.profilePage?.addEventListener("click", (event) => {
      const peerId = runtime.profilePeerId;
      if (event.target.closest("[data-profile-back]")) {
        closeProfile();
        return;
      }
      const profile = profileDataFor(peerId);
      if (!profile) return;
      const tab = event.target.closest("[data-profile-tab]")?.dataset.profileTab;
      if (tab) {
        runtime.profileTab = tab;
        renderProfilePage();
        return;
      }
      if (event.target.closest("[data-profile-avatar-open]")) {
        openAvatarGallery(peerId);
        return;
      }
      if (event.target.closest("[data-profile-edit]")) {
        switchPage("settings");
        return;
      }
      if (event.target.closest("[data-profile-media-settings]")) {
        switchPage("settings");
        requestAnimationFrame(() => document.getElementById("profile-media-card")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        return;
      }
      if (event.target.closest("[data-profile-copy-id]")) {
        void copyText(profile.id).then((copied) => toast(copied ? "ID скопирован" : "Не удалось скопировать", copied ? "success" : "error"));
        return;
      }
      if (event.target.closest("[data-profile-cover-upload]")) {
        dom.profileCoverFile?.click();
        return;
      }
      if (event.target.closest("[data-profile-cover-open]")) {
        const cover = profileMediaFor(peerId).cover;
        if (cover) openProfilePhotoViewer(peerId, { title: "Обложка", items: [cover] }, 0);
        return;
      }
      const createAlbum = event.target.closest("[data-profile-create-album]");
      if (createAlbum) {
        openProfileAlbumEditor(createAlbum.dataset.profileCreateAlbum);
        return;
      }
      const uploadMedia = event.target.closest("[data-profile-upload-media]");
      if (uploadMedia) {
        openProfileQuickUpload(uploadMedia.dataset.profileUploadMedia);
        return;
      }
      const albumButton = event.target.closest("[data-profile-album]");
      if (albumButton) {
        openProfileAlbum(peerId, albumButton.dataset.profileAlbum);
        return;
      }
      if (event.target.closest("[data-profile-feed-load]")) {
        requestFeedFromPeer(peerId);
        setTimeout(() => {
          if (runtime.page === "profile" && runtime.profilePeerId === peerId) renderProfilePage();
        }, 1600);
        return;
      }
      if (event.target.closest("[data-profile-post-open]")) {
        runtime.feedAuthor = peerId;
        runtime.feedFilter = "all";
        switchPage("feed");
        renderFeed();
        return;
      }
      const action = event.target.closest("[data-profile-action]")?.dataset.profileAction;
      if (!action) return;
      if (action === "chat") {
        openChat(peerId);
      } else if (action === "audio" || action === "video" || action === "screen") {
        openChat(peerId);
        void startCall(action, peerId);
      } else if (action === "game") {
        createGame(peerId, runtime.selectedGameType);
        switchPage("games");
      } else if (action === "community") {
        showInviteFriendToGroupModal(peerId);
      } else if (action === "remove") {
        removeFriend(peerId);
      }
    });
    dom.profileAgentSync?.addEventListener("click", () => {
      if (saveProfile({ sync: false })) void syncProfileToBackend({ silent: false });
    });
    dom.settingsAvatarUpload?.addEventListener("click", () => dom.setAvatarFile?.click());
    dom.settingsAvatar?.addEventListener("click", () => dom.setAvatarFile?.click());
    dom.setAvatarFile?.addEventListener("change", () => {
      const file = dom.setAvatarFile.files?.[0];
      if (file) void applyAvatarFile(file);
      dom.setAvatarFile.value = "";
    });
    dom.settingsAvatarRemove?.addEventListener("click", removeAvatar);
    dom.profileGlobalSearch?.addEventListener("change", () => {
      state.settings.mediaGlobalSearch = dom.profileGlobalSearch.checked;
      saveStateSoon();
      broadcastProfileUpdate();
      schedulePresence(140);
      toast(state.settings.mediaGlobalSearch ? "Глобальный поиск медиа включён" : "Глобальный поиск медиа выключен", "success");
    });
    dom.profileCoverUpload?.addEventListener("click", () => dom.profileCoverFile?.click());
    dom.profileCoverFile?.addEventListener("change", () => {
      const file = dom.profileCoverFile.files?.[0];
      if (file) void applyProfileCoverFile(file);
      dom.profileCoverFile.value = "";
    });
    dom.profileCoverRemove?.addEventListener("click", async () => {
      const media = normalizeProfileMedia(state.identity.media);
      if (!media.cover) return;
      const ok = await confirmDialog({
        title: "Убрать обложку?",
        message: "Обложка исчезнет из вашего профиля.",
        confirmText: "Убрать",
      });
      if (!ok) return;
      const previous = media.cover;
      media.cover = null;
      state.identity.media = media;
      void deleteFileBlob(previous.id).catch(() => {});
      persistProfileMedia("Обложка удалена");
    });
    dom.profileAvatarsAdd?.addEventListener("click", () => dom.profileAvatarsFile?.click());
    dom.profileAvatarsFile?.addEventListener("change", () => {
      const files = [...(dom.profileAvatarsFile.files || [])];
      dom.profileAvatarsFile.value = "";
      if (files.length) void applyProfileAvatarFiles(files);
    });
    dom.profileMediaCard?.addEventListener("click", async (event) => {
      const newAlbum = event.target.closest("[data-profile-album-new]");
      if (newAlbum) {
        openProfileAlbumEditor(newAlbum.dataset.profileAlbumNew);
        return;
      }
      const editAlbum = event.target.closest("[data-profile-album-edit]");
      if (editAlbum) {
        openProfileAlbumEditor(editAlbum.dataset.profileAlbumKind, editAlbum.dataset.profileAlbumEdit);
        return;
      }
      const deleteAlbum = event.target.closest("[data-profile-album-delete]");
      if (deleteAlbum) {
        const kind = deleteAlbum.dataset.profileAlbumKind;
        const albumId = deleteAlbum.dataset.profileAlbumDelete;
        const media = normalizeProfileMedia(state.identity.media);
        const key = profileAlbumKey(kind);
        const album = media[key].find((entry) => entry.id === albumId);
        if (!album) return;
        const ok = await confirmDialog({
          title: `Удалить «${album.title}»?`,
          message: "Все файлы альбома будут удалены с этого устройства.",
          confirmText: "Удалить",
          danger: true,
        });
        if (!ok) return;
        for (const item of album.items) void deleteFileBlob(item.id).catch(() => {});
        media[key] = media[key].filter((entry) => entry.id !== albumId);
        state.identity.media = media;
        persistProfileMedia("Альбом удалён");
        return;
      }
      const setAvatar = event.target.closest("[data-profile-avatar-set]");
      if (setAvatar) {
        const media = normalizeProfileMedia(state.identity.media);
        const attachment = media.avatars.find((item) => item.id === setAvatar.dataset.profileAvatarSet);
        if (attachment) void setAvatarFromProfileMedia(attachment);
        return;
      }
      const deleteAvatar = event.target.closest("[data-profile-avatar-delete]");
      if (deleteAvatar) deleteProfileAvatar(deleteAvatar.dataset.profileAvatarDelete);
    });
    dom.chainVisible?.addEventListener("change", () => updatePrivacySetting("chainVisible", dom.chainVisible.checked));
    dom.chainDiscovery?.addEventListener("change", () => updatePrivacySetting("chainDiscovery", dom.chainDiscovery.checked));
    dom.chainChat?.addEventListener("change", () => updatePrivacySetting("chainChat", dom.chainChat.checked));
    dom.relayChain?.addEventListener("change", () => updatePrivacySetting("relayChain", dom.relayChain.checked));
    dom.chainDepth?.addEventListener("change", () => {
      const depth = clamp(Math.round(Number(dom.chainDepth.value) || DEFAULT_DEPTH), 1, MAX_DEPTH);
      dom.chainDepth.value = String(depth);
      updatePrivacySetting("chainDepth", depth);
    });
    $("#ice-save")?.addEventListener("click", () => {
      state.settings.iceServers = dom.iceServers.value.slice(0, 2000);
      saveStateSoon();
      toast("ICE-серверы сохранены. Они применятся к новым соединениям.", "success");
    });
    $("#ice-reset")?.addEventListener("click", () => {
      state.settings.iceServers = DEFAULT_ICE;
      dom.iceServers.value = DEFAULT_ICE;
      saveStateSoon();
      toast("ICE-серверы сброшены", "success");
    });
    $("#ice-test")?.addEventListener("click", () => void testIceConnectivity());
    $("#media-test")?.addEventListener("click", () => void testMediaDevices());
    dom.callLogOpen?.addEventListener("click", showCallLogModal);
    $$('input[name="ui-design"]').forEach((input) => {
      input.addEventListener("change", () => {
        if (!input.checked) return;
        state.settings.uiDesign = input.value === "iplay" ? "iplay" : "infinity";
        state.settings.uiDesignVersion = 2;
        applyUiDesign(state.settings.uiDesign);
        if (state.settings.uiDesign === "iplay") {
          applyNewAppearance(state.settings.uiTheme, state.settings.uiAccent);
        } else {
          clearNewAppearance();
        }
        saveStateSoon();
        toast(state.settings.uiDesign === "iplay" ? "Тема New включена" : "Классический интерфейс Infinity включён", "success");
      });
    });
    $$(".dc-new-theme-option[data-new-theme]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!document.body.classList.contains("ui-iplay")) return;
        const theme = NEW_THEMES.has(button.dataset.newTheme) ? button.dataset.newTheme : "dark";
        state.settings.uiTheme = theme;
        applyNewAppearance(theme, state.settings.uiAccent);
        saveStateSoon();
        toast(`Тема New: ${NEW_THEME_LABELS[theme]}`, "success");
      });
    });
    $("#new-accent-options")?.addEventListener("click", (event) => {
      if (!document.body.classList.contains("ui-iplay")) return;
      const button = event.target.closest(".dc-new-accent-option[data-new-accent]");
      const accent = button?.dataset.newAccent;
      if (!accent || !NEW_ACCENTS[accent]) return;
      state.settings.uiAccent = accent;
      applyNewAppearance(state.settings.uiTheme, accent);
      saveStateSoon();
      toast(`Акцент «${NEW_ACCENTS[accent].name}» выбран`, "success");
    });
    if (NEW_SYSTEM_LIGHT) {
      const syncSystemTheme = () => {
        if (document.body.classList.contains("ui-iplay") && state.settings.uiTheme === "system") {
          applyNewAppearance("system", state.settings.uiAccent);
        }
      };
      if (NEW_SYSTEM_LIGHT.addEventListener) NEW_SYSTEM_LIGHT.addEventListener("change", syncSystemTheme);
      else if (NEW_SYSTEM_LIGHT.addListener) NEW_SYSTEM_LIGHT.addListener(syncSystemTheme);
    }
    dom.screenFallback?.addEventListener("change", () => {
      state.settings.screenFallback = dom.screenFallback.checked;
      saveStateSoon();
      toast(dom.screenFallback.checked ? "Резервный показ экрана включён" : "Резервный показ экрана выключен", "info");
    });
    $("#node-copy")?.addEventListener("click", async () => {
      const copied = await copyText(state.identity.id);
      toast(copied ? "ID скопирован" : "Не удалось скопировать", copied ? "success" : "error");
    });
    $("#node-copy-fingerprint")?.addEventListener("click", async () => {
      const copied = await copyText(fingerprint(state.identity.id));
      toast(copied ? "Отпечаток скопирован" : "Не удалось скопировать", copied ? "success" : "error");
    });
    $("#backup-export")?.addEventListener("click", exportBackup);
    $("#backup-import")?.addEventListener("click", () => dom.backupFile.click());
    dom.backupFile?.addEventListener("change", () => {
      const file = dom.backupFile.files?.[0];
      if (file) importBackupFile(file);
      dom.backupFile.value = "";
    });
    $("#clear-history")?.addEventListener("click", clearHistory);
    $("#reset-identity")?.addEventListener("click", resetIdentity);

    dom.groupCreateBtn?.addEventListener("click", openCreateGroupDialog);
    dom.groupJoinCodeBtn?.addEventListener("click", openJoinGroupDialog);
    dom.groupCallBtn?.addEventListener("click", () => void startGroupCall("audio"));
    dom.groupVideoCallBtn?.addEventListener("click", () => void startGroupCall("video"));
    dom.gcallMic?.addEventListener("click", toggleGroupCallMic);
    dom.gcallCam?.addEventListener("click", toggleGroupCallCam);
    dom.gcallEnd?.addEventListener("click", () => leaveGroupCall(true));
    dom.groupPublicList?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-join-public]");
      if (button) joinPublicGroup(button.dataset.joinPublic);
    });
    dom.groupBack?.addEventListener("click", closeGroupDetail);
    dom.groupTabs?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-group-tab]");
      if (!button) return;
      runtime.groupTab = button.dataset.groupTab;
      renderGroups();
    });
    dom.groupInviteBtn?.addEventListener("click", () => {
      runtime.groupTab = "settings";
      renderGroups();
    });
    dom.groupLeaveBtn?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) leaveGroup(group.id);
    });
    dom.groupPendingAccept?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) joinGroupInvite(group.id);
    });
    dom.groupPendingDecline?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) declineGroupInvite(group.id);
    });
    dom.groupDangerBtn?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) leaveGroup(group.id);
    });
    dom.groupPostSend?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      addGroupPost(group.id, dom.groupPostInput.value, runtime.groupDraftAttachments);
      dom.groupPostInput.value = "";
      clearGroupPostDraft();
      updateGroupPostCount();
      dom.groupPostInput.focus();
    });
    dom.groupPostAttachBtn?.addEventListener("click", () => dom.groupPostAttach?.click());
    dom.groupPostAttach?.addEventListener("change", () => {
      const files = [...(dom.groupPostAttach.files || [])];
      if (files.length) void queueGroupPostFiles(files);
      dom.groupPostAttach.value = "";
    });
    dom.groupPostEmoji?.addEventListener("click", () => {
      if (!dom.groupPostEmojiPanel) return;
      if (dom.groupPostStickerPanel) dom.groupPostStickerPanel.hidden = true;
      if (dom.groupPostEmojiPanel.hidden) fillEmojiPanel(dom.groupPostEmojiPanel, "data-group-post-emoji");
      dom.groupPostEmojiPanel.hidden = !dom.groupPostEmojiPanel.hidden;
      updateGroupPostToolState();
    });
    dom.groupPostEmojiPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-group-post-emoji]");
      if (!button) return;
      insertIntoInput(dom.groupPostInput, button.dataset.groupPostEmoji);
      updateGroupPostCount();
    });
    dom.groupPostSticker?.addEventListener("click", () => {
      if (!dom.groupPostStickerPanel) return;
      if (dom.groupPostEmojiPanel) dom.groupPostEmojiPanel.hidden = true;
      if (dom.groupPostStickerPanel.hidden) fillStickerPanel(dom.groupPostStickerPanel, "data-group-post-sticker");
      dom.groupPostStickerPanel.hidden = !dom.groupPostStickerPanel.hidden;
      updateGroupPostToolState();
    });
    dom.groupPostStickerPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-group-post-sticker]");
      const sticker = button ? stickerById(button.dataset.groupPostSticker) : null;
      if (!sticker) return;
      insertIntoInput(dom.groupPostInput, sticker.emoji);
      updateGroupPostCount();
    });
    dom.groupPostPreview?.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-group-post-remove]");
      if (remove) removeGroupPostDraft(remove.dataset.groupPostRemove);
    });
    dom.groupPollBtn?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) openGroupPollDialog(group.id);
    });
    dom.groupArticleSend?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      addGroupArticle(group.id, dom.groupArticleTitle.value, dom.groupArticleText.value);
      dom.groupArticleTitle.value = "";
      dom.groupArticleText.value = "";
    });
    dom.groupThreadCreate?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      addForumThread(group.id, dom.groupThreadTitle.value, dom.groupThreadText.value);
      dom.groupThreadTitle.value = "";
      dom.groupThreadText.value = "";
    });
    dom.groupForumBack?.addEventListener("click", () => {
      runtime.activeForumThread = "";
      renderGroups();
    });
    dom.groupForumReplySend?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group || !runtime.activeForumThread) return;
      addForumReply(group.id, runtime.activeForumThread, dom.groupForumReplyInput.value);
      dom.groupForumReplyInput.value = "";
    });
    dom.groupForumReplyInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        dom.groupForumReplySend?.click();
      }
    });
    dom.groupForumList?.addEventListener("click", (event) => {
      const thread = event.target.closest("[data-group-thread]");
      if (!thread) return;
      runtime.activeForumThread = thread.dataset.groupThread;
      renderGroups();
    });
    dom.groupCopyCode?.addEventListener("click", () => {
      const group = currentGroup();
      if (group) copyGroupInviteCode(group);
    });
    dom.groupAlbumCreate?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      createGroupAlbum(group.id, dom.groupAlbumName.value);
      dom.groupAlbumName.value = "";
    });
    dom.groupAlbumBack?.addEventListener("click", () => {
      runtime.activeAlbum = "";
      renderGroups();
    });
    dom.groupAlbumUpload?.addEventListener("click", () => dom.groupAlbumFile?.click());
    dom.groupAlbumFile?.addEventListener("change", () => {
      const group = currentGroup();
      const files = [...(dom.groupAlbumFile.files || [])];
      if (group && files.length) void uploadGroupAlbumFiles(group.id, files);
      dom.groupAlbumFile.value = "";
    });
    dom.groupAlbumsList?.addEventListener("click", (event) => {
      const card = event.target.closest("[data-group-album]");
      if (!card) return;
      runtime.activeAlbum = card.dataset.groupAlbum;
      renderGroups();
    });
    dom.groupRequestsList?.addEventListener("click", (event) => {
      const group = currentGroup();
      if (!group) return;
      const approve = event.target.closest("[data-group-approve]");
      const reject = event.target.closest("[data-group-reject]");
      if (approve) approveGroupRequest(group.id, approve.dataset.groupApprove);
      if (reject) rejectGroupRequest(group.id, reject.dataset.groupReject);
    });
    dom.groupPostInput?.addEventListener("input", updateGroupPostCount);
    dom.groupPostInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault();
        dom.groupPostSend?.click();
      }
    });
    dom.groupChatSend?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group) return;
      sendGroupChatMessage(group.id, dom.groupChatInput.value);
      dom.groupChatInput.value = "";
      dom.groupChatInput.style.height = "auto";
      if (dom.groupChatEmojiPanel) dom.groupChatEmojiPanel.hidden = true;
      if (dom.groupChatStickerPanel) dom.groupChatStickerPanel.hidden = true;
    });
    dom.groupChatAttach?.addEventListener("click", () => dom.groupChatFile?.click());
    dom.groupChatFile?.addEventListener("change", () => {
      const group = currentGroup();
      const files = [...(dom.groupChatFile.files || [])];
      if (group && files.length) void sendGroupChatFiles(group.id, files);
      dom.groupChatFile.value = "";
    });
    dom.groupChatEmoji?.addEventListener("click", () => {
      if (!dom.groupChatEmojiPanel) return;
      if (dom.groupChatStickerPanel) dom.groupChatStickerPanel.hidden = true;
      if (dom.groupChatEmojiPanel.hidden) fillEmojiPanel(dom.groupChatEmojiPanel, "data-group-chat-emoji");
      dom.groupChatEmojiPanel.hidden = !dom.groupChatEmojiPanel.hidden;
    });
    dom.groupChatEmojiPanel?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-group-chat-emoji]");
      if (button) insertIntoInput(dom.groupChatInput, button.dataset.groupChatEmoji);
    });
    dom.groupChatSticker?.addEventListener("click", () => {
      if (!dom.groupChatStickerPanel) return;
      if (dom.groupChatEmojiPanel) dom.groupChatEmojiPanel.hidden = true;
      if (dom.groupChatStickerPanel.hidden) fillStickerPanel(dom.groupChatStickerPanel, "data-group-chat-sticker");
      dom.groupChatStickerPanel.hidden = !dom.groupChatStickerPanel.hidden;
    });
    dom.groupChatStickerPanel?.addEventListener("click", (event) => {
      const group = currentGroup();
      const button = event.target.closest("[data-group-chat-sticker]");
      const sticker = button ? stickerById(button.dataset.groupChatSticker) : null;
      if (group && sticker) sendGroupSticker(group.id, sticker);
    });
    dom.groupChatInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        dom.groupChatSend?.click();
      }
    });
    dom.groupChatInput?.addEventListener("input", () => {
      dom.groupChatInput.style.height = "auto";
      dom.groupChatInput.style.height = `${Math.min(100, Math.max(34, dom.groupChatInput.scrollHeight))}px`;
    });
    dom.groupChatReplyClose?.addEventListener("click", clearGroupReply);
    dom.groupChatMessages?.addEventListener("click", (event) => {
      const group = currentGroup();
      if (!group) return;
      const menu = event.target.closest("[data-group-chat-menu]");
      if (menu) {
        const message = group.messages.find((item) => item.id === menu.dataset.groupChatMenu);
        if (message) showGroupChatMessageMenu(group, message);
        return;
      }
      const add = event.target.closest("[data-group-reaction-add]");
      if (add) {
        const wrapper = add.closest("[data-group-chat-id]");
        const message = wrapper ? group.messages.find((item) => item.id === wrapper.dataset.groupChatId) : null;
        if (message) showGroupChatMessageMenu(group, message);
        return;
      }
      const reaction = event.target.closest("[data-group-reaction]");
      if (reaction) {
        const wrapper = reaction.closest("[data-group-chat-id]");
        if (wrapper) toggleGroupChatReaction(group.id, wrapper.dataset.groupChatId, reaction.dataset.groupReaction);
      }
    });
    dom.groupPostsList?.addEventListener("click", (event) => {
      const group = currentGroup();
      if (!group) return;
      const vote = event.target.closest("[data-group-vote]");
      if (vote) {
        const post = vote.closest("[data-group-post]");
        if (post) voteGroupPoll(group.id, post.dataset.groupPost, vote.dataset.groupVote);
        return;
      }
      const pin = event.target.closest("[data-group-pin-post]");
      if (pin) {
        toggleGroupPostPin(group.id, pin.dataset.groupPinPost);
        return;
      }
      const commentFocus = event.target.closest("[data-group-comment-focus]");
      if (commentFocus) {
        const input = [...dom.groupPostsList.querySelectorAll("[data-group-comment-input]")]
          .find((element) => element.dataset.groupCommentInput === commentFocus.dataset.groupCommentFocus);
        input?.focus();
        input?.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      const like = event.target.closest("[data-group-like]");
      if (like) {
        toggleGroupLike(group.id, like.dataset.groupLike);
        return;
      }
      const send = event.target.closest("[data-group-comment-send]");
      if (send) {
        const postId = send.dataset.groupCommentSend;
        const input = [...dom.groupPostsList.querySelectorAll("[data-group-comment-input]")]
          .find((element) => element.dataset.groupCommentInput === postId);
        if (input && input.value.trim()) {
          addGroupComment(group.id, postId, input.value);
          input.value = "";
        }
      }
    });
    dom.groupPostsList?.addEventListener("keydown", (event) => {
      const input = event.target.closest("[data-group-comment-input]");
      if (!input || event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      const group = currentGroup();
      if (!group) return;
      const postId = input.dataset.groupCommentInput;
      if (input.value.trim()) {
        addGroupComment(group.id, postId, input.value);
        input.value = "";
      }
    });
    dom.groupMembersList?.addEventListener("click", (event) => {
      const group = currentGroup();
      if (!group) return;
      const role = event.target.closest("[data-group-role]");
      if (role) {
        setGroupMemberRole(group.id, role.dataset.groupRole, role.dataset.groupRoleValue);
        return;
      }
      const kick = event.target.closest("[data-group-kick]");
      if (kick) {
        confirmDialog({
          title: "Исключить участника?",
          message: "Участник потеряет доступ к сообществу. Продолжить?",
          confirmText: "Исключить",
          danger: true,
        }).then((ok) => { if (ok) kickGroupMember(group.id, kick.dataset.groupKick); });
      }
    });
    dom.groupInviteList?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-group-invite-friend]");
      const group = currentGroup();
      if (!button || !group) return;
      const sent = inviteToGroup(group.id, button.dataset.groupInviteFriend);
      button.disabled = true;
      button.innerHTML = sent
        ? `<i class="fas fa-check"></i> Отправлено`
        : `<i class="fas fa-clock"></i> Ожидает`;
    });
    dom.groupSettingsSave?.addEventListener("click", () => {
      const group = currentGroup();
      if (!group || group.ownerId !== state.identity.id) return;
      const name = cleanText(dom.groupSettingsName.value, 64, "");
      if (!name) {
        toast("Название не может быть пустым", "error");
        return;
      }
      group.name = name;
      group.description = cleanText(dom.groupSettingsDescription.value, 400, "");
      group.color = safeColor(dom.groupSettingsColor.value, group.color);
      group.public = dom.groupSettingsPublic?.checked === true;
      saveGroup(group);
      broadcastGroupState(group);
      announcePublicGroup(group);
      renderGroups();
      toast("Настройки сообщества сохранены", "success");
    });
    dom.groupAvatarUpload?.addEventListener("click", () => dom.groupAvatarFile?.click());
    dom.groupCoverUpload?.addEventListener("click", () => dom.groupCoverFile?.click());
    dom.groupAvatarFile?.addEventListener("change", () => {
      const group = currentGroup();
      const file = dom.groupAvatarFile.files?.[0];
      if (group && file) void uploadGroupBranding(group.id, "avatar", file);
      dom.groupAvatarFile.value = "";
    });
    dom.groupCoverFile?.addEventListener("change", () => {
      const group = currentGroup();
      const file = dom.groupCoverFile.files?.[0];
      if (group && file) void uploadGroupBranding(group.id, "cover", file);
      dom.groupCoverFile.value = "";
    });
    dom.groupBanList?.addEventListener("click", (event) => {
      const group = currentGroup();
      const button = event.target.closest("[data-group-unban]");
      if (group && button) unbanGroupMember(group.id, button.dataset.groupUnban);
    });

    $("#lan-create-btn")?.addEventListener("click", () => void createLan());
    $("#lan-refresh")?.addEventListener("click", () => void refreshLanStatus());
    $("#lan-copy-ip")?.addEventListener("click", async () => {
      const ip = state.lan.myIp || "";
      const copied = ip ? await copyText(ip) : false;
      toast(copied ? "IP скопирован" : "IP пока не назначен", copied ? "success" : "info");
    });
    $("#lan-stop")?.addEventListener("click", () => {
      if (!state.lan.active) return;
      confirmDialog({
        title: state.lan.role === "host" ? "Остановить LAN?" : "Выйти из LAN?",
        message: state.lan.role === "host"
          ? "Все приглашённые потеряют доступ к виртуальной сети. Игровые соединения закроются."
          : "Вы отключитесь от виртуальной сети хоста.",
        confirmText: state.lan.role === "host" ? "Остановить" : "Выйти",
        danger: true,
      }).then((ok) => { if (ok) void stopLan(true); });
    });
    $("#lan-restart")?.addEventListener("click", () => void restartLan());
    $("#lan-force-stop")?.addEventListener("click", () => void stopLan(false));
    dom.lanFriends?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-lan-invite]");
      if (button) inviteToLan(button.dataset.lanInvite);
    });
    dom.lanPendingInvites?.addEventListener("click", (event) => {
      const accept = event.target.closest("[data-lan-accept]");
      const decline = event.target.closest("[data-lan-decline]");
      if (accept) void acceptLanInvite(accept.dataset.lanAccept);
      if (decline) declineLanInvite(decline.dataset.lanDecline);
    });

    window.addEventListener("message", (event) => {
      if (event.origin !== location.origin || event.source !== window.parent) return;
      const data = event.data;
      if (!data || data.type !== "infinity-decentralization-theme") return;
      applyAppearance(data.theme, data.accent, data.font);
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !dom.modalRoot.hidden) closeModal();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) {
        /* Another tab of the same origin has its own node; do not overwrite
           this tab's runtime P2P state. A reload is the safest merge. */
      }
    });
    window.addEventListener("beforeunload", () => {
      if (runtime.gcall) leaveGroupCall(true);
      if (runtime.call) endCall(true);
      for (const link of runtime.links.values()) {
        try { link.channel?.close(); } catch { /* ignore */ }
        try { link.pc.close(); } catch { /* ignore */ }
      }
    });
    window.addEventListener("pagehide", () => {
      saveState();
      if (runtime.idRoom) {
        try {
          void fetch(`${SIGNAL_BASE}/close`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ room: runtime.idRoom.room }),
            keepalive: true,
          }).catch(() => {});
        } catch { /* ignore */ }
      }
    });
    window.addEventListener("online", () => scheduleAutoReconnect(true));
    window.addEventListener("pageshow", () => scheduleAutoReconnect(true));
  }

  function handleFriendAction(event) {
    const acceptKey = event.target.closest("[data-friend-accept-key]");
    if (acceptKey) {
      acceptContactKey(acceptKey.dataset.friendAcceptKey);
      return;
    }
    const chat = event.target.closest("[data-friend-chat]");
    const call = event.target.closest("[data-friend-call]");
    const game = event.target.closest("[data-friend-game]");
    const info = event.target.closest("[data-friend-info]");
    const remove = event.target.closest("[data-friend-remove]");
    if (chat) openChat(chat.dataset.friendChat);
    else if (call) {
      const peerId = call.dataset.friendPeer;
      openChat(peerId);
      void startCall(call.dataset.friendCall, peerId);
    } else if (game) {
      createGame(game.dataset.friendGame, runtime.selectedGameType);
      switchPage("games");
    } else if (info) showContactModal(info.dataset.friendInfo);
    else if (remove) removeFriend(remove.dataset.friendRemove);
  }

  /* ------------------------------------------------------------------ */
  /* Debug/integration API                                               */
  /* ------------------------------------------------------------------ */

  function exposeApi() {
    // Full state and control helpers are test/debug-only. The social app itself
    // never uses them, and any same-origin script can already read localStorage;
    // keeping the API opt-in avoids accidental exposure through integrations.
    if (!new URLSearchParams(location.search).has("debug")) return;
    window.InfinityDecentralization = {
      version: VERSION,
      getState: () => JSON.parse(JSON.stringify({
        identity: state.identity,
        settings: state.settings,
        contacts: state.contacts,
        conversations: state.conversations,
        chatFolders: state.chatFolders,
        bots: state.bots,
        feed: state.feed,
        games: state.games,
        groups: state.groups,
        groupDirectory: state.groupDirectory,
        groupInvites: state.groupInvites,
        apps: state.apps,
        lan: state.lan,
      })),
      getRuntime: () => ({
        page: runtime.page,
        activeChat: runtime.activeChat,
        activeGame: runtime.activeGame,
        sessionId: runtime.sessionId,
        links: [...runtime.links.keys()],
        pendingOut: runtime.pendingOut ? { inviteId: runtime.pendingOut.inviteId, answerImported: runtime.pendingOut.answerImported, hasCode: Boolean(runtime.pendingOut.code) } : null,
        pendingIn: runtime.pendingIn ? { inviteId: runtime.pendingIn.inviteId, expectedPeerId: runtime.pendingIn.expectedPeerId, hasCode: Boolean(runtime.pendingIn.code) } : null,
        call: runtime.call ? { id: runtime.call.id, peerId: runtime.call.peerId, media: runtime.call.media, status: runtime.call.status, screenSource: runtime.call.screenSource, log: runtime.call.log || [] } : null,
        callLog: runtime.callLog,
        callTest: runtime.callTest,
        lanHelper: runtime.lanHelper,
        lanBusy: runtime.lanBusy,
        autoReconnectPeers: [...runtime.autoReconnectPeers],
        autoReconnectBusy: runtime.autoReconnectBusy,
        autoReconnectDisabledUntil: runtime.autoReconnectDisabledUntil,
        webRtcSupported,
      }),
      createInvite: (options = {}) => createInvite(options),
      startCall: (media = "audio", peerId = "") => startCall(media, peerId),
      endCall: (notify = true) => endCall(notify),
      showInviteDialog: () => createInvite(),
      showJoinDialog: () => showJoinInviteDialog(),
      importSignal: (data, options = {}) => importSignal(data, options),
      autoReconnect: () => scheduleAutoReconnect(true),
      openChat,
      switchPage,
      createGame: (peerId, type = "tic") => createGame(peerId, type),
      setActiveGame: (gameId) => setActiveGame(gameId),
      gameAction: (action) => playGameAction(action),
      cancelPending: (which = "all") => cancelPending(which),
      broadcastPresence: () => broadcastPresence(),
      refreshLanStatus: () => refreshLanStatus(),
      createLan: () => createLan(),
      stopLan: (notify = true) => stopLan(notify),
      startGroupCall: () => startGroupCall(),
      leaveGroupCall: (notify = true) => leaveGroupCall(notify),
      fingerprint: (id) => fingerprint(id || state.identity.id),
      reset: () => {
        localStorage.removeItem(STORAGE_KEY);
        location.reload();
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* Start                                                               */
  /* ------------------------------------------------------------------ */

  function start() {
    applyQueryTheme();
    const versionLabel = $("#app-version");
    if (versionLabel) versionLabel.textContent = VERSION;
    bindEvents();
    renderSettingsForm();
    renderAll();
    switchPage(runtime.page);
    updateFeedCount();
    resizeChatInput();
    updateChatTtl();
    exposeApi();
    void ensureLocalE2EE();
    void refreshLanStatus();
    saveStateSoon();
    setTimeout(() => scheduleAutoReconnect(true), 1500);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") scheduleAutoReconnect(true);
    });
    if (!webRtcSupported) {
      setTimeout(() => {
        toast("WebRTC недоступен в этой среде. Чат и цепочка будут работать только после включения WebRTC в WebKitGTK.", "error");
      }, 800);
    }
    if (state.settings.chainDepth > MAX_DEPTH) {
      state.settings.chainDepth = MAX_DEPTH;
    }
    setInterval(() => {
      broadcastPresence();
      for (const peerId of runtime.links.keys()) {
        flushGroupInvites(peerId);
        flushAppInvites(peerId);
        flushLanInvites(peerId);
        flushGameInvites(peerId);
        syncGamesWithPeer(peerId);
        syncLanWithPeer(peerId);
      }
      expirePending();
      pruneChainContacts();
      renderFriends();
      renderConversations();
      renderGames();
      renderLan();
      sweepExpiredMessages();
      updateConnectionUi();
      if (runtime.page === "lan" && now() - runtime.lanStatusAt > 15000) void refreshLanStatus();
    }, PRESENCE_INTERVAL);
    setTimeout(() => {
      if (!runtime.links.size && state.settings.iceServers.trim() === "") {
        dom.iceServers.value = DEFAULT_ICE;
      }
    }, 100);
  }

  start();
})();
