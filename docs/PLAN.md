# Chaoz Time — Frontend + Server Fork Plan

> Status: **FINAL DRAFT for approval.** Decision IDs (Dn) trace back to the Q&A; the full log is in the appendix.
> Wireframe reference (v5): https://claude.ai/artifact/XGAPot3MNbgKq8ubHnSSz2
> (source: scratchpad `wireframes/chaoz-wireframes.html`; copied into `docs/wireframes/` in Phase 0).

## 1. Context

The user hand-wrote a Rust/axum WebSocket server (`~/repos/crazytime-server`) implementing their digital
interpretation of a real-time clock-counting card game (mechanics from the KOSMOS game "Crazy Time").
Two vibe-coded frontends failed. Goal: an excellent, tasteful, smooth, long-lived web game, plus a
**Claude-owned fork** of the server (the user's repo stays free of AI code).

Non-negotiables:
- **Server is authoritative.** The client never computes turns, expected moves, active effects, correctness,
  winners/losers or timeouts. It may project card counts from events.
- **Original identity**: working title **"Chaoz Time"** (one constant), all art original (D1).
  *Amended 2026-12-05 (D71):* card faces, back, rule cards and stop card use the user's scans of the
  physical deck; each time card is its own image and the corner digits are drawn by the client.
- **Gameplay feel + UX first** on placeholder art; stylized art is the last phase, and must drop in
  without code changes (D26).
- Desktop landscape first; layout/input layers ready for phone later (D3).
- Elegant, simple, state-machine-driven code; tests that catch edge cases; Claude **watches real rendered
  play** while tuning (D43).

## 2. Game model (from the server — source of truth)

- **Lobby → Game → Match → Round** (UI uses these words, D5). Round = run until someone loses the pile.
  Match = until someone declares "I won" with an empty stack; a new rule is added at match end.
- Actions: `Move(CountAndLayCard(Count) | Count(Count) | LayCard)`, `Hit(Single|Double|UpsideDown)`,
  `ReportError`, `DeclareWin`. `Count` = 00:00–19:30 in half hours + `NameOfThisRule` (a literal utterance:
  the player *says* "the name of this rule", D6).
- Every action is accepted and broadcast; errors stay silent until reported; the latest error-maker loses
  (with reaction-time grace). Faulty report → reporter loses. Faulty "I won" → declarer loses.
- 63 cards, 8 clock types; 2 default rules (sync-hit; time machine reverses **counting direction only**,
  D45) + random criteria × effect pairs; ≥2 criteria at once = short circuit.

## 3. Product spec

### Screens
- **Start** (D23): wordmark; one row `[CODE][JOIN]`; full-width `[HOST GAME]`. Local code validation
  (6 chars, alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`). Invite link `/#CODE` auto-joins (D24).
  No name gate (D59).
- **Lobby** (D24, D58, D69): full-screen grid of player tiles (still hand sprite + name, HOST badge),
  big code, copy-link button (fixed width), QR popover (D30). Host: START GAME (≥3 players; UI caps at 12).
  CHANGE NAME any time. Collapsible right sidebar.
- **Game** (D11, D52): `rules column (all leftover width) | square game view (full height) | collapsible
  sidebar`. Waiting-for-match overlay blurs only the square (D32). Late joiners spectate read-only with a
  "you'll join next match" banner (D33).

### Right sidebar tabs
Match (seat order, you highlighted, offline dimmed) · **Log** (D70) · Lobby (players, host, kick /
make-host menu for host, "longest-staying becomes host" note, D60) · Lobby settings (all fields, plain
inputs, seconds, host-only, D40) · Client settings (name, music/SFX volume, server address disabled
while in a lobby, controls list).

### Rules column (D25, D46, D80)
A riveted machine wall. Top: a rack of recessed slots holding the criteria cards (hard plastic with a
thin dark rim). Below: a dispenser (a long, thin ADD RULE bar with the text engraved, over the output
mail slot; host only) beside a 3D card reader holder with a ledge, sitting on a rack-mounted CRT
(handles, knobs, sticker). The CRT is a canvas tube (curved glass, scanlines, vignette, flicker,
glare): switched off (dark glass, with the classic line-to-dot shutdown) while the reader is empty,
switched on with the rule's red effect card (text snapped to crisp pixels) while a card is in it;
swapping cards keeps it on; it never changes size. Clicking a rule moves it into the reader (its rack slot stays empty); clicking the bare
wall, the card itself or Esc ejects it; clicking another rule swaps it; hovering does nothing. Cards
can be picked up and dragged (the card follows the pointer, `$input/cardDrag`) into the reader or the
shredder: an open thin slot that takes any number of cards, in layers, each at a scattered place (host; the two built-in rules
are refused). Clicking the shredder feeds it
the card in the reader. Either way the card waits in the slot (one answer covers all waiting cards, which then go in one after the other) while a green ✓ and a red ✗ key appear on
the blank metal beside it, with an "Are you sure?" note popping out above them; on ✓ the card is
pulled into the wall jerkily (nothing comes out: the shredder is inside the wall) and its rack slot
goes at once, and so does the rule: a shredded card never comes back (`$input/shredder`). Then a cooling grille. ADD RULE pushes a card back out of the
dispenser's slit. New rule (`RuleAdded`): centre reveal of both cards with flip, skippable by
click/key, then that very card flies into its rack slot, which stays empty until it lands (never two
copies; the reader is left as it was).
Over the ADD RULE bar is a locked hatch (user, 2026-12-23; host only, `ui/hatch`): click the keyhole and a
key goes in and turns, the hatch swings open (`space/keyHatch.ts`) and the screen moves in with it,
all in 1.2 s. Behind it lie two piles, one card thick for every green and red card that is not in a
rule; the mouse's height goes through a pile and shows that card, a click drops it into the
slot under the pile, and ADD RULE (outside: a random rule) makes a rule of the two
(`AddChosenRule`; the server refuses cards already in play), as many as you like. The host sees no reveal of
these. Esc, the × or a click outside goes back. Classic look only.

### Game square
- **Table** (D22): regular N-gon (3→hexagon, 4→octagon, ≥5 one edge per seat), metal rail + gem rivets;
  you at the bottom, next player to your left. Per seat: hidden pile (edges stepped toward owner) and
  revealed pile in front (only top face visible). No names/counts at seats. Card size shrinks above 8.
- **Centre target** same size as cards, no icon; hover raises your right hand; click = Single hit (D55).
- The corners are those of the whole room between the panels, not of the square (D125).
- **Portal clock** top-left: decorative; speeds up and pulses in the last 4 s (D17, D37). It gives
  nothing away about the counting (D101).
- **Card pool** top-right. **ERROR** button bottom-left (D20). **Count clock** bottom-right (D47, D50).
- **I WON!** button only when your hidden pile is 0 (D19).
- Speech bubbles on the owner's left of their pile, tiny name tag, above flying cards (D18, D64).

### Count clock (D15, D47)
States: **off** (black) → **ready** (blinking underscore) → digits/phrase. Opens on Space, click on the
LCD, or click on own pile. Digits auto-format (`1`→01:00, `13`→13:00, `123`→12:30, `013`→01:30);
unrepresentable values (e.g. 15:50, 20:00) shown red and never sent. `N` or `T` = "the name of this rule".
Enter / card button = say + lay; Shift+Enter / megaphone = say only; empty + lay = lay only; Esc = off.

### Hit gesture (D16, D48, D56, D65, D66)
Hidden by default. Cursor enters the trigger strip along the bottom of the room (~6.5 % of the square) → hands rise at fixed
positions. Zones by x: left (to the edge) = **both hands**, middle = **one hand**, right = **palm up**
(right hand rolls 180° around its pinky edge, ending one hand-width further right). The hands only open in
the left/middle zones; palm up is reached only by sliding right from an open hand, so reaching down for the
clock never raises them (user feedback, 2026-12-05). Click = hit; rising above the top of your own pile
closes. Priorities: ERROR button always wins (hands step aside over it, and in all of its corner, D126); palm-up wins over the clock once
open; clicking your own pile wins over a hit. In-game, LEAVE LOBBY (with confirm) sits at the bottom of the
sidebar.

### Round end (D13, D53, D61, D62, D67)
Any report → full-screen red **ERROR!** splash (~1 s) for everyone → verdict panel: title (Error reported
· Hit last · Timeout · Invalid win declaration · Invalid error report), "<name> takes the cards" + reason,
"See errors made" when relevant → pickup animation (revealed cards gather, loser's share to their pile,
rest to pool). Between rounds: auto-start countdown with host PAUSE/PLAY (pause persists), or host START
ROUND when auto-start is off. Round-end UI clears when the next round starts. Matches do not start
on their own by default (auto start match is off; the host starts them), and the next-match box
shows the invite (code, copy link, QR) so people can be brought in first.

### Keyboard (D41)
Space open clock · F one hand · D both hands · G palm up · E ERROR · W I won (only at 0 cards).
In clock: 0–9 · N · Backspace · Enter · Shift+Enter · Esc. Keymap is a table (rebinding later).
Digit-anywhere auto-open: not now (D29).

### Audio (D21, D63)
Music loops in game (none for now: the placeholder was removed 2026-12-23, the user replaces it;
`AUDIO_MANIFEST.music`); separate music/SFX volume, by default music 0 (there is none) and effects 50% (user, 2026-12-24). SFX set: button thocks, LCD beeps, tick/tack (last 4 s),
error buzzer, card flip, hit thump, rule-reveal sting. Placeholders: `knas-time-web/assets/*.opus`
(user's) + synthesized; final audio from the user. Asset manifest makes swaps trivial.

### Feel spec (initial targets, tuned in Phase 4)
| Moment | Target |
|---|---|
| Card reveal (D57) | one motion, ~950 ms: lift + flip + turn upright + zoom to ~24 % of square near own seat (250 ms), hold (~440 ms), land on revealed pile (260 ms). Must show the face (no CSS filter on 3D elements). |
| Hit | hand flies in from seat direction 140 ms, fingertips on target, target bump; hands stack in hit order |
| Hand menu | rise 200 ms spring; palm roll 340 ms |
| ERROR splash → verdict | 1000 ms; verdict auto-hides at ~5 s unless expanded |
| Pickup | 850 ms per card, 22 ms stagger, via centre |
| Rule reveal | flips at 350/650 ms, auto-continue 6.5 s, skippable |
| Bubbles | pop 180 ms (stepped), live 2.6 s, fade 0.4 s |
| Tick-tack | last 4 s: one tick/tack + red edge pulse per second |

Director rule: animation never delays truth. A new event fast-forwards whatever would conflict
(e.g. the next reveal ends the previous hold); a snapshot cancels everything and jumps to state.

## 4. Architecture

```
crazytime-online/                  git monorepo (D4)
  flake.nix                        dev shell: rust toolchain, node, pnpm, playwright browsers
  server/                          Rust fork (axum, tokio)
    src/protocol.rs                ALL wire types, #[derive(ts_rs::TS)] → web/src/protocol/generated/
    src/bots/                      dev bots (feature `dev-bots`, D39)
  web/                             Vite + Svelte 5 + TypeScript (strict)
    src/protocol/                  generated types (never hand-edited) + typed command builders
    src/net/                       socket FSM: idle→connecting→open→(dropped→reconnecting≤15s)→lost;
                                   seq tracking; gap → FetchLobbyInfo → snapshot; token persisted
                                   a dead line closes nothing, so after 4 s of quiet it sends `Ping` and
                                   without an answer (`Pong`) in 5 s reconnects (`liveness.ts`); the server
                                   drops a silent connection after 15 s, then holds the seat for 15 s more
    src/model/                     pure reducer (Model, ServerMessage) → Model, exhaustive; selectors
                                   (seat layout, projected card counts, log entries)
    src/director/                  events + model diffs → timeline of scene commands (queue, priorities,
                                   fast-forward, cancel on snapshot); also drives SFX cues
    src/scene/                     PixiJS v8 table: polygon, piles, cards, hands, bubbles, portal, target
    src/input/                     FSMs: count clock, hit gesture, keymap; pointer-priority resolver
    src/ui/                        Svelte: Start, Lobby, Game shell, sidebars, rules column, overlays
    src/audio/                     Howler wrapper, manifest, tick-tack scheduler (clock-offset aware)
    src/theme/                     design tokens + art manifest (cards, hands, rail, backgrounds)
    src/i18n/                      English message catalog (D42)
  e2e/                             Playwright: real server + dev bots, scripted scenarios, screenshots
  docs/                            PLAN.md (this plan), wireframes/, feel-spec.md
```

Invariants (enforced by structure + lint rules):
1. Only the reducer writes the Model; it's pure and synchronous.
2. Renderers (Svelte, Pixi) read Model + director output only; they never import `net/`.
3. Every `ServerMessage` variant is handled with an exhaustive `switch` (`never` check).
4. Local FSMs are discriminated unions with pure transition functions + unit tests (D10).
5. No game-rule logic in TypeScript (no turn/expected-move/winner computation).
6. Art, sounds, strings come from manifests/catalogs, never inline.
7. Pixi is confined to `scene/`; Svelte never touches Pixi objects directly (D8).

## 5. Server fork changes (`server/`)

Protocol / features:
- Copy `~/repos/crazytime-server` into `server/` (fresh history, attribution note in README).
- All wire types in `protocol.rs` with `ts-rs` export; **durations as integer milliseconds**; every packet
  carries `server_time` (client clock-offset estimate for tick-tack/countdowns).
- `LobbyInfo.players: Vec<PlayerInfo { id, name, online, joined_at }>` in join order (online status in
  snapshot; spectators = lobby players not in the match).
- `MatchInfo.players` as an ordered `Vec` (stable seat order; currently built from a `HashMap`).
- Usernames: `SetName(String)` → `PlayerRenamed { id, name }`; unique per lobby (case-insensitive),
  1–20 chars, default `Player #N` (D59).
- Host leaves → longest-staying player becomes host (D60). Kick implemented. Host can cancel a match.
- Auto-start match/round implemented with round/match IDs on timers (no stale timers);
  `RoundScheduled { starts_at }` for synced countdowns; `SetAutoStartPaused(bool)` →
  `AutoStartPausedChanged(bool)` (D61).
- Timeouts (D36): Moves chain → expected player; Hit chain → all non-hitters; unreported error → everyone.
  `RoundTerminationType::Timeout(Vec<PlayerId>)`; cards split round-robin, each capped at max pickup,
  leftovers to pool; one `PlayerPickedUpRevealedCards` per loser; next starter random among losers.
- Leaving mid-round with ≥3 left → `RoundVoided` (leaver's cards to pool, others' revealed cards back under
  their own piles) (D38); <3 → match cancelled.
- Settings validation (bounds, non-negative durations, cards per player feasible).

Robustness: fix every panic in `bugs_todo.txt` (reconnect races, unwraps after leave, div-by-zero);
`revealed_card_stacks` cleaned on leave; last-player leave broadcasts; errors for silent no-ops.

Dev bots (D39): in-process players with policies (correct / error rate / hit delay distribution / idle),
added by the host (on by default, D102).

Any further rule-behaviour change is confirmed with the user first.

## 6. Phases & acceptance criteria

**Phase 0 — Scaffold.** git init; flake dev shell; pnpm workspace; `server/` imported and building;
`web/` Vite + Svelte 5 + Pixi + strict TS; ts-rs generation script; one `check` command running
rustfmt, clippy `-D warnings`, cargo test, tsc, ESLint, Prettier, Vitest, drift check; `docs/` with this
plan, wireframe, and a repo `CLAUDE.md` stating the invariants.
✔ `check` passes on a clean clone; changing a Rust wire type without regenerating fails `check`.

**Phase 1 — Server fork.** Everything in §5, with unit tests for each rule path (timeouts, splits,
voiding, host succession, renames, pause/countdown, settings validation) and bot-driven integration tests.
✔ A 6-bot match plays to completion 100× in CI without panics; every new message covered by tests.

**Phase 2 — Client core.** `net/`, `model/`, `director/` skeleton, `input/` FSMs, `protocol/` builders;
golden tests: recorded bot sessions replayed through the reducer; sequence-gap → resync; snapshot replaces
state mid-animation; reconnect within grace.
✔ Reducer tests cover every `ServerMessage` variant; FSM transition tables fully tested.

**Phase 3 — Playable grey-box.** All screens and the game view per §3 on placeholder art (wireframe v5
look), wired to the real server; dev panel to add bots. Claude plays matches against bots in a real
browser (Playwright recordings + screenshots) and fixes what it sees.
✔ Full flow host → lobby → game → several matches with 3–12 players; every interaction in §3 works;
E2E scenarios for each round-end type pass with screenshots reviewed.

**Phase 4 — Feel pass.** Tune every row of the feel spec while watching recorded play; audio integration
with placeholders; performance budget (60 fps on a mid laptop at 12 players).
✔ User play-test sign-off on feel.

**Phase 5 — Style.** Style exploration (pixel / painted / hybrid mockups, D27) → chosen direction →
original art for cards, back, hands (skin-ready, D12), rail, portal, backgrounds, UI chrome via manifests.
✔ Swapping the art manifest changes the look with zero code changes.

**Phase 6 — Deploy.** Static web build (configurable default endpoint) + server container/binary with
CORS; deployment notes (D35).

Extensive QA happens throughout Phases 3–5 (user: "lots of issues can be fixed later by extensive QA").

## 7. Verification (how we know it works)

- `check` (Phase 0) on every change.
- Server: `cargo test` (rules, termination paths) + bot integration matches.
- Client: Vitest for reducer (all variants), FSMs, formatters (`fmt` cases incl. 13, 013, 123, 1930, 2000),
  geometry (3–12 seats), director ordering/cancellation.
- E2E: Playwright against a real server with bots — scripted scenarios: sync hit, palm/both-hands rules,
  error report valid/invalid, timeout (each chain type), invalid win, leave mid-round (void), host
  succession, reconnect within 15 s, sequence gap resync, late joiner spectating. Screenshots/video kept
  as artifacts; Claude reviews them visually each iteration.

---

## 8. Mistakes, hits and normal play in one rule engine
The user's design (they wrote `server/src/game/round.rs` and `rules.rs` by hand and want it as elegant as possible;
nothing here changes without them), in full since 2026-12-26 (D121): the first mistake starts a stack of errors and keeps
the round as it was before it. From then on every action is
1. a mistake, if the reaction time after the first mistake has passed;
2. else a mistake, if it is wrong in the kept round;
3. else right, and it carries the kept round on, with the rules it triggers.

The round then ends when the mistakes are reported (the latest one loses), when somebody declares a win, or when the time
runs out. So everyone hitting rightly does not end it: the mistake is still the latest one. A win is judged by the kept
round too, where a card laid by mistake is still in the hand. The user also thought of keeping one alternative round per
right move ("parallel universes"); not needed, the kept round always has all the right moves in it.

Accepted by the user as part of the game:
- A right action after the reaction time is a mistake: everyone has the duty to notice.
- Cards laid by mistake are gone when somebody else loses the round. Giving them back would stray too far from the
  tournament rules, and the others could have reported it.
- A loser picks up max(5, cards laid by mistake), not 5 on top of them, which could become 10 or 12 cards when nobody
  notices a mistake for long. Only the amount counts: they are random cards from the shuffled pile, as in real life.
- Restarting a round over and over before the first card costs nothing: kick them.

**To revisit:** only a faultless reporter throws cards away (D120). It may differ from the tournament rules played in real
life; there may be other readings of when to throw a card away. The user chose it because it is simple and makes sense,
and thinks of proposing it for the real tournament rules.

## Appendix A — Decision log

D1 working title Chaoz Time, original art · D2→D27 mockups first, style later · D3 desktop first,
mobile-ready · D4 monorepo, fork free to evolve · D5 Round/Match/Game · D6 "name of this rule" is an
utterance · D8 TS + Vite + Svelte 5 + Pixi + Howler, ts-rs types · D9 layered architecture · D10 hand-rolled
FSMs · D11 three-column layout, collapsible sidebar · D12 usernames, no player colours, hand skins later ·
D13 short verdict + expandable errors, host can hold next round · D14 server rules only; correct-report
reward setting animates cards to pool · D15 count input · D16 hit gesture · D17 decorative portal ·
D18 others' actions (bubbles, flips, hands) · D19 I won only at 0 · D20 ERROR + hotkey · D21 placeholder
audio · D22 N-gon table · D23 start screen · D24 lobby (ready-up later removed, D58) · D25 skippable centre
rule reveal · D26 feel first, art last · D29 no digit-anywhere for now · D30 QR popover · D31 static
placeholder background · D32 contextual host tools · D33 late joiners spectate · D34 subtle net status ·
D35 static web + separate server, endpoint setting · D36 timeout rules + split · D37 4 s tick window ·
D38 void round on leave · D39 dev bots · D40 plain settings · D41 hotkeys · D42 i18n-ready English ·
D43 quality gates + watching real play · D44 fork features before grey-box UI · D45 time machine = count
direction only · D46 confirm rule removal · D47 clock states/buttons · D48 fixed hand zones · D50 clock
bottom-right, small · D51 inspiration_1 as style reference · D52 columns fill viewport · D53 ERROR splash ·
D54 still lobby hands · D55 target hover/click · D56 hand geometry · D57 card reveal motion · D58 no
ready-up · D59 names · D60 host succession · D61 pause · D62 verdict titles · D63 SFX set · D64/D65 input
priorities · D66 trigger strip · D67 clear round UI · D68 rule peek in column · D69 no lobby layout shift ·
D70 action log tab · D71 scanned card art (user decision, amends D1) · D72 deal the whole deck
evenly by default; cards per player is an optional cap · D73 human-like bots (user feedback 2026-12-05):
hits are spotted or missed, the crowd follows the first hand quickly, wrong hits only from real
confusion (misread card, mixed-up rules, unnoticed double rule), wrong hand only when another rule
hits that way; D76 (2026-12-05, replaces D29 and the Space key): the clock needs no turning on,
digits and N type into it any time; Enter says and lays (it needs a typed time); a click on your
pile lays the card, saying the typed time if valid, else just laying (the only way to lay silently); D77 (user decision): at most one
laid card per second per player (LayingTooFast), and a loser picks up at most
max(pickup setting, cards they laid out of turn this round), so dumping cards does not pay;
D78 (user decision, 2026-12-05): no lobby screen and no Game layer: hosting seats you at the table,
which always exists (settings, rules and matches live as long as the lobby); between matches the
whole lobby sits at the table (ghost seats up to three, reshaping as people come and go); leaving
mid-round voids the round while ≥3 remain (else the match); rules persist with a host RESET RULES;
the Lobby tab holds players (with their hands), bots and their difficulty, your name and hand skin
(8 skin tones and an accessory, D114; bots always have robot hands), and the invite (code, link, QR);
D79: every judged mistake carries a traceback from the server (the action and its move number,
what was expected, and the rules behind that expectation with the card that triggered each, plus
double rules that cancelled out; a rule that changed the counting or the turn direction "from now on" stays
among them for as long as that lasts, and two time machines that cancel out leave none, user, 2026-12-24); the verdict shows it straight away and the Log tab keeps it; typing `d3` means d:30 (13 = 01:30, 130 = 13:00) · D75 bot moves come from beliefs: an overlooked new rule, an unnoticed double rule,
a misread card (6/9, 3/8, 1/7, look-alike clocks), rarely a mixed-up rule; the only free slip is
counting past the wrap (13:00, 00:30); no random wrong times; slower reports, never of one's own
mistake · D80 (user idea, 2026-12-05) the rules column is a machine wall with a card reader + CRT,
dispenser and shredder (replaces the hover peek and the ADD RULE tile) · D82 (user decision,
2026-12-05) like laying, hitting is limited to once per second per player (HittingTooFast, no
penalty), so a double hit cannot happen by accident; switching hand type counts as a hit; the two
limits are separate, for bots too: a hit right after laying a card is fine (user, 2026-12-23) · D83 (user request,
2026-12-06) card art is cut as whole cards: 300 dpi renders, each card straightened on its own
outline (lines fitted through the shadow edge; residual tilt < 0.005°), all at one common size
(924.5 px at 300 dpi), white border included, rounded corners (6.71% radius) transparent; plates and
the rule panel re-measured in that frame (tools/card_geometry.py, tools/crop_cards.py) · D84 (user request,
2026-12-06) rule cards are the printed ones, in English (tools/rule_cards.py): the German text is
taken out of the see-through panel (smooth inpainting, not flat white); text rules share bases
(criteria, time, effect, advanced effect), clock-type rules use their clock's own card, the time
machine (no printed card) gets one built from the hourglass card with the portal cut out of a time
card; the client sets Source Sans 3 text in the panel (key phrase bold red, "For Advanced Players"
banner in Source Serif 4, times on flip tiles), shrinking only if it would not fit;
the wording is a client catalogue keyed by the server's English text (i18n ruleCards; a test checks
every server rule is covered); breaks the pixel style on purpose. Stop card: the black-bordered print;
table slots are card-shaped · D85 (user request, 2026-12-06) hovering a revealed card on the table
lifts it up to read (it spins upright and grows to the reveal's size, toward the middle) until the
pointer leaves; while that player's next card is being revealed, hovering their pile instead keeps
the new card up at its reading spot until the pointer leaves (the old one never comes up over it);
display only · D86 (user request, 2026-12-06) the background is one real 3D space
(src/space, three.js, the only layer allowed to use it): a sky painted once into a cube map (violet
nebula, filaments, dust lanes), stars at real depths wrapping round the ship, a black hole with a
lensed shadow and photon ring in a funnel of space-time grid, melted clock meshes, rendered at a third
of the screen with bloom and an ordered-dither finish; the ship drifts so landmarks show parallax, and
relativity (aberration, Doppler) is built in for the time-pressure light-speed effect to come.
Joining/hosting with it: first-person look up at a 3D saucer, beamed up into it, then the bay door
opens slowly and linearly. Backgrounds (performance, slide switch): 3D space / the painted art moving
(2D shader); without the 3D one there is no abduction, only the door (the still painting: D124). The
animations switch is a sideways rocker drawn after a real one (smooth shading, on purpose) · D87 (user's bug report and fix, 2026-12-06) "same time/clock as the previously revealed
card" compare the cards of the last two turns only, and both turns must have laid a card: a turn
without a card (e.g. after "next player should not reveal a card") breaks the pair, so those rules
can no longer keep firing on the same two old cards for the rest of the round · D88 (user idea, 2026-12-07; trial) in the 3D space, distant saucers cross the sky now and then
(decoration, standing for other lobbies; not tied to real ones). The arrival starts with a saucer
swishing in from the side through the upper corner and up out of sight; its beam catches you and you
rise while still looking ahead (beam light from above, dust streaming down past you), then a beat
later you look up and are pulled in · D89 (user request, 2026-12-11) a second look, "minimal", beside
the classic pixel-art one, and the base for phones (src/ui/minimal, theme/minimal.css under html.min).
Same card scans and backs; everything else flat, soft and rounded, one violet accent, dark by
default with a System / Dark / Light switch (user, 2026-12-11), flat background (no 3D space, no
arrival cutscene). Phones (coarse pointer,
small screen) start in it; the first start asks "Choose the look" (Classic, skeuomorphic and
recommended; Minimal, for mobile), and a "switch theme" button in either look's settings asks again; the minimal look's colours switch sits where classic has its background switch. Switching looks happens in place (both read the same session, so the
game carries on). Layout by aspect, not device: tall = rules bar on top (only the green "when" cards,
as in the classic rack; opening one shows both cards and a plain sentence), round table with the seats
in a ring (top card + hidden count + name; the starter marked until the first card, never whose turn
it is), and always-visible controls under the thumbs: BOTH HANDS · HIT · UPSIDE DOWN, ERR, WON, the
typed time (+ RULE NAME), digits 1–5 / 6–0, ⌫ / SAY (megaphone) / LAY (card back) / SAY & LAY; the
menu is a full sheet with the classic sidebar's five tabs. Wide = rules column left, tabs right
(when roomy), the error button under the table's left and the keypad under its right; short
landscape phones stack them beside the table. Hits are flat hand silhouettes (skin tone, plain
forearm) reaching in from the hitter's seat, tips on the stop card, the latest on top; bots' difficulty
is levels 1–4. Mistakes pop up as in classic; tracebacks stay in Menu › Log. One implementation underneath, two
drawings (user, 2026-12-11): the table's state and input (typed time, verdict, splash, banner, rule
reveals, hits, timers, game keys) live in ui/play.svelte.ts, and the sidebar's (tab, picked player,
rule being read, settings draft, what each tab lists and in which order, bot levels, skins, built-in
rules) in ui/panel.svelte.ts; who sits where in model/seats.ts and what the table says and how long a
revealed card or speech bubble stays in director/presentation.ts (both tables); the between-rounds /
next-match wording and buttons in play.roundState/matchState; the invite (ui/invite.ts), the rule
reveal's timing (ui/ruleReveal.ts) and the start screen's code check (ui/startCode.ts) likewise. Both
looks read them, so switching looks lands on the same tab with the same things picked and typed
(e2e/looks.mjs) · D90 (user, 2026-12-11) the UI looks the same on every screen: it is laid out
for one reference screen (1600×1000) and scaled to fit (CSS zoom on the app, ui/zoom.svelte.ts), so
only the aspect ratio changes the layout. Classic always scales (up and down); minimal scales up on
big screens but never down, and phones held upright are not scaled (their layout is made for the
phone). The classic table renders at the scaled resolution and maps pointers through the zoom. The
theme chooser's previews are taken at the reference size (e2e/previews.mjs) · D91 (user,
2026-12-11) the minimal look on wide screens: the table sits as near the middle of the stage as
the error button and keypad in its bottom corners allow (ui/minimal/tableFit.ts: the table area is
as tall as it can be while the table's circle clears them; e2e/audit.mjs checks nothing on the
table overlaps them), and a revealed pile's top card lifts up to read on hover (mouse) or a tap
(touch), as in the classic look (e2e/minpeek.mjs). The theme chooser's minimal option has a "Slop"
strip of tape · D92 (user, 2026-12-11) the space's traffic varies: saucers in three models
(classic disc, tall bell, thin lens) and five paints (classic blue, gunmetal, chrome, emerald,
bronze; each with its own window and ring lights and metal sheen), now and then a rocket (retro
with red fins, or a steel starship) flying nose first, and rarely, far off, a mothership 2.6 times
as big, drifting slowly; the abducting saucer stays the classic blue one · D93 (user,
2026-12-12) "the next player says the time on the card revealed last" expects the newest card's
time (the server took the round's first card, also in the original server); and kept as is: when a
hit pile completes within the error reaction time of a mistaken hit, the round ends on the pile
(the mistake is judged as if it had not happened, like every action inside the reaction time; replaced by D121) · D94
(user, 2026-12-12) bots never mix up the two base rules with another rule, either way round (no
reasonable player takes another rule for "hit with one hand" or "count backwards"), and a misread
card never seems to trigger a base rule (the atomic clock no longer passes for the time machine:
bots reversed the count on atomic clocks); they can still miss a base rule (count on after a time
machine, not hit), half-notice a double rule, or misread a card into an added rule · D95 (user, 2026-12-12)
spectating: SPECTATE / JOIN NEXT MATCH above LEAVE LOBBY in both looks (ui/panel.svelte.ts
spectate). A spectator is not dealt into matches and does not count towards the three a match
needs (server: LobbyPlayers::seat_order; ClientMessage::SetSpectating, ServerMessage::
SpectatingChanged). Seated in the running match (in a round or between rounds), a warning asks
first; watching then gives up the seat as if the player had left (cards to the pool, the round
voided, the match cancelled below three). Playing again deals you in from the next match. A
spectator has no error button, clock or keypad, and the table seats only the players
(e2e/spectate.mjs) · D96 (user, 2026-12-12) the theme chooser recommends Classic, exaggeratedly:
poorly hand-drawn arrows in Paint red, as if scribbled on a screenshot afterwards: four from above
and beside the Classic option, their tips at its edge, and a fifth straight up from the empty
space in the Minimal option; drawn over the popup but never over a word (the title, the tapes, the
names); and "pick this", underlined, scribbled before an arrow's tail. Plain arrows, each its own
scrawl, still (ui/lookArrows.ts places them from the screen, the button, the words and the gap).
The chooser, toasts and connection banner scale with the app, never below their size · D97 (user, 2026-12-12) running a server
needs neither NixOS nor a service: the server can serve the web client itself (CRAZYTIME_WEB_DIR;
the client built with VITE_SERVER_URL=/ talks to the server it came from), so one process and one
address is the whole game; `nix run github:terriblesoftware/crazytime-online` starts it in the
foreground, plain cargo + pnpm build it without Nix, and the NixOS module's serveWeb does the same
as a service (README; e2e/selfhost.mjs) · D98 (user, 2026-12-12) every wide screen shape works and
resizing never breaks anything: the classic table's canvas is fitted to its box whenever the box
or the window changes (Pixi's resizeTo measured too early and left it stale or spilling under the
sidebar); the rules column is 260-380 px wide (two cards side by side; any wider only grew the
machine under the rack), the table taking the rest and sitting centred if its column is wider; the
rule cards are two or three to a row (three whenever each is still 88 px or more: most screens),
filling the rack's width, more rules scrolling (ui/rackLayout.ts; one huge card was out of
proportion with the machine below) (e2e/resize.mjs: both looks through
3:2, 16:10, 16:9, 4:3, 5:4, 21:9 and back) · D99 (user, 2026-12-12) the rules column stays readable on squarer
screens (the rule being read shows on the screen under its rack, as wide as the column): at least
~340 px; the sidebar narrows first (300 down to 285, its tab names still fitting), then the table
gives up the rest; wide screens are unchanged · D100 (review, 2026-12-22)
the connection always comes back by itself, also after the server shut down (it says goodbye to
everyone first); a lobby the server no longer knows is left; a server address may be typed as just a
host, and what cannot be one is refused; game keys act once per press and not from inside a dialog;
a click on the stop card hits with one hand even with the hands down; the log follows its newest
line only while you are reading there · D101 (user, 2026-12-22) judging: a right move made within the
reaction time of someone's mistake is no mistake, also when a rule had fixed who moves next or what
they say (a wrong move used to use that up); after the reaction time it is one. The table stays in
the error state either way, so such a move triggers no rules. "The winner of the previous match
goes next" does nothing if they left or are watching. The portal clock never hints at the count
direction · D102 (user, 2026-12-22) bots are a normal part of the game, on by default
(`CRAZYTIME_BOTS=0` turns them off); the autopilot the test scripts use has its own switch, off by
default (`CRAZYTIME_DEV_AUTOPILOT=1`, set by `just server`) · D103 (user, 2026-12-22; replaces the
rockets and the thin lens of D92) picked from a page of concepts: thirteen ships of their own (src/space/ships: lens, pocket watch, halo, lantern, hourglass,
orrery, clock tower, courier, manta, hauler, liner, shard, tuning fork) fly among the saucers;
a truer black hole (gas in front of the shadow, the arch over it, the sky bent round it), a deeper
nebula and a ringed planet; very seldom one gear, hand, spring or watch tumbles by. In the classic
look: the match tab lists everyone's
hand and cards left, NEW ROUND comes down on a sign, a cup and falling gears for the match winner, a
gleam on the logo, and buttons are keys that sink. The space draws its glow and
grading in one pass (src/space/post.ts), in under half the GPU time · D104 (user, 2026-12-22; round two of the concepts)
new saucers instead of the old ones (src/space/ships/saucers.ts: the classic disc with small blinking
lights, which also abducts you, and the bell, in five paints) and two rare motherships
(ships/motherships.ts: the ark, a tube with turning rings, and the slab). In the classic look: a
reported error is a red rubber stamp with the reporter's name; the lobby code is typed onto flap
tiles; the rack shows its empty places; between matches a melting clock bounces about on the empty CRT
(never during a match); buttons are scratched plastic lit from below. The side
panel's empty wall, where there is room: on the lobby tab a window onto clockwork
(src/space/clockwork.ts, ui/WorksWindow.svelte), always seen from straight in front, with wheels at
0, 45 and 90 degrees; on the match tab a seam and four small screws that nothing says come out; without
them a click takes the panel off the service bay behind it (ui/ServicePanel.svelte) · D105 (user, 2026-12-22; picked from
concepts, changes D89/D91) the minimal look redrawn: deep indigo and violet, amber only for time
(typed digits, who starts, the winner) and red only for errors; the table is a clock dial whose hand
points at the starter and whose rim runs out in red at the end of a turn; the display shows the last
call, large digits and delete, and while there is nothing to type what everyone waits for with
Start and Pause, so nothing covers the cards (ui/minimal/MinWait.svelte); say / lay / both stay
pictures without words; the win key takes the place of the digits; the rules are a list of cards with
their sentences, the closed phone bar still shows only the green cards; a new rule in two halves; the
menu is a sheet from below on phones and a drawer on their side, tabs at the bottom; settings step with
minus and plus (ui/minimal/steps.ts) on the shared draft; the look is always changed through the
chooser popup; the start screen has code and Join first, Host game below; the mark is a watch dial cut through once
and slid apart, telling the real time; the hit keys show the hand that lands on the table, solid, or
open for palm up; on a report the table itself turns red from the reporter's seat, on a win gold with the
winner's name; how a round ended lies over the keys (ui/minimal/MinResult.svelte): who takes the
cards, reason, expected, reported by, all from the server's judging, with the trace left to the log;
after a match the final count is there (`GameModel.lastMatchSeats`), and a new rule's reveal waits
until the winner has been seen · D106 (user, 2026-12-22) nothing moves or changes size because
something else was pressed or happened, in either look, at any shape of screen: a question takes the
room of the keys it replaces (leave lobby, reset rules, which is always there and only works with
rules to remove), a label that changes keeps the room of its longest (ui/OneOf.svelte), a scrollbar's
room is always free (theme/scrollbars.ts), the classic lobby's list of players is as tall as the
screen allows, however many there are, and scrolls, the QR code comes up over what is there;
e2e/steady.mjs measures it. The arrival's bay door is two blast doors on rams (a shader,
theme/art/bayDoor.ts), pulled apart slowly at one constant speed as in the old raycasters, behind a
faint still haze that is there from the start and slowly fades (user: moving steam looked uncanny). The error stamp is small and calm (user,
2026-12-22: the big one was too dramatic), and the table
goes a little dark and out of focus behind it (user: dust there looked odd). Changing D105: on a desktop the minimal look's result comes up in front of
the table with the Start and Pause keys on it (over the keys only on phones, after a match once the
gold dial has shown the winner), and the starter is marked by the dial's rim behind their seat and not
by a hand (D107: by a word). The theme chooser closes on a click beside it, except the first time · D107 (user, 2026-12-22;
changes D105/D106) no yellow in the minimal look, it does not go with the violet: typed digits are
white, the winner, the win key and the cursor violet. Whoever starts the round has the word "Starts"
in the empty place of their first card, instead of any symbol. On desktops the key that starts a match
or a round is always in the same spot in the middle of the table, on the result card, on what is left
of it once closed, or under the lobby code; the display above the keypad has no keys there. In the classic look's seat order a glass tube shows each
player's cards against the biggest pile (ui/CardTube.svelte) · D108 (user,
2026-12-23) the host can turn the Log tab off in the lobby settings (`match_log`, on by default), for
competitions: nothing is written down while it is off, the tab stays where it is and says so, and how
a round ended is still explained · D109 (user, 2026-12-23)
the minimal look can do what the classic one can: the host also makes rules of cards they pick there
(ui/minimal/MinRuleMaker.svelte, over the game view, on the hatch's own state), and the match tab shows
the bots' levels · D110 (user, 2026-12-23) the table never waits for its pictures or fonts: after 0.8 s it comes up with
drawn stand-ins, which are painted over as the pictures arrive (failed ones are asked for again); setting
it up is retried; one graphics context for the key hatch however often the window changes size (each size
made a new one, and past about 16 the browser took the table's away) · D111 (user, 2026-12-23) phones
start in the minimal look without being asked; there the theme chooser recommends Minimal, and the classic
look has a SWITCH THEME key that keeps its size; the app is as tall as what is visible (never `100vh`,
which reaches under a phone's address bar) · D112 (user, 2026-12-23) a bot has two levels, accuracy (slips,
overlooked rules, noticing hits and errors) and speed (every reaction time; on 2026-12-24 levels 2-4 became the former 1-3, under a slower new level 1); one level sets both unless the
host turns on "advanced" (kept per device), and a bot whose two differ is always shown with both · D113 (user, 2026-12-24)
everyone can export the added rules to a file and the host can import one (setup tab, both looks): the
set replaces the added rules in one go (`SetRules`, all or nothing), without the reveal of a new rule.
The gears' window is in the match tab, at a size only the screen decides, and the panel in the wall in
the lobby tab, always with room, with the version and a link to the
source code milled into the copper pipe behind it, smooth among the pixels. The arrival starts once the game screen under it is made and frames come smoothly, and its
time waits out a stall instead of skipping (lib/patience, ui/warmUp) · D114 (user, 2026-12-24) something to wear on both hands, picked in the lobby
tab beside the skin tone; sleeves and their colours are gone, hands have bare forearms (`HandAccessory` in the skin, drawn from theme/art/accessoryArt over the
hand sprites and the minimal look's flat hand): the user picked them from fifteen concepts · D115 (user, 2026-12-24) the classic saucer's underside, which
is what abducts you, is again as it was before 22 December: one big soft light, a ring of twenty lamps, a
brighter hull with bold seams; kept from the newer one: its stepped plating. The beam is drawn in front · D116 (user, 2026-12-24) an
interactive tutorial, entirely in the page: a fixed script of the messages a server would send
(director/tutorial/script, a match of three rounds with only the two default rules) takes the path of real ones
through the session (`startScript`), and a step machine (director/tutorial/steps) waits for each step's one
thing. It judges nothing: a step only knows its own answer, and nothing else works meanwhile (ui/tutorial;
things are pointed at by their `data-tutorial` marks, the same in both looks). After the match an absurd rule,
which exists only here, teaches reading and shredding, then a random rule, your own rule and where
the settings are. At the end the lobby is hosted for real with the bots and the rules you made, and shown
only once it is all there; whoever came by an invite link joins that lobby instead. A first visit asks "Have you
played before?", it can be skipped at every step and started from the start screen, and a reload goes on from the start
of the part you were in. What is pressed twice in a row counts once, also when the second press would land on what
the next step asks for, and neither a sound that cannot be made nor a drawing that fails stops it. The words are said by a robot, "??:??" (user, 2026-12-25): a clock with a red eye for a screen, on an arm that
rides along the ceiling. It peeks in and comes straight down, says its words beside its head, one by one and without a box, and
stretches over to point with its face and both hands, while everything else gets dark (the light has the shape of what it
is on, waits until that has come to rest, and it stays dark from one step to the next); at the end it goes up again. It
follows the pointer now and then, flinches when the pointer comes near and does something at random when clicked; what works in the
game always comes before it. Its lines stay plain. The big smile (one ^ for an eye) is kept for three moments: the mistake reported, the match
won, and the end. When you host, it leaves before the arrival takes you: up into the saucer, or into its ceiling before the doors open. Where it goes is planned from
what is on the screen (director/tutorial/plan, pure), its moves are in ui/tutorial/rig, what it does at each step in
ui/tutorial/acts, its drawings in theme/art/robot*. Without animations it is simply there or not. Its character sheet
is kept in docs/character, which the game does not use (e2e/tutorial.mjs). The server's own
logic plays the scripted match too and has to send the very same messages (server/tests/tutorial.rs), so the tutorial
cannot teach what the game would not do. Within a step the words keep their place, and only the robot
moves, and they show only once what they are about stands still (user, 2026-12-24). With animations off
nothing waits for a move that is not made, and what only flashes otherwise stays: the red frame round the table while
the time runs out, the error stamp (e2e/stillui.mjs; the tutorial with STILL=1). What a step does not ask for
is dead: no hover, no press, and the look a dead key has (class `barred`; user, 2026-12-25). A won match, in both looks (user, 2026-12-24: the
wait was too long and the win looked broken): classic keeps the cards on the table while the winner says "I won!" (0.6 s),
then the plate is put down with one burst of gears out of its cup; the new rule comes after 1.8 s (director/presentation), and
the minimal look's final count only after that rule In the tutorial a new rule stays in front until the tutorial's own button (or Enter) goes on: no click beside
it and no other key closes it, and Enter does nothing before the words can be read (user, 2026-12-24). · D117 (user, 2026-12-25: a flat
flip looked like turning a sheet of stiff paper) at the bottom edge the hand turns over as a solid thing: its parts get
their shape and pixels from the two sprites and a thickness, and roll about the arm while the fingers curl
(theme/art/handTurn, 240 ms; at rest the sprites themselves show) · D118
(2026-12-25) less work in one frame: a hand is one shape per colour, not one element per pixel (theme/art/hands; that
was nine tenths of the page); rule cards find their text size in step, with one layout for all (ui/together); the
cards behind the shut hatch get their print a few at a time once you are in (hatch/Piles) · D119 (user, 2026-12-26)
the end of a round says why it is this player: a timeout carries what was expected (who should have played what,
who had not hit yet, or that nobody reported a mistake); the last of several to hit wrongly is told so. Every branch of the judging has a reason
of its own (a card when it was time to hit, hitting more than once, going on instead of reporting), and a mistake
is explained by the chain it was judged by (`ActionChain::judging`). Only the words: who loses is as before · D120 (user, 2026-12-26) the loser
starts the next round only if a card was laid rightly in this one, else whoever started it starts again; the reward for a
correct report goes only to a reporter without a mistake of their own in the round; and "laid out of turn" in D77 is now
"laid by mistake", whatever the mistake (`ActionChain::wrong_cards`) · D121 (user, 2026-12-26) the round before the first
mistake is kept whole (section 8): right moves trigger their rules in it, a win is judged by it, and a complete hit pile
does not end the round while a mistake waits (server/tests/after_a_mistake.rs) · D122 (user, 2026-12-26) every round
played is written down (server/src/games: what it started with, what happened when, how it was judged; no names), so a
later version can judge the same rounds again (`just replay`): each kind of difference is shown with an example, and a
person decides whether it was meant (`accept`) or a regression. Real players reach cases nobody would think to test, and
bots do not either (they never play on after a mistake). Players can flag a round in the log (Report anomaly, with a
note); the flag is only there when the server writes rounds down (`takes_reports`) · D123 (user,
2026-12-26) the classic look easier to read: four switches in the client tab, off unless asked for, so its look is kept
(`ui/reading`, classes on the page: `big-text`, `plain-letters`, `strong-contrast`). Bigger text: the words fill the rule
cards and the monitor's tube (a sheet of paper instead of the card), larger new-rule cards, panels, log and bubbles, and names
that stay on the table during a match (no plate behind them: they do not matter for playing); HOST and KICK go under the list so
names keep to one line, and version and source link are engraved in the wall instead of behind the screwed panel. Larger side
panel (the table gives the room), plain letters (Inter, sized to stand in for each pixel font), strong contrast. For everyone:
the messages on the table are larger, and on a screen with room to spare beside the table the side panel is drawn up to 1.3
times as large (`ui/sideLayout`; only the screen's shape decides, never the state) · D124
(user, 2026-12-26) the background switch has two positions, 3D and ART; its third, the still painting, is what animations off
shows, and the switch is locked then (it keeps what was picked). Who had picked the still one gets the moving painting · D125
(user, 2026-12-26) the game view stays a square of the same size, but space goes on past it and fills everything between the
panels. What hung in the square's corners (portal clock, card pool, ERROR, count clock) hangs in the corners of that room, at
most 0.3 table sizes out; the hands, the red warning and the confetti belong to the room's edges too, and the round sign hangs
from its top, over the table as before (`lib/tableRoom`). A canvas that gets a new size is drawn again at once, and what is costly to fit to
the window waits until its edge rests (`zoom.settled`), so dragging it neither flashes nor stutters · D126 (user, 2026-12-26)
both hands: the right one stays where one hand is, and the left joins it on its left; the whole corner under and beside the
ERROR button is the button's, so reaching for it never raises the hands · D127 (user, 2026-12-26) the shredder takes any number of cards:
each stands at a quasi-random place along the slot, a little askew, the newest in front (`$input/shredder`) · D128 (user, 2026-12-26) the first public release is 0.1.0; from then on
every change rolled out on the server gets a new version, tagged `vX.Y.Z` by `just release` · D129 (user, 2026-12-26) the minimal look has the version and the source code too, as one small quiet line: last in its
lobby tab and in the start screen's settings; its "switch theme" is one plain button, without a picture · D130 (user, 2026-12-27) an
invite followed while you are in another lobby asks whether to leave it; the server is asked to join first, and its refusal
(`AlreadyInLobby` or `LobbyDoesNotExist`) tells whether there is anything to ask about · D131 (user, 2026-12-27) the first
action of a round has no time limit: the action timeout starts with it, and nothing ticks before · D132 (user, 2026-12-27)
a mistake nobody reported is told once the time is up (`Timeout.unreported`), in the result and in the log ·
D133 (user, 2026-12-27) bots hit a little slower; a bot follows the hands of those who should hit, so where only some
should, the others no longer count as hands that are down already · D134 (user, 2026-12-27) the chaos rules ("any time
except the one they should say") turn round what all other rules together ask for, as the very last step
(`MoveManager::allowed_moves`): with "count 01:00" any time but 01:00. Two of them don't cancel out (the German card: "außer
*der* eigentlich geforderten Uhrzeit", one time). Whether a card is laid stays as it is, and a move without a time (the name of a
rule) stays the only right one · D135 (user, 2026-12-27) besides the game's version two whole numbers:
`RULES_VERSION` (2 with the chaos change; noted in every written round, 1 where it is missing) and `API_VERSION`, sent with every
packet: a page made for another one stops and offers to reload. Additions don't raise it, since a page passes over what it does
not know · D136 (user, 2026-12-27) `just judge`: a page of its own (web/judge.html, src/judge; dev only, served by
server/examples/judge.rs) to judge written rounds by eye, step by step, as they were judged when played beside how the rules judge
them now. What the user decides is a test from then on, on their computer: it is kept beside the written games
(~/.local/state/crazytime-online/judged.jsonl), not in the repo. Older versions of the rules
are not run again: "then" is the verdict written down at the time · D137 (user, 2026-12-27) the log also knows
matches and lobbies (for replays, stats and accounts, maybe later): lobby → match → round, each naming only what it is part of; the
lobby by a random id, since codes are used again. A match says who plays: number in the lobby, name, hands, bot skill, and a
fingerprint made from the browser's token and the lobby's id, so nobody can be followed from lobby to lobby, but whoever has the token
can claim their matches later. Rounds stay without names · D138 (user,
2026-12-27) the server says how long the client's files keep (server/src/web.rs): the page is always sent anew (in a Nix package
every file is from 1970, so an updated page looked unchanged and "Reload" gave the old one), hashed files are kept for good, pictures and
sounds for a day; code is sent compressed. Playing takes about 1 MB in 40 minutes, the first visit a few MB · D139 (user, 2026-12-27) bots
at levels 1-4 react later by the ping of the slowest player in the match, at most 300 ms (they used to see a card before it had reached
anybody, and their hands came down without any delay). The server measures it with the WebSocket's own pings, every 5 seconds, the middle
one of the last five. Between people a better ping stays a small advantage: judging a hit by when it was made would change the rules and
be easy to cheat. Messages are sent at once (TCP_NODELAY): the second of two quick ones used to arrive a whole ping late · D140 (user,
2026-12-27) bots have levels from 1.0 to 5.0 in halves (the server knows tenths), and ∞ as a stop of its own, for accuracy and speed alike, on a fader (classic)
or a slider (minimal) with the level beside it; a new bot starts at 2.5. 1.8, 2.7, 3.6 and 4.5 are the former levels 1-4, unchanged; 1.0 is clumsier, 5.0
quicker and surer than any before; in between everything changes by even factors (`bots.rs`, SPEED and ACCURACY). On the wire a number or
"Infinite"; the old names are still understood (written games, pages from 0.1.0), so the API version stays 1 · D141 (user, 2026-12-27) an update does not end
the games: a server told to stop writes its lobbies down (`keep.rs`; readable by its user only, read once, 15 minutes at most) and
the next one opens them again with the same code, seats, rules and hands. Only the running round starts over. The match goes on when
everybody is back, or after 20 seconds; a seat is kept for 90. Players get a popup in place of "Reconnecting", with their rules to
export, also when the lobby is gone for good. New message `ServerRestarting`, an addition: the API version stays 1 · D142 (user,
2026-12-27) an admin's page on a port of its own, off unless set, that listens on 127.0.0.1 only and answers only to that computer's
own names (behind a reverse proxy everybody seems to come from there, so the game's port could not tell). It shows, without names, who is
playing right now and what was played in 14 days; it changes nothing (`admin.rs`) · D81 performance switches
(background, animations off; per browser, animations default to prefers-reduced-motion;
animations off also makes the background a still picture, and only removes motion: pauses keep their real length,
so revealed cards stay up zoomed, speech bubbles, the round banner and the error splash stay as long
as with animations; checked by e2e/stillplay.mjs and the suite with STILL=1). The 3D space is drawn at the size it is shown (at a table only the room
between the panels), with only the ships in the air in its scene; space and the portal clock are drawn at most
about 60 times a second, also on faster screens (lib/frames.ts) · D74 hand sprites from inspiration/hand.png + upside_down_hand.png; palm side paler.

## Appendix B — Sources

Manual (German, scanned, `inspiration/crazy_time_manual.pdf`); server `~/repos/crazytime-server`
(`lib.rs`, `rules.rs`, `game.rs`, `game/match.rs`, `game/round.rs`, `card.rs`, `lobby.rs`,
`bugs_todo.txt`); user's earlier answers (`knas-time-web/temp.md`, `AGENTS.md`, opencode history);
inspiration images (`inspiration_1.png` = style reference; blooket/lobby layout refs); upstream
prototype zip (QR invite idea, N-gon geometry). Earlier failed frontends were used only to learn the
user's stated preferences, not as code or design sources.
