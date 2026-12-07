/**
 * User repositories for widgets, extensions and the app store.
 *
 * A repository is a single JSON file fetched through the shell (curl), so it
 * works on any HTTPS host without relying on browser CORS. Widgets and
 * extensions are installed client-side into the normal settings; store
 * entries are thin package references installed by the existing Store API.
 */
import type {
  ExtensionDef,
  ExtensionPermission,
  RepoOrigin,
  WidgetInstance,
  WidgetType,
} from "./core";
import { EXTENSION_PERMISSIONS, WIDGET_TYPES } from "./core";
import { h, icon, replace } from "./dom";
import {
  createWidget,
  normaliseWidgetCode,
  widgetCategoryOf,
  widgetIconName,
  type CustomWidgetCode,
  type WidgetCategoryId,
} from "./widgets";
import "./repositories.css";

export type RepositoryKind = "widgets" | "extensions" | "apps";
export type RepositoryEntryKind = RepositoryKind | "mixed";

export type Repository = {
  id: string;
  name: string;
  url: string;
  kind: RepositoryEntryKind;
  enabled: boolean;
  addedAt: number;
  lastSync?: number;
  lastError?: string;
};

export type RepoWidget = {
  id: string;
  name: string;
  description?: string;
  version?: string;
  author?: string;
  category?: WidgetCategoryId;
  type: WidgetType;
  width?: number;
  height?: number;
  color?: string;
  radius?: number;
  opacity?: number;
  title?: string;
  text?: string;
  city?: string;
  value?: string;
  code?: Partial<CustomWidgetCode>;
};

export type RepoExtension = {
  id: string;
  name: string;
  description?: string;
  version?: string;
  author?: string;
  icon?: string;
  homepage?: string;
  permissions?: ExtensionPermission[];
  css?: string;
  html?: string;
  js?: string;
  python?: string;
};

export type RepoAppInstall = {
  type: "arch" | "aur" | "flatpak";
  /** Package name for arch/aur. */
  name?: string;
  /** Flatpak application id. */
  id?: string;
};

export type RepoApp = {
  id: string;
  name: string;
  description?: string;
  version?: string;
  vendor?: string;
  category?: string;
  category_label?: string;
  icon?: string;
  accent?: string;
  size_mb?: number;
  install: RepoAppInstall;
};

export type RepoManifest = {
  schema: string;
  id?: string;
  name: string;
  version?: string;
  author?: string;
  description?: string;
  homepage?: string;
  icon?: string;
  widgets?: RepoWidget[];
  extensions?: RepoExtension[];
  apps?: RepoApp[];
};

export type RepoFetchResult =
  | { ok: true; manifest: RepoManifest; fetchedAt: number }
  | { ok: false; error: string };

const REPOSITORY_KEY = "infinityos.domicile.repositories.v1";
const REPOSITORY_CACHE_KEY = "infinityos.domicile.repository-cache.v1";
const REPOSITORY_INSTALLED_KEY = "infinityos.domicile.repository-installed.v1";
const CACHE_TTL = 5 * 60 * 1000;
const MAX_MANIFEST_CHARS = 4_000_000;

const text = (value: unknown, max: number): string =>
  typeof value === "string" ? value.slice(0, max) : "";

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const number = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const bool = (value: unknown, fallback = false): boolean =>
  typeof value === "boolean" ? value : fallback;

const slug = (value: string, max = 48): string =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max) || "item";

const shortHash = (value: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};

export const normaliseRepositoryUrl = (value: string): string | undefined => {
  const raw = value.trim();
  if (raw.length === 0 || raw.length > 2000) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
};

const hostLabel = (value: string): string => {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
};

const normaliseKind = (value: unknown): RepositoryEntryKind =>
  value === "widgets" || value === "extensions" || value === "apps" || value === "mixed"
    ? value
    : "mixed";

const normalisePermissions = (value: unknown): ExtensionPermission[] => {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(EXTENSION_PERMISSIONS);
  return [...new Set(value.filter((item): item is string => typeof item === "string" && allowed.has(item)))]
    .slice(0, EXTENSION_PERMISSIONS.length) as ExtensionPermission[];
};

const normaliseCode = (value: unknown): Partial<CustomWidgetCode> | undefined => {
  const source = record(value);
  if (Object.keys(source).length === 0) return undefined;
  const code: Partial<CustomWidgetCode> = {};
  if (typeof source.html === "string") code.html = source.html.slice(0, 50_000);
  if (typeof source.css === "string") code.css = source.css.slice(0, 50_000);
  if (typeof source.js === "string") code.js = source.js.slice(0, 50_000);
  if (typeof source.python === "string") code.python = source.python.slice(0, 50_000);
  return code;
};

const parseInstall = (value: unknown): RepoAppInstall | undefined => {
  if (typeof value === "string") {
    const [type = "", target = ""] = value.split(":", 2);
    if (type === "arch" || type === "aur") {
      return target.trim() === "" ? undefined : { type, name: target.trim().slice(0, 200) };
    }
    if (type === "flatpak") {
      return target.trim() === "" ? undefined : { type, id: target.trim().slice(0, 200) };
    }
    return undefined;
  }
  const source = record(value);
  const type = source.type;
  if (type !== "arch" && type !== "aur" && type !== "flatpak") return undefined;
  if (type === "flatpak") {
    const id = text(source.id, 200).trim();
    return id === "" ? undefined : { type, id };
  }
  const name = text(source.name, 200).trim();
  return name === "" ? undefined : { type, name };
};

