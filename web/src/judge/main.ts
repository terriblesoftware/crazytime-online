import "$theme/global.css";
import "$theme/minimal.css";
import { mount } from "svelte";
import Judge from "./Judge.svelte";

/** `just judge`: a page of its own for judging written rounds, never part of the game's build */
const target = document.getElementById("app");
if (!target) throw new Error("missing #app mount point");
mount(Judge, { target });
