import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { initialModel, type Model } from "$model/model";
import { reduce } from "$model/reduce";
import { ABSURD, PART_STARTS, STEPS, STEP_IDS, lobbyAt, type StepId } from "$director/tutorial/script";
import { TUTORIAL_OFF, tutorialStep, type TutorialEvent, type TutorialState } from "$director/tutorial/steps";
import { t } from "$i18n/en";

const AT = "2026-12-24T12:00:00Z";
const SKILL = { accuracy: "Level2", speed: "Level2" } as const;

/** what a player does at every step that waits for something sent */
const ANSWERS: Partial<Record<StepId, ClientMessage>> = {
  host: "HostLobby",
  bots: { AddBot: SKILL },
  match: "StartMatch",
  say: { PerformAction: { Move: { CountAndLayCard: "One" } } },
  hit: { PerformAction: { Hit: "Single" } },
  back: { PerformAction: { Move: { CountAndLayCard: "Twelve" } } },
  report: { PerformAction: "ReportError" },
  last: { PerformAction: { Move: { CountAndLayCard: "Two" } } },
  win: { PerformAction: "DeclareWin" },
  shred: { RemoveRule: ABSURD.id },
  random: "AddNewRule",
  own: { AddChosenRule: { criteria: "c", rule: "r" } },
};

/** plays from a step to the end the way a player would; the model after each step */
function playFrom(first: StepId, start: Model) {
  let model = start;
  let state: TutorialState = { kind: "waiting", step: first };
  const seen: { step: StepId; model: Model }[] = [];
  const messages: ServerMessage[] = [];
  const feed = (event: TutorialEvent) => {
    const move = tutorialStep(state, event);
    expect(move.refused).toBe(false);
    state = move.state;
    for (const timed of move.play) {
      const message = timed.message(AT);
      messages.push(message);
      model = reduce(model, message);
    }
    if (state.kind === "playing") state = tutorialStep(state, { type: "played" }).state;
  };
  const waiting = () => (state.kind === "waiting" ? state.step : null);
  for (let step = waiting(); step !== null; step = waiting()) {
    const { wait } = STEPS.find((s) => s.id === step) ?? {};
    switch (wait?.kind) {
      case "next":
        feed({ type: "next" });
        break;
      case "see":
        feed({ type: "seen", what: wait.what });
        break;
      case "send":
        feed({
          type: "sent",
          message: ANSWERS[step] ?? "Ping",
          rules: model.lobby?.game.rules ?? [],
          name: null,
          players: model.lobby?.players.length ?? 0,
        });
        break;
      case undefined:
        throw new Error(step);
    }
    seen.push({ step, model });
    if (seen.length > 100) throw new Error("going round in circles");
  }
  const at = (id: StepId) => seen.find((s) => s.step === id)?.model.lobby?.game;
  return { seen, at, end: state, messages };
}

