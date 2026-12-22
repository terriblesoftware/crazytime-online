import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping } from "three";

/**
 * GLSL: the gas at `uv`, as blurred as `cover` asks (how much of the texture one pixel covers).
 * The shaders work that out themselves: left to the GPU, it draws a seam where an angle wraps round.
 */
export const GAS = /* glsl */ `
  uniform sampler2D uGas;
  vec4 gasAt(vec2 uv, float cover) {
    return textureLod(uGas, uv, log2(max(cover * 90.0, 1.0)));
  }
`;

let gasTexture: DataTexture | undefined;
/** tiling streaky noise, made once: moving gas is then two texture lookups instead of ten noises */
export function gas(): DataTexture {
  if (gasTexture) return gasTexture;
  const W = 256;
  const H = 64;
  let s = 11;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const layer = (cx: number, cy: number) => {
    const g = Array.from({ length: cx * cy }, random);
    return (x: number, y: number) => {
      const fx = (x / W) * cx;
      const fy = (y / H) * cy;
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
      const sm = (v: number) => v * v * (3 - 2 * v);
      const [ax, ay] = [sm(fx - ix), sm(fy - iy)];
      const at = (a: number, b: number) => g[(b % cy) * cx + (a % cx)] ?? 0;
      return (
        (at(ix, iy) * (1 - ax) + at(ix + 1, iy) * ax) * (1 - ay) +
        (at(ix, iy + 1) * (1 - ax) + at(ix + 1, iy + 1) * ax) * ay
      );
    };
  };
  const [a, b, c, d] = [layer(6, 8), layer(14, 20), layer(30, 40), layer(5, 60)];
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = a(x, y) * 0.45 + b(x, y) * 0.35 + c(x, y) * 0.2;
      data.set([v * 255, d(x, y) * 255, b(x, y) * 255, 255], (y * W + x) * 4);
    }
  gasTexture = new DataTexture(data, W, H, RGBAFormat);
  gasTexture.wrapS = gasTexture.wrapT = RepeatWrapping;
  gasTexture.minFilter = LinearMipmapLinearFilter;
  gasTexture.generateMipmaps = true;
  gasTexture.magFilter = LinearFilter;
  gasTexture.needsUpdate = true;
  return gasTexture;
}
