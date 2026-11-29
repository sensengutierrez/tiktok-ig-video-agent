import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { AgentTask } from "../types";
import { ACTIVITY_LABEL, CONVOS, CREW, lineFor, pick, placeCrew, type AgentId, type Placement } from "./crew";
import { buildCharacter, buildOffice, SLOTS, type CharacterRig } from "./office";

type View = "3d" | "top";
const ISO = new THREE.Vector3(16, 18, 18);
// On a tall phone screen, look along the office's long side so it fills the screen.
const ISO_PORTRAIT = new THREE.Vector3(22, 22, 6);
const isoFor = (el: HTMLElement) => (el.clientWidth / Math.max(1, el.clientHeight) < 0.8 ? ISO_PORTRAIT : ISO);
const TOP = new THREE.Vector3(0, 30, 0.01);

interface Agent {
  rig: CharacterRig;
  pos: THREE.Vector3;
  heading: number;
  phase: number;
}

/**
 * 3D agent headquarters. Each agent walks to its desk when its task runs, chats with the crew,
 * and plays tennis, works out or has coffee when there's nothing to edit.
 * Everything runs in the browser; chatter is canned lines, so it costs no tokens.
 */
export interface HQProps {
  tasks: AgentTask[];
  active: boolean;
  /** Fill the parent edge to edge, with the agent panel floating over the scene. */
  full?: boolean;
  /** When false the render loop pauses (e.g. another tab is open). */
  visible?: boolean;
}

