#!/usr/bin/env python3
"""src/data/site.json, src/styles/tokens.css and public/favicon.svg: everything the project page prints, from the paper's own sources.

Reads only paper.json, Figures/tokens.json, Results/derived/*.json and NavBenchPaper/sec/*.tex (the abstract, the task
sentences, the annotation stages, the findings, the captions; numbers through sec/generated/numbers.tex), the same files
as the paper's tables and figures, so the page says what the paper says. Nothing here is typed by hand: a name, a label,
a number, or a sentence that changes in the paper changes here on the next run.

    python3 ProjectPage/scripts/build_data.py

A TeX macro this script does not know stops it (tex_rich), so nothing of the source leaks onto the page.
"""

import json
import math
import re
import sys
from pathlib import Path

WS = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(WS / "Scripts" / "paper"))
import common  # noqa: E402  (paper.json, the derived numbers, the roster's order, how a variant ran)

P, TASKS, derived = common.P, common.TASKS, common.derived
SEC = WS / "NavBenchPaper" / "sec"
OUT = WS / "ProjectPage" / "src"
SETTINGS = ("real", "sim")


# ---- TeX to the page's rich text: a list of {t, b?, i?, code?, sub?} ----
def numbers():
    text = (SEC / "generated" / "numbers.tex").read_text()
    return dict(re.findall(r"^\\nbdef\{([^}]*)\}\{(.*)\}$", text, re.M))


NB = numbers()


