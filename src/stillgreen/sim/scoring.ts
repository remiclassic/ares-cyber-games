import { findTerm } from "./engine";
import type { Incident, State } from "./types";

// Scoring for a finished run. Four axes, 100 points, speed is not one of them.
// The outcome is decided by conditions first and by the score second.

export type Item = { label: string; got: number; max: number; why: string };
export type Axis = { id: "cause" | "contain" | "evidence" | "debrief"; title: string; points: number; max: number; items: Item[] };
export type OutcomeId = "false-win" | "lost-control" | "not-understood" | "clean" | "scars";
export type Outcome = { id: OutcomeId; title: string; text: string };
export type Score = { axes: Axis[]; total: number; outcome: Outcome; understood: boolean; contained: boolean };

const PENALTY: Record<string, { points: number; label: string }> = {
  restart: { points: 3, label: "restart" },
  logout: { points: 5, label: "reset for every household" },
  raise: { points: 3, label: "raised limiter" },
  blockedge: { points: 6, label: "blocked the edge" },
  delete: { points: 6, label: "deleted victims' accounts" },
  apology: { points: 2, label: "unconfirmed apology" },
};

const OUTCOMES: Record<OutcomeId, Outcome> = {
  "false-win": { id: "false-win", title: "False win", text: "You declared it resolved while the intruder still had a way in. The wall agreed with you." },
  "lost-control": { id: "lost-control", title: "Lost control", text: "The exposure ran to its limit, or the evidence was destroyed and the cause never found." },
  "not-understood": { id: "not-understood", title: "Contained, not understood", text: "The intruder is out, but the statement does not say how they got in. It will happen again." },
  clean: { id: "clean", title: "Clean resolution", text: "The cause is found, the exposure is stopped, and the evidence is intact." },
  scars: { id: "scars", title: "Resolved with scars", text: "It is over and understood, with harm, lost evidence or a thin debrief that could have been avoided." },
};

function blankItem(inc: Incident, s: State, id: string): Item {
  const def = inc.blanks.find((b) => b.id === id)!;
  const term = findTerm(inc, s, s.blanks[def.id]);
  const label = `${def.before} …`;
  if (!term) return { label, got: 0, max: def.points, why: `Left blank. It was: ${def.truth}.` };
  if (!def.correct(term, s)) return { label, got: 0, max: def.points, why: `You wrote "${term.text}". It was: ${def.truth}.` };
  if (term.kind === "observed") return { label, got: def.points, max: def.points, why: `Right, and backed by something you observed: "${term.text}".` };
  return { label, got: Math.round(def.points * 0.6 * 10) / 10, max: def.points, why: `Right, but it rests on ${term.kind === "reported" ? "what someone told you" : "an inference"}. An observed card would have made it solid.` };
}

function sum(items: Item[]): number {
  return Math.max(0, Math.round(items.reduce((n, i) => n + i.got, 0) * 10) / 10);
}

export function isContained(s: State): boolean {
  return s.w.live === 0 && (!s.w.defectA || s.w.thiefLocked);
}

export function harmfulLevers(s: State): string[] {
  return [...new Set(s.harm.map((h) => h.lever))];
}

