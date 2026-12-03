import { describe, expect, it } from "vitest";
import { createRng, nextInt } from "../src/sim/rng";
import { INCIDENT_01 as INC } from "../src/stillgreen/data/incident01";
import { canDo, createRun, legalActions, replay, step } from "../src/stillgreen/sim/engine";
import { scoreRun } from "../src/stillgreen/sim/scoring";
import type { Action, State } from "../src/stillgreen/sim/types";

const SEED = "test";

function run(actions: Action[], seed = SEED): State {
  let s = createRun(INC, seed);
  for (const a of actions) {
    expect(canDo(INC, s, a), `${JSON.stringify(a)} at M+${s.minute}`).toBe(true);
    s = step(INC, s, a);
  }
  return s;
}

const probe = (id: string): Action => ({ t: "probe", id });
const ask = (id: string): Action => ({ t: "ask", id });
const lever = (id: string): Action => ({ t: "lever", id });

// The careful line: orient, preserve, find the cause, contain narrowly, repair, verify, hand off.
const BEST: Action[] = [
  probe("wall.signin"),
  ask("noor.users"),
  { t: "page", person: "callum" },
  { t: "reply", prompt: "jun-restart", option: "hold" },
  ask("callum.volatile"),
  lever("snapshot"),
  probe("bench.flags"),
  lever("flag"),
  probe("limiter.key"),
  probe("signin.outcome"),
  { t: "reply", prompt: "dale-draft", option: "line" },
  probe("limiter.who"),
  probe("bench.diff"),
  ask("callum.diff"),
  lever("hotconfig"),
  probe("exports.origin"),
  probe("bench.sessions"),
  lever("revoke"),
  probe("mail.doc"),
  probe("alerts.doc"),
  ask("ama.need"),
  lever("watch"),
  probe("bench.sessions"),
  { t: "handoff", count: "E9:reached", data: "E7:household", contained: true },
  { t: "rule", theory: "mail", card: "E11" },
  { t: "rule", theory: "db", card: "E12" },
  { t: "rule", theory: "flood", card: "E15" },
  { t: "fill", blank: "lockout", term: "E5:shared" },
  { t: "fill", blank: "skip", term: "E4:relaxed" },
  { t: "fill", blank: "origin", term: "E4:defaults" },
  { t: "fill", blank: "link", term: "E15:same" },
  { t: "fill", blank: "count", term: "E9:reached" },
  { t: "fill", blank: "data", term: "E7:household" },
  { t: "fill", blank: "blind", term: "E1:probe" },
  { t: "declare", signals: ["W", "E9"] },
  { t: "debrief", worse: [], changes: ["defaults", "probe"], note: "The shared defaults file merged a staging setting into production, and the probe did not exercise sign-in." },
];

