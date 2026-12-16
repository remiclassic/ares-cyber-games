import { createRng, shuffle } from "../../sim/rng";
import type { CueKind, Decision, Habit, HabitId, Message, Quality, Rating, Scenario, Summary, Verdict, VerifyRoute } from "./types";

// Pure rules and scoring for Phishing Speed Drill v2 (no DOM). The v1 rules carry over:
// accuracy carries the score, evidence and streaks reward explaining the decision, and speed
// is a small bonus that only a fully correct decision can earn. New in v2: "Verify first"
// asks which channel to use, and only a channel the organization already trusts counts.
export const ACCURACY_POINTS = 100;
// Verifying (on a trusted channel) a message the inbox had already settled: safe, but slower.
export const PARTIAL_VERIFY_POINTS = 40;
// Reporting a request that needed a check and would have turned out malicious.
export const PARTIAL_REPORT_POINTS = 40;
// Choosing to verify, then asking the sender: the right instinct with the wrong channel.
export const UNTRUSTED_VERIFY_POINTS = 30;
export const EVIDENCE_POINTS = 20;
export const MAX_EVIDENCE = 2;
export const STREAK_STEP = 10;
export const STREAK_CAP = 3;
export const SPEED_MAX = 20;
export const PAR_SECONDS = 60;

export function bestResponse(message: Message): Verdict {
  if (message.category === "phish") return "report";
  if (message.category === "legit") return "safe";
  return "verify";
}

export function isMalicious(message: Message): boolean {
  return message.category === "phish" || message.outcome === "malicious";
}

function accuracy(message: Message, response: Verdict, route: VerifyRoute | null): { points: number; quality: Quality } {
  if (response === "verify") {
    if (route !== "trusted") {
      // Asking the sender whether the sender is genuine. With a malicious sender that is a
      // conversation with the attacker, so it earns nothing.
      return isMalicious(message)
        ? { points: 0, quality: "wrong" }
        : { points: UNTRUSTED_VERIFY_POINTS, quality: "partial" };
    }
    if (message.category === "verify") return { points: ACCURACY_POINTS, quality: "correct" };
    // A trusted check is never dangerous, only slower than needed.
    return { points: PARTIAL_VERIFY_POINTS, quality: "partial" };
  }
  if (response === bestResponse(message)) return { points: ACCURACY_POINTS, quality: "correct" };
  // Reporting an unverified request that turns out to be malicious keeps the organization
  // safe, but the learner did not establish that before acting.
  if (message.category === "verify" && response === "report" && message.outcome === "malicious") {
    return { points: PARTIAL_REPORT_POINTS, quality: "partial" };
  }
  return { points: 0, quality: "wrong" };
}

export function speedBonus(seconds: number, guided: boolean): number {
  if (guided) return 0;
  return Math.round(SPEED_MAX * Math.max(0, 1 - seconds / PAR_SECONDS));
}

export function scoreDecision(
  message: Message,
  response: Verdict,
  route: VerifyRoute | null,
  evidence: readonly string[],
  seconds: number,
  streakBefore: number,
  // Cues the learner opened before deciding. Evidence always counts as inspected.
  inspected: readonly string[] = [],
): Decision {
  const usedRoute = response === "verify" ? (route ?? "reply") : null;
  const picked = [...new Set(evidence)].slice(0, MAX_EVIDENCE);
  const cue = (id: string) => message.cues.find((c) => c.id === id);
  const strongPicked = picked.filter((id) => cue(id)?.strength === "strong");
  const weakPicked = picked.filter((id) => cue(id)?.strength === "weak");
  // A strong cue only counts as missed if there was an evidence slot left for it.
  const missedCues =
    strongPicked.length >= MAX_EVIDENCE
      ? []
      : message.cues.filter((c) => c.strength === "strong" && !picked.includes(c.id)).map((c) => c.id);

  const { points: accuracyPoints, quality } = accuracy(message, response, usedRoute);
  const correct = quality === "correct";
  const evidencePoints = correct ? strongPicked.length * EVIDENCE_POINTS : 0;
  // The evidence streak needs a correct decision backed by at least one relevant cue.
  const streakAfter = correct && strongPicked.length > 0 ? streakBefore + 1 : 0;
  const streakPoints = streakAfter > 1 ? STREAK_STEP * Math.min(streakAfter - 1, STREAK_CAP) : 0;
  const speed = correct ? speedBonus(seconds, !!message.guided) : 0;

  return {
    messageId: message.id,
    response,
    route: usedRoute,
    best: bestResponse(message),
    quality,
    evidence: picked,
    inspected: [...new Set([...inspected, ...evidence])].filter((id) => !!cue(id)),
    strongPicked,
    weakPicked,
    missedCues,
    seconds,
    points: {
      accuracy: accuracyPoints,
      evidence: evidencePoints,
      streak: streakPoints,
      speed,
      total: accuracyPoints + evidencePoints + streakPoints + speed,
    },
    streakAfter,
  };
}

