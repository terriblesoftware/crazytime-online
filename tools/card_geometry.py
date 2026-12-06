"""Find each card in a scan exactly: its rotation and its outer edge (white border included).

The scans are 300 dpi renders of the PDFs. Every card is a white-bordered rounded square on white
paper, laid down slightly rotated and nudged. For each card:

1. the dark content (black number plates and the artwork) is found inside its rough box;
2. a first rotation comes from the minimum-area rectangle around that content; it is refined on
   the card's own outline: lines are fitted through the faint shadow edge row by row along each
   side (hundreds of subpixel points), and the card is turned until they run perfectly straight;
3. in the aligned card, each outer edge is the faint shadow line the card casts on the paper,
   averaged along the whole side; a side whose line is too faint is left unknown (None).

usage: python3 -I card_geometry.py <png>...   -> prints what it finds, for checking
"""
import json
import math
import sys

import numpy as np
from PIL import Image
from scipy.spatial import ConvexHull

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from find_cards import boxes  # noqa: E402

DARK = 110  # content (plates, art) is darker than this; the border and paper are near 255
SEARCH = 110  # room kept around each card (px at 300 dpi) for rotating it
MARGIN = (28, 52)  # where the outer edge can be, in px outside the content


def gray(im):
    return np.asarray(im.convert("L"), dtype=np.float32)


def min_area_angle(points):
    """the rotation (degrees, -45..45) of the minimum-area rectangle around the points"""
    hull = points[ConvexHull(points).vertices]
    best = None
    for i in range(len(hull)):
        dx, dy = hull[(i + 1) % len(hull)] - hull[i]
        a = math.atan2(dy, dx)
        c, s = math.cos(-a), math.sin(-a)
        x = hull[:, 0] * c - hull[:, 1] * s
        y = hull[:, 0] * s + hull[:, 1] * c
        area = (x.max() - x.min()) * (y.max() - y.min())
        if best is None or area < best[0]:
            best = (area, a)
    deg = math.degrees(best[1])
    return (deg + 45) % 90 - 45


def rotate(arr, deg, centre):
    """rotate an image array by deg (counter-clockwise, PIL convention) about centre"""
    im = Image.fromarray(arr.astype(np.uint8)) if arr.ndim == 2 else Image.fromarray(arr)
    return np.asarray(im.rotate(deg, resample=Image.BICUBIC, center=centre, fillcolor=255), dtype=np.float32)


def peaks(dark, lo, hi, axis):
    """per row (axis=1) or column (axis=0) of `dark`, the subpixel position of the darkest line
    within lo..hi, and its contrast against that window's median"""
    lo, hi = max(1, int(lo)), int(hi)
    if axis == 0:
        dark = dark.T
    hi = min(dark.shape[1] - 1, hi)
    win = dark[:, lo:hi]
    i = np.argmax(win, axis=1)
    k = lo + i
    rows = np.arange(dark.shape[0])
    a, b, c = dark[rows, k - 1], dark[rows, k], dark[rows, np.minimum(k + 1, dark.shape[1] - 1)]
    den = a - 2 * b + c
    off = np.where(den != 0, 0.5 * (a - c) / np.where(den != 0, den, 1), 0)
    pos = k + np.clip(off, -0.5, 0.5)
    contrast = b - np.median(win, axis=1)
    return pos, contrast


def rim_tilt(r, content):
    """for a full-bleed piece (no white border), the tilt of its dark rim's outer edge, from lines
    fitted through the first and last dark pixel of every row and column"""
    l, t, rr, b = content
    dark = r < DARK
    ys = np.arange(int(t + (b - t) * 0.15), int(t + (b - t) * 0.85))
    xs = np.arange(int(l + (rr - l) * 0.15), int(l + (rr - l) * 0.85))
    fits = []
    for axis, idx in ((1, ys), (0, xs)):
        lines = dark[idx] if axis == 1 else dark[:, idx].T
        has = lines.any(axis=1)
        first = np.argmax(lines, axis=1).astype(float)
        last = (lines.shape[1] - 1 - np.argmax(lines[:, ::-1], axis=1)).astype(float)
        for pos in (first, last):
            k = np.polyfit(idx[has], pos[has], 1)[0]
            fits.append(math.degrees(math.atan(k)) * (1 if axis == 1 else -1))
    return float(np.median(fits))


def outline_tilt(r, content):
    """how far the card's outline is still turned in an aligned frame, in degrees: lines fitted
    through the shadow edge, row by row along the sides, column by column along the top and bottom"""
    l, t, rr, b = content
    dark = 255 - r
    ys = np.arange(int(t + (b - t) * 0.15), int(t + (b - t) * 0.85))
    xs = np.arange(int(l + (rr - l) * 0.15), int(l + (rr - l) * 0.85))
    fits = []
    for lo, hi, axis, idx in (
        (l - MARGIN[1], l - MARGIN[0], 1, ys),
        (rr + MARGIN[0], rr + MARGIN[1], 1, ys),
        (t - MARGIN[1], t - MARGIN[0], 0, xs),
        (b + MARGIN[0], b + MARGIN[1], 0, xs),
    ):
        pos, contrast = peaks(dark, lo, hi, axis)
        pos, contrast = pos[idx], contrast[idx]
        ok = contrast > 25
        if ok.sum() < 200:
            continue
        k = np.polyfit(idx[ok], pos[ok], 1)[0]
        # a turn moves a vertical edge's x with y one way and a horizontal edge's y with x the other
        fits.append((math.degrees(math.atan(k)) * (1 if axis == 1 else -1), int(ok.sum())))
    if not fits:
        return None
    return sum(a * n for a, n in fits) / sum(n for _, n in fits)


