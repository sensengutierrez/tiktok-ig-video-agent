import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentTask } from "../types";
import { CONVOS, CREW, lineFor, pick, placeCrew, type AgentId, type CrewMember, type Placement } from "./crew";

interface Bubble {
  text: string;
  until: number;
}

/**
 * Animated headquarters: each agent has a station, walks to it when its task starts,
 * chats with the crew, and plays tennis or works out when there's nothing to edit.
 * Chatter is canned Taglish lines, so it costs nothing to run.
 */
export function HQ({ tasks, active }: { tasks: AgentTask[]; active: boolean }) {
  const statusById = useMemo(() => {
    const m: Partial<Record<AgentId, AgentTask["status"]>> = {};
    for (const t of tasks) m[t.agent as AgentId] = t.status;
    return m;
  }, [tasks]);
  const places = useMemo(() => placeCrew(statusById, active), [statusById, active]);
  const placesRef = useRef(places);
  placesRef.current = places;

  const [bubbles, setBubbles] = useState<Partial<Record<AgentId, Bubble>>>({});
  const say = (id: AgentId, text: string, ms = 2600) =>
    setBubbles((b) => ({ ...b, [id]: { text, until: Date.now() + ms } }));

  // Someone says something every few seconds; sometimes two of them have a quick exchange.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tick = () => {
      const p = placesRef.current;
      const ids = CREW.map((c) => c.id);
      const speaker = pick(ids);
      const others = ids.filter((i) => i !== speaker);
      const busy = Object.values(p).some((x) => x.activity === "working");
      if (Math.random() < 0.35) {
        const [a, b] = pick(CONVOS[busy ? "busy" : "idle"]);
        const listener = pick(others);
        say(speaker, a);
        timers.push(setTimeout(() => say(listener, b), 1500));
      } else {
        say(speaker, lineFor(speaker, p[speaker].activity));
      }
    };
    tick();
    const iv = setInterval(tick, 3600);
    const sweep = setInterval(() => {
      const now = Date.now();
      setBubbles((b) => {
        const next: typeof b = {};
        for (const [k, v] of Object.entries(b)) if (v && v.until > now) next[k as AgentId] = v;
        return next;
      });
    }, 500);
    return () => {
      clearInterval(iv);
      clearInterval(sweep);
      timers.forEach(clearTimeout);
    };
  }, []);

  // When an agent starts working, it announces it.
  const prev = useRef(statusById);
  useEffect(() => {
    for (const c of CREW) {
      if (statusById[c.id] === "running" && prev.current[c.id] !== "running") say(c.id, lineFor(c.id, "working"), 3000);
    }
    prev.current = statusById;
  }, [statusById]);

  const tennisOn = Object.values(places).filter((p) => p.activity === "tennis").length === 2;
  const working = Object.values(places).filter((p) => p.activity === "working").length;

  return (
    <div className="hq">
      <svg viewBox="0 0 360 600" role="img" aria-label={`Agent HQ: ${working} agents working`}>
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1b1f3b" />
            <stop offset="1" stopColor="#3b2f63" />
          </linearGradient>
        </defs>

        {/* Sky + skyline */}
        <rect width="360" height="175" fill="url(#sky)" />
        <circle cx="318" cy="34" r="14" fill="#ffe8a3" opacity=".9" />
        {[20, 70, 130, 250, 300].map((x, i) => (
          <circle key={x} cx={x} cy={18 + (i % 3) * 14} r="1.2" fill="#fff" className="twinkle" style={{ animationDelay: `${i * 0.7}s` }} />
        ))}
        <path d="M0 110h22v-30h18v20h16v-40h20v50h14v-25h22v25h30v-18h16v18h24v-36h18v36h40v-22h20v22h30v-48h16v48h34v65H0z" fill="#262a4d" />

        {/* Rooftop */}
        <rect x="0" y="165" width="360" height="12" fill="#4a4e6e" />
        <text x="8" y="84" className="hq-label">ROOFTOP</text>
        {/* Tennis court */}
        <rect x="10" y="118" width="200" height="48" rx="3" fill="#2f9e6e" />
        <rect x="16" y="122" width="188" height="40" fill="none" stroke="#e9fff4" strokeWidth="1.2" opacity=".8" />
        <line x1="110" y1="112" x2="110" y2="166" stroke="#e9fff4" strokeWidth="2" />
        <line x1="110" y1="112" x2="110" y2="140" stroke="#cfd4ea" strokeWidth="1" strokeDasharray="2 2" />
        {tennisOn && <circle className="tennis-ball" r="3" fill="#e8ff47" />}
        {/* Gym */}
        <rect x="218" y="118" width="134" height="48" rx="3" fill="#3a3f63" />
        <rect x="226" y="124" width="22" height="4" rx="2" fill="#8f95b8" />
        <rect x="270" y="124" width="22" height="4" rx="2" fill="#8f95b8" />
        <rect x="314" y="124" width="22" height="4" rx="2" fill="#8f95b8" />
        <text x="285" y="100" className="hq-sign" textAnchor="middle">GYM</text>
        <text x="110" y="100" className="hq-sign" textAnchor="middle">COURT</text>

        {/* Building */}
        <rect x="0" y="177" width="360" height="423" fill="#20202c" />
        <rect x="0" y="177" width="360" height="26" fill="#2a2a3a" />
        <text x="180" y="194" className="hq-title" textAnchor="middle">AGENT HQ · STUDIO FLOOR</text>
        <rect x="0" y="352" width="360" height="4" fill="#2c2c3c" />
        <rect x="0" y="482" width="360" height="4" fill="#2c2c3c" />
        {CREW.map((c) => (
          <Station key={c.id} c={c} on={places[c.id].activity === "working"} />
        ))}

        {/* Lounge */}
        <text x="8" y="506" className="hq-label">LOUNGE</text>
        <rect x="14" y="520" width="34" height="46" rx="4" fill="#59607f" />
        <rect x="20" y="527" width="22" height="10" rx="2" fill="#20202c" />
        <circle cx="31" cy="550" r="4" fill="#c9773a" />
        <text x="31" y="582" className="hq-sign" textAnchor="middle">☕</text>
        <rect x="70" y="570" width="270" height="14" rx="7" fill="#323247" />

        {CREW.map((c) => (
          <Character key={c.id} c={c} p={places[c.id]} />
        ))}
        {CREW.map((c) => {
          const b = bubbles[c.id];
          return b ? <SpeechBubble key={c.id + b.until} p={places[c.id]} text={b.text} /> : null;
        })}
      </svg>
    </div>
  );
}