def balanced(text, start):
    """the index after the brace group that opens at text[start] == '{'"""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{" and (i == 0 or text[i - 1] != "\\"):
            depth += 1
        elif text[i] == "}" and text[i - 1] != "\\":
            depth -= 1
            if depth == 0:
                return i + 1
    raise ValueError("unbalanced braces: " + text[start:start + 60])


def drop_macro(text, name):
    """\\name{...} removed with what it holds (a co-author's comment)"""
    while True:
        i = text.find("\\" + name + "{")
        if i < 0:
            return text
        text = text[:i] + text[balanced(text, i + len(name) + 1):]


def brackets(m):
    """a bracket that only points elsewhere in the paper goes; one that also holds a number keeps it and loses the pointer"""
    s = m.group(0)
    if "\\cref" not in s:
        return s
    return re.sub(r"\s*[;,]\s*\\cref\{[^}]*\}", "", s) if "\\nb{" in s else ""


def tex_plain(text):
    """one paragraph of the paper as it prints, its inline styles kept as \\textbf / \\emph / \\texttt for tex_rich"""
    text = "\n".join(l for l in text.split("\n") if not l.lstrip().startswith("%"))
    text = drop_macro(text, "xinhao")
    text = re.sub(r"~?\\cite\{[^}]*\}", "", text)
    # a pointer to the figure the page shows beside the text becomes its panel; every other pointer goes, with its brackets
    text = re.sub(r"\\cref\{fig:findings\}([a-f])--([a-f])", r"panels \1 to \2", text)
    text = re.sub(r"\\cref\{fig:findings\}([a-f])", r"panel \1", text)
    text = re.sub(r"\s*\([^()]*\)", brackets, text)
    text = text.replace("\\benchname", P["name"]).replace("\\papertitle", P["title"])
    text = re.sub(r"\\nb\{([^}]*)\}", lambda m: NB[m.group(1)], text)
    text = re.sub(r"\\qname\{([^}]*)\}", lambda m: P["questions"][m.group(1)]["label"], text)
    text = text.replace("$\\tau_b$", "τ\\sub{b}")
    for a, b in (("\\%", "%"), ("\\$", "$"), ("\\,", ""), ("\\ ", " "), ("~", " "), ("``", "“"), ("''", "”"), ("--", "–")):
        text = text.replace(a, b)
    return re.sub(r"\s+", " ", text).strip()


STYLES = {"textbf": "b", "emph": "i", "textit": "i", "texttt": "code", "sub": "sub"}


def tex_rich(text):
    text, out, pos = tex_plain(text), [], 0
    for m in re.finditer(r"\\(" + "|".join(STYLES) + r")\{([^{}]*)\}", text):
        if m.start() > pos:
            out.append({"t": text[pos:m.start()]})
        out.append({"t": m.group(2), STYLES[m.group(1)]: True})
        pos = m.end()
    if pos < len(text):
        out.append({"t": text[pos:]})
    left = [s["t"] for s in out if re.search(r"[\\{}$]", s["t"])]
    if left:
        raise SystemExit(f"build_data: TeX this script does not know, in: {left[0][:160]}")
    return out


def plain(text):
    return "".join(s["t"] for s in tex_rich(text))


def sentences(block):
    """the paper keeps one sentence per line (PAPER.md)"""
    return [l.strip() for l in block.split("\n") if l.strip() and not l.lstrip().startswith("%")]


def caption(label, note=True):
    """the caption of the float with this label: its bold sentence as title and, where the page prints them, the notes"""
    for f in sorted(SEC.glob("*.tex")) + sorted((SEC / "generated").glob("*.tex")):
        text = f.read_text()
        i = text.find(f"\\label{{{label}}}")
        if i < 0:
            continue
        c = text.rfind("\\caption", 0, i)
        j = c + len("\\caption")
        if text[j] == "[":
            j = text.index("]", j) + 1
        body = text[j + 1:balanced(text, j) - 1]
        m = re.match(r"\\textbf\{", body)
        k = balanced(body, m.end() - 1)
        return {"title": tex_rich(body[m.end():k - 1])} | ({"note": tex_rich(body[k:])} if note else {})
    raise SystemExit(f"build_data: no float labelled {label}")


# ---- numbers, as the tables print them ----
def points(v):
    """a score in points with one decimal, halves up (common.score, numbers.py)"""
    return None if v is None else math.floor(abs(v) * 1000 + 0.5 + 1e-9) / 10 * (-1 if v < 0 else 1)


def quoted(text):
    return text.replace("``", "“").replace("''", "”")


# ---- the page's parts ----
def variants():
    """every variant the tables hold (the roster and its models' other efforts), in the roster's order: by provider,
    proprietary first, and within one the best mean on real footage first; a model's other efforts follow its roster row"""
    T = derived("tasks_table.json")
    order, roster = [], common.roster()
    ran = set().union(*(c["values"] for s in SETTINGS for c in T[s].values()))
    for r in roster:
        base = r.partition("@")[0]
        rest = sorted((v for v in ran if v.partition("@")[0] == base and v != r),
                      key=lambda v: -sum(c["values"].get(v, 0) for c in T["real"].values()))
        order += [r] + [v for v in rest if v not in roster]
    out = []
    for v in order:
        m, _ = common.model_meta(v)
        prov = P["providers"][m["provider"]]
        out.append({"id": v, "base": v.partition("@")[0], "name": m["name"], "short": m["short"], "effort": common.setting(v),
                    "provider": m["provider"], "maker": prov["name"], "open": bool(m.get("open_weights")),
                    "roster": v in roster})
    return out


def scores(ids):
    T = derived("tasks_table.json")
    out = {s: {t["id"]: {v: points(T[s][t["id"]]["values"].get(v)) for v in ids} for t in TASKS} for s in SETTINGS}
    mean = {}
    for s in SETTINGS:
        mean[s] = {}
        for v in ids:
            xs = [T[s][t["id"]]["values"].get(v) for t in TASKS]
            mean[s][v] = points(sum(xs) / len(xs)) if all(x is not None for x in xs) else None
    return out, mean


def tasks():
    T = derived("tasks_table.json")
    bench = (SEC / "3_benchmark.tex").read_text()
    does = {m.group(1): tex_rich(m.group(3)) for m in re.finditer(r"^\\task\{(\w+)\}\{([^}]*)\}\s*(.*)$", bench, re.M)}
    out = []
    for t in TASKS:
        cells = {s: T[s][t["id"]] for s in SETTINGS}
        out.append({"id": t["id"], "question": t["question"], "label": t["label"], "short": t["short"], "unit": t["unit"],
                    "asked": t["asked"], "does": does[t["id"]], "metric": t["metric"], "key": t["key"],
                    "n": {s: cells[s]["n"] for s in SETTINGS},
                    "floor": {s: {"points": points(cells[s]["floor"]), "rule": quoted(P["floors_short"][cells[s]["floor_strategy"]])}
                              for s in SETTINGS}})
    return out


def questions():
    bench = (SEC / "3_benchmark.tex").read_text()
    design = bench[bench.index("\\subsection{Task Design}"):bench.index("\\subsection{Data Sources")]
    given = {m.group(1): tex_rich(m.group(2)) for m in re.finditer(r"\\qpara\{(\w+)\}\n(.*)", design)}
    cap = lambda s: s[0].upper() + s[1:]
    return [{"id": q, "label": Q["label"], "question": cap(Q["question"]), "ask": Q["question"], "given": given[q]}
            for q, Q in P["questions"].items()]


def stages():
    bench = (SEC / "3_benchmark.tex").read_text()
    block = bench[bench.index("\\begin{stages}"):bench.index("\\end{stages}")]
    out = [{"title": plain(m.group(1)).rstrip("."), "text": tex_rich(m.group(2))}
           for m in re.finditer(r"^\\item \\stage\{([^}]*)\}\s*(.*)$", block, re.M)]
    lead = [l for l in sentences(bench[:bench.index("\\begin{stages}")]) if "\\nb{pool-frames-about}" in l][-1]
    lead = re.sub(r",? with full protocol details in \\cref\{[^}]*\}", "", lead)
    return {"lead": tex_rich(lead), "stages": out, "figure": caption("fig:keys")}


def findings():
    res = (SEC / "5_results.tex").read_text()
    out = []
    for m in re.finditer(r"^\\finding\[[^\]]*\]\{(\w+)\}\{(.*?)\}\{[^{}]*\{[^{}]*\}[^{}]*\}$", res, re.M):
        para = res[m.end():].split("\n\n")[1]
        out.append({"question": m.group(1), "claim": plain(m.group(2)), "evidence": [tex_rich(s) for s in sentences(para)]})
    if [f["question"] for f in out] != list(P["questions"]):
        raise SystemExit("build_data: the findings are not one per question, in the questions' order")
    return out


def finding_panels():
    """the six panels of Fig. findings, two a question, as Figures/findings/findings.js reads them (its labels too): for
    each roster model the reference (ref, the hollow dot) and the model's answers on what the evidence is about (val, the
    filled dot), as shares, with the 95% interval by walk around val"""
    roster = [r for r in common.roster() if not common.model_meta(r)[0].get("pending")]
    pool = {t["id"]: t["real"].get("pool", [None])[0] for t in TASKS}
    body = derived("pairs.json")["body"]["models"]
    hid = derived("now_seeing.json")["judge"]["models"]
    rc = derived("next_cues.json")["recall"]["real"]
    goal = derived("next_cues.json")["goal"][pool["goal"]]["models"]
    ans = derived("sofar.json")[pool["step"]]["answers"]
    longer = derived("sofar_plan.json")["longer"]["models"]
    iv, ck = derived("intervals.json"), derived("review_checks.json")

    def around(a, gap, sign):
        """the filled dot's interval: the hollow one plus the gap's interval (sign: which way the gap is read)"""
        if a is None or not gap:
            return None
        lo, hi = (gap[0], gap[1]) if sign > 0 else (gap[1], gap[0])
        return [a + sign * lo, a + sign * hi]

    def way(m, k):
        g = goal.get(m) or {}
        return (g[f"{k}|near"] + g[f"{k}|far"]) / 2 if g.get(f"{k}|near") is not None else None

    flip = lambda m, k: body[m][k]["flip"] / body[m][k]["n"] if m in body else None
    get = lambda D, m, k: (D.get(m) or {}).get(k)
    specs = [
        ("now", "a", "Judge a path", "% verdict changes", None, ("should change", "should not"),
         lambda m: (flip(m, "gt_same"), flip(m, "gt_differs"), around(flip(m, "gt_same"), get(ck["body"]["models"], m, "flip_gap_ci95"), 1))),
        ("now", "b", "Judge a path", "% legal paths right", [0.2, 1], ("a stretch hidden", "all in view"),
         lambda m: (get(hid, m, "hidden") and hid[m]["hidden"]["right_visible"], get(hid, m, "hidden") and hid[m]["hidden"]["right_hidden"],
                    around(get(hid, m, "hidden") and hid[m]["hidden"]["right_visible"], get(hid, m, "hidden") and hid[m]["hidden"].get("right_gap_ci"), -1))),
        ("next", "c", "Visual frontiers", "%, real footage", [0.1, 0.9], ("recall", "precision"),
         lambda m: (get(rc, m, "precision"), get(rc, m, "recall"), around(get(rc, m, "precision"), get(rc, m, "gap_ci95"), 1))),
        ("next", "d", "Frontier to goal", "% correct, EgoWalk", [0.3, 0.9], ("not straight ahead", "straight ahead"),
         lambda m: (way(m, "ahead"), way(m, "side"), around(way(m, "ahead"), get(iv["ahead"], m, "ci95"), -1))),
        ("sofar", "e", "Which step", "% of wrong ones", [0.5, 1], ("a later step", "at random"),
         lambda m: (get(ans, m, "later_chance"), get(ans, m, "later"), around(get(ans, m, "later_chance"), get(iv["later"], m, "ci95"), 1))),
        ("sofar", "f", "Which step", "% on a longer plan", [0, 1], ("a later step", "an earlier one"),
         lambda m: (get(longer, m, "earlier"), get(longer, m, "later"), around(get(longer, m, "earlier"), get(longer, m, "later_less_earlier_ci"), 1))),
    ]
    out = []
    for q, tag, title, sub, rng, (filled, hollow), read in specs:
        rows = {}
        for m in roster:
            ref, val, ci = read(m)
            if ref is not None and val is not None:
                rows[m] = {"ref": round(ref, 4), "val": round(val, 4), "ci": [round(c, 4) for c in ci] if ci else None}
        out.append({"question": q, "tag": tag, "title": title, "sub": sub, "range": rng or [0, 1],
                    "filled": filled, "hollow": hollow, "rows": rows})
    return out


def human():
    H = derived("human.json")
    rows = []
    for t in TASKS:
        h = H[t["id"]]
        rows.append({"task": t["id"], "n": h["n"], "people": points(h["human"]), "best": points(h["best"]),
                     "best_model": h["best_model"], "floor": points(h["floor"])})
    return {"rows": rows} | caption("tab:human")


def simreal():
    """the pairs of sets the paper's rank comparison reads (paper.json simreal), each with both settings' floors"""
    T, D = derived("tasks_table.json"), derived("detail_table.json")
    tau = {r["task"]: r for r in derived("simreal_tau.json")}
    by_label = {t["label"]: t["id"] for t in TASKS} | {t["short"]: t["id"] for t in TASKS}

    def floor(boards):
        for c in list(T["real"].values()) + list(T["sim"].values()) + D:
            if sorted(c["boards"]) == sorted(boards) and (c.get("source") is None or isinstance(c["source"], str)):
                return points(c["floor"])
        return None
    rows = []
    for r in derived("simreal_models.json"):
        task = by_label[r["task"].split(",")[0]]
        k = tau[r["task"]]
        rows.append({"label": r["task"], "task": task, "n": k["n"], "tau": k["tau"], "lo": k["lo"], "hi": k["hi"],
                     "floor": {"real": floor(r["real_board"].split(" + ")), "sim": floor([r["sim_board"]])},
                     "models": [{"id": m["model"], "real": points(m["real"]), "sim": points(m["sim"])} for m in r["models"]]})
    order = [t["id"] for t in TASKS]
    rows.sort(key=lambda r: (order.index(r["task"]), r["label"]))
    res = (SEC / "5_results.tex").read_text()
    para = res[res.index("\\subsection{Real vs.\\ Simulated Evaluation}"):].split("\n\n")[1]
    title = re.search(r"\\subsection\{(.*)\}\n\\label\{sec:results-sim\}", res).group(1)
    return {"rows": rows, "title": plain(title), "lead": tex_rich(sentences(para)[0])}


def cost(ids):
    """what an answer costs on real footage: list-price dollars and the estimated seconds to write it (cost.json); a
    variant with no public price or speed is left out, as in the paper"""
    C = derived("cost.json")
    out = {}
    for t in TASKS:
        V = C[t["id"]]["variants"]
        out[t["id"]] = {v: {"usd": V[v]["usd_mean"], "seconds": V[v]["model_seconds"]} for v in ids
                        if v in V and V[v].get("usd_mean") is not None and V[v].get("model_seconds") is not None}
    return {"tasks": out} | caption("fig:pareto-time", note=False)


def cases():
    """the failure cases as the paper prints them: one page of figures/cases.pdf or cases-supp.pdf each, with its caption"""
    sheets = {s["id"]: s for s in json.loads((WS / "Figures" / "samples" / "cases.json").read_text())["sheets"]}
    by_type = {t["type"]: t for t in TASKS}
    out = []
    for f in ("fig_case_now_inview", "fig_cases_now", "fig_cases_next", "fig_cases_sofar"):
        text = (SEC / "generated" / f"{f}.tex").read_text()
        for m in re.finditer(r"page=(\d+)\]\{figures/([\w-]+)\.pdf\}\s*\\caption(\{.*\})\s*\\label\{fig:case-([\w-]+)\}", text):
            body = m.group(3)[1:-1]
            k = balanced(body, len("\\textbf"))
            task = by_type[sheets[m.group(4)]["board"].split("/")[0]]
            # a sentence that sends the reader to another figure by its number goes: the page numbers none
            note = re.sub(r"\s*[^.]*\\cref\{fig:case-[\w-]+\}[^.]*\.", "", body[k:])
            out.append({"id": m.group(4), "pdf": m.group(2), "page": int(m.group(1)), "task": task["id"], "question": task["question"],
                        "title": tex_rich(body[len("\\textbf{"):k - 1]), "note": tex_rich(note)})
    if len(out) != len(sheets):
        raise SystemExit(f"build_data: {len(out)} case figures in the paper, {len(sheets)} sheets in cases.json")
    return out


def leads():
    """the sentences of the paper that open the page's sections"""
    bench, disc, supp = ((SEC / f).read_text() for f in ("3_benchmark.tex", "7_discussion.tex", "X_suppl.tex"))
    body = lambda text: [s for s in sentences(text) if not s.startswith(("\\label", "\\section", "\\subsection"))]
    floors = body(bench[bench.index("\\subsection{Blind Floors}"):])[:2]
    shown = body(supp[supp.index("\\Crefrange{fig:case-draw-off}"):].split("\n\n")[0])
    shown[0] = re.sub(r"^\\Crefrange\{[^}]*\}\{[^}]*\} each show", "The figures below each show", shown[0])
    picked = [s for s in shown if s.startswith("We picked the questions by hand")][0].split(";")[0] + "."
    return {"tasks": tex_rich(body(bench)[0]), "floors": [tex_rich(s) for s in floors], "findings": tex_rich(body(disc)[1]),
            "cases": [tex_rich(s) for s in shown[:3] + [picked]], "leaderboard": caption("tab:main", note=False)["title"]}


def tokens_css():
    """the figures' design tokens as the page's colours, under the names the figures' own CSS uses (Figures/lib/tokens.css),
    so the task icons, drawn with var(--c-*), take them as they are"""
    K = json.loads((WS / "Figures" / "tokens.json").read_text())
    lines = ["/* generated by scripts/build_data.py from Figures/tokens.json; do not edit */", ":root {"]
    lines += [f"  --c-{k.replace('_', '-')}: {v};" for k, v in K["themes"]["paper"].items()]
    lines += [f"  --c-{q}-card: color-mix(in srgb, var(--c-{q}) {K['finding']['fill_pct']}%, white);" for q in P["questions"]]
    lines += [f"  --c-{q}-ink: color-mix(in srgb, var(--c-{q}) {K['finding']['label_pct']}%, black);" for q in P["questions"]]
    return "\n".join(lines + ["}", ""])


def favicon():
    """the page's mark: the three questions' colours"""
    c = json.loads((WS / "Figures" / "tokens.json").read_text())["themes"]["paper"]
    dots = zip(P["questions"], ((8, 20), (16, 11), (24, 20)))
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + "".join(f'<circle cx="{x}" cy="{y}" r="6" fill="{c[q]}"/>' for q, (x, y) in dots) + "</svg>\n")


