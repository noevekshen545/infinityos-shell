/**
 * Saved constructor themes.
 *
 * Themes live in localStorage rather than the shell settings store: a theme
 * carries a full visual document and may be large, while the settings store is
 * synchronised by the live session.  Lock themes carry a small presentation
 * patch that can be applied to the real lock screen without touching any
 * authentication state.
 */
import type { LockDesignId } from "./core";
import {
  DEFAULT_LOCK_SETTINGS,
  normaliseLockSettings,
  sanitiseDoc,
  type ScDoc,
  type ScLockSettings,
} from "./shell-constructor-model";

export const CONSTRUCTOR_THEMES_KEY = "infinityos.domicile.constructor-themes.v1";
export const MAX_CONSTRUCTOR_THEMES = 60;
export const MAX_CONSTRUCTOR_THEME_BYTES = 500_000;
export const MAX_CONSTRUCTOR_THEMES_BYTES = 2_500_000;

export type ConstructorThemeKind = "shell" | "lock";

export type SavedConstructorTheme = {
  id: string;
  name: string;
  kind: ConstructorThemeKind;
  createdAt: number;
  doc: ScDoc;
  lock?: ScLockSettings;
  /** Built-in lock design the theme was authored from. */
  design?: LockDesignId;
};

const LOCK_DESIGNS: readonly LockDesignId[] = ["infinity", "minimal", "aurora", "photo"];

const normaliseDesign = (raw: unknown): LockDesignId | undefined =>
  typeof raw === "string" && (LOCK_DESIGNS as readonly string[]).includes(raw)
    ? (raw as LockDesignId)
    : undefined;

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

const themeId = (): string => `theme-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const normaliseTheme = (raw: unknown): SavedConstructorTheme | null => {
  if (raw === null || typeof raw !== "object") return null;
  const value = raw as Partial<SavedConstructorTheme>;
  if (typeof value.id !== "string" || value.id.trim() === "") return null;
  if (typeof value.name !== "string" || value.name.trim() === "") return null;
  const kind: ConstructorThemeKind = value.kind === "lock" ? "lock" : "shell";
  const doc = sanitiseDoc(value.doc);
  if (doc === null) return null;
  if (kind === "lock" && doc.screen !== "lock") return null;
  if (kind === "shell" && doc.screen === "lock") return null;
  const createdAt =
    typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
      ? value.createdAt
      : Date.now();
  const theme: SavedConstructorTheme = {
    id: value.id.trim().slice(0, 120),
    name: value.name.trim().slice(0, 80),
    kind,
    createdAt,
    doc,
  };
  if (kind === "lock") {
    const fallback = value.lock === undefined || value.lock === null ? doc.lock : value.lock;
    theme.lock = fallback === undefined ? { ...DEFAULT_LOCK_SETTINGS } : normaliseLockSettings(fallback);
    doc.lock = theme.lock;
    const design = normaliseDesign(value.design);
    if (design !== undefined) theme.design = design;
  }
  return theme;
};

export const readConstructorThemes = (kind?: ConstructorThemeKind): SavedConstructorTheme[] => {
  const target = storage();
  if (target === null) return [];
  try {
    const raw = target.getItem(CONSTRUCTOR_THEMES_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const themes: SavedConstructorTheme[] = [];
    for (const entry of parsed.slice(0, 80)) {
      const theme = normaliseTheme(entry);
      if (theme === null || seen.has(theme.id)) continue;
      seen.add(theme.id);
      if (kind === undefined || theme.kind === kind) themes.push(theme);
    }
    themes.sort((a, b) => a.createdAt - b.createdAt);
    return themes;
  } catch {
    return [];
  }
};

const writeConstructorThemes = (themes: readonly SavedConstructorTheme[]): boolean => {
  const target = storage();
  if (target === null) return false;
  try {
    if (themes.length > MAX_CONSTRUCTOR_THEMES) return false;
    const payload = JSON.stringify([...themes]);
    if (payload.length > MAX_CONSTRUCTOR_THEMES_BYTES) return false;
    target.setItem(CONSTRUCTOR_THEMES_KEY, payload);
    return true;
  } catch {
    return false;
  }
};

export const saveConstructorTheme = (
  input: Omit<SavedConstructorTheme, "id" | "createdAt"> & { id?: string; createdAt?: number },
): SavedConstructorTheme | null => {
  const theme = normaliseTheme({
    ...input,
    id: input.id ?? themeId(),
    createdAt: input.createdAt ?? Date.now(),
  });
  if (theme === null) return null;
  if (JSON.stringify(theme).length > MAX_CONSTRUCTOR_THEME_BYTES) return null;
  const all = readConstructorThemes();
  const existing = all.some((entry) => entry.id === theme.id);
  if (!existing && all.length >= MAX_CONSTRUCTOR_THEMES) return null;
  const themes = all.filter((entry) => entry.id !== theme.id);
  themes.push(theme);
  return writeConstructorThemes(themes) ? theme : null;
};

export const deleteConstructorTheme = (id: string): boolean => {
  const themes = readConstructorThemes();
  const next = themes.filter((theme) => theme.id !== id);
  if (next.length === themes.length) return false;
  return writeConstructorThemes(next);
};

export const constructorThemeById = (id: string): SavedConstructorTheme | null =>
  readConstructorThemes().find((theme) => theme.id === id) ?? null;
