/**
 * Pure helpers for the companion iframe.  Domicile's shell lives on
 * `domicile://shell`, so the LUMEN page is cross-origin and both sides speak
 * through the URL, postMessage and a small state payload.
 */

export type CompanionPetState = {
  id: number;
  name: string;
  sp: string;
  species: string;
  hue: number;
  state: string;
  sleeping: boolean;
  drawX: number;
  drawY: number;
  rCur: number;
  joy: number;
  energy: number;
};

/** Fallback page served by the local InfinityOS shell backend. */
export const COMPANION_HTTP_URL = "http://127.0.0.1:8787/companion/companions.html";

export type CompanionLocationLike = {
  protocol?: string;
  href?: string;
};

const defaultCompanionLocation = (): CompanionLocationLike =>
  typeof location === "undefined"
    ? { protocol: "http:", href: "http://127.0.0.1:8787/" }
    : location;

/**
 * Page URL used by both the desktop scene and the settings tab.
 *
 * Domicile serves the shell from `domicile://shell/`, and browser previews
 * serve it from an `http(s)` host such as `http://127.0.0.1:8899/`.  In both
 * cases the shell preview server / build stages `/usr/share/infinityos/companion`
 * at `/companion/`, so `/companion/companions.html` is served same-origin.
 * Loading the same-origin copy keeps the original LUMEN page composited by the
 * software renderer, lets the settings tab theme it, and shares the shell
 * localStorage (macros/settings).  Other transports (for example `file:`) fall
 * back to the local HTTP mirror directly.
 */
export const companionPageUrl = (
  override?: string,
  loc: CompanionLocationLike = defaultCompanionLocation(),
): string => {
  if (typeof override === "string" && override.trim() !== "") return override;
  try {
    const protocol = String(loc.protocol ?? "").toLowerCase();
    const sameOrigin =
      protocol === "domicile:" || protocol === "http:" || protocol === "https:";
    if (sameOrigin && typeof loc.href === "string" && loc.href !== "") {
      return new URL("/companion/companions.html", loc.href).toString();
    }
  } catch {
    // fall through to the local HTTP mirror
  }
  return COMPANION_HTTP_URL;
};

/** Absolute URL for a page base, falling back to the plain base on failure. */
export const companionResolveUrl = (
  base: string,
  loc: CompanionLocationLike = defaultCompanionLocation(),
): string => {
  try {
    const fallback = typeof loc.href === "string" && loc.href !== ""
      ? loc.href
      : "http://127.0.0.1:8787/";
    return new URL(base, fallback).toString();
  } catch {
    return base;
  }
};

/**
 * Ordered page candidates: the configured/same-origin page first and the
 * local HTTP mirror second so an incomplete installation still gets a scene
 * instead of only the fallback orbs.
 */
export const companionPageCandidates = (
  override?: string,
  loc: CompanionLocationLike = defaultCompanionLocation(),
): string[] => {
  const primary = companionPageUrl(override, loc);
  const resolved = companionResolveUrl(primary, loc);
  let resolvedHttp = COMPANION_HTTP_URL;
  try {
    resolvedHttp = new URL(COMPANION_HTTP_URL, loc.href || "http://127.0.0.1:8787/").toString();
  } catch {
    // keep the constant
  }
  return resolved === resolvedHttp ? [primary] : [primary, COMPANION_HTTP_URL];
};

/**
 * A postMessage target origin that never throws for opaque custom-scheme
 * (`domicile:`) or `"null"` origins. Replies only go to the verified source
 * window, so `*` is safe when the origin is not a regular http(s) origin.
 */
export const companionPostTargetOrigin = (origin: string): string =>
  /^https?:\/\//i.test(origin) ? origin : "*";

export type CompanionSettingsLike = {
  companionPopups?: boolean;
  companionAi?: boolean;
  companionAgent?: boolean;
  companionSpecies?: string;
  companionCount?: number;
};

const companionSpeciesSetting = (settings: CompanionSettingsLike): string => {
  const value = typeof settings.companionSpecies === "string"
    ? settings.companionSpecies.trim().slice(0, 32)
    : "";
  return value === "" ? "mix" : value;
};

const companionCountSetting = (settings: CompanionSettingsLike): number => {
  const value = Number(settings.companionCount);
  return Number.isFinite(value) ? Math.max(1, Math.min(16, Math.round(value))) : 8;
};

/** Query/hash parameters for the desktop scene iframe. */
export const companionDesktopParams = (
  settings: CompanionSettingsLike,
): URLSearchParams => {
  const species = companionSpeciesSetting(settings);
  const mix = species === "mix";
  return new URLSearchParams({
    embed: "desktop",
    quiet: settings.companionPopups === true ? "0" : "1",
    ai: settings.companionAi === true ? "1" : "0",
    agent: settings.companionAgent === true ? "1" : "0",
    mix: mix ? "1" : "0",
    species: mix ? "mix" : species,
    count: String(companionCountSetting(settings)),
  });
};

/** Runtime configuration sent to an already loaded desktop scene. */
export const companionConfigurePayload = (
  settings: CompanionSettingsLike,
  macros?: unknown,
): {
  type: "infinity-companion-configure";
  mix: boolean;
  species: string;
  count: number;
  ai: boolean;
  agent: boolean;
  quiet: boolean;
  macros?: unknown;
} => {
  const species = companionSpeciesSetting(settings);
  const mix = species === "mix";
  return {
    type: "infinity-companion-configure",
    mix,
    species: mix ? "mix" : species,
    count: companionCountSetting(settings),
    ai: settings.companionAi === true,
    agent: settings.companionAgent === true,
    quiet: settings.companionPopups !== true,
    ...(Array.isArray(macros) ? { macros } : {}),
  };
};

