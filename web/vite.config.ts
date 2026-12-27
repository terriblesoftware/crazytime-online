import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";
import web from "./package.json" with { type: "json" };

const LAYERS = [
  "app",
  "protocol",
  "net",
  "model",
  "director",
  "scene",
  "space",
  "input",
  "ui",
  "audio",
  "theme",
  "i18n",
  "lib",
] as const;

export default defineConfig({
  plugins: [svelte()],
  define: { "import.meta.env.VITE_VERSION": JSON.stringify(web.version) },
  resolve: {
    alias: Object.fromEntries(
      LAYERS.map((layer) => [
        `$${layer}`,
        decodeURIComponent(new URL(`./src/${layer}`, import.meta.url).pathname),
      ]),
    ),
  },
  // judge.html (dev only: a build has only index.html) asks `just judge`'s own server
  server: { proxy: { "/judge/api": "http://127.0.0.1:1299" } },
  test: {
    globals: true,
    include: ["src/**/*.test.ts"],
  },
});
