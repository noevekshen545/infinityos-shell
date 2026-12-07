import { h, icon, replace } from "./dom";

/**
 * IPlay DB tab: offline ProtonDB compatibility data.
 *
 * The compact index is shipped with the shell and loaded once.  The full
 * report database is gzipped; the backend unpacks it on demand and this view
 * shows the progress.  Launch options can be applied to the selected game or
 * to IPlay's default launch settings with one click.
 */

export type DbLaunch = { v: string; n: number };
export type DbProton = { v: string; n: number };

export type DbGame = {
  id: string;
  title: string;
  tier: string;
  score?: number | null;
  confidence?: string;
  recent?: number;
  total?: number;
  last?: number;
  stale?: boolean;
  launch?: DbLaunch[];
  proton?: DbProton[];
};

export type DbReport = {
  id?: string;
  title?: string;
  t?: number;
  r?: string;
  p?: string;
  v?: string;
  l?: string;
  n?: string;
  g?: string;
  gd?: string;
  c?: string;
  o?: string;
  k?: string;
  ram?: string;
};

export type DbGameFull = DbGame & { reports?: DbReport[] };

export type DbIndex = {
  schema?: number;
  generated?: string;
  since?: string;
  stats?: {
    games?: number;
    reports?: number;
    reports_total?: number;
    recent_reports?: number;
    with_notes?: number;
    with_launch?: number;
  };
  games: DbGame[];
};

export type DbStatus = {
  ready: boolean;
  unpacking: boolean;
  progress: number;
  bytes: number;
  total: number;
  error: string;
  index: boolean;
  compressed: boolean;
};

export type DbConfig = {
  env: string[];
  args: string;
  proton: string;
  launch: string;
};

export type DbTarget = { path: string; name: string };

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  fetchJson: <T>(url: string, init?: RequestInit) => Promise<T>;
  getTargets: () => DbTarget[];
  getDefaultTarget: () => string;
  applyConfig: (target: string, config: DbConfig, game: DbGame) => Promise<boolean>;
  notify: (message: string) => void;
  openGame?: (title: string) => void;
};

