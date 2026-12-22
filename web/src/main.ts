import "$theme/global.css";
import "$theme/minimal.css";
import { mount } from "svelte";
import App from "$app/App.svelte";
import { installScratches } from "$theme/art/scratches";
import { installRuleArt } from "$theme/art/scans";

installRuleArt();
installScratches();

const target = document.getElementById("app");
if (!target) throw new Error("missing #app mount point");

mount(App, { target });

// dev only: ?bench=<collector URL> runs a performance measurement and posts the results there
const bench = import.meta.env.DEV ? new URLSearchParams(location.search).get("bench") : null;
if (bench) void import("$app/bench").then((m) => m.runBench(bench));
