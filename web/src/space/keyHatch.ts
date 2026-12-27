import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Light,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * The hatch in the rules wall with its lock and key, in 3D. Shut, it looks exactly like the wall's
 * own (ui/Rules.svelte): it is seen straight from the front, with the eye right before the keyhole.
 * One unit is one of the hatch's own pixels: x right, y up from its top left corner, z out of the wall.
 */
export interface HatchView {
  /** the screen, in CSS px */
  readonly width: number;
  readonly height: number;
  /** where the hatch's corner is on it, and how many px one of its own is */
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}
export interface HatchPose {
  /** 0 to 1: the key into the lock, its half turn, and the door's */
  readonly insert: number;
  readonly turn: number;
  readonly open: number;
}

/** the middle of the lock, as the wall lays it out */
const LOCK_Y = -33;
const LOCK = 34 / 24;
const EYE = 430;
const DOOR = 6;
const FACE = 2.4;
const BLADE = 21;
const BOW = 14;
const THICK = 3;
const OPEN = (118 * Math.PI) / 180;

const mesh = (geometry: Mesh["geometry"], material: Material, x = 0, y = 0, z = 0) => {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** an ordinary flat key: its tip at the origin, the round head out along z, the cuts below */
function buildKey(metal: Material, groove: Material): Group {
  const outline = new Shape();
  const top = 4.5;
  const head = BLADE + 3 + BOW;
  outline.moveTo(0, 0.6);
  outline.lineTo(2.6, top);
  outline.lineTo(BLADE, top);
  outline.lineTo(BLADE, top + 1.4);
  outline.lineTo(BLADE + 3, top + 1.4);
  const neck = Math.asin((top + 1.4) / BOW);
  outline.absarc(head, 0, BOW, Math.PI - neck, -Math.PI + neck, true);
  outline.lineTo(BLADE, -top - 1.4);
  outline.lineTo(BLADE, -top);
  // the cuts
  for (const [z, y] of [
    [18.5, -4.5],
    [17, -2.6],
    [15.6, -2.6],
    [14.4, -3.8],
    [13, -1.9],
    [11.4, -1.9],
    [10.2, -3.4],
    [9, -2.4],
    [7.6, -2.4],
    [6, -4],
    [4.4, -2.9],
    [2.6, -2.9],
  ] as const)
    outline.lineTo(z, y);
  const eye = new Path();
  eye.absarc(head + 6.6, 0, 3.6, 0, Math.PI * 2, false);
  outline.holes.push(eye);
  const key = new Group();
  const bevel = 0.45;
  const body = mesh(
    new ExtrudeGeometry(outline, {
      depth: THICK - bevel * 2,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: 40,
    }),
    metal,
    THICK / 2 - bevel,
  );
  body.rotation.y = -Math.PI / 2;
  key.add(body);
  // a pressed oval on the head, where a maker's name would be
  for (const side of [-1, 1]) {
    const oval = mesh(new CylinderGeometry(4.6, 4.6, 0.12, 32), groove, (side * THICK) / 2, 0, head - 5);
    oval.rotation.z = Math.PI / 2;
    oval.scale.z = 0.55;
    key.add(oval);
  }
  // the grooves along the blade, on both sides
  for (const side of [-1, 1]) {
    key.add(mesh(new BoxGeometry(0.12, 1.5, BLADE - 1), groove, (side * THICK) / 2, 1.9, BLADE / 2 + 2.5));
    key.add(mesh(new BoxGeometry(0.12, 0.8, BLADE - 8), groove, (side * THICK) / 2, -0.7, BLADE / 2 + 5.5));
  }
  return key;
}

/** so many canvas pixels to one of the hatch's */
const K = 10;
type Box = (x: number, y: number, w: number, h: number, fill: string) => void;
function painted(w: number, h: number, draw: (box: Box, g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * K));
  c.height = Math.max(1, Math.round(h * K));
  const g = c.getContext("2d");
  if (g) {
    g.scale(K, K);
    draw((x, y, bw, bh, fill) => {
      g.fillStyle = fill;
      g.fillRect(x, y, bw, bh);
    }, g);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = NearestFilter;
  t.anisotropy = 8;
  return t;
}
/** the wall's own grain over a painted part */
function grain(
  g: CanvasRenderingContext2D,
  noise: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.globalCompositeOperation = "overlay";
  for (let i = 0; i < w; i += 160)
    for (let j = 0; j < h; j += 160) g.drawImage(noise, x + i, y + j, 160, 160);
  g.restore();
}
/** circles of the drawn lock: [x, y, radius, colour] in its 24 px */
function rings(g: CanvasRenderingContext2D, list: readonly (readonly [number, number, number, string])[]) {
  for (const [x, y, r, fill] of list) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }
}

