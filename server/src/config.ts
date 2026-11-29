import path from "node:path";

export const config = {
  /** Git commit of this build; Render sets RENDER_GIT_COMMIT. Shown in the app so you can tell which version is live. */
  version: (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? "dev").slice(0, 7),
  port: Number(process.env.PORT ?? 8787),
  dataDir: path.resolve(process.env.DATA_DIR ?? "./data"),
  musicDir: path.resolve(process.env.MUSIC_DIR ?? "./music"),
  whisperBin: process.env.WHISPER_BIN ?? "",
  whisperModel: process.env.WHISPER_MODEL ?? "",
  claudeModel: process.env.CLAUDE_MODEL ?? "claude-opus-5-5",
  /** Protects the Deploy button. Set in Render > Environment. */
  adminKey: process.env.ADMIN_KEY ?? "",
  /** Render > Settings > Deploy Hook. Secret: anyone with it can trigger a deploy. */
  deployHook: process.env.RENDER_DEPLOY_HOOK_URL ?? "",
  hasClaude: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
};
