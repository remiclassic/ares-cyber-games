import { FramePacer } from "../../ui/framePacer";
import { $, esc, pct, type Settings } from "../../ui/dom";
import { afterMotion, confetti, countUp, motionOK, sfx } from "../../ui/juice";
import { CHECKPOINTS, MAX_ATTEMPTS, SCENARIO_TITLE, TICKS_PER_SECOND, buildFlows, buildRounds } from "../data/scenario";
import type { AresHost } from "../host";
import { drawScene, loadSprites, tokenGrid, type Effect } from "../render/renderer";
import { replayState, step } from "../sim/engine";
import { describeCommand } from "../sim/explain";
import { calculateScore } from "../sim/scoring";
import type { AttemptRecord, FlowId, GameState, RoundStats, TokenState } from "../sim/types";
import type { RunSummary } from "./game";

// Debrief: the score as three bars with the counts behind them, learning evidence in its own
// card, then one card per round that reads as a short timeline (what you did, what happened,
// what would have worked) with a replay of each wave on a mini board.

function counts(stats: RoundStats, state: GameState): string {
  const flows = buildFlows(state.variant);
  let legit = 0;
  let legitOk = 0;
  let bad = 0;
  let badIn = 0;
  for (const id of Object.keys(stats) as FlowId[]) {
    if (flows[id].permitted) {
      legit += stats[id].total;
      legitOk += stats[id].delivered;
    } else {
      bad += stats[id].total;
      badIn += stats[id].delivered;
    }
  }
  return `${legitOk} of ${legit} approved requests delivered. ${badIn === 0 ? `All ${bad} prohibited requests stopped.` : `${badIn} of ${bad} prohibited requests reached Finance.`}`;
}

function headline(total: number, setbacks: number): { title: string; sub: string } {
  if (total >= 0.95 && setbacks === 0) return { title: "Breach contained", sub: "Scoped at the Gateway, segmented inside, and recovered without opening a way around. A clean run." };
  if (total >= 0.8) return { title: "Solid defence", sub: "The right controls ended up in the right places. The round cards show where a wave got through first." };
  if (total >= 0.6) return { title: "Getting there", sub: "Some waves got through before the fix. Replay them below to see exactly where." };
  return { title: "Keep practising", sub: "Several waves reached Finance or stopped approved work. The round cards show what would have worked." };
}

