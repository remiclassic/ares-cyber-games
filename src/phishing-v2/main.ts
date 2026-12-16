import { scene } from "../ui/scene";
import "../style.css";
import "./style.css";
import { setSoundEnabled } from "../ui/audio";
import { $, esc, loadSettings, saveSettings } from "../ui/dom";
import { setJuiceSound, sfx } from "../ui/juice";
import { showTutorial, type TutorialPage } from "../ui/tutorial";
import { SCENARIOS } from "./data";
import { activityId, createDrillHost, readLastResult, type DrillHost } from "./host";
import {
  ACCURACY_POINTS,
  EVIDENCE_POINTS,
  MAX_EVIDENCE,
  PAR_SECONDS,
  PARTIAL_REPORT_POINTS,
  PARTIAL_VERIFY_POINTS,
  SPEED_MAX,
  STREAK_CAP,
  STREAK_STEP,
  UNTRUSTED_VERIFY_POINTS,
  focusRound,
  summarize,
} from "./sim/drill";
import type { Scenario } from "./sim/types";
import { renderDebrief } from "./ui/debrief";
import { CHANNEL_LABEL, GameController } from "./ui/game";
import { icon } from "./ui/icons";

type Screen = "intro" | "drill" | "debrief";

const settings = loadSettings();
saveSettings(settings);
setSoundEnabled(settings.sound);
setJuiceSound(settings.sound);

let scenario: Scenario = SCENARIOS[0];
let host: DrillHost = createDrillHost(scenario.id);
const runs = new Map<string, number>();

function show(screen: Screen): void {
  for (const id of ["intro", "drill", "debrief"]) $(`#${id}`).hidden = id !== screen;
  window.scrollTo(0, 0);
}

const kicker = (): string => `Phishing Speed Drill · ${scenario.title} · How to play`;

