"""Cut the printed rule cards into per-rule art with the German text taken out.

usage (after crop_cards.py, same 300 dpi renders):
  python3 -I tools/rule_cards.py <dir with the rendered pngs> web/public/art/cards web/src/theme/art/ruleArt.ts
  (cd web && pnpm format)   # the generated TypeScript follows the repo's formatting

Text-only rules share a base: a printed card whose panel is emptied (text, banner and digit tiles
painted out) for the client to lay the English out in: one base for criteria, one for times (the
client draws the time on flip tiles), one for effects and one, taller, for advanced effects. Clock
type rules use their own printed card with only the text above the picture taken out. The panel is
slightly see-through, so letters are replaced by a smooth estimate of the panel around them, not
by flat white. Where the client lays the text out is written to ruleArt.ts.

The time machine has no printed rule card (it is a default rule): it gets one built like the
others, the hourglass card's panel and bump with the hourglass taken out and the time machine's
portal in its place: cut out by hand from the straightened 600 dpi time card (assets/), as big as
the hourglass was.
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import crop_cards as cc  # noqa: E402
from card_geometry import measure  # noqa: E402

SIZE = 924.51

# the clock-type rules: each its own printed card (the pictures differ); only the text is taken out
CLOCK_CARDS = {
    "Atomic": ("12-31-34", 6),
    "Watch": ("12-31-34", 9),
    "Purple": ("12-31-34", 14),
    "Hourglass": ("12-33-12", 1),
    "Yellow": ("12-33-12", 3),
    "Sun": ("12-29-57", 2),
    "Chinese": ("12-29-57", 5),
}
# every other rule is laid out by the client on a shared base: a printed card with its text (and,
# for the time base, its digit tiles) taken out, keeping the see-through panel
BASES = {
    "rule-criteria": ("12-31-34", 0),  # the tallest criteria panel (5 lines)
    "rule-time": ("12-31-34", 1),  # a time card: the client draws the time on tiles
    "rule-effect": ("12-29-57", 0),
    "rule-advanced": ("12-29-57", 13),  # an advanced card: taller panel, banner taken out too
}
#: the card the time machine rule is built on (the hourglass rule card)
PORTAL_ONTO = ("12-33-12", 1)


def panel_of(face):
    """the white panel (with its bump): mask and bounding box"""
    a = np.asarray(face, dtype=np.float32)
    n = a.shape[0]
    white = a.min(axis=2) > 205
    region = np.zeros_like(white)
    region[int(n * 0.15) : int(n * 0.9), int(n * 0.1) : int(n * 0.9)] = True
    lab, num = ndimage.label(white & region)
    sizes = ndimage.sum(white & region, lab, range(1, num + 1))
    panel = ndimage.binary_fill_holes(lab == int(np.argmax(sizes)) + 1)
    ys, xs = np.nonzero(panel)
    return panel, (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def ink_of(a, dark=170):
    """printed text: dark grey letters, red letters and the red banner"""
    lum = a.mean(axis=2)
    red = (a[..., 0] - a[..., 1] > 60) & (a[..., 0] > 120)
    return (lum < dark) | red


def text_box(face):
    """where the German text is: rows of ink inside the panel above any picture or tiles"""
    a = np.asarray(face, dtype=np.float32)
    panel, (x0, y0, x1, y1) = panel_of(face)
    ink = ink_of(a) & panel
    inner = ink[:, x0 + 12 : x1 - 12]
    rows = inner.sum(axis=1)
    on = rows > 3
    clusters, start = [], None
    for y in range(y0, y1 + 1):
        if y < y1 and on[y] and start is None:
            start = y
        elif (y == y1 or not on[y]) and start is not None:
            if clusters and start - clusters[-1][1] < 7:
                clusters[-1] = (clusters[-1][0], y)
            else:
                clusters.append((start, y))
            start = None
    text = []
    for top, bottom in clusters:
        if bottom - top > 62:  # a picture or the digit tiles: the text ends above it
            break
        text.append((top, bottom))
    if not text:
        raise ValueError("no text found")
    top, bottom = text[0][0], text[-1][1]
    return (x0 + 10, top - 7, x1 - 10, bottom + 7), (x0, y0, x1, y1)


def erase(face, box, dark=170, grow=3):
    """paint the letters out with a smooth estimate of the see-through panel around them
    (`dark`: what counts as print; `grow`: how far around it to repaint, for soft shadows)"""
    a = np.asarray(face, dtype=np.float32)
    x0, y0, x1, y1 = box
    region = a[y0:y1, x0:x1]
    ink = ndimage.binary_dilation(ink_of(region, dark), iterations=grow)
    keep = (~ink).astype(np.float32)
    out = region.copy()
    # normalized convolution: average only the panel, not the letters
    # small blurs first (closest to the letters), wider ones for what is left, until all is filled
    todo = ink.copy()
    for sigma in (6, 14, 30, 60, 120):
        w = ndimage.gaussian_filter(keep, sigma)
        fill = todo & ((w > 0.05) | (sigma == 120))
        for c in range(3):
            est = ndimage.gaussian_filter(region[..., c] * keep, sigma) / np.maximum(w, 1e-6)
            out[..., c] = np.where(fill, est, out[..., c])
        todo &= ~fill
        if not todo.any():
            break
    a = a.copy()
    a[y0:y1, x0:x1] = out
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


#: the time machine's portal, cut out by hand from the straightened 600 dpi time card
PORTAL_CUTOUT = pathlib.Path(__file__).parent / "assets" / "time-machine-cutout.png"


def portal_cutout():
    """the hand-cut portal (frame, tab, glass, plinth), with a soft shadow under it like the
    printed pictures on the rule cards"""
    cut = Image.open(PORTAL_CUTOUT).convert("RGBA")
    # crop to what is really there (faint, almost transparent pixels around it do not count)
    cut = cut.crop(cut.getchannel("A").point(lambda v: 255 if v > 128 else 0).getbbox())
    pad = 40
    out = Image.new("RGBA", (cut.width + 2 * pad, cut.height + 2 * pad), (0, 0, 0, 0))
    alpha = Image.new("L", out.size, 0)
    alpha.paste(cut.getchannel("A"), (pad, pad))
    shadow = Image.new("RGBA", out.size, (20, 30, 10, 0))
    shadow.putalpha(alpha.filter(ImageFilter.GaussianBlur(18)).point(lambda v: int(v * 0.45)))
    out.alpha_composite(shadow, (0, 18))
    out.alpha_composite(cut, (pad, pad))
    return out


def main(src, out, ts_out):
    src, out = pathlib.Path(src), pathlib.Path(out)
    wanted = [*CLOCK_CARDS.values(), *BASES.values(), PORTAL_ONTO]
    stamps = {w[0] for w in wanted}
    measured = {}
    for png in sorted(src.glob("scan_*.png")):
        stamp = next((k for k in stamps if k in png.name), None)
        if stamp is not None:
            measured[stamp] = (png, measure(str(png)))
    mask = cc.corner_mask(cc.OUT_PX)

    def face_of(where):
        png, cards = measured[where[0]]
        card = cards[where[1]]
        face, _, _ = cc.cut(str(png), card, SIZE, cc.card_centre(card, SIZE, (0, 0)))
        return face

    def save(face, name):
        small = face.resize((cc.OUT_PX, cc.OUT_PX), Image.LANCZOS).convert("RGBA")
        small.putalpha(mask)
        small.save(out / f"{name}.webp", "WEBP", quality=90, method=6)

    frac = lambda box, n: [round(v / n, 4) for v in box]  # noqa: E731
    art = {}
    # bases: everything printed inside the panel goes; the client lays out the whole panel
    for name, where in BASES.items():
        face = face_of(where)
        _, (x0, y0, x1, y1) = panel_of(face)
        inner = (x0 + 14, y0 + 12, x1 - 14, y1 - 12)
        # the digit tiles cast soft grey shadows: take those out too
        save(erase(face, inner, dark=228, grow=7) if name == "rule-time" else erase(face, inner), name)
        art[name] = frac(inner, face.width)
    # clock cards: the text above the picture goes, the picture stays
    for clock, where in CLOCK_CARDS.items():
        face = face_of(where)
        box, _ = text_box(face)
        save(erase(face, box), f"rule-{clock}")
        art[f"rule-{clock}"] = frac(box, face.width)

    # the time machine: the hourglass card, hourglass out, portal in
    face = face_of(PORTAL_ONTO)
    box, (px0, py0, px1, py1) = text_box(face)
    # where the printed hourglass stands (dark print inside the panel, below the text): the portal
    # takes its place at the same height, centre and baseline
    a = np.asarray(face, dtype=np.float32)
    panel, _ = panel_of(face)
    printed = panel & (a.min(axis=2) < 200)
    printed[: box[3] + 2] = False
    ys, xs = np.nonzero(printed)
    figure = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    face = erase(face, box)
    panel, _ = panel_of(face)
    # the hourglass out: the bump's interior becomes a smooth estimate of the panel around it
    a = np.asarray(face, dtype=np.float32)
    region = panel.copy()
    region[: box[3] + 4] = False
    hole = ndimage.binary_erosion(region, iterations=10)
    keep = (panel & ~hole).astype(np.float32)
    w = ndimage.gaussian_filter(keep, 40)
    for c in range(3):
        est = ndimage.gaussian_filter(a[..., c] * keep, 40) / np.maximum(w, 1e-4)
        a[..., c] = np.where(hole, est, a[..., c])
    face = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert("RGBA")
    portal = portal_cutout()
    # as big as the hourglass was: its height, centred on it, standing on the same baseline
    n = face.width
    fx0, fy0, fx1, fy1 = figure
    pad = 40  # portal_cutout's room for the shadow
    body_h = portal.height - 2 * pad
    scale = (fy1 - fy0) / body_h
    portal = portal.resize((int(portal.width * scale), int(portal.height * scale)), Image.LANCZOS)
    face.alpha_composite(
        portal, (int((fx0 + fx1) / 2 - portal.width / 2), int(fy1 - (portal.height - pad * scale)))
    )
    save(face.convert("RGB"), "rule-TimeMachine")
    art["rule-TimeMachine"] = frac(box, n)

    lines = [
        "// Generated by tools/rule_cards.py from the scans of the printed rule cards. Do not edit.",
        "/**",
        " * Rule card art (German text taken out) and where the client lays out the English, as",
        " * [left, top, right, bottom] fractions of the card: shared bases (rule-criteria, rule-time,",
        " * rule-effect, rule-advanced) and one printed card per clock type (rule-<ClockType>).",
        " */",
        "export const RULE_ART: Readonly<Record<string, readonly [number, number, number, number]>> = ",
        json.dumps(art, indent=2) + ";",
        "",
    ]
    pathlib.Path(ts_out).write_text("\n".join(lines))
    print(json.dumps({"rules": len(art)}))


if __name__ == "__main__":
    main(*sys.argv[1:4])
