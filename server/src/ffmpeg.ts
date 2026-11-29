import { spawn } from "node:child_process";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function run(bin: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", reject);
    p.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

export async function ffmpeg(args: string[]): Promise<RunResult> {
  const r = await run("ffmpeg", ["-hide_banner", "-y", ...args]);
  if (r.code !== 0) {
    const tail = r.stderr.trim().split("\n").slice(-6).join("\n");
    throw new Error(`ffmpeg failed (${r.code}):\n${tail}`);
  }
  return r;
}

export interface ProbeInfo {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export async function probe(file: string): Promise<ProbeInfo> {
  const r = await run("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]);
  if (r.code !== 0) throw new Error(`ffprobe failed: ${r.stderr}`);
  const info = JSON.parse(r.stdout) as {
    format?: { duration?: string };
    streams?: { codec_type: string; width?: number; height?: number }[];
  };
  const v = info.streams?.find((s) => s.codec_type === "video");
  return {
    duration: Number(info.format?.duration ?? 0),
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    hasAudio: Boolean(info.streams?.some((s) => s.codec_type === "audio")),
  };
}

/** Standard H.264/AAC output flags that play everywhere (TikTok, IG, phones). */
export const ENCODE = [
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart",
  "-c:a", "aac", "-b:a", "160k",
];

export function frameSize(aspect: "9:16" | "4:5" | "1:1"): { w: number; h: number } {
  if (aspect === "4:5") return { w: 1080, h: 1350 };
  if (aspect === "1:1") return { w: 1080, h: 1080 };
  return { w: 1080, h: 1920 };
}
