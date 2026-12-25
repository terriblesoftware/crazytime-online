import { readRuleFile, writeRuleFile } from "$lib/ruleFile";

describe("rules files", () => {
  const rules = [
    { criteria: "When the revealed card is of type Sun", rule: "next player is skipped in turn" },
    { criteria: "ß “quoted” \\ line\nbreak", rule: "…" },
  ];

  it("come back as they were written, in the same order", () => {
    expect(readRuleFile(writeRuleFile(rules))).toEqual(rules);
    expect(readRuleFile(writeRuleFile([]))).toEqual([]);
  });

  it("are nothing else", () => {
    for (const text of [
      "",
      "hello",
      "null",
      "[]",
      "{}",
      '{"rules":[]}',
      '{"game":"Chaoz Time"}',
      '{"game":"Chaoz Time","rules":[null]}',
      '{"game":"Chaoz Time","rules":[{"criteria":"a"}]}',
      '{"game":"Chaoz Time","rules":[{"criteria":"a","effect":1}]}',
    ])
      expect(readRuleFile(text), text).toBeNull();
  });
});