def edge(profile, lo, hi):
    """the darkest line (the card's shadow edge) in profile[lo:hi], subpixel, with its strength"""
    lo, hi = max(1, lo), min(len(profile) - 1, hi)
    if hi - lo < 3:
        return None, 0.0
    seg = profile[lo:hi]
    i = int(np.argmax(seg))
    base = float(np.median(seg))
    strength = float(seg[i] - base)
    # parabola through the peak and its neighbours
    k = lo + i
    a, b, c = profile[k - 1], profile[k], profile[k + 1]
    a, b, c = float(a), float(b), float(c)
    den = a - 2 * b + c
    offset = 0.5 * (a - c) / den if den != 0 else 0.0
    return float(k + max(-0.5, min(0.5, offset))), strength


def measure(path):
    im = Image.open(path).convert("RGB")
    g_all = gray(im)
    h_all, w_all = g_all.shape
    cards = []
    for x0, y0, x1, y1 in boxes(path):
        pad = SEARCH + 40
        rx0, ry0 = max(0, x0 - pad), max(0, y0 - pad)
        rx1, ry1 = min(w_all, x1 + pad), min(h_all, y1 + pad)
        g = g_all[ry0:ry1, rx0:rx1]
        # the content: dark pixels inside the rough box (not a neighbour's, which lie outside it)
        inner = np.zeros_like(g, dtype=bool)
        inner[y0 - ry0 : y1 - ry0, x0 - rx0 : x1 - rx0] = True
        ys, xs = np.nonzero((g < DARK) & inner)
        pts = np.stack([xs, ys], axis=1).astype(np.float64)
        centre = (float(xs.mean()), float(ys.mean()))
        coarse = min_area_angle(pts)
        # refine on the card's own outline: turn until its edges run perfectly straight
        best = coarse
        for _ in range(4):
            r = rotate(g, best, centre)
            rinner = rotate(np.where(inner, 0, 255).astype(np.float32), best, centre) < 128
            cy, cx = np.nonzero((r < DARK) & rinner)
            box = (float(cx.min()), float(cy.min()), float(cx.max() + 1), float(cy.max() + 1))
            full_bleed = box[2] - box[0] > 880 and box[3] - box[1] > 880
            tilt = rim_tilt(r, box) if full_bleed else outline_tilt(r, box)
            if tilt is None or abs(tilt) < 0.005:
                break
            # which way to turn: whichever leaves less tilt
            r2 = rotate(g, best + tilt, centre)
            t2 = rim_tilt(r2, box) if full_bleed else outline_tilt(r2, box)
            best = best + tilt if t2 is not None and abs(t2) < abs(tilt) else best - tilt
        r = rotate(g, best, centre)
        rinner = rotate(np.where(inner, 0, 255).astype(np.float32), best, centre) < 128
        cy, cx = np.nonzero((r < DARK) & rinner)
        content = (float(cx.min()), float(cy.min()), float(cx.max() + 1), float(cy.max() + 1))
        l, t, rr, b = content
        h, w = r.shape
        dark = 255 - r
        # average the shadow line along the middle of each side
        my0, my1 = int(t + (b - t) * 0.25), int(t + (b - t) * 0.75)
        mx0, mx1 = int(l + (rr - l) * 0.25), int(l + (rr - l) * 0.75)
        col = dark[my0:my1].mean(axis=0)
        row = dark[:, mx0:mx1].mean(axis=1)
        # the border is about 40 px wide (at 300 dpi), so the edge lies 28..52 px outside the
        # content; looking further would find the neighbouring card's edge instead
        left = edge(col, int(l - MARGIN[1]), int(l - MARGIN[0]))
        right = edge(col, int(rr + MARGIN[0]), int(rr + MARGIN[1]))
        top = edge(row, int(t - MARGIN[1]), int(t - MARGIN[0]))
        bottom = edge(row, int(b + MARGIN[0]), int(b + MARGIN[1]))
        residual = outline_tilt(r, content)
        cards.append(
            {
                "angle": round(best, 3),
                "residual": None if residual is None else round(residual, 3),
                "origin": [rx0, ry0],
                "centre": [round(centre[0], 2), round(centre[1], 2)],
                "content": [round(v, 2) for v in content],
                "edges": {
                    k: (None if v is None else round(v, 2), round(s, 1))
                    for k, (v, s) in {"left": left, "right": right, "top": top, "bottom": bottom}.items()
                },
            }
        )
    return cards


if __name__ == "__main__":
    print(json.dumps({p.rsplit("/", 1)[-1]: measure(p) for p in sys.argv[1:]}, indent=1))
