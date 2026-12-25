import { warmTable } from "$app/table.svelte";
import { drawClockwork } from "$space/clockwork";
import { warmHatch } from "$space/keyHatch";
import { bayDoor } from "$theme/art/bayDoor";
import { warmFonts } from "$theme/warmFonts";

/**
 * The slow first-time work of the classic game screen (graphics contexts, shaders, fonts), each part a
 * tenth of a second or more in which nothing on the page moves. Done one by one while the start
 * screen sits idle; what is left when you enter a lobby is done before the arrival plays (ui/Arrival).
 */
const PARTS: readonly (() => unknown)[] = [
  () => void warmFonts(),
  // (mostly waiting for the card pictures: the others need not wait for it)
  () => void warmTable(),
  bayDoor,
  warmHatch,
  () => drawClockwork(0),
];

const idle = () =>
  new Promise<void>((resolve) => {
    if ("requestIdleCallback" in window) requestIdleCallback(() => resolve(), { timeout: 4000 });
    else setTimeout(resolve, 300);
  });
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

let started = 0;
let hurry: () => void = () => undefined;
const hurried = new Promise<void>((resolve) => (hurry = resolve));
let running: Promise<void> | null = null;

async function run(): Promise<void> {
  for (let part = PARTS[started]; part; part = PARTS[started]) {
    await Promise.race([idle(), hurried.then(frame)]);
    started++;
    try {
      part();
    } catch (error) {
      console.warn("not prepared ahead:", error); // it is made when it is needed
    }
  }
}

/** on the start screen (again, after leaving a lobby: each game uses up the table set up for it) */
export function warmUp(): void {
  if (running) void idle().then(warmTable);
  else running = run();
}

/** everything that is not done yet, now */
export async function warmUpNow(): Promise<void> {
  hurry();
  await (running ??= run());
  await warmTable();
}
