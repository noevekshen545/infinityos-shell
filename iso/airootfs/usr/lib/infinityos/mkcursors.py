#!/usr/bin/env python3
"""РњРёРЅРёРјР°Р»РёСЃС‚РёС‡РЅР°СЏ С‚РµРјР° РєСѓСЂСЃРѕСЂРѕРІ InfinityOS.

Р РёСЃСѓРµС‚ РґРІСѓСЃС‚РѕСЂРѕРЅРЅРёРµ СЃС‚СЂРµР»РєРё СЂР°СЃС‚СЏР¶РµРЅРёСЏ (С‚РѕРЅРєРёР№ С€С‚СЂРёС… СЃРѕ СЃРєСЂСѓРіР»С‘РЅРЅС‹РјРё
РєРѕРЅС†Р°РјРё, СЃРІРµС‚Р»Р°СЏ Р·Р°Р»РёРІРєР° + С‚С‘РјРЅР°СЏ РѕР±РІРѕРґРєР° вЂ” РІРёРґРЅРѕ Рё РЅР° С‚С‘РјРЅС‹С…, Рё РЅР° СЃРІРµС‚Р»С‹С…
РѕР±РѕСЏС…) Рё СѓРїР°РєРѕРІС‹РІР°РµС‚ РёС… РІ С„РѕСЂРјР°С‚ Xcursor. Р’РЅРµС€РЅРёРµ СѓС‚РёР»РёС‚С‹ РІСЂРѕРґРµ
xcursorgen РЅРµ РЅСѓР¶РЅС‹: С„РѕСЂРјР°С‚ РїРёС€РµС‚СЃСЏ Р·РґРµСЃСЊ Р¶Рµ.

РўРµРјР° РЅР°СЃР»РµРґСѓРµС‚ Adwaita, РїРѕСЌС‚РѕРјСѓ РѕСЃС‚Р°Р»СЊРЅС‹Рµ РєСѓСЂСЃРѕСЂС‹ (РѕР±С‹С‡РЅР°СЏ СЃС‚СЂРµР»РєР°, СЂСѓРєР°,
С‚РµРєСЃС‚РѕРІС‹Р№ РІРІРѕРґ) Р±РµСЂСѓС‚СЃСЏ РёР· СЃРёСЃС‚РµРјРЅРѕР№.

РџРѕРґРґРµСЂР¶РёРІР°РµС‚ РґРµСЃСЏС‚СЊ С†РІРµС‚РѕРІС‹С… С‚РµРј (InfinityOS, Light, Neon, Mint, Rose,
Gold, Ocean, Mono, Pixel, Shadow).

Р—Р°РїСѓСЃРєР°РµС‚СЃСЏ РёР· customize_airootfs.sh РґРѕ В«РѕР±Р»РµРіС‡РµРЅРёСЏВ» РѕР±СЂР°Р·Р°:
    python3 mkcursors.py --all /usr/share/icons
"""
import argparse
import os
import struct
import sys

try:
    from PIL import Image, ImageChops, ImageDraw
except Exception as exc:  # pragma: no cover - РЅР° РѕР±СЂР°Р·Рµ Pillow РµСЃС‚СЊ
    sys.stderr.write("mkcursors: РЅРµС‚ Pillow: %s\n" % exc)
    raise SystemExit(1)

# в”Ђв”Ђ РїР°Р»РёС‚СЂР° РєСѓСЂСЃРѕСЂРѕРІ в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
FILL = (246, 246, 252, 255)      # РїРѕС‡С‚Рё Р±РµР»С‹Р№
OUTLINE = (12, 12, 20, 235)      # С‚РѕРЅРєР°СЏ РѕР±РІРѕРґРєР°
# Match the Adwaita fallback ladder exactly.  A mismatch here makes the
# InfinityOS arrow and the Adwaita hand resolve to different nominal sizes at
# fractional display scales (1.5x, 3x), which changes the cursor bitmap and
# hotspot on every arrow->hand transition.
SIZES = (24, 30, 36, 48, 72, 96)