function Station({ c, on }: { c: CrewMember; on: boolean }) {
  const { x, y, label } = c.station;
  return (
    <g>
      {/* desk */}
      <rect x={x - 46} y={y + 30} width="92" height="8" rx="2" fill="#5b4636" />
      <rect x={x - 42} y={y + 38} width="5" height="22" fill="#4a392c" />
      <rect x={x + 37} y={y + 38} width="5" height="22" fill="#4a392c" />
      {/* monitor */}
      <rect x={x - 4} y={y - 2} width="44" height="30" rx="3" fill="#111" stroke={on ? c.color : "#3a3a4a"} strokeWidth="2" />
      <rect x={x} y={y + 2} width="36" height="22" rx="1" fill={on ? c.color : "#262636"} opacity={on ? 0.35 : 1} className={on ? "screen-on" : ""} />
      {on && (
        <>
          <rect x={x + 4} y={y + 7} width="20" height="2" fill="#fff" opacity=".8" className="screen-line" />
          <rect x={x + 4} y={y + 13} width="26" height="2" fill="#fff" opacity=".6" className="screen-line" style={{ animationDelay: ".3s" }} />
        </>
      )}
      <rect x={x + 16} y={y + 28} width="4" height="3" fill="#333" />
      {/* sign */}
      <rect x={x - 48} y={y - 46} width="96" height="16" rx="8" fill={on ? c.color : "#2e2e40"} />
      <text x={x} y={y - 35} className="hq-station" textAnchor="middle">
        {c.prop} {label}
      </text>
    </g>
  );
}

function Character({ c, p }: { c: CrewMember; p: Placement }) {
  return (
    <g className="crew" style={{ transform: `translate(${p.x}px, ${p.y}px)` }}>
      <g style={{ transform: `scaleX(${p.face})` }}>
      <g className={`pose ${p.activity}`}>
        <ellipse cx="0" cy="0" rx="10" ry="3" fill="#000" opacity=".3" />
        {/* legs */}
        <rect x="-6" y="-10" width="4" height="10" rx="2" fill="#2b2b3b" className="leg l" />
        <rect x="2" y="-10" width="4" height="10" rx="2" fill="#2b2b3b" className="leg r" />
        {/* body */}
        <rect x="-9" y="-26" width="18" height="18" rx="7" fill={c.color} />
        {/* arm + prop */}
        <g className="arm">
          <rect x="6" y="-23" width="4" height="12" rx="2" fill={c.color} />
          {p.activity === "tennis" && <ellipse cx="12" cy="-28" rx="4" ry="5" fill="none" stroke="#ddd" strokeWidth="1.5" />}
          {p.activity === "workout" && <rect x="3" y="-34" width="14" height="3" rx="1.5" fill="#bbb" />}
          {(p.activity === "coffee" || p.activity === "done") && <rect x="8" y="-17" width="5" height="6" rx="1" fill="#fff" />}
        </g>
        {/* head */}
        <circle cx="0" cy="-34" r="9" fill="#f1c7a3" />
        <path d={`M-9 -36 a9 9 0 0 1 18 0 q-9 -4 -18 0z`} fill="#2b2b3b" />
        <circle cx="3" cy="-34" r="1.3" fill="#222" className="eye" />
        <circle cx="-2" cy="-34" r="1.3" fill="#222" className="eye" />
        <path d="M-1 -30 q2 1.5 4 0" stroke="#222" strokeWidth="1" fill="none" />
      </g>
      </g>
      <text y="12" className="hq-name" textAnchor="middle">{c.name}</text>
    </g>
  );
}

function SpeechBubble({ p, text }: { p: Placement; text: string }) {
  const w = Math.min(170, text.length * 5.1 + 14);
  const x = Math.max(4, Math.min(356 - w, p.x - w / 2));
  const y = p.y - 66;
  const tail = Math.max(x + 8, Math.min(x + w - 8, p.x));
  return (
    <g className="bubble">
      <rect x={x} y={y} width={w} height="18" rx="9" fill="#fff" />
      <path d={`M${tail - 4} ${y + 17} L${tail} ${y + 24} L${tail + 4} ${y + 17}z`} fill="#fff" />
      <text x={x + w / 2} y={y + 12.5} textAnchor="middle" className="hq-bubble">{text}</text>
    </g>
  );
}