describe("the tutorial", () => {
  const { seen, at, end, messages } = playFrom("phone", initialModel);

  it("goes through every step once, in order", () => {
    const steps = seen.map((s) => s.step);
    expect(steps.filter((step, i) => step !== steps[i - 1])).toEqual(STEP_IDS);
    // both bots in the same step
    expect(steps.filter((step) => step === "bots")).toHaveLength(2);
    expect(STEPS.map((s) => s.id)).toEqual(STEP_IDS);
    expect(end).toEqual(TUTORIAL_OFF);
  });

  it("deals three cards each, and you win by laying yours", () => {
    const cards = (id: StepId) => at(id)?.match?.seats.map((seat) => seat.hidden);
    expect(cards("match")).toEqual([3, 3, 3]);
    expect(cards("loser")).toEqual([2, 2, 4]);
    expect(cards("reported")).toEqual([1, 1, 6]);
    expect(cards("last")).toEqual([0, 0, 5]);
    expect(at("win")?.lastMatchEnd).toEqual({ PlayerWonMatch: 0 });
    // no card is lost on the way
    const match = at("last")?.match;
    const onTable = Object.values(match?.round?.revealed ?? {}).flat().length;
    expect((match?.pool ?? 0) + onTable + 5).toBe(63);
  });

  it("goes the way a real game would", async () => {
    // the server's own logic plays it too, and has to say the very same (server/tests/tutorial.rs);
    // after a change here: vitest -u, then the server's tests
    const start = messages.findIndex((m) => typeof m === "object" && "MatchStarted" in m);
    const stop = messages.findIndex((m) => typeof m === "object" && "MatchEnded" in m);
    const match = messages.slice(start, stop + 1).filter((m) => m !== "Pong");
    await expect(JSON.stringify(match, null, 2) + "\n").toMatchFileSnapshot(
      "../../../../server/tests/tutorial.json",
    );
  });

  it("shows only cards that exist, and none that would call for something unasked", () => {
    const art = Object.keys(import.meta.glob("/public/art/cards/*.webp")).map((path) =>
      path.replace(/^.*\/|\.webp$/g, ""),
    );
    const laid = STEPS.flatMap(
      (step) => step.answer?.({ sent: null, rules: [], name: null, players: 0 }) ?? [],
    ).flatMap((timed) => {
      const message: ServerMessage = timed.message(AT);
      if (typeof message !== "object" || !("ActionPerformed" in message)) return [];
      const { type } = message.ActionPerformed;
      if (typeof type !== "object" || !("Move" in type) || !("CountAndLayCard" in type.Move)) return [];
      return [type.Move.CountAndLayCard];
    });
    expect(laid).toHaveLength(11);
    expect(laid.filter(({ card }) => !art.includes(`${card.clock}-${card.time}`))).toEqual([]);
    // said what is on the card: once, for the hit
    expect(laid.filter(({ card, count }) => card.time === count)).toHaveLength(1);
    expect(laid.filter(({ card }) => card.clock === "TimeMachine")).toHaveLength(1);
  });

  it("ends with the rules you made, and without the absurd one", () => {
    expect(at("end")?.rules.map((rule) => rule.id)).toEqual([0, 1, 3, 4]);
    expect(at("new-rule")?.rules.map((rule) => rule.id)).toEqual([0, 1, ABSURD.id]);
  });

  it("can go on from the rules after a reload", () => {
    const { step, first } = PART_STARTS.rules;
    const model = first.reduce(
      (m, timed) => reduce(m, timed.message(AT)),
      reduce(initialModel, { ConnectedToLobby: lobbyAt("rules", "Ada") }),
    );
    expect(playFrom(step, model).at("end")?.rules).toHaveLength(4);
  });

  it("refuses anything but what it asks for, and stays", () => {
    const state: TutorialState = { kind: "waiting", step: "say" };
    for (const message of [
      { PerformAction: { Move: { CountAndLayCard: "Two" } } },
      { PerformAction: { Move: { Count: "One" } } },
      { PerformAction: { Hit: "Single" } },
      "LeaveLobby",
    ] satisfies ClientMessage[])
      expect(tutorialStep(state, { type: "sent", message, rules: [], name: null, players: 3 })).toEqual({
        state,
        play: [],
        refused: true,
      });
    expect(tutorialStep(state, { type: "next" }).state).toBe(state);
    const hit: TutorialState = { kind: "waiting", step: "hit" };
    const both: ClientMessage = { PerformAction: { Hit: "Double" } };
    expect(
      tutorialStep(hit, { type: "sent", message: both, rules: [], name: null, players: 3 }).refused,
    ).toBe(true);
  });

  it("lets nothing in while something plays", () => {
    const state: TutorialState = { kind: "playing", then: "hit" };
    const hit: ClientMessage = { PerformAction: { Hit: "Single" } };
    expect(tutorialStep(state, { type: "sent", message: hit, rules: [], name: null, players: 3 }).state).toBe(
      state,
    );
    expect(tutorialStep(state, { type: "played" }).state).toEqual({ kind: "waiting", step: "hit" });
  });

  it("has words for every step", () => {
    expect(Object.keys(t.tutorial.steps).sort()).toEqual([...STEP_IDS].sort());
  });
});
