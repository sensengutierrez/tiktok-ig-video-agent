import * as THREE from "three";
import { buildDeskScreen, type DeskScreen } from "./deskScreen";
import { CREW, type AgentId, type SlotKind } from "./crew";
import { buildTV, type TV } from "./tv";
import { buildBigScreen, type BigScreen } from "./bigScreen";

/** World layout. The floor spans x -12..12, z -8..8. y is up. */
export const DESKS = [
  [-9.5, -5.6], [-6, -5.6], [-2.5, -5.6],
  [-9.5, -1.6], [-6, -1.6], [-2.5, -1.6],
].map(([x, z]) => new THREE.Vector3(x, 0, z));

/** Where each slot puts a character, and which point they face. */
export const SLOTS: Record<SlotKind, { pos: THREE.Vector3; look: THREE.Vector3 }[]> = {
  desk: DESKS.map((d) => ({ pos: new THREE.Vector3(d.x, 0, d.z + 0.95), look: new THREE.Vector3(d.x, 0, d.z - 2) })),
  tennis: [
    { pos: new THREE.Vector3(3.6, 0, -4), look: new THREE.Vector3(10, 0, -4) },
    { pos: new THREE.Vector3(10, 0, -4), look: new THREE.Vector3(3.6, 0, -4) },
  ],
  // Everyone in the gym faces the TV and follows the workout on screen.
  gym: [
    { pos: new THREE.Vector3(4.3, 0, 4.6), look: new THREE.Vector3(6.8, 0, 1.2) },
    { pos: new THREE.Vector3(6.8, 0, 5.0), look: new THREE.Vector3(6.8, 0, 1.2) },
    { pos: new THREE.Vector3(9.3, 0, 4.6), look: new THREE.Vector3(6.8, 0, 1.2) },
  ],
  lounge: [
    [-8, 5.4], [-6.8, 5], [-5.2, 5], [-4, 5.4], [-7.4, 6.9], [-4.6, 6.9],
  ].map(([x, z]) => ({ pos: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(-6, 0, 6) })),
  // In front of the big screen, beside it, facing the room (the screen is on their left).
  stage: [{ pos: new THREE.Vector3(-3.3, 0, -7.2), look: new THREE.Vector3(-3.3, 0, 0) }],
  // Free agents gather in the open part of the studio and watch the big screen.
  audience: [
    [-0.6, -6.8], [-0.3, -5.5], [0.5, -6.3], [-0.9, -4.2], [0.4, -4.9], [0.9, -7.2],
  ].map(([x, z]) => ({ pos: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(-5.6, 0, -7.6) })),
};

/** The gym is a glass room; its only door is on the side facing the studio. */
export const GYM = { x0: 1.8, x1: 11.8, z0: 0.4, z1: 7.8 };
const DOOR_Z = 3.6;
const inGym = (p: THREE.Vector3) => p.x > GYM.x0 && p.x < GYM.x1 && p.z > GYM.z0 && p.z < GYM.z1;

/** Points to walk through so nobody walks through the gym's glass walls. */
export function route(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
  const a = inGym(from);
  const b = inGym(to);
  const outside = new THREE.Vector3(GYM.x0 - 0.9, 0, DOOR_Z);
  const inside = new THREE.Vector3(GYM.x0 + 0.9, 0, DOOR_Z);
  const path = a === b ? [] : a ? [inside, outside] : [outside, inside];
  // The spot in front of the big screen is behind the desks: walk up the aisle between them.
  const nearStage = (p: THREE.Vector3) => p.z < -6.4 && p.x < -1.2;
  const aisle = (p: THREE.Vector3) => new THREE.Vector3(AISLE_X, 0, Math.min(-0.2, Math.max(-6.9, p.z)));
  if (nearStage(to) && !nearStage(from)) path.push(aisle(path.at(-1) ?? from), new THREE.Vector3(AISLE_X, 0, -6.9));
  else if (nearStage(from) && !nearStage(to)) path.unshift(new THREE.Vector3(AISLE_X, 0, -6.9), aisle(path[0] ?? to));
  path.push(to.clone());
  return path;
}
/** The gap between the middle and right desk columns. */
const AISLE_X = -4.25;

const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Flat text label lying on the floor. */
function floorLabel(text: string, color: string, x: number, z: number, w: number, parent: THREE.Object3D) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(4, 4, 504, 120, 60);
  g.fill();
  g.fillStyle = "#fff";
  g.font = "bold 56px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.03, z);
  parent.add(m);
}

