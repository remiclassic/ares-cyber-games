import type { Difficulty, Recap, Stats } from "./core";

// What a puzzle's board gets from the shell, and what the shell needs from a puzzle.

export type Tone = "info" | "good" | "bad" | "hint";

export type Ctx = Readonly<{
  stats: Stats;
  isSolved: () => boolean;
  move: (count?: number) => void; // one action that counts toward par
  miss: () => void; // a wrong answer the puzzle caught
  usedHint: () => void;
  note: (html: string, tone?: Tone) => void; // the feedback line under the board
  solve: (recap: Recap) => void;
}>;

export type Board = Readonly<{ hint: () => void }>;

export type Idea = Readonly<{ title: string; body: string }>; // body is HTML

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PuzzleDef<L = any> = Readonly<{
  id: string;
  title: string;
  tagline: string; // one line under the title
  blurb: string; // the hub card
  skill: string; // the security skill, in a few words
  tint: string; // accent colour
  icon: string; // inline SVG, 48 x 48
  counts: Readonly<{ moves?: string; misses?: string }>; // labels for the counters this puzzle uses
  idea: readonly Idea[]; // the idea, before you use it
  inPractice: string; // where this comes up in real work
  generate: (difficulty: Difficulty, seed: string) => L;
  brief: (level: L) => string; // HTML: this puzzle's task
  mount: (host: HTMLElement, level: L, ctx: Ctx) => Board;
}>;

// Replaces a board's HTML and puts keyboard focus back on the control that had it. Boards mark
// each control with a stable data-k, so a re-render after a key press does not drop the learner
// at the top of the page.
export function paint(host: HTMLElement, html: string): void {
  const active = document.activeElement as HTMLElement | null;
  const key = active && host.contains(active) ? active.dataset.k : undefined;
  host.innerHTML = html;
  if (key) host.querySelector<HTMLElement>(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

// One click handler per board: finds the nearest element carrying data-act.
export function onAct(host: HTMLElement, handler: (act: string, element: HTMLElement) => void): void {
  host.addEventListener("click", (event) => {
    const element = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!element || !host.contains(element) || (element as HTMLButtonElement).disabled) return;
    handler(element.dataset.act!, element);
  });
}
