"""Turn the robot-hand reference (inspiration/robot_hand.png: back of the hand on the left, palm on
the right, transparent background) into pixel sprites for web/src/theme/art/handSprites.ts.

usage: python3 -I tools/extract_robot.py inspiration/robot_hand.png >> web/src/theme/art/handSprites.ts

Each hand is cropped by alpha and sampled to the same width as the human hand sprites, with
colours mapped to fixed robot roles: o outline, s steel shade, b steel, l steel light,
w highlight, k dark visor panel, r red light.
"""
import sys

from PIL import Image

WIDTH = 30


def role(c):
    r, g, b, a = c
    if a < 128:
        return "."
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    if lum < 45:
        return "o"
    if r > g + 40 and r > b + 30:
        return "r"
    # the visor panel is a neutral grey; the steel is teal-grey
    if abs(r - g) < 12 and abs(g - b) < 12 and lum < 125:
        return "k"
    if lum > 200:
        return "w"
    if lum < 120:
        return "s"
    if lum < 165:
        return "b"
    return "l"


def sprite(im):
    box = im.getchannel("A").point(lambda v: 255 if v > 128 else 0).getbbox()
    x0, y0, x1, y1 = box
    pitch = (x1 - x0) / WIDTH
    rows = round((y1 - y0) / pitch)
    px = im.load()
    out = []
    for r in range(rows):
        line = ""
        for c in range(WIDTH):
            x = min(x1 - 1, int(x0 + (c + 0.5) * pitch))
            y = min(y1 - 1, int(y0 + (r + 0.5) * pitch))
            line += role(px[x, y])
        out.append(line)
    return out


def main(path):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    # drop stray specks of the generator's noise around the hands
    alpha = im.getchannel("A").point(lambda v: 255 if v > 200 else 0)
    im.putalpha(alpha)
    back = sprite(im.crop((0, 0, w // 2, h)))
    palm = sprite(im.crop((w // 2, 0, w, h)))
    print("// robot hands (bots only), from inspiration/robot_hand.png by tools/extract_robot.py")
    print("// o outline, s shade, b steel, l light, w highlight, k visor panel, r red light")
    for name, rows in (("ROBOT_BACK", back), ("ROBOT_PALM", palm)):
        print(f"export const {name}: readonly string[] = [")
        for row in rows:
            print(f'  "{row}",')
        print("];")


if __name__ == "__main__":
    main(sys.argv[1])
