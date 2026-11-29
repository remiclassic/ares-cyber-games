import { esc } from "../../ui/dom";
import { afterMotion, confetti, countUp, motionOK, sfx } from "../../ui/juice";
import { MAX_EVIDENCE, feedbackText } from "../sim/drill";
import type { Decision, HabitId, Message, Rating, Scenario, Summary } from "../sim/types";
import { CHANNEL_ICON, CHANNEL_LABEL, FLAG_LABEL, QUALITY_ICON, VERDICT_LABEL } from "./game";
import { icon, type IconName } from "./icons";

const RATING: Record<Rating, { title: string; lead: string }> = {
  guardian: { title: "Inbox Guardian", lead: "You read the evidence, picked the right response and backed it up." },
  analyst: { title: "Sharp Analyst", lead: "Good judgment on most messages. The habits below show where the rest of the points are." },
  trainee: { title: "Getting There", lead: "Some good calls. Slow down on the next run and let the evidence decide." },
  novice: { title: "Keep Practising", lead: "One more run will help. Inspect before you respond, and compare with what is on file." },
};

const HABIT: Record<HabitId, { title: string; icon: IconName; advice: string; good: string }> = {
  address: {
    title: "Read the real address",
    icon: "target",
    advice: "Before anything else, read the address or number itself and compare it with what is on file. A display name is only text, and a domain is read from the right.",
    good: "You checked who really sent each message before deciding.",
  },
  destination: {
    title: "Check where it leads",
    icon: "link",
    advice: "Look at where a link really goes, and what an attachment really is, before deciding. The visible text can say anything.",
    good: "You looked at where links and attachments really lead.",
  },
  channel: {
    title: "Verify on a channel you already trust",
    icon: "phone",
    advice: "When a request moves money or data, check it on a number or address you already held. A reply, or contact details the message supplies, only reach whoever sent it.",
    good: "Every check you made went through a channel the company already holds.",
  },
  tone: {
    title: "Don't let tone decide",
    icon: "tone",
    advice: "Urgency, capitals and rough grammar are not evidence of phishing, and a calm, polished style is not evidence of safety. Go by what the message shows.",
    good: "Loud messages and smooth ones got the same treatment: evidence first.",
  },
};

const ROUTE_LABEL = { trusted: "on a trusted channel", reply: "by asking the sender", inMessage: "using the message's own details" } as const;

function reviewHtml(message: Message, decision: Decision): string {
  const cue = (id: string) => message.cues.find((c) => c.id === id)!;
  const picked = decision.evidence.map((id) => {
    const c = cue(id);
    return `<li><b>${esc(c.label)}</b> <span class="p2-flag ${c.flag}">${FLAG_LABEL[c.flag]}</span> ${esc(c.why)}</li>`;
  });
  const missed = decision.missedCues.map((id) => `<li class="missed"><b>Missed: ${esc(cue(id).label)}.</b> ${esc(cue(id).why)}</li>`);
  const response = `${VERDICT_LABEL[decision.response]}${decision.route ? ` (${ROUTE_LABEL[decision.route]})` : ""}`;
  const best = decision.quality === "correct" ? "" : `<div><dt>Best response</dt><dd>${VERDICT_LABEL[decision.best]}${decision.best === "verify" ? ` (${esc(message.verify.trusted.charAt(0).toLowerCase() + message.verify.trusted.slice(1))})` : ""}</dd></div>`;
  return `
    <li class="p2-review ${decision.quality}">
      <details>
        <summary>
          <span class="p2-review-mark">${icon(QUALITY_ICON[decision.quality])}</span>
          <span class="p2-review-title"><b>${esc(message.subject)}</b><small>${icon(CHANNEL_ICON[message.channel])}${CHANNEL_LABEL[message.channel]} · ${esc(message.fromName)} · ${esc(response)}</small></span>
          <span class="p2-review-points">+${decision.points.total}</span>
          <span class="p2-review-caret">${icon("chevron")}</span>
        </summary>
        <dl>
          <div><dt>Why</dt><dd>${esc(feedbackText(message, decision))}</dd></div>
          ${best}
          <div><dt>Cues</dt><dd>${picked.length + missed.length ? `<ul class="p2-review-cues">${picked.join("")}${missed.join("")}</ul>` : `No evidence was selected. You can pick up to ${MAX_EVIDENCE} cues.`}</dd></div>
        </dl>
      </details>
    </li>`;
}

export type DebriefActions = Readonly<{ retry: () => void; other: (() => void) | null; otherTitle: string; home: () => void }>;

