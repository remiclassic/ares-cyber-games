import { QUICK_PUZZLES } from "./data/quick";
import type { QuickPuzzleId } from "./sim/types";

export type Circuit = Partial<Record<QuickPuzzleId, number>>;
const key = "ares:nd3:daily";

export function dailyCircuit(day: string): Circuit {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    const scores: Circuit = {};
    if (data?.day === day) for (const {id} of QUICK_PUZZLES) {
      const n = data.scores?.[id];
      if (Number.isInteger(n) && n >= 0 && n <= 100) scores[id] = n;
    }
    return scores;
  } catch { return {}; }
}

export function recordClear(day: string, id: QuickPuzzleId, ratio: number): Circuit {
  const scores = dailyCircuit(day);
  scores[id] = Math.max(scores[id] ?? 0, Math.round(ratio * 100));
  try { localStorage.setItem(key, JSON.stringify({day, scores})); } catch { /* Private session. */ }
  return scores;
}

export function circuitView(scores: Circuit): string {
  const values = Object.values(scores);
  const total = values.reduce((sum,n) => sum + n, 0);
  return `<section class="nd-circuit">
    <strong>${values.length === 3 ? "Circuit complete" : "Daily circuit"} · ${values.length}/3</strong>
    <span>${total} / 300 pts</span>
    <div>${QUICK_PUZZLES.map(({id,title})=>`<span class="${scores[id] === undefined ? "" : "cleared"}">${title} <b>${scores[id] ?? "–"}</b></span>`).join("")}</div>
    <small>Clear all three today. Your best successful score in each round counts.</small>
  </section>`;
}
