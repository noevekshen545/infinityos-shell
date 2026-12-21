/**
 * Installed application catalog for the clean shell.
 *
 * Domicile 1.4+ exposes `domicile.apps.installed()` and `domicile.apps.icons()`.
 * Older Domicile releases (and the fake hosts in tests) only have the legacy
 * `@domicile-desktop/system-apps` helpers, which read desktop entries through
 * `domicile.files` and `domicile.processes`. The legacy path is only used when
 * `domicile.apps.installed` is absent, and every call is wrapped so a missing
 * or failing catalog never breaks shell startup.
 */

import type { Domicile } from "@domicile-desktop/sdk/shell";
import { appIcons } from "@domicile-desktop/system-apps/app-icons";
import { dataDirs } from "@domicile-desktop/system-apps/data-dirs";
import type { DesktopEntry } from "@domicile-desktop/system-apps/desktop-entry";
import { installedApps } from "@domicile-desktop/system-apps/installed";
import { isRecord, optionOr, resultOr } from "./geometry";
import type { CatalogApp } from "./types";

const ICON_CONTEXTS = ["apps", "places", "devices", "legacy", "categories"];
const ICON_SIZE = 64;
const ICON_THEME = "Adwaita";

/** New Domicile `InstalledApp` shape (SDK 1.4+). */
export type InstalledAppLike = {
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

export type FoundIconLike = {
  name: string;
  url: string;
  symbolic?: boolean | undefined;
};

export type IconQueryLike = {
  contexts: readonly string[];
  size: number;
  theme?: string | undefined;
};

export type AppsApiLike = {
  installed?: () => Promise<unknown>;
  icons?: (names: readonly string[], query: IconQueryLike) => Promise<unknown>;
};

const readAppsApi = (domicile: Domicile): AppsApiLike | undefined => {
  try {
    const value = (domicile as unknown as { apps?: unknown }).apps;
    return isRecord(value) ? (value as AppsApiLike) : undefined;
  } catch {
    return undefined;
  }
};

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const asStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string") out.push(item);
  }
  return out;
};

const fromInstalledApp = (
  entry: unknown,
  seen: Set<string>,
): CatalogApp | undefined => {
  if (!isRecord(entry)) return undefined;
  const raw = entry as InstalledAppLike;
  if (typeof raw.id !== "string" || typeof raw.name !== "string") return undefined;
  if (raw.noDisplay === true) return undefined;
  const command = asStringArray(raw.command);
  if (raw.terminal === true && command.length === 0) return undefined;
  const key = raw.id.replace(/\.desktop$/i, "").toLowerCase();
  if (key === "" || seen.has(key)) return undefined;
  seen.add(key);
  const comment = asString(raw.comment) ?? asString(raw.genericName) ?? "";
  const keywords = asStringArray(raw.keywords).join(" ");
  const windowClass = asString(raw.windowClass);
  return {
    kind: "catalog",
    id: raw.id,
    key,
    name: raw.name,
    comment,
    keywords,
    command,
    icon: asString(raw.icon),
    ...(windowClass === undefined ? {} : { windowClass }),
  };
};

export const catalogFromInstalled = (
  entries: readonly unknown[],
): CatalogApp[] => {
  const seen = new Set<string>();
  const catalog: CatalogApp[] = [];
  for (const entry of entries) {
    const app = fromInstalledApp(entry, seen);
    if (app !== undefined) catalog.push(app);
  }
  catalog.sort((a, b) => a.name.localeCompare(b.name));
  return catalog;
};

const fromLegacyEntry = (
  entry: DesktopEntry,
  seen: Set<string>,
): CatalogApp | undefined => {
  const key = entry.id.replace(/\.desktop$/i, "").toLowerCase();
  if (key === "" || seen.has(key)) return undefined;
  seen.add(key);
  return {
    kind: "catalog",
    id: entry.id,
    key,
    name: entry.name,
    comment: entry.comment ?? "",
    keywords: entry.words ?? "",
    command: entry.command ?? [],
    icon: entry.icon,
    ...(entry.windowClass === undefined ? {} : { windowClass: entry.windowClass }),
  };
};

export const catalogFromLegacy = (
  entries: readonly DesktopEntry[],
): CatalogApp[] => {
  const seen = new Set<string>();
  const catalog: CatalogApp[] = [];
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.id !== "string") continue;
    const app = fromLegacyEntry(entry, seen);
    if (app !== undefined) catalog.push(app);
  }
  catalog.sort((a, b) => a.name.localeCompare(b.name));
  return catalog;
};

const iconNames = (catalog: readonly CatalogApp[]): string[] => {
  const names = new Set<string>();
  for (const app of catalog) {
    if (typeof app.icon === "string" && app.icon !== "") names.add(app.icon);
  }
  return [...names];
};

const applyIconUrls = (
  catalog: readonly CatalogApp[],
  icons: ReadonlyMap<string, string>,
): CatalogApp[] =>
  catalog.map((app) => {
    const url =
      typeof app.icon === "string" ? icons.get(app.icon) : undefined;
    return url === undefined ? app : { ...app, iconUrl: url };
  });

