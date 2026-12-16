import { dailyCircuit, circuitView, recordClear } from "./circuit";
import { scene } from "../ui/scene";
import "../style.css";
import "./style.css";
import { $, esc, loadSettings, pct, saveSettings, type Settings } from "../ui/dom";
import { setJuiceSound } from "../ui/juice";
import { showTutorial, type TutorialPage } from "../ui/tutorial";
import { QUICK_MAX_ATTEMPTS, QUICK_PUZZLES, puzzleForDay } from "./data/quick";
import { ACTIVITY_ID, COSTS, MAX_ATTEMPTS, MIN_LEGIT_RATIO, REPAIR_GRANT, SCENARIO_TITLE, VARIANTS, buildFlows, buildRounds } from "./data/scenario";
import { createHost, readLastResult, type NavigationTarget, type PracticeResult } from "./host";
import { drawScene, loadSprites } from "./render/renderer";
import { createGame } from "./sim/engine";
import { describeCommand } from "./sim/explain";
import { calculateScore } from "./sim/scoring";
import type { FlowId, QuickPuzzleId } from "./sim/types";
import { renderDebrief } from "./ui/debrief";
import { GameController, type RunSummary } from "./ui/game";

type Screen = "course" | "game" | "debrief" | "mission";

const settings = loadSettings();
saveSettings(settings);
setJuiceSound(settings.sound);

const rounds = buildRounds(VARIANTS[0]);
const img = (name: string): string => `<img src="./assets/${name}.png" alt="" width="28" height="28" />`;

