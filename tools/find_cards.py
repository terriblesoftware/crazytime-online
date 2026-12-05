"""Find card rectangles in the rendered scans (white paper, white-bordered cards).
usage: python3 -I find_cards.py <png>...  -> prints JSON boxes per file"""
import json
import sys

from PIL import Image


def runs(values, threshold, min_len):
    out, start = [], None
    for i, v in enumerate(values + [0]):
        if v > threshold and start is None:
            start = i
        elif v <= threshold and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def boxes(path):
    im = Image.open(path).convert("L")
    w, h = im.size
    px = im.load()
    # art (not the white card border, not paper) is darker than ~200
    dark = [[px[x, y] < 200 for x in range(0, w, 2)] for y in range(0, h, 2)]
    cols = [sum(row[x] for row in dark) for x in range(len(dark[0]))]
    found = []
    for x0, x1 in runs(cols, 20, 100):
        rows = [sum(dark[y][x0:x1]) for y in range(len(dark))]
        for y0, y1 in runs(rows, 20, 100):
            found.append([x0 * 2, y0 * 2, x1 * 2, y1 * 2])
    return found


if __name__ == "__main__":
    print(json.dumps({p: boxes(p) for p in sys.argv[1:]}))
