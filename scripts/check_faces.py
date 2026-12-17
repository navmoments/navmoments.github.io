#!/usr/bin/env python3
"""The faces a walk's blurring missed, as a vision model sees them on the contact sheets walk_video.swift writes
(.cache/sheets/<walk>/): one request a sheet, all at once, through the OpenAI gateway of the local opencode config.
A head it lists is a candidate for blur/<walk>.json, to be looked at first: it also lists heads already blurred.

    python3 ProjectPage/scripts/check_faces.py summit [--model gpt-6-luna]
"""
import base64, concurrent.futures as cf, json, os, re, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

cfg = open(os.path.expanduser("~/.config/opencode/opencode.jsonc")).read()
block = cfg[cfg.index('"openai"'):]
BASE = re.search(r'"baseURL"\s*:\s*"([^"]+)"', block).group(1).rstrip("/")
KEY = re.search(r'"apiKey"\s*:\s*"([^"]+)"', block).group(1)

PROMPT = """This is a contact sheet of 16 video frames (4 columns x 4 rows), each 480x320 pixels in the sheet, with its frame number in white in its top-left corner. Red rectangles mark regions already blurred.

List every person whose head or face is visible and NOT covered by a red rectangle, if the head is at least about 8 pixels tall in the sheet. Ignore heads inside or mostly inside a red rectangle and tiny distant figures.

Reply with JSON only: {"misses": [{"frame": <number>, "x": <left>, "y": <top>, "w": <width>, "h": <height>}]}, where x, y, w, h locate the unblurred head in that frame's own 480x320 tile (not the whole sheet). An empty list if there are none."""


def ask(model, path):
    img = base64.b64encode(open(path, "rb").read()).decode()
    body = {"model": model, "input": [{"role": "user", "content": [
        {"type": "input_text", "text": PROMPT},
        {"type": "input_image", "image_url": f"data:image/jpeg;base64,{img}", "detail": "high"}]}]}
    req = urllib.request.Request(f"{BASE}/responses", data=json.dumps(body).encode(),
                                 headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "User-Agent": "opencode/1.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                out = json.load(r)
            text = "".join(c.get("text", "") for o in out.get("output", []) if o.get("type") == "message" for c in o.get("content", []))
            return json.loads(re.search(r"\{.*\}", text, re.S).group(0))
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(3)
    return {"error": str(err)}


if __name__ == "__main__":
    walk = sys.argv[1]
    model = sys.argv[sys.argv.index("--model") + 1] if "--model" in sys.argv else "gpt-6-luna"
    sheets = sorted((Path(__file__).resolve().parent.parent / ".cache" / "sheets" / walk).glob("sheet-*.png"))
    t = time.time()
    with tempfile.TemporaryDirectory() as tmp:  # the gateway takes a JPEG of a sheet, not its 4 MB PNG
        paths = []
        for s in sheets:
            paths.append(f"{tmp}/{s.stem}.jpg")
            subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "85", str(s), "--out", paths[-1]], check=True, capture_output=True)
        with cf.ThreadPoolExecutor(len(paths)) as ex:
            res = dict(zip(paths, ex.map(lambda p: ask(model, p), paths)))
    for p, v in sorted(res.items()):
        found = v.get("error") or sorted({m["frame"] for m in v["misses"]})
        print(f"{Path(p).stem}: {found or 'none'}")
    print(f"{len(paths)} sheets in {time.time() - t:.0f} s", file=sys.stderr)
