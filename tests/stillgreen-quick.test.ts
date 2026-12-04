import { describe, expect, it } from "vitest";
import { createRng, nextInt } from "../src/sim/rng";
import { ROUND_MS, SHIFT_ROUNDS, canDo, carefulLine, pickShift, score, start, step, unlocked, type Action, type Round, type State } from "../src/stillgreen/quick/engine";
import { LESSONS, ROUNDS } from "../src/stillgreen/quick/rounds";

function run(round: Round, actions: Action[]): State {
  let s = start();
  for (const a of actions) {
    expect(canDo(round, s, a), `${round.id}: ${JSON.stringify(a)}`).toBe(true);
    s = step(round, s, a);
  }
  return s;
}

const pull = (id: string): Action => ({ t: "pull", id });
const flip = (id: string): Action => ({ t: "switch", id });
const call = (cause: string | null): Action => ({ t: "call", cause });
const byId = (id: string) => ROUNDS.find((r) => r.id === id)!;

describe("Still Green quick rounds: content holds together", () => {
  it("has eight rounds with unique ids, covering every habit", () => {
    expect(ROUNDS).toHaveLength(8);
    expect(new Set(ROUNDS.map((r) => r.id)).size).toBe(8);
    expect(new Set(ROUNDS.map((r) => r.lesson))).toEqual(new Set(Object.keys(LESSONS)));
  });

  it.each(ROUNDS.map((r) => [r.id, r] as const))("%s: references resolve and the fix is earned by observation", (_id, round) => {
    const sources = new Map(round.sources.map((x) => [x.id, x]));
    const switches = new Map(round.switches.map((x) => [x.id, x]));
    expect(sources.size).toBe(round.sources.length);
    expect(switches.size).toBe(round.switches.length);
    expect(round.tiles).toHaveLength(4);
    expect(round.sources.length).toBeGreaterThanOrEqual(5);
    expect(round.sources.length).toBeLessThanOrEqual(6);
    expect(round.switches.length).toBeGreaterThanOrEqual(4);
    expect(round.switches.length).toBeLessThanOrEqual(5);

    // The answer is on an observed card, and it is not marked as a part answer.
    const answer = sources.get(round.cause)!;
    expect(answer.kind).toBe("observed");
    expect(answer.term).toBeTruthy();
    expect(answer.term!.part).toBeFalsy();
    // A part answer is always something observed; what people say never scores.
    for (const src of round.sources) if (src.term?.part) expect(src.kind).toBe("observed");

    // Every fix is locked behind an observed source. Nothing said or assumed earns a switch.
    expect(round.fix.length).toBeGreaterThanOrEqual(1);
    for (const id of round.fix) {
      const sw = switches.get(id)!;
      expect(sw, id).toBeTruthy();
      expect(sw.blunt).toBeFalsy();
      expect(sw.needs).toBeTruthy();
      expect(sw.effect.length).toBeGreaterThan(10);
    }
    for (const sw of round.switches) {
      if (sw.needs) expect(sources.get(sw.needs)!.kind, `${sw.id} is earned by`).toBe("observed");
      if (sw.harmUnless) expect(switches.has(sw.harmUnless)).toBe(true);
      // A blunt switch always hurts, at least when it is pulled first.
      if (sw.blunt) expect(sw.harm, sw.id).toBeTruthy();
      if (sw.blunt) expect(sw.needs).toBeFalsy();
      // Whatever can be pulled without harm says what it did.
      if (!sw.harm || sw.harmUnless) expect(sw.effect.length, sw.id).toBeGreaterThan(10);
    }
    // At least two blunt switches tempt from the first second, and at least one person is wrong.
    expect(round.switches.filter((x) => x.blunt).length).toBeGreaterThanOrEqual(2);
    expect(round.sources.filter((x) => x.kind !== "observed" && x.term).length).toBeGreaterThanOrEqual(2);
  });

  it.each(ROUNDS.map((r) => [r.id, r] as const))("%s: text is short enough to read inside a minute", (_id, round) => {
    for (const src of round.sources) {
      expect(src.says.length, src.id).toBeLessThanOrEqual(175);
      expect(src.from.length, src.id).toBeLessThanOrEqual(42);
      expect(src.cost).toBeGreaterThanOrEqual(3);
      expect(src.cost).toBeLessThanOrEqual(8);
      // Asking a person is quick. Reading a system takes longer.
      if (src.kind !== "observed") expect(src.cost).toBe(3);
      else expect(src.cost).toBeGreaterThanOrEqual(4);
    }
    for (const sw of round.switches) expect(sw.label.length, sw.id).toBeLessThanOrEqual(70);
    expect(round.situation.length).toBeLessThanOrEqual(130);
    // Reading everything costs more than half the minute; the careful line costs under a third.
    const all = round.sources.reduce((n, x) => n + x.cost, 0);
    expect(all).toBeGreaterThanOrEqual(20);
    const careful = carefulLine(round).reduce((n, a) => n + (a.t === "pull" ? round.sources.find((x) => x.id === a.id)!.cost : 0), 0);
    expect(careful).toBeLessThanOrEqual(20);
  });
});

