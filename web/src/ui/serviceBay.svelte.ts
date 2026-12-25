import { session } from "$app/session.svelte";

/**
 * The panel in the sidebar's wall and its four screws. A screw turns out and drops; without any, the
 * panel still sits in its slot. A click takes it out and down, and it stays there until somebody
 * puts it back. Kept outside
 * the component, so it is as you left it when you come back to the tab.
 */
type Screw = "in" | "turning" | "out" | "returning";
type Panel = "held" | "loose" | "leaving" | "off" | "returning";

export const SCREW_MS = 1150;
export const LEAVE_MS = 1250;
/** back up into its slot, then the screws go in */
export const RETURN_MS = 900;
export const SCREW_IN_MS = 800;

/** how long a move takes: with animations off, nothing is waited for */
const ms = (time: number): number => (session.settings.animations ? time : 0);

class ServiceBay {
  screws: Screw[] = $state(["in", "in", "in", "in"]);
  panel: Panel = $state("held");

  unscrew(i: number): void {
    if (this.screws[i] !== "in") return;
    this.screws[i] = "turning";
    session.sfx("ratchet");
    setTimeout(() => {
      this.screws[i] = "out";
      session.sfx("clink");
      if (this.screws.every((s) => s === "out")) this.panel = "loose";
    }, ms(SCREW_MS));
  }

  takeOff(): void {
    if (this.panel !== "loose") return;
    this.panel = "leaving";
    session.sfx("clunk");
    setTimeout(() => {
      this.panel = "off";
      session.sfx("clunk");
    }, ms(LEAVE_MS));
  }

  putBack(): void {
    if (this.panel !== "off") return;
    this.panel = "returning";
    setTimeout(() => {
      session.sfx("clunk");
      session.sfx("ratchet");
      this.screws = this.screws.map(() => "returning" as const);
    }, ms(RETURN_MS));
    setTimeout(
      () => {
        this.screws = this.screws.map(() => "in" as const);
        this.panel = "held";
      },
      ms(RETURN_MS + SCREW_IN_MS),
    );
  }
}

export const serviceBay = new ServiceBay();