// The walkthrough: the mission, what is on the screen, the moves, the three responses (made-up
// examples), and how it is scored. Reopenable from the drill header.
function tutorialPages(retry: boolean): TutorialPage[] {
  const batches = [1, 2, 3].map((batch) => scenario.messages.filter((m) => m.batch === batch).length);
  const channels = scenario.channels.map((c) => (c === "chat" ? CHANNEL_LABEL[c] : CHANNEL_LABEL[c].toLowerCase()));
  const channelText = channels.length > 1 ? `${channels.slice(0, -1).join(", ")} and ${channels[channels.length - 1]}` : channels[0];
  return [
    {
      title: "Your mission",
      body: `
        <p class="tut-lead">${esc(scenario.brief)}</p>
        <p class="tut-lead"><strong>${scenario.messages.length} messages</strong> arrive by ${channelText}, in ${batches.length} batches of ${batches.join(", ")}. For each one:</p>
        <ol class="tut-moves">
          <li><span><b>Inspect it</b>: who sent it, where its links and attachments really lead, what it asks for.</span></li>
          <li><span><b>Compare it</b> with what ${esc(scenario.org)} has on file: its people, numbers, official domains and policy.</span></li>
          <li><span><b>Respond</b>: report it, mark it safe, or verify it first, and choose how you will check.</span></li>
        </ol>
        <p class="tut-note">${icon("target")}<span>The first message is guided and untimed. After that, each message has a ${PAR_SECONDS}-second clock for a small speed bonus. Nothing happens when it runs out.</span></p>`,
    },
    {
      title: "What is on the screen",
      body: `
        <div class="tut-legend">
          <div><span class="tut-ico box">${icon("mail")}</span><span><b>Inbox (left)</b>Messages that have arrived, with the channel each came in on and how each finished one went.</span></div>
          <div><span class="tut-ico box">${icon("doc")}</span><span><b>Message (middle)</b>The open message. The sender, links, buttons and attachments can all be selected to inspect them.</span></div>
          <div><span class="tut-ico box">${icon("search")}</span><span><b>Inspector (right)</b>One row per cue. Inspected cues show plain facts. The <em>On file</em> tab lists what ${esc(scenario.org)} already knows, including each company’s official domains.</span></div>
          <div><span class="tut-ico box">${icon("star")}</span><span><b>Top bar</b>Message number, the clock and its speed bonus, your streak and your score.</span></div>
        </div>
        <p class="tut-note">${icon("chevron")}<span>The bar under the top bar always says what to do next.</span></p>`,
    },
    {
      title: "Your moves",
      body: `
        <ol class="tut-moves">
          <li><span><b>Inspect cues</b><span class="how">Select the sender, a link or an attachment in the message, or press <span class="tut-pill">Inspect</span> on a row in the Inspector. Each one shows its facts, never a verdict.</span></span></li>
          <li><span><b>Pick your evidence</b><span class="how">On an inspected cue, press <span class="tut-pill">Use as evidence</span>. Up to ${MAX_EVIDENCE} cues; they appear in the two slots above the response buttons.</span></span></li>
          <li><span><b>Respond</b><span class="how"><span class="tut-pill">Report phishing</span> <kbd>R</kbd>, <span class="tut-pill">Mark safe</span> <kbd>S</kbd> or <span class="tut-pill">Verify first</span> <kbd>V</kbd>. Verify first then asks <em>how</em> you will check: pick one of three ways (<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>).</span></span></li>
          <li><span><b>Learn why, then move on</b><span class="how">The message and the Inspector now mark each cue. Press <span class="tut-pill">Next message</span> <kbd>N</kbd>.</span></span></li>
        </ol>`,
    },
    {
      title: "Three responses",
      body: `
        <p>Pick the response the evidence supports. (Examples, not messages from the drill.)</p>
        <div class="tut-ex">
          <div class="row"><span class="tag hot">Report phishing</span><span class="then">The evidence shows it is malicious. Say a FedEx “delivery fee” notice comes from <b>fedex-redelivery.co</b>: read from the right, that is not fedex.com.</span></div>
          <div class="row"><span class="tag ok">Mark safe</span><span class="then">The evidence shows it is genuine. Say a calendar invite comes from a colleague’s <b>@circadence.com</b> address and asks for nothing. Real mail can still look odd or sound urgent.</span></div>
          <div class="row"><span class="tag">Verify first</span><span class="then">The message alone cannot settle it, and acting on it if it were fake would do real harm. Then the check has to go through a channel ${esc(scenario.org)} <b>already holds</b>.</span></div>
        </div>
        <p class="tut-note">${icon("phone")}<span>A reply, or a phone number the message gives you, reaches whoever sent the message. It cannot tell you who that is.</span></p>`,
    },
    {
      title: "How you are scored",
      body: `
        <div class="tut-score">
          <div><b>Decision <small>+${ACCURACY_POINTS}</small></b>For the best response. A trusted check on a message that was already settled: +${PARTIAL_VERIFY_POINTS}. Reporting a request that needed a check: +${PARTIAL_REPORT_POINTS} if it was malicious.</div>
          <div><b>Evidence <small>+${EVIDENCE_POINTS} each</small></b>Per relevant cue you picked, up to ${MAX_EVIDENCE}. Only on a correct decision.</div>
          <div><b>Streak <small>up to +${STREAK_STEP * STREAK_CAP}</small></b>Correct decisions in a row, each backed by a relevant cue.</div>
          <div><b>Speed <small>up to +${SPEED_MAX}</small></b>Only on a correct decision. It shrinks to 0 over ${PAR_SECONDS} seconds.</div>
        </div>
        <p>Checking through the sender earns +${UNTRUSTED_VERIFY_POINTS} if the sender was genuine and nothing if not. Any other response scores 0 for that message. Reporting, allowing or verifying everything cannot earn a good result.</p>
        <p class="tut-muted">Your rating compares your score with a perfect run without speed bonus. The clock pauses while this guide is open.</p>
        ${scenario.id.endsWith("-focus") ? `<p class="tut-note">Six messages in three pairs. Missed calls and weak evidence get priority. Aim for six correct calls backed by strong cues.</p>` : retry ? `<p class="tut-note">${icon("check")}<span>The first batch keeps its order. Later batches, and the three ways to verify, are shuffled.</span></p>` : ""}`,
    },
  ];
}

