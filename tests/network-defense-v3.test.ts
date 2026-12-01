import { describe, expect, it } from "vitest";
import { ACTIVITY_ID, BOUNDARIES, CHECKPOINTS, COSTS, IDEAL_SPEND, MAX_ATTEMPTS, REPAIR_GRANT, buildFlows, buildRounds, fenceCrossing } from "../src/network-defense-v3/data/scenario";
import { QUICK_MAX_ATTEMPTS, QUICK_PUZZLES, puzzleForDay, quickPuzzle } from "../src/network-defense-v3/data/quick";
import { advance, apply, createGame, createQuickGame, currentRound, findPath, flowsFor, nextAfterResult, replayState, roundFlows, runWave, step } from "../src/network-defense-v3/sim/engine";
import { describeCommand } from "../src/network-defense-v3/sim/explain";
import { crossesGateway, evaluateGateway } from "../src/network-defense-v3/sim/policy";
import { calculateScore, idealSpend } from "../src/network-defense-v3/sim/scoring";
import type { AttemptRecord, Command, FlowId, GameState, QuickPuzzleId } from "../src/network-defense-v3/sim/types";

const SEEDS = ["first-run", "a", "b", "c", "d", "e", "f", "g"];

function must(state: GameState, command: Command): void {
  const result = apply(state, command);
  if (!result.ok) throw new Error(`${command.type}: ${result.error}`);
}

type Plan = (state: GameState) => void;

// Plays a round with `plan` once, then keeps launching unchanged until the game moves on.
function playRound(state: GameState, plan: Plan): AttemptRecord[] {
  const round = state.round;
  const records: AttemptRecord[] = [];
  plan(state);
  while (state.phase === "planning" && state.round === round) {
    records.push(runWave(state));
    advance(state);
  }
  return records;
}

const inspectAll: Plan = (state) => {
  for (const id of Object.keys(currentRound(state).counts) as FlowId[]) if (!state.inspected.includes(id)) must(state, { type: "inspect", flow: id });
};
const goodRule: Plan = (state) => must(state, { type: "addRule", rule: { action: "deny", source: "outsider", service: "admin" } });
const goodSegment: Plan = (state) => must(state, { type: "setSegment", boundary: "finance", allow: ["supplier", "clerk"] });
const relay: Plan = (state) => must(state, { type: "addRoute", routeId: "relay" });
const patch: Plan = (state) => must(state, { type: "addRoute", routeId: "patch" });
const nothing: Plan = () => undefined;
const both = (...plans: Plan[]): Plan => (state) => plans.forEach((plan) => plan(state));

function referenceRun(seed: string): GameState {
  const state = createGame(seed);
  playRound(state, both(inspectAll, goodRule));
  playRound(state, both(inspectAll, goodSegment));
  playRound(state, relay);
  return state;
}

// Reaches the start of round 2 or 3 with the reference plan behind it.
function atRound(seed: string, round: 1 | 2): GameState {
  const state = createGame(seed);
  playRound(state, both(inspectAll, goodRule));
  if (round === 2) playRound(state, both(inspectAll, goodSegment));
  return state;
}

const text = (record: AttemptRecord): string => record.explanations.join(" ");

