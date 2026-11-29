// Builds the app's built-in music: original loops in today's popular short-video styles,
// synthesized from scratch here, so they are free to use anywhere (no samples, no copyright).
// Run: node scripts/make-music.mjs  (needs ffmpeg). Output goes to music/<name>_<bpm>bpm.mp3
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SR = 44100;
const OUT = path.resolve(process.argv[2] ?? "music");
fs.mkdirSync(OUT, { recursive: true });

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = () => rnd() * 2 - 1;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const NOTE = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
const m = (n, oct) => 12 * (oct + 1) + NOTE[n];

// ---- instruments: each returns a mono Float32Array ----
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
function kick(punch = 1) {
  const b = buf(0.45);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const f = 45 + 110 * punch * Math.exp(-t * 28);
    ph += (2 * Math.PI * f) / SR;
    b[i] = Math.tanh(1.6 * Math.sin(ph) * Math.exp(-t * 7));
  }
  return b;
}
function snare() {
  const b = buf(0.25);
  let lp = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const n = noise();
    lp += 0.35 * (n - lp);
    b[i] = (n - lp) * Math.exp(-t * 18) * 0.8 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 30) * 0.5;
  }
  return b;
}
function clap() {
  const b = buf(0.3);
  let lp = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const burst = [0, 0.011, 0.022].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) * 90) : 0), 0) + Math.exp(-t * 14) * 0.5;
    const n = noise();
    lp += 0.5 * (n - lp);
    b[i] = (n - lp) * burst * 0.7;
  }
  return b;
}
function hat(open = false) {
  const b = buf(open ? 0.3 : 0.06);
  let prev = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const n = noise();
    b[i] = (n - prev) * 0.5 * Math.exp(-t * (open ? 12 : 70));
    prev = n;
  }
  return b;
}
function shaker() {
  const b = buf(0.09);
  let prev = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const n = noise();
    b[i] = (n - prev) * 0.35 * Math.sin(Math.PI * Math.min(1, t / 0.09)) ** 2;
    prev = n;
  }
  return b;
}
function cowbell(midi) {
  const b = buf(0.35);
  const f1 = hz(midi), f2 = f1 * 1.48;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const sq = (f) => (Math.sin(2 * Math.PI * f * t) > 0 ? 1 : -1);
    b[i] = (sq(f1) + sq(f2)) * 0.18 * Math.exp(-t * 9);
  }
  return lowpass(b, 0.25);
}
function bass808(midi, len) {
  const b = buf(len);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * hz(midi) * (1 + 0.6 * Math.exp(-t * 30))) / SR;
    b[i] = Math.tanh(2.2 * Math.sin(ph)) * 0.55 * Math.min(1, (len - t) * 20) * Math.exp(-t * 1.2);
  }
  return b;
}
function saw(midi, len, { detune = 0.006, voices = 3, cut = 0.08, attack = 0.005, decay = 0, vol = 0.25 } = {}) {
  const b = buf(len);
  const phs = Array.from({ length: voices }, () => rnd());
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    let s = 0;
    for (let v = 0; v < voices; v++) {
      const f = hz(midi) * (1 + (v - (voices - 1) / 2) * detune);
      phs[v] = (phs[v] + f / SR) % 1;
      s += phs[v] * 2 - 1;
    }
    const env = Math.min(1, t / attack) * Math.min(1, (len - t) * 30) * (decay ? Math.exp(-t * decay) : 1);
    b[i] = (s / voices) * env * vol;
  }
  return lowpass(b, cut);
}
function square(midi, len, vol = 0.18, decay = 6) {
  const b = buf(len);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 6 * t);
    b[i] = (Math.sin(2 * Math.PI * hz(midi) * vib * t) > 0 ? 1 : -1) * vol * Math.exp(-t * decay) * Math.min(1, (len - t) * 40);
  }
  return lowpass(b, 0.3);
}
function pluck(midi, len, vol = 0.4, bright = 0.5) {
  // Karplus-Strong string
  const b = buf(len);
  const p = Math.round(SR / hz(midi));
  const ring = Float32Array.from({ length: p }, noise);
  for (let i = 0; i < b.length; i++) {
    const j = i % p;
    const next = ring[(i + 1) % p];
    ring[j] = (ring[j] * bright + next * (1 - bright)) * 0.996;
    b[i] = ring[j] * vol;
  }
  return b;
}
function keys(midi, len, vol = 0.18) {
  // soft electric piano: sine + bell overtone, gentle tremolo
  const b = buf(len);
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const f = hz(midi);
    const s = Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 4) + 0.1 * Math.sin(2 * Math.PI * f * 7 * t) * Math.exp(-t * 12);
    b[i] = s * vol * Math.exp(-t * 0.9) * (1 + 0.15 * Math.sin(2 * Math.PI * 4.5 * t)) * Math.min(1, t / 0.01) * Math.min(1, (len - t) * 10);
  }
  return b;
}
function tom(midi, vol = 0.5) {
  const b = buf(0.3);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * hz(midi) * (1 + 0.3 * Math.exp(-t * 40))) / SR;
    b[i] = Math.sin(ph) * vol * Math.exp(-t * 14);
  }
  return b;
}
function lowpass(b, a) {
  let y = 0;
  for (let i = 0; i < b.length; i++) b[i] = y += a * (b[i] - y);
  return b;
}