const game = new GameController($("#drill"), () => host, {
  onComplete: (run) => {
    game.stop();
    const summary = summarize(run.order, run.decisions);
    const id = activityId(run.scenario.id);
    host.record({ verb: "completed", object: id, result: { total: summary.total, rating: summary.rating } });
    host.complete({
      activityId: id,
      completed: true,
      completedAt: new Date().toISOString(),
      durationSeconds: run.durationSeconds,
      seed: run.seed,
      score: summary,
      decisions: run.decisions,
    });
    const base = SCENARIOS.find(s => s.id === run.scenario.id || s.id + "-focus" === run.scenario.id)!;
    const other = SCENARIOS.find(s => s.id !== base.id) ?? null;
    renderDebrief($("#debrief"), run.scenario, run.order, run.decisions, summary, {
      retry: () => startDrill(run.scenario),
      other: other ? () => startDrill(other) : null,
      otherTitle: other?.title ?? "",
      home: renderIntro,
    });
    const practice = document.createElement("button");
    practice.className = "btn";
    practice.textContent = "Focus round · 6 messages";
    practice.addEventListener("click", () => startDrill(focusRound(base, run.decisions, Date.now().toString(36))));
    $("#p2-retry").after(practice);
    show("debrief");
    $("#debrief-title").focus();
  },
  onExit: () => renderIntro(),
  onHelp: () => showTutorial({ kicker: kicker(), pages: tutorialPages(false), startLabel: "Back to the drill", midGame: true, onStart: () => {} }),
  onToggleSound: () => {
    settings.sound = !settings.sound;
    saveSettings(settings);
    setSoundEnabled(settings.sound);
    setJuiceSound(settings.sound);
    return settings.sound;
  },
  soundOn: () => settings.sound,
});

function startDrill(next: Scenario): void {
  scenario = next;
  host = createDrillHost(scenario.id);
  const played = (runs.get(scenario.id) ?? 0) + 1;
  runs.set(scenario.id, played);
  const retry = scenario.id.endsWith("-focus") || played > 1 || !!readLastResult(scenario.id);
  if (played > 1) host.record({ verb: "retried", object: activityId(scenario.id) });
  show("drill");
  // A new seed reorders the later batches; the first batch keeps its teaching order.
  game.start(scenario, retry ? `run-${Date.now().toString(36)}` : "first-run");
  sfx("whoosh");
  document.querySelector<HTMLElement>("#p2-subject")?.focus({ preventScroll: true });
}

function renderIntro(): void {
  game.stop();
  const cards = SCENARIOS.map((s, i) => {
    const last = readLastResult(s.id);
    return `
      <article class="p2-card" style="--i:${i}">
        <div class="p2-card-art" aria-hidden="true">${scene(i ? "chat" : "mail")}</div>
        <div class="p2-card-body">
          <span class="tag">${esc(s.kicker)}</span>
          <h2>${esc(s.title)}</h2>
          <p>${esc(s.blurb)}</p>
          <p class="p2-card-meta">${s.messages.length} messages · about 4 minutes · ${s.channels.map((c) => CHANNEL_LABEL[c]).join(", ")}</p>
          <button class="btn primary" data-start="${esc(s.id)}">${last ? "Play again" : "Start"} →</button>
          ${last ? `<button class="btn" data-focus="${esc(s.id)}">Focus round · 6 messages</button>` : ""}
          ${last ? `<div class="last-result">✓ Last run · score ${last.score.total} · ${last.score.correct} of ${last.decisions.length} correct</div>` : ""}
        </div>
      </article>`;
  }).join("");
  $("#intro").innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> CYBERSECURITY TRAINING</div><span class="mock-flag" title="Draft content, to be reviewed with SMEs">DRAFT CONTENT</span></div>
    <div class="course-body p2-intro">
      <div class="crumbs">Practice · version 2 · about 4 minutes per scenario</div>
      <h1 id="intro-title" tabindex="-1">Phishing Speed Drill</h1>
      <p class="p2-intro-lead">Inspect the clues. Pin your evidence. Decide what to trust.</p>
      <div class="p2-cards">${cards}</div>
      <p class="p2-muted">The first message is guided and untimed. Open How to play whenever you need help.</p>
      <p class="p2-muted">Training simulation. Company names are real so the practice matches a real inbox; none of those companies is affiliated with or endorses it. The people, amounts, phone numbers and look-alike domains are invented.</p>
    </div>`;
  $("#intro")
    .querySelectorAll<HTMLElement>("[data-start]")
    .forEach((button) => button.addEventListener("click", () => startDrill(SCENARIOS.find((s) => s.id === button.dataset.start)!)));
  $("#intro").querySelectorAll<HTMLElement>("[data-focus]").forEach(button => {
    button.addEventListener("click", () => {
      const base = SCENARIOS.find(s => s.id === button.dataset.focus)!;
      startDrill(focusRound(base, readLastResult(base.id)?.decisions ?? [], Date.now().toString(36)));
    });
  });
  show("intro");
}

renderIntro();
