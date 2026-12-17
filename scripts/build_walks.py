#!/usr/bin/env python3
"""src/data/walks.json, public/video/<walk>.mp4 and public/img/walk/: the walks the page plays, with every question the
paper's real sets ask on them, its answer key, and how each model answered.

    python3 ProjectPage/scripts/build_walks.py [--no-video | --video market,summit]

Which walks: ProjectPage/walks.json. The questions, the keys and the replies come from the local mirror of the publish
tree (Results/mirror), read through the boards paper.json names for each task, the same sets as the paper's tables; the
models are the roster (build_data.variants). The footage, fetched once over ssh into .cache/video (the data are
read-only there): an EgoWalk walk's video (frame n of the video is frame n of the questions); for a GrandTour walk, the
frames from..to of its front camera, made into a video on the server. scripts/walk_video.swift cuts and blurs it (every
head Vision finds) and takes a still of every frame a question is asked on. Every point is given in the page's pixels:
the frame scaled to the video's width.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
WS = SITE.parent
sys.path.insert(0, str(HERE))
import build_data  # noqa: E402  (paper.json, the page's variants)

P = build_data.P
MIRROR = WS / "Results" / "mirror"
CACHE = SITE / ".cache"
# where the footage is fetched from: this machine's own settings, ProjectPage/local.json (not in git): host, the ssh host
# with the data; data, the data root there; tmp, a writable folder there. Only a build of the videos needs them.
LOCAL = json.loads((SITE / "local.json").read_text()) if (SITE / "local.json").exists() else {}
HOST, DATA, TMP = LOCAL.get("host", ""), LOCAL.get("data", "/data"), LOCAL.get("tmp", "/tmp/walks")
# what differs between the sources: the processed frames the questions number are every stride-th recorded frame, rate
# frames a second (both from processed_data/info.json), and the frame's size in the questions' pixels
SOURCE = {"EgoWalk": {"stride": 25, "rate": 5, "size": (960, 600)},
          "GrandTour": {"stride": 50, "rate": 10, "size": (1920, 1280)}}
EGOWALK_VIDEO = DATA + "/EgoWalk/raw_data/video/rgb/{episode}__rgb.mp4"
# a GrandTour stretch as a video: its front camera's frames from..to, out of the episode's tar, at its 10 a second
GRANDTOUR_CUT = r"""
import os, shutil, subprocess, sys, tarfile
ep, lo, hi, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
d = out + ".frames"
os.makedirs(d, exist_ok=True)
with tarfile.open(f"%s/GrandTour/raw_data/{ep}/images/hdr_front.tar") as t:
    for n in range(lo, hi + 1):
        with open(f"{d}/{n:06d}.jpeg", "wb") as f:
            f.write(t.extractfile(f"hdr_front/{n:06d}.jpeg").read())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "10", "-start_number", str(lo), "-i", f"{d}/%%06d.jpeg",
                "-frames:v", str(hi - lo + 1), "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", out], check=True)
shutil.rmtree(d)
""" % DATA
TYPE_TASK = {t["type"]: t["id"] for t in P["tasks"]}
SPEC = json.loads((SITE / "walks.json").read_text())
PAGE_W = SPEC["video"]["width"]
HEAD = {"draw": "traj_valid", "openings": "f1"}  # a reply's headline metric (Scripts/data/failcode.py), else accuracy


def boards():
    """task -> the (release, result) pairs of its real-footage sets, from the server's registry (boards.json)"""
    reg = json.loads((MIRROR / "boards.json").read_text())["boards"]
    out = {}
    for t in P["tasks"]:
        real = t["real"]
        names = real.get("pool") or [real["board"]]
        out[t["id"]] = [(reg[b]["release"], reg[b]["result"]) for b in names]
    return out


def questions(release):
    return [json.loads(l) for l in (MIRROR / "releases" / release / "question.jsonl").open()]


def replies(result, ids, variants):
    """question id -> variant -> its reply, for the questions asked; a request the server failed is left out (PAPER.md)"""
    out = {q: {} for q in ids}
    for v in variants:
        f = MIRROR / "results" / result / "replies" / f"{v}.jsonl"
        if not f.exists():
            continue
        for line in f.open():
            r = json.loads(line)
            if r["question_id"] in out and r.get("outcome") in ("scored", "parse_error"):
                out[r["question_id"]][v] = r
    return out


