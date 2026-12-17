// What a better answer costs (cost.json), as the paper's Fig. pareto-time draws it: for one task on real footage, every
// variant as a dot at its score against the estimated seconds an answer takes to write, or its list-price dollars, on a
// log scale; grey lines join one model's reasoning efforts, the staircase is the Pareto frontier (no variant is both
// cheaper and better than a dot on it), and the dashed red line is the blind floor.
import { useMemo, useState, type PointerEvent } from "react";
import { pts, site, TASK, TASKS, VARIANT } from "../../lib/data";
import type { TaskId } from "../../lib/types";
import { useWidth } from "../../lib/useWidth";
import { Model, Rich, Segmented, TaskIcon } from "../parts";

type Axis = "seconds" | "usd";
const AXES: Record<Axis, { ticks: number[]; tick: (v: number) => string; say: (v: number) => string; title: string; short: string }> = {
  seconds: { ticks: [0.1, 0.3, 1, 3, 10, 30, 100, 300], tick: (v) => String(v), say: (v) => `${v < 10 ? v.toFixed(1) : Math.round(v)} s`,
             title: "seconds per question: median output tokens at the model's typical output speed (log scale)", short: "seconds per question (log scale)" },
  usd: { ticks: [0.0001, 0.001, 0.01, 0.1, 1], tick: (v) => `$${v}`, say: (v) => `$${v < 0.01 ? v.toFixed(4) : v < 0.1 ? v.toFixed(3) : v.toFixed(2)}`,
         title: "dollars per question at list price, mean (log scale)", short: "dollars per question (log scale)" },
};
// one range per axis for every task, so the dots keep their place along it when the task changes
const RANGE = Object.fromEntries((Object.keys(AXES) as Axis[]).map((k) => {
  const xs = Object.values(site.cost.tasks).flatMap((V) => Object.values(V).map((c) => c[k]));
  return [k, [Math.min(...xs) / 1.7, Math.max(...xs) * 1.7]];
})) as Record<Axis, [number, number]>;
interface Box { x0: number; x1: number; y0: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
interface Pt { id: string; x: number; score: number; c: { usd: number; seconds: number }; front?: boolean }

export default function CostChart() {
  const [taskId, setTask] = useState<TaskId>(TASKS[0].id);
  const [axis, setAxis] = useState<Axis>("seconds");
  const [hover, setHover] = useState<string | null>(null);
  const [ref, W] = useWidth();
  const task = TASK[taskId], A = AXES[axis], floor = task.floor.real.points ?? 0;

  const H = W < 560 ? 360 : 440, L = 40, R = 16, T = 28, B = 46;
  const [xmin, xmax] = RANGE[axis];
  const px = (v: number) => L + (Math.log(v / xmin) / Math.log(xmax / xmin)) * (W - L - R);
  const { points, lo, hi } = useMemo(() => {
    const points: Pt[] = Object.entries(site.cost.tasks[taskId]).map(([id, c]) => ({ id, x: c[axis], score: site.scores.real[taskId][id] as number, c }))
      .filter((p) => p.score != null).sort((a, b) => a.x - b.x || b.score - a.score);
    let top = -Infinity;
    for (const p of points) { p.front = p.score > top; if (p.front) top = p.score; }
    const ys = points.map((p) => p.score).concat(floor);
    return { points, lo: Math.max(0, Math.floor((Math.min(...ys) - 3) / 10) * 10), hi: Math.min(100, Math.ceil((Math.max(...ys) + 3) / 10) * 10) };
  }, [taskId, axis, floor]);
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const yticks = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + 10 * i);
  const front = points.filter((p) => p.front);
  const stairs = front.map((p, i) => (i ? `H${px(p.x)}V${py(p.score)}` : `M${px(p.x)} ${py(p.score)}`)).join("") + `H${W - R}`;
  const families = Object.values(points.reduce<Record<string, Pt[]>>((by, p) => { (by[VARIANT[p.id].base] ||= []).push(p); return by; }, {})).filter((g) => g.length > 1);

