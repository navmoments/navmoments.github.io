// public/img, src/data/examples.json and src/data/icons.json: every picture the project page shows, taken from the
// paper's own figures so that nothing is drawn twice, but with no maker's logo anywhere (a policy of 2026-12): the page
// names each model in full instead.
//
//   node ProjectPage/scripts/build_assets.mjs [tasks] [scene] [cases]     (no argument: all of them)
//
//   tasks    the six examples of Fig. tasks, from Figures/tasks/index.html in the figures' pinned Chrome: each photo with its
//            answer key drawn on it and its faces blurred, without the figure's text (the page sets the chips, the goal
//            photo's label and the plans itself, from src/data/examples.json); the task icons as SVG (src/data/icons.json)
//   scene    the 3D moment of Fig. 1 (Figures/teaser), with its labels
//   cases    the failure cases, one picture and one thumbnail per page of the paper's cases.pdf and cases-supp.pdf
//            (src/data/site.json names them, so run scripts/build_data.py first), drawn again from their pages in
//            Figures (cases/, cases-supp/) as the paper prints them, but with each model named where its logo stood
//
// Needs Google Chrome and cwebp, and Figures/node_modules (cd Figures && npm install).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, ".."), WS = path.resolve(SITE, ".."), FIG = path.join(WS, "Figures");
const IMG = path.join(SITE, "public", "img"), DATA = path.join(SITE, "src", "data");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ORIGIN = "http://fig.local";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
               ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ttf": "font/ttf", ".svg": "image/svg+xml" };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "projectpage-"));
const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
fs.mkdirSync(IMG, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

const webp = (png, name, { q = 84, width } = {}) => {
  const out = path.join(IMG, `${name}.webp`);
  execFileSync("cwebp", ["-quiet", "-q", String(q), "-m", "6", ...(width ? ["-resize", String(width), "0"] : []), png, "-o", out]);
  return out;
};
const kb = (f) => Math.round(fs.statSync(f).size / 1024);

// the cases' models without their logos: the figures then name each model where they would draw its logo, the names
// on a frontier set apart by commas, and the key says so
const NO_LOGOS = {
  // and with no logo to say who made it, a Claude model goes by its full name, as the paper's text names it
  "/samples/cases.js": (js) => js + "\nfor (const m of Object.values(window.CASES.models)) { if (m.logo === \"claude\" && !/^Claude /.test(m.name)) m.name = \"Claude \" + m.name; m.logo = null; }\n",
  "/cases-supp/cases-supp.js": (js) => js.replace('"logo: marked by that model"', '"name: marked by that model"'),
  "/cases-supp/style.css": (css) => css + "\n.tg.pick .row .nm:not(:last-child)::after { content: \",\"; }\n",
};

// ---- the figures' pages, opened as Figures/tools/render.js opens them ----
async function browse(run) {
  const { chromium } = createRequire(path.join(FIG, "package.json"))("playwright-core");
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const open = async (url, viewport, scale) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
    await ctx.route(`${ORIGIN}/**`, (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname), p = path.join(FIG, rel);
      if (!fs.existsSync(p)) return route.fulfill({ status: 404, body: "not found: " + p });
      const PATCH = NO_LOGOS[rel], body = PATCH ? PATCH(fs.readFileSync(p, "utf8")) : fs.readFileSync(p);
      route.fulfill({ status: 200, body, headers: { "content-type": MIME[path.extname(p)] || "application/octet-stream" } });
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { throw new Error(`${url}: ${e}`); });
    await page.goto(`${ORIGIN}/${url}`);
    await page.waitForFunction(() => window.__figReady || window.__figError, null, { timeout: 60000 });
    if (!(await page.evaluate(() => window.__figReady))) throw new Error(`${url} did not finish drawing`);
    return page;
  };
  try { await run(open); } finally { await browser.close(); }
}
const shot = async (page, selector, name, opts) => {
  const png = path.join(TMP, `${name}.png`);
  await page.locator(selector).screenshot({ path: png });
  return webp(png, name, opts);
};

