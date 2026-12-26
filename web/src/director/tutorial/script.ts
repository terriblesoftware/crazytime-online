import type { ActiveGameSettings } from "$protocol/generated/ActiveGameSettings";
import type { BotSkill } from "$protocol/generated/BotSkill";
import type { Card } from "$protocol/generated/Card";
import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { Count } from "$protocol/generated/Count";
import type { InputPlayerAction } from "$protocol/generated/InputPlayerAction";
import type { LobbyInfo } from "$protocol/generated/LobbyInfo";
import type { LobbyPlayerInfo } from "$protocol/generated/LobbyPlayerInfo";
import type { PlayerActionType } from "$protocol/generated/PlayerActionType";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import { RULE_TEXTS } from "$protocol/generated/ruleTexts";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { tag } from "$protocol/tagged";
import { WINNER_FIRST_MS } from "$director/presentation";
import { t } from "$i18n/en";

/**
 * The tutorial's script (D116): what a server would send, prepared, and the one thing each step
 * waits for. Nothing here judges the game: a step only knows its own answer. That a real game would
 * go exactly like this is checked by the server's own logic (server/tests/tutorial.rs). Played through the same
 * path as real messages (session.local), so everything looks and moves like the real game.
 */

/** you, and the two bots, in seat order */
export const YOU = 0;
const ALPHA = 1;
const BETA = 2;

/** a message, `after` ms after the one before it; `at` is the time it is sent */
export interface Timed {
  readonly after: number;
  readonly message: (at: string) => ServerMessage;
}

/** what a step waits for: "next" (you have read it), something you send, or something on the screen */
export type Wait =
  | { readonly kind: "next" }
  | { readonly kind: "send"; readonly right: (message: ClientMessage) => boolean }
  | { readonly kind: "see"; readonly what: Sight };

/** things that happen on the screen only: the page never sends them */
export type Sight = "revealed" | "reading" | "hatch-open" | "hatch-shut" | "settings-open";

/** where it goes on after a reload */
export type Part = "start" | "match" | "rules";

export interface Step {
  readonly id: StepId;
  readonly part: Part;
  readonly wait: Wait;
  /** the time a step asks you to say: the keys to it are pointed at (ui/tutorial) */
  readonly say?: Count;
  /** what the "server" answers, once the step is done */
  readonly answer?: (context: Context) => readonly Timed[];
  /** it is to be done once more: the step stays as it is */
  readonly again?: (context: Context) => boolean;
}

/** what an answer can depend on */
export interface Context {
  readonly sent: ClientMessage | null;
  readonly rules: readonly RuleInfo[];
  /** the name you chose before, if any */
  readonly name: string | null;
  /** how many sit in the lobby */
  readonly players: number;
}

export const STEP_IDS = [
  "phone",
  "host",
  "bots",
  "match",
  "goal",
  "say",
  "hit",
  "loser",
  "machine",
  "back",
  "report",
  "reported",
  "last",
  "win",
  "new-rule",
  "read",
  "shred",
  "random",
  "random-seen",
  "keyhole",
  "own",
  "own-seen",
  "settings",
  "settings-seen",
  "end",
] as const;
export type StepId = (typeof STEP_IDS)[number];

// ---------------------------------------------------------------- the lobby

/** no lobby to join yet: the code's places are empty */
export const NO_CODE = "      ";

const SETTINGS: ActiveGameSettings = {
  expected_error_reaction_time: 2000,
  cards_removed_at_correct_error_report: 0,
  max_cards_picked_up_when_losing: { Finite: 5 },
  n_cards_per_player: 3,
  // none: read as long as you like
  action_timeout_rate: 0,
  auto_start_match: null,
  auto_start_round: null,
};

/** the two rules every game starts with, as on the server */
const DEFAULT_RULES: readonly RuleInfo[] = [
  {
    id: 0,
    criteria: { english: "When the current player says the same time as the card they revealed" },
    rule: {
      english: "everyone should hit in the middle with one hand. the latest player loses the round",
    },
  },
  {
    id: 1,
    criteria: { english: "When the revealed card is of type TimeMachine" },
    rule: { english: "from now on the count direction should reverse" },
  },
];
const DEFAULT_TEXTS = new Set(DEFAULT_RULES.flatMap((r) => [r.criteria.english, r.rule.english]));

/** the cards a rule can be made of, as the server would list them */
const RULE_CARDS = (() => {
  const free = RULE_TEXTS.filter((text) => !DEFAULT_TEXTS.has(text)).map((english) => ({ english }));
  const isCriteria = (card: { english: string }) => card.english.startsWith("When ");
  return { criteria: free.filter(isCriteria), rules: free.filter((card) => !isCriteria(card)) };
})();

/** too good to be true: it only exists here, and can never apply */
export const ABSURD: RuleInfo = {
  id: 2,
  criteria: { english: t.tutorial.absurd.when },
  rule: { english: t.tutorial.absurd.then },
};
/** what the ADD RULE bar gives you */
const RANDOM: RuleInfo = {
  id: 3,
  criteria: { english: "When the revealed card is of type Sun" },
  rule: { english: "from now on the player direction is reversed" },
};