// A separate six-message practice. Keep the original reference file and never mix employers.
export function focusRound(base: Scenario, decisions: readonly Decision[], seed: string): Scenario {
  const rng = createRng(seed);
  const priority = (message: Message) => {
    const d = decisions.find(entry => entry.messageId === message.id);
    if (!d) return 1;
    if (d.quality !== "correct") return 3;
    return d.weakPicked.length || !d.strongPicked.length ? 2 : 0;
  };
  const pool = shuffle(rng, [...base.messages]).sort((a,b) => priority(b) - priority(a));
  const messages = shuffle(rng, pool.slice(0,6)).map((message,i): Message => ({
    ...message, batch: i < 2 ? 1 : i < 4 ? 2 : 3, guided: i === 0,
  }));
  return {
    ...base, id: base.id + "-focus", title: base.title + " · Focus round",
    messages, channels: [...new Set(messages.map(m => m.channel))],
  };
}

// Batch 1 keeps its teaching order; later batches are shuffled per seed.
export function orderMessages(messages: readonly Message[], seed: string): Message[] {
  const rng = createRng(seed);
  const ordered: Message[] = [];
  for (const batch of [1, 2, 3] as const) {
    const group = messages.filter((m) => m.batch === batch);
    ordered.push(...(batch === 1 ? group : shuffle(rng, group)));
  }
  return ordered;
}

// The order of the three "how will you verify?" buttons, fixed per seed and message so that
// position never gives the answer away.
export function verifyRouteOrder(seed: string, messageId: string): VerifyRoute[] {
  return shuffle(createRng(`${seed}/${messageId}/verify`), ["trusted", "reply", "inMessage"] as const);
}

// Score of a perfect run without any speed bonus: the yardstick for ratings.
export function parScore(order: readonly Message[]): number {
  let streak = 0;
  let total = 0;
  for (const message of order) {
    const strong = message.cues.filter((c) => c.strength === "strong").slice(0, MAX_EVIDENCE).map((c) => c.id);
    const decision = scoreDecision(message, bestResponse(message), "trusted", strong, PAR_SECONDS, streak);
    streak = decision.streakAfter;
    total += decision.points.total;
  }
  return total;
}

export function ratingFor(ratio: number): Rating {
  if (ratio >= 0.85) return "guardian";
  if (ratio >= 0.6) return "analyst";
  if (ratio >= 0.35) return "trainee";
  return "novice";
}

const ADDRESS_KINDS: readonly CueKind[] = ["sender", "replyTo"];
const DESTINATION_KINDS: readonly CueKind[] = ["link", "attachment"];

