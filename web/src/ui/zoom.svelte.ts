import { session } from "$app/session.svelte";

/**
 * The whole UI is laid out for one reference screen and scaled to fit the real one, so it looks
 * the same on every screen: only the aspect ratio changes the layout, never the pixel count.
 * - Classic: always scaled to the reference (up on big screens, down on small laptops).
 * - Minimal, wide layouts: scaled up on big screens, never down (a landscape phone keeps its own
 *   compact layout).
 * - Minimal on a phone held upright: not scaled; that layout is made for the phone's own size.
 * Applied as CSS zoom on the app (App.svelte); the classic table's renderer reads it to stay sharp.
 */
export const REFERENCE = { width: 1600, height: 1000 } as const;

class Zoom {
  #width = $state(innerWidth);
  #height = $state(innerHeight);

  constructor() {
    const measure = () => {
      this.#width = innerWidth;
      this.#height = innerHeight;
    };
    addEventListener("resize", measure);
    // a phone's address bar sliding in or out, or the phone turned: not every browser tells the
    // window of it (or tells it before the size has changed)
    window.visualViewport?.addEventListener("resize", measure);
    addEventListener("pageshow", measure);
  }

  /** how much the UI is scaled */
  get value(): number {
    const fit = Math.min(this.#width / REFERENCE.width, this.#height / REFERENCE.height);
    if (session.settings.look === "classic") return fit;
    if (this.#height > this.#width) return 1;
    return Math.max(1, fit);
  }
  /**
   * how much the popups over everything are scaled (the theme chooser, toasts, the connection
   * banner): like the app, but never down (they must stay readable on a phone, whatever look)
   */
  get overlay(): number {
    return Math.max(1, this.value);
  }
  /** the screen in the UI's own (unscaled) pixels */
  get width(): number {
    return this.#width / this.value;
  }
  get height(): number {
    return this.#height / this.value;
  }
}

export const zoom = new Zoom();
