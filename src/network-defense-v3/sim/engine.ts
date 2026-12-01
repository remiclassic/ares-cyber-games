import {
  BOUNDARIES,
  COSTS,
  INITIAL_LINKS,
  INITIAL_RULES,
  MAX_ATTEMPTS,
  MIN_LEGIT_RATIO,
  REPAIR_GRANT,
  TOKEN_SPEED,
  VARIANTS,
  buildFlows,
  buildRounds,
  fenceCrossing,
  linkPolyline,
  polylineLength,
} from "../data/scenario";
import { QUICK_MAX_ATTEMPTS, QUICK_PUZZLES } from "../data/quick";
import { createRng, nextInt, shuffle } from "../../sim/rng";
import { explainAttempt } from "./explain";
import { evaluateGateway, isGated, passesSegment } from "./policy";
import type {
  ApplyResult,
  AttemptRecord,
  Command,
  FlowDef,
  FlowId,
  FlowStats,
  GameState,
  Link,
  NodeId,
  QuickPuzzleId,
  RoundDef,
  RoundStats,
  RuleDraft,
  Token,
} from "./types";

// Deterministic simulation: a seeded traffic order, a fixed tick, and paths chosen by
// breadth-first search with a fixed tie-break. Each round is plan, then launch, then watch;
// no command is accepted while a wave runs, so a launch snapshot replays exactly.

const FLOW_IDS: readonly FlowId[] = ["supplier", "clerk", "outsider", "kiosk"];

export function linkId(a: NodeId, b: NodeId): string {
  return `${a}-${b}`;
}

export function linkBetween(links: readonly Link[], a: NodeId, b: NodeId): Link | undefined {
  return links.find((link) => (link.a === a && link.b === b) || (link.a === b && link.b === a));
}