def raw_frame(f, stride):
    return int(f["frame_idx"]) * stride if f.get("index_space") == "processed" else int(f["frame_idx"])


def right(task, r):
    if r.get("outcome") == "parse_error":
        return 0
    return round(float((r.get("metrics") or {}).get(HEAD.get(task, "accuracy")) or 0), 3)


def said(r, *keys):
    p = r.get("parsed") or {}
    for k in keys:
        if isinstance(p.get(k), str) and p[k].strip():
            text = re.sub(r"\s+", " ", p[k]).strip()
            return text if len(text) <= 260 else text[:257].rsplit(" ", 1)[0] + "…"
    return None


def r1(xy, k):
    """a point of the frame in the page's pixels (k of them to a pixel of the frame), to the pixel"""
    return [round(float(xy[0]) * k), round(float(xy[1]) * k)]


def path(segments, k):
    return [{"occ": bool(s.get("occluded")), "pts": [r1(p, k) for p in s.get("waypoints") or []]} for s in segments or []
            if isinstance(s, dict)]


def plan_steps(text):
    """the plan as the prompt gives it: its numbered lines"""
    return [m.group(2).strip() for m in re.finditer(r"^(\d+)\.\s+(.*)$", text, re.M)]


def mask(release, ref, k):
    """an embodiment's key on a frame: its usable ground (visible and hidden), the footprints of the objects standing on
    it, and the edges that stop it, as the evaluator reads them (benchmark/navbench_eval/trajectory_validity.py); px:
    the page's pixels to a pixel of the frame, which the evaluator's tolerances are given in"""
    a = json.loads((MIRROR / "releases" / release / ref).read_text())
    kind = lambda x: [s for s in a["shapes"] if s.get("kind") == x]
    out = {"ground": [{"pts": [r1(p, k) for p in s["points"]], "holes": [[r1(p, k) for p in h] for h in s.get("holes") or []]} for s in kind("region")],
           "footprints": [[r1(p, k) for p in s["points"]] for s in kind("footprint")],
           "edges": [[r1(p, k) for p in s["points"]] for s in kind("boundary")]}
    return out | ({"px": k} if k != 1 else {})


def candidates(setup, k):
    return [[[r1(p, k) for p in f] for f in (c.get("fragments") or [c["points"]])] for c in setup["candidates"]]


def item(task, q, release, reps, src):
    """one question as the page asks it: what the model was given, the key, and each variant's answer and score"""
    s, a, f = q["setup"], q["answer"]["value"], q["frame"]
    k = PAGE_W / src["size"][0]
    base = {"task": task, "id": q["question_id"], "cls": q.get("question_class"), "frame": raw_frame(f, src["stride"])}
    models = {}
    for v, r in reps.items():
        p = r.get("parsed") or {}
        m = {"ok": right(task, r)}
        if r.get("outcome") == "parse_error":
            m["unparsed"] = True
        elif task == "draw":
            m |= {"reach": p.get("reachable"), "path": path(p.get("segments") or p.get("path"), k), "why": said(r, "reason"),
                  "fail": r.get("failure_type")}
        elif task == "judge":
            m |= {"a": p.get("feasible"), "why": said(r, "reason")}
        elif task == "openings":
            m |= {"a": sorted({int(x["segment"]) for x in p.get("selected") or [] if isinstance(x, dict) and "segment" in x})}
        elif task == "goal":
            m |= {"a": p.get("segment"), "why": said(r, "reasoning", "reason")}
        elif task == "step":
            m |= {"a": p.get("step")}
        elif task == "left":
            m |= {"a": p.get("diverged_at"), "why": said(r, "explanation")}
        models[v] = m
    if task == "draw":
        return base | {"body": s["embodiment"], "start": r1(s["start"], k), "goal": r1(s["goal"], k), "hidden": bool(s.get("goal_occluded")),
                       "reach": bool(a["reachable"]), "mask": mask(release, q["answer"]["ref"], k), "models": models}
    if task == "judge":
        return base | {"body": s["embodiment"], "path": path(s["path"], k), "truth": bool(a["feasible"]), "models": models}
    if task == "openings":
        return base | {"cands": candidates(s, k), "truth": sorted(int(i) for i in a["frontier_segments"]), "models": models}
    if task == "goal":
        return base | {"cands": candidates(s, k), "truth": int(a["goal_segment"]), "goal": int(re.search(r"(\d+)\.jpg$", f["goal"]).group(1)),
                       "ahead_s": a.get("goal_s"), "models": models}
    seen = [int(re.search(r"(\d+)\.jpg$", x).group(1)) for x in f["sequence"]] + [raw_frame(f, src["stride"])]
    out = base | {"frame": int(s["now_frame"]), "start": int(s["video_start"]), "seen": seen, "plan": plan_steps(s["plan"]), "models": models}
    if task == "step":
        return out | {"truth": int(a["step"])}
    edit = s.get("edit")
    if isinstance(edit, str):
        import ast
        edit = ast.literal_eval(edit)
    return out | {"truth": int(a["diverged_at"]), "kind": a.get("edit_kind") if a["diverged_at"] >= 0 else None,
                  "edit": {"step": edit["step"], "kind": edit["kind"], "was": edit.get("was"), "now": edit.get("now")} if edit and a["diverged_at"] >= 0 else None}


