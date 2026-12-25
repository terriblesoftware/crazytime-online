import { describe, expect, it } from "vitest";
import { look, together, type Trial } from "$ui/together";

describe("trying things out together", () => {
  it("lets everyone change before anyone looks", () => {
    const done: string[] = [];
    function* trial(name: string, rounds: number): Trial {
      for (let i = 0; i < rounds; i++) {
        done.push(`change ${name}`);
        const seen = yield* look(() => {
          done.push(`look ${name}`);
          return i;
        });
        expect(seen).toBe(i);
      }
      done.push(`end ${name}`);
    }
    together([trial("a", 1), trial("b", 2)]);
    expect(done).toEqual([
      "change a",
      "change b",
      "look a",
      "look b",
      "end a",
      "change b",
      "look b",
      "end b",
    ]);
  });
  it("gives what was seen, nothing and false too", () => {
    const seen: unknown[] = [];
    function* trial(): Trial {
      seen.push(yield* look(() => false));
      seen.push(yield* look(() => undefined));
    }
    together([trial()]);
    expect(seen).toEqual([false, undefined]);
  });
});