const EVEN: BotSkill = { accuracy: "Level2", speed: "Level2" };
const bot = (id: number, skill: BotSkill = EVEN): LobbyPlayerInfo => ({
  id,
  name: `Bot #${id}`,
  online: true,
  bot: skill,
  skin: "Robot",
  spectating: false,
});

/** the lobby as it is when a part begins */
export function lobbyAt(part: Part, name: string | null): LobbyInfo {
  const me: LobbyPlayerInfo = {
    id: YOU,
    name: name ?? "Player #1",
    online: true,
    bot: null,
    skin: { Human: { tone: 1, accessory: null } },
    spectating: false,
  };
  return {
    you: YOU,
    lobby_code: NO_CODE,
    players: part === "rules" ? [me, bot(ALPHA), bot(BETA)] : [me],
    host: YOU,
    takes_reports: false,
    // (what the settings tab shows: a new lobby's, as on the server)
    settings: {
      ...SETTINGS,
      max_players: 10,
      n_cards_per_player: null,
      action_timeout_rate: 10_000,
      auto_start_round: 3000,
      match_log: true,
    },
    game: {
      settings: SETTINGS,
      current_match: null,
      last_match_winner: part === "rules" ? YOU : null,
      active_rules: [...DEFAULT_RULES],
      rule_cards: RULE_CARDS,
      auto_start_paused: false,
      next_match_at: null,
    },
  };
}

// ---------------------------------------------------------------- the match

const act = (after: number, player_id: number, type: PlayerActionType): Timed => ({
  after,
  message: (time) => ({ ActionPerformed: { player_id, time, type } }),
});
/** says a time and lays a card */
const lay = (after: number, player: number, count: Count, card: Card): Timed =>
  act(after, player, { Move: { CountAndLayCard: { card, count } } });
const plain = (after: number, message: ServerMessage): Timed => ({ after, message: () => message });
/** nothing: time to see what just happened, before the next words come up */
const pause = (ms: number): Timed => plain(ms, "Pong");
const round = (after: number, starting_player: number): Timed => ({
  after,
  message: (started_at) => ({
    RoundStarted: { starting_player, started_at, player_actions: [], revealed_card_stacks: {} },
  }),
});

const BAD_CARD: Card = { clock: "Yellow", time: "Two" };
const MACHINE: Card = { clock: "TimeMachine", time: "Seven" };

const sends = (right: (message: ClientMessage) => boolean): Wait => ({ kind: "send", right });
const does = (right: (action: InputPlayerAction) => boolean): Wait =>
  sends((message) => {
    const msg = tag(message);
    return msg.type === "PerformAction" && right(msg.value);
  });
const says = (count: Count): Wait =>
  does((action) => {
    const a = tag(action);
    if (a.type !== "Move") return false;
    const move = tag(a.value);
    return move.type === "CountAndLayCard" && move.value === count;
  });
const skillIn = (sent: ClientMessage | null): BotSkill | undefined => {
  const msg = sent === null ? null : tag(sent);
  return msg?.type === "AddBot" ? msg.value : undefined;
};
const next: Wait = { kind: "next" };
const see = (what: Sight): Wait => ({ kind: "see", what });

