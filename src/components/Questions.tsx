// The three questions and their six tasks, each shown on a question of the walks the page plays (walks.json) as the
// player draws it, with what the paper says it asks, how it is scored, and its blind floor; a task opens the walk at
// it. Then the abstract, and where the answer keys come from.
import { useState } from "react";
import { QUESTIONS, ROSTER, count, pts, site, tasksOf } from "../lib/data";
import type { DrawItem, GoalItem, Item, JudgeItem, LeftItem, OpeningsItem, StepItem, Task, TaskId } from "../lib/types";
import { WALKS, still } from "../lib/walks";
import { MaskLayer, Markers, PathLayer, Candidates, W } from "./lab/Overlay";
import { Reveal, Rich, SectionHead, TaskIcon } from "./parts";
import "./questions.css";

const firstOf = <T extends Item>(task: TaskId, test: (i: T) => boolean = () => true) => {
  for (const w of WALKS) {
    const it = w.items.find((i) => i.task === task && test(i as T));
    if (it) return { walk: w, item: it as T };
  }
  return null;
};

// one question per task, the first of the walks in their order (a drawing: the first a model drew a legal path on)
const EXAMPLES = {
  draw: firstOf<DrawItem>("draw", (i) => i.reach && ROSTER.some((v) => i.models[v.id]?.ok)),
  judge: firstOf<JudgeItem>("judge"),
  openings: firstOf<OpeningsItem>("openings"),
  goal: firstOf<GoalItem>("goal"),
  step: firstOf<StepItem>("step", (i) => i.truth > 0),
  left: firstOf<LeftItem>("left", (i) => i.edit != null),
};

function Preview({ task, on }: { task: TaskId; on: boolean }) {
  const ex = EXAMPLES[task];
  if (!ex) return null;
  const { walk, item } = ex;
  let svg = null, card = null;
  if (item.task === "draw") {
    const legal = ROSTER.map((v) => item.models[v.id]).find((m) => m?.ok && m.path?.length);
    svg = <>{on && <MaskLayer shapes={item.mask.ground} body={item.body} />}{legal?.path && <PathLayer segs={legal.path} />}<Markers start={item.start} goal={item.goal} hidden={item.hidden} /></>;
  } else if (item.task === "judge") {
    const ends = item.path.flatMap((s) => s.pts), mask = (walk.items.find((i) => i.task === "draw" && i.frame === item.frame && i.body === item.body) as DrawItem | undefined)?.mask;
    svg = <>{on && mask && <MaskLayer shapes={mask.ground} body={item.body} />}<PathLayer segs={item.path} /><Markers start={ends[0]} goal={ends[ends.length - 1]} hidden={item.path[item.path.length - 1].occ} /></>;
  } else if (item.task === "openings") {
    svg = <Candidates cands={item.cands} picked={[]} truth={on ? item.truth : undefined} />;
  } else if (item.task === "goal") {
    svg = <Candidates cands={item.cands} picked={[]} truth={on ? [item.truth] : undefined} />;
    card = <span className="pv-inset"><img src={still(walk, item.goal)} alt="" loading="lazy" /><b>goal photo</b></span>;
  } else {
    const it = item as StepItem | LeftItem;
    card = (
      <ol className="pv-plan">
        {it.plan.map((s, i) => {
          const mark = it.task === "step" ? on && i === it.truth : on && i === it.truth;
          return <li key={i} className={mark ? (it.task === "step" ? "cur" : "off") : undefined}><span className="num">{i}</span>{s}</li>;
        })}
      </ol>
    );
  }
  return (
    <div className="pv">
      <img src={still(walk, item.frame)} alt="" loading="lazy" />
      {svg && <svg viewBox={`0 0 ${W} ${walk.size[1]}`} preserveAspectRatio="xMidYMid slice" className="overlay">{svg}</svg>}
      {card}
    </div>
  );
}

function TaskCard({ task, onTry }: { task: Task; onTry: (t: TaskId) => void }) {
  const [on, setOn] = useState(false);
  const f = task.floor.real;
  return (
    <article className="tcard" onPointerEnter={() => setOn(true)} onPointerLeave={() => setOn(false)}>
      <button type="button" className="tcard-pv" onClick={() => onTry(task.id)} onFocus={() => setOn(true)} onBlur={() => setOn(false)}
              aria-label={`${task.label}: try it on a walk`}>
        <Preview task={task.id} on={on} />
        <span className="try">Try it on a walk <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></span>
        <span className="hint">{on ? "the answer key" : "hover for the key"}</span>
      </button>
      <div className="tcard-text">
        <div className="tcard-name"><TaskIcon id={task.id} size={40} /><div><h4>{task.label}</h4><p className="asked">{task.asked}</p></div></div>
        <p className="does">The task <Rich parts={task.does} /></p>
        <dl className="facts">
          <div><dt>Score</dt><dd>{task.metric}</dd></div>
          <div><dt>Answer key</dt><dd>{task.key}</dd></div>
          <div><dt>Questions</dt><dd><span className="num">{count(task.n.real)}</span> real, <span className="num">{count(task.n.sim)}</span> simulated</dd></div>
          <div><dt>Blind floor</dt><dd><span className="num">{pts(f.points)}</span> ({f.rule})</dd></div>
        </dl>
      </div>
    </article>
  );
}

export default function Questions({ onTry }: { onTry: (t: TaskId) => void }) {
  const a = site.annotation;
  return (
    <section className="section qsec" id="questions">
      <div className="wrap">
        <div className="q-intro">
          <SectionHead eyebrow="The benchmark" title="One moment, three questions">
            <p className="lead"><Rich parts={site.leads.tasks} /></p>
          </SectionHead>
          <Reveal className="abstract">
            <span className="eyebrow">Abstract</span>
            <p><Rich parts={site.abstract} /></p>
          </Reveal>
        </div>
        <div className="qgrid">
          {QUESTIONS.map((q, i) => (
            <Reveal key={q.id} as="article" className={`qcol q-${q.id}`} style={{ transitionDelay: `${i * 90}ms` }}>
              <header>
                <span className="ql"><i />{q.label}</span>
                <h3>{q.question}</h3>
                <p className="given"><Rich parts={q.given} /></p>
              </header>
              {tasksOf(q.id).map((t) => <TaskCard key={t.id} task={t} onTry={onTry} />)}
            </Reveal>
          ))}
        </div>

        <div className="keys" id="keys">
          <Reveal className="keys-head">
            <h3>Where the answer keys come from</h3>
            <p><Rich parts={a.lead} /></p>
          </Reveal>
          <Reveal as="ol" className="stages">
            {a.stages.map((s, i) => (
              <li key={s.title} style={{ transitionDelay: `${i * 60}ms` }}>
                <span className="n num">0{i + 1}</span>
                <h4>{s.title}</h4>
                <p><Rich parts={s.text} /></p>
              </li>
            ))}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
