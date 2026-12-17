// The top of the page: a walk of the benchmark plays behind the name and the title, and what the benchmark asks along
// it comes up as it goes: the step of the plan under way, and each question as the walk reaches the moment it was
// asked at. The walks and their questions: walks.json; who wrote the paper and where to get it: site.config.json.
import { useEffect, useRef, useState } from "react";
import { QUESTION, QUESTIONS, SUPP, TASK, asset, config, site } from "../lib/data";
import type { QuestionId } from "../lib/types";
import { MOMENTS, WALKS, clock, frameOf, metresAt, stepAt, walkSeconds, type Moment } from "../lib/walks";
import "./landing.css";

const ICONS: Record<string, string> = {
  paper: "M5 2.5h6l3 3v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Z M10.5 2.5v3.5H14 M7 9.5h5 M7 12.5h5",
  supplement: "M3.5 6.5 9 3.5l5.5 3L9 9.5Z M3.5 9.5 9 12.5l5.5-3 M3.5 12.5 9 15.5l5.5-3",
  code: "M6.5 5.5 3 9l3.5 3.5 M11.5 5.5 15 9l-3.5 3.5 M10 4l-2 10",
  data: "M3.5 5a5.5 2.2 0 1 0 11 0a5.5 2.2 0 1 0-11 0Z M3.5 5v8a5.5 2.2 0 0 0 11 0V5 M3.5 9a5.5 2.2 0 0 0 11 0",
  board: "M4 15V9.5 M9 15V3.5 M14 15V7",
  walk: "M6 15.5 8.5 10l3 2.5 1.5 3.5 M8.5 10l1-4.5 3 2 2 .5 M9.5 5.5l-3 1-1.5 3 M10.5 2.6a1.1 1.1 0 1 0 0 .1",
};
const Glyph = ({ name }: { name: string }) => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name] || ICONS.paper} />
  </svg>
);

function Authors() {
  if (!config.authors.length) return <p className="ld-authors">Anonymous authors{config.status && <span> · {config.status}</span>}</p>;
  return (
    <div className="ld-authors">
      <p>
        {config.authors.map((a, i) => (
          <span key={a.name}>
            {a.url ? <a href={a.url}>{a.name}</a> : a.name}
            {(a.affiliations?.length || a.note) && <sup>{(a.affiliations || []).join(",")}{a.note ?? ""}</sup>}
            {i < config.authors.length - 1 && ", "}
          </span>
        ))}
      </p>
      {config.affiliations.length > 0 && <p className="ld-affil">{config.affiliations.map((a, i) => <span key={a}><sup>{i + 1}</sup>{a}</span>)}</p>}
      {config.notes.length > 0 && <p className="ld-affil ld-notes">{config.notes.map((n) => <span key={n}><sup>{n[0]}</sup>{n.slice(1)}</span>)}</p>}
      {config.status && <p className="ld-affil">{config.status}</p>}
    </div>
  );
}

interface Ping { key: string; m: Moment; at: number }

