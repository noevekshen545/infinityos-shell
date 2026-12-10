/**
 * Per-display live layouts and the named layout library.
 *
 * A live constructor layout is stored in `Settings.constructorLayouts` keyed
 * by output name. The legacy single `constructorLayoutJson` is migrated to the
 * `*` key so old profiles keep working, while a layout saved on one monitor is
 * never rendered on another. Disconnected displays stay in the settings map;
 * `resolveDisplayLayouts()` only decides what is mounted right now.
 *
 * Named layouts live in `~/.config/infinityos/domicile/layouts.json` through
 * the shell file API. localStorage is a cache for fast startup and for hosts
 * without the backend.
 */

import { sanitiseDoc, type ScDoc } from "./shell-constructor-model";

export type ConstructorDisplay = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  primary?: boolean;
};

export type SavedConstructorLayout = {
  id: string;
  name: string;
  updatedAt: number;
  /** Output name, or empty for the legacy single-screen draft. */
  output: string;
  doc: ScDoc;
};

export type ResolvedDisplayLayout = {
  /** Settings key that supplied the document: a display name or `*`. */
  key: string;
  display: ConstructorDisplay | null;
  json: string;
  doc: ScDoc;
};

export const CONSTRUCTOR_LAYOUTS_CACHE_KEY =
  "infinityos.domicile.shell-constructor.layouts.v1";
export const CONSTRUCTOR_LAYOUTS_FILE =
  ".config/infinityos/domicile/layouts.json";
export const CONSTRUCTOR_LAYOUTS_VERSION = 1;
export const MAX_CONSTRUCTOR_LAYOUTS = 40;
export const MAX_CONSTRUCTOR_LAYOUT_BYTES = 500_000;
export const MAX_CONSTRUCTOR_LAYOUT_OUTPUTS = 16;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const cleanOutput = (value: unknown): string =>
  typeof value === "string" ? value.trim().slice(0, 120) : "";

/** Validate an output -> layout JSON map from settings or an import. */
export const normaliseConstructorLayouts = (
  raw: unknown,
): Record<string, string> => {
  if (!isRecord(raw)) return {};
  const out: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_CONSTRUCTOR_LAYOUT_OUTPUTS) break;
    const key = rawKey.trim().slice(0, 120);
    if (key === "" || key === "__proto__" || key === "constructor" || key === "prototype") {
      continue;
    }
    if (typeof rawValue !== "string") continue;
    const value = rawValue.trim();
    if (value === "" || value.length > MAX_CONSTRUCTOR_LAYOUT_BYTES) continue;
    out[key] = value;
  }
  return out;
};

/**
 * The active map. Older settings only have `constructorLayoutJson`; treat it
 * as the `*` (every display) entry so the next save migrates it naturally.
 */
export const effectiveConstructorLayouts = (
  layouts: unknown,
  legacyJson: string,
  enabled: boolean,
): Record<string, string> => {
  const map = normaliseConstructorLayouts(layouts);
  if (Object.keys(map).length > 0) return enabled ? map : {};
  const legacy = legacyJson.trim();
  if (!enabled || legacy === "" || legacy.length > MAX_CONSTRUCTOR_LAYOUT_BYTES) {
    return {};
  }
  return { "*": legacy };
};

export const constructorLayoutJsonFor = (
  layouts: Record<string, string>,
  output: string,
): string | undefined => {
  const key = cleanOutput(output);
  return key === "" ? layouts["*"] : layouts[key] ?? layouts["*"];
};

/** Which displays have a constructor layout right now. */
export const constructorLayoutOutputs = (
  layouts: Record<string, string>,
  displays: readonly ConstructorDisplay[],
): Set<string> => {
  const covered = new Set<string>();
  if (Object.keys(layouts).length === 0) return covered;
  if (Object.hasOwn(layouts, "*")) {
    if (displays.length === 0) covered.add("*");
    for (const display of displays) covered.add(display.name);
    return covered;
  }
  for (const display of displays) {
    if (Object.hasOwn(layouts, display.name)) covered.add(display.name);
  }
  return covered;
};

/**
 * Decide what a live shell should mount for the currently connected outputs.
 * A stored layout for a disconnected display is skipped, not deleted; when the
 * display reconnects, the same settings entry mounts again.
 */