export function HQ3D({ tasks, active, full = false, visible = true }: HQProps) {
  const statusById = useMemo(() => {
    const m: Partial<Record<AgentId, AgentTask["status"]>> = {};
    for (const t of tasks) m[t.agent as AgentId] = t.status;
    return m;
  }, [tasks]);
  const places = useMemo(() => placeCrew(statusById, active), [statusById, active]);
  const placesRef = useRef(places);
  placesRef.current = places;

  const mount = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<Partial<Record<AgentId, HTMLDivElement | null>>>({});
  const viewRef = useRef<(v: View) => void>(() => {});
  const zoomRef = useRef<(f: number) => void>(() => {});
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [view, setView] = useState<View>("3d");
  const [bubbles, setBubbles] = useState<Partial<Record<AgentId, { text: string; until: number }>>>({});
  const say = (id: AgentId, text: string, ms = 2800) =>
    setBubbles((b) => ({ ...b, [id]: { text, until: Date.now() + ms } }));

  // ---- Three.js scene (built once) ----
  useEffect(() => {
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.copy(isoFor(el));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.2;
    // No wheel/pinch zoom: scrolling the page used to resize the office. Zoom is on the +/- buttons.
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.target.set(0, 0, 0);

    scene.add(new THREE.HemisphereLight("#ffffff", "#5a5f80", 1.6));
    const sun = new THREE.DirectionalLight("#fff4e0", 2.2);
    sun.position.set(10, 20, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12 });
    scene.add(sun);

    const office = buildOffice();
    scene.add(office.root);

    const agents = {} as Record<AgentId, Agent>;
    CREW.forEach((c, i) => {
      const rig = buildCharacter(c.color);
      const p = placesRef.current[c.id];
      const slot = SLOTS[p.slot][p.index % SLOTS[p.slot].length];
      rig.group.position.copy(slot.pos);
      scene.add(rig.group);
      agents[c.id] = { rig, pos: slot.pos.clone(), heading: 0, phase: i * 1.3 };
    });

    // Fit the whole office into the stage, the same way every time:
    // measure the office's corners from the camera's angle and size the view to them.
    const corners: THREE.Vector3[] = [];
    for (const x of [-12.3, 12.3]) for (const y of [-0.6, 2.6]) for (const z of [-8.3, 8.3]) corners.push(new THREE.Vector3(x, y, z));
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    let size = { w: 0, h: 0 };
    const fit = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      if (w !== size.w || h !== size.h) renderer.setSize(w, h);
      size = { w, h };
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, fwd);
      let halfW = 0;
      let halfH = 0;
      for (const c of corners) {
        const d = c.clone().sub(controls.target);
        halfW = Math.max(halfW, Math.abs(d.dot(right)));
        halfH = Math.max(halfH, Math.abs(d.dot(up)));
      }
      halfW *= 1.04;
      halfH *= 1.04;
      const aspect = w / h;
      if (halfW / halfH > aspect) halfH = halfW / aspect;
      else halfW = halfH * aspect;
      Object.assign(camera, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
      camera.updateProjectionMatrix();
    };
    // Only refit when the stage really changes size (not when a phone's address bar slides).
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - size.w) > 1 || Math.abs(el.clientHeight - size.h) > 40) fit();
      else renderer.setSize(el.clientWidth, el.clientHeight);
    });
    ro.observe(el);
    fit();

    viewRef.current = (v: View) => {
      camera.position.copy(v === "top" ? TOP : isoFor(el));
      camera.zoom = 1;
      controls.target.set(0, 0, 0);
      controls.update();
      fit();
    };
    zoomRef.current = (f: number) => {
      camera.zoom = Math.min(3, Math.max(1, camera.zoom * f));
      camera.updateProjectionMatrix();
    };

    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();
    let raf = 0;

    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!visibleRef.current || document.hidden) {
        clock.getDelta();
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const p = placesRef.current;
      const tennis: Agent[] = [];

      for (const c of CREW) {
        const a = agents[c.id];
        const pl: Placement = p[c.id];
        const slot = SLOTS[pl.slot][pl.index % SLOTS[pl.slot].length];
        const { rig } = a;
        const toTarget = tmp.copy(slot.pos).sub(a.pos);
        const dist = toTarget.length();
        const walking = dist > 0.05;

        let face: number;
        if (walking) {
          a.pos.addScaledVector(toTarget.normalize(), Math.min(dist, 3.2 * dt));
          face = Math.atan2(toTarget.x, toTarget.z);
        } else {
          a.pos.copy(slot.pos);
          face = Math.atan2(slot.look.x - a.pos.x, slot.look.z - a.pos.z);
        }
        // Turn smoothly toward where they're going or looking.
        let diff = face - a.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.heading += diff * Math.min(1, dt * 8);
        rig.group.position.copy(a.pos);
        rig.group.rotation.y = a.heading;

        rig.racket.visible = !walking && pl.activity === "tennis";
        rig.dumbbell.visible = !walking && pl.activity === "workout";
        rig.mug.visible = !walking && (pl.activity === "coffee" || pl.activity === "done");
        rig.body.position.y = 0;
        rig.body.scale.y = 1;
        rig.body.rotation.z = 0;
        rig.armR.rotation.set(0, 0, 0);
        rig.armL.rotation.set(0, 0, 0);
        const ph = t * 1 + a.phase;

        if (walking) {
          rig.body.position.y = Math.abs(Math.sin(ph * 12)) * 0.08;
          rig.armR.rotation.x = Math.sin(ph * 12) * 0.6;
          rig.armL.rotation.x = -Math.sin(ph * 12) * 0.6;
        } else if (pl.activity === "working") {
          rig.body.position.y = Math.abs(Math.sin(ph * 6)) * 0.03;
          rig.armR.rotation.x = -1.1 + Math.sin(ph * 22) * 0.15;
          rig.armL.rotation.x = -1.1 + Math.cos(ph * 22) * 0.15;
        } else if (pl.activity === "waiting") {
          rig.body.rotation.z = Math.sin(ph * 1.5) * 0.05;
        } else if (pl.activity === "tennis") {
          tennis.push(a);
        } else if (pl.activity === "workout") {
          const s = (Math.sin(ph * 4) + 1) / 2;
          rig.body.position.y = -s * 0.18;
          rig.body.scale.y = 1 - s * 0.06;
          rig.armR.rotation.x = -s * 2.4;
          rig.armL.rotation.x = -s * 2.4;
        } else {
          rig.body.rotation.z = Math.sin(ph * 1.2) * 0.04;
          const sip = Math.max(0, Math.sin(ph * 0.9)) > 0.85;
          rig.armR.rotation.x = sip ? -1.9 : -0.5;
        }

        office.screens[c.id].emissiveIntensity = pl.activity === "working" && !walking ? 0.9 + Math.sin(t * 8) * 0.15 : 0;
      }

      // Tennis rally: ball flies between the two players, each swings when it arrives.
      const rally = tennis.length === 2 && tennis.every((a) => a.pos.distanceTo(tennis[0] === a ? SLOTS.tennis[0].pos : SLOTS.tennis[1].pos) < 0.1);
      office.ball.visible = rally;
      if (rally) {
        const period = 1.6;
        const k = (t % period) / period;
        const going = k < 0.5;
        const u = going ? k * 2 : (k - 0.5) * 2;
        const [from, to] = going ? [tennis[0], tennis[1]] : [tennis[1], tennis[0]];
        office.ball.position.lerpVectors(from.pos, to.pos, u);
        office.ball.position.y = 0.9 + Math.sin(u * Math.PI) * 1.6;
        for (const a of tennis) {
          const hitter = (a === from && u < 0.15) || (a === to && u > 0.85);
          a.rig.armR.rotation.x = hitter ? -1.6 : -0.4;
          a.rig.body.position.y = Math.abs(Math.sin(t * 5 + a.phase)) * 0.06;
          a.rig.group.position.z = a.pos.z + Math.sin(t * 2 + a.phase) * 0.6;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Name tags and speech bubbles follow each agent's head.
      const w = el.clientWidth;
      const h = el.clientHeight;
      for (const c of CREW) {
        const tag = tagRefs.current[c.id];
        if (!tag) continue;
        tmp.copy(agents[c.id].rig.group.position).setY(2.05).project(camera);
        tag.style.transform = `translate(-50%, -100%) translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
      }
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material & { map?: THREE.Texture };
          m.map?.dispose();
          m.dispose();
        }
      });
      renderer.domElement.remove();
    };
  }, []);

  // ---- Chatter: someone says something every few seconds ----
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tick = () => {
      const p = placesRef.current;
      const ids = CREW.map((c) => c.id);
      const speaker = pick(ids);
      const busy = Object.values(p).some((x) => x.activity === "working");
      if (Math.random() < 0.35) {
        const [a, b] = pick(CONVOS[busy ? "busy" : "idle"]);
        const listener = pick(ids.filter((i) => i !== speaker));
        say(speaker, a);
        timers.push(setTimeout(() => say(listener, b), 1600));
      } else {
        say(speaker, lineFor(speaker, p[speaker].activity));
      }
    };
    tick();
    const iv = setInterval(tick, 3400);
    const sweep = setInterval(() => {
      const now = Date.now();
      setBubbles((b) => Object.fromEntries(Object.entries(b).filter(([, v]) => v && v.until > now)));
    }, 500);
    return () => {
      clearInterval(iv);
      clearInterval(sweep);
      timers.forEach(clearTimeout);
    };
  }, []);

  // An agent announces it when its task starts.
  const prev = useRef(statusById);
  useEffect(() => {
    for (const c of CREW) {
      if (statusById[c.id] === "running" && prev.current[c.id] !== "running") say(c.id, lineFor(c.id, "working"), 3200);
    }
    prev.current = statusById;
  }, [statusById]);

  const pickView = (v: View) => {
    setView(v);
    viewRef.current(v);
  };

  return (
    <div className={`hq3d${full ? " full" : ""}`}>
      <div className="hq3d-stage" ref={mount}>
        <div className="hq3d-views">
          <button className={view === "3d" ? "on" : ""} onClick={() => pickView("3d")}>3D</button>
          <button className={view === "top" ? "on" : ""} onClick={() => pickView("top")}>Top</button>
          <button onClick={() => pickView(view)} aria-label="Reset view">↺</button>
          <button onClick={() => zoomRef.current(1.25)} aria-label="Zoom in">＋</button>
          <button onClick={() => zoomRef.current(0.8)} aria-label="Zoom out">－</button>
        </div>
        {CREW.map((c) => {
          const b = bubbles[c.id];
          return (
            <div key={c.id} className="hq3d-tag" ref={(n) => { tagRefs.current[c.id] = n; }}>
              {b && <div className="hq3d-bubble" key={b.until}>{b.text}</div>}
              <div className="hq3d-name" style={{ background: c.color }}>{c.name}</div>
            </div>
          );
        })}
      </div>
      <aside className="hq3d-panel">
        {CREW.map((c) => {
          const p = places[c.id];
          return (
            <div key={c.id} className={`hq3d-agent ${p.activity}`}>
              <span className="dot" style={{ background: c.color }}>{c.prop}</span>
              <div>
                <strong>{c.name}</strong> <small>{c.role}</small>
                <small className="act">{ACTIVITY_LABEL[p.activity]}</small>
              </div>
            </div>
          );
        })}
      </aside>
    </div>
  );
}
