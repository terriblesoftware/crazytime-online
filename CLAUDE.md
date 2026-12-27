# Working on Chaoz Time

Read `docs/PLAN.md` first. It is the approved spec; decision IDs (Dn) refer to its appendix.

## Hard rules
- The server is authoritative. The client never computes turns, expected moves, active rule effects,
  correctness, winners/losers or timeouts. It may project card counts from events.
- Game-rule behaviour changes in `server/` must be confirmed with the user before implementing.
- `~/repos/crazytime-server` (the user's original) is read-only reference: never modify it.
- Card art: by the user's decision (2026-12-05, supersedes D1 for cards), the card faces, card back,
  rule card art and stop card are cropped from scans of the physical game
  (`tools/crop_cards.py` → `web/public/art/cards/`). Everything else stays original, and the title
  stays "Chaoz Time" in code and UI. The raw scans in `inspiration/` stay git-ignored.
- Git: Claude is the sole author and committer (repo-local config). Never use the user's identity.

## Architecture invariants (enforced by ESLint layer rules in web/eslint.config.js)
1. Only the reducer in `src/model` changes the game model; it is pure and synchronous.
2. `src/ui` and `src/scene` never import `src/net`; `src/app` is the composition root.
3. Every switch over a union (e.g. `ServerMessage`) is exhaustive.
4. Local interaction state machines (`src/input`, `src/net`, `src/director`) are discriminated unions
   with pure transition functions and unit tests.
5. `pixi.js` only in `src/scene`; `howler` only in `src/audio`; `three` only in `src/space` (the 3D space
   scene behind everything).
6. Art, sounds and UI strings come from manifests/catalogs (`src/theme`, `src/audio`, `src/i18n`).
7. Import other layers via `$layer/...` aliases, never `../`.

## Workflow
- `nix develop`, then `just check` before every commit.
- Wire type changed? `just gen`, commit the generated files with the change.
- Web dependencies changed? `just nix-build`; on a hash mismatch put the new hash in `nix/web.nix`.
- Releasing: only when the user says so, with `just release X.Y.Z` (README, "Releasing"); never change
  the version by hand. The first public release is 0.1.0.
- `RULES_VERSION` goes up in the commit that makes the server judge any round differently (`just replay`; the user judges the
  differing rounds with `just judge`, which makes them tests on their computer: the
  decisions stay out of the repo),
  `API_VERSION` when an older page could no longer be played with (README, "Versions"). Additions don't
  raise it: a page must pass over messages, skins etc. it does not know.
- Durations on the wire are integer milliseconds (`server/src/wire.rs`).
