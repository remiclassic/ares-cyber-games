import { effect, setSoundEnabled } from "../../ui/audio";
import { FramePacer } from "../../ui/framePacer";
import "../../ui/flight.css";
import { $, announce, closeModal, esc, isModalOpen, pct, saveSettings, showModal, type Settings } from "../../ui/dom";
import { afterMotion, burst, confetti, countUp, floatText, retrigger, setJuiceSound, sfx, shake } from "../../ui/juice";
import { isTutorialOpen, renderNextStep, type NextStep } from "../../ui/tutorial";
import { createRng, shuffle } from "../../sim/rng";
import {
  ACTION_LABELS,
  ACTIVITY_ID,
  APPROVED_LISTS,
  BOUNDARIES,
  CHECKPOINTS,
  COSTS,
  MAX_ATTEMPTS,
  NODE_BY_ID,
  NODES,
  ORG_POLICY,
  POLICY_LINES_FOR,
  REPAIR_GRANT,
  TICKS_PER_SECOND,
  evidenceChips,
  serviceLabel,
} from "../data/scenario";
import { QUICK_MAX_ATTEMPTS, QUICK_PUZZLES } from "../data/quick";
import type { AresHost } from "../host";
import { candidateAnchor, computeLayout, drawScene, gridToScreen, linkMidpoint, loadSprites, nodeHealth, nodeScreen, tokenGrid, type Effect, type Insets, type View } from "../render/renderer";
import { advance, apply, commandCost, createGame, createQuickGame, currentRound, findPath, flowsFor, knownFlows, lastAttempt, nextAfterResult, roundFlows, roundsFor, step } from "../sim/engine";
import { describeCommand, describeCrossing, describeRule } from "../sim/explain";
import { crossesGateway, ruleMatches } from "../sim/policy";
import { calculateScore } from "../sim/scoring";
import type { ActionKind, Assessment, BoundaryId, Command, FlowDef, FlowId, GameState, NodeId, QuickPuzzleId, RuleDraft, ServiceId, TokenState } from "../sim/types";

type PanelMode =
  | { kind: "overview" }
  | { kind: "inspect" }
  | { kind: "evidence"; flow: FlowId }
  | { kind: "rule"; draft: RuleDraft; ruleId?: string }
  | { kind: "segment"; boundary: BoundaryId | null; allow: FlowId[] }
  | { kind: "route" }
  | { kind: "node"; id: NodeId };

export type RunSummary = Readonly<{
  state: GameState;
  checkpoints: Record<string, { answer: string; correct: boolean }>;
  startedAt: number;
}>;

