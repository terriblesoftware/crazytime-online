import { describe, expect, it } from "vitest";
import { bounces } from "$theme/art/screensaver";

describe("the idle tube's clock", () => {
  it("changes colour at the side walls and at the top and bottom alike", () => {
    // across: at a wall every 1 / 0.16 s from 3.75 s; up and down: every 1 / 0.11 s from 8.18 s
    const at = [3.75, 8.182, 10, 16.25, 17.273];
    for (const [i, t] of at.entries()) {
      expect(bounces(t - 0.01)).toBe(i);
      expect(bounces(t + 0.01)).toBe(i + 1);
    }
  });
});
