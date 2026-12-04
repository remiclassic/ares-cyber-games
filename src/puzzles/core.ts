import { createRng, nextInt, shuffle, type Rng } from "../sim/rng";

// Shared rules for the puzzle set: difficulty, seeded picks, the daily puzzle, and the star
// rating. Nothing here touches the DOM, so every puzzle's rules can be tested in Node.

export type Difficulty = 1 | 2 | 3 | 4 | 5;
export const DIFFICULTIES: readonly Difficulty[] = [1, 2, 3, 4, 5];

// What the shell counts while a puzzle is played. Each puzzle says what a "move" and a "miss"
// are in its own words (see PuzzleDef.counts).
export type Stats = { moves: number; misses: number; hints: number };

export type Recap = Readonly<{
  headline: string; // one line: what the solution was
  lines: readonly string[]; // HTML: the worked answer, as the learner would write it up
  par?: number; // fewest moves that solve it, where that means something
  slack?: number; // moves over par still allowed for three stars
}>;

// Three stars: solved cleanly. Two: a hint or a couple of slips. One: solved.
// Time is shown but never scored.
export function stars(stats: Stats, par?: number, slack = 0): 1 | 2 | 3 {
  const overPar = par === undefined ? 0 : Math.max(0, stats.moves - par - slack);
  if (stats.hints === 0 && stats.misses === 0 && overPar === 0) return 3;
  if (stats.hints <= 1 && stats.misses <= 2) return 2;
  return 1;
}

export { createRng, nextInt, shuffle, type Rng };

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[nextInt(rng, 0, items.length)];
}

export function sample<T>(rng: Rng, items: readonly T[], count: number): T[] {
  return shuffle(rng, [...items]).slice(0, count);
}

// ---------- the daily puzzle ----------
// One puzzle per game per calendar day, the same for everyone: the seed is the local date.
export function dateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const DAILY_CYCLE: readonly Difficulty[] = [3, 4, 3, 5, 4, 3, 5];

export function dailyDifficulty(key: string): Difficulty {
  const [year, month, day] = key.split("-").map(Number);
  const days = Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
  return DAILY_CYCLE[((days % DAILY_CYCLE.length) + DAILY_CYCLE.length) % DAILY_CYCLE.length];
}

// The ladder is five fixed puzzles per game, so two learners can compare the same level.
export function ladderSeed(puzzleId: string, difficulty: Difficulty): string {
  return `${puzzleId}/ladder/${difficulty}`;
}

export function dailySeed(puzzleId: string, key: string): string {
  return `${puzzleId}/daily/${key}`;
}

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
