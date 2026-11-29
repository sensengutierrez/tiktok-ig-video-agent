import * as THREE from "three";

/**
 * The gym TV: a little workout show drawn on a canvas.
 * A coach on screen cycles through jumping jacks, squats and arm circles, with a rep counter.
 */
export interface TV {
  material: THREE.MeshBasicMaterial;
  draw: (t: number, on: boolean) => void;
}

const MOVES = ["JUMPING JACKS", "SQUATS", "ARM CIRCLES", "HIGH KNEES"];

export function buildTV(): TV {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const g = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  let last = -1;

  const limb = (x1: number, y1: number, x2: number, y2: number) => {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };

  const draw = (t: number, on: boolean) => {
    // ~15 fps is plenty for a TV and keeps phones cool.
    const frame = Math.floor(t * 15);
    if (frame === last) return;
    last = frame;
    if (!on) {
      g.fillStyle = "#07070b";
      g.fillRect(0, 0, 320, 180);
      tex.needsUpdate = true;
      return;
    }
    const grad = g.createLinearGradient(0, 0, 320, 180);
    grad.addColorStop(0, "#ff3b6b");
    grad.addColorStop(1, "#4f46e5");
    g.fillStyle = grad;
    g.fillRect(0, 0, 320, 180);
    // floor
    g.fillStyle = "rgba(0,0,0,.25)";
    g.fillRect(0, 150, 320, 30);

    const moveIdx = Math.floor(t / 8) % MOVES.length;
    const p = (t * 2.2) % 1; // one rep
    const s = Math.sin(p * Math.PI * 2);
    const k = (s + 1) / 2;
    const cx = 110;
    let hipY = 105;
    let armA = 0.3;
    let legA = 0.15;
    let kneeUp = 0;
    switch (moveIdx) {
      case 0:
        armA = 0.3 + k * 2.4;
        legA = 0.12 + k * 0.35;
        hipY = 105 - k * 6;
        break;
      case 1:
        hipY = 105 + k * 22;
        armA = 1.4;
        legA = 0.25 + k * 0.25;
        break;
      case 2:
        armA = 1.57 + Math.sin(t * 8) * 0.5;
        break;
      case 3:
        kneeUp = s > 0 ? s : 0;
        hipY = 103 - Math.abs(s) * 4;
        armA = 0.5 + Math.abs(s) * 0.6;
        break;
    }
    g.strokeStyle = "#fff";
    g.lineCap = "round";
    g.lineWidth = 7;
    const shY = hipY - 38;
    // legs
    const footY = 150;
    const legLen = footY - hipY;
    limb(cx, hipY, cx - Math.tan(legA) * legLen, footY);
    if (kneeUp > 0) {
      limb(cx, hipY, cx + 14, hipY + 10 - kneeUp * 18);
      limb(cx + 14, hipY + 10 - kneeUp * 18, cx + 16, hipY + 34 - kneeUp * 18);
    } else {
      limb(cx, hipY, cx + Math.tan(legA) * legLen, footY);
    }
    // body, arms, head
    limb(cx, hipY, cx, shY);
    const armLen = 32;
    limb(cx, shY, cx - Math.sin(armA) * armLen, shY + Math.cos(armA) * armLen);
    limb(cx, shY, cx + Math.sin(armA) * armLen, shY + Math.cos(armA) * armLen);
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(cx, shY - 16, 11, 0, Math.PI * 2);
    g.fill();

    // text panel
    g.fillStyle = "rgba(0,0,0,.35)";
    g.fillRect(180, 30, 126, 98);
    g.fillStyle = "#fff";
    g.font = "bold 13px system-ui, sans-serif";
    g.fillText(MOVES[moveIdx], 188, 52);
    g.font = "bold 40px system-ui, sans-serif";
    g.fillText(String(Math.floor(((t % 8) * 2.2)) + 1).padStart(2, "0"), 196, 98);
    g.font = "11px system-ui, sans-serif";
    g.fillText("REPS", 252, 98);
    // progress bar
    g.fillStyle = "rgba(255,255,255,.3)";
    g.fillRect(188, 110, 110, 6);
    g.fillStyle = "#25f4ee";
    g.fillRect(188, 110, ((t % 8) / 8) * 110, 6);
    // LIVE badge
    g.fillStyle = "#ff3b3b";
    g.fillRect(12, 12, 44, 18);
    g.fillStyle = "#fff";
    g.font = "bold 12px system-ui, sans-serif";
    g.fillText("● LIVE", 16, 25);
    tex.needsUpdate = true;
  };

  return { material, draw };
}