export const STEPS: readonly Step[] = [
  { id: "phone", part: "start", wait: next },
  {
    id: "host",
    part: "start",
    wait: sends((m) => m === "HostLobby"),
    answer: ({ name }) => [plain(0, { ConnectedToLobby: lobbyAt("match", name) })],
  },
  {
    id: "bots",
    part: "match",
    wait: sends((m) => tag(m).type === "AddBot"),
    answer: ({ sent, players }) => [plain(0, { PlayerJoined: bot(players, skillIn(sent)) })],
    again: ({ players }) => players < BETA,
  },
  {
    id: "match",
    part: "match",
    wait: sends((m) => m === "StartMatch"),
    answer: () => [
      plain(0, {
        MatchStarted: {
          players: [YOU, ALPHA, BETA].map((id) => ({ id, n_cards: 3 })),
          n_cards_in_pool: 54,
          current_round: null,
          next_round_at: null,
        },
      }),
      round(600, YOU),
      pause(900),
    ],
  },
  { id: "goal", part: "match", wait: next },

  // the first round: counting, and the last bot's card shows the time it says
  {
    id: "say",
    part: "match",
    say: "One",
    wait: says("One"),
    answer: () => [
      lay(0, YOU, "One", { clock: "Sun", time: "Five" }),
      lay(1300, ALPHA, "Two", { clock: "Watch", time: "Ten" }),
      lay(1400, BETA, "Three", { clock: "Purple", time: "Three" }),
      pause(900),
    ],
  },
  {
    id: "hit",
    part: "match",
    wait: does((action) => {
      const a = tag(action);
      return a.type === "Hit" && a.value === "Single";
    }),
    answer: () => [
      act(0, YOU, { Hit: "Single" }),
      act(350, ALPHA, { Hit: "Single" }),
      act(650, BETA, { Hit: "Single" }),
      plain(250, { RoundEnded: { HitPileLast: BETA } }),
      plain(0, { PlayerPickedUpRevealedCards: { player_id: BETA, n_cards: 3 } }),
      pause(900),
    ],
  },
  {
    id: "loser",
    part: "match",
    wait: next,
    answer: () => [round(200, BETA), lay(1500, BETA, "One", MACHINE), pause(900)],
  },

  // the second: the counting turns round, and the bot that turned it forgets
  { id: "machine", part: "match", wait: next },
  {
    id: "back",
    part: "match",
    say: "Twelve",
    wait: says("Twelve"),
    answer: () => [
      lay(0, YOU, "Twelve", { clock: "Hourglass", time: "Four" }),
      lay(1300, ALPHA, "Eleven", { clock: "Atomic", time: "Nine" }),
      lay(1400, BETA, "Twelve", BAD_CARD),
      pause(900),
    ],
  },
  {
    id: "report",
    part: "match",
    wait: does((action) => action === "ReportError"),
    answer: () => [
      act(0, YOU, "ReportError"),
      {
        after: 0,
        message: (occured) => ({
          RoundEnded: {
            ErrorReported: {
              reporter: YOU,
              errors: [
                {
                  player: BETA,
                  reason: "InvalidMove",
                  occured,
                  context: {
                    action: { Move: { CountAndLayCard: { card: BAD_CARD, count: "Twelve" } } },
                    action_number: 4,
                    expected: { Move: { players: [BETA], moves: [{ CountAndLayCard: "Ten" }] } },
                    causes: [
                      {
                        rule_id: 1,
                        criteria: "When the revealed card is of type TimeMachine",
                        effect: "from now on the count direction should reverse",
                        activated_by: { player: BETA, action_number: 1, card: MACHINE, said: "One" },
                        cancelled: false,
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
      },
      plain(0, { PlayerPickedUpRevealedCards: { player_id: BETA, n_cards: 4 } }),
      pause(1900),
    ],
  },
  {
    id: "reported",
    part: "match",
    wait: next,
    // (Bot #2's own cards are gone: from here on it lays those it picked up in the first round)
    answer: () => [round(200, BETA), lay(1500, BETA, "One", { clock: "Watch", time: "Ten" }), pause(900)],
  },

  // the third: your last card, and once round the table: you can only win when it is your turn
  {
    id: "last",
    part: "match",
    say: "Two",
    wait: says("Two"),
    answer: () => [
      lay(0, YOU, "Two", { clock: "Sun", time: "Eleven" }),
      lay(1300, ALPHA, "Three", { clock: "Purple", time: "Eight" }),
      lay(1400, BETA, "Four", { clock: "Sun", time: "Five" }),
      pause(700),
    ],
  },
  {
    id: "win",
    part: "match",
    wait: does((action) => action === "DeclareWin"),
    answer: () => [
      act(0, YOU, "DeclareWin"),
      plain(0, { RoundEnded: { PlayerWonMatch: YOU } }),
      plain(0, { MatchEnded: { PlayerWonMatch: YOU } }),
      plain(0, { RuleAdded: ABSURD }),
      // (the words come with the cards, not before them)
      pause(WINNER_FIRST_MS + 150),
    ],
  },

  // ---- the rules
  { id: "new-rule", part: "rules", wait: see("revealed") },
  { id: "read", part: "rules", wait: see("reading") },
  {
    id: "shred",
    part: "rules",
    wait: sends((m) => {
      const msg = tag(m);
      return msg.type === "RemoveRule" && msg.value === ABSURD.id;
    }),
    // (the shredder chews for a while)
    answer: () => [plain(0, { RuleRemoved: ABSURD.id }), pause(1900)],
  },
  {
    id: "random",
    part: "rules",
    wait: sends((m) => m === "AddNewRule"),
    answer: () => [plain(0, { RuleAdded: RANDOM })],
  },
  { id: "random-seen", part: "rules", wait: see("revealed") },
  { id: "keyhole", part: "rules", wait: see("hatch-open") },
  {
    id: "own",
    part: "rules",
    wait: sends((m) => tag(m).type === "AddChosenRule"),
    answer: ({ sent, rules }) => {
      const msg = sent === null ? null : tag(sent);
      if (msg?.type !== "AddChosenRule") return [];
      const { criteria, rule } = msg.value;
      const id = Math.max(RANDOM.id, ...rules.map((r) => r.id)) + 1;
      return [plain(0, { RuleAdded: { id, criteria: { english: criteria }, rule: { english: rule } } })];
    },
  },
  { id: "own-seen", part: "rules", wait: see("hatch-shut") },
  { id: "settings", part: "rules", wait: see("settings-open") },
  { id: "settings-seen", part: "rules", wait: next },
  { id: "end", part: "rules", wait: next },
];

/** where a part begins after a reload: its first step, and what the "server" sends first */
export const PART_STARTS: Readonly<
  Record<Exclude<Part, "start">, { step: StepId; first: readonly Timed[] }>
> = {
  match: { step: "bots", first: [] },
  rules: { step: "new-rule", first: [plain(400, { RuleAdded: ABSURD })] },
};