export default function Landing({ onWalk }: { onWalk: () => void }) {
  const [wi, setWi] = useState(0);
  const walk = WALKS[wi], moments = MOMENTS[walk.id];
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState(walk.from);
  const [pings, setPings] = useState<Ping[]>([]);
  const [lit, setLit] = useState<Record<QuestionId, number>>({ now: 0, next: 0, sofar: 0 });
  const still = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let raf = 0, last = -1;
    const tick = () => {
      if (v.readyState >= 1) {
        const f = frameOf(walk, v.currentTime);
        if (f !== last) {
          if (last >= 0 && f > last) {
            const hit = moments.filter((m) => m.frame > last && m.frame <= f);
            if (hit.length) {
              const now = performance.now();
              setPings((p) => [...p.filter((x) => now - x.at < 3200), ...hit.map((m) => ({ key: `${m.key}@${now}`, m, at: now }))].slice(-2));
              setLit((l) => { const o = { ...l }; for (const m of hit) o[m.question] = now; return o; });
            }
          }
          last = f;
          setFrame(f);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const clean = setInterval(() => setPings((p) => p.filter((x) => performance.now() - x.at < 3200)), 400);
    return () => { cancelAnimationFrame(raf); clearInterval(clean); };
  }, [walk, moments]);

  // the walks take turns
  const onEnded = () => setWi((i) => (i + 1) % WALKS.length);
  useEffect(() => { if (!still) video.current?.play().catch(() => {}); }, [wi, still]);

  const k = stepAt(walk, frame), step = k >= 0 && walk.route ? walk.route.steps[k] : null, metres = metresAt(walk, frame);
  const x = (f: number) => `${(100 * (f - walk.from)) / (walk.to - walk.from)}%`;
  const s = site.stats;
  const now = performance.now();

  return (
    <header className="landing" id="top">
      <video key={walk.id} ref={video} className="ld-video" src={asset(walk.video)} poster={asset(`img/walk/${walk.id}-poster.webp`)}
             muted playsInline autoPlay={!still} preload="auto" onEnded={onEnded} />
      <div className="ld-shade" />
      <div className="ld-grain" />

      <div className="ld-rec num" aria-hidden="true">
        <i className="rec" />{walk.source} · {walk.label.toLowerCase()} · {clock(walkSeconds(walk, frame))}
      </div>

      <div className="wrap ld-main">
        <div className="ld-text">
          <p className="ld-kicker">Every question is asked at one moment of a walk.</p>
          <h1>{site.name}</h1>
          <p className="ld-title">{site.title}</p>
          {!SUPP && <Authors />}
          <div className="ld-cta">
            <button type="button" className="ld-btn primary" onClick={onWalk}><Glyph name="walk" />Walk it yourself</button>
            <a className="ld-btn" href="#leaderboard"><Glyph name="board" />Leaderboard</a>
            {!SUPP && config.links.map((l) => l.href
              ? <a key={l.label} className="ld-btn" href={l.href}><Glyph name={l.icon} />{l.label}</a>
              : <span key={l.label} className="ld-btn off" aria-disabled="true"><Glyph name={l.icon} />{l.label}<span className="soon">coming soon</span></span>)}
          </div>
        </div>

        <aside className="ld-hud" aria-hidden="true">
          {walk.route ? (
            <div className="hud-plan">
              <span className="hud-k">The plan{step ? <> · step <b className="num">{k}</b> of {walk.route.steps.length}</> : null}</span>
              <p key={k}>{step ? step.text : "The route is about to begin."}</p>
              <span className="hud-m num">{metres!.toFixed(1)} m walked</span>
            </div>
          ) : (
            <div className="hud-plan walker">
              <span className="hud-k">The walker</span>
              <p>ANYmal, a four-legged robot, through its front camera.</p>
            </div>
          )}
          <div className="pings">
            {pings.map((p) => {
              const tasks = [...new Set(p.m.items.map((i) => i.task))];
              return (
                <div key={p.key} className={`ping q-${p.m.question}`} style={{ opacity: Math.max(0, 1 - (now - p.at - 2400) / 800) }}>
                  <span className="pq"><i />{QUESTION[p.m.question].label}</span>
                  <span className="pt">{tasks.map((t) => TASK[t].label).join(" · ")}</span>
                  <span className="pa">{TASK[tasks[0]].asked}</span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      <div className="wrap ld-bottom">
        <div className="ld-line" aria-hidden="true">
          <i className="played" style={{ width: x(frame) }} />
          {moments.map((m) => <i key={m.key} className={`mdot q-${m.question}${m.frame <= frame ? " past" : ""}`} style={{ left: x(m.frame) }} />)}
        </div>
        <ol className="ld-questions">
          {QUESTIONS.map((q) => (
            <li key={q.id} className={`q-${q.id}${now - lit[q.id] < 2600 ? " lit" : ""}`}>
              <span className="lq"><i />{q.label}</span>
              <span className="la">{q.question}</span>
            </li>
          ))}
          <li className="ld-stats num">
            <span><b>{s.tasks}</b> tasks</span><span><b>{s.questions}</b> questions</span><span><b>{s.models}</b> models</span>
          </li>
        </ol>
      </div>
      <a className="ld-scroll" href="#questions" aria-label="Scroll down"><span /></a>
    </header>
  );
}