const normaliseWidget = (value: unknown): RepoWidget | undefined => {
  const source = record(value);
  const id = text(source.id, 80).trim();
  const name = text(source.name, 120).trim();
  const type = source.type;
  if (
    id === "" ||
    name === "" ||
    typeof type !== "string" ||
    !(WIDGET_TYPES as readonly string[]).includes(type)
  ) {
    return undefined;
  }
  // Python widgets execute shell commands. Repositories must not install
  // executable code silently; users can create a Python widget themselves.
  if (type === "python") return undefined;
  const category = text(source.category, 40) as WidgetCategoryId;
  const entry: RepoWidget = {
    id,
    name,
    type: type as WidgetType,
    category: category === "time" || category === "system" || category === "productivity" || category === "info" || category === "custom"
      ? category
      : widgetCategoryOf(type as WidgetType),
  };
  const description = text(source.description, 500);
  if (description !== "") entry.description = description;
  const version = text(source.version, 40);
  if (version !== "") entry.version = version;
  const author = text(source.author, 120);
  if (author !== "") entry.author = author;
  const width = number(source.width, 0, 0, 1200);
  if (width > 0) entry.width = width;
  const height = number(source.height, 0, 0, 900);
  if (height > 0) entry.height = height;
  const color = text(source.color, 9);
  if (/^#[0-9a-f]{6}$/i.test(color)) entry.color = color;
  const radius = number(source.radius, -1, 0, 36);
  if (radius >= 0) entry.radius = radius;
  const opacity = number(source.opacity, -1, 0.1, 1);
  if (opacity > 0) entry.opacity = opacity;
  const title = text(source.title, 80);
  if (title !== "") entry.title = title;
  const body = text(source.text, 4000);
  if (body !== "") entry.text = body;
  const city = text(source.city, 120);
  if (city !== "") entry.city = city;
  const widgetValue = text(source.value, 500);
  if (widgetValue !== "") entry.value = widgetValue;
  const code = normaliseCode(source.code);
  if (code !== undefined) entry.code = { ...code, python: "" };
  return entry;
};

const normaliseExtension = (value: unknown): RepoExtension | undefined => {
  const source = record(value);
  const id = text(source.id, 80).trim();
  const name = text(source.name, 120).trim();
  if (id === "" || name === "") return undefined;
  const entry: RepoExtension = { id, name };
  const description = text(source.description, 500);
  if (description !== "") entry.description = description;
  const version = text(source.version, 40);
  if (version !== "") entry.version = version;
  const author = text(source.author, 120);
  if (author !== "") entry.author = author;
  const iconValue = text(source.icon, 4);
  if (iconValue !== "") entry.icon = iconValue;
  const homepage = text(source.homepage, 500);
  if (homepage !== "") entry.homepage = homepage;
  const permissions = normalisePermissions(source.permissions);
  if (permissions.length > 0) entry.permissions = permissions;
  const css = text(source.css, 50_000);
  if (css !== "") entry.css = css;
  const html = text(source.html, 50_000);
  if (html !== "") entry.html = html;
  const js = text(source.js, 50_000);
  if (js !== "") entry.js = js;
  const python = text(source.python, 50_000);
  if (python !== "") entry.python = python;
  return entry;
};

const normaliseApp = (value: unknown): RepoApp | undefined => {
  const source = record(value);
  const id = text(source.id, 120).trim();
  const name = text(source.name, 120).trim();
  const install = parseInstall(source.install);
  if (id === "" || name === "" || install === undefined) return undefined;
  const entry: RepoApp = { id, name, install };
  const description = text(source.description, 1000);
  if (description !== "") entry.description = description;
  const version = text(source.version, 40);
  if (version !== "") entry.version = version;
  const vendor = text(source.vendor, 120);
  if (vendor !== "") entry.vendor = vendor;
  const category = text(source.category, 60);
  if (category !== "") entry.category = category;
  const categoryLabel = text(source.category_label, 80);
  if (categoryLabel !== "") entry.category_label = categoryLabel;
  const iconUrl = text(source.icon, 500);
  if (iconUrl !== "") entry.icon = iconUrl;
  const accent = text(source.accent, 9);
  if (/^#[0-9a-f]{6}$/i.test(accent)) entry.accent = accent;
  const size = number(source.size_mb, 0, 0, 1_000_000);
  if (size > 0) entry.size_mb = size;
  return entry;
};

export const parseRepoManifest = (value: unknown): RepoManifest | undefined => {
  const source = record(value);
  const schema = text(source.schema, 80);
  if (schema !== "" && !schema.startsWith("infinityos.repo")) return undefined;
  const widgets = Array.isArray(source.widgets)
    ? source.widgets.flatMap((item) => {
        const entry = normaliseWidget(item);
        return entry === undefined ? [] : [entry];
      }).slice(0, 200)
    : [];
  const extensions = Array.isArray(source.extensions)
    ? source.extensions.flatMap((item) => {
        const entry = normaliseExtension(item);
        return entry === undefined ? [] : [entry];
      }).slice(0, 100)
    : [];
  const apps = Array.isArray(source.apps)
    ? source.apps.flatMap((item) => {
        const entry = normaliseApp(item);
        return entry === undefined ? [] : [entry];
      }).slice(0, 500)
    : [];
  if (widgets.length === 0 && extensions.length === 0 && apps.length === 0) return undefined;
  const manifest: RepoManifest = {
    schema: schema === "" ? "infinityos.repo.v1" : schema,
    name: text(source.name, 120).trim() || "InfinityOS repository",
    widgets,
    extensions,
    apps,
  };
  const id = text(source.id, 80).trim();
  if (id !== "") manifest.id = id;
  const version = text(source.version, 40);
  if (version !== "") manifest.version = version;
  const author = text(source.author, 120);
  if (author !== "") manifest.author = author;
  const description = text(source.description, 1000);
  if (description !== "") manifest.description = description;
  const homepage = text(source.homepage, 500);
  if (homepage !== "") manifest.homepage = homepage;
  const manifestIcon = text(source.icon, 500);
  if (manifestIcon !== "") manifest.icon = manifestIcon;
  return manifest;
};

type CacheEntry = { at: number; manifest: RepoManifest };

const readCache = (): Record<string, CacheEntry> => {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(REPOSITORY_CACHE_KEY);
    if (raw === null) return {};
    const parsed = record(JSON.parse(raw) as unknown);
    const result: Record<string, CacheEntry> = {};
    for (const [url, value] of Object.entries(parsed).slice(0, 100)) {
      const entry = record(value);
      const manifest = parseRepoManifest(entry.manifest);
      if (manifest !== undefined && typeof entry.at === "number") {
        result[url] = { at: entry.at, manifest };
      }
    }
    return result;
  } catch {
    return {};
  }
};

const writeCache = (cache: Record<string, CacheEntry>): void => {
  try {
    if (typeof localStorage === "undefined") return;
    const entries = Object.entries(cache)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 60);
    localStorage.setItem(REPOSITORY_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // The cache is an optimisation; a full quota must not break settings.
  }
};

export const readRepositories = (): Repository[] => {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(REPOSITORY_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((value): Repository | undefined => {
        const source = record(value);
        const id = text(source.id, 80).trim();
        const url = normaliseRepositoryUrl(text(source.url, 2000));
        if (id === "" || url === undefined) return undefined;
        const repository: Repository = {
          id,
          name: text(source.name, 120).trim() || hostLabel(url),
          url,
          kind: normaliseKind(source.kind),
          enabled: bool(source.enabled, true),
          addedAt: number(source.addedAt, Date.now(), 0, Number.MAX_SAFE_INTEGER),
        };
        const lastSync = number(source.lastSync, 0, 0, Number.MAX_SAFE_INTEGER);
        if (lastSync > 0) repository.lastSync = lastSync;
        const lastError = text(source.lastError, 500);
        if (lastError !== "") repository.lastError = lastError;
        return repository;
      })
      .filter((item): item is Repository => item !== undefined)
      .slice(0, 60);
  } catch {
    return [];
  }
};

export const writeRepositories = (repositories: readonly Repository[]): boolean => {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(REPOSITORY_KEY, JSON.stringify(repositories.slice(0, 60)));
    return true;
  } catch {
    return false;
  }
};