describe("content", () => {
  it("is a three-round scenario with a v0.3 activity id", () => {
    expect(ACTIVITY_ID.endsWith("/v0.3")).toBe(true);
    expect(buildRounds(createGame("a").variant)).toHaveLength(3);
  });

  it("uses only documentation or private addresses", () => {
    for (const seed of SEEDS) {
      for (const flow of Object.values(buildFlows(createGame(seed).variant))) {
        expect(/^(203\.0\.113\.|198\.51\.100\.|192\.0\.2\.|10\.)/.test(flow.address), flow.address).toBe(true);
      }
    }
  });

  it("has two permitted and two prohibited sources, one of each inside the network", () => {
    const flows = Object.values(flowsFor(createGame("a")));
    expect(flows.filter((flow) => flow.permitted && crossesGateway(flow))).toHaveLength(1);
    expect(flows.filter((flow) => flow.permitted && !crossesGateway(flow))).toHaveLength(1);
    expect(flows.filter((flow) => !flow.permitted && crossesGateway(flow))).toHaveLength(1);
    expect(flows.filter((flow) => !flow.permitted && !crossesGateway(flow))).toHaveLength(1);
  });

  it("gives every checkpoint exactly one correct option and feedback on all", () => {
    for (const checkpoint of Object.values(CHECKPOINTS)) {
      expect(checkpoint.options.filter((option) => option.correct)).toHaveLength(1);
      for (const option of checkpoint.options) expect(option.feedback.length).toBeGreaterThan(20);
    }
  });

  it("puts a gate where each link enters a boundary", () => {
    expect(fenceCrossing("finance", "core", "finance")).toMatchObject({ x: 7, y: 4.5 });
    expect(fenceCrossing("finance", "backup", "finance")).toMatchObject({ x: 8.5, y: 6 });
    expect(fenceCrossing("finance-office", "core", "office")).toMatchObject({ x: 5.5, y: 3 });
    expect(fenceCrossing("finance-office", "office", "finance")).toBeNull();
    expect(BOUNDARIES["finance-office"].inside).toContain("office");
  });

  it("varies by seed", () => {
    const variants = new Set(SEEDS.map((seed) => createGame(seed).variant.outsiderAddress));
    expect(variants.size).toBeGreaterThan(1);
  });
});

describe("reference plan", () => {
  it.each(SEEDS)("passes every round first try and scores 100%% (seed %s)", (seed) => {
    const state = referenceRun(seed);
    expect(state.phase).toBe("complete");
    expect(state.attempts).toHaveLength(3);
    expect(state.attempts.every((attempt) => attempt.outcome === "success")).toBe(true);
    expect(state.setbacks).toBe(0);
    expect(state.apSpent).toBe(IDEAL_SPEND);
    const score = calculateScore(state);
    expect(score.total).toBeGreaterThanOrEqual(0.99);
    expect(score.legitDelivered).toBe(score.legitTotal);
    expect(score.prohibitedBlocked).toBe(score.prohibitedTotal);
  });

  it("accepts other scoped Gateway rules", () => {
    for (const plan of [
      (state: GameState) => must(state, { type: "addRule", rule: { action: "deny", source: "any", service: "admin" } }),
      (state: GameState) => {
        must(state, { type: "removeRule", ruleId: "legacy" });
        must(state, { type: "addRule", rule: { action: "allow", source: "supplier", service: "invoice" } });
      },
    ]) {
      const state = createGame("a");
      const [first] = playRound(state, plan);
      expect(first.outcome).toBe("success");
    }
  });
});

