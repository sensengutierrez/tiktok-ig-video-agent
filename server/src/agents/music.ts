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
    const fadeOut = `afade=t=out:st=${Math.max(0, info.duration - 1.5).toFixed(3)}:d=1.5`;
    const musicOnly = mute || !info.hasAudio;
    const filter = musicOnly
      ? `[1:a]volume=0.8,${fadeOut}[a]`
      : `[0:a]asplit[v1][v2];[1:a]volume=0.35,${fadeOut}[m];[m][v1]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[d];[v2][d]amix=inputs=2:duration=first:normalize=0[a]`;
    await ffmpeg([
      "-i", ctx.inputPath, "-stream_loop", "-1", "-i", track,
      "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-t", info.duration.toFixed(3),
      // Only the sound changes, so copy the video as-is instead of encoding it again.
      "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
    ], progress);
    return {
      status: "done",
      outputPath: out,
      summary: mute
        ? `Tinanggal ang original na sound at pinalitan ng "${name}".`
        : info.hasAudio
          ? `Nilagyan ng "${name}" na may auto-ducking sa boses.`
          : `Nilagyan ng "${name}" bilang soundtrack.`,
      metrics: { track: name, ducking: musicOnly ? "n/a" : "on", original: mute ? "off" : "on" },
    };
  },
};
