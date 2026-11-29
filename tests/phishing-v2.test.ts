import { describe, expect, it } from "vitest";
import { SCENARIOS } from "../src/phishing-v2/data";
import {
  ACCURACY_POINTS,
  MAX_EVIDENCE,
  PAR_SECONDS,
  UNTRUSTED_VERIFY_POINTS,
  bestResponse,
  habits,
  isMalicious,
  orderMessages,
  parScore,
  scoreDecision,
  summarize,
  verifyRouteOrder,
} from "../src/phishing-v2/sim/drill";
import type { Decision, Message, Scenario, Verdict, VerifyRoute } from "../src/phishing-v2/sim/types";

const SEEDS = ["first-run", "a", "b", "c", "d", "e", "f", "g"];

type Play = { response: Verdict; route?: VerifyRoute; evidence: string[]; seconds: number };
type Player = (message: Message) => Play;

function playAll(scenario: Scenario, seed: string, player: Player): { order: Message[]; decisions: Decision[] } {
  const order = orderMessages(scenario.messages, seed);
  const decisions: Decision[] = [];
  let streak = 0;
  for (const message of order) {
    const { response, route, evidence, seconds } = player(message);
    const decision = scoreDecision(message, response, route ?? null, evidence, seconds, streak);
    streak = decision.streakAfter;
    decisions.push(decision);
  }
  return { order, decisions };
}

const strongCues = (m: Message) => m.cues.filter((c) => c.strength === "strong").map((c) => c.id);
const allCues = (m: Message) => m.cues.map((c) => c.id);
const careful: Player = (m) => ({ response: bestResponse(m), route: "trusted", evidence: strongCues(m), seconds: 30 });

// Every piece of learner-facing text in a message, for the content checks.
function allText(m: Message): string {
  return JSON.stringify(m);
}

