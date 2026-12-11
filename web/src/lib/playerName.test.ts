import { cleanName } from "$lib/playerName";

describe("player names", () => {
  it("are trimmed, 1 to 20 characters", () => {
    expect(cleanName("  Ana ")).toBe("Ana");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(20))).toBe("x".repeat(20));
    expect(cleanName("x".repeat(21))).toBeNull();
  });

  it("count characters as the server does (an emoji is one)", () => {
    expect(cleanName("🃏".repeat(20))).toBe("🃏".repeat(20));
  });

  it("refuse control characters", () => {
    expect(cleanName("A\tB")).toBeNull();
    expect(cleanName("A\u0085B")).toBeNull();
  });
});
