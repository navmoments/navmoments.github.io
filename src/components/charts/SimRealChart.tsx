// Simulation against real footage (simreal_models.json, simreal_tau.json): for one pair of sets, every model of the
// roster as a line from its score in the simulated set to its score on real footage, with both settings' blind floors
// as a dashed line among them, and the rank agreement the paper reports (Kendall's tau-b with its interval).
import { useState } from "react";
import { corr, pts, site, TASK, VARIANT } from "../../lib/data";
import { spread, useWidth } from "../../lib/useWidth";
import { Rich, TaskIcon } from "../parts";

export default function SimRealChart() {
  const rows = site.simreal.rows;
  const [k, setK] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [ref, W] = useWidth();
  const row = rows[k], task = TASK[row.task];

  const narrow = W < 440, H = 420, top = 36, bottom = 16, labelW = narrow ? 138 : 200;
  const xs = narrow ? 62 : 78, xr = Math.max(xs + 60, W - labelW);
  const floor = row.floor.sim != null && row.floor.real != null ? { id: "floor", sim: row.floor.sim, real: row.floor.real } : null;
  const lines = [...row.models, ...(floor ? [floor] : [])];
  const all = lines.flatMap((m) => [m.sim, m.real]);
  const lo = Math.max(0, Math.floor((Math.min(...all) - 2) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max(...all) + 2) / 10) * 10);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const ticks = Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + 10 * i);
  const labels = spread(lines.map((m) => ({ ...m, y: y(m.real) })), 17, top - 4, H - 6);

  return (
    <div className={`chart-card simreal q-${task.question}`}>
      <h3>{site.simreal.title}</h3>
      <p className="chart-lead"><Rich parts={site.simreal.lead} /></p>
      <div className="chart-controls">
        {rows.map((r, i) => (
          <button key={r.label} type="button" className={`pill q-${TASK[r.task].question}`} aria-pressed={i === k} onClick={() => { setK(i); setHover(null); }}>
            <TaskIcon id={r.task} size={16} flat />{r.label}
          </button>
        ))}
      </div>
      <p className="tau num">
        <span className="what">Kendall's τ<sub>b</sub></span> <b>{corr(row.tau)}</b>
        <span>95% interval {corr(row.lo)} to {corr(row.hi)}, {row.n} models</span>
      </p>
      <div ref={ref} className="chart-box">
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${row.label}: each model's score in the simulated set and on real footage`}
               onPointerLeave={() => setHover(null)}>
            {ticks.map((v) => (
              <g key={v}>
                <line x1={34} x2={xr} y1={y(v)} y2={y(v)} className="grid" />
                <text x={26} y={y(v)} className="tick" textAnchor="end" dominantBaseline="central">{v}</text>
              </g>
            ))}
            <text x={xs} y={14} className="axis-head" textAnchor="middle">{narrow ? "Simulated" : "Simulated set"}</text>
            <text x={xr} y={14} className="axis-head" textAnchor="middle">{narrow ? "Real" : "Real footage"}</text>
            <line x1={xs} x2={xs} y1={top - 8} y2={H - bottom + 4} className="axis" />
            <line x1={xr} x2={xr} y1={top - 8} y2={H - bottom + 4} className="axis" />
            {labels.map((m) => {
              const v = VARIANT[m.id], on = hover === m.id, dim = hover && !on;
              return (
                <g key={m.id} className={`sline${m.id === "floor" ? " floor" : ""}${on ? " on" : ""}${dim ? " dim" : ""}${v && v.open ? " open" : ""}`}
                   onPointerEnter={() => setHover(m.id)} onClick={() => setHover(on ? null : m.id)}>
                  <line x1={xs} x2={xr} y1={y(m.sim)} y2={y(m.real)} className="hit" />
                  <line x1={xs} x2={xr} y1={y(m.sim)} y2={y(m.real)} className="ln" />
                  {m.id !== "floor" && <circle cx={xs} cy={y(m.sim)} r={on ? 4.5 : 3.2} className="pt" />}
                  {m.id !== "floor" && <circle cx={xr} cy={y(m.real)} r={on ? 4.5 : 3.2} className="pt" />}
                  <path d={`M${xr + 6} ${y(m.real)} L${xr + 16} ${m.at}`} className="lead" />
                  <text x={xr + 20} y={m.at} dominantBaseline="central" className="lbl">
                    {v ? v.name : "Blind floor"}{(!narrow || on) && <tspan dx="7" className="val">{pts(m.real)}</tspan>}
                  </text>
                  {on && <text x={xs - 9} y={y(m.sim)} textAnchor="end" dominantBaseline="central" className="lbl sim">{pts(m.sim)}</text>}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="legend">
        <span><i className="k dot" />Proprietary</span>
        <span><i className="k ring" />Open weights</span>
        <span><i className="k dash" />Blind floor</span>
        <span className="muted">{task.label}, {task.unit}</span>
      </p>
    </div>
  );
}