# Р”РµСЃСЏС‚СЊ РіРѕС‚РѕРІС‹С… С‚РµРј РєСѓСЂСЃРѕСЂРѕРІ. РРјРµРЅР° РїРѕРєР°Р·С‹РІР°СЋС‚СЃСЏ РІ РЅР°СЃС‚СЂРѕР№РєР°С… РѕР±РѕР»РѕС‡РєРё.
THEMES = {
    "InfinityOS": ((246, 246, 252, 255), (12, 12, 20, 235), False),
    "InfinityOS-Light": ((22, 24, 32, 255), (248, 249, 255, 238), False),
    "InfinityOS-Neon": ((0, 240, 255, 255), (2, 10, 16, 242), False),
    "InfinityOS-Mint": ((127, 227, 200, 255), (8, 24, 22, 242), False),
    "InfinityOS-Rose": ((255, 138, 190, 255), (32, 8, 20, 242), False),
    "InfinityOS-Gold": ((255, 190, 80, 255), (30, 20, 4, 242), False),
    "InfinityOS-Ocean": ((90, 170, 255, 255), (4, 12, 28, 242), False),
    "InfinityOS-Mono": ((186, 190, 200, 255), (10, 10, 12, 248), False),
    "InfinityOS-Pixel": ((238, 238, 238, 255), (0, 0, 0, 255), True),
    "InfinityOS-Shadow": ((255, 255, 255, 255), (0, 0, 0, 190), False),
    "InfinityOS-Ice": ((200, 245, 255, 255), (4, 32, 42, 242), False),
    "InfinityOS-Crimson": ((255, 90, 100, 255), (42, 4, 8, 242), False),
}

# РРјРµРЅР° РєСѓСЂСЃРѕСЂРѕРІ Xcursor, РєРѕС‚РѕСЂС‹РјРё РїРѕР»СЊР·СѓРµС‚СЃСЏ Hyprland РїСЂРё СЂР°СЃС‚СЏР¶РµРЅРёРё
# РѕРєРЅР° Р·Р° РєСЂР°Р№/СѓРіРѕР». Р§Р°СЃС‚СЊ РїСЂРёР»РѕР¶РµРЅРёР№ Р·Р°РїСЂР°С€РёРІР°РµС‚ СЃС‚Р°СЂС‹Рµ Р°Р»РёР°СЃС‹.
# The plain arrow must exist explicitly: cursor.theme only inherits Adwaita,
# but a selected cursor theme should not depend on that fallback for its
# primary pointer.
ARROW = ("default", "left_ptr", "arrow", "top_left_arrow")
HAND = ("pointer", "hand", "hand2")
OPEN_HAND = ("openhand", "grab", "hand1")
CLOSED_HAND = ("closedhand", "grabbing")
TEXT = ("text", "xterm")
VERTICAL_TEXT = ("vertical-text",)
CROSSHAIR = ("crosshair", "cross", "tcross")
WAIT = ("wait", "watch")
PROGRESS = ("progress", "left_ptr_watch")
NOT_ALLOWED = ("not-allowed", "no-drop", "crossed_circle")
HELP = ("help", "question_arrow")
ZOOM_IN = ("zoom-in",)
ZOOM_OUT = ("zoom-out",)
ALIAS = ("alias",)
COPY = ("copy",)
CONTEXT_MENU = ("context-menu",)
CELL = ("cell", "plus")
DND_NONE = ("dnd-none", "dnd-no-drop")
DND_MOVE = ("dnd-move",)
DND_COPY = ("dnd-copy",)
DND_LINK = ("dnd-link",)
HORIZONTAL = (
    "ew-resize", "col-resize", "sb_h_double_arrow", "e-resize", "w-resize",
    "size_hor", "split_h", "left_side", "right_side",
)
VERTICAL = (
    "ns-resize", "row-resize", "sb_v_double_arrow", "n-resize", "s-resize",
    "size_ver", "split_v", "top_side", "bottom_side",
)
DIAG_DOWN = (  # В«\В»: СЃРІРµСЂС…Сѓ-СЃР»РµРІР° в†’ СЃРЅРёР·Сѓ-СЃРїСЂР°РІР°
    "nwse-resize", "size_fdiag", "nw-resize", "se-resize",
    "top_left_corner", "bottom_right_corner", "ul_angle", "lr_angle",
    "bd_double_arrow",
)
DIAG_UP = (  # В«/В»: СЃРЅРёР·Сѓ-СЃР»РµРІР° в†’ СЃРІРµСЂС…Сѓ-СЃРїСЂР°РІР°
    "nesw-resize", "size_bdiag", "ne-resize", "sw-resize",
    "top_right_corner", "bottom_left_corner", "ur_angle", "ll_angle",
    "fd_double_arrow",
)
MOVE = ("move", "fleur", "all-scroll", "size_all")


