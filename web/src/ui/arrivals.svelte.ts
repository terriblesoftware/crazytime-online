import { SvelteSet } from "svelte/reactivity";

/**
 * Rule cards on their way to the rules rack: shown in the centre reveal, then flying into their
 * slot. Until a card lands its slot stays empty, so it is never in two places at once.
 */
export const arriving = new SvelteSet<number>();