export function renderDebrief(summary: RunSummary, settings: Settings, host: AresHost, actions: Readonly<{ retry: () => void }>): () => void {
  const { state } = summary;
  const score = calculateScore(state);
  const flows = buildFlows(state.variant);
  const rounds = buildRounds(state.variant);
  const head = headline(score.total, state.setbacks);
  const totalPct = Math.round(score.total * 100);

  const bar = (label: string, value: number, tone: string, detail: string) => `
    <div class="score-bar">
      <div class="score-bar-top"><span class="k">${label}</span><b>${pct(value)}</b></div>
      <div class="meter ${tone} big"><i data-width="${Math.round(value * 100)}" style="width:0%"></i></div>
      <div class="s">${detail}</div>
    </div>`;

  const judged = (Object.keys(flows) as FlowId[])
    .map((id) => {
      const verdict = state.assessments[id];
      const inspected = state.inspected.includes(id);
      const right = verdict !== undefined && (verdict === "permitted") === flows[id].permitted;
      const mark = verdict === undefined ? `<span class="mark none">–</span>` : right ? `<span class="mark ok">✓</span>` : `<span class="mark no">✕</span>`;
      const said = verdict === undefined ? (inspected ? "inspected, not judged" : "not inspected") : verdict === "permitted" ? "you said: fits policy" : "you said: breaks policy";
      return `<li>${mark}<span><strong>${esc(flows[id].label)}</strong> <span class="muted">${said}${verdict !== undefined && !right ? ` · policy says it ${flows[id].permitted ? "fits" : "does not fit"}` : ""}</span></span></li>`;
    })
    .join("");

  const checkpointRows = Object.values(CHECKPOINTS)
    .map((checkpoint) => {
      const answer = summary.checkpoints[checkpoint.id];
      const option = answer ? checkpoint.options.find((entry) => entry.id === answer.answer) : undefined;
      const right = checkpoint.options.find((entry) => entry.correct)!;
      const mark = !answer ? `<span class="mark none">–</span>` : answer.correct ? `<span class="mark ok">✓</span>` : `<span class="mark no">✕</span>`;
      return `<li>${mark}<span><strong>${esc(checkpoint.prompt)}</strong><span class="muted block">${option ? `You answered: ${esc(option.text)}` : "Not answered"}</span>${answer && !answer.correct ? `<span class="block">Stronger answer: ${esc(right.text)}</span>` : ""}</span></li>`;
    })
    .join("");

  const roundCards = rounds
    .map((def, index) => {
      const attempts = state.attempts.filter((attempt) => attempt.round === index);
      if (attempts.length === 0) return "";
      const solved = attempts[attempts.length - 1].outcome === "success";
      const chip = solved ? (attempts.length === 1 ? `<span class="outcome success">✓ First try</span>` : `<span class="outcome setback">✓ Solved on attempt ${attempts.length}</span>`) : `<span class="outcome retry">✕ Not solved in ${MAX_ATTEMPTS} attempts</span>`;
      const moments = attempts
        .map((attempt) => {
          const did = attempt.commands.filter((command) => command.type !== "assess").map((command) => describeCommand(command, state));
          const ok = attempt.outcome === "success";
          return `
          <li class="moment ${ok ? "ok" : "off"}">
            <div class="moment-head"><span class="dot" aria-hidden="true">${attempt.attempt + 1}</span><strong>Wave ${attempt.attempt + 1}: ${esc(attempt.headline)}</strong>
              <button class="btn small" data-replay="${index}:${attempt.attempt}" aria-label="Replay wave ${attempt.attempt + 1} of round ${index + 1}">▶ Replay</button></div>
            <dl>
              <dt>What you did</dt><dd>${did.length ? `<ul>${did.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : "Launched without changing anything."}</dd>
              <dt>What happened</dt><dd>${esc(counts(attempt.stats, state))}<ul>${attempt.explanations.slice(0, 3).map((line) => `<li>${esc(line)}</li>`).join("")}</ul></dd>
            </dl>
          </li>`;
        })
        .join("");
      const worked = attempts[0].outcome !== "success" ? `<div class="worked"><strong>What would have worked</strong><p>${esc(def.reference)}</p></div>` : "";
      return `
        <section class="round-card" aria-labelledby="round-${index}-title">
          <div class="round-card-head"><div><div class="kicker">Round ${index + 1}</div><h3 id="round-${index}-title">${esc(def.title)}</h3><p class="muted">${esc(def.objective)}</p></div>${chip}</div>
          <div class="round-card-body">
            <div class="replay">
              <canvas data-replay-canvas="${index}" aria-hidden="true"></canvas>
              <div class="replay-bar"><button class="btn small" data-replay-toggle="${index}" disabled>❚❚ Pause</button><span class="replay-caption" data-replay-caption="${index}" aria-live="polite">Pick a wave to replay it here.</span></div>
            </div>
            <div><ol class="timeline">${moments}</ol>${worked}</div>
          </div>
        </section>`;
    })
    .join("");

  $("#debrief").innerHTML = `
    <div class="course-top"><div class="brand">PROJECT ARES<span> ·</span> NETWORK DEFENSE</div><span class="mock-flag" title="Draft content, to be reviewed with SMEs">DRAFT CONTENT</span></div>
    <div class="debrief-body v2">
      <div class="crumbs">Debrief · ${esc(SCENARIO_TITLE)}</div>
      <h1 id="debrief-title" tabindex="-1">${esc(head.title)}</h1>
      <p class="muted">${esc(head.sub)}</p>
      <div class="score-panel">
        <div class="score-total" aria-label="Game score ${totalPct} percent"><span id="score-total">0</span><small>%</small><div class="k">Game score</div><div class="s">${state.setbacks === 0 ? "No setbacks" : `${state.setbacks} setback${state.setbacks === 1 ? "" : "s"}`}</div></div>
        <div class="score-bars">
          ${bar("Service · 40%", score.service, "green", `${score.legitDelivered} of ${score.legitTotal} approved requests delivered`)}
          ${bar("Security · 40%", score.security, "blue", `${score.prohibitedBlocked} of ${score.prohibitedTotal} prohibited requests kept out of Finance`)}
          ${bar("Efficiency · 20%", score.efficiency, "gold", `${score.apSpent} AP spent; a lean plan needs ${score.idealSpend}`)}
        </div>
      </div>
      <p class="hint">Every wave counts in the score, including waves you replayed after a setback.</p>

      <h2>Round by round</h2>
      ${roundCards}

      <h2>Learning evidence</h2>
      <div class="two-col">
        <div class="card"><h3 class="card-title">Your judgments</h3><ul class="marks">${judged}</ul></div>
        <div class="card"><h3 class="card-title">Reasoning checkpoints</h3><ul class="marks">${checkpointRows}</ul></div>
      </div>
      <p class="hint">Recorded separately. Judgments and checkpoint answers never change the game score.</p>

      <div class="final-actions">
        <button class="btn primary" id="debrief-retry">Play again (new traffic)</button>
        <button class="btn" id="debrief-study">Review study material</button>
        <button class="btn" id="debrief-mission">Continue to mission</button>
      </div>
    </div>`;

  // Animate the numbers in once the screen is visible.
  afterMotion(200, () => {
    countUp($("#score-total"), 0, totalPct, 900);
    document.querySelectorAll<HTMLElement>("#debrief [data-width]").forEach((fill, i) => {
      fill.style.transitionDelay = motionOK() ? `${i * 140}ms` : "0ms";
      fill.style.width = `${fill.dataset.width}%`;
    });
    if (score.total >= 0.95 && state.setbacks === 0) {
      sfx("win");
      confetti("gold");
    } else sfx(score.total >= 0.6 ? "good" : "partial");
  });

  // ---------- replays ----------
  type Replay = { round: number; state: GameState; canvas: HTMLCanvasElement; effects: Effect[]; seen: Map<number, TokenState>; acc: number; playing: boolean; shakeUntil: number; ended: boolean };
  let replay: Replay | null = null;
  const pace = new FramePacer();
  let raf = 0;
  let last = performance.now();
  let stopped = false;

  const sizeCanvas = (canvas: HTMLCanvasElement): { width: number; height: number; dpr: number } => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return { width: rect.width, height: rect.height, dpr };
  };

  const paint = (canvas: HTMLCanvasElement, board: GameState, now: number, effects: readonly Effect[], shakeUntil: number, alpha: number): void => {
    const size = sizeCanvas(canvas);
    drawScene(canvas.getContext("2d")!, board, {
      ...size,
      time: now,
      alpha,
      reducedMotion: settings.reducedMotion,
      selectedNode: null,
      candidates: [],
      hoverCandidate: null,
      ghostBoundary: null,
      focusFlow: null,
      effects,
      linkBuiltAt: {},
      segmentBuiltAt: null,
      shakeUntil,
      compact: true,
    });
  };

  // Each round's mini board first shows the board as it stood for that round's last wave.
  const stills = new Map<number, GameState>();
  void loadSprites().then(() => {
    rounds.forEach((_, index) => {
      const attempts = state.attempts.filter((attempt) => attempt.round === index);
      const canvas = document.querySelector<HTMLCanvasElement>(`[data-replay-canvas='${index}']`);
      if (!attempts.length || !canvas) return;
      const still = replayState(attempts[attempts.length - 1]);
      still.phase = "planning";
      stills.set(index, still);
      paint(canvas, still, 0, [], 0, 0);
    });
  });

  const setToggle = (round: number, label: string, disabled: boolean): void => {
    const button = document.querySelector<HTMLButtonElement>(`[data-replay-toggle='${round}']`);
    if (!button) return;
    button.textContent = label;
    button.disabled = disabled;
  };

  const startReplay = (record: AttemptRecord): void => {
    if (replay) {
      setToggle(replay.round, "❚❚ Pause", true);
      const still = stills.get(replay.round);
      if (still) paint(replay.canvas, still, 0, [], 0, 0);
    }
    const canvas = document.querySelector<HTMLCanvasElement>(`[data-replay-canvas='${record.round}']`)!;
    replay = { round: record.round, state: replayState(record), canvas, effects: [], seen: new Map(), acc: 0, playing: true, shakeUntil: 0, ended: false };
    resume();
    setToggle(record.round, "❚❚ Pause", false);
    const caption = document.querySelector<HTMLElement>(`[data-replay-caption='${record.round}']`)!;
    caption.textContent = `Wave ${record.attempt + 1}: ${counts(record.stats, state)}`;
    sfx("launch");
    canvas.scrollIntoView({ block: "nearest", behavior: motionOK() ? "smooth" : "auto" });
  };

  const frame = (now: number): void => {
    raf = 0;
    if (stopped || !replay || !replay.playing) return;
    if (!pace.ready(now, 30)) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const r = replay;
    if (r) {
      if (r.playing && r.state.phase === "running") {
        r.acc += dt * 1.5;
        const tick = 1 / TICKS_PER_SECOND;
        while (r.acc >= tick && r.state.phase === "running") {
          r.acc -= tick;
          step(r.state);
          for (const token of r.state.tokens) {
            if (r.seen.get(token.id) === token.state) continue;
            r.seen.set(token.id, token.state);
            if (token.state === "moving") continue;
            const at = tokenGrid(r.state, token);
            const kind = token.state === "delivered" ? (token.permitted ? "deliver" : "breach") : token.state === "blocked" ? "shield" : "lost";
            r.effects.push({ kind, x: at.x, y: at.y, t0: now });
            if (kind === "breach") r.shakeUntil = now + 300;
          }
        }
      }
      r.effects = r.effects.filter((effect) => now - effect.t0 < 1000);
      paint(r.canvas, r.state, now, r.effects, r.shakeUntil, r.state.phase === "running" && r.playing ? r.acc * TICKS_PER_SECOND : 0);
      if (r.state.phase !== "running" && !r.ended) {
        r.ended = true;
        setToggle(r.round, "Replay ended", true);
      }
    }
    if (r && (!r.ended || r.effects.length)) raf = requestAnimationFrame(frame);
  };
  function resume() {
    last = performance.now();
    pace.reset();
    if (!raf) raf = requestAnimationFrame(frame);
  }

  const root = $("#debrief");
  const onClick = (event: Event): void => {
    const target = event.target as HTMLElement;
    const play = target.closest<HTMLElement>("[data-replay]");
    if (play) {
      const [round, attempt] = play.dataset.replay!.split(":").map(Number);
      const record = state.attempts.find((entry) => entry.round === round && entry.attempt === attempt);
      if (record) startReplay(record);
      return;
    }
    const toggle = target.closest<HTMLElement>("[data-replay-toggle]");
    if (toggle && replay && Number(toggle.dataset.replayToggle) === replay.round && !replay.ended) {
      replay.playing = !replay.playing;
      if (replay.playing) resume();
      toggle.textContent = replay.playing ? "❚❚ Pause" : "▶ Play";
    }
  };
  root.addEventListener("click", onClick);
  $("#debrief-retry").addEventListener("click", actions.retry);
  $("#debrief-study").addEventListener("click", () => host.navigate("study"));
  $("#debrief-mission").addEventListener("click", () => host.navigate("mission"));

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    root.removeEventListener("click", onClick);
  };
}
