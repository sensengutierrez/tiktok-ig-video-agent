import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { AgentTask } from "../types";
import { ACTIVITY_LABEL, CONVOS, CREW, langOf, lineFor, pick, placeCrew, type AgentId, type Placement } from "./crew";
import { animate } from "./animate";
import { buildCharacter, buildOffice, route, SLOTS, type CharacterRig } from "./office";
import { buildOutside } from "./outside";
import { hqSound } from "./sound";
import { speak, stopSpeaking } from "./voice";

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
  stride: number;
  /** Waypoints still to walk through (e.g. via the gym door). */
  path: THREE.Vector3[];
  slotKey: string;
  nextKey: number;
  rep: number;
  swung?: boolean;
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
  const say = (id: AgentId, text: string, ms = 3600) => {
    setBubbles((b) => ({ ...b, [id]: { text, until: Date.now() + ms } }));
    const i = CREW.findIndex((c) => c.id === id);
    const c = CREW[i];
    if (visibleRef.current && !document.hidden && hqSound.enabled) speak(text, c.lang, c.pitch, c.rate, i);
  };
  const soundOn = useSyncExternalStore(
    (l) => hqSound.subscribe(l),
    () => hqSound.enabled,
  );
  useEffect(() => {
    hqSound.setActive(visible);
    if (!visible) stopSpeaking();
  }, [visible]);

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
    const outside = buildOutside();
    scene.add(outside.root);

    const agents = {} as Record<AgentId, Agent>;
    CREW.forEach((c, i) => {
      const rig = buildCharacter(c.color, i);
      const p = placesRef.current[c.id];
      const slot = SLOTS[p.slot][p.index % SLOTS[p.slot].length];
      rig.group.position.copy(slot.pos);
      scene.add(rig.group);
      agents[c.id] = {
        rig, pos: slot.pos.clone(), heading: 0, phase: i * 1.3, stride: 0,
        path: [], slotKey: `${p.slot}:${p.index}`, nextKey: 0, rep: 0,
      };
    });

    // Fit the whole office into the stage, the same way every time:
    // measure the office's corners from the camera's angle and size the view to them.
    // The office plus a little of the trees and highway on the near sides.
    const cornersFor = (portrait: boolean) => {
      const out: THREE.Vector3[] = [];
      const xs = portrait ? [-12.5, 13.8] : [-12.8, 14.5];
      const zs = portrait ? [-8.5, 10] : [-8.8, 11.2];
      for (const x of xs) for (const y of [-0.6, 2.6]) for (const z of zs) out.push(new THREE.Vector3(x, y, z));
      return out;
    };
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    let size = { w: 0, h: 0 };
    /** Space covered by the floating agent panel and the buttons, so the office isn't hidden under them. */
    const reserved = () => {
      const panel = full ? (el.parentElement?.querySelector(".hq3d-panel") as HTMLElement | null) : null;
      if (!panel) return { top: 0, right: 0, bottom: 0 };
      const column = getComputedStyle(panel).flexDirection === "column";
      return {
        top: 48,
        right: column ? panel.offsetWidth + 6 : 0,
        bottom: column ? 0 : panel.offsetHeight,
      };
    };
    const fit = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      if (w !== size.w || h !== size.h) renderer.setSize(w, h);
      size = { w, h };
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, fwd);
      let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity;
      for (const c of cornersFor(w / h < 0.8)) {
        const d = c.clone().sub(controls.target);
        const r = d.dot(right);
        const u = d.dot(up);
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minU = Math.min(minU, u);
        maxU = Math.max(maxU, u);
      }
      const res = reserved();
      const availW = Math.max(100, w - res.right);
      const availH = Math.max(100, h - res.top - res.bottom);
      const scale = Math.max((maxR - minR) / availW, (maxU - minU) / availH) * 1.03;
      // Center the office in the free area of the screen.
      const left = (minR + maxR) / 2 - (availW / 2) * scale;
      const top = (minU + maxU) / 2 + (res.top + availH / 2) * scale;
      Object.assign(camera, { left, right: left + w * scale, top, bottom: top - h * scale });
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

      // Tennis players who are both on court rally.
      const onCourt = CREW.filter((c) => {
        const pl = p[c.id];
        return pl.activity === "tennis" && agents[c.id].pos.distanceTo(SLOTS.tennis[pl.index % 2].pos) < 0.1;
      }).map((c) => agents[c.id]);
      const rally = onCourt.length === 2;
      const period = 1.8;
      const k = (t % period) / period;
      const going = k < 0.5;
      const u = going ? k * 2 : (k - 0.5) * 2;
      const [from, to] = going ? [onCourt[0], onCourt[1]] : [onCourt[1], onCourt[0]];
      office.ball.visible = rally;
      if (rally) {
        office.ball.position.lerpVectors(from.rig.group.position, to.rig.group.position, u);
        office.ball.position.y = 0.9 + Math.sin(u * Math.PI) * 1.6;
      }

      let gymBusy = false;
      for (const c of CREW) {
        const a = agents[c.id];
        const pl: Placement = p[c.id];
        const slot = SLOTS[pl.slot][pl.index % SLOTS[pl.slot].length];
        const { rig } = a;
        const key = `${pl.slot}:${pl.index}`;
        if (key !== a.slotKey) {
          a.slotKey = key;
          a.path = route(a.pos, slot.pos);
        }
        // Reached a waypoint: head for the next one.
        while (a.path.length > 1 && a.pos.distanceTo(a.path[0]) < 0.1) a.path.shift();
        const goal = a.path[0] ?? slot.pos;
        const toTarget = tmp.copy(goal).sub(a.pos);
        const dist = toTarget.length();
        const walking = dist > 0.05 || a.path.length > 1;

        let face: number;
        if (walking) {
          const step = Math.min(dist, 2.2 * dt);
          a.pos.addScaledVector(toTarget.normalize(), step);
          // One full stride (two steps) every ~1.3 m keeps the feet from sliding.
          a.stride += (step / 0.65) * Math.PI;
          face = Math.atan2(toTarget.x, toTarget.z);
        } else {
          a.pos.copy(goal);
          if (a.path.length <= 1) a.pos.copy(slot.pos);
          face = Math.atan2(slot.look.x - a.pos.x, slot.look.z - a.pos.z);
        }
        // Turn smoothly toward where they're going or looking.
        let diff = face - a.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        a.heading += diff * Math.min(1, dt * 6);
        rig.group.position.copy(a.pos);
        rig.group.rotation.y = a.heading;

        const playing = rally && onCourt.includes(a);
        const swing = playing && ((a === from && u < 0.15) || (a === to && u > 0.85));
        // Shuffle sideways to meet the ball.
        if (playing) rig.group.position.z = a.pos.z + Math.sin(t * 1.7 + a.phase) * 0.6;
        animate(rig, {
          activity: pl.activity,
          walking,
          stride: a.stride,
          t,
          seed: a.phase,
          swing,
        });

        // Sounds that go with what they're doing.
        if (!walking && pl.activity === "working" && t > a.nextKey) {
          hqSound.key(0.6);
          a.nextKey = t + 0.07 + Math.random() * 0.22;
        }
        if (!walking && pl.activity === "workout") {
          const rep = Math.floor((t * 2.6 + a.phase) / (Math.PI * 2));
          if (rep !== a.rep) hqSound.thump(0.6);
          a.rep = rep;
          gymBusy = true;
        }
        if (swing && !a.swung) hqSound.hit();
        a.swung = swing;

        office.screens[c.id].emissiveIntensity = pl.activity === "working" && !walking ? 0.9 + Math.sin(t * 8) * 0.15 : 0;
      }

      // Gym TV plays while someone works out; the speakers pump to the beat.
      office.tv.draw(t, gymBusy);
      const pump = hqSound.beat(gymBusy);
      for (const sp of office.speakers) sp.scale.setScalar(1 + pump * 0.04);
      outside.update(dt);

      controls.update();
      renderer.render(scene, camera);

      // Name tags and speech bubbles follow each agent's head.
      const w = el.clientWidth;
      const h = el.clientHeight;
      // Project each head, then nudge tags up so names never sit on top of each other.
      const spots = CREW.map((c) => {
        tmp.copy(agents[c.id].rig.group.position).setY(2.05).project(camera);
        return { id: c.id, x: ((tmp.x + 1) / 2) * w, y: ((1 - tmp.y) / 2) * h };
      }).sort((a, b) => b.y - a.y);
      const placed: { x: number; y: number }[] = [];
      for (const sp of spots) {
        for (let guard = 0; guard < 6; guard++) {
          const hit = placed.find((q) => Math.abs(q.x - sp.x) < 58 && Math.abs(q.y - sp.y) < 19);
          if (!hit) break;
          sp.y = hit.y - 19;
        }
        placed.push(sp);
        const tag = tagRefs.current[sp.id];
        if (tag) tag.style.transform = `translate(-50%, -100%) translate(${sp.x}px, ${sp.y}px)`;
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
        say(speaker, a[langOf(speaker)]);
        timers.push(setTimeout(() => say(listener, b[langOf(listener)]), 2800));
      } else {
        say(speaker, lineFor(speaker, p[speaker].activity));
      }
    };
    tick();
    const iv = setInterval(tick, 5200);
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
          <button onClick={() => hqSound.toggle()} aria-label={soundOn ? "Mute" : "Sound on"} className={soundOn ? "" : "off"}>
            {soundOn ? "🔊" : "🔇"}
          </button>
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
