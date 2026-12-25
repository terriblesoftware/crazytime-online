<script lang="ts">
  import { session } from "$app/session.svelte";
  import { plan, type Plan } from "$director/tutorial/plan";
  import { t } from "$i18n/en";
  import { emphasis } from "$lib/emphasis";
  import { middle, restPose, shared, type Box, type Pose, type Vec } from "$lib/robotArm";
  import { Pixels } from "$theme/art/pixels";
  import { robotFlat } from "$theme/art/robotFlat";
  import { drawRobotPixels } from "$theme/art/robotPixels";
  import { onBump } from "$ui/bump.svelte";
  import { act, type Act } from "$ui/tutorial/acts";
  import { getSpace } from "$space/engine";
  import { ON_TABLE } from "$ui/tutorial/guides";
  import { Rig } from "$ui/tutorial/rig";
  import { find, tutorial } from "$ui/tutorial/tutorial.svelte";
  import { zoom } from "$ui/zoom.svelte";

  /**
   * The tutorial's robot (D116) and what it says: hangs from the ceiling, says its words beside its
   * head, and points at what they are about. The rest is dark. A drawing only: what works is decided in
   * tutorial.svelte.ts. Where it goes is planned once a step ($director/tutorial/plan), how it moves
   * is in rig.ts, what it does in acts.ts.
   */
  const minimal = $derived(session.settings.look === "minimal");
  const bright = matchMedia("(prefers-color-scheme: light)");
  const light = $derived(
    session.settings.theme === "light" || (session.settings.theme === "system" && bright.matches),
  );
  /** no keyboard to speak of: the words are about the keys on the screen */
  const touch = matchMedia("(hover: none)").matches;

  // ---------------------------------------------------------------- what is said
  const now: Act | null = $derived(
    tutorial.stage.kind === "skipped" || tutorial.stage.kind === "theme"
      ? tutorial.stage.kind
      : tutorial.step,
  );
  /** you know each other already */
  const greets = $derived(now === "host" && tutorial.again);
  interface Word {
    readonly n: number;
    readonly parts: ReturnType<typeof emphasis>;
  }
  /** word by word; the red marks may stand around several */
  const words = $derived.by((): readonly (readonly Word[])[] => {
    if (now === null) return [];
    const T = t.tutorial;
    const said = now === "theme" ? T.theme : now === "skipped" ? T.again : T.steps[now];
    const line =
      typeof said === "string" ? said : minimal ? (touch ? said.touch : said.minimal) : said.classic;
    const text = greets ? `${T.helloAgain} ${line}` : line;
    let n = 0;
    return (now === "end" ? [text, T.again] : [text]).map((line) => {
      let hot = false;
      return line.split(" ").map((word) => {
        const parts = word
          .split("*")
          .map((part, i) => {
            if (i > 0) hot = !hot;
            return { text: part, hot };
          })
          .filter((part) => part.text !== "");
        return { n: n++, parts };
      });
    });
  });
  const total = $derived(words.reduce((sum, line) => sum + line.length, 0));
  const skippable = $derived(now !== null && now !== "skipped" && now !== "end");

  // ---------------------------------------------------------------- the screen, in its own pixels
  let innerWidth = $state(globalThis.innerWidth);
  let innerHeight = $state(globalThis.innerHeight);
  const screen = $derived({ w: innerWidth, h: innerHeight, k: zoom.overlay });
  const view = $derived({ w: screen.w / screen.k, h: screen.h / screen.k });
  const narrow = $derived(view.w < 500);
  /** how large one of its pixels is (classic: whole or half ones) */
  const unit = $derived.by(() => {
    const most = minimal ? 1.7 : 2;
    const fits = Math.min(view.w / (minimal ? 850 : 720), view.h / (minimal ? 530 : 480));
    const u = Math.max(1, Math.min(most, fits));
    return minimal ? u : Math.floor(u * 2) / 2;
  });
  /** the words' width, and the air around them that belongs to them */
  const COLUMN = $derived(narrow ? 280 : 340);
  const AIR = 12;
  const SPACE = " ";

  /** the part of it that is on the screen */
  function boxOf(element: Element): Box | null {
    const r = element.getBoundingClientRect();
    const [x, y] = [Math.max(0, r.left), Math.max(0, r.top)];
    const [w, h] = [Math.min(screen.w, r.right) - x, Math.min(screen.h, r.bottom) - y];
    return w > 0 && h > 0 ? [x / screen.k, y / screen.k, w / screen.k, h / screen.k] : null;
  }
  const boxesOf = (names: readonly string[]): Box[] =>
    names.flatMap((name) => {
      const element = find([name]);
      const box = element && boxOf(element);
      return box ? [box] : [];
    });
  /** a bright place in the dark: a box, maybe turned (rad), with round corners */
  interface Hole {
    readonly box: Box;
    readonly turn: number;
    readonly round: number;
  }
  /** the light goes round its corners as it does itself: all the way round a round key */
  function roundOf(element: Element, [, , w, h]: Box): number {
    const corner = getComputedStyle(element).borderTopLeftRadius;
    const size = parseFloat(corner) || 0;
    if (size === 0) return minimal ? 14 : 4;
    const own = element instanceof HTMLElement && element.offsetWidth > 0 ? w / element.offsetWidth : 1;
    return Math.min(corner.endsWith("%") ? (size / 100) * Math.min(w, h) : size * own, w / 2, h / 2) + 6;
  }
  /** what is drawn on the table says how it lies there (Square.svelte): that, and nothing next to it */
  function holeOf(element: Element): Hole[] {
    const box = boxOf(element);
    if (!box) return [];
    if (!(element instanceof HTMLElement) || element.dataset["turn"] === undefined) {
      const [x, y, w, h] = box;
      return [{ box: [x - 6, y - 6, w + 12, h + 12], turn: 0, round: roundOf(element, box) }];
    }
    const { turn, round } = element.dataset;
    const r = element.getBoundingClientRect();
    const parent = element.offsetParent;
    const k =
      (parent instanceof HTMLElement ? parent.getBoundingClientRect().width / parent.offsetWidth : 1) /
      screen.k;
    const [w, h] = [element.offsetWidth * k + 4, element.offsetHeight * k + 4];
    const [x, y] = [(r.left + r.width / 2) / screen.k, (r.top + r.height / 2) / screen.k];
    return [{ box: [x - w / 2, y - h / 2, w, h], turn: Number(turn), round: Number(round) * k + 2 }];
  }
  const holesOf = (names: readonly string[]): Hole[] =>
    names.flatMap((name) => {
      const element = find([name]);
      return element ? holeOf(element) : [];
    });
  /** in the robot's pixels */
  const small = (b: Box): Box => [b[0] / unit, b[1] / unit, b[2] / unit, b[3] / unit];
  function named(name: string): Box | null {
    // (minimal: a pile and the card on it are at one place)
    const element = find([name, name.replace("deck", "card")]);
    const box = element && boxOf(element);
    return box && small(box);
  }
  /** scrolls the list it is in, and nothing else, until it can be seen */
  function bringUp(element: Element): void {
    for (let list = element.parentElement; list; list = list.parentElement) {
      if (list.scrollHeight <= list.clientHeight || !/auto|scroll/.test(getComputedStyle(list).overflowY))
        continue;
      const [inner, outer] = [element.getBoundingClientRect(), list.getBoundingClientRect()];
      const k = outer.height / list.offsetHeight || 1;
      if (inner.bottom > outer.bottom) list.scrollTop += (inner.bottom - outer.bottom) / k + 8;
      else if (inner.top < outer.top) list.scrollTop -= (outer.top - inner.top) / k + 8;
      return;
    }
  }

  // ---------------------------------------------------------------- the stage
  let bubble: HTMLElement | undefined = $state();
  /** it is moving or talking (for tests) */
  let busy = $state(false);
  let canvas: HTMLCanvasElement | undefined = $state();
  /** the inside of its drawing in the minimal look */
  let sketch: ((shapes: string) => void) | null = null;

  // (where it hangs is its own business: one robot for as long as this is up)
  const rig = new Rig(100, 100, !session.settings.animations);

  /** the step whose words are up, and how many of them are out */
  let telling: Act | null = $state.raw(null);
  let out = $state(0);
  let untilNext = 0;
  /** they can be read now */
  const readable = $derived(telling !== null && telling === now && !tutorial.passing);
  /** what stays bright, and the dark patch behind the words: as far as they are out */
  let holes: readonly Hole[] = $state.raw([]);
  /** the act that light is for */
  let litFor: Act | null = $state.raw(null);
  /** it is dark around them */
  let dims = $state(false);
  // (what the light of the theme popup was on is gone with it)
  const lightOn = $derived(litFor === "theme" && now !== "theme" ? [] : holes);
  let patch: { x: number; y: number; w: number; foot: number } | null = $state.raw(null);
  let spread = $state.raw({ w: 0, h: 0 });

  /** the step it is at, laid out: what it points at, and where from */
  let laid: {
    readonly step: Act;
    readonly size: string;
    readonly target: Box | null;
    readonly plan: Plan;
  } | null = null;
  /** the step it has begun to act out (it may have to start again, when something moves) */
  let acted: Act | null = null;
  /** what is pointed at, brought into sight once */
  let shown: Element | null = null;
  let shownAt = 0;
  /** where it was on the last frame; null: it has only just come up */
  let shownIn: Box | null = null;
  /** it has come to rest: what moves it now is a press */
  let arrived = false;
  /** what the light is on: it goes out with it */
  let litOn: Element | null = null;
  /** since when everything has stood still, and since when it has been waited for */
  let last: { step: Act | null; target: Box | null } = { step: null, target: null };
  let stillAt = 0;
  let movingAt = 0;
  let frames = 0;
  /** ms, and drawn frames, without moving until it goes there (a slow computer may draw the same frame twice
      in the middle of a move), and how long it waits for that at most */
  const SETTLES = 60;
  const SETTLED_FRAMES = 4;
  const GIVES_UP = 4000;
  /** ms in which what it is in may still be unfolding */
  const UNFOLDS = 500;
  /** ms the light, and the dark, stay as they were while what comes next is still coming up (the hatch
      opens for a while): or they would flash */
  const LINGERS = 120;
  const STAYS_DARK = 1500;
  /** ms in which something new may come sliding in: it is lit once it is there, a light runs after it */
  const SLIDES = 1500;
  let litAt = 0;

  /** the words are over it */
  const under = (box: Box) =>
    patch !== null && shared(box, [patch.x, patch.y, patch.w, bubble?.offsetHeight ?? 0]) > 0;
  const far = (a: Box | null, b: Box | null) =>
    a && b
      ? // (more than a key that is pressed moves)
        Math.hypot(a[0] - b[0], a[1] - b[1]) > 6 || Math.abs(a[2] - b[2]) > 12 || Math.abs(a[3] - b[3]) > 12
      : a !== b;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  /** it, or what it is in, is on its way somewhere: a sheet that slides in, the hatch that opens */
  function moves(element: Element): boolean {
    if (element.closest("[data-moving]")) return true;
    for (let e: Element | null = element; e; e = e.parentElement)
      for (const { effect, playState } of e.getAnimations())
        if (
          playState === "running" &&
          effect instanceof KeyframeEffect &&
          Number.isFinite(effect.getComputedTiming().endTime) &&
          effect.getKeyframes().some((frame) => "transform" in frame || "translate" in frame)
        )
          return true;
    return false;
  }

  /** looks at what is on the screen, and goes on to whatever is next */
  function follow(at: number): void {
    tutorial.watch();
    const { guide } = tutorial;
    const step = now;
    const size = `${view.w}/${view.h}/${unit}`;
    if (!guide || step === null) {
      if (last.step !== null) interlude();
      last = { step: null, target: null };
      return;
    }
    const element = find(guide.at);
    if (element !== shown) {
      shownAt = at;
      shownIn = null;
      arrived = false;
    }
    if (element && at - shownAt < UNFOLDS) bringUp(element);
    shown = element;
    const target = element && boxOf(element);
    const slides =
      target !== null &&
      !arrived &&
      at - shownAt < SLIDES &&
      ((element !== null && moves(element)) ||
        (shownIn !== null && Math.hypot(target[0] - shownIn[0], target[1] - shownIn[1]) > 1.5));
    if (target !== null && shownIn !== null && !slides) arrived = true;
    shownIn = target;
    if (step !== last.step) movingAt = at;
    const ready =
      !tutorial.passing &&
      (guide.at.length === 0 || target !== null) &&
      (!guide.with || find([guide.with]) !== null);
    if (step !== last.step || far(target, last.target) || !ready) {
      if (stillAt !== 0) movingAt = Math.max(movingAt, stillAt);
      last = { step, target };
      stillAt = at;
      frames = 0;
    }
    // the light goes over at once, and follows
    const alone = guide.close !== undefined && rig.aim !== null;
    const lit =
      ready && !slides
        ? [
            ...(element ? holeOf(element) : []),
            ...(alone ? [] : holesOf([...(guide.show ?? []), ...(guide.bright ?? [])])),
          ]
        : [];
    const passing = tutorial.passing;
    if (ready) litAt = at;
    dims = ready || at - litAt < STAYS_DARK;
    // (while the next thing is still coming up, the light stays where it was, if that is still there)
    const lingers = !ready && !passing && at - litAt < LINGERS && litOn?.isConnected === true;
    if (!lingers) {
      if (!same(lit, holes)) holes = lit;
      litFor = step;
      litOn = element;
    }

    if (guide.with && (!ready || passing)) {
      // (they come and go with it; but a turned phone only draws it anew)
      if (telling === step && (passing || at - litAt >= LINGERS)) {
        hush();
        laid = null;
      }
      return;
    }
    frames++;
    const settled = at - stillAt >= SETTLES && frames >= SETTLED_FRAMES;
    if (!settled && at - movingAt < GIVES_UP) return;
    if (laid?.step !== step) begin(step, target, size);
    else if (laid.size !== size || far(target, laid.target)) {
      // (moved before it has said a word: from the start)
      if (telling === step) goOver(step, target, size);
      else begin(step, target, size);
    }
  }

  /** where it goes for this, with these words */
  function layOut(target: Box | null, lean: number, said: { box: Box; pose: Pose } | null = null) {
    const guide = tutorial.guide ?? { at: [] };
    const all = (names: readonly string[] | undefined) => boxesOf(names ?? []).map(small);
    const stage = {
      w: view.w / unit,
      h: view.h / unit,
      target: target && small(target),
      keep: all([...(guide.show ?? []), ...(guide.keep ?? []), ...(guide.then ? [guide.then] : [])]),
      soft: all(guide.soft),
      clear: all(ON_TABLE),
      lean,
    };
    if (said) return { column: 0, p: plan({ ...stage, words: [said.box[2], said.box[3]], said }) };
    const from = (column: number) => ({ column, p: plan({ ...stage, words: measure(column) }) });
    // (a narrower column where the wide one has no good place)
    const wide = from(COLUMN);
    if (wide.p.cost < 110) return wide;
    const slim = from(COLUMN * 0.7);
    return slim.p.cost + 100 < wide.p.cost ? slim : wide;
  }
  /** the same, but it points from right in front of the thing, if that is asked for */
  function closer(target: Box | null, p: Plan): Plan {
    const close = tutorial.guide?.close;
    if (!close || !target) return p;
    const { at } = plan({
      w: view.w / unit,
      h: view.h / unit,
      target: small(target),
      keep: boxesOf(close).map(small),
      soft: [],
      clear: [],
      words: [0, 0],
      said: { box: p.words, pose: p.near },
      straight: true,
    });
    return { ...p, at };
  }
  /** the size of the words in this column, with the air around them: as narrow as their longest line */
  function measure(column: number): Vec {
    if (!bubble) return [0, 0];
    bubble.style.width = `${column}px`;
    const wide = Math.max(
      ...Array.from(bubble.querySelectorAll("i"), (word) => word.offsetLeft + word.offsetWidth),
    );
    const least = tutorial.next === null ? 60 : 190;
    bubble.style.width = `${Math.max(wide + 1, least)}px`;
    return [(bubble.offsetWidth + AIR * 2) / unit, (bubble.offsetHeight + AIR * 2) / unit];
  }
  function put({ words: box }: Plan, column: number): void {
    if (!bubble) return;
    measure(column);
    const [x, y] = [Math.round(box[0] * unit) + AIR, Math.round(box[1] * unit) + AIR];
    bubble.style.left = `${x}px`;
    bubble.style.top = `${y}px`;
    const foot = bubble.querySelector<HTMLElement>(".foot");
    patch = { x, y, w: bubble.offsetWidth, foot: foot?.offsetTop ?? bubble.offsetHeight };
    spreadOut();
  }
  /** the patch goes as far as the words that are out */
  function spreadOut(): void {
    if (!bubble) return;
    const all = [...bubble.querySelectorAll<HTMLElement>("i")];
    if (out >= all.length) {
      spread = { w: bubble.offsetWidth, h: bubble.offsetHeight };
      return;
    }
    const until = all.slice(0, out + 1);
    spread = {
      w: Math.max(...until.map((word) => word.offsetLeft + word.offsetWidth)),
      h: Math.max(...until.map((word) => word.offsetTop + word.offsetHeight)),
    };
  }

  const leaning = (step: Act) => (step === "hit" ? 1.4 : 1);

  /** over to the thing, the words, and then it points */
  function begin(step: Act, target: Box | null, size: string): void {
    hush();
    const { column, p: first } = layOut(target, leaning(step));
    const p = closer(target, first);
    laid = { step, size, target, plan: p };
    rig.stop().fresh();
    if (!rig.here) rig.enter(Math.max(60, Math.min(rig.w - 60, p.near.x)));
    const to: Vec = [p.near.hx, p.near.hy];
    const { guide } = tutorial;
    const second = guide?.then ? named(guide.then) : null;
    rig.add(
      rig.do(() => {
        rig.aim = null;
        rig.hands = "time";
        rig.mood = "rest";
        rig.guard = [];
      }),
      // the eye first, then the head, then it goes
      rig.gazeAt(to, 0.08),
      rig.turned(to, 0.6, { pace: 0.9, least: 0.16 }),
      rig.to(p.near, { least: 0.3, pace: 0.95 }),
      rig.gazeAt(null, 0.04),
      rig.do(() => {
        rig.guard = [p.words, ...(target ? [small(target)] : []), ...boxesOf(guide?.show ?? []).map(small)];
      }),
      rig.do(() => {
        acted = step;
      }),
      act(step, {
        r: rig,
        say: rig.do(() => {
          out = rig.still ? total : 0;
          untilNext = 0.13;
          telling = step;
          put(p, column);
        }),
        heard: (part) => ({ start: () => () => telling !== step || out >= total * part }),
        point: target ? rig.point(small(target), p.at) : [],
        then: second
          ? [
              rig.wait(0.5),
              rig.do(() => {
                const said = { box: p.words, pose: p.at };
                const stage = { w: rig.w, h: rig.h, keep: [], soft: [], clear: [], words: [0, 0] as const };
                rig.first(rig.point(second, plan({ ...stage, target: second, said }).at));
              }),
            ]
          : [],
        greets,
        anew: acted !== step,
        box: named,
      }),
    );
  }
  /** the same step, but what it points at is another thing now, or somewhere else */
  function goOver(step: Act, target: Box | null, size: string): void {
    if (!laid) return;
    const was = laid;
    const resized = was.size !== size;
    let { p } = layOut(target, 1, { box: was.plan.words, pose: was.plan.at });
    p = closer(target, p);
    // its words stay where they are, unless they are in the way there
    if (resized || p.blocked) {
      const { column, p: moved } = layOut(target, 1);
      if (resized || !moved.blocked) {
        p = closer(target, moved);
        put(p, column);
      }
    }
    laid = { step, size, target, plan: p };
    rig.stop().fresh();
    rig.guard = [p.words, ...(target ? [small(target)] : [])];
    rig.mood = "focus";
    if (target) rig.add(rig.point(small(target), p.at, 0.3));
    else rig.add(rig.to(p.near));
  }
  function hush(): void {
    telling = null;
    patch = null;
    out = 0;
  }
  /** something plays, or it is over: it draws back and watches */
  function interlude(): void {
    hush();
    laid = acted = null;
    // (the light stays where it is while the dark around it goes: or it would get dark there first)
    litOn = null;
    dims = false;
    if (!rig.here) return;
    if (!tutorial.telling) {
      rig.leave();
      return;
    }
    rig.stop();
    rig.aim = null;
    rig.guard = [];
    rig.hands = "time";
    rig.mood = "keen";
    // (where it hides least of the table)
    const x = narrow ? rig.w / 2 : rig.w * 0.27;
    rig.add(rig.gazeAt(null), rig.to(restPose(x), { pace: 0.7 }), rig.feel("rest"));
  }
  $effect(() =>
    session.onCue((cue) => {
      // its eye goes to whoever does something
      if (now !== null || !rig.here || (cue.kind !== "reveal" && cue.kind !== "hit")) return;
      const box = named(cue.player === 0 ? "pile" : `card-${cue.player}`);
      if (box) rig.gaze = middle(box);
    }),
  );

  let leaves: "watches" | "goes" | null = null;
  /** you are off to a lobby, and it leaves before you do */
  function seeOff(): void {
    if (leaves === null) {
      leaves = "watches";
      hush();
      laid = acted = null;
      litOn = null;
      dims = false;
      if (rig.here) {
        rig.stop();
        rig.aim = rig.gaze = null;
        rig.guard = [];
        rig.hands = "time";
        rig.mood = "keen";
        rig.add(rig.back());
      }
    }
    if (leaves === "watches") {
      const saucer = tutorial.boarding === "saucer" ? getSpace()?.saucer : null;
      const at: Vec | null = saucer ? [saucer.x * rig.w, Math.max(-200, saucer.y * rig.h)] : null;
      if (tutorial.boarding === "doors") {
        leaves = "goes";
        rig.leave();
      } else if (saucer?.overhead) {
        leaves = "goes";
        rig.board();
      } else if (at && rig.here) {
        if (rig.mood !== "wide") rig.stop().add(rig.turned(at, 0.4));
        rig.gaze = at;
        rig.mood = "wide";
      }
    }
    if (rig.gone) tutorial.boarding = null;
  }

  function speak(dt: number): void {
    if (telling === null || out >= total || (untilNext -= dt) > 0) return;
    const word = words.flat()[out];
    out++;
    spreadOut();
    const text = word?.parts.map((part) => part.text).join("") ?? "";
    rig.voice = Math.min(1, 0.55 + text.length * 0.05);
    // a breath after a comma or a full stop
    const pause = /[.!?]$/.test(text) ? 0.33 : /[,:]$/.test(text) ? 0.15 : 0.062;
    untilNext = pause * (telling === "hit" ? 1.15 : 1);
  }

  // ---------------------------------------------------------------- every frame
  function drawing(svg: SVGSVGElement) {
    sketch = (shapes) => (svg.innerHTML = shapes);
    return () => (sketch = null);
  }
  let pixels: Pixels | null = null;
  let drawn: readonly [number, number, number, number] = [0, 0, 0, 0];
  function draw(): void {
    sketch?.(rig.gone ? "" : robotFlat(rig.look, light ? "light" : "dark", rig.w));
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const [w, h] = [Math.ceil(rig.w), Math.ceil(rig.h)];
    if (pixels?.w !== w || pixels.h !== h) {
      pixels = new Pixels(w, h);
      [canvas.width, canvas.height] = [w, h];
    }
    pixels.clear();
    if (!rig.gone) drawRobotPixels(pixels, rig.look);
    // (what was drawn before, and what is now)
    for (const [x, y, wide, high] of [drawn, pixels.dirty])
      if (wide > 0 && high > 0) ctx.putImageData(pixels.image, 0, 0, x, y, wide, high);
    drawn = pixels.dirty;
  }
  $effect(() => {
    // (nothing of the last look's picture is left)
    if (canvas) pixels = null;
  });
  $effect(() => {
    let before = performance.now();
    let frame = requestAnimationFrame(function loop(at) {
      frame = requestAnimationFrame(loop);
      // (a fast screen does not need every frame)
      if (at - before < 12) return;
      const dt = Math.min(0.05, (at - before) / 1000) * tutorial.pace;
      before = at;
      rig.still = !session.settings.animations;
      if (rig.w !== view.w / unit || rig.h !== view.h / unit) rig.resize(view.w / unit, view.h / unit);
      if (tutorial.boarding) seeOff();
      else follow(at);
      rig.step(dt);
      speak(dt);
      draw();
      tutorial.onStage = !rig.gone;
      busy = rig.busy || (telling !== null && out < total);
    });
    return () => {
      cancelAnimationFrame(frame);
      tutorial.onStage = false;
    };
  });
  $effect(() => {
    tutorial.shown = readable;
  });
  onBump(
    () => tutorial.shake,
    () => rig.refuse(),
  );

  // ---------------------------------------------------------------- the pointer
  const pointAt = (event: MouseEvent): Vec => [
    event.clientX / screen.k / unit,
    event.clientY / screen.k / unit,
  ];
  /** whatever can be pressed comes before its head */
  const free = (event: MouseEvent) =>
    !tutorial.works(event.target) && !(event.target as Element | null)?.closest("button");
  let finger = false;
  let inside = false;
  function moved(event: PointerEvent): void {
    if (event.pointerType === "touch") return;
    const p = pointAt(event);
    rig.pointer(p);
    // (nothing else works while a step waits, so a button under it is only a picture)
    const on = rig.here && !tutorial.works(event.target) && rig.hit(p);
    document.documentElement.classList.toggle("on-robot", on);
    // (once when it comes in; the edge is wider on the way out)
    if (on && !inside) rig.notice(p);
    inside = on || (inside && rig.hit(p, 9));
  }
  function clicked(event: MouseEvent): void {
    const p = pointAt(event);
    if (rig.hit(p, finger ? 5 : 0)) rig.poke(p);
    else if (finger) rig.tapped(p);
  }
  $effect(() => {
    tutorial.touched = clicked;
    return () => {
      tutorial.touched = null;
      document.documentElement.classList.remove("on-robot");
    };
  });
