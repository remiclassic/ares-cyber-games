import "../style.css";
import "./style.css";
import { $, esc, loadSettings, pct, saveSettings, type Settings } from "../ui/dom";
import { setJuiceSound } from "../ui/juice";
import { addHelpButton, showTutorial, type TutorialPage } from "../ui/tutorial";
import { ACTIVITY_ID, APPROVED_LISTS, COSTS, MAX_ATTEMPTS, MIN_LEGIT_RATIO, ORG_POLICY, REPAIR_GRANT, SCENARIO_BRIEF, SCENARIO_TITLE, VARIANTS, buildFlows, buildRounds } from "./data/scenario";
import { createHost, readLastResult, type NavigationTarget, type PracticeResult } from "./host";
import { drawScene, loadSprites } from "./render/renderer";
import { createGame } from "./sim/engine";
import { describeCommand } from "./sim/explain";
import { calculateScore } from "./sim/scoring";
import type { FlowId } from "./sim/types";
import { renderDebrief } from "./ui/debrief";
import { GameController, type RunSummary } from "./ui/game";

type Screen = "course" | "game" | "debrief" | "mission";

const settings = loadSettings();
saveSettings(settings);
setJuiceSound(settings.sound);

const rounds = buildRounds(VARIANTS[0]);
const img = (name: string): string => `<img src="./assets/${name}.png" alt="" width="28" height="28" />`;

// The walkthrough: the mission, what is on the screen, the moves, the two controls (with a
// made-up example), and scoring plus settings. Reopenable from the HUD.
function tutorialPages(options: { again: boolean; settings: Settings }): TutorialPage[] {
  const current = options.settings;
  return [
    {
      title: "Your mission",
      body: `
        <p class="tut-lead">You look after a small company's network. Requests come from the <strong>Internet</strong> and from the <strong>Office Floor</strong>, and all of them want something in <strong>Finance</strong>.</p>
        <p class="tut-lead">Keep approved work flowing and stop what the policy forbids, over ${rounds.length} short rounds:</p>
        <ol class="tut-moves">
          ${rounds.map((round) => `<li><span><b>${esc(round.title)}</b><span class="how">${esc(round.objective)}</span></span></li>`).join("")}
        </ol>
        <p class="tut-note">${img("firewall")}<span>Blocking everything protects nothing useful: the company still has to work, so approved traffic must get through.</span></p>`,
    },
    {
      title: "What is on the screen",
      body: `
        <div class="tut-legend">
          <div><span class="tut-ico box">${img("core")}</span><span><b>Board (middle)</b>The network. Requests travel along the lit conduits toward Finance. Click a building for details.</span></div>
          <div><span class="tut-ico box">!</span><span><b>Beacon</b>A pulsing marker on the board shows where this round's problem is.</span></div>
          <div><span class="tut-ico box">${img("relay")}</span><span><b>Action cards (bottom)</b>Your tools. The one worth a look is ringed; locked ones say when they unlock.</span></div>
          <div><span class="tut-ico box">≡</span><span><b>Panel (right)</b>This round's traffic, your Gateway rules, your segment, and the organization policy.</span></div>
        </div>
        <p class="tut-note">${img("latency-trap")}<span>The bar under the top row always says the one next thing to do. Nothing needs fast clicking: the wave waits until you launch it.</span></p>`,
    },
    {
      title: "Your moves",
      body: `
        <ol class="tut-moves">
          <li><span><b>Inspect</b> <kbd>1</kbd><span class="how">${COSTS.inspect} AP per source. Shows what a source is doing. It never says whether that is allowed: you judge it against the policy (<span class="tut-pill">Fits policy</span> or <span class="tut-pill">Breaks policy</span>, free).</span></span></li>
          <li><span><b>Gateway rule</b> <kbd>2</kbd><span class="how">${COSTS.rule} AP. ALLOW or DENY by source and service, for requests entering from outside.</span></span></li>
          <li><span><b>Segment</b> <kbd>3</kbd><span class="how">${COSTS.segment} AP, from round 2. Draw a boundary inside the network and list what may cross it.</span></span></li>
          <li><span><b>Backup route</b> <kbd>4</kbd><span class="how">From round 3. Carries traffic around a failed link. Hover an option to preview it on the board.</span></span></li>
          <li><span><b>Launch wave</b> <kbd>L</kbd><span class="how">Runs the round's traffic against your plan. You cannot change the plan while a wave runs.</span></span></li>
        </ol>
        <p class="tut-muted">Changing or removing something you built costs ${COSTS.revise} AP. <kbd>Esc</kbd> returns the panel to the overview. <kbd>?</kbd> reopens this guide.</p>`,
    },
    {
      title: "Two places traffic is checked",
      body: `
        <p><strong>The Gateway</strong> checks requests that enter from outside, in a fixed order:</p>
        <ol class="tut-moves">
          <li><span><b>DENY rules first.</b> If one matches, the request is denied.</span></li>
          <li><span><b>Then ALLOW rules.</b> If one matches, it goes through.</span></li>
          <li><span><b>Otherwise, denied.</b></span></li>
        </ol>
        <p><strong>A segment gate</strong> checks requests that cross into the segment, wherever they started. A request passes only if it is on the crossing list.</p>
        <p>A made-up example, not from the game:</p>
        <div class="tut-ex">
          <div class="row"><span class="tag sensor">Segment around the Lab</span><span class="tag ok">May cross: Research PC → Lab notebook</span></div>
          <div class="row"><span>Research PC → Lab notebook</span><span class="arrow">→</span><span class="tag ok">crosses</span><span class="then">It is on the list.</span></div>
          <div class="row"><span>Lobby printer → Lab file share</span><span class="arrow">→</span><span class="tag hot">stopped at the gate</span><span class="then">Not on the list.</span></div>
        </div>
        <p class="tut-note">${img("overclock")}<span>A control only acts on traffic that passes through it. On the board, a shield marked <em>GATE</em> shows where a link enters the segment.</span></p>`,
    },
    {
      title: "How you are scored",
      body: `
        <div class="tut-score">
          <div><b>Service <small>40%</small></b>Approved requests delivered.</div>
          <div><b>Security <small>40%</small></b>Prohibited requests kept out of Finance.</div>
          <div><b>Efficiency <small>20%</small></b>Spending only the AP a lean plan needs.</div>
        </div>
        <p>A wave succeeds when no prohibited request reaches Finance and at least ${pct(MIN_LEGIT_RATIO)} of approved requests are delivered. Otherwise it is a <strong>setback</strong>: you get ${REPAIR_GRANT} AP to repair and replay the round, up to ${MAX_ATTEMPTS} attempts.</p>
        <p><strong>Every wave counts.</strong> A request that got through before a retry still got through, so replaying a round does not erase it.</p>
        <p class="tut-muted">Your judgments and the two reasoning checkpoints are recorded as learning evidence. They do not change the game score.</p>
        ${options.again ? `<p class="tut-note">${img("source")}<span>New run: the traffic order, the outside address and the services under attack can differ from last time.</span></p>` : ""}
        <div class="tut-settings">
          <label class="tut-check"><input type="checkbox" id="opt-sound" ${current.sound ? "checked" : ""} /> Sound</label>
          <label class="tut-check"><input type="checkbox" id="opt-fast" ${current.fast ? "checked" : ""} /> Faster waves (2×)</label>
          <label class="tut-check"><input type="checkbox" id="opt-reducedMotion" ${current.reducedMotion ? "checked" : ""} /> Reduced motion</label>
        </div>`,
    },
  ];
}

