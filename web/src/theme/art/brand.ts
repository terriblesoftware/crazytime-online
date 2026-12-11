/** the game's wordmark (from the user's logo art; background keyed out) */
export const LOGO_URL = `${import.meta.env.BASE_URL}art/logo.webp`;

/** each look in the middle of a match (e2e/previews.mjs), for the choice of look */
export const LOOK_PREVIEW_URL = {
  classic: `${import.meta.env.BASE_URL}art/looks/classic.webp`,
  minimal: `${import.meta.env.BASE_URL}art/looks/minimal.webp`,
} as const;
