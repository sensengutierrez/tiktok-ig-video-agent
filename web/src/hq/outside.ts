import * as THREE from "three";

/**
 * Around the office: grass, trees and an L-shaped highway with cars driving by.
 * Trees are instanced (two draw calls for all of them) so this stays light on phones.
 */
export interface Car {
  mesh: THREE.Group;
  axis: "x" | "z";
  dir: 1 | -1;
  speed: number;
}

export interface Outside {
  root: THREE.Group;
  cars: Car[];
  update: (dt: number) => void;
}

/** Highway along the front (z = ROAD_Z) and the right side (x = ROAD_X). */
export const ROAD_Z = 13;
export const ROAD_X = 17.5;
const ROAD_W = 4.4;
const LIMIT = 60;

const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });

// Simple seeded random so the trees are in the same place every time.
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function buildCar(color: string): THREE.Group {
  const car = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.95), mat(color, { roughness: 0.4, metalness: 0.2 }));
  body.position.y = 0.42;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.85), mat("#cfe6ff", { roughness: 0.2, metalness: 0.3 }));
  cabin.position.set(-0.1, 0.86, 0);
  car.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 12).rotateX(Math.PI / 2);
  const wheelMat = mat("#151515");
  for (const [x, z] of [[0.6, 0.48], [-0.6, 0.48], [0.6, -0.48], [-0.6, -0.48]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(x, 0.2, z);
    car.add(w);
  }
  const lights = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.7), mat("#fff6c2", { emissive: new THREE.Color("#fff3a0"), emissiveIntensity: 0.8 }));
  lights.position.set(0.96, 0.45, 0);
  car.add(lights);
  return car;
}

