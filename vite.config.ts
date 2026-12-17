import fs from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// the name and the title are written once, in paper.json; index.html takes them from the generated data
const site = JSON.parse(fs.readFileSync(new URL("./src/data/site.json", import.meta.url), "utf8")) as { name: string; title: string };
const head = (): Plugin => ({
  name: "site-head",
  transformIndexHtml: { order: "pre", handler: (html) => html.replaceAll("{{name}}", site.name).replaceAll("{{title}}", site.title) },
});

// the supplementary copy (--mode supp, into dist-supp) is opened from disk, where a browser runs no module script and loads
// no font or stylesheet asked for with CORS: one classic script, deferred; no crossorigin; the fonts inlined in the CSS
const fromDisk = (): Plugin => ({
  name: "from-disk",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (html) => html.replace(/<script type="module" crossorigin src=/g, "<script defer src=").replace(/ crossorigin(?=[ >])/g, "")
      .replace(/<link rel="modulepreload"[^>]*>\n?/g, ""),
  },
});

// the supplementary copy leaves out the notes the generated data carry for whoever maintains it (_doc), and the hand-edited
// config's authors, links and citation, which it does not show
const bare = (): Plugin => ({
  name: "bare-data",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith(".json")) return null;
    const drop = (v: unknown): unknown => Array.isArray(v) ? v.map(drop)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_doc").map(([k, x]) => [k, drop(x)])) : v;
    const data = drop(JSON.parse(code)) as Record<string, unknown>;
    if (id.endsWith("site.config.json")) Object.assign(data, { authors: [], affiliations: [], notes: [], status: null, links: [], bibtex: null });
    return { code: JSON.stringify(data), map: null };
  },
});

// which page the hand-edited config makes (site.config.json _doc): the preprint's, its preprint block over the top level
// and the authors of preprint/authors.json, with preprint/paper.pdf beside the page (both written from the workspace by
// scripts/build_preprint.py and kept in this repo, so a clone of it builds the preprint alone); any other build, the
// anonymous page, the preprint block dropped and preprint/ never read, so no other build holds what it says. In the
// workspace, the copies must be those of paper.json and NavBenchPaper/preprint.pdf, or the build stops.
const file = (p: string) => new URL(p, import.meta.url);
const AUTHORS = file("./preprint/authors.json"), PDF = file("./preprint/paper.pdf");
const PAPER_JSON = file("../paper.json"), PAPER_PDF = file("../NavBenchPaper/preprint.pdf");
const linksPdf = () => JSON.parse(fs.readFileSync(file("./site.config.json"), "utf8")).preprint.links.some((l: { href: string | null }) => l.href === "paper.pdf");
const STALE = "preprint/ is older than the workspace's paper: run python3 ProjectPage/scripts/build_preprint.py (or sh Scripts/paper/compile.sh --preprint)";
const edition = (preprint: boolean): Plugin => ({
  name: "edition",
  enforce: "pre",
  buildStart() {
    if (!preprint) return;
    if (!fs.existsSync(AUTHORS)) this.error("no preprint/authors.json: run python3 ProjectPage/scripts/build_preprint.py in the workspace");
    if (fs.existsSync(PAPER_JSON)) {
      const P = JSON.parse(fs.readFileSync(PAPER_JSON, "utf8")), A = JSON.parse(fs.readFileSync(AUTHORS, "utf8"));
      if (JSON.stringify([P.authors, P.affiliations, P.author_notes ?? []]) !== JSON.stringify([A.authors, A.affiliations, A.notes ?? []])) this.error(STALE);
    }
    if (linksPdf() && fs.existsSync(PAPER_PDF) && (!fs.existsSync(PDF) || !fs.readFileSync(PAPER_PDF).equals(fs.readFileSync(PDF)))) this.error(STALE);
  },
  transform(code, id) {
    if (!id.endsWith("site.config.json")) return null;
    const { preprint: over, ...config } = JSON.parse(code);
    if (!preprint) return { code: JSON.stringify(config), map: null };
    const { authors, affiliations, notes = [] } = JSON.parse(fs.readFileSync(AUTHORS, "utf8"));
    if (!authors?.length) this.error("preprint/authors.json lists no authors");
    return { code: JSON.stringify({ ...config, ...over, authors, affiliations, notes }), map: null };
  },
  generateBundle() {
    // the PDF only when the page links it (a Paper link of "paper.pdf"; an arXiv URL needs none)
    if (!preprint || !linksPdf()) return;
    if (!fs.existsSync(PDF)) this.error("no preprint/paper.pdf: run python3 ProjectPage/scripts/build_preprint.py in the workspace");
    this.emitFile({ type: "asset", fileName: "paper.pdf", source: fs.readFileSync(PDF) });
  },
});

// base "./": the built page works from any folder (a project site on GitHub Pages, a file server)
// allowedHosts: hosts other than localhost a dev or preview server answers (a quick tunnel to show the page to someone)
const allowedHosts = (process.env.ALLOWED_HOSTS ?? "").split(",").filter(Boolean);
export default defineConfig(({ mode }) => mode === "supp"
  ? {
      base: "./", plugins: [edition(false), bare(), react(), head(), fromDisk()],
      build: { outDir: "dist-supp", assetsInlineLimit: 200_000, modulePreload: false, cssCodeSplit: false,
               rolldownOptions: { output: { format: "iife" } } },
    }
  : {
      base: "./", plugins: [edition(mode === "preprint"), react(), head()], server: { allowedHosts }, preview: { allowedHosts },
      build: { outDir: mode === "preprint" ? "dist-preprint" : "dist" },
    });
