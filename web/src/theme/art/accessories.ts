import type { HandAccessory } from "$protocol/generated/HandAccessory";
import { ACCESSORY_ART } from "$theme/art/accessoryArt";

/**
 * What a player wears on their hands, as layers over the hand sprites (theme/art/hands). Coordinates
 * are in the sprite's box, for a right hand; the left one is mirrored afterwards like the hand itself.
 */
export type Side = "back" | "palm";
type Range = readonly [from: number, to: number];
type Finger = "thumb" | "index" | "middle" | "ring" | "pinky";

/** gives the hand's own characters (o d s b l) new colours, so the material keeps the hand's shading */
interface Recolour {
  /** null: the hand is hidden here (a mitten covers it) */
  readonly ramp: Readonly<Record<string, string>> | null;
  readonly rows?: Range;
  /** along each finger: 0 the tip, 1 the knuckle */
  readonly reach?: Range;
  /** only these fingers */
  readonly of?: readonly Finger[];
  /** only the hand without its fingers */
  readonly flesh?: boolean;
}
/** rows of pixels with their top left at `at`, coloured by `ink`; "." leaves what is below */
interface Overlay {
  readonly at: readonly [x: number, y: number];
  readonly ink: Readonly<Record<string, string>>;
  readonly art: readonly string[];
  /** over the forearm too */
  readonly over?: boolean;
}

/** a path in the minimal look's box (theme/art/flatHand) */
export interface FlatShape {
  readonly d: string;
  readonly fill?: string;
  readonly line?: string;
  readonly width?: number;
}
export interface FlatWear {
  /** another colour for the hand; null: hidden */
  readonly hand?: string | null;
  /** another colour for the forearm (a long glove; else the hand's own, or skin) */
  readonly arm?: string;
  /** null: without the lighter palm */
  readonly spot?: null;
  readonly shapes: readonly FlatShape[];
}

export interface AccessoryArt {
  readonly back: readonly (Recolour | Overlay)[];
  readonly palm: readonly (Recolour | Overlay)[];
  readonly flat: Readonly<Record<Side, FlatWear>>;
}

/** the accessories, in the order the pickers show them (null: bare hands) */
export const ACCESSORIES: readonly (HandAccessory | null)[] = [
  null,
  ...(Object.keys(ACCESSORY_ART) as HandAccessory[]),
];

/** where each finger is in the sprite's box: columns, then rows from its tip to its knuckle */
const FINGERS: Readonly<Record<Side, readonly (readonly [Finger, columns: Range, rows: Range])[]>> = {
  back: [
    ["thumb", [0, 6], [17, 28]],
    ["index", [7, 12], [1, 20]],
    ["middle", [13, 17], [0, 20]],
    ["ring", [18, 23], [2, 20]],
    ["pinky", [24, 29], [11, 21]],
  ],
  palm: [
    ["pinky", [1, 5], [16, 24]],
    ["ring", [6, 10], [9, 21]],
    ["middle", [11, 15], [6, 21]],
    ["index", [16, 21], [6, 22]],
    ["thumb", [22, 27], [19, 30]],
  ],
};

const within = (v: number, [from, to]: Range) => v >= from && v <= to;

function covers(layer: Recolour, side: Side, x: number, y: number): boolean {
  if (layer.rows && !within(y, layer.rows)) return false;
  if (!layer.reach && !layer.of && !layer.flesh) return true;
  const finger = FINGERS[side].find(([, columns, rows]) => within(x, columns) && within(y, rows));
  if (!finger || layer.flesh) return !finger && layer.flesh === true;
  const [name, , [tip, knuckle]] = finger;
  if (layer.of && !layer.of.includes(name)) return false;
  return !layer.reach || within((y - tip) / (knuckle - tip), layer.reach);
}

/** a pixel to draw; without a colour: the one to take away */
export type WornPixel = readonly [x: number, y: number, colour: string | undefined];

/**
 * The pixels an accessory changes: `under`, which the forearm below the sprite goes on from, and `over` that. `hand`: the bare hand's
 * pixels in the box, as characters of the sprite.
 */
export function dress(
  accessory: HandAccessory,
  side: Side,
  hand: readonly (readonly [x: number, y: number, char: string])[],
): { under: WornPixel[]; over: WornPixel[] } {
  const under: WornPixel[] = [];
  const over: WornPixel[] = [];
  for (const layer of ACCESSORY_ART[accessory][side]) {
    if ("art" in layer) {
      const [left, top] = layer.at;
      layer.art.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const colour = layer.ink[row.charAt(x)];
          if (colour) (layer.over ? over : under).push([left + x, top + y, colour]);
        }
      });
    } else {
      for (const [x, y, char] of hand) if (covers(layer, side, x, y)) under.push([x, y, layer.ramp?.[char]]);
    }
  }
  return { under, over };
}

export const flatWear = (accessory: HandAccessory | null, side: Side): FlatWear | null =>
  accessory && ACCESSORY_ART[accessory].flat[side];