// ---- song builder ----
function song({ bpm, bars, swing = 0 }) {
  const step = 60 / bpm / 4; // 16th note
  const L = buf(bars * 16 * step + 1), R = buf(bars * 16 * step + 1);
  const at = (bar, s) => (bar * 16 + s) * step + (s % 2 === 1 ? swing * step : 0);
  const add = (sample, t, vol = 1, pan = 0) => {
    const o = Math.round(t * SR);
    const gl = vol * Math.min(1, 1 - pan), gr = vol * Math.min(1, 1 + pan);
    for (let i = 0; i < sample.length && o + i < L.length; i++) {
      L[o + i] += sample[i] * gl;
      R[o + i] += sample[i] * gr;
    }
  };
  const finish = (name) => {
    const len = Math.round(bars * 16 * step * SR);
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const g = 0.95 / (peak || 1);
    const out = new Float32Array(len * 2);
    for (let i = 0; i < len; i++) {
      out[i * 2] = Math.tanh(L[i] * g * 1.2) / Math.tanh(1.2);
      out[i * 2 + 1] = Math.tanh(R[i] * g * 1.2) / Math.tanh(1.2);
    }
    const file = path.join(OUT, `${name}_${bpm}bpm.mp3`);
    const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", "-",
      "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "libmp3lame", "-b:a", "128k", file], { input: Buffer.from(out.buffer) });
    if (r.status !== 0) throw new Error(String(r.stderr));
    console.log("wrote", file);
  };
  return { step, at, add, finish };
}
const chord = (root, kind) => (kind === "m" ? [0, 3, 7] : kind === "m7" ? [0, 3, 7, 10] : kind === "maj7" ? [0, 4, 7, 11] : [0, 4, 7]).map((x) => root + x);

// 1. Budots: 4-on-the-floor, bouncy off-beat bass, chirpy square-wave hook.
{
  const s = song({ bpm: 128, bars: 16 });
  const K = kick(1.1), C = clap(), H = hat(), O = hat(true);
  const roots = [m("A", 2), m("A", 2), m("F", 2), m("G", 2)];
  const hook = [[0, 12], [3, 15], [6, 12], [8, 19], [10, 17], [12, 15], [14, 12]];
  for (let bar = 0; bar < 16; bar++) {
    const r = roots[bar % 4];
    for (let b = 0; b < 4; b++) s.add(K, s.at(bar, b * 4), 0.95);
    for (const x of [4, 12]) s.add(C, s.at(bar, x), 0.55, 0.1);
    for (let x = 2; x < 16; x += 4) s.add(O, s.at(bar, x), 0.25, -0.3);
    for (let x = 0; x < 16; x++) if (x % 4 !== 2) s.add(H, s.at(bar, x), 0.18, 0.3);
    for (const x of [2, 6, 10, 14]) s.add(saw(r, s.step * 1.6, { voices: 1, cut: 0.12, decay: 8, vol: 0.6 }), s.at(bar, x));
    if (bar >= 4) for (const [x, n] of hook) s.add(square(m("A", 4) + n - 12 + (r - m("A", 2)), s.step * 1.8, 0.16, 10), s.at(bar, x), 1, bar % 2 ? 0.25 : -0.25);
    if (bar % 4 === 3) for (const x of [12, 13, 14, 15]) s.add(tom(r + 24 + x - 12, 0.3), s.at(bar, x));
  }
  s.finish("budots-bounce");
}

