// Walk it yourself: a real walk of the benchmark played back, the questions the benchmark asks along it waiting at
// their moments. The walk stops at each (or a moment on the line opens it), the frame comes up as the models were shown
// it, and the person answers before the key and every model's answer are shown. Footage, questions, keys and answers:
// walks.json (scripts/build_walks.py), from the paper's real sets.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QUESTION, ROSTER, TASK, asset } from "../../lib/data";
import type { Item, Key, TaskId, XY } from "../../lib/types";
import {
  MOMENTS, WALKS, clock, frameOf, scorePick, still, timeOf, walkSeconds, type Moment, type Pick,
} from "../../lib/walks";
import { Reveal, Segmented, Switch } from "../parts";
import { Overlay } from "./Overlay";
import { MomentPanel, PlanLive, viewsOf } from "./Panel";
import { Timeline } from "./Timeline";
import "./lab.css";

const SPEEDS: [number, string][] = [[1, "1×"], [2, "2×"], [4, "4×"]];

export interface LabRequest { task: TaskId; nonce: number }

export default function Lab({ request }: { request: LabRequest | null }) {
  const [wid, setWid] = useState(WALKS[0].id);
  const walk = WALKS.find((w) => w.id === wid)!, moments = MOMENTS[wid];
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState(walk.from);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [stop, setStop] = useState(true);
  const [keyOn, setKeyOn] = useState(false);
  const [open, setOpen] = useState<Moment | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, XY[]>>({});
  const [hover, setHover] = useState<string | null>(null);
  const [until, setUntil] = useState<number | null>(null);
  const live = useRef({ stop, open, until, walk, moments });
  live.current = { stop, open, until, walk, moments };
  const pending = useRef<{ m: Moment; item?: string } | null>(null);

  const seekTo = useCallback((f: number) => {
    const v = video.current;
    if (v) v.currentTime = timeOf(live.current.walk, f);
    setFrame(f);
  }, []);
  const openMoment = useCallback((m: Moment) => {
    video.current?.pause();
    seekTo(m.frame);
    setOpen(m);
    setItemId(viewsOf(m)[0].items[0].item.id);
    setHover(null);
    setUntil(null);
  }, [seekTo]);

  // the walk's frame, read from the video as it plays; the walk stops at the next moment, or where it was asked to
  useEffect(() => {
    let raf = 0, last = -1;
    const tick = () => {
      const v = video.current, L = live.current;
      if (v && v.readyState >= 1) {
        const f = frameOf(L.walk, v.currentTime);
        if (f !== last) {
          if (!v.paused && last >= 0) {
            if (L.until != null && f >= L.until) { v.pause(); v.currentTime = timeOf(L.walk, L.until); setFrame(L.until); last = L.until; raf = requestAnimationFrame(tick); return; }
            const m = L.stop && !L.open && L.until == null && L.moments.find((x) => x.frame > last && x.frame <= f);
            if (m) { openMoment(m); last = m.frame; raf = requestAnimationFrame(tick); return; }
          }
          last = f;
          setFrame(f);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [openMoment]);

  useEffect(() => { if (video.current) video.current.playbackRate = (speed * walk.rate) / walk.fps; }, [speed, walk]);

  const play = () => {
    const v = video.current;
    if (!v) return;
    if (open) { setOpen(null); setHover(null); }
    setUntil(null);
    if (frame >= walk.to - 1) seekTo(walk.from);
    v.play().catch(() => {});
  };
  const pause = () => video.current?.pause();
  const onSeek = (f: number) => { pause(); setOpen(null); setUntil(null); seekTo(f); };
  const keepOn = () => { setOpen(null); setHover(null); setUntil(null); video.current?.play().catch(() => {}); };
  const playTo = (f: number) => { setHover(null); setUntil(f); video.current?.play().catch(() => {}); };
  const backTo = () => { if (open) { pause(); setUntil(null); seekTo(open.frame); } };

  const chooseWalk = (id: string, then?: Moment, itemOf?: string) => {
    if (id === wid) { if (then) { openMoment(then); if (itemOf) setItemId(itemOf); } return; }
    pause();
    setOpen(null); setUntil(null); setHover(null);
    pending.current = then ? { m: then, item: itemOf } : null;
    setWid(id);
    setFrame(WALKS.find((w) => w.id === id)!.from);
  };
  const onLoaded = () => {
    const v = video.current!;
    v.playbackRate = (speed * walk.rate) / walk.fps;
    if (pending.current) { const { m, item } = pending.current; pending.current = null; openMoment(m); if (item) setItemId(item); }
  };

  // a task picked elsewhere on the page opens its first moment
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!request) return;
    for (const w of WALKS) {
      const m = MOMENTS[w.id].find((x) => x.items.some((i) => i.task === request.task));
      if (m) {
        chooseWalk(w.id, m, m.items.find((i) => i.task === request.task)!.id);
        section.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const item: Item | null = open ? open.items.find((i) => i.id === itemId) ?? open.items[0] : null;
  const atMoment = !!open && frame === open.frame && until == null;
  const atGoal = !!open && item?.task === "goal" && frame === item.goal;
  const maskFor = (it: Item): Key | null => {
    if (it.task === "draw") return it.mask;
    if (it.task !== "judge") return null;
    const d = open?.items.find((x) => x.task === "draw" && x.body === it.body);
    return d && d.task === "draw" ? d.mask : null;
  };

  // how the person does, against the models, on the questions they answered
  const tally = useMemo(() => {
    const ids = Object.keys(shown).filter((id) => shown[id] && picks[id] !== undefined);
    const items = WALKS.flatMap((w) => w.items).filter((i) => ids.includes(i.id));
    const you = items.reduce((s, i) => s + scorePick(i, picks[i.id]), 0);
    const per = ROSTER.map((v) => ({ v, s: items.reduce((s, i) => s + (i.models[v.id]?.ok ?? 0), 0) }));
    const best = per.reduce((a, b) => (b.s > a.s ? b : a), per[0]);
    const mean = per.reduce((s, p) => s + p.s, 0) / per.length;
    return { n: items.length, you, best, mean };
  }, [shown, picks]);
  const done = useMemo(() => Object.fromEntries(moments.map((m) => {
    const k = m.items.filter((i) => shown[i.id]).length;
    return [m.key, k === 0 ? null : k === m.items.length ? "all" : "some"];
  }).filter(([, v]) => v)) as Record<string, "all" | "some">, [moments, shown]);
  const next = moments.find((m) => m.frame > frame) ?? null;
  const sofar = item && (item.task === "step" || item.task === "left");
  const seen = sofar ? item.seen : null;
  const stepsShown = keyOn || (!!item && !!sofar && !!shown[item.id]);

  return (
    <section className="lab" id="lab" ref={section}>
      <div className="wrap">
        <Reveal className="lab-head">
          <span className="eyebrow">Walk it yourself</span>
          <h2>Stop a real walk. Answer what the models were asked.</h2>
          <p className="lead">
            Each question of the benchmark is asked at one moment of a walk. Play a person's walk from EgoWalk or a
            four-legged robot's from GrandTour: it stops wherever a question was asked, shows the frame as the models saw
            it, and lets you answer before the key and all {ROSTER.length} models' answers come up.
          </p>
        </Reveal>
        <div className="walk-tabs" role="tablist" aria-label="Walks">
          {WALKS.map((w) => {
            const ms = MOMENTS[w.id];
            return (
              <button key={w.id} type="button" role="tab" aria-selected={w.id === wid} onClick={() => chooseWalk(w.id)}>
                <img src={asset(`img/walk/${w.id}-poster.webp`)} alt="" />
                <span className="wt-text">
                  <b>{w.label}</b>
                  <span className="num">{w.source} · {clock(walkSeconds(w, w.to))} · {w.items.length} questions</span>
                  <span className="wt-qs">
                    {(["now", "next", "sofar"] as const).filter((q) => ms.some((m) => m.question === q)).map((q) => (
                      <span key={q} className={`q-${q}`}><i />{QUESTION[q].label}</span>
                    ))}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="lab-grid">
          <div className="stage-col">
            <div className={`stage${open ? " paused-at" : ""}`} style={{ ["--frame" as string]: `${walk.size[0]} / ${walk.size[1]}` }}>
              <video key={walk.id} ref={video} src={asset(walk.video)} poster={asset(`img/walk/${walk.id}-poster.webp`)} muted playsInline preload="auto"
                     onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onLoadedMetadata={onLoaded} />
              {open && atMoment && <img className="still" src={still(walk, open.frame)} alt="" />}
              {atGoal && item?.task === "goal" && <img className="still" src={still(walk, item.goal)} alt="" />}
              {open && atMoment && item && (
                <Overlay item={item} h={walk.size[1]} mask={maskFor(item)}
                         state={{ pick: picks[item.id], revealed: !!shown[item.id], hover, draft: drafts[item.id] ?? [] }}
                         onPoint={item.task === "draw" && !shown[item.id] ? (p) => setDrafts((d) => ({ ...d, [item.id]: [...(d[item.id] ?? []), p] })) : undefined}
                         onCand={item.task === "openings"
                           ? (k) => setPicks((p) => { const cur = (p[item.id] as number[] | undefined) ?? []; return { ...p, [item.id]: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }; })
                           : item.task === "goal" ? (k) => { setPicks((p) => ({ ...p, [item.id]: k })); setShown((s) => ({ ...s, [item.id]: true })); } : undefined} />
              )}
              {open && atMoment && item?.task === "goal" && (
                <figure className="goal-inset">
                  <img src={still(walk, item.goal)} alt="The goal photo, taken later on the same walk" />
                  <figcaption>Goal photo</figcaption>
                </figure>
              )}
              <div className="stage-tags">
                {open && atMoment && <span className={`tag q-${open.question}`}><i />{QUESTION[open.question].label} · now</span>}
                {atGoal && <span className="tag q-next"><i />The goal photo: here</span>}
                {open && !atMoment && !atGoal && until == null && <button type="button" className="tag btn-tag" onClick={backTo}>Back to the question</button>}
                {!open && <span className="tag dim num">{clock(walkSeconds(walk, frame))}</span>}
              </div>
              {!playing && !open && (
                <button type="button" className="big-play" onClick={play} aria-label="Play the walk">
                  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
                </button>
              )}
            </div>
            <div className="controls">
              <button type="button" className="ctl-play" onClick={playing ? pause : play} aria-label={playing ? "Pause" : "Play"}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" /> : <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />}
                </svg>
              </button>
              <span className="ctl-time num">{clock(walkSeconds(walk, frame))} <span className="muted">/ {clock(walkSeconds(walk, walk.to))}</span></span>
              <Segmented label="Speed" value={speed} onChange={setSpeed} options={SPEEDS} />
              <Switch checked={stop} onChange={setStop}>Stop at questions</Switch>
              {walk.route && <Switch checked={keyOn} onChange={setKeyOn}>Show the plan's progress</Switch>}
              <span className="push" />
              <span className="tally num" aria-live="polite">
                {tally.n === 0 ? <>Answer a question to see how you compare</> : (
                  <>You <b>{fmtScore(tally.you)}</b>/{tally.n}<span className="sep" />the models {fmtScore(tally.mean)}/{tally.n} on average<span className="sep" />best {tally.best.v.name} {fmtScore(tally.best.s)}/{tally.n}</>
                )}
              </span>
            </div>
            <Timeline walk={walk} frame={frame} moments={moments} active={open?.key ?? null} done={done} seen={seen} steps={stepsShown}
                      onSeek={onSeek} onOpen={(m) => { if (m.key === open?.key) backTo(); else openMoment(m); }} />
          </div>
          <aside className="panel">
            {open && item ? (
              <MomentPanel moment={open} item={item} onItem={(id) => { setItemId(id); setHover(null); if (frame !== open.frame) backTo(); }}
                           pick={picks[item.id]} revealed={!!shown[item.id]}
                           onPick={(p) => setPicks((s) => { const o = { ...s }; if (p === undefined) delete o[item.id]; else o[item.id] = p; return o; })}
                           onReveal={() => setShown((s) => ({ ...s, [item.id]: true }))}
                           hover={hover} onHover={setHover}
                           draft={drafts[item.id] ?? []} onDraft={(d) => setDrafts((s) => ({ ...s, [item.id]: d }))}
                           answered={shown} onContinue={keepOn} onPlayTo={playTo} />
            ) : (
              <PlanLive walk={walk} frame={frame} next={next} live={keyOn} onLive={() => setKeyOn(true)} onNext={() => next && openMoment(next)} />
            )}
            {open && item && !shown[item.id] && (
              <button type="button" className="skip" onClick={() => setShown((s) => ({ ...s, [item.id]: true }))}>Just show me the answer</button>
            )}
          </aside>
        </div>
        <p className="lab-note">
          The questions, their keys and the models' answers are those of the paper's real sets. {TASK.step.label} and {TASK.left.label} are
          asked on frames of the walk so far, marked on the line while one is open; the other tasks see one frame. A path you draw
          counts as right when it is legal; a model's must also mark its hidden stretches. The footage
          is EgoWalk's, five frames a second, and GrandTour's front camera, ten, with faces blurred.
        </p>
      </div>
    </section>
  );
}

const fmtScore = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(1));
