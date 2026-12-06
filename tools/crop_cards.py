"""Cut the physical card scans into web assets: whole cards, exactly aligned, with rounded corners.

usage:
  nix shell nixpkgs#poppler-utils --command pdftoppm -r 300 -png inspiration/scans/X.pdf <dir>/X
  python3 -I tools/crop_cards.py <dir with the rendered pngs> web/public/art/cards

Every card is found with card_geometry.py: its exact rotation (from the straight edges of its
plates and art) and its outer edge (the faint shadow line around the white border). All cards are
the same size, so each is cut at that common size around its own centre and rotation in a single
resampling step, and given the card's rounded corners as transparency.

Each time card is cut on its own (the painted dials, shadows and electrons show the card's time),
its four corner number plates are blanked with the border's own white, and the client draws crisp
digits on top (theme/art/scans.ts PLATES, printed below for the new frame). Card identities were
read off the scans by hand and cover all 63 cards exactly once (checked against server/src/card.rs).
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from card_geometry import measure  # noqa: E402

OUT_PX = 320
#: the card's corner radius as a fraction of its side (measured: 62 px of 924.5 at 300 dpi)
CORNER = 62 / 924.5
#: an edge needs at least this much contrast (grey levels, averaged) to be trusted
STRONG = 8.0

# per scan (by timestamp in the file name), the cards in detection order (column by column,
# top to bottom). None = skip.
H = "Hourglass"
TIME_CARDS = {
    "12-24-07": [
        ("Atomic", "TwelveThirty"), (H, "One"), ("Watch", "Twelve"),
        ("Yellow", "Three"), (H, "Four"), ("Chinese", "Five"),
        ("Sun", "Twelve"), ("Watch", "ElevenThirty"), ("Yellow", "Eleven"),
        ("TimeMachine", "Five"), ("TimeMachine", "Six"), ("Purple", "Eight"),
        (H, "Two"), ("Chinese", "Four"), ("Sun", "Eleven"),
    ],
    "12-25-01": [
        ("Sun", "Three"), ("Atomic", "Eleven"), ("Chinese", "Twelve"),
        ("Chinese", "One"), ("Sun", "Five"), ("TimeMachine", "Seven"),
        ("Watch", "Nine"), ("Watch", "Seven"), ("Atomic", "Three"),
        ("Chinese", "Two"), ("Purple", "Twelve"), ("Watch", "One"),
        ("Sun", "Six"), ("TimeMachine", "Three"), ("Purple", "Two"),
    ],
    "12-25-53": [
        ("Purple", "Nine"), ("Sun", "Four"), ("Chinese", "Seven"),
        ("Watch", "Two"), ("Purple", "TenThirty"), (H, "Five"),
        ("Yellow", "Nine"), ("TimeMachine", "NineThirty"), ("Atomic", "Ten"),
        ("Chinese", "EightThirty"), ("Atomic", "Eight"), ("TimeMachine", "One"),
        ("TimeMachine", "Eight"), ("Purple", "Seven"), ("Yellow", "One"),
    ],
    "12-27-34": [
        None, None, None,
        None, None, None,
        ("Chinese", "Six"), None, None,
        ("Yellow", "Five"), None, None,
        ("Watch", "Ten"), None, None,
    ],
    "12-40-09": [
        ("Atomic", "Nine"), (H, "Ten"), (H, "Six"),
        ("Purple", "Six"), ("Purple", "Three"), ("Sun", "SevenThirty"),
        ("Yellow", "Two"), ("Atomic", "Two"), ("Yellow", "Ten"),
        ("Watch", "Eight"), ("Sun", "One"), (H, "Eleven"),
        ("TimeMachine", "Four"), ("Yellow", "Four"), (H, "Three"),
    ],
}

# other art: (scan, index) -> file name
EXTRAS = {
    ("12-33-12", 0): "back",
    ("12-33-12", 4): "criteria-back",
    ("12-33-12", 6): "effect-back",
    ("12-31-34", 3): "criteria-front",
    ("12-27-34", 3): "effect-front",
    ("12-29-57", 8): "stop",
}

# rule fronts: a clean white panel over the printed (German) text; the client writes on it.
# Fractions of the card's content (art) box.
RULE_PANEL = (0.12, 0.28, 0.88, 0.68)

# the corner number plates, as fractions of the whole card (measured on 15 unblanked cards: the
# bounding boxes of each corner's four black digit tiles, median); theme/art/scans.ts PLATES draws
# the digits at the same places
PLATES = [
    (0.0486, 0.0454, 0.3265, 0.1384),  # top left, horizontal
    (0.8605, 0.0454, 0.9535, 0.3243),  # top right, vertical
    (0.0443, 0.6714, 0.1373, 0.9514),  # bottom left, vertical
    (0.6757, 0.8584, 0.9546, 0.9524),  # bottom right, horizontal
]
PLATE_PAD = 5  # px at 300 dpi around each plate, for the tiles' soft edges


def card_size(all_cards):
    """the common card side: the median distance between opposite edges that were both seen"""
    sides = []
    for c in all_cards:
        e = c["edges"]
        for a, b in (("left", "right"), ("top", "bottom")):
            (pa, sa), (pb, sb) = e[a], e[b]
            if pa is not None and pb is not None and sa >= STRONG and sb >= STRONG:
                sides.append(pb - pa)
    return float(np.median(sides))


def card_centre(card, size, offset):
    """the card's centre in its aligned frame, from its edges (or, where unseen, its content)"""
    l, t, r, b = card["content"]
    e = card["edges"]
    # a full-bleed piece (no white border): its content is the card
    if r - l > size - 30 and b - t > size - 30:
        return (l + r) / 2, (t + b) / 2
    centre = []
    for (lo, hi), mid, off in (
        (("left", "right"), (l + r) / 2, offset[0]),
        (("top", "bottom"), (t + b) / 2, offset[1]),
    ):
        (pa, sa), (pb, sb) = e[lo], e[hi]
        a_ok = pa is not None and sa >= STRONG
        b_ok = pb is not None and sb >= STRONG
        if a_ok and b_ok:
            centre.append((pa + pb) / 2)
        elif a_ok:
            centre.append(pa + size / 2)
        elif b_ok:
            centre.append(pb - size / 2)
        else:
            centre.append(mid + off)
    return centre[0], centre[1]


