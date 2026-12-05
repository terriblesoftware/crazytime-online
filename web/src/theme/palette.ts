/** Shared colours for canvas/Pixi art. CSS uses the same values via tokens.css. */
export const PALETTE = {
  night: "#0d0a16",
  felt: "#261d38",
  feltDeep: "#1c1529",
  rail: "#3d3752",
  railLight: "#a9a4c2",
  railShadow: "#14101d",
  gem: "#c46cf0",
  gemShadow: "#2a0d3a",
  star: "#8ce8ff",
  starDeep: "#1d3a6e",
  cardBack: "#22307a",
  cardBackDeep: "#121a4a",
  cardFace: "#f1eee6",
  cardEdge: "#b9b3a6",
  ink: "#1d1826",
  target: "#3a2460",
  targetLine: "#9a6fe0",
  danger: "#e2463b",
  lcd: "#6cf08a",
} as const;

/** each clock type's signature colour (placeholder art) */
export const CLOCK_COLOURS: Readonly<Record<string, string>> = {
  Sun: "#e8a23a",
  Hourglass: "#3aa0a8",
  Chinese: "#c2413a",
  Yellow: "#d6c23a",
  Purple: "#8a52c8",
  Watch: "#5a7fc8",
  Atomic: "#4ab866",
  TimeMachine: "#c84aa8",
};