let stopDebrief: (() => void) | null = null;
let runs = 0;

function show(screen: Screen): void {
  for (const id of ["course", "game", "debrief", "mission"]) $(`#${id}`).hidden = id !== screen;
  if (screen !== "debrief") {
    stopDebrief?.();
    stopDebrief = null;
  }
  window.scrollTo(0, 0);
  $(`#${screen}`).querySelector<HTMLElement>("h1, [tabindex='-1']")?.focus();
}

const host = createHost((target: NavigationTarget) => {
  if (target === "study") renderCourse();
  else renderMission();
});

function toResult(summary: RunSummary): PracticeResult {
  const { state } = summary;
  const flows = buildFlows(state.variant);
  const judgments: PracticeResult["learningEvidence"]["judgments"] = {};
  for (const id of Object.keys(state.assessments) as FlowId[]) {
    const verdict = state.assessments[id]!;
    judgments[id] = { verdict, correct: (verdict === "permitted") === flows[id].permitted };
  }
  return {
    activityId: ACTIVITY_ID,
    completed: true,
    completedAt: new Date().toISOString(),
    durationSeconds: Math.round((Date.now() - summary.startedAt) / 1000),
    seed: state.seed,
    score: calculateScore(state),
    setbacks: state.setbacks,
    learningEvidence: { checkpoints: summary.checkpoints, finalChallenge: null, judgments },
    decisions: state.attempts.flatMap((attempt) => [
      ...attempt.commands.filter((command) => command.type !== "assess" && command.type !== "inspect").map((command) => `Round ${attempt.round + 1}, wave ${attempt.attempt + 1}: ${describeCommand(command, state)}`),
      `Round ${attempt.round + 1}, wave ${attempt.attempt + 1}: ${attempt.outcome} (${attempt.headline})`,
    ]),
  };
}

const game = new GameController(
  settings,
  host,
  (summary) => {
    game.stop();
    host.complete(toResult(summary));
    show("debrief");
    stopDebrief = renderDebrief(summary, settings, host, { retry: () => startPractice() });
    $("#debrief-title").focus();
  },
  () => renderCourse(),
  () => openBriefing(),
  () => openHelp(),
);