describe("Still Green quick rounds: the rules", () => {
  it.each(ROUNDS.map((r) => [r.id, r] as const))("%s: the careful line is a clean call worth 100", (_id, round) => {
    const s = run(round, carefulLine(round));
    const sc = score(round, s);
    expect(sc).toMatchObject({ outcome: "clean", stop: 50, care: 20, cause: 30, total: 100 });
    expect(s.left).toBeGreaterThanOrEqual(40_000);
  });

  it("evidence costs seconds, and a second pull of the same source is refused", () => {
    const round = byId("padlock");
    let s = run(round, [pull("cert")]);
    expect(s.left).toBe(ROUND_MS - 7000);
    expect(canDo(round, s, pull("cert"))).toBe(false);
    s = step(round, s, pull("cert"));
    expect(s.left).toBe(ROUND_MS - 7000);
  });

  it("a narrow switch stays locked until its evidence is held", () => {
    for (const round of ROUNDS) {
      const s = start();
      for (const id of round.fix) {
        const sw = round.switches.find((x) => x.id === id)!;
        expect(unlocked(sw, s)).toBe(false);
        expect(canDo(round, s, flip(id))).toBe(false);
        expect(unlocked(sw, step(round, s, pull(sw.needs!)))).toBe(true);
      }
      for (const sw of round.switches.filter((x) => x.blunt)) expect(unlocked(sw, s)).toBe(true);
    }
  });

  it("the clock runs out: no call, and the round is scored on what was done", () => {
    const round = byId("resets");
    let s = run(round, [pull("resetlog"), flip("limit")]);
    s = step(round, s, { t: "tick", ms: 30_000 });
    expect(s.ended).toBeNull();
    s = step(round, s, { t: "tick", ms: 30_000 });
    expect(s.ended).toBe("timeout");
    expect(score(round, s)).toMatchObject({ outcome: "unexplained", stop: 50, care: 20, cause: 0 });
    expect(canDo(round, s, call("resetlog"))).toBe(false);

    const idle = step(round, start(), { t: "tick", ms: ROUND_MS });
    expect(score(round, idle)).toMatchObject({ outcome: "late", stop: 0, cause: 0 });
  });

  it("a cause can only be called from a card you hold", () => {
    const round = byId("caller");
    const s = start();
    expect(canDo(round, s, call("console"))).toBe(false);
    expect(canDo(round, s, call(null))).toBe(true);
    const held = step(round, s, pull("status")); // observed, but it carries nothing to say
    expect(canDo(round, held, call("status"))).toBe(false);
  });

  it("calling it on what someone said scores nothing for the call", () => {
    const round = byId("caller");
    const sc = score(round, run(round, [pull("voice"), call("voice")]));
    expect(sc).toMatchObject({ outcome: "false", stop: 0, cause: 0 });
    const laptop = byId("laptop");
    expect(score(laptop, run(laptop, [pull("jun"), pull("sessions"), flip("revoke"), call("jun")]))).toMatchObject({ outcome: "unexplained", cause: 0, stop: 50 });
  });

  it("a true observation that is not the answer earns part of the call", () => {
    const round = byId("quiet");
    const sc = score(round, run(round, [pull("alert"), pull("signins"), flip("lock"), call("alert")]));
    expect(sc).toMatchObject({ outcome: "unexplained", cause: 10, total: 80 });
  });

  it("every blunt switch pulled first is a worse night", () => {
    for (const round of ROUNDS) {
      for (const sw of round.switches.filter((x) => x.blunt)) {
        const s = run(round, [flip(sw.id), call(null)]);
        expect(s.switched[0].harm, `${round.id}:${sw.id}`).toBe(true);
        expect(score(round, s)).toMatchObject({ outcome: "worse", total: 0 });
      }
    }
  });

  it("the right two moves in the wrong order undo each other", () => {
    const round = byId("refunds");
    const wrong = score(round, run(round, [pull("audit"), pull("rules"), flip("reset"), flip("rule"), call("audit")]));
    expect(wrong).toMatchObject({ outcome: "worse", stop: 25, care: 0, cause: 30 });
    const right = score(round, run(round, [pull("audit"), pull("rules"), flip("rule"), flip("reset"), call("audit")]));
    expect(right.outcome).toBe("clean");
  });

  it("a reboot before the snapshot destroys the evidence; after it, it costs nothing", () => {
    const round = byId("busy");
    const early = run(round, [pull("procs"), flip("isolate"), flip("reboot"), pull("logs"), flip("snapshot"), call("procs")]);
    expect(score(round, early)).toMatchObject({ outcome: "scars", stop: 50, care: 0 });
    const late = run(round, [pull("procs"), pull("logs"), flip("snapshot"), flip("isolate"), flip("reboot"), call("procs")]);
    expect(score(round, late).outcome).toBe("clean");
  });

  it("restoring before the source is cut off makes the renaming worse", () => {
    const round = byId("renaming");
    expect(score(round, run(round, [flip("restore"), call(null)])).outcome).toBe("worse");
    const careful = run(round, [pull("activity"), pull("schedule"), flip("cutoff"), flip("pause"), flip("restore"), call("activity")]);
    expect(score(round, careful).outcome).toBe("clean");
  });

  it("stopping half of it is a false win", () => {
    const round = byId("busy");
    const sc = score(round, run(round, [pull("procs"), flip("isolate"), call("procs")]));
    expect(sc).toMatchObject({ outcome: "false", stop: 25, care: 20, cause: 30 });
  });

  it("doing nothing and calling it is a false win, not a pass", () => {
    for (const round of ROUNDS) expect(score(round, run(round, [call(null)]))).toMatchObject({ outcome: "false", total: 20 });
  });
});