const loadNewIcons = async (
  apps: AppsApiLike,
  catalog: readonly CatalogApp[],
): Promise<Map<string, string>> => {
  const map = new Map<string, string>();
  const names = iconNames(catalog);
  if (names.length === 0 || typeof apps.icons !== "function") return map;
  const result = await apps.icons(names, {
    contexts: ICON_CONTEXTS,
    size: ICON_SIZE,
    theme: ICON_THEME,
  });
  const found = Array.isArray(result) ? result : resultOr<FoundIconLike[]>(result, []);
  if (!Array.isArray(found)) return map;
  for (const icon of found) {
    if (!isRecord(icon)) continue;
    const name = asString(icon.name);
    const url = asString(icon.url);
    if (name !== undefined && url !== undefined) map.set(name, url);
  }
  return map;
};

const loadLegacyDirs = async (domicile: Domicile): Promise<string[]> => {
  let dirs: string[] = [];
  try {
    dirs = resultOr<string[]>(await dataDirs(domicile as never), []);
  } catch {
    dirs = [];
  }
  if (!Array.isArray(dirs)) dirs = [];
  if (dirs.length === 0) dirs = [".local/share", "/usr/local/share", "/usr/share"];
  return dirs;
};

const loadLegacyEntries = async (
  domicile: Domicile,
  dirs: readonly string[],
): Promise<DesktopEntry[]> => {
  try {
    const entries = resultOr<DesktopEntry[]>(
      await installedApps(domicile as never, dirs),
      [],
    );
    return Array.isArray(entries) ? entries : [];
  } catch {
    return [];
  }
};

const loadLegacyIcons = async (
  domicile: Domicile,
  dirs: readonly string[],
  catalog: readonly CatalogApp[],
): Promise<Map<string, string>> => {
  const map = new Map<string, string>();
  const names = iconNames(catalog);
  if (names.length === 0) return map;
  let lookup: ((name: string) => Promise<unknown>) | null = null;
  try {
    lookup = appIcons(
      domicile as never,
      dirs,
      ICON_CONTEXTS,
      { size: ICON_SIZE, theme: ICON_THEME },
    ) as unknown as (name: string) => Promise<unknown>;
  } catch {
    lookup = null;
  }
  if (lookup === null) return map;
  for (const name of names) {
    try {
      const result = await lookup(name);
      const option = resultOr<unknown>(result, undefined);
      const url = optionOr<string | undefined>(option, undefined);
      if (typeof url === "string" && url !== "") map.set(name, url);
    } catch {
      // Keep the letter icon for this app.
    }
  }
  return map;
};

/**
 * Load installed applications, then their icons, calling `onUpdate` after each
 * phase. `isCancelled` stops updates after the shell unmounts.
 */
export const loadCatalog = async (
  domicile: Domicile,
  onUpdate: (catalog: CatalogApp[]) => void,
  isCancelled: () => boolean,
): Promise<void> => {
  const apps = readAppsApi(domicile);
  const useNewApi = apps !== undefined && typeof apps.installed === "function";
  let catalog: CatalogApp[] = [];
  let legacyDirs: string[] = [];

  try {
    if (useNewApi && apps !== undefined) {
      const raw = await apps.installed?.();
      const installed = Array.isArray(raw) ? raw : resultOr<unknown[]>(raw, []);
      catalog = catalogFromInstalled(Array.isArray(installed) ? installed : []);
    } else {
      legacyDirs = await loadLegacyDirs(domicile);
      const entries = await loadLegacyEntries(domicile, legacyDirs);
      catalog = catalogFromLegacy(entries);
    }
  } catch {
    catalog = [];
  }

  if (isCancelled()) return;
  onUpdate(catalog);
  if (catalog.length === 0) return;

  try {
    const icons =
      useNewApi && apps !== undefined
        ? await loadNewIcons(apps, catalog)
        : await loadLegacyIcons(domicile, legacyDirs, catalog);
    if (isCancelled() || icons.size === 0) return;
    onUpdate(applyIconUrls(catalog, icons));
  } catch {
    // Keep letter/builtin icons when the icon lookup fails.
  }
};

export const findCatalogForWindow = (
  catalog: readonly CatalogApp[],
  win: { desktopId: string; appId?: string | undefined; title: string },
): CatalogApp | undefined => {
  const ids = [win.desktopId, win.appId ?? "", win.title]
    .map((value) => value.replace(/\.desktop$/i, "").toLowerCase())
    .filter((value) => value !== "");
  for (const app of catalog) {
    const candidates = [app.key, app.id.replace(/\.desktop$/i, "").toLowerCase()];
    if (app.windowClass !== undefined) {
      candidates.push(app.windowClass.replace(/\.desktop$/i, "").toLowerCase());
    }
    if (ids.some((id) => candidates.includes(id))) return app;
  }
  return undefined;
};
