import js from "@eslint/js";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";
import svelteConfig from "./svelte.config.js";

/**
 * Architectural layers (docs/PLAN.md §4). Each layer may only import the layers listed here,
 * so the invariants hold by construction instead of by discipline:
 * - `model` and the input FSMs are pure (no IO, no rendering).
 * - renderers (`ui`, `scene`) never talk to the network directly; they go through `app`.
 * - only `app` (the composition root) wires everything together.
 */
const ALLOWED = {
  protocol: [],
  lib: [],
  i18n: [],
  theme: ["protocol", "lib"],
  model: ["protocol", "lib"],
  net: ["protocol", "lib"],
  input: ["protocol", "lib"],
  // the string catalog (i18n) is plain data: every layer that shows words may read it
  director: ["model", "protocol", "i18n", "lib"],
  audio: ["director", "model", "protocol", "theme", "lib"],
  scene: ["director", "model", "input", "protocol", "theme", "i18n", "lib"],
  // the 3D space the game happens in (backdrop, arrival): three.js lives only here
  space: ["theme", "lib"],
  ui: ["app", "model", "director", "input", "protocol", "theme", "space", "i18n", "audio", "lib"],
  // rounds for a person to judge (`just judge`): a page of its own, not part of the game
  judge: ["model", "protocol", "theme", "ui", "i18n", "lib"],
  app: [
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
  ],
};
const LAYERS = Object.keys(ALLOWED);

/** third-party libraries confined to one layer */
const CONFINED = { "pixi.js": "scene", howler: "audio", three: "space" };

/** @param {string} layer */
function layerRules(layer) {
  const forbiddenLayers = LAYERS.filter((other) => other !== layer && !ALLOWED[layer].includes(other));
  const forbiddenLibs = Object.entries(CONFINED).filter(([, home]) => home !== layer);
  return {
    files: [`src/${layer}/**/*.{ts,svelte}`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: forbiddenLibs.map(([name, home]) => ({
            name,
            message: `${name} may only be imported inside src/${home}.`,
          })),
          patterns: [
            ...forbiddenLibs.map(([name, home]) => ({
              group: [`${name}/*`],
              message: `${name} may only be imported inside src/${home}.`,
            })),
            ...(forbiddenLayers.length > 0
              ? [
                  {
                    group: forbiddenLayers.flatMap((other) => [`$${other}`, `$${other}/*`]),
                    message: `src/${layer} may only import: ${ALLOWED[layer].join(", ") || "(nothing)"}.`,
                  },
                ]
              : []),
            {
              group: ["../*", "../**"],
              message: "Import other layers via their $alias, not parent-relative paths.",
            },
          ],
        },
      ],
    },
  };
}

export default ts.config(
  { ignores: ["dist", "node_modules", "src/protocol/generated"] },
  js.configs.recommended,
  ...ts.configs.strictTypeChecked,
  ...svelte.configs.recommended,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        extraFileExtensions: [".svelte"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // every switch over a union (e.g. ServerMessage) must handle all variants
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      // `onclick={() => doSomething()}` is the idiomatic Svelte handler
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts"],
    languageOptions: { parserOptions: { parser: ts.parser, svelteConfig } },
  },
  {
    files: ["*.config.{js,ts}"],
    extends: [ts.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  ...LAYERS.map(layerRules),
);
