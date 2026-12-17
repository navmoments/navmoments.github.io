// The results: the paper's three findings, a card for each question; for the one open, the two pieces of evidence Fig. findings
// draws for it (site.json findings.panels), each model a hollow dot (the reference) joined to a filled one (its answers
// on what the evidence is about) with the 95% interval by walk, and the sentences of the paper that read them. Then
// the charts to read the results by: people against the best model, simulation against real footage, what a better
// answer costs.
import { useMemo, useState } from "react";
import { QUESTION, VARIANT, site } from "../lib/data";
import type { FindingPanel, QuestionId } from "../lib/types";
import { useWidth } from "../lib/useWidth";
import { Reveal, Rich, SectionHead } from "./parts";
import HumanChart from "./charts/HumanChart";
import SimRealChart from "./charts/SimRealChart";
import CostChart from "./charts/CostChart";
import "./findings.css";

const p100 = (v: number) => `${Math.round(100 * v)}`;

function Dumbbell({ panel }: { panel: FindingPanel }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<string | null>(null);
  const rows = useMemo(() => Object.entries(panel.rows).sort((a, b) => b[1].val - a[1].val), [panel]);
  const narrow = W < 520, L = narrow ? 112 : 168, R = narrow ? 44 : 64, rowH = 25, T = 26, H = T + rows.length * rowH + 8;
  const [lo, hi] = panel.range;
  const x = (v: number) => L + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (W - L - R);
  const ticks: number[] = [];
  const step = hi - lo > 0.6 ? 0.2 : 0.1;
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return (
    <div ref={ref} className="chart-box dumbbell">
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={`${panel.title}, ${panel.sub}: ${panel.filled} against ${panel.hollow}, per model`}
             onPointerLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={x(v)} x2={x(v)} y1={T - 6} y2={H - 6} className="grid" />
              <text x={x(v)} y={T - 12} className="tick" textAnchor="middle">{p100(v)}</text>
            </g>
          ))}
          {rows.map(([id, r], i) => {
            const v = VARIANT[id], y = T + i * rowH + rowH / 2, on = hover === id;
            return (
              <g key={id} className={`db-row${on ? " on" : ""}${hover && !on ? " dim" : ""}`} onPointerEnter={() => setHover(id)}>
                <rect x={0} y={y - rowH / 2} width={W} height={rowH} className="hit" />
                <foreignObject x={0} y={y - 9} width={L - 10} height={18}>
                  <span className="db-name"><span>{v.name}</span></span>
                </foreignObject>
                {r.ci && <rect x={x(r.ci[0])} y={y - 4} width={Math.max(1, x(r.ci[1]) - x(r.ci[0]))} height={8} rx={4} className="ci" />}
                <line x1={x(r.ref)} x2={x(r.val)} y1={y} y2={y} className="link" />
                <circle cx={x(r.ref)} cy={y} r={on ? 5.5 : 4.5} className="ref" />
                <circle cx={x(r.val)} cy={y} r={on ? 6 : 5} className="val" />
                <text x={W - R + 10} y={y} dominantBaseline="central" className="db-val">{p100(r.val)}<tspan className="db-ref"> / {p100(r.ref)}</tspan></text>
              </g>
            );
          })}
        </svg>
      )}
      <p className="legend">
        <span><i className="k dot acc" />{panel.filled}</span>
        <span><i className="k ring acc" />{panel.hollow}</span>
        <span><i className="k ci" />95% interval by walk</span>
        <span className="muted">{panel.title}, {panel.sub}</span>
      </p>
    </div>
  );
}

export default function Results() {
  const F = site.findings;
  const [q, setQ] = useState<QuestionId>(F.cards[0].question);
  const panels = F.panels.filter((p) => p.question === q);
  const [tag, setTag] = useState<Record<QuestionId, string>>({ now: "a", next: "c", sofar: "e" });
  const panel = panels.find((p) => p.tag === tag[q]) ?? panels[0];
  const card = F.cards.find((c) => c.question === q)!;
  return (
    <section className="section" id="results">
      <div className="wrap">
        <SectionHead eyebrow="What the scores show" title="Results">
          <p className="lead"><Rich parts={site.leads.findings} /></p>
        </SectionHead>
        <Reveal className="fx">
          <div className="fx-cards" role="tablist" aria-label="Findings">
            {F.cards.map((f, i) => (
              <button key={f.question} type="button" role="tab" aria-selected={f.question === q} className={`fx-card q-${f.question}`} onClick={() => setQ(f.question)}>
                <span className="fl">Finding {i + 1}<i>{QUESTION[f.question].label}</i></span>
                <span className="claim">{f.claim}</span>
              </button>
            ))}
          </div>
          <div key={q} className={`fx-body q-${q}`}>
            <div className="fx-panels" role="group" aria-label="Evidence">
              {panels.map((p) => (
                <button key={p.tag} type="button" aria-pressed={p.tag === panel.tag} onClick={() => setTag((t) => ({ ...t, [q]: p.tag }))}>
                  <b>{p.tag}</b>{p.title}<i>{p.filled} vs {p.hollow}</i>
                </button>
              ))}
            </div>
            <Dumbbell panel={panel} />
            <ul className="fx-evidence">{card.evidence.map((s, j) => <li key={j}><Rich parts={s} /></li>)}</ul>
            <p className="note"><Rich parts={F.figure.note ?? []} /></p>
          </div>
        </Reveal>
        <div className="chart-grid">
          <Reveal><HumanChart /></Reveal>
          <Reveal><SimRealChart /></Reveal>
          <Reveal className="wide"><CostChart /></Reveal>
        </div>
      </div>
    </section>
  );
}