export function buildOutside(): Outside {
  const root = new THREE.Group();
  const groundY = -0.6;

  const grass = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), mat("#5f9e58"));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = groundY - 0.01;
  grass.receiveShadow = true;
  root.add(grass);

  // Footpath around the building
  const path = new THREE.Mesh(new THREE.BoxGeometry(28, 0.04, 20.6), mat("#c9c2b4"));
  path.position.set(0, groundY, 0);
  path.receiveShadow = true;
  root.add(path);

  // Roads with sidewalks and dashed center lines
  const roadMat = mat("#3a3d45");
  const lineMat = new THREE.MeshBasicMaterial({ color: "#f5d76e" });
  const curbMat = mat("#a9a69e");
  const roadAlongX = new THREE.Mesh(new THREE.BoxGeometry(LIMIT * 2, 0.04, ROAD_W), roadMat);
  roadAlongX.position.set(0, groundY + 0.01, ROAD_Z);
  const roadAlongZ = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W, 0.045, LIMIT * 2), roadMat);
  roadAlongZ.position.set(ROAD_X, groundY + 0.012, 0);
  root.add(roadAlongX, roadAlongZ);
  for (const s of [-1, 1]) {
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(LIMIT * 2, 0.12, 0.35), curbMat);
    c1.position.set(0, groundY + 0.04, ROAD_Z + s * (ROAD_W / 2 + 0.17));
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, LIMIT * 2), curbMat);
    c2.position.set(ROAD_X + s * (ROAD_W / 2 + 0.17), groundY + 0.04, 0);
    root.add(c1, c2);
  }
  const dash = new THREE.PlaneGeometry(1.4, 0.12).rotateX(-Math.PI / 2);
  const dashes = new THREE.InstancedMesh(dash, lineMat, 140);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let x = -LIMIT; x < LIMIT; x += 3) {
    if (Math.abs(x - ROAD_X) < ROAD_W) continue;
    m.makeTranslation(x, groundY + 0.04, ROAD_Z);
    dashes.setMatrixAt(n++, m);
  }
  const rot = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  for (let z = -LIMIT; z < LIMIT; z += 3) {
    if (Math.abs(z - ROAD_Z) < ROAD_W) continue;
    m.makeTranslation(ROAD_X, groundY + 0.045, z).multiply(rot);
    dashes.setMatrixAt(n++, m);
  }
  dashes.count = n;
  root.add(dashes);

  // Trees: everywhere outside the building, away from the roads.
  const rand = rng(7);
  const spots: [number, number, number][] = [];
  const nearRoad = (x: number, z: number) => Math.abs(z - ROAD_Z) < ROAD_W / 2 + 1 || Math.abs(x - ROAD_X) < ROAD_W / 2 + 1;
  const onPlot = (x: number, z: number) => Math.abs(x) < 14.6 && Math.abs(z) < 10.8;
  while (spots.length < 70) {
    const x = (rand() - 0.5) * 70;
    const z = (rand() - 0.5) * 60;
    if (onPlot(x, z) || nearRoad(x, z)) continue;
    if (spots.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 4)) continue;
    spots.push([x, z, 0.8 + rand() * 0.6]);
  }
  // A neat row of trees between the building and the highway.
  for (let x = -13; x <= 13; x += 3.2) spots.push([x, ROAD_Z - 3.2, 0.75]);
  for (let z = -9; z <= 9; z += 3.2) spots.push([ROAD_X - 3.3, z, 0.75]);

  const trunkGeo = new THREE.CylinderGeometry(0.13, 0.18, 1.2, 6);
  const crownGeo = new THREE.IcosahedronGeometry(0.95, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat("#7a5233"), spots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, mat("#2f8a4a", { flatShading: true }), spots.length);
  const greens = ["#2f8a4a", "#3d9a52", "#267a40", "#4aa35a"].map((c) => new THREE.Color(c));
  spots.forEach(([x, z, s], i) => {
    m.compose(new THREE.Vector3(x, groundY + 0.6 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    m.compose(
      new THREE.Vector3(x, groundY + 1.65 * s, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i, 0)),
      new THREE.Vector3(s, s * 1.15, s),
    );
    crowns.setMatrixAt(i, m);
    crowns.setColorAt(i, greens[i % greens.length]);
  });
  trunks.castShadow = crowns.castShadow = true;
  root.add(trunks, crowns);

  // Cars: two lanes each way on both roads.
  const colors = ["#e63946", "#f1faee", "#ffb703", "#219ebc", "#8ecae6", "#2a9d8f", "#6d597a", "#fb8500"];
  const cars: Car[] = [];
  const lanes: { axis: "x" | "z"; dir: 1 | -1; off: number }[] = [
    { axis: "x", dir: 1, off: ROAD_Z + 1.05 },
    { axis: "x", dir: -1, off: ROAD_Z - 1.05 },
    { axis: "z", dir: 1, off: ROAD_X - 1.05 },
    { axis: "z", dir: -1, off: ROAD_X + 1.05 },
  ];
  lanes.forEach((lane, li) => {
    for (let k = 0; k < 3; k++) {
      const mesh = buildCar(colors[(li * 3 + k) % colors.length]);
      const along = -LIMIT + ((k + li * 0.37) / 3) * LIMIT * 2;
      if (lane.axis === "x") {
        mesh.position.set(along, groundY + 0.02, lane.off);
        mesh.rotation.y = lane.dir === 1 ? 0 : Math.PI;
      } else {
        mesh.position.set(lane.off, groundY + 0.02, along);
        mesh.rotation.y = lane.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      }
      root.add(mesh);
      cars.push({ mesh, axis: lane.axis, dir: lane.dir, speed: 5 + ((li + k) % 3) * 1.5 });
    }
  });

  const update = (dt: number) => {
    for (const c of cars) {
      const p = c.mesh.position;
      if (c.axis === "x") {
        p.x += c.dir * c.speed * dt;
        if (p.x > LIMIT) p.x = -LIMIT;
        if (p.x < -LIMIT) p.x = LIMIT;
      } else {
        p.z += c.dir * c.speed * dt;
        if (p.z > LIMIT) p.z = -LIMIT;
        if (p.z < -LIMIT) p.z = LIMIT;
      }
    }
  };

  return { root, cars, update };
}