function plant(x: number, z: number, parent: THREE.Object3D) {
  box(0.5, 0.5, 0.5, "#c97b4a", x, 0.25, z, parent);
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat("#3fae5a", { flatShading: true }));
  leaves.position.set(x, 0.95, z);
  leaves.castShadow = true;
  parent.add(leaves);
}

export interface Office {
  root: THREE.Group;
  /** Monitor screens per agent: they show the file being edited while that agent works. */
  screens: Record<AgentId, DeskScreen>;
  ball: THREE.Mesh;
  tv: TV;
  /** The big screen on the studio's back wall. */
  big: BigScreen;
  /** Gym speakers; they pump to the beat. */
  speakers: THREE.Object3D[];
}

export function buildOffice(): Office {
  const root = new THREE.Group();

  // Base slab, diorama style
  box(24.6, 0.6, 16.6, "#3b3f58", 0, -0.3, 0, root);
  const floor = box(24, 0.05, 16, "#d9cbb4", 0, 0.0, 0, root);
  floor.castShadow = false;

  // Walls with windows (back and left), low enough to see over
  box(24.6, 2.6, 0.3, "#efe6d8", 0, 1.3, -8.15, root);
  box(0.3, 2.6, 16.6, "#e6dccb", -12.15, 1.3, 0, root);
  for (const x of [-9, -4.5, 0, 4.5, 9]) box(2.6, 1.1, 0.06, "#9fd3ff", x, 1.55, -7.98, root);
  for (const z of [-4, 1, 5.5]) box(0.06, 1.1, 2.6, "#9fd3ff", -11.98, 1.55, z, root);
  // Big screen on the back wall: shows the job's progress (or tips when there's no job).
  box(4.7, 1.95, 0.08, "#16162a", -6.1, 1.6, -7.95, root);
  const big = buildBigScreen();
  const bigMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.77), big.material);
  bigMesh.position.set(-6.1, 1.6, -7.905);
  root.add(bigMesh);

  // Studio zone rug
  box(11.4, 0.02, 7.8, "#c7b79c", -6, 0.04, -3.4, root);
  floorLabel("STUDIO", "#3b3f58", -6, 0.9, 3.2, root);

  // Desks
  const screens = {} as Record<AgentId, DeskScreen>;
  CREW.forEach((c, i) => {
    const d = DESKS[i];
    box(2.4, 0.1, 1.1, "#8a6a4f", d.x, 0.78, d.z, root);
    for (const [dx, dz] of [[-1.1, -0.45], [1.1, -0.45], [-1.1, 0.45], [1.1, 0.45]]) box(0.08, 0.76, 0.08, "#5c4636", d.x + dx, 0.38, d.z + dz, root);
    box(1.0, 0.62, 0.08, "#15151c", d.x, 1.2, d.z - 0.3, root);
    box(0.08, 0.3, 0.08, "#15151c", d.x, 0.95, d.z - 0.32, root);
    const screen = buildDeskScreen(c.id, c.color, c.role.toUpperCase());
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.52), screen.material);
    s.position.set(d.x, 1.2, d.z - 0.255);
    root.add(s);
    screens[c.id] = screen;
    box(0.5, 0.04, 0.2, "#2b2b35", d.x, 0.85, d.z + 0.1, root); // keyboard
    box(0.6, 0.08, 0.6, "#2f3a4f", d.x, 0.48, d.z + 0.95, root); // chair seat
    box(0.6, 0.6, 0.08, "#2f3a4f", d.x, 0.8, d.z + 1.25, root); // chair back
    floorLabel(`${c.prop} ${c.station}`, c.color, d.x, d.z + 1.85, 2.1, root);
  });

  // Tennis court (back right)
  box(9.8, 0.04, 6.6, "#2f9e6e", 6.75, 0.04, -4, root);
  const line = (w: number, d: number, x: number, z: number) => box(w, 0.02, d, "#f4fff9", x, 0.07, z, root);
  line(9.2, 0.06, 6.75, -6.95);
  line(9.2, 0.06, 6.75, -1.05);
  line(0.06, 5.9, 2.15, -4);
  line(0.06, 5.9, 11.35, -4);
  line(9.2, 0.04, 6.75, -4);
  box(0.06, 0.9, 6.2, "#f0f0f0", 6.75, 0.45, -4, root).material = mat("#e9edf5", { transparent: true, opacity: 0.75 });
  box(0.12, 1.0, 0.12, "#555", 6.75, 0.5, -7.1, root);
  box(0.12, 1.0, 0.12, "#555", 6.75, 0.5, -0.9, root);
  floorLabel("🎾 COURT", "#1f7a52", 6.75, -0.3, 2.4, root);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat("#e8ff47", { emissive: new THREE.Color("#9bb000"), emissiveIntensity: 0.4 }));
  ball.castShadow = true;
  ball.visible = false;
  root.add(ball);

  // Gym (front right): a glass room with a TV and sound system in the middle.
  const gw = GYM.x1 - GYM.x0;
  const gd = GYM.z1 - GYM.z0;
  const gx = (GYM.x0 + GYM.x1) / 2;
  const gz = (GYM.z0 + GYM.z1) / 2;
  box(gw, 0.04, gd, "#2c2f3d", gx, 0.04, gz, root);
  for (const [x, z] of [[4.3, 4.6], [6.8, 5.0], [9.3, 4.6]]) box(1.5, 0.03, 1.0, "#ff6b6b", x, 0.08, z, root); // mats
  // Glass walls with thin frames (low enough to see in).
  const glass = mat("#bfe6ff", { transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.1, depthWrite: false });
  const frame = "#8f99ad";
  const glassWall = (x: number, z: number, w: number, d: number) => {
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, 1.7, d), glass);
    g.position.set(x, 0.89, z);
    root.add(g);
    box(Math.max(w, 0.08), 0.06, Math.max(d, 0.08), frame, x, 1.77, z, root);
    box(Math.max(w, 0.08), 0.06, Math.max(d, 0.08), frame, x, 0.07, z, root);
  };
  glassWall(gx, GYM.z0, gw, 0.05); // facing the court
  glassWall(GYM.x1, gz, 0.05, gd); // right
  glassWall(gx, GYM.z1, gw, 0.05); // front
  // Left wall has the door.
  glassWall(GYM.x0, (GYM.z0 + DOOR_Z - 0.8) / 2, 0.05, DOOR_Z - 0.8 - GYM.z0);
  glassWall(GYM.x0, (DOOR_Z + 0.8 + GYM.z1) / 2, 0.05, GYM.z1 - DOOR_Z - 0.8);
  for (const [x, z] of [[GYM.x0, GYM.z0], [GYM.x1, GYM.z0], [GYM.x0, GYM.z1], [GYM.x1, GYM.z1], [GYM.x0, DOOR_Z - 0.8], [GYM.x0, DOOR_Z + 0.8]]) {
    box(0.1, 1.8, 0.1, frame, x, 0.9, z, root);
  }

  // TV on a stand, facing the mats.
  box(3.0, 0.5, 0.6, "#23252f", 6.8, 0.25, 1.25, root); // cabinet
  box(0.12, 0.7, 0.12, "#23252f", 6.8, 0.85, 1.2, root); // pole
  box(2.7, 1.55, 0.1, "#0d0d12", 6.8, 1.75, 1.2, root); // bezel
  const tv = buildTV();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.4), tv.material);
  screen.position.set(6.8, 1.75, 1.26);
  root.add(screen);
  // Speakers either side
  const speakers: THREE.Object3D[] = [];
  for (const x of [4.8, 8.8]) {
    const sp = new THREE.Group();
    sp.position.set(x, 0, 1.25);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.5), mat("#1b1c24"));
    cab.position.y = 0.75;
    cab.castShadow = true;
    sp.add(cab);
    for (const [y, r] of [[1.15, 0.13], [0.62, 0.22]]) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.05, 16).rotateX(Math.PI / 2), mat("#3a3c4a", { roughness: 0.5 }));
      cone.position.set(0, y, 0.26);
      sp.add(cone);
    }
    root.add(sp);
    speakers.push(sp);
  }
  box(3.2, 0.9, 0.5, "#4a4f66", 6.8, 0.45, 7.35, root); // dumbbell rack
  for (let i = 0; i < 5; i++) box(0.4, 0.14, 0.14, "#9aa0b8", 5.6 + i * 0.6, 0.97, 7.35, root);
  box(1.0, 0.25, 2.0, "#1b1d27", 11.0, 0.15, 5.2, root); // treadmill
  box(1.0, 1.1, 0.12, "#1b1d27", 11.0, 0.7, 4.2, root);
  box(0.5, 0.45, 1.4, "#353849", 2.9, 0.23, 6.6, root); // bench
  floorLabel("💪 GYM", "#c44d4d", 6.8, 3.0, 2.0, root);

  // Lounge (front left)
  box(7.6, 0.02, 3.8, "#b8d8e8", -6, 0.04, 6, root);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 20), mat("#ffffff"));
  table.position.set(-6, 0.7, 6);
  table.castShadow = true;
  root.add(table);
  box(0.12, 0.66, 0.12, "#999", -6, 0.33, 6, root);
  box(3.2, 0.45, 0.9, "#5b7cfa", -6, 0.3, 7.5, root); // sofa
  box(3.2, 0.6, 0.25, "#4a68e0", -6, 0.65, 7.85, root);
  box(0.8, 1.3, 0.6, "#59607f", -10.8, 0.65, 5.4, root); // coffee machine
  box(0.5, 0.25, 0.05, "#ffb020", -10.8, 1.0, 5.1, root);
  floorLabel("☕ LOUNGE", "#3a7ca5", -6, 3.9, 2.4, root);

  // Plants
  for (const [x, z] of [[-11.4, -7.4], [1.3, -7.4], [1.3, 7.4], [-11.4, 7.4], [11.4, 7.4], [1.3, 0.6]]) plant(x, z, root);

  return { root, screens, ball, tv, speakers, big };
}