</script>

{#snippet lit({ box: [x, y, w, h], turn, round }: Hole)}
  <rect
    {x}
    {y}
    width={w}
    height={h}
    rx={round}
    transform="rotate({(turn * 180) / Math.PI} {x + w / 2} {y + h / 2})"
    fill="#000"
  />
{/snippet}

<svelte:window
  bind:innerWidth
  bind:innerHeight
  onpointermove={moved}
  onpointerdowncapture={(event: PointerEvent) => (finger = event.pointerType === "touch")}
  onclick={(event: MouseEvent) => {
    // (during the steps the tutorial's guard says so)
    if (free(event)) clicked(event);
  }}
/>
<svelte:document
  onpointerleave={() => {
    rig.pointer(null);
  }}
/>

<div
  class="stage"
  class:over={tutorial.stage.kind === "theme"}
  class:boarding={tutorial.boarding !== null}
  class:minimal
  class:light
  class:narrow
  class:whisper={telling === "hit"}
  data-tutorial-busy={busy}
>
  <!-- (after the theme popup, which was dark around it too, it is dark at once) -->
  <svg class="dark" class:on={dims} class:stays={now === "host" && !greets} aria-hidden="true">
    <mask id="tutorial-holes" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
      <rect width="100%" height="100%" fill="#fff" />
      {#each lightOn as hole, i (i)}{@render lit(hole)}{/each}
    </mask>
    <!-- (the words' patch is over what is bright, where they have to be) -->
    <mask id="tutorial-seen" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
      <rect width="100%" height="100%" fill="#fff" />
      {#each lightOn.filter(({ box }) => !under(box)) as hole, i (i)}{@render lit(hole)}{/each}
    </mask>
    <rect
      class="dim"
      width="100%"
      height="100%"
      fill-opacity={tutorial.guide?.dim ?? 0}
      mask="url(#tutorial-holes)"
    />
    <g mask="url(#tutorial-seen)">
      {#if patch && readable}
        <g class="patch">
          <rect x={patch.x - 14} y={patch.y - 10} width={spread.w + 28} height={spread.h + 20} rx="20" />
          <rect
            x={patch.x - 14}
            y={patch.y + patch.foot - 8}
            width={patch.w + 28}
            height={Math.max(0, (bubble?.offsetHeight ?? 0) - patch.foot) + 18}
            rx="20"
          />
        </g>
      {/if}
    </g>
  </svg>

  {#if minimal}
    <svg class="robot" viewBox="0 0 {view.w / unit} {view.h / unit}" aria-hidden="true" {@attach drawing}
    ></svg>
  {:else}
    <canvas
      class="robot"
      style:width="{Math.ceil(view.w / unit) * unit}px"
      style:height="{Math.ceil(view.h / unit) * unit}px"
      bind:this={canvas}
      aria-hidden="true"
    ></canvas>
  {/if}

  <!-- (measured before they are shown) -->
  {#if now !== null && !tutorial.boarding}
    <div
      class="words"
      data-tutorial-box
      role="status"
      bind:this={bubble}
      style:visibility={readable ? "visible" : "hidden"}
    >
      <span class="name" aria-hidden="true">{t.tutorial.robot}</span>
      {#each words as line, i (i)}
        <p class:more={i > 0}>
          {#each line as word (word.n)}<i class:out={word.n < out}>
              {#each word.parts as part, n (n)}{#if part.hot}<strong>
                    {part.text}
                  </strong>{:else}{part.text}{/if}{/each}
            </i>{SPACE}{/each}
        </p>
      {/each}
      <div class="foot">
        {#if skippable}
          <button class="skip" onclick={() => tutorial.skip()}>{t.tutorial.skip}</button>
        {/if}
        {#if tutorial.next !== null}
          <button class="next" onclick={() => tutorial.goOn()}>{tutorial.next}</button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .stage {
    position: fixed;
    inset: 0;
    z-index: 72;
    overflow: hidden;
    pointer-events: none;
    --said: #fff;
    --quiet: #d8d0e6;
    --hot: #ff6a55;
    --faint: #8b7fb0;
    --way-out: #b9b0cd;
    --behind: rgb(5 3 10 / 90%);
  }
  /* over the theme popup's dark */
  .stage.over {
    z-index: 91;
  }
  /* over the arrival */
  .stage.boarding {
    z-index: 201;
  }
  .stage.minimal.light {
    --said: #1f1740;
    --quiet: #3b3260;
    --hot: #c4271c;
    --faint: #776c9b;
    --way-out: #5c527b;
    --behind: rgb(246 243 255 / 95%);
  }
  .dark,
  .robot {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
  }
  .dark,
  svg.robot {
    width: 100%;
    height: 100%;
  }
  canvas.robot {
    image-rendering: pixelated;
  }
  .dim {
    fill: rgb(5 3 10);
    opacity: 0;
    transition:
      opacity 160ms linear,
      fill-opacity 160ms linear;
  }
  .dark.on .dim {
    opacity: 1;
  }
  .dark.stays .dim {
    transition: none;
  }
  .patch {
    fill: var(--behind);
    filter: blur(8px);
  }
  .patch rect {
    transition:
      width 160ms linear,
      height 160ms linear;
  }
  .words {
    position: absolute;
    left: 0;
    top: 0;
    color: var(--said);
  }
  .words button {
    pointer-events: auto;
    cursor: pointer;
  }
  .name {
    display: table;
    margin-bottom: 5px;
    color: var(--faint);
    font: 11px/12px var(--font-pix);
    user-select: none;
  }
  p {
    margin: 0;
    font: 20px/1.35 var(--font-body);
    text-wrap: balance;
  }
  .more {
    margin-top: 6px;
    color: var(--quiet);
    font-size: 17px;
  }
  .whisper p {
    color: var(--quiet);
    font-size: 18px;
  }
  i {
    font-style: normal;
    opacity: 0;
  }
  i.out {
    opacity: 1;
    transition: opacity 180ms linear;
  }
  strong {
    color: var(--hot);
    font-weight: inherit;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-top: 9px;
  }
  .skip {
    padding: 5px 0;
    border: 0;
    background: none;
    color: var(--way-out);
    font: 16px/1.35 var(--font-body);
    text-decoration: underline;
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  .skip:hover {
    color: var(--said);
  }
  .next {
    padding: 7px 14px;
    border: 2px solid var(--hot);
    background: none;
    color: var(--said);
    font: 14px/1 var(--font-pix);
  }
  .next:hover {
    background: var(--hot);
    color: #14070a;
  }
  .minimal .name {
    margin-bottom: 6px;
    font: 600 11px/12px var(--m-font);
    letter-spacing: 0.06em;
  }
  .minimal p {
    font: 550 18px/1.38 var(--m-font);
  }
  .minimal .more {
    font-size: 15px;
  }
  .minimal.whisper p {
    font-weight: 500;
    font-size: 16.5px;
  }
  .minimal strong {
    font-weight: 750;
  }
  .minimal .skip {
    font: 500 15px/1.4 var(--m-font);
  }
  .minimal .next {
    padding: 7px 15px 8px;
    border-radius: 10px;
    font: 650 15px/1.2 var(--m-font);
  }
  .narrow p {
    font-size: 17px;
  }
  .narrow.whisper p {
    font-size: 16px;
  }
  .narrow .foot {
    margin-top: 3px;
  }
  .narrow .skip {
    padding: 9px 0;
  }
  .narrow .next {
    padding: 9px 18px 10px;
  }
  :global(.on-robot),
  :global(.on-robot *) {
    cursor: pointer !important;
  }
</style>
