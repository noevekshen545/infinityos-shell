import { appIcons } from "@domicile-desktop/system-apps/app-icons";
import { ShellApi } from "./shell-api";
import { dataDirs } from "@domicile-desktop/system-apps/data-dirs";
import type { DesktopEntry } from "@domicile-desktop/system-apps/desktop-entry";
import { installedApps } from "@domicile-desktop/system-apps/installed";
import type { DomicileLike } from "./core";
import { resultOr } from "./core";

type ModernInstalledApp = {
  id: string;
  name: string;
  genericName?: string | undefined;
  keywords?: readonly string[] | undefined;
  comment?: string | undefined;
  icon?: string | undefined;
  preview?: string | undefined;
  windowClass?: string | undefined;
  mimeTypes?: readonly string[] | undefined;
  terminal?: boolean | undefined;
  noDisplay?: boolean | undefined;
  command?: readonly string[] | undefined;
};

type ModernAppsApi = {
  installed?: () => Promise<unknown>;
  icons?: (
    names: readonly string[],
    query?: { contexts?: readonly string[]; size?: number; theme?: string },
  ) => Promise<unknown>;
};

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const resultValue = <T,>(result: unknown): T | undefined => {
  const value = result as {
    isOk?: () => boolean;
    unwrap?: () => T;
    unwrapOr?: (fallback: T | undefined) => T | undefined;
    ok?: boolean;
    value?: T;
  } | null | undefined;
  try {
    if (value?.isOk?.() === true && typeof value.unwrap === "function") {
      return value.unwrap();
    }
    if (typeof value?.unwrapOr === "function") {
      return value.unwrapOr(undefined);
    }
    if (value?.ok === true) return value.value;
  } catch {
    return undefined;
  }
  return undefined;
};

const modernAppsApi = (domicile: DomicileLike): ModernAppsApi | undefined => {
  const apps = (domicile as unknown as { apps?: unknown }).apps;
  return isRecordValue(apps) ? (apps as ModernAppsApi) : undefined;
};

const isModernInstalledApp = (value: unknown): value is ModernInstalledApp =>
  isRecordValue(value) &&
  typeof value.id === "string" &&
  value.id !== "" &&
  typeof value.name === "string" &&
  value.name !== "";

const modernInstalledEntry = (app: ModernInstalledApp): DesktopEntry => {
  const command = Array.isArray(app.command)
    ? app.command.filter((part): part is string => typeof part === "string")
    : [];
  const keywords = Array.isArray(app.keywords)
    ? app.keywords.filter((word): word is string => typeof word === "string")
    : [];
  const mimeTypes = Array.isArray(app.mimeTypes)
    ? app.mimeTypes.filter((type): type is string => typeof type === "string")
    : [];
  const genericName = typeof app.genericName === "string" ? app.genericName : "";
  const comment = typeof app.comment === "string" ? app.comment : "";
  return {
    id: app.id,
    name: app.name,
    comment,
    command,
    exec: command.join(" "),
    mimeTypes,
    words: [app.name, genericName, ...keywords, comment].join("\n").toLowerCase(),
    icon: typeof app.icon === "string" && app.icon !== "" ? app.icon : undefined,
    preview: typeof app.preview === "string" && app.preview !== "" ? app.preview : undefined,
    terminal: undefined,
    windowClass:
      typeof app.windowClass === "string" && app.windowClass !== ""
        ? app.windowClass
        : undefined,
  };
};

export type AppRecord = DesktopEntry & {
  /** Stable key without `.desktop`, used by pins and running-window matching. */
  key: string;
  /** A resolved `data:` URL, or undefined until (unless) an icon is found. */
  iconUrl?: string;
  /** True for the built-in fallbacks the shell adds when discovery fails. */
  fallback?: boolean;
};

