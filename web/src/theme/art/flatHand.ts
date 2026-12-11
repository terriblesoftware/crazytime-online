import type { HandSkin } from "$protocol/generated/HandSkin";
import { DEFAULT_SKIN, SKIN_TONES, SLEEVES } from "$theme/art/hands";

/**
 * The minimal look's hand (D89): one flat filled silhouette, fingers parted by thin slits and the
 * thumb out to the side, on a plain rectangular sleeve. Drawn upright in a 60×110 box, fingers up;
 * the middle fingertip (FLAT_TIP) is the point that lands on the stop card. Colours come from the
 * player's skin, as in the classic look: skin tone and sleeve, or the robot's metal for bots.
 */
export const FLAT_HAND_W = 60;
export const FLAT_HAND_H = 110;
export const FLAT_TIP = { x: 28, y: 4 } as const;

export const FLAT_HAND_PATH =
  "M13 46 L13 16.5 A4.5 4.5 0 0 1 22 16.5 L22 38 L23.5 38 L23.5 8.5 A4.5 4.5 0 0 1 32.5 8.5 L32.5 38 " +
  "L34 38 L34 13.5 A4.5 4.5 0 0 1 43 13.5 L43 40 L44.5 40 L44.5 23.75 A3.75 3.75 0 0 1 52 23.75 " +
  "L52 62 C52 74 44 80 33 80 L28 80 C20 80 15 76 11 69 L3 52 A4.5 4.5 0 0 1 10.5 47.5 L13 52.8 Z";
/** the sleeve: a plain rectangle over the wrist */
export const FLAT_SLEEVE = { x: 13, y: 74, w: 39, h: 36 } as const;
/** where the lighter palm shows on a palm-up hit */
export const FLAT_PALM = { cx: 31, cy: 58, rx: 12, ry: 14 } as const;

export interface FlatColours {
  readonly skin: string;
  readonly sleeve: string;
  /** the palm, a little lighter than the back */
  readonly palm: string;
}

const ROBOT: FlatColours = { skin: "#9aa9a8", sleeve: "#46464c", palm: "#c4d2d0" };

export function flatColours(skin: HandSkin = DEFAULT_SKIN): FlatColours {
  if (skin === "Robot") return ROBOT;
  const tone = SKIN_TONES[skin.Human.tone] ?? SKIN_TONES[1];
  const sleeve = SLEEVES[skin.Human.sleeve] ?? SLEEVES[0];
  return {
    skin: tone?.base ?? "#c68452",
    sleeve: sleeve?.light ?? "#7a66a8",
    palm: tone?.light ?? "#dca070",
  };
}