async function tasks(open) {
  const page = await open("tasks/index.html", { width: 660, height: 328 }, 8);
  // what the figure writes on its photos, for the page to set in its own type; then the photos without it, corners square
  const examples = await page.evaluate(() => {
    const chips = (id) => [...document.querySelectorAll(`#t-${id} .tl .chip`)].map((c) => {
      const mk = c.querySelector(".mk circle"), tx = c.querySelector(".tx");
      return { text: tx.textContent, ok: mk ? /good/.test(mk.getAttribute("fill")) : null, color: tx.style.color || null };
    });
    const plan = (task) => [...document.querySelectorAll(`.cell[data-task=${task}] .planlist li`)].map((li) => {
      const em = li.querySelector("em"), body = li.querySelector(".body").cloneNode(true);
      body.querySelector("em")?.remove();
      return { n: li.querySelector(".key").textContent.trim(), text: body.textContent.trim(), current: li.classList.contains("cur"),
               edited: li.classList.contains("ed"), given: em ? em.textContent.trim() : null };
    });
    const out = {};
    for (const id of ["draw", "judge", "openings", "goal"]) out[id] = { chips: chips(id) };
    out.goal.inset = document.querySelector("#t-goal-photo .lbl").textContent.trim();
    out.step = { frames: document.querySelectorAll(".cell[data-task=step] .strip .tile").length, plan: plan("step") };
    out.left = { same: document.querySelector(".cell[data-task=left] .same").textContent.trim(), plan: plan("left") };
    return out;
  });
  await page.addStyleTag({ content: ".tile, .tile .inset { border-radius: 0 !important; outline: none !important; } .tile .tl, .tile .inset .lbl { display: none !important; }" });
  const made = [];
  made.push(await shot(page, "#t-goal-photo", "task-goal-photo", { width: 640 }));
  await page.addStyleTag({ content: ".tile .inset { display: none !important; }" });
  for (const id of ["draw", "judge", "openings", "goal"]) made.push(await shot(page, `#t-${id}`, `task-${id}`));
  for (let i = 0; i < examples.step.frames; i++) made.push(await shot(page, `.cell[data-task=step] .strip .tile:nth-child(${i + 1})`, `task-step-${i + 1}`));
  const size = await page.evaluate(() => { const b = document.querySelector("#t-draw").getBoundingClientRect(); return [b.width, b.height]; });
  examples.aspect = size[0] / size[1];
  fs.writeFileSync(path.join(DATA, "examples.json"), JSON.stringify(examples, null, 1) + "\n");
  // the task icons, as the figures draw them (Figures/icons/icons.js)
  fs.writeFileSync(path.join(DATA, "icons.json"), JSON.stringify(await page.evaluate(() => window.ICONS), null, 1) + "\n");
  console.log(`tasks: ${made.length} pictures (${made.map(kb).reduce((a, b) => a + b)} KB), src/data/examples.json, src/data/icons.json`);
}

async function scene(open) {
  const page = await open("teaser/index.html", { width: 660, height: 252 }, 6);
  await page.addStyleTag({ content: ".scene { border-radius: 0 !important; }" });
  console.log(`scene: ${kb(await shot(page, "#scene", "scene", { q: 88 }))} KB`);
}

// ---- the failure cases, page by page as the paper prints them (Figures/tools/render.js prints each .fig as a page) ----
async function cases(open) {
  const site = JSON.parse(fs.readFileSync(path.join(DATA, "site.json"), "utf8"));
  let total = 0;
  for (const pdf of [...new Set(site.cases.map((c) => c.pdf))]) {
    // the paper's page is 660 px wide; three pixels to its pixel, as the 288 dpi the pictures were taken at before
    const page = await open(`${pdf}/index.html?theme=paper`, { width: 660, height: 256 }, 3);
    await page.evaluate(async () => {
      const ims = [...document.querySelectorAll("img, image")].map((i) => i.getAttribute("href") || i.getAttribute("src"));
      await Promise.all(ims.map((h) => { const im = new Image(); im.src = h; return im.decode().catch(() => {}); }));
    });
    const left = await page.evaluate(() => document.querySelectorAll('.fig [href*="logos/"], .fig [src*="logos/"]').length);
    if (left) throw new Error(`${pdf}: ${left} logos still drawn`);
    // a longer name must still fit where the paper's short one did
    const over = await page.evaluate(() => [...document.querySelectorAll(".fig .tx")].filter((e) => e.scrollWidth > e.clientWidth + 1
      || (e.parentElement && e.getBoundingClientRect().right > e.closest(".fig").getBoundingClientRect().right + 0.5)).map((e) => e.textContent).slice(0, 5));
    if (over.length) console.warn(`${pdf}: text past its box: ${over.join(" | ")}`);
    for (const c of site.cases.filter((x) => x.pdf === pdf)) {
      const png = path.join(TMP, `case-${c.id}.png`);
      await page.locator(".fig").nth(c.page - 1).screenshot({ path: png });
      total += kb(webp(png, `case-${c.id}`)) + kb(webp(png, `case-${c.id}-thumb`, { q: 78, width: 480 }));
    }
    await page.context().close();
  }
  console.log(`cases: ${site.cases.length} pages, ${Math.round(total / 1024 * 10) / 10} MB, no logos`);
}

if (on("tasks") || on("scene") || on("cases")) await browse(async (open) => {
  if (on("tasks")) await tasks(open);
  if (on("scene")) await scene(open);
  if (on("cases")) await cases(open);
});
fs.rmSync(TMP, { recursive: true, force: true });
