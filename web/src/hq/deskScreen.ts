import * as THREE from "three";
import type { AgentId } from "./crew";

/** What a desk monitor shows: the file being edited and how far along the agent is. */
export interface ScreenInfo {
  image: HTMLImageElement | null;
  /** 0..1, or undefined when the agent can't tell. */
  progress?: number;
  name: string;
}

export interface DeskScreen {
  material: THREE.MeshBasicMaterial;
  draw: (t: number, working: boolean, info: ScreenInfo) => void;
}

const W = 320;
const H = 180;
const HEAD = 22;
const BAR = 8;

/**
 * A desk monitor drawn on a canvas. While its agent works it shows the actual file being edited
 * (the latest preview from the server) with that agent's tool on top: the Cutter's timeline,
 * the Formatter's frame guide, subtitles, a sound wave, a before/after slider, or a caption being typed.
 */
export function buildDeskScreen(id: AgentId, color: string, label: string): DeskScreen {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  let last = -1;
  let wasWorking: boolean | null = null;

  const area = { x: 0, y: HEAD, w: W, h: H - HEAD - BAR };

  /** Draw the image to cover the area (cropping the overflow). */
  const cover = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * s;
    const ih = img.naturalHeight * s;
    g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  };

  const idle = () => {
    g.fillStyle = "#0b0b12";
    g.fillRect(0, 0, W, H);
    g.fillStyle = color;
    g.globalAlpha = 0.35;
    g.font = "bold 22px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText(label, W / 2, H / 2 + 8);
    g.globalAlpha = 1;
    g.textAlign = "left";
  };

  const draw = (t: number, working: boolean, info: ScreenInfo) => {
    if (!working) {
      if (wasWorking !== false) {
        idle();
        tex.needsUpdate = true;
      }
      wasWorking = false;
      return;
    }
    wasWorking = true;
    // ~12 fps is plenty for a small monitor and keeps phones cool.
    const frame = Math.floor(t * 12);
    if (frame === last) return;
    last = frame;

    g.fillStyle = "#10101a";
    g.fillRect(0, 0, W, H);
    const { x, y, w, h } = area;
    const img = info.image && info.image.complete && info.image.naturalWidth ? info.image : null;

    if (img) cover(img, x, y, w, h);
    else {
      // No preview yet: a moving test pattern.
      for (let i = 0; i < 8; i++) {
        g.fillStyle = `hsl(${(i * 45 + t * 40) % 360} 70% 45%)`;
        g.fillRect(x + (i * w) / 8, y, w / 8 + 1, h);
      }
    }

    switch (id) {
      case "cutter": {
        // Timeline with clips, cut marks and a moving playhead.
        const ty = y + h - 34;
        g.fillStyle = "rgba(0,0,0,.65)";
        g.fillRect(x, ty, w, 34);
        const clips = [0.0, 0.18, 0.31, 0.55, 0.7, 0.86, 1];
        for (let i = 0; i < clips.length - 1; i++) {
          const cx = x + 6 + clips[i] * (w - 12);
          const cw = (clips[i + 1] - clips[i]) * (w - 12) - 3;
          g.fillStyle = i % 2 ? "#4dabf7" : color;
          g.fillRect(cx, ty + 6, cw, 10);
          g.fillStyle = "#9775fa";
          g.fillRect(cx, ty + 19, cw, 8);
        }
        const ph = x + 6 + ((t * 0.18) % 1) * (w - 12);
        g.fillStyle = "#fff";
        g.fillRect(ph, ty + 2, 2, 30);
        g.font = "bold 13px system-ui";
        g.fillText("✂", ph - 5, ty - 2);
        break;
      }
      case "formatter": {
        // A 9:16 frame guide pulling in, with the target size.
        const k = 0.5 + 0.5 * Math.sin(t * 2);
        const fh = h - 12;
        const fw = fh * (9 / 16) + k * 40;
        g.fillStyle = "rgba(0,0,0,.45)";
        g.fillRect(x, y, (w - fw) / 2, h);
        g.fillRect(x + (w + fw) / 2, y, (w - fw) / 2, h);
        g.strokeStyle = color;
        g.lineWidth = 3;
        g.strokeRect(x + (w - fw) / 2, y + 6, fw, fh);
        g.fillStyle = color;
        g.font = "bold 12px system-ui";
        g.fillText("1080×1920", x + (w - fw) / 2 + 4, y + 20);
        break;
      }
      case "captioner": {
        // Subtitles appearing word by word.
        const words = ["Ito", "na", "yung", "bagong", "video", "natin!"];
        const n = 1 + (Math.floor(t * 3) % words.length);
        const text = words.slice(0, n).join(" ");
        g.font = "900 18px system-ui";
        const tw = g.measureText(text).width;
        g.fillStyle = "rgba(0,0,0,.6)";
        g.fillRect(x + (w - tw) / 2 - 8, y + h - 40, tw + 16, 28);
        g.fillStyle = "#fff";
        g.fillText(text, x + (w - tw) / 2, y + h - 20);
        break;
      }
      case "music": {
        // Sound wave dancing along the bottom.
        g.fillStyle = "rgba(0,0,0,.55)";
        g.fillRect(x, y + h - 46, w, 46);
        const n = 40;
        for (let i = 0; i < n; i++) {
          const v = Math.abs(Math.sin(t * 6 + i * 0.7) * Math.sin(t * 2.3 + i * 0.23));
          const bh = 6 + v * 34;
          g.fillStyle = i % 2 ? color : "#cdb8ff";
          g.fillRect(x + 4 + (i * (w - 8)) / n, y + h - 4 - bh, (w - 8) / n - 2, bh);
        }
        break;
      }
      case "photo": {
        // Before/after slider: left side is the plain version.
        const sx = x + w * (0.5 + 0.35 * Math.sin(t * 1.4));
        if (img) {
          g.save();
          g.beginPath();
          g.rect(x, y, sx - x, h);
          g.clip();
          g.filter = "grayscale(.7) brightness(.8) contrast(.85)";
          cover(img, x, y, w, h);
          g.restore();
        }
        g.fillStyle = "#fff";
        g.fillRect(sx - 1, y, 3, h);
        g.beginPath();
        g.arc(sx, y + h / 2, 9, 0, Math.PI * 2);
        g.fill();
        g.font = "bold 11px system-ui";
        g.fillStyle = "#fff";
        g.fillText("BEFORE", x + 6, y + 16);
        g.fillText("AFTER", x + w - 46, y + 16);
        break;
      }
      case "reporter": {
        // Caption and hashtags being typed.
        g.fillStyle = "rgba(10,10,20,.72)";
        g.fillRect(x + 10, y + 10, w - 20, h - 20);
        const lines = ["Caption:", "Mga moments na 'to 💫", "#fyp #tiktokph #reels"];
        const full = lines.join("\n");
        const n = Math.floor((t * 14) % (full.length + 20));
        g.fillStyle = "#fff";
        g.font = "bold 14px system-ui";
        full.slice(0, n).split("\n").forEach((ln, i) => g.fillText(ln, x + 20, y + 32 + i * 22));
        if (Math.floor(t * 3) % 2) g.fillRect(x + 20 + g.measureText(full.slice(0, n).split("\n").pop() ?? "").width + 2, y + 18 + (full.slice(0, n).split("\n").length - 1) * 22, 2, 16);
        break;
      }
    }

    // Title bar: who is working, on what, how far along.
    g.fillStyle = color;
    g.fillRect(0, 0, W, HEAD);
    g.fillStyle = "#111";
    g.font = "bold 13px system-ui";
    const pct = info.progress !== undefined ? ` ${Math.round(info.progress * 100)}%` : "";
    g.fillText(`● ${label}${pct}`, 6, 16);
    g.textAlign = "right";
    g.font = "12px system-ui";
    const nm = info.name.length > 22 ? info.name.slice(0, 21) + "…" : info.name;
    g.fillText(nm, W - 6, 16);
    g.textAlign = "left";

    // Progress bar (sweeps when the agent can't tell how far it is).
    g.fillStyle = "#2a2a3a";
    g.fillRect(0, H - BAR, W, BAR);
    g.fillStyle = color;
    if (info.progress !== undefined) g.fillRect(0, H - BAR, W * info.progress, BAR);
    else {
      const k = (t * 0.6) % 1;
      g.fillRect(W * k - 60, H - BAR, 60, BAR);
    }
    tex.needsUpdate = true;
  };

  idle();
  return { material, draw };
}
