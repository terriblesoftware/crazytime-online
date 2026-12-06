import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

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
  resolve: {
    alias: Object.fromEntries(
      LAYERS.map((layer) => [
        `$${layer}`,
        decodeURIComponent(new URL(`./src/${layer}`, import.meta.url).pathname),
      ]),
    ),
  },
  test: {
    globals: true,
    include: ["src/**/*.test.ts"],
  },
});