// 2. Drift phonk: half-time drums, sliding 808, the famous-style cowbell riff (our own melody).
{
  const s = song({ bpm: 130, bars: 16 });
  const K = kick(0.8), S = snare(), H = hat();
  const riff = [0, 0, 3, 0, 7, 5, 3, 2, 0, 0, 3, 0, 8, 7, 5, 3]; // minor, 8ths
  const roots = [m("C#", 1), m("C#", 1), m("A", 0), m("B", 0)];
  for (let bar = 0; bar < 16; bar++) {
    const r = roots[bar % 4];
    s.add(K, s.at(bar, 0), 1);
    if (bar % 2) s.add(K, s.at(bar, 10), 0.8);
    s.add(S, s.at(bar, 8), 0.7);
    for (let x = 0; x < 16; x++) s.add(H, s.at(bar, x), x % 2 ? 0.12 : 0.2, 0.25);
    if (bar % 2 === 1) for (const x of [13, 14, 15]) s.add(H, s.at(bar, x) + s.step / 2, 0.12, -0.25);
    s.add(bass808(r + 12, s.step * 7.5), s.at(bar, 0));
    s.add(bass808(r + 12 + (bar % 2 ? 3 : 0), s.step * 6), s.at(bar, 10));
    if (bar >= 2) for (let x = 0; x < 16; x += 1) {
      if (x % 2 === 1 && rnd() < 0.5) continue;
      s.add(cowbell(m("C#", 5) + riff[(x + bar * 3) % 16]), s.at(bar, x), 0.6, x % 4 ? 0.2 : -0.2);
    }
  }
  s.finish("phonk-drift");
}

// 3. Jersey club: the bouncy kick pattern, quick claps, chopped plucks.
{
  const s = song({ bpm: 140, bars: 18 });
  const K = kick(1.2), C = clap(), H = hat();
  const kicks = [0, 3, 6, 8, 10, 12, 14];
  const ch = [chord(m("F", 3), "m"), chord(m("C#", 3), ""), chord(m("G#", 3), ""), chord(m("D#", 3), "")];
  for (let bar = 0; bar < 18; bar++) {
    for (const x of kicks) s.add(K, s.at(bar, x), 0.9);
    for (const x of [4, 12]) s.add(C, s.at(bar, x), 0.6);
    if (bar % 2) for (const x of [13, 15]) s.add(C, s.at(bar, x), 0.35, 0.3);
    for (let x = 0; x < 16; x += 2) s.add(H, s.at(bar, x), 0.15, -0.2);
    const c = ch[Math.floor(bar / 2) % 4];
    for (const x of [0, 3, 6, 10]) for (const n of c) s.add(pluck(n + 12, s.step * 3, 0.22, 0.4), s.at(bar, x), 1, (n % 3) * 0.2 - 0.2);
    s.add(saw(c[0] - 12, s.step * 14, { voices: 2, cut: 0.05, vol: 0.4 }), s.at(bar, 0));
  }
  s.finish("jersey-club-hop");
}

// 4. Lo-fi: swung boom-bap, warm jazzy keys, vinyl crackle.
{
  const s = song({ bpm: 85, bars: 12, swing: 0.28 });
  const K = lowpass(kick(0.6), 0.3), S = lowpass(snare(), 0.25), H = lowpass(hat(), 0.5);
  const ch = [chord(m("D", 3), "m7"), chord(m("G", 2), ""), chord(m("C", 3), "maj7"), chord(m("A", 2), "m7")];
  for (let bar = 0; bar < 12; bar++) {
    for (const x of [0, 7, 10]) s.add(K, s.at(bar, x), 0.8);
    for (const x of [4, 12]) s.add(S, s.at(bar, x), 0.55);
    for (let x = 0; x < 16; x += 2) s.add(H, s.at(bar, x), 0.12, 0.3);
    const c = ch[bar % 4];
    c.forEach((n, k) => s.add(keys(n + 12, s.step * 15, 0.12), s.at(bar, 0) + k * 0.018, 1, k * 0.15 - 0.2));
    s.add(keys(c[0], s.step * 7, 0.2), s.at(bar, 0));
    if (bar % 2) s.add(keys(c[2] + 24, s.step * 3, 0.07), s.at(bar, 11));
  }
  // crackle
  const crackle = buf(0.004);
  for (let i = 0; i < crackle.length; i++) crackle[i] = noise() * Math.exp(-i / 30);
  const dur = 12 * 16 * s.step;
  for (let t = 0; t < dur; t += 0.02 + rnd() * 0.12) s.add(crackle, t, 0.12 * rnd(), rnd() - 0.5);
  s.finish("lofi-chill");
}