def corner_mask(px):
    """the card's shape: a rounded square, anti-aliased (drawn 4× and scaled down)"""
    big = Image.new("L", (px * 4, px * 4), 0)
    inset = 2  # keep the paper outside the shadow line out
    ImageDraw.Draw(big).rounded_rectangle(
        (inset, inset, px * 4 - 1 - inset, px * 4 - 1 - inset), radius=CORNER * px * 4, fill=255
    )
    return big.resize((px, px), Image.LANCZOS)


def cut(path, card, size, centre):
    """the whole card, straightened, size×size (rounded to whole pixels) around its centre"""
    n = round(size)
    ox, oy = card["origin"]
    im = Image.open(path).convert("RGB")
    reg = im.crop((ox, oy, min(im.width, ox + n + 400), min(im.height, oy + n + 400)))
    cx, cy = centre
    out = reg.rotate(
        card["angle"],
        resample=Image.BICUBIC,
        center=tuple(card["centre"]),
        translate=(n / 2 - cx, n / 2 - cy),
        fillcolor=(255, 255, 255),
    )
    return out.crop((0, 0, n, n)), n / 2 - cx, n / 2 - cy


def border_white(face, content):
    """the colour of the card's white border (between the content and the edge)"""
    a = np.asarray(face, dtype=np.float32)
    l, t, r, b = (int(v) for v in content)
    band = np.concatenate([a[t + 40 : b - 40, max(0, l - 22) : l - 8].reshape(-1, 3),
                           a[t + 40 : b - 40, r + 8 : r + 22].reshape(-1, 3)])
    return tuple(int(v) for v in np.median(band, axis=0))


