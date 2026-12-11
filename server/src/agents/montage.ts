import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { ENCODE, ffmpeg, frameSize, probe } from "../ffmpeg.js";
import type { AgentContext, AgentResult, Transition } from "../types.js";
import { formatFilter } from "./formatter.js";
import { bpmOf, trackPath } from "./music.js";
import { MONTAGE_PHOTO_SCALE } from "./photo.js";

/** How long each photo stays on screen (rounded to the music's beat when there is one). */
export const PHOTO_SECONDS = 3;
/** A single photo with music is shown this long. */
export const SINGLE_PHOTO_SECONDS = 10;
const EDGE = 0.35;
const FPS = 30;
/** Every piece gets the same video and audio settings so they can be joined without encoding again. */
const SAME = [...ENCODE, "-r", String(FPS), "-ar", "48000", "-ac", "2", "-video_track_timescale", "15360"];
const SILENCE = ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
/** "mix" goes through these in turn, so every cut looks different. */
const MIX: Exclude<Transition, "mix" | "fade">[] = ["zoom", "flash", "whip", "glitch"];

export const transitionFor = (t: Transition, i: number): Exclude<Transition, "mix"> => (t === "mix" ? MIX[i % MIX.length] : t);

/**
 * The look of the cuts, applied to one piece (already w x h).
 * Each piece does its own "in" and "out", so the joined video gets the effect on both sides of every cut.
 * The very start and end of the whole video always fade from and to black.
 */
export function cutEffect(kind: Exclude<Transition, "mix">, d: number, w: number, h: number, first: boolean, last: boolean): string {
  const end = Math.max(0, d - 0.25).toFixed(3);
  const fx: string[] = [];
  const IN = 0.3;
  switch (kind) {
    case "zoom": // zoom punch: lands zoomed in and snaps back, pushes in before the cut
      fx.push(
        `scale=w='trunc(${w}*(1+0.28*max(0\\,1-t/${IN})+0.22*max(0\\,(t-${end})/0.25))/2)*2':h=-2:eval=frame`,
        `crop=${w}:${h}`,
      );
      break;
    case "whip": { // whip pan: the shot slides in fast with motion blur, and slides out the other way
      const sw = Math.round((w * 1.15) / 2) * 2;
      const sh = Math.round((h * 1.15) / 2) * 2;
      fx.push(
        `scale=${sw}:${sh}`,
        `crop=${w}:${h}:x='(iw-ow)/2*(1+max(0\\,1-t/0.2))-(iw-ow)/2*max(0\\,(t-${end})/0.25)':y=(ih-oh)/2`,
        `gblur=sigma=34:sigmaV=0.01:enable='lt(t\\,0.2)+gt(t\\,${end})'`,
      );
      break;
    }
    case "glitch": // colour split and static on the cut
      fx.push(
        `rgbashift=rh=-16:bh=16:gv=6:enable='lt(t\\,0.25)+gt(t\\,${end})'`,
        `noise=alls=36:allf=t:enable='lt(t\\,0.25)+gt(t\\,${end})'`,
      );
      break;
    case "flash": // white flash into the new shot
      if (!first) fx.push(`fade=t=in:st=0:d=0.22:color=white`);
      break;
    case "fade":
      if (!first) fx.push(`fade=t=in:st=0:d=${EDGE}`);
      if (!last) fx.push(`fade=t=out:st=${Math.max(0, d - EDGE).toFixed(3)}:d=${EDGE}`);
      break;
  }
  if (first) fx.push(`fade=t=in:st=0:d=${EDGE}`);
  if (last) fx.push(`fade=t=out:st=${Math.max(0, d - EDGE).toFixed(3)}:d=${EDGE}`);
  return fx.join(",");
}

/** A slow zoom on a still photo (Ken Burns). Even photos zoom in, odd ones zoom out. */
export function kenBurns(i: number, w: number, h: number, seconds = PHOTO_SECONDS): string {
  const n = Math.round(seconds * FPS);
  const z = i % 2 === 0 ? `1+0.12*on/${n}` : `1.12-0.12*on/${n}`;
  return `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${w}x${h}:fps=${FPS}`;
}

/** Photo time that fits the beat: a whole, even number of beats close to PHOTO_SECONDS. */
export function photoSeconds(bpm: number | null, seconds = PHOTO_SECONDS): number {
  if (!bpm) return seconds;
  const beat = 60 / bpm;
  return Math.max(2, Math.round(seconds / beat / 2) * 2) * beat;
}

/** Video length cut down to end on a beat, so the next piece lands on the music. */
export function onBeat(d: number, bpm: number | null): number {
  if (!bpm) return d;
  const beat = 60 / bpm;
  return d > beat * 2 ? Math.floor(d / beat) * beat : d;
}

interface Piece {
  i: number;
  out: string;
  w: number;
  h: number;
  fx: string;
}

