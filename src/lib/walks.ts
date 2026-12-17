// The walks the page plays (walks.json, scripts/build_walks.py): their moments, where the walk is at a frame, and how
// a question's answers are scored, as the benchmark scores them.
import walksJson from "../data/walks.json";
import { ROSTER, TASK, asset } from "./data";
import type { Item, Key, QuestionId, Shape, Walk, XY } from "./types";

export const WALKS = (walksJson as unknown as { walks: Walk[] }).walks;

/** the questions asked at one frame about one of the three questions */
export interface Moment { key: string; walk: Walk; frame: number; question: QuestionId; items: Item[] }

export function momentsOf(w: Walk): Moment[] {
  const by = new Map<string, Moment>();
  for (const it of w.items) {
    const question = TASK[it.task].question, key = `${w.id}:${question}:${it.frame}`;
    if (!by.has(key)) by.set(key, { key, walk: w, frame: it.frame, question, items: [] });
    by.get(key)!.items.push(it);
  }
  return [...by.values()].sort((a, b) => a.frame - b.frame);
}
export const MOMENTS = Object.fromEntries(WALKS.map((w) => [w.id, momentsOf(w)])) as Record<string, Moment[]>;

// frame n of the walk is frame n - from of its video
export const timeOf = (w: Walk, frame: number) => (frame - w.from + 0.5) / w.fps;
export const frameOf = (w: Walk, time: number) => Math.min(w.to, Math.max(w.from, w.from + Math.floor(time * w.fps)));
/** seconds of the walk since the clip began, at the walk's own pace */
export const walkSeconds = (w: Walk, frame: number) => (frame - w.from) / w.rate;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** the step of the recorded plan under way at a frame: -1 before the route starts, or on a walk without one */
export function stepAt(w: Walk, frame: number) {
  if (!w.route || frame < w.route.start) return -1;
  const k = w.route.steps.findIndex((s) => frame <= s.end);
  return k < 0 ? w.route.steps.length - 1 : k;
}
/** metres walked along the route by a frame (null on a walk without one) */
export function metresAt(w: Walk, frame: number) {
  if (!w.route) return null;
  const m = w.route.metres, i = Math.min(Math.max(frame - m.from, 0), m.values.length - 1);
  return m.values[i] - m.values[0];
}

export const still = (w: Walk, frame: number) => asset(`img/walk/${w.id}-${frame}.webp`);

// ---- a drawn path against an embodiment's key (Draw a path), as the evaluator's physical checks read it
// (benchmark/navbench_eval/trajectory_validity.py): at least 98% of its centre line on the usable ground, hidden ground
// included; no more than 6 px of it inside the footprint of an object standing there; no edge that stops it crossed ----
function inPoly(poly: XY[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const onShapes = (shapes: Shape[], x: number, y: number) =>
  shapes.some((s) => inPoly(s.pts, x, y) && !s.holes.some((h) => inPoly(h, x, y)));
const cross = (a: XY, b: XY, c: XY, d: XY) => {
  const o = (p: XY, q: XY, r: XY) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
};
export const MIN_ON_GROUND = 0.98, FOOTPRINT_PX = 6;

/** the stretches of a polyline on and off the key, tested every pixel along its centre line, and its verdict */
export function onGround(key: Key, line: XY[]) {
  const runs: { on: boolean; pts: XY[] }[] = [];
  let n = 0, off = 0, inside = 0, crossed = false;
  const add = (p: XY, on: boolean) => {
    const last = runs[runs.length - 1];
    if (last && last.on === on) last.pts.push(p);
    else runs.push({ on, pts: last ? [last.pts[last.pts.length - 1], p] : [p] });
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    if (key.edges.some((e) => e.slice(1).some((q, j) => cross(a, b, e[j], q)))) crossed = true;
    for (let t = i === 1 ? 0 : 1; t <= k; t++) {
      const p: XY = [a[0] + ((b[0] - a[0]) * t) / k, a[1] + ((b[1] - a[1]) * t) / k];
      const ground = onShapes(key.ground, p[0], p[1]), foot = key.footprints.some((f) => inPoly(f, p[0], p[1]));
      n++; if (!ground) off++; if (foot) inside++;
      add(p, ground && !foot);
    }
  }
  const why = (n - off) / Math.max(1, n) < MIN_ON_GROUND ? "off" : crossed || inside > FOOTPRINT_PX * (key.px ?? 1) ? "through" : null;
  return { runs, legal: why === null, why };
}

// ---- answers ----
/** a person's answer to one question: a path drawn (or none: the goal is out of reach), a verdict, a candidate or a
 * step, or the candidates marked */
export type Pick = boolean | number | number[] | { path: XY[] } | "unreachable";

export function f1(picked: number[], truth: number[]) {
  const hit = picked.filter((p) => truth.includes(p)).length;
  if (!picked.length || !hit) return 0;
  const p = hit / picked.length, r = hit / truth.length;
  return (2 * p * r) / (p + r);
}

/** a person's answer scored as the benchmark scores a model's: right, or (frontiers) its F1; a drawn path is right when
 * it stays on the embodiment's usable ground (the models' strict verdict also asks them to mark its hidden stretches) */
export function scorePick(it: Item, pick: Pick): number {
  switch (it.task) {
    case "draw":
      if (pick === "unreachable") return it.reach ? 0 : 1;
      return it.reach && typeof pick === "object" && "path" in pick && onGround(it.mask, pick.path).legal ? 1 : 0;
    case "judge": return pick === it.truth ? 1 : 0;
    case "openings": return f1(pick as number[], it.truth);
    case "goal": case "step": case "left": return pick === it.truth ? 1 : 0;
  }
}

/** the roster's answers to one question, right ones first, in the roster's order otherwise */
export function rosterAnswers<T extends Item>(it: T) {
  const out = ROSTER.filter((v) => it.models[v.id]).map((v) => ({ v, m: it.models[v.id] as T["models"][string] }));
  return out.sort((a, b) => b.m.ok - a.m.ok);
}
export const rightCount = (it: Item) => Object.values(it.models).filter((m) => m.ok >= 1 - 1e-9).length;
