/**
 * Table geometry in "table units": the square is 100×100, the centre is (50, 50).
 * The table is a regular polygon with one edge per seat (doubled for 3–4 players so small tables
 * still look round). Seat 0 (you) is at the bottom; the next player in seat order sits to your left.
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Geometry {
  readonly seats: number;
  readonly sides: number;
  /** circumradius of the felt */
  readonly radius: number;
  /** distance from centre to an edge midpoint */
  readonly apothem: number;
  /** card edge length */
  readonly card: number;
  /** radius of the hidden piles */
  readonly pileRadius: number;
  /** radius of the revealed piles (in front of the hidden ones) */
  readonly revealedRadius: number;
}

export function geometry(seats: number): Geometry {
  const n = Math.max(1, seats);
  const sides = n >= 5 ? n : n * 2;
  const radius = 44;
  const apothem = radius * Math.cos(Math.PI / sides);
  const card = n <= 8 ? 8.6 : Math.max(6.2, 8.6 - (n - 8) * 0.45);
  return {
    seats: n,
    sides,
    radius,
    apothem,
    card,
    pileRadius: apothem - card * 0.95,
    revealedRadius: apothem - card * 2.25,
  };
}

/** angle of a seat, 0 = bottom, increasing clockwise on screen (to the viewer's left first) */
export function seatAngle(index: number, seats: number): number {
  return (-index * 2 * Math.PI) / Math.max(1, seats);
}

export function polar(angle: number, radius: number): Point {
  return { x: 50 + radius * Math.sin(angle), y: 50 + radius * Math.cos(angle) };
}

/**
 * rotation (radians) that makes a seat's cards upright for that player, within half a turn either
 * way: a card turning upright (or back) takes the short way round
 */
export function seatRotation(index: number, seats: number): number {
  const turn = -seatAngle(index, seats);
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

export function polygon(radius: number, sides: number): Point[] {
  return Array.from({ length: sides }, (_, i) => polar(((i + 0.5) * 2 * Math.PI) / sides, radius));
}

/** where the speech bubble of a seat goes: beside the pile on the owner's left, kept on screen */
export function bubbleAnchor(index: number, g: Geometry): Point {
  const angle = seatAngle(index, g.seats);
  const pile = polar(angle, g.pileRadius);
  const x = pile.x - Math.cos(angle) * g.card * 1.35;
  const y = pile.y + Math.sin(angle) * g.card * 1.35 - g.card * 0.2;
  return { x: Math.min(86, Math.max(14, x)), y: Math.min(90, Math.max(13, y)) };
}

/** how far apart the first cards' edges peek out from under a pile (table units) */
export const EDGE_STEP = 0.34;

/** the whole deck: the most a pile can ever hold */
const DECK = 63;

/**
 * How thick a pile of `count` cards looks: the edges of the cards under the top one peek out
 * EDGE_STEP apart for the first six, then the pile keeps growing ever more slowly until, with the
 * whole deck, it fills `limit` (the room the pile has). Every count looks a little different.
 */
export function pileDepth(count: number, limit: number): number {
  if (count <= 1) return 0;
  const first = EDGE_STEP * (Math.min(count, 6) - 1);
  if (count <= 6 || limit <= first) return Math.min(first, limit);
  const more = (limit - first) * (Math.log(count / 6) / Math.log(DECK / 6));
  return Math.min(limit, first + more);
}