def _line(draw, points, width, color):
    draw.line(points, fill=color, width=max(1, int(round(width))), joint="curve")
    for x, y in points:
        r = width / 2.0
        draw.ellipse((x - r, y - r, x + r, y + r), fill=color)


def _arrow(size, angle=0.0, four_way=False, fill=FILL, outline=OUTLINE, pixelated=False):
    """Р РёСЃСѓРµС‚ СЃС‚СЂРµР»РєСѓ РІ 8-РєСЂР°С‚РЅРѕРј СЂР°Р·СЂРµС€РµРЅРёРё Рё СѓРјРµРЅСЊС€Р°РµС‚ РґРѕ size px."""
    ss = 8
    side = size * ss
    img = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    u = side / 24.0
    cx = cy = 12.0 * u

    if four_way:
        half = 7.0 * u
        arm = 3.2 * u
        stroke = 1.8 * u
        segments = [
            [(cx - half, cy), (cx + half, cy)],
            [(cx, cy - half), (cx, cy + half)],
        ]
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            tipx, tipy = cx + dx * (half + 1.0 * u), cy + dy * (half + 1.0 * u)
            px, py = -dy, dx
            segments.append([(tipx, tipy),
                             (tipx - dx * arm + px * arm, tipy - dy * arm + py * arm)])
            segments.append([(tipx, tipy),
                             (tipx - dx * arm - px * arm, tipy - dy * arm - py * arm)])
    else:
        tip_l, tip_r = 4.0 * u, 20.0 * u
        arm = 3.9 * u
        shaft_l, shaft_r = 6.0 * u, 18.0 * u
        stroke = 1.9 * u
        segments = [
            [(shaft_l, cy), (shaft_r, cy)],
            [(tip_l, cy), (tip_l + arm, cy - arm)],
            [(tip_l, cy), (tip_l + arm, cy + arm)],
            [(tip_r, cy), (tip_r - arm, cy - arm)],
            [(tip_r, cy), (tip_r - arm, cy + arm)],
        ]

    # РЎРЅР°С‡Р°Р»Р° РІСЃРµ РѕР±РІРѕРґРєРё, РїРѕС‚РѕРј РІСЃРµ Р·Р°Р»РёРІРєРё: РёРЅР°С‡Рµ РѕР±РІРѕРґРєР° СЃРѕСЃРµРґРЅРµРіРѕ
    # СЃРµРіРјРµРЅС‚Р° РїРµСЂРµРєСЂС‹РІР°РµС‚ Р·Р°Р»РёРІРєСѓ РїСЂРµРґС‹РґСѓС‰РµРіРѕ.
    for width, color in ((stroke + 2.0 * u, outline), (stroke, fill)):
        for points in segments:
            _line(draw, points, width, color)

    if angle:
        img = img.rotate(angle, resample=Image.BICUBIC, expand=False)
    return img.resize(
        (size, size),
        Image.NEAREST if pixelated else Image.LANCZOS,
    )


def _pointer(size, fill=FILL, outline=OUTLINE, pixelated=False):
    """A single-tipped arrow, its hotspot at the tip (4, 2) on a 24 px grid.

    The path and hotspot match `CURSOR_ARROW` in the shell, so the CSS arrow
    the shell paints and the XCursor the engine loads are the same shape.
    Resize cursors are symmetric and their hotspot is the middle.  The plain
    pointer is not: centring it puts the visible arrow eight pixels up and
    left of the point that actually receives the click.
    """
    ss = 8
    side = size * ss
    img = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    u = side / 24.0
    points = [
        (4.0, 2.0), (4.0, 17.6), (8.3, 13.7), (11.4, 20.9),
        (14.3, 19.6), (11.2, 12.7), (16.9, 12.4),
    ]
    pts = [(x * u, y * u) for x, y in points]
    draw.polygon(pts, fill=fill)
    draw.line(pts + [pts[0]], fill=outline,
              width=max(1, int(round(1.25 * u))), joint="curve")
    return img.resize(
        (size, size),
        Image.NEAREST if pixelated else Image.LANCZOS,
    )


