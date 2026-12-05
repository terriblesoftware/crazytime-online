import { checkLobbyCode } from "$lib/lobbyCode";

describe("checkLobbyCode", () => {
  it("accepts a valid code and normalizes case and whitespace", () => {
    expect(checkLobbyCode("  k9h3mx ")).toEqual({ ok: true, code: "K9H3MX" });
  });

  it("rejects wrong lengths", () => {
    expect(checkLobbyCode("K9H3M")).toEqual({ ok: false, reason: "length" });
    expect(checkLobbyCode("K9H3MXX")).toEqual({ ok: false, reason: "length" });
    expect(checkLobbyCode("")).toEqual({ ok: false, reason: "length" });
  });

  it.each(["0", "O", "1", "I"])("rejects the ambiguous character %s", (bad) => {
    expect(checkLobbyCode(`K9H3M${bad}`)).toEqual({ ok: false, reason: "character", character: bad });
  });

  it("reports the first invalid character", () => {
    expect(checkLobbyCode("AB-C!D")).toEqual({ ok: false, reason: "character", character: "-" });
  });
});