def main():
    V = variants()
    ids = [v["id"] for v in V]
    S, mean = scores(ids)
    abstract = (SEC / "0_abstract.tex").read_text()
    abstract = abstract[abstract.index("\\begin{abstract}") + len("\\begin{abstract}"):abstract.index("\\end{abstract}")]
    site = {
        "_doc": "generated by scripts/build_data.py from paper.json, Results/derived and NavBenchPaper/sec; do not edit",
        "name": P["name"], "title": P["title"],
        "abstract": tex_rich(abstract),
        "stats": {"tasks": len(TASKS), "questions": NB["questions-over"] + "+", "frames": "~" + NB["pool-frames-about"],
                  "models": sum(v["roster"] for v in V), "open_models": sum(v["roster"] and v["open"] for v in V)},
        "leads": leads(), "questions": questions(), "tasks": tasks(), "annotation": stages(),
        "variants": V, "scores": S, "mean": mean,
        "findings": {"cards": findings(), "figure": caption("fig:findings"), "panels": finding_panels()},
        "human": human(), "simreal": simreal(), "cost": cost(ids), "cases": cases(),
    }
    (OUT / "data").mkdir(parents=True, exist_ok=True)
    (OUT / "styles").mkdir(parents=True, exist_ok=True)
    (OUT / "data" / "site.json").write_text(json.dumps(site, ensure_ascii=False, indent=1) + "\n")
    (OUT / "styles" / "tokens.css").write_text(tokens_css())
    (OUT.parent / "public").mkdir(exist_ok=True)
    (OUT.parent / "public" / "favicon.svg").write_text(favicon())
    print(f"wrote src/data/site.json: {len(V)} variants ({site['stats']['models']} in the roster), {len(site['tasks'])} tasks, "
          f"{len(site['cases'])} cases, {len(site['simreal']['rows'])} sim-real rows; src/styles/tokens.css; public/favicon.svg")


if __name__ == "__main__":
    main()
