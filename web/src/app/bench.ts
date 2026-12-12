import { session } from "$app/session.svelte";
import { getSpace } from "$space/engine";

/**
 * Dev-only performance run, for browsers a test tool cannot drive (Firefox): open the page with
 * `?bench=<collector URL>` and it measures by itself, then POSTs the results as JSON there.
 * - frame times (requestAnimationFrame intervals; run the browser uncapped to see real costs) on
 *   the start screen and in a running match (you on autopilot), for each background level
 * - the 3D space's GPU breakdown (Space.benchmark) where GPU timer queries exist
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function frameTimes(ms: number): Promise<Record<string, number>> {
  const gaps: number[] = [];
  let last = performance.now();
  const end = last + ms;
  await new Promise<void>((resolve) => {
    const tick = (now: number) => {
      gaps.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  gaps.sort((a, b) => a - b);
  const at = (q: number) => Math.round((gaps[Math.floor(q * (gaps.length - 1))] ?? 0) * 100) / 100;
  const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
  return { fps: Math.round(1000 / mean), "median ms": at(0.5), "p95 ms": at(0.95), "max ms": at(1) };
}

export async function runBench(target: string): Promise<void> {
  const out: Record<string, unknown> = {
    ua: navigator.userAgent,
    viewport: `${String(innerWidth)}x${String(innerHeight)}`,
  };
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    out["renderer"] =
      gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
    out["gpu timer queries"] = !!gl?.getExtension("EXT_disjoint_timer_query_webgl2");
    await wait(4000);
    for (const level of ["space", "painted", "still"] as const) {
      session.saveSettings({ backdrop: level, animations: true });
      await wait(1500);
      out[`start screen · ${level}`] = await frameTimes(5000);
    }
    session.saveSettings({ backdrop: "space" });
    await wait(1500);
    out["space GPU breakdown (start screen)"] = (await getSpace()?.benchmark()) ?? "no space";
    // a match: host, three bots, you on autopilot
    session.host();
    await wait(2500);
    for (const level of ["Level4", "Level3", "Level2"] as const) {
      session.addBot(level);
      await wait(200);
    }
    session.send({ SetAutopilot: "Level4" });
    session.send("StartMatch");
    await wait(9000); // the arrival cutscene, then the match gets going
    for (const level of ["space", "painted", "still"] as const) {
      session.saveSettings({ backdrop: level });
      await wait(1500);
      out[`match · ${level}`] = await frameTimes(6000);
    }
    session.saveSettings({ backdrop: "space", animations: false });
    await wait(1500);
    out["match · space · animations off"] = await frameTimes(6000);
    session.saveSettings({ animations: true });
  } catch (error) {
    out["error"] = String(error);
  }
  await fetch(target, { method: "POST", body: JSON.stringify(out, null, 2) });
}