// Four habits, each measured only where the run gave a chance to show it.
export function habits(order: readonly Message[], decisions: readonly Decision[]): Habit[] {
  const byId = new Map(order.map((m) => [m.id, m]));
  const tally: Record<HabitId, { hits: number; chances: number }> = {
    address: { hits: 0, chances: 0 },
    destination: { hits: 0, chances: 0 },
    channel: { hits: 0, chances: 0 },
    tone: { hits: 0, chances: 0 },
  };
  const count = (id: HabitId, hit: boolean): void => {
    tally[id].chances += 1;
    if (hit) tally[id].hits += 1;
  };
  for (const decision of decisions) {
    const message = byId.get(decision.messageId);
    if (!message) continue;
    const correct = decision.quality === "correct";
    const strongOf = (kinds: readonly CueKind[]) => message.cues.filter((c) => c.strength === "strong" && kinds.includes(c.kind)).map((c) => c.id);
    const address = strongOf(ADDRESS_KINDS);
    const destination = strongOf(DESTINATION_KINDS);
    // Looked at the address (or where the link leads) before a correct decision. Inspection
    // is what counts, not evidence: there are only two evidence slots.
    if (address.length) count("address", correct && address.some((id) => decision.inspected.includes(id)));
    if (destination.length) count("destination", correct && destination.some((id) => decision.inspected.includes(id)));
    // Checked a request that needed checking, and every check went through a trusted channel.
    if (message.category === "verify" || decision.response === "verify") {
      count("channel", decision.response === "verify" ? decision.route === "trusted" : false);
    }
    // Did not let a misleading tone decide, or stand in as evidence.
    if (message.toneTrap) count("tone", correct && decision.weakPicked.length === 0);
  }
  return (Object.keys(tally) as HabitId[]).map((id) => {
    const { hits, chances } = tally[id];
    return { id, hits, chances, ratio: chances ? hits / chances : 1 };
  });
}

export function summarize(order: readonly Message[], decisions: readonly Decision[]): Summary {
  const sum = (pick: (d: Decision) => number) => decisions.reduce((n, d) => n + pick(d), 0);
  const byId = new Map(order.map((m) => [m.id, m]));
  const count = (test: (d: Decision, m: Message) => boolean) =>
    decisions.filter((d) => test(d, byId.get(d.messageId)!)).length;
  const total = sum((d) => d.points.total);
  const par = parScore(order);
  const ratio = par > 0 ? total / par : 0;
  const habitList = habits(order, decisions);
  // The weakest habit that had at least one chance; ties go to the one with more misses.
  const weakest = habitList
    .filter((h) => h.chances > 0 && h.hits < h.chances)
    .sort((a, b) => a.ratio - b.ratio || b.chances - b.hits - (a.chances - a.hits))[0];
  return {
    total,
    parScore: par,
    ratio,
    rating: ratingFor(ratio),
    correct: count((d) => d.quality === "correct"),
    partial: count((d) => d.quality === "partial"),
    wrong: count((d) => d.quality === "wrong"),
    accuracyPoints: sum((d) => d.points.accuracy),
    evidencePoints: sum((d) => d.points.evidence),
    streakPoints: sum((d) => d.points.streak),
    speedPoints: sum((d) => d.points.speed),
    bestStreak: decisions.reduce((n, d) => Math.max(n, d.streakAfter), 0),
    falseAlarms: count((d, m) => d.response === "report" && !isMalicious(m)),
    missedPhish: count((d, m) => d.response === "safe" && isMalicious(m)),
    skippedVerification: count((d, m) => m.category === "verify" && d.response !== "verify"),
    untrustedChecks: count((d) => d.response === "verify" && d.route !== "trusted"),
    habits: habitList,
    focus: weakest?.id ?? null,
  };
}

// The explanation shown after a decision. Reporting, marking safe and a trusted check use the
// message's authored feedback; a check through the sender is explained from its outcome.
export function feedbackText(message: Message, decision: Decision): string {
  if (decision.response !== "verify" || decision.route === "trusted") return message.feedback[decision.response];
  const heard =
    message.verify.untrustedReply ??
    (decision.route === "reply"
      ? "A reply came back quickly: “Yes, this is genuine.” A reply goes to whoever sent the message, so it cannot tell you who that is."
      : "You used what the message itself gave you, and nothing there contradicted it. Whatever a message supplies was chosen by its sender.");
  const close = isMalicious(message)
    ? "The check told you nothing, and acting on it would have handed the sender what they wanted."
    : "The sender was genuine this time, but this check could not have shown that.";
  return `${heard} ${close} A real check: ${lowerFirst(message.verify.trusted)}.`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

// A short title for the result panel.
export function resultTitle(message: Message, decision: Decision): string {
  if (decision.quality === "correct") return "Correct call";
  if (decision.response === "verify" && decision.route !== "trusted") {
    return isMalicious(message) ? "You asked the sender" : "Right instinct, wrong channel";
  }
  return decision.quality === "partial" ? "Safe, but not the best response" : "Not quite";
}
