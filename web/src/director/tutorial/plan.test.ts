import { plan, type Plan, type Stage } from "$director/tutorial/plan";
import { HEAD, around, forward, shared, solve, type Box, type Pose } from "$lib/robotArm";

const NOTHING = { keep: [], soft: [], clear: [] } as const;
const SCREENS = [
  { w: 720, h: 480, words: [180, 62] },
  { w: 390, h: 760, words: [290, 120] },
] as const;
const head = (p: Pose): Box => around(p.hx, p.hy, HEAD * 0.9);
const clearOf = (p: Plan, box: Box) =>
  shared(p.words, box) === 0 && shared(head(p.near), box) === 0 && shared(head(p.at), box) === 0;
const onScreen = (b: Box, { w, h }: { w: number; h: number }) =>
  b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= w && b[1] + b[3] <= h;

describe("where the tutorial's robot goes", () => {
  it("covers neither the thing nor its own words, wherever the thing is", () => {
    for (const { w, h, words } of SCREENS)
      for (let x = 10; x <= w - 50; x += Math.round((w - 60) / 4))
        for (let y = 10; y <= h - 40; y += Math.round((h - 50) / 4)) {
          const target: Box = [x, y, 40, 30];
          const p = plan({ w, h, words, target, ...NOTHING });
          const where = `${String(w)}: ${String(target)}`;
          expect(clearOf(p, target), where).toBe(true);
          expect(shared(head(p.near), p.words), where).toBe(0);
          expect(shared(head(p.at), p.words), where).toBe(0);
          expect(
            [p.words, head(p.near), head(p.at)].every((b) => onScreen(b, { w, h })),
            where,
          ).toBe(true);
        }
  });

  it("holds its head where it says: the arm reaches", () => {
    const { w, h, words } = SCREENS[0];
    const p = plan({ w, h, words, target: [400, 300, 50, 50], ...NOTHING });
    for (const pose of [p.near, p.at]) {
      const [x, y] = forward(solve(pose)).head;
      expect(Math.hypot(x - pose.hx, y - pose.hy)).toBeLessThan(0.01);
    }
  });

  it("leaves what must be read alone", () => {
    const { w, h, words } = SCREENS[0];
    const keep: Box[] = [
      [420, 170, 60, 60],
      [340, 80, 60, 60],
    ];
    const p = plan({ w, h, words, target: [350, 220, 40, 40], ...NOTHING, keep });
    for (const box of keep) expect(clearOf(p, box)).toBe(true);
  });

  it("keeps its words where they are when it goes on to another thing", () => {
    const stage: Stage = { ...SCREENS[0], target: [100, 300, 40, 40], ...NOTHING };
    const first = plan(stage);
    const next = plan({ ...stage, target: [160, 300, 40, 40], said: { box: first.words, pose: first.at } });
    expect(next.words).toEqual(first.words);
    expect(next.blocked).toBe(false);
    expect(clearOf(next, [160, 300, 40, 40])).toBe(true);
  });

  it("says so when they are in the way of it", () => {
    const stage: Stage = { ...SCREENS[0], target: [100, 300, 40, 40], ...NOTHING };
    const first = plan(stage);
    const [x, y] = first.words;
    const next = plan({
      ...stage,
      target: [x + 20, y + 10, 40, 40],
      said: { box: first.words, pose: first.at },
    });
    expect(next.blocked).toBe(true);
  });

  it("points straight at the middle of a long thing, if asked to", () => {
    // (the shredder: a long, flat slot low on the left, with the words to the right of it)
    const target: Box = [16, 436, 130, 19];
    const stage: Stage = { ...SCREENS[0], target, ...NOTHING };
    const said = { box: [220, 370, 130, 66], pose: plan(stage).near } as const;
    const { at } = plan({ ...stage, said, straight: true });
    expect(Math.abs(at.hx - 81)).toBeLessThan(45);
    expect(436 - at.hy - HEAD).toBeLessThan(20);
    expect(shared(head(at), target)).toBe(0);
  });

  it("only talks where there is nothing to point at", () => {
    for (const { w, h, words } of SCREENS) {
      const p = plan({ w, h, words, target: null, ...NOTHING });
      expect(p.at).toEqual(p.near);
      expect(onScreen(p.words, { w, h })).toBe(true);
    }
  });
});
