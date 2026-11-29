import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { ffmpeg, probe } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

export async function listTracks(): Promise<string[]> {
  try {
    const files = await fs.readdir(config.musicDir);
    return files.filter((f) => /\.(mp3|m4a|wav|aac)$/i.test(f)).sort();
  } catch {
    return [];
  }
}

export const music: Agent = {
  id: "music",
  title: "Music/SFX",
  task: "Maglagay ng background music na humihina kapag may nagsasalita",
  appliesTo: ["video", "montage"],
  async run(ctx): Promise<AgentResult> {
    const wanted = ctx.job.options.music;
    if (!wanted) return { status: "skipped", summary: "Walang napiling music." };
    const tracks = await listTracks();
    const track = tracks.find((t) => t === path.basename(wanted));
    if (!track) return { status: "skipped", summary: `Hindi mahanap ang track "${wanted}" sa music folder.` };

    const info = await probe(ctx.inputPath);
    const out = path.join(ctx.workDir, "04-music.mp4");
    const musicPath = path.join(config.musicDir, track);
    const filter = info.hasAudio
      ? "[0:a]asplit[v1][v2];[1:a]volume=0.35[m];[m][v1]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[d];[v2][d]amix=inputs=2:duration=first:normalize=0[a]"
      : `[1:a]volume=0.6,afade=t=out:st=${Math.max(0, info.duration - 1.5)}:d=1.5[a]`;
    await ffmpeg([
      "-i", ctx.inputPath, "-stream_loop", "-1", "-i", musicPath,
      "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-t", info.duration.toFixed(3),
      // Only the sound changes, so copy the video as-is instead of encoding it again.
      "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out,
    ]);
    return {
      status: "done",
      outputPath: out,
      summary: info.hasAudio
        ? `Nilagyan ng "${track}" na may auto-ducking sa boses.`
        : `Nilagyan ng "${track}" bilang soundtrack.`,
      metrics: { track, ducking: info.hasAudio ? "on" : "n/a" },
    };
  },
};