describe("round 1: scope the rule", () => {
  it.each(SEEDS)("doing nothing lets the outsider in and fails (seed %s)", (seed) => {
    const state = createGame(seed);
    const records = playRound(state, nothing);
    expect(records).toHaveLength(MAX_ATTEMPTS);
    expect(records.every((record) => record.outcome === "setback")).toBe(true);
    expect(records[0].stats.outsider.delivered).toBe(5);
    expect(text(records[0])).toContain("legacy rule allows everything");
  });

  it.each(SEEDS)("a blanket DENY stops approved invoices and cannot earn the best result (seed %s)", (seed) => {
    const state = createGame(seed);
    const blanket: Plan = (s) => must(s, { type: "addRule", rule: { action: "deny", source: "any", service: "any" } });
    const [first] = playRound(state, blanket);
    expect(first.outcome).toBe("setback");
    expect(first.stats.supplier.atGateway).toBe(5);
    expect(text(first)).toContain("blocked all outside access");
    playRound(state, both(inspectAll, goodSegment));
    playRound(state, relay);
    expect(state.phase).toBe("complete");
    expect(calculateScore(state).total).toBeLessThan(0.8);
    expect(calculateScore(state).total).toBeLessThan(calculateScore(referenceRun(seed)).total);
  });

  it("explains an ALLOW-only rule, a DENY that misses, an over-broad DENY and a bare default deny", () => {
    let state = createGame("a");
    must(state, { type: "addRule", rule: { action: "allow", source: "supplier", service: "invoice" } });
    expect(text(runWave(state))).toContain("An ALLOW rule doesn't stop anything");

    state = createGame("a");
    must(state, { type: "addRule", rule: { action: "deny", source: "any", service: "ledger" } });
    expect(text(runWave(state))).toContain("doesn't match its requests");

    state = createGame("a");
    must(state, { type: "addRule", rule: { action: "deny", source: "supplier", service: "any" } });
    expect(text(runWave(state))).toContain("also caught Northwind Supply");

    state = createGame("a");
    must(state, { type: "removeRule", ruleId: "legacy" });
    const record = runWave(state);
    expect(text(record)).toContain("default deny");
    expect(record.stats.outsider.atGateway).toBe(5);
    expect(record.outcome).toBe("setback");
  });
});

describe("round 2: segment", () => {
  it.each(SEEDS)("a Gateway rule naming the kiosk never sees it, and the explanation says so (seed %s)", (seed) => {
    const state = atRound(seed, 1);
    must(state, { type: "addRule", rule: { action: "deny", source: "kiosk", service: "any" } });
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.kiosk.delivered).toBe(5);
    expect(record.stats.kiosk.atGateway).toBe(0);
    expect(text(record)).toContain("never crosses the Gateway");
  });

  it("even DENY Any at the Gateway does not stop the kiosk", () => {
    const state = atRound("a", 1);
    must(state, { type: "addRule", rule: { action: "deny", source: "any", service: "any" } });
    const record = runWave(state);
    expect(record.stats.kiosk.delivered).toBe(5);
    expect(record.stats.supplier.delivered).toBe(0);
    expect(evaluateGateway(state.rules, flowsFor(state).kiosk).allowed).toBe(false);
  });

  it.each(SEEDS)("a boundary that includes the office floor does not stop the kiosk (seed %s)", (seed) => {
    const state = atRound(seed, 1);
    must(state, { type: "setSegment", boundary: "finance-office", allow: ["supplier", "clerk"] });
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.kiosk.delivered).toBe(5);
    expect(text(record)).toContain("only controls what crosses its edge");
  });

  it.each(SEEDS)("segmenting everything off stops approved work and cannot earn the best result (seed %s)", (seed) => {
    const state = atRound(seed, 1);
    const sealed: Plan = (s) => must(s, { type: "setSegment", boundary: "finance", allow: [] });
    const [first] = playRound(state, sealed);
    expect(first.outcome).toBe("setback");
    expect(first.stats.kiosk.atSegment).toBe(5);
    expect(first.stats.clerk.atSegment).toBe(4);
    expect(first.stats.supplier.atSegment).toBe(4);
    expect(text(first)).toContain("Segmenting everything off");
    playRound(state, relay);
    expect(calculateScore(state).total).toBeLessThan(0.8);
  });

  it("explains a kiosk ticked to cross, and a clerk left off the list", () => {
    let state = atRound("a", 1);
    must(state, { type: "setSegment", boundary: "finance", allow: ["supplier", "clerk", "kiosk"] });
    expect(text(runWave(state))).toContain("ticked on the segment's crossing list");

    state = atRound("a", 1);
    must(state, { type: "setSegment", boundary: "finance", allow: ["supplier"] });
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(text(record)).toContain("Finance clerk PC is not on the crossing list");
  });

  it("explains doing nothing", () => {
    const state = atRound("a", 1);
    expect(text(runWave(state))).toContain("Nothing stands between the office floor and Finance");
  });
});