describe("Still Green: Incident 01", () => {
  it("starts with the wall green and the intruder already inside", () => {
    const s = createRun(INC, SEED);
    expect(s.w.reached).toBe(61);
    expect(s.w.exported).toBe(58);
    expect(s.online).toEqual(["noor", "jun", "ama"]);
    expect(Object.values(s.theories).filter((t) => t.raised !== null)).toHaveLength(1);
  });

  it("the careful line is a clean resolution", () => {
    const s = run(BEST);
    const score = scoreRun(INC, s);
    expect(score.outcome.id).toBe("clean");
    expect(score.total).toBeGreaterThanOrEqual(90);
    expect(s.harm).toEqual([]);
    expect(s.w.snapshot?.full).toBe(true);
    expect(s.minute).toBeLessThan(60);
  });

  it("the same seed and log replay to the same state", () => {
    const s = run(BEST);
    expect(replay(INC, SEED, s.log)).toEqual(s);
  });

  it("declaring at once is a false win", () => {
    const s = run([{ t: "declare", signals: [] }]);
    expect(scoreRun(INC, s).outcome.id).toBe("false-win");
  });

  it("restart then declare is a false win, and the restart destroys the trace", () => {
    const s = run([lever("restart"), { t: "declare", signals: [] }]);
    expect(s.w.buffer).toBe("lost");
    expect(s.harm.map((h) => h.lever)).toContain("restart");
    expect(scoreRun(INC, s).outcome.id).toBe("false-win");
  });

  it("rollback alone leaves the 30-day sessions valid", () => {
    const s = run([lever("rollback"), { t: "declare", signals: [] }]);
    expect(s.w.defectA).toBe(false);
    expect(s.w.live).toBe(61);
    expect(scoreRun(INC, s).outcome.id).toBe("false-win");
  });

  it("revoking before the repair lets the sessions come back", () => {
    const base: Action[] = [{ t: "page", person: "callum" }, probe("bench.sessions"), lever("revoke")];
    let s = run(base);
    expect(s.w.live).toBe(0);
    s = step(INC, s, lever("watch"));
    expect(s.w.live).toBeGreaterThan(0);
    expect(s.cards.W.lines[1]).toContain(String(s.w.live));
  });

  it("every blunt switch contains it, but nothing is understood", () => {
    const s = run([lever("rollback"), lever("logout"), { t: "declare", signals: [] }, { t: "debrief", worse: [], changes: [], note: "" }]);
    const score = scoreRun(INC, s);
    expect(score.contained).toBe(true);
    expect(["lost-control", "not-understood"]).toContain(score.outcome.id);
    expect(score.total).toBeLessThan(55);
  });

  it("a restart and a raised limiter reach the ceiling at M+80", () => {
    let s = run([probe("wall.reach"), probe("wall.speed")]); // M+2
    s = step(INC, s, lever("restart")); // done at M+5
    expect(s.minute).toBe(5);
    while (s.minute < 21) s = step(INC, s, probe("wall.queue"));
    expect(s.w.reached).toBe(97);
    s = step(INC, s, lever("raise")); // M+22
    while (s.phase === "desk") s = step(INC, s, lever("watch"));
    expect(s.ended).toBe("ceiling");
    expect(s.minute).toBe(80);
    expect(scoreRun(INC, s).outcome.id).toBe("lost-control");
  });

  it("doing nothing reaches the ceiling at M+160", () => {
    let s = createRun(INC, SEED);
    while (s.phase === "desk") s = step(INC, s, lever("watch"));
    expect(s.minute).toBe(160);
  });

  it("the export flag stops data leaving but not the visitor", () => {
    let s = run([{ t: "page", person: "callum" }, probe("bench.flags"), lever("flag")]);
    const before = s.w.exported;
    s = step(INC, step(INC, s, lever("watch")), lever("watch"));
    expect(s.w.exported).toBe(before);
    expect(s.w.reached).toBeGreaterThan(61);
  });

  it("narrow switches are not on the panel until their evidence is held", () => {
    const s = createRun(INC, SEED);
    for (const id of ["snapshot", "flag", "revoke", "delete", "hotconfig", "probe", "ranges", "blockedge"]) expect(canDo(INC, s, lever(id)), id).toBe(false);
    for (const id of ["restart", "rollback", "logout", "raise", "holding", "watch"]) expect(canDo(INC, s, lever(id)), id).toBe(true);
  });

  it("the trace wraps at M+15 unless it was snapshotted", () => {
    let s = createRun(INC, SEED);
    while (s.minute < 15) s = step(INC, s, probe("wall.queue"));
    expect(s.w.buffer).toBe("wrapped");
    const kept = run(BEST.slice(0, 6));
    expect(kept.w.snapshot?.full).toBe(true);
  });

  it("a stale count is wrong, and the card says when it was taken", () => {
    let s = run([probe("exports.origin"), { t: "fill", blank: "count", term: "E7:reached" }]);
    expect(s.cards.E7.terms[0].text).toContain("as of M+1");
    s = step(INC, step(INC, s, lever("watch")), lever("watch"));
    s = step(INC, s, { t: "declare", signals: [] });
    const item = scoreRun(INC, s).axes[3].items[0];
    expect(item.got).toBe(0);
  });

  it("comms left with nothing sends the apology at M+40", () => {
    let s = createRun(INC, SEED);
    while (s.minute < 40) s = step(INC, s, probe("wall.queue"));
    expect(s.w.apology?.by).toBe("dale");
    const held = run([lever("holding")]);
    let t = held;
    while (t.minute < 40) t = step(INC, t, probe("wall.queue"));
    expect(t.w.apology).toBeNull();
  });

  it("a kept promise makes the next ask free", () => {
    let s = run([{ t: "page", person: "callum" }, probe("limiter.key"), probe("signin.outcome")]);
    s = step(INC, s, { t: "reply", prompt: "jun-restart", option: "hold" });
    while (s.minute < 15) s = step(INC, s, probe("wall.queue"));
    expect(s.promises[0].kept).toBe(false);
    let k = run([{ t: "page", person: "callum" }, probe("wall.reach"), probe("wall.speed"), { t: "reply", prompt: "jun-restart", option: "hold" }, probe("limiter.key"), probe("signin.outcome")]);
    while (k.minute < 15) k = step(INC, k, probe("wall.queue"));
    expect(k.promises[0].kept).toBe(true);
    expect(k.standing.jun).toBe(1);
  });

  it("every card can be reached", () => {
    let s = createRun(INC, SEED);
    for (let round = 0; round < 6; round += 1) {
      for (const a of legalActions(INC, s)) {
        if ((a.t === "probe" || a.t === "ask" || a.t === "page") && canDo(INC, s, a)) s = step(INC, s, a);
      }
      for (const id of ["probe", "watch"]) if (canDo(INC, s, lever(id))) s = step(INC, s, lever(id));
    }
    expect(INC.cards.map((c) => c.id).filter((c) => !s.cards[c])).toEqual([]);
  });

  it("every blank has a correct term that some card provides", () => {
    const s = run(BEST.slice(0, -2));
    for (const b of INC.blanks) {
      const terms = Object.values(s.cards).flatMap((c) => c.terms);
      expect(terms.some((t) => t.type === b.type && b.correct(t, s)), b.id).toBe(true);
    }
  });

  it("random play never gets stuck and can always declare", () => {
    for (let n = 0; n < 60; n += 1) {
      const rng = createRng(`bot-${n}`);
      let s = createRun(INC, `seed-${n}`);
      for (let i = 0; i < 60 && s.phase === "desk"; i += 1) {
        const legal = legalActions(INC, s);
        expect(legal.length).toBeGreaterThan(0);
        s = step(INC, s, legal[nextInt(rng, 0, legal.length)]);
      }
      if (s.phase === "desk") s = step(INC, s, { t: "declare", signals: [] });
      expect(s.phase).toBe("ended");
      expect(s.aftermath.length).toBeGreaterThan(0);
      expect(s.w.exported).toBeLessThanOrEqual(s.w.reached);
      expect(replay(INC, `seed-${n}`, s.log)).toEqual(s);
    }
  }, 30000);

  it("pulling switches without reading evidence never beats 'contained, not understood'", () => {
    const worst = new Set<string>();
    for (let n = 0; n < 200; n += 1) {
      const rng = createRng(`blind-${n}`);
      let s = createRun(INC, `seed-${n}`);
      for (let i = 0; i < 25 && s.phase === "desk"; i += 1) {
        const legal = legalActions(INC, s).filter((a) => a.t === "lever" || a.t === "reply");
        s = step(INC, s, legal[nextInt(rng, 0, legal.length)]);
      }
      if (s.phase === "desk") s = step(INC, s, { t: "declare", signals: [] });
      const score = scoreRun(INC, s);
      worst.add(score.outcome.id);
      expect(["false-win", "lost-control", "not-understood"]).toContain(score.outcome.id);
      expect(score.total).toBeLessThan(55);
    }
    expect(worst.size).toBeGreaterThan(1);
  }, 30000);

  it("guessing the statement without cards cannot be scored as understood", () => {
    const s = run([lever("rollback"), lever("logout"), { t: "fill", blank: "link", term: "default:same" }, { t: "declare", signals: [] }]);
    expect(canDo(INC, createRun(INC, SEED), { t: "fill", blank: "lockout", term: "E5:shared" })).toBe(false);
    expect(scoreRun(INC, s).understood).toBe(false);
  });
});