const TEXT = {
  ru: {
    subtitle: "Совместимость и конфиги запуска",
    search: "Игра или appid…",
    all: "Все",
    withLaunch: "С конфигами",
    fresh: "Свежие",
    games: "игр",
    reports: "отчётов",
    configs: "конфигов",
    since: "с",
    loading: "Загрузка базы…",
    loadingHint: "Индекс ProtonDB читается из локального файла.",
    error: "Не удалось загрузить базу",
    retry: "Повторить",
    empty: "Выберите игру",
    emptyHint: "Найдите игру слева, чтобы увидеть совместимость, отчёты и конфиги запуска.",
    applyTo: "Применить к",
    defaults: "Настройки IPlay по умолчанию",
    applyBest: "Лучший конфиг",
    launchOptions: "Конфиги запуска",
    protonVersions: "Версии Proton",
    reportsTitle: "Отчёты",
    reportsHint: "Полные отчёты ProtonDB.",
    unpackTitle: "Полная база отчётов",
    unpackHint: "Сжатая база распакуется один раз и останется в профиле.",
    unpack: "Распаковать базу",
    unpacking: "Распаковка…",
    ready: "База готова",
    apply: "Применить",
    applied: "Конфиг применён",
    appliedTo: "Применено: {target}",
    applyFailed: "Не удалось применить конфиг",
    noTarget: "Сначала выберите игру в библиотеке IPlay",
    noLaunch: "Нет сохранённых конфигов",
    noProton: "Нет данных о Proton",
    noReports: "Отчётов пока нет",
    showMore: "Показать ещё",
    score: "рейтинг",
    confidence: "надёжность",
    recent: "свежие",
    total: "всего",
    appid: "appid",
    openLibrary: "Найти в библиотеке",
    clear: "Сбросить",
    source: "Данные ProtonDB · ODbL",
    generated: "сборка",
    tier: {
      platinum: "Platinum",
      gold: "Gold",
      silver: "Silver",
      bronze: "Bronze",
      borked: "Borked",
      pending: "Pending",
    } as Record<string, string>,
  },
  en: {
    subtitle: "Compatibility and launch configs",
    search: "Game or appid…",
    all: "All",
    withLaunch: "With configs",
    fresh: "Fresh",
    games: "games",
    reports: "reports",
    configs: "configs",
    since: "since",
    loading: "Loading database…",
    loadingHint: "The ProtonDB index is read from a local file.",
    error: "Could not load the database",
    retry: "Retry",
    empty: "Select a game",
    emptyHint: "Find a game on the left to see compatibility, reports and launch configs.",
    applyTo: "Apply to",
    defaults: "IPlay default settings",
    applyBest: "Best config",
    launchOptions: "Launch configs",
    protonVersions: "Proton versions",
    reportsTitle: "Reports",
    reportsHint: "Full ProtonDB reports.",
    unpackTitle: "Full reports database",
    unpackHint: "The compressed database is unpacked once into your profile.",
    unpack: "Unpack database",
    unpacking: "Unpacking…",
    ready: "Database ready",
    apply: "Apply",
    applied: "Config applied",
    appliedTo: "Applied: {target}",
    applyFailed: "Could not apply the config",
    noTarget: "Select a game in the IPlay library first",
    noLaunch: "No saved configs",
    noProton: "No Proton data",
    noReports: "No reports yet",
    showMore: "Show more",
    score: "score",
    confidence: "confidence",
    recent: "recent",
    total: "total",
    appid: "appid",
    openLibrary: "Find in library",
    clear: "Clear",
    source: "ProtonDB data · ODbL",
    generated: "built",
    tier: {
      platinum: "Platinum",
      gold: "Gold",
      silver: "Silver",
      bronze: "Bronze",
      borked: "Borked",
      pending: "Pending",
    } as Record<string, string>,
  },
} as const;

type DbText = {
  [K in keyof (typeof TEXT)["ru"]]: K extends "tier" ? Record<string, string> : string;
};

const tokenize = (value: string): string[] => {
  const tokens: string[] = [];
  let current = "";
  let quote = "";
  let escaped = false;
  let started = false;
  for (const char of value) {
    if (escaped) {
      current += char;
      escaped = false;
      started = true;
      continue;
    }
    if (char === "\\" && quote !== "'") {
      escaped = true;
      started = true;
      continue;
    }
    if (quote !== "") {
      if (char === quote) quote = "";
      else current += char;
      started = true;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      started = true;
      continue;
    }
    if (/\s/.test(char)) {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
      continue;
    }
    current += char;
    started = true;
  }
  if (escaped) current += "\\";
  if (started) tokens.push(current);
  return tokens;
};

const unique = (values: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (value === "" || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
};

/** Turn a ProtonDB launch string into IPlay environment and arguments. */
const shellQuoteArg = (value: string): string =>
  /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, "'\\''")}'`;

