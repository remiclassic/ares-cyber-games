import type { QuickPuzzleId } from "../sim/types";

// Quick rounds: each round of "Contain the Breach" as a puzzle of its own, for a short break
// between lessons (about 90 seconds). The list, titles and text here are what the interface
// shows; the starting network for each puzzle is built by createQuickGame in sim/engine.ts.
// Content is DRAFT and must be reviewed by SMEs.

// One retry after a setback, then the quick round is over.
export const QUICK_MAX_ATTEMPTS = 2;

export type QuickPuzzle = Readonly<{
  id: QuickPuzzleId;
  // Index of the round in buildRounds() this puzzle plays.
  round: number;
  title: string;
  // At most three short sentences, shown before play. States the situation and the goal,
  // never the answer.
  brief: string;
  // One line shown after the result: the idea to take away.
  takeaway: string;
  // What is already in place when the puzzle starts, in words (empty for the first round).
  given: readonly string[];
}>;

export const QUICK_PUZZLES: readonly QuickPuzzle[] = [
  {
    id: "scope",
    round: 0,
    title: "Scope the rule",
    brief: "Two outside sources are sending requests to Finance. The Gateway still has an old rule that lets everything in. Stop what the policy forbids and keep approved work arriving.",
    takeaway: "A narrow rule stops the access the policy forbids and leaves approved work flowing.",
    given: [],
  },
  {
    id: "segment",
    round: 1,
    title: "Segment",
    brief: "A kiosk on the office floor has started sending requests to Finance. The Gateway already stops the outside host. Keep the kiosk out without stopping the clerk or the supplier.",
    takeaway: "A control only acts on traffic that passes through it, so a threat that starts inside needs a boundary inside.",
    given: ["A Gateway rule already denies the unrecognized host."],
  },
  {
    id: "recover",
    round: 2,
    title: "Recover safely",
    brief: "The link between the Core Switch and Finance has failed, and nothing can reach Finance. A segment already protects Finance, and the kiosk is still trying. Bring Finance back without letting the kiosk in.",
    takeaway: "A recovery route that goes around a control removes the protection that control gave you.",
    given: ["A Gateway rule already denies the unrecognized host.", "A segment around Finance lets only the supplier and the Finance clerk cross."],
  },
];

export function quickPuzzle(id: QuickPuzzleId): QuickPuzzle {
  return QUICK_PUZZLES.find((puzzle) => puzzle.id === id) ?? QUICK_PUZZLES[0];
}

// The puzzle offered on a given day (dateKey like "2026-12-01"), so everyone gets the same one
// and consecutive days rotate through all three. Anything that is not a date still maps to a
// puzzle, the same one every time.
export function puzzleForDay(dateKey: string): QuickPuzzle {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  let index: number;
  if (match) {
    const day = Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000);
    index = ((day % QUICK_PUZZLES.length) + QUICK_PUZZLES.length) % QUICK_PUZZLES.length;
  } else {
    let hash = 0;
    for (const ch of dateKey) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    index = hash % QUICK_PUZZLES.length;
  }
  return QUICK_PUZZLES[index];
}
