// The page's data: site.json (scripts/build_data.py), examples.json and icons.json (scripts/build_assets.mjs), all
// generated from the paper's sources, and site.config.json, the one file edited by hand. walks.json, the largest, is
// loaded with the part of the page that plays the walks (lib/walks.ts).
import siteJson from "../data/site.json";
import iconsJson from "../data/icons.json";
import configJson from "../../site.config.json";
import type { Config, QuestionId, Site, Task, TaskId, Variant } from "./types";

export const site = siteJson as unknown as Site;
export const icons = iconsJson as { flat: Record<TaskId, string>; iso: Record<TaskId, string> };
export const config = configJson as unknown as Config;

export const QUESTIONS = site.questions;
export const QUESTION = Object.fromEntries(QUESTIONS.map((q) => [q.id, q])) as Record<QuestionId, (typeof QUESTIONS)[number]>;
export const TASKS = site.tasks;
export const TASK = Object.fromEntries(TASKS.map((t) => [t.id, t])) as Record<TaskId, Task>;
export const VARIANT: Record<string, Variant> = Object.fromEntries(site.variants.map((v) => [v.id, v]));
export const ROSTER = site.variants.filter((v) => v.roster);
export const tasksOf = (q: QuestionId) => TASKS.filter((t) => t.question === q);

// the copy of the page in the paper's supplementary material (vite build --mode supp): opened from the reviewers' disk,
// anonymous, and saying no more than the paper: no authors, no links to come, no citation
export const SUPP = import.meta.env.MODE === "supp";

// a file of public/, wherever the page is served from
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

// a score in points, as the paper's tables print it; a correlation with two decimals and no leading zero
export const pts = (v: number | null | undefined) => (v == null ? "–" : v.toFixed(1));
export const corr = (v: number) => v.toFixed(2).replace(/^0\./, ".").replace(/^-0\./, "−.");
export const count = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("en-US"));
export const pct = (v: number) => `${Math.round(100 * v)}%`;
