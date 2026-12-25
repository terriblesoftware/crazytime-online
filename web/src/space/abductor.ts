import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
} from "three";
import { SAUCER_RADIUS } from "$space/ships/kit";
import { makeClassic } from "$space/ships/saucers";

/**
 * The saucer that abducts you: the classic blue one, with its tractor beam, a cone of light from
 * the drive full of rising motes.
 */
/** where the beam comes out, in the saucer's own units (y down from the disc's middle) */
export const EMITTER_Y = -0.225 * SAUCER_RADIUS;
const BEAM_LENGTH = 70;

export interface Abductor {
  readonly group: Group;
  readonly materials: ShaderMaterial[];
  /** 0..1: the beam's strength */
  setBeam(strength: number): void;
  /** turn its hull and its drive, for time `t` in seconds */
  readonly update: (t: number) => void;
}

export function makeAbductor(): Abductor {
  const group = new Group();
  const saucer = makeClassic();
  group.add(saucer.group);

  // the tractor beam: a cone from the emitter, downwards
  const beamMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAngle;
      void main() {
        vAlong = 0.5 - position.y / ${BEAM_LENGTH.toFixed(1)}; // 0 at the emitter, 1 at the far end
        vAngle = atan(position.z, position.x);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBeam;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAngle;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
        float body = 0.06 + 0.94 * pow(edge, 2.5);
        // rings of light travelling up the beam, and soft vertical rays
        float rings = 0.75 + 0.25 * sin(vAlong * 60.0 + uTime * 9.0);
        float rays = 0.8 + 0.2 * sin(vAngle * 11.0 + uTime * 0.7) * sin(vAngle * 5.0 - uTime * 0.4);
        float fall = pow(1.0 - vAlong, 1.4);
        vec3 col = mix(vec3(0.35, 0.6, 1.0), vec3(0.85, 0.97, 1.0), fall);
        gl_FragColor = vec4(col * body * rings * rays * fall * uBeam * 0.4, 1.0);
      }
    `,
  });
  const beam = new Mesh(
    new CylinderGeometry(SAUCER_RADIUS * 0.17, 30, BEAM_LENGTH, 64, 1, true),
    beamMaterial,
  );
  beam.position.y = EMITTER_Y - BEAM_LENGTH / 2;
  group.add(beam);

  // motes drifting up the beam
  const count = 500;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set([Math.random(), Math.random(), Math.random()], i * 3);
  const motesGeometry = new BufferGeometry();
  motesGeometry.setAttribute("position", new BufferAttribute(seeds, 3));
  const motesMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vA;
      void main() {
        // position.xyz are seeds: height along the beam, angle, distance from its axis
        float along = fract(position.x - uTime * (0.08 + position.z * 0.1));
        float radius = mix(${(SAUCER_RADIUS * 0.17).toFixed(2)}, 30.0, along) * sqrt(position.z) * 0.95;
        float a = position.y * 6.2832 + uTime * 0.3;
        vec3 p = vec3(cos(a) * radius, ${EMITTER_Y.toFixed(2)} - along * ${BEAM_LENGTH.toFixed(1)}, sin(a) * radius);
        vA = sin(along * 3.14159);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = (length(view.xyz) < 25.0 ? 2.0 : 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      varying float vA;
      void main() {
        gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * vA * uBeam, 1.0);
      }
    `,
  });
  const motes = new Points(motesGeometry, motesMaterial);
  motes.frustumCulled = false;
  group.add(motes);

  // the lens flares up while the beam is on
  const flareMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      varying vec2 vUv;
      void main() {
        float lens = max(0.0, 1.0 - length(vUv - 0.5) * 2.0);
        gl_FragColor = vec4(vec3(0.6, 0.88, 1.0) * lens * lens * uBeam * 0.22, 1.0);
      }
    `,
  });
  const flare = new Mesh(new CircleGeometry(SAUCER_RADIUS * 0.42, 40), flareMaterial);
  flare.rotation.x = Math.PI / 2;
  flare.position.y = EMITTER_Y - 0.1;
  group.add(flare);

  const parts = [beam, motes, flare];
  // light in front of the hull and its own glow, which are 1 and 2 (space/ships/kit)
  for (const part of parts) part.renderOrder = 3;
  const materials = [beamMaterial, motesMaterial, flareMaterial];
  return {
    group,
    materials,
    update: saucer.update,
    setBeam(strength) {
      for (const m of materials) {
        const u = m.uniforms.uBeam;
        if (u) u.value = strength;
      }
      for (const part of parts) part.visible = strength > 0;
    },
  };
}