export const resolveDisplayLayouts = (
  layouts: Record<string, string>,
  displays: readonly ConstructorDisplay[],
): ResolvedDisplayLayout[] => {
  const resolved: ResolvedDisplayLayout[] = [];
  const parse = (key: string, json: string): ScDoc | null => {
    try {
      const doc = sanitiseDoc(JSON.parse(json) as unknown);
      return doc !== null && doc.screen !== "lock" ? doc : null;
    } catch {
      return null;
    }
  };
  if (displays.length === 0) {
    const wildcard = layouts["*"];
    if (wildcard !== undefined) {
      const doc = parse("*", wildcard);
      if (doc !== null) resolved.push({ key: "*", display: null, json: wildcard, doc });
      return resolved;
    }
    const keys = Object.keys(layouts);
    // With no display information at all, a single saved layout is the only
    // unambiguous candidate. Several specific layouts must not be guessed.
    if (keys.length === 1) {
      const key = keys[0];
      if (key === undefined) return resolved;
      const json = layouts[key];
      if (json === undefined) return resolved;
      const doc = parse(key, json);
      if (doc !== null) resolved.push({ key, display: null, json, doc });
    }
    return resolved;
  }
  for (const display of displays) {
    const key = Object.hasOwn(layouts, display.name)
      ? display.name
      : Object.hasOwn(layouts, "*")
        ? "*"
        : undefined;
    if (key === undefined) continue;
    const json = layouts[key];
    if (json === undefined) continue;
    const doc = parse(key, json);
    if (doc === null) continue;
    resolved.push({ key, display, json, doc });
  }
  return resolved;
};

/** Validate a named-layout library from disk or localStorage. */
export const normaliseLayoutLibrary = (raw: unknown): SavedConstructorLayout[] => {
  const source = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.layouts)
      ? raw.layouts
      : [];
  const byId = new Map<string, SavedConstructorLayout>();
  for (const entry of source) {
    if (!isRecord(entry)) continue;
    const name = typeof entry.name === "string" ? entry.name.trim().slice(0, 80) : "";
    if (name === "") continue;
    const id =
      typeof entry.id === "string" && /^[a-z0-9-]{1,80}$/i.test(entry.id.trim())
        ? entry.id.trim()
        : `layout-${byId.size + 1}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`;
    const doc = sanitiseDoc(entry.doc);
    if (doc === null || doc.screen === "lock") continue;
    const updatedAt =
      typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt)
        ? Math.round(entry.updatedAt)
        : 0;
    const output = cleanOutput(entry.output) || cleanOutput(doc.output);
    if (output !== "") doc.output = output;
    const previous = byId.get(id);
    if (previous !== undefined && previous.updatedAt >= updatedAt) continue;
    byId.set(id, { id, name, updatedAt, output, doc });
  }
  return [...byId.values()]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MAX_CONSTRUCTOR_LAYOUTS);
};

export const layoutLibraryFileJson = (
  layouts: readonly SavedConstructorLayout[],
): string =>
  JSON.stringify(
    {
      version: CONSTRUCTOR_LAYOUTS_VERSION,
      app: "infinityos-shell",
      layouts,
    },
    null,
    2,
  );

export const readLayoutLibraryCache = (
  storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined"
    ? null
    : localStorage,
): SavedConstructorLayout[] => {
  if (storage === null) return [];
  try {
    const raw = storage.getItem(CONSTRUCTOR_LAYOUTS_CACHE_KEY);
    return raw === null ? [] : normaliseLayoutLibrary(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
};

export const writeLayoutLibraryCache = (
  layouts: readonly SavedConstructorLayout[],
  storage: Pick<Storage, "setItem"> | null = typeof localStorage === "undefined"
    ? null
    : localStorage,
): boolean => {
  if (storage === null) return false;
  try {
    storage.setItem(
      CONSTRUCTOR_LAYOUTS_CACHE_KEY,
      JSON.stringify({
        version: CONSTRUCTOR_LAYOUTS_VERSION,
        layouts,
      }),
    );
    return true;
  } catch {
    return false;
  }
};

export const newLayoutId = (): string =>
  `layout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