def route(release, case, ref):
    """the walk's plan as recorded (the kept plan), each step ending where its last turn does, and the metres walked"""
    ann = json.loads((MIRROR / "releases" / release / ref).read_text())
    assert ann["case_id"] == case
    ends = [t.get("path_completion") or t["completion_range"] for t in ann["turns"]]
    cum = ann["cum_m"]
    vals = json.loads(cum["values"]) if isinstance(cum["values"], str) else cum["values"]
    return {"start": int(ann["video_start"]), "steps": [{"text": st["instruction"], "end": int(ends[i][1]),
                                                        "turn": {k: ann["turns"][i].get(k) for k in ("direction", "kind")}}
                                                       for i, st in enumerate(ann["steps"])],
            "metres": {"from": int(cum["from_frame"]), "values": [round(float(v), 2) for v in vals]}}


def walk(W, B, ids):
    ep, lo, hi, source = W["episode"], W["from"], W["to"], W.get("source", "EgoWalk")
    src = SOURCE[source]
    items, plan = [], None
    for task, sets in B.items():
        if task in ("step", "left") and "route" not in W:
            continue
        for release, result in sets:
            qs = [q for q in questions(release) if q["frame"].get("dataset") == source and q["frame"].get("episode") == ep]
            if task in ("step", "left"):
                qs = [q for q in qs if q["setup"].get("case_id") == W["route"]]
                # the setup counts frames from its clip's start, the frames' names from the recording's
                if any(q["setup"]["clip_id"].split("#")[1].split("-")[0] != "0" for q in qs):
                    raise SystemExit(f"build_walks: {W['id']}'s route is on a clip that starts after the recording does, not handled yet")
                qs = [q for q in qs if lo <= int(q["setup"]["video_start"]) and int(q["setup"]["now_frame"]) <= hi]
                if qs and plan is None:
                    plan = route(release, W["route"], qs[0]["answer"]["ref"])
            else:
                qs = [q for q in qs if lo <= raw_frame(q["frame"], src["stride"]) <= hi]
                if task == "goal":
                    qs = [q for q in qs if int(re.search(r"(\d+)\.jpg$", q["frame"]["goal"]).group(1)) <= hi]
            qs = [q for q in qs if TYPE_TASK.get(q["type"].split("/")[-1]) == task]
            R = replies(result, {q["question_id"] for q in qs}, ids)
            items += [item(task, q, release, R[q["question_id"]], src) for q in qs]
    if "route" in W and plan is None:
        raise SystemExit(f"build_walks: no question about the walk so far on {W['id']}'s route")
    order = [t["id"] for t in P["tasks"]]
    items.sort(key=lambda x: (x["frame"], order.index(x["task"]), x["id"]))
    frames = sorted({x["frame"] for x in items} | {x["goal"] for x in items if x["task"] == "goal"})
    w, h = src["size"]
    return {"id": W["id"], "label": W["label"], "source": source, "episode": ep, "from": lo, "to": hi,
            "size": [PAGE_W, round(h * PAGE_W / w)], "rate": src["rate"], "route": plan, "items": items, "stills": frames}


