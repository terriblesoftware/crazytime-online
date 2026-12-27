import type { JudgeList } from "$protocol/generated/judge/JudgeList";
import type { JudgeRequest } from "$protocol/generated/judge/JudgeRequest";
import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";

/** `just judge`'s own server (server/examples/judge.rs), through the dev server */
async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/judge/api/${path}`, init);
  if (!response.ok) throw new Error(await response.text());
  return (await response.json()) as T;
}

export const loadRounds = () => ask<JudgeList>("rounds");
export const loadRound = (id: string) => ask<JudgeRound>(`rounds/${encodeURIComponent(id)}`);
export const decide = (request: JudgeRequest) =>
  ask<JudgeList>("decide", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
