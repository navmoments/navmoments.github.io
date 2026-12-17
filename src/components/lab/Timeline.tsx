// The walk along one line: a lane for each question with its moments, the recorded plan's steps under them (on a walk
// with a plan), the frames
// the model is shown when a question about the walk so far is open, and where the walk is now. Click or drag to move
// along it; a moment opens its questions.
import { useRef, type PointerEvent } from "react";
import { QUESTIONS } from "../../lib/data";
import type { Walk } from "../../lib/types";
import { spread, useWidth } from "../../lib/useWidth";
import { clock, walkSeconds, type Moment } from "../../lib/walks";

export function Timeline({ walk, frame, moments, active, done, seen, steps: showSteps, onSeek, onOpen }: {
  walk: Walk; frame: number; moments: Moment[]; active: string | null; done: Record<string, "all" | "some">;
  seen: number[] | null; steps: boolean; onSeek: (frame: number) => void; onOpen: (m: Moment) => void;
}) {
  const [ref, Wd] = useWidth();
  const drag = useRef(false);
  const lanes = QUESTIONS.filter((q) => moments.some((m) => m.question === q.id));
  const narrow = Wd < 560, L = narrow ? 8 : 70, R = 8, laneH = 18, top = 6;
  const route = walk.route, barY = top + lanes.length * laneH + 4, barH = route ? 20 : 6, H = barY + barH + 20;
  const x = (f: number) => L + ((f - walk.from) / (walk.to - walk.from)) * (Wd - L - R);
  const fAt = (px: number) => Math.round(walk.from + ((px - L) / (Wd - L - R)) * (walk.to - walk.from));
  const steps = route?.steps ?? [];
  const ticks: number[] = [];
  for (let s = 0; s <= walkSeconds(walk, walk.to); s += narrow ? 20 : 10) ticks.push(s);

  // moments close together on a lane are set apart, each over a tick where it really is
  const placed = lanes.flatMap((q) => spread(moments.filter((m) => m.question === q.id).map((m) => ({ m, y: x(m.frame) })), 15, L, Wd - R));

  const seek = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    onSeek(Math.min(walk.to, Math.max(walk.from, fAt(e.clientX - b.left))));
  };
  return (
    <div ref={ref} className="timeline">
      {Wd > 0 && (
        <svg width={Wd} height={H} role="slider" aria-label="Where the walk is" aria-valuemin={walk.from} aria-valuemax={walk.to} aria-valuenow={frame}
             aria-valuetext={clock(walkSeconds(walk, frame))} tabIndex={0}
             onKeyDown={(e) => { if (e.key === "ArrowRight") onSeek(Math.min(walk.to, frame + 5)); else if (e.key === "ArrowLeft") onSeek(Math.max(walk.from, frame - 5)); }}
             onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); seek(e); }}
             onPointerMove={(e) => { if (drag.current) seek(e); }}
             onPointerUp={() => { drag.current = false; }}>
          {lanes.map((q, i) => (
            <g key={q.id} className={`lane q-${q.id}`}>
              <line x1={L} x2={Wd - R} y1={top + i * laneH + laneH / 2} y2={top + i * laneH + laneH / 2} className="lane-line" />
              {!narrow && <text x={L - 10} y={top + i * laneH + laneH / 2} textAnchor="end" dominantBaseline="central" className="lane-label">{q.label}</text>}
            </g>
          ))}
          {!route && <rect x={x(walk.from)} y={barY} width={x(walk.to) - x(walk.from)} height={barH} rx={3} className="track" />}
          {route && !showSteps && (
            <g className="steps hidden">
              <rect x={x(walk.from)} y={barY} width={x(walk.to) - x(walk.from)} height={barH} />
              <text x={(x(walk.from) + x(walk.to)) / 2} y={barY + barH / 2} textAnchor="middle" dominantBaseline="central">the plan's steps are hidden: they give away the answers</text>
            </g>
          )}
          {route && showSteps && <g className="steps">
            <rect x={x(walk.from)} y={barY} width={Math.max(0, x(route.start) - x(walk.from))} height={barH} className="pre" />
            {steps.map((s, i) => {
              const a = x(i ? steps[i - 1].end : route.start), b = x(Math.min(s.end, walk.to)), on = frame > (i ? steps[i - 1].end : route.start) && frame <= s.end;
              return (
                <g key={i} className={`step${i % 2 ? " odd" : ""}${on ? " on" : ""}`}>
                  <rect x={a} y={barY} width={Math.max(0, b - a)} height={barH} />
                  {b - a > 18 && <text x={(a + b) / 2} y={barY + barH / 2} textAnchor="middle" dominantBaseline="central">{narrow || b - a < 64 ? i : `step ${i}`}</text>}
                </g>
              );
            })}
            {steps[steps.length - 1].end < walk.to && <rect x={x(steps[steps.length - 1].end)} y={barY} width={x(walk.to) - x(steps[steps.length - 1].end)} height={barH} className="pre" />}
          </g>}
          {seen && <g className="seen">{seen.map((f) => <line key={f} x1={x(f)} x2={x(f)} y1={barY - 3} y2={barY + barH + 3} />)}</g>}
          {ticks.map((s) => (
            <text key={s} x={x(walk.from + s * walk.rate)} y={barY + barH + 13} className="tick" textAnchor="middle">{clock(s)}</text>
          ))}
          <g className="head" transform={`translate(${x(frame)} 0)`}>
            <line y1={2} y2={barY + barH + 2} />
            <circle cy={barY + barH / 2} r="5" />
          </g>
          {placed.map(({ m, at, y: t }) => {
            const i = lanes.findIndex((q) => q.id === m.question), cy = top + i * laneH + laneH / 2;
            return Math.abs(at - t) > 0.5 ? <line key={`t${m.key}`} x1={t} x2={t} y1={cy - 4} y2={cy + 4} className={`mo-at q-${m.question}`} /> : null;
          })}
          {placed.map(({ m, at }) => {
            const i = lanes.findIndex((q) => q.id === m.question), cy = top + i * laneH + laneH / 2, on = m.key === active;
            return (
              <g key={m.key} className={`mo q-${m.question}${on ? " on" : ""}${done[m.key] ? ` done ${done[m.key]}` : ""}`}
                 transform={`translate(${at} ${cy})`}
                 onPointerDown={(e) => { e.stopPropagation(); onOpen(m); }} role="button" aria-label={`${m.question} question at ${clock(walkSeconds(walk, m.frame))}`}>
                <circle r="8" className="hit" />
                <circle r={on ? 7.5 : 5.5} className="dot" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
