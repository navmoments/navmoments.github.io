// The leaderboard: the paper's main table (Results/derived/tasks_table.json through site.json). Read one task (or the
// mean of the six) as a ranking, each model a bar against the task's blind floor, with its six scores beside it; or
// the whole table, sortable. Rows are the roster, or every reasoning effort its models ran at; real footage or the
// simulated set. A score at or below the floor is grey, as in the paper.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { pts, QUESTIONS, site, TASK, TASKS, tasksOf } from "../lib/data";
import type { Setting, TaskId } from "../lib/types";
import { Model, Reveal, Rich, SectionHead, Segmented, Switch, TaskIcon } from "./parts";
import "./leaderboard.css";

const SETTING: Record<Setting, string> = { real: "Real footage", sim: "Simulated set" };
type ColKey = TaskId | "mean";
interface Col { key: string; task: TaskId | null; setting: Setting; q?: string }
const value = (task: TaskId | null, setting: Setting, id: string) => (task ? site.scores[setting][task][id] : site.mean[setting][id]);
const floorOf = (task: TaskId | null, setting: Setting) => (task ? TASK[task].floor[setting] : null);

// rows glide to their new places when the order changes
function useFlip(deps: unknown[]) {
  const body = useRef<HTMLElement>(null), seen = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const rows = [...el.querySelectorAll<HTMLElement>("[data-id]")];
    const now = new Map(rows.map((r) => [r.dataset.id!, r.offsetTop]));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const r of rows) {
        const was = seen.current.get(r.dataset.id!), is = now.get(r.dataset.id!)!;
        if (was == null) r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
        else if (Math.abs(was - is) > 1) r.animate([{ transform: `translateY(${was - is}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.2,.7,.2,1)" });
      }
    }
    seen.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return body;
}

function useRows(group: string, efforts: boolean) {
  return useMemo(() => site.variants.filter((v) => (efforts || v.roster) && (group === "all" || (group === "open") === v.open)), [group, efforts]);
}

// ---- one task as a ranking ----
function Ranking({ col, setCol, setting, group, efforts }: { col: ColKey; setCol: (c: ColKey) => void; setting: Setting; group: string; efforts: boolean }) {
  const task = col === "mean" ? null : col;
  const shown = useRows(group, efforts);
  const rows = useMemo(() => [...shown].filter((v) => value(task, setting, v.id) != null)
    .sort((a, b) => value(task, setting, b.id)! - value(task, setting, a.id)!), [shown, task, setting]);
  const missing = shown.length - rows.length;
  const f = floorOf(task, setting);
  const body = useFlip([rows, setting, col]);
  const q = task ? TASK[task].question : null;
  return (
    <div className={`ranking${q ? ` q-${q}` : " mean"}`}>
      <div className="rank-head">
        <span className="rh-what">{task ? <><TaskIcon id={task} size={22} flat /><b>{TASK[task].label}</b><i>{TASK[task].unit}</i></> : <><b>Mean of the six tasks</b><i>points</i></>}</span>
        <span className="rh-set">{SETTING[setting]}</span>
      </div>
      <div className="rank-scale num" aria-hidden="true">
        <span className="lbl-name" />
        <span className="track">
          {[0, 25, 50, 75, 100].map((v) => <i key={v} style={{ left: `${v}%` }}>{v}</i>)}
          {f?.points != null && <b className="floor-tag" style={{ left: `${f.points}%` }}>blind floor {pts(f.points)}</b>}
        </span>
        <span className="lbl-spark">six tasks</span>
      </div>
      <ol className="rank-rows" ref={body as RefObject<HTMLOListElement>}>
        {rows.map((v, i) => {
          const s = value(task, setting, v.id)!, low = f?.points != null && s <= f.points;
          return (
            <li key={v.id} data-id={v.id} className={low ? "low" : undefined}>
              <span className="pos num">{i + 1}</span>
              <span className="who"><Model id={v.id} />{v.open && <span className="open">open</span>}</span>
              <span className="track">
                {f?.points != null && <i className="floor" style={{ left: `${f.points}%` }} />}
                <span className="bar" style={{ width: `${s}%` }}><b className="num">{pts(s)}</b></span>
              </span>
              <span className="spark" aria-label={`${v.short}: the six task scores`}>
                {TASKS.map((t) => {
                  const x = site.scores[setting][t.id][v.id], fl = t.floor[setting].points;
                  return (
                    <button key={t.id} type="button" className={`q-${t.question}${t.id === task ? " on" : ""}${x != null && fl != null && x <= fl ? " low" : ""}`}
                            onClick={() => setCol(t.id)} data-tip={`${t.short}: ${pts(x)}`} aria-label={`${t.short}: ${pts(x)}`}>
                      <i style={{ height: `${Math.max(4, x ?? 0)}%` }} />
                    </button>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ol>
      {missing > 0 && <p className="note">{missing} {missing === 1 ? "variant has" : "variants have"} no score here.</p>}
    </div>
  );
}

// ---- the whole table ----
function SortButton({ col, sort, onSort, children }: { col: Col; sort: { key: string; dir: string }; onSort: (k: string) => void; children: ReactNode }) {
  const on = sort.key === col.key;
  return (
    <button type="button" className={`sort${on ? " on" : ""}`} onClick={() => onSort(col.key)}
            aria-label={`Sort by ${col.task ? TASK[col.task].label : "the mean"}, ${SETTING[col.setting].toLowerCase()}`}>
      {children}
      <svg className={`arrow${on && sort.dir === "asc" ? " up" : ""}`} width="9" height="9" viewBox="0 0 9 9" aria-hidden="true"><path d="M1 2.5h7L4.5 7.5Z" fill="currentColor" /></svg>
    </button>
  );
}

function Table({ setting, group, efforts }: { setting: Setting | "both"; group: string; efforts: boolean }) {
  const [sort, setSort] = useState({ key: "mean:real", dir: "desc" });
  const settings: Setting[] = setting === "both" ? ["real", "sim"] : [setting];
  const cols: Col[] = useMemo(() => [
    ...TASKS.flatMap((t) => settings.map((s) => ({ key: `${t.id}:${s}`, task: t.id, setting: s, q: t.question }))),
    ...settings.map((s) => ({ key: `mean:${s}`, task: null, setting: s })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [setting]);
  const sortCol = cols.find((c) => c.key === sort.key) || cols.find((c) => c.key.startsWith(sort.key.split(":")[0] + ":"))!;
  const shown = useRows(group, efforts);
  const rows = useMemo(() => {
    const sign = sort.dir === "desc" ? -1 : 1;
    return [...shown].sort((a, b) => {
      const x = value(sortCol.task, sortCol.setting, a.id), y = value(sortCol.task, sortCol.setting, b.id);
      return x == null ? 1 : y == null ? -1 : sign * (x - y);
    });
  }, [shown, sort, sortCol]);
  const best = useMemo(() => Object.fromEntries(cols.map((c) => [c.key, Math.max(...rows.map((r) => value(c.task, c.setting, r.id) ?? -Infinity))])), [cols, rows]);
  const floorAt = useMemo(() => {
    const f = floorOf(sortCol.task, sortCol.setting);
    if (!f || f.points == null) return 0;
    const above = (id: string) => { const v = value(sortCol.task, sortCol.setting, id); return v != null && v > f.points!; };
    return sort.dir === "desc" ? rows.filter((r) => above(r.id)).length : rows.length - rows.filter((r) => above(r.id)).length;
  }, [rows, sortCol, sort.dir]);
  const onSort = (key: string) => setSort((s) => (s.key === key ? { key, dir: s.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  const body = useFlip([rows, floorAt, setting]);

  const cell = (c: Col, id: string) => {
    const v = value(c.task, c.setting, id), f = floorOf(c.task, c.setting);
    if (v == null) return <td key={c.key} className="score none"><span className="v">–</span></td>;
    if (!c.task) return <td key={c.key} className={`score mean${v >= best[c.key] ? " best" : ""}`}><span className="v">{pts(v)}</span></td>;
    if (f && f.points != null && v <= f.points) return <td key={c.key} className="score low"><span className="v">{pts(v)}</span></td>;
    const fp = f?.points ?? 0, t = best[c.key] > fp ? (v - fp) / (best[c.key] - fp) : 1;
    return (
      <td key={c.key} className={`score q-${c.q}${v >= best[c.key] ? " best" : ""}`} style={{ ["--shade" as string]: `${Math.round(6 + 34 * Math.min(1, t))}%` }}>
        <span className="v shade">{pts(v)}</span>
      </td>
    );
  };
  const floorRow = (
    <tr key="floor" data-id="floor" className="floor">
      <td className="rank" />
      <th scope="row">Blind floor</th>
      {cols.map((c) => {
        const f = floorOf(c.task, c.setting);
        return <td key={c.key} className={`score${c.task ? "" : " mean"}`}>{f && <span className="v" data-tip={f.rule}>{pts(f.points)}</span>}</td>;
      })}
    </tr>
  );
  const modelRows = rows.map((r, i) => (
    <tr key={r.id} data-id={r.id}>
      <td className="rank num">{i + 1}</td>
      <th scope="row"><Model id={r.id} />{r.open && <span className="open">open</span>}</th>
      {cols.map((c) => cell(c, r.id))}
    </tr>
  ));
  const two = settings.length === 2, sorted = { ...sort, key: sortCol.key };
  const meanHead = <><b>Mean</b><i>six tasks</i></>;
  return (
    <div className="lb-scroll">
      <table className={`lb num${two ? " two" : ""}`}>
        <thead>
          <tr className="qrow">
            <th rowSpan={two ? 3 : 2} className="rank">#</th>
            <th rowSpan={two ? 3 : 2} className="mh">Model</th>
            {QUESTIONS.map((q) => (
              <th key={q.id} colSpan={tasksOf(q.id).length * settings.length} className={`qh q-${q.id}`}>
                <span>{q.label}<i>{q.ask}</i></span>
              </th>
            ))}
            <th rowSpan={2} colSpan={settings.length} className="th meanh">
              {two ? <span className="sort still">{meanHead}</span> : <SortButton col={cols.find((c) => !c.task)!} sort={sorted} onSort={onSort}>{meanHead}</SortButton>}
            </th>
          </tr>
          <tr className="trow">
            {TASKS.map((t) => {
              const head = <><TaskIcon id={t.id} size={30} /><b>{t.short}</b><i>{t.unit}</i></>;
              return (
                <th key={t.id} colSpan={settings.length} className={`th q-${t.question}`}>
                  {two ? <span className="sort still">{head}</span> : <SortButton col={cols.find((c) => c.task === t.id)!} sort={sorted} onSort={onSort}>{head}</SortButton>}
                </th>
              );
            })}
          </tr>
          {two && (
            <tr className="srow">
              {cols.map((c) => <th key={c.key}><SortButton col={c} sort={sorted} onSort={onSort}>{c.setting}</SortButton></th>)}
            </tr>
          )}
        </thead>
        <tbody ref={body as RefObject<HTMLTableSectionElement>}>
          {modelRows.slice(0, floorAt)}
          {floorRow}
          {modelRows.slice(floorAt)}
        </tbody>
      </table>
    </div>
  );
}

export default function Leaderboard() {
  const [view, setView] = useState<"rank" | "table">("rank");
  const [col, setCol] = useState<ColKey>("mean");
  const [setting, setSetting] = useState<Setting | "both">("real");
  const [group, setGroup] = useState("all");
  const [efforts, setEfforts] = useState(false);
  const one: Setting = setting === "both" ? "real" : setting;

  return (
    <section className="section" id="leaderboard">
      <div className="wrap">
        <SectionHead eyebrow="The scores" title="Leaderboard">
          <p className="lead"><Rich parts={site.leads.leaderboard} /> {site.leads.floors.map((s, i) => <span key={i}><Rich parts={s} /> </span>)}</p>
        </SectionHead>
        <Reveal>
          <div className="lb-controls">
            <Segmented label="View" value={view} onChange={(v) => { setView(v); if (v === "rank" && setting === "both") setSetting("real"); }}
                       options={[["rank", "Ranking"], ["table", "Full table"]]} />
            <Segmented label="Setting" value={setting} onChange={setSetting}
                       options={view === "rank" ? [["real", SETTING.real], ["sim", SETTING.sim]] : [["real", SETTING.real], ["sim", SETTING.sim], ["both", "Both"]]} />
            <Segmented label="Models" value={group} onChange={setGroup} options={[["all", "All"], ["closed", "Proprietary"], ["open", "Open weights"]]} />
            <Switch checked={efforts} onChange={setEfforts}>Every reasoning effort</Switch>
          </div>
          {view === "rank" && (
            <div className="col-pick" role="group" aria-label="Task">
              <button type="button" className="pill" aria-pressed={col === "mean"} onClick={() => setCol("mean")}>Mean</button>
              {QUESTIONS.map((q) => (
                <span key={q.id} className={`col-group q-${q.id}`}>
                  <span className="cg-l">{q.label}</span>
                  {tasksOf(q.id).map((t) => (
                    <button key={t.id} type="button" className={`pill q-${q.id}`} aria-pressed={col === t.id} onClick={() => setCol(t.id)}>
                      <TaskIcon id={t.id} size={16} flat />{t.short}
                    </button>
                  ))}
                </span>
              ))}
            </div>
          )}
          {view === "rank" ? <Ranking col={col} setCol={setCol} setting={one} group={group} efforts={efforts} /> : <Table setting={setting} group={group} efforts={efforts} />}
          <p className="note lb-note">
            Scores in points. Grey: at or below the blind floor. Grey text after a name gives its reasoning effort (adaptive: dynamic thinking;
            no label: the provider's default, or no reasoning setting). Mean: the mean of a model's six task scores.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