/**
 * What every hatch is drawn with: one renderer, its canvas and the room it mirrors, made once and
 * kept. A new size of the wall needs a new model (its door is painted to measure), but never a new
 * graphics context: a browser allows only so many at once, and dragging the window's edge used them
 * up, after which it took the oldest away (the table's, or the space's). The shaders stay built too.
 */
interface Studio {
  readonly renderer: WebGLRenderer;
  readonly room: Texture;
}
let studio: Studio | null = null;
function enter(): Studio {
  if (studio && !studio.renderer.getContext().isContextLost()) return studio;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  const env = new PMREMGenerator(renderer);
  const room = env.fromScene(new RoomEnvironment(), 0.03).texture;
  env.dispose();
  studio = { renderer, room };
  return studio;
}
/** models no longer shown: let go once the next one is drawn, so the shaders they share stay built */
const retired: Scene[] = [];
function clearOut(): void {
  for (const scene of retired.splice(0))
    scene.traverse((o) => {
      if (o instanceof Light) o.dispose();
      if (!(o instanceof Mesh)) return;
      const { geometry, material } = o as Mesh;
      geometry.dispose();
      for (const m of Array.isArray(material) ? material : [material]) {
        if (m instanceof MeshBasicMaterial) m.map?.dispose();
        m.dispose();
      }
    });
}

/**
 * Does the slow part of the first hatch ahead (its graphics context, the room it mirrors, its
 * shaders, a picture as large as the screen: over half a second) by drawing one that nobody sees.
 */
export function warmHatch(): void {
  if (studio) return;
  const hatch = new KeyHatch(90, 120, new Image());
  const view = { width: innerWidth, height: innerHeight, x: 0, y: 0, scale: 1 };
  hatch.draw(view, { insert: 1, turn: 0, open: 0 });
  hatch.dispose();
}

export class KeyHatch {
  readonly canvas: HTMLCanvasElement;
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera();
  readonly #door = new Group();
  readonly #plug = new Group();
  readonly #key: Group;
  readonly #fading: readonly Material[];
  readonly #front: MeshBasicMaterial;
  readonly #width: number;
  #drawn = false;

