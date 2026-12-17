// The side of the walk player: while the walk plays, its plan with the step under way (the key of Which step, live);
// at a moment, the question as the models were asked it, the person's answer, the key, and every model's answer.
import { useMemo } from "react";
import { QUESTION, TASK, TASKS, pts as fmt } from "../../lib/data";
import type { DrawItem, Item, JudgeItem, LeftItem, StepItem, Walk, XY } from "../../lib/types";
import { clock, metresAt, onGround, rightCount, rosterAnswers, scorePick, stepAt, walkSeconds, type Moment, type Pick } from "../../lib/walks";
import { Mark, Rich, TaskIcon } from "../parts";
import { site } from "../../lib/data";

const BODY = { quadruped: "quadruped", wheeled: "wheeled robot" } as const;
// the evaluator's names for why a drawn path is not legal (benchmark/navbench_eval/trajectory_validity.py), in words
const DRAW_FAIL: Record<string, string> = {
  off_navigable: "leaves the usable ground", crossed_boundary: "goes through an obstacle", left_connected_ground: "strays onto cut-off ground",
  does_not_reach_goal: "stops short of the goal", does_not_start_at_marker: "misses the start", wrong_reachability: "draws to an unreachable goal",
  occlusion_mismatch: "hidden stretches mismarked", occlusion_unspecified: "hidden stretches unmarked", unclosed_segments: "a broken path",
  too_few_waypoints: "too few points",
};

