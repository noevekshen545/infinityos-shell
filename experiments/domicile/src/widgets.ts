import type {
  DomicileLike,
  Settings,
  SettingsStore,
  WidgetInstance,
  WidgetType,
} from "./core";
import { clamp, resultOr } from "./core";
import { h, icon, replace } from "./dom";
import type { I18n } from "./i18n";
import { monitorPathsForUid, resolveMonitorUid } from "./monitor-paths";

type Options = {
  domicile: DomicileLike;
  settings: SettingsStore;
  i18n: I18n;
  layer: HTMLElement;
  appNames: () => readonly { key: string; name: string; command: readonly string[] }[];
  onSave: () => void;
  onOpenSettings: () => void;
  onOpenTaskManager?: () => void;
};

const WIDGET_LABELS: Record<WidgetType, string> = {
  clock: "clock",
  date: "date",
  calendar: "calendar",
  system: "system",
  battery: "battery",
  network: "network",
  volume: "volume",
  weather: "weather",
  notes: "notes",
  todo: "todo",
  media: "media",
  clipboard: "clipboard",
  launcher: "launcher",
  sysinfo: "sysinfo",
  countdown: "countdown",
  stopwatch: "stopwatch",
  calculator: "calculator",
  news: "news",
  quote: "quote",
  disk: "disk",
  processes: "processes",
  worldclock: "worldclock",
  shortcuts: "shortcuts",
  rss: "rss",
  timer: "timer",
  python: "python",
  custom: "custom",
};

export const widgetLabelKey = (type: WidgetType): string => `widget.${WIDGET_LABELS[type]}`;

export type WidgetCategoryId = "time" | "system" | "productivity" | "info" | "custom";

export const WIDGET_CATEGORIES: readonly {
  id: WidgetCategoryId;
  label: { ru: string; en: string };
}[] = [
  { id: "time", label: { ru: "Время", en: "Time" } },
  { id: "system", label: { ru: "Система", en: "System" } },
  { id: "productivity", label: { ru: "Работа", en: "Productivity" } },
  { id: "info", label: { ru: "Информация", en: "Info" } },
  { id: "custom", label: { ru: "Свои", en: "Custom" } },
];

export type CustomWidgetCode = {
  html: string;
  css: string;
  js: string;
  python: string;
};

export const WIDGET_CODE_KEY = "infinityos.domicile.widget-code.v1";

export const emptyWidgetCode = (): CustomWidgetCode => ({ html: "", css: "", js: "", python: "" });

export const normaliseWidgetCode = (raw: unknown): CustomWidgetCode => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (key: string): string =>
    typeof source[key] === "string" ? (source[key] as string).slice(0, 50_000) : "";
  return { html: text("html"), css: text("css"), js: text("js"), python: text("python") };
};

export const readWidgetCodeMap = (): Record<string, CustomWidgetCode> => {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(WIDGET_CODE_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object") return {};
    const result: Record<string, CustomWidgetCode> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (id.length === 0 || id.length > 80) continue;
      if (id === "__proto__" || id === "constructor" || id === "prototype") continue;
      result[id] = normaliseWidgetCode(value);
    }
    return result;
  } catch {
    return {};
  }
};

export const writeWidgetCodeMap = (map: Record<string, CustomWidgetCode>): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(WIDGET_CODE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
};

export const readWidgetCode = (id: string): CustomWidgetCode => {
  const map = readWidgetCodeMap();
  return map[id] ?? emptyWidgetCode();
};

export const writeWidgetCode = (id: string, code: CustomWidgetCode): boolean => {
  if (id === "__proto__" || id === "constructor" || id === "prototype") return false;
  const map = readWidgetCodeMap();
  map[id] = normaliseWidgetCode(code);
  return writeWidgetCodeMap(map);
};

export const removeWidgetCode = (id: string): void => {
  const map = readWidgetCodeMap();
  if (map[id] === undefined) return;
  delete map[id];
  writeWidgetCodeMap(map);
};

export const createWidget = (type: WidgetType, index = 0): WidgetInstance => {
  const widget: WidgetInstance = {
    id: `w${Date.now().toString(36)}${index}${Math.floor(Math.random() * 1000).toString(36)}`,
    type,
    x: 32 + (index % 4) * 24,
    y: 90 + (index % 5) * 24,
    width: type === "calendar" || type === "system" ? 260 : type === "custom" ? 280 : 240,
    height: type === "calendar" || type === "system" ? 240 : type === "custom" ? 190 : 160,
    color: undefined,
    opacity: undefined,
    radius: undefined,
    title: undefined,
    text:
      type === "notes" || type === "todo"
        ? ""
        : type === "python"
          ? "print('hello')"
          : type === "custom"
            ? '<div class="hero">Your widget</div>'
            : undefined,
    city: type === "weather" ? "Москва" : undefined,
    value: type === "weather" ? "55.75,37.62" : undefined,
  };
  return widget;
};

export type WidgetPreset = {
  id: string;
  category: WidgetCategoryId;
  label: { ru: string; en: string };
  description: { ru: string; en: string };
  type: WidgetType;
  width: number;
  height: number;
  color?: string;
  radius?: number;
  opacity?: number;
  title?: string;
  text?: string;
  city?: string;
  value?: string;
  code?: CustomWidgetCode;
};

export const WIDGET_PRESETS: readonly WidgetPreset[] = [
  {
    id: "clock-minimal",
    category: "time",
    label: { ru: "Минимальные часы", en: "Minimal clock" },
    description: { ru: "Время и дата, крупная типографика", en: "Time and date, large type" },
    type: "clock",
    width: 240,
    height: 140,
    color: "#7aa2ff",
    value: "seconds",
  },
  {
    id: "calendar-month",
    category: "time",
    label: { ru: "Месяц", en: "Month grid" },
    description: { ru: "Календарь на текущий месяц", en: "Calendar for the current month" },
    type: "calendar",
    width: 270,
    height: 250,
    color: "#b58cff",
  },
  {
    id: "world-clock",
    category: "time",
    label: { ru: "Мировые часы", en: "World clock" },
    description: { ru: "Часовой пояс UTC", en: "UTC time zone" },
    type: "worldclock",
    width: 220,
    height: 150,
    color: "#5ee7df",
    value: "UTC",
  },
  {
    id: "timer-pomodoro",
    category: "time",
    label: { ru: "Таймер", en: "Timer" },
    description: { ru: "Быстрый таймер 1–25 минут", en: "A quick 1–25 minute timer" },
    type: "timer",
    width: 240,
    height: 170,
    color: "#ff8f6b",
    value: "25",
  },
  {
    id: "countdown-date",
    category: "time",
    label: { ru: "Обратный отсчёт", en: "Countdown" },
    description: { ru: "До выбранной даты", en: "Until a chosen date" },
    type: "countdown",
    width: 220,
    height: 150,
    color: "#ffc857",
    value: "",
  },
  {
    id: "stopwatch-card",
    category: "time",
    label: { ru: "Секундомер", en: "Stopwatch" },
    description: { ru: "Запуск и сброс в один клик", en: "Start and reset in one click" },
    type: "stopwatch",
    width: 240,
    height: 170,
    color: "#7ce3b0",
  },
  {
    id: "system-load",
    category: "system",
    label: { ru: "Нагрузка", en: "System load" },
    description: { ru: "CPU и оперативная память", en: "CPU and memory" },
    type: "system",
    width: 270,
    height: 230,
    color: "#ff7ab6",
  },
  {
    id: "battery-ring",
    category: "system",
    label: { ru: "Батарея", en: "Battery" },
    description: { ru: "Уровень заряда", en: "Charge level" },
    type: "battery",
    width: 200,
    height: 150,
    color: "#7ce3b0",
  },
  {
    id: "network-status",
    category: "system",
    label: { ru: "Сеть", en: "Network" },
    description: { ru: "Wi-Fi и активное подключение", en: "Wi-Fi and active connection" },
    type: "network",
    width: 220,
    height: 150,
    color: "#5ee7df",
  },
  {
    id: "disk-space",
    category: "system",
    label: { ru: "Диск", en: "Disk space" },
    description: { ru: "Свободное место на разделе", en: "Free space on the root volume" },
    type: "disk",
    width: 260,
    height: 190,
    color: "#ffc857",
  },
  {
    id: "notes-glass",
    category: "productivity",
    label: { ru: "Заметки", en: "Notes" },
    description: { ru: "Быстрая заметка на стекле", en: "Quick glass note" },
    type: "notes",
    width: 260,
    height: 200,
    color: "#7aa2ff",
  },
  {
    id: "todo-list",
    category: "productivity",
    label: { ru: "Задачи", en: "To-do" },
    description: { ru: "Одна задача на строку", en: "One task per line" },
    type: "todo",
    width: 260,
    height: 220,
    color: "#7ce3b0",
    text: "Design review\nUpdate roadmap\nShip it",
  },
  {
    id: "calculator-quick",
    category: "productivity",
    label: { ru: "Калькулятор", en: "Calculator" },
    description: { ru: "Арифметика без интернета", en: "Offline arithmetic" },
    type: "calculator",
    width: 250,
    height: 190,
    color: "#b58cff",
  },
  {
    id: "clipboard-recent",
    category: "productivity",
    label: { ru: "Буфер обмена", en: "Clipboard" },
    description: { ru: "Последние копирования", en: "Recent clipboard entries" },
    type: "clipboard",
    width: 260,
    height: 210,
    color: "#ff8f6b",
  },
  {
    id: "weather-now",
    category: "info",
    label: { ru: "Погода", en: "Weather" },
    description: { ru: "Текущая погода в Москве", en: "Current weather in Moscow" },
    type: "weather",
    width: 240,
    height: 170,
    color: "#ffc857",
    city: "Москва",
    value: "55.75,37.62",
  },
  {
    id: "quote-calm",
    category: "info",
    label: { ru: "Цитата дня", en: "Quote of the day" },
    description: { ru: "Минималистичная карточка", en: "A minimal card" },
    type: "quote",
    width: 280,
    height: 170,
    color: "#b58cff",
  },
  {
    id: "media-player",
    category: "info",
    label: { ru: "Медиа", en: "Media" },
    description: { ru: "Артист и трек из playerctl", en: "Artist and track from playerctl" },
    type: "media",
    width: 270,
    height: 150,
    color: "#ff7ab6",
  },
  {
    id: "rss-headlines",
    category: "info",
    label: { ru: "RSS-лента", en: "RSS feed" },
    description: { ru: "Заголовки из вашей ленты", en: "Headlines from your feed" },
    type: "rss",
    width: 290,
    height: 220,
    color: "#5ee7df",
    city: "Hacker News",
    value: "https://hnrss.org/frontpage",
  },
  {
    id: "custom-glass-card",
    category: "custom",
    label: { ru: "Стеклянная карточка", en: "Glass card" },
    description: { ru: "HTML/CSS пресет для своего виджета", en: "HTML/CSS preset for a custom widget" },
    type: "custom",
    width: 280,
    height: 190,
    color: "#7aa2ff",
    code: {
      html: '<div class="card"><span class="eyebrow">INFINITY OS</span><strong>Make it yours</strong><p>Declarative HTML + CSS, rendered in a scoped shadow root.</p></div>',
      css:
        ".card{display:flex;flex-direction:column;gap:6px;padding:14px;height:100%;box-sizing:border-box;border-radius:14px;background:linear-gradient(145deg,rgba(122,162,255,.22),rgba(181,140,255,.08));border:1px solid rgba(255,255,255,.16)}.eyebrow{font-size:9px;letter-spacing:.18em;color:#9db4ff}strong{font-size:17px;letter-spacing:-.02em}p{margin:0;font-size:11px;line-height:1.45;color:#b8c2d8}",
      js: "",
      python: "",
    },
  },
  {
    id: "custom-stat",
    category: "custom",
    label: { ru: "Статистика", en: "Stat tile" },
    description: { ru: "Большая цифра и подпись", en: "A big number and a caption" },
    type: "custom",
    width: 220,
    height: 150,
    color: "#7ce3b0",
    code: {
      html: '<div class="stat"><span class="value">98%</span><span class="label">focus</span></div>',
      css:
        ".stat{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:14px;background:rgba(124,227,176,.08)}.value{font-size:34px;font-weight:700;color:#7ce3b0;letter-spacing:-.04em}.label{font-size:10px;text-transform:uppercase;letter-spacing:.16em;color:#aab4c8}",
      js: "",
      python: "",
    },
  },
];