const CARD_ART: Record<ActionKind, string> = { inspect: "latency-trap", rule: "firewall", segment: "overclock", route: "relay" };
const CARD_KEY: Record<ActionKind, string> = { inspect: "1", rule: "2", segment: "3", route: "4" };
const CARD_DESC: Record<ActionKind, string> = {
  inspect: "Reveals evidence",
  rule: "Checks what enters from outside",
  segment: "A boundary inside the network",
  route: "Carries traffic around a failure",
};
// One line said when a tool first appears.
const CARD_REVEAL: Record<ActionKind, string> = {
  inspect: "",
  rule: "",
  segment: "New tool: Segment. Draw a boundary and list what may cross.",
  route: "New tool: Backup route. Carry traffic around the failed link.",
};
const SVG = {
  waves: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9c2.5-3 5.5-3 8 0s5.5 3 8 0"/><path d="M4 15c2.5-3 5.5-3 8 0s5.5 3 8 0"/></svg>`,
  shield: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/></svg>`,
};

export class GameController {
  state!: GameState;
  private panel: PanelMode = { kind: "overview" };
  private hoverCandidate: string | null = null;
  private hoverBoundary: BoundaryId | null = null;
  private trace: {path:NodeId[]; count:number; misses:number; feedback:string} | null=null;
  private focusFlow: FlowId | null = null;
  private checkpoints: Record<string, { answer: string; correct: boolean }> = {};
  private startedAt = 0;
  private acc = 0;
  private last = 0;
  private readonly pace = new FramePacer();
  private lastHud = 0;
  private slowFrames = 0;
  private raf = 0;
  private readonly animate = (now: number) => this.loop(now);
  private running = false;
  private canvas = $("#board") as HTMLCanvasElement;
  private ctx = this.canvas.getContext("2d")!;
  private size = { width: 0, height: 0, dpr: 1 };
  private lastPhase = "";
  // The sub-scores open on hover or focus; a tap toggles them and they stay open across re-renders.
  private scoreOpen = false;
  // Round whose new tool has already been revealed, so the reveal plays once.
  private revealedRound = -1;
  private effects: Effect[] = [];
  private linkBuiltAt: Record<string, number> = {};
  private segmentBuiltAt: number | null = null;
  private shakeUntil = 0;
  private seen = new Map<number, TokenState>();
  private shownAp = 0;
  private lastClick: HTMLElement | null = null;
  // True for the one render right after an inspection, so the evidence lines animate in once.
  private freshEvidence = false;

  constructor(
    private settings: Settings,
    private host: AresHost,
    private onFinish: (summary: RunSummary) => void,
    private onExit: () => void,
    private onHelp: () => void,
    // After a quick round: another one, or the full scenario.
    private onQuickNext: (choice: "again" | "full" | "retry") => void,
  ) {
    void loadSprites().then(() => this.pace.reset());
    setSoundEnabled(settings.sound);
    setJuiceSound(settings.sound);
    new ResizeObserver(() => this.resize()).observe($("#board-wrap"));
    const panel = $("#panel");
    panel.addEventListener("click", (event) => this.onPanelClick(event));
    panel.addEventListener("change", (event) => this.onPanelChange(event));
    for (const type of ["mouseover", "focusin"] as const) panel.addEventListener(type, (event) => this.onPanelHover(event));
    for (const type of ["mouseleave", "focusout"] as const) panel.addEventListener(type, () => this.clearHover());
    $("#dock").addEventListener("click", (event) => this.onDockClick(event));
    $("#hud").addEventListener("click", (event) => this.onHudClick(event));
    const overlay = $("#board-overlay");
    overlay.addEventListener("click", (event) => this.onOverlayClick(event));
    for (const type of ["mouseover", "focusin"] as const) {
      overlay.addEventListener(type, (event) => {
        this.pace.reset();
        this.hoverCandidate = (event.target as HTMLElement).closest<HTMLElement>("[data-candidate]")?.dataset.candidate ?? null;
      });
    }
    document.addEventListener("keydown", (event) => this.onKey(event));
  }

  // Starts the full scenario, or one quick round when `quick` names a puzzle. Throws if the quick
  // round cannot be built, before anything on screen has changed.
  start(seed: string, quick: QuickPuzzleId | null = null): void {
    this.trace=null;
    this.state = quick ? createQuickGame(seed, quick) : createGame(seed);
    this.scoreOpen = false;
    this.revealedRound = this.state.round;
    this.panel = { kind: "overview" };
    this.checkpoints = {};
    this.startedAt = Date.now();
    this.focusFlow = null;
    this.effects = [];
    this.linkBuiltAt = {};
    this.segmentBuiltAt = null;
    this.seen.clear();
    this.shownAp = this.state.ap;
    this.lastPhase = this.state.phase;
    this.host.started(seed, { mode: quick ? "quick" : "full", puzzle: quick });
    this.refresh();
    this.resize();
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.animate);
    }
    this.begin();
  }

  circuit = "";

  private get quickPuzzle() {
    return QUICK_PUZZLES.find((puzzle) => puzzle.id === this.state.quick) ?? null;
  }

  private get maxAttempts(): number {
    return this.state.quick ? QUICK_MAX_ATTEMPTS : MAX_ATTEMPTS;
  }

  begin(): void {
    const def = currentRound(this.state);
    sfx("whoosh");
    announce(`${this.state.quick ? "Quick round" : "Round 1"}, ${def.title}. ${def.situation} ${def.objective}`);
    this.refresh();
    // No scrolling: on a phone the panel sits below the board, and the round starts at the top.
    $("#panel").querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    this.pace.reset();
    setSoundEnabled(settings.sound);
    setJuiceSound(settings.sound);
  }

  // ---------------------------------------------------------------- loop
  private loop(now: number): void {
    if (!this.running) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // Skip the full-canvas blur while the browser is struggling to present frames.
    this.slowFrames = Math.max(0, Math.min(45, this.slowFrames + (dt > .045 ? 5 : -1)));
    const s = this.state;
    if (s.phase === "running" && !isModalOpen() && !isTutorialOpen()) {
      this.acc += dt * (this.settings.fast ? 2 : 1);
      const stepDuration = 1 / TICKS_PER_SECOND;
      while (this.acc >= stepDuration && s.phase === "running") {
        this.acc -= stepDuration;
        step(s);
        this.react(now);
      }
      if (s.phase !== "running") this.acc = 0;
    }
    if (this.effects.length) this.effects = this.effects.filter(effect => now - effect.t0 < 1000);
    // Simulation advances independently. Spend the full frame budget on live waves.
    const active = s.phase === "running" || this.effects.length > 0;
    if (this.pace.ready(now, active ? 60 : this.settings.reducedMotion ? 2 : 24)) this.draw(now);
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.onPhaseChange();
    } else if (s.phase === "running" && now - this.lastHud >= 150) {
      this.lastHud = now;
      this.renderHud();
    }
    this.raf = requestAnimationFrame(this.animate);
  }

  // Turns what the last tick resolved into effects and one sound.
  private react(now: number): void {
    type Cue = "breach" | "shield" | "deliver" | "drop";
    const rank: Record<Cue, number> = { breach: 4, shield: 3, drop: 2, deliver: 1 };
    const cue: { name: Cue | null } = { name: null };
    const want = (name: Cue) => {
      if (!cue.name || rank[name] > rank[cue.name]) cue.name = name;
    };
    for (const token of this.state.tokens) {
      if (this.seen.get(token.id) === token.state) continue;
      this.seen.set(token.id, token.state);
      if (token.state === "moving") continue;
      const at = tokenGrid(this.state, token);
      if (token.state === "delivered") {
        this.effects.push({ kind: token.permitted ? "deliver" : "breach", x: at.x, y: at.y, t0: now });
        if (!token.permitted) {
          this.shakeUntil = now + 380;
          want("breach");
        } else want("deliver");
      } else if (token.state === "blocked") {
        this.effects.push({ kind: "shield", x: at.x, y: at.y, t0: now });
        want("shield");
      } else {
        this.effects.push({ kind: "lost", x: at.x, y: at.y, t0: now });
        want("drop");
      }
    }
    if (cue.name) sfx(cue.name);
  }

  private view(now: number): View {
    const { width, height, dpr } = this.size;
    const def = currentRound(this.state);
    const editingSegment = this.panel.kind === "segment";
    return {
      width,
      height,
      dpr,
      time: now,
      alpha: this.acc * TICKS_PER_SECOND,
      reducedMotion: this.settings.reducedMotion,
      selectedNode: this.panel.kind === "node" ? this.panel.id : null,
      candidates: this.panel.kind === "route" && this.state.phase === "planning" ? def.candidates : [],
      hoverCandidate: this.hoverCandidate,
      ghostBoundary: editingSegment ? (this.hoverBoundary ?? (this.panel as { boundary: BoundaryId | null }).boundary) : null,
      focusFlow: this.trace && this.trace.count<this.trace.path.length ? null : this.focusFlow,
      effects: this.effects,
      linkBuiltAt: this.linkBuiltAt,
      segmentBuiltAt: this.segmentBuiltAt,
      shakeUntil: this.shakeUntil,
      insets: this.boardInsets(),
      skipBloom: this.slowFrames >= 20,
    };
  }

  private draw(now: number): void {
    if (!this.size.width) return;
    drawScene(this.ctx, this.state, this.view(now));
  }

  // Space the floating HUD, panel and action cards leave for the board.
  private boardInsets(): Insets {
    const panel = $("#panel");
    if (getComputedStyle(panel).position !== "absolute") return { top: 0, right: 0, bottom: 0, left: 0 };
    const wrap = $("#board-wrap").getBoundingClientRect();
    const stack = $("#top-stack").getBoundingClientRect();
    const dock = $("#dock").getBoundingClientRect();
    const side = panel.getBoundingClientRect();
    return { top: stack.bottom - wrap.top + 6, right: wrap.right - side.left + 6, bottom: wrap.bottom - dock.top + 4, left: 12 };
  }

  private resize(): void {
    const rect = $("#board-wrap").getBoundingClientRect();
    this.pace.reset();
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2_600_000 / Math.max(1, rect.width * rect.height)));
    this.size = { width: rect.width, height: rect.height, dpr };
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    if (this.state) this.renderOverlay();
  }

  // ---------------------------------------------------------------- phase flow
  private onPhaseChange(): void {
    const s = this.state;
    if (s.phase === "roundEnd") {
      this.panel = { kind: "overview" };
      this.refresh();
      // Let the last impact effects play before the result covers the board.
      afterMotion(650, () => this.showRoundResult());
    } else this.refresh();
  }

  private showRoundResult(): void {
    const s = this.state;
    const record = lastAttempt(s);
    if (!record || s.phase !== "roundEnd") return;
    const def = currentRound(s);
    const next = nextAfterResult(s);
    const success = record.outcome === "success";
    const puzzle = this.quickPuzzle;
    const quickEnd = !!puzzle && next === "complete";
    const round = s.round;
    const attempt = s.attempt;
    const clean = s.setbacks === 0;
    // Icons and counts per source; the words are in the Details table.
    const tally = roundFlows(s)
      .map((flow) => {
        const st = record.stats[flow.id];
        const stopped = st.atGateway + st.atSegment;
        const parts = [
          st.delivered ? `<span class="t-in" title="Reached Finance"><i aria-hidden="true">✓</i>${st.delivered}<small> delivered</small></span>` : "",
          stopped ? `<span class="t-stop" title="Stopped"><i aria-hidden="true">■</i>${stopped}<small> stopped</small></span>` : "",
          st.failed ? `<span class="t-lost" title="Lost: no route"><i aria-hidden="true">✕</i>${st.failed}<small> lost</small></span>` : "",
        ].join("");
        return `<li>${this.glyph(s.assessments[flow.id])}<span class="t-name">${esc(flow.label)}</span><span class="t-counts">${parts}</span></li>`;
      })
      .join("");
    const rows = roundFlows(s)
      .map((flow) => {
        const st = record.stats[flow.id];
        return `<tr><td>${esc(flow.label)}</td><td>${st.delivered}</td><td>${st.atGateway}</td><td>${st.atSegment}</td><td>${st.failed}</td></tr>`;
      })
      .join("");
    const attemptsLeft = this.maxAttempts - 1 - attempt;
    // A quick round ends here: record it before the card shows, so closing the tab loses nothing.
    if (quickEnd) {
      advance(s);
      this.seen.clear();
      this.lastPhase = s.phase;
      this.finish();
    }
    const score = calculateScore(s);
    const more = record.explanations.slice(1);
    const details = `
      <details class="result-details">
        <summary>Details</summary>
        ${more.length ? `<ul class="explain">${more.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
        <table class="stat-table">
          <thead><tr><th>Traffic</th><th>Delivered</th><th>Denied at Gateway</th><th>Stopped at segment</th><th>Lost</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <p class="muted">Score so far: Service ${pct(score.service)} · Security ${pct(score.security)} · Efficiency ${pct(score.efficiency)}. Every wave counts.</p>
      </details>`;
    const retryNote = !success && next === "retry" ? `<p class="hint">+${REPAIR_GRANT} AP to repair.${attemptsLeft === 1 ? " One more try after this." : ""}</p>` : "";
    const lastNote = !success && next !== "retry" && !quickEnd ? `<p class="hint">Last attempt for this round. The debrief shows what would have worked.</p>` : "";
    const takeaway = quickEnd ? `<div class="card takeaway juice-rise"><span class="score-figure">${pct(score.total)}</span><p><strong>Take away:</strong> ${esc(puzzle!.takeaway || def.reference)}</p></div>` : "";
    showModal({
      kicker: `${puzzle ? "Quick round" : `Round ${round + 1}`}: ${def.title}${attempt ? ` · attempt ${attempt + 1}` : ""}`,
      title: record.headline,
      body: `
        <span class="outcome ${success ? "success" : "setback"}" id="result-chip">${success ? "✓ Success" : "⚠ Setback"}</span>
        <p class="result-why">${esc(record.explanations[0] ?? "")}</p>
        <ul class="tally" aria-label="What happened to each source">${tally}</ul>
        ${takeaway}${quickEnd ? this.circuit : ""}${retryNote}${lastNote}${details}`,
      actions: quickEnd
        ? [
            { label: "Retry this round", onClick: () => this.onQuickNext("retry") },
            { label: "Another quick round", onClick: () => this.onQuickNext("again") },
            { label: "Play the full scenario", primary: true, onClick: () => this.onQuickNext("full") },
          ]
        : [{ label: next === "retry" ? "Adjust and run again" : "Continue", primary: true, onClick: () => this.afterResult() }],
      onMount: (root) => {
        const chip = root.querySelector("#result-chip")!;
        if (success) {
          sfx(attempt === 0 ? "great" : "good");
          afterMotion(120, () => burst(chip, { tone: "good", count: 20, spread: 110 }));
          if (next === "complete" && clean) afterMotion(300, () => confetti("gold"));
        } else {
          sfx("partial");
          shake(root.querySelector(".modal")!, 5);
        }
      },
    });
    announce(`${record.headline}. ${success ? "Success." : "Setback."} ${record.explanations[0] ?? ""}`);
  }

  private afterResult(): void {
    const s = this.state;
    const next = nextAfterResult(s);
    const def = currentRound(s);
    advance(s);
    this.seen.clear();
    this.lastPhase = s.phase;
    const proceed = (): void => {
      if (next === "complete") this.finish();
      else if (next === "nextRound") this.showRoundIntro();
      else {
        this.host.record({ verb: "retried", object: `round:${def.id}`, result: { attempt: s.attempt + 1 } });
        this.refresh();
        announce(`Attempt ${s.attempt + 1}. You have ${s.ap} action points. Change what let the request through, then launch again.`);
      }
    };
    this.refresh();
    // Checkpoints belong to the full scenario; a quick round stays quick.
    if (next !== "retry" && def.checkpoint && !s.quick) this.showCheckpoint(def.checkpoint, proceed);
    else proceed();
  }

  private showRoundIntro(): void {
    const s = this.state;
    const def = currentRound(s);
    this.refresh();
    showModal({
      kicker: `Round ${s.round + 1} · +${def.apGrant} AP`,
      title: def.title,
      body: `<p>${esc(def.situation)}</p>${def.unlockNote ? `<p class="new-tool juice-rise"><strong>New tool: ${esc(ACTION_LABELS[def.focus])}.</strong></p>` : ""}`,
      actions: [{ label: "Plan this round", primary: true, onClick: () => undefined }],
      onClose: () => {
        if (def.failLink) {
          // The failed link sparks on the board; a short jolt marks the moment.
          sfx("zap");
          this.shakeUntil = performance.now() + 380;
        } else sfx("whoosh");
        this.refresh();
        $("#panel").querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
      },
    });
    announce(`Round ${s.round + 1}, ${def.title}. ${def.situation}`);
  }

  // Reasoning checkpoint: learning evidence only, never part of the game score.
  private showCheckpoint(id: string, then: () => void): void {
    const checkpoint = CHECKPOINTS[id];
    const options = this.shuffled(checkpoint.options, `checkpoint:${id}`);
    let answered = false;
    showModal({
      kicker: "Reasoning checkpoint · not scored",
      title: checkpoint.prompt,
      body: `
        <div class="choice-row" id="checkpoint-options">${options.map((option) => `<button class="btn" data-option="${option.id}">${esc(option.text)}</button>`).join("")}</div>
        <div id="checkpoint-feedback" class="checkpoint-feedback" aria-live="polite"></div>`,
      actions: [],
      onMount: (root) => {
        root.querySelector("#checkpoint-options")!.addEventListener("click", (event) => {
          const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-option]");
          if (!button || answered) return;
          answered = true;
          const option = checkpoint.options.find((entry) => entry.id === button.dataset.option)!;
          this.checkpoints[id] = { answer: option.id, correct: option.correct };
          this.host.record({ verb: "answered", object: `checkpoint:${id}`, result: { answer: option.id, correct: option.correct } });
          root.querySelectorAll<HTMLButtonElement>("[data-option]").forEach((entry) => {
            const def = checkpoint.options.find((o) => o.id === entry.dataset.option)!;
            entry.disabled = true;
            entry.classList.toggle("is-correct", def.correct);
            entry.classList.toggle("is-chosen", entry === button);
            if (def.correct) entry.insertAdjacentHTML("afterbegin", `<span aria-hidden="true">✓ </span><span class="sr-only">Correct answer: </span>`);
          });
          sfx(option.correct ? "good" : "partial");
          if (option.correct) burst(button, { tone: "good", count: 12, spread: 70 });
          else shake(button, 4);
          const feedback = root.querySelector("#checkpoint-feedback")!;
          feedback.innerHTML = `<p class="juice-rise ${option.correct ? "good" : "off"}"><strong>${option.correct ? "That's it." : "Not quite."}</strong> ${esc(option.feedback)}</p><div class="actions"><button class="btn primary" id="checkpoint-next">Continue</button></div>`;
          const nextButton = root.querySelector<HTMLButtonElement>("#checkpoint-next")!;
          nextButton.addEventListener("click", () => {
            closeModal();
            then();
          });
          nextButton.focus();
        });
        root.querySelector<HTMLElement>("[data-option]")?.focus();
      },
    });
  }

  private finish(): void {
    this.host.record({ verb: "completed", object: ACTIVITY_ID, result: { total: calculateScore(this.state).total } });
    this.onFinish({ state: this.state, checkpoints: this.checkpoints, startedAt: this.startedAt });
  }

  // ---------------------------------------------------------------- commands
  private run(command: Command): boolean {
    const s = this.state;
    const cost = commandCost(s, command);
    const before = { links: new Set(s.links.map((link) => link.id)), segment: s.segment?.boundary ?? null };
    const result = apply(s, command);
    if (!result.ok) {
      const error = $("#panel").querySelector<HTMLElement>(".err");
      if (error) {
        error.textContent = result.error;
        shake(error, 4);
      }
      sfx("bad");
      announce(result.error);
      return false;
    }
    const now = performance.now();
    for (const link of s.links) if (!before.links.has(link.id)) this.linkBuiltAt[link.id] = now;
    if (s.segment && s.segment.boundary !== before.segment) this.segmentBuiltAt = now;
    this.record(command);
    this.feedback(command, cost);
    return true;
  }

  private feedback(command: Command, cost: number): void {
    const sound = { inspect: "scan", assess: "pick", addRule: "build", editRule: "pick", removeRule: "drop", setSegment: "build", removeSegment: "drop", addRoute: "build", removeRoute: "drop", launch: "launch" } as const;
    sfx(sound[command.type]);
    if (cost > 0) {
      const from = this.lastClick && document.contains(this.lastClick) ? this.lastClick : $("#dock");
      const target = document.querySelector("#ap-value");
      floatText(from, `−${cost} AP`, { tone: "gold", to: target ?? undefined, onArrive: () => retrigger(document.querySelector("#ap-tile"), "juice-pop") });
    }
    if (command.type !== "launch") announce(`${describeCommand(command, this.state)}.${cost ? ` ${cost} action points spent, ${this.state.ap} left.` : ""}`);
  }

  private record(command: Command): void {
    const s = this.state;
    const object = `round:${currentRound(s).id}`;
    switch (command.type) {
      case "inspect":
        this.host.record({ verb: "inspected", object: `flow:${command.flow}` });
        break;
      case "assess": {
        const correct = (command.verdict === "permitted") === flowsFor(s)[command.flow].permitted;
        this.host.record({ verb: "assessed", object: `flow:${command.flow}`, result: { verdict: command.verdict, correct } });
        break;
      }
      case "launch":
        this.host.record({ verb: "launched", object, result: { attempt: s.attempt + 1 } });
        break;
      default:
        this.host.record({ verb: "configured", object, result: { change: describeCommand(command, s) } });
    }
  }

  private launch(): void {
    if (this.state.phase !== "planning" || isModalOpen()) return;
    this.lastClick = document.querySelector<HTMLElement>("[data-action='launch']");
    this.trace=null;
    this.panel = { kind: "overview" };
    this.clearHover();
    this.seen.clear();
    if (this.run({ type: "launch" })) announce("Wave launched. Watch where each request is delivered or stopped.");
    this.lastPhase = this.state.phase;
    this.refresh();
  }

  // ---------------------------------------------------------------- render
  refresh(): void {
    this.pace.reset();
    this.renderHud();
    this.renderDock();
    this.renderPanel();
    this.renderOverlay();
    this.renderBanner();
    this.renderLegend();
    this.renderNext();
  }

  private renderBanner(): void {
    const banner = $("#status-banner");
    const phase = this.state.phase;
    banner.className = `status-banner ${phase === "running" ? "running" : ""}`;
    // While planning, the Next bar already says what to do; the banner only speaks during a wave.
    banner.textContent = phase === "running" ? `Wave running${this.settings.fast ? " (2×)" : ""}` : "";
  }

  // Only the symbols that are on the board right now.
  private renderLegend(): void {
    const s = this.state;
    const flows = roundFlows(s);
    const verdicts = flows.map((flow) => s.assessments[flow.id]);
    const items = [
      verdicts.some((verdict) => verdict === undefined) ? `<span><i class="glyph amber" aria-hidden="true">?</i>Needs review</span>` : "",
      verdicts.includes("permitted") ? `<span><i class="glyph cyan" aria-hidden="true">✓</i>Fits policy</span>` : "",
      verdicts.includes("violates") ? `<span><i class="glyph red" aria-hidden="true">✕</i>Breaks policy</span>` : "",
      s.segment ? `<span><i class="glyph fence" aria-hidden="true"></i>Segment</span>` : "",
    ].join("");
    const legend = $("#legend");
    if (legend.dataset.html !== items) {
      legend.innerHTML = items;
      legend.dataset.html = items;
    }
    legend.hidden = items === "";
  }

  private renderHud(): void {
    const s = this.state;
    const def = currentRound(s);
    const score = calculateScore(s);
    const total = roundsFor(s).length;
    const wave = s.phase === "roundEnd" ? 1 : s.schedule.length ? s.tokens.filter((token) => token.state !== "moving").length / s.schedule.length : 0;
    const row = (label: string, value: number, tone: string) =>
      `<div class="integrity-row"><span>${label}</span><div class="meter ${tone}"><i style="width:${Math.round(value * 100)}%"></i></div><b>${pct(value)}</b></div>`;
    const where = s.quick ? "Quick round" : `Round ${s.round + 1}<small>/${total}</small>`;
    $("#hud").innerHTML = `
      <div class="hud-bar">
        <div class="hud-round">
          <div class="hud-title"><b>${where}</b><span>${esc(def.title)}${s.attempt ? ` · try ${s.attempt + 1}` : ""}</span></div>
          <div class="hud-obj">${esc(def.objective)}</div>
          <div class="meter gold wave" aria-hidden="true"><i style="width:${Math.round(wave * 100)}%"></i></div>
        </div>
        <div class="hud-ap" id="ap-tile" role="img" aria-label="Action points: ${s.ap}"><span class="coin" aria-hidden="true"></span><b id="ap-value" aria-hidden="true">${this.shownAp}</b><small aria-hidden="true">AP</small></div>
        <div class="hud-score ${this.scoreOpen ? "open" : ""}">
          <button class="hud-score-btn" data-hud="score" aria-expanded="${this.scoreOpen}" aria-controls="score-pop" aria-label="Score so far: ${pct(score.total)}. Show the three parts.">${SVG.shield}<b>${pct(score.total)}</b></button>
          <div class="score-pop" id="score-pop">
            ${row("Service", score.service, "green")}
            ${row("Security", score.security, "blue")}
            ${row("Efficiency", score.efficiency, "gold")}
            <div class="score-note">Setbacks: ${s.setbacks}</div>
          </div>
        </div>
        <div class="hud-tools">
          <button class="icon-btn" data-hud="help" aria-label="How to play" title="How to play">?</button>
          <button class="icon-btn" data-hud="settings" aria-label="Settings" title="Settings">⚙</button>
          <button class="icon-btn" data-hud="exit" aria-label="Exit practice" title="Exit">✕</button>
        </div>
      </div>`;
    if (this.shownAp !== s.ap) {
      countUp($("#ap-value"), this.shownAp, s.ap, 500);
      this.shownAp = s.ap;
    }
  }

  // The tool worth a look right now: Inspect while a source is unread, then the round's new tool.
  private suggested(): ActionKind | "launch" | null {
    const s = this.state;
    if (s.phase !== "planning") return null;
    if (s.pending.some((command) => command.type !== "inspect" && command.type !== "assess")) return "launch";
    if (roundFlows(s).some((flow) => !s.inspected.includes(flow.id))) return "inspect";
    return currentRound(s).focus;
  }

  // Only the tools this round has. A tool that is new this round arrives with a short reveal.
  private renderDock(): void {
    const s = this.state;
    const def = currentRound(s);
    const active = this.panel.kind;
    const suggested = this.suggested();
    const planning = s.phase === "planning";
    const isNew = (kind: ActionKind): boolean => def.focus === kind && s.round > 0 && s.attempt === 0 && !s.quick;
    const reveal = this.revealedRound !== s.round && planning && !isModalOpen();
    const price: Record<ActionKind, string> = { inspect: String(COSTS.inspect), rule: String(COSTS.rule), segment: String(COSTS.segment), route: "40–60" };
    const card = (kind: ActionKind) => {
      const pressed = (kind === "inspect" && (active === "inspect" || active === "evidence")) || active === kind;
      const fresh = isNew(kind);
      return `<button class="action-card ${suggested === kind ? "lit" : ""} ${fresh && reveal ? "reveal" : ""}" data-action="${kind}" ${planning ? "" : "disabled"} aria-pressed="${pressed}" aria-keyshortcuts="${CARD_KEY[kind]}" aria-label="${ACTION_LABELS[kind]}, ${price[kind]} action points. ${CARD_DESC[kind]}" title="${CARD_DESC[kind]}">
        ${fresh ? `<span class="new-tag" aria-hidden="true">NEW</span>` : ""}
        <span class="art" aria-hidden="true"><img src="./assets/${CARD_ART[kind]}.png" alt="" /></span>
        <span class="nm">${ACTION_LABELS[kind]}</span>
        <span class="price" aria-hidden="true"><span class="coin"></span>${price[kind]}<kbd>${CARD_KEY[kind]}</kbd></span>
      </button>`;
    };
    const launchLabel = s.phase === "planning" ? "▶ Launch wave" : s.phase === "running" ? "Wave running…" : "…";
    $("#dock").innerHTML = `
      ${(["inspect", "rule", "segment", "route"] as const).filter((kind) => def.actions.includes(kind)).map(card).join("")}
      <button class="btn primary launch ${suggested === "launch" ? "lit" : ""}" data-action="launch" aria-keyshortcuts="L" ${planning ? "" : "disabled"}>${launchLabel}<kbd>L</kbd></button>`;
    if (reveal) {
      this.revealedRound = s.round;
      if (isNew(def.focus)) {
        sfx("pop");
        announce(CARD_REVEAL[def.focus]);
      }
    }
  }

  private glyph(assessment: Assessment | undefined): string {
    if (assessment === "permitted") return `<i class="glyph cyan" role="img" aria-label="You judged: fits policy">✓</i>`;
    if (assessment === "violates") return `<i class="glyph red" role="img" aria-label="You judged: breaks policy">✕</i>`;
    return `<i class="glyph amber" role="img" aria-label="Needs review"></i>`;
  }

  private shuffled<T>(items: readonly T[], salt: string): T[] {
    return shuffle(createRng(`${this.state.seed}:${salt}`), [...items]);
  }

  private flowCard(flow: FlowDef): string {
    const s = this.state;
    const inspected = s.inspected.includes(flow.id);
    const inRound = roundFlows(s).some((entry) => entry.id === flow.id);
    const planning = s.phase === "planning";
    return `<div class="card flow ${this.focusFlow === flow.id ? "focus" : ""}" data-flow-card="${flow.id}">
      ${this.glyph(s.assessments[flow.id])}
      <div><div class="name">${esc(flow.label)}</div><div class="sub">${inspected ? `→ ${esc(flow.serviceLabel)}` : esc(flow.address)}</div></div>
      ${inspected ? `<button class="btn small" data-evidence="${flow.id}">Evidence</button>` : `<button class="btn small" data-inspect="${flow.id}" ${planning && inRound ? "" : "disabled"}>Inspect · ${COSTS.inspect}</button>`}
    </div>`;
  }

  private rulesList(): string {
    const s = this.state;
    const planning = s.phase === "planning";
    if (s.rules.length === 0) return `<p class="hint">No rules: outside requests are denied.</p>`;
    return s.rules
      .map(
        (rule) => `<div class="card rule" ${rule.note ? `title="${esc(rule.note)}"` : ""}><div><span class="act ${rule.action}">${rule.action.toUpperCase()}</span>${esc(describeRule(rule, s.variant).replace(/^(ALLOW|DENY) /, ""))}</div>
        <span class="rule-tools"><button class="btn small icon" data-edit-rule="${rule.id}" ${planning ? "" : "disabled"} aria-label="Edit rule, ${COSTS.revise} action points" title="Edit · ${COSTS.revise} AP">✎</button><button class="btn small icon danger" data-remove-rule="${rule.id}" ${planning ? "" : "disabled"} aria-label="Remove rule, ${COSTS.revise} action points" title="Remove · ${COSTS.revise} AP">✕</button></span></div>`,
      )
      .join("");
  }

  // The policy lines that bear on the given sources, with the whole policy one click away.
  private policyBlock(flows: readonly FlowDef[]): string {
    const lines = [...new Set(flows.flatMap((flow) => POLICY_LINES_FOR[flow.id]))].sort((a, b) => a - b);
    const all = lines.length >= ORG_POLICY.length;
    return `<h3>Policy</h3>
      <ul class="policy short">${lines.map((index) => `<li>${esc(ORG_POLICY[index])}</li>`).join("")}</ul>
      ${all ? "" : `<details class="more"><summary>Show full policy</summary><ol class="policy">${ORG_POLICY.map((line) => `<li>${esc(line)}</li>`).join("")}</ol><p class="hint">${APPROVED_LISTS.map(esc).join(" · ")}</p></details>`}`;
  }

  private segmentSummary(): string {
    const s = this.state;
    if (!s.segment) return "";
    const flows = flowsFor(s);
    const canEdit = s.phase === "planning" && currentRound(s).actions.includes("segment");
    return `<h3>Segment</h3><div class="card rule"><div><strong>${esc(BOUNDARIES[s.segment.boundary].label)}</strong><div class="sub muted">May cross: ${s.segment.allow.length ? s.segment.allow.map((id) => esc(flows[id].label)).join(", ") : "nothing"}</div></div>
          <span class="rule-tools"><button class="btn small icon" data-open="segment" ${canEdit ? "" : "disabled"} aria-label="Change segment, ${COSTS.revise} action points" title="Change · ${COSTS.revise} AP">✎</button></span></div>`;
  }

  private routesList(): string {
    const s = this.state;
    if (s.builtRoutes.length === 0) return "";
    const candidates = roundsFor(s).flatMap((round) => round.candidates);
    return `<h3>Backup routes</h3>${s.builtRoutes
      .map((id) => `<div class="card rule"><span>${esc(candidates.find((candidate) => candidate.id === id)?.label ?? id)}</span><span class="rule-tools"><button class="btn small icon danger" data-remove-route="${id}" ${s.phase === "planning" ? "" : "disabled"} aria-label="Remove route, ${COSTS.revise} action points" title="Remove · ${COSTS.revise} AP">✕</button></span></div>`)
      .join("")}`;
  }

  // What a draft rule would match among this round's traffic at the Gateway. Descriptive only.
  private ruleMatchesPreview(draft: RuleDraft): string {
    const seen = roundFlows(this.state).filter((flow) => crossesGateway(flow));
    const matches = seen.filter((flow) => ruleMatches(draft, flow));
    const list = matches.length ? `<ul>${matches.map((flow) => `<li>${esc(flow.label)} → ${this.state.inspected.includes(flow.id) ? esc(flow.serviceLabel) : "service not yet inspected"}</li>`).join("")}</ul>` : `<p>None of the traffic that passes the Gateway this round.</p>`;
    return `<div class="preview"><strong>Matches at the Gateway</strong>${list}</div>`;
  }

  private renderPanel(): void {
    const s = this.state;
    const def = currentRound(s);
    const mode = this.panel;
    const back = `<button class="btn small ghost back" data-open="overview">← Back to overview</button>`;
    const flows = flowsFor(s);
    let html = "";

    if (mode.kind === "overview") {
      html = `
        <div class="kicker">${s.quick ? "Quick round" : `Round ${s.round + 1}`} · ${esc(def.title)}</div>
        <h2 tabindex="-1">Traffic this round</h2>
        <details class="more"><summary>Mission briefing</summary><p>${esc(this.quickPuzzle?.brief ?? def.situation)}</p>
          ${this.quickPuzzle?.given.map(line=>`<p>${esc(line)}</p>`).join("")??""}</details>
        ${roundFlows(s).map((flow) => this.flowCard(flow)).join("")}
        <h3>Gateway rules</h3>
        ${this.rulesList()}
        ${this.segmentSummary()}
        ${this.routesList()}
        ${this.policyBlock(roundFlows(s))}
        <div class="err" role="alert"></div>`;
    } else if (mode.kind === "inspect") {
      html = `${back}<div class="kicker">${COSTS.inspect} AP each</div><h2 tabindex="-1">Inspect</h2>
        <p>Shows what a source is doing. You judge whether policy allows it.</p>
        ${roundFlows(s).map((flow) => this.flowCard(flow)).join("")}
        <div class="err" role="alert"></div>`;
    } else if (mode.kind === "evidence") {
      const flow = flows[mode.flow];
      const verdict = s.assessments[flow.id];
      const chips = evidenceChips(s.variant)[flow.id];
      const path=findPath(s.links,flow.origin,flow.dest);
      const trace=this.trace;
      const done=trace && trace.count===trace.path.length;
      const challenge=!path ? '<p class="hint">Route offline</p>' : trace ?
        `<div class="relay-game" role="status"><strong>${done?"✓ Route traced":"Find the next node"} · ${trace.count}/${path.length}</strong>
          <p>${trace.path.slice(0,trace.count).map(n=>esc(NODE_BY_ID[n].short)).join(" → ")}</p>
          ${done?`<b>${trace.misses===0?"Perfect run":trace.misses===1?"1 retry":trace.misses+" retries"}</b>`:esc(trace.feedback)}
          <button class="btn small" data-trace="${done?"start":"stop"}">${done?"Try again":"Show route"}</button></div>`
        : '<button class="btn relay-start" data-trace="start">Guide the drone →</button>';
      html = `${back}<div class="kicker">Evidence</div><h2 tabindex="-1">${esc(flow.label)}</h2>
        ${challenge}
        <dl class="chips">${chips.map((chip, i) => `<div class="chip ${this.freshEvidence ? "juice-rise" : ""}" ${this.freshEvidence ? `style="animation-delay:${i * 80}ms"` : ""}><dt>${esc(chip.k)}</dt><dd>${esc(chip.v)}</dd></div>`).join("")}</dl>
        <details class="more"><summary>More detail</summary><ul class="evidence">${flow.evidence.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></details>
        <h3>Your judgment</h3>
        <div class="choice-row two">
          <button class="btn" data-assess="permitted" aria-pressed="${verdict === "permitted"}">${this.glyph("permitted")} Fits policy</button>
          <button class="btn" data-assess="violates" aria-pressed="${verdict === "violates"}">${this.glyph("violates")} Breaks policy</button>
        </div>
        ${trace||!path?"":'<p class="hint">Gold dots show the route before filtering.</p>'}
        ${this.policyBlock([flow])}
        <div class="err" role="alert"></div>`;
    } else if (mode.kind === "rule") {
      const editing = mode.ruleId !== undefined;
      const sources = knownFlows(s);
      const services = [...new Set(sources.map((flow) => flow.service))] as ServiceId[];
      const cost = editing ? COSTS.revise : COSTS.rule;
      html = `${back}<div class="kicker">Action · ${cost} AP</div><h2 tabindex="-1">${editing ? "Edit Gateway rule" : "Gateway rule"}</h2>
        <p>Checks requests <strong>entering from outside</strong>. DENY first, then ALLOW; anything unmatched is denied.</p>
        <div class="form-grid">
          <div class="seg" role="group" aria-label="Rule action">
            <button data-rule-action="deny" class="deny" aria-pressed="${mode.draft.action === "deny"}">DENY</button>
            <button data-rule-action="allow" class="allow" aria-pressed="${mode.draft.action === "allow"}">ALLOW</button>
          </div>
          <label>Source<select data-rule-field="source"><option value="any" ${mode.draft.source === "any" ? "selected" : ""}>Any source</option>${sources.map((flow) => `<option value="${flow.id}" ${mode.draft.source === flow.id ? "selected" : ""}>${esc(flow.label)} (${esc(flow.address)})</option>`).join("")}</select></label>
          <label>Service at Finance<select data-rule-field="service"><option value="any" ${mode.draft.service === "any" ? "selected" : ""}>Any service</option>${services.map((service) => `<option value="${service}" ${mode.draft.service === service ? "selected" : ""}>${esc(serviceLabel(service, s.variant))}</option>`).join("")}</select></label>
        </div>
        <p class="rule-line"><span class="act ${mode.draft.action}">${mode.draft.action.toUpperCase()}</span> ${esc(describeRule(mode.draft, s.variant).replace(/^(ALLOW|DENY) /, ""))}</p>
        ${this.ruleMatchesPreview(mode.draft)}
        <div class="err" role="alert"></div>
        <button class="btn primary" data-save-rule ${s.ap >= cost ? "" : "disabled"}>${editing ? "Save change" : "Add rule"} · ${cost} AP</button>`;
    } else if (mode.kind === "segment") {
      const cost = s.segment ? COSTS.revise : COSTS.segment;
      const options = this.shuffled(Object.values(BOUNDARIES), "boundaries");
      html = `${back}<div class="kicker">Action · ${cost} AP</div><h2 tabindex="-1">${s.segment ? "Change segment" : "Segment"}</h2>
        <p>Requests <strong>crossing into</strong> a segment are stopped unless listed. Whatever is inside together is not checked.</p>
        <h3>1 · Where is the boundary?</h3>
        <div class="option-list" role="radiogroup" aria-label="Boundary">
          ${options
            .map(
              (boundary) => `<button class="option-card" role="radio" aria-checked="${mode.boundary === boundary.id}" data-boundary="${boundary.id}">
              <span class="label">${esc(boundary.label)}</span><span class="sub">${esc(boundary.description)}</span><span class="peek" aria-hidden="true">Preview on board</span></button>`,
            )
            .join("")}
        </div>
        <h3>2 · What may cross it?</h3>
        <div class="check-list">
          ${knownFlows(s)
            .map((flow) => `<label class="check"><input type="checkbox" data-cross="${flow.id}" ${mode.allow.includes(flow.id) ? "checked" : ""} /><span>${this.glyph(s.assessments[flow.id])} ${esc(s.inspected.includes(flow.id) ? describeCrossing(flow) : `${flow.label} → not yet inspected`)}</span></label>`)
            .join("")}
        </div>
        <p class="hint">Anything not ticked is stopped at the gate.</p>
        <div class="err" role="alert"></div>
        <button class="btn primary" data-save-segment ${mode.boundary && s.ap >= cost ? "" : "disabled"}>${s.segment ? "Update segment" : "Build segment"} · ${cost} AP</button>
        ${s.segment ? `<button class="btn small danger remove-segment" data-remove-segment>Remove segment · ${COSTS.revise}</button>` : ""}`;
    } else if (mode.kind === "route") {
      const options = this.shuffled(def.candidates, "routes");
      html = `${back}<div class="kicker">Action</div><h2 tabindex="-1">Backup route</h2>
        <p>Hover an option to see its path, and where it enters Finance.</p>
        ${options
          .map((candidate, index) => {
            const built = s.builtRoutes.includes(candidate.id);
            return `<div class="card route-option" data-candidate="${candidate.id}"><span class="label">${String.fromCharCode(65 + index)} · ${esc(candidate.label)}</span><span class="sub muted">${esc(candidate.description)}</span>
            ${built ? `<span class="outcome success">Built</span>` : `<button class="btn primary small" data-build="${candidate.id}" ${s.ap >= candidate.cost ? "" : "disabled"}>Build · ${candidate.cost} AP</button>`}</div>`;
          })
          .join("")}
        ${this.routesList()}
        <div class="err" role="alert"></div>`;
    } else {
      const node = NODE_BY_ID[mode.id];
      const health = nodeHealth(s, node.id);
      html = `${back}<div class="kicker">${esc(node.zone)} zone</div><h2 tabindex="-1">${esc(node.label)}</h2>
        <div class="panel-art"><img src="./assets/${node.sprite}.png" alt="" /></div>
        <p>${esc(node.role)}</p>
        ${health === "offline" ? `<p class="hint">Finance is offline: no working link reaches it.</p>` : ""}
        ${health === "breached" ? `<p class="hint">A prohibited request reached Finance in this wave.</p>` : ""}
        ${node.id === "gateway" ? `<h3>Gateway rules</h3>${this.rulesList()}` : ""}
        ${node.id === "finance" ? this.segmentSummary() : ""}
        <div class="err" role="alert"></div>`;
    }
    $("#panel").innerHTML = html;
    this.freshEvidence = false;
  }

  private letter(candidateId: string): string {
    const index = this.shuffled(currentRound(this.state).candidates, "routes").findIndex((candidate) => candidate.id === candidateId);
    return String.fromCharCode(65 + Math.max(0, index));
  }

  private renderOverlay(): void {
    if (!this.state) return;
    const { width, height } = this.size;
    if (!width) return;
    const layout = computeLayout(width, height, false, this.boardInsets());
    const s = this.state;
    const def = currentRound(s);
    const parts: string[] = [];
    for (const node of NODES) {
      const p = nodeScreen(layout, node.id);
      const health = nodeHealth(s, node.id);
      const size = layout.tw * 1.1;
      parts.push(`<button class="node-hit" data-node="${node.id}" style="left:${p.x}px;top:${p.y}px;width:${size}px;height:${size}px" aria-label="${esc(node.label)}${health === "offline" ? ", offline" : health === "breached" ? ", unauthorized access" : ""}. Show details."></button>`);
    }
    // The problem, shown where it is, until the learner changes the plan: after that the label
    // would describe a network that no longer exists.
    const planChanged = s.pending.some((command) => command.type !== "inspect" && command.type !== "assess");
    if (s.phase === "planning" && !planChanged) {
      const at = def.beacon.node ? { x: NODE_BY_ID[def.beacon.node].gx + 0.5, y: NODE_BY_ID[def.beacon.node].gy + 0.5 } : linkMidpoint(def.beacon.link!);
      const p = gridToScreen(layout, at.x, at.y);
      if(this.panel.kind==="overview" || this.panel.kind==="node") {
        const verb = {rule:"Set rule",segment:"Build segment",route:"Route around",inspect:"Inspect"}[def.focus];
        parts.push(`<button type="button" class="beacon map-tool" data-tool="${def.focus}" style="left:${p.x}px;top:${p.y - layout.th * 0.35}px"><i aria-hidden="true"></i><span>${esc(def.beacon.label)}<b>${verb} →</b></span></button>`);
      }
    }
    if (this.panel.kind === "route" && s.phase === "planning") {
      for (const candidate of def.candidates) {
        if (s.builtRoutes.includes(candidate.id)) continue;
        const anchor = candidateAnchor(candidate);
        const p = gridToScreen(layout, anchor.x, anchor.y);
        const letter = this.letter(candidate.id);
        parts.push(`<button class="route-hit" data-build="${candidate.id}" data-candidate="${candidate.id}" style="left:${p.x}px;top:${p.y}px" aria-label="Build option ${letter}: ${esc(candidate.label)}, ${candidate.cost} action points" title="${esc(candidate.label)}">${letter}</button>`);
      }
    }
    if(this.trace && this.panel.kind==="evidence"){
      const {path,count}=this.trace;
      const point=nodeScreen(layout,path[count-1]);
      parts.push(`<span class="flight-unit" style="left:${point.x}px;top:${point.y-layout.th*.32}px;width:${Math.max(45,layout.tw*.94)}px" aria-hidden="true">◈</span>`);
      for(const id of path.slice(0,count-1)){
        const p=nodeScreen(layout,id);
        parts.push(`<span class="relay-check" style="left:${p.x}px;top:${p.y}px">✓</span>`);
      }
    }
    const overlay=$("#board-overlay");
    overlay.innerHTML = parts.join("");
    const unit = overlay.querySelector(".flight-unit");
    if (this.trace && unit) {
      const mood = this.trace.count === this.trace.path.length ? "win" : "scan";
      void import("../../ui/flight").then(({fly}) => {
        if (unit.isConnected) fly(overlay, "courier", mood);
      }).catch(() => { /* The route marker also works without WebGL. */ });
    }
  }

  // ---------------------------------------------------------------- next bar
  private renderNext(): void {
    renderNextStep($("#next-step"), this.nextStep());
  }

  // One instruction at a time, twelve words or fewer.
  private nextStep(): NextStep {
    const s = this.state;
    const def = currentRound(s);
    if (s.phase === "running") return { label: "Running", text: "Watch where each request is delivered or stopped." };
    if (s.phase === "roundEnd" || s.phase === "complete") return { label: "Done", text: "Wave over. Read the result, then continue." };
    const mode = this.panel;
    const unread = roundFlows(s).filter((flow) => !s.inspected.includes(flow.id));
    const changed = s.pending.some((command) => command.type !== "inspect" && command.type !== "assess");

    if (mode.kind === "evidence") {
      if(this.trace && this.trace.count<this.trace.path.length)return {label:"Pilot",text:"Tap the next stop on the shortest route to Finance."};
      const judged = s.assessments[mode.flow] !== undefined;
      return judged ? { text: "Judgment recorded. Go <strong>Back</strong> to carry on.", targets: ["[data-open='overview']"] } : { text: "Does this fit the policy? Mark your judgment." };
    }
    if (mode.kind === "inspect") {
      return unread.length
        ? { text: "Press <strong>Inspect</strong> on a source to see what it is doing.", targets: [`[data-inspect='${unread[0].id}']`] }
        : { text: "All inspected. Go back to the overview.", targets: ["[data-open='overview']"] };
    }
    if (mode.kind === "rule") return { text: "Pick DENY or ALLOW, a source and a service." };
    if (mode.kind === "segment") {
      return mode.boundary ? { text: "Tick only what needs to reach Finance, then build.", targets: ["[data-save-segment]"] } : { text: "Pick where the boundary goes. Hover to preview it." };
    }
    if (mode.kind === "route") return { text: "Hover each option to see where it enters Finance." };

    if (changed) return { label: "Ready", tone: "ready", text: "Plan changed. Press <strong>Launch wave</strong> (<kbd>L</kbd>) to test it.", targets: ["[data-action='launch']"] };
    if (s.attempt > 0) return { label: "Repair", tone: "warn", text: `Change the plan, then launch again. Try ${s.attempt + 1} of ${this.maxAttempts}.` };
    if (unread.length) return { text: "Start with <strong>Inspect</strong> (<kbd>1</kbd>): see what each source is doing.", targets: ["[data-action='inspect']"] };
    const focus: Record<ActionKind, NextStep> = {
      inspect: { text: "Inspect the traffic." },
      rule: { text: "Write a <strong>Gateway rule</strong> (<kbd>2</kbd>) that stops only what policy forbids.", targets: ["[data-action='rule']"] },
      segment: { text: "Use <strong>Segment</strong> (<kbd>3</kbd>): put a boundary between the kiosk and Finance.", targets: ["[data-action='segment']"] },
      route: { text: "Finance is cut off. Open <strong>Backup route</strong> (<kbd>4</kbd>) and compare.", targets: ["[data-action='route']"] },
    };
    return focus[def.focus];
  }

  // ---------------------------------------------------------------- events
  private setPanel(mode: PanelMode): void {
    this.trace=null;
    this.panel = mode;
    this.clearHover();
    this.focusFlow = mode.kind === "evidence" ? mode.flow : null;
    this.refresh();
    $("#panel").scrollTop = 0;
    $("#panel").querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }

  private clearHover(): void {
    this.pace.reset();
    this.hoverCandidate = null;
    this.hoverBoundary = null;
  }

  private openAction(kind: ActionKind): void {
    const s = this.state;
    if (s.phase !== "planning" || !currentRound(s).actions.includes(kind)) return;
    sfx("tick");
    if (kind === "inspect") this.setPanel({ kind: "inspect" });
    else if (kind === "rule") this.setPanel({ kind: "rule", draft: { action: "deny", source: "any", service: "any" } });
    else if (kind === "segment") this.setPanel({ kind: "segment", boundary: s.segment?.boundary ?? null, allow: [...(s.segment?.allow ?? [])] });
    else this.setPanel({ kind: "route" });
  }

  private onDockClick(event: Event): void {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.action!;
    if (action === "launch") this.launch();
    else this.openAction(action as ActionKind);
  }

  private onHudClick(event: Event): void {
    const action = (event.target as HTMLElement).closest<HTMLElement>("[data-hud]")?.dataset.hud;
    if (action === "help") this.onHelp();
    if (action === "score") {
      this.scoreOpen = !this.scoreOpen;
      this.renderHud();
      $("#hud").querySelector<HTMLElement>("[data-hud='score']")?.focus();
    }
    if (action === "settings") this.showSettings();
    if (action === "exit") {
      showModal({
        title: "Leave the practice?",
        body: "<p>Your progress in this run will not be saved.</p>",
        dismissible: true,
        actions: [
          { label: "Keep playing", onClick: () => undefined },
          { label: "Leave", primary: true, onClick: () => this.onExit() },
        ],
      });
    }
  }

  private onOverlayClick(event: Event): void {
    const target = event.target as HTMLElement;
    const tool = target.closest<HTMLElement>("[data-tool]")?.dataset.tool;
    if(tool) return this.openAction(tool as ActionKind);
    const build = target.closest<HTMLElement>("[data-build]");
    if (build) {
      this.lastClick = build;
      if (this.run({ type: "addRoute", routeId: build.dataset.build! })) this.setPanel({ kind: "route" });
      return;
    }
    const node = target.closest<HTMLElement>("[data-node]")?.dataset.node as NodeId | undefined;
    const trace=this.trace;
    if(node && trace && trace.count<trace.path.length){
      const before = $("#board-overlay").querySelector(".flight-unit")?.getBoundingClientRect();
      if(node===trace.path[trace.count]){
        trace.count++;
        trace.feedback="";
        if(trace.count===trace.path.length)sfx("win"); else effect("trace");
      }else{
        trace.misses++;
        trace.feedback="Check the lit links and try again.";
        sfx("drop");
      }
      this.refresh();
      const drone = $("#board-overlay").querySelector(".flight-unit");
      if (before && drone && !this.settings.reducedMotion) {
        const after = drone.getBoundingClientRect();
        drone.animate([{translate: `${before.x-after.x}px ${before.y-after.y}px`}, {translate:"0px 0px"}],
          {duration:440, easing:"ease-in-out"});
      }
      $("#board-overlay").querySelector<HTMLElement>(`[data-node="${node}"]`)?.focus({preventScroll:true});
      return;
    }
    if (node) {
      sfx("tick");
      this.setPanel({ kind: "node", id: node });
    }
  }

  private onPanelHover(event: Event): void {
    const target = event.target as HTMLElement;
    this.pace.reset();
    this.hoverCandidate = target.closest<HTMLElement>("[data-candidate]")?.dataset.candidate ?? null;
    this.hoverBoundary = (target.closest<HTMLElement>("[data-boundary]")?.dataset.boundary as BoundaryId | undefined) ?? null;
    const flow = target.closest<HTMLElement>("[data-flow-card]")?.dataset.flowCard as FlowId | undefined;
    if (this.panel.kind !== "evidence") this.focusFlow = flow ?? null;
  }

  private onPanelChange(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    const mode = this.panel;
    if (mode.kind === "rule" && target.dataset.ruleField) {
      const field = target.dataset.ruleField as "source" | "service";
      this.panel = { ...mode, draft: { ...mode.draft, [field]: target.value } as RuleDraft };
      this.renderPanel();
      this.renderNext();
      $("#panel").querySelector<HTMLElement>(`[data-rule-field='${field}']`)?.focus();
    } else if (mode.kind === "segment" && target.dataset.cross) {
      const id = target.dataset.cross as FlowId;
      const allow = (target as HTMLInputElement).checked ? [...mode.allow, id] : mode.allow.filter((entry) => entry !== id);
      this.panel = { ...mode, allow };
      sfx("tick");
    }
  }

  private onPanelClick(event: Event): void {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLElement>("button");
    if (!button || (button as HTMLButtonElement).disabled) return;
    this.lastClick = button;
    const data = button.dataset;
    const mode = this.panel;

    if(data.trace && mode.kind==="evidence"){
      const flow=flowsFor(this.state)[mode.flow];
      const path=findPath(this.state.links,flow.origin,flow.dest);
      this.trace=data.trace==="start" && path ? {path,count:1,misses:0,feedback:""}:null;
      effect("glide");
      this.refresh();
      if(this.trace)$("#board-overlay").querySelector<HTMLElement>("[data-node]")?.focus({preventScroll:true});
      return;
    }
    if (data.open === "overview") return this.setPanel({ kind: "overview" });
    if (data.open === "segment") return this.openAction("segment");
    if (data.inspect) {
      if (this.run({ type: "inspect", flow: data.inspect as FlowId })) {
        this.freshEvidence = true;
        this.setPanel({ kind: "evidence", flow: data.inspect as FlowId });
      }
      return;
    }
    if (data.evidence) return this.setPanel({ kind: "evidence", flow: data.evidence as FlowId });
    if (data.assess && mode.kind === "evidence") {
      if (this.run({ type: "assess", flow: mode.flow, verdict: data.assess as Assessment })) {
        this.refresh();
        retrigger($("#panel").querySelector(`[data-assess='${data.assess}']`), "juice-pop");
      }
      return;
    }
    if (data.ruleAction && mode.kind === "rule") {
      this.panel = { ...mode, draft: { ...mode.draft, action: data.ruleAction as "allow" | "deny" } };
      sfx("tick");
      this.renderPanel();
      $("#panel").querySelector<HTMLElement>(`[data-rule-action='${data.ruleAction}']`)?.focus();
      return;
    }
    if ("saveRule" in data && mode.kind === "rule") {
      const command: Command = mode.ruleId ? { type: "editRule", ruleId: mode.ruleId, rule: mode.draft } : { type: "addRule", rule: mode.draft };
      if (this.run(command)) this.setPanel({ kind: "overview" });
      return;
    }
    if (data.editRule) {
      const rule = this.state.rules.find((entry) => entry.id === data.editRule);
      if (rule) this.setPanel({ kind: "rule", ruleId: rule.id, draft: { action: rule.action, source: rule.source, service: rule.service } });
      return;
    }
    if (data.removeRule) {
      if (this.run({ type: "removeRule", ruleId: data.removeRule })) this.refresh();
      return;
    }
    if (data.boundary && mode.kind === "segment") {
      this.panel = { ...mode, boundary: data.boundary as BoundaryId };
      sfx("pick");
      this.renderPanel();
      this.renderNext();
      $("#panel").querySelector<HTMLElement>(`[data-boundary='${data.boundary}']`)?.focus();
      return;
    }
    if ("saveSegment" in data && mode.kind === "segment" && mode.boundary) {
      if (this.run({ type: "setSegment", boundary: mode.boundary, allow: mode.allow })) this.setPanel({ kind: "overview" });
      return;
    }
    if ("removeSegment" in data) {
      if (this.run({ type: "removeSegment" })) this.setPanel({ kind: "overview" });
      return;
    }
    if (data.build) {
      if (this.run({ type: "addRoute", routeId: data.build })) this.setPanel({ kind: "route" });
      return;
    }
    if (data.removeRoute) {
      if (this.run({ type: "removeRoute", routeId: data.removeRoute })) this.refresh();
    }
  }

  private onKey(event: KeyboardEvent): void {
    if ($("#game").hidden || isModalOpen() || isTutorialOpen() || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target as HTMLElement).tagName;
    if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;
    const key = event.key.toLowerCase();
    const kind = (Object.keys(CARD_KEY) as ActionKind[]).find((entry) => CARD_KEY[entry] === key);
    if (kind) {
      event.preventDefault();
      this.openAction(kind);
    } else if (key === "l") {
      event.preventDefault();
      this.launch();
    } else if (key === "escape" && this.panel.kind !== "overview") {
      event.preventDefault();
      this.setPanel({ kind: "overview" });
    } else if (key === "?" || key === "h") {
      event.preventDefault();
      this.onHelp();
    }
  }

  showSettings(): void {
    const toggles: [keyof Settings, string][] = [
      ["sound", "Sound effects"],
      ["reducedMotion", "Reduced motion"],
      ["largeText", "Larger text"],
      ["fast", "Faster waves (2×)"],
    ];
    showModal({
      title: "Settings",
      dismissible: true,
      body: toggles.map(([key, label]) => `<label class="toggle"><span>${label}</span><input type="checkbox" data-setting="${key}" ${this.settings[key] ? "checked" : ""}/></label>`).join(""),
      actions: [{ label: "Done", primary: true, onClick: () => undefined }],
      onMount: (root) =>
        root.querySelectorAll<HTMLInputElement>("[data-setting]").forEach((input) =>
          input.addEventListener("change", () => {
            this.settings[input.dataset.setting as keyof Settings] = input.checked;
            saveSettings(this.settings);
            this.applySettings(this.settings);
            this.resize();
            this.renderBanner();
          }),
        ),
    });
  }
}
