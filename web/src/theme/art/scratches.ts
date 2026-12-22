/**
 * The scratched surface of the keys (theme/global.css .pbtn), drawn once at start: a tile of brushed
 * streaks, pits and scratches. Drawn from a fixed seed, so every key looks the same twice.
 */
const GRAIN = 72;

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")];
}

function randomFrom(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function grain(): string {
  const [c, g] = canvas(GRAIN);
  if (!g) return "";
  const random = randomFrom(41);
  const dot = (x: number, y: number, light: boolean, alpha: number, w = 1) => {
    g.fillStyle = `rgb(${light ? "255 255 255" : "0 0 0"} / ${alpha}%)`;
    // wraps round, so the tile has no seams
    g.fillRect(x % GRAIN, y % GRAIN, w, 1);
    if ((x % GRAIN) + w > GRAIN) g.fillRect((x % GRAIN) - GRAIN, y % GRAIN, w, 1);
  };
  // brushed one way
  for (let i = 0; i < 260; i++)
    dot(
      Math.floor(random() * GRAIN),
      Math.floor(random() * GRAIN),
      random() < 0.5,
      3 + random() * 6,
      4 + Math.floor(random() * 22),
    );
  // pits
  for (let i = 0; i < 34; i++) {
    const [x, y] = [Math.floor(random() * GRAIN), Math.floor(random() * GRAIN)];
    dot(x, y, false, 26);
    dot(x, y + 1, true, 13);
  }
  // scratches: a light line with its shadow
  for (let i = 0; i < 5; i++) {
    let [x, y] = [Math.floor(random() * GRAIN), Math.floor(random() * GRAIN)];
    const slope = 0.25 + random() * 0.6;
    const length = 7 + random() * 13;
    for (let k = 0; k < length; k++) {
      dot(x, y, true, 24);
      dot(x, y + 1, false, 20);
      x += 1;
      if (random() < slope) y += 1;
    }
  }
  return c.toDataURL();
}

/** give the stylesheet its scratches */
export function installScratches(): void {
  document.documentElement.style.setProperty("--scratches", `url(${grain()})`);
}
