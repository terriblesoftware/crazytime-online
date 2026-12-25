import { patientStep } from "$lib/patience";

describe("a cutscene's time", () => {
  it("follows the clock while frames come in time", () => {
    const step = patientStep(40, 1000);
    expect([16, 17, 40].map(step)).toEqual([16, 17, 40]);
  });

  it("waits out a stall", () => {
    const step = patientStep(40, 1000);
    expect([16, 700, 16].map(step)).toEqual([16, 40, 16]);
  });

  it("is not much longer on a slow computer", () => {
    const step = patientStep(40, 1000);
    const drawn = Array.from({ length: 40 }, () => step(250)).reduce((a, b) => a + b);
    expect(drawn).toBe(40 * 250 - 1000);
  });
});
