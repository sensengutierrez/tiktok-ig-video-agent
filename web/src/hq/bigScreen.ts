import * as THREE from "three";

export interface BigScreenRow {
  name: string;
  role: string;
  color: string;
  /** queued | running | done | skipped | failed, or undefined when the agent has no part in this job. */
  status?: string;
  pct: number;
}

export interface BigScreenInfo {
  active: boolean;
  name: string;
  image: HTMLImageElement | null;
  overall: number;
  rows: BigScreenRow[];
}

const W = 680;
const H = 268;

const TIPS = [
  "Ilagay ang pinakamagandang eksena sa unang segundo.",
  "9:16 ang pinakamagandang laki para sa TikTok at Reels.",
  "Mas maraming nanonood kapag may subtitles.",
  "Pumili ng trending na tugtog para sa montage.",
  "Mag-upload na para may gawin ang crew!",
];

/**
 * The big screen on the studio's back wall. During a job it shows the file being edited,
 * who is working on it, and every agent's percent. With no job, it shows tips that Pixie presents.
 */
export function buildBigScreen() {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  let last = -1;

  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left", max?: number) => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    if (max) {
      while (s.length > 3 && g.measureText(s).width > max) s = s.slice(0, -2);
      if (g.measureText(s).width > max) s += "…";
    }
    g.fillText(s, x, y);
    g.textAlign = "left";
  };
  const bar = (x: number, y: number, w: number, h: number, k: number, color: string) => {
    g.fillStyle = "rgba(255,255,255,.12)";
    g.fillRect(x, y, w, h);
    g.fillStyle = color;
    g.fillRect(x, y, w * Math.max(0, Math.min(1, k)), h);
  };
  const cover = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    g.drawImage(img, x + (w - img.naturalWidth * s) / 2, y + (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
    g.restore();
  };

  const draw = (t: number, info: BigScreenInfo) => {
    // ~8 fps is plenty for a wall screen.
    const frame = Math.floor(t * 8);
    if (frame === last) return;
    last = frame;
    g.fillStyle = "#0d0d18";
    g.fillRect(0, 0, W, H);

    if (!info.active) {
      const grad = g.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, "#1b1036");
      grad.addColorStop(1, "#0b2a33");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      text("AGENT HQ", 28, 52, "900 34px system-ui, sans-serif", "#ff3b6b");
      text("TIP NI PIXIE", 28, 96, "bold 20px system-ui, sans-serif", "#38d9a9");
      const tip = TIPS[Math.floor(t / 8) % TIPS.length];
      // Wrap the tip over two lines.
      g.font = "bold 30px system-ui, sans-serif";
      const words = tip.split(" ");
      let line = "";
      let y = 146;
      for (const w of words) {
        const next = line ? `${line} ${w}` : w;
        if (g.measureText(next).width > W - 56 && line) {
          text(line, 28, y, "bold 30px system-ui, sans-serif", "#fff");
          line = w;
          y += 40;
        } else line = next;
      }
      text(line, 28, y, "bold 30px system-ui, sans-serif", "#fff");
      text("Walang ine-edit ngayon", 28, H - 24, "18px system-ui, sans-serif", "rgba(255,255,255,.55)");
      tex.needsUpdate = true;
      return;
    }

    // Left: the file being edited.
    const px = 16, py = 16, pw = 220, ph = H - 32;
    const img = info.image && info.image.complete && info.image.naturalWidth ? info.image : null;
    if (img) cover(img, px, py, pw, ph);
    else {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = `hsl(${(i * 60 + t * 40) % 360} 60% 40%)`;
        g.fillRect(px, py + (i * ph) / 6, pw, ph / 6 + 1);
      }
    }
    // A scan line sweeping over the picture, so it looks like it's being worked on.
    const sy = py + ((t * 0.5) % 1) * ph;
    g.fillStyle = "rgba(255,255,255,.35)";
    g.fillRect(px, sy, pw, 2);

    // Right: job name, overall percent, and each agent's percent.
    const rx = px + pw + 22;
    const rw = W - rx - 18;
    text("INE-EDIT", rx, 36, "bold 16px system-ui", "#25f4ee");
    text(info.name, rx + 84, 36, "bold 18px system-ui", "#fff", "left", rw - 170);
    text(`${info.overall}%`, W - 18, 40, "900 32px system-ui", "#fff", "right");
    bar(rx, 50, rw, 10, info.overall / 100, "#ff3b6b");

    const rows = info.rows.filter((r) => r.status && r.status !== "skipped");
    const rowH = Math.min(30, (H - 80) / Math.max(1, rows.length));
    rows.forEach((r, i) => {
      const y = 78 + i * rowH;
      const running = r.status === "running";
      const blink = running && Math.floor(t * 2) % 2 === 0;
      g.fillStyle = r.color;
      g.globalAlpha = running ? 1 : r.status === "done" ? 0.85 : 0.45;
      g.beginPath();
      g.arc(rx + 7, y + 10, blink ? 7 : 6, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      const label = r.status === "done" ? "tapos ✓" : running ? "ginagawa" : r.status === "failed" ? "may mali" : "susunod";
      text(`${r.name} · ${r.role}`, rx + 22, y + 16, `${running ? "bold " : ""}16px system-ui`, running ? "#fff" : "rgba(255,255,255,.75)");
      text(label, rx + 230, y + 16, "14px system-ui", running ? r.color : "rgba(255,255,255,.5)");
      bar(rx + 300, y + 5, rw - 360, 10, r.pct / 100, r.color);
      text(`${r.pct}%`, W - 18, y + 16, "bold 16px system-ui", "#fff", "right");
    });
    tex.needsUpdate = true;
  };

  draw(0, { active: false, name: "", image: null, overall: 0, rows: [] });
  return { material, draw };
}
export type BigScreen = ReturnType<typeof buildBigScreen>;
