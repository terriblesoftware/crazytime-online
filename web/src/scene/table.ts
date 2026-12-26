import { SHORTEST_FRAME_MS } from "$lib/frames";
import { tableRoom, type TableRoom } from "$lib/tableRoom";
import { t } from "$i18n/en";
import {
  Application,
  CanvasTextMetrics,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  WebGLRenderer,
} from "pixi.js";
import type { Card } from "$protocol/generated/Card";
import type { HitType } from "$protocol/generated/HitType";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import type { Cue } from "$director/cues";
import { type LobbyModel } from "$model/model";
import { tableSeats, type TableSeat } from "$model/seats";
import { BUBBLE_MS, REVEAL_MS, bubbleFor } from "$director/presentation";
import { drawCardBack, drawCardFace } from "$theme/art/cards";
import {
  CARD_CORNER,
  SCAN_PX,
  cardArtName,
  drawScannedExtra,
  drawScannedFace,
  onCardArt,
  preloadCardArt,
} from "$theme/art/scans";
import {
  DEFAULT_SKIN,
  HAND_H,
  HAND_TIP_Y,
  HAND_W,
  handAxisX,
  handCanvas,
  skinKey,
  type HandKind,
} from "$theme/art/hands";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { drawFelt } from "$theme/art/felt";
import { paintRail } from "$theme/art/rail";
import { PORTAL_H, PORTAL_W, paintPortal } from "$theme/art/portal";
import { PALETTE } from "$theme/palette";
import {
  bubbleAnchor,
  geometry,
  polar,
  polygon,
  seatAngle,
  seatRotation,
  type Geometry,
  type Point,
  EDGE_STEP,
  pileDepth,
} from "$scene/geometry";
import { Tweens, ease } from "$scene/tween";
import { TEXTURE_CANVAS } from "$theme/art/canvas";

export interface TableHooks {
  /** your own hidden pile was clicked */
  ownPile(): void;
  /** a sound the scene wants at an exact animation moment */
  sound?(name: "shuffle"): void;
  /** the pointer entered/left the centre target */
  targetHover(over: boolean): void;
}

/** a seat as the table draws it (model/seats: shared with the minimal look's table) */
type SeatView = TableSeat;

/** how many cards fly at most when cards go to the pool (the animation, not the count) */
const FLYING_CARDS = 6;
/** easier to read (ui/reading): all larger, and in plain letters */
export interface Reading {
  readonly big: boolean;
  readonly plain: boolean;
}
/** what the table's words are set in (theme/global.css) */
const FONTS = {
  pixel: { name: "Silkscreen", said: "VT323" },
  plain: { name: "Plain Pix", said: "Plain Term" },
} as const;
/** a card held up to read (revealed, or lifted off its pile): its size, in table units */
const READING_SIZE = 24;

/** how long the table waits for its fonts and card pictures before it comes up without them */
const ASSETS_WAIT_MS = 800;

/** the browser took the graphics context away (it gives it back later, or not at all) */
const contextLost = (app: Application): boolean =>
  app.renderer instanceof WebGLRenderer && app.renderer.context.isLost;

/** empties a layer, freeing what was drawn on it */
function clear(layer: Container): void {
  for (const child of layer.removeChildren()) child.destroy({ children: true });
}

/** points evenly spaced around a card's rounded outline (centred on 0, 0), clockwise from the top */
function cardOutline(size: number, corner: number, steps = 240): Point[] {
  const h = size / 2;
  const straight = size - 2 * corner;
  const arc = (Math.PI / 2) * corner;
  const perimeter = 4 * straight + 4 * arc;
  // the four corner centres, with each corner's starting angle, going clockwise from the top left
  const corners: [number, number, number][] = [
    [h - corner, -h + corner, -Math.PI / 2],
    [h - corner, h - corner, 0],
    [-h + corner, h - corner, Math.PI / 2],
    [-h + corner, -h + corner, Math.PI],
  ];
  const at = (d: number): Point => {
    let rest = d % perimeter;
    for (let side = 0; side < 4; side++) {
      const [cx, cy, start] = corners[side] ?? [0, 0, 0];
      const [px, py] = corners[(side + 3) % 4] ?? [0, 0, 0];
      // the straight run into this corner, from the previous corner's end
      if (rest <= straight) {
        const t = rest / straight;
        const sx = px + corner * Math.cos(start);
        const sy = py + corner * Math.sin(start);
        const ex = cx + corner * Math.cos(start);
        const ey = cy + corner * Math.sin(start);
        return { x: sx + (ex - sx) * t, y: sy + (ey - sy) * t };
      }
      rest -= straight;
      if (rest <= arc) {
        const a = start + rest / corner;
        return { x: cx + corner * Math.cos(a), y: cy + corner * Math.sin(a) };
      }
      rest -= arc;
    }
    return { x: -h + corner, y: -h };
  };
  return Array.from({ length: steps }, (_, i) => at((i / steps) * perimeter));
}

/**
 * The game table: space backdrop, N-gon table, piles, centre target, card pool, portal clock and
 * every table animation. Reads the model for steady state and plays director cues on top.
 */
/** a thing on the table: its middle, its size, how far it is turned (rad) and its corners */
export interface Spot {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly turn: number;
  readonly round: number;
}

/** where the portal clock's hands rest with animations off: ten past ten */
const STILL_AT = 10 * 360 + 60;

export class TableScene {
  readonly #app: Application;
  readonly #hooks: TableHooks;
  readonly #tweens = new Tweens();
  readonly #textures = new Map<string, Texture>();

  /** everything in table units (0..100) */
  readonly #world = new Container();
  /** the rail's shadow on the cloth */
  readonly #felt = new Graphics();
  readonly #cloth = new Sprite();
  readonly #rail = new Sprite();
  readonly #clothMask = new Graphics();
  readonly #piles = new Container();
  /** the pulsing frame around the round starter's pile, while there is one */
  #glow: Graphics | null = null;
  #glowClock = 0;
  /** the stop card in the middle: art (if loaded) over a drawn frame */
  readonly #target = new Container();
  readonly #targetShape = new Graphics();
  readonly #pool = new Container();
  readonly #hits = new Container();
  readonly #fx = new Container();
  /** cards lying on the table during the round end: below the hands, like real cards would be */
  readonly #tableFx = new Container();
  /** screen-space layer for crisp text and the portal */
  readonly #overlay = new Container();
  readonly #bubbles = new Container();
  readonly #portal: Sprite;
  readonly #portalCanvas = document.createElement("canvas");

  #frames = 0;
  #size = 0;
  /** the room it is in: the square lies in the middle of the canvas, which fills all of it */
  #room: TableRoom = tableRoom(0, 0);
  #seats: SeatView[] = [];
  #geometry: Geometry = geometry(3);
  #lobby: LobbyModel | null = null;
  /** seats whose revealed top card is in flight (hidden on the pile until it lands) */
  #inFlight = new Map<PlayerId, () => void>();
  /** a revealed card lifted up to read while hovered (whose, the sprite, and how to put it back) */
  #peek: { player: PlayerId; card: Card; sprite: Sprite; done: boolean } | null = null;
  /** where the pointer is over the table (client px), or null when it is off it */
  #pointer: { x: number; y: number } | null = null;
  /** cards gathered in the middle after a round, waiting to be handed out */
  #gathered: Sprite[] = [];
  /** each player's hand(s) on the stop card this round, and where their fingertips landed */
  readonly #hitHands = new Map<PlayerId, { tip: Point; sprites: Sprite[] }>();
  /** which gathering-up is going on: a later one, a new round or a reset calls the last one off */
  #gathering = 0;
  /** the last round's cards still lie on the table (not yet handed out) */
  #uncollected = false;
  /** the match is won, and its last cards are still there while the winner says so */
  #won = false;
  /** resolves once the round's cards have gathered in the middle */
  #gatherReady: Promise<void> = Promise.resolve();
  #still = false;
  #reading: Reading = { big: false, plain: false };
  #portalAngle = 0;
  #portalSwirl = 0;
  #portalTime = 0;
  /** the urgency it was last painted for with animations off */
  #portalStill: number | null = null;
  /** ms since the clock was last painted */
  #portalWait = 0;
  /** dev only: a fixed urgency to preview the melt */
  #urgencyPreview: number | null = null;
  #urgency = 0;
  /** cards drawn without their picture: how to paint it over them (false: still not here) */
  readonly #standIns = new Map<string, () => boolean>();
  #ownPileBounds: { x: number; y: number; w: number; h: number } | null = null;