// Breadth-first shortest path over working links. Ties resolve by link order.
export function findPath(links: readonly Link[], from: NodeId, to: NodeId): NodeId[] | null {
  if (from === to) return [from];
  const previous = new Map<NodeId, NodeId>();
  const queue: NodeId[] = [from];
  const seen = new Set<NodeId>([from]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const link of links) {
      if (link.status !== "up") continue;
      const next = link.a === current ? link.b : link.b === current ? link.a : null;
      if (!next || seen.has(next)) continue;
      seen.add(next);
      previous.set(next, current);
      if (next === to) {
        const path: NodeId[] = [to];
        let step = to;
        while (previous.has(step)) {
          step = previous.get(step)!;
          path.unshift(step);
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

function emptyStats(): RoundStats {
  const one = (): FlowStats => ({ total: 0, delivered: 0, blocked: 0, failed: 0, atGateway: 0, atSegment: 0 });
  return { supplier: one(), clerk: one(), outsider: one(), kiosk: one() };
}

export function roundsFor(state: GameState): RoundDef[] {
  return buildRounds(state.variant);
}

export function currentRound(state: GameState): RoundDef {
  const rounds = roundsFor(state);
  return rounds[Math.min(state.round, rounds.length - 1)];
}

export function flowsFor(state: GameState): Record<FlowId, FlowDef> {
  return buildFlows(state.variant);
}

// Flows in this round's wave, in a stable order.
export function roundFlows(state: GameState): FlowDef[] {
  const flows = flowsFor(state);
  const counts = currentRound(state).counts;
  return FLOW_IDS.filter((id) => (counts[id] ?? 0) > 0).map((id) => flows[id]);
}

// Every flow the learner has met so far (this round and earlier ones).
export function knownFlows(state: GameState): FlowDef[] {
  const flows = flowsFor(state);
  const seen = new Set<FlowId>();
  roundsFor(state)
    .slice(0, state.round + 1)
    .forEach((round) => FLOW_IDS.forEach((id) => (round.counts[id] ?? 0) > 0 && seen.add(id)));
  return FLOW_IDS.filter((id) => seen.has(id)).map((id) => flows[id]);
}

function beginRound(state: GameState): void {
  const def = currentRound(state);
  state.ap += def.apGrant;
  state.apGranted += def.apGrant;
  if (def.failLink) {
    const link = state.links.find((entry) => entry.id === def.failLink);
    if (link) link.status = "down";
  }
}

function blankGame(seed: string): GameState {
  const rng = createRng(`${seed}:variant`);
  const variant = VARIANTS[nextInt(rng, 0, VARIANTS.length)];
  const state: GameState = {
    seed,
    quick: null,
    variant,
    round: 0,
    attempt: 0,
    phase: "planning",
    tick: 0,
    ap: 0,
    apGranted: 0,
    apSpent: 0,
    links: INITIAL_LINKS.map(([a, b]) => ({ id: linkId(a, b), a, b, status: "up", kind: "primary" })),
    rules: INITIAL_RULES.map((rule) => ({ ...rule })),
    segment: null,
    builtRoutes: [],
    inspected: [],
    assessments: {},
    tokens: [],
    schedule: [],
    spawnIndex: 0,
    stats: emptyStats(),
    setbacks: 0,
    nextId: 1,
    pending: [],
    attempts: [],
    launchSnapshot: "",
  };
  return state;
}

export function createGame(seed: string): GameState {
  const state = blankGame(seed);
  beginRound(state);
  return state;
}

// The fix each earlier round's reference plan leaves behind, used to set up a quick round.
export const QUICK_PRESET_RULE: RuleDraft = { action: "deny", source: "outsider", service: "admin" };
export const QUICK_PRESET_SEGMENT: Readonly<{ boundary: "finance"; allow: readonly FlowId[] }> = { boundary: "finance", allow: ["supplier", "clerk"] };

// A quick round: one round of the scenario on its own, with the network already in the state
// the earlier rounds would have left it in after the reference plan.
//   scope   = round 1 as it starts in the full scenario.
//   segment = round 2 with the scoped Gateway rule already in place.
//   recover = round 3 with that rule and the Finance-only segment already in place.
// Sources the earlier rounds would have dealt with start inspected and judged, so the learner
// is not charged to re-read them; the sources this round introduces start uninspected.
// The round gets its normal action-point grant and nothing is carried over.
export function createQuickGame(seed: string, puzzle: QuickPuzzleId): GameState {
  const def = QUICK_PUZZLES.find((entry) => entry.id === puzzle);
  if (!def) throw new Error(`No such quick round: ${puzzle}`);
  const state = blankGame(seed);
  state.quick = puzzle;
  state.round = def.round;
  const flows = buildFlows(state.variant);
  if (def.round >= 1) {
    state.rules.push({ id: `r${state.nextId++}`, ...QUICK_PRESET_RULE });
    for (const id of ["supplier", "outsider"] as const) {
      state.inspected.push(id);
      state.assessments[id] = flows[id].permitted ? "permitted" : "violates";
    }
  }
  if (def.round >= 2) {
    state.segment = { boundary: QUICK_PRESET_SEGMENT.boundary, allow: [...QUICK_PRESET_SEGMENT.allow] };
    for (const id of ["clerk", "kiosk"] as const) {
      state.inspected.push(id);
      state.assessments[id] = flows[id].permitted ? "permitted" : "violates";
    }
  }
  beginRound(state);
  return state;
}

export function commandCost(state: GameState, command: Command): number {
  switch (command.type) {
    case "inspect":
      return state.inspected.includes(command.flow) ? 0 : COSTS.inspect;
    case "addRule":
      return COSTS.rule;
    case "setSegment":
      return state.segment ? COSTS.revise : COSTS.segment;
    case "addRoute":
      return currentRound(state).candidates.find((candidate) => candidate.id === command.routeId)?.cost ?? 0;
    case "editRule":
    case "removeRule":
    case "removeSegment":
    case "removeRoute":
      return COSTS.revise;
    default:
      return 0;
  }
}

const sameRule = (a: RuleDraft, b: RuleDraft): boolean => a.action === b.action && a.source === b.source && a.service === b.service;

function validate(state: GameState, command: Command): string | null {
  const def = currentRound(state);
  const allowed = (kind: "inspect" | "rule" | "segment" | "route") => def.actions.includes(kind);
  switch (command.type) {
    case "inspect":
      if (!roundFlows(state).some((flow) => flow.id === command.flow)) return "That source is not sending traffic this round.";
      return state.inspected.includes(command.flow) ? "Already inspected." : null;
    case "assess":
      return state.inspected.includes(command.flow) ? null : "Inspect the source before judging it.";
    case "addRule":
      if (!allowed("rule")) return "Gateway rules are not available this round.";
      return state.rules.some((rule) => sameRule(rule, command.rule)) ? "That rule already exists." : null;
    case "editRule": {
      if (!allowed("rule")) return "Gateway rules are not available this round.";
      const rule = state.rules.find((entry) => entry.id === command.ruleId);
      if (!rule) return "No such rule.";
      return sameRule(rule, command.rule) ? "Nothing changed." : null;
    }
    case "removeRule":
      if (!allowed("rule")) return "Gateway rules are not available this round.";
      return state.rules.some((entry) => entry.id === command.ruleId) ? null : "No such rule.";
    case "setSegment": {
      if (!allowed("segment")) return "Segments unlock in round 2.";
      if (!BOUNDARIES[command.boundary]) return "No such boundary.";
      const allow = [...new Set(command.allow)].sort();
      const same = state.segment && state.segment.boundary === command.boundary && [...state.segment.allow].sort().join() === allow.join();
      return same ? "Nothing changed." : null;
    }
    case "removeSegment":
      if (!allowed("segment")) return "Segments unlock in round 2.";
      return state.segment ? null : "There is no segment to remove.";
    case "addRoute":
      if (!allowed("route")) return "Backup routes unlock in round 3.";
      if (!def.candidates.some((candidate) => candidate.id === command.routeId)) return "No such route.";
      return state.builtRoutes.includes(command.routeId) ? "That route is already built." : null;
    case "removeRoute":
      return state.builtRoutes.includes(command.routeId) ? null : "That route is not built.";
    case "launch":
      return null;
  }
}

function buildSchedule(state: GameState): void {
  const def = currentRound(state);
  const list: FlowId[] = [];
  for (const id of FLOW_IDS) for (let i = 0; i < (def.counts[id] ?? 0); i += 1) list.push(id);
  // A different order on each attempt, so a retry is not a recording of the last wave.
  shuffle(createRng(`${state.seed}:traffic:${state.round}:${state.attempt}`), list);
  state.schedule = list.map((flow, index) => ({ tick: 8 + index * def.spacing, flow }));
  state.spawnIndex = 0;
  state.tokens = [];
  state.tick = 0;
  state.stats = emptyStats();
  for (const id of list) state.stats[id].total += 1;
}

function snapshot(state: GameState): string {
  // History is left out: a replay only needs the board as it stood at launch.
  return JSON.stringify({ ...state, attempts: [], pending: [], launchSnapshot: "" });
}

export function apply(state: GameState, command: Command): ApplyResult {
  if (state.phase !== "planning") return { ok: false, error: "The wave is running. Plan between waves." };
  const error = validate(state, command);
  if (error) return { ok: false, error };
  const cost = commandCost(state, command);
  if (cost > state.ap) return { ok: false, error: `Not enough action points: this costs ${cost} and you have ${state.ap}.` };
  state.ap -= cost;
  state.apSpent += cost;

  switch (command.type) {
    case "inspect":
      state.inspected.push(command.flow);
      break;
    case "assess":
      state.assessments[command.flow] = command.verdict;
      break;
    case "addRule":
      state.rules.push({ id: `r${state.nextId++}`, ...command.rule });
      break;
    case "editRule": {
      const rule = state.rules.find((entry) => entry.id === command.ruleId)!;
      Object.assign(rule, command.rule);
      delete rule.note;
      break;
    }
    case "removeRule":
      state.rules = state.rules.filter((entry) => entry.id !== command.ruleId);
      break;
    case "setSegment":
      state.segment = { boundary: command.boundary, allow: [...new Set(command.allow)] };
      break;
    case "removeSegment":
      state.segment = null;
      break;
    case "addRoute": {
      const candidate = currentRound(state).candidates.find((entry) => entry.id === command.routeId)!;
      for (const { a, b, ungated } of candidate.links) {
        if (!linkBetween(state.links, a, b)) state.links.push({ id: linkId(a, b), a, b, status: "up", kind: "backup", routeId: candidate.id, ...(ungated ? { ungated: true } : {}) });
      }
      state.builtRoutes.push(candidate.id);
      break;
    }
    case "removeRoute":
      state.links = state.links.filter((link) => link.routeId !== command.routeId);
      state.builtRoutes = state.builtRoutes.filter((id) => id !== command.routeId);
      break;
    case "launch":
      buildSchedule(state);
      state.phase = "running";
      state.launchSnapshot = snapshot(state);
      return { ok: true, cost };
  }
  state.pending.push(command);
  return { ok: true, cost };
}

export function launch(state: GameState): ApplyResult {
  return apply(state, { type: "launch" });
}

function resolve(state: GameState, token: Token, outcome: "delivered" | "blocked" | "failed", reason?: Token["reason"]): void {
  token.state = outcome;
  token.reason = reason;
  token.resolvedTick = state.tick;
  const stats = state.stats[token.flow];
  stats[outcome] += 1;
  if (reason === "segment") stats.atSegment += 1;
  if (reason === "rule" || reason === "default") stats.atGateway += 1;
}

function spawn(state: GameState, flow: FlowDef): void {
  const token: Token = {
    id: state.nextId++,
    flow: flow.id,
    permitted: flow.permitted,
    path: findPath(state.links, flow.origin, flow.dest),
    leg: 0,
    progress: 0,
    gatePassed: -1,
    state: "moving",
    resolvedTick: -1,
  };
  state.tokens.push(token);
  if (!token.path) resolve(state, token, "failed", "noroute");
}

function move(state: GameState, token: Token, flows: Record<FlowId, FlowDef>): void {
  const path = token.path!;
  const from = path[token.leg];
  const to = path[token.leg + 1];
  const flow = flows[token.flow];
  token.progress += TOKEN_SPEED / Math.max(0.01, polylineLength(linkPolyline(from, to)));

  // Segment gate, part-way along a link that enters the segment.
  const link = linkBetween(state.links, from, to)!;
  if (state.segment && token.gatePassed < token.leg && isGated(state.segment, link, from, to)) {
    const gateAt = fenceCrossing(state.segment.boundary, from, to)?.t ?? 0.5;
    if (token.progress >= gateAt) {
      if (!passesSegment(state.segment, flow)) {
        token.progress = gateAt;
        resolve(state, token, "blocked", "segment");
        return;
      }
      token.gatePassed = token.leg;
    }
  }
  if (token.progress < 1) return;

  token.leg += 1;
  token.progress = 0;
  if (to === "gateway") {
    const decision = evaluateGateway(state.rules, flow);
    if (!decision.allowed) {
      resolve(state, token, "blocked", decision.ruleId === "default" ? "default" : "rule");
      return;
    }
  }
  if (token.leg >= path.length - 1) resolve(state, token, "delivered");
}

export function attemptSucceeded(state: GameState, stats: RoundStats): boolean {
  const flows = flowsFor(state);
  let legitTotal = 0;
  let legitDelivered = 0;
  let prohibitedDelivered = 0;
  for (const id of FLOW_IDS) {
    if (flows[id].permitted) {
      legitTotal += stats[id].total;
      legitDelivered += stats[id].delivered;
    } else prohibitedDelivered += stats[id].delivered;
  }
  return prohibitedDelivered === 0 && (legitTotal === 0 || legitDelivered / legitTotal >= MIN_LEGIT_RATIO);
}

function finishAttempt(state: GameState): void {
  const outcome = attemptSucceeded(state, state.stats) ? "success" : "setback";
  const { headline, lines } = explainAttempt(state, outcome);
  const record: AttemptRecord = {
    round: state.round,
    attempt: state.attempt,
    outcome,
    headline,
    explanations: lines,
    stats: JSON.parse(JSON.stringify(state.stats)) as RoundStats,
    commands: [...state.pending],
    snapshot: state.launchSnapshot,
  };
  state.attempts.push(record);
  state.pending = [];
  state.phase = "roundEnd";
}

// One simulation tick. Does nothing unless a wave is running.
export function step(state: GameState): void {
  if (state.phase !== "running") return;
  const flows = flowsFor(state);
  state.tick += 1;
  while (state.spawnIndex < state.schedule.length && state.schedule[state.spawnIndex].tick <= state.tick) {
    spawn(state, flows[state.schedule[state.spawnIndex].flow]);
    state.spawnIndex += 1;
  }
  for (const token of state.tokens) if (token.state === "moving") move(state, token, flows);
  if (state.spawnIndex >= state.schedule.length && state.tokens.every((token) => token.state !== "moving")) finishAttempt(state);
}

export function runWave(state: GameState): AttemptRecord {
  const result = launch(state);
  if (!result.ok) throw new Error(result.error);
  let guard = 0;
  while (state.phase === "running" && guard++ < 20000) step(state);
  return state.attempts[state.attempts.length - 1];
}

export function lastAttempt(state: GameState): AttemptRecord | null {
  return state.attempts[state.attempts.length - 1] ?? null;
}

// What pressing Continue will do after a wave.
export function nextAfterResult(state: GameState): "retry" | "nextRound" | "complete" {
  const last = lastAttempt(state);
  // A quick round is one round only: one retry after a setback, then it is over.
  const attempts = state.quick ? QUICK_MAX_ATTEMPTS : MAX_ATTEMPTS;
  if (last && last.outcome === "setback" && state.attempt < attempts - 1) return "retry";
  if (state.quick) return "complete";
  return state.round >= roundsFor(state).length - 1 ? "complete" : "nextRound";
}

// Leaves the round-end state: replay the round after a setback, or move on.
export function advance(state: GameState): void {
  if (state.phase !== "roundEnd") return;
  const next = nextAfterResult(state);
  state.tokens = [];
  state.schedule = [];
  state.spawnIndex = 0;
  state.tick = 0;
  if (next === "retry") {
    state.attempt += 1;
    state.setbacks += 1;
    state.ap += REPAIR_GRANT;
    state.apGranted += REPAIR_GRANT;
    state.phase = "planning";
    return;
  }
  if (lastAttempt(state)?.outcome === "setback") state.setbacks += 1;
  if (next === "complete") {
    state.phase = "complete";
    return;
  }
  state.round += 1;
  state.attempt = 0;
  state.phase = "planning";
  beginRound(state);
}

// A fresh running state for an attempt, ready to be stepped: the debrief replays use this.
export function replayState(record: AttemptRecord): GameState {
  const state = JSON.parse(record.snapshot) as GameState;
  state.attempts = [];
  state.pending = [];
  return state;
}
