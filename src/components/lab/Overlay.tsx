// What a question draws on its frame, in the page's pixels (the frame 960 wide, as tall as it is): the markers and the path as the prompt
// gives them, the candidate edges numbered, and, once the answer is shown, the key (the embodiment's usable ground,
// the frontiers) and the answer of the model the pointer is on.
import type { PointerEvent } from "react";
import type { Candidate, Item, Key, Seg, Shape, XY } from "../../lib/types";
import { onGround, type Pick } from "../../lib/walks";
import "./overlay.css";

export const W = 960;
const PALETTE = ["#ff6b6b", "#ffd166", "#06d6a0", "#4cc9f0", "#c77dff", "#ff9f43", "#a3e635", "#ff8fab", "#5eead4", "#fca5a5",
                 "#93c5fd", "#fde047", "#f0abfc", "#86efac", "#fdba74", "#67e8f9", "#d8b4fe", "#bef264", "#fda4af", "#7dd3fc"];
export const candColor = (k: number) => PALETTE[k % PALETTE.length];

const pts = (p: XY[]) => p.map(([x, y]) => `${x},${y}`).join(" ");
const ring = (d: XY[]) => `M${d.map(([x, y]) => `${x} ${y}`).join("L")}Z`;

export function MaskLayer({ shapes, body }: { shapes: Shape[]; body: string }) {
  return (
    <g className={`ov-mask body-${body}`}>
      {shapes.map((s, i) => <path key={i} d={ring(s.pts) + s.holes.map(ring).join("")} fillRule="evenodd" />)}
    </g>
  );
}

/** where objects stand on the ground (a path may not run through them), and the edges that stop the embodiment */
export function Footprints({ mask }: { mask: Key }) {
  return (
    <g className="ov-blocks">
      {mask.footprints.map((f, i) => <path key={`f${i}`} d={ring(f)} className="foot" />)}
      {mask.edges.map((e, i) => <polyline key={`e${i}`} points={pts(e)} className="edge" />)}
    </g>
  );
}

/** a path as a list of stretches, the hidden ones dashed */
export function PathLayer({ segs, tone = "given" }: { segs: Seg[]; tone?: string }) {
  return (
    <g className={`ov-path ${tone}`}>
      {segs.map((s, i) => <polyline key={`c${i}`} className="casing" points={pts(s.pts)} />)}
      {segs.map((s, i) => <polyline key={`l${i}`} className={s.occ ? "hid" : "vis"} points={pts(s.pts)} />)}
    </g>
  );
}

export function Markers({ start, goal, hidden }: { start: XY; goal: XY; hidden: boolean }) {
  return (
    <g className="ov-markers">
      <circle cx={start[0]} cy={start[1]} r="9" className="start" />
      {hidden
        ? <path d={`M${goal[0]} ${goal[1] - 11}L${goal[0] + 11} ${goal[1]}L${goal[0]} ${goal[1] + 11}L${goal[0] - 11} ${goal[1]}Z`} className="goal" />
        : <circle cx={goal[0]} cy={goal[1]} r="9" className="goal" />}
    </g>
  );
}

const longest = (c: Candidate) => c.reduce((a, b) => (len(b) > len(a) ? b : a));
const len = (f: XY[]) => f.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - f[i][0], p[1] - f[i][1]), 0);
function middle(f: XY[]): XY {
  let left = len(f) / 2;
  for (let i = 1; i < f.length; i++) {
    const d = Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]);
    if (d >= left) { const u = left / (d || 1); return [f[i - 1][0] + u * (f[i][0] - f[i - 1][0]), f[i - 1][1] + u * (f[i][1] - f[i - 1][1])]; }
    left -= d;
  }
  return f[f.length - 1];
}