const KICKER = `${SCENARIO_TITLE} · How to play`;
let briefings = 0;

// The walkthrough before a run. The first one on a page load starts at page 1; later runs open on
// the last page, one click from the board.
function openBriefing(): void {
  const again = briefings > 0;
  briefings += 1;
  const pages = tutorialPages({ again, settings });
  showTutorial({
    kicker: KICKER,
    pages,
    startAt: again ? pages.length - 1 : 0,
    startLabel: again ? "Start again" : "Start round 1",
    onStart: () => game.begin(),
    onLastPage: bindSettings,
  });
}

function openHelp(): void {
  if ($("#game").hidden) return;
  showTutorial({ kicker: KICKER, pages: tutorialPages({ again: false, settings }), startLabel: "Back to the game", midGame: true, onStart: () => {}, onLastPage: bindSettings });
}

function bindSettings(root: HTMLElement): void {
  for (const key of ["sound", "fast", "reducedMotion"] as const) {
    root.querySelector<HTMLInputElement>(`#opt-${key}`)?.addEventListener("change", (event) => {
      settings[key] = (event.target as HTMLInputElement).checked;
      saveSettings(settings);
      game.applySettings(settings);
    });
  }
}

// The HUD is re-rendered, so the game re-attaches this button after each render.
const help = addHelpButton(openHelp, "#hud .hud-tools");
help.classList.remove("floating");
help.remove();
game.setHelpButton(help);

function startPractice(): void {
  runs += 1;
  if (runs > 1) host.record({ verb: "retried", object: ACTIVITY_ID });
  show("game");
  // A new seed each run varies the traffic order and the scenario variant.
  const seed = runs === 1 && !readLastResult() ? "first-run" : `run-${Date.now().toString(36)}`;
  game.start(seed);
}

function renderCourse(): void {
  game.stop();
  const last = readLastResult();
  $("#course").innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> NETWORK DEFENSE</div><span class="mock-flag" title="Draft content, to be reviewed with SMEs">DRAFT CONTENT</span></div>
    <div class="course-body">
      <div class="crumbs">Practice · about 5 minutes · version 2</div>
      <h1 id="course-title" tabindex="-1">${esc(SCENARIO_TITLE)}</h1>
      <div class="practice-card intro-card">
        <div class="practice-art"><canvas id="practice-art" aria-hidden="true"></canvas></div>
        <div class="practice-info">
          <span class="tag">Three rounds · scope, segment, recover</span>
          <p class="meta">${esc(SCENARIO_BRIEF)}</p>
          <ul class="objectives">${rounds.map((round) => `<li><strong>${esc(round.title)}.</strong> ${esc(round.objective)}</li>`).join("")}</ul>
          <button class="btn primary" id="start-practice">${last ? "Practice again" : "Start practice"} →</button>
          ${last ? `<div class="last-result">✓ Last run · game score ${pct(last.score.total)} · ${new Date(last.completedAt).toLocaleString()}</div>` : ""}
        </div>
      </div>
      <h2>Organization policy</h2>
      <ol class="policy intro-policy">${ORG_POLICY.map((line) => `<li>${esc(line)}</li>`).join("")}</ol>
      <p class="muted">${APPROVED_LISTS.map(esc).join(" · ")}</p>
      <p class="muted">The policy stays on screen during play. A short "How to play" opens when you start. All organizations and addresses are fictional.</p>
    </div>`;
  $("#start-practice").addEventListener("click", startPractice);
  show("course");
  drawPreview();
}

function drawPreview(): void {
  const canvas = $("#practice-art") as HTMLCanvasElement;
  const state = createGame("preview");
  state.segment = { boundary: "finance", allow: ["supplier", "clerk"] };
  void loadSprites().then(() => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    drawScene(canvas.getContext("2d")!, state, {
      width: rect.width, height: rect.height, dpr, time: 0, alpha: 0, reducedMotion: true,
      selectedNode: null, candidates: [], hoverCandidate: null, ghostBoundary: null, focusFlow: null,
      effects: [], linkBuiltAt: {}, segmentBuiltAt: null, shakeUntil: 0, compact: true,
    });
  });
}

function renderMission(): void {
  game.stop();
  $("#mission").innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> MISSIONS</div><span class="mock-flag">MOCK MISSION</span></div>
    <div class="course-body">
      <div class="crumbs">${esc(SCENARIO_TITLE)}</div>
      <h1 id="mission-title" tabindex="-1">Mission hand-off</h1>
      <p>In the real course this hands off to the live range mission. The practice host sends a navigate message with target <code>mission</code>.</p>
      <h2>What you practiced</h2>
      <ul class="objectives">${rounds.map((round) => `<li>${esc(round.objective)}</li>`).join("")}</ul>
      <button class="btn" id="back-study">← Back to the practice</button>
    </div>`;
  $("#back-study").addEventListener("click", renderCourse);
  show("mission");
}

renderCourse();