describe.each(SCENARIOS.map((s) => [s.title, s] as const))("content: %s", (_title, scenario) => {
  it("covers all three best responses at least twice", () => {
    expect(scenario.messages.length).toBeGreaterThanOrEqual(8);
    for (const verdict of ["report", "safe", "verify"] as const) {
      expect(scenario.messages.filter((m) => bestResponse(m) === verdict).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("opens with a guided message and shows the three kinds in the first batch", () => {
    const order = orderMessages(scenario.messages, "any");
    expect(order[0].guided).toBe(true);
    expect(scenario.messages.filter((m) => m.guided)).toHaveLength(1);
    expect(order.slice(0, 3).map((m) => m.category).sort()).toEqual(["legit", "phish", "verify"]);
  });

  it("gives every message enough strong cues, a weak cue, valid hotspots and three ways to verify", () => {
    for (const m of scenario.messages) {
      expect(strongCues(m).length, m.id).toBeGreaterThanOrEqual(MAX_EVIDENCE);
      expect(m.cues.some((c) => c.strength === "weak"), m.id).toBe(true);
      expect(m.cues.some((c) => c.id === "sender"), m.id).toBe(true);
      expect(new Set(m.cues.map((c) => c.id)).size, m.id).toBe(m.cues.length);
      if (m.category === "verify") expect(m.outcome, m.id).toBeDefined();
      for (const block of m.body) {
        if ("cue" in block) expect(m.cues.some((c) => c.id === block.cue), `${m.id}/${block.cue}`).toBe(true);
      }
      if (m.replyTo) expect(m.cues.some((c) => c.id === "replyTo"), m.id).toBe(true);
      for (const route of ["trusted", "reply", "inMessage"] as const) expect(m.verify[route].length, `${m.id}/${route}`).toBeGreaterThan(8);
      expect(scenario.channels, m.id).toContain(m.channel);
      for (const verdict of ["report", "safe", "verify"] as const) expect(m.feedback[verdict].length, m.id).toBeGreaterThan(20);
    }
  });

  it("marks only characters that really appear in the cue's facts", () => {
    for (const m of scenario.messages) {
      for (const cue of m.cues) {
        if (cue.highlight) expect(cue.facts.some((fact) => fact.includes(cue.highlight!)), `${m.id}/${cue.id}`).toBe(true);
      }
    }
  });

  // The scenarios name real companies. These checks keep that honest: a sender or link the
  // game calls genuine must sit on a domain the scenario lists as official, and one it calls
  // suspicious must not.
  const registrable = (host: string) => host.toLowerCase().replace(/[^a-z0-9.-].*$/, "").split(".").slice(-2).join(".");
  const official = (host: string) => scenario.officialDomains.includes(registrable(host));
  const hostOf = (text: string) => text.match(/@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/)?.[1] ?? text.match(/https?:\/\/([A-Za-z0-9.-]+\.[A-Za-z]{2,})/)?.[1];

  it("never authors a look-alike as genuine, or an official domain as a look-alike", () => {
    let checked = 0;
    for (const m of scenario.messages) {
      const sender = m.cues.find((c) => c.id === "sender")!;
      const host = hostOf(`@${m.fromAddress.split("@")[1] ?? ""}`);
      if (host && sender.flag === "matches") expect(official(host), `${m.id}: ${host} should be official`).toBe(true);
      if (host && sender.flag === "suspicious") expect(official(host), `${m.id}: ${host} should not be official`).toBe(false);
      if (host && sender.flag !== "weak") checked += 1;
      const link = m.cues.find((c) => c.kind === "link");
      const goes = link?.facts.find((f) => f.startsWith("Goes to:"));
      const linkHost = goes ? hostOf(goes) : undefined;
      if (link && linkHost && link.flag === "matches") expect(official(linkHost), `${m.id}: link ${linkHost}`).toBe(true);
      if (link && linkHost && link.flag === "suspicious") expect(official(linkHost), `${m.id}: link ${linkHost}`).toBe(false);
      // Internal mail really is on the organization's own domain.
      if (!m.external && m.channel !== "sms") expect(registrable(m.fromAddress.split("@")[1]), m.id).toBe(scenario.officialDomains[0]);
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it("is set in a real organization, with no placeholder names left", () => {
    const text = JSON.stringify(scenario);
    expect(scenario.org.length).toBeGreaterThan(2);
    expect(scenario.inbox.endsWith(`@${scenario.officialDomains[0]}`)).toBe(true);
    expect(text).not.toMatch(/\bacme\b/i);
    expect(text).not.toMatch(/\.example\b/);
  });

  it("keeps every phone number in the fictional 555-01xx range", () => {
    const text = JSON.stringify(scenario);
    const numbers = [...text.matchAll(/\b555-(\d{4})\b/g)];
    expect(numbers.length).toBeGreaterThan(2);
    for (const match of numbers) expect(match[1].startsWith("01"), match[0]).toBe(true);
    for (const m of scenario.messages) expect(allText(m)).not.toMatch(/\+\d{6,}/);
    // No full ten-digit phone numbers that could belong to someone.
    expect(text).not.toMatch(/\b\(?\d{3}\)?[ -]\d{3}-\d{4}\b/);
  });

  it("makes the hard cases hard: genuine mail that looks wrong, and fakes on a genuine sender", () => {
    // At least one genuine message whose tone points the wrong way.
    expect(scenario.messages.some((m) => m.category === "legit" && m.toneTrap)).toBe(true);
    // At least one malicious message whose sender address cannot expose it.
    expect(scenario.messages.some((m) => isMalicious(m) && m.cues.find((c) => c.id === "sender")!.strength === "weak")).toBe(true);
  });
});

describe("scenario 2 covers the new ground", () => {
  const scenario = SCENARIOS[1];
  it("has nine messages across email, text and chat", () => {
    expect(scenario.messages).toHaveLength(9);
    for (const channel of ["email", "sms", "chat"] as const) {
      expect(scenario.messages.filter((m) => m.channel === channel).length).toBeGreaterThanOrEqual(2);
    }
  });
  it("includes a request to verify that turns out genuine and ones that turn out malicious", () => {
    const outcomes = scenario.messages.filter((m) => m.category === "verify").map((m) => m.outcome);
    expect(outcomes).toContain("legitimate");
    expect(outcomes).toContain("malicious");
  });
});

describe("scoring", () => {
  const messages = SCENARIOS[1].messages;
  const phish = messages.find((m) => m.category === "phish" && !m.guided)!;
  const legit = messages.find((m) => m.category === "legit")!;
  const verifyBad = messages.find((m) => m.category === "verify" && m.outcome === "malicious")!;
  const verifyGood = messages.find((m) => m.category === "verify" && m.outcome === "legitimate")!;

  it("makes accuracy the largest part of a perfect, instant decision", () => {
    const d = scoreDecision(phish, "report", null, strongCues(phish), 0, 3);
    expect(d.points.accuracy).toBe(ACCURACY_POINTS);
    expect(d.points.accuracy).toBeGreaterThan(d.points.evidence + d.points.speed);
    expect(d.points.speed).toBeLessThanOrEqual(ACCURACY_POINTS / 5);
  });

  it("awards speed, evidence and streak only after a correct decision", () => {
    const wrong = scoreDecision(phish, "safe", null, strongCues(phish), 0, 2);
    expect(wrong.points.total).toBe(0);
    expect(wrong.streakAfter).toBe(0);
    for (const partial of [
      scoreDecision(phish, "verify", "trusted", strongCues(phish), 0, 2),
      scoreDecision(verifyBad, "report", null, strongCues(verifyBad), 0, 2),
      scoreDecision(verifyGood, "verify", "reply", strongCues(verifyGood), 0, 2),
    ]) {
      expect(partial.quality).toBe("partial");
      expect(partial.points.speed + partial.points.evidence + partial.points.streak).toBe(0);
      expect(partial.streakAfter).toBe(0);
    }
  });

  it("gives full credit for Verify first only through a trusted channel", () => {
    expect(scoreDecision(verifyBad, "verify", "trusted", [], 99, 0).quality).toBe("correct");
    expect(scoreDecision(verifyGood, "verify", "trusted", [], 99, 0).points.accuracy).toBe(ACCURACY_POINTS);
    for (const route of ["reply", "inMessage"] as const) {
      // Asking a malicious sender whether they are genuine earns nothing.
      expect(scoreDecision(verifyBad, "verify", route, strongCues(verifyBad), 0, 3).points.total).toBe(0);
      expect(scoreDecision(phish, "verify", route, strongCues(phish), 0, 3).quality).toBe("wrong");
      // With a genuine sender it is harmless, but still not a real check.
      expect(scoreDecision(verifyGood, "verify", route, [], 0, 0).points.total).toBe(UNTRUSTED_VERIFY_POINTS);
      expect(scoreDecision(legit, "verify", route, [], 0, 0).points.total).toBe(UNTRUSTED_VERIFY_POINTS);
    }
    // A missing route is never treated as trusted.
    expect(scoreDecision(verifyBad, "verify", null, [], 0, 0).quality).toBe("wrong");
  });

  it("records a route only for Verify first", () => {
    expect(scoreDecision(phish, "report", "trusted", [], 0, 0).route).toBeNull();
    expect(scoreDecision(phish, "verify", "trusted", [], 0, 0).route).toBe("trusted");
  });

  it("needs relevant evidence to keep the streak", () => {
    expect(scoreDecision(legit, "safe", null, [], 10, 2).streakAfter).toBe(0);
    expect(scoreDecision(legit, "safe", null, ["tone"], 10, 2).streakAfter).toBe(0);
    expect(scoreDecision(legit, "safe", null, ["sender"], 10, 2).streakAfter).toBe(3);
  });

  it("counts at most two cues", () => {
    const d = scoreDecision(phish, "report", null, allCues(phish), 10, 0);
    expect(d.evidence).toHaveLength(MAX_EVIDENCE);
    expect(d.points.evidence).toBeLessThanOrEqual(MAX_EVIDENCE * 20);
  });

  it("scores a false alarm at zero, whatever the cues", () => {
    expect(scoreDecision(legit, "report", null, strongCues(legit), 0, 3).points.total).toBe(0);
    expect(scoreDecision(verifyGood, "report", null, strongCues(verifyGood), 0, 3).points.total).toBe(0);
  });

  it("does not time the guided message", () => {
    const guided = messages.find((m) => m.guided)!;
    expect(scoreDecision(guided, "report", null, strongCues(guided), 0, 0).points.speed).toBe(0);
  });

  it("shuffles the three ways to verify per message, the same way for the same seed", () => {
    const first = verifyRouteOrder("seed-1", verifyBad.id);
    expect([...first].sort()).toEqual(["inMessage", "reply", "trusted"]);
    expect(verifyRouteOrder("seed-1", verifyBad.id)).toEqual(first);
    const positions = new Set(SEEDS.flatMap((seed) => messages.map((m) => verifyRouteOrder(seed, m.id).indexOf("trusted"))));
    expect(positions.size).toBe(3);
  });
});

describe.each(SCENARIOS.map((s) => [s.title, s] as const))("strategies: %s", (_title, scenario) => {
  it.each(SEEDS)("careful play at a normal pace earns the top rating (seed %s)", (seed) => {
    const { order, decisions } = playAll(scenario, seed, careful);
    expect(summarize(order, decisions).rating).toBe("guardian");
  });

  it.each(SEEDS)("slow but correct play still earns the top rating (seed %s)", (seed) => {
    const { order, decisions } = playAll(scenario, seed, (m) => ({ ...careful(m), seconds: PAR_SECONDS * 3 }));
    const summary = summarize(order, decisions);
    expect(summary.total).toBe(parScore(order));
    expect(summary.rating).toBe("guardian");
    expect(summary.focus).toBeNull();
  });

  const blankets: [string, Verdict, VerifyRoute | undefined][] = [
    ["report", "report", undefined],
    ["safe", "safe", undefined],
    ["verify on a trusted channel", "verify", "trusted"],
    ["verify by replying", "verify", "reply"],
    ["verify with the message's own details", "verify", "inMessage"],
  ];
  for (const [label, response, route] of blankets) {
    it.each(SEEDS)(`choosing "${label}" for everything, instantly, stays under 60%% of a perfect run (seed %s)`, (seed) => {
      const { order, decisions } = playAll(scenario, seed, (m) => ({ response, route, evidence: strongCues(m), seconds: 0 }));
      const summary = summarize(order, decisions);
      expect(summary.ratio).toBeLessThan(0.6);
      expect(["trainee", "novice"]).toContain(summary.rating);
    });
  }

  it("fast guessing without evidence scores below slow, evidenced play", () => {
    const fast = playAll(scenario, "a", (m) => ({ ...careful(m), evidence: [], seconds: 0 }));
    const slow = playAll(scenario, "a", (m) => ({ ...careful(m), seconds: PAR_SECONDS * 2 }));
    expect(summarize(fast.order, fast.decisions).total).toBeLessThan(summarize(slow.order, slow.decisions).total);
  });

  it("summarizes mistakes", () => {
    const reportAll = playAll(scenario, "a", () => ({ response: "report", evidence: [], seconds: 5 }));
    const summary = summarize(reportAll.order, reportAll.decisions);
    expect(summary.falseAlarms).toBe(scenario.messages.filter((m) => !isMalicious(m)).length);
    expect(summary.missedPhish).toBe(0);
    expect(summary.skippedVerification).toBe(scenario.messages.filter((m) => m.category === "verify").length);
    const safeAll = playAll(scenario, "a", () => ({ response: "safe", evidence: [], seconds: 5 }));
    expect(summarize(safeAll.order, safeAll.decisions).missedPhish).toBe(scenario.messages.filter(isMalicious).length);
    const replyAll = playAll(scenario, "a", () => ({ response: "verify", route: "reply", evidence: [], seconds: 5 }));
    expect(summarize(replyAll.order, replyAll.decisions).untrustedChecks).toBe(scenario.messages.length);
  });
});

describe("habits", () => {
  const scenario = SCENARIOS[1];
  const find = (list: ReturnType<typeof habits>, id: string) => list.find((h) => h.id === id)!;

  it("shows every habit at full strength after careful play", () => {
    const { order, decisions } = playAll(scenario, "a", (m) => {
      // Prefer the address and the destination as evidence where they are strong.
      const preferred = m.cues.filter((c) => c.strength === "strong" && ["sender", "replyTo", "link", "attachment"].includes(c.kind)).map((c) => c.id);
      return { ...careful(m), evidence: [...preferred, ...strongCues(m)] };
    });
    for (const habit of habits(order, decisions)) {
      expect(habit.chances, habit.id).toBeGreaterThan(0);
      expect(habit.ratio, habit.id).toBe(1);
    }
  });

  it("counts a check through the sender as a miss on the trusted-channel habit", () => {
    const trusted = playAll(scenario, "a", careful);
    const reply = playAll(scenario, "a", (m) => ({ ...careful(m), route: "reply" }));
    expect(find(habits(trusted.order, trusted.decisions), "channel").ratio).toBe(1);
    expect(find(habits(reply.order, reply.decisions), "channel").hits).toBe(0);
    expect(summarize(reply.order, reply.decisions).focus).toBe("channel");
  });

  it("counts tone used as evidence, or a false alarm on a loud message, against the tone habit", () => {
    const toneEvidence = playAll(scenario, "a", (m) => ({ ...careful(m), evidence: ["tone", ...strongCues(m)] }));
    expect(find(habits(toneEvidence.order, toneEvidence.decisions), "tone").hits).toBe(0);
    const reportAll = playAll(scenario, "a", (m) => ({ response: "report", evidence: strongCues(m), seconds: 5 }));
    const tone = find(habits(reportAll.order, reportAll.decisions), "tone");
    expect(tone.hits).toBeLessThan(tone.chances);
  });

  it("does not count a habit the run gave no chance to show", () => {
    const empty = habits(scenario.messages, []);
    for (const habit of empty) expect(habit).toMatchObject({ chances: 0, hits: 0, ratio: 1 });
  });
});
