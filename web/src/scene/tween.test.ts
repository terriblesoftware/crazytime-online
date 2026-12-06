import { Tweens, ease } from "$scene/tween";

describe("Tweens", () => {
  it("interpolates and resolves", async () => {
    const tweens = new Tweens();
    const box = { x: 0, y: 10 };
    const done = tweens.to(box, { x: 100 }, { ms: 100, ease: ease.linear });
    tweens.tick(50);
    expect(box.x).toBeCloseTo(50);
    tweens.tick(60);
    await done;
    expect(box).toEqual({ x: 100, y: 10 });
    expect(tweens.active).toBe(0);
  });

  it("respects delays", () => {
    const tweens = new Tweens();
    const box = { x: 0 };
    void tweens.to(box, { x: 10 }, { ms: 10, delay: 20, ease: ease.linear });
    tweens.tick(15);
    expect(box.x).toBe(0);
    tweens.tick(10);
    expect(box.x).toBeCloseTo(5);
  });

  it("finishes everything at once", async () => {
    const tweens = new Tweens();
    const box = { x: 0 };
    const done = tweens.to(box, { x: 7 }, { ms: 1000 });
    tweens.finishAll();
    await done;
    expect(box.x).toBe(7);
  });

  it("stepped easing quantizes", () => {
    const stepped = ease.steps(3);
    expect(stepped(0.1)).toBe(0);
    expect(stepped(0.5)).toBe(0.5);
    expect(stepped(1)).toBe(1);
  });
});

describe("Tweens robustness", () => {
  it("stops tweens whose owner was destroyed", async () => {
    const tweens = new Tweens();
    const sprite = { x: 0, destroyed: false };
    const done = tweens.to(sprite, { x: 10 }, { ms: 100 });
    tweens.tick(10);
    sprite.destroyed = true;
    tweens.tick(10);
    await done;
    expect(tweens.active).toBe(0);
  });

  it("survives a failing update and keeps others running", async () => {
    const tweens = new Tweens();
    const box = { x: 0 };
    const broken = tweens.run({ ms: 50 }, () => {
      throw new Error("boom");
    });
    const fine = tweens.to(box, { x: 4 }, { ms: 20 });
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    tweens.tick(30);
    await Promise.all([broken, fine]);
    expect(box.x).toBe(4);
    spy.mockRestore();
  });

  it("with animations off, motion is over at once but pauses keep their real length", async () => {
    const tweens = new Tweens();
    tweens.instant = true;
    const box = { x: 0 };
    let paused = false;
    void tweens.to(box, { x: 10 }, { ms: 500 });
    void tweens.wait(300).then(() => (paused = true));
    tweens.tick(16);
    await Promise.resolve();
    expect(box.x).toBe(10);
    expect(paused).toBe(false);
    tweens.tick(300);
    await Promise.resolve();
    expect(paused).toBe(true);
  });
});