describe("round 3: recover safely", () => {
  it.each(SEEDS)("no route: Finance is unreachable and requests are lost (seed %s)", (seed) => {
    const state = atRound(seed, 2);
    expect(findPath(state.links, "internet", "finance")).toBeNull();
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.supplier.failed).toBe(4);
    expect(record.stats.clerk.failed).toBe(4);
    expect(text(record)).toContain("Finance stayed unreachable");
  });

  it.each(SEEDS)("the patch cable lets the kiosk walk around the segment (seed %s)", (seed) => {
    const state = atRound(seed, 2);
    patch(state);
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.kiosk.delivered).toBe(4);
    expect(record.stats.kiosk.atSegment).toBe(0);
    expect(text(record)).toContain("without passing a segment gate");
  });

  it.each(SEEDS)("the relay route keeps the boundary and approved traffic really uses the relay (seed %s)", (seed) => {
    const state = atRound(seed, 2);
    relay(state);
    expect(findPath(state.links, "internet", "finance")).toEqual(["internet", "gateway", "core", "backup", "finance"]);
    expect(findPath(state.links, "office", "finance")).toEqual(["office", "core", "backup", "finance"]);
    const record = runWave(state);
    expect(record.outcome).toBe("success");
    expect(record.stats.kiosk.atSegment).toBe(4);
    expect(record.stats.supplier.delivered).toBe(4);
    expect(record.stats.clerk.delivered).toBe(4);
    expect(text(record)).toContain("same crossing list applied");
  });

  it("the cheaper route is the unsafe one", () => {
    const candidates = buildRounds(createGame("a").variant)[2].candidates;
    const cost = (id: string) => candidates.find((candidate) => candidate.id === id)!.cost;
    expect(cost("patch")).toBeLessThan(cost("relay"));
  });
});

