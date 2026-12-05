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

/** rotation (radians) that makes a seat's cards upright for that player */
export function seatRotation(index: number, seats: number): number {
  return -seatAngle(index, seats);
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

/** rotate the seat list so that `you` is seat 0; spectators see seat order from the first player */
export function rotateSeats<T>(seats: readonly T[], isYou: (seat: T) => boolean): T[] {
  const index = seats.findIndex(isYou);
  return index <= 0 ? [...seats] : [...seats.slice(index), ...seats.slice(0, index)];
}
