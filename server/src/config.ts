import path from "node:path";

export const config = {
  port: Number(process.env.PORT ?? 8787),
  dataDir: path.resolve(process.env.DATA_DIR ?? "./data"),
  musicDir: path.resolve(process.env.MUSIC_DIR ?? "./music"),
  whisperBin: process.env.WHISPER_BIN ?? "",
  whisperModel: process.env.WHISPER_MODEL ?? "",
  claudeModel: process.env.CLAUDE_MODEL ?? "claude-opus-5-5",
  hasClaude: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
};