describe("scoring and flow", () => {
  it.each(SEEDS)("doing nothing all game scores far below the reference (seed %s)", (seed) => {
    const state = createGame(seed);
    for (let round = 0; round < 3; round += 1) playRound(state, nothing);
    expect(state.phase).toBe("complete");
    expect(state.attempts).toHaveLength(3 * MAX_ATTEMPTS);
    expect(calculateScore(state).total).toBeLessThan(0.6);
  });

  it.each(SEEDS)("a failed attempt still counts after a successful retry (seed %s)", (seed) => {
    const state = createGame(seed);
    runWave(state);
    expect(nextAfterResult(state)).toBe("retry");
    advance(state);
    expect(state.attempt).toBe(1);
    expect(state.setbacks).toBe(1);
    goodRule(state);
    expect(runWave(state).outcome).toBe("success");
    advance(state);
    expect(state.round).toBe(1);
    const score = calculateScore(state);
    expect(score.prohibitedTotal).toBe(10);
    expect(score.prohibitedBlocked).toBe(5);
    expect(score.security).toBeCloseTo(0.5);
  });

  it("grants repair points after a setback and moves on after the last attempt", () => {
    const state = createGame("a");
    const before = state.ap;
    runWave(state);
    advance(state);
    expect(state.ap).toBe(before + REPAIR_GRANT);
    runWave(state);
    advance(state);
    runWave(state);
    expect(nextAfterResult(state)).toBe("nextRound");
    advance(state);
    expect(state.round).toBe(1);
    expect(state.setbacks).toBe(MAX_ATTEMPTS);
  });

  it("charges the stated costs and rejects what cannot be afforded or is locked", () => {
    const state = createGame("a");
    const start = state.ap;
    must(state, { type: "inspect", flow: "supplier" });
    expect(state.ap).toBe(start - COSTS.inspect);
    expect(apply(state, { type: "inspect", flow: "supplier" }).ok).toBe(false);
    expect(apply(state, { type: "inspect", flow: "kiosk" }).ok).toBe(false);
    expect(apply(state, { type: "setSegment", boundary: "finance", allow: [] }).ok).toBe(false);
    expect(apply(state, { type: "addRoute", routeId: "relay" }).ok).toBe(false);
    must(state, { type: "addRule", rule: { action: "deny", source: "outsider", service: "admin" } });
    expect(state.ap).toBe(start - COSTS.inspect - COSTS.rule);
    must(state, { type: "addRule", rule: { action: "deny", source: "any", service: "admin" } });
    const broke = apply(state, { type: "addRule", rule: { action: "deny", source: "any", service: "invoice" } });
    expect(broke.ok).toBe(false);
    if (!broke.ok) expect(broke.error).toContain("Not enough action points");
    const ap = state.ap;
    must(state, { type: "assess", flow: "supplier", verdict: "permitted" });
    expect(state.ap).toBe(ap);
  });

  it("charges the full price for a first segment and the revise price for changes", () => {
    const state = atRound("a", 1);
    const start = state.ap;
    must(state, { type: "setSegment", boundary: "finance-office", allow: [] });
    expect(state.ap).toBe(start - COSTS.segment);
    must(state, { type: "setSegment", boundary: "finance", allow: ["supplier", "clerk"] });
    expect(state.ap).toBe(start - COSTS.segment - COSTS.revise);
    expect(apply(state, { type: "setSegment", boundary: "finance", allow: ["clerk", "supplier"] }).ok).toBe(false);
  });

  it("accepts no commands while a wave runs", () => {
    const state = createGame("a");
    must(state, { type: "launch" });
    expect(apply(state, { type: "addRule", rule: { action: "deny", source: "outsider", service: "admin" } }).ok).toBe(false);
  });

  it.each(SEEDS)("replaying an attempt snapshot reproduces the same wave (seed %s)", (seed) => {
    const state = atRound(seed, 2);
    patch(state);
    const record = runWave(state);
    for (let pass = 0; pass < 2; pass += 1) {
      const copy = replayState(record);
      expect(copy.phase).toBe("running");
      let guard = 0;
      while (copy.phase === "running" && guard++ < 20000) step(copy);
      expect(copy.stats).toEqual(record.stats);
      expect(copy.attempts[0].outcome).toBe(record.outcome);
    }
  });

  it("is deterministic for a seed and records what was done in words", () => {
    const a = referenceRun("c");
    const b = referenceRun("c");
    expect(a.attempts.map((attempt) => attempt.stats)).toEqual(b.attempts.map((attempt) => attempt.stats));
    const words = a.attempts.flatMap((attempt) => attempt.commands.map((command) => describeCommand(command, a)));
    expect(words).toContain("Added Gateway rule: DENY Unrecognized host → " + flowsFor(a).outsider.serviceLabel);
    expect(words.some((line) => line.startsWith("Segment around Finance only"))).toBe(true);
    expect(words).toContain("Built route: Core → Backup Relay → Finance");
  });
});

// ---------------------------------------------------------------- quick rounds

const QUICK_IDS: readonly QuickPuzzleId[] = ["scope", "segment", "recover"];

// The reference solution for each quick round: inspect what is new, then the one right tool.
const QUICK_REFERENCE: Record<QuickPuzzleId, Plan> = {
  scope: both(inspectAll, goodRule),
  segment: both(inspectAll, goodSegment),
  recover: relay,
};

// Plays a quick round with `plan` once, then keeps launching unchanged until it is over.
function playQuick(state: GameState, plan: Plan): AttemptRecord[] {
  const records: AttemptRecord[] = [];
  plan(state);
  let guard = 0;
  while (state.phase === "planning" && guard++ < 10) {
    records.push(runWave(state));
    advance(state);
  }
  return records;
}

const sentences = (value: string): number => value.split(/[.!?](?:\s|$)/).filter((part) => part.trim().length > 0).length;

