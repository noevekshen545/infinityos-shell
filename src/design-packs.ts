/**
 * Ready-made shell design packs.
 *
 * Each pack lives in `designs/<id>.ts` + `designs/<id>.css` and owns its own
 * radical shell composition (panel, dock, launcher, windows, popovers). This
 * module only aggregates metadata and applies the root attributes/classes.
 */
import "./design-gallery.css";
import type { ShellDesignId } from "./core";
import { design as compact } from "./designs/compact";
import { design as domicile } from "./designs/domicile";
import { design as islands } from "./designs/islands";
import { design as liquidGlass } from "./designs/liquid-glass";
import { design as macos } from "./designs/macos";
import { design as minimal } from "./designs/minimal";
import { design as minimalRing } from "./designs/minimal-ring";
import { design as neon } from "./designs/neon";
import { design as nordic } from "./designs/nordic";
import { design as paper } from "./designs/paper";
import { design as retro } from "./designs/retro";
import { design as windows11 } from "./designs/windows11";
import { design as atelier } from "./designs/atelier";
import { design as mosaic } from "./designs/mosaic";
import { design as noctalia } from "./designs/noctalia";
import { design as notch } from "./designs/notch";
import { design as signal } from "./designs/signal";
import { design as gothic } from "./designs/gothic";
import { design as blank } from "./designs/blank";
import "./designs/retro-component.css";
import "./designs/paper-component.css";
import "./manual-ui.css";

export type ShellDesign = {
  id: ShellDesignId;
  nameRu: string;
  nameEn: string;
  descriptionRu: string;
  descriptionEn: string;
  accent?: string;
  dark?: boolean;
  /** Packs with a fixed palette always request this appearance from apps. */
  appearance?: "light" | "dark";
};

export const SHELL_DESIGNS_META: readonly ShellDesign[] = [
  domicile,
  liquidGlass,
  islands,
  windows11,
  macos,
  minimal,
  minimalRing,
  neon,
  nordic,
  paper,
  retro,
  compact,
  noctalia,
  notch,
  atelier,
  signal,
  mosaic,
  gothic,
  blank,
] as const;

const CLASS_PREFIX = "shell-design-";
const VALID_ID = /^[a-z0-9-]+$/;

/** Designs built on the manual Infinity base keep the user's own theme. */
export const MANUAL_SHELL_DESIGNS: ReadonlySet<string> = new Set(["domicile", "blank"]);

/** Packs with real light and dark variants keep the theme switch alive. */
export const THEME_ADAPTIVE_DESIGNS: ReadonlySet<string> = new Set(["macos", "windows11"]);

/** The appearance a pack is authored for, used when its palette is fixed. */
export const designAppearance = (design: ShellDesign): "light" | "dark" =>
  design.appearance ?? (design.dark === false ? "light" : "dark");

const rgbLuminance = (red: number, green: number, blue: number): number =>
  red * 0.299 + green * 0.587 + blue * 0.114;

const colorChannels = (value: string): readonly [number, number, number] | null => {
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex !== null) {
    const digits = hex[1] ?? "";
    const parts =
      digits.length === 3
        ? [...digits].map((digit) => Number.parseInt(digit.repeat(2), 16))
        : [0, 2, 4].map((offset) => Number.parseInt(digits.slice(offset, offset + 2), 16));
    return parts.length === 3 && parts.every(Number.isFinite)
      ? [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0]
      : null;
  }
  const rgb = value.trim().match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i);
  if (rgb === null) return null;
  const channels = [rgb[1], rgb[2], rgb[3]].map((part) => Number(part));
  return channels.every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255)
    ? [channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0]
    : null;
};

/** Mirrors the shell's custom-background test, with a conservative fallback. */
export const isLightThemeColor = (value: string): boolean => {
  const channels = colorChannels(value);
  return channels !== null && rgbLuminance(...channels) > 150;
};

/**
 * A whole pack owns its palette, so a custom theme (and the wallpaper-derived
 * accent) must be resolved to the pack's real light or dark variant. Adaptive
 * packs keep the user's current lightness; fixed packs use their own.
 */
export const designThemeMode = (
  id: string,
  current: "auto" | "light" | "dark" | "custom",
  customBackground: string,
): "light" | "dark" | undefined => {
  if (current !== "custom" || MANUAL_SHELL_DESIGNS.has(id)) return undefined;
  const design = SHELL_DESIGNS_META.find((item) => item.id === id);
  if (design === undefined) return undefined;
  if (THEME_ADAPTIVE_DESIGNS.has(id)) {
    return isLightThemeColor(customBackground) ? "light" : "dark";
  }
  return designAppearance(design);
};

const paintRoot = (root: HTMLElement, id: string): void => {
  for (const name of [...root.classList]) {
    if (name.startsWith(CLASS_PREFIX)) root.classList.remove(name);
  }
  root.dataset.shellDesign = id;
  root.classList.add(`${CLASS_PREFIX}${id}`);
};

/**
 * Applies a pack to a shell root. The desktop is mirrored onto the document
 * element as well: context menus are appended to <body>, outside `.desktop`,
 * and still need the pack's tokens.
 */
export const applyShellDesign = (root: HTMLElement, id: string): void => {
  const safe = VALID_ID.test(id) ? id : "domicile";
  paintRoot(root, safe);
  if (typeof document === "undefined") return;
  if (root !== document.documentElement) paintRoot(document.documentElement, safe);
  const desktop = document.querySelector<HTMLElement>(".desktop");
  if (desktop !== null && desktop !== root) paintRoot(desktop, safe);
};
