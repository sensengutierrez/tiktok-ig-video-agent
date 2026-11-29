# tiktok-ig-video-agent

AI multi-agent video editor for TikTok & Instagram Reels, with a dedicated agent per task and a per-agent report dashboard.

Mobile-first web app (installable PWA). Pick a video or photo from your phone, the agents edit it one after another, and the report page shows what each agent did.

## Agents

| Agent | Task | Applies to | How |
|---|---|---|---|
| ✂️ Cutter | Remove dead air and long pauses | video | ffmpeg `silencedetect`, keeps speech with 0.15s padding |
| 📐 Formatter | Fit to 9:16 / 4:5 / 1:1 | video | blurred-background fill or crop, 1080p, 30fps, H.264 |
| 💬 Captioner | Burn subtitles | video | whisper.cpp (optional, see below) + ffmpeg `subtitles` |
| 🎵 Music/SFX | Background music that ducks under the voice | video | ffmpeg `sidechaincompress` + `amix` |
| 🖼️ Photo Enhancer | Auto-levels, color, sharpen, crop | photo | sharp |
| 📝 Reporter | Report, caption and hashtags | both | Claude (optional) or rule-based fallback |

Each agent's output file is the next agent's input. If an agent fails, the rest continue on the last good file, and the dashboard marks that agent red with the error.

## Stack

- `server/`: Node + Express + TypeScript. Jobs are stored as JSON under `DATA_DIR`. Needs `ffmpeg` and `ffprobe` on PATH.
- `web/`: React + Vite PWA (manifest, service worker, share target so you can "Share" from the phone gallery into the app).

## Run

```bash
npm install
cp .env.example .env        # optional settings
npm run dev                 # API on :8787, web on :5173 (open the Network URL on your phone, same Wi-Fi)
```

Production (one process serves the API and the built app):

```bash
npm run build
npm start                   # http://localhost:8787
```

To install on your phone, open the site over HTTPS (deploy it, or use a tunnel such as `cloudflared tunnel --url http://localhost:8787`), then "Add to Home Screen".

### Optional features

- **AI caption + report**: set `ANTHROPIC_API_KEY`. The Reporter asks Claude (`claude-opus-5-5`, low effort) for a Taglish caption, hashtags and a summary. Without a key it writes a rule-based report.
- **Subtitles**: build [whisper.cpp](https://github.com/ggerganov/whisper.cpp), download a model, then set `WHISPER_BIN` (path to `whisper-cli`) and `WHISPER_MODEL` (path to e.g. `ggml-base.bin`). Without them the Captioner is skipped and says why.
- **Music**: put royalty-free `.mp3`/`.m4a` files in `MUSIC_DIR` (default `./music`). They show up in the app's music picker.

## Deploy (para magamit sa phone)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sensengutierrez/tiktok-ig-video-agent)

Uses the `Dockerfile` (Node 22 + ffmpeg) and `render.yaml`. The free plan sleeps when idle and its disk resets on redeploy, so download your edited files.

**Deploy button.** Settings tab → "Deploy latest update" calls Render's Deploy Hook. One-time setup in Render → your service:
1. Settings → Deploy Hook → copy the URL.
2. Environment → add `RENDER_DEPLOY_HOOK_URL` (that URL) and `ADMIN_KEY` (any PIN you choose). Save.

The app also shows a banner when GitHub `main` is newer than what's live.

**Uploads.** Files go up in 4 MB pieces (`POST /api/uploads`, `PUT /api/uploads/:id/chunks/:n`, `POST /api/uploads/:id/complete`). A failed piece is retried, so a weak signal slows an upload down instead of hanging it. You can pick many files at once; jobs run one at a time on the server.

## Android app (APK)

`android/` is a native Android app (Kotlin + Jetpack Compose):
- **Upload**: system photo picker with multi-select (up to 50), uploads run in the background (WorkManager) in 4 MB pieces with a progress notification, and resume after a dropped signal or restart. "Share" from the gallery into the app works too.
- **Reports / job detail**: agent tasks, video player, save to gallery (Movies/AgentEditor, Pictures/AgentEditor), share straight to TikTok/IG, copy caption.
- **HQ**: the 3D office (the web HQ in `?embed=1` mode).
- **Settings**: Deploy button, server URL, check for update.
- **Auto-update**: on start the app reads `version.json` from the `apk-latest` release and offers to download and install a newer build.

GitHub Actions builds it on every change to `android/` and publishes:

https://github.com/sensengutierrez/tiktok-ig-video-agent/releases/download/apk-latest/agent-editor.apk

It is signed with `android/signing.keystore` (a shared debug key, not secret) and keeps the old app id, so it installs over the old web-wrapper app and every new build updates the installed one.

## Test

```bash
npm test     # unit tests + end-to-end video and photo pipelines on generated media
```