export function renderDebrief(
  root: HTMLElement,
  scenario: Scenario,
  order: readonly Message[],
  decisions: readonly Decision[],
  summary: Summary,
  actions: DebriefActions,
): void {
  const rating = RATING[summary.rating];
  const percent = Math.round(summary.ratio * 100);
  const circumference = 2 * Math.PI * 52;
  const mistakes = [
    summary.missedPhish ? `${summary.missedPhish} malicious ${summary.missedPhish === 1 ? "message was" : "messages were"} marked safe.` : "",
    summary.falseAlarms ? `${summary.falseAlarms} genuine ${summary.falseAlarms === 1 ? "message was" : "messages were"} reported.` : "",
    summary.skippedVerification ? `${summary.skippedVerification} ${summary.skippedVerification === 1 ? "request" : "requests"} that needed a check did not get one.` : "",
    summary.untrustedChecks ? `${summary.untrustedChecks} ${summary.untrustedChecks === 1 ? "check" : "checks"} went through the sender instead of a trusted channel.` : "",
  ].filter(Boolean);

  const habits = summary.habits
    .map((habit, i) => {
      const info = HABIT[habit.id];
      const state = habit.chances === 0 ? "none" : habit.ratio === 1 ? "solid" : habit.ratio >= 0.5 ? "mixed" : "weak";
      const label = habit.chances === 0 ? "No chance to show it this run" : `${habit.hits} of ${habit.chances}`;
      return `
        <li class="p2-habit ${state} ${summary.focus === habit.id ? "focus" : ""}" style="--i:${i}">
          <span class="p2-habit-ico">${icon(info.icon)}</span>
          <div class="p2-habit-body">
            <div class="p2-habit-top"><h3>${info.title}</h3><b>${label}</b></div>
            <div class="p2-meter" role="img" aria-label="${info.title}: ${label}"><i data-fill="${habit.chances ? habit.ratio : 0}"></i></div>
            <p>${habit.chances === 0 ? esc(info.advice) : habit.ratio === 1 ? info.good : esc(info.advice)}</p>
          </div>
        </li>`;
    })
    .join("");

  const focus = summary.focus
    ? `<div class="p2-focus">${icon("target")}<div><b>One thing for next time: ${HABIT[summary.focus].title.toLowerCase()}.</b><p>${esc(HABIT[summary.focus].advice)}</p></div></div>`
    : `<div class="p2-focus clean">${icon("check")}<div><b>All four habits held up.</b><p>Try the other scenario, or play again: the later batches are shuffled each run.</p></div></div>`;

  root.innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> PHISHING SPEED DRILL</div><span class="mock-flag" title="Draft content, to be reviewed with SMEs">DRAFT CONTENT</span></div>
    <div class="p2-debrief">
      <section class="p2-hero ${summary.rating}">
        <div class="p2-score-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle class="arc" id="p2-hero-arc" cx="60" cy="60" r="52" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference}"/></svg>
          <div><b id="p2-hero-score">0</b><small>of ${summary.parScore}</small></div>
        </div>
        <div class="p2-hero-text">
          <div class="crumbs">Debrief · ${esc(scenario.title)}</div>
          <h1 id="debrief-title" tabindex="-1">${rating.title}</h1>
          <p>${rating.lead}</p>
          <div class="p2-tiles">
            <div><span>Decisions</span><b>${summary.correct} / ${decisions.length}</b><small>${summary.partial} safe but not best · ${summary.wrong} wrong</small></div>
            <div><span>Evidence</span><b>+${summary.evidencePoints}</b><small>Best streak ${summary.bestStreak} · +${summary.streakPoints}</small></div>
            <div><span>Speed</span><b>+${summary.speedPoints}</b><small>Correct decisions only</small></div>
            <div><span>Of a perfect run</span><b>${percent}%</b><small>Speed bonus not needed</small></div>
          </div>
        </div>
      </section>

      <section aria-labelledby="p2-habits-title">
        <h2 id="p2-habits-title">Your four habits</h2>
        <ul class="p2-habits">${habits}</ul>
        ${focus}
        ${mistakes.length ? `<ul class="p2-mistakes">${mistakes.map((m) => `<li>${icon("alert")}${m}</li>`).join("")}</ul>` : ""}
      </section>

      <section aria-labelledby="p2-review-title">
        <h2 id="p2-review-title">Message review</h2>
        <p class="p2-muted">Open a message to see why, and which cues mattered.</p>
        <ol class="p2-reviews">${order.map((m, i) => reviewHtml(m, decisions[i])).join("")}</ol>
      </section>

      <div class="final-actions">
        <button class="btn primary" id="p2-retry">Play again</button>
        ${actions.other ? `<button class="btn" id="p2-other">Play “${esc(actions.otherTitle)}”</button>` : ""}
        <button class="btn ghost" id="p2-home">All scenarios</button>
      </div>
      <p class="p2-muted">Each run reorders the later batches and the three ways to verify. This is a training simulation: the company names are real, but none of those companies is affiliated with it, and the people, amounts, phone numbers and look-alike domains are invented. Draft content, pending SME review.</p>
    </div>`;

  root.querySelector("#p2-retry")!.addEventListener("click", actions.retry);
  root.querySelector("#p2-other")?.addEventListener("click", () => actions.other?.());
  root.querySelector("#p2-home")!.addEventListener("click", actions.home);
  // Open the first message that was not fully correct, so the most useful review is visible.
  const firstMiss = decisions.findIndex((d) => d.quality !== "correct");
  if (firstMiss >= 0) root.querySelectorAll("details")[firstMiss]?.setAttribute("open", "");

  // Fill the ring and the meters after the first paint so the change animates.
  const arc = root.querySelector<SVGCircleElement>("#p2-hero-arc")!;
  const fill = (): void => {
    arc.style.strokeDashoffset = String(circumference * (1 - Math.min(1, summary.ratio)));
    root.querySelectorAll<HTMLElement>(".p2-meter i").forEach((bar) => (bar.style.width = `${Number(bar.dataset.fill) * 100}%`));
  };
  if (motionOK()) requestAnimationFrame(() => requestAnimationFrame(fill));
  else fill();
  countUp(root.querySelector<HTMLElement>("#p2-hero-score")!, 0, summary.total, 1100);
  afterMotion(500, () => {
    if (summary.rating === "guardian") {
      sfx("win");
      confetti("gold");
    } else sfx(summary.rating === "analyst" ? "good" : "pop");
  });
}