// The full guide, behind the help button: the moves, the two places traffic is checked, and
// scoring plus settings. Play itself starts from one short screen (ui/game.ts).
function tutorialPages(options: { settings: Settings }): TutorialPage[] {
  const current = options.settings;
  return [
    {
      title: "Your moves",
      body: `
        ${scene("network")}
        <ol class="tut-moves">
          <li><span><b>Inspect</b> <kbd>1</kbd><span class="how">${COSTS.inspect} AP per source. Shows what a source is doing, never whether it is allowed: you judge it against the policy.</span></span></li>
          <li><span><b>Gateway rule</b> <kbd>2</kbd><span class="how">${COSTS.rule} AP. ALLOW or DENY by source and service, for requests entering from outside.</span></span></li>
          <li><span><b>Segment</b> <kbd>3</kbd><span class="how">${COSTS.segment} AP, from round 2. A boundary inside the network, and a list of what may cross it.</span></span></li>
          <li><span><b>Backup route</b> <kbd>4</kbd><span class="how">From round 3. Carries traffic around a failed link.</span></span></li>
          <li><span><b>Launch wave</b> <kbd>L</kbd><span class="how">Runs the round's traffic against your plan. Nothing moves until you launch.</span></span></li>
        </ol>
        <p class="tut-muted">Changing or removing something you built costs ${COSTS.revise} AP. <kbd>Esc</kbd> returns to the overview. A pulsing marker on the board shows where this round's problem is.</p>`,
    },
    {
      title: "Two places traffic is checked",
      body: `
        <p><strong>The Gateway</strong> checks requests that enter from outside: DENY rules first, then ALLOW rules, otherwise denied.</p>
        <p><strong>A segment gate</strong> checks requests that cross into the segment, wherever they started. A request passes only if it is on the crossing list.</p>
        <div class="tut-ex">
          <div class="row"><span class="tag sensor">Segment around the Lab</span><span class="tag ok">May cross: Research PC → Lab notebook</span></div>
          <div class="row"><span>Research PC → Lab notebook</span><span class="arrow">→</span><span class="tag ok">crosses</span></div>
          <div class="row"><span>Lobby printer → Lab file share</span><span class="arrow">→</span><span class="tag hot">stopped at the gate</span></div>
        </div>
        <p class="tut-note">${img("overclock")}<span>A control only acts on traffic that passes through it. (The example above is made up, not from the game.)</span></p>`,
    },
    {
      title: "How you are scored",
      body: `
        <div class="tut-score">
          <div><b>Service <small>40%</small></b>Approved requests delivered.</div>
          <div><b>Security <small>40%</small></b>Prohibited requests kept out of Finance.</div>
          <div><b>Efficiency <small>20%</small></b>Spending only the AP a lean plan needs.</div>
        </div>
        <p>A wave succeeds when nothing prohibited reaches Finance and at least ${pct(MIN_LEGIT_RATIO)} of approved requests arrive. Otherwise it is a <strong>setback</strong>: you get ${REPAIR_GRANT} AP to repair and replay, up to ${MAX_ATTEMPTS} attempts (${QUICK_MAX_ATTEMPTS} in a quick round).</p>
        <p><strong>Every wave counts</strong>, including ones you replay. Judgments and reasoning checkpoints are recorded separately and never change the score.</p>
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
    mode: state.quick ? "quick" : "full",
    puzzle: state.quick,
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
    host.complete(toResult(summary));
    // A quick round ends on its own result card; only the full scenario has a debrief.
    if (summary.state.quick) {
      const state = summary.state;
      game.circuit = circuitView(state.attempts.at(-1)?.outcome === "success"
        ? recordClear(todayKey(), summary.state.quick, calculateScore(state).total)
        : dailyCircuit(todayKey()));
      return;
    }
    game.stop();
    show("debrief");
    stopDebrief = renderDebrief(summary, settings, host, { retry: () => startPractice(null) });
    $("#debrief-title").focus();
  },
  () => renderCourse(),
  () => openHelp(),
  (choice) => startPractice(choice === "full" ? null : choice === "retry" ? lastQuick : nextQuick()),
);

const KICKER = `${SCENARIO_TITLE} · How to play`;

function openHelp(): void {
  if ($("#game").hidden) return;
  showTutorial({ kicker: KICKER, pages: tutorialPages({ settings }), startLabel: "Back to the game", midGame: true, onStart: () => {}, onLastPage: bindSettings });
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

// Local date as YYYY-MM-DD: everyone gets the same quick round on the same day.
function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

let lastQuick: QuickPuzzleId | null = null;

// "Another quick round": the next puzzle in the list after the one just played.
function nextQuick(): QuickPuzzleId {
  const index = QUICK_PUZZLES.findIndex((puzzle) => puzzle.id === lastQuick);
  const scores = dailyCircuit(todayKey());
  const following = [...QUICK_PUZZLES.slice(index + 1), ...QUICK_PUZZLES.slice(0,index)];
  return (following.find(p => scores[p.id] === undefined) ?? following[0]).id;
}

function startPractice(quick: QuickPuzzleId | null): void {
  runs += 1;
  if (runs > 1) host.record({ verb: "retried", object: ACTIVITY_ID });
  show("game");
  // A new seed each run varies the traffic order and the scenario variant.
  const seed = quick ? `daily-${todayKey()}-${quick}` : runs === 1 && !readLastResult() ? "first-run" : `run-${Date.now().toString(36)}`;
  try {
    game.start(seed, quick);
    if (quick) lastQuick = quick;
  } catch (error) {
    // The quick round could not be built: go back and say so, rather than show a dead board.
    console.warn(error);
    renderCourse("That quick round is not available right now. The full scenario is.");
  }
}

// The way in: two choices and nothing else to read.
function renderCourse(notice = ""): void {
  game.stop();
  const last = readLastResult();
  const today = puzzleForDay(todayKey());
  $("#course").innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> NETWORK DEFENSE</div><span class="mock-flag" title="Draft content, to be reviewed with SMEs">DRAFT CONTENT</span></div>
    <div class="course-body start-body">
      <div class="crumbs">Practice · version 3</div>
      <h1 id="course-title" tabindex="-1">${esc(SCENARIO_TITLE)}</h1>
      <p class="start-lead">Keep approved work flowing. Stop what the policy forbids.</p>
      ${notice ? `<p class="err" role="alert">${esc(notice)}</p>` : ""}
      <div class="start-cards">
        <article class="start-card quick">
          ${scene("network")}
          <span class="tag">Quick round · about 90 seconds</span>
          <h2>${esc(today.title)}</h2>
          <p>One problem, one tool. Today's round.</p>
          <button class="btn primary" id="start-quick" data-start="quick" data-quick="${today.id}">Play quick round →</button>
          <div class="pick" role="group" aria-label="Or pick a quick round">
            ${QUICK_PUZZLES.map((puzzle) => `<button class="btn small" data-quick="${puzzle.id}" ${puzzle.id === today.id ? 'aria-current="true"' : ""}>${esc(puzzle.title)}</button>`).join("")}
          </div>
        </article>
        <article class="start-card full">
          <div class="practice-art"><canvas id="practice-art" aria-hidden="true"></canvas></div>
          <span class="tag">Full scenario · about 5 minutes</span>
          <h2>Three rounds</h2>
          <p>${rounds.map((round) => esc(round.title)).join(" · ")}, then a debrief.</p>
          <button class="btn primary" id="start-practice" data-start="full">${last ? "Play again" : "Play full scenario"} →</button>
          ${last?.mode === "full" ? `<div class="last-result">✓ Last run · ${pct(last.score.total)}</div>` : ""}
        </article>
      </div>
      ${circuitView(dailyCircuit(todayKey()))}
      <p class="muted">All organizations and addresses are fictional.</p>
    </div>`;
  $("#start-practice").addEventListener("click", () => startPractice(null));
  $("#course")
    .querySelectorAll<HTMLElement>("[data-quick]")
    .forEach((button) => button.addEventListener("click", () => startPractice(button.dataset.quick as QuickPuzzleId)));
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
  $("#back-study").addEventListener("click", () => renderCourse());
  show("mission");
}

renderCourse();
