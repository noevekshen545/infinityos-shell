import { h, icon, replace } from "./dom";
import { ShellApi } from "./shell-api";
import "./vault-app.css";

type Options = {
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
  notify?: (message: string) => void;
  confirm?: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  close?: () => void;
};

type View = "all" | "favorites" | "recent" | "generator" | "settings";

type Entry = {
  id: string;
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  tags: string[];
  favorite: boolean;
  hasPassword: boolean;
  hasTotp: boolean;
  totpSecret: string;
  strength: number;
  weak: boolean;
  reused: boolean;
  updated: number;
  created: number;
};

type Security = {
  total: number;
  favorites: number;
  weak: number;
  reused: number;
  old: number;
  reusedGroups: number;
};

type GeneratorOptions = {
  length: number;
  symbols: boolean;
  digits: boolean;
  uppercase: boolean;
  lowercase: boolean;
  excludeAmbiguous: boolean;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const asBool = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "true";

const formatDate = (value: number): string => {
  if (!value) return "—";
  const date = new Date(value < 1e12 ? value * 1000 : value);
  return date.toLocaleString(undefined, {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
};

const relative = (value: number): string => {
  if (!value) return "—";
  const stamp = value < 1e12 ? value * 1000 : value;
  const diff = Math.max(0, Date.now() - stamp) / 1000;
  if (diff < 60) return "только что";
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} дн назад`;
  return formatDate(value);
};

const strengthOf = (password: string): number => {
  if (password === "") return 0;
  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/[0-9]/.test(password)) classes += 1;
  if (/[^A-Za-z0-9]/.test(password)) classes += 1;
  if (password.length >= 16 && classes >= 3) return 4;
  if (password.length >= 12 && classes >= 2) return 3;
  if (password.length >= 8 && classes >= 2) return 2;
  if (password.length >= 6) return 1;
  return 0;
};

const strengthLabel = (score: number): string =>
  ["Очень слабый", "Слабый", "Средний", "Сильный", "Отличный"][Math.max(0, Math.min(4, score))] ?? "—";

const strengthClass = (score: number): string =>
  ["bad", "bad", "warn", "good", "great"][Math.max(0, Math.min(4, score))] ?? "bad";

const hueFor = (value: string): number => {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360;
  return hash;
};

const entryOf = (value: unknown): Entry => {
  const item = asRecord(value);
  const password = asText(item.password);
  const computed = strengthOf(password);
  return {
    id: asText(item.id),
    title: asText(item.title),
    username: asText(item.username),
    password,
    url: asText(item.url),
    notes: asText(item.notes),
    tags: asArray(item.tags).map(asText).filter((tag) => tag !== ""),
    favorite: asBool(item.favorite),
    hasPassword: asBool(item.has_password) || password !== "",
    hasTotp: asBool(item.has_totp) || asText(item.totp_secret) !== "",
    totpSecret: asText(item.totp_secret),
    strength: item.strength === undefined || item.strength === null ? computed : asNumber(item.strength),
    weak: item.weak === undefined || item.weak === null ? computed <= 1 : asBool(item.weak),
    reused: asBool(item.reused),
    updated: asNumber(item.updated),
    created: asNumber(item.created),
  };
};

const securityOf = (value: unknown): Security => {
  const item = asRecord(value);
  return {
    total: asNumber(item.total),
    favorites: asNumber(item.favorites),
    weak: asNumber(item.weak),
    reused: asNumber(item.reused),
    old: asNumber(item.old),
    reusedGroups: asNumber(item.reused_groups),
  };
};

const initialOf = (title: string): string => {
  const text = title.trim();
  return text === "" ? "?" : text.slice(0, 1).toUpperCase();
};

export class VaultApp {
  private readonly options: Options;
  private readonly api: ShellApi;
  private readonly root: HTMLElement;
  private status: Record<string, unknown> = {};
  private settings: Record<string, unknown> = {};
  private entries: Entry[] = [];
  private security: Security = { total: 0, favorites: 0, weak: 0, reused: 0, old: 0, reusedGroups: 0 };
  private selectedId = "";
  private selected: Entry | null = null;
  private editing = false;
  private prefillPassword = "";
  private view: View = "all";
  private query = "";
  private tagFilter = "";
  private reveal = false;
  private error = "";
  private notice = "";
  private generated = "";
  private generator: GeneratorOptions = {
    length: 24,
    symbols: true,
    digits: true,
    uppercase: true,
    lowercase: true,
    excludeAmbiguous: false,
  };
  private busy = false;
  private saving = false;
  private removing = false;
  private writeTask: Promise<void> | null = null;
  private lastStatusAt = 0;
  private remaining = 0;
  private otpCode = "";
  private otpRemaining = 0;
  private otpFor = "";
  private otpBusy = false;
  private timer: number | undefined;
  private countdown: number | undefined;
  private noticeTimer: number | undefined;
  private closed = false;

  constructor(options: Options) {
    this.options = options;
    this.api = new ShellApi({ run: options.run });
    this.root = h("div", { class: "vault-app" });
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    void this.refresh();
    this.timer = window.setInterval(() => void this.refreshStatus(), 15_000);
    this.countdown = window.setInterval(() => this.updateCountdown(), 1000);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (this.countdown !== undefined) window.clearInterval(this.countdown);
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.timer = undefined;
    this.countdown = undefined;
    this.otpCode = "";
    this.otpRemaining = 0;
    this.otpFor = "";
    const lock = (): void => { void this.api.post("/api/vault/lock", {}); };
    // Let an in-flight save/delete reach the service before locking the vault.
    if (this.writeTask !== null) void this.writeTask.then(lock, lock);
    else lock();
    this.options.close?.();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private isUnlocked(): boolean {
    return asBool(this.status.unlocked);
  }

  private isGpg(): boolean {
    return asText(this.status.backend) !== "aes" && asBool(this.status.gpg);
  }

  private async refresh(): Promise<void> {
    if (this.closed) return;
    const status = await this.api.get<Record<string, unknown>>("/api/vault/status");
    if (this.closed) return;
    if (!status.ok) {
      this.error = status.error;
      this.status = {};
      this.render();
      return;
    }
    this.status = asRecord(status.value);
    this.error = "";
    this.remaining = asNumber(this.status.remaining);
    this.lastStatusAt = Date.now();
    const settings = await this.api.get<Record<string, unknown>>("/api/vault/settings");
    if (this.closed) return;
    if (settings.ok) this.settings = asRecord(settings.value);
    if (this.isUnlocked()) {
      const list = await this.api.get<Record<string, unknown>>("/api/vault/entries");
      if (this.closed) return;
      if (list.ok) {
        const payload = asRecord(list.value);
        this.entries = asArray(payload.entries).map(entryOf);
        this.security = securityOf(payload.security);
      } else {
        this.entries = [];
        this.security = { total: 0, favorites: 0, weak: 0, reused: 0, old: 0, reusedGroups: 0 };
      }
      if (this.selectedId !== "") {
        const found = this.entries.find((entry) => entry.id === this.selectedId);
        if (found !== undefined && !this.editing) {
          this.selected = found.password !== "" ? found : null;
          if (this.selected === null) void this.openEntry(this.selectedId);
        }
      }
    } else {
      this.entries = [];
      this.security = { total: 0, favorites: 0, weak: 0, reused: 0, old: 0, reusedGroups: 0 };
      this.selected = null;
      this.selectedId = "";
      this.editing = false;
      this.reveal = false;
    }
    this.render();
  }

  private async refreshStatus(): Promise<void> {
    if (this.closed) return;
    const result = await this.api.get<Record<string, unknown>>("/api/vault/status");
    if (this.closed || !result.ok) return;
    const next = asRecord(result.value);
    this.remaining = asNumber(next.remaining);
    this.lastStatusAt = Date.now();
    const wasUnlocked = this.isUnlocked();
    this.status = next;
    if (wasUnlocked !== this.isUnlocked()) {
      await this.refresh();
      return;
    }
    if (this.isUnlocked()) this.updateCountdown();
    else this.render();
  }

  private remainingSeconds(): number {
    if (!this.isUnlocked()) return 0;
    return Math.max(0, this.remaining - (Date.now() - this.lastStatusAt) / 1000);
  }

  private updateCountdown(): void {
    for (const node of this.root.querySelectorAll<HTMLElement>("[data-vault-countdown]")) {
      node.textContent = this.countdownText();
    }
    if (this.otpFor !== "" && this.otpRemaining > 0) {
      this.otpRemaining -= 1;
      if (this.otpRemaining <= 0) {
        const id = this.selected?.id ?? "";
        this.otpFor = "";
        void this.refreshOtp(id);
      }
      this.updateOtp();
    }
  }

  private updateOtp(): void {
    for (const node of this.root.querySelectorAll<HTMLInputElement>("[data-vault-otp-code]")) {
      node.value = this.otpCode === "" ? "••••••" : this.otpCode;
    }
    for (const node of this.root.querySelectorAll<HTMLElement>("[data-vault-otp-remaining]")) {
      node.textContent = this.otpRemaining > 0 ? `${this.otpRemaining}s` : "";
    }
  }

  private async refreshOtp(id: string): Promise<void> {
    if (id === "" || this.otpBusy || !this.isUnlocked()) return;
    if (this.otpFor === id && this.otpRemaining > 0) {
      this.updateOtp();
      return;
    }
    this.otpBusy = true;
    const result = await this.api.get<Record<string, unknown>>(
      `/api/vault/totp?id=${encodeURIComponent(id)}`,
    );
    this.otpBusy = false;
    if (this.closed) return;
    if (!result.ok) {
      this.otpCode = "";
      this.otpRemaining = 0;
      this.otpFor = "";
      this.updateOtp();
      return;
    }
    const value = asRecord(result.value);
    if (value.ok === false) {
      this.otpCode = "";
      this.otpRemaining = 0;
      this.otpFor = "";
      this.updateOtp();
      return;
    }
    this.otpCode = asText(value.code);
    this.otpRemaining = Math.max(0, asNumber(value.remaining));
    this.otpFor = id;
    this.updateOtp();
  }

  private countdownText(): string {
    const seconds = Math.floor(this.remainingSeconds());
    if (seconds <= 0) return this.l("сейчас", "now");
    if (seconds < 90) return `${seconds} ${this.l("сек", "s")}`;
    const minutes = Math.round(seconds / 60);
    return `${minutes} ${this.l("мин", "min")}`;
  }

  private render(): void {
    if (this.closed) return;
    if (this.error !== "" && Object.keys(this.status).length === 0) {
      this.renderError();
      return;
    }
    if (!asBool(this.status.exists)) {
      this.renderCreateAuth();
      return;
    }
    if (!this.isUnlocked()) {
      this.renderUnlockAuth();
      return;
    }
    this.renderDashboard();
  }

  private showNotice(message: string, kind: "info" | "good" | "warn" | "bad" = "info"): void {
    if (this.closed) return;
    this.notice = message;
    if (this.noticeTimer !== undefined) window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice = "";
      const node = this.root.querySelector<HTMLElement>(".vault-notice");
      if (node !== null) node.textContent = "";
      this.noticeTimer = undefined;
    }, 8000);
    const node = this.root.querySelector<HTMLElement>(".vault-notice");
    if (node !== null) {
      node.textContent = message;
      node.className = `vault-notice ${kind}`;
    }
  }

  private renderError(): void {
    replace(
      this.root,
      h(
        "div",
        { class: "vault-auth" },
        h(
          "section",
          { class: "vault-auth-hero" },
          this.brandBlock(),
          h("span", { class: "vault-auth-mark" }, icon("warning", 34)),
          h("h1", { text: this.l("Нет связи с сервисом", "The service is unreachable") }),
          h("p", { text: this.l("Проверьте, запущен ли InfinityOS Shell на 127.0.0.1:8787.", "Check that the InfinityOS Shell is running at 127.0.0.1:8787.") }),
          h("div", { class: "vault-auth-backend" }, h("span", { class: "vault-backend-pill bad", text: "offline" })),
        ),
        h(
          "section",
          { class: "vault-auth-card" },
          h("h2", { text: this.l("Повторить попытку", "Try again") }),
          h("p", { class: "vault-note", text: this.error }),
          h("button", { class: "vault-primary wide", attrs: { type: "button" }, on: { click: () => void this.refresh() } }, icon("refresh", 15), h("span", { text: this.l("Обновить", "Refresh") })),
        ),
      ),
    );
  }

  private brandBlock(): HTMLElement {
    return h(
      "div",
      { class: "vault-brand" },
      h("span", { class: "vault-brand-mark", text: "∞" }),
      h("div", {}, h("b", { text: "InfinityOS" }), h("span", { text: "vault" })),
    );
  }

  private backendLabel(): string {
    return this.isGpg() ? this.l("GnuPG · AES-256", "GnuPG · AES-256") : this.l("AES-256 · fallback", "AES-256 · fallback");
  }

  private authPoints(): HTMLElement {
    const points: [string, string][] = [
      [this.l("GnuPG AES-256", "GnuPG AES-256"), this.l("Стандартное шифрование OpenPGP", "Standard OpenPGP encryption")],
      [this.l("Мастер-пароль", "Master password"), this.l("Не сохраняется на диск", "Never written to disk")],
      [this.l("Автоблокировка", "Auto-lock"), `${Math.round(asNumber(this.settings.auto_lock) || 600) / 60} ${this.l("мин", "min")}`],
    ];
    return h(
      "div",
      { class: "vault-auth-points" },
      ...points.map(([title, text]) =>
        h("div", { class: "vault-auth-point" }, h("span", { class: "vault-auth-point-icon" }, icon("shield", 16)), h("div", {}, h("b", { text: title }), h("span", { text }))),
      ),
    );
  }

  private passwordField(placeholder: string, autocomplete = "current-password"): { wrap: HTMLElement; input: HTMLInputElement } {
    const input = h("input", {
      class: "vault-input",
      attrs: { type: "password", placeholder, autocomplete, spellcheck: "false" },
    }) as HTMLInputElement;
    const button = h("button", {
      class: "vault-input-eye",
      attrs: { type: "button", title: this.l("Показать пароль", "Show password") },
      on: { click: () => {
        input.type = input.type === "password" ? "text" : "password";
        replace(button, icon(input.type === "password" ? "eye" : "eyeOff", 15));
      } },
    }, icon("eye", 15));
    return { wrap: h("div", { class: "vault-input-wrap" }, input, button), input };
  }

  private renderCreateAuth(): void {
    const password = this.passwordField(this.l("Мастер-пароль", "Master password"), "new-password");
    const repeat = this.passwordField(this.l("Повторите пароль", "Repeat password"), "new-password");
    const meter = h("div", { class: "vault-strength" }, h("span"), h("span"), h("span"), h("span"));
    const meterText = h("small", { class: "vault-strength-text", text: this.l("Минимум 8 символов", "At least 8 characters") });
    const update = (): void => {
      const score = strengthOf(password.input.value);
      const spans = [...meter.querySelectorAll<HTMLElement>("span")];
      spans.forEach((span, index) => span.className = index < score ? `on ${strengthClass(score)}` : "");
      meterText.textContent = password.input.value === ""
        ? this.l("Минимум 8 символов", "At least 8 characters")
        : `${strengthLabel(score)} · ${password.input.value.length} ${this.l("симв.", "chars")}`;
    };
    password.input.addEventListener("input", update);
    const submit = async (): Promise<void> => {
      if (password.input.value.length < 8) {
        this.error = this.l("Мастер-пароль должен быть не короче 8 символов", "The master password must be at least 8 characters");
        this.renderCreateAuth();
        return;
      }
      if (password.input.value !== repeat.input.value) {
        this.error = this.l("Пароли не совпадают", "The passwords do not match");
        this.renderCreateAuth();
        return;
      }
      this.busy = true;
      const result = await this.api.post<Record<string, unknown>>("/api/vault/create", { password: password.input.value });
      this.busy = false;
      if (this.closed) return;
      if (!result.ok) {
        this.error = result.error;
        this.renderCreateAuth();
        return;
      }
      this.error = "";
      this.options.notify?.(this.l("Хранилище создано", "Vault created"));
      await this.refresh();
    };
    const onEnter = (event: KeyboardEvent): void => {
      if (event.key === "Enter") void submit();
    };
    password.input.addEventListener("keydown", onEnter);
    repeat.input.addEventListener("keydown", onEnter);
    replace(
      this.root,
      h(
        "div",
        { class: "vault-auth" },
        h(
          "section",
          { class: "vault-auth-hero" },
          this.brandBlock(),
          h("span", { class: "vault-auth-mark" }, icon("lock", 34)),
          h("h1", { text: this.l("Пароли под защитой", "Passwords, protected") }),
          h("p", { text: this.l("Создайте мастер-пароль — он будет единственным ключом к вашему хранилищу. Мы не храним его и не сможем восстановить.", "Create a master password — it is the only key to your vault. It is never stored and cannot be recovered.") }),
          this.authPoints(),
          h("div", { class: "vault-auth-backend" }, h("span", { class: `vault-backend-pill ${this.isGpg() ? "good" : "warn"}`, text: this.backendLabel() })),
        ),
        h(
          "section",
          { class: "vault-auth-card" },
          h("div", { class: "vault-auth-card-head" }, h("h2", { text: this.l("Создать хранилище", "Create vault") }), h("span", { class: "vault-step", text: "01" })),
          h("p", { class: "vault-note", text: this.l("Придумайте надёжный мастер-пароль. Восстановление забытого пароля невозможно.", "Choose a strong master password. A forgotten password cannot be recovered.") }),
          this.error === "" ? null : h("div", { class: "vault-banner bad" }, icon("warning", 14), h("span", { text: this.error })),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Мастер-пароль", "Master password") }), password.wrap),
          meter,
          meterText,
          h("label", { class: "vault-field" }, h("span", { text: this.l("Повторите пароль", "Repeat password") }), repeat.wrap),
          h("button", { class: "vault-primary wide", attrs: { type: "button", ...(this.busy ? { disabled: "disabled" } : {}) }, on: { click: () => void submit() } },
            icon("lock", 15), h("span", { text: this.l("Создать хранилище", "Create vault") })),
          h("p", { class: "vault-hint", text: this.l("Совет: используйте длинную фразу из нескольких слов.", "Tip: use a long passphrase made of several words.") }),
        ),
      ),
    );
    window.setTimeout(() => password.input.focus(), 60);
  }

  private renderUnlockAuth(): void {
    const password = this.passwordField(this.l("Мастер-пароль", "Master password"));
    const submit = async (): Promise<void> => {
      if (password.input.value === "") return;
      this.busy = true;
      const result = await this.api.post<Record<string, unknown>>("/api/vault/unlock", { password: password.input.value });
      this.busy = false;
      if (this.closed) return;
      if (!result.ok) {
        this.error = result.error;
        this.renderUnlockAuth();
        return;
      }
      this.error = "";
      this.view = "all";
      await this.refresh();
    };
    password.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") void submit();
    });
    const legacy = asBool(this.status.legacy);
    replace(
      this.root,
      h(
        "div",
        { class: "vault-auth" },
        h(
          "section",
          { class: "vault-auth-hero locked" },
          this.brandBlock(),
          h("span", { class: "vault-auth-mark" }, icon("lock", 34)),
          h("h1", { text: this.l("Хранилище заблокировано", "Vault locked") }),
          h("p", { text: this.l("Введите мастер-пароль, чтобы открыть записи. Он не сохраняется на диск.", "Enter the master password to open the entries. It is never written to disk.") }),
          this.authPoints(),
          h("div", { class: "vault-auth-backend" },
            h("span", { class: `vault-backend-pill ${this.isGpg() ? "good" : "warn"}`, text: this.backendLabel() }),
            legacy ? h("span", { class: "vault-backend-pill warn", text: this.l("перенос из AES", "AES migration") }) : null,
          ),
        ),
        h(
          "section",
          { class: "vault-auth-card" },
          h("div", { class: "vault-auth-card-head" }, h("h2", { text: this.l("Открыть хранилище", "Unlock vault") }), h("span", { class: "vault-step", text: "02" })),
          h("p", { class: "vault-note", text: this.l(`Данные зашифрованы · автоблокировка ${Math.round(asNumber(this.status.autolock_seconds) || 600) / 60} мин.`, `Data is encrypted · auto-lock ${Math.round(asNumber(this.status.autolock_seconds) || 600) / 60} min.`) }),
          this.error === "" ? null : h("div", { class: "vault-banner bad" }, icon("warning", 14), h("span", { text: this.error })),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Мастер-пароль", "Master password") }), password.wrap),
          h("button", { class: "vault-primary wide", attrs: { type: "button", ...(this.busy ? { disabled: "disabled" } : {}) }, on: { click: () => void submit() } },
            icon("lock", 15), h("span", { text: this.l("Открыть", "Unlock") })),
          legacy
            ? h("div", { class: "vault-banner info" }, icon("info", 14), h("span", { text: this.l("Старое AES-хранилище будет автоматически перенесено в GnuPG после успешной разблокировки.", "The legacy AES vault will be migrated to GnuPG after a successful unlock.") }))
            : h("p", { class: "vault-hint", text: this.l("Пароли расшифровываются локально. GnuPG не отправляет данные в сеть.", "Passwords are decrypted locally. GnuPG never sends data to the network.") }),
        ),
      ),
    );
    window.setTimeout(() => password.input.focus(), 60);
  }

  private navCount(view: View): number {
    if (view === "favorites") return this.security.favorites;
    if (view === "all") return this.entries.length;
    return 0;
  }

  private renderDashboard(): void {
    const views: { id: View; ru: string; en: string; icon: string }[] = [
      { id: "all", ru: "Все записи", en: "All entries", icon: "layers" },
      { id: "favorites", ru: "Избранное", en: "Favorites", icon: "pin" },
      { id: "recent", ru: "Недавние", en: "Recent", icon: "clock" },
      { id: "generator", ru: "Генератор", en: "Generator", icon: "refresh" },
      { id: "settings", ru: "Настройки", en: "Settings", icon: "settings" },
    ];
    const nav = h("nav", { class: "vault-nav" });
    for (const item of views) {
      const count = this.navCount(item.id);
      nav.append(
        h(
          "button",
          {
            class: `vault-nav-item ${this.view === item.id ? "active" : ""}`,
            attrs: { type: "button" },
            on: { click: () => { this.view = item.id; this.editing = false; this.selected = null; this.selectedId = ""; this.render(); } },
          },
          icon(item.icon, 16),
          h("span", { class: "vault-nav-label", text: this.l(item.ru, item.en) }),
          count > 0 ? h("span", { class: "vault-nav-count", text: String(count) }) : null,
        ),
      );
    }
    const rail = h(
      "aside",
      { class: "vault-rail" },
      this.brandBlock(),
      h("div", { class: "vault-nav-label rail-label", text: this.l("Хранилище", "Vault") }),
      nav,
      h(
        "div",
        { class: "vault-rail-foot" },
        h("span", { class: "vault-rail-label", text: this.l("Статус", "Status") }),
        h("span", { class: "vault-rail-status" }, h("i", { class: "on" }), h("span", { text: this.l("Открыто", "Unlocked") })),
        h("span", { class: "vault-rail-label", text: this.l("Автоблокировка", "Auto-lock") }),
        h("b", { attrs: { "data-vault-countdown": "true" }, text: this.countdownText() }),
        h("span", { class: "vault-rail-backend", text: this.backendLabel() }),
        h("button", { class: "vault-ghost wide", attrs: { type: "button" }, on: { click: () => void this.lock() } }, icon("lock", 14), h("span", { text: this.l("Заблокировать", "Lock") })),
      ),
    );
    const topbar = h(
      "header",
      { class: "vault-topbar" },
      h("div", { class: "vault-breadcrumb" }, h("span", { text: "InfinityOS" }), icon("chevronRight", 12), h("b", { text: this.l("Пароли", "Passwords") })),
      h(
        "div",
        { class: "vault-topbar-actions" },
        h("span", { class: "vault-status-pill good" }, icon("shield", 12), h("span", { text: this.l("Защищено", "Protected") })),
        h("button", { class: "vault-icon-button", attrs: { type: "button", title: this.l("Обновить", "Refresh") }, on: { click: () => void this.refresh() } }, icon("refresh", 15)),
        h("button", { class: "vault-icon-button", attrs: { type: "button", title: this.l("Заблокировать", "Lock") }, on: { click: () => void this.lock() } }, icon("lock", 15)),
      ),
    );
    const head = h("header", { class: "vault-view-head" }, h("div", {}, this.viewTitle(), this.viewSub()), this.viewActions());
    const content = h("div", { class: "vault-content" });
    replace(
      this.root,
      h("div", { class: "vault-dashboard" }, rail, h("main", { class: "vault-main" }, topbar, head, h("p", { class: `vault-notice ${this.notice === "" ? "" : "good"}`, text: this.notice }), content)),
    );
    switch (this.view) {
      case "all":
      case "favorites":
      case "recent":
        this.renderEntries(content);
        break;
      case "generator":
        this.renderGenerator(content);
        break;
      case "settings":
        this.renderSettings(content);
        break;
    }
    this.updateCountdown();
  }

  private viewTitle(): HTMLElement {
    const titles: Record<View, [string, string]> = {
      all: ["Все записи", "All entries"],
      favorites: ["Избранное", "Favorites"],
      recent: ["Недавние", "Recent"],
      generator: ["Генератор паролей", "Password generator"],
      settings: ["Настройки хранилища", "Vault settings"],
    };
    const title = titles[this.view];
    return h("h1", { text: this.l(title[0], title[1]) });
  }

  private viewSub(): HTMLElement {
    const texts: Record<View, [string, string]> = {
      all: ["Логины, пароли и заметки в одном защищённом месте.", "Logins, passwords and notes in one protected place."],
      favorites: ["Быстрый доступ к важным записям.", "Quick access to important entries."],
      recent: ["Последние изменённые записи.", "Recently updated entries."],
      generator: ["Создайте пароль нужной длины и сложности.", "Create a password with the right length and complexity."],
      settings: ["Автоблокировка, мастер-пароль и состояние backend.", "Auto-lock, master password and backend state."],
    };
    const text = texts[this.view];
    return h("p", { text: this.l(text[0], text[1]) });
  }

  private viewActions(): HTMLElement {
    const actions = h("div", { class: "vault-view-actions" });
    if (this.view === "all" || this.view === "favorites" || this.view === "recent") {
      actions.append(
        this.primary(this.l("Добавить", "Add"), () => { this.editing = true; this.selected = null; this.selectedId = ""; this.prefillPassword = ""; this.render(); }, "plus"),
      );
    }
    if (this.view !== "generator") {
      actions.append(this.ghost(this.l("Генератор", "Generator"), () => { this.view = "generator"; this.render(); }, "refresh"));
    }
    return actions;
  }

  private primary(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h("button", { class: "vault-primary", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
  }

  private ghost(label: string, run: () => void, iconName: string): HTMLButtonElement {
    return h("button", { class: "vault-ghost", attrs: { type: "button" }, on: { click: run } }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
  }

  private stat(label: string, value: string, hint: string, tone: string): HTMLElement {
    return h("article", { class: `vault-stat ${tone}` }, h("small", { text: label }), h("b", { text: value }), h("span", { text: hint }));
  }

  private visibleEntries(): Entry[] {
    const needle = this.query.trim().toLowerCase();
    let items = [...this.entries];
    if (this.view === "favorites") items = items.filter((entry) => entry.favorite);
    if (this.view === "recent") items.sort((a, b) => b.updated - a.updated);
    if (this.tagFilter !== "") items = items.filter((entry) => entry.tags.includes(this.tagFilter));
    if (needle !== "") {
      items = items.filter((entry) => `${entry.title} ${entry.username} ${entry.url} ${entry.tags.join(" ")}`.toLowerCase().includes(needle));
    }
    return items;
  }

  private tags(): string[] {
    const set = new Set<string>();
    for (const entry of this.entries) for (const tag of entry.tags) set.add(tag);
    return [...set].sort();
  }

  private renderEntries(content: HTMLElement): void {
    const stats = h(
      "div",
      { class: "vault-stats" },
      this.stat(this.l("Всего", "Total"), String(this.security.total), this.l("записей", "entries"), "accent"),
      this.stat(this.l("Избранное", "Favorites"), String(this.security.favorites), this.l("важных", "important"), "violet"),
      this.stat(this.l("Слабые", "Weak"), String(this.security.weak), this.l("паролей", "passwords"), "bad"),
      this.stat(this.l("Повторы", "Reused"), String(this.security.reused), this.l("паролей", "passwords"), "warn"),
    );
    const toolbar = h(
      "div",
      { class: "vault-toolbar" },
      h("label", { class: "vault-search" }, icon("search", 14), h("input", {
        attrs: { type: "search", placeholder: this.l("Поиск по названию, логину, тегу…", "Search title, login, tag…"), value: this.query },
        on: { input: (event) => {
          const value = (event.target as HTMLInputElement).value;
          this.query = value;
          const host = this.root.querySelector<HTMLElement>(".vault-content");
          if (host !== null) this.renderEntries(host);
          const next = this.root.querySelector<HTMLInputElement>(".vault-search input");
          if (next !== null) {
            next.focus();
            next.setSelectionRange(value.length, value.length);
          }
        } },
      })),
      h("div", { class: "vault-tag-filters" },
        h("button", { class: `vault-filter ${this.tagFilter === "" ? "active" : ""}`, attrs: { type: "button" }, on: { click: () => { this.tagFilter = ""; this.renderEntries(this.root.querySelector(".vault-content") as HTMLElement); } } }, h("span", { text: this.l("Все", "All") })),
        ...this.tags().map((tag) => h("button", {
          class: `vault-filter ${this.tagFilter === tag ? "active" : ""}`,
          attrs: { type: "button" },
          on: { click: () => { this.tagFilter = tag; this.renderEntries(this.root.querySelector(".vault-content") as HTMLElement); } },
        }, icon("tag", 10), h("span", { text: tag }))),
      ),
    );
    const items = this.visibleEntries();
    const list = h(
      "section",
      { class: "vault-list-panel" },
      h("div", { class: "vault-list-head" },
        h("div", {}, h("h3", { text: this.view === "favorites" ? this.l("Избранное", "Favorites") : this.view === "recent" ? this.l("Недавние", "Recent") : this.l("Записи", "Entries") }), h("p", { text: this.l(`${items.length} из ${this.entries.length}`, `${items.length} of ${this.entries.length}`) })),
      ),
      ...(items.length === 0
        ? [h("div", { class: "vault-empty" }, icon("search", 26), h("b", { text: this.l("Ничего не найдено", "Nothing found") }), h("span", { text: this.l("Измените фильтр или добавьте новую запись.", "Change the filter or add a new entry.") }), this.primary(this.l("Добавить", "Add"), () => { this.editing = true; this.selected = null; this.selectedId = ""; this.render(); }, "plus"))]
        : items.map((entry) => this.entryRow(entry))),
    );
    const detail = this.editing ? this.editor(this.selected ?? undefined) : this.detail();
    const split = h("div", { class: "vault-split" }, list, detail);
    if (this.editing) replace(content, stats, split);
    else replace(content, stats, toolbar, split);
  }

  private entryRow(entry: Entry): HTMLElement {
    const active = entry.id === this.selectedId;
    return h(
      "article",
      {
        class: `vault-row ${active ? "active" : ""}`.trim(),
        on: { click: () => { this.selectedId = entry.id; this.editing = false; this.reveal = false; void this.openEntry(entry.id); } },
      },
      h("span", { class: "vault-row-icon", style: `--hue:${hueFor(entry.title)}`, text: initialOf(entry.title) }),
      h("div", { class: "vault-row-main" },
        h("b", { text: entry.title || this.l("Без названия", "Untitled") }),
        h("small", {}, h("span", { text: entry.username || entry.url || "—" }), ...entry.tags.slice(0, 2).map((tag) => h("span", { class: "vault-row-tag", text: tag }))),
      ),
      h("span", { class: `vault-strength-dot ${strengthClass(entry.strength)}`.trim(), attrs: { title: strengthLabel(entry.strength) } }),
      h("button", { class: `vault-favorite ${entry.favorite ? "on" : ""}`.trim(), attrs: { type: "button", title: this.l("Избранное", "Favorite") }, on: { click: (event) => { event.stopPropagation(); void this.toggleFavorite(entry); } } }, icon("pin", 13)),
      h("span", { class: "vault-row-time", text: relative(entry.updated) }),
    );
  }

  private detail(): HTMLElement {
    if (this.selected === null) {
      return h("aside", { class: "vault-detail" }, h("div", { class: "vault-empty detail" }, icon("lock", 26), h("b", { text: this.l("Выберите запись", "Select an entry") }), h("span", { text: this.l("Пароль, логин и заметки появятся здесь.", "The password, login and notes will appear here.") })));
    }
    const entry = this.selected;
    if (entry.hasTotp) queueMicrotask(() => void this.refreshOtp(entry.id));
    const password = entry.password;
    const show = this.reveal ? password : "•".repeat(Math.min(16, Math.max(8, password.length)));
    return h(
      "aside",
      { class: "vault-detail" },
      h("div", { class: "vault-detail-cover", style: `--hue:${hueFor(entry.title)}` },
        h("span", { class: "vault-detail-icon", text: initialOf(entry.title) }),
        h("div", { class: "vault-detail-title" }, h("b", { text: entry.title }), h("span", { text: entry.username || entry.url || this.l("Запись", "Entry") })),
        h("button", { class: `vault-favorite large ${entry.favorite ? "on" : ""}`.trim(), attrs: { type: "button", title: this.l("Избранное", "Favorite") }, on: { click: () => void this.toggleFavorite(entry) } }, icon("pin", 15)),
      ),
      h("div", { class: `vault-strength-banner ${strengthClass(entry.strength)}`.trim() },
        icon("shield", 14),
        h("span", { text: strengthLabel(entry.strength) }),
        entry.reused ? h("em", { text: this.l("повторяется", "reused") }) : null,
      ),
      h("div", { class: "vault-field-row" },
        h("label", { class: "vault-field" }, h("span", { text: this.l("Логин", "Login") }), h("div", { class: "vault-value-row" }, h("input", { class: "vault-input", attrs: { type: "text", value: entry.username, readonly: "readonly" } }), this.iconButton("clipboard", this.l("Копировать логин", "Copy login"), () => void this.copy(entry.username)))),
        h("label", { class: "vault-field" }, h("span", { text: this.l("Пароль", "Password") }), h("div", { class: "vault-value-row" }, h("input", { class: "vault-input mono", attrs: { type: "text", value: show, readonly: "readonly" } }), this.iconButton(this.reveal ? "eyeOff" : "eye", this.l("Показать пароль", "Show password"), () => { this.reveal = !this.reveal; this.render(); }), this.iconButton("clipboard", this.l("Копировать пароль", "Copy password"), () => void this.copy(password)))),
      ),
      entry.hasTotp
        ? h(
            "div",
            { class: "vault-otp" },
            h(
              "div",
              { class: "vault-otp-head" },
              icon("shield", 14),
              h("b", { text: "TOTP" }),
              h("span", {
                class: "vault-otp-timer",
                dataset: { vaultOtpRemaining: "true" },
                text: this.otpFor === entry.id ? `${this.otpRemaining}s` : "",
              }),
            ),
            h(
              "div",
              { class: "vault-value-row" },
              h("input", {
                class: "vault-input mono vault-otp-code",
                attrs: {
                  type: "text",
                  readonly: "readonly",
                  value: this.otpFor === entry.id ? this.otpCode : "••••••",
                },
                dataset: { vaultOtpCode: "true" },
              }),
              this.iconButton("clipboard", this.l("Копировать код", "Copy code"), () =>
                void this.copy(this.otpCode),
              ),
            ),
          )
        : null,
      h("label", { class: "vault-field" }, h("span", { text: this.l("Сайт", "Website") }), h("div", { class: "vault-value-row" }, h("input", { class: "vault-input", attrs: { type: "text", value: entry.url, readonly: "readonly" } }), entry.url !== "" ? this.iconButton("globe", this.l("Открыть сайт", "Open website"), () => void this.options.run(["xdg-open", entry.url])) : null, entry.url !== "" ? this.iconButton("clipboard", this.l("Копировать ссылку", "Copy link"), () => void this.copy(entry.url)) : null)),
      entry.tags.length > 0 ? h("div", { class: "vault-detail-tags" }, ...entry.tags.map((tag) => h("span", { class: "vault-chip", text: tag }))) : null,
      entry.notes !== "" ? h("div", { class: "vault-notes" }, h("span", { text: this.l("Заметки", "Notes") }), h("p", { text: entry.notes })) : null,
      h("dl", { class: "vault-facts" },
        h("div", {}, h("dt", { text: this.l("Создана", "Created") }), h("dd", { text: formatDate(entry.created) })),
        h("div", {}, h("dt", { text: this.l("Изменена", "Updated") }), h("dd", { text: relative(entry.updated) })),
        h("div", {}, h("dt", { text: "ID", }), h("dd", { text: entry.id.slice(0, 12) })),
      ),
      h("div", { class: "vault-detail-actions" },
        this.primary(this.l("Изменить", "Edit"), () => { this.editing = true; this.selected = entry; this.render(); }, "type"),
        this.ghost(this.l("Удалить", "Delete"), () => void this.remove(entry), "trash"),
      ),
    );
  }

  private iconButton(iconName: string, title: string, run: () => void): HTMLButtonElement {
    return h("button", { class: "vault-icon-button", attrs: { type: "button", title }, on: { click: run } }, icon(iconName, 14)) as HTMLButtonElement;
  }

  private editor(entry?: Entry): HTMLElement {
    const current = entry ?? null;
    const title = h("input", { class: "vault-input", attrs: { type: "text", placeholder: this.l("Название", "Title"), value: current?.title ?? "" } }) as HTMLInputElement;
    const username = h("input", { class: "vault-input", attrs: { type: "text", placeholder: this.l("Логин или e-mail", "Login or e-mail"), value: current?.username ?? "" } }) as HTMLInputElement;
    const password = h("input", { class: "vault-input mono", attrs: { type: "text", placeholder: this.l("Пароль", "Password"), value: current?.password ?? this.prefillPassword, spellcheck: "false" } }) as HTMLInputElement;
    this.prefillPassword = "";
    const url = h("input", { class: "vault-input", attrs: { type: "url", placeholder: this.l("Сайт", "Website"), value: current?.url ?? "" } }) as HTMLInputElement;
    const tags = h("input", { class: "vault-input", attrs: { type: "text", placeholder: this.l("Теги через запятую", "Tags separated by commas"), value: current?.tags.join(", ") ?? "" } }) as HTMLInputElement;
    const totp = h("input", { class: "vault-input mono", attrs: { type: "text", placeholder: this.l("TOTP-секрет (Base32)", "TOTP secret (Base32)"), value: current?.totpSecret ?? "", spellcheck: "false" } }) as HTMLInputElement;
    const notes = h("textarea", { class: "vault-textarea", attrs: { placeholder: this.l("Заметки", "Notes"), spellcheck: "false" }, text: current?.notes ?? "" }) as HTMLTextAreaElement;
    const favorite = h("input", { attrs: { type: "checkbox", ...(current?.favorite ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    const meter = h("div", { class: "vault-strength" }, h("span"), h("span"), h("span"), h("span"));
    const meterText = h("small", { class: "vault-strength-text", text: strengthLabel(strengthOf(password.value)) });
    const update = (): void => {
      const score = strengthOf(password.value);
      [...meter.querySelectorAll<HTMLElement>("span")].forEach((span, index) => span.className = index < score ? `on ${strengthClass(score)}` : "");
      meterText.textContent = password.value === "" ? this.l("Пароль не задан", "No password") : `${strengthLabel(score)} · ${password.value.length} ${this.l("симв.", "chars")}`;
    };
    password.addEventListener("input", update);
    update();
    const generate = async (): Promise<void> => {
      const result = await this.api.post<Record<string, unknown>>("/api/vault/password", {
        length: 24, symbols: true, digits: true, uppercase: true, lowercase: true,
      });
      if (result.ok) {
        password.value = asText(asRecord(result.value).password);
        update();
      }
    };
    let saveButton: HTMLButtonElement | null = null;
    let cancelButton: HTMLButtonElement | null = null;
    const save = (): void => {
      if (this.saving || this.closed) return;
      if (title.value.trim() === "") {
        this.error = this.l("Нужно название записи", "An entry title is required");
        this.render();
        return;
      }
      this.saving = true;
      this.busy = true;
      if (saveButton !== null) saveButton.disabled = true;
      if (cancelButton !== null) cancelButton.disabled = true;
      const task = (async (): Promise<void> => {
        const result = await this.api.post<Record<string, unknown>>("/api/vault/save", {
          id: current?.id ?? "",
          title: title.value.trim(),
          username: username.value,
          password: password.value,
          url: url.value,
          tags: tags.value.split(",").map((tag) => tag.trim()).filter((tag) => tag !== ""),
          totp_secret: totp.value,
          notes: notes.value,
          favorite: favorite.checked,
        });
        if (this.closed) return;
        if (!result.ok) {
          this.error = result.error;
          this.render();
          return;
        }
        const saved = entryOf(asRecord(asRecord(result.value).entry));
        this.selectedId = saved.id;
        this.selected = saved;
        this.editing = false;
        this.error = "";
        this.showNotice(this.l("Запись сохранена", "Entry saved"), "good");
        this.options.notify?.(this.l("Запись сохранена", "Entry saved"));
        await this.refresh();
      })();
      this.writeTask = task;
      void task.catch((error: unknown) => {
        if (this.closed) return;
        this.error = error instanceof Error ? error.message : String(error);
        this.render();
      }).finally(() => {
        if (this.writeTask === task) this.writeTask = null;
        this.saving = false;
        this.busy = false;
        if (!this.closed) {
          if (saveButton !== null) saveButton.disabled = false;
          if (cancelButton !== null) cancelButton.disabled = false;
        }
      });
    };
    saveButton = this.primary(this.l("Сохранить", "Save"), save, "check");
    cancelButton = this.ghost(this.l("Отмена", "Cancel"), () => {
      if (this.saving) return;
      this.editing = false;
      this.selected = null;
      this.selectedId = "";
      this.error = "";
      this.render();
    }, "close");
    return h(
      "section",
      { class: "vault-editor" },
      h("div", { class: "vault-editor-head" }, h("h2", { text: current === null ? this.l("Новая запись", "New entry") : this.l("Редактировать", "Edit entry") }), h("span", { class: "vault-step", text: current === null ? "NEW" : "EDIT" })),
      this.error === "" ? null : h("div", { class: "vault-banner bad" }, icon("warning", 14), h("span", { text: this.error })),
      h("label", { class: "vault-field" }, h("span", { text: this.l("Название", "Title") }), title),
      h("div", { class: "vault-field-row" },
        h("label", { class: "vault-field" }, h("span", { text: this.l("Логин", "Login") }), username),
        h("label", { class: "vault-field" }, h("span", { text: this.l("Сайт", "Website") }), url),
      ),
      h("label", { class: "vault-field" }, h("span", { text: this.l("Пароль", "Password") }), h("div", { class: "vault-value-row" }, password, h("button", { class: "vault-ghost compact", attrs: { type: "button" }, on: { click: () => void generate() } }, icon("refresh", 13), h("span", { text: this.l("Сгенерировать", "Generate") })))),
      meter, meterText,
      h("label", { class: "vault-field" }, h("span", { text: this.l("Теги", "Tags") }), tags),
      h("label", { class: "vault-field" }, h("span", { text: this.l("TOTP-секрет", "TOTP secret") }), totp),
      h("label", { class: "vault-field" }, h("span", { text: this.l("Заметки", "Notes") }), notes),
      h("label", { class: "vault-check" }, favorite, h("span", { text: this.l("В избранное", "Favorite") })),
      h("div", { class: "vault-editor-actions" },
        saveButton,
        cancelButton,
      ),
    );
  }

  private renderGenerator(content: HTMLElement): void {
    const display = h("div", { class: "vault-generated", text: this.generated || this.l("Нажмите «Сгенерировать»", "Press Generate") });
    const length = h("input", { class: "vault-range", attrs: { type: "range", min: "8", max: "64", value: String(this.generator.length) } }) as HTMLInputElement;
    const lengthValue = h("b", { class: "vault-range-value", text: String(this.generator.length) });
    const toggle = (key: keyof GeneratorOptions, label: string): HTMLElement => {
      const input = h("input", { attrs: { type: "checkbox", ...(asBool(this.generator[key]) ? { checked: "checked" } : {}) } }) as HTMLInputElement;
      input.addEventListener("change", () => { (this.generator as unknown as Record<string, unknown>)[key] = input.checked; });
      return h("label", { class: "vault-check" }, input, h("span", { text: label }));
    };
    length.addEventListener("input", () => {
      this.generator.length = Math.max(8, Math.min(64, Number(length.value) || 24));
      lengthValue.textContent = String(this.generator.length);
    });
    const run = async (): Promise<void> => {
      const result = await this.api.post<Record<string, unknown>>("/api/vault/password", {
        length: this.generator.length,
        symbols: this.generator.symbols,
        digits: this.generator.digits,
        uppercase: this.generator.uppercase,
        lowercase: this.generator.lowercase,
        exclude_ambiguous: this.generator.excludeAmbiguous,
      });
      if (!result.ok) {
        this.showNotice(result.error, "bad");
        return;
      }
      this.generated = asText(asRecord(result.value).password);
      display.textContent = this.generated;
    };
    replace(
      content,
      h("div", { class: "vault-generator-grid" },
        h("section", { class: "vault-card vault-generator" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Новый пароль", "New password") }), h("p", { text: this.l("Создан локально, никуда не отправляется", "Created locally, never sent anywhere") })), h("span", { class: "vault-backend-pill", text: "CSPRNG" })),
          display,
          h("div", { class: "vault-generator-actions" },
            this.primary(this.l("Сгенерировать", "Generate"), () => void run(), "refresh"),
            this.ghost(this.l("Копировать", "Copy"), () => void this.copy(this.generated), "clipboard"),
            this.ghost(this.l("В новую запись", "Use in new entry"), () => { this.prefillPassword = this.generated; this.view = "all"; this.editing = true; this.selected = null; this.selectedId = ""; this.render(); }, "plus"),
          ),
        ),
        h("section", { class: "vault-card" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Параметры", "Options") }), h("p", { text: this.l("Длина и набор символов", "Length and character sets") }))),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Длина", "Length") }), h("div", { class: "vault-range-row" }, length, lengthValue)),
          h("div", { class: "vault-checks" }, toggle("lowercase", this.l("Строчные a-z", "Lowercase a-z")), toggle("uppercase", this.l("Заглавные A-Z", "Uppercase A-Z")), toggle("digits", this.l("Цифры 0-9", "Digits 0-9")), toggle("symbols", this.l("Символы", "Symbols")), toggle("excludeAmbiguous", this.l("Без похожих символов", "Exclude ambiguous"))),
        ),
      ),
      h("section", { class: "vault-card vault-generator-tip" },
        h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Как выбрать пароль", "Choosing a password") }), h("p", { text: this.l("Рекомендации по безопасности", "Security guidance") }))),
        h("div", { class: "vault-tips" },
          h("div", {}, h("b", { text: this.l("16+ символов", "16+ characters") }), h("span", { text: this.l("Длина важнее «сложных» замен букв.", "Length matters more than character substitutions.") })),
          h("div", {}, h("b", { text: this.l("Разные пароли", "Unique passwords") }), h("span", { text: this.l("Не повторяйте пароль между сервисами.", "Never reuse a password across services.") })),
          h("div", {}, h("b", { text: this.l("Менеджер", "Password manager") }), h("span", { text: this.l("Храните уникальные пароли в этом хранилище.", "Keep unique passwords in this vault.") })),
        ),
      ),
    );
  }

  private renderSettings(content: HTMLElement): void {
    const auto = h("select", { class: "vault-input" },
      ...[60, 300, 600, 900, 1800, 3600].map((value) => h("option", { attrs: { value: String(value), ...(asNumber(this.settings.auto_lock) === value ? { selected: "selected" } : {}) }, text: value < 60 ? `${value} ${this.l("сек", "s")}` : `${Math.round(value / 60)} ${this.l("мин", "min")}` })),
    ) as HTMLSelectElement;
    const oldPassword = this.passwordField(this.l("Текущий мастер-пароль", "Current master password"));
    const newPassword = this.passwordField(this.l("Новый мастер-пароль", "New master password"), "new-password");
    const repeat = this.passwordField(this.l("Повторите новый пароль", "Repeat the new password"), "new-password");
    const saveLock = async (): Promise<void> => {
      const result = await this.api.post<Record<string, unknown>>("/api/vault/settings", { auto_lock: Number(auto.value) || 600 });
      if (!result.ok) { this.showNotice(result.error, "bad"); return; }
      this.settings = asRecord(asRecord(result.value).settings);
      this.status = { ...this.status, autolock_seconds: this.settings.auto_lock };
      this.lastStatusAt = Date.now();
      this.remaining = asNumber(this.settings.auto_lock);
      this.showNotice(this.l("Автоблокировка обновлена", "Auto-lock updated"), "good");
      this.render();
    };
    const change = async (): Promise<void> => {
      if (newPassword.input.value.length < 8) { this.showNotice(this.l("Новый пароль короче 8 символов", "The new password is shorter than 8 characters"), "warn"); return; }
      if (newPassword.input.value !== repeat.input.value) { this.showNotice(this.l("Пароли не совпадают", "The passwords do not match"), "warn"); return; }
      const result = await this.api.post<Record<string, unknown>>("/api/vault/change-password", { old: oldPassword.input.value, new: newPassword.input.value });
      if (!result.ok) { this.showNotice(result.error, "bad"); return; }
      this.showNotice(this.l("Мастер-пароль изменён", "Master password changed"), "good");
      this.options.notify?.(this.l("Мастер-пароль изменён", "Master password changed"));
      oldPassword.input.value = ""; newPassword.input.value = ""; repeat.input.value = "";
      this.lastStatusAt = Date.now();
      this.remaining = asNumber(asRecord(result.value).status ? asRecord(asRecord(result.value).status).remaining : this.remaining);
    };
    replace(
      content,
      h("div", { class: "vault-settings-grid" },
        h("section", { class: "vault-card" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Автоблокировка", "Auto-lock") }), h("p", { text: this.l("Время бездействия до закрытия хранилища", "Idle time before the vault locks") }))),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Интервал", "Interval") }), auto),
          h("button", { class: "vault-primary", attrs: { type: "button" }, on: { click: () => void saveLock() } }, icon("check", 14), h("span", { text: this.l("Сохранить", "Save") })),
        ),
        h("section", { class: "vault-card" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Мастер-пароль", "Master password") }), h("p", { text: this.l("Смена ключа шифрования", "Change the encryption key") }))),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Текущий", "Current") }), oldPassword.wrap),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Новый", "New") }), newPassword.wrap),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Повтор", "Repeat") }), repeat.wrap),
          h("button", { class: "vault-primary", attrs: { type: "button" }, on: { click: () => void change() } }, icon("lock", 14), h("span", { text: this.l("Сменить пароль", "Change password") })),
        ),
        h("section", { class: "vault-card vault-backend-card" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Backend", "Backend") }), h("p", { text: this.l("Мощный консольный движок шифрования", "A powerful console encryption engine") }))),
          h("dl", { class: "vault-facts" },
            h("div", {}, h("dt", { text: this.l("Движок", "Engine") }), h("dd", { text: this.backendLabel() })),
            h("div", {}, h("dt", { text: "GnuPG" }), h("dd", { text: asText(this.status.gpg_path) || "—" })),
            h("div", {}, h("dt", { text: this.l("Хранилище", "Vault") }), h("dd", { text: asText(this.settings.vault_path) || "—" })),
            h("div", {}, h("dt", { text: this.l("Записей", "Entries") }), h("dd", { text: String(this.security.total) })),
          ),
          h("p", { class: "vault-hint", text: this.l("GnuPG — стандартный инструмент OpenPGP. Хранилище — один файл, зашифрованный AES-256.", "GnuPG is the standard OpenPGP tool. The vault is a single AES-256 encrypted file.") }),
          h("button", { class: "vault-ghost", attrs: { type: "button" }, on: { click: () => void this.lock() } }, icon("lock", 14), h("span", { text: this.l("Заблокировать сейчас", "Lock now") })),
        ),
        h("section", { class: "vault-card" },
          h("div", { class: "vault-card-head" }, h("div", {}, h("h3", { text: this.l("Резервная копия", "Backup") }), h("p", { text: this.l("Экспорт и импорт зашифрованного файла хранилища", "Export and import the encrypted vault file") }))),
          h("p", { class: "vault-hint", text: this.l("Копия остаётся зашифрованной мастер-паролем. Импорт заменяет текущее хранилище и блокирует его.", "The backup stays encrypted with the master password. Import replaces the current vault and locks it.") }),
          h("div", { class: "vault-form-row" },
            h("button", { class: "vault-primary", attrs: { type: "button" }, on: { click: () => void this.exportVault() } }, icon("download", 14), h("span", { text: this.l("Экспортировать", "Export") })),
            h("button", { class: "vault-ghost", attrs: { type: "button" }, on: { click: () => void this.importVault() } }, icon("upload", 14), h("span", { text: this.l("Импортировать", "Import") }))),
          h("label", { class: "vault-field" }, h("span", { text: this.l("Путь к копии для импорта", "Backup path to import") }),
            h("input", { class: "vault-input", attrs: { type: "text", placeholder: "~/Documents/infinityos-vault.gpg", "data-vault-import": "true" } })),
        ),
      ),
    );
  }

  private async exportVault(): Promise<void> {
    const result = await this.api.post<Record<string, unknown>>("/api/vault/export", {});
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.showNotice(asText(payload.error) || this.l("Не удалось экспортировать", "Could not export"), "bad");
      return;
    }
    this.showNotice(`${this.l("Копия сохранена", "Backup saved")}: ${asText(payload.path)}`, "good");
    this.options.notify?.(`${this.l("Копия сохранена", "Backup saved")}: ${asText(payload.path)}`);
  }

  private async importVault(): Promise<void> {
    const input = this.root.querySelector<HTMLInputElement>("[data-vault-import]");
    const path = input?.value.trim() ?? "";
    if (path === "") {
      this.showNotice(this.l("Укажите путь к резервной копии", "Enter the backup path"), "warn");
      return;
    }
    const confirmed = this.options.confirm === undefined
      ? window.confirm(this.l("Импорт заменит текущее хранилище. Продолжить?", "Import replaces the current vault. Continue?"))
      : await this.options.confirm({
          title: this.l("Импорт хранилища", "Import vault"),
          message: this.l("Текущее хранилище будет сохранено как .bak, затем заменено выбранным файлом.", "The current vault is saved as .bak, then replaced by the selected file."),
          confirmText: this.l("Импортировать", "Import"),
          cancelText: this.l("Отмена", "Cancel"),
          danger: true,
        });
    if (!confirmed) return;
    const result = await this.api.post<Record<string, unknown>>("/api/vault/import", { path });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    const payload = asRecord(result.value);
    if (payload.ok === false) {
      this.showNotice(asText(payload.error) || this.l("Не удалось импортировать", "Could not import"), "bad");
      return;
    }
    this.showNotice(this.l("Хранилище импортировано и заблокировано", "Vault imported and locked"), "good");
    this.options.notify?.(this.l("Хранилище импортировано", "Vault imported"));
    await this.refresh();
  }

  private async openEntry(id: string): Promise<void> {
    const result = await this.api.get<Record<string, unknown>>(`/api/vault/entry?id=${encodeURIComponent(id)}`);
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    const full = entryOf(asRecord(result.value).entry ?? asRecord(result.value));
    const meta = this.entries.find((entry) => entry.id === id);
    this.selected = meta === undefined
      ? full
      : { ...full, strength: meta.strength, weak: meta.weak, reused: meta.reused };
    this.selectedId = id;
    this.otpFor = "";
    this.otpCode = "";
    this.otpRemaining = 0;
    this.render();
  }

  private async toggleFavorite(entry: Entry): Promise<void> {
    let full = entry;
    if (full.password === "" && full.id !== "") {
      const result = await this.api.get<Record<string, unknown>>(`/api/vault/entry?id=${encodeURIComponent(full.id)}`);
      if (result.ok) full = entryOf(asRecord(asRecord(result.value).entry ?? result.value));
    }
    const result = await this.api.post<Record<string, unknown>>("/api/vault/save", {
      id: full.id,
      title: full.title,
      username: full.username,
      password: full.password,
      url: full.url,
      tags: full.tags,
      notes: full.notes,
      totp_secret: full.totpSecret,
      favorite: !full.favorite,
    });
    if (!result.ok) {
      this.showNotice(result.error, "bad");
      return;
    }
    if (this.selectedId === full.id) this.selected = { ...full, favorite: !full.favorite };
    await this.refresh();
  }

  private async remove(entry: Entry): Promise<void> {
    if (this.removing || this.closed) return;
    this.removing = true;
    const confirmed = this.options.confirm === undefined
      ? window.confirm(this.l("Удалить запись?", "Delete the entry?"))
      : await this.options.confirm({
          title: this.l("Удалить запись?", "Delete the entry?"),
          message: entry.title,
          detail: this.l("Пароль и заметки будут удалены из хранилища.", "The password and notes will be removed from the vault."),
          confirmText: this.l("Удалить", "Delete"),
          cancelText: this.l("Отмена", "Cancel"),
          danger: true,
        });
    if (!confirmed || this.closed) {
      this.removing = false;
      return;
    }
    const task = (async (): Promise<void> => {
      const result = await this.api.post("/api/vault/delete", { id: entry.id });
      if (this.closed) return;
      if (!result.ok) {
        this.showNotice(result.error, "bad");
        return;
      }
      this.selected = null;
      this.selectedId = "";
      this.editing = false;
      this.showNotice(this.l("Запись удалена", "Entry deleted"), "good");
      await this.refresh();
    })();
    this.writeTask = task;
    void task.catch((error: unknown) => {
      if (this.closed) return;
      this.showNotice(error instanceof Error ? error.message : String(error), "bad");
    }).finally(() => {
      if (this.writeTask === task) this.writeTask = null;
      this.removing = false;
    });
  }

  private async lock(): Promise<void> {
    await this.api.post("/api/vault/lock", {});
    this.selected = null;
    this.selectedId = "";
    this.editing = false;
    this.reveal = false;
    this.generated = "";
    this.otpCode = "";
    this.otpRemaining = 0;
    this.otpFor = "";
    await this.refresh();
  }

  private async copy(value: string): Promise<void> {
    if (value === "") return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const encoded = btoa(unescape(encodeURIComponent(value)));
      await this.options.run(["sh", "-c", `printf %s '${encoded}' | base64 -d | wl-copy`]);
    }
    this.showNotice(this.l("Скопировано", "Copied"), "good");
    this.options.notify?.(this.l("Скопировано", "Copied"));
  }
}
