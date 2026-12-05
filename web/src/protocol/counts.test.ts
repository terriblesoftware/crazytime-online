import { countOf, formatCount, readTypedDigits } from "$protocol/counts";

describe("readTypedDigits", () => {
  it.each([
    ["1", "01:00", "One"],
    ["10", "10:00", "Ten"],
    ["13", "01:30", "OneThirty"],
    ["130", "13:00", "Thirteen"],
    ["23", "02:30", "TwoThirty"],
    ["93", "09:30", "NineThirty"],
    ["230", "02:30", "TwoThirty"],
    ["930", "09:30", "NineThirty"],
    ["03", "03:00", "Three"],
    ["15", "15:00", "Fifteen"],
    ["113", "11:30", "ElevenThirty"],
    ["123", "12:30", "TwelveThirty"],
    ["013", "01:30", "OneThirty"],
    ["1230", "12:30", "TwelveThirty"],
    ["0", "00:00", "Zero"],
    ["1930", "19:30", "NineteenThirty"],
  ])("%s → %s", (digits, text, count) => {
    expect(readTypedDigits(digits)).toEqual({ kind: "valid", text, count });
  });

  it.each([
    ["20", "20:00"],
    ["125", "12:50"],
    ["1215", "12:15"],
    ["99", "99:00"],
  ])("%s is shaped like a time but not sayable", (digits, text) => {
    expect(readTypedDigits(digits)).toEqual({ kind: "invalid", text });
  });

  it("is empty with no digits", () => {
    expect(readTypedDigits("")).toEqual({ kind: "empty" });
  });
});

describe("formatCount", () => {
  it("round-trips every sayable count", () => {
    for (let hours = 0; hours <= 19; hours++) {
      for (const half of [false, true]) {
        const count = countOf(hours, half);
        expect(count).not.toBeNull();
        if (count === null) continue;
        expect(readTypedDigits(formatCount(count).replace(":", ""))).toMatchObject({ count });
      }
    }
  });

  it("spells out the rule-name utterance", () => {
    expect(formatCount("NameOfThisRule")).toBe("the name of this rule");
  });
});