export const repositoryId = (url: string, name: string): string =>
  `repo-${slug(name, 24)}-${shortHash(url)}`.slice(0, 80);

export const addRepository = async (
  run: (argv: string[]) => Promise<string>,
  input: { url: string; kind: RepositoryEntryKind; name?: string },
): Promise<{ ok: true; repository: Repository } | { ok: false; error: string }> => {
  const url = normaliseRepositoryUrl(input.url);
  if (url === undefined) return { ok: false, error: "invalid-url" };
  const repositories = readRepositories();
  const duplicate = repositories.find((repository) => repository.url === url);
  if (duplicate !== undefined) return { ok: false, error: "duplicate" };
  const fetched = await fetchRepository(run, url, true);
  if (!fetched.ok) return { ok: false, error: fetched.error };
  const repository: Repository = {
    id: repositoryId(url, input.name ?? fetched.manifest.name),
    name: input.name?.trim() || fetched.manifest.name || hostLabel(url),
    url,
    kind: input.kind,
    enabled: true,
    addedAt: Date.now(),
    lastSync: fetched.fetchedAt,
  };
  if (!writeRepositories([...repositories, repository])) {
    return { ok: false, error: "storage" };
  }
  return { ok: true, repository };
};

export const removeRepository = (id: string): void => {
  const repositories = readRepositories();
  const removed = repositories.find((repository) => repository.id === id);
  writeRepositories(repositories.filter((repository) => repository.id !== id));
  if (removed !== undefined) {
    const cache = readCache();
    delete cache[removed.url];
    writeCache(cache);
  }
};

export const updateRepository = (id: string, patch: Partial<Repository>): void => {
  const repositories = readRepositories().map((repository) =>
    repository.id === id ? { ...repository, ...patch } : repository,
  );
  writeRepositories(repositories);
};

export const repositoriesFor = (kind: RepositoryKind): Repository[] =>
  readRepositories().filter(
    (repository) => repository.kind === kind || repository.kind === "mixed",
  );

const shellQuote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

export const fetchRepository = async (
  run: (argv: string[]) => Promise<string>,
  url: string,
  force = false,
): Promise<RepoFetchResult> => {
  const normalised = normaliseRepositoryUrl(url);
  if (normalised === undefined) return { ok: false, error: "invalid-url" };
  const cache = readCache();
  const cached = cache[normalised];
  if (!force && cached !== undefined && Date.now() - cached.at < CACHE_TTL) {
    return { ok: true, manifest: cached.manifest, fetchedAt: cached.at };
  }
  const command = [
    "curl -fsSL --max-time 25 --retry 1",
    "-H 'Accept: application/json'",
    "-H 'User-Agent: InfinityOS-Repository/1.0'",
    shellQuote(normalised),
  ].join(" ");
  let output = "";
  try {
    output = await run(["sh", "-c", `${command} 2>/dev/null || true`]);
  } catch {
    return { ok: false, error: "network" };
  }
  if (output.trim() === "") return { ok: false, error: "empty" };
  if (output.length > MAX_MANIFEST_CHARS) return { ok: false, error: "too-large" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(output) as unknown;
  } catch {
    return { ok: false, error: "invalid-json" };
  }
  const manifest = parseRepoManifest(parsed);
  if (manifest === undefined) return { ok: false, error: "invalid-manifest" };
  const fetchedAt = Date.now();
  cache[normalised] = { at: fetchedAt, manifest };
  writeCache(cache);
  return { ok: true, manifest, fetchedAt };
};

