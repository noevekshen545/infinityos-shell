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
): boolean =>
  origin === shellOrigin || (apiOrigin !== "" && origin === apiOrigin);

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