async function photoPiece(src: string, prepared: boolean, rotate: number, d: number, p: Piece) {
  const { w, h } = p;
  const sw = Math.round((w * MONTAGE_PHOTO_SCALE) / 2) * 2;
  const sh = Math.round((h * MONTAGE_PHOTO_SCALE) / 2) * 2;
  // If the Photo Enhancer couldn't prepare it, fit the original here.
  const turn = rotate === 90 ? "transpose=1," : rotate === 180 ? "hflip,vflip," : rotate === 270 ? "transpose=2," : "";
  const fit = prepared ? "" : `${turn}scale=${sw}:${sh}:force_original_aspect_ratio=increase,crop=${sw}:${sh},`;
  await ffmpeg([
    "-i", src, ...SILENCE,
    "-filter_complex", `[0:v]${fit}${kenBurns(p.i, w, h, d)},${p.fx},setsar=1,format=yuv420p[v]`,
    "-map", "[v]", "-map", "1:a", "-t", d.toFixed(3), ...SAME, p.out,
  ]);
}

async function videoPiece(src: string, fit: "blur" | "crop", rotate: number, d: number, hasAudio: boolean, p: Piece) {
  const { w, h } = p;
  const v =
    fit === "crop"
      ? `[0:v]${formatFilter(w, h, "crop", rotate)},fps=${FPS},${p.fx},format=yuv420p[vo]`
      : `${formatFilter(w, h, "blur", rotate)};[v]fps=${FPS},${p.fx},format=yuv420p[vo]`;
  const a = hasAudio
    ? `;[0:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:d=0.08,afade=t=out:st=${Math.max(0, d - 0.12).toFixed(3)}:d=0.12[ao]`
    : "";
  await ffmpeg([
    "-i", src, ...(hasAudio ? [] : SILENCE),
    "-filter_complex", v + a,
    "-map", "[vo]", "-map", hasAudio ? "[ao]" : "1:a", "-t", d.toFixed(3), ...SAME, p.out,
  ]);
}

/**
 * Join every video and photo of a montage into one video, one piece at a time
 * (so memory stays the same no matter how many files), then stitch the pieces without re-encoding.
 */
export async function buildMontage(ctx: AgentContext): Promise<AgentResult> {
  const items = ctx.job.inputs ?? [];
  if (!items.length) throw new Error("Walang laman ang montage");
  const { w, h } = frameSize(ctx.job.options.aspect);
  const prepared = (ctx.shared.preparedPhotos ?? {}) as Record<number, string>;
  const track = trackPath(ctx.job.options.music);
  const bpm = track ? bpmOf(path.basename(track)) : null;
  const transition = ctx.job.options.transition ?? "mix";
  const pieces: string[] = [];
  let total = 0;
  let photos = 0;
  let videos = 0;
  for (const [i, it] of items.entries()) {
    const out = path.join(ctx.workDir, `piece-${String(i).padStart(2, "0")}.mp4`);
    const src = path.join(config.dataDir, it.path);
    const first = i === 0;
    const last = i === items.length - 1;
    let d: number;
    let hasAudio = false;
    if (it.kind === "photo") {
      // A lone photo with music becomes a short clip, long enough for the song to be heard.
      d = items.length === 1 ? photoSeconds(bpm, SINGLE_PHOTO_SECONDS) : photoSeconds(bpm);
    } else {
      const info = await probe(src);
      d = onBeat(info.duration, bpm);
      hasAudio = info.hasAudio;
    }
    const piece: Piece = { i, out, w, h, fx: cutEffect(transitionFor(transition, i), d, w, h, first, last) };
    if (it.kind === "photo") {
      await photoPiece(prepared[i] ?? src, Boolean(prepared[i]), it.rotate ?? 0, d, piece);
      photos++;
    } else {
      await videoPiece(src, ctx.job.options.fit, it.rotate ?? 0, d, hasAudio, piece);
      videos++;
    }
    total += d;
    pieces.push(out);
    ctx.log(`Piece ${i + 1}/${items.length}: ${it.name}`);
    ctx.progress((i + 1) / (items.length + 0.5));
  }
  const list = path.join(ctx.workDir, "pieces.txt");
  fs.writeFileSync(list, pieces.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
  const out = path.join(ctx.workDir, "02-montage.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out]);
  for (const p of pieces) fs.rmSync(p, { force: true });
  const parts = [videos && `${videos} video${videos > 1 ? "s" : ""}`, photos && `${photos} photo${photos > 1 ? "s" : ""}`].filter(Boolean);
  const cut = transition === "mix" ? "iba-ibang trending transitions" : `${transition} transition`;
  return {
    status: "done",
    outputPath: out,
    summary: items.length === 1
      ? `Ginawang ${total.toFixed(1)}s na ${w}x${h} video ang photo na may slow zoom` + (bpm ? `, sakto sa beat ng music (${bpm} BPM).` : ".")
      :
      `Pinagsama ang ${parts.join(" at ")} sa isang ${w}x${h} video (${total.toFixed(1)}s) na may ${cut}` +
      (bpm ? `, sabay sa beat ng music (${bpm} BPM).` : "."),
    metrics: { pieces: items.length, videos, photos, seconds: Number(total.toFixed(1)), to: `${w}x${h}`, transition, ...(bpm ? { bpm } : {}) },
  };
}
