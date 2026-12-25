import { Howl } from "howler";

/**
 * Game audio. The tick/tack samples are files (placeholders, listed in the manifest), and so is the
 * music once there is some; everything else is synthesized with WebAudio, so there are no assets
 * to load and no latency.
 */
export type Sfx =
  | "click"
  | "beep"
  | "flip"
  | "hit"
  | "slap"
  | "tick"
  | "tack"
  | "buzzer"
  | "sting"
  | "shuffle"
  | "win"
  | "chime"
  | "deny"
  | "ratchet"
  | "clink"
  | "clunk";

// under the app's base path, like the art (a deployment may live in a subfolder)
const BASE = import.meta.env.BASE_URL;
export const AUDIO_MANIFEST: { music: string | null; tick: string; tack: string } = {
  /** none yet: put the file in public/audio and its address here, and it plays in the game */
  music: null,
  tick: `${BASE}audio/tick.opus`,
  tack: `${BASE}audio/tack.opus`,
};

export class AudioEngine {
  #context: AudioContext | null = null;
  #sfxGain: GainNode | null = null;
  #music: Howl | null = null;
  #samples: Partial<Record<"tick" | "tack", Howl>> = {};
  #musicVolume = 0;
  #sfxVolume = 0;
  #wantMusic = false;

  setVolumes(music: number, sfx: number): void {
    this.#musicVolume = music;
    this.#sfxVolume = sfx;
    this.#music?.volume(music * 0.6);
    if (this.#sfxGain) this.#sfxGain.gain.value = sfx;
    for (const sample of Object.values(this.#samples)) sample.volume(sfx);
  }

  /** browsers only allow audio after a user gesture; call from one */
  unlock(): void {
    if (!this.#context) {
      try {
        this.#context = new AudioContext();
        this.#sfxGain = this.#context.createGain();
        this.#sfxGain.gain.value = this.#sfxVolume;
        this.#sfxGain.connect(this.#context.destination);
      } catch {
        return;
      }
    }
    if (this.#context.state === "suspended") void this.#context.resume();
    if (this.#wantMusic) this.startMusic();
  }

  startMusic(): void {
    this.#wantMusic = true;
    if (!this.#context || AUDIO_MANIFEST.music === null) return; // waits for unlock
    this.#music ??= new Howl({
      src: [AUDIO_MANIFEST.music],
      loop: true,
      html5: true,
      volume: this.#musicVolume * 0.6,
    });
    if (!this.#music.playing()) {
      this.#music.play();
      this.#music.fade(0, this.#musicVolume * 0.6, 1500);
    } else {
      // coming back during the fade out: fade in again from where it is
      this.#music.fade(this.#music.volume(), this.#musicVolume * 0.6, 400);
    }
  }

  stopMusic(): void {
    this.#wantMusic = false;
    const music = this.#music;
    if (music?.playing()) {
      music.fade(music.volume(), 0, 600);
      // unless the music was wanted again meanwhile (left and joined again within the fade)
      setTimeout(() => {
        if (!this.#wantMusic) music.pause();
      }, 650);
    }
  }

  play(sfx: Sfx): void {
    if (sfx === "tick" || sfx === "tack") {
      this.#sample(sfx);
      return;
    }
    const ctx = this.#context;
    const out = this.#sfxGain;
    if (!ctx || !out || this.#sfxVolume <= 0) return;
    try {
      SYNTHS[sfx](new Voice(ctx, out));
    } catch {
      // a sound that cannot be made is left out: the game goes on
    }
  }

  #sample(name: "tick" | "tack"): void {
    if (!this.#context || this.#sfxVolume <= 0) return;
    const sample = (this.#samples[name] ??= new Howl({
      src: [AUDIO_MANIFEST[name]],
      volume: this.#sfxVolume,
    }));
    sample.play();
  }
}

/** helpers for building one short sound */
class Voice {
  readonly ctx: AudioContext;
  readonly out: AudioNode;
  readonly t: number;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.out = out;
    this.t = ctx.currentTime + 0.005;
  }

  tone(type: OscillatorType, from: number, to: number, ms: number, volume: number, delay = 0): void {
    const start = this.t + delay / 1000;
    const end = start + ms / 1000;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(this.out);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  noise(
    ms: number,
    filter: BiquadFilterType,
    from: number,
    to: number,
    volume: number,
    delay = 0,
    q = 1,
  ): void {
    const start = this.t + delay / 1000;
    const length = Math.ceil((this.ctx.sampleRate * ms) / 1000);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
    const source = this.ctx.createBufferSource();
    const biquad = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    biquad.type = filter;
    biquad.Q.value = q;
    biquad.frequency.setValueAtTime(from, start);
    biquad.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + ms / 1000);
    gain.gain.value = volume;
    source.connect(biquad).connect(gain).connect(this.out);
    source.start(start);
  }
}

const SYNTHS: Record<Exclude<Sfx, "tick" | "tack">, (v: Voice) => void> = {
  // a soft mechanical key "thock"
  click: (v) => {
    v.tone("sine", 190, 70, 55, 0.35);
    v.noise(28, "lowpass", 2400, 600, 0.22);
  },
  // LCD key beep
  beep: (v) => {
    v.tone("square", 2093, 2093, 38, 0.045);
  },
  deny: (v) => {
    v.tone("square", 330, 220, 120, 0.06);
    v.tone("square", 247, 165, 140, 0.05, 90);
  },
  // card leaving the pile and snapping down
  flip: (v) => {
    v.noise(95, "bandpass", 3200, 900, 0.45, 0, 0.9);
    v.noise(18, "highpass", 2500, 2500, 0.25, 230);
    v.tone("triangle", 520, 380, 40, 0.05, 230);
  },
  // palm on the table: thump + skin slap
  hit: (v) => {
    v.tone("sine", 130, 42, 170, 0.7);
    v.noise(60, "lowpass", 900, 200, 0.55);
    v.noise(22, "highpass", 1800, 1800, 0.35);
  },
  slap: (v) => {
    v.noise(30, "highpass", 2200, 1500, 0.4);
    v.tone("sine", 160, 60, 90, 0.4);
  },
  // the ERROR! moment
  buzzer: (v) => {
    v.tone("sawtooth", 98, 92, 620, 0.16);
    v.tone("square", 104, 98, 620, 0.1);
    v.tone("sawtooth", 196, 184, 620, 0.04);
  },
  // new rule reveal
  sting: (v) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      v.tone("triangle", f, f, 260, 0.12, i * 70);
    });
    v.tone("sine", 2093, 2093, 500, 0.03, 280);
  },
  // cards being gathered and handed out
  shuffle: (v) => {
    for (let i = 0; i < 7; i++) v.noise(16, "bandpass", 2600 + Math.random() * 800, 1500, 0.22, i * 34, 1.2);
  },
  win: (v) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      v.tone("square", f, f, 220, 0.06, i * 90);
    });
    v.tone("triangle", 1567.98, 1567.98, 700, 0.06, 460);
  },
  // a screw being turned
  ratchet: (v) => {
    for (let i = 0; i < 9; i++) v.noise(12, "bandpass", 3400 - i * 90, 2200, 0.16, i * 72, 3);
  },
  // the screw landing somewhere below
  clink: (v) => {
    [0, 95, 150].forEach((at, i) => {
      v.tone("triangle", 3100 - i * 260, 2900 - i * 260, 70, 0.07 / (i + 1), at);
    });
  },
  // sheet metal coming out of its slot, or into it
  clunk: (v) => {
    v.tone("triangle", 210, 90, 130, 0.3);
    v.noise(70, "bandpass", 900, 400, 0.4, 0, 1.4);
    v.noise(40, "bandpass", 1700, 1100, 0.18, 55, 2);
  },
  chime: (v) => {
    v.tone("sine", 880, 880, 260, 0.12);
    v.tone("sine", 1318.5, 1318.5, 360, 0.1, 110);
  },
};