export const parseLaunchOption = (value: string): DbConfig => {
  const tokens = tokenize(value.trim());
  const commandIndex = tokens.indexOf("%command%");
  const before = commandIndex >= 0 ? tokens.slice(0, commandIndex) : tokens;
  const after = commandIndex >= 0 ? tokens.slice(commandIndex + 1) : [];
  const env: string[] = [];
  const args: string[] = [];
  let skipNext = false;
  let envMode = false;
  for (const token of before) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (token === "unset") {
      skipNext = true;
      continue;
    }
    if (token === "env") {
      envMode = true;
      continue;
    }
    if (envMode && (token === "-u" || token === "--unset")) {
      skipNext = true;
      continue;
    }
    if (envMode && token.startsWith("--unset=")) {
      continue;
    }
    if (envMode && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      envMode = false;
    }
    if (token === "gamemoderun" || token === "game-performance") {
      env.push("PW_USE_GAMEMODE=1");
      continue;
    }
    if (token === "mangohud") {
      env.push("PW_MANGOHUD=1");
      continue;
    }
    if (token === "gamescope") {
      env.push("PW_GAMESCOPE=1");
      continue;
    }
    if (token === "prime-run") {
      env.push(
        "__NV_PRIME_RENDER_OFFLOAD=1",
        "__GLX_VENDOR_LIBRARY_NAME=nvidia",
        "__VK_LAYER_NV_optimus=NVIDIA_only",
      );
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      env.push(token);
      continue;
    }
    args.push(shellQuoteArg(token));
  }
  args.push(...after.map((token) => shellQuoteArg(token)));
  return {
    env: unique(env),
    args: args.join(" ").trim(),
    proton: "",
    launch: value,
  };
};

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit] ?? "B"}`;
};

const formatDate = (seconds: number | undefined): string => {
  if (!Number.isFinite(seconds) || (seconds ?? 0) <= 0) return "";
  return new Date((seconds as number) * 1000).toLocaleDateString();
};

const scoreText = (game: DbGame): string => {
  if (game.score === null || game.score === undefined) return "—";
  return String(Math.round(game.score * 100));
};

const tierOf = (game: DbGame): string => {
  const tier = (game.tier || "pending").toLowerCase();
  return tier in TEXT.ru.tier ? tier : "pending";
};

export class IPlayDb {
  private readonly options: Options;
  private readonly text: DbText;
  private readonly root: HTMLElement;
  private index: DbIndex | null = null;
  private loading = false;
  private error = "";
  private query = "";
  private tier = "";
  private filter: "all" | "launch" | "fresh" = "all";
  private selected: DbGame | null = null;
  private limit = 80;
  private status: DbStatus | null = null;
  private timer: number | null = null;
  private full: DbGameFull | null = null;
  private fullLoading = false;
  private fullToken = 0;
  private reportLimit = 20;
  private target = "";
  private targetInitialized = false;
  private pendingTitle = "";
  private applied = new Set<string>();
  private listEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang] as DbText;
    this.root = h("div", { class: "db-app" });
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    if (this.index === null && !this.loading) {
      void this.bootstrap();
      return;
    }
    void this.refreshStatus();
    this.ensureTarget();
    this.render();
  }

  destroy(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  selectByTitle(title: string): void {
    if (this.index === null) {
      this.pendingTitle = title;
      if (!this.loading) void this.bootstrap();
      return;
    }
    const needle = title.trim().toLowerCase();
    if (needle === "") return;
    const game =
      this.index.games.find((item) => item.title.toLowerCase() === needle) ??
      this.index.games.find((item) => item.title.toLowerCase().includes(needle));
    if (game === undefined) return;
    this.selected = game;
    this.full = null;
    this.query = "";
    this.tier = "";
    this.filter = "all";
    this.render();
    if (this.status?.ready === true) void this.loadFull();
  }

  setTarget(path: string): void {
    this.target = path;
    this.targetInitialized = true;
    if (this.selected !== null) this.renderDetail();
  }

  private t(key: Exclude<keyof DbText, "tier">): string {
    return this.text[key] as string;
  }

  private tr(key: Exclude<keyof DbText, "tier">, vars: Record<string, string> = {}): string {
    let value = this.t(key);
    for (const [name, replacement] of Object.entries(vars)) {
      value = value.split(`{${name}}`).join(replacement);
    }
    return value;
  }

  private async bootstrap(): Promise<void> {
    this.loading = true;
    this.error = "";
    this.render();
    try {
      const [index, status] = await Promise.all([
        this.options.fetchJson<DbIndex>("/static/db/protondb-index.json"),
        this.options.fetchJson<DbStatus>("/api/protondb/status").catch(() => null),
      ]);
      this.index = index;
      this.status = status;
      this.loading = false;
      this.ensureTarget();
      this.render();
      const pending = this.pendingTitle;
      this.pendingTitle = "";
      if (pending !== "") this.selectByTitle(pending);
      if (status !== null && !status.ready && !status.unpacking) {
        void this.startUnpack();
      } else if (status !== null && status.unpacking) {
        this.schedulePoll();
      }
    } catch (error) {
      this.loading = false;
      this.error = error instanceof Error ? error.message : String(error);
      this.render();
    }
  }

  private async refreshStatus(): Promise<void> {
    if (!this.root.isConnected) {
      this.destroy();
      return;
    }
    try {
      const status = await this.options.fetchJson<DbStatus>("/api/protondb/status");
      this.status = status;
      if (status.unpacking) this.schedulePoll();
      if (status.ready && this.selected !== null && this.full === null && !this.fullLoading) {
        void this.loadFull();
      }
      this.renderStatus();
    } catch {
      // The DB status endpoint is optional; keep the index usable.
    }
  }

  private schedulePoll(): void {
    if (this.timer !== null) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.refreshStatus();
    }, 550);
  }

  private ensureTarget(): void {
    if (this.targetInitialized) return;
    const targets = this.options.getTargets();
    const preferred = this.options.getDefaultTarget();
    this.target = targets.some((item) => item.path === preferred) ? preferred : "";
    this.targetInitialized = true;
  }

  private async startUnpack(): Promise<void> {
    try {
      await this.options.fetchJson<{ ok: boolean; error?: string }>("/api/protondb/unpack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      await this.refreshStatus();
    } catch (error) {
      this.options.notify(error instanceof Error ? error.message : String(error));
    }
  }

  private async loadFull(): Promise<void> {
    const game = this.selected;
    if (game === null) return;
    const id = game.id;
    const token = ++this.fullToken;
    this.fullLoading = true;
    this.renderDetail();
    try {
      const response = await this.options.fetchJson<{
        ok: boolean;
        game?: DbGameFull;
        error?: string;
      }>(`/api/protondb/game?id=${encodeURIComponent(id)}`);
      if (this.fullToken !== token || this.selected?.id !== id) return;
      if (response.ok && response.game !== undefined) this.full = response.game;
    } catch {
      if (this.fullToken === token) this.full = null;
    } finally {
      if (this.fullToken === token) {
        this.fullLoading = false;
        this.renderDetail();
      }
    }
  }

  private filtered(): DbGame[] {
    const games = this.index?.games ?? [];
    const query = this.query.trim().toLowerCase();
    return games.filter((game) => {
      if (this.tier !== "" && tierOf(game) !== this.tier) return false;
      if (this.filter === "launch" && !(game.launch && game.launch.length > 0)) return false;
      if (this.filter === "fresh" && game.stale === true) return false;
      if (query === "") return true;
      return game.title.toLowerCase().includes(query) || String(game.id).includes(query);
    });
  }

  private render(): void {
    const stats = this.index?.stats ?? {};
    const chips = [
      h("span", { class: "db-chip" }, h("b", { text: String(stats.games ?? this.index?.games.length ?? 0) }), this.t("games")),
      h("span", { class: "db-chip" }, h("b", { text: String(stats.reports ?? 0) }), this.t("reports")),
      h("span", { class: "db-chip" }, h("b", { text: String(stats.with_launch ?? 0) }), this.t("configs")),
      this.index?.since !== undefined
        ? h("span", { class: "db-chip" }, h("b", { text: String(this.index.since) }), this.t("since"))
        : null,
    ].filter((item): item is HTMLElement => item !== null);

    const refresh = h(
      "button",
      {
        class: "db-icon-btn",
        attrs: { type: "button", title: this.t("retry"), "aria-label": this.t("retry") },
        on: { click: () => void this.bootstrap() },
      },
      icon("refresh", 15),
    );

    const header = h(
      "header",
      { class: "db-top" },
      h(
        "div",
        { class: "db-brand" },
        h("span", { class: "db-logo" }, icon("layers", 18)),
        h(
          "div",
          { class: "db-brand-copy" },
          h("b", { text: "DB" }),
          h("span", { text: this.t("subtitle") }),
        ),
      ),
      h("div", { class: "db-stats" }, ...chips),
      h("span", { class: "db-spacer" }),
      refresh,
    );
    this.statusEl = h("div", { class: "db-status-host" });
    this.renderStatus();

    if (this.loading && this.index === null) {
      replace(
        this.root,
        header,
        h(
          "div",
          { class: "db-center" },
          h("span", { class: "db-spinner" }),
          h("b", { text: this.t("loading") }),
          h("span", { text: this.t("loadingHint") }),
        ),
      );
      return;
    }
    if (this.error !== "" && this.index === null) {
      replace(
        this.root,
        header,
        h(
          "div",
          { class: "db-center" },
          h("b", { text: this.t("error") }),
          h("span", { text: this.error }),
          h("button", { class: "db-btn", attrs: { type: "button" }, on: { click: () => void this.bootstrap() } }, this.t("retry")),
        ),
      );
      return;
    }

    const search = h("input", {
      class: "db-search-input",
      attrs: { type: "search", placeholder: this.t("search"), spellcheck: "false", autocomplete: "off" },
    }) as HTMLInputElement;
    search.value = this.query;
    search.addEventListener("input", () => {
      this.query = search.value;
      this.limit = 80;
      this.renderList();
    });
    const clear = h(
      "button",
      {
        class: "db-clear",
        attrs: { type: "button", title: this.t("clear"), "aria-label": this.t("clear") },
        on: {
          click: () => {
            this.query = "";
            search.value = "";
            this.limit = 80;
            this.renderList();
            search.focus();
          },
        },
      },
      icon("close", 13),
    );

    const tierChips = h(
      "div",
      { class: "db-tier-filters" },
      ...["", "platinum", "gold", "silver", "bronze", "borked", "pending"].map((tier) =>
        h(
          "button",
          {
            class: `db-filter ${this.tier === tier ? "active" : ""} db-filter--${tier === "" ? "all" : tier}`.trim(),
            attrs: { type: "button" },
            on: {
              click: () => {
                this.tier = tier;
                this.limit = 80;
                this.render();
              },
            },
          },
          tier === "" ? this.t("all") : this.text.tier[tier] ?? tier,
        ),
      ),
    );
    const filterChips = h(
      "div",
      { class: "db-filter-row" },
      ...(["all", "launch", "fresh"] as const).map((mode) =>
        h(
          "button",
          {
            class: `db-filter ${this.filter === mode ? "active" : ""}`.trim(),
            attrs: { type: "button" },
            on: {
              click: () => {
                this.filter = mode;
                this.limit = 80;
                this.renderList();
              },
            },
          },
          mode === "all" ? this.t("all") : mode === "launch" ? this.t("withLaunch") : this.t("fresh"),
        ),
      ),
    );

    this.listEl = h("div", { class: "db-list" });
    this.detailEl = h("section", { class: "db-detail" });
    const layout = h(
      "div",
      { class: "db-layout" },
      h(
        "aside",
        { class: "db-side" },
        h("div", { class: "db-search" }, icon("search", 15), search, clear),
        tierChips,
        filterChips,
        h("div", { class: "db-list-head" }, h("span", { class: "db-list-count" }), h("span", { text: "ProtonDB" })),
        this.listEl,
      ),
      this.detailEl,
    );

    replace(
      this.root,
      header,
      this.statusEl,
      layout,
      h(
        "footer",
        { class: "db-foot" },
        h("span", { text: this.t("source") }),
        this.index?.generated
          ? h("span", { text: `${this.t("generated")} ${String(this.index.generated).slice(0, 10)}` })
          : null,
      ),
    );
    this.renderList();
    this.renderDetail();
  }

  private renderStatus(): void {
    const host = this.statusEl;
    if (host === null) return;
    const status = this.status;
    if (status === null) {
      replace(host);
      return;
    }
    if (status.ready) {
      replace(host, h("div", { class: "db-ready" }, icon("check", 13), this.t("ready")));
      return;
    }
    const percent = Math.round(Math.min(1, Math.max(0, status.progress)) * 100);
    const label = status.unpacking
      ? `${this.t("unpacking")} ${percent}%`
      : this.t("unpackTitle");
    const detail = status.unpacking
      ? `${formatBytes(status.bytes)} / ${formatBytes(status.total)}`
      : this.t("unpackHint");
    const button = status.unpacking
      ? null
      : h(
          "button",
          {
            class: "db-btn db-btn--primary",
            attrs: { type: "button" },
            on: { click: () => void this.startUnpack() },
          },
          icon("download", 14),
          this.t("unpack"),
        );
    replace(
      host,
      h(
        "div",
        { class: `db-unpack ${status.unpacking ? "is-running" : ""}`.trim() },
        h(
          "div",
          { class: "db-unpack-copy" },
          h("b", { text: label }),
          h("span", { text: detail }),
        ),
        h("div", { class: "db-progress" }, h("i", { style: `width:${percent}%` })),
        button,
      ),
    );
  }

  private renderList(): void {
    const list = this.listEl;
    if (list === null) return;
    const games = this.filtered();
    const visible = games.slice(0, this.limit);
    const count = list.parentElement?.querySelector<HTMLElement>(".db-list-count");
    if (count !== null && count !== undefined) {
      count.textContent = `${games.length.toLocaleString()} ${this.t("games")}`;
    }
    if (visible.length === 0) {
      replace(list, h("div", { class: "db-list-empty", text: this.t("empty") }));
      return;
    }
    const rows = visible.map((game) => {
      const tier = tierOf(game);
      const active = this.selected?.id === game.id;
      return h(
        "button",
        {
          class: `db-game ${active ? "active" : ""}`.trim(),
          attrs: { type: "button" },
          on: {
            click: () => {
              this.selected = game;
              this.full = null;
              this.reportLimit = 20;
              this.renderList();
              this.renderDetail();
              if (this.status?.ready === true) void this.loadFull();
            },
          },
        },
        h("span", { class: `db-tier-dot db-tier-dot--${tier}` }),
        h(
          "span",
          { class: "db-game-copy" },
          h("b", { text: game.title }),
          h("span", { text: `#${game.id} · ${game.recent ?? 0} ${this.t("recent")}` }),
        ),
        h("span", { class: `db-tier db-tier--${tier}` }, this.text.tier[tier] ?? tier),
        h("span", { class: "db-game-score" }, scoreText(game)),
      );
    });
    if (games.length > visible.length) {
      rows.push(
        h(
          "button",
          {
            class: "db-btn db-btn--ghost db-load-more",
            attrs: { type: "button" },
            on: { click: () => { this.limit += 80; this.renderList(); } },
          },
          this.t("showMore"),
        ),
      );
    }
    replace(list, ...rows);
  }

  private renderDetail(): void {
    const detail = this.detailEl;
    if (detail === null) return;
    const game = this.selected;
    if (game === null) {
      replace(
        detail,
        h(
          "div",
          { class: "db-empty" },
          h("span", { class: "db-empty-icon" }, icon("layers", 30)),
          h("b", { text: this.t("empty") }),
          h("span", { text: this.t("emptyHint") }),
        ),
      );
      return;
    }
    const tier = tierOf(game);
    const targets = this.options.getTargets();
    const targetSelect = h("select", { class: "db-select" }) as HTMLSelectElement;
    targetSelect.append(h("option", { attrs: { value: "", selected: this.target === "" }, text: this.t("defaults") }));
    for (const target of targets) {
      targetSelect.append(
        h("option", {
          attrs: { value: target.path, selected: this.target === target.path },
          text: target.name,
        }),
      );
    }
    targetSelect.addEventListener("change", () => {
      this.target = targetSelect.value;
      this.targetInitialized = true;
    });

    const launchOptions = (game.launch ?? []).slice().sort((a, b) => b.n - a.n);
    const protonOptions = (game.proton ?? []).slice().sort((a, b) => b.n - a.n);
    const launchRows = launchOptions.map((item) => {
      const key = `${game.id}:${item.v}`;
      const applied = this.applied.has(key);
      return h(
        "div",
        { class: "db-launch-row" },
        h("code", { class: "db-launch-code", text: item.v }),
        h("span", { class: "db-launch-count", text: `${item.n}×` }),
        h(
          "button",
          {
            class: `db-btn db-btn--small ${applied ? "is-applied" : ""}`.trim(),
            attrs: { type: "button" },
            on: { click: () => void this.applyLaunch(item.v) },
          },
          applied ? icon("check", 13) : icon("play", 13),
          applied ? this.t("applied") : this.t("apply"),
        ),
      );
    });
    const protonRows = protonOptions.map((item) =>
      h(
        "div",
        { class: "db-launch-row" },
        h("code", { class: "db-launch-code", text: item.v }),
        h("span", { class: "db-launch-count", text: `${item.n}×` }),
        h(
          "button",
          {
            class: "db-btn db-btn--small",
            attrs: { type: "button" },
            on: { click: () => void this.applyProton(item.v) },
          },
          icon("download", 13),
          this.t("apply"),
        ),
      ),
    );
    const best = launchOptions[0];
    const bestButton = best === undefined
      ? null
      : h(
          "button",
          {
            class: "db-btn db-btn--primary db-btn--small",
            attrs: { type: "button" },
            on: { click: () => void this.applyLaunch(best.v) },
          },
          icon("check", 13),
          this.t("applyBest"),
        );

    const reportsHost = h("div", { class: "db-reports" });
    this.renderReports(reportsHost);

    replace(
      detail,
      h(
        "div",
        { class: "db-detail-head" },
        h(
          "div",
          { class: "db-detail-title" },
          h("span", { class: `db-tier db-tier--${tier}` }, this.text.tier[tier] ?? tier),
          h("h2", { text: game.title }),
          h(
            "p",
            { text: `${this.t("appid")} ${game.id} · ${this.t("confidence")}: ${game.confidence ?? "—"}` },
          ),
        ),
        h(
          "div",
          { class: `db-score db-score--${tier}` },
          h("b", { text: scoreText(game) }),
          h("span", { text: this.t("score") }),
        ),
      ),
      h(
        "div",
        { class: "db-metrics" },
        h("span", {}, h("b", { text: String(game.recent ?? 0) }), ` ${this.t("recent")}`),
        h("span", {}, h("b", { text: String(game.total ?? 0) }), ` ${this.t("total")}`),
        h("span", {}, h("b", { text: String(game.launch?.length ?? 0) }), ` ${this.t("configs")}`),
        this.options.openGame !== undefined
          ? h(
              "button",
              {
                class: "db-btn db-btn--ghost db-btn--small db-open-library",
                attrs: { type: "button" },
                on: { click: () => this.options.openGame?.(game.title) },
              },
              icon("search", 13),
              this.t("openLibrary"),
            )
          : null,
      ),
      h(
        "div",
        { class: "db-target" },
        h("span", { text: this.t("applyTo") }),
        targetSelect,
      ),
      h(
        "section",
        { class: "db-section" },
        h(
          "div",
          { class: "db-section-head" },
          h("b", { text: this.t("launchOptions") }),
          h("span", { class: "db-spacer" }),
          bestButton,
        ),
        launchRows.length === 0
          ? h("p", { class: "db-muted", text: this.t("noLaunch") })
          : h("div", { class: "db-launch-list" }, ...launchRows),
      ),
      h(
        "section",
        { class: "db-section" },
        h("div", { class: "db-section-head" }, h("b", { text: this.t("protonVersions") })),
        protonRows.length === 0
          ? h("p", { class: "db-muted", text: this.t("noProton") })
          : h("div", { class: "db-launch-list" }, ...protonRows),
      ),
      h(
        "section",
        { class: "db-section" },
        h(
          "div",
          { class: "db-section-head" },
          h("b", { text: this.t("reportsTitle") }),
          h("span", { class: "db-muted", text: this.t("reportsHint") }),
        ),
        reportsHost,
      ),
    );
  }

  private renderReports(host: HTMLElement): void {
    const game = this.selected;
    if (game === null) return;
    if (this.status === null || !this.status.ready) {
      const percent = Math.round(Math.min(1, Math.max(0, this.status?.progress ?? 0)) * 100);
      replace(
        host,
        h(
          "div",
          { class: "db-reports-locked" },
          h("b", { text: this.t("unpackTitle") }),
          h("span", { text: this.status?.unpacking ? `${this.t("unpacking")} ${percent}%` : this.t("unpackHint") }),
          h("div", { class: "db-progress" }, h("i", { style: `width:${percent}%` })),
        ),
      );
      return;
    }
    if (this.fullLoading) {
      replace(host, h("div", { class: "db-center db-center--small" }, h("span", { class: "db-spinner" }), this.t("loading")));
      return;
    }
    const reports = this.full?.reports ?? [];
    if (reports.length === 0) {
      replace(host, h("p", { class: "db-muted", text: this.t("noReports") }));
      return;
    }
    const visible = reports.slice(0, this.reportLimit);
    const rows = visible.map((report) => {
      const rating = (report.r || "").toLowerCase();
      const chips: HTMLElement[] = [];
      if (report.p) chips.push(h("span", { class: "db-mini-chip", text: report.p }));
      if (report.l) chips.push(h("span", { class: "db-mini-chip db-mini-chip--launch", text: report.l }));
      if (report.g) chips.push(h("span", { class: "db-mini-chip", text: report.g }));
      if (report.ram) chips.push(h("span", { class: "db-mini-chip", text: report.ram }));
      return h(
        "article",
        { class: "db-report" },
        h(
          "div",
          { class: "db-report-top" },
          h("span", { class: `db-rating db-rating--${rating === "no" ? "no" : "yes"}` }, rating === "no" ? "No" : "Yes"),
          h("span", { class: "db-report-proton", text: report.p ?? "" }),
          h("span", { class: "db-report-date", text: formatDate(report.t) }),
        ),
        report.n ? h("p", { class: "db-report-note", text: report.n }) : null,
        chips.length > 0 ? h("div", { class: "db-report-chips" }, ...chips) : null,
      );
    });
    if (reports.length > visible.length) {
      rows.push(
        h(
          "button",
          {
            class: "db-btn db-btn--ghost db-load-more",
            attrs: { type: "button" },
            on: { click: () => { this.reportLimit += 20; this.renderDetail(); } },
          },
          this.t("showMore"),
        ),
      );
    }
    replace(host, ...rows);
  }

  private async applyLaunch(value: string): Promise<void> {
    const game = this.selected;
    if (game === null) return;
    const config = parseLaunchOption(value);
    const ok = await this.options.applyConfig(this.target, config, game);
    if (!ok) {
      this.options.notify(this.t("applyFailed"));
      return;
    }
    this.applied.add(`${game.id}:${value}`);
    const targetName =
      this.target === ""
        ? this.t("defaults")
        : this.options.getTargets().find((item) => item.path === this.target)?.name ?? this.target;
    this.options.notify(this.tr("appliedTo", { target: targetName }));
    this.renderDetail();
  }

  private async applyProton(version: string): Promise<void> {
    const game = this.selected;
    if (game === null) return;
    const config: DbConfig = {
      env: [`PW_WINE_USE=${version}`],
      args: "",
      proton: version,
      launch: "",
    };
    const ok = await this.options.applyConfig(this.target, config, game);
    if (!ok) {
      this.options.notify(this.t("applyFailed"));
      return;
    }
    this.options.notify(this.tr("appliedTo", {
      target: this.target === ""
        ? this.t("defaults")
        : this.options.getTargets().find((item) => item.path === this.target)?.name ?? this.target,
    }));
  }
}
