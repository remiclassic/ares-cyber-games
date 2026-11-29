import { describe, expect, it } from "vitest";
import { ACTIVITY_ID, BOUNDARIES, CHECKPOINTS, COSTS, IDEAL_SPEND, MAX_ATTEMPTS, REPAIR_GRANT, buildFlows, buildRounds, fenceCrossing } from "../src/network-defense-v2/data/scenario";
import { advance, apply, createGame, currentRound, findPath, flowsFor, nextAfterResult, replayState, runWave, step } from "../src/network-defense-v2/sim/engine";
import { describeCommand } from "../src/network-defense-v2/sim/explain";
import { crossesGateway, evaluateGateway } from "../src/network-defense-v2/sim/policy";
import { calculateScore } from "../src/network-defense-v2/sim/scoring";
import type { AttemptRecord, Command, FlowId, GameState } from "../src/network-defense-v2/sim/types";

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
  it("is a three-round scenario with a v0.2 activity id", () => {
    expect(ACTIVITY_ID.endsWith("/v0.2")).toBe(true);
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
