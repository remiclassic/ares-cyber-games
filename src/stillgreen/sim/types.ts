// Still Green: types for the rules engine and for authored incident content.
// The engine is a pure reducer over an action log. Seed + log is the save, the replay and the
// debrief timeline. Nothing in sim/ touches the DOM or Three.js.

export type Kind = "observed" | "reported" | "inferred";
export type StationId = "wall" | "records" | "voices" | "bench" | "table" | "panel";
export type PersonId = "noor" | "callum" | "ama" | "jun" | "dale";
export type Speaker = PersonId | "desk" | "ticket" | "public";
export type TermType = "cause" | "origin" | "link" | "count" | "data" | "blind";
export type BlankId = "lockout" | "skip" | "origin" | "link" | "count" | "data" | "blind";

// ---------- the world the player cannot see directly ----------
export type World = {
  // Accounts the intruder has signed in to, accounts whose household data has left, and the
  // intruder's sessions that are still valid.
  reached: number;
  exported: number;
  live: number;
  // New sign-ins at the last ten-minute tick (drives "skipped in the last 10 minutes").
  recent: number;
  exportOn: boolean;
  // Defect A: the second sign-in step is optional. Defect B: one shared limiter bucket.
  defectA: boolean;
  defectB: boolean;
  limiterRaised: boolean;
  edgeBlocked: boolean;
  // Every password reset: the intruder's credentials no longer work.
  thiefLocked: boolean;
  rangesBlockedUntil: number;
  // A restart resets the limiter: the next tick is tripled, and real users get in for a few minutes.
  boostUntil: number;
  reliefUntil: number;
  // The request trace: a ring buffer in memory.
  buffer: "live" | "wrapped" | "lost";
  snapshot: null | { minute: number; full: boolean };
  probeReal: boolean;
  deleted: boolean;
  holding: boolean;
  apology: null | { minute: number; by: "you" | "dale" };
  restarts: number;
  tickets: { lockout: number; late: number; device: number; household: number };
};

// Seeded variation: same incident, different timings and addresses.
export type Variant = {
  callumAt: number;
  deviceAt: number;
  householdAt: number;
  ranges: string[];
};

// ---------- what the player holds ----------
export type Term = { id: string; type: TermType; text: string; kind: Kind; card: string; value?: number };
export type Card = { id: string; minute: number; kind: Kind; lines: string[]; terms: Term[] };
export type Bar = { label: string; value: number; mark?: boolean };
export type DiffRow = { key: string; before: string; after: string; note?: string };
export type Result = {
  id: string;
  minute: number;
  title: string;
  note: string;
  unit?: string;
  bars?: Bar[];
  rows?: string[];
  diff?: DiffRow[];
  cards: string[];
};
export type FeedItem = { minute: number; from: Speaker; text: string };
export type Sample = { minute: number; reached: number; exported: number; signin: number };
export type Handoff = { minute: number; count: number | null; data: string | null; contained: boolean; trueReached: number; trueContained: boolean };

export type Action =
  | { t: "probe"; id: string }
  | { t: "ask"; id: string }
  | { t: "page"; person: PersonId }
  | { t: "lever"; id: string }
  | { t: "risk"; id: string }
  | { t: "reply"; prompt: string; option: string }
  | { t: "fill"; blank: BlankId; term: string | null }
  | { t: "rule"; theory: string; card: string | null }
  | { t: "handoff"; count: string | null; data: string | null; contained: boolean }
  | { t: "declare"; signals: string[] }
  | { t: "debrief"; worse: string[]; changes: string[]; note: string };

export type State = {
  seed: string;
  v: Variant;
  minute: number;
  phase: "desk" | "ended" | "done";
  ended: null | "declared" | "ceiling";
  w: World;
  log: Action[];
  // Minute at which each logged action finished (same index as log).
  logAt: number[];
  cards: Record<string, Card>;
  cardOrder: string[];
  results: Record<string, Result>;
  lastResult: Partial<Record<StationId, string>>;
  asked: string[];
  answers: Record<string, string>;
  online: PersonId[];
  standing: Record<PersonId, number>;
  flags: string[];
  theories: Record<string, { raised: number | null; card: string | null }>;
  blanks: Record<BlankId, string | null>;
  risks: string[];
  pulls: { id: string; minute: number }[];
  on: string[];
  harm: { lever: string; minute: number; text: string }[];
  feed: FeedItem[];
  prompts: { id: string; minute: number; expires: number }[];
  answered: Record<string, string>;
  promises: { person: PersonId; due: number; base: number; kept: boolean | null }[];
  pending: { at: number; event: string }[];
  fired: string[];
  series: Sample[];
  handoff: Handoff | null;
  declared: null | { minute: number; signals: string[] };
  aftermath: string[];
  debrief: null | { worse: string[]; changes: string[]; note: string };
  lastChange: number;
};

