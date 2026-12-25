import { VERSION } from "$lib/version";

const cargo = Object.values(
  import.meta.glob<string>("/../server/Cargo.toml", { query: "?raw", import: "default", eager: true }),
)[0];

it("the version shown is the server's too", () => {
  expect(/^version = "(.+)"$/m.exec(cargo ?? "")?.[1]).toBe(VERSION);
});
