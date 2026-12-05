# Chaoz Time

A real-time multiplayer clock-counting card game for the browser (working title).

- `server/` — authoritative game server (Rust, axum, WebSockets). Forked from the original hand-written
  game server; known issues inherited from it are tracked in `server/KNOWN_ISSUES.md`.
- `web/` — client (TypeScript, Svelte 5, PixiJS). Protocol types in `web/src/protocol/generated/` are
  generated from the server and never edited by hand.
- `docs/PLAN.md` — the plan; `docs/wireframes/` — interactive grey-box wireframe from planning.

## Development

```sh
nix develop          # toolchains: rust, node, pnpm, just, playwright browsers
cd web && pnpm install && cd ..
just check           # all quality gates
just server          # run the game server on :1212
just web             # run the client dev server
```

After changing any server wire type run `just gen` and commit the regenerated files.
