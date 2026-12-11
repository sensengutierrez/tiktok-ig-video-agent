import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { ffmpeg, probe } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

const AUDIO = /\.(mp3|m4a|wav|aac|ogg|opus|flac)$/i;
/** Music the user added from their phone lives with the other data, under this prefix. */
export const MINE = "mine/";
export const userMusicDir = () => path.join(config.dataDir, "music");

const list = (dir: string) => {
  try {
    return fs.readdirSync(dir).filter((f) => AUDIO.test(f)).sort();
  } catch {
    return [];
  }
};

/** Built-in tracks first, then the user's own (as "mine/<file>"). */
export async function listTracks(): Promise<string[]> {
  return [...list(config.musicDir), ...list(userMusicDir()).map((f) => MINE + f)];
}

/** Full path of a track from listTracks(), or null if it isn't one. */
export function trackPath(name: string): string | null {
  if (!name) return null;
  const mine = name.startsWith(MINE);
  const file = path.basename(mine ? name.slice(MINE.length) : name);
  const abs = path.join(mine ? userMusicDir() : config.musicDir, file);
  return AUDIO.test(file) && fs.existsSync(abs) ? abs : null;
}

/** Beats per minute from a file name like "budots-bounce_128bpm.mp3". */
export const bpmOf = (name: string): number | null => {
  const m = name.match(/(\d{2,3})\s*bpm/i);
  return m ? Number(m[1]) : null;
};

/** "budots-bounce_128bpm.mp3" -> "Budots Bounce" */
export const trackTitle = (name: string) =>
  path.basename(name).replace(/\.\w+$/, "").replace(/[_ ]*\d{2,3}\s*bpm/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();

const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);
/** 75 -> "1:15" */
export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const music: Agent = {
  id: "music",
  title: "Music/SFX",
  task: "Maglagay ng background music na humihina kapag may nagsasalita",
  appliesTo: ["video", "montage"],
  async run(ctx): Promise<AgentResult> {
    const wanted = ctx.job.options.music;
    const mute = ctx.job.options.muteOriginal;
    const track = trackPath(wanted);
    if (wanted && !track) ctx.log(`Hindi mahanap ang track "${wanted}"`);
    if (!track && !mute) {
      return { status: "skipped", summary: wanted ? `Hindi mahanap ang track "${wanted}".` : "Walang napiling music." };
    }

    const info = await probe(ctx.inputPath);
    const out = path.join(ctx.workDir, "04-music.mp4");
    const progress = { duration: info.duration, onProgress: ctx.progress };
    if (!track) {
      // Original sound off and no music: keep the picture, drop the sound.
      await ffmpeg(["-i", ctx.inputPath, "-map", "0:v", "-c:v", "copy", "-an", "-movflags", "+faststart", out], progress);
      return { status: "done", outputPath: out, summary: "Tinanggal ang original na sound.", metrics: { sound: "off" } };
    }

    const name = trackTitle(track);
    const o = ctx.job.options;
    const level = clamp(o.musicVolume ?? 60, 0, 100);
    let start = clamp(o.musicStart ?? 0, 0, 1800);
    if (start > 0) {
      // Past the end of the song: start from the top instead of making silence.
      const song = await probe(track).catch(() => null);
      if (song && song.duration > 0 && start > song.duration - 2) {
        ctx.log(`Lampas sa haba ng kanta ang simula (${fmtTime(start)}), sa umpisa na lang`);
        start = 0;
      }
    }
    const duck = o.ducking !== false;
    // Photos only (e.g. one photo + music): the "original sound" is just silence.
    const photosOnly = ctx.job.kind === "montage" && (ctx.job.inputs ?? []).every((i) => i.kind === "photo");
    const musicOnly = mute || !info.hasAudio || photosOnly;
    // 60 keeps the old sound: 0.35 under a voice, 0.8 on its own.
    const gain = ((level / 60) * (musicOnly ? 0.8 : 0.35)).toFixed(3);
    const fadeIn = start > 0 ? "afade=t=in:d=0.4," : "";
    const fadeOut = `afade=t=out:st=${Math.max(0, info.duration - 1.5).toFixed(3)}:d=1.5`;
    const m = `[1:a]${fadeIn}volume=${gain},${fadeOut}`;
    const filter = musicOnly
      ? `${m}[a]`
      : duck
        ? `[0:a]asplit[v1][v2];${m}[m];[m][v1]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[d];[v2][d]amix=inputs=2:duration=first:normalize=0[a]`
        : `${m}[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`;
    await ffmpeg([
      "-i", ctx.inputPath,
      // Start the song where the user chose (e.g. the chorus), then loop it if the video is longer.
      "-stream_loop", "-1", ...(start > 0 ? ["-ss", start.toFixed(2)] : []), "-i", track,
      "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-t", info.duration.toFixed(3),
      // Only the sound changes, so copy the video as-is instead of encoding it again.
      "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
    ], progress);
    const extra = [start > 0 && `simula sa ${fmtTime(start)}`, level !== 60 && `volume ${level}%`].filter(Boolean).join(", ");
    const tail = extra ? ` (${extra})` : "";
    return {
      status: "done",
      outputPath: out,
      summary: mute
        ? `Tinanggal ang original na sound at pinalitan ng "${name}"${tail}.`
        : !musicOnly
          ? `Nilagyan ng "${name}"${tail}${duck ? " na may auto-ducking sa boses" : ""}.`
          : `Nilagyan ng "${name}" bilang soundtrack${tail}.`,
      metrics: {
        track: name,
        volume: `${level}%`,
        ...(start > 0 ? { start: fmtTime(start) } : {}),
        ducking: musicOnly ? "n/a" : duck ? "on" : "off",
        original: mute ? "off" : "on",
      },
    };
  },
};
