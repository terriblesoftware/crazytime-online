import type { LobbyModel } from "$model/model";
import { TableScene, type Spot } from "$scene/table";
import { session } from "$app/session.svelte";

export interface TableHandle {
  setModel(lobby: LobbyModel | null): void;
  setUrgency(urgency: number): void;
  isOverOwnPile(clientX: number, clientY: number): boolean;
  isOverTarget(clientX: number, clientY: number): boolean;
  ownPileTop(): number | null;
  spots(): readonly Spot[];
  destroy(): void;
}

/** the first table's slow setup, done ahead (call while idle) */
export function warmTable(): Promise<void> {
  return TableScene.warmUp();
}

/** Mounts the Pixi table into `host` and wires it to the session's cues. */
export async function mountTable(
  host: HTMLElement,
  hooks: { ownPile(): void; targetHover(over: boolean): void },
): Promise<TableHandle> {
  const scene = await TableScene.create(host, {
    ...hooks,
    sound: (name) => {
      session.sfx(name);
    },
  });
  const stop = session.onCue((cue) => {
    scene.play(cue);
  });
  const stopMotion = $effect.root(() => {
    $effect(() => {
      scene.setAnimations(session.settings.animations);
    });
    $effect(() => {
      const { bigText, plainLetters } = session.settings;
      scene.setReading({ big: bigText, plain: plainLetters });
    });
  });
  return {
    setModel: (lobby) => {
      scene.setModel(lobby);
    },
    setUrgency: (urgency) => {
      scene.setUrgency(urgency);
    },
    isOverOwnPile: (x, y) => scene.isOverOwnPile(x, y),
    isOverTarget: (x, y) => scene.isOverTarget(x, y),
    ownPileTop: () => scene.ownPileTop(),
    spots: () => scene.spots(),
    destroy: () => {
      stop();
      stopMotion();
      scene.destroy();
    },
  };
}
