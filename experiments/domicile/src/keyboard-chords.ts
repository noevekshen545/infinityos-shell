/**
 * Pure chord helpers shared by the shell and its tests.  Domicile spells a
 * chord as modifiers followed by an xkb keysym, e.g. `Meta+Shift+l`.
 */

/**
 * Physical US key from a KeyboardEvent.code, independent of the active XKB
 * layout.  `KeyQ` is the physical Q key in both English and Russian layouts.
 */
export const physicalKeyFromCode = (code: string): string | null => {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter?.[1] !== undefined) return letter[1].toLowerCase();
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit?.[1] !== undefined) return digit[1];
  return null;
};

const CHORD_MODIFIERS = ["Meta", "Ctrl", "Alt", "Shift"] as const;

const CHORD_MODIFIER_BY_LOWER = new Map<string, string>([
  ["meta", "Meta"],
  ["ctrl", "Ctrl"],
  ["control", "Ctrl"],
  ["alt", "Alt"],
  ["shift", "Shift"],
]);

/**
 * Canonical modifier order makes a recorded chord and a manually typed chord
 * compare equal: Meta+Shift+T and Shift+Meta+T are the same shortcut.
 */
export const normalizeChord = (chord: string): string => {
  const tokens = chord
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const modifiers = new Set<string>();
  const rest: string[] = [];
  for (const token of tokens) {
    const modifier = CHORD_MODIFIER_BY_LOWER.get(token.toLowerCase());
    if (modifier !== undefined && rest.length === 0) modifiers.add(modifier);
    else rest.push(token);
  }
  const key = rest.pop() ?? "";
  const normalizedKey =
    key === "Space"
      ? "space"
      : key.length === 1 && /[a-z]/i.test(key)
        ? key.toLowerCase()
        : key;
  return [...CHORD_MODIFIERS.filter((modifier) => modifiers.has(modifier)), ...rest, normalizedKey]
    .filter((part) => part !== "")
    .join("+");
};

export type KeymapsValue = {
  active: string;
  keymaps: readonly { name: string; description?: string }[];
};

/**
 * Physical US key -> Russian XKB keysym, for the standard ЙЦУКЕН layout.
 * Shortcuts are defined on the physical key (Meta+Shift+T), while XKB reports
 * the keysym the active layout produces (Cyrillic_te).  The shell accepts both
 * spellings so shortcuts keep working after switching to Russian.
 */
const LATIN_TO_CYRILLIC: Record<string, string> = {
  q: "Cyrillic_short_i",
  w: "Cyrillic_tse",
  e: "Cyrillic_u",
  r: "Cyrillic_ka",
  t: "Cyrillic_ie",
  y: "Cyrillic_en",
  u: "Cyrillic_ghe",
  i: "Cyrillic_sha",
  o: "Cyrillic_shcha",
  p: "Cyrillic_ze",
  a: "Cyrillic_ef",
  s: "Cyrillic_yeru",
  d: "Cyrillic_ve",
  f: "Cyrillic_a",
  g: "Cyrillic_pe",
  h: "Cyrillic_er",
  j: "Cyrillic_o",
  k: "Cyrillic_el",
  l: "Cyrillic_de",
  z: "Cyrillic_ya",
  x: "Cyrillic_che",
  c: "Cyrillic_es",
  v: "Cyrillic_em",
  b: "Cyrillic_i",
  n: "Cyrillic_te",
  m: "Cyrillic_softsign",
};

const CYRILLIC_TO_LATIN = new Map(
  Object.entries(LATIN_TO_CYRILLIC).map(([latin, cyrillic]) => [
    cyrillic.toLowerCase(),
    latin,
  ]),
);

/**
 * The Russian keysym for a shortcut's final letter, such as
 * `Meta+Shift+Cyrillic_te` for `Meta+Shift+T`, or null for other chords.
 */
export const cyrillicChordAlias = (chord: string): string | null => {
  const parts = chord.split("+").map((part) => part.trim());
  const key = parts.pop();
  if (key === undefined || key.length !== 1 || !/[a-z]/i.test(key)) return null;
  const cyrillic = LATIN_TO_CYRILLIC[key.toLowerCase()];
  if (cyrillic === undefined) return null;
  return [...parts.filter((part) => part !== ""), cyrillic].join("+");
};

/**
 * Rewrite a Russian keysym back to its physical US letter, so
 * `Meta+Shift+Cyrillic_de` is the same chord as `Meta+Shift+L`.
 */
export const canonicalChord = (chord: string): string => {
  const parts = chord.split("+").map((part) => part.trim());
  const key = parts.pop();
  if (key === undefined) return chord;
  const latin = CYRILLIC_TO_LATIN.get(key.toLowerCase());
  return [...parts.filter((part) => part !== ""), latin ?? key].join("+");
};

/**
 * The SDK streams keymaps directly, but older builds wrapped every item in
 * `Listened<T>` (`{kind, item}`).  Accept both so a compositor upgrade cannot
 * hide the panel's layout indicator.
 */
export const keymapsFromEvent = (value: unknown): KeymapsValue | null => {
  if (value === null || typeof value !== "object") return null;
  const raw = value as { item?: unknown; active?: unknown; keymaps?: unknown };
  const candidate =
    raw.item !== undefined && raw.item !== null ? raw.item : raw;
  if (candidate === null || typeof candidate !== "object") return null;
  const maps = candidate as { active?: unknown; keymaps?: unknown };
  if (typeof maps.active !== "string" || !Array.isArray(maps.keymaps)) return null;
  return {
    active: maps.active,
    keymaps: maps.keymaps
      .filter(
        (entry): entry is { name: string; description?: string } =>
          entry !== null &&
          typeof entry === "object" &&
          typeof (entry as { name?: unknown }).name === "string",
      )
      .map((entry) =>
        typeof entry.description === "string"
          ? { name: entry.name, description: entry.description }
          : { name: entry.name },
      ),
  };
};

/**
 * True for the physical Alt+Shift gesture.  Domicile reports the pressed
 * Shift key as the keysym, while a user-written setting has no key of its
 * own, so all spellings count as the same layout action.
 */
export const isLayoutChord = (chord: string): boolean => {
  const normalized = chord.toLowerCase();
  return (
    normalized === "alt+shift" ||
    normalized === "alt+shift_l" ||
    normalized === "alt+shift_r" ||
    normalized === "alt+shift+shift_l" ||
    normalized === "alt+shift+shift_r"
  );
};

/**
 * Every chord the desktop treats as "switch layout": the physical Alt+Shift
 * gesture and the Meta+Shift+L compatibility shortcut the settings text
 * promises.
 */
export const isLayoutShortcut = (chord: string): boolean => {
  const normalized = chord.toLowerCase();
  return (
    isLayoutChord(normalized) ||
    normalized === "meta+shift+l" ||
    // With the Russian keymap active, the physical L key types Cyrillic_de.
    normalized === "meta+shift+cyrillic_de"
  );
};
