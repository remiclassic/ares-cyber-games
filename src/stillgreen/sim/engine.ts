import { createRng, nextInt, shuffle } from "../../sim/rng";
import type { Action, Api, Card, Derived, Incident, Kind, LeverDef, PersonId, State, Term, World } from "./types";

// Still Green rules engine. Pure and deterministic: step(state, action) -> state.
// An action takes its cost in incident minutes first (events and exposure ticks fire as the
// clock passes them), and its effect lands at the end.

const RANK: Record<Kind, number> = { inferred: 0, reported: 1, observed: 2 };

export function clockText(start: number, minute: number): string {
  const total = (((start + minute) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// Share of real households that get through sign-in right now.
export function signinRate(w: World, minute: number): number {
  if (w.edgeBlocked) return 0;
  if (w.thiefLocked) return 38; // everyone is resetting a password
  if (!w.defectB) return 97;
  if (minute <= w.reliefUntil) return 84;
  if (w.limiterRaised) return 81;
  if (minute <= w.rangesBlockedUntil) return 88;
  return [24, 22, 27, 25, 21][minute % 5];
}

export function derive(inc: Incident, s: State): Derived {
  const w = s.w;
  const accessLive = w.live > 0 || (w.defectA && !w.thiefLocked);
  return {
    signin: signinRate(w, s.minute),
    skipped: Math.round(212 + (w.reached - 61) * 3.5),
    denied: 9412 + (w.tickets.lockout - 388) * 21,
    accessLive,
    over: !accessLive,
    clock: clockText(inc.startClock, s.minute),
  };
}

// One ten-minute exposure tick. Shared by play and by the aftermath fast-forward.
export function exposureTick(w: World, minute: number, ceiling: number): void {
  const blocked = w.edgeBlocked || minute <= w.rangesBlockedUntil;
  if (w.defectA && !w.thiefLocked && !blocked) {
    let n = 9 * (minute <= w.boostUntil ? 3 : 1) * (w.limiterRaised ? 2 : 1);
    n = Math.max(0, Math.min(n, ceiling - w.reached));
    w.reached += n;
    w.live += n;
    w.recent = n;
    if (w.exportOn) w.exported += n;
    return;
  }
  w.recent = 0;
  // With the door shut but sessions still valid, the backlog of exports finishes.
  if (!w.defectA && w.exportOn && w.live > 0 && !w.edgeBlocked) w.exported = Math.min(w.reached, w.exported + 3);
}

export function createRun(inc: Incident, seed: string): State {
  const rng = createRng(`still-green:${seed}`);
  const v = {
    callumAt: 7 + nextInt(rng, 0, 3),
    deviceAt: 11 + nextInt(rng, 0, 3),
    householdAt: 19 + nextInt(rng, 0, 3),
    ranges: shuffle(rng, ["192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24"]),
  };
  const s: State = {
    seed,
    v,
    minute: 0,
    phase: "desk",
    ended: null,
    w: {
      reached: 61,
      exported: 58,
      live: 61,
      recent: 9,
      exportOn: true,
      defectA: true,
      defectB: true,
      limiterRaised: false,
      edgeBlocked: false,
      thiefLocked: false,
      rangesBlockedUntil: -1,
      boostUntil: -1,
      reliefUntil: -1,
      buffer: "live",
      snapshot: null,
      probeReal: false,
      deleted: false,
      holding: false,
      apology: null,
      restarts: 0,
      tickets: { lockout: 388, late: 37, device: 0, household: 0 },
    },
    log: [],
    logAt: [],
    cards: {},
    cardOrder: [],
    results: {},
    lastResult: {},
    asked: [],
    answers: {},
    online: [],
    standing: { noor: 0, callum: 0, ama: 0, jun: 0, dale: 0 },
    flags: [],
    theories: Object.fromEntries(inc.theories.map((t) => [t.id, { raised: null, card: null }])),
    blanks: { lockout: null, skip: null, origin: null, link: null, count: null, data: null, blind: null },
    risks: [],
    pulls: [],
    on: [],
    harm: [],
    feed: [],
    prompts: [],
    answered: {},
    promises: [],
    pending: [],
    fired: [],
    series: [],
    handoff: null,
    declared: null,
    aftermath: [],
    debrief: null,
    lastChange: 0,
  };
  const api = makeApi(inc, s);
  for (const p of inc.people) if (p.onlineAt(v) <= 0) s.online.push(p.id);
  for (const e of inc.events) {
    if (e.at(v) === 0) {
      s.fired.push(e.id);
      if (!e.when || e.when(s)) e.run(s, api);
    }
  }
  sample(s);
  return s;
}

function sample(s: State): void {
  s.series.push({ minute: s.minute, reached: s.w.reached, exported: s.w.exported, signin: signinRate(s.w, s.minute) });
}

function makeApi(inc: Incident, s: State): Api {
  return {
    say: (from, text) => void s.feed.push({ minute: s.minute, from, text }),
    pull: (card, kind) => pull(inc, s, card, kind),
    raise: (theory) => {
      const t = s.theories[theory];
      if (t && t.raised === null) t.raised = s.minute;
    },
    prompt: (id) => {
      const def = inc.prompts.find((p) => p.id === id);
      if (def && !s.prompts.some((p) => p.id === id) && !(id in s.answered)) s.prompts.push({ id, minute: s.minute, expires: s.minute + def.life });
    },
    later: (minutes, event) => void s.pending.push({ at: s.minute + minutes, event }),
    promise: (person, due) => void s.promises.push({ person, due, base: keyCount(inc, s), kept: null }),
    standing: (person, delta) => {
      s.standing[person] = Math.max(-2, Math.min(2, s.standing[person] + delta));
    },
    harm: (lever, text) => void s.harm.push({ lever, minute: s.minute, text }),
    arrive: (person) => arrive(inc, s, person),
    flag: (name) => {
      if (!s.flags.includes(name)) s.flags.push(name);
    },
    changed: () => {
      s.lastChange = s.minute;
    },
  };
}

function arrive(inc: Incident, s: State, person: PersonId): void {
  if (s.online.includes(person)) return;
  s.online.push(person);
  const def = inc.people.find((p) => p.id === person);
  if (def) s.feed.push({ minute: s.minute, from: person, text: def.arrive });
}

function pull(inc: Incident, s: State, id: string, kind?: Kind): void {
  const def = inc.cards.find((c) => c.id === id);
  if (!def) throw new Error(`Unknown card ${id}`);
  const d = derive(inc, s);
  const before = s.cards[id];
  const wanted = kind ?? def.kind;
  const best: Kind = before && RANK[before.kind] > RANK[wanted] ? before.kind : wanted;
  const terms: Term[] = (def.terms?.(s, d) ?? []).map((t) => ({ id: `${id}:${t.key}`, type: t.type, text: t.text, kind: t.kind ?? best, card: id, value: t.value }));
  s.cards[id] = { id, minute: s.minute, kind: best, lines: def.lines(s, d), terms };
  if (!s.cardOrder.includes(id)) s.cardOrder.push(id);
}

export function keyCount(inc: Incident, s: State): number {
  const w = s.w;
  const over = w.live === 0 && (!w.defectA || w.thiefLocked);
  return inc.keyCards.filter((c) => s.cards[c]).length + (over ? 1 : 0);
}

export function allTerms(inc: Incident, s: State): Term[] {
  const defaults: Term[] = inc.defaultTerms.map((t) => ({ id: `default:${t.key}`, type: t.type, text: t.text, kind: t.kind ?? "inferred", card: "", value: t.value }));
  return [...defaults, ...s.cardOrder.flatMap((c) => s.cards[c].terms)];
}

export function findTerm(inc: Incident, s: State, id: string | null): Term | null {
  if (!id) return null;
  return allTerms(inc, s).find((t) => t.id === id) ?? null;
}

export function leverVisible(l: LeverDef, s: State): boolean {
  return !l.needs || l.needs(s);
}

export function askCost(s: State, person: PersonId): number {
  const st = s.standing[person];
  return st >= 1 ? 0 : st <= -1 ? 2 : 1;
}

export function riskCost(s: State, person: PersonId): number {
  return s.standing[person] >= 1 ? 1 : 2;
}

// Why an action cannot be taken now, or null when it can.
export function refusal(inc: Incident, s: State, a: Action): string | null {
  if (s.phase === "done") return "The run is over.";
  if (a.t === "fill") {
    if (a.term === null) return null;
    const term = findTerm(inc, s, a.term);
    const blank = inc.blanks.find((b) => b.id === a.blank);
    if (!term || !blank) return "Unknown term.";
    return term.type === blank.type ? null : "That term does not fit this blank.";
  }
  if (a.t === "rule") {
    const t = s.theories[a.theory];
    if (!t || t.raised === null) return "Nobody has raised that theory.";
    return a.card === null || s.cards[a.card] ? null : "You do not hold that card.";
  }
  if (a.t === "debrief") return s.phase === "ended" ? null : "Declare first.";
  if (s.phase !== "desk") return "The incident has been declared.";
  switch (a.t) {
    case "probe": {
      const p = inc.probes.find((x) => x.id === a.id);
      if (!p) return "Unknown source.";
      return !p.when || p.when(s) ? null : "Not available yet.";
    }
    case "ask": {
      const t = inc.topics.find((x) => x.id === a.id);
      if (!t) return "Unknown topic.";
      if (!s.online.includes(t.person)) return "They are not online.";
      if (s.asked.includes(t.id)) return "Already asked.";
      return !t.when || t.when(s) ? null : "Not available yet.";
    }
    case "page":
      return s.online.includes(a.person) ? "Already online." : null;
    case "lever": {
      const l = inc.levers.find((x) => x.id === a.id);
      if (!l) return "Unknown switch.";
      if (!leverVisible(l, s)) return "Not earned yet.";
      return l.blocked?.(s) ?? null;
    }
    case "risk": {
      const l = inc.levers.find((x) => x.id === a.id);
      if (!l || !leverVisible(l, s)) return "Unknown switch.";
      if (s.risks.includes(l.id)) return "Already asked.";
      return s.online.includes(l.owner) ? null : "The owner is not online.";
    }
    case "reply": {
      const def = inc.prompts.find((p) => p.id === a.prompt);
      if (!def || !s.prompts.some((p) => p.id === a.prompt)) return "Nobody is waiting on that.";
      return def.options.some((o) => o.id === a.option) ? null : "Unknown reply.";
    }
    case "handoff": {
      if (!s.flags.includes("handoff")) return "Ask Ama what she needs first.";
      if (a.count !== null && findTerm(inc, s, a.count)?.type !== "count") return "Unknown count.";
      if (a.data !== null && findTerm(inc, s, a.data)?.type !== "data") return "Unknown data category.";
      return null;
    }
    case "declare":
      if (a.signals.length > 3) return "Pick at most three signals.";
      return a.signals.every((c) => s.cards[c]) ? null : "You do not hold that card.";
  }
}

export function canDo(inc: Incident, s: State, a: Action): boolean {
  return refusal(inc, s, a) === null;
}

export function costOf(inc: Incident, s: State, a: Action): number {
  switch (a.t) {
    case "probe":
      return inc.probes.find((p) => p.id === a.id)?.cost ?? 0;
    case "ask": {
      const t = inc.topics.find((x) => x.id === a.id);
      return t ? askCost(s, t.person) : 0;
    }
    case "page":
      return 1;
    case "lever":
      return inc.levers.find((l) => l.id === a.id)?.cost ?? 0;
    case "risk": {
      const l = inc.levers.find((x) => x.id === a.id);
      return l ? riskCost(s, l.owner) : 0;
    }
    case "handoff":
      return 2;
    default:
      return 0;
  }
}

function advance(inc: Incident, s: State, api: Api, minutes: number): void {
  for (let i = 0; i < minutes && !s.ended; i += 1) {
    s.minute += 1;
    const m = s.minute;
    const w = s.w;
    for (const e of inc.events) {
      if (!s.fired.includes(e.id) && e.at(s.v) === m) {
        s.fired.push(e.id);
        if (!e.when || e.when(s)) e.run(s, api);
      }
    }
    const due = s.pending.filter((p) => p.at === m);
    s.pending = s.pending.filter((p) => p.at !== m);
    for (const p of due) inc.dynamic[p.event]?.(s, api);
    for (const p of s.promises) {
      if (p.kept === null && p.due === m) {
        p.kept = keyCount(inc, s) > p.base;
        api.standing(p.person, p.kept ? 1 : -1);
        inc.dynamic[p.kept ? "promise-kept" : "promise-broken"]?.(s, { ...api, say: (_from, text) => api.say(p.person, text) });
      }
    }
    for (const open of [...s.prompts]) {
      if (open.expires === m) {
        s.prompts = s.prompts.filter((p) => p.id !== open.id);
        s.answered[open.id] = "";
        inc.prompts.find((p) => p.id === open.id)?.ignored(s, api);
      }
    }
    if (m % 10 === 0) exposureTick(w, m, inc.ceiling);
    const rate = signinRate(w, m);
    w.tickets.lockout += rate < 50 ? 14 : rate < 90 ? 3 : 0;
    if (m % 4 === 0) w.tickets.late += 1;
    sample(s);
    if (w.reached >= inc.ceiling) {
      s.ended = "ceiling";
      finish(inc, s);
    }
  }
}

function finish(inc: Incident, s: State): void {
  s.phase = "ended";
  s.prompts = [];
  const later: World = structuredClone(s.w);
  for (let i = 1; i <= 6; i += 1) exposureTick(later, s.minute + i * 10 + 60, inc.ceiling);
  s.aftermath = inc.aftermath(s, later);
}

export function step(inc: Incident, prev: State, a: Action): State {
  if (!canDo(inc, prev, a)) return prev;
  const s = structuredClone(prev);
  const api = makeApi(inc, s);
  advance(inc, s, api, costOf(inc, prev, a));
  // The clock may have ended the run (ceiling) while the action was under way.
  if (s.ended && a.t !== "debrief" && a.t !== "fill" && a.t !== "rule") {
    s.log.push(a);
    s.logAt.push(s.minute);
    return s;
  }
  switch (a.t) {
    case "probe": {
      const def = inc.probes.find((p) => p.id === a.id)!;
      const out = def.run(s, derive(inc, s));
      s.results[def.id] = { ...out, id: def.id, minute: s.minute };
      s.lastResult[def.station] = def.id;
      for (const c of out.cards) pull(inc, s, c);
      break;
    }
    case "ask": {
      const def = inc.topics.find((t) => t.id === a.id)!;
      s.asked.push(def.id);
      s.answers[def.id] = def.answer(s, derive(inc, s));
      def.then?.(s, api);
      break;
    }
    case "page":
      arrive(inc, s, a.person);
      break;
    case "lever": {
      const def = inc.levers.find((l) => l.id === a.id)!;
      let on = true;
      if (def.toggle) {
        on = !s.on.includes(def.id);
        s.on = on ? [...s.on, def.id] : s.on.filter((x) => x !== def.id);
      }
      s.pulls.push({ id: def.id, minute: s.minute });
      def.apply(s, api, on);
      break;
    }
    case "risk":
      s.risks.push(a.id);
      break;
    case "reply": {
      const def = inc.prompts.find((p) => p.id === a.prompt)!;
      s.prompts = s.prompts.filter((p) => p.id !== a.prompt);
      s.answered[a.prompt] = a.option;
      def.options.find((o) => o.id === a.option)!.run(s, api);
      break;
    }
    case "fill":
      s.blanks[a.blank] = a.term;
      break;
    case "rule":
      s.theories[a.theory].card = a.card;
      break;
    case "handoff": {
      const w = s.w;
      s.handoff = {
        minute: s.minute,
        count: findTerm(inc, s, a.count)?.value ?? null,
        data: a.data,
        contained: a.contained,
        trueReached: w.reached,
        trueContained: w.live === 0 && (!w.defectA || w.thiefLocked),
      };
      inc.dynamic.handoff?.(s, api);
      break;
    }
    case "declare":
      s.declared = { minute: s.minute, signals: a.signals };
      s.ended = "declared";
      finish(inc, s);
      break;
    case "debrief":
      s.debrief = { worse: a.worse, changes: a.changes, note: a.note };
      s.phase = "done";
      break;
  }
  s.log.push(a);
  s.logAt.push(s.minute);
  return s;
}

export function replay(inc: Incident, seed: string, log: readonly Action[]): State {
  let s = createRun(inc, seed);
  for (const a of log) s = step(inc, s, a);
  return s;
}

export function heldCards(s: State): Card[] {
  return s.cardOrder.map((c) => s.cards[c]);
}

// Every action that is legal right now, apart from statement edits. Used by the test bots.
export function legalActions(inc: Incident, s: State): Action[] {
  const out: Action[] = [];
  const add = (a: Action) => {
    if (canDo(inc, s, a)) out.push(a);
  };
  for (const p of inc.probes) add({ t: "probe", id: p.id });
  for (const t of inc.topics) add({ t: "ask", id: t.id });
  for (const p of inc.people) add({ t: "page", person: p.id });
  for (const l of inc.levers) {
    add({ t: "lever", id: l.id });
    add({ t: "risk", id: l.id });
  }
  for (const open of s.prompts) for (const o of inc.prompts.find((p) => p.id === open.id)!.options) add({ t: "reply", prompt: open.id, option: o.id });
  return out;
}
