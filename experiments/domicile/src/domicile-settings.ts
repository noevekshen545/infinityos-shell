/**
 * Small, pure translations between the Settings UI and Domicile's config
 * file.  Keeping them here means the validation rules are testable without a
 * browser, and the large Settings panel only has to read controls.
 */

export type DisplayCapability = "unsupported" | "off" | "on";

/** A host that predates a capability reports nothing; treat it as unknown. */
export const displayCapability = (value: unknown): DisplayCapability =>
  value === "on" || value === "off" ? value : "unsupported";

const integer = (value: number, fallback: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
};

/** `input.keyboard.repeat`, clamped to the schema's range. */
export const keyRepeatConfig = (
  delayMs: number,
  rate: number,
): { delay_ms: number; rate: number } => ({
  delay_ms: integer(delayMs, 500, 0, 65_535),
  rate: integer(rate, 25, 0, 65_535),
});

/** `spellcheck`: an empty language list is refused, so keep en-US. */
export const spellcheckConfig = (
  enabled: boolean,
  languages: string,
): { enabled: boolean; languages: string[] } => {
  const parsed = languages
    .split(/[\s,]+/)
    .map((language) => language.trim())
    .filter((language) => language !== "");
  return {
    enabled,
    languages: parsed.length > 0 ? [...new Set(parsed)] : ["en-US"],
  };
};

export const LOCKDOWN_KEYS = [
  "disable_application_handlers",
  "disable_camera",
  "disable_location",
  "disable_microphone",
  "disable_printing",
  "disable_save_to_disk",
  "disable_sound_output",
] as const;

export type LockdownKey = (typeof LOCKDOWN_KEYS)[number];

/** Every switch written, so removing a key restores the portal default. */
export const lockdownConfig = (
  values: Readonly<Partial<Record<LockdownKey, boolean>>>,
): Record<LockdownKey, boolean> =>
  Object.fromEntries(
    LOCKDOWN_KEYS.map((key) => [key, values[key] === true]),
  ) as Record<LockdownKey, boolean>;

/** Placement fields added in Domicile 1.3, written only when the UI knows them. */
export const displayVideoConfig = (
  hdr: boolean | undefined,
  sdrWhite: number | undefined,
  adaptiveSync: boolean | undefined,
): Record<string, boolean | number> => {
  const result: Record<string, boolean | number> = {};
  if (hdr !== undefined) {
    result.hdr = hdr;
    if (hdr && sdrWhite !== undefined && Number.isFinite(sdrWhite)) {
      result.sdr_white = integer(sdrWhite, 203, 1, 10_000);
    }
  }
  if (adaptiveSync !== undefined) result.adaptive_sync = adaptiveSync;
  return result;
};
