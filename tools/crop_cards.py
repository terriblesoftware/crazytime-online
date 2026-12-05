"""Crop the physical card scans into web assets.

usage:
  nix shell nixpkgs#poppler-utils --command pdftoppm -r 150 -png inspiration/scans/X.pdf <dir>/X
  python3 -I tools/crop_cards.py <dir with the rendered pngs> web/public/art/cards

Each time card is cropped on its own (the painted dials, shadows and electrons show the card's
time, so one image per clock type would show the wrong time), its four corner number plates are
blanked, and the client draws crisp digits on top. Card identities below were read off the scans
by hand and cover all 63 cards exactly once (checked against server/src/card.rs).
"""
import json
import pathlib
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from find_cards import boxes  # noqa: E402

OUT_PX = 320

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
# Fractions of the card; the client's text box (Rules.svelte, RuleReveal.svelte) matches it.
RULE_PANEL = (0.12, 0.28, 0.88, 0.68)

# the white corner areas holding the number plates, as fractions of the card box
PLATES = [
    (0.0, 0.0, 0.335, 0.14),  # top left, horizontal
    (0.84, 0.0, 1.0, 0.315),  # top right, vertical
    (0.0, 0.665, 0.16, 1.0),  # bottom left, vertical
    (0.665, 0.855, 1.0, 1.0),  # bottom right, horizontal
]


def tighten(im, box):
    """shrink a column box to the dark pixels of this one card"""
    x0, y0, x1, y1 = box
    crop = im.crop((x0, y0, x1, y1)).convert("L").point(lambda v: 255 if v < 200 else 0)
    bx = crop.getbbox()
    return (x0 + bx[0], y0 + bx[1], x0 + bx[2], y0 + bx[3]) if bx else box


def save(im, path):
    im.resize((OUT_PX, OUT_PX), Image.LANCZOS).save(path, "WEBP", quality=82, method=6)


def main(src, out):
    src, out = pathlib.Path(src), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    seen = set()
    for png in sorted(src.glob("scan_*.png")):
        stamp = next((k for k in {*TIME_CARDS, *(s for s, _ in EXTRAS)} if k in png.name), None)
        if stamp is None:
            continue
        im = Image.open(png).convert("RGB")
        found = boxes(str(png))
        for i, card in enumerate(TIME_CARDS.get(stamp, [])):
            if card is None:
                continue
            assert card not in seen, card
            seen.add(card)
            x0, y0, x1, y1 = tighten(im, found[i])
            face = im.crop((x0, y0, x1, y1))
            draw = ImageDraw.Draw(face)
            w, h = face.size
            for a, b, c, d in PLATES:
                draw.rectangle((a * w - 1, b * h - 1, c * w + 1, d * h + 1), fill=(255, 255, 255))
            save(face, out / f"{card[0]}-{card[1]}.webp")
        for (scan, i), name in EXTRAS.items():
            if scan != stamp:
                continue
            art = im.crop(tighten(im, found[i]))
            if name.endswith("-front"):
                w, h = art.size
                a, b, c, d = RULE_PANEL
                ImageDraw.Draw(art).rounded_rectangle(
                    (a * w, b * h, c * w, d * h), radius=0.035 * w, fill=(255, 255, 255)
                )
            save(art, out / f"{name}.webp")
    print(json.dumps({"time_cards": len(seen)}))


if __name__ == "__main__":
    main(*sys.argv[1:3])
