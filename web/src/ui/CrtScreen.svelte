<script lang="ts">
  import { session } from "$app/session.svelte";
  import {
    BEAM_OFF,
    BEAM_OFF_S,
    BEAM_ON,
    CRT_H,
    CRT_W,
    bakeSteady,
    beamAt,
    paintCrt,
    paintRuleCard,
    paintSteady,
    readSource,
  } from "$theme/art/crt";
  import { TEXTURE_CANVAS } from "$theme/art/canvas";
  import { paintScreensaver } from "$theme/art/screensaver";
  import { loadRuleArt } from "$theme/art/scans";
  import { reading } from "$ui/reading.svelte";
  import { ruleWording } from "$ui/ruleWording";
  import { t } from "$i18n/en";

  /**
   * The CRT tube on the rules wall: switched off (dark glass) while the reader is empty; a card
   * going in switches it on and shows the matching red effect card (the rule's "then"); taking it
   * out shuts it down. Swapping one card for another keeps it on. Between matches the empty tube
   * plays a screensaver, never during one: it would draw the eye. Always the same size.
   */
  let {
    thenText,
    waiting,
  }: {
    thenText: string | null;
    /** between matches: with no card in, a clock melts and bounces about on it */
    waiting: boolean;
  } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let on = false;
  let switchedAt = -1e9;
  let source: ImageData | null = null;

  $effect(() => {
    const text = thenText;
    const large = reading.bigText;
    const wasOn = on;
    on = text !== null;
    if (on !== wasOn) switchedAt = performance.now();
    // switching off keeps the last picture for the shutdown
    if (text === null) return;
    let cancelled = false;
    const wording = ruleWording(text, "effect");
    void Promise.all([
      loadRuleArt(wording.art),
      document.fonts.load('400 20px "Source Sans 3"'),
      document.fonts.load('600 20px "Source Sans 3"'),
      document.fonts.load('700 20px "Source Sans 3"'),
      document.fonts.load('700 20px "Source Serif 4"'),
    ]).then(([art]) => {
      if (cancelled) return;
      const banner = wording.advanced ? t.ruleCards.advanced : null;
      const how = wording.fine ? "fine" : large ? "large" : "card";
      source = readSource(paintRuleCard(art, wording.box, wording.words, banner, how));
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    const moving = session.settings.animations;
    const idle = moving && waiting && thenText === null;
    const saver = idle ? document.createElement("canvas") : null;
    if (saver) [saver.width, saver.height] = [CRT_W, CRT_H];
    const picture = saver?.getContext("2d", TEXTURE_CANVAS) ?? null;
    /** when the screensaver came on: it fades in, once the last card's picture has shut down */
    let savingSince = 0;
    let savedAt = 0;
    let frame = 0;
    let last = 0;
    let darkPainted = false;
    // the switched-on picture, baked once per card (see bakeSteady)
    let steady: HTMLCanvasElement | null = null;
    let steadyFor: ImageData | null = null;
    let stillFor: ImageData | null = null;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 33) return;
      last = now;
      const since = (now - switchedAt) / 1000;
      if (picture && since > BEAM_OFF_S) {
        // twelve pictures a second are plenty for it
        if (now - savedAt < 80) return;
        savedAt = now;
        savingSince ||= now;
        paintScreensaver(picture, now / 1000, t.rules.insertCard);
        const level = Math.min(1, (now - savingSince) / 900);
        paintCrt(ctx, {
          source: picture.getImageData(0, 0, CRT_W, CRT_H),
          beam: { ...BEAM_ON, level },
          time: now / 1000,
        });
        return;
      }
      // a dark tube needs painting only once
      const dark = !on && (since > BEAM_OFF_S || !moving);
      if (dark && darkPainted) return;
      darkPainted = dark;
      const beam = moving ? beamAt(on, since) : on ? BEAM_ON : BEAM_OFF;
      if (beam === BEAM_ON && source) {
        // steady: no pixel loop, just the baked picture with flicker and band laid over it
        if (steadyFor !== source) {
          steady = bakeSteady(source);
          steadyFor = source;
        }
        if (!moving && stillFor === source) return;
        stillFor = moving ? null : source;
        if (steady) paintSteady(ctx, steady, moving ? now / 1000 : 0);
        return;
      }
      stillFor = null;
      paintCrt(ctx, { source, beam, time: moving ? now / 1000 : 0 });
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      // the match starts (or a card goes in): the tube shuts down on what it was showing
      if (!picture || !savingSince) return;
      source = picture.getImageData(0, 0, CRT_W, CRT_H);
      switchedAt = performance.now();
    };
  });
</script>

<canvas class="tube" bind:this={canvas} width={CRT_W} height={CRT_H} aria-hidden="true"></canvas>

<style>
  .tube {
    display: block;
    width: 100%;
    aspect-ratio: 4 / 3;
    background: #000;
  }
</style>
