import * as THREE from "three";
import { CREW, type AgentId, type SlotKind } from "./crew";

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
  gym: [
    { pos: new THREE.Vector3(4.6, 0, 4.4), look: new THREE.Vector3(8, 0, 9) },
    { pos: new THREE.Vector3(7.1, 0, 4.4), look: new THREE.Vector3(8, 0, 9) },
    { pos: new THREE.Vector3(9.6, 0, 4.4), look: new THREE.Vector3(8, 0, 9) },
  ],
  lounge: [
    [-8, 5.4], [-6.8, 5], [-5.2, 5], [-4, 5.4], [-7.4, 6.9], [-4.6, 6.9],
  ].map(([x, z]) => ({ pos: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(-6, 0, 6) })),
};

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
  /** Monitor screens per agent, lit while that agent works. */
  screens: Record<AgentId, THREE.MeshStandardMaterial>;
  ball: THREE.Mesh;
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
  // Big screen on the back wall showing the HQ logo color
  box(3.4, 1.4, 0.08, "#16162a", -6, 1.7, -7.95, root);

  // Studio zone rug
  box(11.4, 0.02, 7.8, "#c7b79c", -6, 0.04, -3.4, root);
  floorLabel("STUDIO", "#3b3f58", -6, 0.9, 3.2, root);

  // Desks
  const screens = {} as Record<AgentId, THREE.MeshStandardMaterial>;
  CREW.forEach((c, i) => {
    const d = DESKS[i];
    box(2.4, 0.1, 1.1, "#8a6a4f", d.x, 0.78, d.z, root);
    for (const [dx, dz] of [[-1.1, -0.45], [1.1, -0.45], [-1.1, 0.45], [1.1, 0.45]]) box(0.08, 0.76, 0.08, "#5c4636", d.x + dx, 0.38, d.z + dz, root);
    box(1.0, 0.62, 0.08, "#15151c", d.x, 1.2, d.z - 0.3, root);
    box(0.08, 0.3, 0.08, "#15151c", d.x, 0.95, d.z - 0.32, root);
    const screen = mat("#23233a", { emissive: new THREE.Color(c.color), emissiveIntensity: 0 });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.52), screen);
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

  // Gym (front right)
  box(9.6, 0.04, 5.2, "#2c2f3d", 6.9, 0.04, 4.8, root);
  for (const x of [4.6, 7.1, 9.6]) box(1.6, 0.03, 1.0, "#ff6b6b", x, 0.08, 4.4, root); // mats
  box(3.2, 0.9, 0.5, "#4a4f66", 6.9, 0.45, 7.0, root); // dumbbell rack
  for (let i = 0; i < 5; i++) box(0.4, 0.14, 0.14, "#9aa0b8", 5.7 + i * 0.6, 0.97, 7.0, root);
  box(1.0, 0.25, 2.0, "#1b1d27", 11.0, 0.15, 3.0, root); // treadmill
  box(1.0, 1.1, 0.12, "#1b1d27", 11.0, 0.7, 2.0, root);
  floorLabel("💪 GYM", "#c44d4d", 6.9, 2.5, 2.2, root);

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

  return { root, screens, ball };
}

export interface CharacterRig {
  group: THREE.Group;
  body: THREE.Group;
  armR: THREE.Group;
  armL: THREE.Group;
  racket: THREE.Object3D;
  dumbbell: THREE.Object3D;
  mug: THREE.Object3D;
}

export function buildCharacter(color: string): CharacterRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const shirt = mat(color);
  const skin = mat("#f1c7a3");
  const dark = mat("#2b2b3b");

  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 4, 8), dark);
  legs.position.y = 0.35;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.35, 4, 10), shirt);
  torso.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), skin);
  head.position.y = 1.43;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), dark);
  hair.position.y = 1.47;
  hair.rotation.x = -0.25;
  const eyeGeo = new THREE.SphereGeometry(0.04, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, dark);
  eyeL.position.set(-0.1, 1.45, 0.27);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  for (const m of [legs, torso, head, hair]) m.castShadow = true;
  body.add(legs, torso, head, hair, eyeL, eyeR);

  const arm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.36 * side, 1.05, 0);
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.32, 4, 6), shirt);
    a.position.y = -0.22;
    a.castShadow = true;
    pivot.add(a);
    body.add(pivot);
    return pivot;
  };
  const armR = arm(1);
  const armL = arm(-1);

  const racket = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), mat("#e9e9e9"));
  frame.position.y = -0.62;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.25), mat("#333"));
  handle.position.y = -0.42;
  racket.add(frame, handle);
  armR.add(racket);

  const dumbbell = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4), mat("#bbb"));
  bar.rotation.z = Math.PI / 2;
  const w1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), mat("#444"));
  w1.rotation.z = Math.PI / 2;
  w1.position.x = 0.18;
  const w2 = w1.clone();
  w2.position.x = -0.18;
  dumbbell.add(bar, w1, w2);
  dumbbell.position.y = -0.45;
  armR.add(dumbbell);

  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.14, 10), mat("#ffffff"));
  mug.position.set(0, -0.45, 0.06);
  armR.add(mug);

  return { group, body, armR, armL, racket, dumbbell, mug };
}
