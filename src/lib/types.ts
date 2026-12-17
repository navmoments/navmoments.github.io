// The shapes of the generated data: site.json (scripts/build_data.py), walks.json (scripts/build_walks.py),
// examples.json and icons.json (scripts/build_assets.mjs), and site.config.json, the one file edited by hand.

export type QuestionId = "now" | "next" | "sofar";
export type TaskId = "draw" | "judge" | "openings" | "goal" | "step" | "left";
export type Setting = "real" | "sim";
export type Body = "quadruped" | "wheeled";
export type XY = [number, number];

/** a run of the paper's text with its inline style */
export interface Part { t: string; b?: boolean; i?: boolean; code?: boolean; sub?: boolean }
export type Rich = Part[];

export interface Question { id: QuestionId; label: string; question: string; ask: string; given: Rich }

export interface Floor { points: number | null; rule: string }
export interface Task {
  id: TaskId; question: QuestionId; label: string; short: string; unit: string; asked: string; does: Rich;
  metric: string; key: string; n: Record<Setting, number | null>; floor: Record<Setting, Floor>;
}

export interface Variant {
  id: string; base: string; name: string; short: string; effort: string | null; provider: string; maker: string;
  open: boolean; roster: boolean;
}

export interface Caption { title: Rich; note?: Rich }

export interface FindingCard { question: QuestionId; claim: string; evidence: Rich[] }
export interface FindingPanel {
  question: QuestionId; tag: string; title: string; sub: string; range: [number, number]; filled: string; hollow: string;
  rows: Record<string, { ref: number; val: number; ci: [number, number] | null }>;
}

export interface HumanRow { task: TaskId; n: number; people: number; best: number; best_model: string; floor: number }
export interface SimRealRow {
  label: string; task: TaskId; n: number; tau: number; lo: number; hi: number;
  floor: Record<Setting, number | null>; models: { id: string; real: number; sim: number }[];
}
export interface CaseFigure { id: string; pdf: string; page: number; task: TaskId; question: QuestionId; title: Rich; note: Rich }

export interface Site {
  name: string; title: string; abstract: Rich;
  stats: { tasks: number; questions: string; frames: string; models: number; open_models: number };
  leads: { tasks: Rich; floors: Rich[]; findings: Rich; cases: Rich[]; leaderboard: Rich };
  questions: Question[];
  tasks: Task[];
  annotation: { lead: Rich; stages: { title: string; text: Rich }[]; figure: Caption };
  variants: Variant[];
  scores: Record<Setting, Record<TaskId, Record<string, number | null>>>;
  mean: Record<Setting, Record<string, number | null>>;
  findings: { cards: FindingCard[]; figure: Caption; panels: FindingPanel[] };
  human: Caption & { rows: HumanRow[] };
  simreal: { rows: SimRealRow[]; title: string; lead: Rich };
  cost: { tasks: Record<TaskId, Record<string, { usd: number; seconds: number }>>; title: Rich };
  cases: CaseFigure[];
}

export interface Config {
  authors: { name: string; url?: string; affiliations?: number[]; note?: string }[];
  affiliations: string[];
  notes: string[];
  status: string | null;
  year: number;
  links: { label: string; icon: string; href: string | null }[];
  bibtex: string | null;
  arxiv?: string | null;
}

// ---- the walks ----
export interface Seg { occ: boolean; pts: XY[] }
export interface Shape { pts: XY[]; holes: XY[][] }
/** an embodiment's key on a frame: its usable ground, visible and hidden; where objects stand on it; the edges that stop it;
 * px, the page's pixels to one of the frame's when they differ (the evaluator's tolerances are in the frame's) */
export interface Key { ground: Shape[]; footprints: XY[][]; edges: XY[][]; px?: number }
/** one candidate edge: its fragments, each a polyline in the frame's pixels */
export type Candidate = XY[][];

interface Answer { ok: number; unparsed?: boolean; why?: string | null }
interface ItemBase { id: string; cls: string | null; frame: number }
export interface DrawItem extends ItemBase {
  task: "draw"; body: Body; start: XY; goal: XY; hidden: boolean; reach: boolean; mask: Key;
  models: Record<string, Answer & { reach?: boolean | null; path?: Seg[]; fail?: string | null }>;
}
export interface JudgeItem extends ItemBase {
  task: "judge"; body: Body; path: Seg[]; truth: boolean; models: Record<string, Answer & { a?: boolean | null }>;
}
export interface OpeningsItem extends ItemBase {
  task: "openings"; cands: Candidate[]; truth: number[]; models: Record<string, Answer & { a?: number[] }>;
}
export interface GoalItem extends ItemBase {
  task: "goal"; cands: Candidate[]; truth: number; goal: number; ahead_s: number | null; models: Record<string, Answer & { a?: number | null }>;
}
interface SofarBase extends ItemBase { start: number; seen: number[]; plan: string[] }
export interface StepItem extends SofarBase { task: "step"; truth: number; models: Record<string, Answer & { a?: number | null }> }
export interface LeftItem extends SofarBase {
  task: "left"; truth: number; kind: string | null; edit: { step: number; kind: string; was: string | null; now: string | null } | null;
  models: Record<string, Answer & { a?: number | null }>;
}
export type Item = DrawItem | JudgeItem | OpeningsItem | GoalItem | StepItem | LeftItem;

export interface Route {
  start: number; steps: { text: string; end: number; turn: { direction: string | null; kind: string | null } }[];
  metres: { from: number; values: number[] };
}
/** a walk: its frames from..to (rate a second; fps in its video), the frame's size in the page's pixels, and the recorded
 * plan of the walk's route, for the questions about the walk so far (EgoWalk's walks only; null on the others) */
export interface Walk {
  id: string; label: string; source: string; episode: string; from: number; to: number; size: [number, number]; fps: number; rate: number;
  video: string; route: Route | null; items: Item[]; stills: number[];
}
