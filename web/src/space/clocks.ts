import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  type PerspectiveCamera,
  type Texture,
} from "three";

/**
 * The melted clock of the start screen: one pocket watch (silver case, winding crown and bow, a
 * pale dial with Roman numerals) hanging about the CHAOZ TIME logo. It wanders slowly round the
 * logo and keeps melting: its lower half sags and drips, the drip slides from side to side, and the
 * whole face wobbles like soft wax. Placed relative to the camera, so it stays with the logo.
 */
const NUMERALS = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

/**
 * The watch, painted on a 2D canvas and handed to WebGL as plain RGBA bytes: uploading the canvas
 * itself swaps red and blue on some drivers (the clock came out pink).
 */
function watchTexture(): Texture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no 2d context");
  const cx = size / 2;
  const cy = size * 0.56;
  const r = size * 0.4;
  // the bow (ring) and crown on top
  g.strokeStyle = "#b9b5d2";
  g.lineWidth = size * 0.022;
  g.beginPath();
  g.ellipse(cx, cy - r - size * 0.085, size * 0.05, size * 0.04, 0, 0, Math.PI * 2);
  g.stroke();
  const crown = g.createLinearGradient(cx - 20, 0, cx + 20, 0);
  crown.addColorStop(0, "#6f6a8e");
  crown.addColorStop(0.5, "#e2def2");
  crown.addColorStop(1, "#6f6a8e");
  g.fillStyle = crown;
  g.fillRect(cx - size * 0.035, cy - r - size * 0.055, size * 0.07, size * 0.06);
  // the silver case
  const ring = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, "#f1eefb");
  ring.addColorStop(0.45, "#a7a2c4");
  ring.addColorStop(1, "#57537a");
  g.fillStyle = ring;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // the dial
  const dial = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 0.9);
  dial.addColorStop(0, "#e6e2f4");
  dial.addColorStop(1, "#a59ec8");
  g.fillStyle = dial;
  g.beginPath();
  g.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#3b3560";
  g.lineWidth = 3;
  g.stroke();
  // ticks, numerals, hands
  g.strokeStyle = "#1d1834";
  g.fillStyle = "#1d1834";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const long = i % 5 === 0;
    g.lineWidth = long ? 4 : 1.5;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * r * 0.82, cy - Math.cos(a) * r * 0.82);
    g.lineTo(cx + Math.sin(a) * r * (long ? 0.74 : 0.78), cy - Math.cos(a) * r * (long ? 0.74 : 0.78));
    g.stroke();
  }
  g.font = `bold ${String(size * 0.068)}px "Source Serif 4", Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  NUMERALS.forEach((numeral, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.save();
    g.translate(cx + Math.sin(a) * r * 0.62, cy - Math.cos(a) * r * 0.62);
    g.rotate(a);
    g.fillText(numeral, 0, 0);
    g.restore();
  });
  g.lineCap = "round";
  for (const [angle, length, width] of [
    [2.1, 0.4, 8],
    [5.6, 0.6, 5],
  ] as const) {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(angle) * r * length, cy - Math.cos(angle) * r * length);
    g.stroke();
  }
  g.beginPath();
  g.arc(cx, cy, 9, 0, Math.PI * 2);
  g.fill();

  // rows bottom-up, as WebGL expects with flipY off
  const pixels = g.getImageData(0, 0, size, size).data;
  const flipped = new Uint8Array(pixels.length);
  const row = size * 4;
  for (let y = 0; y < size; y++) flipped.set(pixels.subarray(y * row, (y + 1) * row), (size - 1 - y) * row);
  const texture = new DataTexture(flipped, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = NoColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export interface LogoClock {
  readonly mesh: Mesh;
  readonly material: ShaderMaterial;
  /** place it round the logo for engine time `t` (s) */
  update(t: number, camera: PerspectiveCamera): void;
}

export function makeLogoClock(): LogoClock {
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uMap: { value: watchTexture() }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec3 p = position;
        float x = p.x;
        float y = p.y;
        // the lower half sags and drips; how far, and where the drip runs, keep changing
        float sag = 0.42 + 0.22 * sin(uTime * 0.11) + 0.08 * sin(uTime * 0.27 + 1.3);
        float drip = 0.32 * sin(uTime * 0.07 + 1.0);
        float below = max(0.0, 0.12 - y) / 0.62;
        float melt = below * below;
        float dripping = exp(-pow((x - drip) / 0.16, 2.0));
        p.y = y - melt * sag * (0.45 + 1.5 * dripping);
        p.x = x * (1.0 + melt * 0.3) + melt * 0.1 * sin(y * 9.0 + uTime * 0.3);
        // the whole face wobbles like soft wax
        p.x += 0.022 * sin(y * 5.0 + uTime * 0.5);
        p.y += 0.018 * sin(x * 4.0 + uTime * 0.43);
        p.z = -melt * 0.28 + 0.05 * sin(x * 3.0 + y * 2.0 + uTime * 0.2);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vView = view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vView;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.5) discard;
        // lit by the nebula from above, from the bending surface's own slope
        vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
        float lit = 0.55 + 0.45 * abs(dot(n, normalize(vec3(-0.3, 0.8, 0.5))));
        vec3 col = tex.rgb * vec3(0.78, 0.74, 1.0) * lit * 0.62;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1, 48, 48), material);
  mesh.frustumCulled = false;
  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  return {
    mesh,
    material,
    update(t, camera) {
      const distance = 70;
      const tanH = Math.tan(((camera.fov / 2) * Math.PI) / 180);
      // where on screen (NDC): roaming slowly round the logo, top middle
      const sx = 0.2 * Math.sin(t * 0.031) + 0.12 * Math.sin(t * 0.047 + 1);
      const sy = 0.32 + 0.1 * Math.sin(t * 0.037 + 2) + 0.05 * Math.sin(t * 0.061);
      camera.getWorldDirection(forward);
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mesh.position
        .copy(camera.position)
        .addScaledVector(forward, distance)
        .addScaledVector(right, sx * tanH * camera.aspect * distance)
        .addScaledVector(up, sy * tanH * distance);
      mesh.quaternion.copy(camera.quaternion);
      mesh.rotateZ(Math.sin(t * 0.05) * 0.45);
      mesh.rotateX(Math.sin(t * 0.07 + 1) * 0.25);
      mesh.rotateY(Math.sin(t * 0.06 + 2) * 0.3);
      mesh.scale.setScalar(0.4 * 2 * tanH * distance);
    },
  };
}