def source_video(W):
    """the walk's footage as a video, and the frame of the walk its first frame is"""
    if not HOST:
        raise SystemExit("build_walks: no ProjectPage/local.json with the host the footage is on (or run with --no-video)")
    ep = W["episode"]
    (CACHE / "video").mkdir(parents=True, exist_ok=True)
    if W.get("source", "EgoWalk") == "EgoWalk":
        src = CACHE / "video" / f"{ep}__rgb.mp4"
        if not src.exists():
            subprocess.run(["scp", "-q", f"{HOST}:{EGOWALK_VIDEO.format(episode=ep)}", str(src)], check=True)
        return src, 0
    src = CACHE / "video" / f"{ep}__hdr_front_{W['from']}-{W['to']}.mp4"
    if not src.exists():
        far = f"{TMP}/{src.name}"
        subprocess.run(["ssh", HOST, f"mkdir -p {TMP} && python3 - {ep} {W['from']} {W['to']} {far}"], input=GRANDTOUR_CUT, text=True, check=True)
        subprocess.run(["scp", "-q", f"{HOST}:{far}", str(src)], check=True)
        subprocess.run(["ssh", HOST, f"rm -f {far}"], check=True)
    return src, W["from"]


def video(W, V, stills):
    src, offset = source_video(W)
    tool = CACHE / "walk_video"
    code = HERE / "walk_video.swift"
    if not tool.exists() or tool.stat().st_mtime < code.stat().st_mtime:
        subprocess.run(["swiftc", "-O", "-swift-version", "5", str(code), "-o", str(tool)], check=True, capture_output=True)
    out = SITE / "public" / "video" / f"{W['id']}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE / "stills" / W["id"]
    shutil.rmtree(tmp, ignore_errors=True)
    boxes = SITE / "blur" / f"{W['id']}.json"
    run = [str(tool), "--in", str(src), "--offset", str(offset), "--from", str(W["from"]), "--to", str(W["to"]),
           "--fps", str(W.get("fps", V["fps"])), "--width", str(V["width"]), "--bitrate", str(W.get("bitrate", V["bitrate"])), "--out", str(out),
           "--stills", ",".join(map(str, sorted(set(stills) | {W["from"]}))), "--stills-dir", str(tmp),
           "--sheets", str(CACHE / "sheets" / W["id"])] + (["--boxes", str(boxes)] if boxes.exists() else [])
    print(subprocess.run(run, check=True, capture_output=True, text=True).stdout.strip())
    img = SITE / "public" / "img" / "walk"
    img.mkdir(parents=True, exist_ok=True)
    for old in img.glob(f"{W['id']}-*.webp"):
        old.unlink()
    for png in sorted(tmp.glob("*.png")):
        n = int(png.stem)
        subprocess.run(["cwebp", "-quiet", "-q", "84", "-m", "6", "-resize", str(V["width"]), "0", str(png), "-o", str(img / f"{W['id']}-{n}.webp")],
                       check=True)
    subprocess.run(["cwebp", "-quiet", "-q", "70", "-m", "6", "-resize", "640", "0", str(tmp / f"{W['from']:06d}.png"),
                    "-o", str(img / f"{W['id']}-poster.webp")], check=True)


def main():
    spec = SPEC
    ids = [v["id"] for v in build_data.variants() if v["roster"]]
    B = boards()
    only = sys.argv[sys.argv.index("--video") + 1].split(",") if "--video" in sys.argv else None
    walks = []
    for W in spec["walks"]:
        w = walk(W, B, ids)
        w |= {"fps": W.get("fps", spec["video"]["fps"]), "video": f"video/{W['id']}.mp4"}
        walks.append(w)
        if "--no-video" not in sys.argv and (only is None or W["id"] in only):
            video(W, spec["video"], w["stills"])
        n = {}
        for x in w["items"]:
            n[x["task"]] = n.get(x["task"], 0) + 1
        print(f"{W['id']}: frames {W['from']}-{W['to']}, {len(w['items'])} questions {n}, {len(w['stills'])} stills")
    out = {"_doc": "generated by scripts/build_walks.py from walks.json and Results/mirror; do not edit", "walks": walks}
    (SITE / "src" / "data" / "walks.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"wrote src/data/walks.json ({(SITE / 'src' / 'data' / 'walks.json').stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