  // the frontier's dots are named where a name fits beside them
  const names = useMemo(() => {
    const placed: Box[] = points.map((p) => ({ x0: px(p.x) - 6, x1: px(p.x) + 6, y0: py(p.score) - 6, y1: py(p.score) + 6 }));
    const out: { id: string; text: string; x: number; y: number }[] = [];
    for (const p of front) {
      const v = VARIANT[p.id], text = v.name + (v.roster || !v.effort ? "" : ` ${v.effort}`), w = text.length * 6.4 + 4, x = px(p.x), y = py(p.score);
      const spots = [{ x: x - 8 - w, y: y - 18 }, { x: x + 8, y: y + 6 }, { x: x - 8 - w, y: y + 6 }, { x: x + 8, y: y - 18 }];
      const spot = spots.map((s) => ({ ...s, box: { x0: s.x, x1: s.x + w, y0: s.y, y1: s.y + 14 } }))
        .find((s) => s.box.x0 > L + 2 && s.box.x1 < W - R && s.box.y0 > T - 14 && !placed.some((b) => overlaps(b, s.box)));
      if (spot) { placed.push(spot.box); out.push({ id: p.id, text, x: spot.x + 2, y: spot.y + 7 }); }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, W, H, lo, hi, xmin, xmax]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), mx = e.clientX - box.left, my = e.clientY - box.top;
    let near: string | null = null, best = 26;
    for (const p of points) { const d = Math.hypot(px(p.x) - mx, py(p.score) - my); if (d < best) { best = d; near = p.id; } }
    setHover(near);
  };
  const hp = hover ? points.find((p) => p.id === hover) : undefined;

  return (
    <div className={`chart-card cost q-${task.question}`}>
      <h3><Rich parts={site.cost.title} /></h3>
      <div className="chart-controls">
        {TASKS.map((t) => (
          <button key={t.id} type="button" className={`pill q-${t.question}`} aria-pressed={t.id === taskId} onClick={() => { setTask(t.id); setHover(null); }}>
            <TaskIcon id={t.id} size={16} flat />{t.short}
          </button>
        ))}
        <span className="push"><Segmented label="Cost" value={axis} onChange={(a) => { setAxis(a); setHover(null); }} options={[["seconds", "Seconds"], ["usd", "Dollars"]]} /></span>
      </div>
      <div ref={ref} className="chart-box">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${task.label} on real footage: each variant's score against its ${axis === "usd" ? "cost" : "time"} per question`}
               onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <text x={0} y={11} className="axis-head">{task.short}, {task.unit}, on real footage</text>
            {yticks.map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} className="grid" />
                <text x={L - 8} y={py(v)} className="tick" textAnchor="end" dominantBaseline="central">{v}</text>
              </g>
            ))}
            {A.ticks.filter((v) => v >= xmin && v <= xmax).map((v) => (
              <g key={v}>
                <line x1={px(v)} x2={px(v)} y1={T} y2={H - B} className="grid" />
                <text x={px(v)} y={H - B + 16} className="tick" textAnchor="middle">{A.tick(v)}</text>
              </g>
            ))}
            <text x={(L + W - R) / 2} y={H - 6} className="axis-title" textAnchor="middle">{W < 620 ? A.short : A.title}</text>
            <line x1={L} x2={W - R} y1={py(floor)} y2={py(floor)} className="floorline" />
            <text x={W - R - 4} y={py(floor) - 6} className="floorlabel" textAnchor="end">blind floor {pts(floor)}</text>
            {families.map((g) => (
              <polyline key={VARIANT[g[0].id].base} points={g.map((p) => `${px(p.x)},${py(p.score)}`).join(" ")}
                        className={`family${hp && VARIANT[hp.id].base === VARIANT[g[0].id].base ? " on" : ""}`} />
            ))}
            <path d={stairs} className="stairs" />
            {points.map((p) => (
              <circle key={p.id} cx={px(p.x)} cy={py(p.score)} r={p.id === hover ? 6.5 : VARIANT[p.id].roster ? 4.5 : 3.6}
                      className={`cdot${VARIANT[p.id].roster ? "" : " other"}${p.id === hover ? " on" : ""}`} />
            ))}
            {names.map((n) => <text key={n.id} x={n.x} y={n.y} dominantBaseline="central" className="cname">{n.text}</text>)}
          </svg>
        )}
        {hp && (
          <div className="tip" style={{ left: Math.min(Math.max(px(hp.x), 120), W - 120), top: py(hp.score) }}>
            <b><Model id={hp.id} /></b>
            <span className="num">{pts(hp.score)} {task.unit}</span>
            <span className="num muted">{AXES.seconds.say(hp.c.seconds)} · {AXES.usd.say(hp.c.usd)} per question</span>
          </div>
        )}
      </div>
      <p className="legend">
        <span><i className="k dot acc" />The roster's variant</span>
        <span><i className="k ring acc" />Another reasoning effort</span>
        <span><i className="k line" />One model's efforts</span>
        <span><i className="k stair" />Pareto frontier</span>
        <span><i className="k dash" />Blind floor</span>
      </p>
    </div>
  );
}
