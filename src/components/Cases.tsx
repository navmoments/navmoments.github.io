// The failure cases, as the paper prints them (one page of figures/cases.pdf or cases-supp.pdf each, with its caption):
// one question and every model's answer. Pick a task, step through its cases with the arrows or the keys, open one large.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { asset, QUESTION, site, TASK, TASKS } from "../lib/data";
import type { CaseFigure } from "../lib/types";
import { Chevron, Lightbox, Reveal, Rich, SectionHead, TaskIcon, plain } from "./parts";
import "./cases.css";

const src = (c: CaseFigure, thumb = false) => asset(`img/case-${c.id}${thumb ? "-thumb" : ""}.webp`);

export default function Cases() {
  const [filter, setFilter] = useState<string>("all");
  const [at, setAt] = useState(0);
  const [large, setLarge] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const list = useMemo(() => site.cases.filter((c) => filter === "all" || c.task === filter), [filter]);
  const i = Math.min(at, list.length - 1), c = list[i], task = TASK[c.task], q = QUESTION[c.question];
  const step = (d: number) => setAt((k) => (k + d + list.length) % list.length);

  // the case's thumbnail stays in view, and its neighbours are ready before they are asked for
  useEffect(() => {
    const box = rail.current, el = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
    for (const d of [-1, 1]) new Image().src = src(list[(i + d + list.length) % list.length]);
  }, [i, list]);
  const onKey = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); } else if (e.key === "ArrowRight") { step(1); e.preventDefault(); } };
  const caption = <><strong><Rich parts={c.title} /></strong> <Rich parts={c.note} /></>;

  return (
    <section className="section" id="cases">
      <div className="wrap">
        <SectionHead eyebrow="Where models go wrong" title="Failure cases">
          <p className="lead">{site.leads.cases.map((s, k) => <span key={k}><Rich parts={s} /> </span>)}</p>
        </SectionHead>
        <Reveal>
          <div className="case-filters" role="group" aria-label="Task">
            <button type="button" className="pill" aria-pressed={filter === "all"} onClick={() => { setFilter("all"); setAt(0); }}>
              All tasks<span className="count">{site.cases.length}</span>
            </button>
            {TASKS.map((t) => (
              <button key={t.id} type="button" className={`pill q-${t.question}`} aria-pressed={filter === t.id} onClick={() => { setFilter(t.id); setAt(0); }}>
                <TaskIcon id={t.id} size={16} flat />{t.short}<span className="count">{site.cases.filter((x) => x.task === t.id).length}</span>
              </button>
            ))}
          </div>
          <div className={`case q-${c.question}`} tabIndex={0} onKeyDown={onKey} aria-label="Failure case; the left and right arrow keys step through them">
            <div className="case-stage">
              <button type="button" className="case-nav" onClick={() => step(-1)} aria-label="Previous case"><Chevron back /></button>
              <button type="button" className="case-img" onClick={() => setLarge(true)} aria-label="Open this case large">
                <img key={c.id} src={src(c)} alt={plain(c.title)} />
              </button>
              <button type="button" className="case-nav" onClick={() => step(1)} aria-label="Next case"><Chevron /></button>
            </div>
            <div className="case-meta">
              <span className="case-tag"><span className="ql">{q.label}</span>{task.label}<span className="num muted">{i + 1} / {list.length}</span></span>
              <p>{caption}</p>
            </div>
          </div>
          <div className="case-rail" ref={rail}>
            {list.map((x, k) => (
              <button key={x.id} type="button" className={`q-${x.question}`} aria-current={x.id === c.id ? "true" : undefined} onClick={() => setAt(k)}
                      aria-label={`Case ${k + 1}: ${TASK[x.task].label}`}>
                <img src={src(x, true)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </Reveal>
      </div>
      {large && (
        <Lightbox onClose={() => setLarge(false)} onStep={step}>
          <div className="lb-pan"><img src={src(c)} alt="" /></div>
          <figcaption>{caption}</figcaption>
        </Lightbox>
      )}
    </section>
  );
}