/**
 * Hue offsets used by the minimal offline placeholder aura.  The fallback is
 * intentionally abstract (no invented creatures/labels) so it never
 * masquerades as a different companion roster than the original LUMEN scene.
 */
export const COMPANION_FALLBACK_SPECIES: readonly {
  id: string;
  name: string;
  off: number;
}[] = [
  { id: "plasma", name: "Плазма", off: 0 },
  { id: "ion", name: "Ион", off: 35 },
  { id: "aurora", name: "Аврора", off: -65 },
  { id: "reactor", name: "Реактор", off: -155 },
  { id: "nebula", name: "Небула", off: 115 },
  { id: "prism", name: "Призма", off: 75 },
  { id: "phoenix", name: "Феникс", off: -175 },
  { id: "medusa", name: "Медуза", off: -30 },
  { id: "pulsar", name: "Пульсар", off: 150 },
  { id: "helix", name: "Геликс", off: -100 },
  { id: "vortex", name: "Вихрь", off: 100 },
  { id: "lotus", name: "Лотос", off: 130 },
  { id: "crystal", name: "Кристалл", off: -22 },
  { id: "comet", name: "Комета", off: 28 },
  { id: "shadow", name: "Тень", off: 205 },
  { id: "cyber", name: "Кибер", off: 285 },
  { id: "dragon", name: "Дракон", off: -45 },
  { id: "echo", name: "Эхо", off: 160 },
  { id: "coral", name: "Коралл", off: -15 },
  { id: "frost", name: "Мороз", off: 195 },
  { id: "mycelium", name: "Гриб", off: 95 },
  { id: "firefly", name: "Светляк", off: 55 },
  { id: "whale", name: "Кит", off: 215 },
  { id: "cat", name: "Кот", off: 30 },
  { id: "hummingbird", name: "Колибри", off: 320 },
  { id: "clockwork", name: "Шестерёнка", off: 45 },
  { id: "cactus", name: "Кактус", off: 110 },
  { id: "moon", name: "Луна", off: 225 },
  { id: "octopus", name: "Осьминог", off: 300 },
  { id: "volcano", name: "Вулкан", off: 10 },
  { id: "moth", name: "Мотылёк", off: 70 },
  { id: "fox", name: "Лис", off: 25 },
  { id: "infinity", name: "Бесконечность", off: 270 },
];

/**
 * Put embed parameters in both the query and the hash.  Some Domicile engine
 * builds normalise an iframe URL and drop its query; the page reads either.
 */
export const companionEmbedUrl = (
  base: string,
  params: URLSearchParams,
  fallbackBase = "http://127.0.0.1:8787/",
): string => {
  try {
    const url = new URL(base, fallbackBase);
    url.search = params.toString();
    url.hash = params.toString();
    return url.toString();
  } catch {
    return `${base}?${params.toString()}#${params.toString()}`;
  }
};

/** Origin of the local Companion page, or "" when the base is unusable. */
export const companionOrigin = (
  base: string,
  fallbackBase = "http://127.0.0.1:8787/",
): string => {
  try {
    return new URL(base, fallbackBase).origin;
  } catch {
    return "";
  }
};

/**
 * The shell accepts commands from itself and from the explicitly configured
 * Companion API origin. Anything else is rejected, so a random frame cannot
 * drive the launcher or run commands.
 */
export const isAllowedCompanionOrigin = (
  origin: string,
  shellOrigin: string,
  apiOrigin: string,
  ...extraApiOrigins: string[]
): boolean =>
  origin === shellOrigin ||
  (apiOrigin !== "" && origin === apiOrigin) ||
  extraApiOrigins.some((value) => value !== "" && origin === value);

export type CompanionFrameBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Map a compositor display to the fixed frame rectangle. The Companion scene
 * runs in a real iframe, so giving it only the selected display's viewport
 * clamps creatures to that monitor and lets the page's own resize handler
 * re-clamp saved positions after a hotplug or scale change.
 */
export const companionFrameBox = (
  display: { x: number; y: number; width: number; height: number } | undefined,
  viewport: { width: number; height: number },
): CompanionFrameBox => {
  if (
    display === undefined ||
    !Number.isFinite(display.width) ||
    !Number.isFinite(display.height) ||
    display.width < 1 ||
    display.height < 1
  ) {
    return { left: 0, top: 0, width: viewport.width, height: viewport.height };
  }
  return {
    left: display.x,
    top: display.y,
    width: display.width,
    height: display.height,
  };
};

/** Parse the pets array a cross-origin LUMEN scene sends over postMessage. */
export const parseCompanionPetState = (value: unknown, limit = 32): CompanionPetState[] => {
  if (!Array.isArray(value)) return [];
  const pets: CompanionPetState[] = [];
  for (const raw of value.slice(0, limit)) {
    if (raw === null || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = Number(item.id);
    if (!Number.isFinite(id)) continue;
    const x = Number(item.drawX);
    const y = Number(item.drawY);
    const radius = Number(item.rCur);
    const joy = Number(item.joy);
    const energy = Number(item.energy);
    pets.push({
      id,
      name: typeof item.name === "string" ? item.name : "",
      sp: typeof item.sp === "string" ? item.sp : "",
      species: typeof item.species === "string" ? item.species : "",
      hue: Number.isFinite(Number(item.hue)) ? Number(item.hue) : 0,
      state: typeof item.state === "string" ? item.state : "idle",
      sleeping: item.sleeping === true,
      drawX: Number.isFinite(x) ? x : 0,
      drawY: Number.isFinite(y) ? y : 0,
      rCur: Number.isFinite(radius) && radius > 0 ? radius : 30,
      joy: Number.isFinite(joy) ? joy : 0.5,
      energy: Number.isFinite(energy) ? energy : 0.5,
    });
  }
  return pets;
};
