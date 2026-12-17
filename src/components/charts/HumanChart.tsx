// People against the best model and the blind floor, on the same questions (the paper's tab:human, human.json): one
// line per task from 0 to 100 points, the floor a tick, the best model and the people's mean as dots, the gap between
// them drawn.
import { pts, site, TASK, VARIANT } from "../../lib/data";
import { Rich, TaskIcon } from "../parts";

export default function HumanChart() {
  const H = site.human;
  return (
    <div className="chart-card human">
      <h3><Rich parts={H.title} /></h3>
      <ul className="hrows">
        {H.rows.map((r) => {
          const t = TASK[r.task], m = VARIANT[r.best_model];
          const lo = Math.min(r.best, r.people), hi = Math.max(r.best, r.people);
          return (
            <li key={r.task} className={`q-${t.question}`}>
              <span className="hname">
                <TaskIcon id={t.id} size={18} flat />
                <span>{t.short}<span className="hbest">{m.name}</span></span>
              </span>
              <span className="htrack">
                <i className="hfloor" style={{ left: `${r.floor}%` }} data-tip={`blind floor ${pts(r.floor)}`} />
                <i className="hgap" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
                <i className="hdot best" style={{ left: `${r.best}%` }}><b className="num">{pts(r.best)}</b></i>
                <i className="hdot people" style={{ left: `${r.people}%` }}><b className="num">{pts(r.people)}</b></i>
              </span>
            </li>
          );
        })}
        <li className="haxis" aria-hidden="true">
          <span />
          <span className="htrack">{[0, 25, 50, 75, 100].map((v) => <i key={v} className="num" style={{ left: `${v}%` }}>{v}</i>)}</span>
        </li>
      </ul>
      <p className="legend">
        <span><i className="k people" />People</span>
        <span><i className="k best" />Best model</span>
        <span><i className="k floor" />Blind floor</span>
      </p>
      <p className="note"><Rich parts={H.note ?? []} /> <span className="num">{H.rows.map((r) => `${TASK[r.task].short}: ${r.n}`).join("; ")}.</span></p>
    </div>
  );
}
