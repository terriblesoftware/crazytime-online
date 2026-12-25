import type { StepId } from "$director/tutorial/script";
import { middle, type Box, type Vec } from "$lib/robotArm";
import type { Job, Jobs, Rig } from "$ui/tutorial/rig";

/** What the robot does with its words, step by step (D116). The moves themselves are in rig.ts. */
export interface Cast {
  readonly r: Rig;
  /** its words come up */
  readonly say: Jobs;
  /** waits until this part of them is out, 0..1 */
  readonly heard: (part: number) => Job;
  /** calmly over to the thing, or to what comes after it */
  readonly point: Jobs;
  readonly then: Jobs;
  /** for the first time in this step (it starts again when something moves before it has spoken) */
  readonly anew: boolean;
  /** it says hello first */
  readonly greets: boolean;
  /** a thing on the screen, by its mark */
  readonly box: (name: string) => Box | null;
}
export type Act = StepId | "theme" | "skipped";

/** the eye goes over to it, and the head a little (if it is there) */
const glimpse = ({ r, box }: Cast, name: string, much = 0.55): Jobs => {
  const where = (): Vec | null => {
    const b = box(name);
    return b && middle(b);
  };
  return [r.gazeAt(where, 0.18, 1.2), r.turned(where, much)];
};
/** friendly: at you first, then over to the thing */
const plainly = ({ r, say, heard, point }: Cast, when = 0.45): Jobs => [
  say,
  heard(when),
  point,
  r.feel("focus"),
  heard(1),
  r.wait(0.4),
  r.glance(0.7),
];
/** the same, but hello first */
const hello = (c: Cast): Jobs => [
  c.r.feel("keen"),
  c.say,
  c.heard(0.15),
  c.r.feel("rest"),
  plainly({ ...c, say: [] }, 0.3),
];
/** its own hands show the time you are to say */
const telling = (c: Cast, hour: number): Jobs => {
  const { r, say, heard, point } = c;
  return [
    say,
    heard(0.2),
    r.show([hour * 30, 0]),
    heard(0.56),
    r.wait(0.2),
    point,
    r.feel("focus"),
    heard(1),
    r.glance(0.6),
  ];
};
/** something went really well: ^, and then down to the matter */
const smiling = ({ r, say, heard }: Cast, until = 0.3): Jobs => [
  r.feel("joy"),
  r.show("up"),
  say,
  heard(until),
  r.wait(0.35),
  r.feel("rest"),
  r.show("time"),
];

export function act(step: Act, c: Cast): Jobs {
  const { r, say, heard, point } = c;
  switch (step) {
    case "phone":
      return [r.feel("keen"), say, heard(0.2), r.feel("rest"), heard(1), r.do(() => r.blink(2))];
    case "theme":
      return hello(c);
    case "skipped":
    case "host":
      return c.greets ? hello(c) : plainly(c);
    case "match":
    case "own":
      return plainly(c);
    case "bots":
      return plainly(c, 0.62);
    case "goal":
      // round the table, and down at your own pile
      return [
        say,
        glimpse(c, "deck-1", 0.6),
        r.wait(0.15),
        glimpse(c, "deck-2", 0.6),
        heard(0.6),
        point,
        r.feel("keen"),
        heard(1),
        r.wait(0.9),
        r.feel("focus"),
      ];
    case "say":
      return telling(c, 1);
    case "back":
      return telling(c, 0);
    case "last":
      return telling(c, 2);
    case "hit":
      // the whisper: close up, aside at the bot, back at you
      return [
        r.feel("whisper"),
        say,
        r.wait(0.3),
        glimpse(c, "card-2", 0.5),
        r.wait(0.5),
        heard(0.62),
        r.gazeAt(null, 0.2, 3),
        r.back({ pace: 0.5 }),
        heard(0.86),
        r.feel("wide"),
        r.wait(0.15),
        point,
        r.feel("focus"),
        r.wait(1),
        r.do(() => r.blink(2)),
      ];
    case "loser":
      return [say, heard(0.25), point, r.feel("focus"), heard(1), r.wait(0.4), r.glance(0.7)];
    case "machine":
      // wide eyes, and its hands run backwards
      return [
        r.feel("wide"),
        say,
        point,
        heard(0.35),
        r.do(() => {
          r.wind = { left: 1.2, way: -1 };
        }),
        r.wait(1.3),
        r.feel("rest"),
        r.gazeAt(null, 0.2),
        r.puzzled(-1, 0.8),
        r.again(),
      ];
    case "report":
      // a mistake: its picture jumps. No, no; and then it really means it (1 of 2)
      return [
        r.feel("cross"),
        r.do(() => {
          if (!r.still) r.eye.glitch = 0.9;
        }),
        say,
        glimpse(c, "card-2"),
        heard(0.48),
        r.gazeAt(null, 0.1),
        r.back({ pace: 0.6 }),
        r.feel("narrow"),
        r.shake(),
        heard(0.72),
        point,
        r.tap(),
        r.feel("focus"),
        r.wait(1.1),
        r.glance(0.6),
      ];
    case "reported":
      return [smiling(c), heard(0.4), point, r.feel("focus"), heard(1), r.glance(0.7)];
    case "win":
      // you have won (2 of 2)
      return [
        r.feel("wide"),
        say,
        heard(0.2),
        r.feel("keen"),
        r.nod(),
        heard(0.72),
        point,
        r.tap(),
        r.wait(1),
        r.feel("keen"),
      ];
    case "new-rule":
      return [smiling(c, 0.4), point, r.feel("keen"), heard(1), r.wait(0.6), r.glance(0.6)];
    case "read":
      // from the card to the reader
      return [r.feel("keen"), say, point, heard(0.42), c.then, r.feel("focus"), heard(1), r.glance(0.6)];
    case "shred":
      // skims through it, more and more worried; then: huh
      return [
        c.anew
          ? r.skim(() => {
              const text = c.box("rule-text");
              return text && middle(text);
            })
          : [],
        r.gazeAt(null, 0.16),
        r.back({ pace: 0.7, least: 0.2 }),
        r.do(() => r.blink(2)),
        r.wait(0.3),
        say,
        r.puzzled(-1, 0.5),
        r.feel("flat"),
        r.show("time"),
        heard(0.62),
        point,
        r.feel("focus"),
        heard(1),
        r.wait(0.9),
        r.feel("keen"),
      ];
    case "random":
      return [r.feel("keen"), say, r.nod(), heard(0.42), point, r.feel("focus"), heard(1), r.glance(0.7)];
    case "random-seen":
      return [say, heard(0.2), point, r.feel("keen"), heard(1), r.wait(0.6), r.glance(0.7)];
    case "keyhole":
      // peers at the hatch, its head to one side
      return [say, r.puzzled(1, 0.3), point, r.feel("narrow"), r.wait(1), r.feel("keen"), r.glance(0.9)];
    case "own-seen":
      return [r.feel("keen"), say, r.nod(), heard(0.5), point, r.feel("focus"), heard(1), r.glance(0.7)];
    case "settings":
      // a hand runs round, as if it went through them all
      return [
        say,
        r.feel("think"),
        heard(0.5),
        point,
        r.feel("focus"),
        heard(1),
        r.feel("keen"),
        r.glance(0.8),
        r.feel("rest"),
      ];
    case "settings-seen":
      return [say, heard(0.3), point, r.feel("keen"), heard(1), r.glance(0.7)];
    case "end":
      return [smiling(c), point, r.feel("focus"), heard(1), r.glance(0.8)];
  }
}
