import { h, icon, replace } from "./dom";
import { normaliseLockDesign, type LockDesignId } from "./core";
import "./lock-screen.css";

export type LockWidgetId =
  | "clock"
  | "date"
  | "calendar"
  | "notes"
  | "quickNote"
  | "system"
  | "media"
  | "battery"
  | "network"
  | "agent";

export type LockScreenConfig = {
  lang: "ru" | "en";
  showClock: boolean;
  showDate: boolean;
  showUser: boolean;
  showAvatar: boolean;
  clockSeconds: boolean;
  clockFormat: "24h" | "12h";
  blur: number; // 0..60
  dim: number; // 0..80
  layout: "center" | "split";
  background: "wallpaper" | "dark" | "accent";
  design: LockDesignId;
  showActions: boolean;
  showWidgets: boolean;
  showNotifications: boolean;
  widgets: LockWidgetId[];
  accent?: string;
  title?: string;
};

export type LockSnapshot = {
  time: Date;
  userName: string;
  battery?: { percent: number; charging: boolean };
  network?: string;
  bluetooth?: boolean;
  cpu?: number;
  memory?: number;
  media?: { title: string; artist: string; playing: boolean };
  notes?: readonly { id: string; title: string; preview: string }[];
  quickNotes?: readonly { id: string; text: string }[];
  notifications?: number;
};

export type LockActions = {
  unlock: (password: string) => void;
  suspend?: () => void;
  reboot?: () => void;
  shutdown?: () => void;
  logout?: () => void;
  openAgent?: () => void;
  quickNote?: (text: string) => Promise<boolean> | boolean | void;
  media?: (action: "previous" | "play" | "pause" | "next") => void;
  refresh?: () => void;
};

type LockText = {
  locked: string;
  subtitle: string;
  password: string;
  unlock: string;
  showPassword: string;
  hidePassword: string;
  capsLock: string;
  wrong: string;
  unverifiable: string;
  tooSoon: string;
  hint: string;
  footerHint: string;
  user: string;
  notifications: string;
  battery: string;
  charging: string;
  discharging: string;
  batteryUnknown: string;
  network: string;
  connected: string;
  offline: string;
  bluetooth: string;
  on: string;
  off: string;
  widgets: string;
  calendar: string;
  notes: string;
  notesEmpty: string;
  untitled: string;
  quickNote: string;
  quickNotePlaceholder: string;
  save: string;
  saving: string;
  quickNoteSaved: string;
  quickNoteFailed: string;
  quickNoteUnavailable: string;
  system: string;
  cpu: string;
  memory: string;
  unknown: string;
  media: string;
  mediaEmpty: string;
  mediaUnknownArtist: string;
  previous: string;
  play: string;
  pause: string;
  next: string;
  agent: string;
  agentCta: string;
  agentHint: string;
  suspend: string;
  reboot: string;
  shutdown: string;
  logout: string;
};

const TEXT: Record<LockScreenConfig["lang"], LockText> = {
  ru: {
    locked: "Сеанс заблокирован",
    subtitle: "Введите пароль, чтобы продолжить",
    password: "Пароль",
    unlock: "Разблокировать",
    showPassword: "Показать пароль",
    hidePassword: "Скрыть пароль",
    capsLock: "Включён Caps Lock",
    wrong: "Неверный пароль",
    unverifiable: "Проверка пароля недоступна",
    tooSoon: "Слишком много попыток. Подождите немного.",
    hint: "Enter — разблокировать",
    footerHint: "Заблокировано · Tab — переход · Enter — разблокировать",
    user: "Пользователь",
    notifications: "Уведомления",
    battery: "Батарея",
    charging: "Заряжается",
    discharging: "От батареи",
    batteryUnknown: "Батарея не найдена",
    network: "Сеть",
    connected: "Подключено",
    offline: "Нет сети",
    bluetooth: "Bluetooth",
    on: "Вкл.",
    off: "Выкл.",
    widgets: "Виджеты",
    calendar: "Календарь",
    notes: "Недавние заметки",
    notesEmpty: "Заметок пока нет",
    untitled: "Без названия",
    quickNote: "Быстрая заметка",
    quickNotePlaceholder: "Мысль, задача или напоминание…",
    save: "Сохранить",
    saving: "Сохраняю…",
    quickNoteSaved: "Сохранено",
    quickNoteFailed: "Не удалось сохранить",
    quickNoteUnavailable: "Заметки недоступны",
    system: "Система",
    cpu: "CPU",
    memory: "RAM",
    unknown: "—",
    media: "Сейчас играет",
    mediaEmpty: "Ничего не играет",
    mediaUnknownArtist: "Неизвестный исполнитель",
    previous: "Предыдущий трек",
    play: "Воспроизвести",
    pause: "Пауза",
    next: "Следующий трек",
    agent: "IAGENT",
    agentCta: "Открыть ассистента",
    agentHint: "Спросите что угодно",
    suspend: "Сон",
    reboot: "Перезагрузка",
    shutdown: "Выключить",
    logout: "Выйти",
  },
  en: {
    locked: "Session locked",
    subtitle: "Enter your password to continue",
    password: "Password",
    unlock: "Unlock",
    showPassword: "Show password",
    hidePassword: "Hide password",
    capsLock: "Caps Lock is on",
    wrong: "Wrong password",
    unverifiable: "Password checking is unavailable",
    tooSoon: "Too many tries. Wait a moment.",
    hint: "Press Enter to unlock",
    footerHint: "Locked · Tab to move · Enter to unlock",
    user: "User",
    notifications: "Notifications",
    battery: "Battery",
    charging: "Charging",
    discharging: "On battery",
    batteryUnknown: "No battery",
    network: "Network",
    connected: "Connected",
    offline: "Offline",
    bluetooth: "Bluetooth",
    on: "On",
    off: "Off",
    widgets: "Widgets",
    calendar: "Calendar",
    notes: "Recent notes",
    notesEmpty: "No notes yet",
    untitled: "Untitled",
    quickNote: "Quick note",
    quickNotePlaceholder: "A thought, task or reminder…",
    save: "Save",
    saving: "Saving…",
    quickNoteSaved: "Saved",
    quickNoteFailed: "Could not save",
    quickNoteUnavailable: "Notes unavailable",
    system: "System",
    cpu: "CPU",
    memory: "RAM",
    unknown: "—",
    media: "Now playing",
    mediaEmpty: "Nothing playing",
    mediaUnknownArtist: "Unknown artist",
    previous: "Previous track",
    play: "Play",
    pause: "Pause",
    next: "Next track",
    agent: "IAGENT",
    agentCta: "Open assistant",
    agentHint: "Ask me anything",
    suspend: "Suspend",
    reboot: "Restart",
    shutdown: "Shut down",
    logout: "Log out",
  },
};

