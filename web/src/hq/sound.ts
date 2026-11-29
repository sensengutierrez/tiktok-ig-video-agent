/**
 * All HQ sounds are made in the browser with Web Audio: no audio files to download, no cost.
 * - room tone + distant traffic
 * - keyboard clicks while agents type
 * - tennis ball hits, gym thumps, and a beat from the gym speakers
 * - "babble" voices: each agent speaks their bubble in a cute made-up voice with its own pitch
 */
const STORE = "hq-sound";

class HQSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private beatGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private nextBeat = 0;
  private kicks: number[] = [];
  private beatStep = 0;
  private listeners = new Set<() => void>();
  enabled: boolean;

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORE);
    } catch {
      /* private mode */
    }
    this.enabled = saved !== "off";
    // Browsers only allow sound after a tap; start on the first one.
    const unlock = () => {
      if (this.enabled) this.start();
    };
    addEventListener("pointerdown", unlock, { passive: true });
    addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", () => this.setActive(this.wanted));
    // Inside the Android app, sound may start without a tap.
    if (this.enabled && new URLSearchParams(location.search).has("embed")) this.start();
  }

  private wanted = true;

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get running() {
    return this.ctx?.state === "running";
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(STORE, this.enabled ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (this.enabled) this.start();
    else void this.ctx?.suspend();
    this.listeners.forEach((l) => l());
  }

  /** Pause while the HQ is hidden so nothing plays in the background. */
  setActive(active: boolean) {
    this.wanted = active;
    if (!this.ctx) return;
    if (active && this.enabled && !document.hidden) void this.ctx.resume();
    else void this.ctx.suspend();
  }

  private start() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(ctx.destination);
      // Shared noise buffer for clicks, hits and ambience.
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.02 * white) / 1.02;
        d[i] = i % 2 ? white : brown * 3.5;
      }
      this.ambience();
      this.beatGain = ctx.createGain();
      this.beatGain.gain.value = 0;
      this.beatGain.connect(this.master);
      this.ctx.onstatechange = () => this.listeners.forEach((l) => l());
    }
    void this.ctx.resume();
    this.listeners.forEach((l) => l());
  }

  private ok() {
    return this.enabled && this.ctx && this.ctx.state === "running" && this.master ? this.ctx : null;
  }

  private noiseSource(ctx: AudioContext) {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }

  /** Soft room tone and far-away traffic, always on (very quiet). */
  private ambience() {
    const ctx = this.ctx!;
    const room = this.noiseSource(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    room.connect(lp).connect(g).connect(this.master!);
    room.start();
    // Traffic: a lowpassed rumble whose loudness slowly drifts as cars pass.
    const traffic = this.noiseSource(ctx);
    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.frequency.value = 160;
    const tg = ctx.createGain();
    tg.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.04;
    lfo.connect(lfoGain).connect(tg.gain);
    traffic.connect(lp2).connect(tg).connect(this.master!);
    traffic.playbackRate.value = 0.7;
    traffic.start(ctx.currentTime + 0.37);
    lfo.start();
  }

  /** One key press. */
  key(volume = 1) {
    const ctx = this.ok();
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2500 + Math.random() * 1800;
    bp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    src.connect(bp).connect(g).connect(this.master!);
    src.start(t, Math.random() * 1.5, 0.04);
  }

  /** Racket hits the ball. */
  hit() {
    const ctx = this.ok();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.12);
  }

  /** Dumbbell or feet landing. */
  thump(volume = 1) {
    const ctx = this.ok();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.2);
  }

  /**
   * Gym sound system: a simple four-on-the-floor beat while someone is working out.
   * Call every frame; it schedules ahead. Returns 0..1 "pump" for the speaker animation.
   */
  beat(on: boolean): number {
    const ctx = this.ok();
    if (!ctx || !this.beatGain) return 0;
    const now = ctx.currentTime;
    this.beatGain.gain.setTargetAtTime(on ? 0.5 : 0, now, 0.4);
    const step = 60 / 118 / 2; // eighth notes at 118 bpm
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    while (on && this.nextBeat < now + 0.2) {
      const t = this.nextBeat;
      const s = this.beatStep++ % 8;
      if (s % 2 === 0) {
        // kick
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g).connect(this.beatGain);
        o.start(t);
        o.stop(t + 0.25);
        this.kicks.push(t);
        if (this.kicks.length > 8) this.kicks.shift();
      }
      // hi-hat
      const h = ctx.createBufferSource();
      h.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7000;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(s % 2 ? 0.12 : 0.05, t);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      h.connect(hp).connect(hg).connect(this.beatGain);
      h.start(t, Math.random(), 0.06);
      // bass line
      if (s === 0 || s === 3 || s === 6) {
        const b = ctx.createOscillator();
        b.type = "sawtooth";
        b.frequency.value = [55, 55, 65.4, 49][Math.floor(this.beatStep / 8) % 4];
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 400;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.12, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + step * 1.5);
        b.connect(lp).connect(bg).connect(this.beatGain);
        b.start(t);
        b.stop(t + step * 1.6);
      }
      this.nextBeat += step;
    }
    if (!on) return 0;
    const last = this.kicks.filter((k) => k <= now).pop();
    return last === undefined ? 0 : Math.max(0, 1 - (now - last) / 0.18);
  }

  /**
   * Speak a line in "babble": one short voiced blip per syllable, with the agent's own pitch
   * and a rising or falling ending for questions and exclamations.
   */
  babble(text: string, voice: number) {
    const ctx = this.ok();
    if (!ctx) return;
    const syllables = text.toLowerCase().match(/[^aeiou\s]*[aeiou]+/g)?.slice(0, 16) ?? [];
    const base = [235, 150, 290, 125, 265, 200][voice % 6];
    const question = text.trim().endsWith("?");
    let t = ctx.currentTime + 0.02;
    syllables.forEach((syl, i) => {
      const vowel = syl.match(/[aeiou]/)?.[0] ?? "a";
      // Rough vowel colour: a bandpass at a typical first formant.
      const formant = { a: 850, e: 600, i: 350, o: 500, u: 380 }[vowel as "a"] ?? 600;
      const end = i === syllables.length - 1;
      const pitch = base * (1 + (Math.random() - 0.5) * 0.18) * (end && question ? 1.3 : 1);
      const dur = 0.07 + Math.min(0.05, syl.length * 0.012);
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.setValueAtTime(pitch, t);
      o.frequency.linearRampToValueAtTime(pitch * (end ? (question ? 1.25 : 0.85) : 1.02), t + dur);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = formant * 1.6;
      bp.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(bp).connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.025 + (syl.includes(",") ? 0.12 : 0);
    });
  }
}

export const hqSound = new HQSound();
