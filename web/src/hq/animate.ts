import type { Activity } from "./crew";
import { HIP_HEIGHT, SHIN, THIGH, type CharacterRig, type Limb } from "./office";

export interface PoseState {
  activity: Activity;
  walking: boolean;
  /** Walk cycle phase; advances with distance walked so feet don't slide. */
  stride: number;
  /** Seconds since start. */
  t: number;
  /** Per-person offset so the crew don't move in sync. */
  seed: number;
  /** Tennis: this player is hitting the ball right now. */
  swing?: boolean;
}

const LEG = THIGH + SHIN;

function reset(l: Limb) {
  l.root.rotation.set(0, 0, 0);
  l.mid.rotation.set(0, 0, 0);
  l.end.rotation.set(0, 0, 0);
}

/** Bend both legs by `a` radians at the hip (knees bend 2a) and drop the hips so feet stay planted. */
function crouch(r: CharacterRig, a: number) {
  for (const l of [r.legL, r.legR]) {
    l.root.rotation.x = -a;
    l.mid.rotation.x = 2 * a;
    l.end.rotation.x = -a;
  }
  r.hips.position.y = HIP_HEIGHT - LEG * (1 - Math.cos(a));
}

function sit(r: CharacterRig) {
  r.hips.position.y = 0.56;
  for (const l of [r.legL, r.legR]) {
    l.root.rotation.x = -1.5;
    l.mid.rotation.x = 1.45;
  }
  r.legL.root.rotation.z = -0.05;
  r.legR.root.rotation.z = 0.05;
}