// 5. Afro house: rolling percussion, shaker 16ths, marimba-like plucks, warm pad.
{
  const s = song({ bpm: 120, bars: 16 });
  const K = kick(0.9), SH = shaker(), C = clap();
  const ch = [chord(m("A", 3), "m"), chord(m("F", 3), "maj7"), chord(m("C", 3), ""), chord(m("G", 3), "")];
  const mel = [0, 2, 4, 7, 9, 7, 4, 2];
  for (let bar = 0; bar < 16; bar++) {
    for (let b = 0; b < 4; b++) s.add(K, s.at(bar, b * 4), 0.85);
    for (let x = 0; x < 16; x++) s.add(SH, s.at(bar, x), x % 4 === 2 ? 0.5 : 0.28, 0.35);
    s.add(C, s.at(bar, 12), 0.35, -0.2);
    for (const [x, n] of [[3, 62], [6, 67], [11, 64], [14, 69]]) s.add(tom(n - 12, 0.35), s.at(bar, x), 1, -0.4);
    const c = ch[bar % 4];
    for (const n of c) s.add(saw(n, s.step * 16, { voices: 3, cut: 0.03, attack: 0.3, vol: 0.18 }), s.at(bar, 0), 1, 0);
    if (bar >= 4) for (let k = 0; k < 8; k++) if (k !== 5) s.add(pluck(c[0] + 12 + mel[(k + bar) % 8], s.step * 2.5, 0.28, 0.2), s.at(bar, k * 2), 1, k % 2 ? 0.3 : -0.3);
    s.add(saw(c[0] - 12, s.step * 3, { voices: 1, cut: 0.06, decay: 4, vol: 0.5 }), s.at(bar, 2));
    s.add(saw(c[0] - 12, s.step * 3, { voices: 1, cut: 0.06, decay: 4, vol: 0.45 }), s.at(bar, 10));
  }
  s.finish("afro-house-sunset");
}

// 6. Feel-good pop: bright chords, claps, arpeggio, bass.
{
  const s = song({ bpm: 115, bars: 16 });
  const K = kick(1), C = clap(), H = hat();
  const ch = [chord(m("C", 4), ""), chord(m("G", 3), ""), chord(m("A", 3), "m"), chord(m("F", 3), "")];
  for (let bar = 0; bar < 16; bar++) {
    for (const x of [0, 6, 8]) s.add(K, s.at(bar, x), 0.9);
    for (const x of [4, 12]) s.add(C, s.at(bar, x), 0.6);
    for (let x = 0; x < 16; x += 2) s.add(H, s.at(bar, x), 0.14, 0.25);
    const c = ch[bar % 4];
    for (const x of [0, 3, 6, 10, 12]) for (const n of c) s.add(saw(n, s.step * 1.5, { voices: 3, cut: 0.15, decay: 10, vol: 0.12 }), s.at(bar, x), 1, n % 2 ? 0.25 : -0.25);
    if (bar >= 4) for (let x = 0; x < 16; x++) s.add(pluck(c[x % 3] + 12 + (x % 6 > 2 ? 12 : 0), s.step * 1.5, 0.14, 0.5), s.at(bar, x), 1, x % 2 ? 0.4 : -0.4);
    for (const x of [0, 8, 11, 14]) s.add(saw(c[0] - 24, s.step * 2, { voices: 1, cut: 0.07, decay: 5, vol: 0.5 }), s.at(bar, x));
  }
  s.finish("feel-good-pop");
}