describe("quick rounds: content", () => {
  it("offers the three rounds as puzzles with a short brief and a one-line takeaway", () => {
    expect(QUICK_PUZZLES.map((puzzle) => puzzle.id)).toEqual(QUICK_IDS);
    expect(QUICK_PUZZLES.map((puzzle) => puzzle.round)).toEqual([0, 1, 2]);
    const rounds = buildRounds(createGame("a").variant);
    for (const puzzle of QUICK_PUZZLES) {
      expect(puzzle.title, puzzle.id).toBe(rounds[puzzle.round].title);
      expect(puzzle.brief.length, puzzle.id).toBeGreaterThan(40);
      expect(sentences(puzzle.brief), puzzle.id).toBeLessThanOrEqual(3);
      expect(sentences(puzzle.takeaway), puzzle.id).toBe(1);
      expect(quickPuzzle(puzzle.id)).toBe(puzzle);
    }
  });

  it("does not name the answer in a brief", () => {
    for (const puzzle of QUICK_PUZZLES) {
      expect(puzzle.brief, puzzle.id).not.toMatch(/DENY|relay|patch cable|crossing list|Finance only|boundary/i);
    }
  });

  it("picks the same puzzle for the same day and rotates through all three on consecutive days", () => {
    expect(puzzleForDay("2026-12-01")).toBe(puzzleForDay("2026-12-01"));
    for (const start of ["2026-12-01", "2026-12-30", "2027-02-27", "2028-02-28"]) {
      const [y, m, d] = start.split("-").map(Number);
      const ids = [0, 1, 2].map((offset) => puzzleForDay(new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10)).id);
      expect([...ids].sort(), start).toEqual([...QUICK_IDS].sort());
    }
    // Anything that is not a date still maps to a puzzle, the same one each time.
    expect(QUICK_PUZZLES).toContain(puzzleForDay("not a date"));
    expect(puzzleForDay("not a date")).toBe(puzzleForDay("not a date"));
  });
});

describe("quick rounds: starting state", () => {
  it.each(SEEDS)("scope starts exactly like round 1 of the full scenario (seed %s)", (seed) => {
    const quick = createQuickGame(seed, "scope");
    const full = createGame(seed);
    expect(quick.quick).toBe("scope");
    expect({ ...quick, quick: null }).toEqual(full);
    expect(quick.phase).toBe("planning");
    expect(roundFlows(quick).map((flow) => flow.id)).toEqual(["supplier", "outsider"]);
  });

  it.each(SEEDS)("segment starts at round 2 with the scoped rule in place and no segment (seed %s)", (seed) => {
    const state = createQuickGame(seed, "segment");
    const round = buildRounds(state.variant)[1];
    expect(state).toMatchObject({ quick: "segment", round: 1, attempt: 0, phase: "planning", segment: null, ap: round.apGrant, apGranted: round.apGrant, apSpent: 0, setbacks: 0 });
    expect(state.variant).toEqual(createGame(seed).variant);
    expect(state.rules.map(({ action, source, service }) => `${action} ${source} ${service}`)).toEqual(["allow any any", "deny outsider admin"]);
    expect(state.links.every((link) => link.status === "up")).toBe(true);
    expect(state.builtRoutes).toEqual([]);
    expect(roundFlows(state).map((flow) => flow.id)).toEqual(["supplier", "clerk", "kiosk"]);
    // Earlier sources are already read and judged; this round's new ones are not.
    expect([...state.inspected].sort()).toEqual(["outsider", "supplier"]);
    expect(state.assessments).toEqual({ supplier: "permitted", outsider: "violates" });
    expect(currentRound(state).actions).toContain("segment");
    expect(state.attempts).toEqual([]);
  });

  it.each(SEEDS)("recover starts at round 3 with the rule, the Finance-only segment and the failed link (seed %s)", (seed) => {
    const state = createQuickGame(seed, "recover");
    const round = buildRounds(state.variant)[2];
    expect(state).toMatchObject({ quick: "recover", round: 2, attempt: 0, phase: "planning", ap: round.apGrant, apGranted: round.apGrant, apSpent: 0 });
    expect(state.segment).toEqual({ boundary: "finance", allow: ["supplier", "clerk"] });
    expect(state.rules.map(({ action, source, service }) => `${action} ${source} ${service}`)).toEqual(["allow any any", "deny outsider admin"]);
    expect(state.links.filter((link) => link.status === "down").map((link) => link.id)).toEqual(["core-finance"]);
    expect(currentRound(state).candidates.map((candidate) => candidate.id).sort()).toEqual(["patch", "relay"]);
    expect(roundFlows(state).map((flow) => flow.id)).toEqual(["supplier", "clerk", "kiosk"]);
    expect([...state.inspected].sort()).toEqual(["clerk", "kiosk", "outsider", "supplier"]);
    expect(state.assessments).toEqual({ supplier: "permitted", outsider: "violates", clerk: "permitted", kiosk: "violates" });
  });

  it("gives new rules ids that do not clash with the preset one", () => {
    const state = createQuickGame("a", "segment");
    must(state, { type: "addRule", rule: { action: "deny", source: "kiosk", service: "any" } });
    expect(new Set(state.rules.map((rule) => rule.id)).size).toBe(state.rules.length);
  });

  it("leaves the full scenario unchanged", () => {
    expect(createGame("a").quick).toBeNull();
    expect(idealSpend(createGame("a"))).toBe(IDEAL_SPEND);
  });
});