export interface Limb {
  /** Shoulder or hip joint. */
  root: THREE.Group;
  /** Elbow or knee joint. */
  mid: THREE.Group;
  /** Hand or foot (end of the limb). */
  end: THREE.Group;
}

export interface CharacterRig {
  group: THREE.Group;
  /** Pelvis: everything hangs off this, so moving it up/down bobs or seats the body. */
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  eyes: THREE.Mesh[];
  armL: Limb;
  armR: Limb;
  legL: Limb;
  legR: Limb;
  racket: THREE.Object3D;
  dumbbell: THREE.Object3D;
  mug: THREE.Object3D;
}

/** Leg segment lengths; standing hip height = THIGH + SHIN + foot. */
export const THIGH = 0.4;
export const SHIN = 0.38;
export const HIP_HEIGHT = THIGH + SHIN + 0.05;

const SKIN = ["#f1c6a1", "#c98d63", "#e7b48e", "#a86f4b", "#f6d3b5", "#d39b74"];
const HAIR = ["#2a1d17", "#5a3a22", "#141414", "#3b2a20", "#b5763c", "#1f1a2e"];
const PANTS = ["#2d3550", "#3a3a44", "#4b5d7a", "#2e2e38", "#55606f", "#33415c"];

/**
 * A simple jointed person: hips → spine → neck/head, shoulders → elbows → hands, hips → knees → feet.
 * Proportions are close to a real adult (about 7 heads tall) so poses like sitting and squatting look right.
 * `look` (0..5) picks skin, hair and outfit so the crew don't look like clones.
 */