def main(src, out):
    src, out = pathlib.Path(src), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    stamps = {*TIME_CARDS, *(s for s, _ in EXTRAS)}
    scans = {}
    for png in sorted(src.glob("scan_*.png")):
        stamp = next((k for k in stamps if k in png.name), None)
        if stamp is not None:
            scans[stamp] = (png, measure(str(png)))
    every = [c for _, cards in scans.values() for c in cards]
    size = card_size(every)
    # where the card's centre sits relative to its content, for cards with no usable edge
    offsets = []
    for c in every:
        l, t, r, b = c["content"]
        cx, cy = card_centre(c, size, (0, 0))
        offsets.append((cx - (l + r) / 2, cy - (t + b) / 2))
    offset = tuple(float(v) for v in np.median(offsets, axis=0))
    mask = corner_mask(OUT_PX)

    def finish(face, name):
        small = face.resize((OUT_PX, OUT_PX), Image.LANCZOS).convert("RGBA")
        small.putalpha(mask)
        small.save(out / f"{name}.webp", "WEBP", quality=88, method=6)

    seen, frames, report = set(), [], []
    for stamp, (png, cards) in scans.items():
        wanted = dict(enumerate(TIME_CARDS.get(stamp, [])))
        extras = {i: name for (s, i), name in EXTRAS.items() if s == stamp}
        for i, card in enumerate(cards):
            ident = wanted.get(i)
            extra = extras.get(i)
            if ident is None and extra is None:
                continue
            centre = card_centre(card, size, offset)
            face, dx, dy = cut(str(png), card, size, centre)
            l, t, r, b = card["content"]
            content = (l + dx, t + dy, r + dx, b + dy)
            w, h = content[2] - content[0], content[3] - content[1]
            fill = border_white(face, content)
            draw = ImageDraw.Draw(face)
            if ident is not None:
                assert ident not in seen, ident
                seen.add(ident)
                frames.append(content)
                k = face.width
                for a, bb, c2, d in PLATES:
                    draw.rounded_rectangle(
                        (a * k - PLATE_PAD, bb * k - PLATE_PAD, c2 * k + PLATE_PAD, d * k + PLATE_PAD),
                        radius=PLATE_PAD * 2,
                        fill=fill,
                    )
                name = f"{ident[0]}-{ident[1]}"
            else:
                name = extra
                if name.endswith("-front"):
                    a, bb, c2, d = RULE_PANEL
                    draw.rounded_rectangle(
                        (content[0] + a * w, content[1] + bb * h, content[0] + c2 * w, content[1] + d * h),
                        radius=0.035 * w,
                        fill=(255, 255, 255),
                    )
                    frames.append(content)
            report.append({"name": name, "angle": card["angle"], "centre": [round(v, 1) for v in centre]})
            finish(face, name)

    # the plates and the rule panel, as fractions of the whole card (for theme/art/scans.ts,
    # crt.ts and the rule card text boxes)
    n = round(size)
    l, t, r, b = (float(v) for v in np.median(np.array(frames), axis=0))
    w, h = r - l, b - t
    fx = lambda v: round((l + v * w) / n, 4)  # noqa: E731
    fy = lambda v: round((t + v * h) / n, 4)  # noqa: E731
    print(json.dumps({
        "time_cards": len(seen),
        "card_px_at_300dpi": round(size, 2),
        "corner": round(CORNER, 4),
        "content_in_card": [round(l / n, 4), round(t / n, 4), round(r / n, 4), round(b / n, 4)],
        "rule_panel_in_card": [fx(RULE_PANEL[0]), fy(RULE_PANEL[1]), fx(RULE_PANEL[2]), fy(RULE_PANEL[3])],
        "plate_scale": round(w / n, 4),
        "cards": report,
    }, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:3])