export const widgetCategoryOf = (type: WidgetType): WidgetCategoryId => {
  switch (type) {
    case "clock":
    case "date":
    case "calendar":
    case "worldclock":
    case "countdown":
    case "stopwatch":
    case "timer":
      return "time";
    case "system":
    case "battery":
    case "network":
    case "volume":
    case "disk":
    case "processes":
    case "sysinfo":
      return "system";
    case "notes":
    case "todo":
    case "clipboard":
    case "calculator":
    case "shortcuts":
      return "productivity";
    case "weather":
    case "news":
    case "quote":
    case "media":
    case "launcher":
    case "rss":
      return "info";
    case "custom":
    case "python":
      return "custom";
  }
};


export const widgetIconName = (type: WidgetType): string => {
  switch (type) {
    case "clock":
    case "worldclock":
    case "timer":
      return "clock";
    case "date":
    case "calendar":
      return "calendar";
    case "system":
    case "processes":
    case "disk":
      return "monitor";
    case "battery":
      return "battery";
    case "network":
      return "wifi";
    case "volume":
    case "media":
      return "volume";
    case "weather":
      return "sun";
    case "notes":
    case "todo":
      return "folder";
    case "clipboard":
      return "layers";
    case "launcher":
    case "shortcuts":
      return "apps";
    case "sysinfo":
      return "info";
    case "countdown":
      return "clock";
    case "stopwatch":
      return "clock";
    case "calculator":
      return "calculator";
    case "news":
    case "rss":
      return "globe";
    case "quote":
      return "info";
    case "custom":
      return "settings";
    case "python":
      return "terminal";
  }
};

const QUOTES: readonly { text: string; author: string }[] = [
  { text: "Make it simple, but significant.", author: "Don Draper" },
  { text: "The best interface is no interface.", author: "Golden Krishna" },
  { text: "Simplicity is the soul of efficiency.", author: "Austin Freeman" },
  { text: "Design is intelligence made visible.", author: "Alina Wheeler" },
  { text: "Less, but better.", author: "Dieter Rams" },
  { text: "The details are not the details. They make the design.", author: "Charles Eames" },
  { text: "Good design is as little design as possible.", author: "Dieter Rams" },
];

const EXPANDABLE_WIDGETS = new Set<WidgetType>([
  "system",
  "weather",
  "network",
  "battery",
  "disk",
  "processes",
  "sysinfo",
  "media",
  "calendar",
]);

const EXPANDED_SIZE: Partial<Record<WidgetType, { width: number; height: number }>> = {
  system: { width: 380, height: 380 },
  weather: { width: 410, height: 460 },
  network: { width: 340, height: 270 },
  battery: { width: 320, height: 230 },
  disk: { width: 360, height: 290 },
  processes: { width: 400, height: 360 },
  sysinfo: { width: 360, height: 300 },
  media: { width: 380, height: 280 },
  calendar: { width: 320, height: 310 },
};

/**
 * Custom widgets are declarative. Scripts never run on the desktop, and
 * inline event handlers are removed before HTML reaches the shadow root.
 * JavaScript stays in the builder's sandboxed preview only.
 */