describe("Still Green quick rounds: shortcuts lose", () => {
  // Plays a whole round at random: pulls, flips and a call, with no reading.
  function randomRound(round: Round, seed: string): number {
    const rng = createRng(seed);
    let s = start();
    for (let i = 0; i < 12 && !s.ended; i += 1) {
      const moves: Action[] = [
        ...round.sources.filter((x) => !s.pulled.includes(x.id)).map((x) => pull(x.id)),
        ...round.switches.filter((x) => unlocked(x, s) && !s.switched.some((p) => p.id === x.id)).map((x) => flip(x.id)),
        ...s.pulled.filter((id) => round.sources.find((x) => x.id === id)!.term).map((id) => call(id)),
        call(null),
      ];
      s = step(round, s, moves[nextInt(rng, 0, moves.length)]);
      s = step(round, s, { t: "tick", ms: 3000 });
    }
    if (!s.ended) s = step(round, s, { t: "tick", ms: ROUND_MS });
    return score(round, s).total;
  }

  it("random play averages well under half marks", () => {
    let sum = 0;
    let n = 0;
    for (const round of ROUNDS) {
      for (let i = 0; i < 200; i += 1) {
        sum += randomRound(round, `bot:${round.id}:${i}`);
        n += 1;
      }
    }
    expect(sum / n).toBeLessThan(40);
  });

  it("pulling every switch on the panel loses every round", () => {
    for (const round of ROUNDS) {
      const s = run(round, [...round.switches.filter((x) => !x.needs).map((x) => flip(x.id)), call(null)]);
      expect(score(round, s).total, round.id).toBe(0);
    }
  });

  it("listening only to people stops nothing", () => {
    for (const round of ROUNDS) {
      const said = round.sources.filter((x) => x.kind !== "observed");
      const s = run(round, [...said.map((x) => pull(x.id)), call(said.find((x) => x.term)!.id)]);
      expect(score(round, s), round.id).toMatchObject({ stop: 0, cause: 0 });
    }
  });

  it("reading everything leaves under half the minute to act", () => {
    for (const round of ROUNDS) {
      const s = run(round, round.sources.map((x) => pull(x.id)));
      expect(s.left, round.id).toBeLessThanOrEqual(40_000);
      expect(s.ended).toBeNull();
    }
  });
});

describe("Still Green quick rounds: a shift", () => {
  it("is five different rounds, the same for the same seed", () => {
    const a = pickShift(ROUNDS, "alpha");
    expect(a).toHaveLength(SHIFT_ROUNDS);
    expect(new Set(a.map((r) => r.id)).size).toBe(SHIFT_ROUNDS);
    expect(pickShift(ROUNDS, "alpha").map((r) => r.id)).toEqual(a.map((r) => r.id));
    expect(pickShift(ROUNDS, "alpha")[0].sources.map((x) => x.id)).toEqual(a[0].sources.map((x) => x.id));
  });

  it("puts rounds not played lately first, so two shifts cover all eight", () => {
    for (const seed of ["one", "two", "three", "four"]) {
      const first = pickShift(ROUNDS, seed).map((r) => r.id);
      const second = pickShift(ROUNDS, `${seed}-next`, first).map((r) => r.id);
      expect(new Set([...first, ...second]).size).toBe(ROUNDS.length);
    }
  });

  it("shuffles copies and leaves the authored rounds alone", () => {
    const before = ROUNDS.map((r) => r.sources.map((x) => x.id).join());
    pickShift(ROUNDS, "any");
    pickShift(ROUNDS, "other");
    expect(ROUNDS.map((r) => r.sources.map((x) => x.id).join())).toEqual(before);
  });

  it("keeps every source and switch of a round, whatever the order", () => {
    for (const r of pickShift(ROUNDS, "check")) {
      const original = ROUNDS.find((x) => x.id === r.id)!;
      expect(r.sources.map((x) => x.id).sort()).toEqual(original.sources.map((x) => x.id).sort());
      expect(r.switches.map((x) => x.id).sort()).toEqual(original.switches.map((x) => x.id).sort());
    }
  });
});