  constructor(w: number, h: number, noise: HTMLImageElement) {
    this.#width = w;
    const { renderer, room } = enter();
    this.#renderer = renderer;
    this.canvas = renderer.domElement;
    this.#scene.environment = room;

    const silver = new MeshStandardMaterial({ color: 0xc6c9d4, metalness: 1, roughness: 0.34 });
    const groove = new MeshStandardMaterial({ color: 0x565866, metalness: 1, roughness: 0.5 });
    silver.transparent = groove.transparent = true;
    this.#fading = [silver, groove];
    const steel = new MeshStandardMaterial({ color: 0x8c86a0, metalness: 0.9, roughness: 0.45 });
    const iron = new MeshStandardMaterial({ color: 0x5a5374, metalness: 0.75, roughness: 0.55 });
    const side = new MeshStandardMaterial({ color: 0x2c2545, metalness: 0.3, roughness: 0.8 });

    // the front, stroke for stroke the wall's own hatch
    const door = this.#door;
    this.#front = new MeshBasicMaterial({
      map: painted(w, h, (box, g) => {
        box(0, 0, w, h, "#07050c");
        box(2, 2, w - 4, h - 4, "#262038");
        grain(g, noise, 2, 2, w - 4, h - 4);
        box(w - 4, 2, 2, h - 4, "#120e1b");
        box(2, h - 4, w - 4, 2, "#120e1b");
        box(2, 2, w - 4, 2, "#3d3454");
        box(2, 2, 2, h - 4, "#3d3454");
        g.translate(w / 2 - 17, -LOCK_Y - 17);
        g.scale(LOCK, LOCK);
        rings(g, [
          [12, 12.8, 11.2, "rgb(5 4 10 / 60%)"],
          [12, 12, 11, "#07050c"],
        ]);
      }),
    });
    const front = new Mesh(new PlaneGeometry(w, h), this.#front);
    front.position.set(w / 2, -h / 2, 0.02);
    const shade = new Mesh(new PlaneGeometry(w - 4, h - 4), new ShadowMaterial({ opacity: 0.5 }));
    shade.position.set(w / 2, -h / 2, 0.06);
    shade.receiveShadow = true;
    door.add(mesh(new BoxGeometry(w, h, DOOR), side, w / 2, -h / 2, -DOOR / 2), front, shade);

    // its inside: a pressed panel, a rivet in every corner, and the lock's case with its bolt
    const back = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({
        map: painted(w, h, (box, g) => {
          box(0, 0, w, h, "#07050c");
          box(2, 2, w - 4, h - 4, "#1c1730");
          box(9, 9, w - 18, h - 18, "#0b0812");
          box(11, 11, w - 20, h - 20, "#352c50");
          box(11, 11, w - 22, h - 22, "#211b36");
          grain(g, noise, 2, 2, w - 4, h - 4);
          for (const x of [5, w - 8])
            for (const y of [5, h - 8]) {
              box(x, y, 3, 3, "#07050c");
              box(x, y, 2, 2, "#8c86a0");
            }
        }),
      }),
    );
    back.position.set(w / 2, -h / 2, -DOOR - 0.02);
    back.rotation.y = Math.PI;
    door.add(back);
    const lid = new MeshBasicMaterial({
      map: painted(41, 31, (box) => {
        box(0, 0, 41, 31, "#28223a");
        box(0, 0, 40, 30, "#77708f");
        box(1.2, 1.2, 38.6, 28.6, "#4d4666");
        for (let y = 1.2; y < 29; y += 0.5)
          box(
            1.2,
            y,
            38.6,
            0.5,
            `rgb(${Math.random() > 0.5 ? "255 255 255" : "0 0 0"} / ${String(Math.random() * 8)}%)`,
          );
      }),
    });
    door.add(mesh(new BoxGeometry(46, 36, 13), iron, w / 2, LOCK_Y - 1, -DOOR - 6.5));
    door.add(mesh(new BoxGeometry(41, 31, 1.6), lid, w / 2, LOCK_Y - 1, -DOOR - 13.8));
    door.add(mesh(new BoxGeometry(w / 2 - 25, 8, 5), steel, w * 0.75 + 10.5, LOCK_Y - 1, -DOOR - 4));
    for (const x of [-16, 16])
      for (const y of [-11, 11]) {
        const screw = mesh(new CylinderGeometry(2.2, 2.6, 1.6, 12), steel);
        screw.position.set(w / 2 + x, LOCK_Y - 1 + y, -DOOR - 15.2);
        screw.rotation.x = Math.PI / 2;
        door.add(screw);
      }

    // the lock as it is drawn, on a disc that stands out a little; its middle turns
    const lock = new Group();
    lock.position.set(w / 2, LOCK_Y, 0);
    const disc = (radius: number, z: number, map: CanvasTexture) => {
      const face = new Mesh(new CircleGeometry(radius, 48), new MeshBasicMaterial({ map }));
      face.position.z = z;
      return face;
    };
    const barrel = mesh(new CylinderGeometry(10 * LOCK, 10 * LOCK, FACE, 40), steel, 0, 0, FACE / 2);
    barrel.rotation.x = Math.PI / 2;
    const inLock = (radius: number, list: Parameters<typeof rings>[1], more?: (box: Box) => void) =>
      painted(radius * 2, radius * 2, (box, g) => {
        g.translate(radius, radius);
        g.scale(LOCK, LOCK);
        g.translate(-12, -12);
        rings(g, list);
        more?.(box);
      });
    lock.add(
      barrel,
      disc(
        10 * LOCK,
        FACE + 0.03,
        inLock(10 * LOCK, [
          [12, 12, 10, "#4a4556"],
          [11.3, 11.3, 9, "#c9c3d4"],
          [12, 12, 8.6, "#8c86a0"],
          [12, 12, 6.4, "#2a2433"],
          [12.6, 12.6, 5.8, "#4a4556"],
        ]),
      ),
      this.#plug,
    );
    this.#plug.add(
      disc(
        5.6 * LOCK,
        FACE + 0.08,
        inLock(
          5.6 * LOCK,
          [
            [12, 12, 5.6, "#5d5675"],
            [12, 10, 2, "#07050c"],
          ],
          (box) => {
            box(11, 10, 2, 6, "#07050c");
            box(13, 10, 1, 6, "#2a2433");
          },
        ),
      ),
    );
    door.add(lock);
    this.#key = buildKey(silver, groove);
    this.#plug.add(this.#key);
    this.#scene.add(door);

    // the hinges stay on the wall
    const hinge = new MeshBasicMaterial({
      map: painted(6, 16, (box) => {
        box(0, 0, 6, 16, "#07050c");
        box(2, 2, 4, 12, "#8c86a0");
        box(2, 12, 4, 2, "#4a4556");
        box(2, 2, 1, 12, "#c9c3d4");
      }),
    });
    for (const y of [12, h - 28]) {
      const plate = new Mesh(new PlaneGeometry(6, 16), hinge);
      plate.position.set(-1, -y - 8, 0.2);
      this.#scene.add(plate);
    }
    // the wall itself is the page's: here it only hides what is behind it
    const wall = new Shape();
    wall.moveTo(-900, 900).lineTo(900, 900).lineTo(900, -900).lineTo(-900, -900);
    const gap = new Path();
    gap.moveTo(0, 0).lineTo(w, 0).lineTo(w, -h).lineTo(0, -h);
    wall.holes.push(gap);
    const hider = new Mesh(new ShapeGeometry(wall), new MeshBasicMaterial({ colorWrite: false }));
    hider.position.z = -0.1;
    hider.renderOrder = -1;
    this.#scene.add(hider);

    const sun = new DirectionalLight(0xffffff, 1.1);
    sun.position.set(w / 2 - 90, 130, 330);
    sun.target.position.set(w / 2, LOCK_Y, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.2;
    Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 20, far: 700 });
    this.#scene.add(sun, sun.target);
  }

  draw(view: HatchView, pose: HatchPose): void {
    const { width, height, scale } = view;
    const r = this.#renderer;
    // (a new size makes a new picture to draw on, which holds everything up: only when it is one)
    const sharp = devicePixelRatio;
    const { canvas } = this;
    if (canvas.width !== Math.floor(width * sharp) || canvas.height !== Math.floor(height * sharp)) {
      r.setPixelRatio(sharp);
      r.setSize(width, height, false);
    }
    canvas.style.width = `${String(width)}px`;
    canvas.style.height = `${String(height)}px`;

    // the eye is right before the keyhole, wherever that is on the screen
    const c = this.#camera;
    const [ex, ey] = [this.#width / 2, LOCK_Y];
    c.position.set(ex, ey, EYE);
    const near = EYE * 0.1;
    const at = near / EYE;
    c.projectionMatrix.makePerspective(
      (-view.x / scale - ex) * at,
      ((width - view.x) / scale - ex) * at,
      (view.y / scale - ey) * at,
      ((view.y - height) / scale - ey) * at,
      near,
      EYE * 2,
      c.coordinateSystem,
    );
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    this.#door.rotation.y = -pose.open * OPEN;
    this.#front.color.setScalar(0.62 + 0.38 * Math.max(0, Math.cos(pose.open * OPEN)));
    this.#plug.rotation.z = -pose.turn * Math.PI;
    // out of nowhere: it fades in on its way into the keyhole
    const k = this.#key;
    // (there in the first picture, drawn ahead behind the shut hatch: or its shaders would be thrown away with
    // the model before this one, and built anew at the click)
    k.visible = pose.insert > 0 || !this.#drawn;
    this.#drawn = true;
    k.position.z = FACE + 0.4 - BLADE + (1 - pose.insert) * (BLADE + 8);
    for (const m of this.#fading) m.opacity = Math.min(1, pose.insert * 1.8);
    r.render(this.#scene, c);
    clearOut();
  }

  dispose(): void {
    retired.push(this.#scene);
  }
}