def _canvas(size):
    ss = 8
    side = size * ss
    img = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img), side / 24.0


def _box(values, u):
    return tuple(int(round(value * u)) for value in values)


def _finish(img, size, pixelated=False):
    return img.resize(
        (size, size),
        Image.NEAREST if pixelated else Image.LANCZOS,
    )


def _draw_parts(draw, parts, u, fill, outline):
    """Draw outlined filled parts, then inset fills.

    Drawing every outline first keeps one part's fill from hiding a neighbour's
    outline.  The inset fill leaves a clean 1.2 px (at 24 px) border.
    """
    for kind, values, radius in parts:
        if kind == "poly":
            points = [(int(round(x * u)), int(round(y * u))) for x, y in values]
            draw.line(points + [points[0]], fill=outline,
                      width=max(1, int(round(2.4 * u))), joint="curve")
            continue
        box = _box(values, u)
        if kind == "round":
            draw.rounded_rectangle(
                box, radius=max(1, int(round(radius * u))),
                fill=outline, outline=outline)
        elif kind == "ellipse":
            draw.ellipse(box, fill=outline, outline=outline)

    inset = 1.2 * u
    for kind, values, radius in parts:
        if kind == "poly":
            points = [(int(round(x * u)), int(round(y * u))) for x, y in values]
            draw.polygon(points, fill=fill)
            continue
        box = _box(values, u)
        if kind == "round":
            # Thin serifs are only a few logical pixels high; clamping the
            # inset keeps the inner rectangle non-empty at 24 px.
            ix = min(inset, max(0.0, (box[2] - box[0] - 1) / 2.0))
            iy = min(inset, max(0.0, (box[3] - box[1] - 1) / 2.0))
            inner = (box[0] + ix, box[1] + iy, box[2] - ix, box[3] - iy)
            if inner[2] <= inner[0] or inner[3] <= inner[1]:
                continue
            draw.rounded_rectangle(
                inner, radius=max(0, int(round(radius * u - max(ix, iy)))),
                fill=fill)
        elif kind == "ellipse":
            ix = min(inset, max(0.0, (box[2] - box[0] - 1) / 2.0))
            iy = min(inset, max(0.0, (box[3] - box[1] - 1) / 2.0))
            inner = (box[0] + ix, box[1] + iy, box[2] - ix, box[3] - iy)
            if inner[2] <= inner[0] or inner[3] <= inner[1]:
                continue
            draw.ellipse(inner, fill=fill)
        else:
            points = [(int(round(x * u)), int(round(y * u))) for x, y in values]
            draw.polygon(points, fill=fill)