const DEFAULT_WIDGETS: readonly LockWidgetId[] = [
  "calendar",
  "notes",
  "quickNote",
  "system",
  "battery",
  "network",
  "media",
  "agent",
];

const VALID_WIDGETS = new Set<string>([
  "clock",
  "date",
  "calendar",
  "notes",
  "quickNote",
  "system",
  "media",
  "battery",
  "network",
  "agent",
]);

type WidgetView = {
  id: LockWidgetId;
  el: HTMLElement;
  update: () => void;
};

type StatusChip = {
  el: HTMLElement;
  iconSlot: HTMLElement;
  label: HTMLElement;
};

type MeterView = {
  row: HTMLElement;
  value: HTMLElement;
  fill: HTMLElement;
  bar: HTMLElement;
};

let lockScreenSequence = 0;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const finiteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const clampNumber = (value: unknown, min: number, max: number, fallback: number): number =>
  finiteNumber(value) ? clamp(value, min, max) : fallback;

const normaliseWidgets = (widgets: readonly string[] | undefined): LockWidgetId[] => {
  const source = Array.isArray(widgets) ? widgets : DEFAULT_WIDGETS;
  const seen = new Set<LockWidgetId>();
  const result: LockWidgetId[] = [];
  for (const widget of source) {
    if (!VALID_WIDGETS.has(widget)) continue;
    const id = widget as LockWidgetId;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
};

const normaliseConfig = (config: LockScreenConfig): LockScreenConfig => {
  const accent = typeof config.accent === "string" ? config.accent.trim() : "";
  const title = typeof config.title === "string" ? config.title.trim() : "";
  return {
    lang: config.lang === "en" ? "en" : "ru",
    showClock: config.showClock !== false,
    showDate: config.showDate !== false,
    showUser: config.showUser !== false,
    showAvatar: config.showAvatar !== false,
    clockSeconds: config.clockSeconds !== false,
    clockFormat: config.clockFormat === "12h" ? "12h" : "24h",
    blur: clampNumber(config.blur, 0, 60, 28),
    dim: clampNumber(config.dim, 0, 80, 32),
    layout: config.layout === "split" ? "split" : "center",
    background:
      config.background === "dark" || config.background === "accent"
        ? config.background
        : "wallpaper",
    design: normaliseLockDesign(config.design),
    showActions: config.showActions !== false,
    showWidgets: config.showWidgets !== false,
    showNotifications: config.showNotifications !== false,
    widgets: normaliseWidgets(config.widgets),
    accent: accent === "" ? undefined : accent.slice(0, 80),
    title: title === "" ? "InfinityOS" : title.slice(0, 80),
  };
};

const localeOf = (lang: LockScreenConfig["lang"]): string => (lang === "ru" ? "ru-RU" : "en-US");

const capitalize = (value: string, lang: LockScreenConfig["lang"]): string => {
  const first = Array.from(value)[0];
  if (first === undefined) return value;
  return first.toLocaleUpperCase(localeOf(lang)) + value.slice(first.length);
};

const initialsOf = (name: string, lang: LockScreenConfig["lang"]): string => {
  const words = name.trim().split(/\s+/u).filter((word) => word !== "");
  const letters = words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("");
  return letters === "" ? "IO" : letters.toLocaleUpperCase(localeOf(lang));
};

const pad2 = (value: number): string => String(value).padStart(2, "0");

const localIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const safeDate = (date: Date): Date =>
  date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

const formatClock = (
  date: Date,
  lang: LockScreenConfig["lang"],
  seconds: boolean,
  twelveHour: boolean,
): string => {
  const key = `${lang}:${seconds ? "s" : "m"}:${twelveHour ? "12" : "24"}`;
  try {
    let formatter = clockFormatters.get(key);
    if (formatter === undefined) {
      formatter = new Intl.DateTimeFormat(localeOf(lang), {
        hour: twelveHour ? "numeric" : "2-digit",
        minute: "2-digit",
        second: seconds ? "2-digit" : undefined,
        hour12: twelveHour,
        hourCycle: twelveHour ? "h12" : "h23",
      });
      clockFormatters.set(key, formatter);
    }
    return formatter.format(date);
  } catch {
    const base = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    return seconds ? `${base}:${pad2(date.getSeconds())}` : base;
  }
};

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (
  key: string,
  lang: LockScreenConfig["lang"],
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat | null => {
  try {
    let formatter = dateFormatters.get(key);
    if (formatter === undefined) {
      formatter = new Intl.DateTimeFormat(localeOf(lang), options);
      dateFormatters.set(key, formatter);
    }
    return formatter;
  } catch {
    return null;
  }
};

const formatLongDate = (date: Date, lang: LockScreenConfig["lang"]): string => {
  const formatter = formatterFor(`long:${lang}`, lang, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  if (formatter === null) return date.toDateString();
  return capitalize(formatter.format(date), lang);
};

const formatMonthYear = (date: Date, lang: LockScreenConfig["lang"]): string => {
  const formatter = formatterFor(`month:${lang}`, lang, { month: "long", year: "numeric" });
  if (formatter === null) {
    return `${date.toLocaleDateString(localeOf(lang), { month: "long" })} ${date.getFullYear()}`;
  }
  return capitalize(formatter.format(date), lang);
};

const formatWeekday = (date: Date, lang: LockScreenConfig["lang"]): string => {
  const formatter = formatterFor(`weekday:${lang}`, lang, { weekday: "short" });
  if (formatter === null) return date.toLocaleDateString(localeOf(lang), { weekday: "short" });
  return capitalize(formatter.format(date), lang);
};

const setText = (element: Element, value: string): void => {
  if (element.textContent !== value) element.textContent = value;
};

const setSlotIcon = (slot: HTMLElement, name: string, size: number): void => {
  const key = `${name}:${size}`;
  if (slot.dataset.icon === key) return;
  slot.dataset.icon = key;
  replace(slot, icon(name, size));
};

export class LockScreen {
  private readonly actions: LockActions;
  private readonly root: HTMLElement;
  private readonly headingId: string;
  private readonly subtitleId: string;

  private readonly backgroundEl: HTMLElement;
  private readonly brandTitleEl: HTMLElement;
  private readonly notificationButton: HTMLButtonElement;
  private readonly notificationCount: HTMLElement;
  private readonly batteryChip: StatusChip;
  private readonly networkChip: StatusChip;
  private readonly bluetoothChip: StatusChip;

  private readonly userRow: HTMLElement;
  private readonly avatarEl: HTMLElement;
  private readonly userNameEl: HTMLElement;
  private readonly clockEl: HTMLTimeElement;
  private readonly dateEl: HTMLTimeElement;
  private readonly headingEl: HTMLElement;
  private readonly subtitleEl: HTMLElement;

  private readonly formEl: HTMLFormElement;
  private readonly passwordInput: HTMLInputElement;
  private readonly eyeButton: HTMLButtonElement;
  private readonly eyeIconSlot: HTMLElement;
  private readonly capsEl: HTMLElement;
  private readonly capsTextEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly submitButton: HTMLButtonElement;
  private readonly submitLabel: HTMLElement;
  private readonly hintEl: HTMLElement;

  private readonly panelEl: HTMLElement;
  private readonly widgetsEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly footerHintLabel: HTMLElement;

  private readonly cleanups: Array<() => void> = [];
  private widgets: WidgetView[] = [];
  private widgetsSignature = "";
  private actionsSignature = "";
  private quickNoteDraft = "";
  private quickNoteTextarea: HTMLTextAreaElement | null = null;
  private quickNoteBusy = false;
  private focusFrame: number | null = null;
  private destroyed = false;

  private config: LockScreenConfig;
  private snapshot: LockSnapshot;
  private text: LockText;

  constructor(options: {
    config: LockScreenConfig;
    snapshot: LockSnapshot;
    actions: LockActions;
  }) {
    this.actions = options.actions;
    this.config = normaliseConfig(options.config);
    this.snapshot = options.snapshot;
    this.text = TEXT[this.config.lang];

    lockScreenSequence += 1;
    this.headingId = `lock-v2-heading-${lockScreenSequence}`;
    this.subtitleId = `lock-v2-subtitle-${lockScreenSequence}`;

    this.backgroundEl = h(
      "div",
      { class: "lock-v2-bg", attrs: { "aria-hidden": "true" } },
      h("div", { class: "lock-v2-backdrop" }),
      h("div", { class: "lock-v2-orb lock-v2-orb-a" }),
      h("div", { class: "lock-v2-orb lock-v2-orb-b" }),
      h("div", { class: "lock-v2-orb lock-v2-orb-c" }),
      h("div", { class: "lock-v2-grid" }),
      h("div", { class: "lock-v2-dim" }),
    );

    this.brandTitleEl = h("span", { class: "lock-v2-brand-title" });
    this.notificationCount = h("span", {
      class: "lock-v2-notif-count",
      attrs: { "aria-hidden": "true" },
    });
    this.notificationButton = h(
      "button",
      {
        class: "lock-v2-notif",
        attrs: { type: "button" },
      },
      h("span", { class: "lock-v2-notif-icon" }, icon("bell", 16)),
      this.notificationCount,
    ) as HTMLButtonElement;

    this.batteryChip = this.createStatusChip("battery", "battery");
    this.networkChip = this.createStatusChip("network", "wifi");
    this.bluetoothChip = this.createStatusChip("bluetooth", "bluetooth");

    const header = h(
      "header",
      { class: "lock-v2-top" },
      h(
        "div",
        { class: "lock-v2-brand" },
        h("span", { class: "lock-v2-logo", attrs: { "aria-hidden": "true" } }, icon("infinity", 22)),
        this.brandTitleEl,
      ),
      h(
        "div",
        { class: "lock-v2-status" },
        this.notificationButton,
        this.batteryChip.el,
        this.networkChip.el,
        this.bluetoothChip.el,
      ),
    );

    this.avatarEl = h("span", { class: "lock-v2-avatar", attrs: { "aria-hidden": "true" } });
    this.userNameEl = h("span", { class: "lock-v2-user-name" });
    this.userRow = h("div", { class: "lock-v2-user" }, this.avatarEl, this.userNameEl);

    this.clockEl = h("time", {
      class: "lock-v2-clock",
      attrs: { "aria-live": "off" },
    }) as HTMLTimeElement;
    this.dateEl = h("time", {
      class: "lock-v2-date",
      attrs: { "aria-live": "off" },
    }) as HTMLTimeElement;

    this.headingEl = h("h1", {
      class: "lock-v2-heading",
      attrs: { id: this.headingId },
    });
    this.subtitleEl = h("p", {
      class: "lock-v2-subtitle",
      attrs: { id: this.subtitleId },
    });

    this.passwordInput = h("input", {
      class: "lock-v2-password",
      attrs: {
        type: "password",
        name: "password",
        autocomplete: "current-password",
        autocapitalize: "off",
        spellcheck: "false",
      },
    }) as HTMLInputElement;

    this.eyeIconSlot = h("span", { class: "lock-v2-eye-icon" });
    this.eyeButton = h(
      "button",
      {
        class: "lock-v2-eye",
        attrs: { type: "button" },
      },
      this.eyeIconSlot,
    ) as HTMLButtonElement;

    this.capsTextEl = h("span");
    this.capsEl = h(
      "div",
      { class: "lock-v2-caps", attrs: { hidden: true, role: "status" } },
      icon("warning", 14),
      this.capsTextEl,
    );

    this.errorEl = h("div", {
      class: "lock-v2-error",
      attrs: { role: "alert", "aria-live": "assertive" },
    });

    this.submitLabel = h("span");
    this.submitButton = h(
      "button",
      { class: "lock-v2-submit", attrs: { type: "submit" } },
      icon("lock", 17),
      this.submitLabel,
    ) as HTMLButtonElement;

    this.formEl = h(
      "form",
      { class: "lock-v2-form", attrs: { novalidate: true } },
      h("div", { class: "lock-v2-field" }, this.passwordInput, this.eyeButton),
      this.capsEl,
      this.errorEl,
      this.submitButton,
    ) as HTMLFormElement;

    this.hintEl = h("p", { class: "lock-v2-hint" });

    const hero = h(
      "section",
      { class: "lock-v2-hero", attrs: { "aria-labelledby": this.headingId } },
      this.userRow,
      this.clockEl,
      this.dateEl,
      this.headingEl,
      this.subtitleEl,
      this.formEl,
      this.hintEl,
    );

    this.widgetsEl = h("div", {
      class: "lock-v2-widgets",
      attrs: { role: "list" },
    });
    this.panelEl = h("section", { class: "lock-v2-panel" }, this.widgetsEl);

    this.actionsEl = h("div", { class: "lock-v2-actions" });
    this.footerHintLabel = h("span");
    const footer = h(
      "footer",
      { class: "lock-v2-footer" },
      h("span", { class: "lock-v2-footer-hint" }, icon("lock", 12), this.footerHintLabel),
      this.actionsEl,
    );

    const body = h("div", { class: "lock-v2-body" }, hero, this.panelEl);
    const shell = h("div", { class: "lock-v2-shell" }, header, body, footer);

    this.root = h(
      "div",
      {
        class: "lock-screen lock-v2",
        attrs: {
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": this.headingId,
          "aria-describedby": this.subtitleId,
          tabindex: "-1",
        },
        dataset: {
          layout: this.config.layout,
          background: this.config.background,
          lockDesign: this.config.design,
          theme: "dark",
          tone: "dark",
        },
      },
      this.backgroundEl,
      shell,
    );

    this.attachEvents();
    this.update(this.config, this.snapshot);
    this.scheduleFocus();
  }

  element(): HTMLElement {
    return this.root;
  }

  update(config: LockScreenConfig, snapshot: LockSnapshot): void {
    if (this.destroyed) return;
    const previous = this.config;
    this.config = normaliseConfig(config);
    this.snapshot = snapshot;
    this.text = TEXT[this.config.lang];

    this.syncTheme();
    this.applyChrome(previous.lang !== this.config.lang);
    this.refreshHeader();
    this.refreshClock();
    this.refreshUser();
    this.refreshActions();
    this.refreshWidgets();
    for (const widget of this.widgets) widget.update();
  }

  showError(kind: 0 | 1 | 2 | string): void {
    if (this.destroyed) return;
    let message: string;
    if (typeof kind === "string") {
      message = kind;
    } else if (kind === 1) {
      message = this.text.unverifiable;
    } else if (kind === 2) {
      message = this.text.tooSoon;
    } else {
      message = this.text.wrong;
    }
    if (message.trim() === "") message = this.text.wrong;

    setText(this.errorEl, message);
    this.errorEl.classList.add("is-visible");
    this.passwordInput.setAttribute("aria-invalid", "true");
    this.setRevealed(false);

    this.formEl.classList.remove("is-shaking");
    void this.formEl.offsetWidth;
    this.formEl.classList.add("is-shaking");
    this.focus();
  }

  focus(): void {
    if (this.destroyed) return;
    try {
      this.passwordInput.focus({ preventScroll: true });
    } catch {
      this.passwordInput.focus();
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.focusFrame !== null) {
      window.cancelAnimationFrame(this.focusFrame);
      this.focusFrame = null;
    }
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    this.widgets = [];
    this.quickNoteTextarea = null;
    this.root.remove();
  }

  private createStatusChip(kind: string, iconName: string): StatusChip {
    const iconSlot = h("span", { class: "lock-v2-chip-icon" });
    const label = h("span", { class: "lock-v2-chip-label" });
    const el = h("span", { class: "lock-v2-chip" }, iconSlot, label);
    el.dataset.chip = kind;
    iconSlot.dataset.icon = `${iconName}:14`;
    iconSlot.append(icon(iconName, 14));
    return { el, iconSlot, label };
  }

  private listen(
    target: EventTarget,
    type: string,
    listener: (event: Event) => void,
  ): void {
    target.addEventListener(type, listener);
    this.cleanups.push(() => target.removeEventListener(type, listener));
  }

  private attachEvents(): void {
    this.listen(this.formEl, "submit", (event) => {
      event.preventDefault();
      this.submitPassword();
    });

    this.listen(this.passwordInput, "input", () => this.clearError());
    this.listen(this.passwordInput, "keydown", (event) => {
      this.updateCapsLock(event as KeyboardEvent);
    });
    this.listen(this.passwordInput, "keyup", (event) => {
      this.updateCapsLock(event as KeyboardEvent);
    });
    this.listen(this.passwordInput, "blur", () => {
      this.capsEl.hidden = true;
    });

    this.listen(this.eyeButton, "mousedown", (event) => event.preventDefault());
    this.listen(this.eyeButton, "click", () => {
      this.setRevealed(this.passwordInput.type !== "text");
      this.passwordInput.focus({ preventScroll: true });
    });

    this.listen(this.notificationButton, "click", () => {
      this.actions.refresh?.();
    });

    this.listen(this.actionsEl, "click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest<HTMLButtonElement>("button[data-action]");
      if (button === null || button.disabled) return;
      switch (button.dataset.action) {
        case "suspend":
          this.actions.suspend?.();
          break;
        case "reboot":
          this.actions.reboot?.();
          break;
        case "shutdown":
          this.actions.shutdown?.();
          break;
        case "logout":
          this.actions.logout?.();
          break;
        default:
          break;
      }
    });

    this.listen(this.root, "keydown", (event) => {
      const keyboard = event as KeyboardEvent;
      if (keyboard.key === "Tab") this.trapFocus(keyboard);
    });
  }

  private trapFocus(event: KeyboardEvent): void {
    const focusable = Array.from(
      this.root.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])",
      ),
    ).filter((element) => element.offsetParent !== null && !element.hidden);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first === undefined || last === undefined) return;
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private submitPassword(): void {
    if (this.destroyed) return;
    const password = this.passwordInput.value;
    if (password === "") {
      this.focus();
      return;
    }
    this.clearError();
    this.passwordInput.value = "";
    this.setRevealed(false);
    try {
      this.actions.unlock(password);
    } catch {
      this.showError(1);
    }
  }

  private updateCapsLock(event: KeyboardEvent): void {
    try {
      this.capsEl.hidden = !event.getModifierState("CapsLock");
    } catch {
      this.capsEl.hidden = true;
    }
  }

  private setRevealed(revealed: boolean): void {
    this.passwordInput.type = revealed ? "text" : "password";
    this.updateEyeLabel();
  }

  private updateEyeLabel(): void {
    const revealed = this.passwordInput.type === "text";
    const label = revealed ? this.text.hidePassword : this.text.showPassword;
    this.eyeButton.setAttribute("aria-label", label);
    this.eyeButton.title = label;
    this.eyeButton.setAttribute("aria-pressed", revealed ? "true" : "false");
    setSlotIcon(this.eyeIconSlot, revealed ? "eyeOff" : "eye", 18);
  }

  private clearError(): void {
    if (this.errorEl.textContent !== "") this.errorEl.textContent = "";
    this.errorEl.classList.remove("is-visible");
    this.formEl.classList.remove("is-shaking");
    this.passwordInput.removeAttribute("aria-invalid");
  }

  private scheduleFocus(): void {
    if (typeof window.requestAnimationFrame !== "function") {
      this.focus();
      return;
    }
    this.focusFrame = window.requestAnimationFrame(() => {
      this.focusFrame = null;
      if (this.destroyed) return;
      this.syncTheme();
      this.focus();
    });
  }

  private syncTheme(): void {
    const host = this.root.closest(".desktop") ?? document.querySelector(".desktop");
    const theme = host instanceof HTMLElement ? host.dataset.theme : undefined;
    this.root.dataset.theme = theme === "light" ? "light" : theme === "custom" ? "custom" : "dark";

    let light = theme === "light";
    if (host instanceof HTMLElement) {
      try {
        const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(
          window.getComputedStyle(host).color,
        );
        const red = match?.[1];
        const green = match?.[2];
        const blue = match?.[3];
        if (red !== undefined && green !== undefined && blue !== undefined) {
          const luminance =
            0.2126 * Number.parseFloat(red) +
            0.7152 * Number.parseFloat(green) +
            0.0722 * Number.parseFloat(blue);
          // Dark ink means the theme surface is light, and vice versa.
          light = luminance < 140;
        }
      } catch {
        // Keep the data-theme fallback.
      }
    }
    this.root.dataset.tone = light ? "light" : "dark";
  }

  private applyChrome(languageChanged: boolean): void {
    const config = this.config;
    const text = this.text;

    this.root.dataset.layout = config.layout;
    this.root.dataset.background = config.background;
    this.root.dataset.lockDesign = config.design;
    this.root.dataset.clockFormat = config.clockFormat;
    this.root.dataset.clockSeconds = String(config.clockSeconds);
    this.root.style.setProperty("--lock-v2-blur", `${config.blur}px`);
    this.root.style.setProperty("--lock-v2-orb-blur", `${Math.round(config.blur + 20)}px`);
    this.root.style.setProperty("--lock-v2-dim", String(config.dim / 100));
    this.root.style.setProperty("--lock-v2-dim-soft", String((config.dim / 100) * 0.55));
    if (config.accent === undefined) {
      this.root.style.removeProperty("--lock-v2-accent");
    } else {
      this.root.style.setProperty("--lock-v2-accent", config.accent);
    }

    setText(this.brandTitleEl, config.title ?? "InfinityOS");
    setText(this.headingEl, text.locked);
    setText(this.subtitleEl, text.subtitle);
    setText(this.hintEl, text.hint);
    setText(this.footerHintLabel, text.footerHint);
    setText(this.capsTextEl, text.capsLock);
    setText(this.submitLabel, text.unlock);
    this.passwordInput.placeholder = text.password;
    this.passwordInput.setAttribute("aria-label", text.password);
    this.submitButton.title = text.unlock;
    this.panelEl.setAttribute("aria-label", text.widgets);

    this.clockEl.hidden = !config.showClock;
    this.dateEl.hidden = !config.showDate;
    this.userRow.hidden = !config.showUser;
    this.avatarEl.hidden = !config.showAvatar;
    this.updateEyeLabel();

    if (languageChanged) this.clearError();
  }

  private refreshHeader(): void {
    const text = this.text;
    const rawCount = this.snapshot.notifications;
    const count =
      this.config.showNotifications && finiteNumber(rawCount)
        ? Math.max(0, Math.trunc(rawCount))
        : 0;

    this.notificationButton.hidden = count === 0;
    this.notificationButton.disabled = this.actions.refresh === undefined;
    if (count > 0) {
      setText(this.notificationCount, count > 99 ? "99+" : String(count));
      const label = `${text.notifications}: ${count}`;
      this.notificationButton.setAttribute("aria-label", label);
      this.notificationButton.title = label;
    }

    const battery = this.snapshot.battery;
    if (battery !== undefined && finiteNumber(battery.percent)) {
      const percent = clamp(battery.percent, 0, 100);
      this.batteryChip.el.hidden = false;
      this.batteryChip.el.dataset.charging = battery.charging ? "true" : "false";
      setText(this.batteryChip.label, `${Math.round(percent)}%`);
      this.batteryChip.el.title = `${text.battery}: ${Math.round(percent)}%${
        battery.charging ? ` · ${text.charging}` : ""
      }`;
      setSlotIcon(
        this.batteryChip.iconSlot,
        battery.charging ? "batteryCharging" : "battery",
        14,
      );
    } else {
      this.batteryChip.el.hidden = true;
    }

    const network =
      typeof this.snapshot.network === "string" ? this.snapshot.network.trim() : "";
    const online = network !== "";
    this.networkChip.el.hidden = false;
    this.networkChip.el.dataset.online = online ? "true" : "false";
    setText(this.networkChip.label, online ? network : text.offline);
    this.networkChip.el.title = `${text.network}: ${online ? network : text.offline}`;
    setSlotIcon(this.networkChip.iconSlot, online ? "wifi" : "wifiOff", 14);

    const bluetooth = this.snapshot.bluetooth === true;
    this.bluetoothChip.el.hidden = false;
    this.bluetoothChip.el.dataset.online = bluetooth ? "true" : "false";
    setText(this.bluetoothChip.label, bluetooth ? text.on : text.off);
    this.bluetoothChip.el.title = `${text.bluetooth}: ${bluetooth ? text.on : text.off}`;
    setSlotIcon(this.bluetoothChip.iconSlot, "bluetooth", 14);
  }

  private refreshClock(): void {
    const time = safeDate(this.snapshot.time);
    setText(
      this.clockEl,
      formatClock(
        time,
        this.config.lang,
        this.config.clockSeconds,
        this.config.clockFormat === "12h",
      ),
    );
    const dateTime = time.toISOString();
    if (this.clockEl.dateTime !== dateTime) this.clockEl.dateTime = dateTime;
    setText(this.dateEl, formatLongDate(time, this.config.lang));
    const day = localIsoDate(time);
    if (this.dateEl.dateTime !== day) this.dateEl.dateTime = day;
  }

  private refreshUser(): void {
    const rawName = typeof this.snapshot.userName === "string" ? this.snapshot.userName.trim() : "";
    const name = rawName === "" ? this.text.user : rawName;
    setText(this.userNameEl, name);
    setText(this.avatarEl, initialsOf(name, this.config.lang));
    this.userNameEl.title = name;
  }

  private refreshActions(): void {
    const config = this.config;
    const availability = [
      this.actions.suspend,
      this.actions.reboot,
      this.actions.shutdown,
      this.actions.logout,
    ]
      .map((callback) => (callback === undefined ? "0" : "1"))
      .join("");
    const signature = `${config.showActions}:${config.lang}:${availability}`;
    if (signature === this.actionsSignature) return;
    this.actionsSignature = signature;
    this.actionsEl.replaceChildren();
    this.actionsEl.hidden = !config.showActions;
    if (!config.showActions) return;

    const definitions: Array<{
      name: string;
      label: string;
      icon: string;
      callback: (() => void) | undefined;
      danger?: boolean;
    }> = [
      { name: "suspend", label: this.text.suspend, icon: "moon", callback: this.actions.suspend },
      { name: "reboot", label: this.text.reboot, icon: "restart", callback: this.actions.reboot },
      {
        name: "shutdown",
        label: this.text.shutdown,
        icon: "shutdown",
        callback: this.actions.shutdown,
        danger: true,
      },
      { name: "logout", label: this.text.logout, icon: "logout", callback: this.actions.logout },
    ];

    for (const definition of definitions) {
      const button = h(
        "button",
        {
          class: `lock-v2-action${definition.danger === true ? " is-danger" : ""}`,
          attrs: { type: "button", title: definition.label, "aria-label": definition.label },
          dataset: { action: definition.name },
        },
        icon(definition.icon, 15),
        h("span", { text: definition.label }),
      ) as HTMLButtonElement;
      button.disabled = definition.callback === undefined;
      this.actionsEl.append(button);
    }
  }

  private refreshWidgets(): void {
    const config = this.config;
    const signature = `${config.showWidgets}:${config.lang}:${config.widgets.join(",")}`;
    if (signature === this.widgetsSignature) {
      this.panelEl.hidden = !config.showWidgets || this.widgets.length === 0;
      this.root.dataset.widgets = this.panelEl.hidden ? "off" : "on";
      return;
    }

    const draft = this.quickNoteTextarea?.value ?? this.quickNoteDraft;
    const hadFocus =
      this.quickNoteTextarea !== null && document.activeElement === this.quickNoteTextarea;
    this.quickNoteDraft = draft;
    this.quickNoteTextarea = null;
    this.widgets = [];
    this.widgetsEl.replaceChildren();

    if (config.showWidgets) {
      const ids = config.widgets.filter(
        (id): id is Exclude<LockWidgetId, "clock" | "date"> =>
          id !== "clock" && id !== "date",
      );
      for (const id of ids) {
        const widget = this.createWidget(id);
        this.widgets.push(widget);
        this.widgetsEl.append(widget.el);
      }
    }

    this.panelEl.hidden = !config.showWidgets || this.widgets.length === 0;
    this.root.dataset.widgets = this.panelEl.hidden ? "off" : "on";
    this.widgetsSignature = signature;

    if (hadFocus && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        if (this.destroyed) return;
        this.quickNoteTextarea?.focus({ preventScroll: true });
      });
    }
  }

  private createWidget(id: Exclude<LockWidgetId, "clock" | "date">): WidgetView {
    switch (id) {
      case "calendar":
        return this.createCalendarWidget();
      case "notes":
        return this.createNotesWidget();
      case "quickNote":
        return this.createQuickNoteWidget();
      case "system":
        return this.createSystemWidget();
      case "media":
        return this.createMediaWidget();
      case "battery":
        return this.createBatteryWidget();
      case "network":
        return this.createNetworkWidget();
      case "agent":
        return this.createAgentWidget();
      default: {
        const unreachable: never = id;
        throw new Error(`Unknown lock widget: ${String(unreachable)}`);
      }
    }
  }

  private widgetCard(
    id: LockWidgetId,
    title: string,
    iconName: string,
    body: HTMLElement,
    meta?: HTMLElement,
  ): HTMLElement {
    return h(
      "section",
      {
        class: `lock-v2-widget lock-v2-widget-${id}`,
        attrs: { role: "listitem" },
        dataset: { widget: id },
      },
      h(
        "header",
        { class: "lock-v2-widget-head" },
        h("span", { class: "lock-v2-widget-icon" }, icon(iconName, 14)),
        h("h2", { text: title }),
        meta ?? null,
      ),
      body,
    );
  }

  private createCalendarWidget(): WidgetView {
    const text = this.text;
    const weekStart = this.config.lang === "ru" ? 1 : 0;
    const monthEl = h("span", { class: "lock-v2-widget-meta" });
    const weekdays = h("div", {
      class: "lock-v2-calendar-weekdays",
      attrs: { "aria-hidden": "true" },
    });
    for (let index = 0; index < 7; index += 1) {
      const day = new Date(2023, 0, 1 + weekStart + index);
      weekdays.append(h("span", { text: formatWeekday(day, this.config.lang) }));
    }
    const grid = h("div", { class: "lock-v2-calendar-grid", attrs: { role: "grid" } });
    const body = h("div", { class: "lock-v2-calendar" }, weekdays, grid);
    const el = this.widgetCard("calendar", text.calendar, "calendar", body, monthEl);
    let lastKey = "";

    const update = (): void => {
      const now = safeDate(this.snapshot.time);
      const year = now.getFullYear();
      const month = now.getMonth();
      const key = `${year}:${month}:${now.getDate()}`;
      if (key === lastKey) return;
      lastKey = key;

      const label = formatMonthYear(now, this.config.lang);
      setText(monthEl, label);
      grid.setAttribute("aria-label", label);

      const first = new Date(year, month, 1);
      const offset = (first.getDay() - weekStart + 7) % 7;
      const days = new Date(year, month + 1, 0).getDate();
      const cells: HTMLElement[] = [];
      for (let index = 0; index < offset; index += 1) {
        cells.push(
          h("span", {
            class: "lock-v2-cal-day is-out",
            attrs: { role: "gridcell", "aria-hidden": "true" },
          }),
        );
      }
      for (let day = 1; day <= days; day += 1) {
        const today = day === now.getDate();
        cells.push(
          h("span", {
            class: `lock-v2-cal-day${today ? " is-today" : ""}`,
            text: String(day),
            attrs: {
              role: "gridcell",
              ...(today ? { "aria-current": "date" } : {}),
            },
          }),
        );
      }
      const tail = (7 - ((offset + days) % 7)) % 7;
      for (let index = 0; index < tail; index += 1) {
        cells.push(
          h("span", {
            class: "lock-v2-cal-day is-out",
            attrs: { role: "gridcell", "aria-hidden": "true" },
          }),
        );
      }

      const rows: HTMLElement[] = [];
      for (let index = 0; index < cells.length; index += 7) {
        const row = h("div", { class: "lock-v2-calendar-row", attrs: { role: "row" } });
        for (const cell of cells.slice(index, index + 7)) row.append(cell);
        rows.push(row);
      }
      replace(grid, ...rows);
    };

    return { id: "calendar", el, update };
  }

  private createNotesWidget(): WidgetView {
    const text = this.text;
    const list = h("div", { class: "lock-v2-notes" });
    const el = this.widgetCard("notes", text.notes, "clipboard", list);
    let lastSignature = "";

    const update = (): void => {
      const notes = (this.snapshot.notes ?? []).slice(0, 3);
      const signature = notes
        .map((note) => `${note.id}\u0001${note.title}\u0001${note.preview}`)
        .join("\u0002");
      if (signature === lastSignature) return;
      lastSignature = signature;

      if (notes.length === 0) {
        replace(list, h("p", { class: "lock-v2-empty", text: text.notesEmpty }));
        return;
      }

      replace(
        list,
        ...notes.map((note) =>
          h(
            "article",
            { class: "lock-v2-note" },
            h("span", {
              class: "lock-v2-note-title",
              text: note.title.trim() === "" ? text.untitled : note.title,
            }),
            h("span", {
              class: "lock-v2-note-preview",
              text: note.preview,
              attrs: { title: note.preview },
            }),
          ),
        ),
      );
    };

    return { id: "notes", el, update };
  }

  private createQuickNoteWidget(): WidgetView {
    const text = this.text;
    const input = h("textarea", {
      class: "lock-v2-quicknote-input",
      attrs: {
        rows: "2",
        maxlength: "2000",
        placeholder: text.quickNotePlaceholder,
        "aria-label": text.quickNotePlaceholder,
        spellcheck: "true",
      },
    }) as HTMLTextAreaElement;
    input.value = this.quickNoteDraft;
    this.quickNoteTextarea = input;

    const status = h("span", {
      class: "lock-v2-quicknote-status",
      attrs: { role: "status", "aria-live": "polite" },
    });
    const save = h(
      "button",
      { class: "lock-v2-mini-button", attrs: { type: "button" } },
      icon("check", 14),
      h("span", { text: text.save }),
    ) as HTMLButtonElement;
    const row = h("div", { class: "lock-v2-quicknote-row" }, save, status);
    const body = h("div", { class: "lock-v2-quicknote" }, input, row);
    const el = this.widgetCard("quickNote", text.quickNote, "paste", body);

    const submit = (): void => {
      void this.saveQuickNote(input, save, status);
    };
    this.listen(save, "click", submit);
    this.listen(input, "input", () => {
      this.quickNoteDraft = input.value;
    });
    this.listen(input, "keydown", (event) => {
      const keyboard = event as KeyboardEvent;
      if (keyboard.key === "Enter" && (keyboard.ctrlKey || keyboard.metaKey)) {
        event.preventDefault();
        submit();
      }
    });

    let lastAvailable = this.actions.quickNote !== undefined;
    const update = (): void => {
      const available = this.actions.quickNote !== undefined;
      input.disabled = !available || this.quickNoteBusy;
      save.disabled = !available || this.quickNoteBusy;
      save.classList.toggle("is-busy", this.quickNoteBusy);
      if (!available) {
        setText(status, text.quickNoteUnavailable);
      } else if (!lastAvailable) {
        setText(status, "");
      }
      lastAvailable = available;
    };
    update();

    return { id: "quickNote", el, update };
  }

  private async saveQuickNote(
    input: HTMLTextAreaElement,
    button: HTMLButtonElement,
    status: HTMLElement,
  ): Promise<void> {
    if (this.destroyed || this.quickNoteBusy || this.actions.quickNote === undefined) return;
    const raw = input.value;
    const value = raw.trim();
    if (value === "") {
      input.focus({ preventScroll: true });
      return;
    }

    this.quickNoteDraft = raw;
    this.quickNoteBusy = true;
    button.disabled = true;
    button.classList.add("is-busy");
    setText(status, this.text.saving);

    try {
      const result = await Promise.resolve(this.actions.quickNote(value));
      if (result === false) {
        setText(status, this.text.quickNoteFailed);
        return;
      }
      if (this.quickNoteDraft === raw) this.quickNoteDraft = "";
      if (this.quickNoteTextarea !== null && this.quickNoteTextarea.value === raw) {
        this.quickNoteTextarea.value = "";
      }
      setText(status, this.text.quickNoteSaved);
    } catch {
      setText(status, this.text.quickNoteFailed);
    } finally {
      this.quickNoteBusy = false;
      button.classList.remove("is-busy");
      if (!this.destroyed && this.quickNoteTextarea === input) {
        button.disabled = this.actions.quickNote === undefined;
        input.disabled = this.actions.quickNote === undefined;
        input.focus({ preventScroll: true });
      }
    }
  }

  private createSystemWidget(): WidgetView {
    const text = this.text;
    const makeMeter = (label: string, iconName: string): MeterView => {
      const value = h("span", { class: "lock-v2-meter-value" });
      const fill = h("span", { class: "lock-v2-meter-fill" });
      const bar = h(
        "div",
        {
          class: "lock-v2-meter-track",
          attrs: {
            role: "progressbar",
            "aria-label": label,
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-valuenow": "0",
          },
        },
        fill,
      );
      const row = h(
        "div",
        { class: "lock-v2-meter-row" },
        h(
          "div",
          { class: "lock-v2-meter-head" },
          h(
            "span",
            { class: "lock-v2-meter-label" },
            icon(iconName, 13),
            h("span", { text: label }),
          ),
          value,
        ),
        bar,
      );
      return { row, value, fill, bar };
    };

    const cpu = makeMeter(text.cpu, "monitor");
    const memory = makeMeter(text.memory, "layers");
    const body = h("div", { class: "lock-v2-system" }, cpu.row, memory.row);
    const el = this.widgetCard("system", text.system, "monitor", body);

    const update = (): void => {
      this.updateMeter(cpu, this.snapshot.cpu);
      this.updateMeter(memory, this.snapshot.memory);
    };
    update();

    return { id: "system", el, update };
  }

  private updateMeter(meter: MeterView, value: number | undefined): void {
    const valid = finiteNumber(value);
    const percent = valid ? clamp(value, 0, 100) : 0;
    const rounded = Math.round(percent);
    setText(meter.value, valid ? `${rounded}%` : this.text.unknown);
    const width = `${percent.toFixed(1)}%`;
    if (meter.fill.style.width !== width) meter.fill.style.width = width;
    meter.bar.setAttribute("aria-valuenow", valid ? String(rounded) : "0");
    meter.bar.setAttribute("aria-valuetext", valid ? `${rounded}%` : this.text.unknown);
  }

  private createMediaWidget(): WidgetView {
    const text = this.text;
    const art = h(
      "span",
      { class: "lock-v2-media-art", attrs: { "aria-hidden": "true" } },
      icon("volume", 18),
    );
    const title = h("span", { class: "lock-v2-media-title" });
    const artist = h("span", { class: "lock-v2-media-artist" });

    const previous = h(
      "button",
      {
        class: "lock-v2-media-button",
        attrs: { type: "button", title: text.previous, "aria-label": text.previous },
      },
      icon("previous", 15),
    ) as HTMLButtonElement;
    const toggle = h(
      "button",
      {
        class: "lock-v2-media-button is-primary",
        attrs: { type: "button", title: text.play, "aria-label": text.play },
      },
      icon("play", 16),
    ) as HTMLButtonElement;
    const next = h(
      "button",
      {
        class: "lock-v2-media-button",
        attrs: { type: "button", title: text.next, "aria-label": text.next },
      },
      icon("next", 15),
    ) as HTMLButtonElement;
    const controls = h("div", { class: "lock-v2-media-controls" }, previous, toggle, next);
    const body = h(
      "div",
      { class: "lock-v2-media" },
      art,
      h("div", { class: "lock-v2-media-copy" }, title, artist),
      controls,
    );
    const el = this.widgetCard("media", text.media, "volume", body);

    this.listen(previous, "click", () => this.actions.media?.("previous"));
    this.listen(toggle, "click", () => {
      const playing = this.snapshot.media?.playing === true;
      this.actions.media?.(playing ? "pause" : "play");
    });
    this.listen(next, "click", () => this.actions.media?.("next"));

    let lastPlaying: boolean | null = null;
    let lastAvailable: boolean | null = null;
    const update = (): void => {
      const media = this.snapshot.media;
      setText(title, media?.title?.trim() || text.mediaEmpty);
      setText(artist, media?.artist?.trim() || text.mediaUnknownArtist);
      const playing = media?.playing === true;
      if (playing !== lastPlaying) {
        lastPlaying = playing;
        replace(toggle, icon(playing ? "pause" : "play", 16));
        const label = playing ? text.pause : text.play;
        toggle.setAttribute("aria-label", label);
        toggle.title = label;
        art.dataset.playing = playing ? "true" : "false";
      }
      const available = this.actions.media !== undefined;
      if (available !== lastAvailable) {
        lastAvailable = available;
        previous.disabled = !available;
        toggle.disabled = !available;
        next.disabled = !available;
      }
    };
    update();

    return { id: "media", el, update };
  }

  private createBatteryWidget(): WidgetView {
    const text = this.text;
    const percent = h("span", { class: "lock-v2-battery-percent" });
    const ring = h(
      "div",
      { class: "lock-v2-battery-ring", attrs: { role: "img" } },
      percent,
    );
    const stateIcon = h("span", { class: "lock-v2-battery-state-icon" });
    const state = h("span", { class: "lock-v2-battery-state" });
    const body = h(
      "div",
      { class: "lock-v2-battery" },
      ring,
      h("div", { class: "lock-v2-battery-copy" }, stateIcon, state),
    );
    const el = this.widgetCard("battery", text.battery, "battery", body);
    let lastCharging: boolean | null = null;

    const update = (): void => {
      const battery = this.snapshot.battery;
      const valid = battery !== undefined && finiteNumber(battery.percent);
      const level = valid ? clamp(battery.percent, 0, 100) : 0;
      const charging = valid && battery.charging === true;
      setText(percent, valid ? `${Math.round(level)}%` : text.unknown);
      const levelText = `${level.toFixed(1)}%`;
      if (ring.style.getPropertyValue("--lock-v2-level") !== levelText) {
        ring.style.setProperty("--lock-v2-level", levelText);
      }
      if (charging !== lastCharging) {
        lastCharging = charging;
        el.dataset.charging = charging ? "true" : "false";
        setSlotIcon(stateIcon, charging ? "batteryCharging" : "battery", 14);
      }
      setText(state, valid ? (charging ? text.charging : text.discharging) : text.batteryUnknown);
      ring.setAttribute(
        "aria-label",
        valid ? `${text.battery}: ${Math.round(level)}%` : text.batteryUnknown,
      );
    };
    update();

    return { id: "battery", el, update };
  }

  private createNetworkWidget(): WidgetView {
    const text = this.text;
    const makeRow = (iconName: string, title: string) => {
      const iconSlot = h(
        "span",
        { class: "lock-v2-net-icon" },
        icon(iconName, 15),
      );
      const name = h("span", { class: "lock-v2-net-name", text: title });
      const state = h("span", { class: "lock-v2-net-state" });
      const dot = h("span", { class: "lock-v2-net-dot" });
      const row = h(
        "div",
        { class: "lock-v2-net-row" },
        iconSlot,
        h("div", { class: "lock-v2-net-copy" }, name, state),
        dot,
      );
      return { row, iconSlot, name, state, dot };
    };

    const network = makeRow("wifi", text.network);
    const bluetooth = makeRow("bluetooth", text.bluetooth);
    const body = h("div", { class: "lock-v2-network" }, network.row, bluetooth.row);
    const el = this.widgetCard("network", text.network, "wifi", body);

    const update = (): void => {
      const name = typeof this.snapshot.network === "string" ? this.snapshot.network.trim() : "";
      const online = name !== "";
      setText(network.name, online ? name : text.network);
      setText(network.state, online ? text.connected : text.offline);
      network.dot.classList.toggle("is-off", !online);
      setSlotIcon(network.iconSlot, online ? "wifi" : "wifiOff", 15);

      const bluetoothOn = this.snapshot.bluetooth === true;
      setText(bluetooth.state, bluetoothOn ? text.on : text.off);
      bluetooth.dot.classList.toggle("is-off", !bluetoothOn);
      setSlotIcon(bluetooth.iconSlot, "bluetooth", 15);
    };
    update();

    return { id: "network", el, update };
  }

  private createAgentWidget(): WidgetView {
    const text = this.text;
    const button = h(
      "button",
      { class: "lock-v2-agent", attrs: { type: "button" } },
      h("span", { class: "lock-v2-agent-orbit" }, icon("infinity", 20)),
      h(
        "span",
        { class: "lock-v2-agent-copy" },
        h("b", { text: text.agentCta }),
        h("small", { text: text.agentHint }),
      ),
      h("span", { class: "lock-v2-agent-go" }, icon("chevronRight", 14)),
    ) as HTMLButtonElement;
    const el = this.widgetCard("agent", text.agent, "infinity", button);

    this.listen(button, "click", () => {
      if (!button.disabled) this.actions.openAgent?.();
    });

    const update = (): void => {
      button.disabled = this.actions.openAgent === undefined;
    };
    update();

    return { id: "agent", el, update };
  }
}
