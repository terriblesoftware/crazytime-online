import { cleanEndpoint } from "$lib/endpoint";

const clean = (text: string) => cleanEndpoint(text, "http:");

describe("server address", () => {
  it("takes a plain host, with or without a port", () => {
    expect(clean("localhost:1212")).toBe("http://localhost:1212");
    expect(clean(" 192.168.1.4:1212 ")).toBe("http://192.168.1.4:1212");
    expect(cleanEndpoint("play.example.org", "https:")).toBe("https://play.example.org");
  });

  it("keeps a full address, as http(s), without slashes at the end", () => {
    expect(clean("https://play.example.org/game//")).toBe("https://play.example.org/game");
    expect(clean("ws://localhost:1212")).toBe("http://localhost:1212");
    expect(clean("wss://play.example.org")).toBe("https://play.example.org");
  });

  it("refuses what cannot be an address", () => {
    for (const text of ["", "  ", "http://", "ftp://example.org", "two words"])
      expect(clean(text)).toBeNull();
  });
});