const sanitiseCustomHtml = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<script\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|src)\s*=\s*("|')?\s*javascript:[^"'\s>]*/gi, "");

const weatherCode = (code: number): string => {
  if (code === 0) return "\u2600";
  if (code <= 3) return "\u2601";
  if (code <= 48) return "\ud83c\udf2b";
  if (code <= 67) return "\ud83c\udf27";
  if (code <= 77) return "\u2744";
  if (code <= 82) return "\ud83c\udf26";
  if (code <= 86) return "\ud83c\udf28";
  return "\u26c8";
};

const weatherVisual = (
  code: number,
  isDay: boolean,
  ru: boolean,
): { icon: string; label: string } => {
  if (code === 0) return { icon: isDay ? "sun" : "moon", label: ru ? "Ясно" : "Clear" };
  if (code === 1) return { icon: isDay ? "sun" : "moon", label: ru ? "Преимущественно ясно" : "Mainly clear" };
  if (code === 2) return { icon: "cloud", label: ru ? "Переменная облачность" : "Partly cloudy" };
  if (code === 3) return { icon: "cloud", label: ru ? "Пасмурно" : "Overcast" };
  if (code === 45 || code === 48) return { icon: "cloud", label: ru ? "Туман" : "Fog" };
  if (code >= 51 && code <= 57) return { icon: "rain", label: ru ? "Морось" : "Drizzle" };
  if (code >= 61 && code <= 67) return { icon: "rain", label: ru ? "Дождь" : "Rain" };
  if (code >= 71 && code <= 77) return { icon: "snow", label: ru ? "Снег" : "Snow" };
  if (code >= 80 && code <= 82) return { icon: "rain", label: ru ? "Ливень" : "Showers" };
  if (code >= 85 && code <= 86) return { icon: "snow", label: ru ? "Снегопад" : "Snow showers" };
  return { icon: "storm", label: ru ? "Гроза" : "Thunderstorm" };
};

const windDirection = (degrees: number, ru: boolean): string => {
  const dirs = ru
    ? ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"]
    : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const index = Math.round(((Number.isFinite(degrees) ? degrees : 0) % 360) / 45) % 8;
  return dirs[index] ?? "";
};


type MonitorPanel = {
  timestamp?: number;
  process_count?: number;
  cpu?: {
    percent?: number;
    cores?: number;
    load?: number[];
    per_core?: { name?: string; percent?: number }[];
  };
  memory?: {
    total?: number;
    used?: number;
    available?: number;
    free?: number;
    cached?: number;
    buffers?: number;
    percent?: number;
  };
  swap?: { total?: number; used?: number; percent?: number };
  uptime?: number;
  network?: { rx_rate?: number; tx_rate?: number; rx_bytes?: number; tx_bytes?: number };
  network_ssid?: string;
  network_name?: string;
  processes?: { pid?: number; name?: string; cpu?: number; rss?: number }[];
  audio?: { ok?: boolean; volume?: number; muted?: boolean };
  media?: {
    active?: boolean;
    playing?: boolean;
    title?: string;
    artist?: string;
    album?: string;
    art?: string;
    player?: string;
    position?: number;
    duration?: number;
  };
  battery?: { present?: boolean; percent?: number; charging?: boolean };
  brightness?: { present?: boolean; percent?: number };
};

export class WidgetManager {
  private readonly domicile: DomicileLike;
  private readonly settings: SettingsStore;
  private readonly i18n: I18n;
  private readonly layer: HTMLElement;
  private readonly appNames: () => readonly { key: string; name: string; command: readonly string[] }[];
  private readonly onSave: () => void;
  private readonly onOpenSettings: () => void;
  private readonly onOpenTaskManager: () => void;
  private readonly timers: number[] = [];
  private readonly cleanups: (() => void)[] = [];
  private stopwatchStarted = 0;
  private stopwatchElapsed = 0;
  private monitorCache: { at: number; value: MonitorPanel | undefined } | null = null;
  private monitorPaths: { panel: string[]; full: string[] } | null = null;
  private monitorPathsPromise: Promise<{ panel: string[]; full: string[] }> | null = null;

  constructor(options: Options) {
    this.domicile = options.domicile;
    this.settings = options.settings;
    this.i18n = options.i18n;
    this.layer = options.layer;
    this.appNames = options.appNames;
    this.onSave = options.onSave;
    this.onOpenSettings = options.onOpenSettings;
    this.onOpenTaskManager = options.onOpenTaskManager ?? (() => undefined);
    this.layer.classList.add("widget-layer");
  }

  private lastSignature = "";

  private signature(): string {
    const settings = this.settings.get();
    return JSON.stringify({
      widgets: settings.widgets,
      calendarEvents: settings.calendarEvents,
      shortcuts: settings.shortcuts,
      language: settings.language,
    });
  }

  /** Re-render only when something a widget actually reads has changed. */
  refresh(): void {
    if (this.signature() === this.lastSignature) return;
    this.render();
  }

  destroy(): void {
    for (const timer of this.timers) window.clearInterval(timer);
    this.timers.length = 0;
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    replace(this.layer);
  }

  render(): void {
    this.lastSignature = this.signature();
    for (const timer of this.timers) window.clearInterval(timer);
    this.timers.length = 0;
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    replace(this.layer);
    for (const widget of this.settings.get().widgets) {
      this.layer.append(this.makeWidget(widget));
    }
  }

  private save(): void {
    this.onSave();
  }

  private toggleExpanded(widget: WidgetInstance): void {
    const expand = widget.expanded !== true;
    const target = EXPANDED_SIZE[widget.type] ?? { width: 320, height: 260 };
    this.settings.set({
      widgets: this.settings.get().widgets.map((item) => {
        if (item.id !== widget.id) return item;
        if (expand) {
          return {
            ...item,
            expanded: true,
            compactWidth: item.compactWidth ?? item.width,
            compactHeight: item.compactHeight ?? item.height,
            width: Math.max(item.width, target.width),
            height: Math.max(item.height, target.height),
          };
        }
        return {
          ...item,
          expanded: false,
          width: item.compactWidth ?? item.width,
          height: item.compactHeight ?? item.height,
          compactWidth: undefined,
          compactHeight: undefined,
        };
      }),
    });
    this.render();
  }

  private makeWidget(widget: WidgetInstance): HTMLElement {
    const element = h("div", {
      class: `widget widget-${widget.type} ${widget.expanded === true ? "expanded" : ""}`.trim(),
      dataset: { widgetId: widget.id },
      style: {
        left: `${widget.x}px`,
        top: `${widget.y}px`,
        width: `${widget.width}px`,
        height: `${widget.height}px`,
        "--widget-radius": `${widget.radius ?? 18}px`,
        ...(widget.color === undefined ? {} : { "--widget-accent": widget.color }),
        ...(widget.opacity === undefined ? {} : { opacity: String(widget.opacity) }),
      } as unknown as Partial<CSSStyleDeclaration>,
    });
    const edit = h(
      "button",
      {
        class: "widget-btn",
        attrs: { title: this.i18n.t("custom.tab.widgets") },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        on: { click: () => this.onOpenSettings() },
      },
    );
    const close = h(
      "button",
      {
        class: "widget-btn close",
        attrs: { title: this.i18n.t("custom.ruleRemove") },
        html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        on: {
          click: () => {
            this.settings.set({
              widgets: this.settings.get().widgets.filter((item) => item.id !== widget.id),
            });
            removeWidgetCode(widget.id);
            this.render();
          },
        },
      },
    );
    const expand = EXPANDABLE_WIDGETS.has(widget.type)
      ? h(
          "button",
          {
            class: `widget-btn widget-expand ${widget.expanded === true ? "active" : ""}`.trim(),
            attrs: {
              title:
                this.i18n.language === "ru"
                  ? widget.expanded === true ? "Свернуть виджет" : "Развернуть виджет"
                  : widget.expanded === true ? "Collapse widget" : "Expand widget",
              "aria-expanded": widget.expanded === true ? "true" : "false",
            },
            on: { click: () => this.toggleExpanded(widget) },
          },
          icon(widget.expanded === true ? "chevronUp" : "chevronDown", 12),
        )
      : null;
    const header = h(
      "div",
      { class: "widget-head" },
      h("span", { class: "widget-grip" }, icon("grid", 13)),
      h("span", { class: "widget-head-icon" }, icon(widgetIconName(widget.type), 14)),
      h("b", { text: widget.title ?? this.i18n.t(widgetLabelKey(widget.type)) }),
      h("span", { class: "widget-spacer" }),
      expand,
      edit,
      close,
    );
    const body = h("div", { class: "widget-body" });
    const resize = h("span", { class: "widget-resize", attrs: { title: "Resize" } });
    element.append(header, body, resize);
    this.fill(body, widget);
    header.addEventListener("pointerdown", (event) => {
      if ((event.target as Element).closest("button") !== null) return;
      this.startMove(event, widget, element);
    });
    resize.addEventListener("pointerdown", (event) => this.startResize(event, widget, element));
    return element;
  }

  private startMove(event: PointerEvent, widget: WidgetInstance, element: HTMLElement): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = widget.x;
    const originY = widget.y;
    element.classList.add("dragging");
    const move = (moved: PointerEvent): void => {
      widget.x = clamp(originX + moved.clientX - startX, 0, globalThis.innerWidth - 80);
      widget.y = clamp(originY + moved.clientY - startY, 0, globalThis.innerHeight - 60);
      element.style.left = `${widget.x}px`;
      element.style.top = `${widget.y}px`;
    };
    let finished = false;
    const cleanup = (): void => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      globalThis.removeEventListener("blur", cancel);
      element.classList.remove("dragging");
    };
    const cancel = (): void => {
      if (finished) return;
      finished = true;
      cleanup();
    };
    const up = (): void => {
      if (finished) return;
      finished = true;
      cleanup();
      this.save();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    globalThis.addEventListener("blur", cancel);
  }

  private startResize(event: PointerEvent, widget: WidgetInstance, element: HTMLElement): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const width = widget.width;
    const height = widget.height;
    element.classList.add("resizing");
    const move = (moved: PointerEvent): void => {
      widget.width = clamp(width + moved.clientX - startX, 140, 1200);
      widget.height = clamp(height + moved.clientY - startY, 80, 900);
      element.style.width = `${widget.width}px`;
      element.style.height = `${widget.height}px`;
    };
    let finished = false;
    const cleanup = (): void => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      globalThis.removeEventListener("blur", cancel);
      element.classList.remove("resizing");
    };
    const cancel = (): void => {
      if (finished) return;
      finished = true;
      cleanup();
    };
    const up = (): void => {
      if (finished) return;
      finished = true;
      cleanup();
      this.save();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    globalThis.addEventListener("blur", cancel);
  }

  private fill(body: HTMLElement, widget: WidgetInstance): void {
    switch (widget.type) {
      case "clock":
        this.liveClock(body, widget, false);
        break;
      case "date":
        this.liveDate(body);
        break;
      case "worldclock":
        this.liveWorldClock(body, widget);
        break;
      case "calendar":
        this.calendar(body);
        break;
      case "system":
        this.system(body, widget);
        break;
      case "battery":
        this.battery(body, widget);
        break;
      case "network":
        this.network(body, widget);
        break;
      case "volume":
        this.volume(body);
        break;
      case "weather":
        this.weather(body, widget);
        break;
      case "notes":
        this.notes(body, widget, false);
        break;
      case "todo":
        this.notes(body, widget, true);
        break;
      case "media":
        this.media(body, widget);
        break;
      case "clipboard":
        this.clipboard(body);
        break;
      case "launcher":
        this.launcher(body);
        break;
      case "sysinfo":
        this.sysinfo(body, widget);
        break;
      case "countdown":
        this.countdown(body, widget);
        break;
      case "stopwatch":
        this.stopwatch(body);
        break;
      case "timer":
        this.timer(body, widget);
        break;
      case "calculator":
        this.calculator(body);
        break;
      case "news":
        this.news(body);
        break;
      case "rss":
        this.rss(body, widget);
        break;
      case "quote":
        this.quote(body);
        break;
      case "disk":
        this.disk(body, widget);
        break;
      case "processes":
        this.processes(body, widget);
        break;
      case "shortcuts":
        this.shortcuts(body);
        break;
      case "custom":
        this.custom(body, widget);
        break;
      case "python":
        this.python(body, widget);
        break;
    }
  }

  private custom(body: HTMLElement, widget: WidgetInstance): void {
    const code = readWidgetCode(widget.id);
    const sourceHtml = code.html.trim() === "" ? widget.text ?? "" : code.html;
    if (widget.scriptEnabled === true && code.js.trim() !== "") {
      const frame = h("iframe", {
        class: "widget-custom-frame",
        attrs: {
          sandbox: "allow-scripts",
          title: widget.title ?? this.i18n.t(widgetLabelKey(widget.type)),
        },
      }) as HTMLIFrameElement;
      const html = sourceHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
      const js = code.js.replace(/<\/script/gi, "<\\/script");
      frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; connect-src https: http:; script-src 'unsafe-inline'"><style>html,body{margin:0;width:100%;height:100%;box-sizing:border-box;background:transparent;color:var(--text,#e9edf8);font-family:var(--font,"Inter",system-ui,sans-serif);font-size:12px;overflow:hidden}*,*::before,*::after{box-sizing:border-box}${code.css}</style></head><body>${html}<script>${js}<\/script></body></html>`;
      body.append(frame);
      return;
    }
    const html = sanitiseCustomHtml(sourceHtml);
    if (code.css.trim() === "" && code.html.trim() === "") {
      // Preserve pre-builder custom widgets that stored raw HTML in `text`.
      body.innerHTML = html;
      return;
    }
    const host = h("div", { class: "widget-custom-host" });
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `:host{display:block;height:100%;color:var(--text,#e9edf8);font-family:var(--font,"Inter",sans-serif);font-size:12px;}${code.css}`;
    const content = document.createElement("div");
    content.className = "widget-custom-content";
    content.innerHTML = html;
    shadow.append(style, content);
    body.append(host);
  }

  private python(body: HTMLElement, widget: WidgetInstance): void {
    const output = h("pre", { class: "widget-pre", text: "" });
    const run = h("button", {
      class: "text-button",
      text: "Run Python",
      on: {
        click: () => {
          output.textContent = "Running…";
          void this.run(["python3", "-c", widget.text ?? "print('hello')"]).then((text) => {
            output.textContent = text.trim() || "(no output)";
          });
        },
      },
    });
    body.append(
      h("div", { class: "settings-note", text: "Runs with your user privileges. Only run code you trust." }),
      run,
      output,
    );
  }

  private run(argv: string[]): Promise<string> {
    return this.domicile.processes.run(argv).then((result) => {
      const ran = resultOr<{ stdout?: string }>(result, {});
      return typeof ran.stdout === "string" ? ran.stdout : "";
    }).catch(() => "");
  }

  private read(path: string): Promise<string> {
    return this.domicile.files.readText(path).then((result) => resultOr<string>(result, "")).catch(() => "");
  }

  /**
   * Panel samples come from the long-lived Rust monitor. Reading its JSON via
   * the files API avoids spawning a subprocess for every widget refresh.
   */
  private monitorPathList(kind: "panel" | "full"): Promise<string[]> {
    if (this.monitorPaths !== null) return Promise.resolve(this.monitorPaths[kind]);
    this.monitorPathsPromise ??= resolveMonitorUid((argv) => this.run(argv)).then(
      (uid) => monitorPathsForUid(uid),
    );
    return this.monitorPathsPromise.then((paths) => {
      this.monitorPaths = paths;
      return paths[kind];
    });
  }

  private async monitorPanel(force = false): Promise<MonitorPanel | undefined> {
    const now = Date.now();
    if (!force && this.monitorCache !== null && now - this.monitorCache.at < 1200) {
      return this.monitorCache.value;
    }
    let value: MonitorPanel | undefined;
    for (const path of await this.monitorPathList("panel")) {
      const raw = await this.read(path);
      if (raw.trim() === "") continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const panel = parsed as MonitorPanel;
        if (typeof panel.timestamp !== "number") continue;
        if (now / 1000 - panel.timestamp > 20) continue;
        value = panel;
        break;
      } catch {
        // Try the fallback path.
      }
    }
    this.monitorCache = { at: now, value };
    return value;
  }

  /** The panel file is small and lacks CPU/RAM; read the full monitor when needed. */
  private async monitorFull(force = false): Promise<MonitorPanel | undefined> {
    const panel = await this.monitorPanel(force);
    if (panel?.cpu?.percent !== undefined && panel.memory?.percent !== undefined) {
      return panel;
    }
    for (const path of await this.monitorPathList("full")) {
      const raw = await this.read(path);
      if (raw.trim() === "") continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const full = parsed as MonitorPanel;
        if (typeof full.timestamp !== "number") continue;
        if (Date.now() / 1000 - full.timestamp > 20) continue;
        if (full.cpu?.percent === undefined || full.memory?.percent === undefined) continue;
        this.monitorCache = { at: Date.now(), value: full };
        return full;
      } catch {
        // Try the next monitor path.
      }
    }
    return panel;
  }

  private every(ms: number, fn: () => void): void {
    fn();
    this.timers.push(window.setInterval(fn, ms));
  }

  private liveClock(body: HTMLElement, widget: WidgetInstance, dateOnly: boolean): void {
    const time = h("div", { class: "widget-clock" });
    const date = h("div", { class: "widget-sub" });
    replace(body, dateOnly ? date : time, dateOnly ? null : date);
    const update = (): void => {
      const now = new Date();
      time.textContent = now.toLocaleTimeString(this.i18n.language === "ru" ? "ru-RU" : "en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: widget.value === "seconds" ? "2-digit" : undefined,
      });
      date.textContent = now.toLocaleDateString(this.i18n.language === "ru" ? "ru-RU" : "en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
    };
    this.every(1000, update);
  }

  private liveDate(body: HTMLElement): void {
    const day = h("div", { class: "widget-date-day" });
    const weekday = h("div", { class: "widget-date-weekday" });
    const meta = h("div", { class: "widget-sub" });
    replace(body, day, weekday, meta);
    const update = (): void => {
      const now = new Date();
      const locale = this.i18n.language === "ru" ? "ru-RU" : "en-GB";
      day.textContent = now.toLocaleDateString(locale, { day: "numeric" });
      weekday.textContent = now.toLocaleDateString(locale, { weekday: "long" });
      const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const events = this.settings
        .get()
        .calendarEvents.filter((event) => event.date === iso)
        .slice(0, 3)
        .map((event) => event.title);
      meta.textContent =
        events.length > 0
          ? events.join(" · ")
          : now.toLocaleDateString(locale, { month: "long", year: "numeric" });
    };
    this.every(30_000, update);
  }

  private liveWorldClock(body: HTMLElement, widget: WidgetInstance): void {
    const zones = (widget.value ?? "UTC")
      .split(",")
      .map((zone) => zone.trim())
      .filter((zone) => zone !== "")
      .slice(0, 4);
    if (zones.length === 0) zones.push("UTC");
    const labels = zones.map((zone) =>
      h(
        "span",
        { class: "widget-world-label", text: zone.split("/").pop()?.replace(/_/g, " ") ?? zone },
      ),
    );
    const times = zones.map(() => h("b", { class: "widget-world-time" }));
    const rows = zones.map((_, index) =>
      h("div", { class: "widget-world-row" }, labels[index], times[index]),
    );
    replace(body, h("div", { class: "widget-world" }, ...rows));
    const update = (): void => {
      zones.forEach((zone, index) => {
        const target = times[index];
        if (target === undefined) return;
        try {
          target.textContent = new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: zone,
          }).format(new Date());
        } catch {
          target.textContent = "--:--";
          const label = labels[index];
          if (label !== undefined) label.textContent = "UTC";
        }
      });
    };
    this.every(1000, update);
  }

  private calendar(body: HTMLElement): void {
    const now = new Date();
    const todayIso = this.isoDate(now);
    let month = new Date(now.getFullYear(), now.getMonth(), 1);
    const label = h("div", { class: "widget-calendar-label" });
    const grid = h("div", { class: "widget-calendar" });
    const weekdays = h("div", { class: "widget-calendar-week" });
    const prev = h("button", { class: "widget-calendar-nav", attrs: { type: "button", title: "Previous month" }, text: "‹" });
    const next = h("button", { class: "widget-calendar-nav", attrs: { type: "button", title: "Next month" }, text: "›" });
    const locale = this.i18n.language === "ru" ? "ru-RU" : "en-GB";
    const draw = (): void => {
      label.textContent = month.toLocaleDateString(locale, { month: "long", year: "numeric" });
      const firstWeekday = (month.getDay() + 6) % 7;
      const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const events = new Map<string, string[]>();
      for (const event of this.settings.get().calendarEvents) {
        const list = events.get(event.date) ?? [];
        list.push(event.title);
        events.set(event.date, list);
      }
      replace(
        weekdays,
        ...Array.from({ length: 7 }, (_, index) => {
          const date = new Date(2024, 0, 1 + index);
          return h("span", { text: date.toLocaleDateString(locale, { weekday: "narrow" }) });
        }),
      );
      const cells: HTMLElement[] = [];
      for (let index = 0; index < firstWeekday; index += 1) {
        cells.push(h("span", { class: "widget-calendar-pad" }));
      }
      for (let day = 1; day <= days; day += 1) {
        const iso = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const titles = events.get(iso) ?? [];
        const classes = [
          iso === todayIso ? "today" : "",
          titles.length > 0 ? "has-event" : "",
        ].filter(Boolean).join(" ");
        const cell = h(
          "span",
          { class: classes, attrs: titles.length > 0 ? { title: titles.join(" · ") } : {} },
          h("i", { text: String(day) }),
        );
        if (titles.length > 0) cell.append(h("em", { class: "widget-calendar-dot" }));
        cells.push(cell);
      }
      replace(grid, ...cells);
    };
    prev.addEventListener("click", () => {
      month = new Date(month.getFullYear(), month.getMonth() - 1, 1);
      draw();
    });
    next.addEventListener("click", () => {
      month = new Date(month.getFullYear(), month.getMonth() + 1, 1);
      draw();
    });
    draw();
    body.append(
      h("div", { class: "widget-calendar-head" }, prev, label, next),
      weekdays,
      grid,
    );
  }

  private isoDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  private async system(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const ru = this.i18n.language === "ru";
    const cpu = h("div", { class: "widget-metric" });
    const mem = h("div", { class: "widget-metric" });
    const meta = h("div", { class: "widget-system-meta" });
    const details = h("div", { class: "widget-system-details" });
    const cores = h("div", { class: "widget-cores" });
    const processes = h("div", { class: "widget-process-list widget-system-processes" });
    const actions = h("div", { class: "widget-actions" });
    body.append(cpu, mem, meta, details, cores, processes, actions);
    if (widget.expanded === true) {
      actions.append(
        h("button", {
          class: "text-button",
          text: ru ? "Открыть монитор" : "Open monitor",
          on: { click: () => this.onOpenTaskManager() },
        }),
      );
    }
    let lastIdle = 0;
    let lastTotal = 0;
    const update = async (): Promise<void> => {
      const panel = await this.monitorFull();
      let percent = panel?.cpu?.percent;
      let usedPercent = panel?.memory?.percent;
      let usedKb = panel?.memory?.used;
      let totalKb = panel?.memory?.total;
      let availableKb = panel?.memory?.available;
      const swapUsed = panel?.swap?.used;
      const swapTotal = panel?.swap?.total;
      let load = (panel?.cpu?.load ?? []).map((value) => Number(value).toFixed(2));
      let uptimeSeconds = panel?.uptime;
      const processCount = panel?.process_count;
      const perCore = panel?.cpu?.per_core ?? [];
      if (percent === undefined || usedPercent === undefined) {
        const [stat, meminfo, loadavg, uptime] = await Promise.all([
          this.read("/proc/stat"),
          this.read("/proc/meminfo"),
          this.read("/proc/loadavg"),
          this.read("/proc/uptime"),
        ]);
        const line = stat.split("\n")[0] ?? "";
        const values = line.split(/\s+/).slice(1).map(Number);
        const idle = (values[3] ?? 0) + (values[4] ?? 0);
        const total = values.reduce((sum, value) => sum + value, 0);
        percent =
          total > lastTotal && lastTotal > 0
            ? clamp(Math.round(100 - ((idle - lastIdle) / (total - lastTotal)) * 100), 0, 100)
            : 0;
        lastIdle = idle;
        lastTotal = total;
        totalKb = Number(/MemTotal:\s+(\d+)/.exec(meminfo)?.[1] ?? 0);
        availableKb = Number(/MemAvailable:\s+(\d+)/.exec(meminfo)?.[1] ?? 0);
        usedKb = Math.max(0, totalKb - availableKb);
        usedPercent = totalKb > 0 ? Math.round((usedKb / totalKb) * 100) : 0;
        load = loadavg.trim().split(/\s+/).slice(0, 3);
        uptimeSeconds = Number(uptime.trim().split(/\s+/)[0] ?? 0);
      }
      percent = clamp(Math.round(percent ?? 0), 0, 100);
      usedPercent = clamp(Math.round(usedPercent ?? 0), 0, 100);
      const usedGb = this.formatKb(usedKb ?? 0);
      const totalGb = this.formatKb(totalKb ?? 0);
      replace(
        cpu,
        h("span", { text: "CPU" }),
        h("b", { text: `${percent}%` }),
        this.bar(percent),
      );
      replace(
        mem,
        h("span", { text: "RAM" }),
        h("b", { text: `${usedPercent}%` }),
        this.bar(usedPercent),
      );
      const up = this.formatUptime(uptimeSeconds ?? 0);
      replace(
        meta,
        h("span", { text: `${usedGb} / ${totalGb}` }),
        h("span", { text: load.length > 0 ? `load ${load.join(" ")}` : "" }),
        h("span", { text: processCount === undefined ? "" : `${processCount} ${ru ? "проц." : "procs"}` }),
        h("span", { text: `up ${up}` }),
      );
      if (widget.expanded !== true) {
        replace(details);
        replace(cores);
        replace(processes);
        return;
      }
      const swap =
        swapTotal !== undefined && swapTotal > 0
          ? `${this.formatKb(swapUsed ?? 0)} / ${this.formatKb(swapTotal)}`
          : ru ? "нет" : "none";
      const net = panel?.network;
      replace(
        details,
        h("div", { class: "widget-detail-row" }, h("span", { text: ru ? "Память" : "Memory" }), h("b", { text: `${usedGb} / ${totalGb}` })),
        h("div", { class: "widget-detail-row" }, h("span", { text: ru ? "Доступно" : "Available" }), h("b", { text: this.formatKb(availableKb ?? 0) })),
        h("div", { class: "widget-detail-row" }, h("span", { text: "Swap" }), h("b", { text: swap })),
        h("div", { class: "widget-detail-row" }, h("span", { text: "Load 1/5/15" }), h("b", { text: load.length > 0 ? load.join(" / ") : "—" })),
        h("div", { class: "widget-detail-row" }, h("span", { text: ru ? "Сеть" : "Network" }), h("b", { text: net === undefined ? "—" : `↓ ${this.formatRate(net.rx_rate ?? 0)}  ↑ ${this.formatRate(net.tx_rate ?? 0)}` })),
        h("div", { class: "widget-detail-row" }, h("span", { text: ru ? "Процессов" : "Processes" }), h("b", { text: processCount === undefined ? "—" : String(processCount) })),
      );
      if (perCore.length > 0) {
        replace(
          cores,
          ...perCore.slice(0, 16).map((core) =>
            h(
              "div",
              { class: "widget-core" },
              h("span", { text: (core.name ?? "cpu").replace(/^cpu/, "") || "0" }),
              this.bar(clamp(Math.round(core.percent ?? 0), 0, 100)),
            ),
          ),
        );
      } else {
        replace(cores);
      }
      const top = (panel?.processes ?? [])
        .slice()
        .sort((first, second) => (second.cpu ?? 0) - (first.cpu ?? 0))
        .slice(0, 6);
      replace(
        processes,
        ...top.map((row) =>
          h(
            "div",
            { class: "widget-process" },
            h("span", { text: (row.name ?? "").slice(0, 28) }),
            h("b", { text: `${(row.cpu ?? 0).toFixed(1)}%` }),
            h("em", { text: `${((row.rss ?? 0) / 1024 / 1024).toFixed(0)} MB` }),
            this.bar(clamp(row.cpu ?? 0, 0, 100)),
          ),
        ),
      );
    };
    this.timers.push(window.setInterval(() => void update(), 2000));
    await update();
  }

  private formatKb(kb: number): string {
    if (!Number.isFinite(kb) || kb <= 0) return "—";
    if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1)} GB`;
    return `${Math.round(kb / 1024)} MB`;
  }

  private formatUptime(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  private formatRate(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B/s";
    if (bytes < 1024) return `${Math.round(bytes)} B/s`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB/s`;
  }

  private detailRows(
    container: HTMLElement,
    widget: WidgetInstance,
    rows: readonly (readonly [string, string])[],
  ): void {
    if (widget.expanded !== true) {
      replace(container);
      return;
    }
    replace(
      container,
      ...rows.map(([label, value]) =>
        h(
          "div",
          { class: "widget-detail-row" },
          h("span", { text: label }),
          h("b", { text: value }),
        ),
      ),
    );
  }

  private bar(percent: number): HTMLElement {
    return h("span", { class: "widget-bar" }, h("i", { style: { width: `${percent}%` } }));
  }

  private async battery(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    const barEl = h("div", { class: "widget-battery-bar" }, h("i"));
    const details = h("div", { class: "widget-battery-details" });
    body.append(value, sub, barEl, details);
    const ru = this.i18n.language === "ru";
    const apply = (percent: number, statusText: string): void => {
      value.textContent = Number.isFinite(percent) ? `${Math.round(percent)}%` : "—";
      const bar = barEl.firstElementChild as HTMLElement | null;
      if (bar !== null) {
        bar.style.width = `${Number.isFinite(percent) ? clamp(percent, 0, 100) : 0}%`;
        bar.style.background =
          percent <= 15 ? "#ff7185" : percent <= 35 ? "#ffbd6b" : "var(--widget-accent, var(--accent))";
      }
      sub.textContent =
        statusText === "charging"
          ? (ru ? "заряжается" : "charging")
          : statusText === "full"
            ? (ru ? "заряжена" : "full")
            : statusText === "not charging"
              ? (ru ? "не заряжается" : "not charging")
              : statusText === "discharging"
                ? (ru ? "от батареи" : "discharging")
                : (ru ? "батарея" : "battery");
      this.detailRows(details, widget, [
        [ru ? "Состояние" : "Status", sub.textContent ?? ""],
        [ru ? "Заряд" : "Charge", Number.isFinite(percent) ? `${Math.round(percent)}%` : "—"],
        [
          ru ? "Питание" : "Power",
          statusText === "charging" || statusText === "full"
            ? (ru ? "подключено" : "connected")
            : (ru ? "от батареи" : "on battery"),
        ],
      ]);
    };
    this.every(5000, () => {
      void this.monitorPanel().then(async (panel) => {
        if (panel?.battery?.present === true) {
          apply(panel.battery.percent ?? 0, panel.battery.charging === true ? "charging" : "discharging");
          return;
        }
        const [capacity, status] = await Promise.all([
          this.read("/sys/class/power_supply/BAT0/capacity"),
          this.read("/sys/class/power_supply/BAT0/status"),
        ]);
        apply(Number(capacity.trim()), status.trim().toLowerCase());
      });
    });
  }

  private async network(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    const rates = h("div", { class: "widget-net-rates" });
    const details = h("div", { class: "widget-network-details" });
    body.append(value, sub, rates, details);
    let lastRx = 0;
    let lastTx = 0;
    let lastAt = Date.now();
    const formatRate = (bytes: number): string => {
      if (bytes < 1024) return `${bytes} B/s`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB/s`;
      return `${(bytes / 1024 / 1024).toFixed(1)} MB/s`;
    };
    this.every(3000, () => {
      void this.monitorPanel().then(async (panel) => {
        if (panel?.network !== undefined && panel.network_name !== undefined) {
          const ssid = panel.network_ssid ?? "";
          const connection = panel.network_name;
          value.textContent = ssid !== "" ? ssid : connection !== "" ? connection : "Offline";
          const parts = [ssid !== "" ? "Wi-Fi" : "", connection !== "" && connection !== ssid ? connection : ""].filter(Boolean);
          sub.textContent =
            parts.length > 0
              ? parts.join(" · ")
              : (this.i18n.language === "ru" ? "нет подключения" : "no connection");
          replace(
            rates,
            h("span", { text: `↓ ${formatRate(panel.network.rx_rate ?? 0)}` }),
            h("span", { text: `↑ ${formatRate(panel.network.tx_rate ?? 0)}` }),
          );
          this.detailRows(details, widget, [
            ["Тип / Type", ssid !== "" ? "Wi-Fi" : connection !== "" ? "Ethernet" : "Offline"],
            ["Сеть / Network", connection !== "" ? connection : ssid !== "" ? ssid : "—"],
            ["Скачивание / Down", formatRate(panel.network.rx_rate ?? 0)],
            ["Отдача / Up", formatRate(panel.network.tx_rate ?? 0)],
          ]);
          return;
        }
        const [wifi, ip, netdev] = await Promise.all([
          this.run(["nmcli", "-t", "-f", "ACTIVE,SSID", "dev", "wifi"]),
          this.run(["sh", "-c", "ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1"]),
          this.read("/proc/net/dev"),
        ]);
        const line = wifi.split("\n").find((item) => item.startsWith("yes:"));
        const ssid = line === undefined ? "" : line.slice(4);
        const address = ip.trim();
        value.textContent = ssid !== "" ? ssid : address !== "" ? address : "Offline";
        const parts = [ssid === "" ? "" : "Wi-Fi", address].filter(Boolean);
        sub.textContent = parts.length > 0 ? parts.join(" · ") : (this.i18n.language === "ru" ? "нет подключения" : "no connection");
        let rx = 0;
        let tx = 0;
        for (const row of netdev.split("\n")) {
          const match = /^\s*(.+?):\s*(.+)$/.exec(row);
          if (match === null || match[1]?.trim() === "lo") continue;
          const fields = (match[2] ?? "").trim().split(/\s+/).map(Number);
          rx += fields[0] ?? 0;
          tx += fields[8] ?? 0;
        }
        const now = Date.now();
        const seconds = Math.max(0.5, (now - lastAt) / 1000);
        const down = lastRx === 0 ? 0 : Math.max(0, (rx - lastRx) / seconds);
        const up = lastTx === 0 ? 0 : Math.max(0, (tx - lastTx) / seconds);
        lastRx = rx;
        lastTx = tx;
        lastAt = now;
        replace(
          rates,
          h("span", { text: `↓ ${formatRate(down)}` }),
          h("span", { text: `↑ ${formatRate(up)}` }),
        );
        this.detailRows(details, widget, [
          ["Тип / Type", ssid !== "" ? "Wi-Fi" : address !== "" ? "Ethernet" : "Offline"],
          ["SSID", ssid !== "" ? ssid : "—"],
          ["IP", address !== "" ? address : "—"],
          ["Скачивание / Down", formatRate(down)],
          ["Отдача / Up", formatRate(up)],
        ]);
      });
    });
  }

  private async volume(body: HTMLElement): Promise<void> {
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    const barEl = h("div", { class: "widget-battery-bar" }, h("i"));
    const actions = h("div", { class: "widget-actions" });
    body.append(value, sub, barEl, actions);
    const apply = (percent: number, muted: boolean): void => {
      value.textContent = Number.isFinite(percent) ? `${percent}%` : "—";
      sub.textContent = muted
        ? (this.i18n.language === "ru" ? "выключен звук" : "muted")
        : (this.i18n.language === "ru" ? "звук" : "volume");
      const bar = barEl.firstElementChild as HTMLElement | null;
      if (bar !== null) bar.style.width = `${Number.isFinite(percent) ? clamp(percent, 0, 100) : 0}%`;
    };
    const refresh = async (): Promise<void> => {
      const panel = await this.monitorPanel();
      if (panel?.audio?.ok === true) {
        apply(Math.round(panel.audio.volume ?? 0), panel.audio.muted === true);
        return;
      }
      const [volume, mute] = await Promise.all([
        this.run(["pactl", "get-sink-volume", "@DEFAULT_SINK@"]),
        this.run(["pactl", "get-sink-mute", "@DEFAULT_SINK@"]),
      ]);
      apply(Number(/(\d+)%/.exec(volume)?.[1] ?? NaN), /yes/i.test(mute));
    };
    const change = (delta: number): void => {
      const current = Number(value.textContent?.replace("%", "") ?? 50);
      const next = clamp((Number.isFinite(current) ? current : 50) + delta, 0, 150);
      this.monitorCache = null;
      void this.run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", `${next}%`]).then(refresh);
    };
    actions.append(
      h("button", {
        class: "text-button",
        text: "−",
        attrs: { title: this.i18n.language === "ru" ? "Тише" : "Quieter" },
        on: { click: () => change(-5) },
      }),
      h("button", {
        class: "text-button",
        text: this.i18n.language === "ru" ? "Без звука" : "Mute",
        on: {
          click: () => {
            this.monitorCache = null;
            void this.run(["sh", "-c", "pactl get-sink-mute @DEFAULT_SINK@ | grep -qi yes && pactl set-sink-mute @DEFAULT_SINK@ 0 || pactl set-sink-mute @DEFAULT_SINK@ 1"]).then(refresh);
          },
        },
      }),
      h("button", {
        class: "text-button",
        text: "+",
        attrs: { title: this.i18n.language === "ru" ? "Громче" : "Louder" },
        on: { click: () => change(5) },
      }),
    );
    this.every(3000, () => void refresh());
  }

  private weather(body: HTMLElement, widget: WidgetInstance): void {
    const ru = this.i18n.language === "ru";
    const locale = ru ? "ru-RU" : "en-GB";
    const iconEl = h("span", { class: "widget-weather-icon" });
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    const hero = h(
      "div",
      { class: "widget-weather-hero" },
      iconEl,
      h("div", { class: "widget-weather-hero-copy" }, value, sub),
    );
    const details = h("div", { class: "widget-weather-details" });
    const hourly = h("div", { class: "widget-hourly" });
    const forecast = h("div", { class: "widget-forecast" });
    const updated = h("div", { class: "widget-weather-updated" });
    const actions = h("div", { class: "widget-actions" });
    body.append(hero, details, hourly, forecast, updated, actions);
    const [lat = "55.75", lon = "37.62"] = (widget.value ?? "55.75,37.62").split(",");
    const city = widget.city ?? (ru ? "Москва" : "Weather");
    const row = (iconName: string, label: string, text: string): HTMLElement =>
      h(
        "div",
        { class: "widget-weather-detail" },
        h("span", { class: "widget-weather-detail-icon" }, icon(iconName, 14)),
        h("span", { text: label }),
        h("b", { text }),
      );
    const setIcon = (target: HTMLElement, code: number, isDay: boolean, size: number): string => {
      const visual = weatherVisual(code, isDay, ru);
      replace(target, icon(visual.icon, size));
      return visual.label;
    };
    const render = (data: {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        is_day?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
        wind_gusts_10m?: number;
        pressure_msl?: number;
        cloud_cover?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        precipitation_probability?: number[];
        weather_code?: number[];
        is_day?: number[];
      };
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_sum?: number[];
        precipitation_probability_max?: number[];
        sunrise?: string[];
        sunset?: string[];
        uv_index_max?: number[];
        wind_speed_10m_max?: number[];
        wind_gusts_10m_max?: number[];
      };
    }): void => {
      const current = data.current ?? {};
      const code = current.weather_code ?? 0;
      const isDay = current.is_day !== 0;
      const label = setIcon(iconEl, code, isDay, 34);
      value.textContent = `${Math.round(current.temperature_2m ?? 0)}°`;
      sub.textContent = `${city} · ${label}`;
      const humidity = Math.round(current.relative_humidity_2m ?? 0);
      const wind = Math.round(current.wind_speed_10m ?? 0);
      const direction = windDirection(current.wind_direction_10m ?? 0, ru);
      const feels = Math.round(current.apparent_temperature ?? 0);
      if (widget.expanded !== true) {
        replace(
          details,
          h("span", { text: `${ru ? "Ощущается" : "Feels"} ${feels}°` }),
          h("span", { text: `💧 ${humidity}%` }),
          h("span", { text: `💨 ${wind} ${ru ? "км/ч" : "km/h"}` }),
        );
      }
      const daily = data.daily ?? {};
      const times = daily.time ?? [];
      const codes = daily.weather_code ?? [];
      const max = daily.temperature_2m_max ?? [];
      const min = daily.temperature_2m_min ?? [];
      const precip = daily.precipitation_probability_max ?? [];
      const count = widget.expanded === true ? 7 : 3;
      const days = times.slice(0, count).map((iso, index) => {
        const date = new Date(`${iso}T12:00:00`);
        return h(
          "div",
          { class: `widget-forecast-day ${widget.expanded === true ? "wide" : ""}`.trim() },
          h("span", {
            text: widget.expanded === true
              ? date.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
              : date.toLocaleDateString(locale, { weekday: "short" }),
          }),
          h("b", {}, icon(weatherVisual(codes[index] ?? 0, true, ru).icon, widget.expanded === true ? 17 : 15)),
          h("em", { text: `${Math.round(max[index] ?? 0)}° / ${Math.round(min[index] ?? 0)}°` }),
          h("small", { text: `☔ ${Math.round(precip[index] ?? 0)}%` }),
        );
      });
      replace(forecast, ...days);
      if (widget.expanded !== true) {
        replace(hourly);
        replace(updated);
        return;
      }
      const hourTimes = data.hourly?.time ?? [];
      const hourTemps = data.hourly?.temperature_2m ?? [];
      const hourCodes = data.hourly?.weather_code ?? [];
      const hourRain = data.hourly?.precipitation_probability ?? [];
      const hourDay = data.hourly?.is_day ?? [];
      const now = Date.now() - 3600 * 1000;
      let first = hourTimes.findIndex((iso) => new Date(iso).getTime() >= now);
      if (first < 0) first = 0;
      replace(
        hourly,
        ...hourTimes.slice(first, first + 12).map((iso, offset) =>
          h(
            "div",
            { class: "widget-hour" },
            h("span", { text: new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) }),
            icon(weatherVisual(hourCodes[first + offset] ?? 0, hourDay[first + offset] !== 0, ru).icon, 16),
            h("b", { text: `${Math.round(hourTemps[first + offset] ?? 0)}°` }),
            h("small", { text: `☔ ${Math.round(hourRain[first + offset] ?? 0)}%` }),
          ),
        ),
      );
      const sunrise = daily.sunrise?.[0];
      const sunset = daily.sunset?.[0];
      const uv = daily.uv_index_max?.[0];
      const maxWind = daily.wind_speed_10m_max?.[0];
      const time = (iso: string | undefined): string =>
        iso === undefined
          ? "—"
          : new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
      replace(
        details,
        h("div", { class: "widget-weather-details-grid" },
          row("thermometer", ru ? "Ощущается" : "Feels like", `${feels}°`),
          row("droplet", ru ? "Влажность" : "Humidity", `${humidity}%`),
          row("wind", ru ? "Ветер" : "Wind", `${wind} ${ru ? "км/ч" : "km/h"} ${direction}`),
          row("wind", ru ? "Порывы" : "Gusts", `${Math.round(current.wind_gusts_10m ?? 0)} ${ru ? "км/ч" : "km/h"}`),
          row("gauge", ru ? "Давление" : "Pressure", `${Math.round(current.pressure_msl ?? 0)} ${ru ? "гПа" : "hPa"}`),
          row("cloud", ru ? "Облачность" : "Cloud cover", `${Math.round(current.cloud_cover ?? 0)}%`),
          row("rain", ru ? "Осадки" : "Precipitation", `${(current.precipitation ?? 0).toFixed(1)} ${ru ? "мм" : "mm"}`),
          row("sun", ru ? "Восход" : "Sunrise", time(sunrise)),
          row("moon", ru ? "Закат" : "Sunset", time(sunset)),
          row("sun", "UV", `${Math.round(uv ?? 0)}`),
          row("wind", ru ? "Макс. ветер" : "Max wind", `${Math.round(maxWind ?? 0)} ${ru ? "км/ч" : "km/h"}`),
        ),
      );
      replace(
        updated,
        h("span", { text: `${ru ? "Обновлено" : "Updated"} ${new Date().toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}` }),
      );
    };
    const load = async (force = false): Promise<void> => {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat.trim())}` +
        `&longitude=${encodeURIComponent(lon.trim())}` +
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,cloud_cover" +
        "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max" +
        "&timezone=auto&forecast_days=7";
      replace(updated, h("span", { text: ru ? "Обновление…" : "Updating…" }));
      try {
        const response = await fetch(url, { cache: force ? "no-store" : "default" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        render(await response.json() as Parameters<typeof render>[0]);
        if (widget.expanded !== true) replace(updated);
      } catch {
        const text = await this.run([
          "curl",
          "-fsSL",
          "--max-time",
          "10",
          `https://wttr.in/${encodeURIComponent(city)}?format=%C+%t`,
        ]);
        const fallback = text.trim();
        if (fallback !== "") {
          value.textContent = fallback;
          sub.textContent = city;
          replace(details);
          replace(hourly);
          replace(forecast);
          replace(updated, h("span", { text: ru ? "wttr.in (резерв)" : "wttr.in (fallback)" }));
        } else {
          value.textContent = "—";
          sub.textContent = city;
          replace(details);
          replace(hourly);
          replace(forecast);
          replace(updated, h("span", { text: ru ? "Нет данных о погоде" : "No weather data" }));
        }
      }
    };
    actions.append(
      h("button", {
        class: "text-button",
        text: ru ? "Обновить" : "Refresh",
        on: { click: () => void load(true) },
      }),
    );
    this.timers.push(window.setInterval(() => void load(false), 15 * 60 * 1000));
    void load(true);
  }

  private notes(body: HTMLElement, widget: WidgetInstance, todo: boolean): void {
    if (todo) {
      this.todo(body, widget);
      return;
    }
    const area = h("textarea", {
      class: "widget-notes",
      attrs: { placeholder: this.i18n.language === "ru" ? "Заметка…" : "Notes…", spellcheck: "false" },
    }) as HTMLTextAreaElement;
    const footer = h("div", { class: "widget-notes-foot" });
    area.value = widget.text ?? "";
    let timer: number | undefined;
    const count = (): void => {
      const chars = area.value.length;
      footer.textContent = this.i18n.language === "ru" ? `${chars} символов` : `${chars} characters`;
    };
    const save = (): void => {
      const widgets = this.settings.get().widgets.map((item) =>
        item.id === widget.id ? { ...item, text: area.value } : item,
      );
      this.settings.set({ widgets });
      count();
    };
    area.addEventListener("input", () => {
      count();
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(save, 450);
    });
    area.addEventListener("change", save);
    count();
    body.append(area, footer);
  }

  private todo(body: HTMLElement, widget: WidgetInstance): void {
    const ru = this.i18n.language === "ru";
    let lines = (widget.text ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    if (lines.length === 0) lines = [];
    const list = h("div", { class: "widget-todo-list" });
    const input = h("input", {
      class: "widget-input widget-todo-add",
      attrs: {
        type: "text",
        placeholder: ru ? "Новая задача, Enter" : "New task, Enter",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const save = (): void => {
      const text = lines.join("\n");
      this.settings.set({
        widgets: this.settings.get().widgets.map((item) =>
          item.id === widget.id ? { ...item, text } : item,
        ),
      });
    };
    const draw = (): void => {
      const rows = lines.map((line, index) => {
        const match = /^\[( |x|X)\]\s*(.*)$/.exec(line);
        const checked = match?.[1]?.toLowerCase() === "x";
        const label = match?.[2] ?? line;
        const box = h("input", { class: "checkbox", attrs: { type: "checkbox" } }) as HTMLInputElement;
        box.checked = checked;
        box.addEventListener("change", () => {
          lines[index] = `[${box.checked ? "x" : " "}] ${label}`;
          save();
          draw();
        });
        const deleteButton = h("button", {
          class: "widget-todo-delete",
          attrs: { type: "button", title: ru ? "Удалить" : "Remove" },
          text: "×",
          on: {
            click: () => {
              lines.splice(index, 1);
              save();
              draw();
            },
          },
        });
        return h(
          "label",
          { class: `widget-todo-row ${checked ? "done" : ""}`.trim() },
          box,
          h("span", { text: label }),
          deleteButton,
        );
      });
      if (rows.length === 0) {
        rows.push(h("span", { class: "widget-sub", text: ru ? "Список пуст" : "Nothing to do" }));
      }
      replace(list, ...rows);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      const value = input.value.trim();
      if (value === "") return;
      lines.push(`[ ] ${value}`);
      input.value = "";
      save();
      draw();
    });
    draw();
    body.append(list, input);
  }

  private async media(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const value = h("div", { class: "widget-big widget-media-title" });
    const sub = h("div", { class: "widget-sub" });
    const art = h("div", { class: "widget-media-art" });
    const progress = h("div", { class: "widget-media-progress" }, h("i"));
    const details = h("div", { class: "widget-media-details" });
    const actions = h("div", { class: "widget-actions widget-media-actions" });
    body.append(value, sub, art, progress, details, actions);
    const update = async (): Promise<void> => {
      const panel = await this.monitorPanel();
      if (panel?.media !== undefined) {
        const media = panel.media;
        value.textContent =
          media.active === true && (media.title ?? "") !== ""
            ? media.title ?? ""
            : (this.i18n.language === "ru" ? "Ничего не играет" : "Nothing playing");
        sub.textContent = [
          media.artist ?? "",
          media.active === true ? (media.playing === true ? "▶" : "⏸") : "",
        ].filter(Boolean).join(" · ");
        if (widget.expanded === true) {
          if ((media.art ?? "") !== "") {
            replace(art, h("img", { attrs: { src: media.art ?? "", alt: "" } }));
          } else {
            replace(art, h("span", { class: "widget-media-art-empty" }, icon("volume", 22)));
          }
          const duration = media.duration ?? 0;
          const position = media.position ?? 0;
          const bar = progress.firstElementChild as HTMLElement | null;
          if (bar !== null) {
            bar.style.width = `${duration > 0 ? clamp((position / duration) * 100, 0, 100) : 0}%`;
          }
          replace(
            details,
            h("div", { class: "widget-detail-row" }, h("span", { text: this.i18n.language === "ru" ? "Альбом" : "Album" }), h("b", { text: media.album || "—" })),
            h("div", { class: "widget-detail-row" }, h("span", { text: this.i18n.language === "ru" ? "Плеер" : "Player" }), h("b", { text: media.player || "—" })),
            h("div", { class: "widget-detail-row" }, h("span", { text: this.i18n.language === "ru" ? "Позиция" : "Position" }), h("b", { text: `${this.clockTime(position)} / ${this.clockTime(duration)}` })),
          );
        } else {
          replace(art);
          replace(details);
        }
        return;
      }
      const [metadata, status] = await Promise.all([
        this.run(["playerctl", "metadata", "--format", "{{artist}}\n{{title}}"]),
        this.run(["playerctl", "status"]),
      ]);
      const [artist = "", title = ""] = metadata.trim().split("\n");
      const state = status.trim().toLowerCase();
      value.textContent = title || (this.i18n.language === "ru" ? "Ничего не играет" : "Nothing playing");
      sub.textContent = [artist, state === "playing" ? "▶" : state === "paused" ? "⏸" : ""].filter(Boolean).join(" · ");
      replace(art);
      replace(details);
    };
    const command = (name: string): void => {
      this.monitorCache = null;
      void this.run(["playerctl", name]).then(update);
    };
    actions.append(
      h("button", { class: "text-button", text: "⏮", attrs: { title: "Previous" }, on: { click: () => command("previous") } }),
      h("button", { class: "text-button", text: "⏯", attrs: { title: "Play / pause" }, on: { click: () => command("play-pause") } }),
      h("button", { class: "text-button", text: "⏭", attrs: { title: "Next" }, on: { click: () => command("next") } }),
    );
    this.every(4000, () => void update());
  }

  private clockTime(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${String(rest).padStart(2, "0")}`;
  }

  private clipboard(body: HTMLElement): void {
    const draw = (): void => {
      const entries = this.domicile.clipboard.entries ?? [];
      replace(
        body,
        ...(entries.length === 0
          ? [h("div", { class: "widget-sub", text: this.i18n.language === "ru" ? "Буфер пуст" : "Clipboard is empty" })]
          : entries.slice(0, 6).map((entry) =>
              h(
                "button",
                {
                  class: "widget-row widget-clip",
                  attrs: { type: "button", title: this.i18n.language === "ru" ? "Скопировать снова" : "Copy again" },
                  on: { click: () => this.domicile.clipboard.copy(entry.id) },
                },
                h("span", { text: entry.preview.slice(0, 110) }),
              ),
            )),
      );
    };
    draw();
    const cleanup = this.domicile.clipboard.on("change", draw);
    this.cleanups.push(cleanup);
  }

  private launcher(body: HTMLElement): void {
    const all = this.appNames();
    const search = h("input", {
      class: "widget-input widget-launcher-search",
      attrs: {
        type: "search",
        placeholder: this.i18n.language === "ru" ? "Найти приложение…" : "Find an app…",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const list = h("div", { class: "widget-launcher-list" });
    const draw = (): void => {
      const query = search.value.trim().toLowerCase();
      const apps = all
        .filter((app) => query === "" || app.name.toLowerCase().includes(query))
        .slice(0, 8);
      if (apps.length === 0) {
        replace(list, h("div", { class: "widget-sub", text: this.i18n.language === "ru" ? "Ничего не найдено" : "Nothing found" }));
        return;
      }
      replace(
        list,
        ...apps.map((app) =>
          h("button", {
            class: "widget-row widget-app",
            attrs: { type: "button" },
            text: app.name,
            on: {
              click: () => {
                try {
                  this.domicile.processes.launch(app.command);
                } catch {
                  // The command may be missing on this machine.
                }
              },
            },
          }),
        ),
      );
    };
    search.addEventListener("input", draw);
    draw();
    body.append(search, list);
  }

  private async sysinfo(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const ru = this.i18n.language === "ru";
    const list = h("div", { class: "widget-sysinfo" });
    body.append(list);
    void Promise.all([
      this.read("/proc/sys/kernel/hostname"),
      this.run(["uname", "-r"]),
      this.run(["uname", "-m"]),
      this.read("/proc/uptime"),
      this.read("/proc/meminfo"),
      this.read("/proc/cpuinfo"),
      this.run(["nproc"]),
    ]).then(([host, kernel, arch, uptime, meminfo, cpuinfo, cores]) => {
      const seconds = Number(uptime.trim().split(/\s+/)[0] ?? 0);
      const days = Math.floor(seconds / 86400);
      const hours = Math.floor((seconds % 86400) / 3600);
      const totalMem = Number(/MemTotal:\s+(\d+)/.exec(meminfo)?.[1] ?? 0);
      const swapTotal = Number(/SwapTotal:\s+(\d+)/.exec(meminfo)?.[1] ?? 0);
      const swapFree = Number(/SwapFree:\s+(\d+)/.exec(meminfo)?.[1] ?? 0);
      const model = /model name\s*:\s*(.*)/.exec(cpuinfo)?.[1]?.trim() ?? "";
      const rows: [string, string][] = [
        [ru ? "хост" : "host", host.trim() || "—"],
        ["kernel", kernel.trim() || "—"],
        [ru ? "архитектура" : "arch", arch.trim() || "—"],
        ["uptime", days > 0 ? `${days}d ${hours}h` : `${hours}h`],
        ["RAM", totalMem > 0 ? `${(totalMem / 1024 / 1024).toFixed(1)} GB` : "—"],
      ];
      if (widget.expanded === true) {
        rows.splice(
          2,
          0,
          ["CPU", model.slice(0, 42) || "—"],
          [ru ? "ядра" : "cores", cores.trim() || "—"],
          [
            "swap",
            swapTotal > 0
              ? `${((swapTotal - swapFree) / 1024 / 1024).toFixed(1)} / ${(swapTotal / 1024 / 1024).toFixed(1)} GB`
              : ru ? "нет" : "none",
          ],
        );
      }
      replace(
        list,
        ...rows.map(([label, value]) =>
          h(
            "div",
            { class: "widget-sysinfo-row" },
            h("span", { text: label }),
            h("code", { text: value }),
          ),
        ),
      );
    });
  }

  private countdown(body: HTMLElement, widget: WidgetInstance): void {
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    body.append(value, sub);
    const target = widget.value === undefined ? new Date() : new Date(widget.value);
    const ru = this.i18n.language === "ru";
    this.every(30_000, () => {
      const diff = target.getTime() - Date.now();
      if (Number.isNaN(diff)) {
        value.textContent = "—";
        sub.textContent = ru ? "укажите дату" : "set a date";
        return;
      }
      const future = diff >= 0;
      const abs = Math.abs(diff);
      const days = Math.floor(abs / 86400000);
      const hours = Math.floor((abs % 86400000) / 3600000);
      const minutes = Math.floor((abs % 3600000) / 60000);
      if (days > 0) value.textContent = `${days}${ru ? " дн." : "d"} ${hours}${ru ? " ч" : "h"}`;
      else if (hours > 0) value.textContent = `${hours}${ru ? " ч " : "h "}${minutes}${ru ? " мин" : "m"}`;
      else value.textContent = `${minutes}${ru ? " мин" : "m"}`;
      if (!future) value.classList.add("past");
      else value.classList.remove("past");
      sub.textContent = `${future ? (ru ? "до " : "until ") : (ru ? "прошло " : "since ")}${target.toLocaleDateString(ru ? "ru-RU" : "en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
    });
  }

  private stopwatch(body: HTMLElement): void {
    const value = h("div", { class: "widget-big" });
    const buttons = h("div", { class: "widget-actions" });
    const laps = h("div", { class: "widget-laps" });
    body.append(value, buttons, laps);
    const ru = this.i18n.language === "ru";
    let running = false;
    let started = 0;
    let elapsed = 0;
    let lastLap = 0;
    const lapList: number[] = [];
    const total = (): number => elapsed + (running ? Date.now() - started : 0);
    const format = (ms: number): string =>
      `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(Math.floor(ms / 100) % 10)}`;
    const drawLaps = (): void => {
      replace(
        laps,
        ...lapList.slice(-4).reverse().map((ms, index) =>
          h("div", { class: "widget-lap" }, h("span", { text: `#${lapList.length - index}` }), h("code", { text: format(ms) })),
        ),
      );
    };
    const update = (): void => {
      value.textContent = format(total());
    };
    this.timers.push(window.setInterval(update, 100));
    buttons.append(
      h("button", {
        class: "text-button",
        text: running ? (ru ? "Пауза" : "Pause") : (ru ? "Старт" : "Start"),
        on: {
          click: (event) => {
            if (running) elapsed += Date.now() - started;
            else started = Date.now();
            running = !running;
            const button = event.currentTarget as HTMLButtonElement | null;
            if (button !== null) button.textContent = running ? (ru ? "Пауза" : "Pause") : (ru ? "Старт" : "Start");
            update();
          },
        },
      }),
      h("button", {
        class: "text-button",
        text: ru ? "Круг" : "Lap",
        on: {
          click: () => {
            const now = total();
            lapList.push(now - lastLap);
            lastLap = now;
            drawLaps();
          },
        },
      }),
      h("button", {
        class: "text-button",
        text: ru ? "Сброс" : "Reset",
        on: {
          click: () => {
            running = false;
            elapsed = 0;
            lastLap = 0;
            lapList.length = 0;
            drawLaps();
            update();
          },
        },
      }),
    );
    update();
    void this.stopwatchElapsed;
    void this.stopwatchStarted;
  }

  private calculator(body: HTMLElement): void {
    const input = h("input", { class: "widget-input", attrs: { placeholder: "2 + 2" } }) as HTMLInputElement;
    const output = h("div", { class: "widget-big", text: "—" });
    const evaluate = (): void => {
      const result = calculateExpression(input.value);
      output.textContent = result ?? "—";
    };
    input.addEventListener("input", evaluate);
    body.append(input, output);
  }

  private news(body: HTMLElement): void {
    const list = h("div", { class: "widget-news" });
    const status = h("div", { class: "widget-sub", text: this.i18n.language === "ru" ? "Загрузка…" : "Loading…" });
    body.append(status, list);
    this.every(10 * 60 * 1000, () => {
      void fetch("https://hacker-news.firebaseio.com/v0/topstories.json")
        .then((response) => response.json())
        .then(async (ids: number[]) => {
          const items = await Promise.all(
            ids.slice(0, 5).map((id) =>
              fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
                .then((response) => response.json())
                .then((item: { title?: string; url?: string }) => item)
                .catch((): { title?: string; url?: string } => ({})),
            ),
          );
          status.textContent = this.i18n.language === "ru" ? "Hacker News" : "Hacker News";
          replace(
            list,
            ...items
              .filter((item) => (item.title ?? "") !== "")
              .map((item) =>
                h(
                  "button",
                  {
                    class: "widget-row widget-news-item",
                    attrs: { type: "button", title: item.url ?? "" },
                    on: {
                      click: () => {
                        if (item.url !== undefined) this.domicile.browser.open(item.url);
                      },
                    },
                  },
                  h("span", { text: item.title ?? "" }),
                ),
              ),
          );
        })
        .catch(() => {
          status.textContent = "Offline";
        });
    });
  }

  private rss(body: HTMLElement, widget: WidgetInstance): void {
    const ru = this.i18n.language === "ru";
    const url = (widget.value ?? "https://hnrss.org/frontpage").trim();
    const status = h("div", { class: "widget-sub", text: widget.city ?? url });
    const list = h("div", { class: "widget-rss" });
    const refresh = h("button", {
      class: "widget-rss-refresh",
      attrs: { type: "button", title: ru ? "Обновить ленту" : "Refresh feed" },
      text: "↻",
      on: { click: () => void load() },
    });
    body.append(h("div", { class: "widget-rss-head" }, status, refresh), list);
    const load = async (): Promise<void> => {
      status.textContent = ru ? "Загрузка…" : "Loading…";
      const xml = await this.run(["curl", "-fsSL", "--max-time", "15", "-H", "User-Agent: InfinityOS/1.0", url]);
      if (xml.trim() === "") {
        status.textContent = ru ? "Лента недоступна" : "Feed unavailable";
        replace(list);
        return;
      }
      try {
        const doc = new DOMParser().parseFromString(xml, "text/xml");
        const nodes = [
          ...Array.from(doc.querySelectorAll("item")),
          ...Array.from(doc.querySelectorAll("entry")),
        ].slice(0, 6);
        const items = nodes.map((node) => {
          const title = node.querySelector("title")?.textContent?.trim() ?? "";
          const linkNode = node.querySelector("link");
          const link = linkNode?.getAttribute("href") ?? linkNode?.textContent?.trim() ?? "";
          return { title, link };
        });
        status.textContent = widget.city ?? new URL(url).hostname;
        if (items.length === 0) {
          replace(list, h("span", { class: "widget-sub", text: ru ? "В ленте нет записей" : "No feed items" }));
          return;
        }
        replace(
          list,
          ...items.map((item) =>
            h(
              "button",
              {
                class: "widget-row widget-rss-item",
                attrs: { type: "button", title: item.link },
                on: {
                  click: () => {
                    if (item.link !== "") this.domicile.browser.open(item.link);
                  },
                },
              },
              h("span", { text: item.title }),
            ),
          ),
        );
      } catch {
        status.textContent = ru ? "Ошибка разбора ленты" : "Feed parse error";
      }
    };
    this.every(10 * 60 * 1000, () => void load());
  }

  private timer(body: HTMLElement, widget: WidgetInstance): void {
    const ru = this.i18n.language === "ru";
    const initialMinutes = clamp(Number(widget.value ?? "25") || 25, 1, 180);
    const value = h("div", { class: "widget-big widget-timer-value" });
    const sub = h("div", { class: "widget-sub" });
    const barEl = h("div", { class: "widget-battery-bar" }, h("i"));
    const actions = h("div", { class: "widget-actions" });
    body.append(value, sub, barEl, actions);
    let duration = initialMinutes * 60;
    let remaining = duration;
    let running = false;
    let endsAt = 0;
    const format = (seconds: number): string =>
      `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    const draw = (): void => {
      value.textContent = format(Math.max(0, remaining));
      sub.textContent = running
        ? (ru ? "идёт" : "running")
        : remaining <= 0
          ? (ru ? "готово" : "done")
          : (ru ? `${Math.ceil(duration / 60)} мин` : `${Math.ceil(duration / 60)} min`);
      const bar = barEl.firstElementChild as HTMLElement | null;
      if (bar !== null) bar.style.width = `${duration <= 0 ? 0 : clamp((remaining / duration) * 100, 0, 100)}%`;
    };
    const stop = (): void => {
      running = false;
      remaining = duration;
      draw();
    };
    const setMinutes = (minutes: number): void => {
      duration = minutes * 60;
      remaining = duration;
      running = false;
      this.settings.set({
        widgets: this.settings.get().widgets.map((item) =>
          item.id === widget.id ? { ...item, value: String(minutes) } : item,
        ),
      });
      draw();
    };
    const start = (): void => {
      if (remaining <= 0) remaining = duration;
      running = true;
      endsAt = Date.now() + remaining * 1000;
      draw();
    };
    const tick = (): void => {
      if (!running) return;
      remaining = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
      if (remaining <= 0) {
        running = false;
        void this.run(["notify-send", "InfinityOS", ru ? "Таймер завершён" : "Timer finished"]).catch(() => "");
        sub.textContent = ru ? "готово" : "done";
      }
      draw();
    };
    this.timers.push(window.setInterval(tick, 250));
    actions.append(
      h("button", {
        class: "text-button",
        text: running ? (ru ? "Пауза" : "Pause") : (ru ? "Старт" : "Start"),
        on: {
          click: (event) => {
            if (running) {
              running = false;
            } else {
              start();
            }
            const button = event.currentTarget as HTMLButtonElement | null;
            if (button !== null) button.textContent = running ? (ru ? "Пауза" : "Pause") : (ru ? "Старт" : "Start");
            draw();
          },
        },
      }),
      h("button", { class: "text-button", text: ru ? "Сброс" : "Reset", on: { click: stop } }),
    );
    for (const minutes of [1, 5, 10, 25]) {
      actions.append(
        h("button", {
          class: `text-button widget-timer-chip ${initialMinutes === minutes ? "active" : ""}`.trim(),
          text: `${minutes}`,
          attrs: { title: ru ? `${minutes} минут` : `${minutes} minutes` },
          on: { click: () => setMinutes(minutes) },
        }),
      );
    }
    draw();
  }

  private quote(body: HTMLElement): void {
    let index = new Date().getDate() % QUOTES.length;
    const text = h("div", { class: "widget-quote" });
    const author = h("div", { class: "widget-quote-author" });
    const draw = (): void => {
      const quote = QUOTES[index];
      text.textContent = quote?.text ?? "";
      author.textContent = quote?.author ?? "";
    };
    const next = h("button", {
      class: "widget-quote-next",
      attrs: { type: "button", title: this.i18n.language === "ru" ? "Следующая цитата" : "Next quote" },
      text: "↻",
      on: {
        click: () => {
          index = (index + 1) % QUOTES.length;
          draw();
        },
      },
    });
    draw();
    body.append(text, author, next);
  }

  private async disk(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const ru = this.i18n.language === "ru";
    const value = h("div", { class: "widget-big" });
    const sub = h("div", { class: "widget-sub" });
    const barEl = h("div", { class: "widget-battery-bar" }, h("i"));
    const detail = h("div", { class: "widget-disk-detail" });
    const mounts = h("div", { class: "widget-disk-mounts" });
    body.append(value, sub, barEl, detail, mounts);
    const format = (kb: number): string => {
      if (!Number.isFinite(kb)) return "—";
      if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1)} GB`;
      return `${Math.round(kb / 1024)} MB`;
    };
    this.every(60000, () => {
      void this.run(["df", "-Pk"]).then((text) => {
        const rows = text
          .trim()
          .split("\n")
          .slice(1)
          .map((line) => line.trim().split(/\s+/))
          .filter((fields) => fields.length >= 6);
        const root = rows.find((fields) => fields[5] === "/") ?? rows[0];
        if (root === undefined) return;
        const total = Number(root[1] ?? 0);
        const used = Number(root[2] ?? 0);
        const free = Number(root[3] ?? 0);
        const percent = total > 0 ? Math.round((used / total) * 100) : 0;
        value.textContent = `${percent}%`;
        sub.textContent = ru ? "корневой раздел" : "root filesystem";
        const bar = barEl.firstElementChild as HTMLElement | null;
        if (bar !== null) {
          bar.style.width = `${clamp(percent, 0, 100)}%`;
          bar.style.background =
            percent >= 90 ? "#ff7185" : percent >= 75 ? "#ffbd6b" : "var(--widget-accent, var(--accent))";
        }
        replace(
          detail,
          h("span", { text: `${format(used)} / ${format(total)}` }),
          h("span", { text: `${format(free)} ${ru ? "свободно" : "free"}` }),
        );
        if (widget.expanded !== true) {
          replace(mounts);
          return;
        }
        const other = rows
          .filter((fields) => fields[5] !== "/")
          .filter((fields) => !/^(tmpfs|devtmpfs|efivarfs|overlay)$/i.test(fields[0] ?? ""))
          .slice(0, 5);
        replace(
          mounts,
          ...other.map((fields) => {
            const usedPercent = Number((fields[4] ?? "0%").replace("%", ""));
            return h(
              "div",
              { class: "widget-disk-mount" },
              h("span", { text: fields[5] ?? "" }),
              h("b", { text: `${Math.round(usedPercent)}%` }),
              h("em", { text: `${format(Number(fields[2] ?? 0))} / ${format(Number(fields[1] ?? 0))}` }),
            );
          }),
        );
      });
    });
  }

  private async processes(body: HTMLElement, widget: WidgetInstance): Promise<void> {
    const list = h("div", { class: "widget-process-list" });
    const meta = h("div", { class: "widget-process-meta" });
    const limit = widget.expanded === true ? 12 : 7;
    body.append(list, meta);
    this.every(4000, () => {
      void this.monitorPanel().then(async (panel) => {
        let rows = (panel?.processes ?? [])
          .slice()
          .sort((first, second) => (second.cpu ?? 0) - (first.cpu ?? 0))
          .slice(0, limit)
          .map((row) => ({
            name: (row.name ?? "").slice(0, 32),
            cpu: row.cpu ?? 0,
            rss: row.rss ?? 0,
          }))
          .filter((row) => row.name !== "");
        if (rows.length === 0) {
          const text = await this.run([
            "sh",
            "-c",
            `ps -eo comm,%cpu,rss --sort=-%cpu | head -${limit + 1}`,
          ]);
          rows = text
            .trim()
            .split("\n")
            .slice(1)
            .map((line) => {
              const match = /^(.*?)\s+([\d.]+)\s+(\d+)$/.exec(line.trim());
              return match === null
                ? undefined
                : {
                    name: (match[1] ?? "").slice(0, 32),
                    cpu: Number(match[2] ?? 0),
                    rss: Number(match[3] ?? 0) * 1024,
                  };
            })
            .filter(
              (item): item is { name: string; cpu: number; rss: number } =>
                item !== undefined,
            );
        }
        replace(
          meta,
          h("span", {
            text:
              panel?.process_count === undefined
                ? `${rows.length}`
                : `${panel.process_count} ${this.i18n.language === "ru" ? "процессов" : "processes"}`,
          }),
          h("span", { text: widget.expanded === true ? "CPU · RSS" : "CPU" }),
        );
        replace(
          list,
          ...rows.map((row) =>
            h(
              "div",
              { class: "widget-process" },
              h("span", { text: row.name }),
              h("b", { text: `${row.cpu.toFixed(1)}%` }),
              widget.expanded === true
                ? h("em", { text: `${(row.rss / 1024 / 1024).toFixed(0)} MB` })
                : null,
              this.bar(clamp(row.cpu, 0, 100)),
            ),
          ),
        );
      });
    });
  }

  private shortcuts(body: HTMLElement): void {
    const shortcuts = this.settings.get().shortcuts;
    replace(
      body,
      ...Object.entries(shortcuts).slice(0, 10).map(([action, chord]) =>
        h(
          "div",
          { class: "widget-row" },
          h("span", { text: this.i18n.t(`custom.shortcut.${action}`) }),
          h("code", { text: chord }),
        ),
      ),
    );
  }
}

const calculateExpression = (expression: string): string | undefined => {
  const text = expression.replace(/,/g, ".").trim();
  if (
    text === "" ||
    !/^[0-9+\-*/().%\s^]+$/.test(text) ||
    !/[0-9]/.test(text) ||
    !/[+\-*/^%]/.test(text)
  ) {
    return undefined;
  }
  let index = 0;
  const skip = (): void => {
    while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  };
  const number = (): number => {
    skip();
    const start = index;
    while (index < text.length && /[0-9.]/.test(text[index] ?? "")) index += 1;
    const value = Number(text.slice(start, index));
    if (!Number.isFinite(value)) throw new Error("number");
    return value;
  };
  const factor = (): number => {
    skip();
    if (text[index] === "+") {
      index += 1;
      return factor();
    }
    if (text[index] === "-") {
      index += 1;
      return -factor();
    }
    let value: number;
    if (text[index] === "(") {
      index += 1;
      value = sum();
      skip();
      if (text[index] !== ")") throw new Error("paren");
      index += 1;
    } else {
      value = number();
    }
    skip();
    while (text[index] === "%") {
      index += 1;
      value /= 100;
      skip();
    }
    return value;
  };
  const power = (): number => {
    const base = factor();
    skip();
    if (text[index] === "^") {
      index += 1;
      return Math.pow(base, power());
    }
    return base;
  };
  const term = (): number => {
    let value = power();
    for (;;) {
      skip();
      const operator = text[index];
      if (operator !== "*" && operator !== "/") return value;
      index += 1;
      const right = power();
      value = operator === "*" ? value * right : value / right;
    }
  };
  const sum = (): number => {
    let value = term();
    for (;;) {
      skip();
      const operator = text[index];
      if (operator !== "+" && operator !== "-") return value;
      index += 1;
      const right = term();
      value = operator === "+" ? value + right : value - right;
    }
  };
  try {
    const value = sum();
    skip();
    if (index !== text.length || !Number.isFinite(value)) return undefined;
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(8)));
  } catch {
    return undefined;
  }
};
