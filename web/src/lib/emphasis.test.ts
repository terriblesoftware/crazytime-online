import { emphasis } from "$lib/emphasis";

describe("emphasis", () => {
  it("splits on asterisks, marking the starred parts", () => {
    expect(emphasis("The *turn order* is *reversed*.")).toEqual([
      { text: "The ", hot: false },
      { text: "turn order", hot: true },
      { text: " is ", hot: false },
      { text: "reversed", hot: true },
      { text: ".", hot: false },
    ]);
    expect(emphasis("plain")).toEqual([{ text: "plain", hot: false }]);
  });
});
