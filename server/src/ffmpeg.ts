import { spawn } from "node:child_process";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function run(bin: string, args: string[], onStderr?: (chunk: string) => void): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => {
      stderr += d;
      // Keep only the tail: a long encode prints a status line many times a second.
      if (stderr.length > 64_000) stderr = stderr.slice(-32_000);
      onStderr?.(String(d));
    });
    p.on("error", reject);
    p.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

/**
 * Render's free plan has 512 MB of RAM. ffmpeg's defaults use one thread per CPU core for
 * decoding, filtering and encoding, each with its own frame buffers, which is what blew the limit.
 * With 2 decoder threads, 1 filter thread and a lean encoder, a 4K phone video stays under ~250 MB.
 */
export const LOW_MEMORY = ["-filter_threads", "1", "-filter_complex_threads", "1"];

export interface Progress {
  /** Expected output length in seconds. */
  duration: number;
  /** Called with 0..1 as the encode moves along. */
  onProgress: (p: number) => void;
}

export async function ffmpeg(args: string[], progress?: Progress): Promise<RunResult> {
  const withThreads = args.flatMap((a) => (a === "-i" ? ["-threads", "2", a] : [a]));
  const onStderr = progress && progress.duration > 0
    ? (chunk: string) => {
        const m = chunk.match(/time=(\d+):(\d+):([\d.]+)/g)?.pop()?.match(/(\d+):(\d+):([\d.]+)/);
        if (m) progress.onProgress(Math.min(1, (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) / progress.duration));
      }
    : undefined;
  const r = await run("ffmpeg", ["-hide_banner", "-y", ...LOW_MEMORY, ...withThreads], onStderr);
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
  // No lookahead/B-frames and 2 threads: encoder memory drops from ~260 MB to ~100 MB at 1080x1920.
  "-tune", "zerolatency", "-threads", "2",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart",
  "-c:a", "aac", "-b:a", "160k",
];

export function frameSize(aspect: "9:16" | "4:5" | "1:1"): { w: number; h: number } {
  if (aspect === "4:5") return { w: 1080, h: 1350 };
  if (aspect === "1:1") return { w: 1080, h: 1080 };
  return { w: 1080, h: 1920 };
}
