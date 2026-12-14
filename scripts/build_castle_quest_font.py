"""Build Castle Quest Display from the provided wordmark specimen.

The specimen contains the capitals used by the brand wordmark. Those outlines
are traced directly so the rendered letters match the example.
"""
from __future__ import annotations

import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(
    r"C:\Users\david\.cursor\projects\c-Users-david-icecastles\assets"
    r"\Elegant_Castle_Quest_wordmark-2ff8458c-b93a-4698-b2bb-8bf42a0c947e.png"
)
OUT_DIR = ROOT / "public" / "assets" / "fonts"
OUT_TTF = OUT_DIR / "castle-quest-display.ttf"

# Specimen letter order after sorting components by x.
LETTER_CHARS = list("CASTLEQUEST")
BASELINE = 221.0
CAP_TOP = 111.0
CAP_HEIGHT = BASELINE - CAP_TOP
SCALE = 700.0 / CAP_HEIGHT
LSB = 28


def signed_area(pts: np.ndarray) -> float:
    x = pts[:, 0]
    y = pts[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


def ensure_winding(pts: np.ndarray, clockwise: bool) -> np.ndarray:
    area = signed_area(pts)
    is_cw = area < 0
    if is_cw != clockwise:
        return pts[::-1]
    return pts


def trace_mask(mask: np.ndarray) -> list[tuple[np.ndarray, bool]]:
    """Return (points, is_hole) contours in image coordinates."""
    contours, hierarchy = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hierarchy is None:
        return []
    hierarchy = hierarchy[0]
    out = []
    for i, cnt in enumerate(contours):
        if len(cnt) < 3:
            continue
        pts = cnt[:, 0, :].astype(np.float64)
        # Light simplification keeps serifs while dropping pixel stair-steps.
        approx = cv2.approxPolyDP(pts.astype(np.float32), 0.45, True)
        pts = approx[:, 0, :].astype(np.float64)
        if len(pts) < 3:
            continue
        is_hole = hierarchy[i][3] != -1
        out.append((pts, is_hole))
    return out


def contour_to_font(pts: np.ndarray, origin_x: float) -> list[tuple[int, int]]:
    converted = []
    for x, y in pts:
        fx = int(round((x - origin_x) * SCALE + LSB))
        fy = int(round((BASELINE - y) * SCALE))
        converted.append((fx, fy))
    # Drop consecutive duplicates after rounding.
    cleaned = [converted[0]]
    for p in converted[1:]:
        if p != cleaned[-1]:
            cleaned.append(p)
    if len(cleaned) > 1 and cleaned[0] == cleaned[-1]:
        cleaned.pop()
    return cleaned


def glyph_from_contours(contours: list[tuple[np.ndarray, bool]], origin_x: float):
    pen = TTGlyphPen(None)
    for pts, is_hole in contours:
        font_pts = contour_to_font(pts, origin_x)
        if len(font_pts) < 3:
            continue
        arr = np.array(font_pts, dtype=np.float64)
        # After Y flip, force outer clockwise and holes counter-clockwise.
        arr = ensure_winding(arr, clockwise=not is_hole)
        pen.moveTo(tuple(arr[0]))
        for p in arr[1:]:
            pen.lineTo(tuple(p))
        pen.closePath()
    return pen.glyph()


def empty_glyph():
    pen = TTGlyphPen(None)
    return pen.glyph()


def main() -> None:
    im = Image.open(SRC).convert("RGBA")
    alpha = np.array(im)[:, :, 3]
    # Slight blur then threshold keeps anti-aliased edges smooth.
    blur = cv2.GaussianBlur(alpha, (3, 3), 0)
    ink = (blur > 96).astype(np.uint8) * 255
    n, labels, stats, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)

    items = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < 40:
            continue
        items.append((int(x), int(y), int(w), int(h), int(area), i))
    items.sort(key=lambda t: t[0])
    if len(items) != len(LETTER_CHARS):
        raise SystemExit(f"expected {len(LETTER_CHARS)} letters, found {len(items)}")

    # First occurrence of each capital, plus specimen x positions for spacing.
    glyphs_src: dict[str, tuple[int, int, int, int, int]] = {}
    positions: list[tuple[str, int, int]] = []
    for ch, (x, y, w, h, area, cid) in zip(LETTER_CHARS, items):
        positions.append((ch, x, w))
        glyphs_src.setdefault(ch, (x, y, w, h, cid))

    # Bake specimen spacing into advances so the wordmark matches even
    # when a renderer skips kerning.
    advances: dict[str, int] = {}
    first_index: dict[str, int] = {}
    for i, (ch, x, w) in enumerate(positions):
        first_index.setdefault(ch, i)
    for ch, i in first_index.items():
        x = positions[i][1]
        w = positions[i][2]
        if i + 1 < len(positions) and not (ch == "E" and positions[i + 1][0] == "Q"):
            advances[ch] = int(round((positions[i + 1][1] - x) * SCALE))
        else:
            advances[ch] = int(round(w * SCALE + LSB + 8))

    glyph_order = [".notdef", "space"]
    glyphs = {".notdef": empty_glyph(), "space": empty_glyph()}
    metrics = {".notdef": (600, 0), "space": (0, 0)}

    # Space width from the gap between CASTLE and QUEST.
    _, e_x, _e_w = positions[5]
    q_x = positions[6][1]
    metrics["space"] = (int(round((q_x - e_x) * SCALE)) - advances["E"], 0)

    cmap = {32: "space"}
    for ch, (x, y, w, h, cid) in glyphs_src.items():
        mask = (labels == cid).astype(np.uint8) * 255
        contours = trace_mask(mask)
        name = ch
        glyphs[name] = glyph_from_contours(contours, x)
        metrics[name] = (advances[ch], LSB)
        glyph_order.append(name)
        cmap[ord(ch)] = name
        cmap[ord(ch.lower())] = name

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(glyph_order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=820, descent=-240)
    fb.setupOS2(
        sTypoAscender=820,
        sTypoDescender=-240,
        sTypoLineGap=0,
        usWinAscent=860,
        usWinDescent=260,
        sxHeight=500,
        sCapHeight=700,
        usWeightClass=600,
        fsSelection=0x40,
    )
    fb.setupNameTable(
        {
            "familyName": "Castle Quest Display",
            "styleName": "Regular",
            "uniqueFontIdentifier": "CastleQuestDisplay-Regular",
            "fullName": "Castle Quest Display Regular",
            "psName": "CastleQuestDisplay-Regular",
            "version": "Version 1.000",
        }
    )
    fb.setupPost()
    fb.setupHead(unitsPerEm=1000)

    print("advances", advances, "space", metrics["space"])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    fb.save(str(OUT_TTF))
    print("wrote", OUT_TTF, "glyphs", glyph_order)


if __name__ == "__main__":
    main()