export function buildCharacter(color: string, look = 0): CharacterRig {
  const group = new THREE.Group();
  const shirt = mat(color, { roughness: 0.9 });
  const skin = mat(SKIN[look % SKIN.length], { roughness: 0.65 });
  const hairM = mat(HAIR[look % HAIR.length], { roughness: 0.95 });
  const pants = mat(PANTS[look % PANTS.length]);
  const shoe = mat(look % 2 ? "#f4f4f4" : "#1d1d24");
  const dark = mat("#1b1b24");
  const add = (parent: THREE.Object3D, m: THREE.Mesh, x = 0, y = 0, z = 0) => {
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = joint(group, 0, HIP_HEIGHT);
  add(hips, new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.12, 4, 10).rotateZ(Math.PI / 2), pants), 0, 0.02).scale.set(1, 1, 0.8);

  // Legs: thigh, knee, shin, shoe.
  const leg = (side: 1 | -1): Limb => {
    const root = joint(hips, 0.1 * side, 0);
    add(root, new THREE.Mesh(new THREE.CapsuleGeometry(0.085, THIGH - 0.1, 4, 8), pants), 0, -THIGH / 2);
    const mid = joint(root, 0, -THIGH);
    add(mid, new THREE.Mesh(new THREE.CapsuleGeometry(0.07, SHIN - 0.1, 4, 8), pants), 0, -SHIN / 2);
    const end = joint(mid, 0, -SHIN);
    add(end, new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.26), shoe), 0, -0.02, 0.05);
    return { root, mid, end };
  };
  const legL = leg(-1);
  const legR = leg(1);

  // Torso: wider at the shoulders, flatter front-to-back.
  const spine = joint(hips, 0, 0.06);
  const torso = add(spine, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.5, 14), shirt), 0, 0.25);
  torso.scale.z = 0.62;
  add(spine, new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), shirt), 0, 0.5).scale.set(1, 0.45, 0.62);
  add(spine, new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), skin), 0, 0.57);

  // Head with face details and a hair style per person.
  const head = joint(spine, 0, 0.62);
  const skull = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16), skin), 0, 0.15);
  skull.scale.set(0.92, 1.08, 1);
  add(head, new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skin), 0, 0.13, 0.15); // nose
  for (const sx of [-1, 1]) add(head, new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skin), 0.14 * sx, 0.14, 0); // ears
  const eyes = [-1, 1].map((sx) => {
    const e = add(head, new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), dark), 0.055 * sx, 0.17, 0.135);
    e.castShadow = false;
    return e;
  });
  for (const sx of [-1, 1]) {
    const brow = add(head, new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.02), hairM), 0.055 * sx, 0.215, 0.135);
    brow.castShadow = false;
  }
  const cap = (r: number, theta: number) => new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, theta);
  const hairTop = add(head, new THREE.Mesh(cap(0.168, Math.PI / 2.1), hairM), 0, 0.17, -0.01);
  hairTop.scale.set(0.95, 1.1, 1.05);
  hairTop.rotation.x = -0.28;
  switch (look % 6) {
    case 0: // shoulder-length bob
      add(head, new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.2, 16, 1, true, Math.PI * 0.75, Math.PI * 1.5), hairM), 0, 0.08, -0.01);
      break;
    case 2: // ponytail
      add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8), hairM), 0, 0.08, -0.17).rotation.x = 0.4;
      break;
    case 3: // headphones (sound guy)
      add(head, new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 20, Math.PI), dark), 0, 0.17, 0);
      for (const sx of [-1, 1]) add(head, new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12).rotateZ(Math.PI / 2), dark), 0.165 * sx, 0.15, 0);
      break;
    case 4: // bun
      add(head, new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), hairM), 0, 0.33, -0.06);
      break;
    case 5: // longer hair
      add(head, new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.2, 4, 10), hairM), 0, 0.02, -0.07).scale.set(1.2, 1, 0.6);
      break;
  }

  // Arms: upper arm, elbow, forearm, hand.
  const arm = (side: 1 | -1): Limb => {
    const root = joint(spine, 0.235 * side, 0.46);
    add(root, new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 8), shirt), 0, -0.14);
    const mid = joint(root, 0, -0.29);
    add(mid, new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 4, 8), skin), 0, -0.12);
    const end = joint(mid, 0, -0.27);
    add(end, new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), skin), 0, -0.02).scale.set(0.8, 1, 0.9);
    return { root, mid, end };
  };
  const armL = arm(-1);
  const armR = arm(1);

  // Props held in the right hand.
  const racket = new THREE.Group();
  add(racket, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.22), mat("#333")), 0, -0.08);
  const frame = add(racket, new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 18), mat("#e9e9e9")), 0, -0.32);
  frame.scale.y = 1.25;
  armR.end.add(racket);

  const dumbbell = new THREE.Group();
  add(dumbbell, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3).rotateZ(Math.PI / 2), mat("#bbb")));
  for (const sx of [-1, 1]) add(dumbbell, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10).rotateZ(Math.PI / 2), mat("#444")), 0.13 * sx);
  dumbbell.position.y = -0.04;
  armR.end.add(dumbbell);

  const mug = new THREE.Group();
  add(mug, new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 12), mat("#ffffff")), 0, 0.02, 0.05);
  add(mug, new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 6, 10), mat("#ffffff")), 0.055, 0.02, 0.05).rotation.y = Math.PI / 2;
  armR.end.add(mug);

  return { group, hips, spine, head, eyes, armL, armR, legL, legR, racket, dumbbell, mug };
}