/** the candidate edges, numbered from 1 as the prompt numbers them; each a button while they can be picked */
export function Candidates({ cands, picked, truth, model, onPick }: {
  cands: Candidate[]; picked: number[]; truth?: number[]; model?: number[]; onPick?: (k: number) => void;
}) {
  return (
    <g className={`ov-cands${truth ? " shown" : ""}`}>
      {cands.map((c, i) => {
        const k = i + 1, on = picked.includes(k), key = truth?.includes(k), by = model?.includes(k);
        const cls = ["cand", on && "on", key && "key", truth && !key && "off", by && "by"].filter(Boolean).join(" ");
        const at = middle(longest(c));
        return (
          <g key={k} className={cls} style={{ ["--cc" as string]: candColor(i) }}
             onClick={onPick ? () => onPick(k) : undefined} role={onPick ? "button" : undefined} aria-label={onPick ? `Edge ${k}` : undefined}
             aria-pressed={onPick ? on : undefined}>
            {c.map((f, j) => <polyline key={`h${j}`} className="hit" points={pts(f)} />)}
            {c.map((f, j) => <polyline key={`c${j}`} className="casing" points={pts(f)} />)}
            {c.map((f, j) => <polyline key={`l${j}`} className="line" points={pts(f)} />)}
            <g transform={`translate(${at[0]} ${at[1]})`} className="badge">
              <circle r="11" />
              <text dominantBaseline="central" textAnchor="middle">{k}</text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/** the person's path while it is drawn, and once checked, its stretches off the usable ground in red */
function Drawn({ line, mask, checked }: { line: XY[]; mask: Key; checked: boolean }) {
  if (line.length < 2) return line.length ? <circle cx={line[0][0]} cy={line[0][1]} r="4" className="ov-you-pt" /> : null;
  if (!checked) return (
    <g className="ov-you">
      <polyline className="casing" points={pts(line)} />
      <polyline className="line" points={pts(line)} />
      {line.slice(1, -1).map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" className="pt" />)}
    </g>
  );
  const { runs } = onGround(mask, line);
  return (
    <g className="ov-you checked">
      <polyline className="casing" points={pts(line)} />
      {runs.map((r, i) => <polyline key={i} className={r.on ? "line" : "line off"} points={pts(r.pts)} />)}
    </g>
  );
}

export interface OverlayState { pick?: Pick; revealed: boolean; hover: string | null; draft: XY[] }

export function Overlay({ item, h, mask, state, onPoint, onCand }: {
  item: Item; h: number; mask: Key | null; state: OverlayState; onPoint?: (p: XY) => void; onCand?: (k: number) => void;
}) {
  const { revealed, hover } = state;
  const click = (e: PointerEvent<SVGSVGElement>) => {
    if (!onPoint) return;
    const b = e.currentTarget.getBoundingClientRect();
    onPoint([Math.round(((e.clientX - b.left) / b.width) * W), Math.round(((e.clientY - b.top) / b.height) * h)]);
  };
  let body = null;
  switch (item.task) {
    case "draw": {
      const m = hover ? item.models[hover] : null;
      const picked = state.pick && typeof state.pick === "object" && "path" in state.pick ? state.pick.path : null;
      body = (
        <>
          {revealed && <MaskLayer shapes={item.mask.ground} body={item.body} />}
          {revealed && <Footprints mask={item.mask} />}
          {m?.path && m.path.length > 0 && <PathLayer segs={m.path} tone={m.ok ? "model ok" : "model bad"} />}
          <Drawn line={picked ?? state.draft} mask={item.mask} checked={revealed && !!picked} />
          <Markers start={item.start} goal={item.goal} hidden={item.hidden} />
        </>
      );
      break;
    }
    case "judge": {
      const ends = item.path.flatMap((s) => s.pts);
      body = (
        <>
          {revealed && mask && <MaskLayer shapes={mask.ground} body={item.body} />}
          {revealed && mask && <Footprints mask={mask} />}
          <PathLayer segs={item.path} />
          {ends.length > 1 && <Markers start={ends[0]} goal={ends[ends.length - 1]} hidden={item.path[item.path.length - 1].occ} />}
        </>
      );
      break;
    }
    case "openings": {
      const m = hover ? item.models[hover] : null;
      body = <Candidates cands={item.cands} picked={(state.pick as number[] | undefined) ?? []} truth={revealed ? item.truth : undefined}
                         model={m?.a} onPick={revealed ? undefined : onCand} />;
      break;
    }
    case "goal": {
      const m = hover ? item.models[hover] : null;
      body = <Candidates cands={item.cands} picked={typeof state.pick === "number" ? [state.pick] : []} truth={revealed ? [item.truth] : undefined}
                         model={m?.a != null ? [m.a] : undefined} onPick={revealed ? undefined : onCand} />;
      break;
    }
    default:
      return null;
  }
  return (
    <svg className={`overlay${onPoint ? " drawing" : ""}`} viewBox={`0 0 ${W} ${h}`} onPointerDown={click} aria-hidden={!onPoint && !onCand}>
      {body}
    </svg>
  );
}