const SHELL_APPS: readonly DesktopEntry[] = [
  {
    id: "infinity-files.desktop",
    name: "Files",
    comment: "Infinity file manager",
    command: ["infinity-open", "--app", "files"],
    exec: "infinity-open --app files",
    mimeTypes: [],
    words: "files folders manager",
    icon: "infinity-files",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-monitor.desktop",
    name: "Resource monitor",
    comment: "Processes, CPU and memory",
    command: ["infinity-open", "--app", "monitor"],
    exec: "infinity-open --app monitor",
    mimeTypes: [],
    words: "monitor tasks processes cpu memory",
    icon: "infinity-monitor",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-ai.desktop",
    name: "AI Assistant",
    comment: "Chat with the configured AI",
    command: ["infinity-open", "--app", "ai"],
    exec: "infinity-open --app ai",
    mimeTypes: [],
    words: "ai assistant chat agent llm",
    icon: "infinity-ai",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-torrent.desktop",
    name: "Torrents",
    comment: "Download and seed torrents",
    command: ["infinity-open", "--app", "torrent"],
    exec: "infinity-open --app torrent",
    mimeTypes: ["application/x-bittorrent"],
    words: "torrent magnet download aria2 bittorrent yt-dlp media video music",
    icon: "infinity-torrent",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-docker.desktop",
    name: "Docker",
    comment: "Containers, images and compose projects",
    command: ["infinity-open", "--app", "docker"],
    exec: "infinity-open --app docker",
    mimeTypes: [],
    words: "docker podman container image compose registry volume network",
    icon: "infinity-docker",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-downloads.desktop",
    name: "Downloads",
    comment: "Download manager and torrent queue",
    command: ["infinity-open", "--app", "downloads"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "downloads download manager torrent magnet files",
    icon: "infinity-downloads",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-store.desktop",
    name: "App Store",
    comment: "Install and update applications",
    command: ["infinity-open", "--app", "store"],
    exec: "infinity-open --app store",
    mimeTypes: [],
    words: "store apps install update flatpak pacman aur",
    icon: "infinity-store",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-vault.desktop",
    name: "Passwords",
    comment: "Encrypted local password vault",
    command: ["infinity-open", "--app", "vault"],
    exec: "infinity-open --app vault",
    mimeTypes: [],
    words: "passwords vault keepass secrets login encrypted",
    icon: "infinity-vault",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-browser.desktop",
    name: "Infinity Browser",
    comment: "Tabs, bookmarks, passwords and Infinity AI",
    command: ["infinity-open", "--app", "browser"],
    exec: "infinity-open --app browser",
    mimeTypes: [],
    words: "browser web internet tabs bookmarks history passwords ai",
    icon: "infinity-browser",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-webapps.desktop",
    name: "Web Apps",
    comment: "Install a site or local HTML page as an app",
    command: ["infinity-open", "--app", "webapps"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "web apps pwa site install application html local file",
    icon: "infinity-webapps",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinityhub.desktop",
    name: "InfinityHub",
    comment: "Unified control centre: optimization, security, service, snapshots, store and tools",
    command: ["infinityhub-launch"],
    exec: "infinityhub-launch",
    mimeTypes: [],
    words: "infinityhub hub control centre center optimizer optimization security service snapshots store tools monitor drivers processes",
    icon: "infinityhub",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-settings.desktop",
    name: "Settings",
    comment: "InfinityOS system settings",
    command: ["infinity-open", "--app", "settings"],
    exec: "infinity-open --app settings",
    mimeTypes: [],
    words: "settings control center preferences настройки",
    icon: "infinity-settings",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-translator.desktop",
    name: "Translator",
    comment: "OCR image translation with text replacement",
    command: ["infinity-open", "--app", "translator"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "translator translate ocr tesseract image text language перевести переводчик",
    icon: "infinity-translator",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-calculator.desktop",
    name: "Калькулятор",
    comment: "Вычисления, история и научные функции",
    command: ["infinity-open", "--app", "calculator"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "calculator calc калькулятор вычисления математика история scientific",
    icon: "infinity-calculator",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-notepad.desktop",
    name: "Notepad",
    comment: "Plain text and Markdown",
    command: ["infinity-open", "--app", "notepad"],
    exec: "infinity-open",
    mimeTypes: ["text/plain", "text/markdown", "text/x-markdown"],
    words: "notepad text markdown editor блокнот текст маркдаун заметки",
    icon: "infinity-notepad",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-pigment.desktop",
    name: "Пигмент",
    comment: "Графический редактор со слоями",
    command: ["infinity-open", "--app", "pigment"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "pigment graphics editor paint draw layers image canvas редактор графика рисование слои изображения",
    icon: "infinity-pigment",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-stopwatch.desktop",
    name: "Секундомер",
    comment: "Точный секундомер с кругами",
    command: ["infinity-open", "--app", "stopwatch"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "stopwatch timer секундомер круги lap время",
    icon: "infinity-stopwatch",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-timer.desktop",
    name: "Таймер",
    comment: "Обратный отсчёт с пресетами и сигналом",
    command: ["infinity-open", "--app", "timer"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "timer countdown таймер обратный отсчёт минуты alarm",
    icon: "infinity-timer",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-decentralization.desktop",
    name: "Infinity Social",
    comment: "P2P friends, chat, feed and games",
    command: ["infinity-open", "--app", "decentralization"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "decentralization decentralized p2p social chat friends messenger games invite chain mesh webRTC децентрализация друзья чат игры приглашение цепочка",
    icon: "infinity-decentralization",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
];

/**
 * iPlay 2.0 is the default Windows-game launcher and still flag-controlled.
 * It is appended to the catalogue at load time only when the flag is on.  The
 * classic iPlay no longer has a launcher entry; its window/runtime code stays
 * only as an internal fallback for an explicit INFINITY_IPLAY2=0.
 */
export const IPLAY2_APP_ID = "infinity-iplay2.desktop";

const IPLAY2_APP: DesktopEntry = {
  id: IPLAY2_APP_ID,
  name: "iPlay 2.0",
  comment: "Windows games and programs with Proton-GE",
  command: ["infinity-open", "--app", "iplay2"],
  exec: "infinity-open --app iplay2",
  mimeTypes: [],
  words: "iplay2 iplay infinity play games windows proton wine exe experimental",
  icon: "infinity-iplay",
  preview: undefined,
  terminal: undefined,
  windowClass: undefined,
};

export const isIplay2Entry = (
  entry: Pick<DesktopEntry, "id" | "command">,
): boolean =>
  entry.id.toLowerCase() === IPLAY2_APP_ID ||
  entry.command.join(" ").toLowerCase().includes("--app iplay2");

/**
 * Catalog-level icon overrides.  InfinityHub and iPlay keep their own brand
 * marks; the gamepad is only the icon of a game *item* inside iPlay, not of
 * the launcher itself.  Installed .desktop files may lag behind, so the
 * launcher normalises both here.
 */
const CATALOG_ICON_OVERRIDES: Readonly<Record<string, string>> = {
  "infinityhub.desktop": "infinityhub",
  [IPLAY2_APP_ID]: "infinity-iplay",
};

const FALLBACKS: readonly DesktopEntry[] = [
  {
    id: "foot.desktop",
    name: "Terminal",
    comment: "A terminal emulator",
    command: ["foot"],
    exec: "foot",
    mimeTypes: [],
    words: "terminal console shell foot",
    icon: "utilities-terminal",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-files.desktop",
    name: "Files",
    comment: "Infinity file manager",
    command: ["infinity-open", "--app", "files"],
    exec: "infinity-open --app files",
    mimeTypes: [],
    words: "files folders manager",
    icon: "infinity-files",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-monitor.desktop",
    name: "Resource monitor",
    comment: "Processes, CPU and memory",
    command: ["infinity-open", "--app", "monitor"],
    exec: "infinity-open --app monitor",
    mimeTypes: [],
    words: "monitor tasks processes cpu memory",
    icon: "infinity-monitor",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-ai.desktop",
    name: "AI Assistant",
    comment: "Chat with the configured AI",
    command: ["infinity-open", "--app", "ai"],
    exec: "infinity-open --app ai",
    mimeTypes: [],
    words: "ai assistant chat agent llm",
    icon: "infinity-ai",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-torrent.desktop",
    name: "Torrents",
    comment: "Download and seed torrents",
    command: ["infinity-open", "--app", "torrent"],
    exec: "infinity-open --app torrent",
    mimeTypes: ["application/x-bittorrent"],
    words: "torrent magnet download aria2 bittorrent yt-dlp media video music",
    icon: "infinity-torrent",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-docker.desktop",
    name: "Docker",
    comment: "Containers, images and compose projects",
    command: ["infinity-open", "--app", "docker"],
    exec: "infinity-open --app docker",
    mimeTypes: [],
    words: "docker podman container image compose registry volume network",
    icon: "infinity-docker",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-downloads.desktop",
    name: "Downloads",
    comment: "Download manager and torrent queue",
    command: ["infinity-open", "--app", "downloads"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "downloads download manager torrent magnet files",
    icon: "infinity-downloads",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-store.desktop",
    name: "App Store",
    comment: "Install and update applications",
    command: ["infinity-open", "--app", "store"],
    exec: "infinity-open --app store",
    mimeTypes: [],
    words: "store apps install update flatpak pacman aur",
    icon: "infinity-store",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-vault.desktop",
    name: "Passwords",
    comment: "Encrypted local password vault",
    command: ["infinity-open", "--app", "vault"],
    exec: "infinity-open --app vault",
    mimeTypes: [],
    words: "passwords vault keepass secrets login encrypted",
    icon: "infinity-vault",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-webapps.desktop",
    name: "Web Apps",
    comment: "Install a site or local HTML page as an app",
    command: ["infinity-open", "--app", "webapps"],
    exec: "infinity-open",
    mimeTypes: [],
    words: "web apps pwa site install application html local file",
    icon: "infinity-webapps",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinityhub.desktop",
    name: "InfinityHub",
    comment: "Unified control centre: optimization, security, service, snapshots, store and tools",
    command: ["infinityhub-launch"],
    exec: "infinityhub-launch",
    mimeTypes: [],
    words: "infinityhub hub control centre center optimizer optimization security service snapshots store tools monitor drivers processes",
    icon: "infinityhub",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "infinity-settings.desktop",
    name: "Settings",
    comment: "InfinityOS system settings",
    command: ["infinity-open", "--app", "settings"],
    exec: "infinity-open --app settings",
    mimeTypes: [],
    words: "settings control center preferences настройки",
    icon: "infinity-settings",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
  {
    id: "zen-browser.desktop",
    name: "Zen Browser",
    comment: "Browse the web",
    command: ["zen-browser"],
    exec: "zen-browser",
    mimeTypes: [],
    words: "browser web internet zen firefox",
    icon: "zen-browser",
    preview: undefined,
    terminal: undefined,
    windowClass: undefined,
  },
];

export const keyOf = (id: string): string => id.replace(/\.desktop$/i, "");

export const sameApp = (first: string, second: string): boolean =>
  keyOf(first).toLowerCase() === keyOf(second).toLowerCase();

/**
 * Apps that belong to Domicile's own reference shells.  InfinityOS ships its
 * own launcher, Settings, history, screenshot, recorder and power controls, so
 * the upstream copies would be duplicate or unusable entries in our menu.
 * The files stay installed: Domicile's session and portals still need them.
 */
export const HIDDEN_APP_IDS: ReadonlySet<string> = new Set([
  "domicile-settings.desktop",
  "domicile-history.desktop",
  "domicile-screenshot.desktop",
  "domicile-screen-record.desktop",
  "domicile-logout.desktop",
  "domicile-reboot.desktop",
  "domicile-shutdown.desktop",
  "domicile-open-url.desktop",
  "domicile-session.desktop",
  "infinity-optimizer.desktop",
  "infinity-security.desktop",
  "infinity-service.desktop",
  "infinity-tools.desktop",
  "infinity-snapshots.desktop",
  // The classic iPlay is kept only as an internal fallback.  iPlay 2.0 owns
  // the menu entry and the .exe handler now.
  "infinity-iplay.desktop",
  // Removed from the image; keep a guard for stale desktop caches.
  "infinity-lemon-studio.desktop",
]);

export const isHiddenApp = (id: string): boolean =>
  HIDDEN_APP_IDS.has(id.toLowerCase()) || HIDDEN_APP_IDS.has(`${keyOf(id).toLowerCase()}.desktop`);

/**
 * System, configuration, diagnostic and duplicate apps that should not clutter
 * the launcher's browse grid.  They stay in the catalog, so an explicit search
 * still finds them, the shell can launch them from Settings, and a user can pin
 * them if they want them on the dock.
 */
export const SEARCH_ONLY_APP_IDS: ReadonlySet<string> = new Set([
  "nm-connection-editor.desktop",
  "blueman-adapters.desktop",
  "blueman-manager.desktop",
  "system-config-printer.desktop",
  "cups.desktop",
  "fcitx5-configtool.desktop",
  "qt6ct.desktop",
  "yad-settings.desktop",
  "yad-icon-browser.desktop",
  "gparted.desktop",
  "org.gnome.diskutility.desktop",
  "org.gnome.systemmonitor.desktop",
  "gnome-system-monitor-kde.desktop",
  "timeshift-gtk.desktop",
  "org.bleachbit.bleachbit.desktop",
  "btop.desktop",
  "lf.desktop",
  "lstopo.desktop",
  "qv4l2.desktop",
  "qvidcap.desktop",
  "footclient.desktop",
  "foot-server.desktop",
  "transmission-gtk.desktop",
  "org.gnome.eog.desktop",
  "calamares.desktop",
  // GUI utilities shipped in the image that should stay search-only; user
  // applications are not listed here.
  "mpv.desktop",
  "gdu.desktop",
  "avahi-discover.desktop",
  "bssh.desktop",
  "bvnc.desktop",
  // Compatibility and game-runner tools stay searchable but do not clutter
  // the browse grid.  Steam is still installed and launchable; it is only a
  // search result, as are the Wine/Proton helpers it depends on.
  "winetricks.desktop",
  "protontricks.desktop",
  "wine.desktop",
  "winecfg.desktop",
  "winefile.desktop",
  "wineboot.desktop",
  "regedit.desktop",
  "steam.desktop",
  "steam-native.desktop",
  "steam-jupiter.desktop",
  "portproton.desktop",
  "protonup-qt.desktop",
  "protonplus.desktop",
  "umu-launcher.desktop",
  "umu-run.desktop",
]);

export const isSearchOnlyApp = (id: string): boolean =>
  SEARCH_ONLY_APP_IDS.has(id.toLowerCase()) ||
  SEARCH_ONLY_APP_IDS.has(`${keyOf(id).toLowerCase()}.desktop`);

/**
 * Russian search aliases for the shell apps.  The SDK reads only unlocalized
 * desktop keys, and several InfinityOS apps ship without a desktop file, so
 * their names stay English.  Adding these aliases keeps the launcher findable
 * in both UI languages without changing the visible app name.
 */
const RU_WORDS: Readonly<Record<string, string>> = {
  "infinity-files": "файлы папки проводник",
  "infinity-monitor": "монитор процессы память",
  "infinity-ai": "ии ассистент чат",
  "infinity-torrent": "торрент торренты раздача скачать загрузка magnet",
  "infinity-store": "магазин приложения установка обновления",
  "infinity-snapshots": "снимки резервные копии восстановление",
  "infinity-security": "безопасность антивирус защита",
  "infinity-optimizer": "оптимизация очистка ускорение",
  "infinity-service": "сервис usb восстановление диски",
  "infinity-vault": "пароли хранилище секреты",
  "infinity-browser": "браузер интернет вкладки",
  "infinity-webapps": "веб приложения сайты",
  "infinity-tools": "инструменты диагностика утилиты",
  "infinity-translator": "переводчик перевод картинка текст",
  "infinity-pigment": "пигмент графика редактор рисование слои изображения",
  "infinity-iplay": "игры windows proton protondb конфиги запуск",
  "infinity-iplay2": "infinity play iplay 2 игры windows proton конфиги запуск",
  "infinity-istart": "игры windows",
  "infinity-decentralization": "социальная сеть друзья чат",
};

const withAliases = (entry: DesktopEntry): DesktopEntry => {
  const extra = RU_WORDS[keyOf(entry.id)];
  if (extra === undefined || extra === "") return entry;
  return { ...entry, words: `${entry.words} ${extra}`.trim() };
};

/**
 * Merge installed desktop entries with the shell's own apps.  Exported so a
 * test can prove that Torrents and the other shell-only apps survive app
 * discovery instead of silently disappearing from the launcher.
 */
export function mergeCatalogEntries(
  installed: readonly DesktopEntry[],
  options: { iplay2?: boolean } = {},
): DesktopEntry[] {
  const iplay2 = options.iplay2 === true;
  // Installed entries are authoritative, but an iPlay 2.0 desktop file must
  // not bypass the feature flag when it is off.
  const visible = installed.filter(
    (entry) => !isHiddenApp(entry.id) && (iplay2 || !isIplay2Entry(entry)),
  );
  const found = visible.length > 0 ? visible : FALLBACKS;
  const withShellApps = [...found];
  const shellApps = iplay2 ? [...SHELL_APPS, IPLAY2_APP] : SHELL_APPS;
  // Compare command tokens instead of substrings: `--app iplay` must not
  // match an installed `--app iplay2` entry and hide the classic launcher.
  const hasCommand = (app: DesktopEntry, marker: readonly string[]): boolean => {
    const parts = app.command.map((part) => part.toLowerCase());
    for (let offset = 0; offset <= parts.length - marker.length; offset += 1) {
      if (marker.every((part, index) => parts[offset + index] === part)) return true;
    }
    return false;
  };
  for (const shellApp of shellApps) {
    const id = shellApp.id.toLowerCase();
    const marker = shellApp.command.map((part) => part.toLowerCase());
    if (
      !withShellApps.some(
        (app) => app.id.toLowerCase() === id || hasCommand(app, marker),
      )
    ) {
      withShellApps.push(shellApp);
    }
  }
  return withShellApps.map(withAliases).map((entry) => {
    const icon = CATALOG_ICON_OVERRIDES[entry.id.toLowerCase()];
    return icon === undefined ? entry : { ...entry, icon };
  });
}

/** Installed applications plus icon resolution, shared by the launcher and dock. */
export class AppCatalog {
  private apps: AppRecord[] = [];
  private byKey = new Map<string, AppRecord>();
  private iconLookup: ((name: string) => Promise<unknown>) | null = null;
  private iconRetry = 0;
  private backendIconMisses = new Set<string>();
  private backendIconsUnavailable = false;
  private iconCache = new Map<string, string | undefined>();
  private readonly iconCacheLimit = 512;
  private listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private lastSignature = "";
  private dataDirs: string[] = [];
  private modernApps: ModernAppsApi | null = null;
  private readonly domicile: DomicileLike;
  private readonly run: ((argv: string[]) => Promise<string>) | undefined;
  private readonly iplay2: (() => boolean | Promise<boolean>) | undefined;
  private disposed = false;
  private iconRetryTimer: number | null = null;

  constructor(
    domicile: DomicileLike,
    run?: (argv: string[]) => Promise<string>,
    iplay2?: () => boolean | Promise<boolean>,
  ) {
    this.domicile = domicile;
    this.run = run;
    this.iplay2 = iplay2;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Stop icon retry chains and forget listeners when the shell is destroyed. */
  destroy(): void {
    this.disposed = true;
    if (this.iconRetryTimer !== null) {
      window.clearTimeout(this.iconRetryTimer);
      this.iconRetryTimer = null;
    }
    this.listeners.clear();
    this.iconLookup = null;
    this.loading = null;
    // Drop the large catalog/icon arrays immediately even if an SDK icon
    // lookup promise is still pending; the array itself may be captured by
    // that promise but the data URLs do not have to stay reachable.
    this.apps = [];
    this.byKey.clear();
    this.iconCache.clear();
    this.backendIconMisses.clear();
    this.backendIconsUnavailable = false;
    this.dataDirs = [];
    this.modernApps = null;
  }

  list(): readonly AppRecord[] {
    return this.apps;
  }

  get(key: string): AppRecord | undefined {
    return this.byKey.get(keyOf(key).toLowerCase());
  }

  /** Find by desktop-file ID, Wayland app_id or window class. */
  findForWindow(desktopId: string | undefined, windowClass?: string): AppRecord | undefined {
    for (const id of [desktopId, windowClass]) {
      if (id === undefined || id === "") continue;
      const direct = this.get(id);
      if (direct !== undefined) return direct;
      for (const app of this.apps) {
        if (app.windowClass !== undefined && sameApp(app.windowClass, id)) return app;
        if (sameApp(app.id, id)) return app;
      }
    }
    return undefined;
  }

  /**
   * Resolve the app behind a window. Domicile's own browser windows use the
   * internal desktop id "browser"; app windows may omit desktopId but carry an
   * appId. Both still deserve the real icon in the titlebar, dock and ring.
   */
  findForManagedWindow(window: { desktopId?: string; appId?: string }): AppRecord | undefined {
    const desktopId = window.desktopId === "browser" ? "infinity-browser" : window.desktopId ?? "";
    return this.findForWindow(
      desktopId !== "" ? desktopId : window.appId,
      window.appId ?? desktopId,
    );
  }

  async load(): Promise<void> {
    if (this.disposed) return;
    if (this.loading !== null) return this.loading;
    // A rejected load must not poison this.loading for the rest of the
    // session; the next launcher open is allowed to retry.
    const loading = this.doLoad()
      .catch((error) => {
        console.warn("infinity-domicile: app catalog load failed", error);
      })
      .finally(() => {
        if (this.loading === loading) this.loading = null;
      });
    this.loading = loading;
    return loading;
  }

  private async doLoad(): Promise<void> {
    const modern = modernAppsApi(this.domicile);
    let installed: DesktopEntry[] = [];
    let dirs: string[] = this.dataDirs;
    let modernLoaded = false;
    if (modern?.installed !== undefined) {
      try {
        const result = await modern.installed();
        const raw = resultValue<unknown>(result);
        if (Array.isArray(raw)) {
          installed = raw
            .filter(isModernInstalledApp)
            .filter((app) => app.noDisplay !== true)
            .map(modernInstalledEntry);
          modernLoaded = true;
          this.modernApps = modern;
        }
      } catch (error) {
        console.warn("infinity-domicile: domicile.apps discovery failed, using legacy discovery", error);
      }
    }
    if (!modernLoaded) {
      this.modernApps = null;
      if (dirs.length === 0) {
        try {
          dirs = resultOr(await dataDirs(this.domicile as never), [] as string[]);
        } catch (error) {
          console.warn("infinity-domicile: data dirs failed, using defaults", error);
        }
        if (this.disposed) return;
        if (dirs.length === 0) {
          dirs = [".local/share", "/usr/local/share", "/usr/share"];
        }
        // desktopEnvironment() resolves dataDirs with `processes.run(["env","-0"])`.
        // The face does not change during a session; cache it so the 45 s catalog
        // watch (and launcher reopen) do not spawn a process every reload.
        this.dataDirs = dirs;
      }
      try {
        installed = resultOr(
          await installedApps(this.domicile as never, dirs),
          [] as DesktopEntry[],
        );
      } catch (error) {
        console.warn("infinity-domicile: app discovery failed, using fallbacks", error);
      }
    }
    let iplay2 = false;
    if (this.iplay2 !== undefined) {
      try {
        iplay2 = await this.iplay2();
      } catch (error) {
        console.warn("infinity-domicile: iPlay 2.0 flag check failed", error);
      }
    }
    if (this.disposed) return;
    this.apps = mergeCatalogEntries(installed, { iplay2 })
      .map((entry) => {
        const record: AppRecord = { ...entry, key: keyOf(entry.id) };
        const cached = this.iconCache.get(record.key);
        if (cached !== undefined) record.iconUrl = cached;
        return record;
      })
      .sort((first, second) => first.name.localeCompare(second.name));
    this.byKey = new Map(this.apps.map((app) => [app.key.toLowerCase(), app]));
    // A periodic catalog reload must not repaint the launcher/dock when nothing
    // changed.  Package installs and removals change this signature; icon-only
    // changes are handled by the icon retry path below.
    const signature = this.apps
      .map((app) => [app.id, app.name, app.icon ?? "", app.command.join(" ")].join("\u0000"))
      .join("\u0001");
    const changed = signature !== this.lastSignature;
    this.lastSignature = signature;
    let iconLookup: ((name: string) => Promise<unknown>) | null = null;
    if (this.modernApps?.icons !== undefined) {
      const api = this.modernApps;
      iconLookup = async (name: string): Promise<unknown> => {
        try {
          const result = await api.icons!([name], {
            contexts: ["apps", "places", "devices", "legacy", "categories"],
            size: 64,
            theme: "Adwaita",
          });
          const raw = resultValue<readonly unknown[]>(result);
          const list = Array.isArray(raw) ? raw : [];
          const found =
            list.find((item) => isRecordValue(item) && item.name === name) ?? list[0];
          const url =
            isRecordValue(found) && typeof found.url === "string" ? found.url : undefined;
          return {
            isOk: () => true,
            unwrap: () =>
              url === undefined
                ? { isSome: () => false, unwrap: () => undefined }
                : { isSome: () => true, unwrap: () => url },
          };
        } catch {
          return { isOk: () => false, unwrap: () => null };
        }
      };
    } else {
      try {
        iconLookup = appIcons(
          this.domicile as never,
          dirs,
          ["apps", "places", "devices", "legacy", "categories"],
          { size: 64, theme: "Adwaita" },
        ) as unknown as (name: string) => Promise<unknown>;
      } catch (error) {
        console.warn("infinity-domicile: icon lookup failed", error);
        iconLookup = null;
      }
    }
    this.iconLookup = iconLookup;
    if (this.disposed || !changed) return;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        // One broken dock/widget renderer must not stop the catalogue or
        // reject the shared load promise for every later caller.
        console.warn("infinity-domicile: app catalog listener failed", error);
      }
    }
    // Icons are resolved in the background so the launcher opens at once.
    void this.resolveIcons();
  }

  /**
   * Resolve icons through the local shell API as well as the SDK.  The SDK's
   * filesystem adapter is not available in every engine build; the API uses
   * the same icon theme but always returns a data URL the page can draw.
   */
  private async resolveBackendIcons(): Promise<void> {
    if (this.run === undefined || this.backendIconsUnavailable) return;
    const names = [...new Set(
      this.apps
        .filter((app) =>
          typeof app.icon === "string" &&
          app.icon !== "" &&
          (app.iconUrl === undefined || app.iconUrl === "") &&
          !this.backendIconMisses.has(app.icon),
        )
        .map((app) => app.icon as string),
    )];
    if (names.length === 0) return;
    const api = new ShellApi({ run: this.run });
    let changed = false;
    for (let offset = 0; offset < names.length; offset += 8) {
      const chunk = names.slice(offset, offset + 8);
      try {
        const response = await api.get<Record<string, unknown>>(
          `/api/icons?names=${encodeURIComponent(chunk.join(","))}`,
        );
        if (!response.ok) {
          if (
            response.unauthorized === true ||
            response.offline === true ||
            response.status === 0 ||
            response.status === 401 ||
            response.status === 403
          ) {
            this.backendIconsUnavailable = true;
            break;
          }
          for (const name of chunk) this.backendIconMisses.add(name);
          continue;
        }
        const icons = response.value !== null && typeof response.value === "object"
          ? (response.value as Record<string, unknown>).icons
          : null;
        const returned =
          icons !== null && typeof icons === "object"
            ? (icons as Record<string, unknown>)
            : {};
        for (const name of chunk) {
          const url = returned[name];
          if (typeof url !== "string" || url === "") {
            this.backendIconMisses.add(name);
            continue;
          }
          for (const app of this.apps) {
            if (app.icon !== name || app.iconUrl === url) continue;
            this.cacheIcon(app.key, url);
            app.iconUrl = url;
            changed = true;
          }
        }
      } catch {
        this.backendIconsUnavailable = true;
        break;
      }
    }
    if (!changed) return;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        console.warn("infinity-domicile: app catalog listener failed", error);
      }
    }
  }

  /** Keep the icon cache bounded; icons are small but a long session can grow it. */
  private cacheIcon(key: string, url: string | undefined): void {
    this.iconCache.delete(key);
    this.iconCache.set(key, url);
    while (this.iconCache.size > this.iconCacheLimit) {
      const oldest = this.iconCache.keys().next().value;
      if (oldest === undefined) break;
      this.iconCache.delete(oldest);
    }
  }

  /** Ask for icons again, for example when the launcher opens. */
  ensureIcons(): void {
    if (this.disposed) return;
    if (this.apps.every((app) => app.icon === undefined || app.icon === "" || app.iconUrl)) {
      return;
    }
    this.iconRetry = 0;
    if (this.backendIconsUnavailable) this.backendIconsUnavailable = false;
    void this.resolveIcons();
  }

  /** Re-resolve icons after the system icon theme changes. */
  reloadIcons(): void {
    if (this.disposed) return;
    this.iconCache.clear();
    this.backendIconMisses.clear();
    this.backendIconsUnavailable = false;
    this.iconRetry = 0;
    for (const app of this.apps) app.iconUrl = undefined;
    for (const listener of this.listeners) listener();
    void this.resolveIcons();
  }

  /** Resolve icons in parallel, informing the UI as each arrives. */
  private scheduleIconRetry(): void {
    if (this.disposed || this.iconRetryTimer !== null) return;
    const pending = this.apps.some((app) => {
      if (app.icon === undefined || app.icon === "") return false;
      if (app.iconUrl !== undefined && app.iconUrl !== "") return false;
      // Already attempted through the SDK (including recorded misses) or the
      // backend (recorded misses/offline) this theme generation.
      if (this.iconCache.has(app.key)) return false;
      if (this.backendIconMisses.has(app.icon)) return false;
      if (this.backendIconsUnavailable) return false;
      return true;
    });
    if (!pending || this.iconRetry >= 3) return;
    this.iconRetry += 1;
    const delay = Math.min(5000, 1000 + this.iconRetry * 400);
    this.iconRetryTimer = window.setTimeout(() => {
      this.iconRetryTimer = null;
      if (!this.disposed) void this.resolveIcons();
    }, delay);
  }

  private async resolveIcons(): Promise<void> {
    if (this.disposed) return;
    try {
      await this.resolveBackendIcons();
    } catch {
      // A backend miss must not stop the SDK lookup or the retry timer.
    }
    if (this.disposed) return;
    if (this.iconLookup === null) {
      this.scheduleIconRetry();
      return;
    }
    const lookup = this.iconLookup;
    await Promise.all(
      this.apps.map(async (app) => {
        const name = app.icon;
        if (name === undefined || name === "" || this.iconCache.has(app.key)) return;
        try {
          const result = (await lookup(name)) as {
            isOk?: () => boolean;
            unwrap?: () => { isSome?: () => boolean; unwrap?: () => string } | null;
          };
          let url: string | undefined;
          if (result?.isOk?.() === true && result.unwrap !== undefined) {
            const option = result.unwrap();
            if (option?.isSome?.() === true && option.unwrap !== undefined) {
              url = option.unwrap();
            }
          }
          this.cacheIcon(app.key, url);
          app.iconUrl = url;
          if (url !== undefined) {
            for (const listener of this.listeners) listener();
          }
        } catch {
          this.cacheIcon(app.key, undefined);
        }
      }),
    );
    if (!this.disposed) this.scheduleIconRetry();
  }

  /** Trigger a resolve for an app that was not in the initial list. */
  async iconFor(app: AppRecord): Promise<string | undefined> {
    if (app.iconUrl !== undefined) return app.iconUrl;
    const cached = this.iconCache.get(app.key);
    if (cached !== undefined || this.iconCache.has(app.key)) return cached;
    if (app.icon === undefined || app.icon === "" || this.iconLookup === null) return undefined;
    try {
      const result = (await this.iconLookup(app.icon)) as {
        isOk?: () => boolean;
        unwrap?: () => { isSome?: () => boolean; unwrap?: () => string } | null;
      };
      let url: string | undefined;
      if (result?.isOk?.() === true && result.unwrap !== undefined) {
        const option = result.unwrap();
        if (option?.isSome?.() === true && option.unwrap !== undefined) url = option.unwrap();
      }
      this.cacheIcon(app.key, url);
      app.iconUrl = url;
      if (url !== undefined) {
        for (const listener of this.listeners) listener();
      }
      return url;
    } catch {
      this.cacheIcon(app.key, undefined);
      return undefined;
    }
  }
}

export const pinnedApps = (
  catalog: AppCatalog,
  pinned: readonly string[],
): AppRecord[] =>
  pinned
    .map((key) => catalog.get(key))
    .filter((app): app is AppRecord => app !== undefined);
