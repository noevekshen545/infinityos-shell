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
