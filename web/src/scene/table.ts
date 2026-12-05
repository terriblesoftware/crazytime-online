import { Application, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import type { Card } from "$protocol/generated/Card";
import type { HitType } from "$protocol/generated/HitType";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import { formatCount } from "$protocol/counts";
import type { Cue } from "$director/cues";
import { playerName, revealedOf, type LobbyModel } from "$model/model";
import { drawCardBack, drawCardFace, drawPlainFace } from "$theme/art/cards";
import { HAND_H, HAND_TIP_Y, HAND_W, handCanvas, type HandKind } from "$theme/art/hands";
import { drawSpace } from "$theme/art/space";
import { PALETTE } from "$theme/palette";
import {
  bubbleAnchor,
  geometry,
  polar,
  polygon,
  rotateSeats,
  seatAngle,
  seatRotation,
  type Geometry,
  type Point,
} from "$scene/geometry";
import { Tweens, ease } from "$scene/tween";

export interface TableHooks {
  /** your own hidden pile was clicked */
  ownPile(): void;
  /** the pointer entered/left the centre target */
  targetHover(over: boolean): void;
}

interface SeatView {
  readonly id: PlayerId;
  readonly name: string;
  readonly hidden: number;
  readonly revealed: readonly Card[];
  readonly offline: boolean;
  readonly isYou: boolean;
}

const MAX_LAYERS = 6;

/** a grey tint (0 = black, 1 = untouched) */
function shade(amount: number): number {
  const v = Math.round(Math.min(1, Math.max(0, amount)) * 255);
  return (v << 16) | (v << 8) | v;
}
const REVEAL_MS = 950;

/**
 * The game table: space backdrop, N-gon table, piles, centre target, card pool, portal clock and
 * every table animation. Reads the model for steady state and plays director cues on top.
 */
export class TableScene {
  readonly #app: Application;
  readonly #hooks: TableHooks;
  readonly #tweens = new Tweens();
  readonly #textures = new Map<string, Texture>();

  readonly #backdrop = new Sprite();
  /** everything in table units (0..100) */
  readonly #world = new Container();
  readonly #felt = new Graphics();
  readonly #piles = new Container();
  readonly #target = new Graphics();
  readonly #pool = new Container();
  readonly #hits = new Container();
  readonly #fx = new Container();
  /** screen-space layer for crisp text and the portal */
  readonly #overlay = new Container();
  readonly #bubbles = new Container();
  readonly #portal: Sprite;
  readonly #portalCanvas = document.createElement("canvas");

  #frames = 0;
  #size = 0;
  #seats: SeatView[] = [];
  #geometry: Geometry = geometry(3);
  #lobby: LobbyModel | null = null;
  /** seats whose revealed top card is in flight (hidden on the pile until it lands) */
  #inFlight = new Map<PlayerId, () => void>();
  /** cards gathered in the middle after a round, waiting to be handed out */
  #gathered: Sprite[] = [];
  #portalAngle = 0;
  #portalSwirl = 0;
  #urgency = 0;
  #direction = 1;
  #ownPileBounds: { x: number; y: number; w: number; h: number } | null = null;

  private constructor(app: Application, hooks: TableHooks) {
    this.#app = app;
    this.#hooks = hooks;
    this.#portalCanvas.width = 40;
    this.#portalCanvas.height = 40;
    this.#portal = new Sprite(this.#pixelTexture("portal", () => this.#portalCanvas));
    app.stage.addChild(this.#backdrop, this.#world, this.#overlay);
    this.#world.addChild(this.#felt, this.#piles, this.#target, this.#pool, this.#hits, this.#fx);
    this.#overlay.addChild(this.#portal, this.#bubbles);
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
    });
    if (import.meta.env.DEV) {
      (globalThis as unknown as { __table: unknown }).__table = {
        frames: () => this.#frames,
        tweens: () => this.#tweens.active,
        started: () => app.ticker.started,
      };
    }
  }

  static async create(host: HTMLElement, hooks: TableHooks): Promise<TableScene> {
    await Promise.all(
      ["30px VT323", "14px Silkscreen", "16px 'Pixelify Sans'"].map((font) => document.fonts.load(font)),
    );
    const app = new Application();
    await app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, window.devicePixelRatio || 1),
    });
    host.appendChild(app.canvas);
    const scene = new TableScene(app, hooks);
    const observer = new ResizeObserver(() => {
      scene.#layout();
    });
    observer.observe(host);
    scene.#onDestroy = () => {
      observer.disconnect();
    };
    scene.#layout();
    return scene;
  }

  #onDestroy: () => void = () => undefined;

  destroy(): void {
    this.#onDestroy();
    this.#app.destroy(true, { children: true });
    for (const texture of this.#textures.values()) texture.destroy(true);
  }

  /** milliseconds of tick-tack urgency: 0 calm … 1 about to time out */
  setUrgency(urgency: number): void {
    this.#urgency = urgency;
  }

  /** whether a client point (e.g. a click) is on your own hidden pile */
  isOverOwnPile(clientX: number, clientY: number): boolean {
    const b = this.#ownPileBounds;
    if (!b) return false;
    const rect = this.#app.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  /** steady state from the model */
  setModel(lobby: LobbyModel | null): void {
    this.#lobby = lobby;
    const match = lobby?.game?.match ?? null;
    if (!lobby || !match) {
      this.#seats = [];
    } else {
      const seats = match.seats.map<SeatView>((seat) => ({
        id: seat.id,
        name: playerName(lobby, seat.id),
        hidden: seat.hidden,
        revealed: revealedOf(match.round, seat.id),
        offline: lobby.players.find((p) => p.id === seat.id)?.online === false,
        isYou: seat.id === lobby.you,
      }));
      this.#seats = rotateSeats(seats, (seat) => seat.isYou);
    }
    const nextGeometry = geometry(Math.max(3, this.#seats.length));
    if (nextGeometry.seats !== this.#geometry.seats || nextGeometry.sides !== this.#geometry.sides) {
      this.#geometry = nextGeometry;
      this.#drawFelt();
    }
    this.#drawPiles();
    this.#drawPool(match?.pool ?? 0);
  }

  play(cue: Cue): void {
    switch (cue.kind) {
      case "snapshot":
        this.#reset();
        return;
      case "reveal":
        this.#reveal(cue.player, cue.card);
        if (cue.said) this.#bubble(cue.player, formatCount(cue.said), cue.said === "NameOfThisRule");
        return;
      case "say":
        this.#bubble(cue.player, formatCount(cue.said), cue.said === "NameOfThisRule");
        return;
      case "hit":
        this.#hit(cue.player, cue.hit);
        return;
      case "declare-win":
        this.#bubble(cue.player, "I won!", true);
        return;
      case "round-end":
        this.#gather(cue.end, cue.revealed);
        return;
      case "pickup":
        this.#handOut(cue.player, cue.cards);
        return;
      case "to-pool":
        this.#toPool(cue.player, cue.cards);
        return;
      case "round-start":
        this.#clearHits();
        return;
      case "match-start":
      case "match-end":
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
    const size = Math.min(this.#app.screen.width, this.#app.screen.height);
    if (size <= 0) return;
    const resized = Math.abs(size - this.#size) > 0.5;
    this.#size = size;
    this.#world.scale.set(size / 100);
    if (resized) {
      const space = drawSpace(size, size, 7, 4);
      this.#textures.get("space")?.destroy(true);
      const texture = Texture.from(space);
      texture.source.scaleMode = "nearest";
      this.#textures.set("space", texture);
      this.#backdrop.texture = texture;
      this.#backdrop.width = size;
      this.#backdrop.height = size;
    }
    this.#portal.position.set(size * 0.025, size * 0.025);
    this.#portal.width = this.#portal.height = size * 0.16;
    this.#drawFelt();
    this.#drawPiles();
    this.#drawPool(this.#lobby?.game?.match?.pool ?? 0);
  }

  #drawFelt(): void {
    const g = this.#geometry;
    const flat = (points: Point[]) => points.flatMap((p) => [p.x, p.y]);
    this.#felt.clear();
    this.#felt
      .poly(flat(polygon(g.radius + 2.2, g.sides)))
      .fill(PALETTE.rail)
      .stroke({ width: 0.5, color: PALETTE.railShadow });
    this.#felt.poly(flat(polygon(g.radius + 1.3, g.sides))).stroke({ width: 0.45, color: PALETTE.railLight });
    this.#felt
      .poly(flat(polygon(g.radius, g.sides)))
      .fill(PALETTE.felt)
      .stroke({ width: 0.6, color: "#120d1c" });
    // a soft inner shade so the felt reads as a surface
    this.#felt
      .poly(flat(polygon(g.radius - 3, g.sides)))
      .stroke({ width: 3, color: PALETTE.feltDeep, alpha: 0.45 });
    for (const p of polygon(g.radius + 1.3, g.sides)) {
      this.#felt
        .rect(p.x - 0.9, p.y - 0.9, 1.8, 1.8)
        .fill(PALETTE.gem)
        .stroke({ width: 0.35, color: PALETTE.gemShadow });
    }
    const c = g.card;
    this.#target.clear();
    this.#target
      .rect(50 - c / 2, 50 - c / 2, c, c)
      .fill(PALETTE.target)
      .stroke({ width: 0.45, color: PALETTE.targetLine });
    const inset = c * 0.22;
    this.#target
      .rect(50 - c / 2 + inset, 50 - c / 2 + inset, c - inset * 2, c - inset * 2)
      .stroke({ width: 0.3, color: PALETTE.targetLine, alpha: 0.7 });
  }

  #seatIndex(id: PlayerId): number {
    return this.#seats.findIndex((seat) => seat.id === id);
  }

  #pilePoint(index: number): Point {
    return polar(seatAngle(index, this.#geometry.seats), this.#geometry.pileRadius);
  }

  #revealedPoint(index: number): Point {
    return polar(seatAngle(index, this.#geometry.seats), this.#geometry.revealedRadius);
  }

  #drawPiles(): void {
    this.#piles.removeChildren().forEach((child) => {
      child.destroy();
    });
    this.#ownPileBounds = null;
    const g = this.#geometry;
    this.#seats.forEach((seat, index) => {
      const rotation = seatRotation(index, g.seats);
      const hidden = this.#stack(seat.hidden, null);
      const pile = this.#pilePoint(index);
      hidden.position.set(pile.x, pile.y);
      hidden.rotation = rotation;
      hidden.alpha = seat.offline ? 0.45 : 1;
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
          y: (pile.y - g.card / 2) * scale,
          w: g.card * scale,
          h: (g.card + 2.4) * scale,
        };
      }
      const flying = this.#inFlight.has(seat.id);
      const shown = flying ? seat.revealed.slice(0, -1) : seat.revealed;
      if (shown.length > 0) {
        const revealed = this.#stack(shown.length, shown[shown.length - 1] ?? null);
        const point = this.#revealedPoint(index);
        revealed.position.set(point.x, point.y);
        revealed.rotation = rotation;
        this.#piles.addChild(revealed);
      }
    });
  }

  /** a pile seen from above: stepped edges toward the owner, top card on top */
  #stack(count: number, top: Card | null): Container {
    const pile = new Container();
    const c = this.#geometry.card;
    const layers = Math.min(count, MAX_LAYERS);
    for (let k = 0; k < layers; k++) {
      const isTop = k === layers - 1;
      const depth = layers - 1 - k;
      const sprite = new Sprite(isTop ? this.#cardTexture(top) : this.#underTexture(top !== null));
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = c;
      // cards underneath peek out toward the owner, a little darker the deeper they are
      sprite.y = depth * 0.34;
      if (!isTop) sprite.tint = shade(0.86 - depth * 0.05);
      pile.addChild(sprite);
    }
    return pile;
  }

  #drawPool(count: number): void {
    this.#pool.removeChildren().forEach((child) => {
      child.destroy();
    });
    if (count <= 0) return;
    const c = this.#geometry.card;
    const layers = Math.min(Math.ceil(count / 3), 10);
    for (let k = 0; k < layers; k++) {
      const isTop = k === layers - 1;
      const sprite = new Sprite(isTop ? this.#cardTexture(null) : this.#underTexture(false));
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = c;
      if (!isTop) sprite.tint = shade(0.6 + (k / layers) * 0.3);
      sprite.position.set(100 - 4 - c / 2, 3.5 + c * 1.1 - k * 0.45);
      this.#pool.addChild(sprite);
    }
  }

  #poolPoint(): Point {
    const c = this.#geometry.card;
    return { x: 100 - 4 - c / 2, y: 3.5 + c * 0.6 };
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

  #cardTexture(card: Card | null): Texture {
    if (!card) return this.#pixelTexture("back", drawCardBack);
    const key = `face:${card.clock}:${card.time}`;
    let texture = this.#textures.get(key);
    if (!texture) {
      texture = Texture.from(drawCardFace(card));
      this.#textures.set(key, texture);
    }
    return texture;
  }

  /** cards under the top one: a plain face, or the regular back */
  #underTexture(face: boolean): Texture {
    return face ? this.#pixelTexture("under:face", drawPlainFace) : this.#cardTexture(null);
  }

  #handTexture(kind: HandKind): Texture {
    return this.#pixelTexture(`hand:${kind}`, () => handCanvas(kind));
  }

  // ---------------------------------------------------------------- animations

  #reset(): void {
    this.#tweens.finishAll();
    for (const land of this.#inFlight.values()) land();
    this.#inFlight.clear();
    this.#fx.removeChildren().forEach((child) => {
      child.destroy();
    });
    this.#bubbles.removeChildren().forEach((child) => {
      child.destroy();
    });
    this.#gathered = [];
    this.#clearHits();
    this.#drawPiles();
  }

  /** one continuous motion: off the pile, toward the camera (readable), then onto the revealed pile */
  #reveal(player: PlayerId, card: Card): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    this.#inFlight.get(player)?.();
    const g = this.#geometry;
    const from = this.#pilePoint(index);
    const to = this.#revealedPoint(index);
    const rotation = seatRotation(index, g.seats);
    const zoom = 24 / g.card;
    const half = 12;
    const clamp = (v: number) => Math.min(100 - half - 2, Math.max(half + 2, v));
    const mid = {
      x: clamp((from.x + to.x) / 2 + (50 - (from.x + to.x) / 2) * 0.25),
      y: clamp((from.y + to.y) / 2 + (50 - (from.y + to.y) / 2) * 0.25),
    };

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
      .then(() => this.#tweens.wait(REVEAL_MS - 260 - 250))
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

  #bubble(player: PlayerId, text: string, phrase: boolean): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    const scale = this.#size / 100;
    const anchor = bubbleAnchor(index, this.#geometry);
    for (const child of [...this.#bubbles.children]) {
      if (child.label === `bubble:${player}`) child.destroy();
    }
    const bubble = new Container({ label: `bubble:${player}` });
    const label = new Text({
      text,
      style: { fontFamily: "VT323", fontSize: (phrase ? 3.4 : 5.2) * scale, fill: "#111111" },
      resolution: Math.min(2, window.devicePixelRatio || 1),
    });
    const name = new Text({
      text: this.#seats[index]?.name ?? "",
      style: {
        fontFamily: "Silkscreen",
        fontSize: 1.6 * scale,
        fill: "#ece6f7",
        dropShadow: { distance: 0.25 * scale, color: "#000000", alpha: 1, blur: 0, angle: Math.PI / 4 },
      },
      resolution: Math.min(2, window.devicePixelRatio || 1),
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
    name.position.set(0.8 * scale, -2.9 * scale);
    bubble.addChild(box, label, name);
    bubble.pivot.set(w / 2, h);
    bubble.position.set(anchor.x * scale, anchor.y * scale);
    this.#bubbles.addChild(bubble);
    bubble.scale.set(0.5);
    void this.#tweens.to(bubble.scale, { x: 1, y: 1 }, { ms: 180, ease: ease.steps(4), owner: bubble });
    void this.#tweens
      .wait(2600)
      .then(() => this.#tweens.to(bubble, { alpha: 0 }, { ms: 380 }))
      .then(() => {
        if (!bubble.destroyed) bubble.destroy({ children: true });
      });
  }

  #hit(player: PlayerId, hit: HitType): void {
    const index = this.#seatIndex(player);
    if (index < 0) return;
    const g = this.#geometry;
    const angle = seatAngle(index, g.seats);
    const rotation = seatRotation(index, g.seats);
    const jitter = () => (Math.random() - 0.5) * g.card * 0.35;
    const tip = { x: 50 + jitter(), y: 50 + jitter() };
    const hands: [HandKind, number][] =
      hit === "Double"
        ? [
            ["left", -0.42],
            ["right", 0.42],
          ]
        : [[hit === "UpsideDown" ? "palm" : "right", 0]];
    for (const [kind, offset] of hands) {
      const sprite = new Sprite(this.#handTexture(kind));
      sprite.anchor.set(0.5, HAND_TIP_Y / HAND_H);
      const width = g.card * 1.05;
      sprite.width = width;
      sprite.height = (width / HAND_W) * HAND_H;
      sprite.rotation = rotation;
      const ox = Math.cos(angle) * offset * g.card;
      const oy = -Math.sin(angle) * offset * g.card;
      const start = polar(angle, g.apothem + 14);
      sprite.position.set(start.x + ox, start.y + oy);
      this.#hits.addChild(sprite);
      void this.#tweens.to(sprite, { x: tip.x + ox, y: tip.y + oy }, { ms: 140, ease: ease.inCubic });
    }
    void this.#tweens.wait(140).then(() => {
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
    this.#hits.removeChildren().forEach((child) => {
      child.destroy();
    });
  }

  /** after the verdict, revealed cards turn face down and gather in the middle */
  #gather(end: RoundTerminationType, revealed: Readonly<Record<PlayerId, number>>): void {
    for (const land of [...this.#inFlight.values()]) land();
    const reported = typeof end === "object" && ("ErrorReported" in end || "FaultyErrorReport" in end);
    const delay = reported ? 1900 : 900;
    const sprites: Sprite[] = [];
    let stagger = 0;
    for (const [id, count] of Object.entries(revealed)) {
      const index = this.#seatIndex(Number(id));
      if (index < 0) continue;
      const from = this.#revealedPoint(index);
      for (let k = 0; k < count; k++) {
        const sprite = new Sprite(this.#cardTexture(null));
        sprite.anchor.set(0.5);
        sprite.width = sprite.height = this.#geometry.card;
        sprite.position.set(from.x, from.y - k * 0.3);
        sprite.rotation = seatRotation(index, this.#geometry.seats);
        sprite.alpha = 0;
        this.#fx.addChild(sprite);
        sprites.push(sprite);
        const d = delay + stagger;
        stagger += 22;
        void this.#tweens.to(sprite, { alpha: 1 }, { ms: 1, delay: d });
        void this.#tweens.to(
          sprite,
          {
            x: 50 + (Math.random() - 0.5) * 3,
            y: 50 + (Math.random() - 0.5) * 3,
            rotation: (Math.random() - 0.5) * 0.6,
          },
          { ms: 380, delay: d, ease: ease.inOutCubic },
        );
      }
    }
    this.#gathered = sprites;
    void this.#tweens.wait(delay + stagger + 900).then(() => {
      // whatever nobody picked up goes to the pool
      const rest = this.#gathered.splice(0);
      const pool = this.#poolPoint();
      rest.forEach((sprite, k) => {
        void this.#tweens
          .to(
            sprite,
            { x: pool.x, y: pool.y, rotation: 0 },
            { ms: 420, delay: k * 20, ease: ease.inOutCubic },
          )
          .then(() => {
            sprite.destroy();
          });
      });
      void this.#tweens.to(this.#hits, { alpha: 0 }, { ms: 300 }).then(() => {
        this.#clearHits();
        this.#hits.alpha = 1;
      });
    });
    // the revealed piles are already empty in the model
    this.#drawPiles();
  }

  #handOut(player: PlayerId, cards: number): void {
    const index = this.#seatIndex(player);
    if (index < 0 || cards <= 0) return;
    const to = this.#pilePoint(index);
    const mine = this.#gathered.splice(0, cards);
    const reported = this.#gathered.length + mine.length;
    void this.#tweens.wait(reported > 0 ? 1350 : 0).then(() => {
      mine.forEach((sprite, k) => {
        void this.#tweens
          .to(
            sprite,
            { x: to.x, y: to.y, rotation: seatRotation(index, this.#geometry.seats) },
            { ms: 460, delay: 400 + k * 30, ease: ease.inOutCubic },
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
    for (let k = 0; k < Math.min(cards, MAX_LAYERS); k++) {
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

  setCountDirection(direction: 1 | -1): void {
    this.#direction = direction;
  }

  #drawPortal(deltaMs: number): void {
    const ctx = this.#portalCanvas.getContext("2d");
    if (!ctx) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const u = this.#urgency;
    this.#portalAngle += dt * this.#direction * (30 + u * 700);
    this.#portalSwirl += dt * this.#direction * (1.5 + u * 9);
    const image = ctx.createImageData(40, 40);
    const d = image.data;
    const swirl = [
      [22, 40, 120],
      [40, 90, 190],
      [80, 150, 230],
      [170, 220, 255],
      [210, 240, 255],
    ] as const;
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const dx = x - 19.5;
        const dy = y - 19.5;
        const r = Math.hypot(dx, dy);
        const i = (y * 40 + x) * 4;
        let c: readonly number[] | null = null;
        if (r < 13.5) {
          const v = Math.sin(Math.atan2(dy, dx) * 3 + r * 0.55 - this.#portalSwirl) * 0.5 + 0.5;
          const base = swirl[Math.min(4, Math.floor(v * 3 + r / 14))] ?? swirl[0];
          c =
            u > 0
              ? [base[0] + (255 - base[0]) * u * 0.5, base[1] * (1 - u * 0.5), base[2] * (1 - u * 0.6)]
              : base;
        } else if (r < 15) c = [30, 24, 44];
        else if (r < 18.5) {
          const shade = dy < 0 ? 1 : 0.7;
          c = [138 * shade, 133 * shade, 163 * shade];
        } else if (r < 19.6) c = [18, 14, 28];
        if (c) {
          d[i] = c[0] ?? 0;
          d[i + 1] = c[1] ?? 0;
          d[i + 2] = c[2] ?? 0;
          d[i + 3] = 255;
        }
      }
    }
    for (const a of [0, 90, 180, 270]) {
      const x = Math.round(19.5 + 16.7 * Math.cos((a * Math.PI) / 180));
      const y = Math.round(19.5 + 16.7 * Math.sin((a * Math.PI) / 180));
      const i = (y * 40 + x) * 4;
      d[i] = 196;
      d[i + 1] = 108;
      d[i + 2] = 240;
      d[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    ctx.fillStyle = "#ffffff";
    const hand = (angle: number, length: number) => {
      for (let k = 0; k <= length; k++)
        ctx.fillRect(Math.round(19.5 + k * Math.sin(angle)), Math.round(19.5 - k * Math.cos(angle)), 1, 1);
    };
    hand((this.#portalAngle * Math.PI) / 180, 11);
    hand(((this.#portalAngle / 12) * Math.PI) / 180, 7);
    this.#portal.texture.source.update();
  }
}