  private constructor(app: Application, hooks: TableHooks) {
    this.#app = app;
    this.#hooks = hooks;
    this.#portalCanvas.width = PORTAL_W;
    this.#portalCanvas.height = PORTAL_H;
    this.#portal = new Sprite(this.#pixelTexture("portal", () => this.#portalCanvas));
    // the moving space backdrop is a separate layer behind this transparent canvas (SpaceBackdrop)
    app.stage.addChild(this.#world, this.#overlay);
    this.#cloth.texture = this.#pixelTexture("felt", () => drawFelt());
    this.#cloth.mask = this.#clothMask;
    this.#world.addChild(
      this.#clothMask,
      this.#cloth,
      this.#felt,
      this.#rail,
      this.#piles,
      this.#target,
      this.#pool,
      this.#tableFx,
      this.#hits,
      this.#fx,
    );
    this.#overlay.addChild(this.#portal, this.#bubbles);
    this.#target.addChild(this.#targetShape);
    this.#addStopCard();
    this.#target.eventMode = "static";
    this.#target.cursor = "pointer";
    this.#target.on("pointerover", () => {
      this.#hooks.targetHover(true);
    });
    this.#target.on("pointerout", () => {
      this.#hooks.targetHover(false);
    });
    app.ticker.add((ticker) => {
      this.#frames++;
      this.#tweens.tick(ticker.deltaMS);
      this.#drawPortal(ticker.deltaMS);
      if (this.#glow && !this.#glow.destroyed && !this.#still) {
        this.#glowClock += ticker.deltaMS;
        this.#glow.alpha = 0.6 + 0.4 * Math.sin(this.#glowClock / 260);
      }
    });
    if (import.meta.env.DEV) {
      (globalThis as unknown as { __table: unknown }).__table = {
        frames: () => this.#frames,
        tweens: () => this.#tweens.active,
        started: () => app.ticker.started,
        /** draw now (its picture can only be read right after) */
        render: () => app.render(),
        /** preview the portal at a fixed urgency (null = follow the game again) */
        urgency: (u: number | null) => (this.#urgencyPreview = u),
        /** where a seat's revealed pile is on screen (client px), and whether a card is lifted */
        revealedAt: (player: PlayerId) => {
          const p = this.#revealedPoint(this.#seatIndex(player));
          const rect = this.#app.canvas.getBoundingClientRect();
          // table units to client px (the page may be zoomed: the canvas shows bigger than its size)
          const zoom = this.#zoom(rect);
          const k = (this.#size / 100) * zoom;
          return {
            x: rect.left + this.#room.left * zoom + p.x * k,
            y: rect.top + this.#room.top * zoom + p.y * k,
          };
        },
        lifted: () => this.#peek?.player ?? null,
        holding: (player: PlayerId) => this.#overRevealedPile(player),
        /** speech bubbles on the table right now */
        bubbles: () => this.#bubbles.children.length,
        /** preview a speech bubble */
        say: (player: PlayerId, text: string, phrase: boolean) => {
          this.#bubble(player, text, phrase);
        },
        revealing: () => [...this.#inFlight.keys()],
      };
    }
  }

  /** a table application set up ahead of time (warmUp), handed to the next create() */
  static #spare: Promise<Application> | null = null;

  /**
   * The table's fonts and card pictures: settles when all are here, and never fails (a font that
   * does not load leaves its fallback, a picture the drawn art).
   */
  static #assets(): Promise<unknown> {
    return Promise.all([TableScene.#fonts(), preloadCardArt()]);
  }

  static async #fonts(): Promise<void> {
    const faces = ["30px VT323", "14px Silkscreen", "16px 'Pixelify Sans'", "700 16px 'Pixelify Sans'"];
    await Promise.allSettled(faces.map((font) => document.fonts.load(font)));
  }

  static async #newApp(): Promise<Application> {
    // usually they are here in a moment and the table starts out complete; if not (a slow or broken
    // connection), it comes up without them, and they are drawn in as they arrive
    await Promise.race([TableScene.#assets(), new Promise((resolve) => setTimeout(resolve, ASSETS_WAIT_MS))]);
    const app = new Application();
    await app.init({
      width: 1,
      height: 1,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
    });
    // draw a shape, a text and a sprite once, so the renderer compiles its shaders and builds
    // its pipes now rather than on the table's first frame
    const warm = new Container();
    warm.addChild(new Graphics().rect(0, 0, 1, 1).fill(0xffffff));
    warm.addChild(new Text({ text: "0", style: { fontFamily: "VT323", fontSize: 8 } }));
    warm.addChild(new Sprite(Texture.WHITE));
    app.stage.addChild(warm);
    app.render();
    app.stage.removeChild(warm);
    warm.destroy({ children: true });
    return app;
  }

  /**
   * Do the slow first-time work ahead of time (fonts, card art, Pixi's renderer: its modules, its
   * WebGL context, its shaders: about a quarter of a second), so the table appears without a
   * stall. The application is kept and used by the next table.
   */
  static async warmUp(): Promise<void> {
    const spare = (TableScene.#spare ??= TableScene.#newApp());
    try {
      await spare;
    } catch {
      // not kept: the table tries again itself when it is needed
      if (TableScene.#spare === spare) TableScene.#spare = null;
    }
  }

  static async create(host: HTMLElement, hooks: TableHooks): Promise<TableScene> {
    const spare = TableScene.#spare;
    TableScene.#spare = null;
    let app = await (spare ?? TableScene.#newApp()).catch(() => TableScene.#newApp());
    // one set up ahead can have lost its graphics context while it waited: not that one, then
    if (spare && contextLost(app)) {
      app.destroy(true);
      app = await TableScene.#newApp();
    }
    host.appendChild(app.canvas);
    const scene = new TableScene(app, hooks);
    // the pointer, for holding a revealing card while its pile is hovered (#overRevealedPile)
    app.canvas.addEventListener("pointermove", (e) => {
      scene.#pointer = { x: e.clientX, y: e.clientY };
    });
    // leaving the table entirely puts a lifted card back (Pixi only sees leaving a sprite)
    app.canvas.addEventListener("pointerleave", () => {
      scene.#pointer = null;
      const peek = scene.#peek;
      if (peek) scene.#putBack(peek.player);
    });
    // The canvas follows its box: the host's size in the page's pixels, drawn at the screen's
    // density times the page's zoom (the UI is laid out for one reference screen and zoomed to
    // fit, ui/zoom), so the table stays as sharp as the rest. Re-fitted whenever the box changes
    // (the layout gives the table a new size) and whenever the window does (the zoom can change
    // while the box keeps its size). Pixi's own resizeTo is not used: it measured on the window's
    // resize event, before the layout had given the table its new size, and left it stale.
    const fit = () => {
      // (older browsers have no currentCSSZoom: no zoom there)
      const zoom = host.currentCSSZoom || 1;
      const resolution = Math.min(2, window.devicePixelRatio || 1) * zoom;
      const [width, height] = [host.clientWidth, host.clientHeight];
      if (width <= 0 || height <= 0) return;
      const stale =
        width !== app.screen.width ||
        height !== app.screen.height ||
        Math.abs(app.renderer.resolution - resolution) > 0.01;
      // through resize(), so the pointer events learn the resolution too (setting
      // renderer.resolution alone left them mapping pointers at the old one)
      if (!stale) return;
      app.renderer.resize(width, height, resolution);
      scene.#layout();
      // a new size wipes the canvas: drawn again at once, before the browser shows it, or the table
      // would be gone for a frame (and while the window is dragged, all the time)
      app.render();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    // a frame later: by then the layout has caught up, and mostly the observer has seen to it already
    let pending = 0;
    const onWindow = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        pending = requestAnimationFrame(fit);
      });
    };
    addEventListener("resize", onWindow);
    const stopArt = onCardArt((name) => {
      scene.#artArrived(name);
    });
    // (one may have come between setting the scene up and listening)
    scene.#artArrived(null);
    // text drawn before its font was here is drawn again with it
    let gone = false;
    void TableScene.#fonts().then(() => {
      if (gone) return;
      CanvasTextMetrics.clearMetrics();
      scene.#drawPiles();
    });
    scene.#onDestroy = () => {
      gone = true;
      stopArt();
      observer.disconnect();
      removeEventListener("resize", onWindow);
      cancelAnimationFrame(pending);
    };
    fit();
    return scene;
  }

  #onDestroy: () => void = () => undefined;

  destroy(): void {
    this.#onDestroy();
    this.#app.destroy(true, { children: true });
    for (const texture of this.#textures.values()) texture.destroy(true);
  }

  /** animations off (performance): tweens finish at once, ambient pulses stop */
  setAnimations(on: boolean): void {
    this.#tweens.instant = !on;
    this.#still = !on;
  }

  /** easier to read: larger bubbles, larger names that stay during a match, plain letters */
  setReading(reading: Reading): void {
    if (reading.big === this.#reading.big && reading.plain === this.#reading.plain) return;
    this.#reading = reading;
    const redraw = () => {
      if (this.#reading === reading && this.#lobby) this.#drawPiles();
    };
    redraw();
    // (its letters may not be here yet)
    if (reading.plain) void document.fonts.load(`16px "${FONTS.plain.name}"`).then(redraw, () => {});
  }

  /** how pressing the timeout is: 0 calm … 1 about to time out */
  setUrgency(urgency: number): void {
    this.#urgency = urgency;
  }

  /**
   * a client point (pointer events) in the square's own pixels, from its top left corner: the page may
   * be zoomed to fit the screen (ui/zoom), so the canvas can show bigger or smaller than its size
   */
  #local(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.#app.canvas.getBoundingClientRect();
    const zoom = this.#zoom(rect);
    const { left, top } = this.#room;
    return { x: (clientX - rect.left) / zoom - left, y: (clientY - rect.top) / zoom - top };
  }

  /** client px per canvas px (the canvas is not square: compare like with like, its widths) */
  #zoom(rect: DOMRect): number {
    const width = this.#app.screen.width;
    return width > 0 && rect.width > 0 ? rect.width / width : 1;
  }

  /** whether a client point (e.g. a click) is on your own hidden pile */
  isOverOwnPile(clientX: number, clientY: number): boolean {
    const b = this.#ownPileBounds;
    if (!b) return false;
    const { x, y } = this.#local(clientX, clientY);
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  /** whether a client point is on the stop card in the middle */
  isOverTarget(clientX: number, clientY: number): boolean {
    if (this.#size <= 0) return false;
    const { x, y } = this.#local(clientX, clientY);
    const k = this.#size / 100;
    const half = this.#geometry.card / 2;
    return Math.abs(x / k - 50) <= half && Math.abs(y / k - 50) <= half;
  }

  /** top edge of your own hidden pile as a fraction of the square's height (0 = top), if seated */
  ownPileTop(): number | null {
    const b = this.#ownPileBounds;
    return b && this.#size > 0 ? b.y / this.#size : null;
  }

  /**
   * where the things on the table lie, in the square's own pixels, for the tutorial: the stop card,
   * and of each seat its pile (yours: "pile"), the cards it has laid and the time it is saying
   */
  spots(): Spot[] {
    const k = this.#size / 100;
    const c = this.#geometry.card;
    const round = c * CARD_CORNER * k;
    const spots: Spot[] = [{ name: "stop", x: 50 * k, y: 50 * k, w: c * k, h: c * k, turn: 0, round }];
    this.#seats.forEach((seat, index) => {
      if (seat.waiting || seat.ghost) return;
      const turn = seatRotation(index, this.#geometry.seats);
      const stack = (name: string, base: Point, count: number, revealed: boolean) => {
        const limit = this.#depthLimit(revealed);
        const depth = pileDepth(count, limit);
        // the middle of all its cards, along the seat's axis
        const along = (limit - depth) / 2;
        // (with the glow around the one who starts, #starterGlow)
        const pad = !revealed && seat.starts ? 3.2 : 0;
        spots.push({
          name,
          x: (base.x - Math.sin(turn) * along) * k,
          y: (base.y + Math.cos(turn) * along) * k,
          w: (c + pad * 2) * k,
          h: (c + depth + pad * 2) * k,
          turn,
          round: round + pad * 0.5 * k,
        });
      };
      stack(seat.isYou ? "pile" : `deck-${seat.id}`, this.#pileBase(index), seat.hidden, false);
      stack(`card-${seat.id}`, this.#revealedBase(index), Math.max(1, seat.revealed.length), true);
      const bubble = this.#bubbles.children.find((child) => child.label === `bubble:${seat.id}`);
      if (!bubble) return;
      const b = bubble.getLocalBounds();
      const [x, y] = [
        bubble.x - bubble.pivot.x + b.x + b.width / 2,
        bubble.y - bubble.pivot.y + b.y + b.height / 2,
      ];
      spots.push({ name: `said-${seat.id}`, x, y, w: b.width, h: b.height, turn: 0, round: 0 });
    });
    return spots;
  }

  /** steady state from the model */
  setModel(lobby: LobbyModel | null): void {
    if (this.#won) this.#reset();
    this.#lobby = lobby;
    this.#seats = tableSeats(lobby);
    const nextGeometry = geometry(Math.max(3, this.#seats.length));
    if (nextGeometry.seats !== this.#geometry.seats || nextGeometry.sides !== this.#geometry.sides) {
      this.#geometry = nextGeometry;
      this.#drawFelt();
    }
    this.#drawPiles();
    this.#drawPool(lobby?.game.match?.pool ?? 0);
  }

  play(cue: Cue): void {
    switch (cue.kind) {
      case "snapshot":
        this.#reset();
        return;
      case "reveal":
        this.#reveal(cue.player, cue.card);
        this.#say(cue);
        return;
      case "say":
        this.#say(cue);
        return;
      case "hit":
        this.#hit(cue.player, cue.hit);
        return;
      case "declare-win":
        this.#say(cue);
        return;
      case "round-end":
        this.#gather(cue.end, cue.revealed, cue.tops);
        return;
      case "pickup":
        this.#handOut(cue.player, cue.cards);
        return;
      case "to-pool":
        this.#toPool(cue.player, cue.cards);
        return;
      case "round-start":
        this.#callOffGather();
        this.#clearHits();
        return;
      case "match-end":
        // (won: everything lies where it is until the match is taken off the table, ui/Square)
        if (typeof cue.end === "object") this.#won = true;
        else this.#reset();
        return;
      case "match-start":
        this.#reset();
        return;
      case "report":
      case "rule-added":
      case "player-left":
        return;
    }
  }

  // ---------------------------------------------------------------- layout & static drawing

  #layout(): void {
    const room = tableRoom(this.#app.screen.width, this.#app.screen.height);
    const { size, out } = room;
    if (size <= 0) return;
    this.#room = room;
    this.#size = size;
    this.#world.scale.set(size / 100);
    this.#world.position.set(room.left, room.top);
    this.#overlay.position.set(room.left, room.top);
    // the clock's ring spans 74 of the canvas's 96 pixels
    this.#portal.position.set(size * 0.005 - out.x, size * 0.005 - out.y);
    this.#portal.width = size * 0.2;
    this.#portal.height = (size * 0.2 * PORTAL_H) / PORTAL_W;
    this.#drawFelt();
    this.#drawPiles();
    this.#drawPool(this.#lobby?.game.match?.pool ?? 0);
  }

  #drawFelt(): void {
    const g = this.#geometry;
    const flat = (points: Point[]) => points.flatMap((p) => [p.x, p.y]);
    const R = g.radius;
    // the cloth, cut to the table's shape
    this.#clothMask
      .clear()
      .poly(flat(polygon(R, g.sides)))
      .fill(0xffffff);
    this.#cloth.position.set(50 - R, 50 - R);
    this.#cloth.width = this.#cloth.height = R * 2;

    this.#felt.clear();
    // the shadow the rail casts onto the cloth
    this.#felt.poly(flat(polygon(R - 1.1, g.sides))).stroke({ width: 2.4, color: 0x000000, alpha: 0.32 });
    this.#felt.poly(flat(polygon(R - 0.3, g.sides))).stroke({ width: 0.8, color: 0x000000, alpha: 0.45 });
    // the worn metal rail and its bolted corner brackets: pixel art, painted per table shape
    const railWidth = 2.1 * Math.cos(Math.PI / g.sides);
    this.#rail.texture = this.#pixelTexture(`rail-${String(g.sides)}-${R.toFixed(2)}`, () =>
      paintRail(polygon(R, g.sides), railWidth),
    );
    this.#rail.position.set(0, 0);
    this.#rail.width = this.#rail.height = 100;
    const c = g.card;
    const shape = this.#targetShape;
    const corner = c * CARD_CORNER;
    shape.clear();
    const art = this.#target.children[1];
    if (art instanceof Sprite) {
      // the stop card lies on the cloth: just its shadow, card-shaped, under it
      shape
        .roundRect(50 - c / 2 + 0.25, 50 - c / 2 + 0.4, c, c, corner)
        .fill({ color: 0x000000, alpha: 0.35 });
    } else {
      // no art: a drawn target, still card-shaped
      shape
        .roundRect(50 - c / 2, 50 - c / 2, c, c, corner)
        .fill(PALETTE.target)
        .stroke({ width: 0.45, color: PALETTE.targetLine });
    }
    if (art instanceof Sprite) {
      art.anchor.set(0.5);
      art.position.set(50, 50);
      art.width = art.height = c;
    }
  }

  #seatIndex(id: PlayerId): number {
    return this.#seats.findIndex((seat) => seat.id === id);
  }

  /** where a hidden pile lies (its bottom card stays here, however many cards it holds) */
  #pileBase(index: number): Point {
    return polar(seatAngle(index, this.#geometry.seats), this.#geometry.pileRadius);
  }

  #revealedBase(index: number): Point {
    return polar(seatAngle(index, this.#geometry.seats), this.#geometry.revealedRadius);
  }

  /**
   * the top card of a hidden pile: a pile of more cards reaches further toward the middle (its
   * bottom card stays put; taking the top card lowers the top, never moves the bottom)
   */
  #pilePoint(index: number): Point {
    return this.#onTop(this.#pileBase(index), index, this.#seats[index]?.hidden ?? 0, false);
  }

  /** the top card of a revealed pile (the newest card, the one read) */
  #revealedPoint(index: number): Point {
    return this.#onTop(this.#revealedBase(index), index, this.#seats[index]?.revealed.length ?? 0, true);
  }

  #onTop(base: Point, index: number, count: number, revealed: boolean): Point {
    const shift = this.#topShift(count, revealed);
    const r = seatRotation(index, this.#geometry.seats);
    return { x: base.x - Math.sin(r) * shift, y: base.y + Math.cos(r) * shift };
  }

  /**
   * where a pile's top card sits along the seat's axis (local y, toward the owner positive): the
   * bottom card at half the pile's room toward the owner, the top as far inward as the pile is deep
   */
  #topShift(count: number, revealed: boolean): number {
    const limit = this.#depthLimit(revealed);
    return limit / 2 - pileDepth(count, limit);
  }

  /** a starlight frame with a soft halo around a pile, covering the card and its stacked edges */
  #starterGlow(card: number, depth: number, top: number): Graphics {
    const glow = new Graphics();
    const x = -card / 2;
    const y = -card / 2 + top;
    const w = card;
    const h = card + depth;
    for (const [pad, width, alpha, color] of [
      [2.4, 1.5, 0.14, PALETTE.star],
      [1.6, 1.1, 0.32, PALETTE.star],
      [0.85, 0.65, 1, "#fff4c2"],
    ] as const) {
      glow
        .roundRect(x - pad, y - pad, w + pad * 2, h + pad * 2, 0.8 + pad * 0.4)
        .stroke({ width, color, alpha });
    }
    return glow;
  }

  #drawPiles(): void {
    clear(this.#piles);
    this.#ownPileBounds = null;
    this.#glow = null;
    const g = this.#geometry;
    this.#seats.forEach((seat, index) => {
      const rotation = seatRotation(index, g.seats);
      if (seat.waiting || seat.ghost) {
        this.#drawWaitingSeat(seat, index);
        return;
      }
      const hidden = this.#stack(seat.hidden, null);
      const pile = this.#pileBase(index);
      hidden.position.set(pile.x, pile.y);
      hidden.rotation = rotation;
      hidden.alpha = seat.offline ? 0.45 : 1;
      if (seat.starts) {
        const glow = this.#starterGlow(
          g.card,
          pileDepth(seat.hidden, this.#depthLimit(false)),
          this.#topShift(seat.hidden, false),
        );
        glow.position.copyFrom(hidden.position);
        glow.rotation = rotation;
        this.#piles.addChild(glow);
        this.#glow = glow;
      }
      this.#piles.addChild(hidden);
      if (seat.isYou) {
        hidden.eventMode = "static";
        hidden.cursor = "pointer";
        hidden.on("pointertap", () => {
          this.#hooks.ownPile();
        });
        const scale = this.#size / 100;
        this.#ownPileBounds = {
          x: (pile.x - g.card / 2) * scale,
          y: (pile.y + this.#topShift(seat.hidden, false) - g.card / 2) * scale,
          w: g.card * scale,
          h: (g.card + pileDepth(seat.hidden, this.#depthLimit(false))) * scale,
        };
      }
      const flying = this.#inFlight.has(seat.id);
      const shown = flying ? seat.revealed.slice(0, -1) : seat.revealed;
      if (shown.length > 0) {
        const revealed = this.#stack(shown.length, shown[shown.length - 1] ?? null);
        const point = this.#revealedBase(index);
        revealed.position.set(point.x, point.y);
        revealed.rotation = rotation;
        // hovering the top card lifts it up to read, like when it was revealed
        const top = shown[shown.length - 1];
        if (top) {
          const c = g.card;
          revealed.eventMode = "static";
          // over the top card, wherever the pile's depth puts it
          const top0 = this.#topShift(shown.length, true);
          revealed.hitArea = new Rectangle(-c / 2, -c / 2 + top0, c, c);
          revealed.on("pointerover", () => {
            // while their next card is being revealed, hovering keeps that one up instead (#reveal)
            if (!this.#inFlight.has(seat.id)) this.#lift(seat.id, top, index);
          });
          revealed.on("pointerout", () => {
            this.#putBack(seat.id);
          });
          // the lifted card is still this one: keep it up
          if (this.#peek?.player === seat.id && this.#peek.card !== top) this.#putBack(seat.id, true);
        }
        this.#piles.addChild(revealed);
      }
    });
    if (this.#reading.big) this.#drawNames();
    // a lifted card whose pile no longer has it on top (the round ended, the pile was taken
    // up, the player left): put it away, or it would stay frozen up in the air
    const peek = this.#peek;
    if (peek) {
      // (the top as drawn: a card still being revealed is not on the pile yet)
      const pile = this.#seats.find((seat) => seat.id === peek.player)?.revealed ?? [];
      const top = pile.at(this.#inFlight.has(peek.player) ? -2 : -1);
      if (!top || top.clock !== peek.card.clock || top.time !== peek.card.time)
        this.#putBack(peek.player, true);
    }
  }

  /** whether the pointer is over a player's revealed pile (in the pile's own, turned frame) */
  #overRevealedPile(player: PlayerId): boolean {
    const pointer = this.#pointer;
    const index = this.#seatIndex(player);
    if (!pointer || index < 0 || this.#size <= 0) return false;
    const k = this.#size / 100;
    const pile = this.#revealedPoint(index);
    const local = this.#local(pointer.x, pointer.y);
    const dx = local.x / k - pile.x;
    const dy = local.y / k - pile.y;
    const r = -seatRotation(index, this.#geometry.seats);
    const x = dx * Math.cos(r) - dy * Math.sin(r);
    const y = dx * Math.sin(r) + dy * Math.cos(r);
    const half = this.#geometry.card / 2;
    return Math.abs(x) <= half && Math.abs(y) <= half;
  }

  /** where a lifted card is read: toward the middle from its pile, kept on the table */
  #readPoint(index: number): Point {
    return this.#readable(this.#revealedPoint(index));
  }

  /** a point moved toward the middle, so a card held up to read there stays on the table */
  #readable(p: Point): Point {
    const margin = READING_SIZE / 2 + 2;
    const clamp = (v: number) => Math.min(100 - margin, Math.max(margin, v));
    return { x: clamp(p.x + (50 - p.x) * 0.25), y: clamp(p.y + (50 - p.y) * 0.25) };
  }

  /** lift a revealed card off its pile: it turns upright and grows to the reveal's reading size */
  #lift(player: PlayerId, card: Card, index: number): void {
    if (this.#peek?.player === player && !this.#peek.done) return;
    this.#putBack(this.#peek?.player ?? player, true);
    const g = this.#geometry;
    const from = this.#revealedPoint(index);
    const to = this.#readPoint(index);
    const rotation = seatRotation(index, g.seats);
    const sprite = new Sprite(this.#cardTexture(card));
    sprite.anchor.set(0.5);
    const base = g.card;
    const zoom = READING_SIZE / g.card;
    const scaleFor = (size: number) => size / sprite.texture.width;
    sprite.scale.set(scaleFor(base));
    sprite.position.set(from.x, from.y);
    sprite.rotation = rotation;
    this.#fx.addChild(sprite);
    const peek = { player, card, sprite, done: false };
    this.#peek = peek;
    void this.#tweens.run({ ms: 220, ease: ease.linear, owner: sprite }, (t) => {
      if (peek.done) return;
      const k = ease.outCubic(t);
      sprite.x = from.x + (to.x - from.x) * k;
      sprite.y = from.y + (to.y - from.y) * k;
      sprite.rotation = rotation * (1 - k);
      sprite.scale.set(scaleFor(base * (1 + (zoom - 1) * k)));
    });
  }

  /** a lifted card, whoever's, put away at once (its pile is about to change or go) */
  #dropPeek(): void {
    if (this.#peek) this.#putBack(this.#peek.player, true);
  }

  /** put a lifted card back onto its pile (at once, if the pile is being redrawn) */
  #putBack(player: PlayerId, now = false): void {
    const peek = this.#peek;
    if (!peek || peek.player !== player || peek.done) return;
    peek.done = true;
    this.#peek = null;
    const sprite = peek.sprite;
    const index = this.#seatIndex(player);
    if (now || index < 0 || sprite.destroyed) {
      if (!sprite.destroyed) sprite.destroy();
      return;
    }
    const g = this.#geometry;
    const home = this.#revealedPoint(index);
    const rotation = seatRotation(index, g.seats);
    const fromX = sprite.x;
    const fromY = sprite.y;
    const fromRotation = sprite.rotation;
    const fromScale = sprite.scale.x;
    const homeScale = g.card / sprite.texture.width;
    void this.#tweens
      .run({ ms: 180, ease: ease.linear, owner: sprite }, (t) => {
        const k = ease.inOutCubic(t);
        sprite.x = fromX + (home.x - fromX) * k;
        sprite.y = fromY + (home.y - fromY) * k;
        sprite.rotation = fromRotation + (rotation - fromRotation) * k;
        sprite.scale.set(fromScale + (homeScale - fromScale) * k);
      })
      .then(() => {
        if (!sprite.destroyed) sprite.destroy();
      });
  }

  /**
   * the room a pile has for its edges: a hidden pile up to the table's rim, a revealed one up to
   * the hidden pile behind it
   */
  #depthLimit(revealed: boolean): number {
    const c = this.#geometry.card;
    return revealed ? c * 0.26 : c * 0.36;
  }

  /** a pile seen from above: the edges of the cards underneath peek out toward the owner */
  #stack(count: number, top: Card | null, limit = this.#depthLimit(top !== null)): Container {
    const pile = new Container();
    const c = this.#geometry.card;
    const face = top !== null;
    const depth = pileDepth(count, limit);
    // the bottom card stays at half the room toward the owner; the top card is `depth` above it
    const top0 = limit / 2 - depth;
    // one edge per card while they fit, then as many as still show apart
    const lines = Math.min(count - 1, Math.ceil(depth / (EDGE_STEP / 2)));
    if (lines > 0) {
      const edges = new Graphics();
      // the cards under the top one, each peeking out a little: rounded like the real cards
      const corner = c * CARD_CORNER;
      for (let k = lines; k >= 1; k--) {
        const y = top0 + (depth * k) / lines;
        edges
          .roundRect(-c / 2, -c / 2 + y, c, c, corner)
          .fill(face ? 0xd8d3c8 : 0xb8953e)
          .stroke({ width: 0.12, color: face ? 0x8f887a : 0x4e3a10, alignment: 1 });
      }
      pile.addChild(edges);
    }
    if (count > 0) {
      const sprite = new Sprite(this.#cardTexture(top));
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = c;
      sprite.y = top0;
      pile.addChild(sprite);
    }
    return pile;
  }

  /** a seat between matches: an empty card slot with a name plate (dashed when nobody sits there) */
  #drawWaitingSeat(seat: SeatView, index: number): void {
    const g = this.#geometry;
    const c = g.card;
    const at = this.#pileBase(index);
    const slot = new Graphics();
    const corner = c * CARD_CORNER;
    if (seat.ghost) {
      // a dashed outline of a card, rounded corners and all
      const outline = cardOutline(c, corner);
      const dashes = 24;
      for (let k = 0; k < dashes; k += 2) {
        const from = Math.floor((k / dashes) * outline.length);
        const to = Math.floor(((k + 1) / dashes) * outline.length);
        const first = outline[from];
        if (!first) continue;
        slot.moveTo(first.x, first.y);
        for (let i = from + 1; i <= to; i++) {
          const p = outline[i % outline.length];
          if (p) slot.lineTo(p.x, p.y);
        }
      }
      slot.stroke({ width: 0.35, color: 0xa98be8, alpha: 0.45 });
    } else {
      slot
        .roundRect(-c / 2, -c / 2, c, c, corner)
        .fill({ color: 0x000000, alpha: 0.22 })
        .stroke({ width: 0.35, color: seat.isYou ? 0xa98be8 : 0x6f6592, alpha: seat.offline ? 0.4 : 0.9 });
    }
    slot.position.set(at.x, at.y);
    slot.rotation = seatRotation(index, g.seats);
    this.#piles.addChild(slot);
    const outward = polar(seatAngle(index, g.seats), g.pileRadius + c * 0.95);
    this.#piles.addChild(this.#nameLabel(seat, outward));
  }

  #lettering(): (typeof FONTS)[keyof typeof FONTS] {
    return FONTS[this.#reading.plain ? "plain" : "pixel"];
  }

  /** a player's name (or that nobody sits there) on the rail side of their seat, upright for reading */
  #nameLabel(seat: SeatView, at: Point): Text {
    const label = new Text({
      text: seat.ghost ? t.game.emptySeat.toUpperCase() : seat.name,
      style: {
        fontFamily: this.#lettering().name,
        fontSize: 40,
        fill: seat.ghost ? 0x8a7fb0 : seat.isYou ? 0x8ce8ff : 0xece6f7,
        stroke: { color: 0x0a0714, width: 8 },
      },
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    label.scale.set((this.#geometry.card * (this.#reading.big ? 0.27 : 0.2)) / 40);
    label.alpha = seat.offline ? 0.5 : seat.ghost ? 0.7 : 1;
    label.position.set(at.x, at.y);
    return label;
  }

  /** the names during a match (bigger text only): out past the piles, and never off the table */
  #drawNames(): void {
    const g = this.#geometry;
    this.#seats.forEach((seat, index) => {
      if (seat.waiting || seat.ghost) return;
      const out = polar(seatAngle(index, g.seats), g.pileRadius + g.card * 1.15);
      const label = this.#nameLabel(seat, out);
      const half = label.width / 2;
      // beside a pile it starts where the pile ends
      if (Math.abs(out.x - 50) > Math.abs(out.y - 50))
        label.x += Math.sign(out.x - 50) * (half - g.card * 0.15);
      label.x = Math.max(half + 0.8, Math.min(99.2 - half, label.x));
      this.#piles.addChild(label);
    });
  }

  #drawPool(count: number): void {
    clear(this.#pool);
    if (count <= 0) return;
    const pile = this.#stack(count, null);
    const point = this.#poolPoint();
    pile.position.set(point.x, point.y);
    this.#pool.addChild(pile);
  }

  #poolPoint(): Point {
    const c = this.#geometry.card;
    const { size, out } = this.#room;
    const k = size > 0 ? 100 / size : 0;
    return { x: 100 - 3.5 - c / 2 + out.x * k, y: 3.5 + c / 2 - out.y * k };
  }

  // ---------------------------------------------------------------- textures

  #pixelTexture(key: string, draw: () => HTMLCanvasElement): Texture {
    let texture = this.#textures.get(key);
    if (!texture) {
      texture = Texture.from(draw());
      texture.source.scaleMode = "nearest";
      this.#textures.set(key, texture);
    }
    return texture;
  }

  /** painted art drawn much smaller than its pixels: smooth, with mipmaps */
  #smoothTexture(key: string, draw: () => HTMLCanvasElement): Texture {
    let texture = this.#textures.get(key);
    if (!texture) {
      texture = Texture.from(draw());
      texture.source.autoGenerateMipmaps = true;
      texture.source.updateMipmaps();
      this.#textures.set(key, texture);
    }
    return texture;
  }

  /**
   * A card's face, or the back. While its picture is not here (yet) the drawn placeholder art stands
   * in, on a canvas of the same size: the picture is painted over it when it arrives, so every
   * sprite that shows it, moving or not, just changes its looks.
   */
  #cardTexture(card: Card | null): Texture {
    const name = card ? cardArtName(card) : "back";
    return this.#smoothTexture(`card:${name}`, () => {
      const scan = () => (card ? drawScannedFace(card) : drawScannedExtra("back"));
      const picture = scan();
      if (picture) return picture;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SCAN_PX;
      const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
      if (!ctx) return canvas;
      const paint = (art: HTMLCanvasElement) => {
        ctx.clearRect(0, 0, SCAN_PX, SCAN_PX);
        ctx.drawImage(art, 0, 0, SCAN_PX, SCAN_PX);
      };
      ctx.imageSmoothingEnabled = false;
      paint(card ? drawCardFace(card) : drawCardBack());
      this.#standIns.set(name, () => {
        const late = scan();
        if (late) paint(late);
        return late !== null;
      });
      return canvas;
    });
  }

  /** a card picture is here (null: look for all that were missing) */
  #artArrived(name: string | null): void {
    if ((name === null || name === "stop") && this.#target.children.length < 2 && this.#addStopCard())
      this.#layout();
    for (const [missing, paint] of [...this.#standIns]) {
      if ((name !== null && name !== missing) || !paint()) continue;
      this.#standIns.delete(missing);
      const source = this.#textures.get(`card:${missing}`)?.source;
      source?.update();
      source?.updateMipmaps();
    }
  }

  /** the stop card in the middle, once its picture is here (a drawn target until then) */
  #addStopCard(): boolean {
    const stop = drawScannedExtra("stop");
    if (stop) this.#target.addChild(new Sprite(this.#smoothTexture("stop", () => stop)));
    return stop !== null;
  }

  #handTexture(kind: HandKind, skin: HandSkin): Texture {
    return this.#pixelTexture(`hand:${kind}:${skinKey(skin)}`, () => handCanvas(kind, skin));
  }

  // ---------------------------------------------------------------- animations

  #reset(): void {
    this.#won = false;
    this.#dropPeek();
    this.#tweens.finishAll();
    for (const land of this.#inFlight.values()) land();
    this.#inFlight.clear();
    this.#callOffGather();
    for (const layer of [this.#fx, this.#tableFx, this.#bubbles]) clear(layer);
    this.#clearHits();
    this.#drawPiles();
  }

  /** one continuous motion: off the pile, toward the camera (readable), then onto the revealed pile */
  #reveal(player: PlayerId, card: Card): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    this.#inFlight.get(player)?.();
    // a lifted older card of theirs goes back at once, so the two never overlap
    this.#putBack(player, true);
    const g = this.#geometry;
    const from = this.#pilePoint(index);
    const to = this.#revealedPoint(index);
    const rotation = seatRotation(index, g.seats);
    const zoom = READING_SIZE / g.card;
    const mid = this.#readable({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });

    const sprite = new Sprite(this.#cardTexture(null));
    sprite.anchor.set(0.5);
    const base = g.card;
    sprite.width = sprite.height = base;
    sprite.position.set(from.x, from.y);
    sprite.rotation = rotation;
    this.#fx.addChild(sprite);

    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      this.#inFlight.delete(player);
      sprite.destroy();
      this.#drawPiles();
    };
    this.#inFlight.set(player, land);
    this.#drawPiles();

    const face = this.#cardTexture(card);
    const scaleFor = (size: number) => size / sprite.texture.width;
    void this.#tweens
      .run({ ms: 260, ease: ease.linear, owner: sprite }, (t) => {
        const k = ease.outCubic(t);
        sprite.x = from.x + (mid.x - from.x) * k;
        sprite.y = from.y + (mid.y - from.y) * k;
        sprite.rotation = rotation * (1 - k);
        // flip: squash horizontally, swap to the face at the midpoint
        if (t >= 0.5 && sprite.texture !== face) sprite.texture = face;
        const size = base * (1 + (zoom - 1) * k);
        const flip = Math.abs(Math.cos(t * Math.PI));
        sprite.scale.set(scaleFor(size) * Math.max(0.04, flip), scaleFor(size));
      })
      // the card is up to read; without motion it stays up the whole reveal time instead
      .then(() => this.#tweens.wait(this.#tweens.instant ? REVEAL_MS : REVEAL_MS - 260 - 250))
      .then(async () => {
        // their pile is hovered: the card stays up to read until the pointer leaves it
        while (this.#overRevealedPile(player) && !sprite.destroyed) await this.#tweens.wait(60);
      })
      .then(() =>
        this.#tweens.run({ ms: 250, ease: ease.linear, owner: sprite }, (t) => {
          const k = ease.inCubic(t);
          sprite.x = mid.x + (to.x - mid.x) * k;
          sprite.y = mid.y + (to.y - mid.y) * k;
          sprite.rotation = rotation * k;
          sprite.scale.set(scaleFor(base * (zoom + (1 - zoom) * k)));
        }),
      )
      .then(land);
  }

  /** what a cue makes someone say, in a speech bubble (director/presentation) */
  #say(cue: Cue): void {
    const said = bubbleFor(cue);
    if (said) this.#bubble(said.player, said.text, said.phrase);
  }

  #bubble(player: PlayerId, text: string, phrase: boolean): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    const scale = this.#size / 100;
    const anchor = bubbleAnchor(index, this.#geometry);
    for (const child of [...this.#bubbles.children]) {
      if (child.label === `bubble:${player}`) child.destroy({ children: true });
    }
    const bubble = new Container({ label: `bubble:${player}` });
    const font = this.#lettering();
    const large = this.#reading.big ? 1.42 : 1;
    // as sharp as the canvas itself (the page's zoom included)
    const resolution = this.#app.renderer.resolution;
    const label = new Text({
      text,
      style: {
        fontFamily: font.said,
        fontSize: (phrase ? 3.4 : 5.2) * large * scale,
        fill: "#111111",
      },
      resolution,
    });
    const name = new Text({
      text: this.#seats[index]?.name ?? "",
      style: {
        fontFamily: font.name,
        fontSize: 1.6 * large * scale,
        fill: "#ece6f7",
        dropShadow: { distance: 0.25 * scale, color: "#000000", alpha: 1, blur: 0, angle: Math.PI / 4 },
      },
      resolution,
    });
    const padX = 1.4 * scale;
    const padY = 0.4 * scale;
    const w = label.width + padX * 2;
    const h = label.height + padY * 2;
    const box = new Graphics();
    const border = 0.45 * scale;
    box.rect(0.6 * scale, 0.6 * scale, w, h).fill({ color: 0x000000, alpha: 0.45 });
    box.rect(0, 0, w, h).fill("#ffffff").stroke({ width: border, color: "#111111" });
    // tail toward the pile (bottom-right corner)
    box.poly([w - 3.6 * scale, h, w - 1.6 * scale, h, w - 1.6 * scale, h + 2 * scale]).fill("#111111");
    box
      .poly([w - 3.1 * scale, h - border, w - 2.05 * scale, h - border, w - 2.05 * scale, h + 1 * scale])
      .fill("#ffffff");
    label.position.set(padX, padY);
    name.position.set(0.8 * scale, -(1.3 + 1.6 * large) * scale);
    bubble.addChild(box, label, name);
    bubble.pivot.set(w / 2, h);
    bubble.position.set(anchor.x * scale, anchor.y * scale);
    this.#bubbles.addChild(bubble);
    bubble.scale.set(0.5);
    void this.#tweens.to(bubble.scale, { x: 1, y: 1 }, { ms: 180, ease: ease.steps(4), owner: bubble });
    void this.#tweens
      .wait(BUBBLE_MS)
      .then(() => this.#tweens.to(bubble, { alpha: 0 }, { ms: 380 }))
      .then(() => {
        if (!bubble.destroyed) bubble.destroy({ children: true });
      });
  }

  /**
   * A hand (or two) slaps the stop card. Each player has one place on the card: hitting again
   * (e.g. switching from one hand to palm up) swaps their hand in that same spot and stacking
   * position instead of adding more hands. Judging stays with the server.
   */
  #hit(player: PlayerId, hit: HitType): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    const g = this.#geometry;
    const angle = seatAngle(index, g.seats);
    const rotation = seatRotation(index, g.seats);
    const previous = this.#hitHands.get(player);
    // every hand lands dead centre, its arm pointing straight at the middle: no offsets that
    // would turn a pile of hands into a pinwheel
    const tip = previous?.tip ?? { x: 50, y: 50 };
    let layer = this.#hits.children.length;
    if (previous) {
      const live = previous.sprites.filter((sprite) => !sprite.destroyed);
      const first = live[0];
      if (first) layer = this.#hits.getChildIndex(first);
      for (const sprite of live) sprite.destroy();
    }
    const hands: [HandKind, number][] =
      hit === "Double"
        ? [
            ["left", -0.42],
            ["right", 0.42],
          ]
        : [[hit === "UpsideDown" ? "palm" : "right", 0]];
    const sprites: Sprite[] = [];
    for (const [kind, offset] of hands) {
      const skin = this.#lobby?.players.find((p) => p.id === player)?.skin ?? DEFAULT_SKIN;
      const sprite = new Sprite(this.#handTexture(kind, skin));
      sprite.anchor.set(handAxisX(kind), HAND_TIP_Y / HAND_H);
      const width = g.card * 1.05;
      sprite.width = width;
      sprite.height = (width / HAND_W) * HAND_H;
      sprite.rotation = rotation;
      const ox = Math.cos(angle) * offset * g.card;
      const oy = -Math.sin(angle) * offset * g.card;
      // a new hand flies in from the seat; a switched hand lifts back a little and slaps again
      const seat = polar(angle, 1);
      const back = { x: seat.x - 50, y: seat.y - 50 };
      const start = previous
        ? { x: tip.x + back.x * g.card * 0.5, y: tip.y + back.y * g.card * 0.5 }
        : polar(angle, g.apothem + 14);
      sprite.position.set(start.x + ox, start.y + oy);
      this.#hits.addChildAt(sprite, Math.min(layer, this.#hits.children.length));
      layer++;
      sprites.push(sprite);
      void this.#tweens.to(
        sprite,
        { x: tip.x + ox, y: tip.y + oy },
        { ms: previous ? 90 : 140, ease: ease.inCubic },
      );
    }
    this.#hitHands.set(player, { tip, sprites });
    void this.#tweens.wait(previous ? 90 : 140).then(() => {
      this.#bump();
    });
  }

  #bump(): void {
    const target = this.#target;
    target.pivot.set(50, 50);
    target.position.set(50, 50);
    target.scale.set(0.9);
    void this.#tweens.to(target.scale, { x: 1, y: 1 }, { ms: 140, ease: ease.steps(3), owner: target });
  }

  #clearHits(): void {
    clear(this.#hits);
    this.#hits.alpha = 1;
    this.#hitHands.clear();
  }

  /**
   * a new round or a reset while the last round's cards are still being gathered up: they go at
   * once, and what was still to happen to them (and to the last round's hits) no longer does
   */
  #callOffGather(): void {
    this.#gathering++;
    if (!this.#uncollected) return;
    this.#uncollected = false;
    this.#gathered = [];
    clear(this.#tableFx);
  }

  /**
   * Round over: the revealed piles stay exactly where they were through the ERROR splash and the
   * verdict, then turn face down, slide to the middle, and are handed out (losers first, the rest
   * to the pool). Hand-outs wait for the gather to finish.
   */
  #gather(
    end: RoundTerminationType,
    revealed: Readonly<Record<PlayerId, number>>,
    tops: Readonly<Record<PlayerId, Card>>,
  ): void {
    for (const land of [...this.#inFlight.values()]) land();
    // a card lifted to read goes back before its pile is gathered up
    this.#dropPeek();
    const reported = typeof end === "object" && ("ErrorReported" in end || "FaultyErrorReport" in end);
    const hold = reported ? 1900 : 1000;
    const g = this.#geometry;
    const piles: { pile: Container; count: number; index: number }[] = [];
    for (const [id, count] of Object.entries(revealed)) {
      const index = this.#seatIndex(Number(id));
      if (index < 0 || count <= 0) continue;
      const pile = this.#stack(count, tops[Number(id)] ?? null);
      // from its base, as #drawPiles does, or the pile would jump by the depth of its cards
      const at = this.#revealedBase(index);
      pile.position.set(at.x, at.y);
      pile.rotation = seatRotation(index, g.seats);
      this.#tableFx.addChild(pile);
      piles.push({ pile, count, index });
    }
    // the model already emptied the revealed piles; the copies above stand in for them
    this.#drawPiles();

    this.#gathered = [];
    this.#uncollected = true;
    const gathering = ++this.#gathering;
    const calledOff = () => gathering !== this.#gathering;
    this.#gatherReady = this.#tweens.wait(hold).then(async () => {
      if (calledOff()) return;
      if (piles.length > 0) this.#hooks.sound?.("shuffle");
      await Promise.all(
        piles.map(({ pile, count }, k) => {
          // face down where it lies (as deep as it was), then into the middle
          const facedown = this.#stack(count, null, this.#depthLimit(true));
          facedown.position.copyFrom(pile.position);
          facedown.rotation = pile.rotation;
          pile.destroy({ children: true });
          this.#tableFx.addChild(facedown);
          return this.#tweens
            .to(
              facedown,
              {
                x: 50 + (Math.random() - 0.5) * 2,
                y: 50 + (Math.random() - 0.5) * 2,
                rotation: (Math.random() - 0.5) * 0.5,
              },
              { ms: 360, delay: k * 45, ease: ease.inOutCubic },
            )
            .then(() => {
              if (!facedown.destroyed) facedown.destroy({ children: true });
            });
        }),
      );
      if (calledOff()) return;
      // one sprite per card waiting in the middle
      const total = piles.reduce((sum, p) => sum + p.count, 0);
      for (let k = 0; k < total; k++) {
        const sprite = new Sprite(this.#cardTexture(null));
        sprite.anchor.set(0.5);
        sprite.width = sprite.height = g.card;
        sprite.position.set(50 + (Math.random() - 0.5) * 1.5, 50 - k * 0.12);
        sprite.rotation = (Math.random() - 0.5) * 0.4;
        this.#tableFx.addChild(sprite);
        this.#gathered.push(sprite);
      }
    });
    // whatever nobody picked up goes to the pool (after the hand-outs have taken theirs)
    void this.#gatherReady
      .then(() => this.#tweens.wait(260))
      .then(() => {
        if (calledOff()) return;
        this.#uncollected = false;
        const rest = this.#gathered.splice(0);
        const pool = this.#poolPoint();
        rest.forEach((sprite, k) => {
          void this.#tweens
            .to(
              sprite,
              { x: pool.x, y: pool.y, rotation: 0 },
              { ms: 420, delay: k * 18, ease: ease.inOutCubic },
            )
            .then(() => {
              sprite.destroy();
            });
        });
        void this.#tweens
          .run({ ms: 300 }, (t) => {
            if (!calledOff()) this.#hits.alpha = 1 - ease.outCubic(t);
          })
          .then(() => {
            if (!calledOff()) this.#clearHits();
          });
      });
  }

  #handOut(player: PlayerId, cards: number): void {
    const index = this.#seatIndex(player);
    if (index < 0 || cards <= 0) return;
    void this.#gatherReady.then(() => {
      const to = this.#pilePoint(index);
      const mine = this.#gathered.splice(0, cards);
      mine.forEach((sprite, k) => {
        void this.#tweens
          .to(
            sprite,
            { x: to.x, y: to.y, rotation: seatRotation(index, this.#geometry.seats) },
            { ms: 460, delay: k * 35, ease: ease.inOutCubic },
          )
          .then(() => {
            sprite.destroy();
          });
      });
    });
  }

  #toPool(player: PlayerId, cards: number): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    const from = this.#pilePoint(index);
    const pool = this.#poolPoint();
    for (let k = 0; k < Math.min(cards, FLYING_CARDS); k++) {
      const sprite = new Sprite(this.#cardTexture(null));
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = this.#geometry.card;
      sprite.position.set(from.x, from.y);
      this.#fx.addChild(sprite);
      void this.#tweens
        .to(sprite, { x: pool.x, y: pool.y }, { ms: 500, delay: 600 + k * 60, ease: ease.inOutCubic })
        .then(() => {
          sprite.destroy();
        });
    }
  }

  // ---------------------------------------------------------------- portal clock

  #drawPortal(deltaMs: number): void {
    this.#portalWait += deltaMs;
    if (this.#portalWait < SHORTEST_FRAME_MS) return;
    const dt = Math.min(0.05, this.#portalWait / 1000);
    this.#portalWait = 0;
    const ctx = this.#portalCanvas.getContext("2d", TEXTURE_CANVAS);
    if (!ctx) return;
    let u = this.#urgencyPreview ?? this.#urgency;
    if (this.#still) {
      // animations off: no ticking and no turning, but it still melts as the time runs out, in steps
      u = Math.round(u * 8) / 8;
      if (u === this.#portalStill) return;
      this.#portalStill = u;
      this.#portalAngle = STILL_AT;
      this.#portalSwirl = this.#portalTime = 0;
      paintPortal(ctx, { angle: STILL_AT, swirl: 0, urgency: u, time: 0 });
      this.#portal.texture.source.update();
      return;
    }
    this.#portalStill = null;
    // the hands tick backwards: about one tick a second when calm, faster and faster as time runs out, then spinning freely
    this.#portalAngle -= dt * (6 + u * u * 1400);
    // the whole clock only starts turning in the last stretch; calm again, it rests upright
    this.#portalSwirl = u < 0.85 ? 0 : this.#portalSwirl - dt * (u - 0.85) * 40;
    this.#portalTime += dt;
    paintPortal(ctx, {
      angle: this.#portalAngle,
      swirl: this.#portalSwirl,
      urgency: u,
      time: this.#portalTime,
    });
    this.#portal.texture.source.update();
  }
}
