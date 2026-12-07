"""Derive an accent/tint pair from a wallpaper image.

The shell's built-in wallpapers have hand-tuned palettes in
``wallpaper-theme.ts``.  Custom images and folders did not have one, so the
"adapt theme to wallpaper" switch kept using the last built-in palette.  This
module samples the actual image with Pillow and returns two usable colours.
"""
from __future__ import annotations

import colorsys
import os
import urllib.parse
from pathlib import Path

try:  # Pillow is part of the ISO; keep the backend usable without it.
    from PIL import Image
except Exception:  # pragma: no cover - only on an incomplete host
    Image = None  # type: ignore

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".avif", ".bmp", ".gif"}

_FALLBACK = {"accent": "#b8c2d4", "tint": "#6f7a8a"}


def _hex(rgb) -> str:
    r, g, b = (max(0, min(255, int(round(c * 255.0)))) for c in rgb)
    return "#%02x%02x%02x" % (r, g, b)


def _hls(rgb):
    return colorsys.rgb_to_hls(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)


def _tuned(hue: float, saturation: float, lightness: float, target_l: float) -> str:
    # Keep a little saturation, but make the accent readable on dark glass and
    # with white text.  Very saturated neon colours are softened.
    sat = min(0.82, max(0.18, saturation * 0.86))
    return _hex(colorsys.hls_to_rgb(hue % 1.0, target_l, sat))


def palette(path: str) -> dict:
    """Return ``{ok, accent, tint}`` for an image path."""
    if Image is None:
        return {"ok": False, "error": "Pillow is not available"}
    value = str(path or "").strip()
    if value.startswith("file://"):
        value = urllib.parse.unquote(value[len("file://"):])
    target = Path(os.path.abspath(os.path.expanduser(value)))
    if not target.is_file():
        return {"ok": False, "error": "wallpaper not found"}
    if target.suffix.lower() not in IMAGE_EXTS:
        return {"ok": False, "error": "not a raster image"}
    try:
        image = Image.open(target)
        image.thumbnail((96, 96))
        image = image.convert("RGB")
        # Median-cut gives compact, stable colour clusters even for photos.
        quantized = image.quantize(colors=16, method=Image.MEDIANCUT).convert("RGB")
        counts = quantized.getcolors(maxcolors=1 << 20) or []
    except Exception as exc:  # pragma: no cover - depends on codec
        return {"ok": False, "error": str(exc)[:160]}

    candidates = []
    for count, rgb in counts:
        hue, lightness, saturation = _hls(rgb)
        if lightness < 0.055 or lightness > 0.96:
            continue
        # Prefer colourful, mid-bright clusters; count still matters.
        score = count * (0.30 + saturation) * (1.0 - min(0.9, abs(lightness - 0.55)))
        candidates.append((score, hue, saturation, lightness, count))
    candidates.sort(reverse=True)

    if not candidates:
        return {"ok": True, **_FALLBACK}
    if candidates[0][2] < 0.08:
        # A mostly grayscale photo: a coloured accent would be arbitrary.
        return {"ok": True, **_FALLBACK}

    _, hue, saturation, lightness, _ = candidates[0]
    accent = _tuned(hue, saturation, lightness, 0.64)

    tint_hue = (hue + 0.5) % 1.0
    tint_sat = max(0.18, saturation * 0.72)
    for _, other_hue, other_sat, other_light, _count in candidates[1:]:
        distance = min(abs(other_hue - hue), 1.0 - abs(other_hue - hue))
        if distance >= 0.055:
            tint_hue = other_hue
            tint_sat = max(0.18, other_sat * 0.78)
            break
    tint = _tuned(tint_hue, tint_sat, lightness, 0.42)
    return {"ok": True, "accent": accent, "tint": tint}