def _hand(size, kind, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    if kind == "point":
        parts = [
            ("round", (6.0, 10.0, 20.0, 22.5), 3.5),
            ("round", (7.0, 2.0, 10.5, 15.0), 1.6),
            ("ellipse", (3.5, 10.5, 8.5, 17.5), 0),
            ("ellipse", (11.0, 11.5, 14.5, 15.5), 0),
            ("ellipse", (14.0, 11.5, 17.5, 15.5), 0),
            ("ellipse", (16.5, 12.0, 20.0, 16.0), 0),
        ]
    elif kind == "open":
        parts = [
            ("round", (5.5, 10.0, 20.5, 22.5), 4.0),
            ("round", (6.0, 3.0, 8.6, 14.0), 1.3),
            ("round", (8.8, 3.0, 11.4, 14.0), 1.3),
            ("round", (11.6, 3.0, 14.2, 14.0), 1.3),
            ("round", (14.4, 3.0, 17.0, 14.0), 1.3),
            ("ellipse", (3.0, 10.0, 7.5, 17.0), 0),
        ]
    else:
        parts = [
            ("round", (5.5, 9.5, 20.5, 22.5), 4.0),
            ("ellipse", (6.0, 7.5, 9.5, 12.0), 0),
            ("ellipse", (9.0, 7.0, 12.5, 11.5), 0),
            ("ellipse", (12.0, 7.0, 15.5, 11.5), 0),
            ("ellipse", (15.0, 7.5, 18.5, 12.0), 0),
            ("round", (7.0, 13.0, 19.0, 18.0), 2.5),
        ]
    _draw_parts(draw, parts, u, fill, outline)
    return _finish(img, size, pixelated)


def _text(size, vertical, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    if vertical:
        parts = [
            ("round", (3.0, 10.2, 21.0, 13.8), 1.2),
            ("round", (3.0, 7.2, 5.2, 16.8), 1.0),
            ("round", (18.8, 7.2, 21.0, 16.8), 1.0),
        ]
    else:
        parts = [
            ("round", (10.2, 3.0, 13.8, 21.0), 1.2),
            ("round", (7.2, 3.0, 16.8, 5.2), 1.0),
            ("round", (7.2, 18.8, 16.8, 21.0), 1.0),
        ]
    _draw_parts(draw, parts, u, fill, outline)
    return _finish(img, size, pixelated)


def _crosshair(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    for points in (((12.0, 3.0), (12.0, 21.0)), ((3.0, 12.0), (21.0, 12.0))):
        scaled = [(x * u, y * u) for x, y in points]
        _line(draw, scaled, 3.0 * u, outline)
        _line(draw, scaled, 1.4 * u, fill)
    return _finish(img, size, pixelated)


def _not_allowed(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    draw.ellipse(_box((4.0, 4.0, 20.0, 20.0), u),
                 outline=outline, width=max(1, int(round(2.4 * u))))
    _line(draw, [(6.5 * u, 6.5 * u), (17.5 * u, 17.5 * u)], 2.4 * u, outline)
    return _finish(img, size, pixelated)


def _hourglass(size, progress, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    top = [(6.5, 3.0), (17.5, 3.0), (12.0, 11.0)]
    bottom = [(12.0, 13.0), (6.5, 21.0), (17.5, 21.0)]
    _draw_parts(draw, [("poly", top, 0), ("poly", bottom, 0)],
                u, fill, outline)
    if progress:
        draw.ellipse(_box((17.0, 17.0, 21.0, 21.0), u), fill=fill, outline=outline)
    return _finish(img, size, pixelated)


def _help(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    draw.ellipse(_box((3.0, 3.0, 21.0, 21.0), u),
                 fill=fill, outline=outline, width=max(1, int(round(1.8 * u))))
    draw.arc(_box((7.0, 5.0, 17.0, 13.0), u), 180, 360,
             fill=outline, width=max(1, int(round(1.8 * u))))
    _line(draw, [(12.0 * u, 9.0 * u), (12.0 * u, 12.0 * u),
                 (14.5 * u, 14.0 * u)], 1.8 * u, outline)
    draw.ellipse(_box((10.8, 16.5, 13.2, 18.9), u), fill=outline)
    return _finish(img, size, pixelated)


def _zoom(size, plus, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    draw.ellipse(_box((3.0, 3.0, 16.0, 16.0), u),
                 fill=fill, outline=outline, width=max(1, int(round(1.8 * u))))
    _line(draw, [(15.0 * u, 15.0 * u), (21.0 * u, 21.0 * u)], 2.4 * u, outline)
    _line(draw, [(7.0 * u, 9.5 * u), (12.0 * u, 9.5 * u)], 1.6 * u, outline)
    if plus:
        _line(draw, [(9.5 * u, 7.0 * u), (9.5 * u, 12.0 * u)], 1.6 * u, outline)
    return _finish(img, size, pixelated)


def _alias(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    _draw_parts(draw, [
        ("round", (3.0, 8.0, 13.0, 15.0), 3.0),
        ("round", (11.0, 9.0, 21.0, 16.0), 3.0),
    ], u, fill, outline)
    _line(draw, [(8.0 * u, 11.5 * u), (16.0 * u, 13.5 * u)], 1.4 * u, outline)
    return _finish(img, size, pixelated)


def _copy(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    _draw_parts(draw, [
        ("round", (7.0, 3.0, 19.0, 17.0), 2.0),
        ("round", (3.0, 7.0, 15.0, 21.0), 2.0),
    ], u, fill, outline)
    return _finish(img, size, pixelated)


def _context(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    for y in (6.0, 12.0, 18.0):
        _line(draw, [(4.0 * u, y * u), (20.0 * u, y * u)], 2.2 * u, outline)
        _line(draw, [(4.0 * u, y * u), (20.0 * u, y * u)], 1.1 * u, fill)
    return _finish(img, size, pixelated)


def _cell(size, fill, outline, pixelated):
    img, draw, u = _canvas(size)
    for points in (((12.0, 3.0), (12.0, 21.0)), ((3.0, 12.0), (21.0, 12.0))):
        scaled = [(x * u, y * u) for x, y in points]
        _line(draw, scaled, 3.0 * u, outline)
        _line(draw, scaled, 1.5 * u, fill)
    return _finish(img, size, pixelated)


def _cursor_image(shape, param, four_way, size, fill, outline, pixelated):
    if shape == "pointer":
        return _pointer(size, fill, outline, pixelated)
    if shape == "resize":
        return _arrow(size, float(param), False, fill, outline, pixelated)
    if shape == "move":
        return _arrow(size, 0.0, True, fill, outline, pixelated)
    if shape == "hand":
        return _hand(size, str(param), fill, outline, pixelated)
    if shape == "text":
        return _text(size, bool(param), fill, outline, pixelated)
    if shape == "crosshair":
        return _crosshair(size, fill, outline, pixelated)
    if shape == "notallowed":
        return _not_allowed(size, fill, outline, pixelated)
    if shape in ("wait", "progress"):
        return _hourglass(size, shape == "progress", fill, outline, pixelated)
    if shape == "help":
        return _help(size, fill, outline, pixelated)
    if shape == "zoom":
        return _zoom(size, bool(param), fill, outline, pixelated)
    if shape == "alias":
        return _alias(size, fill, outline, pixelated)
    if shape == "copy":
        return _copy(size, fill, outline, pixelated)
    if shape == "context":
        return _context(size, fill, outline, pixelated)
    if shape == "cell":
        return _cell(size, fill, outline, pixelated)
    raise ValueError("unknown cursor shape %r" % (shape,))


def _hotspot(shape, param, size, dip=False):
    # Domicile's DrmCursorFactory passes the XCursor hotspot to Chromium as a
    # DIP value, without dividing it by the image scale.  A theme used by the
    # engine therefore needs the same DIP hotspot at every nominal size; the
    # normal theme keeps pixel hotspots for XCursor clients.  Mixing the two
    # makes the arrow and hand jump when the shape changes at 1.5x/2x.
    if dip:
        if shape == "pointer":
            return (4, 2)
        if shape == "hand" and param == "point":
            return (8, 2)
        return (12, 12)
    if shape == "pointer":
        return (round(4 * size / 24), round(2 * size / 24))
    if shape == "hand" and param == "point":
        return (round(8.5 * size / 24), round(2 * size / 24))
    return (size // 2, size // 2)


def _premultiply(image):
    red, green, blue, alpha = image.split()
    return Image.merge("RGBA", (
        ImageChops.multiply(red, alpha),
        ImageChops.multiply(green, alpha),
        ImageChops.multiply(blue, alpha),
        alpha,
    ))


def _chunk(nominal, image, hotspot):
    width, height = image.size
    xhot, yhot = hotspot
    # Xcursor pixels are premultiplied BGRA.  The previous straight-alpha
    # output left RGB in fully transparent pixels and caused coloured fringes
    # on some compositors.
    pixels = _premultiply(image).tobytes("raw", "BGRA")
    header = struct.pack(
        "<9I", 36, 0xFFFD0002, nominal, 1, width, height,
        xhot, yhot, 0)
    return header + pixels


def write_xcursor(path, images):
    header = struct.pack("<4I", 0x72756358, 16, 0x00010000, len(images))
    offset = 16 + 12 * len(images)
    toc = []
    body = []
    for nominal, image, hotspot in images:
        chunk = _chunk(nominal, image, hotspot)
        toc.append(struct.pack("<3I", 0xFFFD0002, nominal, offset))
        body.append(chunk)
        offset += len(chunk)
    with open(path, "wb") as fh:
        fh.write(header)
        fh.write(b"".join(toc))
        fh.write(b"".join(body))


def build(out_dir, fill=FILL, outline=OUTLINE, pixelated=False, name="InfinityOS",
          dip_hotspots=False):
    cursors = os.path.join(out_dir, "cursors")
    os.makedirs(cursors, exist_ok=True)

    drawings = {}
    missing = []

    def add(names, spec):
        for cursor_name in names:
            drawings[cursor_name] = spec

    add(ARROW, ("pointer", 0, False))
    add(HAND, ("hand", "point", False))
    add(OPEN_HAND, ("hand", "open", False))
    add(CLOSED_HAND, ("hand", "closed", False))
    add(TEXT, ("text", False, False))
    add(VERTICAL_TEXT, ("text", True, False))
    add(CROSSHAIR, ("crosshair", 0, False))
    add(WAIT, ("wait", 0, False))
    add(PROGRESS, ("progress", 0, False))
    add(NOT_ALLOWED, ("notallowed", 0, False))
    add(HELP, ("help", 0, False))
    add(ZOOM_IN, ("zoom", True, False))
    add(ZOOM_OUT, ("zoom", False, False))
    add(ALIAS, ("alias", 0, False))
    add(COPY, ("copy", 0, False))
    add(CONTEXT_MENU, ("context", 0, False))
    add(CELL, ("cell", 0, False))
    add(DND_NONE, ("notallowed", 0, False))
    add(DND_MOVE, ("move", 0, True))
    add(DND_COPY, ("copy", 0, False))
    add(DND_LINK, ("alias", 0, False))
    add(HORIZONTAL, ("resize", 0.0, False))
    add(VERTICAL, ("resize", 90.0, False))
    add(DIAG_DOWN, ("resize", -45.0, False))
    add(DIAG_UP, ("resize", 45.0, False))
    add(MOVE, ("move", 0.0, True))

    cache = {}
    first_path = {}
    for cursor_name, (shape, param, four_way) in drawings.items():
        key = (shape, str(param), four_way, fill, outline, pixelated, dip_hotspots)
        if key not in cache:
            images = []
            for size in SIZES:
                image = _cursor_image(
                    shape, param, four_way, size, fill, outline, pixelated)
                images.append((size, image,
                               _hotspot(shape, param, size, dip_hotspots)))
            cache[key] = images
        path = os.path.join(cursors, cursor_name)
        if key in first_path:
            try:
                os.link(first_path[key], path)
                continue
            except OSError:
                pass
        write_xcursor(path, cache[key])
        first_path.setdefault(key, path)

    # A missing alias is a silent fallback to Adwaita (and a different
    # size/hotspot ladder), so fail the build instead of shipping a partial
    # theme.
    required = (ARROW + HAND + OPEN_HAND + CLOSED_HAND + TEXT + VERTICAL_TEXT
                + CROSSHAIR + WAIT + PROGRESS + NOT_ALLOWED + HELP + ZOOM_IN
                + ZOOM_OUT + ALIAS + COPY + CONTEXT_MENU + CELL + DND_NONE
                + DND_MOVE + DND_COPY + DND_LINK + MOVE + HORIZONTAL
                + VERTICAL + DIAG_DOWN + DIAG_UP)
    for cursor_name in required:
        if not os.path.isfile(os.path.join(cursors, cursor_name)):
            missing.append(cursor_name)
    if missing:
        raise RuntimeError("missing cursor states: %s" % ", ".join(missing))

    theme = ("[Icon Theme]\n"
             "Name=%s\n"
             "Comment=Infinity OS cursors (%s)\n"
             "Inherits=Adwaita\n" % (name, name))
    for filename in ("index.theme", "cursor.theme"):
        with open(os.path.join(out_dir, filename), "w", encoding="utf-8") as fh:
            fh.write(theme)
    return len(drawings)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="/usr/share/icons/InfinityOS")
    parser.add_argument("--theme", default="InfinityOS", choices=sorted(THEMES))
    parser.add_argument("--all", default="", help="Generate all themes under this icon root")
    args = parser.parse_args()
    if args.all:
        total = 0
        for name, (fill, outline, pixelated) in THEMES.items():
            total += build(
                os.path.join(args.all, name), fill, outline, pixelated, name)
            # Domicile's DRM cursor factory consumes the hotspot as DIPs.
            engine_name = name + "-Domicile"
            total += build(
                os.path.join(args.all, engine_name), fill, outline, pixelated,
                engine_name, dip_hotspots=True)
        print("cursors: %d themes, %d files -> %s"
              % (len(THEMES) * 2, total, args.all))
        return
    fill, outline, pixelated = THEMES[args.theme]
    count = build(args.out, fill, outline, pixelated, args.theme)
    print("cursors: %d -> %s" % (count, args.out))


if __name__ == "__main__":
    main()