const sanitiseExtensionHtml = (html: string): string =>
  html
    .replace(/<(script|iframe|object|embed|link|meta|base|form)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|iframe|object|embed|link|meta|base|form)\b[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // URL attributes that can execute script or bypass a form action.
    .replace(
      /\s(?:href|xlink:href|src|srcset|poster|formaction|action|srcdoc)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,
      (match, value: string) =>
        /^\s*["']?\s*(?:javascript|vbscript|data:text\/html)/i.test(value) ? "" : match,
    )
    .replace(/(?:href|xlink:href|src|srcset|poster|formaction|action)\s*=\s*("|')?\s*(?:javascript|vbscript|data:text\/html):[^"'\s>]*/gi, "")
    .slice(0, 50_000);

const originOf = (repository: Repository, itemId: string, version?: string): RepoOrigin => ({
  repoId: repository.id,
  repoUrl: repository.url,
  itemId,
  ...(version === undefined || version === "" ? {} : { version }),
});

const uniqueId = (base: string, used: ReadonlySet<string>): string => {
  if (!used.has(base)) return base;
  for (let index = 2; index < 200; index += 1) {
    const candidate = `${base}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
};

export const widgetFromRepository = (
  repository: Repository,
  entry: RepoWidget,
  existing: readonly WidgetInstance[],
  index: number,
): { widget: WidgetInstance; code?: CustomWidgetCode; replaced: boolean } => {
  const previous = existing.find(
    (widget) =>
      widget.origin?.repoUrl === repository.url && widget.origin.itemId === entry.id,
  );
  const used = new Set(existing.map((widget) => widget.id));
  const base = `repo-${slug(repository.id, 28)}-${slug(entry.id, 32)}`.slice(0, 76);
  const id = previous?.id ?? uniqueId(base, used);
  const fallback = createWidget(entry.type, index);
  const widget: WidgetInstance = {
    ...fallback,
    id,
    type: entry.type,
    x: previous?.x ?? 32 + (index % 4) * 26,
    y: previous?.y ?? 92 + (index % 5) * 26,
    width: entry.width ?? fallback.width,
    height: entry.height ?? fallback.height,
    color: entry.color ?? fallback.color,
    radius: entry.radius ?? fallback.radius,
    opacity: entry.opacity ?? fallback.opacity,
    title: entry.title ?? entry.name,
    text: entry.text ?? fallback.text,
    city: entry.city ?? fallback.city,
    value: entry.value ?? fallback.value,
    scriptEnabled: undefined,
    origin: originOf(repository, entry.id, entry.version),
  };
  const code =
    entry.type === "custom"
      ? normaliseWidgetCode({ ...entry.code, python: "" })
      : undefined;
  return { widget, ...(code === undefined ? {} : { code }), replaced: previous !== undefined };
};

export const extensionFromRepository = (
  repository: Repository,
  entry: RepoExtension,
  existing: readonly ExtensionDef[],
): { extension: ExtensionDef; replaced: boolean } => {
  const previous = existing.find(
    (extension) =>
      extension.origin?.repoUrl === repository.url && extension.origin.itemId === entry.id,
  );
  const used = new Set(existing.map((extension) => extension.id));
  const base = `repo-${slug(repository.id, 28)}-${slug(entry.id, 32)}`.slice(0, 76);
  const id = previous?.id ?? uniqueId(base, used);
  const permissions = (entry.permissions ?? []).filter(
    (permission): permission is ExtensionPermission => permission !== "commands",
  );
  const extension: ExtensionDef = {
    id,
    name: entry.name,
    enabled: true,
    css: entry.css ?? "",
    html: sanitiseExtensionHtml(entry.html ?? ""),
    js: entry.js ?? "",
    python: entry.python ?? "",
    pythonEnabled: false,
    permissions,
    ...(entry.homepage === undefined ? {} : { homepage: entry.homepage }),
    origin: originOf(repository, entry.id, entry.version),
  };
  return { extension, replaced: previous !== undefined };
};

export const widgetHasRepositoryOrigin = (
  widget: WidgetInstance,
  repository: Repository,
  entry: RepoWidget,
): boolean =>
  widget.origin?.repoUrl === repository.url && widget.origin.itemId === entry.id;

export const extensionHasRepositoryOrigin = (
  extension: ExtensionDef,
  repository: Repository,
  entry: RepoExtension,
): boolean =>
  extension.origin?.repoUrl === repository.url && extension.origin.itemId === entry.id;

const readInstalledKeys = (): string[] => {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(REPOSITORY_INSTALLED_KEY);
    const parsed = raw === null ? [] : (JSON.parse(raw) as unknown);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string").slice(0, 500)
      : [];
  } catch {
    return [];
  }
};

export const markRepositoryAppInstalled = (repository: Repository, app: RepoApp): void => {
  const key = `${repository.url}#${app.id}`;
  try {
    const keys = new Set(readInstalledKeys());
    keys.add(key);
    localStorage.setItem(REPOSITORY_INSTALLED_KEY, JSON.stringify([...keys].slice(-500)));
  } catch {
    // Non-critical state.
  }
};

export const repositoryAppInstalled = (repository: Repository, app: RepoApp): boolean =>
  readInstalledKeys().includes(`${repository.url}#${app.id}`);

/* ------------------------------------------------------------------ */
/* UI                                                                  */
/* ------------------------------------------------------------------ */

type BrowserOptions = {
  kind: RepositoryKind;
  lang: "ru" | "en";
  run: (argv: string[]) => Promise<string>;
  onNotify?: (message: string) => void;
  confirm?: (message: string) => Promise<boolean>;
  installedWidget?: (repository: Repository, entry: RepoWidget) => boolean;
  installedExtension?: (repository: Repository, entry: RepoExtension) => boolean;
  installedApp?: (repository: Repository, entry: RepoApp) => boolean;
  onInstallWidget?: (repository: Repository, entry: RepoWidget) => void | Promise<void>;
  onInstallExtension?: (repository: Repository, entry: RepoExtension) => void | Promise<void>;
  onInstallApp?: (repository: Repository, entry: RepoApp) => void | Promise<void>;
};

type LoadedRepository = {
  repository: Repository;
  manifest?: RepoManifest;
  fetchedAt?: number;
  error?: string;
};

const KIND_TEXT: Record<RepositoryKind, { ru: string; en: string; hintRu: string; hintEn: string }> = {
  widgets: {
    ru: "Репозитории виджетов",
    en: "Widget repositories",
    hintRu: "JSON-каталоги с готовыми виджетами. Подключите адрес, обновите каталог и установите виджет на рабочий стол.",
    hintEn: "JSON catalogs with ready-made widgets. Add a URL, refresh the catalog and install widgets to the desktop.",
  },
  extensions: {
    ru: "Репозитории расширений",
    en: "Extension repositories",
    hintRu: "Каталоги расширений оболочки. CSS и HTML применяются сразу, JS работает в sandbox, Python из репозитория отключён.",
    hintEn: "Shell extension catalogs. CSS and HTML apply immediately, JS runs sandboxed, repository Python stays disabled.",
  },
  apps: {
    ru: "Репозитории приложений",
    en: "App repositories",
    hintRu: "Каталоги приложений и пакетов. Установка идёт через pacman, AUR или Flatpak — те же проверенные операции, что и в Store.",
    hintEn: "Application and package catalogs. Installs use pacman, AUR or Flatpak — the same vetted operations as the rest of the Store.",
  },
};

const sampleManifest = (kind: RepositoryKind): string => {
  if (kind === "widgets") {
    return JSON.stringify(
      {
        schema: "infinityos.repo.v1",
        id: "my-widgets",
        name: "My widget collection",
        version: "1.0.0",
        author: "your-name",
        description: "A small example repository for InfinityOS widgets.",
        widgets: [
          {
            id: "focus-clock",
            name: "Focus clock",
            description: "Large clock with seconds.",
            type: "clock",
            category: "time",
            width: 260,
            height: 150,
            color: "#7aa2ff",
            value: "seconds",
          },
          {
            id: "glass-note",
            name: "Glass note",
            description: "A declarative custom widget.",
            type: "custom",
            category: "custom",
            width: 280,
            height: 190,
            color: "#7ce3b0",
            code: {
              html: '<div class="card"><b>Hello</b><span>Repository widget</span></div>',
              css: ".card{display:flex;flex-direction:column;gap:4px;padding:14px;height:100%;box-sizing:border-box;border-radius:14px;background:rgba(124,227,176,.1);border:1px solid rgba(124,227,176,.28)}b{font-size:18px}span{font-size:11px;opacity:.72}",
              js: "",
            },
          },
        ],
      },
      null,
      2,
    );
  }
  if (kind === "extensions") {
    return JSON.stringify(
      {
        schema: "infinityos.repo.v1",
        id: "my-extensions",
        name: "My extension collection",
        version: "1.0.0",
        author: "your-name",
        extensions: [
          {
            id: "corner-clock",
            name: "Corner clock",
            version: "1.0.0",
            icon: "◷",
            description: "A small live clock in the desktop corner.",
            css: ".corner-clock{position:fixed;right:18px;bottom:18px;z-index:40;padding:8px 12px;border-radius:12px;background:rgba(20,25,39,.86);border:1px solid rgba(255,255,255,.16);font:600 13px var(--font);color:var(--text);pointer-events:none}",
            html: '<div class="corner-clock" id="repo-clock">--:--</div>',
            js: "const el=document.getElementById('repo-clock');const tick=()=>{el.textContent=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})};tick();setInterval(tick,1000);",
            permissions: [],
          },
          {
            id: "notify-demo",
            name: "Notify demo",
            version: "1.0.0",
            icon: "✦",
            description: "Shows a notification once when enabled.",
            css: "",
            html: "",
            js: "infinity.notify('Extension repository works');",
            permissions: [],
          },
        ],
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      schema: "infinityos.repo.v1",
      id: "my-apps",
      name: "My app collection",
      version: "1.0.0",
      author: "your-name",
      apps: [
        {
          id: "firefox",
          name: "Firefox",
          description: "Popular open-source browser from Arch extra.",
          version: "latest",
          category: "network",
          category_label: "Network",
          accent: "#ff9f43",
          install: { type: "arch", name: "firefox" },
        },
        {
          id: "visual-studio-code-bin",
          name: "Visual Studio Code",
          description: "Code editor from the AUR.",
          version: "latest",
          category: "development",
          category_label: "Development",
          accent: "#67d7e8",
          install: { type: "aur", name: "visual-studio-code-bin" },
        },
        {
          id: "org.gnome.Calculator",
          name: "GNOME Calculator",
          description: "Calculator from Flathub.",
          version: "latest",
          category: "utility",
          category_label: "Utilities",
          accent: "#a78bfa",
          install: { type: "flatpak", id: "org.gnome.Calculator" },
        },
      ],
    },
    null,
    2,
  );
};

export class RepositoryBrowser {
  private readonly options: BrowserOptions;
  private readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly catalog: HTMLElement;
  private readonly status: HTMLElement;
  private readonly help: HTMLElement;
  private readonly urlInput: HTMLInputElement;
  private loaded: LoadedRepository[] = [];
  private busy = false;

  constructor(options: BrowserOptions) {
    this.options = options;
    this.root = h("section", { class: "repo-browser", dataset: { repoKind: options.kind } });
    this.list = h("div", { class: "repo-list" });
    this.catalog = h("div", { class: "repo-catalog" });
    this.status = h("p", { class: "repo-status", attrs: { role: "status", "aria-live": "polite" } });
    this.help = this.buildHelp();
    this.urlInput = h("input", {
      class: "repo-url",
      attrs: {
        type: "url",
        placeholder: this.l(
          "https://example.com/infinity-repo.json",
          "https://example.com/infinity-repo.json",
        ),
        spellcheck: "false",
        autocomplete: "off",
      },
    }) as HTMLInputElement;
    this.build();
    void this.refresh();
  }

  element(): HTMLElement {
    return this.root;
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private build(): void {
    const copy = KIND_TEXT[this.options.kind];
    const helpButton = h(
      "button",
      {
        class: "repo-help-toggle",
        attrs: {
          type: "button",
          title: this.l("Как создать репозиторий", "How to create a repository"),
          "aria-expanded": "false",
        },
        on: {
          click: () => {
            const open = this.help.hidden;
            this.help.hidden = !open;
            helpButton.setAttribute("aria-expanded", String(open));
            helpButton.classList.toggle("active", open);
          },
        },
      },
      h("span", { text: "?" }),
    );
    const addButton = h(
      "button",
      {
        class: "repo-add",
        attrs: { type: "button" },
        on: { click: () => void this.add() },
      },
      icon("plus", 14),
      h("span", { text: this.l("Добавить", "Add") }),
    );
    const refreshButton = h(
      "button",
      {
        class: "repo-refresh",
        attrs: { type: "button", title: this.l("Обновить все", "Refresh all") },
        on: { click: () => void this.refresh(true) },
      },
      icon("refresh", 14),
      h("span", { text: this.l("Обновить", "Refresh") }),
    );
    const header = h(
      "header",
      { class: "repo-head" },
      h(
        "div",
        { class: "repo-head-copy" },
        h("h3", {}, h("span", { class: "repo-head-mark" }, icon("grid", 14)), h("span", { text: this.l(copy.ru, copy.en) })),
        h("p", { text: this.l(copy.hintRu, copy.hintEn) }),
      ),
      helpButton,
    );
    const form = h(
      "div",
      { class: "repo-add-row" },
      this.urlInput,
      addButton,
      refreshButton,
    );
    this.urlInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.add();
      }
    });
    replace(this.root, header, form, this.status, this.help, this.list, this.catalog);
  }

  private buildHelp(): HTMLElement {
    const code = sampleManifest(this.options.kind);
    const pre = h("pre", { class: "repo-help-code", text: code });
    const copy = h(
      "button",
      {
        class: "repo-help-copy",
        attrs: { type: "button" },
        on: {
          click: () => {
            const done = (): void => {
              this.options.onNotify?.(this.l("Пример скопирован", "Example copied"));
            };
            if (navigator.clipboard?.writeText !== undefined) {
              void navigator.clipboard.writeText(code).then(done).catch(() => undefined);
            } else {
              const area = document.createElement("textarea");
              area.value = code;
              document.body.append(area);
              area.select();
              document.execCommand("copy");
              area.remove();
              done();
            }
          },
        },
      },
      icon("file", 13),
      h("span", { text: this.l("Скопировать пример", "Copy example") }),
    );
    const notes =
      this.options.kind === "apps"
        ? this.l(
            "Поддерживаются три способа установки: arch (официальный репозиторий), aur (сборка через helper) и flatpak (id приложения). Поле install можно записать строкой: \"arch:firefox\", \"aur:yay-bin\", \"flatpak:org.gnome.Calculator\".",
            "Three install methods are supported: arch (official repository), aur (built through a helper) and flatpak (application id). install may also be a string: \"arch:firefox\", \"aur:yay-bin\", \"flatpak:org.gnome.Calculator\".",
          )
        : this.options.kind === "widgets"
          ? this.l(
              "Виджеты можно описывать готовым типом (clock, weather, calendar, todo, rss, timer и другие) или типом custom с полями code.html/code.css. JS своих виджетов из репозитория не запускается автоматически: его нужно включить в редакторе виджета. Python-виджеты из репозиториев не устанавливаются.",
              "Widgets can use a built-in type (clock, weather, calendar, todo, rss, timer and more) or custom with code.html/code.css. Repository custom-widget JS is never enabled automatically; turn it on in the widget editor. Python widgets from repositories are rejected.",
            )
          : this.l(
              "Расширения применяют CSS и HTML сразу, JavaScript выполняется в изолированном iframe. Права commands/http/clipboard нужно выдавать в редакторе; из репозитория право commands всегда снимается, а Python отключён до ручного подтверждения.",
              "Extensions apply CSS and HTML immediately; JavaScript runs in an isolated iframe. Grant commands/http/clipboard in the editor; repositories never grant commands, and Python stays off until manually confirmed.",
            );
    return h(
      "div",
      { class: "repo-help", attrs: { hidden: "true" } },
      h("div", { class: "repo-help-head" }, h("b", { text: this.l("Как создать репозиторий", "How to create a repository") }), copy),
      h("p", {
        class: "repo-help-note",
        text: this.l(
          "Положите один JSON-файл на любой HTTPS-хостинг (GitHub Raw, GitLab, свой сервер). Ссылка должна открывать сам JSON без страницы просмотра. Корень — объект с полем schema и одним или несколькими массивами widgets, extensions, apps.",
          "Host one JSON file on any HTTPS server (GitHub Raw, GitLab, your own host). The URL must return the JSON itself, not an HTML viewer. The root is an object with schema and one or more arrays: widgets, extensions, apps.",
        ),
      }),
      pre,
      h("p", { class: "repo-help-note", text: notes }),
      h("p", {
        class: "repo-help-note",
        text: this.l(
          "Проверка: имя и id уникальны внутри репозитория, type виджета входит в список типов, install содержит корректное имя пакета или Flatpak id. После публикации нажмите «Обновить» — кэш обновится.",
          "Validation: names and ids are unique inside a repository, the widget type is known, and install contains a valid package name or Flatpak id. After publishing, press Refresh to bypass the cache.",
        ),
      }),
      h(
        "div",
        { class: "repo-help-foot" },
        h("code", { text: `schema: "infinityos.repo.v1"` }),
        h("span", { text: this.l("кэш 5 минут", "5 minute cache") }),
      ),
    );
  }

  private async add(): Promise<void> {
    if (this.busy) return;
    const url = this.urlInput.value.trim();
    if (normaliseRepositoryUrl(url) === undefined) {
      this.status.textContent = this.l(
        "Введите полный http(s)-адрес JSON-манифеста.",
        "Enter a full http(s) URL of a JSON manifest.",
      );
      this.urlInput.focus();
      return;
    }
    this.busy = true;
    this.status.textContent = this.l("Проверяем манифест…", "Checking the manifest…");
    const result = await addRepository(this.options.run, {
      url,
      kind: this.options.kind,
    });
    this.busy = false;
    if (!result.ok) {
      this.status.textContent =
        result.error === "duplicate"
          ? this.l("Этот репозиторий уже подключён.", "This repository is already added.")
          : result.error === "invalid-url"
            ? this.l("Некорректный адрес.", "Invalid URL.")
            : result.error === "storage"
              ? this.l("Не удалось сохранить репозиторий.", "Could not save the repository.")
              : this.l(
                  `Не удалось прочитать манифест (${result.error}). Проверьте JSON и доступность адреса.`,
                  `Could not read the manifest (${result.error}). Check the JSON and URL availability.`,
                );
      return;
    }
    this.urlInput.value = "";
    this.status.textContent = this.l(
      `Репозиторий «${result.repository.name}» добавлен.`,
      `Repository “${result.repository.name}” added.`,
    );
    this.options.onNotify?.(
      this.l(
        `Репозиторий «${result.repository.name}» добавлен`,
        `Repository “${result.repository.name}” added`,
      ),
    );
    await this.refresh(true);
  }

  private async refresh(force = false): Promise<void> {
    const repositories = repositoriesFor(this.options.kind);
    if (repositories.length === 0) {
      this.loaded = [];
      this.draw();
      this.status.textContent = "";
      return;
    }
    if (!force) {
      this.status.textContent = this.l("Читаем каталоги…", "Reading catalogs…");
    }
    const results = await Promise.all(
      repositories.map(async (repository): Promise<LoadedRepository> => {
        if (!repository.enabled) {
          return { repository, error: "disabled" };
        }
        const result = await fetchRepository(this.options.run, repository.url, force);
        if (result.ok) {
          updateRepository(repository.id, {
            lastSync: result.fetchedAt,
            lastError: undefined,
            name: repository.name,
          });
          return {
            repository: { ...repository, lastSync: result.fetchedAt, lastError: undefined },
            manifest: result.manifest,
            fetchedAt: result.fetchedAt,
          };
        }
        updateRepository(repository.id, { lastError: result.error });
        return {
          repository: { ...repository, lastError: result.error },
          error: result.error,
        };
      }),
    );
    this.loaded = results;
    this.status.textContent = "";
    this.draw();
  }

  private errorLabel(error: string): string {
    switch (error) {
      case "disabled":
        return this.l("отключён", "disabled");
      case "network":
        return this.l("нет сети", "network error");
      case "empty":
        return this.l("пустой ответ", "empty response");
      case "invalid-json":
        return this.l("не JSON", "invalid JSON");
      case "invalid-manifest":
        return this.l("неподходящий манифест", "invalid manifest");
      case "too-large":
        return this.l("файл слишком большой", "file too large");
      default:
        return error;
    }
  }

  private draw(): void {
    if (this.loaded.length === 0) {
      replace(this.list);
      replace(
        this.catalog,
        h(
          "div",
          { class: "repo-empty" },
          icon("grid", 24),
          h("b", { text: this.l("Пока нет подключённых репозиториев", "No repositories yet") }),
          h("span", {
            text: this.l(
              "Нажмите «?», чтобы увидеть пример манифеста, и добавьте ссылку.",
              "Press “?” for a manifest example, then add a URL.",
            ),
          }),
        ),
      );
      return;
    }
    const rows: HTMLElement[] = [];
    for (const loaded of this.loaded) {
      const repository = loaded.repository;
      const manifest = loaded.manifest;
      const count = manifest === undefined
        ? 0
        : (manifest.widgets?.length ?? 0) + (manifest.extensions?.length ?? 0) + (manifest.apps?.length ?? 0);
      const toggle = h(
        "button",
        {
          class: `repo-chip ${repository.enabled ? "good" : ""}`.trim(),
          attrs: { type: "button", title: repository.enabled ? this.l("Отключить", "Disable") : this.l("Включить", "Enable") },
          on: {
            click: () => {
              updateRepository(repository.id, { enabled: !repository.enabled });
              void this.refresh();
            },
          },
        },
        h("span", { text: repository.enabled ? this.l("вкл", "on") : this.l("выкл", "off") }),
      );
      const refresh = h(
        "button",
        {
          class: "repo-icon-button",
          attrs: { type: "button", title: this.l("Обновить", "Refresh") },
          on: { click: () => void this.refreshOne(repository) },
        },
        icon("refresh", 13),
      );
      const remove = h(
        "button",
        {
          class: "repo-icon-button danger",
          attrs: { type: "button", title: this.l("Удалить репозиторий", "Remove repository") },
          on: { click: () => void this.remove(repository) },
        },
        icon("trash", 13),
      );
      rows.push(
        h(
          "div",
          { class: "repo-item" },
          h(
            "div",
            { class: "repo-item-main" },
            h(
              "div",
              { class: "repo-item-title" },
              h("b", { text: repository.name }),
              toggle,
              manifest?.version === undefined ? null : h("code", { text: manifest.version }),
            ),
            h("span", { class: "repo-item-url", text: repository.url }),
            h(
              "div",
              { class: "repo-item-meta" },
              manifest === undefined
                ? h("span", { class: "repo-error", text: this.errorLabel(loaded.error ?? "network") })
                : h("span", {
                    text: this.l(
                      `${count} элементов · обновлено ${new Date(loaded.fetchedAt ?? repository.addedAt).toLocaleString()}`,
                      `${count} items · updated ${new Date(loaded.fetchedAt ?? repository.addedAt).toLocaleString()}`,
                    ),
                  }),
              manifest?.author === undefined ? null : h("span", { text: manifest.author }),
            ),
          ),
          h("div", { class: "repo-item-actions" }, refresh, remove),
        ),
      );
    }
    replace(this.list, ...rows);

    const cards: HTMLElement[] = [];
    for (const loaded of this.loaded) {
      const manifest = loaded.manifest;
      if (manifest === undefined) continue;
      const addSection = (
        title: string,
        items: HTMLElement[],
      ): void => {
        if (items.length === 0) return;
        cards.push(
          h(
            "div",
            { class: "repo-catalog-group" },
            h("div", { class: "repo-catalog-head" }, h("b", { text: loaded.repository.name }), h("span", { text: title })),
            h("div", { class: "repo-card-grid" }, ...items),
          ),
        );
      };
      addSection(
        this.l("Виджеты", "Widgets"),
        (manifest.widgets ?? []).map((entry) => this.widgetCard(loaded.repository, entry)),
      );
      addSection(
        this.l("Расширения", "Extensions"),
        (manifest.extensions ?? []).map((entry) => this.extensionCard(loaded.repository, entry)),
      );
      addSection(
        this.l("Приложения", "Applications"),
        (manifest.apps ?? []).map((entry) => this.appCard(loaded.repository, entry)),
      );
    }
    if (cards.length === 0) {
      replace(
        this.catalog,
        h("p", {
          class: "repo-empty",
          text: this.l("В манифестах нет подходящих элементов.", "The manifests contain no matching items."),
        }),
      );
    } else {
      replace(this.catalog, ...cards);
    }
  }

  private async refreshOne(repository: Repository): Promise<void> {
    const result = await fetchRepository(this.options.run, repository.url, true);
    if (result.ok) {
      updateRepository(repository.id, { lastSync: result.fetchedAt, lastError: undefined });
      this.status.textContent = this.l(
        `«${repository.name}» обновлён.`,
        `“${repository.name}” refreshed.`,
      );
    } else {
      updateRepository(repository.id, { lastError: result.error });
      this.status.textContent = this.l(
        `Не удалось обновить «${repository.name}»: ${this.errorLabel(result.error)}.`,
        `Could not refresh “${repository.name}”: ${this.errorLabel(result.error)}.`,
      );
    }
    await this.refresh();
  }

  private async remove(repository: Repository): Promise<void> {
    const confirmed =
      this.options.confirm === undefined
        ? window.confirm(this.l(`Удалить репозиторий «${repository.name}»?`, `Remove repository “${repository.name}”?`))
        : await this.options.confirm(
            this.l(
              `Удалить репозиторий «${repository.name}»? Установленные элементы останутся на месте.`,
              `Remove repository “${repository.name}”? Installed items stay in place.`,
            ),
          );
    if (!confirmed) return;
    removeRepository(repository.id);
    await this.refresh();
    this.options.onNotify?.(this.l("Репозиторий удалён", "Repository removed"));
  }

  private widgetCard(repository: Repository, entry: RepoWidget): HTMLElement {
    const installed = this.options.installedWidget?.(repository, entry) ?? false;
    const accent = entry.color ?? "#7aa2ff";
    const button = this.installButton(installed, async () => {
      await this.options.onInstallWidget?.(repository, entry);
      this.draw();
    });
    return h(
      "article",
      { class: "repo-card", attrs: { style: `--repo-accent:${accent}` } },
      h(
        "div",
        { class: "repo-card-head" },
        h("span", { class: "repo-card-icon" }, icon(widgetIconName(entry.type), 17)),
        h(
          "div",
          { class: "repo-card-title" },
          h("b", { text: entry.name }),
          h("span", { text: `${this.l("виджет", "widget")} · ${entry.type}` }),
        ),
        installed ? h("span", { class: "repo-badge good", text: this.l("на столе", "installed") }) : null,
      ),
      h("p", { class: "repo-card-description", text: entry.description ?? this.l("Без описания", "No description") }),
      h(
        "div",
        { class: "repo-card-foot" },
        h("span", { text: entry.version === undefined ? "" : `v${entry.version}` }),
        button,
      ),
    );
  }

  private extensionCard(repository: Repository, entry: RepoExtension): HTMLElement {
    const installed = this.options.installedExtension?.(repository, entry) ?? false;
    const accent = "#b58cff";
    const permissions = entry.permissions ?? [];
    const button = this.installButton(installed, async () => {
      await this.options.onInstallExtension?.(repository, entry);
      this.draw();
    });
    return h(
      "article",
      { class: "repo-card", attrs: { style: `--repo-accent:${accent}` } },
      h(
        "div",
        { class: "repo-card-head" },
        h("span", { class: "repo-card-icon text", text: entry.icon ?? "✦" }),
        h(
          "div",
          { class: "repo-card-title" },
          h("b", { text: entry.name }),
          h("span", { text: `${this.l("расширение", "extension")} · ${entry.version ?? "1.0.0"}` }),
        ),
        installed ? h("span", { class: "repo-badge good", text: this.l("включено", "installed") }) : null,
      ),
      h("p", { class: "repo-card-description", text: entry.description ?? this.l("Без описания", "No description") }),
      permissions.length === 0
        ? null
        : h(
            "div",
            { class: "repo-card-perms" },
            ...permissions.map((permission) =>
              h("span", { class: "repo-perm", text: permission }),
            ),
          ),
      h(
        "div",
        { class: "repo-card-foot" },
        h("span", { text: entry.author ?? "" }),
        button,
      ),
    );
  }

  private appCard(repository: Repository, entry: RepoApp): HTMLElement {
    const installed = this.options.installedApp?.(repository, entry) ?? false;
    const accent = entry.accent ?? "#67d7e8";
    const button = this.installButton(installed, async () => {
      await this.options.onInstallApp?.(repository, entry);
      markRepositoryAppInstalled(repository, entry);
      this.draw();
    });
    const installLabel =
      entry.install.type === "flatpak"
        ? `flatpak · ${entry.install.id ?? ""}`
        : `${entry.install.type} · ${entry.install.name ?? ""}`;
    return h(
      "article",
      { class: "repo-card", attrs: { style: `--repo-accent:${accent}` } },
      h(
        "div",
        { class: "repo-card-head" },
        h("span", { class: "repo-card-icon text", text: entry.name.slice(0, 2).toUpperCase() }),
        h(
          "div",
          { class: "repo-card-title" },
          h("b", { text: entry.name }),
          h("span", { text: installLabel }),
        ),
        installed ? h("span", { class: "repo-badge good", text: this.l("установлено", "installed") }) : null,
      ),
      h("p", { class: "repo-card-description", text: entry.description ?? this.l("Без описания", "No description") }),
      h(
        "div",
        { class: "repo-card-foot" },
        h("span", { text: [entry.category_label ?? entry.category, entry.version].filter(Boolean).join(" · ") }),
        button,
      ),
    );
  }

  private installButton(installed: boolean, action: () => Promise<void>): HTMLButtonElement {
    const button = h(
      "button",
      {
        class: "repo-install",
        attrs: { type: "button" },
        on: {
          click: () => {
            if (button.disabled) return;
            button.disabled = true;
            button.classList.add("busy");
            void action()
              .catch((error: unknown) => {
                const message = error instanceof Error ? error.message : String(error);
                this.options.onNotify?.(message);
              })
              .finally(() => {
                button.disabled = false;
                button.classList.remove("busy");
              });
          },
        },
      },
      icon(installed ? "refresh" : "download", 13),
      h("span", { text: installed ? this.l("Обновить", "Update") : this.l("Установить", "Install") }),
    ) as HTMLButtonElement;
    return button;
  }
}