describe("quick rounds: play", () => {
  for (const id of QUICK_IDS) {
    it.each(SEEDS)(`${id}: the reference solution passes in one wave and scores 100%% (seed %s)`, (seed) => {
      const state = createQuickGame(seed, id);
      const records = playQuick(state, QUICK_REFERENCE[id]);
      expect(records.map((record) => record.outcome)).toEqual(["success"]);
      expect(state.phase).toBe("complete");
      expect(state.setbacks).toBe(0);
      const score = calculateScore(state);
      expect(score.total).toBeGreaterThanOrEqual(0.99);
      expect(score.apSpent).toBe(score.idealSpend);
    });

    it.each(SEEDS)(`${id}: doing nothing fails, ends after ${QUICK_MAX_ATTEMPTS} waves and never moves to another round (seed %s)`, (seed) => {
      const state = createQuickGame(seed, id);
      const round = state.round;
      const records = playQuick(state, nothing);
      expect(records).toHaveLength(QUICK_MAX_ATTEMPTS);
      expect(records.every((record) => record.outcome === "setback" && record.round === round)).toBe(true);
      expect(state.round).toBe(round);
      expect(state.phase).toBe("complete");
      expect(state.setbacks).toBe(QUICK_MAX_ATTEMPTS);
      expect(calculateScore(state).total).toBeLessThan(0.8);
    });
  }

  it("retries once after a setback with the repair grant, then completes", () => {
    const state = createQuickGame("a", "segment");
    const before = state.ap;
    runWave(state);
    expect(nextAfterResult(state)).toBe("retry");
    advance(state);
    expect(state).toMatchObject({ phase: "planning", round: 1, attempt: 1, ap: before + REPAIR_GRANT });
    runWave(state);
    expect(nextAfterResult(state)).toBe("complete");
    advance(state);
    expect(state.phase).toBe("complete");
    // A success ends it at once, whatever the round.
    for (const id of QUICK_IDS) {
      const quick = createQuickGame("a", id);
      QUICK_REFERENCE[id](quick);
      runWave(quick);
      expect(nextAfterResult(quick), id).toBe("complete");
    }
  });

  it.each(SEEDS)("scope: a blanket DENY stops approved invoices and cannot score best (seed %s)", (seed) => {
    const state = createQuickGame(seed, "scope");
    const records = playQuick(state, (s) => must(s, { type: "addRule", rule: { action: "deny", source: "any", service: "any" } }));
    expect(records[0].outcome).toBe("setback");
    expect(text(records[0])).toMatch(/blocked all outside access/);
    expect(calculateScore(state).total).toBeLessThan(0.7);
  });

  it.each(SEEDS)("segment: a Gateway rule naming the kiosk never sees it, and the explanation says so (seed %s)", (seed) => {
    const state = createQuickGame(seed, "segment");
    must(state, { type: "addRule", rule: { action: "deny", source: "kiosk", service: "any" } });
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.kiosk.delivered).toBe(record.stats.kiosk.total);
    expect(text(record)).toMatch(/never crosses the Gateway/);
  });

  it.each(SEEDS)("segment: the wide boundary leaves the kiosk inside with Finance (seed %s)", (seed) => {
    const state = createQuickGame(seed, "segment");
    must(state, { type: "setSegment", boundary: "finance-office", allow: ["supplier", "clerk"] });
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(text(record)).toMatch(/only controls what crosses its edge/);
  });

  it.each(SEEDS)("recover: the patch cable lets the kiosk walk around the segment (seed %s)", (seed) => {
    const state = createQuickGame(seed, "recover");
    patch(state);
    const record = runWave(state);
    expect(record.outcome).toBe("setback");
    expect(record.stats.kiosk.delivered).toBeGreaterThan(0);
    expect(text(record)).toMatch(/without passing a segment gate/);
    expect(calculateScore(state).security).toBeLessThan(1);
  });

  it.each(SEEDS)("a failed first wave still counts after a successful retry (seed %s)", (seed) => {
    const state = createQuickGame(seed, "segment");
    const first = runWave(state);
    expect(first.outcome).toBe("setback");
    advance(state);
    both(inspectAll, goodSegment)(state);
    const second = runWave(state);
    expect(second.outcome).toBe("success");
    advance(state);
    expect(state.phase).toBe("complete");
    const score = calculateScore(state);
    expect(score.security).toBeLessThan(1);
    expect(score.prohibitedTotal).toBe(first.stats.kiosk.total + second.stats.kiosk.total);
    expect(score.total).toBeLessThan(0.99);
  });

  it.each(SEEDS)("replaying a quick attempt reproduces the same wave (seed %s)", (seed) => {
    for (const id of QUICK_IDS) {
      const state = createQuickGame(seed, id);
      QUICK_REFERENCE[id](state);
      const record = runWave(state);
      const replay = replayState(record);
      expect(replay.quick).toBe(id);
      let guard = 0;
      while (replay.phase === "running" && guard++ < 20000) step(replay);
      expect(replay.stats, id).toEqual(record.stats);
    }
  });

  it("scores efficiency against the single round, not the whole scenario", () => {
    const costs = { scope: 2 * COSTS.inspect + COSTS.rule, segment: 2 * COSTS.inspect + COSTS.segment, recover: 60 };
    for (const id of QUICK_IDS) expect(idealSpend(createQuickGame("a", id)), id).toBe(costs[id]);
    // Spending more than the lean plan lowers efficiency.
    const state = createQuickGame("a", "scope");
    both(inspectAll, goodRule)(state);
    must(state, { type: "editRule", ruleId: state.rules[state.rules.length - 1].id, rule: { action: "deny", source: "any", service: "admin" } });
    expect(runWave(state).outcome).toBe("success");
    const score = calculateScore(state);
    expect(score.efficiency).toBeLessThan(1);
    expect(score.service).toBe(1);
    expect(score.security).toBe(1);
  });

  it("is deterministic for a seed", () => {
    for (const id of QUICK_IDS) {
      const a = createQuickGame("seed-x", id);
      const b = createQuickGame("seed-x", id);
      expect(a).toEqual(b);
      QUICK_REFERENCE[id](a);
      QUICK_REFERENCE[id](b);
      expect(runWave(a).stats).toEqual(runWave(b).stats);
    }
  });
});
