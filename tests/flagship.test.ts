import { describe, expect, it, vi, afterEach } from "vitest";
import { SCENARIOS } from "../src/phishing-v2/data";
import { bestResponse, focusRound, orderMessages, scoreDecision } from "../src/phishing-v2/sim/drill";
import { dailyCircuit, recordClear } from "../src/network-defense-v3/circuit";
import { createGame, currentWave, deployed, runWave, apply } from "../src/defense/sim/engine";
import { SCENARIO } from "../src/defense/data/scenario";

describe("Focus rounds", () => {
  for (const base of SCENARIOS) it(base.title + " prioritizes errors without changing the original deck", () => {
    const ids = base.messages.map(m => m.id);
    const decisions = base.messages.map((m,i) => scoreDecision(m,
      i === 0 ? bestResponse(m) === "safe" ? "report" : "safe" : bestResponse(m), "trusted", [], 10, 0));
    for (let n=0; n<20; n++) {
      const seed = "practice" + n;
      const round = focusRound(base, decisions, seed);
      const deck = orderMessages(round.messages, seed);
      expect(new Set(deck.map(m => m.id)).size).toBe(6);
      expect(deck.map(m => m.id)).toContain(ids[0]);
      expect(deck.map(m => m.batch)).toEqual([1,1,2,2,3,3]);
      expect(deck.filter(m => m.guided)).toEqual([deck[0]]);
      expect(deck[0].cues.some(c => c.id === "sender")).toBe(true);
      expect(round.id).not.toBe(base.id);
      expect(round.reference).toBe(base.reference);
    }
    expect(base.messages.map(m => m.id)).toEqual(ids);
  });
});

describe("Daily circuit", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("keeps the best result for each puzzle and resets on the next local day", () => {
    const data = new Map<string,string>();
    vi.stubGlobal("localStorage", { getItem: data.get.bind(data), setItem: data.set.bind(data) });
    recordClear("today","recover",.95);
    recordClear("today","recover",.8);
    recordClear("today","segment",.9);
    expect(dailyCircuit("today")).toEqual({recover:95, segment:90});
    expect(dailyCircuit("tomorrow")).toEqual({});
  });
});

it("outage trials leave the live plan and assessment log intact", () => {
  const state = createGame(SCENARIO,"trial");
  const wave = currentWave(state);
  for (const control of wave.reference) apply(state,{type:"deploy",control});
  const saved = structuredClone(state);
  const plan = deployed(state);
  expect(plan.length).toBeGreaterThan(0);
  for (const offline of plan) {
    const trial = runWave(SCENARIO,wave,plan.filter(id => id !== offline),state.variant);
    expect(trial).toHaveLength(wave.campaigns.length);
  }
  expect(state).toEqual(saved);
});