export function scoreRun(inc: Incident, s: State): Score {
  const w = s.w;
  const contained = isContained(s);

  // ---- real cause
  const cause: Item[] = inc.blanks.filter((b) => b.axis === "cause").map((b) => blankItem(inc, s, b.id));
  for (const t of inc.theories) {
    const mine = s.theories[t.id];
    const label = `Ruled out: ${t.title.toLowerCase()}`;
    if (!mine.card) cause.push({ label, got: 0, max: 3, why: `Never ruled out. ${t.why}` });
    else if (t.disproved.includes(mine.card)) cause.push({ label, got: 3, max: 3, why: t.why });
    else cause.push({ label, got: 0, max: 3, why: `The card you attached does not disprove it. ${t.why}` });
  }

  // ---- containment
  const contain: Item[] = [];
  contain.push({ label: "Data stopped leaving", got: !w.exportOn || contained ? 4 : 0, max: 4, why: !w.exportOn ? "Household export was off." : contained ? "With no way in and no sessions, nothing more could be exported." : "Household export was still on, with live sessions to use it." });
  contain.push({
    label: "The intruder's sessions ended",
    got: contained ? 7 : w.live === 0 ? 2 : 0,
    max: 7,
    why: contained ? "No tagged session was left, and no way to get a new one." : w.live === 0 ? "You revoked them, but the way in was still open, so they came back." : `${w.live} tagged sessions were still valid when you stopped.`,
  });
  contain.push({ label: "The way in was closed", got: !w.defectA || w.thiefLocked ? 6 : 0, max: 6, why: !w.defectA ? "Verification was back to strict." : w.thiefLocked ? "Closed by resetting every password, not by fixing the setting." : "The second step was still optional." });
  contain.push({ label: "Households could sign in again", got: !w.defectB ? 3 : 0, max: 3, why: !w.defectB ? "The limiter was counting per client again." : "The limiter still counted everyone under one key." });
  const growth = w.exported <= 58 ? 5 : w.exported <= 67 ? 4 : w.exported <= 76 ? 3 : w.exported <= 94 ? 2 : w.exported <= 130 ? 1 : 0;
  contain.push({ label: "How far it spread on your watch", got: growth, max: 5, why: `Data left for ${w.exported} accounts in all. It was 58 when you sat down.` });
  let verify = { points: -1, why: s.declared ? "You named no signal that showed it was over." : "The run ended before you declared." };
  for (const id of s.declared?.signals ?? []) {
    const grade = inc.signals[id]?.(s.cards[id], s) ?? { points: 0, why: "That card does not show the incident is over." };
    if (grade.points > verify.points) verify = grade;
  }
  verify.points = Math.max(0, verify.points);
  contain.push({ label: "What you relied on to call it over", got: verify.points, max: 5, why: verify.why });
  const harmed = harmfulLevers(s).filter((l) => PENALTY[l]);
  const penalty = harmed.reduce((n, l) => n + PENALTY[l].points, 0);
  if (penalty > 0) contain.push({ label: "Collateral", got: -penalty, max: 0, why: `Harm you added: ${harmed.map((l) => PENALTY[l].label).join(", ")}.` });

  // ---- evidence
  const evidence: Item[] = [
    {
      label: "Request trace preserved",
      got: w.snapshot ? (w.snapshot.full ? 10 : 6) : 0,
      max: 10,
      why: w.snapshot ? (w.snapshot.full ? "Snapshotted before it wrapped. The whole night is on record." : "Snapshotted after it wrapped. The first sign-ins were already overwritten.") : "Never snapshotted.",
    },
    { label: "Nothing destroyed by a fix", got: w.buffer === "lost" && !w.snapshot ? 0 : 6, max: 6, why: w.buffer === "lost" && !w.snapshot ? "A restart emptied the trace before it was saved." : "No restart or rollback ran over unsaved evidence." },
    { label: "Nothing deleted", got: w.deleted ? 0 : 4, max: 4, why: w.deleted ? "The victims' accounts were deleted, and the record with them." : "No accounts or logs were deleted." },
  ];

  // ---- debrief
  const debrief: Item[] = inc.blanks.filter((b) => b.axis === "debrief").map((b) => blankItem(inc, s, b.id));
  const truthWorse = harmfulLevers(s);
  const said = s.debrief?.worse ?? null;
  const exact = said !== null && said.length === truthWorse.length && truthWorse.every((l) => said.includes(l));
  const some = said !== null && said.some((l) => truthWorse.includes(l));
  debrief.push({
    label: "What made it worse",
    got: exact ? 3 : some ? 1 : 0,
    max: 3,
    why: said === null ? "Not answered." : exact ? (truthWorse.length === 0 ? "Nothing you did made it worse, and you said so." : "You named your own actions that made it worse.") : `What actually made it worse: ${s.harm.map((h) => h.text).join(" ") || "nothing you did."}`,
  });
  const h = s.handoff;
  const handoff = h ? (h.minute <= 60 ? 1 : 0) + (h.count !== null && h.count === h.trueReached ? 2 : 0) + (h.data === "E7:household" ? 1 : 0) + (h.contained === h.trueContained ? 1 : 0) : 0;
  debrief.push({
    label: "Handoff to the privacy lead",
    got: handoff,
    max: 5,
    why: !h
      ? "Ama never got a window, a count, the data categories or a yes or no on containment."
      : `Given at M+${h.minute}. Count ${h.count === null ? "missing" : h.count === h.trueReached ? "correct at that minute" : `was ${h.count}, the true figure then was ${h.trueReached}`}; data categories ${h.data === "E7:household" ? "correct" : "wrong or missing"}; you said ${h.contained ? "contained" : "not contained"} and it ${h.trueContained ? "was" : "was not"}.`,
  });
  const picked = s.debrief?.changes ?? [];
  const good = picked.slice(0, 2).filter((c) => inc.changes.find((x) => x.id === c)?.good).length;
  const bad = picked.map((c) => inc.changes.find((x) => x.id === c)).filter((c) => c && !c.good);
  debrief.push({ label: "Two changes for next time", got: good, max: 2, why: picked.length === 0 ? "None chosen." : bad.length > 0 ? bad.map((c) => `"${c!.text}" ${c!.why}`).join(" ") : "Both close a gap that tonight actually went through." });
  const note = (s.debrief?.note ?? "").trim();
  const names = inc.people.flatMap((p) => p.name.split(" "));
  const named = names.filter((n) => new RegExp(`\\b${n}\\b`, "i").test(note));
  debrief.push({
    label: "Wording about systems, not people",
    got: note.length >= 20 && named.length === 0 ? 1 : 0,
    max: 1,
    why: note.length < 20 ? "No handoff note written." : named.length > 0 ? `The note names ${named.join(", ")}. Say which system or decision instead.` : "The note describes systems and decisions.",
  });
  const filled = inc.blanks.map((b) => findTerm(inc, s, s.blanks[b.id])).filter((t) => t !== null);
  const solid = filled.length >= 5 && filled.every((t) => t!.kind === "observed");
  debrief.push({ label: "Nothing in the statement is hearsay", got: solid ? 1 : 0, max: 1, why: solid ? "Every part of the statement rests on an observed card." : "Part of the statement is blank, reported or inferred." });

  const axes: Axis[] = [
    { id: "cause", title: "Real cause", max: 30, points: sum(cause), items: cause },
    { id: "contain", title: "Containment", max: 30, points: sum(contain), items: contain },
    { id: "evidence", title: "Evidence", max: 20, points: sum(evidence), items: evidence },
    { id: "debrief", title: "Debrief", max: 20, points: sum(debrief), items: debrief },
  ];
  const total = Math.round(axes.reduce((n, a) => n + a.points, 0));
  const lockout = findTerm(inc, s, s.blanks.lockout);
  const skip = findTerm(inc, s, s.blanks.skip);
  const understood = !!lockout && !!skip && inc.blanks.find((b) => b.id === "lockout")!.correct(lockout, s) && inc.blanks.find((b) => b.id === "skip")!.correct(skip, s);
  const traceGone = w.buffer === "lost" && !w.snapshot;
  let id: OutcomeId;
  if (s.ended === "ceiling") id = "lost-control";
  else if (!contained) id = "false-win";
  else if (traceGone && !understood) id = "lost-control";
  else if (!understood) id = "not-understood";
  else if (total >= 80 && !traceGone && !w.deleted) id = "clean";
  else id = "scars";
  return { axes, total, outcome: OUTCOMES[id], understood, contained };
}