// Numbers derived from the world, used by content to write card lines and query results.
export type Derived = {
  signin: number;
  skipped: number;
  denied: number;
  accessLive: boolean;
  over: boolean;
  clock: string;
};

// What content functions may do to a draft state.
export type Api = {
  say(from: Speaker, text: string): void;
  pull(card: string, kind?: Kind): void;
  raise(theory: string): void;
  prompt(id: string): void;
  later(minutes: number, event: string): void;
  promise(person: PersonId, due: number): void;
  standing(person: PersonId, delta: number): void;
  harm(lever: string, text: string): void;
  arrive(person: PersonId): void;
  flag(name: string): void;
  changed(): void;
};

// ---------- authored content ----------
export type TermDef = { key: string; type: TermType; text: string; kind?: Kind; value?: number };
export type CardDef = {
  id: string;
  title: string;
  kind: Kind;
  station: StationId;
  source: string;
  proves: string;
  lines: (s: State, d: Derived) => string[];
  terms?: (s: State, d: Derived) => TermDef[];
};
export type ProbeDef = {
  id: string;
  station: StationId;
  group: string;
  label: string;
  cost: number;
  when?: (s: State) => boolean;
  run: (s: State, d: Derived) => Omit<Result, "id" | "minute">;
};
export type TopicDef = {
  id: string;
  person: PersonId;
  label: string;
  when?: (s: State) => boolean;
  answer: (s: State, d: Derived) => string;
  then?: (s: State, api: Api) => void;
};
export type LeverGroup = "preserve" | "contain" | "repair" | "communicate" | "verify";
export type LeverDef = {
  id: string;
  group: LeverGroup;
  label: string | ((s: State) => string);
  cost: number;
  blunt: boolean;
  toggle?: boolean;
  owner: PersonId;
  plan: string;
  risk: string;
  hidden: string;
  earnedBy?: string;
  needs?: (s: State) => boolean;
  // Why the switch cannot be pulled right now (already done, nothing to act on).
  blocked?: (s: State) => string | null;
  apply: (s: State, api: Api, on: boolean) => void;
};
export type PromptDef = {
  id: string;
  from: PersonId;
  text: string;
  life: number;
  options: { id: string; label: string; run: (s: State, api: Api) => void }[];
  ignored: (s: State, api: Api) => void;
};
export type EventDef = { id: string; at: (v: Variant) => number; when?: (s: State) => boolean; run: (s: State, api: Api) => void };
export type PersonDef = { id: PersonId; name: string; role: string; belief: (s: State) => string; onlineAt: (v: Variant) => number; arrive: string };
export type TheoryDef = { id: string; title: string; by: string; disproved: string[]; why: string };
export type BlankDef = { id: BlankId; type: TermType; before: string; after: string; correct: (term: Term, s: State) => boolean; truth: string; axis: "cause" | "debrief"; points: number };
export type ChangeDef = { id: string; text: string; good: boolean; why: string };

export type Incident = {
  id: string;
  title: string;
  startClock: number; // minutes after midnight at M+0
  ceiling: number;
  briefing: string[];
  people: PersonDef[];
  cards: CardDef[];
  probes: ProbeDef[];
  topics: TopicDef[];
  levers: LeverDef[];
  prompts: PromptDef[];
  events: EventDef[];
  dynamic: Record<string, (s: State, api: Api) => void>;
  theories: TheoryDef[];
  blanks: BlankDef[];
  defaultTerms: TermDef[];
  changes: ChangeDef[];
  keyCards: string[];
  signals: Record<string, (card: Card, s: State) => { points: number; why: string }>;
  aftermath: (s: State, later: World) => string[];
  // Top-bar gauges, computed only from what the player holds.
  blast: (s: State) => { lo: number; hi: number; note: string } | null;
  trace: (s: State) => { text: string; tone: "unknown" | "risk" | "safe" | "lost" };
};
