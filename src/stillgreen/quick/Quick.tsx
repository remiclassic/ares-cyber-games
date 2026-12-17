import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { play, setSoundEnabled } from "../../ui/audio";
import { useRoom } from "../room/useRoom";
import type { RoomView } from "../room/view";
import { KindTag } from "../ui/bits";
import { INC, newSeed } from "../ui/store";
import { OUTCOMES, ROUND_MS, SHIFT_ROUNDS, pickShift, score, start, step, unlocked, type Action, type Kind, type Round, type Score, type State } from "./engine";
import { LESSONS, ROUNDS } from "./rounds";

// Quick rounds: the same room and the same rules, one minute at a time.

const params = new URLSearchParams(window.location.search);
const embedded = window.parent !== window;
const post = (type: string, payload: unknown) => {
  if (embedded) window.parent.postMessage({ type: `ares:practice:${type}`, activityId: "still-green-quick-01", payload }, "*");
};

const KEY = "ares-stillgreen:quick";
type Saved = { recent: string[]; best: number; timed: boolean };
function loadSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    return { recent: Array.isArray(raw?.recent) ? raw.recent.filter((x) => typeof x === "string") : [], best: typeof raw?.best === "number" ? raw.best : 0, timed: raw?.timed !== false };
  } catch {
    return { recent: [], best: 0, timed: true };
  }
}
function writeSaved(value: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Saving is best effort.
  }
}

type Done = { round: Round; s: State; sc: Score };
type Phase = "intro" | "tutorial" | "brief" | "play" | "result" | "summary";

const SWITCH_KEYS = ["q", "w", "e", "r", "t"];
const padlock = ROUNDS.find(({ id }) => id === "padlock")!;
const guidedRound: Round = {
  ...padlock,
  title: "The certificate warning",
  situation: "Customers see a security warning instead of their lists. Find out why, restore safe access, and explain what went wrong.",
  sources: padlock.sources.filter(({ id }) => id === padlock.cause),
  switches: padlock.switches.filter(({ id }) => padlock.fix.includes(id)),
};
const challengeRounds = ROUNDS.filter(({ id }) => id !== guidedRound.id);
const tone = (id: Score["outcome"]) => (id === "clean" ? "good" : id === "unexplained" || id === "scars" ? "part" : "bad");
const seconds = (ms: number) => Math.ceil(ms / 1000);
const clockFace = (ms: number) => seconds(ms) === 60 ? "1:00" : `0:${String(seconds(ms)).padStart(2, "0")}`;

function roomView(round: Round, dawn: boolean): RoomView {
  const [h, m] = round.clock.split(":").map(Number);
  return {
    minute: 0,
    clockMinutes: h * 60 + m,
    tiles: round.tiles.map((name) => ({ name, word: "OK", ok: true })),
    tickets: 7,
    people: INC.people.map((p) => ({ id: p.id, name: p.name, online: true, waiting: false })),
    model: { limiter: "unknown", step2: "unknown", store: null, exportPath: "unknown", buffer: "unknown", intruder: false, blocked: false, signin: 100, intruderActive: false, restarts: 0 },
    levers: INC.levers.map((l) => ({ id: l.id, label: "", blunt: l.blunt, visible: false, on: false, armed: false, pulls: 0 })),
    dawn,
  };
}

function useDialogFocus(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [key]);
  return ref;
}