/** the questions of a moment, under their tasks, each with the name it goes by in the moment's tabs */
export function viewsOf(m: Moment) {
  const tasks = [...new Set(m.items.map((i) => i.task))];
  return tasks.map((task) => {
    const items = m.items.filter((i) => i.task === task);
    if (task === "draw") return { task, items: [...items].sort((a, b) => (a as DrawItem).body.localeCompare((b as DrawItem).body)).map((i) => ({ item: i, label: cap(BODY[(i as DrawItem).body]) })) };
    if (task === "judge") {
      const sig = (i: Item) => JSON.stringify((i as JudgeItem).path);
      const paths = [...new Set(items.map(sig))];
      const sorted = [...items].sort((a, b) => paths.indexOf(sig(a)) - paths.indexOf(sig(b)) || (a as JudgeItem).body.localeCompare((b as JudgeItem).body));
      return { task, items: sorted.map((i) => ({ item: i, label: `${paths.length > 1 ? `Path ${paths.indexOf(sig(i)) + 1} · ` : ""}${cap(BODY[(i as JudgeItem).body])}` })) };
    }
    if (task === "left") {
      // the plans are named by letter, so the name does not say which one was edited
      const sorted = [...items].sort((a, b) => (a.id < b.id ? -1 : 1));
      return { task, items: sorted.map((i, k) => ({ item: i, label: `Plan ${"ABCDEFG"[k]}` })) };
    }
    return { task, items: items.map((i) => ({ item: i, label: TASK[task].short })) };
  });
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// ---- while the walk plays ----
function NextQuestion({ walk, next, onNext }: { walk: Walk; next: Moment | null; onNext: () => void }) {
  if (!next) return null;
  return (
    <button type="button" className="pl-next" onClick={onNext}>
      <span className={`dot q-${next.question}`} />
      <span>Next question at <b className="num">{clock(walkSeconds(walk, next.frame))}</b>: {[...new Set(next.items.map((i) => TASK[i.task].short))].join(" and ")}</span>
      <span className="go">Jump</span>
    </button>
  );
}

// who walks a walk without a plan, and what the questions on it ask
const WALKER: Record<string, string> = { GrandTour: "ANYmal, a four-legged robot, through its front camera." };

/** a walk without a plan (GrandTour's): who walks it, and its questions by task */
function WalkLive({ walk, frame, next, onNext }: { walk: Walk; frame: number; next: Moment | null; onNext: () => void }) {
  const tasks = TASKS.map((t) => ({ t, n: walk.items.filter((i) => i.task === t.id).length })).filter((x) => x.n);
  return (
    <div className="plan-live walker">
      <div className="pl-head">
        <span className="pl-kicker">The walker</span>
        <span className="pl-meta num">{clock(walkSeconds(walk, frame))}</span>
      </div>
      <p className="pl-lead">{WALKER[walk.source]}</p>
      <ul className="walk-tasks">
        {tasks.map(({ t, n }) => (
          <li key={t.id} className={`q-${t.question}`}><i className="dot" /><span className="tx">{t.label}</span><span className="n num">{n}</span></li>
        ))}
      </ul>
      <p className="pl-note">
        The paths are asked for one of two robots, a quadruped or a wheeled robot. This walk has no plan: {TASK.step.label} and{" "}
        {TASK.left.label} are asked on EgoWalk's walks.
      </p>
      <NextQuestion walk={walk} next={next} onNext={onNext} />
    </div>
  );
}

export function PlanLive({ walk, frame, next, live, onLive, onNext }: {
  walk: Walk; frame: number; next: Moment | null; live: boolean; onLive: () => void; onNext: () => void;
}) {
  if (!walk.route) return <WalkLive walk={walk} frame={frame} next={next} onNext={onNext} />;
  const k = live ? stepAt(walk, frame) : -2, steps = walk.route.steps, route = walk.route;
  const stage = site.annotation.stages[site.annotation.stages.length - 1];
  return (
    <div className="plan-live">
      <div className="pl-head">
        <span className="pl-kicker">The walk's plan</span>
        <span className="pl-meta num">{clock(walkSeconds(walk, frame))} · {metresAt(walk, frame)!.toFixed(1)} m</span>
      </div>
      <ol className="plan-steps">
        {steps.map((s, i) => {
          const a = i ? steps[i - 1].end : route.start, done = k > i, cur = k === i;
          const p = cur ? Math.min(1, Math.max(0, (frame - a) / (s.end - a))) : done ? 1 : 0;
          return (
            <li key={i} className={done ? "done" : cur ? "cur" : undefined}>
              <span className="n num">{i}</span>
              <span className="tx">{s.text}</span>
              <i className="bar" style={{ transform: `scaleX(${p})` }} />
            </li>
          );
        })}
      </ol>
      <p className="pl-note">
        {live ? <>{k < 0 ? "The route begins in a moment. " : ""}The step under way is the answer key of <em>Which step</em>. </>
          : <>Which step is under way is the answer key of <em>Which step</em>, so it stays hidden; <button type="button" className="link" onClick={onLive}>show it as the walk plays</button>. </>}
        <Rich parts={stage.text} />
      </p>
      <NextQuestion walk={walk} next={next} onNext={onNext} />
    </div>
  );
}

// ---- a model's answer, said in a few words ----
function answer(it: Item, m: Item["models"][string]): string {
  if (m.unparsed) return "no answer read";
  const a = (m as { a?: unknown }).a;
  switch (it.task) {
    case "draw": {
      const d = m as DrawItem["models"][string];
      if (d.ok) return d.reach === false ? "says out of reach" : "a legal path";
      if (d.reach === false) return "says out of reach";
      return DRAW_FAIL[d.fail ?? ""] ?? "not a legal path";
    }
    case "judge": return a === true ? "can follow it" : a === false ? "cannot" : "no verdict";
    case "openings": return (a as number[] | undefined)?.length ? `marks ${(a as number[]).join(", ")} · F1 ${fmt(100 * m.ok)}` : "marks none";
    case "goal": return a != null ? `edge ${a}` : "no edge";
    case "step": return a != null ? `step ${a}` : "no step";
    case "left": return a === -1 ? "still on the plan" : a != null ? `left at step ${a}` : "no answer";
  }
}

function Models({ item, hover, onHover }: { item: Item; hover: string | null; onHover: (id: string | null) => void }) {
  const list = rosterAnswers(item), right = rightCount(item);
  const drawable = item.task === "draw" || item.task === "openings" || item.task === "goal";
  return (
    <div className="answers">
      <div className="ans-head">
        <span><b className="num">{right}</b> of <span className="num">{list.length}</span> models right</span>
        {drawable && <span className="hint">point at one to see its answer</span>}
      </div>
      <div className="ans-meter"><i style={{ width: `${(100 * right) / Math.max(1, list.length)}%` }} /></div>
      <ul className="ans-list">
        {list.map(({ v, m }) => (
          <li key={v.id} className={`${m.ok >= 1 - 1e-9 ? "ok" : m.ok > 0 ? "part" : "bad"}${hover === v.id ? " on" : ""}`}
              onPointerEnter={() => onHover(v.id)} onPointerLeave={() => onHover(null)} onFocus={() => onHover(v.id)} onBlur={() => onHover(null)} tabIndex={0}
              title={m.why ?? undefined}>
            <span className="nm">{v.name}</span>
            <span className="aw">{answer(item, m)}</span>
            {item.task === "openings" ? <span className="f1 num">{fmt(100 * m.ok)}</span> : <Mark ok={m.ok >= 1 - 1e-9} />}
          </li>
        ))}
      </ul>
      {hover && item.models[hover]?.why && <p className="why">“{item.models[hover].why}”</p>}
    </div>
  );
}

function PlanChoice({ item, pick, revealed, onPick, offPlan }: { item: StepItem | LeftItem; pick: Pick | undefined; revealed: boolean; onPick: (k: number) => void; offPlan?: boolean }) {
  const edit = item.task === "left" ? item.edit : null;
  return (
    <ol className="plan-steps choose">
      {item.plan.map((s, i) => {
        const key = item.truth === i, mine = pick === i;
        return (
          <li key={i} className={[revealed && key && "key", revealed && mine && !key && "wrong", !revealed && mine && "mine"].filter(Boolean).join(" ") || undefined}>
            <button type="button" disabled={revealed} onClick={() => onPick(i)}>
              <span className="n num">{i}</span>
              <span className="tx">{s}{revealed && edit && edit.step === i && edit.was && <span className="was">the walk did: {edit.was}</span>}</span>
              {revealed && key && <Mark ok />}
              {revealed && mine && !key && <Mark ok={false} />}
            </button>
          </li>
        );
      })}
      {offPlan && (
        <li className={[revealed && item.truth === -1 && "key", revealed && pick === -1 && item.truth !== -1 && "wrong"].filter(Boolean).join(" ") || undefined}>
          <button type="button" className="onplan" disabled={revealed} onClick={() => onPick(-1)}>
            <span className="n">✓</span><span className="tx">Still on the plan</span>
            {revealed && item.truth === -1 && <Mark ok />}
            {revealed && pick === -1 && item.truth !== -1 && <Mark ok={false} />}
          </button>
        </li>
      )}
    </ol>
  );
}

function Verdict({ item, pick }: { item: Item; pick: Pick | undefined }) {
  if (pick === undefined) return <p className="verdict skip">The key, with no answer of yours.</p>;
  const s = scorePick(item, pick);
  if (item.task === "openings") return <p className={`verdict ${s >= 1 ? "ok" : s > 0 ? "part" : "bad"}`}>Your F1: <b className="num">{fmt(100 * s)}</b>{s >= 1 ? ", every frontier and nothing else." : "."}</p>;
  if (item.task === "draw" && typeof pick === "object" && "path" in pick) {
    const g = onGround(item.mask, pick.path);
    return (
      <p className={`verdict ${s ? "ok" : "bad"}`}>
        {s ? `A legal path: it stays on the ${BODY[item.body]}'s usable ground.`
          : !item.reach ? "The goal is out of reach: no path is legal."
          : g.why === "off" ? "Not legal: your path leaves the usable ground where it turns red."
          : "Not legal: your path goes through where an object stands (red)."}
      </p>
    );
  }
  return <p className={`verdict ${s ? "ok" : "bad"}`}>{s ? "Right." : "Not this time."}</p>;
}

export interface PanelProps {
  moment: Moment; item: Item; onItem: (id: string) => void;
  pick: Pick | undefined; revealed: boolean; onPick: (p: Pick | undefined) => void; onReveal: () => void;
  hover: string | null; onHover: (id: string | null) => void;
  draft: XY[]; onDraft: (d: XY[]) => void;
  answered: Record<string, boolean>;
  onContinue: () => void; onPlayTo: (frame: number) => void;
}

export function MomentPanel(P: PanelProps) {
  const { moment, item, pick, revealed } = P;
  const views = useMemo(() => viewsOf(moment), [moment]);
  const q = QUESTION[moment.question], task = TASK[item.task], view = views.find((v) => v.task === item.task)!;
  const w = moment.walk;
  return (
    <div className={`moment q-${moment.question}`}>
      <div className="mo-head">
        <span className="mo-q"><i className="dot" />{q.label}</span>
        <span className="mo-ask">{q.question}</span>
        <span className="mo-at num">{clock(walkSeconds(w, moment.frame))}{w.route && moment.frame >= w.route.start && ` · ${metresAt(w, moment.frame)!.toFixed(1)} m`}</span>
      </div>
      {views.length > 1 && (
        <div className="mo-tabs" role="tablist">
          {views.map((v) => (
            <button key={v.task} type="button" role="tab" aria-selected={v.task === item.task} onClick={() => P.onItem(v.items[0].item.id)}>
              <TaskIcon id={v.task} size={18} flat />{TASK[v.task].short}
            </button>
          ))}
        </div>
      )}
      {view.items.length > 1 && (
        <div className="mo-subs">
          {view.items.map(({ item: it, label }) => (
            <button key={it.id} type="button" aria-pressed={it.id === item.id} onClick={() => P.onItem(it.id)}>
              {label}{P.answered[it.id] && <i className="done" aria-label="answered" />}
            </button>
          ))}
        </div>
      )}
      <div className="mo-task">
        <TaskIcon id={item.task} size={40} />
        <div><h3>{task.label}</h3><p>{ask(item)}</p></div>
      </div>
      <Body {...P} />
      {revealed && <Verdict item={item} pick={pick} />}
      {revealed && <Key item={item} />}
      {revealed && <Models item={item} hover={P.hover} onHover={P.onHover} />}
      <div className="mo-foot">
        {item.task === "goal" && revealed && (
          <button type="button" className="btn ghost" onClick={() => P.onPlayTo(item.goal)}>Walk on to the goal photo</button>
        )}
        <button type="button" className="btn primary" onClick={P.onContinue}>Continue the walk</button>
      </div>
    </div>
  );
}

function ask(it: Item) {
  switch (it.task) {
    case "draw": return `Draw a path the ${BODY[it.body]} can take from the green ring to the red ${it.hidden ? "diamond (the goal is on hidden ground)" : "ring"}, or say it cannot get there.`;
    case "judge": return `Can the ${BODY[it.body]} follow this path from start to end? Dashed stretches run on ground hidden behind something.`;
    case "openings": return "Which of these edges are visual frontiers: lines you would step over to go looking for ground you cannot see from here? Pick every one.";
    case "goal": return "The photo was taken later on this walk. Which edge do you cross first on the way there?";
    case "step": return `The model sees ${it.seen.length} frames of the walk so far, the last one now, and this plan. Which step is it carrying out?`;
    case "left": return `The model sees ${it.seen.length} frames of the walk so far and this plan. Has the walk left the plan? If so, at which step?`;
  }
}

function Body(P: PanelProps) {
  const { item, pick, revealed } = P;
  switch (item.task) {
    case "draw": {
      return (
        <div className="mo-body">
          {!revealed && (
            <>
              <p className="howto">Click on the frame to lay down the path; it ends at the goal.</p>
              <div className="row">
                <button type="button" className="btn ghost sm" disabled={!P.draft.length} onClick={() => P.onDraft(P.draft.slice(0, -1))}>Undo</button>
                <button type="button" className="btn ghost sm" disabled={!P.draft.length} onClick={() => P.onDraft([])}>Clear</button>
                <span className="push" />
                <button type="button" className="btn ghost" onClick={() => { P.onPick("unreachable"); P.onReveal(); }}>It cannot get there</button>
                <button type="button" className="btn primary" disabled={P.draft.length < 1}
                        onClick={() => { P.onPick({ path: [item.start, ...P.draft, item.goal] }); P.onReveal(); }}>Check my path</button>
              </div>
            </>
          )}
        </div>
      );
    }
    case "judge":
      return (
        <div className="mo-body">
          <div className="choices two">
            {([true, false] as const).map((v) => (
              <button key={String(v)} type="button" disabled={revealed} onClick={() => { P.onPick(v); P.onReveal(); }}
                      className={[revealed && v === item.truth && "key", revealed && pick === v && v !== item.truth && "wrong"].filter(Boolean).join(" ") || undefined}>
                {v ? "Yes, it can" : "No, it cannot"}
              </button>
            ))}
          </div>
        </div>
      );
    case "openings": {
      const sel = (pick as number[] | undefined) ?? [];
      return (
        <div className="mo-body">
          {!revealed && (
            <div className="row">
              <span className="howto">{sel.length ? `Marked: ${[...sel].sort((a, b) => a - b).join(", ")}` : "Click the edges on the frame to mark them."}</span>
              <span className="push" />
              <button type="button" className="btn primary" disabled={!sel.length} onClick={P.onReveal}>Check</button>
            </div>
          )}
        </div>
      );
    }
    case "goal":
      return (
        <div className="mo-body">
          {!revealed && <p className="howto">Click an edge on the frame, or pick its number:</p>}
          <div className="choices nums">
            {item.cands.map((_, i) => (
              <button key={i} type="button" disabled={revealed} onClick={() => { P.onPick(i + 1); P.onReveal(); }}
                      className={[revealed && i + 1 === item.truth && "key", revealed && pick === i + 1 && i + 1 !== item.truth && "wrong"].filter(Boolean).join(" ") || undefined}>
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      );
    case "step":
      return <div className="mo-body"><PlanChoice item={item} pick={pick} revealed={revealed} onPick={(k) => { P.onPick(k); P.onReveal(); }} /></div>;
    case "left":
      return <div className="mo-body"><PlanChoice item={item} pick={pick} revealed={revealed} offPlan onPick={(k) => { P.onPick(k); P.onReveal(); }} /></div>;
  }
}

function Key({ item }: { item: Item }) {
  switch (item.task) {
    case "draw": return <p className="key-line">Key: the goal is {item.reach ? "reachable" : "out of reach"} for the {BODY[item.body]}; its usable ground is shaded, hidden ground included, and the footprints of objects standing on it are outlined. A path is legal if at least 98% of it is on that ground and it goes through no footprint; a model's must also mark its hidden stretches.</p>;
    case "judge": return <p className="key-line">Key: the {BODY[item.body]} {item.truth ? "can" : "cannot"} follow this path; its usable ground is shaded.</p>;
    case "openings": return <p className="key-line">Key: edges {item.truth.join(", ")}, the frontiers annotators drew on this frame.</p>;
    case "goal": return <p className="key-line">Key: edge {item.truth}, the one the walker's path crosses when it first leaves the ground in view; the photo was taken {item.ahead_s != null ? `${item.ahead_s.toFixed(1)} s` : ""} later.</p>;
    case "step": return <p className="key-line">Key: step {item.truth}, the step under way on the recorded walk.</p>;
    case "left": return item.truth < 0
      ? <p className="key-line">Key: the walk is still on this plan; it is the plan as recorded.</p>
      : <p className="key-line">Key: the walk left the plan at step {item.truth}; this plan was edited there{item.kind ? ` (${item.kind.replaceAll("_", " ")})` : ""}.</p>;
  }
}
