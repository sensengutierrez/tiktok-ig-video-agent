import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { ENCODE, ffmpeg, probe, run } from "../ffmpeg.js";
import type { Agent, AgentResult } from "../types.js";

/** Plain transcript text from an .srt file. */
export function srtToText(srt: string): string {
  return srt
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !l.includes("-->"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export const captioner: Agent = {
  id: "captioner",
  title: "Captioner",
  task: "Gumawa at mag-burn ng subtitles",
  appliesTo: ["video"],
  async run(ctx): Promise<AgentResult> {
    if (!ctx.job.options.captions) return { status: "skipped", summary: "Naka-off sa options." };
    if (!config.whisperBin || !config.whisperModel) {
      return {
        status: "skipped",
        summary: "Walang speech-to-text na naka-setup (WHISPER_BIN / WHISPER_MODEL). Tingnan ang README.",
      };
    }
    const info = await probe(ctx.inputPath);
    if (!info.hasAudio) return { status: "skipped", summary: "Walang audio para i-transcribe." };

    const wav = path.join(ctx.workDir, "speech.wav");
    await ffmpeg(["-i", ctx.inputPath, "-vn", "-ac", "1", "-ar", "16000", wav]);
    const base = path.join(ctx.workDir, "captions");
    const r = await run(config.whisperBin, ["-m", config.whisperModel, "-f", wav, "-osrt", "-of", base, "-l", "auto"]);
    if (r.code !== 0) throw new Error(`whisper failed: ${r.stderr.slice(-400)}`);
    const srtPath = `${base}.srt`;
    const srt = await fs.readFile(srtPath, "utf8");
    const transcript = srtToText(srt);
    ctx.shared.transcript = transcript;
    const lines = srt.split("-->").length - 1;
    ctx.log(`Transcribed ${lines} caption lines`);

    const out = path.join(ctx.workDir, "03-captions.mp4");
    const style = "FontName=Arial,FontSize=13,Bold=1,Outline=2,Shadow=0,Alignment=2,MarginV=70";
    const escaped = srtPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    await ffmpeg(["-i", ctx.inputPath, "-vf", `subtitles='${escaped}':force_style='${style}'`, ...ENCODE, out]);
    return {
      status: "done",
      outputPath: out,
      summary: `Nilagyan ng ${lines} subtitle lines.`,
      metrics: { lines, words: transcript ? transcript.split(" ").length : 0 },
    };
  },
};