function QuickTutorial({ onBack, onContinue, replay = false }: { onBack: () => void; onContinue: () => void; replay?: boolean }) {
  const [stage, setStage] = useState<"evidence" | "switch" | "cause" | "call" | "done">("evidence");
  const ref = useDialogFocus(stage);
  return (
    <div className="sg-overlay" ref={ref}>
      <div
        className="sg-dialog sgq-briefing"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sgq-tutorial-title"
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
          const key = e.key.toLowerCase();
          if (replay && key === "escape") onBack();
          else if (stage === "evidence" && key === "1") setStage("switch");
          else if (stage === "switch" && key === "q") setStage("cause");
          else if (stage === "call" && key === "c") setStage("done");
        }}
      >
        <p className="sg-kicker">Practice · Timer off</p>
        <h2 id="sgq-tutorial-title">Try the controls</h2>
        <p>The dashboard is green, but the training kiosk keeps signing people out.</p>
        <ol className="sgq-steps">
          <li>
            <strong>Pull evidence</strong>
            {stage === "evidence" ? (
              <>
                <p>Open the kiosk log. In later rounds, the cost shown comes off your minute.</p>
                <button className="sg-btn sgq-source" data-autofocus onClick={() => setStage("switch")}>
                  <kbd>1</kbd><KindTag kind="observed" /><span>Kiosk log</span><span className="sg-cost">−8 s</span>
                </button>
              </>
            ) : <p>The kiosk is using an expired training profile. This evidence unlocked a targeted switch.</p>}
          </li>
          <li>
            <strong>Flip a switch</strong>
            {stage === "evidence" && <p>Gather evidence to unlock the switch.</p>}
            {stage === "switch" && (
              <button className="sg-btn sgq-switch is-earned" data-autofocus onClick={() => setStage("cause")}>
                <kbd>Q</kbd><span>Restore the current profile <em>Earned by: Kiosk log</em></span>
              </button>
            )}
            {stage !== "evidence" && stage !== "switch" && <p>Profile restored. Test sign-in succeeded.</p>}
          </li>
          <li>
            <strong>Make the call</strong>
            {(stage === "evidence" || stage === "switch") && <p>Choose what the evidence supports, then call it resolved.</p>}
            {(stage === "cause" || stage === "call") && (
              <div className="sgq-call">
                <button className={`sg-btn${stage === "call" ? " is-on" : ""}`} aria-pressed={stage === "call"} data-autofocus={stage === "cause" ? "" : undefined} onClick={() => setStage("call")}>
                  The kiosk was using an expired profile
                </button>
                <button className="sg-btn sg-btn-danger sgq-callit" disabled={stage !== "call"} data-autofocus={stage === "call" ? "" : undefined} onClick={() => setStage("done")}>
                  <kbd>C</kbd> Call it resolved
                </button>
              </div>
            )}
            {stage === "done" && <p role="status">Practice resolved. Your call cites the log and the targeted fix restored sign-in.</p>}
          </li>
        </ol>
        <div className="sg-actions">
          {replay ? (
            <button className={`sg-btn${stage === "done" ? " sg-btn-primary" : ""}`} data-autofocus={stage === "done" ? "" : undefined} onClick={onBack}>
              Return to shift
            </button>
          ) : (
            <>
              <button className="sg-btn" onClick={onBack}>Back to intro</button>
              {stage === "done" && <button className="sg-btn sg-btn-primary" data-autofocus onClick={onContinue}>Continue to round 1</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Parts({ sc }: { sc: Score }) {
  return (
    <div className="sgq-parts">
      <div className="sg-axis-tile">
        <span>Stopped</span>
        <strong>
          {sc.stop}
          <small> / 50</small>
        </strong>
      </div>
      <div className="sg-axis-tile">
        <span>No harm</span>
        <strong>
          {sc.care}
          <small> / 20</small>
        </strong>
      </div>
      <div className="sg-axis-tile">
        <span>The call</span>
        <strong>
          {sc.cause}
          <small> / 30</small>
        </strong>
      </div>
      <div className="sg-axis-tile is-total">
        <span>Round</span>
        <strong>
          {sc.total}
          <small> / 100</small>
        </strong>
      </div>
    </div>
  );
}

function ResultDialog({ done, index, onNext, onTutorial }: { done: Done; index: number; onNext: () => void; onTutorial: () => void }) {
  const { round, s, sc } = done;
  const ref = useDialogFocus(round.id);
  const o = OUTCOMES[sc.outcome];
  const called = s.cause ? round.sources.find((x) => x.id === s.cause)! : null;
  const answer = round.sources.find((x) => x.id === round.cause)!;
  const missed = round.fix.filter((id) => !s.switched.some((p) => p.id === id));
  const last = index + 1 === SHIFT_ROUNDS;
  return (
    <div className="sg-overlay" ref={ref}>
      <div className="sg-dialog sgq-result" role="dialog" aria-modal="true" aria-labelledby="sgq-result-title">
        <p className="sg-kicker">
          Round {index + 1} of {SHIFT_ROUNDS} · {round.clock} · {round.title}
        </p>
        <h2 id="sgq-result-title" className={`sgq-tone-${tone(sc.outcome)}`}>
          {o.title}
        </h2>
        <p className="sg-lede">{o.line}</p>
        <Parts sc={sc} />

        <h3>What was happening</h3>
        <p>{round.truth}</p>

        <h3>Your switches</h3>
        <ul className="sgq-lines">
          {s.switched.map((p) => {
            const sw = round.switches.find((x) => x.id === p.id)!;
            const fix = round.fix.includes(p.id);
            return (
              <li key={p.id} className={p.harm ? "is-bad" : fix ? "is-good" : "is-plain"}>
                <span aria-hidden="true">{p.harm ? "✕" : fix ? "●" : "○"}</span>
                <span>
                  <strong>{sw.label}</strong>
                  {p.harm ? sw.harm : sw.effect}
                </span>
              </li>
            );
          })}
          {missed.map((id) => {
            const sw = round.switches.find((x) => x.id === id)!;
            const src = round.sources.find((x) => x.id === sw.needs);
            return (
              <li key={id} className="is-missed">
                <span aria-hidden="true">▢</span>
                <span>
                  <strong>Not pulled: {sw.label}</strong>
                  {src ? (s.pulled.includes(src.id) ? "You had earned this plate and left it." : `This plate was earned by “${src.from}”, which you did not read.`) : "It was on the panel the whole time."}
                </span>
              </li>
            );
          })}
          {s.switched.length === 0 && missed.length === 0 && <li className="is-plain">You pulled nothing.</li>}
        </ul>

        <h3>Your call</h3>
        <ul className="sgq-lines">
          {called?.term ? (
            <li className={sc.cause === 30 ? "is-good" : sc.cause > 0 ? "is-part" : "is-bad"}>
              <span aria-hidden="true">{sc.cause === 30 ? "●" : sc.cause > 0 ? "◐" : "✕"}</span>
              <span>
                <strong>
                  <KindTag kind={called.kind} /> “{called.term.text}”
                </strong>
                {called.term.note}
              </span>
            </li>
          ) : (
            <li className="is-missed">
              <span aria-hidden="true">▢</span>
              <span>
                <strong>{s.ended === "timeout" ? "The minute ran out before you called it." : "You called it without saying what it was."}</strong>
                The answer was in “{answer.from}”: {answer.term!.text}.
              </span>
            </li>
          )}
        </ul>

        <p className="sgq-habit">
          <span>{LESSONS[round.lesson]}</span>
          {round.habit}
        </p>
        <div className="sg-actions">
          <button className="sg-btn" onClick={onTutorial}>Tutorial</button>
          <button className="sg-btn sg-btn-primary" data-autofocus onClick={onNext}>
            {last ? "See the shift" : "Next round"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SummaryDialog({ done, best, onAgain, onFull, onTutorial }: { done: Done[]; best: number; onAgain: (same: boolean) => void; onFull: () => void; onTutorial: () => void }) {
  const ref = useDialogFocus("summary");
  const total = Math.round(done.reduce((sum, d) => sum + d.sc.total, 0) / Math.max(1, done.length));
  const kinds: Record<Kind, number> = { observed: 0, reported: 0, inferred: 0 };
  for (const d of done) for (const id of d.s.pulled) kinds[d.round.sources.find((x) => x.id === id)!.kind] += 1;
  const harms = done.reduce((n, d) => n + d.s.switched.filter((p) => p.harm).length, 0);
  const supported = done.filter((d) => d.sc.cause === 30).length;
  const stopped = done.filter((d) => d.sc.fixed).length;
  const weakest = [...done].sort((a, b) => a.sc.total - b.sc.total)[0];
  return (
    <div className="sg-overlay sg-overlay-dawn" ref={ref}>
      <div className="sg-dialog sgq-result" role="dialog" aria-modal="true" aria-labelledby="sgq-sum-title">
        <p className="sg-kicker">The shift · {done.length} rounds</p>
        <h2 id="sgq-sum-title" className={`sgq-tone-${total >= 85 ? "good" : total >= 55 ? "part" : "bad"}`}>
          {total} <small>/ 100</small>
        </h2>
        <p className="sg-lede">{total >= 85 ? "A calm shift. The wall was green all night, and you never took its word for it." : total >= 55 ? "You stopped most of it. The table below shows where the rest got away." : "The wall stayed green, and most of it got through. Have another go: the habits are below."}</p>
        <table className="sg-history sgq-table">
          <thead>
            <tr>
              <th>Round</th>
              <th>Habit</th>
              <th>Outcome</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {done.map((d) => (
              <tr key={d.round.id}>
                <td>
                  {d.round.clock} · {d.round.title}
                </td>
                <td>{LESSONS[d.round.lesson]}</td>
                <td className={`sgq-tone-${tone(d.sc.outcome)}`}>{OUTCOMES[d.sc.outcome].title}</td>
                <td>{d.sc.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>How you worked</h3>
        <ul className="sgq-lines">
          <li className="is-plain">
            <span aria-hidden="true">●</span>
            <span>
              <strong>
                Stopped {stopped} of {done.length}, and said what it was in {supported}.
              </strong>
              {harms === 0 ? "No switch you pulled made anything worse." : `${harms} ${harms === 1 ? "switch" : "switches"} you pulled made the night worse.`}
            </span>
          </li>
          <li className="is-plain">
            <span aria-hidden="true">◐</span>
            <span>
              <strong>
                Evidence you spent time on: {kinds.observed} observed, {kinds.reported} reported, {kinds.inferred} inferred.
              </strong>
              Only what is observed earns a switch. What people say is quick to get and tells you where to look.
            </span>
          </li>
          {weakest && weakest.sc.total < 100 && (
            <li className="is-plain">
              <span aria-hidden="true">▢</span>
              <span>
                <strong>Work on: {LESSONS[weakest.round.lesson]}.</strong>
                {weakest.round.habit}
              </span>
            </li>
          )}
        </ul>
        <p className="sg-fine">Best shift on this device: {Math.max(best, total)} / 100. Nothing is scored on speed. The minute is only the limit.</p>
        <div className="sg-actions">
          <button className="sg-btn" onClick={onTutorial}>Tutorial</button>
          <button className="sg-btn" onClick={onFull}>
            Play the full incident · 25–40 min
          </button>
          <button className="sg-btn" onClick={() => onAgain(true)}>
            Same shift again
          </button>
          <button className="sg-btn sg-btn-primary" data-autofocus onClick={() => onAgain(false)}>
            Another shift
          </button>
        </div>
      </div>
    </div>
  );
}

export function Quick({ onFull }: { onFull: () => void }) {
  const saved = useMemo(() => loadSaved(), []);
  const [seed, setSeed] = useState(() => params.get("seed") ?? newSeed());
  const [recent, setRecent] = useState(saved.recent);
  const shift = useMemo(() => [guidedRound, ...pickShift(challengeRounds, seed, recent).slice(0, SHIFT_ROUNDS - 1)], [seed, recent]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("intro");
  const [replayingTutorial, setReplayingTutorial] = useState(false);
  const [s, setS] = useState<State>(start);
  const [done, setDone] = useState<Done[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [timed, setTimed] = useState(saved.timed);
  const [best, setBest] = useState(saved.best);
  const [mode, setMode] = useState<"room" | "flat">(params.has("flat") || window.innerWidth < 900 ? "flat" : "room");
  const [sound, setSound] = useState(true);
  const [spent, setSpent] = useState<{ n: number; key: number } | null>(null);
  const round = shift[index];
  const guided = index === 0;
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);

  // ---- the room, as a backdrop: the wall of this round's tiles
  const view = useMemo(() => roomView(round, phase === "summary"), [round, phase]);
  const { canvasRef, labelsRef, loading } = useRoom(mode === "room", view, "wall", {
    onStation: () => {},
    reducedMotion: reduced,
    quality: params.get("quality"),
    levers: INC.levers.length,
  }, () => setMode("flat"));
  useEffect(() => setSoundEnabled(sound), [sound]);

  // ---- the minute
  const act = useCallback(
    (a: Action) => {
      setS((cur) => step(round, cur, a, !guided));
    },
    [round, guided],
  );
  useEffect(() => {
    if (phase !== "play" || guided || !timed || replayingTutorial) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const ms = now - last;
      last = now;
      setS((cur) => step(round, cur, { t: "tick", ms }));
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, guided, timed, round, replayingTutorial]);

  // Last ten seconds: one soft tick a second.
  const sec = seconds(s.left);
  useEffect(() => {
    if (phase === "play" && timed && sec <= 10 && sec > 0) play("click");
    if (phase === "play" && (sec === 30 || sec === 10)) {
      const live = document.getElementById("live");
      if (live) live.textContent = `${sec} seconds left.`;
    }
  }, [sec, phase, timed]);

  // The round ends on the call or when the clock runs out.
  const filed = useRef<string | null>(null);
  useEffect(() => {
    if (phase !== "play" || !s.ended) return;
    const key = `${seed}:${index}`;
    if (filed.current !== key) {
      filed.current = key;
      const sc = score(round, s);
      setDone((d) => [...d, { round, s, sc }]);
      play(sc.outcome === "clean" ? "success" : sc.fixed ? "deliver" : sc.harmed ? "setback" : "fail");
    }
    const id = window.setTimeout(() => setPhase("result"), reduced ? 0 : 350);
    return () => window.clearTimeout(id);
  }, [s, phase, round, seed, index, reduced]);

  // A fresh minute. The state belongs to one round, so it is cleared whenever the round changes.
  const clear = () => {
    setS(start());
    setPick(null);
    setSpent(null);
  };
  const begin = () => {
    clear();
    setPhase("play");
  };
  const startShift = () => {
    post("started", { seed });
    setPhase("brief");
  };
  const next = () => {
    if (index + 1 < SHIFT_ROUNDS) {
      clear();
      setIndex(index + 1);
      setPhase("brief");
      return;
    }
    const total = Math.round(done.reduce((sum, d) => sum + d.sc.total, 0) / Math.max(1, done.length));
    const ids = shift.map((r) => r.id);
    writeSaved({ recent: ids, best: Math.max(best, total), timed });
    post("completed", { seed, total, rounds: done.map((d) => ({ id: d.round.id, outcome: d.sc.outcome, total: d.sc.total })) });
    setPhase("summary");
  };
  const again = (same: boolean) => {
    const total = Math.round(done.reduce((sum, d) => sum + d.sc.total, 0) / Math.max(1, done.length));
    setBest(Math.max(best, total));
    filed.current = null;
    clear();
    setDone([]);
    setIndex(0);
    if (!same) {
      setRecent(shift.map((r) => r.id));
      setSeed(newSeed());
    }
    setPhase("brief");
  };

  const pull = (id: string) => {
    const src = round.sources.find((x) => x.id === id)!;
    if (s.ended || s.pulled.includes(id)) return;
    act({ t: "pull", id });
    if (!guided) setSpent({ n: src.cost, key: Date.now() });
    play("deliver");
    const live = document.getElementById("live");
    if (live) live.textContent = `${src.from}: ${src.says}`;
  };
  const flip = (id: string) => {
    if (s.ended || s.switched.some((p) => p.id === id)) return;
    act({ t: "switch", id });
    play("block");
  };
  const fixApplied = guided && s.switched.some((sw) => sw.id === guidedRound.fix[0]);
  const canCall = !guided || (fixApplied && pick === guidedRound.cause);
  const call = () => {
    if (canCall) act({ t: "call", cause: pick });
  };

  const plates = round.switches.filter((sw) => unlocked(sw, s));
  const blanks = round.switches.length - plates.length;
  const terms = s.pulled.map((id) => round.sources.find((x) => x.id === id)!).filter((src) => src.term);

  // ---- keys: 1-6 pull, Q W E R T flip, C calls
  useEffect(() => {
    if (phase !== "play" || replayingTutorial) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const n = Number(k);
      if (n >= 1 && n <= round.sources.length) pull(round.sources[n - 1].id);
      else if (SWITCH_KEYS.includes(k) && plates[SWITCH_KEYS.indexOf(k)]) flip(plates[SWITCH_KEYS.indexOf(k)].id);
      else if (k === "c") call();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const briefRef = useDialogFocus(`${phase}:${index}:${replayingTutorial}`);
  const paperRef = useRef<HTMLElement>(null);
  const whyRef = useRef<HTMLParagraphElement>(null);
  const verifiedRef = useRef<HTMLParagraphElement>(null);
  const foundCause = guided && s.pulled.includes(round.cause);
  useEffect(() => {
    if (foundCause) whyRef.current?.focus();
  }, [foundCause]);
  useEffect(() => {
    if (fixApplied) verifiedRef.current?.focus();
  }, [fixApplied]);
  const tutorialButton = useRef<HTMLButtonElement>(null);
  const openTutorial = () => setReplayingTutorial(true);
  const closeTutorial = () => {
    setReplayingTutorial(false);
    if (phase === "play") requestAnimationFrame(() => tutorialButton.current?.focus());
  };
  useEffect(() => {
    if (phase === "play") paperRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [phase, index]);
  const playing = phase === "play" && !replayingTutorial;
  const showingTutorial = phase === "tutorial" || replayingTutorial;
  const frac = s.left / ROUND_MS;
  const shiftScore = done.reduce((sum, d) => sum + d.sc.total, 0);

  return (
    <div className={`sg sgq sg-${mode} has-paper${view.dawn ? " is-dawn" : ""}`}>
      {mode === "room" && <canvas ref={canvasRef} className="sg-canvas" aria-hidden="true" />}
      {mode === "room" && <div ref={labelsRef} className="sg-labels" aria-hidden="true" />}

      <header className="sg-top" inert={showingTutorial}>
        <div className="sg-brand">
          <p>
            <b>Project Ares</b> / Quick rounds
          </p>
          <h1>Still Green</h1>
        </div>
        <div className="sg-gauges" role="status" aria-label="Shift status">
          <div className="sg-gauge">
            <span>Round</span>
            <strong>
              {Math.min(index + 1, SHIFT_ROUNDS)} <small>of {SHIFT_ROUNDS}</small>
            </strong>
          </div>
          <div className="sg-gauge">
            <span>Shift so far</span>
            <strong>
              {shiftScore} <small>of {done.length * 100}</small>
            </strong>
          </div>
        </div>
        <div className="sg-tools">
          {phase === "play" && <button className="sg-btn sg-btn-quiet" ref={tutorialButton} disabled={!!s.ended} onClick={openTutorial}>Tutorial</button>}
          <button className="sg-btn sg-btn-quiet" onClick={onFull}>
            Full incident
          </button>
          <button className="sg-btn sg-btn-quiet sgq-wide-only" aria-pressed={mode === "flat"} onClick={() => setMode(mode === "room" ? "flat" : "room")}>
            {mode === "room" ? "Flat view" : "Room view"}
          </button>
          <button className="sg-btn sg-btn-quiet" aria-pressed={sound} onClick={() => setSound(!sound)}>
            Sound {sound ? "on" : "off"}
          </button>
        </div>
      </header>

      <div className="sg-left" inert={showingTutorial}>
        <div className="sgq-brief" aria-label="The situation">
          <p className="sg-kicker">
            {round.clock} · {round.title}
          </p>
          <p className="sgq-situation">{round.situation}</p>
          <div className="sg-flatwall" aria-label="The wall">
            {round.tiles.map((name) => (
              <div key={name} className="sg-mini is-ok">
                <span aria-hidden="true">●</span> {name} <strong>OK</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      <section className="sg-paper sgq-paper" ref={paperRef} aria-label="This round" key={`${seed}:${index}`} inert={showingTutorial}>
        <header className={`sgq-clock${frac <= 1 / 6 ? " is-low" : frac <= 1 / 3 ? " is-mid" : ""}`}>
          <div>
            <h2 tabIndex={-1}>{round.title}</h2>
            {!guided && <p>{timed ? "One minute. Evidence costs seconds." : "No running clock. Evidence still costs seconds."}</p>}
          </div>
          {guided ? <span className="sg-kicker">Guided · Untimed</span> : (
            <>
              <div className="sgq-time" role="timer" aria-label={`${sec} seconds left`}>
                {spent && playing && <em key={spent.key} aria-hidden="true">−{spent.n} s</em>}
                <strong>{clockFace(s.left)}</strong>
              </div>
              <span className="sgq-bar" aria-hidden="true">
                <i style={{ width: `${(frac * 100).toFixed(1)}%` }} />
              </span>
            </>
          )}
        </header>

        <div className="sg-scroll sgq-cols">
          <div className="sgq-col">
            <h3>Evidence</h3>
            {guided && !foundCause && <p className="sg-muted">Check the certificate on the address customers actually use.</p>}
            <ul className="sgq-sources">
              {round.sources.map((src, i) => {
                const got = s.pulled.includes(src.id);
                const earns = round.switches.find((sw) => sw.needs === src.id);
                return got ? (
                  <li key={src.id} className={`sgq-card sgq-card-${src.kind}`}>
                    <header>
                      <KindTag kind={src.kind} />
                      <strong>{src.from}</strong>
                    </header>
                    <p>{src.says}</p>
                    {guided ? (
                      <p ref={whyRef} tabIndex={-1}><strong>Why this points to the fix.</strong> Browsers warn when a site’s certificate expires. This certificate belongs to the app customers use, so renew it there. The green HTTPS tile checks a different address.</p>
                    ) : earns && <p className="sg-gained">▸ Earned a switch: {earns.label}</p>}
                  </li>
                ) : (
                  <li key={src.id}>
                    <button className={`sg-btn sgq-source${guided ? " sg-guide-target" : ""}`} disabled={!playing || !!s.ended} onClick={() => pull(src.id)}>
                      <kbd>{i + 1}</kbd>
                      <KindTag kind={src.kind} />
                      <span>{src.from}</span>
                      <span className="sg-cost">{guided ? "Inspect" : `−${src.cost} s`}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="sgq-col">
            <h3>Switches</h3>
            <ul className="sgq-switches">
              {plates.map((sw, i) => {
                const on = s.switched.some((p) => p.id === sw.id);
                const src = round.sources.find((x) => x.id === sw.needs);
                return (
                  <li key={sw.id}>
                    <button className={`sg-btn sgq-switch${sw.blunt ? " is-blunt" : sw.needs ? " is-earned" : ""}${on ? " is-on" : ""}${guided && !on ? " sg-guide-target" : ""}`} disabled={!playing || !!s.ended || on} aria-pressed={on} onClick={() => flip(sw.id)}>
                      <kbd>{SWITCH_KEYS[i]?.toUpperCase()}</kbd>
                      <span>
                        {sw.label}
                        <em>{on ? "Pulled" : sw.blunt ? "Blunt. Always on the panel." : src ? `Earned by: ${src.from}` : "Always on the panel."}</em>
                      </span>
                    </button>
                  </li>
                );
              })}
              {blanks > 0 && (
                <li className="sg-blank-plates">
                  {guided ? "Inspect the certificate to unlock the targeted fix." : `${blanks} blank ${blanks === 1 ? "plate" : "plates"}. Evidence earns ${blanks === 1 ? "it" : "them"}.`}
                </li>
              )}
            </ul>
            {fixApplied && <p className="sg-gained" ref={verifiedRef} tabIndex={-1}><strong>Access verified.</strong> Before, the browser showed a warning. After renewal, a test visit opens the app without the warning. Select the cause you found, then call it resolved.</p>}

            <h3>The call</h3>
            <div className="sgq-call">
              <p className="sgq-ask">{round.ask}</p>
              <div className="sg-options" role="radiogroup" aria-label={round.ask}>
                {terms.map((src) => (
                  <button key={src.id} role="radio" aria-checked={pick === src.id} className={pick === src.id ? "is-picked" : ""} disabled={!playing || !!s.ended || (guided && !fixApplied)} onClick={() => setPick(src.id)}>
                    <KindTag kind={src.kind} />
                    <span>{src.term!.text}</span>
                    <em>From: {src.from}</em>
                  </button>
                ))}
                {!guided && <button role="radio" aria-checked={pick === null} className={pick === null ? "is-picked" : ""} disabled={!playing || !!s.ended} onClick={() => setPick(null)}>
                  <span className="sg-kind sg-kind-inferred">—</span>
                  <span>I cannot say yet</span>
                  <em>{terms.length === 0 ? "Nothing you hold gives you anything to say." : "Call it without a cause."}</em>
                </button>}
              </div>
              <button className="sg-btn sg-btn-danger sgq-callit" disabled={!playing || !!s.ended || !canCall} onClick={call}>
                <kbd>C</kbd> Call it resolved
              </button>
            </div>
          </div>
        </div>
      </section>

      {phase === "intro" && (
        <div className="sg-overlay" ref={briefRef}>
          <div className="sg-dialog sg-briefing" role="dialog" aria-modal="true" aria-labelledby="sgq-intro-title">
            <p className="sg-kicker">Quick rounds · {SHIFT_ROUNDS} incidents</p>
            <h2 id="sgq-intro-title">One minute. One call.</h2>
            {loading && <p className="sg-room-status"><span role="status">Preparing the 3D room…</span> <button className="sg-link" onClick={() => setMode("flat")}>Use flat view</button></p>}
            <p>Start with a guided incident at your own pace. Then tackle four more incidents on your own.</p>
            <ol className="sgq-steps">
              <li>
                <strong>Pull evidence.</strong> In later rounds, each pull costs seconds. Look at what kind it is: observed, reported or inferred.
              </li>
              <li>
                <strong>Flip switches.</strong> The blunt ones are always on the panel. The right one is earned by evidence.
              </li>
              <li>
                <strong>Call it.</strong> Say what was happening, from a card you hold. Then see what your call did.
              </li>
            </ol>
            <label className="sg-check">
              <input
                type="checkbox"
                checked={!timed}
                onChange={(e) => {
                  setTimed(!e.target.checked);
                  writeSaved({ recent, best, timed: !e.target.checked });
                }}
              />
              <span>No running clock. Evidence still costs seconds from the minute.</span>
            </label>
            <div className="sg-actions">
              <button className="sg-btn" onClick={onFull}>
                Full incident · 25–40 min
              </button>
              <button
                className="sg-btn sg-btn-primary"
                data-autofocus
                onClick={() => setPhase("tutorial")}
              >
                Try the tutorial
              </button>
              <button className="sg-btn" onClick={startShift}>Skip tutorial</button>
            </div>
            <p className="sg-fine">Prototype. Tidewell, its staff and its customers are fictional. Content to be reviewed with incident responders.</p>
          </div>
        </div>
      )}
      {phase === "tutorial" && <QuickTutorial onBack={() => setPhase("intro")} onContinue={startShift} />}
      {replayingTutorial && <QuickTutorial replay onBack={closeTutorial} onContinue={closeTutorial} />}
      {phase === "brief" && !replayingTutorial && (
        <div className="sg-overlay" ref={briefRef}>
          <div className="sg-dialog sgq-briefing" role="dialog" aria-modal="true" aria-labelledby="sgq-brief-title">
            <p className="sg-kicker">
              Round {index + 1} of {SHIFT_ROUNDS} · {round.clock}
            </p>
            <h2 id="sgq-brief-title">{round.title}</h2>
            <p className="sg-lede">{round.situation}</p>
            <p className="sg-muted">{guided
              ? "The dashboard is green. This guided round has no timer or time costs."
              : timed ? "You have one minute. Pulling evidence uses some of that time." : "There is no running clock. Pulling evidence still uses part of your minute."}</p>
            <div className="sg-actions">
              <button className="sg-btn" onClick={openTutorial}>Tutorial</button>
              <button className="sg-btn sg-btn-primary" data-autofocus onClick={begin}>
                {guided ? "Start guided round" : timed ? "Start the minute" : "Start round"}
              </button>
            </div>
          </div>
        </div>
      )}
      {phase === "result" && !replayingTutorial && done[index] && <ResultDialog done={done[index]} index={index} onNext={next} onTutorial={openTutorial} />}
      {phase === "summary" && !replayingTutorial && <SummaryDialog done={done} best={best} onAgain={again} onFull={onFull} onTutorial={openTutorial} />}
    </div>
  );
}
