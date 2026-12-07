import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  NoColorSpace,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Texture,
} from "three";

/**
 * Melted clocks drifting in space: real meshes (a clock face sagging and dripping like soft wax),
 * so they turn, tumble and pass by in true perspective. Faint and violet like the painting.
 */
const NUMERALS = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

function faceTexture(): Texture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("no 2d context");
  const c = size / 2;
  // the case
  g.fillStyle = "#1c1a48";
  g.beginPath();
  g.arc(c, c, c - 4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#5c58c4";
  g.lineWidth = 10;
  g.stroke();
  // the dial
  const dial = g.createRadialGradient(c * 0.8, c * 0.75, 10, c, c, c * 0.9);
  dial.addColorStop(0, "#2e2a7a");
  dial.addColorStop(1, "#110f34");
  g.fillStyle = dial;
  g.beginPath();
  g.arc(c, c, c * 0.88, 0, Math.PI * 2);
  g.fill();
  // ticks and numerals
  g.strokeStyle = "#a4a6f0";
  g.fillStyle = "#a4a6f0";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const long = i % 5 === 0;
    g.lineWidth = long ? 5 : 2;
    g.beginPath();
    g.moveTo(c + Math.sin(a) * c * 0.84, c - Math.cos(a) * c * 0.84);
    g.lineTo(c + Math.sin(a) * c * (long ? 0.76 : 0.8), c - Math.cos(a) * c * (long ? 0.76 : 0.8));
    g.stroke();
  }
  g.font = `bold ${String(size * 0.085)}px "Source Serif 4", Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  NUMERALS.forEach((numeral, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.save();
    g.translate(c + Math.sin(a) * c * 0.62, c - Math.cos(a) * c * 0.62);
    g.rotate(a);
    g.fillText(numeral, 0, 0);
    g.restore();
  });
  // hands
  g.lineCap = "round";
  for (const [angle, length, width] of [
    [2.1, 0.42, 9],
    [5.6, 0.62, 6],
  ] as const) {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(c, c);
    g.lineTo(c + Math.sin(angle) * c * length, c - Math.cos(angle) * c * length);
    g.stroke();
  }
  g.beginPath();
  g.arc(c, c, 10, 0, Math.PI * 2);
  g.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** a face sagging like soft wax: the lower part stretches down, one side drips further */
function meltedGeometry(drip: number, sag: number): PlaneGeometry {
  const geometry = new PlaneGeometry(1, 1, 36, 48);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const below = Math.max(0, 0.15 - y) / 0.65; // 0 at the top, 1 at the bottom
    const melt = below * below;
    const dripping = Math.exp(-(((x - drip) / 0.16) ** 2));
    const ny = y - melt * sag * (0.5 + 1.3 * dripping);
    const nx = x * (1 + melt * 0.25) + melt * 0.08 * Math.sin(y * 9);
    // draped over an edge: the melted part curls away
    const nz = -melt * 0.22 + 0.05 * Math.sin(x * 3 + y * 2);
    position.setXYZ(i, nx, ny, nz);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export interface Clock {
  readonly mesh: Mesh;
  /** sway frequencies (x, y) and how fast it turns round its face (z) */
  readonly spin: Vector3;
  readonly roll: number;
}

export function makeClocks(
  count = 5,
  seed = 11,
): { group: Group; clocks: Clock[]; material: ShaderMaterial } {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { uMap: { value: faceTexture() }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDist;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vDist = length(view.xyz);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uFade;
      varying vec2 vUv;
      varying float vDist;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec2 p = vUv - 0.5;
        if (length(p) > 0.5) discard;
        vec3 col = texture2D(uMap, vUv).rgb;
        // lit from the nebula: a cool sheen where the wax faces the light, rim glow at the edge
        float facing = abs(dot(normalize(vNormal), vView));
        float rim = smoothstep(0.42, 0.5, length(p));
        col = col * (0.55 + 0.45 * facing) + rim * vec3(0.08, 0.08, 0.3);
        float far = 1.0 - smoothstep(160.0, 420.0, vDist);
        // translucent: the nebula shows through, so they melt into the sky
        gl_FragColor = vec4(col * 0.85, (0.5 + 0.2 * rim) * far * uFade);
      }
    `,
  });
  const group = new Group();
  const clocks: Clock[] = [];
  for (let i = 0; i < count; i++) {
    const mesh = new Mesh(meltedGeometry(random() - 0.5, 0.22 + random() * 0.3), material);
    // spread around the sky, well clear of the camera
    // spread across the view ahead (the ship looks down -z), at different depths; the nearest
    // first, then further and further off; kept clear of the black hole (lower left)
    let a = 0;
    let up = 0;
    for (let tries = 0; tries < 20; tries++) {
      a = -0.8 + (1.6 * (i + 0.2 + random() * 0.6)) / count;
      up = -0.22 + random() * 0.5;
      const nearHole = Math.hypot(a - 0.44, up + 0.18) < 0.3;
      if (!nearHole) break;
    }
    const dist = i === 0 ? 110 + random() * 40 : 170 + random() ** 1.2 * 380;
    const dir = { x: -Math.sin(a), y: up, z: -Math.cos(a) };
    const len = Math.hypot(dir.x, dir.y, dir.z);
    mesh.position.set((dir.x / len) * dist, (dir.y / len) * dist, (dir.z / len) * dist);
    // further ones are made a little bigger, but still look smaller
    mesh.scale.setScalar(20 + random() * 10 + dist * 0.04);
    mesh.rotation.set(random() * 0.8 - 0.4, random() * Math.PI * 2, random() * 0.9 - 0.45);
    group.add(mesh);
    clocks.push({
      mesh,
      spin: new Vector3(0.1 + random() * 0.15, 0.08 + random() * 0.12, (random() - 0.5) * 0.08),
      roll: random() * Math.PI * 2,
    });
  }
  return { group, clocks, material };
}
