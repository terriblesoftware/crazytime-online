import { ClockOffset, SequenceTracker } from "$net/sequence";

describe("SequenceTracker", () => {
  it("accepts the first id and consecutive ids", () => {
    const tracker = new SequenceTracker();
    expect(tracker.check(5)).toEqual({ kind: "in-order" });
    expect(tracker.check(6)).toEqual({ kind: "in-order" });
  });

  it("reports gaps with the number of missing packets", () => {
    const tracker = new SequenceTracker();
    tracker.check(0);
    expect(tracker.check(3)).toEqual({ kind: "gap", missing: 2 });
    expect(tracker.check(4)).toEqual({ kind: "in-order" });
  });

  it("drops duplicates and old packets", () => {
    const tracker = new SequenceTracker();
    tracker.check(0);
    tracker.check(1);
    expect(tracker.check(1)).toEqual({ kind: "stale" });
    expect(tracker.check(0)).toEqual({ kind: "stale" });
  });

  it("starts over after a reset (new connection)", () => {
    const tracker = new SequenceTracker();
    tracker.check(40);
    tracker.reset();
    expect(tracker.check(0)).toEqual({ kind: "in-order" });
  });
});

describe("ClockOffset", () => {
  it("keeps the least-delayed sample", () => {
    const clock = new ClockOffset(3);
    expect(clock.offset).toBe(0);
    clock.add(1000, 900); // +100 (slow packet)
    clock.add(2000, 1850); // +150 (fastest)
    clock.add(3000, 2880); // +120
    expect(clock.offset).toBe(150);
    clock.add(4000, 3890); // window drops the +100 sample, +150 still best
    expect(clock.offset).toBe(150);
    clock.add(5000, 4890);
    clock.add(6000, 5890);
    expect(clock.offset).toBe(110);
  });
});