/** Relaxed arms: hang slightly away from the body with a soft elbow. */
function relaxArms(r: CharacterRig, sway = 0) {
  r.armL.root.rotation.set(sway, 0, -0.1);
  r.armR.root.rotation.set(-sway, 0, 0.1);
  r.armL.mid.rotation.x = -0.15;
  r.armR.mid.rotation.x = -0.15;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export function animate(r: CharacterRig, s: PoseState): void {
  const { t, seed } = s;
  for (const l of [r.armL, r.armR, r.legL, r.legR]) reset(l);
  r.hips.position.set(0, HIP_HEIGHT, 0);
  r.hips.rotation.set(0, 0, 0);
  r.spine.rotation.set(0, 0, 0);
  r.spine.scale.set(1, 1, 1);
  r.head.rotation.set(0, 0, 0);

  // Breathing and blinking, always on.
  const breath = Math.sin(t * 1.6 + seed) * 0.012;
  r.spine.scale.set(1 + breath, 1, 1 + breath * 1.5);
  const blink = (t + seed * 1.7) % 3.9 < 0.12 ? 0.15 : 1;
  for (const e of r.eyes) e.scale.y = blink;

  // Idle head: now and then glance around.
  const glance = Math.sin(t * 0.37 + seed * 2) * Math.max(0, Math.sin(t * 0.13 + seed));
  r.head.rotation.y = glance * 0.6;

  r.racket.visible = !s.walking && s.activity === "tennis";
  r.dumbbell.visible = !s.walking && s.activity === "workout";
  r.mug.visible = !s.walking && (s.activity === "coffee" || s.activity === "done");

  if (s.walking) {
    const p = s.stride;
    const sw = Math.sin(p);
    r.legL.root.rotation.x = sw * 0.55;
    r.legR.root.rotation.x = -sw * 0.55;
    // Knee bends while the leg swings forward, straight while it carries weight.
    r.legL.mid.rotation.x = Math.max(0, -Math.cos(p)) * 0.9;
    r.legR.mid.rotation.x = Math.max(0, Math.cos(p)) * 0.9;
    r.legL.end.rotation.x = -r.legL.root.rotation.x * 0.4;
    r.legR.end.rotation.x = -r.legR.root.rotation.x * 0.4;
    r.hips.position.y = HIP_HEIGHT - 0.03 + Math.abs(Math.cos(p)) * 0.035;
    r.hips.rotation.y = sw * 0.1;
    r.spine.rotation.y = -sw * 0.16;
    r.spine.rotation.x = 0.05;
    r.head.rotation.y = sw * 0.06;
    r.armL.root.rotation.set(-sw * 0.5, 0, -0.08);
    r.armR.root.rotation.set(sw * 0.5, 0, 0.08);
    r.armL.mid.rotation.x = -0.25 - Math.max(0, -sw) * 0.35;
    r.armR.mid.rotation.x = -0.25 - Math.max(0, sw) * 0.35;
    return;
  }

  switch (s.activity) {
    case "working": {
      sit(r);
      r.spine.rotation.x = 0.14;
      r.head.rotation.x = 0.12 + Math.sin(t * 0.9 + seed) * 0.03;
      r.head.rotation.y = Math.sin(t * 0.5 + seed) * 0.12;
      // Typing: forearms on the desk, hands taking turns.
      const tapL = Math.max(0, Math.sin(t * 13 + seed)) * 0.12;
      const tapR = Math.max(0, Math.sin(t * 13 + seed + 2.2)) * 0.12;
      r.armL.root.rotation.set(-0.55, 0, -0.18);
      r.armR.root.rotation.set(-0.55, 0, 0.18);
      r.armL.mid.rotation.set(-0.95 + tapL, 0.35, 0);
      r.armR.mid.rotation.set(-0.95 + tapR, -0.35, 0);
      // Every so often, sit back and stretch for a moment.
      const stretch = smooth(Math.max(0, Math.sin(t * 0.21 + seed * 3) - 0.92) / 0.08);
      if (stretch > 0) {
        r.spine.rotation.x = 0.14 - stretch * 0.3;
        r.armL.root.rotation.x = -0.55 - stretch * 2.3;
        r.armR.root.rotation.x = -0.55 - stretch * 2.3;
        r.armL.mid.rotation.x = -0.95 * (1 - stretch) - stretch * 0.3;
        r.armR.mid.rotation.x = -0.95 * (1 - stretch) - stretch * 0.3;
        r.head.rotation.x = 0.12 - stretch * 0.35;
      }
      break;
    }
    case "waiting": {
      sit(r);
      r.spine.rotation.x = -0.08;
      // Leaning back, one foot tapping, hands on the lap.
      r.legR.mid.rotation.x = 1.45 - Math.max(0, Math.sin(t * 7 + seed)) * 0.25;
      r.armL.root.rotation.set(-0.45, 0, -0.1);
      r.armR.root.rotation.set(-0.45, 0, 0.1);
      r.armL.mid.rotation.x = -0.6;
      r.armR.mid.rotation.x = -0.6;
      r.head.rotation.y = glance * 0.8;
      break;
    }
    case "tennis": {
      crouch(r, 0.32 + Math.abs(Math.sin(t * 6 + seed)) * 0.06);
      r.spine.rotation.x = 0.22;
      r.armL.root.rotation.set(-0.6, 0, -0.25);
      r.armL.mid.rotation.x = -0.9;
      if (s.swing) {
        r.spine.rotation.y = 0.7;
        r.armR.root.rotation.set(-1.3, 0.4, 0.6);
        r.armR.mid.rotation.x = -0.2;
      } else {
        r.spine.rotation.y = -0.25;
        r.armR.root.rotation.set(-0.5, 0, 0.35);
        r.armR.mid.rotation.x = -1.1;
      }
      r.racket.rotation.x = 1.2;
      break;
    }
    case "workout": {
      // 10 seconds of squats, then 10 seconds of curls.
      const squats = (t + seed * 5) % 20 < 10;
      if (squats) {
        const k = smooth((Math.sin(t * 2.6 + seed) + 1) / 2);
        crouch(r, k * 1.05);
        r.spine.rotation.x = k * 0.55;
        r.head.rotation.x = -k * 0.35;
        r.armL.root.rotation.set(-k * 1.4, 0, -0.1);
        r.armR.root.rotation.set(-0.1, 0, 0.12);
        r.armL.mid.rotation.x = -0.1;
        r.armR.mid.rotation.x = -0.1;
      } else {
        const k = smooth((Math.sin(t * 3.2 + seed) + 1) / 2);
        r.legL.root.rotation.z = -0.06;
        r.legR.root.rotation.z = 0.06;
        r.armR.root.rotation.set(-0.15, 0, 0.12);
        r.armR.mid.rotation.x = -0.2 - k * 2.1;
        r.armL.root.rotation.set(0, 0, -0.15);
        r.armL.mid.rotation.x = -0.2;
        r.spine.rotation.x = -k * 0.05;
        r.head.rotation.x = 0.1;
      }
      r.dumbbell.rotation.x = -(r.armR.root.rotation.x + r.armR.mid.rotation.x);
      break;
    }
    case "present": {
      // Standing beside the big screen (on their left), pointing at it and explaining to the room.
      const shift = Math.sin(t * 0.5 + seed);
      r.hips.position.x = shift * 0.025;
      r.hips.rotation.z = shift * 0.03;
      r.legL.root.rotation.z = -0.06;
      r.legR.root.rotation.z = 0.06;
      // Every few seconds turn to the screen and point at it, then back to the audience to explain.
      const toScreen = smooth(Math.min(1, Math.max(0, (Math.sin(t * 0.55 + seed) + 0.2) / 0.5)));
      r.spine.rotation.y = -toScreen * 0.35;
      r.head.rotation.y = -0.15 - toScreen * 0.75;
      r.head.rotation.x = -toScreen * 0.12;
      // Left arm out toward the screen, tracing along it; a little tap now and then.
      const trace = Math.sin(t * 1.4 + seed) * 0.12;
      const tap = Math.max(0, Math.sin(t * 5 + seed)) * 0.08 * toScreen;
      r.armL.root.rotation.set(-0.35 - trace - tap, 0.2, -1.05 - toScreen * 0.55);
      r.armL.mid.rotation.x = -0.15 - (1 - toScreen) * 0.9;
      // Right hand talks: open-palm gestures, bigger while facing the room.
      const talk = Math.sin(t * 2.3 + seed) * (0.25 + (1 - toScreen) * 0.25);
      r.armR.root.rotation.set(-0.55 + talk * 0.5, 0, 0.25 + Math.max(0, talk) * 0.3);
      r.armR.mid.rotation.set(-1.25 - talk * 0.4, -0.3, 0);
      break;
    }
    case "watch": {
      // Standing and watching the big screen: arms crossed, nodding along, now and then a clap.
      const shift = Math.sin(t * 0.35 + seed);
      r.hips.position.x = shift * 0.03;
      r.hips.rotation.z = shift * 0.04;
      r.legL.root.rotation.z = -0.05 + shift * 0.03;
      r.legR.root.rotation.z = 0.05 + shift * 0.03;
      r.head.rotation.x = -0.12 + Math.max(0, Math.sin(t * 1.1 + seed)) * 0.12;
      r.head.rotation.y = glance * 0.25;
      const clap = (t + seed * 4) % 9 < 1.4;
      if (clap) {
        const k = Math.abs(Math.sin(t * 9));
        r.armL.root.rotation.set(-0.95, 0, -0.2 - k * 0.25);
        r.armR.root.rotation.set(-0.95, 0, 0.2 + k * 0.25);
        r.armL.mid.rotation.set(-0.9, 0.6, 0);
        r.armR.mid.rotation.set(-0.9, -0.6, 0);
      } else {
        r.armL.root.rotation.set(-0.45, 0, 0.15);
        r.armR.root.rotation.set(-0.5, 0, -0.15);
        r.armL.mid.rotation.set(-1.75, 0.6, 0);
        r.armR.mid.rotation.set(-1.7, -0.6, 0);
      }
      break;
    }
    default: {
      // coffee / done: standing with weight on one leg, mug in hand, sipping now and then.
      const shift = Math.sin(t * 0.4 + seed);
      r.hips.position.x = shift * 0.03;
      r.hips.rotation.z = shift * 0.04;
      r.spine.rotation.z = -shift * 0.05;
      r.legL.root.rotation.z = -0.04 + shift * 0.03;
      r.legR.root.rotation.z = 0.04 + shift * 0.03;
      relaxArms(r);
      const sip = smooth(Math.min(1, Math.max(0, (Math.sin(t * 0.6 + seed) - 0.7) / 0.2)));
      r.armR.root.rotation.set(-0.35 - sip * 0.55, 0, 0.15 - sip * 0.1);
      r.armR.mid.rotation.x = -1.5 - sip * 0.85;
      r.head.rotation.x = -sip * 0.3;
      if (sip > 0.1) r.head.rotation.y = 0;
      r.mug.rotation.x = -(r.armR.root.rotation.x + r.armR.mid.rotation.x) - sip * 0.5;
    }
  }
}
