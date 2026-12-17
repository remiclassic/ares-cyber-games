import { createRng, shuffle } from "../../sim/rng";

// Still Green, quick rounds: one small incident in sixty seconds.
// Same rules as the long game, cut to the bone: evidence costs time, narrow switches are earned
// by evidence, blunt ones are always there, and the call is only worth what supports it.
// Pure functions over plain data, so a round is a seed plus a list of actions.

export type Kind = "observed" | "reported" | "inferred";
export type LessonId = "dashboard" | "kinds" | "preserve" | "support" | "order";

export type Term = {
  text: string; // something the player can say was happening
  note: string; // shown afterwards: why it is, or is not, the answer
  part?: boolean; // true and observed, but not the answer
};

export type Source = {
  id: string;
  from: string; // where it comes from: a log, a console, a person
  kind: Kind;
  cost: number; // seconds off the clock
  says: string;
  term?: Term;
};

export type Switch = {
  id: string;
  label: string;
  blunt?: boolean; // always on the panel, and it hurts
  needs?: string; // the source that earns this plate
  effect: string; // what it did, when it did no harm
  harm?: string; // what it broke
  harmUnless?: string; // the harm applies only if this other switch has not been pulled first
};

export type Round = {
  id: string;
  lesson: LessonId;
  title: string;
  clock: string; // wall-clock time, "06:50"
  situation: string;
  ask: string; // the question the call answers
  tiles: [string, string, string, string];
  sources: Source[];
  switches: Switch[];
  fix: string[]; // every one of these, pulled without harm, stops it
  cause: string; // the source whose term is the answer
  truth: string;
  habit: string;
};

export const ROUND_MS = 60_000;
export const SHIFT_ROUNDS = 5;

export type Pull = { id: string; harm: boolean };
export type State = {
  left: number; // milliseconds
  pulled: string[]; // source ids, in order
  switched: Pull[]; // switch ids, in order
  ended: null | "called" | "timeout";
  cause: string | null; // the source whose term was called
};

export type Action = { t: "pull"; id: string } | { t: "switch"; id: string } | { t: "call"; cause: string | null } | { t: "tick"; ms: number };

export const start = (): State => ({ left: ROUND_MS, pulled: [], switched: [], ended: null, cause: null });

export const unlocked = (sw: Switch, s: State): boolean => !sw.needs || s.pulled.includes(sw.needs);

export function canDo(round: Round, s: State, a: Action): boolean {
  if (s.ended) return false;
  switch (a.t) {
    case "pull":
      return round.sources.some((x) => x.id === a.id) && !s.pulled.includes(a.id);
    case "switch": {
      const sw = round.switches.find((x) => x.id === a.id);
      return !!sw && unlocked(sw, s) && !s.switched.some((p) => p.id === a.id);
    }
    case "call": {
      if (a.cause === null) return true;
      return s.pulled.includes(a.cause) && !!round.sources.find((x) => x.id === a.cause)?.term;
    }
    case "tick":
      return a.ms > 0;
  }
}

function drain(s: State, ms: number): State {
  const left = Math.max(0, s.left - ms);
  return left === 0 ? { ...s, left, ended: "timeout" } : { ...s, left };
}

export function step(round: Round, s: State, a: Action, evidenceCostsTime = true): State {
  if (!canDo(round, s, a)) return s;
  switch (a.t) {
    case "pull": {
      const src = round.sources.find((x) => x.id === a.id)!;
      const next = { ...s, pulled: [...s.pulled, a.id] };
      return evidenceCostsTime ? drain(next, src.cost * 1000) : next;
    }
    case "switch": {
      const sw = round.switches.find((x) => x.id === a.id)!;
      const harm = !!sw.harm && !(sw.harmUnless && s.switched.some((p) => p.id === sw.harmUnless));
      return { ...s, switched: [...s.switched, { id: a.id, harm }] };
    }
    case "call":
      return { ...s, ended: "called", cause: a.cause };
    case "tick":
      return drain(s, a.ms);
  }
}

// ---------------------------------------------------------------- scoring

export type OutcomeId = "clean" | "unexplained" | "scars" | "false" | "late" | "worse";
export const OUTCOMES: Record<OutcomeId, { title: string; line: string }> = {
  clean: { title: "Clean call", line: "You stopped it, broke nothing, and said what your evidence supports." },
  unexplained: { title: "Stopped, not explained", line: "It stopped. The morning shift still does not know what it was." },
  scars: { title: "Stopped, with damage", line: "It stopped, and something you did made the night worse." },
  false: { title: "False win", line: "You called it while it was still happening." },
  late: { title: "Out of time", line: "The minute ran out and it was still happening." },
  worse: { title: "Made it worse", line: "It was still happening, and now there is more to clean up." },
};

export type Score = {
  outcome: OutcomeId;
  stop: number; // of 50
  care: number; // of 20
  cause: number; // of 30
  total: number;
  fixed: boolean;
  harmed: boolean;
};

export function score(round: Round, s: State): Score {
  const clean = (id: string) => s.switched.some((p) => p.id === id && !p.harm);
  const done = round.fix.filter(clean).length;
  const fixed = done === round.fix.length;
  const harmed = s.switched.some((p) => p.harm);
  const stop = Math.round((50 * done) / round.fix.length);
  const care = harmed ? 0 : 20;
  const term = s.cause ? round.sources.find((x) => x.id === s.cause)?.term : undefined;
  const cause = s.cause === round.cause ? 30 : term?.part ? 10 : 0;
  const outcome: OutcomeId = !fixed ? (harmed ? "worse" : s.ended === "timeout" ? "late" : "false") : harmed ? "scars" : cause === 30 ? "clean" : "unexplained";
  return { outcome, stop, care, cause, total: stop + care + cause, fixed, harmed };
}

// ---------------------------------------------------------------- a shift

// Five rounds, chosen and ordered by the seed. Rounds the player has not seen lately come first,
// so two shifts in a row cover the whole set. Sources and switches are shuffled so that position
// teaches nothing.
export function pickShift(rounds: readonly Round[], seed: string, recent: readonly string[] = []): Round[] {
  const rng = createRng(`still-green-quick:${seed}`);
  const fresh = shuffle(rng, rounds.filter((r) => !recent.includes(r.id)));
  const seen = shuffle(rng, rounds.filter((r) => recent.includes(r.id)));
  const picked = shuffle(rng, [...fresh, ...seen].slice(0, SHIFT_ROUNDS));
  return picked.map((r) => ({ ...r, sources: shuffle(rng, [...r.sources]), switches: shuffle(rng, [...r.switches]) }));
}

// The careful line for a round: the evidence that earns each fix, the fixes in an order that
// does no harm, then the cause. Used by the tests and by nothing else.
export function carefulLine(round: Round): Action[] {
  const fixes = round.fix.map((id) => round.switches.find((x) => x.id === id)!);
  const ordered = [...fixes].sort((a, b) => (a.harmUnless === b.id ? 1 : b.harmUnless === a.id ? -1 : 0));
  const need = [...new Set([round.cause, ...fixes.map((f) => f.needs).filter((x): x is string => !!x)])];
  return [...need.map((id): Action => ({ t: "pull", id })), ...ordered.map((f): Action => ({ t: "switch", id: f.id })), { t: "call", cause: round.cause }];
}
