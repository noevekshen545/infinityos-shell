/**
 * Palettes used when the user asks the shell theme to follow the wallpaper.
 *
 * The built-in wallpapers are CSS gradients, so their accent palette is known
 * here. A custom theme keeps its own accent and only contributes a tint.
 */

export type WallpaperPalette = {
  accent: string;
  tint: string;
};

export const WALLPAPER_PALETTES: Record<string, WallpaperPalette> = {
  start: { accent: "#7aa2ff", tint: "#5b4bd6" },
  aurora: { accent: "#7aa2ff", tint: "#22c1a4" },
  midnight: { accent: "#9285ff", tint: "#4f5bd5" },
  graphite: { accent: "#b8c2d4", tint: "#6f7a8a" },
  ocean: { accent: "#3fd0c9", tint: "#2b8cff" },
};

export const wallpaperPalette = (
  wallpaper: string,
  customAccent: string,
  customTint: string,
): WallpaperPalette =>
  WALLPAPER_PALETTES[wallpaper] ?? {
    accent: customAccent,
    tint: customTint,
  };
